using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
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
    public Session? Authentifier(string? autorisation)
    {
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
    /// <c>POST /api/essai/horloge</c> <c>{ instant }</c> (<c>null</c> ou absent : libère l'horloge) ou
    /// <c>{ avancer: "P1D" }</c>, puis traitement des échéances → <c>{ instant, frozen }</c>.
    /// </summary>
    private Reponse ReglerHorloge(Requete requete)
    {
        var corps = Corps(requete);
        if (corps["avancer"] is JsonValue a && a.TryGetValue<string>(out var duree))
            moteur.Horloge.Avancer(LireDuree(duree) ?? throw ErreurMoteur.Requete($"durée illisible : {duree}"));
        else if (corps["avancer"] is not null)
            throw ErreurMoteur.Requete($"durée illisible : {corps["avancer"]!.ToJsonString()}");
        else if (corps["instant"] is JsonValue i && i.TryGetValue<string>(out var texte))
            moteur.Horloge.Figer(Temps.LireInstant(texte, moteur.Fuseau) ?? throw ErreurMoteur.Requete($"instant illisible : {texte}"));
        else
            moteur.Horloge.Figer(null);
        moteur.Processus.Echeances();
        return Reponse.Json(Horloge());
    }

    [GeneratedRegex(@"^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$", RegexOptions.CultureInvariant)]
    private static partial Regex MotifDuree();

    /// <summary>
    /// Durée ISO 8601 en nombres entiers (années, mois, semaines, jours, heures, minutes, secondes), aux durées
    /// fixes : un mois vaut 30 jours, une année 365 (docs/execution.md, « Horloge »). <c>null</c> si illisible.
    /// </summary>
    public static Duration? LireDuree(string texte)
    {
        var m = MotifDuree().Match(texte);
        if (!m.Success || texte == "P" || texte.EndsWith('T')) return null;
        long N(int g) => m.Groups[g].Success ? long.Parse(m.Groups[g].Value, System.Globalization.CultureInfo.InvariantCulture) : 0;
        try
        {
            return Duration.FromDays(checked(N(1) * 365 + N(2) * 30 + N(3) * 7 + N(4)))
                   + Duration.FromHours(N(5)) + Duration.FromMinutes(N(6)) + Duration.FromSeconds(N(7));
        }
        catch (OverflowException)
        {
            return null;
        }
    }

    private Reponse Emettre(Requete requete)
    {
        var corps = Corps(requete);
        var evenement = corps["event"]?.GetValue<string>() ?? throw ErreurMoteur.Requete("event est attendu");
        var id = moteur.Processus.EmettreEssai(evenement, Valeurs.DepuisJson(corps["payload"]), corps["record"]?.GetValue<string>());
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
