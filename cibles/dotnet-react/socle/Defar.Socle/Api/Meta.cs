using System.Text.Json.Nodes;
using Defar.Socle.Json;
using Defar.Socle.Modele;
using Defar.Socle.Moteur;

namespace Defar.Socle.Api;

/// <summary>Ce qu'une session voit d'une entité dans <c>/api/meta/app</c> (et dans le document OpenAPI).</summary>
public sealed record EntiteServie(Entite Entite, string Acces, bool Creer, bool Modifier, bool Supprimer, string? CompositionDe,
    IReadOnlyList<(Membre Membre, string Acces)> Membres);

/// <summary>
/// Métadonnées servies (contrat d'API, « Métadonnées ») : <c>/api/meta/public</c>, <c>/api/meta/session</c> et
/// <c>/api/meta/app</c>, le modèle résolu <b>vu par l'utilisateur courant</b> (<c>defar-meta/1</c>). La forme est
/// celle du modèle résolu, réduite : on part du document source (<paramref name="source"/>) pour en garder l'ordre
/// des clés, et on retire ce que la session ne peut pas voir.
/// </summary>
public sealed class Meta(MoteurDonnees moteur, JsonObject source)
{
    private ModeleResolu Modele => moteur.Modele;

    /// <summary>Document source du modèle résolu (<c>defar/modele.json</c>).</summary>
    public JsonObject Source { get; } = source;

    // ------------------------------------------------------------------ /api/meta/public

    /// <summary>
    /// Anonyme : <c>name</c>, <c>label</c>, <c>version</c>, <c>locale</c>, <c>designSystem</c> (absent s'il est vide),
    /// <c>auth</c> (<c>{ mode: "essai" }</c> ou <paramref name="oidc"/>), <c>trial</c>.
    /// </summary>
    public Objet Publique(bool essai, Objet? oidc = null)
    {
        var o = Identite();
        o["auth"] = essai ? new Objet { ["mode"] = "essai" } : oidc ?? new Objet { ["mode"] = "oidc" };
        o["trial"] = essai;
        return o;
    }

    private Objet Identite()
    {
        var app = Modele.App;
        var o = new Objet { ["name"] = app.Name, ["label"] = app.Label };
        if (app.Version is not null) o["version"] = app.Version;
        if (Source["app"]?["locale"] is { } locale) o["locale"] = Valeurs.DepuisJson(locale);
        if (app.DesignSystem.Count > 0) o["designSystem"] = Valeurs.DepuisJson(app.DesignSystem);
        return o;
    }

    // ------------------------------------------------------------------ /api/meta/session

    /// <summary>
    /// Utilisateur courant : <c>id</c>, <c>login</c>, <c>label</c> (affichage de sa fiche, sinon libellé de
    /// l'annuaire), <c>description</c> (libellé de l'annuaire), rôles applicatifs et de module, entité des
    /// utilisateurs, <c>record</c>.
    /// </summary>
    public Objet Session(Session session) => moteur.Executer(session, op =>
    {
        var fiche = op.EnregistrementUtilisateur;
        // Le libellé de l'annuaire pour l'utilisateur de la requête : celui de sa session (persona à l'essai, revendication
        // « name » du jeton en production), qui fait foi même si l'annuaire partagé n'a pas encore sa dernière écriture.
        var description = session.Libelle;
        return new Objet
        {
            ["id"] = session.Identifiant ?? session.Login,
            ["login"] = session.Login,
            ["label"] = fiche is not null ? fiche["_display"] : description,
            ["description"] = description,
            ["roles"] = session.RolesApplicatifs.Cast<object?>().ToList(),
            ["moduleRoles"] = RolesDeModule(session).Cast<object?>().ToList(),
            ["userEntity"] = Modele.App.Auth.User?.Entity,
            ["record"] = fiche is null ? null : new Objet { ["id"] = fiche.Id, ["_display"] = fiche["_display"] },
        };
    });

    /// <summary>Rôles de module de la session, dans l'ordre des <c>includes</c> de ses rôles applicatifs, sans doublon.</summary>
    public IReadOnlyList<string> RolesDeModule(Session session)
    {
        var roles = new List<string>();
        foreach (var r in session.RolesApplicatifs)
            if (Modele.Roles.TryGetValue(r, out var role))
                foreach (var inclus in role.Includes.Where(i => !roles.Contains(i))) roles.Add(inclus);
        return roles;
    }

    // ------------------------------------------------------------------ entités servies

    /// <summary>
    /// Entités que la session voit, dans l'ordre du modèle : celles où un de ses rôles a un accès, et les lignes de
    /// leurs compositions (au niveau d'accès de la composition). Pour chaque membre servi : son accès, <c>write</c>
    /// seulement s'il est modifiable (ni <c>readOnly</c>, ni calculé, ni état de workflow).
    /// </summary>
    public IReadOnlyList<EntiteServie> EntitesServies(Session session)
    {
        var servies = new Dictionary<string, EntiteServie>(StringComparer.Ordinal);
        foreach (var e in Modele.Entites.Values)
        {
            var roles = Droits.RolesSur(Modele, session, e);
            if (roles.Count == 0) continue;
            var membres = new List<(Membre, string)>();
            foreach (var m in e.Membres.Where(m => !m.Hidden))
            {
                var niveau = Droits.NiveauEntite(roles, m.Name);
                if (niveau < Niveau.Lecture) continue;
                membres.Add((m, AccesMembre(m, niveau)));
            }
            servies[e.Reference] = new EntiteServie(e,
                roles.Any(r => r.Droit.Access == "write") ? "write" : "read",
                roles.Any(r => r.Droit.Create), roles.Any(r => r.Droit.Update), roles.Any(r => r.Droit.Delete), null, membres);
        }
        // Lignes des compositions, servies avec leur parent au niveau d'accès de la composition, à la suite des
        // entités servies par les rôles (parcours en largeur, comme la référence). Le lien vers le parent est
        // technique : il n'est pas servi.
        var ordre = servies.Keys.ToList();
        var aServir = new Queue<string>(ordre);
        while (aServir.Count > 0)
        {
            var parent = servies[aServir.Dequeue()];
            foreach (var (m, acces) in parent.Membres)
            {
                if (m is not Relation { Composition: true } composition || servies.ContainsKey(composition.Target)) continue;
                var enfant = Modele.Entite(composition.Target);
                var ecriture = acces == "write";
                var membres = enfant.Membres
                    .Where(x => !x.Hidden && !(x is Relation lien && lien.Target == parent.Entite.Reference
                        && (lien.Inverse == composition.Name || composition.Inverse == lien.Name)))
                    .Select(x => (x, AccesMembre(x, ecriture ? Niveau.Ecriture : Niveau.Lecture))).ToList();
                servies[enfant.Reference] = new EntiteServie(enfant, acces, ecriture, ecriture, ecriture,
                    $"{parent.Entite.Reference}.{composition.Name}", membres);
                ordre.Add(enfant.Reference);
                aServir.Enqueue(enfant.Reference);
            }
        }
        return ordre.Select(k => servies[k]).ToList();
    }

    private static string AccesMembre(Membre m, Niveau niveau) =>
        niveau >= Niveau.Ecriture && !m.ReadOnly && m is not Attribut { EstCalcule: true } && m is not Attribut { State: true } ? "write" : "read";

    // ------------------------------------------------------------------ /api/meta/app

    /// <summary>Le modèle vu par la session : <c>format</c>, <c>app</c>, <c>modules</c>, <c>menu</c>, <c>features</c>, <c>screens</c>, <c>entities</c>, <c>enums</c>, <c>workflows</c>.</summary>
    public Objet Application(Session session)
    {
        var fonctionnalites = Droits.Fonctionnalites(Modele, session);
        var servies = EntitesServies(session);
        var refsServies = servies.Select(s => s.Entite.Reference).ToHashSet(StringComparer.Ordinal);

        var o = new Objet { ["format"] = "defar-meta/1", ["app"] = Identite() };

        var modules = new Objet();
        foreach (var m in Modele.Modules.Values) modules[m.Name] = new Objet { ["label"] = m.Label };
        o["modules"] = modules;

        var menu = new List<object?>();
        foreach (var groupe in Source["menu"] as JsonArray ?? [])
        {
            var items = (groupe?["items"] as JsonArray ?? [])
                .Where(i => i?["feature"]?.GetValue<string>() is { } f && fonctionnalites.Contains(f))
                .Select(i => Valeurs.DepuisJson(i)).ToList();
            if (items.Count == 0) continue;
            menu.Add(new Objet { ["group"] = groupe!["group"]!.GetValue<string>(), ["items"] = items });
        }
        o["menu"] = menu;

        var features = new Objet();
        var ecrans = new Objet();
        foreach (var f in Modele.Fonctionnalites.Values.Where(f => fonctionnalites.Contains(f.Reference)))
        {
            var fo = new Objet { ["label"] = f.Label };
            if (f.Description is not null) fo["description"] = f.Description;
            fo["screens"] = f.Screens.Cast<object?>().ToList();
            features[f.Reference] = fo;
        }
        foreach (var (reference, ecran) in Source["screens"] as JsonObject ?? [])
        {
            if (ecran is not JsonObject e || !fonctionnalites.Contains(e["feature"]?.GetValue<string>() ?? "")) continue;
            var copie = (Objet)Valeurs.DepuisJson(e)!;
            copie["content"] = Contenu(session, Modele.Ecrans[reference].Entity, e["content"] as JsonArray ?? []);
            ecrans[reference] = copie;
        }
        o["features"] = features;
        o["screens"] = ecrans;

        var entites = new Objet();
        // Énumérations dans l'ordre où les membres servis les citent (comme la référence).
        var enumerations = new Objet();
        var sourceEnums = Source["enums"] as JsonObject ?? [];
        foreach (var s in servies)
        {
            entites[s.Entite.Reference] = EntiteMeta(s);
            foreach (var (m, _) in s.Membres)
                if (m is Attribut { Enum: { } en } && !enumerations.ContainsKey(en) && sourceEnums[en] is { } def)
                    enumerations[en] = Valeurs.DepuisJson(def);
        }
        o["entities"] = entites;
        o["enums"] = enumerations;

        var workflows = new List<object?>();
        foreach (var w in Modele.Workflows.Where(w => refsServies.Contains(w.Entity))) workflows.Add(WorkflowMeta(w));
        o["workflows"] = workflows;
        return o;
    }

    /// <summary>
    /// Contenu d'un écran vu par la session : un nœud qui porte <c>roles</c> sans aucun rôle de module de la
    /// session est retiré, comme un composant agrégé que la session ne pourrait pas calculer et un calendrier dont
    /// elle ne pourrait pas lire les dates ou les lignes. Un <c>step</c> n'est jamais retiré (il ne porte pas de rôles).
    /// </summary>
    private List<object?> Contenu(Session session, string? entiteEcran, JsonArray contenu)
    {
        var resultat = new List<object?>();
        foreach (var noeud in contenu)
        {
            if (noeud is not JsonObject o || o.Count != 1)
            {
                resultat.Add(Valeurs.DepuisJson(noeud));
                continue;
            }
            var (type, corpsNoeud) = o.First();
            if (corpsNoeud is not JsonObject corps)
            {
                resultat.Add(Valeurs.DepuisJson(noeud));
                continue;
            }
            if (corps["roles"] is JsonArray roles && roles.Count > 0
                && !roles.Any(r => r?.GetValue<string>() is { } role && session.RolesModule.Contains(role))) continue;
            var entite = corps["entity"]?.GetValue<string>() ?? entiteEcran;
            if (EstAgrege(type, corps) && !Calculable(session, entite, corps)) continue;
            // Un calendrier que la session ne pourrait pas remplir est retiré (contrat d'API, « Calendrier »).
            if (type == "calendar" && !moteur.CalendrierServi(session, entite, corps)) continue;
            var copie = new Objet();
            foreach (var (cle, valeur) in corps)
                copie[cle] = cle is "content" && valeur is JsonArray enfants ? Contenu(session, entite, enfants)
                    : cle is "slots" && valeur is JsonObject emplacements ? Emplacements(session, entite, emplacements)
                    : Valeurs.DepuisJson(valeur);
            resultat.Add(new Objet { [type] = copie });
        }
        return resultat;
    }

    private Objet Emplacements(Session session, string? entite, JsonObject emplacements)
    {
        var o = new Objet();
        foreach (var (nom, valeur) in emplacements)
            o[nom] = valeur is JsonArray liste ? Contenu(session, entite, liste) : Valeurs.DepuisJson(valeur);
        return o;
    }

    /// <summary>Composant agrégé : un indicateur (<c>kpi</c>), ou un tableau ou un graphique qui porte <c>group</c> ou <c>measure</c>.</summary>
    internal static bool EstAgrege(string type, JsonObject corps) =>
        type == "kpi" || (type is "table" or "chart" && (corps.ContainsKey("group") || corps.ContainsKey("measure")));

    /// <summary>Paramètres d'agrégat d'un composant agrégé (sans regroupement : <c>count</c> par défaut).</summary>
    internal static ParametresAgregat ParametresDe(JsonObject corps)
    {
        static string? Colonnes(JsonNode? n) => n switch
        {
            null => null,
            JsonArray a => string.Join(",", a.Select(x => x!.GetValue<string>())),
            _ => n.GetValue<string>(),
        };
        var filtre = corps["filter"]?.GetValue<string>() is { } regle ? new JsonObject { ["rule"] = regle }.ToJsonString() : null;
        return new ParametresAgregat(Colonnes(corps["group"]), Colonnes(corps["measure"]) ?? "count", filtre, Colonnes(corps["sort"]),
            corps["limit"] is JsonValue l ? l.ToJsonString() : null);
    }

    private bool Calculable(Session session, string? entite, JsonObject corps) =>
        entite is not null && moteur.Calculable(session, entite, ParametresDe(corps));

    private Objet EntiteMeta(EntiteServie s)
    {
        var source = (JsonObject)Source["entities"]![s.Entite.Reference]!;
        var o = new Objet();
        foreach (var (cle, valeur) in source)
        {
            switch (cle)
            {
                case "referenceList" when valeur is JsonValue v && v.TryGetValue<bool>(out var b) && !b:
                case "constraints" or "validations":
                    continue;
                case "members":
                    o["access"] = s.Acces;
                    o["create"] = s.Creer;
                    o["update"] = s.Modifier;
                    o["delete"] = s.Supprimer;
                    var membres = new Objet();
                    foreach (var (m, acces) in s.Membres) membres[m.Name] = MembreMeta((JsonObject)valeur![m.Name]!, acces);
                    o["members"] = membres;
                    continue;
                case "workflows" when s.CompositionDe is not null:
                    continue;
                default:
                    o[cle] = Valeurs.DepuisJson(valeur);
                    continue;
            }
        }
        if (s.CompositionDe is not null) o["compositionOf"] = s.CompositionDe;
        return o;
    }

    /// <summary>Un membre servi : sa forme du modèle résolu, sans expression de calcul (<c>computed: true</c>) ni défaut calculé, avec <c>access</c>.</summary>
    private static Objet MembreMeta(JsonObject source, string acces)
    {
        var o = new Objet();
        foreach (var (cle, valeur) in source)
        {
            if (cle == "computed") o[cle] = true;
            else if (cle == "default" && valeur is JsonObject d && d.ContainsKey("expr")) continue;
            else o[cle] = Valeurs.DepuisJson(valeur);
        }
        o["access"] = acces;
        return o;
    }

    private static Objet WorkflowMeta(Workflow w)
    {
        var rejets = w.Approvals.Values.Select(c => c.OnReject).Where(x => x is not null).ToHashSet(StringComparer.Ordinal);
        var o = new Objet { ["id"] = w.Id };
        if (w.Label is not null) o["label"] = w.Label;
        o["entity"] = w.Entity;
        o["stateField"] = w.StateField;
        o["initial"] = w.Initial;
        o["final"] = w.Final.Cast<object?>().ToList();
        o["editableStates"] = w.EditableStates.Cast<object?>().ToList();
        o["transitions"] = w.Transitions.Select(t =>
        {
            var to = new Objet
            {
                ["id"] = t.Id, ["label"] = t.Label, ["from"] = t.From.Cast<object?>().ToList(), ["to"] = t.To,
                ["requires"] = t.Requires.Cast<object?>().ToList(),
            };
            if (t.Approval is not null) to["approval"] = t.Approval;
            if (rejets.Contains(t.Id)) to["reject"] = true;
            return (object?)to;
        }).ToList();
        return o;
    }
}
