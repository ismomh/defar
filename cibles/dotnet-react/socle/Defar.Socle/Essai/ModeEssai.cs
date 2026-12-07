using System.Text;
using System.Text.Json.Nodes;
using Defar.Socle.Api;
using Defar.Socle.Expressions;
using Defar.Socle.Json;
using Defar.Socle.Modele;
using Defar.Socle.Moteur;
using NodaTime;

namespace Defar.Socle.Essai;

/// <summary>Persona du jeu d'essai : identifiant (<c>awa</c>), libellé, identifiant de connexion, rôles applicatifs.</summary>
public sealed record Persona(string Id, string Libelle, string Login, IReadOnlyList<string> Roles);

/// <summary>
/// Mode essai (contrat d'API, « Mode essai » ; docs/scenarios.md) : authentification HTTP Basic par persona, jeu
/// d'essai, horloge figée, points d'entrée anonymes <c>/api/essai/*</c> de l'exécuteur de scénarios. N'est construit
/// que dans l'environnement <c>Essai</c> (garde dans <see cref="Configuration.ExtensionsDefar"/>).
/// </summary>
public sealed partial class ModeEssai : IAuthentification
{
    private readonly MoteurDonnees moteur;
    private readonly JsonObject essai;
    private readonly Dictionary<string, Persona> personas = new(StringComparer.Ordinal);

    public ModeEssai(MoteurDonnees moteur, JsonObject essai)
    {
        this.moteur = moteur;
        this.essai = essai;
        foreach (var (id, noeud) in essai["personas"] as JsonObject ?? [])
        {
            if (noeud is not JsonObject p) continue;
            var login = p["login"]?.GetValue<string>() ?? id;
            personas[id] = new Persona(id, p["label"]?.GetValue<string>() ?? login, login,
                (p["roles"] as JsonArray ?? []).Select(r => r!.GetValue<string>()).ToList());
        }
    }

    public IReadOnlyCollection<Persona> Personas => personas.Values;

    /// <summary>Horloge du jeu d'essai (<c>clock</c>, sans décalage : fuseau de l'application), ou <c>null</c> : horloge réelle.</summary>
    public Instant? HorlogeDuJeu =>
        essai["clock"] is JsonValue c && c.TryGetValue<string>(out var s) ? Temps.LireInstant(s, moteur.Fuseau) : null;

    /// <summary>Données d'essai résolues (<c>data</c> de <c>essai.json</c>).</summary>
    public IReadOnlyList<JeuDonnees> Donnees =>
        (essai["data"] as JsonArray ?? []).OfType<JsonObject>()
            .Select(j => new JeuDonnees(j["entity"]!.GetValue<string>(), j["rows"] as JsonArray ?? [])).ToList();

    /// <summary>Met l'application dans l'état du jeu d'essai (au démarrage).</summary>
    public IReadOnlyDictionary<string, Designe> Charger() => moteur.ChargerEssai(essai);

    // ------------------------------------------------------------------ authentification

    public string Defi => "Basic realm=\"essai\", charset=\"UTF-8\"";

    /// <summary>
    /// HTTP Basic : le nom d'utilisateur est l'identifiant d'un persona ou son identifiant de connexion, le mot de
    /// passe est ignoré. Un nom inconnu est refusé (<c>401</c>) ; un autre schéma vaut absence d'authentification.
    /// </summary>
    public Session? Authentifier(Requete requete)
    {
        var autorisation = requete.Autorisation;
        if (autorisation is null || !autorisation.StartsWith("Basic ", StringComparison.OrdinalIgnoreCase)) return null;
        string nom;
        try
        {
            var texte = Encoding.UTF8.GetString(Convert.FromBase64String(autorisation[6..].Trim()));
            var deuxPoints = texte.IndexOf(':');
            nom = deuxPoints < 0 ? texte : texte[..deuxPoints];
        }
        catch (FormatException)
        {
            return null;
        }
        var persona = personas.GetValueOrDefault(nom) ?? personas.Values.FirstOrDefault(p => p.Login == nom)
                      ?? throw new ErreurAuthentification($"utilisateur inconnu : {nom}");
        return moteur.Session(persona.Login, persona.Libelle, persona.Roles, persona.Id);
    }

    // ------------------------------------------------------------------ points d'entrée

    /// <summary>Ajoute les routes anonymes <c>/api/essai/*</c>.</summary>
    public void Ajouter(Routeur routeur)
    {
        routeur.Ajouter("GET", "/api/essai/personas", _ => Reponse.Json(new Objet
        {
            ["personas"] = new Objet(personas.Values.Select(p => KeyValuePair.Create(p.Id, (object?)new Objet
            {
                ["label"] = p.Libelle, ["login"] = p.Login, ["roles"] = p.Roles.Cast<object?>().ToList(),
            }))),
        }), anonyme: true);
        routeur.Ajouter("POST", "/api/essai/reinitialiser", Reinitialiser, anonyme: true);
        routeur.Ajouter("POST", "/api/essai/resoudre", Resoudre, anonyme: true);
        routeur.Ajouter("GET", "/api/essai/horloge", _ => Reponse.Json(Horloge()), anonyme: true);
        routeur.Ajouter("POST", "/api/essai/horloge", ReglerHorloge, anonyme: true);
        routeur.Ajouter("POST", "/api/essai/evenement", Emettre, anonyme: true);
        routeur.Ajouter("POST", "/api/essai/observer", Observer, anonyme: true);
        routeur.Ajouter("GET", "/api/essai/evenements", r => Journal(r, JournalEssai.Evenements), anonyme: true);
        routeur.Ajouter("GET", "/api/essai/notifications", r => Journal(r, JournalEssai.Notifications), anonyme: true);
        routeur.Ajouter("GET", "/api/essai/echecs", r => Journal(r, JournalEssai.Echecs), anonyme: true);
        routeur.Ajouter("GET", "/api/essai/non-implementes", _ => Reponse.Json(new Objet
        {
            ["items"] = moteur.Ilots.NonImplementees().Select(p => (object?)new Objet
            {
                ["element"] = p.Element, ["usage"] = p.Usage, ["description"] = p.Description, ["called"] = p.Called,
            }).ToList(),
        }), anonyme: true);
    }

    private static JsonObject Corps(Requete requete) => requete.Objet() ?? [];

    private Objet Horloge() => new()
    {
        ["instant"] = Temps.EcrireInstantServi(moteur.Horloge.GetCurrentInstant()),
        ["frozen"] = moteur.Horloge.Figee,
    };

    /// <summary>
    /// <c>POST /api/essai/reinitialiser</c> <c>{ clock?, given? }</c> : vide les données, fige l'horloge, recharge les
    /// données de référence, le jeu d'essai puis <c>given</c> → <c>{ instant, refs }</c>.
    /// </summary>
    private Reponse Reinitialiser(Requete requete)
    {
        var corps = Corps(requete);
        var horloge = HorlogeDuJeu;
        if (corps["clock"] is JsonValue c && c.TryGetValue<string>(out var texte))
            horloge = Temps.LireInstant(texte, moteur.Fuseau) ?? throw ErreurMoteur.Requete($"horloge illisible : {texte}");
        var given = (corps["given"] as JsonArray ?? []).Select(j => j is JsonObject o && o["entity"]?.GetValue<string>() is { } entite
            ? new JeuDonnees(entite, o["rows"] as JsonArray ?? [])
            : throw ErreurMoteur.Requete("given : une liste de { entity, rows } est attendue")).ToList();
        var refs = moteur.Reinitialiser(horloge, Donnees.Concat(given));
        return Reponse.Json(new Objet
        {
            ["instant"] = Temps.EcrireInstantServi(moteur.Horloge.GetCurrentInstant()),
            ["refs"] = new Objet(refs.Select(r => KeyValuePair.Create(r.Key, (object?)new Objet { ["entity"] = r.Value.Entity, ["id"] = r.Value.Id }))),
        });
    }

    private Reponse Resoudre(Requete requete)
    {
        var corps = Corps(requete);
        var entite = corps["entity"]?.GetValue<string>() ?? throw ErreurMoteur.Requete("entity est attendu");
        var id = moteur.ResoudreCle(entite, Valeurs.DepuisJson(corps["key"]));
        return Reponse.Json(new Objet { ["entity"] = entite, ["id"] = id });
    }

    /// <summary>
    /// <c>POST /api/essai/horloge</c> : le corps est un objet (<c>400</c> sinon). <c>avancer</c> présent (même
    /// <c>null</c>) : une durée ISO 8601 à composantes entières, qui ne porte pas l'horloge au-delà de l'an 9999
    /// (<c>400</c> sinon) ; sinon <c>instant</c> : absent ou <c>null</c> libère l'horloge, un texte la fige, toute
    /// autre valeur est refusée (<c>400</c>). Puis traitement des échéances → <c>{ instant, frozen }</c> (comme la
    /// référence ; écart de spécification 40).
    /// </summary>
    private Reponse ReglerHorloge(Requete requete)
    {
        var corps = requete.Objet() ?? throw ErreurMoteur.Requete("le corps de la requête est un objet JSON");
        if (corps.ContainsKey("avancer"))
        {
            var avancer = corps["avancer"];
            var duree = avancer is JsonValue a && a.TryGetValue<string>(out var texte) ? Temps.LireDuree(texte) : null;
            if (duree is null) throw ErreurMoteur.Requete($"durée illisible : {avancer?.ToJsonString() ?? "null"}");
            try
            {
                if ((moteur.Horloge.GetCurrentInstant() + duree.Value).InUtc().Year > 9999) throw new OverflowException();
            }
            catch (Exception e) when (e is OverflowException or ArgumentOutOfRangeException)
            {
                throw ErreurMoteur.Requete($"durée hors de portée : {avancer!.ToJsonString()}");
            }
            moteur.Horloge.Avancer(duree.Value);
        }
        else if (corps["instant"] is null)
            moteur.Horloge.Figer(null);
        else if (corps["instant"] is JsonValue i && i.TryGetValue<string>(out var texte))
            moteur.Horloge.Figer(Temps.LireInstant(texte, moteur.Fuseau) ?? throw ErreurMoteur.Requete($"instant illisible : {texte}"));
        else
            throw ErreurMoteur.Requete($"instant illisible : {corps["instant"]!.ToJsonString()}");
        moteur.Processus.Echeances();
        return Reponse.Json(Horloge());
    }

    /// <summary>
    /// <c>POST /api/essai/evenement</c> <c>{ event, payload?, record? }</c> : événement connu (<c>404</c>) ; charge utile
    /// absente : <c>{}</c>, sinon un objet dont chaque champ est un champ de l'événement (<c>400</c>), gardée telle
    /// quelle ; <c>record</c> : un identifiant (texte) ou rien. Comme la référence (écart de spécification 37).
    /// </summary>
    private Reponse Emettre(Requete requete)
    {
        var corps = Corps(requete);
        var evenement = corps["event"] is JsonValue e && e.TryGetValue<string>(out var nom) ? nom : null;
        if (evenement is null || !moteur.Modele.Evenements.TryGetValue(evenement, out var modele))
            throw ErreurMoteur.Introuvable($"événement inconnu : {evenement ?? corps["event"]?.ToJsonString() ?? "(absent)"}");
        Objet charge;
        if (!corps.ContainsKey("payload")) charge = new Objet();
        else if (corps["payload"] is JsonObject o) charge = (Objet)Valeurs.DepuisJson(o)!;
        else throw ErreurMoteur.Requete("payload : un objet JSON est attendu");
        foreach (var champ in charge.Keys)
            if (!modele.Payload.ContainsKey(champ))
                throw ErreurMoteur.Requete($"« {champ} » n'est pas un champ de l'événement {evenement}");
        string? enregistrement = corps["record"] switch
        {
            null => null,
            JsonValue r when r.TryGetValue<string>(out var texte) => texte,
            _ => throw ErreurMoteur.Requete("record : un identifiant (texte) est attendu"),
        };
        var id = moteur.Processus.EmettreEssai(evenement, charge, enregistrement);
        return Reponse.Json(new Objet { ["id"] = id }, 202);
    }

    private Reponse Observer(Requete requete)
    {
        var corps = Corps(requete);
        var entite = corps["entity"]?.GetValue<string>() ?? throw ErreurMoteur.Requete("entity est attendu");
        var id = corps["id"]?.GetValue<string>() ?? throw ErreurMoteur.Requete("id est attendu");
        var chemins = (corps["paths"] as JsonArray ?? []).Select(c => c!.GetValue<string>()).ToList();
        return Reponse.Json(moteur.Observer(entite, id, chemins));
    }

    private Reponse Journal(Requete requete, JournalEssai journal)
    {
        var depuis = long.TryParse(requete.Parametre("depuis"), out var n) && n > 0 ? n : 0;
        return Reponse.Json(moteur.Processus.Journal(journal, depuis));
    }
}
