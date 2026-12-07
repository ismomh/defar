using System.Text.Json.Nodes;
using Defar.Socle.Donnees;
using Defar.Socle.Expressions;
using Defar.Socle.Json;
using Defar.Socle.Modele;

namespace Defar.Socle.Moteur;

// Écritures (docs/execution.md, « Écriture » ; docs/contrat-api.md, « Ordre des contrôles en écriture ») :
// création, modification, suppression, validation sans enregistrement.
public sealed partial class MoteurDonnees
{
    /// <summary>Corps d'une écriture lu et converti : valeurs reçues (dans l'ordre du corps), erreurs <c>format</c> mises de côté.</summary>
    internal sealed class Corps
    {
        public List<(Membre Membre, object? Valeur)> Recus { get; } = [];
        public Dictionary<string, JsonNode?> Compositions { get; } = new(StringComparer.Ordinal);
        public List<ErreurChamp> Formats { get; } = [];
        public HashSet<string> MalFormes { get; } = new(StringComparer.Ordinal);

        public bool ARecu(string membre) => Recus.Any(r => r.Membre.Name == membre) || Compositions.ContainsKey(membre);
    }

    /// <summary>
    /// Lit le corps d'une écriture : un membre inconnu ou caché est refusé (<c>400</c>), de même que le côté non
    /// porteur d'une relation à la modification (ignoré à la création, sauf valeur mal formée) ; <c>id</c> et les propriétés <c>_…</c> sont ignorés ; une valeur mal formée donne une
    /// erreur <c>format</c> mise de côté. <paramref name="lienIgnore"/> : le lien d'un enfant vers son parent.
    /// </summary>
    internal Corps LireCorps(Operation op, Entite e, JsonObject? corps, string? lienIgnore = null, bool enfant = false, bool creation = false)
    {
        var resultat = new Corps();
        foreach (var (nom, noeud) in corps ?? [])
        {
            if (nom == "id" || nom.StartsWith('_') || nom == lienIgnore) continue;
            var membre = e.Membre(nom);
            if (membre is null || membre.Hidden)
                throw ErreurMoteur.Requete($"« {nom} » n'est ni un attribut ni une relation de « {e.Name} »");
            // Un enfant de composition renvoyé tel qu'il a été lu porte ses attributs calculés : ils sont ignorés.
            if (enfant && membre is Attribut { EstCalcule: true }) continue;
            if (membre is Relation { Composition: true } composition)
            {
                var forme = noeud is null || noeud is JsonArray liste && liste.All(l => l is JsonObject) || composition.VersUn && noeud is JsonObject;
                if (!forme)
                {
                    resultat.Formats.Add(new ErreurChamp(nom, "format", $"« {membre.Label} » : une liste d'enregistrements est attendue"));
                    resultat.MalFormes.Add(nom);
                    continue;
                }
                resultat.Compositions[nom] = noeud;
                continue;
            }
            if (membre is Relation relation && !Porteur.PorteLaRelation(e, relation))
            {
                // À la création, le côté non porteur reçu est ignoré (une valeur mal formée reste une erreur format) ;
                // à la modification, il est refusé (docs/execution.md, « Écriture »).
                if (creation)
                {
                    if (Convertir(op, membre, noeud, out _) is { } malForme)
                    {
                        resultat.Formats.Add(new ErreurChamp(nom, "format", $"« {membre.Label} » : {malForme}"));
                        resultat.MalFormes.Add(nom);
                    }
                    continue;
                }
                throw ErreurMoteur.Requete($"« {membre.Label} » ne s'écrit pas depuis « {e.Name} » : il se renseigne sur « {Modele.Entite(relation.Target).Name} »");
            }
            if (Convertir(op, membre, noeud, out var valeur) is { } message)
            {
                resultat.Formats.Add(new ErreurChamp(nom, "format", $"« {membre.Label} » : {message}"));
                resultat.MalFormes.Add(nom);
                continue;
            }
            resultat.Recus.Add((membre, valeur));
        }
        return resultat;
    }

    /// <summary>
    /// Conversion d'une valeur reçue selon le type du membre ; rend le message d'une valeur mal formée, sinon
    /// <c>null</c>. Une chaîne vide vaut <c>null</c>, sauf pour un texte.
    /// </summary>
    internal string? Convertir(Operation op, Membre membre, JsonNode? noeud, out object? valeur)
    {
        valeur = null;
        object? brut;
        try
        {
            brut = Valeurs.DepuisJson(noeud);
        }
        catch (ErreurDepassement)
        {
            return "un nombre est attendu";
        }
        if (brut is null) return null;
        if (membre is Relation relation)
        {
            if (relation.VersUn)
            {
                if (Identifiant(brut) is not { } id) return "un enregistrement se désigne par son identifiant";
                valeur = id.Length == 0 ? null : id;
                return null;
            }
            if (brut is not IReadOnlyList<object?> liste) return "une liste d'enregistrements est attendue";
            var ids = new List<object?>();
            foreach (var element in liste)
            {
                if (Identifiant(element) is not { } id || id.Length == 0) return "un enregistrement se désigne par son identifiant";
                ids.Add(id);
            }
            valeur = ids;
            return null;
        }
        var a = (Attribut)membre;
        if (brut is "" && a.Type is not ("text" or "email" or "phone" or "url" or "enum")) return null;
        switch (a.Type)
        {
            case "integer":
                if (brut is not decimal n) return "un nombre est attendu";
                if (n != decimal.Truncate(n)) return "un nombre entier est attendu";
                // Colonne bigint : au-delà, la valeur est mal formée (docs/contrat-api.md, « Principes »).
                if (n < long.MinValue || n > long.MaxValue) return "nombre entier hors de portée";
                valeur = decimal.Truncate(n);
                return null;
            case "decimal" or "amount":
                if (brut is not decimal d) return "un nombre est attendu";
                valeur = d;
                return null;
            case "boolean":
                if (brut is not bool b) return "vrai ou faux est attendu";
                valeur = b;
                return null;
            case "date":
                if (brut is not string sd || Temps.LireDate(sd) is not { } date) return "une date est attendue (ex. 2027-01-11)";
                valeur = Temps.EcrireDate(date);
                return null;
            case "datetime":
                if (brut is not string si || Temps.LireInstant(si, Fuseau) is not { } instant)
                    return "une date et une heure sont attendues (ex. 2027-01-11T09:00)";
                valeur = Temps.EcrireInstantServi(instant);
                return null;
            case "time":
                if (brut is not string sh || Temps.LireHeure(sh) is not { } heure) return "une heure est attendue (ex. 09:00)";
                valeur = Temps.EcrireHeureServie(heure);
                return null;
            case "file" or "image":
                if (Identifiant(brut) is not { } fichier || fichier.Length == 0) return "un fichier se désigne par son identifiant";
                if (op.Magasin.Fichier(fichier) is null) return "le fichier n'a pas été déposé";
                valeur = fichier;
                return null;
            default:
                if (brut is not string texte) return "un texte est attendu";
                if (texte.Contains('\0')) return "le caractère U+0000 n'est pas admis";
                valeur = texte;
                return null;
        }
    }

    private static string? Identifiant(object? valeur) => valeur switch
    {
        string s => s,
        IReadOnlyDictionary<string, object?> o => o.GetValueOrDefault("id") as string,
        _ => null,
    };

    /// <summary>Niveau qu'un rôle avec <c>create</c> donne à un membre (saisie à la création).</summary>
    private static Niveau NiveauALaCreation(IReadOnlyList<RoleSurEntite> roles, string membre)
    {
        var createurs = roles.Where(r => r.Droit.Create).ToList();
        return createurs.Count == 0 ? Niveau.Aucun : createurs.Max(r => r.NiveauDe(membre));
    }

    /// <summary>Copie d'un enregistrement à ranger : une valeur qui ne peut pas entrer dans la base (code inconnu, doublon d'une valeur unique) y est rangée vide ; elle a donné une erreur et l'écriture sera annulée.</summary>
    private EnregistrementStocke ARanger(Operation op, Entite e, EnregistrementStocke enregistrement)
    {
        var copie = enregistrement.Copie();
        foreach (var a in e.Attributs.Where(a => !a.EstCalcule))
        {
            var valeur = copie.Valeur(a.Name);
            if (valeur is null) continue;
            if (a.Type == "enum" && (a.Enum is null || !Modele.Enums.TryGetValue(a.Enum, out var en) || !en.Values.Any(v => v.Code == valeur as string)))
                copie.Valeurs[a.Name] = null;
            else if (a.Options.Unique && op.Magasin.ExisteAutre(e, [(a, valeur)], enregistrement.Id))
                copie.Valeurs[a.Name] = null;
        }
        return copie;
    }

    private void Inserer(Operation op, Entite e, EnregistrementStocke enregistrement)
    {
        var rangee = ARanger(op, e, enregistrement);
        op.Magasin.Inserer(e, rangee);
        enregistrement.Ordre = rangee.Ordre;
        op.Oublier();
    }

    private void MettreAJour(Operation op, Entite e, EnregistrementStocke enregistrement)
    {
        op.Magasin.MettreAJour(e, ARanger(op, e, enregistrement));
        op.Oublier();
    }

    private static void Auditer(Operation op, EnregistrementStocke e, bool creation)
    {
        var login = op.Session.EstSysteme ? null : op.Session.Login;
        if (creation)
        {
            e.CreePar = login;
            e.CreeLe = op.Maintenant;
        }
        e.ModifiePar = login;
        e.ModifieLe = op.Maintenant;
    }

    // ------------------------------------------------------------------ création

    /// <summary>
    /// <c>POST /api/data/{module}/{Entité}</c> : rend l'enregistrement créé tel que le voit l'utilisateur. Avec
    /// <paramref name="transition"/> (non vide), création puis transition dans la même transaction (contrat d'API,
    /// « Création suivie d'une transition ») : l'enregistrement après la transition, ou <c>{ id }</c> s'il n'est plus
    /// visible ; au moindre refus, rien n'est créé.
    /// </summary>
    public Objet Creer(Session session, string entite, JsonObject? corps, string? transition = null) => Executer(session, op =>
    {
        var e = EntiteConnue(entite);
        if (string.IsNullOrEmpty(transition))
        {
            var cree = CreerDans(op, e, corps);
            op.Magasin.ApresValidation(Processus.Livrer);
            return PresenterApresEcriture(op, e, cree);
        }
        ExigerTransitionDeLEntite(e, transition);
        var id = CreerDans(op, e, corps);
        Processus.DeclencherALaCreation(op, e, id, transition);
        op.Magasin.ApresValidation(Processus.Livrer);
        return PresenterOuIdentifiant(op, e, id);
    });

    /// <summary><c>?transition=t</c> : <c>t</c> doit nommer une transition des workflows de l'entité (<c>400</c>), contrôlé avant le droit de créer.</summary>
    private void ExigerTransitionDeLEntite(Entite e, string transition)
    {
        if (!Modele.Workflows.Where(w => e.Workflows.Contains(w.Id)).SelectMany(w => w.Transitions).Any(t => t.Id == transition))
            throw ErreurMoteur.Requete($"transition : « {transition} » n'est pas une transition de « {e.Name} »");
    }

    private Objet PresenterApresEcriture(Operation op, Entite e, string id)
    {
        op.Oublier();
        var vue = op.Vue(e, id)!;
        return Presenter(op, e, vue, Droits.Acces(op, e, id));
    }

    /// <summary>
    /// L'enregistrement tel que le voit l'utilisateur après une transition, ou <c>{ id }</c> s'il ne le voit plus
    /// (ou s'il n'existe plus).
    /// </summary>
    internal Objet PresenterOuIdentifiant(Operation op, Entite e, string id)
    {
        op.Oublier();
        var vue = op.Vue(e, id);
        var acces = vue is null ? null : Droits.Acces(op, e, id);
        return vue is not null && acces is { Visible: true } ? Presenter(op, e, vue, acces) : new Objet { ["id"] = id };
    }

    /// <summary>
    /// Réécrit un enregistrement déjà lu (version + 1, audit), puis rend les erreurs de validation des contrôles qui
    /// citent un membre changé (transitions, accords, actions <c>set</c>).
    /// </summary>
    internal List<ErreurChamp> Reecrire(Operation op, Entite e, EnregistrementStocke apres, ISet<string> changes, ISet<string>? malFormes = null)
    {
        apres.Version++;
        Auditer(op, apres, creation: false);
        MettreAJour(op, e, apres);
        return Controler(op, e, op.VueDe(e, apres), changes, malFormes ?? new HashSet<string>(StringComparer.Ordinal));
    }

    internal string CreerDans(Operation op, Entite e, JsonObject? json)
    {
        var roles = ExigerAcces(op, e);
        if (!op.Session.EstSysteme && !roles.Any(r => r.Droit.Create))
            throw ErreurMoteur.Interdit($"vous ne pouvez pas créer de {Minuscule(e.Label.Singular)}");
        var corps = LireCorps(op, e, json, creation: true);
        var brouillon = new EnregistrementStocke { Id = Guid.NewGuid().ToString("D") };
        foreach (var membre in e.Membres)
        {
            if (membre is Relation { Composition: true }) continue;
            if (membre is Relation r && (r.Cardinalite == "oneToMany" || !Porteur.PorteLaRelation(e, r))) continue;
            var recu = corps.Recus.FirstOrDefault(x => x.Membre == membre);
            var aRecu = recu.Membre is not null;
            var malForme = corps.MalFormes.Contains(membre.Name);
            if (membre is Attribut { EstCalcule: true })
            {
                if (aRecu || malForme) throw ErreurMoteur.NonModifiable($"« {membre.Label} » est calculé");
                continue;
            }
            var defaut = Defaut(op, e, membre, brouillon);
            var valeur = defaut;
            if (aRecu || malForme)
            {
                var saisissable = op.Session.EstSysteme
                    || (!membre.ReadOnly && membre is not Attribut { State: true } && NiveauALaCreation(roles, membre.Name) >= Niveau.Ecriture);
                if (!saisissable && (malForme || !Valeurs.EgalesJson(recu.Valeur, defaut)))
                    throw ErreurMoteur.NonModifiable($"« {membre.Label} » ne se saisit pas");
                if (aRecu) valeur = recu.Valeur;
            }
            brouillon.Valeurs[membre.Name] = valeur;
        }
        Auditer(op, brouillon, creation: true);
        Inserer(op, e, brouillon);
        var erreursEnfants = EcrireCompositions(op, e, brouillon, corps, creation: true);

        var erreurs = new List<ErreurChamp>(corps.Formats);
        erreurs.AddRange(Controler(op, e, op.VueDe(e, brouillon), null, corps.MalFormes));
        erreurs.AddRange(erreursEnfants);
        if (erreurs.Count > 0) throw ErreurMoteur.Invalide(erreurs);

        if (!op.Session.EstSysteme && !Droits.Acces(op, e, brouillon.Id).Roles.Any(r => r.Droit.Create))
            throw ErreurMoteur.Interdit("cet enregistrement sortirait de votre périmètre");
        Processus.Cree(op, e, brouillon);
        return brouillon.Id;
    }

    // ------------------------------------------------------------------ compositions

    /// <summary>
    /// Écrit les compositions reçues : le tableau remplace les enfants (modifiés par <c>id</c> connu, créés sinon,
    /// supprimés s'ils manquent), au nom du système. Rend les erreurs de validation des enfants, préfixées par
    /// <c>relation.rang</c>.
    /// </summary>
    private List<ErreurChamp> EcrireCompositions(Operation op, Entite e, EnregistrementStocke parent, Corps corps, bool creation)
    {
        var erreurs = new List<ErreurChamp>();
        foreach (var (nom, noeud) in corps.Compositions)
        {
            var relation = (Relation)e.Membre(nom)!;
            var cible = Modele.Entite(relation.Target);
            var lien = relation.Inverse;
            var lignes = noeud switch
            {
                null => [],
                JsonArray liste => liste.ToList(),
                JsonObject objet when relation.VersUn => [objet],
                _ => null,
            };
            if (lignes is null) continue;
            var existants = creation ? [] : op.Magasin.Lies(e, relation, parent.Id);
            var gardes = new HashSet<string>(StringComparer.Ordinal);
            for (var i = 0; i < lignes.Count; i++)
            {
                var ligne = (JsonObject)lignes[i]!;
                var idRecu = ligne["id"] is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;
                var enfantCorps = LireCorps(op, cible, ligne, lien, enfant: true);
                List<ErreurChamp> erreursLigne;
                if (idRecu is not null && existants.Contains(idRecu) && gardes.Add(idRecu))
                    erreursLigne = ModifierEnfant(op, cible, idRecu, enfantCorps);
                else
                    erreursLigne = CreerEnfant(op, cible, lien, parent.Id, enfantCorps);
                erreurs.AddRange(erreursLigne.Select(x => x.Prefixee($"{nom}.{i}")));
            }
            foreach (var id in existants.Where(x => !gardes.Contains(x)))
                if (op.Magasin.Lire(cible, id) is { } enfant) SupprimerEnCascade(op, cible, enfant);
        }
        return erreurs;
    }

    private List<ErreurChamp> CreerEnfant(Operation op, Entite cible, string? lien, string parentId, Corps corps)
    {
        var enfant = new EnregistrementStocke { Id = Guid.NewGuid().ToString("D") };
        foreach (var membre in cible.Membres)
        {
            if (membre is Relation { Composition: true } || membre is Attribut { EstCalcule: true }) continue;
            if (membre is Relation r && (r.Cardinalite == "oneToMany" || !Porteur.PorteLaRelation(cible, r))) continue;
            if (membre.Name == lien)
            {
                enfant.Valeurs[membre.Name] = parentId;
                continue;
            }
            var recu = corps.Recus.FirstOrDefault(x => x.Membre == membre);
            enfant.Valeurs[membre.Name] = recu.Membre is not null ? recu.Valeur : Defaut(op, cible, membre, enfant);
        }
        Auditer(op, enfant, creation: true);
        Inserer(op, cible, enfant);
        var erreurs = new List<ErreurChamp>(corps.Formats);
        erreurs.AddRange(EcrireCompositions(op, cible, enfant, corps, creation: true));
        erreurs.InsertRange(corps.Formats.Count, Controler(op, cible, op.VueDe(cible, enfant), null, corps.MalFormes));
        if (erreurs.Count == 0) Processus.Cree(op, cible, enfant);
        return erreurs;
    }

    private List<ErreurChamp> ModifierEnfant(Operation op, Entite cible, string id, Corps corps)
    {
        var avant = op.Magasin.Lire(cible, id)!;
        var apres = avant.Copie();
        var changes = new HashSet<string>(StringComparer.Ordinal);
        foreach (var (membre, valeur) in corps.Recus)
        {
            if (Valeurs.EgalesJson(avant.Valeur(membre.Name), valeur)) continue;
            apres.Valeurs[membre.Name] = valeur;
            changes.Add(membre.Name);
        }
        changes.UnionWith(corps.Compositions.Keys);
        var erreurs = new List<ErreurChamp>(corps.Formats);
        if (changes.Count == 0 && corps.Formats.Count == 0) return erreurs;
        apres.Version++;
        Auditer(op, apres, creation: false);
        MettreAJour(op, cible, apres);
        var erreursEnfants = EcrireCompositions(op, cible, apres, corps, creation: false);
        erreurs.AddRange(Controler(op, cible, op.VueDe(cible, apres), changes, corps.MalFormes));
        erreurs.AddRange(erreursEnfants);
        if (erreurs.Count == 0) Processus.Modifie(op, cible, avant, apres);
        return erreurs;
    }

    // ------------------------------------------------------------------ modification

    /// <summary><c>PATCH /api/data/{module}/{Entité}/{id}</c>.</summary>
    public Objet Modifier(Session session, string entite, string id, JsonObject? corps) => Executer(session, op =>
    {
        var e = EntiteConnue(entite);
        ModifierDans(op, e, id, corps);
        op.Magasin.ApresValidation(Processus.Livrer);
        return PresenterApresEcriture(op, e, id);
    });

    /// <summary>Enregistrement existant et visible (contrôles 1 d'une modification ou d'une suppression).</summary>
    private (EnregistrementStocke Enregistrement, AccesEnregistrement Acces) Existant(Operation op, Entite e, string id)
    {
        ExigerAcces(op, e);
        // Verrou jusqu'à la fin de la transaction : deux écritures simultanées avec le même _version ne passent
        // pas toutes deux (docs/contrat-api.md, « Ordre des contrôles en écriture », 3).
        var enregistrement = op.Magasin.Lire(e, id, verrouiller: true) ?? throw ErreurMoteur.Introuvable();
        var acces = Droits.Acces(op, e, id);
        if (!acces.Visible) throw ErreurMoteur.Introuvable();
        return (enregistrement, acces);
    }

    internal void ModifierDans(Operation op, Entite e, string id, JsonObject? json)
    {
        var (avant, acces) = Existant(op, e, id);
        if (!acces.PeutModifier) throw ErreurMoteur.Interdit($"vous ne pouvez pas modifier cet enregistrement de {Minuscule(e.Label.Plural)}");
        var affichage = op.Vue(e, id)!["_display"];
        if (!op.Session.EstSysteme && !EtatModifiable(e, avant))
            throw new ErreurMoteur(409, "not-editable", $"« {affichage} » ne se modifie plus dans son état actuel");
        if (e.Behaviors.OptimisticLock && json is not null && json.ContainsKey("_version"))
        {
            var recue = Valeurs.DepuisJson(json["_version"]);
            if (recue is not decimal v || v != avant.Version)
                throw ErreurMoteur.Conflit("conflict", "cet enregistrement a été modifié entre-temps : rechargez-le");
        }
        var corps = LireCorps(op, e, json);

        bool Ecrivable(Membre membre) => op.Session.EstSysteme
            || (!membre.ReadOnly && membre is not Attribut { State: true } && membre is not Attribut { EstCalcule: true }
                && acces.NiveauDe(membre.Name) >= Niveau.Ecriture);

        // Valeurs mal formées d'abord : elles diffèrent toujours de la valeur courante.
        foreach (var nom in corps.MalFormes)
        {
            var membre = e.Membre(nom)!;
            if (!Ecrivable(membre))
                throw ErreurMoteur.NonModifiable(membre is Attribut { EstCalcule: true } ? $"« {membre.Label} » est calculé" : $"« {membre.Label} » ne se modifie pas");
        }
        var apres = avant.Copie();
        var changes = new HashSet<string>(StringComparer.Ordinal);
        var vueAvant = op.Vue(e, id)!;
        foreach (var (membre, valeur) in corps.Recus)
        {
            if (membre is Attribut { EstCalcule: true })
            {
                if (Valeurs.EgalesJson(Operation.Normaliser(ServirValeur(op, vueAvant[membre.Name])), valeur)) continue;
                throw ErreurMoteur.NonModifiable($"« {membre.Label} » est calculé");
            }
            if (Valeurs.EgalesJson(avant.Valeur(membre.Name), valeur)) continue;
            if (!Ecrivable(membre)) throw ErreurMoteur.NonModifiable($"« {membre.Label} » ne se modifie pas");
            apres.Valeurs[membre.Name] = valeur;
            changes.Add(membre.Name);
        }
        foreach (var nom in corps.Compositions.Keys)
        {
            if (!Ecrivable(e.Membre(nom)!)) throw ErreurMoteur.NonModifiable($"« {e.Membre(nom)!.Label} » ne se modifie pas");
            changes.Add(nom);
        }

        apres.Version++;
        Auditer(op, apres, creation: false);
        MettreAJour(op, e, apres);
        var erreursEnfants = EcrireCompositions(op, e, apres, corps, creation: false);
        var erreurs = new List<ErreurChamp>(corps.Formats);
        erreurs.AddRange(Controler(op, e, op.VueDe(e, apres), changes, corps.MalFormes));
        erreurs.AddRange(erreursEnfants);
        if (erreurs.Count > 0) throw ErreurMoteur.Invalide(erreurs);

        if (!op.Session.EstSysteme && !Droits.Acces(op, e, id).PeutModifier)
            throw ErreurMoteur.Interdit("cet enregistrement sortirait de votre périmètre");
        Processus.Modifie(op, e, avant, apres);
    }

    // ------------------------------------------------------------------ suppression

    /// <summary><c>DELETE /api/data/{module}/{Entité}/{id}</c>.</summary>
    public void Supprimer(Session session, string entite, string id) => Executer<object?>(session, op =>
    {
        SupprimerDans(op, EntiteConnue(entite), id);
        op.Magasin.ApresValidation(Processus.Livrer);
        return null;
    });

    internal void SupprimerDans(Operation op, Entite e, string id)
    {
        var (enregistrement, acces) = Existant(op, e, id);
        if (!acces.PeutSupprimer) throw ErreurMoteur.Interdit($"vous ne pouvez pas supprimer cet enregistrement de {Minuscule(e.Label.Plural)}");
        var affichage = op.Vue(e, id)!["_display"];
        if (!op.Session.EstSysteme && !EtatModifiable(e, enregistrement))
            throw new ErreurMoteur(409, "not-editable", $"« {affichage} » ne se supprime plus dans son état actuel");
        if (op.Magasin.Utilisateur(e, id) is { } utilisateur)
            throw ErreurMoteur.Conflit("in-use", $"« {affichage} » est utilisé par des {Minuscule(utilisateur.Label.Plural)}");
        SupprimerEnCascade(op, e, enregistrement);
    }

    /// <summary>Supprime un enregistrement et, d'abord, les enfants de ses compositions (logiquement si <c>softDelete</c>).</summary>
    internal void SupprimerEnCascade(Operation op, Entite e, EnregistrementStocke enregistrement)
    {
        foreach (var composition in e.Relations.Where(r => r.Composition))
        {
            var cible = Modele.Entite(composition.Target);
            foreach (var id in op.Magasin.Lies(e, composition, enregistrement.Id))
                if (op.Magasin.Lire(cible, id) is { } enfant) SupprimerEnCascade(op, cible, enfant);
        }
        if (e.Behaviors.SoftDelete)
        {
            enregistrement.Version++;
            Auditer(op, enregistrement, creation: false);
        }
        Processus.Supprime(op, e, enregistrement);
        op.Magasin.Supprimer(e, enregistrement, e.Behaviors.SoftDelete);
        op.Oublier();
    }

    // ------------------------------------------------------------------ validation à blanc

    /// <summary>
    /// <c>POST …/validate</c> : la création (ou, avec un <c>id</c> existant, la modification) est jouée puis
    /// entièrement annulée. Rend <c>{ errors }</c> (vide si tout est valide) ; tout autre refus est levé tel quel. Avec
    /// <paramref name="transition"/>, la création suivie de la transition (un <c>id</c> existant est refusé, <c>400</c>).
    /// </summary>
    public Objet Valider(Session session, string entite, JsonObject? corps, string? transition = null) =>
        new() { ["errors"] = ErreursDeValidation(session, entite, corps, transition).Select(x => (object?)x.VersObjet()).ToList() };

    /// <summary>Erreurs d'une validation à blanc (refus <c>422</c>), avec les membres que chacune cite.</summary>
    internal IReadOnlyList<ErreurChamp> ErreursDeValidation(Session session, string entite, JsonObject? corps, string? transition)
    {
        try
        {
            Executer<object?>(session, op =>
            {
                var e = EntiteConnue(entite);
                var id = corps?["id"] is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;
                var existant = id is not null && IdentifiantRecu.Lire(id, out _) && op.Magasin.Lire(e, id) is not null;
                if (!string.IsNullOrEmpty(transition))
                {
                    ExigerTransitionDeLEntite(e, transition);
                    if (existant)
                        throw ErreurMoteur.Requete("transition : un enregistrement existant se modifie, puis sa transition se valide à part (…/{id}/transitions/{t}/validate)");
                    var cree = CreerDans(op, e, corps);
                    Processus.DeclencherALaCreation(op, e, cree, transition);
                }
                else if (existant) ModifierDans(op, e, id!, corps);
                else CreerDans(op, e, corps);
                return null;
            }, annuler: true);
            return [];
        }
        catch (ErreurMoteur erreur) when (erreur.Statut == 422)
        {
            return erreur.Erreurs;
        }
    }
}
