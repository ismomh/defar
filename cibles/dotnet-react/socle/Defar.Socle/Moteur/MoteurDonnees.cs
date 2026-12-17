using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Defar.Socle.Donnees;
using Defar.Socle.Expressions;
using Defar.Socle.Ilots;
using Defar.Socle.Json;
using Defar.Socle.Modele;
using NodaTime;
using NpgsqlTypes;

namespace Defar.Socle.Moteur;

/// <summary>Paramètres d'une liste (contrat d'API, « Paramètres d'une liste »), tels que reçus dans l'adresse.</summary>
public sealed record ParametresListe(
    string? Page = null, string? Size = null, string? Sort = null, string? Q = null,
    string? Filter = null, string? Fields = null, string? Screen = null)
{
    public static ParametresListe Depuis(IReadOnlyDictionary<string, string?> requete) => new(
        requete.GetValueOrDefault("page"), requete.GetValueOrDefault("size"), requete.GetValueOrDefault("sort"),
        requete.GetValueOrDefault("q"), requete.GetValueOrDefault("filter"), requete.GetValueOrDefault("fields"),
        requete.GetValueOrDefault("screen"));

    /// <summary>
    /// Page à partir de 1 : une valeur absente, nulle, négative ou illisible vaut 1, une valeur décimale est tronquée.
    /// </summary>
    public static long LirePage(string? page)
    {
        if (!Nombre(page, out var p)) return 1;
        var t = Math.Truncate(p);
        return t < 1 ? 1 : t > long.MaxValue / 1000 ? long.MaxValue / 1000 : (long)t;
    }

    /// <summary>
    /// Taille de page : absente, nulle, illisible ou inférieure à 1 une fois tronquée : 20 ; négative : 1 ;
    /// au-delà de 200 : 200.
    /// </summary>
    public static int LireTaille(string? taille)
    {
        if (!Nombre(taille, out var s)) return 20;
        var t = Math.Truncate(s);
        if (t < 0) return 1;
        if (t < 1) return 20;
        return t > 200 ? 200 : (int)t;
    }

    private static bool Nombre(string? texte, out double valeur)
    {
        valeur = 0;
        return !string.IsNullOrWhiteSpace(texte)
               && double.TryParse(texte, NumberStyles.Float, CultureInfo.InvariantCulture, out valeur)
               && !double.IsNaN(valeur) && !double.IsInfinity(valeur);
    }
}

/// <summary>
/// Moteur de données d'une application fabriquée (docs/execution.md) : sessions, droits et cloisonnement,
/// lectures, listes, agrégats, écritures et validations, valeurs par défaut, chargement des données. Chaque
/// appel public se fait dans une transaction du magasin ; un refus lève <see cref="ErreurMoteur"/>.
/// </summary>
public sealed partial class MoteurDonnees
{
    /// <summary>Partie fournie par le moteur de processus : enregistrements qui attendent une décision de l'utilisateur.</summary>
    public const string AttenteDecision = "business-lifecycle:rules.awaitingDecision";

    /// <summary>Au-delà, une liste ou un agrégat calculé en mémoire (attribut calculé cité) est refusé (<c>400</c>).</summary>
    public const int MaxCandidatsEnMemoire = 10_000;

    public MoteurDonnees(ModeleResolu modele, Magasin magasin, RegistreIlots ilots, Annuaire? annuaire = null, Horloge? horloge = null,
        IProcessus? processus = null)
    {
        Modele = modele;
        Magasin = magasin;
        Ilots = ilots;
        Annuaire = annuaire ?? new Annuaire();
        Horloge = horloge ?? new Horloge();
        Processus = processus ?? SansProcessus.Instance;
        Fuseau = Temps.Fuseau(modele.App.Locale.Timezone);
        Comparaison = new Comparaison(modele.App.Locale.Language, Fuseau);
    }

    public ModeleResolu Modele { get; }
    public Magasin Magasin { get; }
    public RegistreIlots Ilots { get; }
    public Annuaire Annuaire { get; }
    public Horloge Horloge { get; }
    public IProcessus Processus { get; set; }
    public DateTimeZone Fuseau { get; }
    public Comparaison Comparaison { get; }

    /// <summary>Session d'un utilisateur d'après ses rôles applicatifs.</summary>
    public Session Session(string login, string? libelle, IEnumerable<string> roles, string? identifiant = null) =>
        Moteur.Session.Utilisateur(Modele, login, libelle, roles, identifiant);

    /// <summary>Exécute un travail dans une transaction, avec le contexte d'un appel.</summary>
    public T Executer<T>(Session session, Func<Operation, T> travail, bool annuler = false)
    {
        try
        {
            return Magasin.Executer(() => travail(new Operation(this, session)), annuler);
        }
        catch (ErreurPartieAbsente e)
        {
            throw ErreurMoteur.NonImplemente(e.Message);
        }
        catch (ErreurCaractereNul e)
        {
            throw ErreurMoteur.Requete(e.Message);
        }
        catch (Npgsql.PostgresException e) when (e.SqlState == Npgsql.PostgresErrorCodes.UniqueViolation
            && e.ConstraintName is { } index && AttributsUniques.Value.TryGetValue(index, out var attribut))
        {
            // Deux écritures simultanées de la même valeur : la seconde ne voit la première qu'à l'écriture en
            // base (index unique). Elle est refusée comme par la validation (contrat-api.md, ordre des écritures).
            throw ErreurMoteur.Invalide([new ErreurChamp(attribut.Name, "unique", $"« {attribut.Label} » : cette valeur est déjà utilisée")]);
        }
    }

    /// <summary>Index uniques du schéma (<see cref="SchemaSql"/>) → attribut <c>unique</c> qu'ils protègent.</summary>
    private Lazy<Dictionary<string, Attribut>> AttributsUniques => attributsUniques ??= new(() =>
        Modele.Entites.Values
            .SelectMany(e => e.Attributs.Where(a => a.Options.Unique && !a.EstCalcule && a.Type is not ("file" or "image"))
                .Select(a => (Index: NomsSql.Objet("ux", NomsSql.Table(e), NomsSql.Colonne(a)), Attribut: a)))
            .GroupBy(x => x.Index, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.First().Attribut, StringComparer.Ordinal));

    private Lazy<Dictionary<string, Attribut>>? attributsUniques;

    internal Entite EntiteConnue(string reference) =>
        Modele.Entites.TryGetValue(reference, out var entite) ? entite : throw ErreurMoteur.Introuvable($"entité inconnue : {reference}");

    private static string Minuscule(string texte) => texte.Length == 0 ? texte : char.ToLowerInvariant(texte[0]) + texte[1..];

    /// <summary>Rôles de la session sur l'entité ; sans aucun : <c>403</c>.</summary>
    internal List<RoleSurEntite> ExigerAcces(Operation operation, Entite entite)
    {
        var roles = Droits.RolesSur(Modele, operation.Session, entite);
        if (!operation.Session.EstSysteme && roles.Count == 0)
            throw ErreurMoteur.Interdit($"vous n'avez pas accès aux {Minuscule(entite.Label.Plural)}");
        return roles;
    }

    /// <summary>L'enregistrement est-il dans un état modifiable (<c>editableStates</c> de chacun de ses workflows) ?</summary>
    internal bool EtatModifiable(Entite entite, EnregistrementStocke enregistrement)
    {
        foreach (var workflow in Modele.Workflows.Where(w => entite.Workflows.Contains(w.Id)))
            if (enregistrement.Valeur(workflow.StateField) is not string etat || !workflow.EditableStates.Contains(etat)) return false;
        return true;
    }

    // ------------------------------------------------------------------ lecture

    /// <summary><c>GET /api/data/{module}/{Entité}/{id}</c> : aucun droit sur l'entité <c>403</c> ; absent ou invisible <c>404</c>.</summary>
    public Objet Lire(Session session, string entite, string id, string? fields = null) => Executer(session, op =>
    {
        var e = EntiteConnue(entite);
        ExigerAcces(op, e);
        var vue = op.Vue(e, id) ?? throw ErreurMoteur.Introuvable();
        var acces = Droits.Acces(op, e, id);
        if (!acces.Visible) throw ErreurMoteur.Introuvable();
        return Presenter(op, e, vue, acces, Champs.Lire(fields));
    });

    /// <summary>Champs demandés (<c>fields</c>) : premiers segments, et suites de chemin par premier segment.</summary>
    internal sealed record Champs(HashSet<string> Premiers, Dictionary<string, List<string>> Suites)
    {
        public static Champs? Lire(string? fields)
        {
            if (string.IsNullOrWhiteSpace(fields)) return null;
            var premiers = new HashSet<string>(StringComparer.Ordinal);
            var suites = new Dictionary<string, List<string>>(StringComparer.Ordinal);
            foreach (var chemin in fields.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                var point = chemin.IndexOf('.');
                var premier = point < 0 ? chemin : chemin[..point];
                premiers.Add(premier);
                if (point >= 0)
                {
                    if (!suites.TryGetValue(premier, out var liste)) suites[premier] = liste = [];
                    liste.Add(chemin[(point + 1)..]);
                }
            }
            return new Champs(premiers, suites);
        }
    }

    /// <summary>Membres servis dans un enregistrement : ni lien caché, ni <c>oneToMany</c> hors composition, ni côté non porteur d'une <c>manyToMany</c>.</summary>
    internal static bool EstServi(Entite entite, Membre membre) => membre switch
    {
        { Hidden: true } => false,
        Relation { Cardinalite: "oneToMany", Composition: false } => false,
        Relation { Cardinalite: "manyToMany" } r => Porteur.PorteLaRelation(entite, r),
        _ => true,
    };

    /// <summary>Lien vers un enregistrement : <c>{ id, _display }</c>.</summary>
    internal static Objet? Lien(object? vue) => vue is Vue v ? new Objet { ["id"] = v.Id, ["_display"] = v["_display"] } : null;

    /// <summary>Forme d'un enregistrement servi (contrat d'API, « Enregistrement »), tel que le voit la session.</summary>
    internal Objet Presenter(Operation op, Entite entite, Vue vue, AccesEnregistrement acces, Champs? champs = null)
    {
        var o = new Objet { ["id"] = vue.Id, ["_display"] = vue["_display"] };
        Techniques(op, entite, vue, o);
        var modifiable = EtatModifiable(entite, vue.Enregistrement);
        var (transitions, indisponibles) = Processus.Permissions(op, entite, vue, acces);
        o["_allowed"] = new Objet
        {
            ["update"] = acces.PeutModifier && modifiable,
            ["delete"] = acces.PeutSupprimer && modifiable,
            ["transitions"] = transitions.Cast<object?>().ToList(),
            ["unavailable"] = indisponibles,
        };
        o["_approval"] = Processus.Approbation(op, entite, vue.Id);
        var rolesEntite = op.Session.EstSysteme ? null : Droits.RolesSur(Modele, op.Session, entite);
        foreach (var membre in entite.Membres)
        {
            if (!EstServi(entite, membre) || acces.NiveauDe(membre.Name) < Niveau.Lecture) continue;
            if (champs is not null && !champs.Premiers.Contains(membre.Name)) continue;
            var valeur = Servir(op, membre, vue);
            if (champs is not null && champs.Suites.TryGetValue(membre.Name, out var suites) && valeur is Objet lien && vue[membre.Name] is Vue cible)
                foreach (var suite in suites)
                {
                    // Illisible : omis ; inconnu (ou au-delà d'un membre qui n'est pas une relation vers un
                    // enregistrement) : null ; vers plusieurs enregistrements : omis, la liste citerait des
                    // enregistrements invisibles (contrat-api.md, « Paramètres d'une liste »).
                    var refus = SuiteIllisible(op, entite, $"{membre.Name}.{suite}", partout: false, rolesEntite);
                    if (refus is { Statut: 403 }) continue;
                    if (refus is not null)
                    {
                        // Inconnu : null, sans écraser id ni _display déjà servis (« structure._display »).
                        lien.TryAdd(suite, null);
                        continue;
                    }
                    var lue = Evaluateur.LireVariable(suite, new Portee(cible));
                    if (lue is IReadOnlyList<object?>) continue;
                    lien[suite] = ServirValeur(op, lue);
                }
            o[membre.Name] = valeur;
        }
        return o;
    }

    /// <summary><c>_version</c> et <c>_audit</c> selon les comportements de l'entité.</summary>
    private static void Techniques(Operation op, Entite entite, Vue vue, Objet o)
    {
        var e = vue.Enregistrement;
        if (entite.Behaviors.OptimisticLock) o["_version"] = (decimal)e.Version;
        if (entite.Behaviors.Audit)
            o["_audit"] = new Objet
            {
                ["createdBy"] = op.Personne(e.CreePar),
                ["createdAt"] = e.CreeLe is { } c ? Temps.EcrireInstantServi(c) : null,
                ["updatedBy"] = op.Personne(e.ModifiePar),
                ["updatedAt"] = e.ModifieLe is { } m ? Temps.EcrireInstantServi(m) : null,
            };
    }

    /// <summary>Valeur servie d'un membre : relation <c>{ id, _display }</c>, composition complète, fichier, valeur JSON.</summary>
    private Objet? PresenterEnfant(Operation op, Entite entite, Vue vue)
    {
        var o = new Objet { ["id"] = vue.Id, ["_display"] = vue["_display"] };
        Techniques(op, entite, vue, o);
        foreach (var membre in entite.Membres.Where(m => EstServi(entite, m))) o[membre.Name] = Servir(op, membre, vue);
        return o;
    }

    internal object? Servir(Operation op, Membre membre, Vue vue)
    {
        var valeur = vue[membre.Name];
        if (membre is Relation { Composition: true } composition)
        {
            var cible = Modele.Entite(composition.Target);
            return (valeur as IEnumerable<object?> ?? []).OfType<Vue>().Select(v => (object?)PresenterEnfant(op, cible, v)).ToList();
        }
        return ServirValeur(op, valeur);
    }

    internal static object? ServirValeur(Operation op, object? valeur) => valeur switch
    {
        Vue v => Lien(v),
        IReadOnlyList<object?> liste => liste.Select(x => ServirValeur(op, x)).ToList(),
        _ => valeur,
    };

    /// <summary>
    /// Contrôle d'un chemin au-delà de son premier membre (contrat d'API, « Chemins à travers les relations ») :
    /// sur chaque entité traversée par une relation vers un enregistrement, avec des rôles sur elle le membre doit
    /// y être lisible (par un rôle, ou par chacun si <paramref name="partout"/>) ; sans rôle, seuls une relation et
    /// l'attribut d'affichage passent. Rend <c>null</c> si le chemin est admis, sinon le refus (<c>400</c> membre
    /// inconnu, <c>403</c> illisible).
    /// </summary>
    internal ErreurMoteur? SuiteIllisible(Operation op, Entite entite, string chemin, bool partout, IReadOnlyList<RoleSurEntite>? _ = null)
    {
        if (op.Session.EstSysteme) return null;
        var segments = chemin.Split('.');
        if (segments.Length < 2) return null;
        var courante = entite;
        var membre = courante.Membre(segments[0]);
        for (var i = 1; i < segments.Length; i++)
        {
            if (membre is not Relation { VersUn: true } relation)
                return ErreurMoteur.Requete($"chemin « {chemin} » : « {segments[i - 1]} » n'est pas une relation vers un enregistrement");
            courante = Modele.Entite(relation.Target);
            var nom = segments[i];
            if (nom == "id") return i == segments.Length - 1 ? null : ErreurMoteur.Requete($"chemin « {chemin} » invalide");
            membre = courante.Membre(nom);
            if (membre is null || membre.Hidden)
                return ErreurMoteur.Requete($"« {nom} » n'est pas un attribut de « {courante.Name} »");
            var roles = Droits.RolesSur(Modele, op.Session, courante);
            bool lisible;
            if (roles.Count > 0)
                lisible = (partout ? Droits.NiveauPartout(roles, nom) : Droits.NiveauEntite(roles, nom)) >= Niveau.Lecture;
            else
                lisible = membre is Relation || nom == courante.Display;
            if (!lisible) return ErreurMoteur.Interdit($"« {chemin} » n'est pas lisible");
        }
        return null;
    }

    // ------------------------------------------------------------------ valeurs par défaut

    /// <summary>
    /// <c>GET …/defaults</c> : pour chaque membre non caché, non calculé, porté par l'entité, sa valeur par défaut
    /// (état initial pour l'attribut d'état ; expressions évaluées pour l'utilisateur, dans l'ordre des membres,
    /// chacune voyant les précédentes) ; une relation servie <c>{ id, _display }</c>. Exige le droit de création.
    /// Plus <c>_allowed</c> d'un enregistrement neuf : <c>{ create, transitions, unavailable }</c>.
    /// </summary>
    public Objet Defauts(Session session, string entite) => Executer(session, op =>
    {
        var e = EntiteConnue(entite);
        var roles = ExigerAcces(op, e);
        if (!op.Session.EstSysteme && !roles.Any(r => r.Droit.Create))
            throw ErreurMoteur.Interdit($"vous ne pouvez pas créer de {Minuscule(e.Label.Singular)}");
        var brouillon = new EnregistrementStocke { Id = Guid.Empty.ToString("D") };
        var resultat = new Objet();
        foreach (var membre in e.Membres)
        {
            if (membre.Hidden || membre is Attribut { EstCalcule: true }) continue;
            if (membre is Relation r && (r.Cardinalite == "oneToMany" || !Porteur.PorteLaRelation(e, r))) continue;
            var valeur = Defaut(op, e, membre, brouillon);
            brouillon.Valeurs[membre.Name] = valeur;
            resultat[membre.Name] = membre switch
            {
                Relation { VersUn: true } rel => valeur is string id ? Lien(op.Vue(Modele.Entite(rel.Target), id)) : null,
                Relation rel => valeur is IEnumerable<object?> ids
                    ? ids.OfType<string>().Select(id => (object?)Lien(op.Vue(Modele.Entite(rel.Target), id))).Where(l => l is not null).ToList()
                    : null,
                Attribut { Type: "file" or "image" } => valeur is string f ? op.Magasin.Fichier(f) : null,
                _ => valeur,
            };
        }
        // Permissions d'un enregistrement neuf, à l'état initial (contrat d'API, « Valeurs par défaut »).
        var (transitions, indisponibles) = Processus.PermissionsCreation(op, e, roles);
        resultat["_allowed"] = new Objet
        {
            ["create"] = true,
            ["transitions"] = transitions.Cast<object?>().ToList(),
            ["unavailable"] = indisponibles,
        };
        return resultat;
    });

    /// <summary>
    /// Valeur par défaut d'un membre pour un brouillon : état initial du workflow, valeur littérale, ou expression
    /// évaluée sur le brouillon (une vue rendue pour une relation devient son identifiant) ; un booléen obligatoire
    /// sans défaut vaut <c>false</c>.
    /// </summary>
    internal object? Defaut(Operation op, Entite entite, Membre membre, EnregistrementStocke brouillon)
    {
        if (membre is Attribut { State: true })
        {
            var workflow = Modele.Workflows.FirstOrDefault(w => entite.Workflows.Contains(w.Id) && w.StateField == membre.Name);
            if (workflow is not null) return workflow.Initial;
        }
        object? valeur = null;
        if (membre.Default is { } defaut)
        {
            valeur = defaut.EstCalcule
                ? op.Evaluer(defaut.Expr, op.VueDe(entite, brouillon))
                : Valeurs.DepuisJson(defaut.Valeur);
            valeur = membre switch
            {
                Relation { VersUn: true } => valeur switch { Vue v => v.Id, IReadOnlyDictionary<string, object?> d => d.GetValueOrDefault("id"), string s => s, _ => null },
                Relation => (valeur as IEnumerable<object?> ?? []).Select(x => x switch { Vue v => v.Id, IReadOnlyDictionary<string, object?> d => d.GetValueOrDefault("id"), _ => x }).ToList(),
                Attribut a => NormaliserDefaut(a, valeur),
                _ => valeur,
            };
        }
        if (valeur is null && membre is Attribut { Type: "boolean", Required: true }) return false;
        return valeur;
    }

    /// <summary>Une valeur par défaut calculée prend la forme rangée de son type (date-heure ramenée en UTC, heure à la seconde).</summary>
    private object? NormaliserDefaut(Attribut a, object? valeur) => (a.Type, valeur) switch
    {
        ("datetime", string s) when Temps.LireInstant(s, Fuseau) is { } i => Temps.EcrireInstantServi(i),
        ("time", string s) when Temps.LireHeure(s) is { } h => Temps.EcrireHeureServie(h),
        _ => valeur,
    };

    // ------------------------------------------------------------------ listes

    /// <summary><c>GET /api/data/{module}/{Entité}</c> (docs/execution.md, « Listes »).</summary>
    public Objet Lister(Session session, string entite, ParametresListe parametres) => Executer(session, op =>
    {
        var e = EntiteConnue(entite);
        // Un filtre qui n'est pas du JSON se refuse à la lecture de la requête, avant les droits (contrat-api.md).
        if (!string.IsNullOrEmpty(parametres.Filter)) LireFiltre(parametres.Filter);
        return ListerDans(op, e, parametres, null);
    });

    /// <summary>
    /// <c>GET /api/data/{module}/{Entité}/{id}/{relation}</c> : les enregistrements liés (relation vers plusieurs),
    /// avec le même filtrage de droits que la liste de l'entité cible.
    /// </summary>
    public Objet ListerRelation(Session session, string entite, string id, string relation, ParametresListe parametres) => Executer(session, op =>
    {
        var e = EntiteConnue(entite);
        ExigerAcces(op, e);
        var acces = op.Vue(e, id) is null ? null : Droits.Acces(op, e, id);
        if (acces is not { Visible: true }) throw ErreurMoteur.Introuvable();
        if (e.Membre(relation) is not Relation { VersUn: false, Hidden: false } r)
            throw ErreurMoteur.Introuvable($"« {relation} » n'est pas une relation vers plusieurs éléments de « {e.Name} »");
        if (acces.NiveauDe(r.Name) < Niveau.Lecture) throw ErreurMoteur.Interdit($"vous n'avez pas accès à « {r.Label} »");
        if (!string.IsNullOrEmpty(parametres.Filter)) LireFiltre(parametres.Filter);
        var cible = Modele.Entite(r.Target);
        var lies = Porteur.PorteLaRelation(e, r) && r.Cardinalite == "manyToMany"
            ? (op.Vue(e, id)!.Enregistrement.Valeur(r.Name) as IEnumerable<object?> ?? []).OfType<string>().ToList()
            : op.Magasin.Lies(e, r, id);
        return ListerDans(op, cible, parametres, lies);
    });

    private Objet ListerDans(Operation op, Entite e, ParametresListe p, IReadOnlyList<string>? restreindre)
    {
        var roles = ExigerAcces(op, e);
        JsonObject? tableau = null;
        if (!string.IsNullOrEmpty(p.Screen)) tableau = TableauDeLEcran(op, e, p.Screen);

        var requete = new RequeteSql(e);
        var traducteur = op.Traducteur();
        var conditions = new List<string> { Droits.Visibilite(op, e, requete) };
        if (restreindre is not null)
            conditions.Add($"{requete.Alias}.\"id\" = ANY({requete.Parametre(restreindre.Select(i => IdentifiantRecu.Lire(i, out var g) ? g : Guid.Empty).ToArray(), NpgsqlDbType.Array | NpgsqlDbType.Uuid)})");
        var filtresEnMemoire = new List<JsonNode?>();
        if (tableau?["filter"] is JsonValue regleEcran && regleEcran.TryGetValue<string>(out var regle))
            AjouterFiltre(traducteur, requete, new JsonObject { ["rule"] = regle }, conditions, filtresEnMemoire);
        // filter=null vaut l'absence de filtre (contrat-api.md, « Lecture du paramètre filter »).
        if (!string.IsNullOrEmpty(p.Filter) && LireFiltre(p.Filter) is { } filtreAppelant)
        {
            ControlerFiltre(op, e, roles, filtreAppelant, partout: false);
            ControlerSousEnsemble(filtreAppelant, "d'une liste");
            AjouterFiltre(traducteur, requete, filtreAppelant, conditions, filtresEnMemoire);
        }

        // Recherche simple.
        var enMemoire = filtresEnMemoire.Count > 0;
        List<string>? cheminsRecherche = null;
        // Une recherche vide vaut l'absence de recherche ; tout autre texte, blancs compris, est cherché tel quel.
        if (!string.IsNullOrEmpty(p.Q) && p.Q.Contains('\0'))
            // Aucun texte rangé ne contient U+0000 (refusé à l'écriture) : la recherche ne trouve rien.
            conditions.Add("FALSE");
        else if (!string.IsNullOrEmpty(p.Q))
        {
            cheminsRecherche = CheminsDeRecherche(e, tableau);
            var recherche = ConditionDeRecherche(op, e, roles, requete, traducteur, cheminsRecherche, p.Q!);
            if (recherche is null) enMemoire = true;
            else conditions.Add(recherche);
        }

        // Tri.
        var cles = string.IsNullOrWhiteSpace(p.Sort)
            ? (tableau?["sort"] as JsonArray)?.Select(n => n!.GetValue<string>()).ToList() ?? []
            : p.Sort!.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList();
        var tri = new List<(string Chemin, bool Descendant)>();
        foreach (var cle in cles)
        {
            var descendant = cle.StartsWith('-');
            var chemin = descendant ? cle[1..] : cle;
            ControlerChemin(op, e, roles, chemin, partout: false, "tri");
            tri.Add((chemin, descendant));
        }
        string? ordre = null;
        if (!enMemoire && tri.Count > 0)
        {
            ordre = OrdreSql(traducteur, requete, e, tri);
            if (ordre is null) enMemoire = true;
        }

        var page = ParametresListe.LirePage(p.Page);
        var taille = ParametresListe.LireTaille(p.Size);
        var condition = string.Join(" AND ", conditions.Select(c => $"({c})"));
        List<string> ids;
        long total;
        if (!enMemoire)
        {
            total = op.Magasin.Compter(requete, condition);
            ids = op.Magasin.Identifiants(requete, condition, ordre, taille, (page - 1) * taille);
        }
        else
        {
            var candidats = CandidatsEnMemoire(op, requete, condition);
            var vues = op.Vues(e, candidats);
            IEnumerable<Vue> retenues = vues;
            foreach (var filtre in filtresEnMemoire)
            {
                var (expr, parametres) = Operation.ExpressionDeFiltre(filtre);
                retenues = retenues.Where(v => Evaluateur.Verite(op.Evaluer(expr, v, parametres))).ToList();
            }
            if (cheminsRecherche is not null)
            {
                var acces = Droits.Acces(op, e, retenues.Select(v => v.Id).ToList());
                retenues = retenues.Where(v => cheminsRecherche.Any(c =>
                    acces[v.Id].NiveauDe(c.Split('.')[0]) >= Niveau.Lecture
                    && SuiteIllisible(op, e, c, partout: false) is null
                    && ValeurDeRecherche(Evaluateur.LireVariable(c, new Portee(v))) is { } texte
                    && Evaluateur.Contient(texte, p.Q!))).ToList();
            }
            var liste = retenues.ToList();
            if (tri.Count > 0)
            {
                var valeurs = liste.ToDictionary(v => v.Id, v => tri.Select(t => ValeurDeTri(e, t.Chemin, v)).ToArray(), StringComparer.Ordinal);
                liste = liste.Order(Comparer<Vue>.Create((a, b) =>
                {
                    for (var i = 0; i < tri.Count; i++)
                    {
                        var c = Comparaison.AvecSens(valeurs[a.Id][i], valeurs[b.Id][i], tri[i].Descendant);
                        if (c != 0) return c;
                    }
                    return a.Enregistrement.Ordre.CompareTo(b.Enregistrement.Ordre);
                })).ToList();
            }
            total = liste.Count;
            ids = liste.Skip((int)Math.Min(int.MaxValue, (page - 1) * taille)).Take(taille).Select(v => v.Id).ToList();
        }

        var champs = Champs.Lire(p.Fields);
        var accesPage = Droits.Acces(op, e, ids);
        var items = op.Vues(e, ids).Select(v => (object?)Presenter(op, e, v, accesPage[v.Id], champs)).ToList();
        return new Objet { ["items"] = items, ["page"] = (decimal)page, ["size"] = (decimal)taille, ["total"] = (decimal)total };
    }

    private static void AjouterFiltre(TraducteurFiltres traducteur, RequeteSql requete, JsonNode? filtre, List<string> conditions, List<JsonNode?> enMemoire)
    {
        try
        {
            conditions.Add(traducteur.Traduire(requete, filtre));
        }
        catch (ErreurFiltre e) when (e.AttributCalcule)
        {
            enMemoire.Add(filtre);
        }
        catch (ErreurFiltre e)
        {
            throw ErreurMoteur.Requete($"filter : {e.Message}");
        }
    }

    /// <summary>Filtre de la requête hors du sous-ensemble traduisible (docs/expressions.md) : <c>400</c>, qui nomme l'opérateur.</summary>
    internal static void ControlerSousEnsemble(JsonNode? filtre, string ou)
    {
        if (SousEnsembleTraduisible.OperateursHors(filtre) is [var premier, ..])
            throw ErreurMoteur.Requete($"filtre : « {premier} » ne peut pas servir dans le filtre {ou} (docs/expressions.md)");
    }

    internal static JsonNode? LireFiltre(string texte)
    {
        JsonNode? filtre;
        try
        {
            filtre = Valeurs.LireNoeud(texte);
        }
        catch (JsonException)
        {
            throw ErreurMoteur.Requete("filter : expression JSON illisible");
        }
        if (ContientNul(filtre)) throw ErreurMoteur.Requete("filter : le caractère U+0000 n'est pas admis");
        return filtre;
    }

    /// <summary>Une chaîne du filtre (clé ou valeur) contient-elle U+0000, qu'une base PostgreSQL ne peut pas comparer ?</summary>
    private static bool ContientNul(JsonNode? noeud) => noeud switch
    {
        JsonObject o => o.Any(p => p.Key.Contains('\0') || ContientNul(p.Value)),
        JsonArray a => a.Any(ContientNul),
        JsonValue v => v.TryGetValue<string>(out var s) && s.Contains('\0'),
        _ => false,
    };

    /// <summary>Candidats d'une liste ou d'un agrégat calculé en mémoire : au plus <see cref="MaxCandidatsEnMemoire"/>.</summary>
    internal List<string> CandidatsEnMemoire(Operation op, RequeteSql requete, string condition)
    {
        if (op.Magasin.Compter(requete, condition) > MaxCandidatsEnMemoire)
            throw ErreurMoteur.Requete($"plus de {MaxCandidatsEnMemoire} enregistrements à examiner en mémoire (attribut calculé) : filtrez davantage");
        return op.Magasin.Identifiants(requete, condition);
    }

    /// <summary>Le tableau de l'écran donné par <c>screen</c> qui affiche l'entité (<c>404</c> écran inconnu, <c>403</c> fonctionnalité fermée).</summary>
    private JsonObject? TableauDeLEcran(Operation op, Entite e, string reference)
    {
        if (!Modele.Ecrans.TryGetValue(reference, out var ecran)) throw ErreurMoteur.Introuvable($"écran inconnu : {reference}");
        if (!op.Session.EstSysteme && !Droits.Fonctionnalites(Modele, op.Session).Contains(ecran.Feature))
            throw ErreurMoteur.Interdit($"vous n'avez pas accès à l'écran « {ecran.Title ?? ecran.Id} »");
        foreach (var noeud in Noeuds(ecran.Content))
        {
            if (noeud["bind"] is not JsonArray || noeud.ContainsKey("relation")) continue;
            var entite = noeud["entity"]?.GetValue<string>() ?? ecran.Entity;
            if (entite == e.Reference) return noeud;
        }
        return null;
    }

    /// <summary>Corps des nœuds d'un contenu wf, en profondeur (descendu par <c>content</c> et <c>slots</c>).</summary>
    internal static IEnumerable<JsonObject> Noeuds(JsonNode? contenu)
    {
        switch (contenu)
        {
            case JsonArray liste:
                foreach (var element in liste)
                    foreach (var n in Noeuds(element)) yield return n;
                break;
            case JsonObject { Count: 1 } noeud when noeud.First().Value is JsonObject corps:
                yield return corps;
                foreach (var n in Noeuds(corps["content"])) yield return n;
                if (corps["slots"] is JsonObject slots)
                    foreach (var (_, valeur) in slots)
                        foreach (var n in Noeuds(valeur)) yield return n;
                break;
        }
    }

    /// <summary>
    /// Contrôle des chemins cités par un filtre de l'appelant : premier membre connu (<c>400</c>) et lisible
    /// (<c>403</c>, par un rôle, ou par chacun si <paramref name="partout"/>), puis la suite du chemin. Le corps
    /// d'une règle appelée n'est pas contrôlé (les règles voient tout).
    /// </summary>
    internal void ControlerFiltre(Operation op, Entite e, IReadOnlyList<RoleSurEntite> roles, JsonNode? filtre, bool partout)
    {
        var chemins = new List<string>();
        Variables(filtre, chemins);
        var inconnus = chemins.Where(c => c.Length > 0 && c != "id" && !Connu(e, c.Split('.')[0])).ToList();
        // Attribut inconnu (400) avant illisible (403) dans une liste ; un agrégat contrôle d'abord la lisibilité
        // des membres connus, puis les inconnus (contrat d'API, « Agrégat »).
        if (!partout && inconnus.Count > 0) throw Inconnu(e, inconnus[0].Split('.')[0], "filter");
        foreach (var chemin in chemins.Where(c => c.Length > 0 && c != "id" && Connu(e, c.Split('.')[0])))
            ControlerPremier(op, e, roles, chemin.Split('.')[0], partout, "filter");
        if (inconnus.Count > 0) throw Inconnu(e, inconnus[0].Split('.')[0], "filter");
        foreach (var chemin in chemins.Where(c => c.Contains('.')))
            if (SuiteIllisible(op, e, chemin, partout) is { } refus) throw refus;
    }

    private static bool Connu(Entite e, string nom) => e.Membre(nom) is { Hidden: false };

    private static ErreurMoteur Inconnu(Entite e, string nom, string parametre) =>
        ErreurMoteur.Requete($"{parametre} : « {nom} » n'est pas un attribut de « {e.Name} »");

    private void ControlerPremier(Operation op, Entite e, IReadOnlyList<RoleSurEntite> roles, string nom, bool partout, string parametre)
    {
        if (op.Session.EstSysteme || nom == "id") return;
        var niveau = partout ? Droits.NiveauPartout(roles, nom) : Droits.NiveauEntite(roles, nom);
        if (niveau < Niveau.Lecture) throw ErreurMoteur.Interdit($"{parametre} : « {nom} » n'est pas lisible");
    }

    /// <summary>Un chemin de tri (ou de colonne) : premier membre connu (<c>400</c>) et lisible (<c>403</c>), puis sa suite.</summary>
    internal void ControlerChemin(Operation op, Entite e, IReadOnlyList<RoleSurEntite> roles, string chemin, bool partout, string parametre)
    {
        var premier = chemin.Split('.')[0];
        if (premier != "id" && !Connu(e, premier)) throw Inconnu(e, premier, parametre);
        ControlerPremier(op, e, roles, premier, partout, parametre);
        if (SuiteIllisible(op, e, chemin, partout) is { } refus) throw refus;
    }

    /// <summary>Chemins des variables d'une expression, hors corps des opérateurs de liste et hors noms de champ passés à une règle.</summary>
    internal static void Variables(JsonNode? expression, List<string> chemins)
    {
        switch (expression)
        {
            case JsonArray liste:
                foreach (var e in liste) Variables(e, chemins);
                break;
            case JsonObject { Count: 1 } objet:
            {
                var (op, argument) = objet.First();
                if (op == "var")
                {
                    var nom = argument is JsonArray a ? a.FirstOrDefault() : argument;
                    if (nom is JsonValue v && v.TryGetValue<string>(out var s)) chemins.Add(s);
                    else if (nom is null) chemins.Add("");
                    return;
                }
                if (op == "rule")
                {
                    if (argument is JsonArray { Count: 2 } appel && appel[1] is JsonObject parametres)
                        foreach (var (_, valeur) in parametres)
                            if (valeur is not JsonValue) Variables(valeur, chemins);
                    return;
                }
                if (Operateurs.DeListe.Contains(op))
                {
                    var args = Operateurs.Arguments(op, argument);
                    if (args.Count > 0) Variables(args[0], chemins);
                    return;
                }
                Variables(argument, chemins);
                break;
            }
        }
    }

    /// <summary>Chemins de la recherche simple : <c>search</c> du tableau de l'écran, sinon <c>display</c> et les attributs <c>text</c> non calculés.</summary>
    private static List<string> CheminsDeRecherche(Entite e, JsonObject? tableau)
    {
        if (tableau?["search"] is JsonArray recherche) return recherche.Select(n => n!.GetValue<string>()).ToList();
        var chemins = new List<string>();
        if (e.Display is not null) chemins.Add(e.Display);
        foreach (var a in e.Attributs.Where(a => a is { Type: "text", EstCalcule: false, Hidden: false } && a.Name != e.Display)) chemins.Add(a.Name);
        return chemins;
    }

    /// <summary>
    /// Condition SQL de la recherche simple (« contient », sans tenir compte de la casse) sur des chemins ; un
    /// chemin illisible pour l'enregistrement est ignoré. <c>null</c> si un chemin demande le calcul en mémoire.
    /// </summary>
    private string? ConditionDeRecherche(Operation op, Entite e, IReadOnlyList<RoleSurEntite> roles, RequeteSql requete,
        TraducteurFiltres traducteur, List<string> chemins, string q)
    {
        var parties = new List<string>();
        string? parametre = null;
        foreach (var chemin in chemins)
        {
            var premier = chemin.Split('.')[0];
            if (e.Membre(premier) is null || SuiteIllisible(op, e, chemin, partout: false) is not null) continue;
            var cheminTexte = CheminAffiche(e, chemin);
            if (cheminTexte is null) return null;
            (string Sql, Famille Famille) colonne;
            try
            {
                colonne = traducteur.ColonneDe(requete, cheminTexte);
            }
            catch (ErreurFiltre f) when (f.AttributCalcule)
            {
                return null;
            }
            catch (ErreurFiltre)
            {
                continue;
            }
            if (colonne.Famille != Famille.Texte) continue;
            parametre ??= requete.Parametre(q, NpgsqlDbType.Text);
            var lisible = LisibleParEnregistrement(op, e, roles, requete, premier);
            parties.Add($"(COALESCE(strpos(lower({colonne.Sql}), lower({parametre})) > 0, FALSE) AND {lisible})");
        }
        return parties.Count == 0 ? "FALSE" : "(" + string.Join(" OR ", parties) + ")";
    }

    /// <summary>Condition « le membre est lisible pour cet enregistrement » : un rôle qui le voit le lit, ou l'utilisateur est approbateur.</summary>
    private static string LisibleParEnregistrement(Operation op, Entite e, IReadOnlyList<RoleSurEntite> roles, RequeteSql requete, string membre)
    {
        if (op.Session.EstSysteme || roles.All(r => r.NiveauDe(membre) >= Niveau.Lecture)) return "TRUE";
        var parties = roles.Where(r => r.NiveauDe(membre) >= Niveau.Lecture).Select(r => Droits.ConditionDuRole(op, requete, r)).ToList();
        if (op.Moteur.Processus.ConditionApprobateur(op, requete) is { } approbateur) parties.Add(approbateur);
        return parties.Count == 0 ? "FALSE" : "(" + string.Join(" OR ", parties) + ")";
    }

    /// <summary>Chemin du texte affiché : une relation se lit sur l'attribut d'affichage de sa cible (stocké), sinon <c>null</c> (calcul en mémoire).</summary>
    private string? CheminAffiche(Entite e, string chemin)
    {
        var courante = e;
        Membre? membre = null;
        foreach (var segment in chemin.Split('.'))
        {
            membre = courante.Membre(segment);
            if (membre is Relation { VersUn: true } r) courante = Modele.Entite(r.Target);
        }
        if (membre is not Relation { VersUn: true }) return membre is Relation ? null : chemin;
        if (courante.Display is null || courante.Membre(courante.Display) is not Attribut { EstCalcule: false }) return null;
        return $"{chemin}.{courante.Display}";
    }

    private static string? ValeurDeRecherche(object? valeur) => valeur switch
    {
        string s => s,
        Vue v => v["_display"] as string,
        _ => null,
    };

    /// <summary>ORDER BY d'un tri de liste, ou <c>null</c> s'il faut trier en mémoire (attribut calculé, affichage calculé).</summary>
    private string? OrdreSql(TraducteurFiltres traducteur, RequeteSql requete, Entite e, List<(string Chemin, bool Descendant)> tri)
    {
        var parties = new List<string>();
        foreach (var (chemin, descendant) in tri)
        {
            var affiche = CheminAffiche(e, chemin);
            if (affiche is null) return null;
            (string Sql, Famille Famille) colonne;
            try
            {
                colonne = traducteur.ColonneDe(requete, affiche);
            }
            catch (ErreurFiltre f) when (f.AttributCalcule)
            {
                return null;
            }
            catch (ErreurFiltre f)
            {
                throw ErreurMoteur.Requete($"tri : {f.Message}");
            }
            var sens = descendant ? "DESC" : "ASC";
            if (colonne.Famille == Famille.Texte)
            {
                parties.Add($"{colonne.Sql} COLLATE \"{SchemaSql.Collation}\" {sens} NULLS LAST");
                parties.Add($"{colonne.Sql} COLLATE \"C\" {sens}");
            }
            else parties.Add($"{colonne.Sql} {sens} NULLS LAST");
        }
        return string.Join(", ", parties);
    }

    /// <summary>Valeur de tri en mémoire : une relation par son affichage, une énumération par son code.</summary>
    private static object? ValeurDeTri(Entite e, string chemin, Vue vue) => Evaluateur.LireVariable(chemin, new Portee(vue)) switch
    {
        Vue v => v["_display"],
        IReadOnlyList<object?> => null,
        var x => x,
    };
}
