using System.Collections;
using System.Text.Json.Nodes;
using Defar.Socle.Donnees;
using Defar.Socle.Expressions;
using Defar.Socle.Ilots;
using Defar.Socle.Json;
using Defar.Socle.Modele;
using NodaTime;

namespace Defar.Socle.Moteur;

/// <summary>
/// Contexte d'un appel au moteur, dans sa transaction : la session, l'instant de l'horloge (le même pendant
/// tout l'appel), le contexte d'évaluation des expressions, et les vues des enregistrements lues à la demande.
/// Les vues sont oubliées après chaque écriture.
/// </summary>
public sealed class Operation
{
    private readonly Dictionary<(string, string), Vue?> vues = new();
    private readonly Dictionary<string, Vue?> parLogin = new(StringComparer.Ordinal);
    private ContexteEvaluation? contexte;
    private bool utilisateurLu;
    private Vue? utilisateur;

    internal Operation(MoteurDonnees moteur, Session session)
    {
        Moteur = moteur;
        Session = session;
        Maintenant = moteur.Horloge.GetCurrentInstant();
    }

    public MoteurDonnees Moteur { get; }
    public Session Session { get; }

    /// <summary>Mémoire de l'appel pour le moteur de processus (circuits lus) ; vidée par <see cref="Oublier"/>.</summary>
    internal Dictionary<string, object?> Memo { get; } = new(StringComparer.Ordinal);
    public Instant Maintenant { get; }
    public ModeleResolu Modele => Moteur.Modele;
    public Magasin Magasin => Moteur.Magasin;
    public DateTimeZone Fuseau => Moteur.Fuseau;
    public LocalDate Aujourdhui => Maintenant.InZone(Fuseau).Date;

    /// <summary>Enregistrement de l'utilisateur dans l'entité des utilisateurs (<c>null</c> sans fiche, ou pour le système).</summary>
    public Vue? EnregistrementUtilisateur
    {
        get
        {
            if (!utilisateurLu)
            {
                utilisateur = Session.EstSysteme || Session.Login is null ? null : ParLogin(Session.Login);
                utilisateurLu = true;
            }
            return utilisateur;
        }
    }

    /// <summary>Fiche d'un identifiant de connexion dans l'entité des utilisateurs (non supprimée), ou <c>null</c>.</summary>
    public Vue? ParLogin(string login)
    {
        if (parLogin.TryGetValue(login, out var vue)) return vue;
        vue = null;
        if (Modele.App.Auth.User is { } auth && Modele.Entites.TryGetValue(auth.Entity, out var entite)
            && entite.Membre(auth.Login) is Attribut attribut && !attribut.EstCalcule)
        {
            var requete = new RequeteSql(entite);
            var traducteur = new TraducteurFiltres(Modele, new ContexteEvaluation(Maintenant) { Fuseau = Fuseau });
            var condition = traducteur.Traduire(requete, new JsonObject { ["=="] = new JsonArray(new JsonObject { ["var"] = auth.Login }, login) });
            var ids = Magasin.Identifiants(requete, condition, limite: 1);
            vue = ids.Count == 0 ? null : Vue(entite, ids[0]);
        }
        parLogin[login] = vue;
        return vue;
    }

    /// <summary>Libellé d'un identifiant de connexion : affichage de sa fiche, à défaut l'annuaire, à défaut l'identifiant.</summary>
    public string Libelle(string login) =>
        ParLogin(login)?["_display"] as string ?? DansLAnnuaire(login)?.Libelle ?? login;

    /// <summary>
    /// Personne de l'annuaire, lue une fois par opération (en production, dans la base et dans la transaction de
    /// l'opération) ; <c>null</c> : inconnue.
    /// </summary>
    public PersonneAnnuaire? DansLAnnuaire(string login)
    {
        var cle = $"annuaire:{login}";
        if (Memo.TryGetValue(cle, out var connue)) return (PersonneAnnuaire?)connue;
        var personne = Moteur.Annuaire.Trouver(login);
        Memo[cle] = personne;
        return personne;
    }

    /// <summary><c>{ login, label }</c> d'un auteur (<c>_audit</c>, approbateurs) ; <c>null</c> : le système.</summary>
    public Objet Personne(string? login) =>
        login is null ? new Objet { ["login"] = null, ["label"] = "Système" } : new Objet { ["login"] = login, ["label"] = Libelle(login) };

    /// <summary>Contexte d'évaluation : horloge, fuseau, utilisateur (fiche et rôles de module ; rien pour le système), règles.</summary>
    public ContexteEvaluation Contexte => contexte ??= new ContexteEvaluation(Maintenant)
    {
        Fuseau = Fuseau,
        Utilisateur = Session.EstSysteme ? null : new UtilisateurEvaluation(EnregistrementUtilisateur, Session.RolesModule),
        Regles = new RegistreReglesModele(Modele, AppelerRegle, MembresDuRole),
    };

    /// <summary>Traducteur des filtres en SQL pour cet appel (règles « à implémenter » par leurs îlots).</summary>
    public TraducteurFiltres Traducteur() => new(Modele, Contexte, FiltreDeRegle);

    // ------------------------------------------------------------------ vues

    /// <summary>Vue d'un enregistrement vivant, ou <c>null</c>.</summary>
    public Vue? Vue(Entite entite, string id)
    {
        if (vues.TryGetValue((entite.Reference, id), out var vue)) return vue;
        var enregistrement = Magasin.Lire(entite, id);
        vue = enregistrement is null ? null : new Vue(this, entite, enregistrement);
        vues[(entite.Reference, id)] = vue;
        return vue;
    }

    /// <summary>Vue d'un enregistrement en mémoire (en cours d'écriture), non retenue.</summary>
    public Vue VueDe(Entite entite, EnregistrementStocke enregistrement) => new(this, entite, enregistrement);

    /// <summary>Vues des enregistrements vivants parmi <paramref name="ids"/>, lus en une requête, dans l'ordre donné.</summary>
    public List<Vue> Vues(Entite entite, IReadOnlyList<string> ids)
    {
        var manquants = ids.Where(id => !vues.ContainsKey((entite.Reference, id))).ToList();
        if (manquants.Count > 0)
        {
            var lus = Magasin.LireTous(entite, manquants).ToDictionary(e => e.Id, StringComparer.Ordinal);
            foreach (var id in manquants) vues[(entite.Reference, id)] = lus.TryGetValue(id, out var e) ? new Vue(this, entite, e) : null;
        }
        return ids.Select(id => vues[(entite.Reference, id)]).OfType<Vue>().ToList();
    }

    /// <summary>Oublie les vues lues : à appeler après toute écriture.</summary>
    public void Oublier()
    {
        vues.Clear();
        parLogin.Clear();
        Memo.Clear();
        utilisateurLu = false;
        utilisateur = null;
        contexte = null;
    }

    /// <summary>Texte d'affichage (<c>_display</c>) : valeur de l'attribut <c>display</c>, sinon « libellé singulier » et 6 derniers caractères de l'identifiant.</summary>
    public string Affichage(Entite entite, Vue vue)
    {
        if (entite.Display is not null)
        {
            switch (vue[entite.Display])
            {
                case string s: return s;
                case decimal d: return Valeurs.EcrireNombre(d);
                case Vue cible: return (string)cible["_display"]!;
            }
        }
        var id = vue.Id;
        return $"{entite.Label.Singular} {(id.Length > 6 ? id[^6..] : id)}";
    }

    /// <summary>Valeur d'un attribut calculé : expression évaluée sur la vue, ou partie à implémenter (vide à l'essai si absente).</summary>
    public object? Calculer(Entite entite, Attribut attribut, Vue vue)
    {
        var calcul = attribut.Computed!;
        if (calcul.ToImplement)
        {
            var ilot = Moteur.Ilots.Obtenir<IIlotCalcul>(calcul.Element!);
            return ilot is null ? null : Normaliser(ilot.Calculer(ContexteIlot(calcul.Element!, vue, new Objet())));
        }
        return Evaluer(calcul.Expr, vue);
    }

    /// <summary>Évalue une expression du modèle sur des données ; une erreur d'évaluation est une erreur inattendue (<c>500</c>).</summary>
    public object? Evaluer(JsonNode? expression, object? donnees, IReadOnlyDictionary<string, object?>? parametres = null)
    {
        try
        {
            return Evaluateur.Evaluer(expression, donnees, Contexte, parametres);
        }
        catch (ErreurEvaluation e) when (e.Code == "not-implemented")
        {
            throw ErreurMoteur.NonImplemente(e.Message);
        }
    }

    /// <summary>Valeur rendue par un îlot, ramenée aux valeurs JSON du socle (nombres en décimal).</summary>
    internal static object? Normaliser(object? valeur) => valeur switch
    {
        null or string or bool or decimal or Defar.Socle.Moteur.Vue => valeur,
        int i => (decimal)i,
        long l => (decimal)l,
        double x => (decimal)x,
        float f => (decimal)f,
        JsonNode n => Valeurs.DepuisJson(n),
        IReadOnlyDictionary<string, object?> => valeur,
        IEnumerable<object?> liste => liste.Select(Normaliser).ToList(),
        _ => valeur.ToString(),
    };

    // ------------------------------------------------------------------ règles et parties à implémenter

    public ContexteIlot ContexteIlot(string element, IReadOnlyDictionary<string, object?>? enregistrement, IReadOnlyDictionary<string, object?> parametres,
        bool ecriture = false, IReadOnlyDictionary<string, object?>? charge = null, IReadOnlyDictionary<string, object?>? evenement = null, object? entree = null) =>
        new(element, enregistrement, parametres, new DonneesIlot(this, element, ecriture),
            Temps.EcrireInstant(Maintenant), Temps.EcrireDate(Aujourdhui),
            Session.EstSysteme ? null : EnregistrementUtilisateur, Session.RolesModule, charge, evenement, entree);

    /// <summary>Appel d'une règle « à implémenter » par l'évaluateur (opérateur <c>rule</c>).</summary>
    private object? AppelerRegle(Regle regle, IReadOnlyDictionary<string, object?> parametres, object? donnees, ContexteEvaluation contexteAppel)
    {
        var element = regle.Element!;
        var vue = donnees as IReadOnlyDictionary<string, object?>;
        switch (regle.Usage)
        {
            case "validation":
                return Moteur.Ilots.Obtenir<IIlotValidation>(element) is { } v ? v.Valider(ContexteIlot(element, vue, parametres)) : true;
            case "condition":
                return Moteur.Ilots.Obtenir<IIlotCondition>(element) is { } c ? c.Evaluer(ContexteIlot(element, vue, parametres)) : true;
            case "computation":
                return Moteur.Ilots.Obtenir<IIlotCalcul>(element) is { } k ? Normaliser(k.Calculer(ContexteIlot(element, vue, parametres))) : null;
            case "filter":
            {
                // L'expression rendue par la partie est évaluée sur l'enregistrement.
                var filtre = FiltreDeRegle(regle, parametres, contexteAppel);
                var (expr, params_) = ExpressionDeFiltre(filtre);
                return Evaluateur.Verite(Evaluateur.Evaluer(expr, donnees, contexteAppel, params_));
            }
            case "approver":
                // Absente à l'essai : personne.
                return Moteur.Ilots.Obtenir<IIlotApprobateur>(element) is { } a ? Normaliser(a.Approbateurs(ContexteIlot(element, vue, parametres))) : null;
            default:
                Moteur.Ilots.Obtenir<object>(element);
                return null;
        }
    }

    /// <summary>Expression d'une règle de filtre « à implémenter » (ou fournie par le moteur de processus) ; absente à l'essai : rien n'est visible.</summary>
    internal JsonNode? FiltreDeRegle(Regle regle, IReadOnlyDictionary<string, object?> parametres, ContexteEvaluation contexteAppel) =>
        FiltreDePartie(regle.Element!, parametres);

    internal JsonNode? FiltreDePartie(string element, IReadOnlyDictionary<string, object?> parametres)
    {
        if (Moteur.Processus.FiltreIntegre(this, element) is { } integre) return integre;
        var ilot = Moteur.Ilots.Obtenir<IIlotFiltre>(element);
        if (ilot is null) return JsonValue.Create(false);
        var filtre = ilot.Filtre(ContexteIlot(element, null, parametres));
        return filtre ?? JsonValue.Create(false);
    }

    /// <summary>Une partie de filtre rend une expression, ou <c>{ expr, params }</c>.</summary>
    internal static (JsonNode? Expr, IReadOnlyDictionary<string, object?>? Params) ExpressionDeFiltre(JsonNode? filtre)
    {
        if (filtre is JsonObject o && o.ContainsKey("expr") && o.All(p => p.Key is "expr" or "params"))
            return (o["expr"], o["params"] is JsonObject p ? (IReadOnlyDictionary<string, object?>)Valeurs.DepuisJson(p)! : null);
        return (filtre, null);
    }

    /// <summary>Membres d'un rôle de module (<c>roleMembers</c>) : leur fiche, à défaut leur identifiant de connexion, triés par identifiant.</summary>
    private object? MembresDuRole(string role, ContexteEvaluation contexteAppel)
    {
        var membres = new List<object?>();
        foreach (var personne in Moteur.Annuaire.Membres(Modele, role))
            membres.Add((object?)ParLogin(personne.Login) ?? personne.Login);
        return membres;
    }

    /// <summary>Entité désignée par une partie : nom court (module de la partie) ou référence qualifiée.</summary>
    internal Entite EntiteDePartie(string element, string nom)
    {
        var reference = nom.Contains(':') ? nom : $"{element.Split(':')[0]}:{nom}";
        return Modele.Entites.TryGetValue(reference, out var entite) ? entite : throw new ArgumentException($"entité inconnue : « {nom} »");
    }
}

/// <summary>
/// Données vues par une partie à implémenter : vues sans droits, enregistrements vivants. Une réaction ou une API
/// (<paramref name="ecriture"/>) écrit aussi, au nom du système, dans la transaction de l'appel.
/// </summary>
internal sealed class DonneesIlot(Operation operation, string element, bool ecriture = false) : IDonneesIlot
{
    private MoteurDonnees Moteur => operation.Moteur;

    private T Ecrire<T>(Func<Operation, T> travail)
    {
        if (!ecriture) throw new InvalidOperationException("les écritures ne sont permises qu'à une réaction ou à une API");
        try
        {
            return Moteur.Executer(Session.Systeme, travail);
        }
        finally
        {
            operation.Oublier();
        }
    }

    private static JsonObject Corps(IReadOnlyDictionary<string, object?>? valeurs)
    {
        var corps = new JsonObject();
        foreach (var (cle, valeur) in valeurs ?? new Dictionary<string, object?>())
            corps[cle] = Valeurs.VersJson(valeur switch
            {
                Vue v => v.Id,
                IReadOnlyList<object?> l => l.Select(x => x is Vue w ? w.Id : x).ToList(),
                _ => Operation.Normaliser(valeur),
            });
        return corps;
    }

    public IReadOnlyDictionary<string, object?> Creer(string entite, IReadOnlyDictionary<string, object?> valeurs) => Ecrire(op =>
    {
        var e = op.EntiteDePartie(element, entite);
        var id = Moteur.CreerDans(op, e, Corps(valeurs));
        op.Oublier();
        return (IReadOnlyDictionary<string, object?>)op.Vue(e, id)!;
    });

    public IReadOnlyDictionary<string, object?> Modifier(string entite, string id, IReadOnlyDictionary<string, object?> valeurs) => Ecrire(op =>
    {
        var e = op.EntiteDePartie(element, entite);
        Moteur.ModifierDans(op, e, id, Corps(valeurs));
        op.Oublier();
        return (IReadOnlyDictionary<string, object?>)op.Vue(e, id)!;
    });

    public void Supprimer(string entite, string id) => Ecrire<object?>(op =>
    {
        Moteur.SupprimerDans(op, op.EntiteDePartie(element, entite), id);
        return null;
    });

    public IReadOnlyDictionary<string, object?> Transition(string entite, string id, string transition, IReadOnlyDictionary<string, object?>? valeurs = null) => Ecrire(op =>
    {
        var e = op.EntiteDePartie(element, entite);
        var corps = new JsonObject();
        if (valeurs is not null) corps["values"] = Corps(valeurs);
        Moteur.Processus.DeclencherDans(op, e, id, transition, corps);
        op.Oublier();
        return (IReadOnlyDictionary<string, object?>)op.Vue(e, id)!;
    });

    public IReadOnlyDictionary<string, object?>? Lire(string entite, string id) => operation.Vue(operation.EntiteDePartie(element, entite), id);

    public IReadOnlyList<IReadOnlyDictionary<string, object?>> Chercher(string entite, JsonNode? filtre = null, string? tri = null, int? limite = null)
    {
        var e = operation.EntiteDePartie(element, entite);
        var requete = new RequeteSql(e);
        var condition = filtre is null ? "TRUE" : operation.Traducteur().Traduire(requete, filtre);
        string? ordre = null;
        if (!string.IsNullOrWhiteSpace(tri))
        {
            var traducteur = operation.Traducteur();
            ordre = string.Join(", ", tri.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Select(cle =>
            {
                var descendant = cle.StartsWith('-');
                var (sql, famille) = traducteur.ColonneDe(requete, descendant ? cle[1..] : cle);
                var colonne = famille == Famille.Texte ? $"{sql} COLLATE \"C\"" : sql;
                return $"{colonne} {(descendant ? "DESC" : "ASC")} NULLS LAST";
            }));
        }
        var ids = operation.Magasin.Identifiants(requete, condition, ordre, limite);
        return operation.Vues(e, ids);
    }

    public long Compter(string entite, JsonNode? filtre = null)
    {
        var e = operation.EntiteDePartie(element, entite);
        var requete = new RequeteSql(e);
        var condition = filtre is null ? "TRUE" : operation.Traducteur().Traduire(requete, filtre);
        return operation.Magasin.Compter(requete, condition);
    }
}

/// <summary>
/// Vue d'un enregistrement, telle que la voient les expressions et les parties à implémenter
/// (docs/execution.md, « Calculs, valeurs par défaut et vues ») : <c>id</c>, <c>_display</c>, attributs,
/// attributs calculés, relations vers un enregistrement (vue de la cible, ou <c>null</c>), relations vers
/// plusieurs (liste de vues, enregistrements vivants, ordre de création). Lue à la demande, sans droits.
/// </summary>
public sealed class Vue : IReadOnlyDictionary<string, object?>
{
    private readonly Operation operation;
    private readonly Dictionary<string, object?> memo = new(StringComparer.Ordinal);
    private readonly HashSet<string> enCalcul = new(StringComparer.Ordinal);

    internal Vue(Operation operation, Entite entite, EnregistrementStocke enregistrement)
    {
        this.operation = operation;
        Entite = entite;
        Enregistrement = enregistrement;
    }

    public Entite Entite { get; }
    public EnregistrementStocke Enregistrement { get; }
    public string Id => Enregistrement.Id;

    public object? this[string cle] => TryGetValue(cle, out var v) ? v : null;

    /// <summary>Fixe la valeur d'un membre sans la lire (lignes d'une composition en cours de saisie, conditions d'affichage).</summary>
    internal void Fixer(string cle, object? valeur) => memo[cle] = valeur;

    public bool ContainsKey(string cle) => cle is "id" or "_display" || Entite.Membre(cle) is not null;

    public bool TryGetValue(string cle, out object? valeur)
    {
        valeur = null;
        if (cle == "id")
        {
            valeur = Id;
            return true;
        }
        if (memo.TryGetValue(cle, out valeur)) return true;
        if (cle == "_display")
        {
            valeur = operation.Affichage(Entite, this);
        }
        else
        {
            var membre = Entite.Membre(cle);
            if (membre is null) return false;
            valeur = Lire(membre);
        }
        memo[cle] = valeur;
        return true;
    }

    private object? Lire(Membre membre)
    {
        switch (membre)
        {
            case Attribut { EstCalcule: true } a:
                if (!enCalcul.Add(a.Name)) throw new InvalidOperationException($"calcul circulaire : « {Entite.Reference}.{a.Name} »");
                try
                {
                    return operation.Calculer(Entite, a, this);
                }
                finally
                {
                    enCalcul.Remove(a.Name);
                }
            case Attribut { Type: "file" or "image" } a:
                return Enregistrement.Valeur(a.Name) is string idFichier ? operation.Magasin.Fichier(idFichier) : null;
            case Attribut a:
                return Enregistrement.Valeur(a.Name);
            case Relation r:
            {
                var cible = operation.Modele.Entite(r.Target);
                if (r.VersUn && Porteur.PorteLaRelation(Entite, r))
                    return Enregistrement.Valeur(r.Name) is string id ? operation.Vue(cible, id) : null;
                if (r.Cardinalite == "manyToMany" && Porteur.PorteLaRelation(Entite, r))
                    return operation.Vues(cible, (Enregistrement.Valeur(r.Name) as IEnumerable<object?> ?? []).OfType<string>().ToList()).Cast<object?>().ToList();
                var lies = operation.Magasin.Lies(Entite, r, Id);
                if (r.VersUn) return lies.Count == 0 ? null : operation.Vue(cible, lies[0]);
                return operation.Vues(cible, lies).Cast<object?>().ToList();
            }
            default:
                return null;
        }
    }

    public IEnumerable<string> Keys => new[] { "id", "_display" }.Concat(Entite.Membres.Where(m => !m.Hidden).Select(m => m.Name));
    public IEnumerable<object?> Values => Keys.Select(k => this[k]);
    public int Count => Keys.Count();

    public IEnumerator<KeyValuePair<string, object?>> GetEnumerator() => Keys.Select(k => KeyValuePair.Create(k, this[k])).GetEnumerator();
    IEnumerator IEnumerable.GetEnumerator() => GetEnumerator();
}
