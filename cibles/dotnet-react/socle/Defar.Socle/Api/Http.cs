using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Defar.Socle.Json;
using Defar.Socle.Moteur;

namespace Defar.Socle.Api;

/// <summary>Jeton porteur reçu et le verdict de sa vérification (signature, émetteur, dates, audience) ; <c>Echec</c> : la raison d'un refus.</summary>
public sealed record ResultatJeton(string Brut, bool Valide, string? Echec = null);

/// <summary>Fichier reçu dans un envoi <c>multipart/form-data</c> (champ <c>file</c> de <c>POST /api/files</c>).</summary>
public sealed record FichierRecu(string Nom, string TypeContenu, byte[] Contenu);

/// <summary>
/// Requête vue par le routeur de l'API, indépendante d'ASP.NET : méthode, chemin, paramètres de l'adresse, corps
/// brut, en-tête d'authentification, et pour un envoi de fichier les champs du formulaire.
/// </summary>
public sealed class Requete
{
    public required string Methode { get; init; }
    public required string Chemin { get; init; }
    public IReadOnlyDictionary<string, string?> Parametres { get; init; } = new Dictionary<string, string?>();
    public byte[]? Corps { get; init; }
    public string? TypeContenu { get; init; }
    public string? Autorisation { get; init; }

    /// <summary>
    /// Jeton porteur déjà vérifié par l'habillage HTTP (production : <c>JwtBearer</c>) ; <c>null</c> si la requête n'en
    /// porte pas ou hors production.
    /// </summary>
    public ResultatJeton? Jeton { get; init; }
    public FichierRecu? Fichier { get; init; }
    public IReadOnlyDictionary<string, string> Formulaire { get; init; } = new Dictionary<string, string>();

    /// <summary>Variables du motif de la route (<c>{module}</c>, <c>{id}</c>…), posées par le routeur.</summary>
    public IReadOnlyDictionary<string, string> Variables { get; internal set; } = new Dictionary<string, string>();

    /// <summary>Utilisateur authentifié, posé par le routeur (<c>null</c> pour une route anonyme sans authentification).</summary>
    public Session? Session { get; internal set; }

    public string Variable(string nom) => Variables[nom];

    public string? Parametre(string nom) => Parametres.TryGetValue(nom, out var v) ? v : null;

    /// <summary>Session exigée (route authentifiée).</summary>
    public Session Utilisateur => Session ?? throw new InvalidOperationException("route authentifiée sans session");

    /// <summary>
    /// Corps JSON : absent ou vide → <c>null</c> ; illisible → <c>400</c>. Un nombre hors de portée des décimaux est
    /// refusé à la lecture du corps par le moteur (<see cref="ErreurDepassement"/>).
    /// </summary>
    public JsonNode? Json()
    {
        if (Corps is null || Corps.Length == 0) return null;
        try
        {
            // Un corps présent, même blanc, doit être du JSON (comme la référence : seul un corps vide est absent).
            return Valeurs.LireNoeud(Encoding.UTF8.GetString(Corps));
        }
        catch (JsonException)
        {
            throw ErreurMoteur.Requete("corps JSON illisible");
        }
    }

    /// <summary>Corps qui doit être un objet JSON (ou absent).</summary>
    public JsonObject? Objet()
    {
        var json = Json();
        return json switch
        {
            null => null,
            JsonObject o => o,
            _ => throw ErreurMoteur.Requete("le corps doit être un objet JSON"),
        };
    }
}

/// <summary>Réponse du routeur : statut, corps (valeur JSON du socle ou octets), type de contenu, en-têtes.</summary>
public sealed record Reponse(int Statut, object? Corps = null, byte[]? Octets = null, string? TypeContenu = null,
    IReadOnlyDictionary<string, string>? Entetes = null)
{
    public const string TypeJson = "application/json; charset=utf-8";
    public const string TypeProbleme = "application/problem+json; charset=utf-8";

    public static Reponse Json(object? corps, int statut = 200) => new(statut, corps, TypeContenu: TypeJson);

    public static Reponse Vide(int statut = 204) => new(statut);

    public static Reponse Probleme(ErreurMoteur erreur, IReadOnlyDictionary<string, string>? entetes = null) =>
        new(erreur.Statut, erreur.Probleme(), TypeContenu: TypeProbleme, Entetes: entetes);

    /// <summary>Octets du corps à écrire : JSON compact (nombres sans zéro superflu, caractères non échappés).</summary>
    public byte[] OctetsDuCorps() => Octets ?? (Corps is null && TypeContenu is null ? [] : Encoding.UTF8.GetBytes(EcritureJson.Ecrire(Corps)));
}

/// <summary>
/// Écriture JSON des réponses : ordre des clés conservé (<see cref="Objet"/>), nombres décimaux sans zéro superflu
/// (<c>12.50</c> → <c>12.5</c>), caractères accentués non échappés.
/// </summary>
public static class EcritureJson
{
    private static readonly JsonWriterOptions Options = new()
    {
        Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        SkipValidation = false,
    };

    public static string Ecrire(object? valeur)
    {
        using var flux = new MemoryStream();
        using (var w = new Utf8JsonWriter(flux, Options)) Ecrire(w, valeur);
        return Encoding.UTF8.GetString(flux.ToArray());
    }

    private static void Ecrire(Utf8JsonWriter w, object? valeur)
    {
        switch (valeur)
        {
            case null: w.WriteNullValue(); break;
            case bool b: w.WriteBooleanValue(b); break;
            case decimal d: w.WriteRawValue(Valeurs.EcrireNombre(d)); break;
            case int i: w.WriteNumberValue(i); break;
            case long l: w.WriteNumberValue(l); break;
            case string s: w.WriteStringValue(s); break;
            case JsonNode n: EcrireNoeud(w, n); break;
            case IReadOnlyDictionary<string, object?> objet:
                w.WriteStartObject();
                foreach (var (cle, v) in objet)
                {
                    w.WritePropertyName(cle);
                    Ecrire(w, v);
                }
                w.WriteEndObject();
                break;
            case IEnumerable<object?> liste:
                w.WriteStartArray();
                foreach (var v in liste) Ecrire(w, v);
                w.WriteEndArray();
                break;
            default:
                throw new InvalidOperationException($"valeur non JSON : {valeur.GetType().Name}");
        }
    }

    private static void EcrireNoeud(Utf8JsonWriter w, JsonNode? n)
    {
        switch (n)
        {
            case null: w.WriteNullValue(); break;
            case JsonObject o:
                w.WriteStartObject();
                foreach (var (cle, v) in o)
                {
                    w.WritePropertyName(cle);
                    EcrireNoeud(w, v);
                }
                w.WriteEndObject();
                break;
            case JsonArray a:
                w.WriteStartArray();
                foreach (var v in a) EcrireNoeud(w, v);
                w.WriteEndArray();
                break;
            default:
                Ecrire(w, Valeurs.DepuisJson(n));
                break;
        }
    }
}
