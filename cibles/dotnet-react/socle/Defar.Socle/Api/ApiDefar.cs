using System.Text;
using System.Text.Json.Nodes;
using Defar.Socle.Json;
using Defar.Socle.Modele;
using Defar.Socle.Moteur;

namespace Defar.Socle.Api;

/// <summary>
/// Routes du contrat d'API (docs/contrat-api.md) servies par le moteur de données : métadonnées, document OpenAPI,
/// données, transitions, tâches, notifications, conditions d'affichage, fichiers, API déclarées, sonde de santé.
/// </summary>
public sealed class ApiDefar
{
    private readonly MoteurDonnees moteur;
    private readonly bool essai;

    public ApiDefar(MoteurDonnees moteur, JsonObject source, bool essai, Objet? oidc = null)
    {
        this.moteur = moteur;
        this.essai = essai;
        Oidc = oidc;
        Meta = new Meta(moteur, source);
        OpenApi = new OpenApi(moteur, Meta);
    }

    public Meta Meta { get; }
    public OpenApi OpenApi { get; }

    /// <summary>Configuration OIDC publiée par <c>/api/meta/public</c> hors essai (<c>{ mode: "oidc", issuer, clientId, scope }</c>).</summary>
    public Objet? Oidc { get; }

    private ModeleResolu Modele => moteur.Modele;

    /// <summary>Ajoute les routes au routeur.</summary>
    public void Ajouter(Routeur r)
    {
        // Sonde de vie : répond quelle que soit la méthode, comme la référence.
        foreach (var methode in new[] { "GET", "HEAD", "POST", "PUT", "PATCH", "DELETE" })
            r.Ajouter(methode, "/sante", _ => Reponse.Json(new Objet { ["status"] = "UP" }), anonyme: true);

        r.Ajouter("GET", "/api/meta/public", _ => Reponse.Json(Meta.Publique(essai, Oidc)), anonyme: true);
        r.Ajouter("GET", "/api/meta/session", q => Reponse.Json(Meta.Session(q.Utilisateur)));
        r.Ajouter("GET", "/api/meta/app", q => Reponse.Json(Meta.Application(q.Utilisateur)));
        r.Ajouter("GET", "/api/openapi.json", q => Reponse.Json(OpenApi.Document(q.Utilisateur, essai)));

        r.Ajouter("POST", "/api/screens/{module}/{ecran}/conditions", q =>
            Reponse.Json(moteur.Conditions(q.Utilisateur, $"{q.Variable("module")}:{q.Variable("ecran")}", q.Objet())));

        // Validation d'une étape d'assistant : le corps n'est lu qu'après les contrôles de l'écran et de step.
        r.Ajouter("POST", "/api/screens/{module}/{ecran}/validate", q =>
            Reponse.Json(moteur.ValiderEtape(q.Utilisateur, $"{q.Variable("module")}:{q.Variable("ecran")}", q.Parametre("step"), q.Json)));

        r.Ajouter("POST", "/api/files", Deposer);
        r.Ajouter("GET", "/api/files/{id}", Telecharger);

        const string entite = "/api/data/{module}/{entite}";
        r.Ajouter("GET", entite, q => Reponse.Json(moteur.Lister(q.Utilisateur, Ref(q), ParametresListe.Depuis(q.Parametres))));
        r.Ajouter("POST", entite, q =>
        {
            var reference = Ref(q, connue: true);
            return Reponse.Json(moteur.Creer(q.Utilisateur, reference, CorpsObjet(q), q.Parametre("transition")), 201);
        });
        r.Ajouter("GET", entite + "/defaults", q => Reponse.Json(moteur.Defauts(q.Utilisateur, Ref(q))));
        r.Ajouter("POST", entite + "/validate", q =>
        {
            var reference = Ref(q, connue: true);
            return Reponse.Json(moteur.Valider(q.Utilisateur, reference, CorpsObjet(q), q.Parametre("transition")));
        });
        r.Ajouter("GET", entite + "/aggregate", q => Reponse.Json(moteur.Agreger(q.Utilisateur, Ref(q), ParametresAgregat.Depuis(q.Parametres))));
        // fields est un paramètre de liste : la lecture d'un enregistrement l'ignore (contrat-api.md).
        r.Ajouter("GET", entite + "/{id}", q => Reponse.Json(moteur.Lire(q.Utilisateur, Ref(q), q.Variable("id"))));
        r.Ajouter("PATCH", entite + "/{id}", q =>
        {
            var reference = Ref(q, connue: true);
            return Reponse.Json(moteur.Modifier(q.Utilisateur, reference, q.Variable("id"), CorpsObjet(q)));
        });
        r.Ajouter("DELETE", entite + "/{id}", q =>
        {
            moteur.Supprimer(q.Utilisateur, Ref(q), q.Variable("id"));
            return Reponse.Vide();
        });
        r.Ajouter("POST", entite + "/{id}/transitions/{transition}", q =>
        {
            var reference = Ref(q, connue: true);
            return Reponse.Json(moteur.Processus.Declencher(q.Utilisateur, reference, q.Variable("id"), q.Variable("transition"), CorpsTransition(q)));
        });
        r.Ajouter("POST", entite + "/{id}/transitions/{transition}/validate", q =>
        {
            var reference = Ref(q, connue: true);
            return Reponse.Json(moteur.Processus.ValiderTransition(q.Utilisateur, reference, q.Variable("id"), q.Variable("transition"), CorpsTransition(q)));
        });

        r.Ajouter("GET", "/api/tasks", q => Reponse.Json(moteur.Processus.Taches(q.Utilisateur, q.Parametre("page"), q.Parametre("size"))));
        r.Ajouter("GET", "/api/tasks/count", q => Reponse.Json(moteur.Processus.CompterTaches(q.Utilisateur)));
        r.Ajouter("GET", "/api/notifications", q =>
            Reponse.Json(moteur.Processus.Notifications(q.Utilisateur, q.Parametre("page"), q.Parametre("size"), q.Parametre("unread") == "true")));
        r.Ajouter("GET", "/api/notifications/count", q => Reponse.Json(moteur.Processus.CompterNotifications(q.Utilisateur)));
        r.Ajouter("POST", "/api/notifications/{id}/read", q =>
        {
            moteur.Processus.MarquerLue(q.Utilisateur, q.Variable("id"));
            return Reponse.Vide();
        });
        r.Ajouter("GET", entite + "/{id}/{relation}", q =>
            Reponse.Json(moteur.ListerRelation(q.Utilisateur, Ref(q), q.Variable("id"), q.Variable("relation"), ParametresListe.Depuis(q.Parametres))));

        // API déclarées des fonctionnalités : /api/services/{module}/{id} (internal), /api/external/v{n}/{module}/{id} (external).
        foreach (var methode in new[] { "GET", "POST", "PATCH", "DELETE" })
        {
            r.Ajouter(methode, "/api/services/{module}/{api}", q => Service(q, null, null));
            r.Ajouter(methode, "/api/services/{module}/{api}/{recordId}", q => Service(q, null, q.Variable("recordId")));
            r.Ajouter(methode, "/api/external/{version}/{module}/{api}", q => Service(q, q.Variable("version"), null));
            r.Ajouter(methode, "/api/external/{version}/{module}/{api}/{recordId}", q => Service(q, q.Variable("version"), q.Variable("recordId")));
        }
    }

    /// <summary>Référence qualifiée de l'entité du chemin ; <paramref name="connue"/> : entité inconnue → <c>404</c> avant la lecture du corps.</summary>
    private string Ref(Requete q, bool connue = false)
    {
        var reference = $"{q.Variable("module")}:{q.Variable("entite")}";
        if (connue && !Modele.Entites.ContainsKey(reference)) throw ErreurMoteur.Introuvable($"entité inconnue : {reference}");
        return reference;
    }

    /// <summary>Corps d'une écriture : un objet JSON (absent, ou autre chose : <c>400</c>), contrôlé avant les droits.</summary>
    private static JsonObject CorpsObjet(Requete q) =>
        q.Json() as JsonObject ?? throw ErreurMoteur.Requete("le corps de la requête est un objet JSON");

    /// <summary>
    /// Corps d'une transition : absent ou <c>null</c> vaut <c>{}</c> ; autre chose qu'un objet : <c>400</c>, contrôlé
    /// après l'entité et avant les droits (comme la référence ; écart de spécification 36).
    /// </summary>
    private static JsonObject? CorpsTransition(Requete q) => q.Json() switch
    {
        null => null,
        JsonObject o => o,
        _ => throw ErreurMoteur.Requete("le corps d'une transition est un objet { values, _version }"),
    };

    // ------------------------------------------------------------------ fichiers

    private Reponse Deposer(Requete q)
    {
        string nom, type;
        byte[] contenu;
        string? entite, attribut;
        if (q.Fichier is { } f)
        {
            (nom, type, contenu) = (f.Nom, f.TypeContenu, f.Contenu);
            entite = q.Formulaire.GetValueOrDefault("entity");
            attribut = q.Formulaire.GetValueOrDefault("attribute");
        }
        else
        {
            // Forme JSON du routeur de référence : { name, contentType, content (base64), entity?, attribute? }.
            var corps = (q.TypeContenu ?? "").Contains("json", StringComparison.OrdinalIgnoreCase) ? q.Json() as JsonObject : null;
            var forme = ErreurMoteur.Requete("un fichier se dépose avec name, contentType et content (contenu en base64)");
            // Une propriété qui n'est pas un texte est refusée (400), jamais une erreur de conversion (500).
            static string? Texte(JsonNode? n) => n is JsonValue v && v.TryGetValue<string>(out var t) ? t : null;
            if (Texte(corps?["name"]) is not { Length: > 0 } n || Texte(corps!["content"]) is not { } base64) throw forme;
            if (corps["contentType"] is { } typeRecu && Texte(typeRecu) is null) throw forme;
            try
            {
                contenu = Convert.FromBase64String(base64);
            }
            catch (FormatException)
            {
                throw ErreurMoteur.Requete("content : contenu en base64 attendu");
            }
            (nom, type) = (n, Texte(corps["contentType"]) ?? "application/octet-stream");
            // Une entité ou un attribut qui n'est pas un texte se lit comme son JSON : « entité inconnue : 5 » (404).
            entite = corps["entity"] is { } e ? Texte(e) ?? e.ToJsonString() : null;
            attribut = corps["attribute"] is { } a ? Texte(a) ?? a.ToJsonString() : null;
        }
        return Reponse.Json(moteur.DeposerFichier(q.Utilisateur, nom, type, contenu, entite, attribut), 201);
    }

    private Reponse Telecharger(Requete q)
    {
        var (nom, type, contenu) = moteur.LireFichier(q.Utilisateur, q.Variable("id"));
        return new Reponse(200, Octets: contenu, TypeContenu: type, Entetes: new Dictionary<string, string>
        {
            ["Content-Disposition"] = $"inline; filename*=UTF-8''{Uri.EscapeDataString(nom)}",
        });
    }

    // ------------------------------------------------------------------ API déclarées

    /// <summary>
    /// Opération déclarée d'une fonctionnalité (contrat d'API, « API déclarées ») : l'appelant doit avoir accès à la
    /// fonctionnalité (<c>403</c>) ; une méthode ou une forme de chemin qui ne correspond pas à l'opération donne
    /// <c>404</c>. Mêmes chemins que l'API de données ; <c>fields</c> restreint l'entrée (<c>400</c>) et la sortie.
    /// </summary>
    private Reponse Service(Requete q, string? version, string? recordId)
    {
        var reference = $"{q.Variable("module")}:{q.Variable("api")}";
        var introuvable = ErreurMoteur.Introuvable($"chemin inconnu : {q.Chemin}");
        var trouvee = Modele.Fonctionnalites.Values
            .SelectMany(f => f.Api.Select(a => (Fonctionnalite: f, Api: a)))
            .FirstOrDefault(x => x.Api.Id == reference);
        if (trouvee.Api is not { } api) throw introuvable;
        if (version is null ? api.Visibility != "internal"
            : api.Visibility != "external" || version != $"v{(api.Source["version"] is JsonValue v ? v.ToJsonString() : "1")}") throw introuvable;
        var attendu = api.Operation switch
        {
            "list" => ("GET", false), "read" => ("GET", true), "create" => ("POST", false), "update" => ("PATCH", true),
            "delete" => ("DELETE", true), "transition" => ("POST", true), _ => ("POST", false),
        };
        if (attendu.Item1 != q.Methode || attendu.Item2 != (recordId is not null)) throw introuvable;
        if (!q.Utilisateur.EstSysteme && !Droits.Fonctionnalites(Modele, q.Utilisateur).Contains(trouvee.Fonctionnalite.Reference))
            throw ErreurMoteur.Interdit($"vous n'avez pas accès à l'API {reference}");

        var champs = (api.Source["fields"] as JsonArray)?.Select(x => x!.GetValue<string>()).ToList();
        var session = q.Utilisateur;
        switch (api.Operation)
        {
            case "list":
            {
                var filtres = new List<JsonNode>();
                if (api.Source["filter"]?.GetValue<string>() is { } regle) filtres.Add(new JsonObject { ["rule"] = regle });
                if (q.Parametre("filter") is { Length: > 0 } f && MoteurDonnees.LireFiltre(f) is { } filtre) filtres.Add(filtre);
                var tri = q.Parametre("sort") ?? (api.Source["sort"] is JsonArray s ? string.Join(",", s.Select(x => x!.GetValue<string>())) : null);
                var p = ParametresListe.Depuis(q.Parametres) with
                {
                    Filter = filtres.Count switch { 0 => null, 1 => filtres[0].ToJsonString(), _ => new JsonObject { ["and"] = new JsonArray(filtres.ToArray()) }.ToJsonString() },
                    Sort = tri,
                    Fields = champs is null ? q.Parametre("fields") : string.Join(",", champs),
                };
                var liste = moteur.Lister(session, api.Entity!, p);
                return Reponse.Json(liste);
            }
            case "read":
                return Reponse.Json(Restreindre(moteur.Lire(session, api.Entity!, recordId!), champs));
            case "create":
                return Reponse.Json(Restreindre(moteur.Creer(session, api.Entity!, Entree(q, champs, reference)), champs), 201);
            case "update":
                return Reponse.Json(Restreindre(moteur.Modifier(session, api.Entity!, recordId!, Entree(q, champs, reference)), champs));
            case "delete":
                moteur.Supprimer(session, api.Entity!, recordId!);
                return Reponse.Vide();
            case "transition":
                return Reponse.Json(Restreindre(moteur.Processus.Declencher(session, api.Entity!, recordId!, api.Transition!, CorpsTransition(q)), champs));
            case "custom":
                return Reponse.Json(moteur.Processus.AppelerApi(session, api, q.Json()));
            default:
                throw ErreurMoteur.NonImplemente($"opération d'API inconnue : {api.Operation}");
        }
    }

    /// <summary>Corps d'une opération déclarée : un objet dont les attributs sont dans <c>fields</c> (sinon <c>400</c>).</summary>
    private static JsonObject Entree(Requete q, IReadOnlyList<string>? champs, string reference)
    {
        var corps = CorpsObjet(q);
        if (champs is not null)
            foreach (var (cle, _) in corps)
                if (cle != "id" && !cle.StartsWith('_') && !champs.Contains(cle))
                    throw ErreurMoteur.Requete($"« {cle} » n'est pas un champ de l'API {reference}");
        return corps;
    }

    /// <summary>Sortie restreinte aux <c>fields</c> déclarés (avec <c>id</c>, <c>_display</c> et les propriétés techniques).</summary>
    private static Objet Restreindre(Objet enregistrement, IReadOnlyList<string>? champs)
    {
        if (champs is null) return enregistrement;
        var o = new Objet();
        foreach (var (cle, valeur) in enregistrement)
            if (cle == "id" || cle.StartsWith('_') || champs.Contains(cle)) o[cle] = valeur;
        return o;
    }

    /// <summary>Routeur complet : ces routes, plus celles du mode essai s'il est actif.</summary>
    public static Routeur Routeur(ApiDefar api, IAuthentification authentification, bool essai, Action<Routeur>? autres = null)
    {
        var routeur = new Routeur(authentification, essai);
        api.Ajouter(routeur);
        autres?.Invoke(routeur);
        return routeur;
    }

    internal static string Texte(byte[]? octets) => octets is null ? "" : Encoding.UTF8.GetString(octets);
}
