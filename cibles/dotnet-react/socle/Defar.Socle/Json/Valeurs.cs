using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Defar.Socle.Json;

/// <summary>
/// Un objet JSON en mémoire : clés dans l'ordre d'écriture (la famille « reference » compare cet ordre).
/// </summary>
public sealed class Objet : OrderedDictionary<string, object?>
{
    public Objet() : base(StringComparer.Ordinal) { }
    public Objet(IEnumerable<KeyValuePair<string, object?>> paires) : base(StringComparer.Ordinal)
    {
        foreach (var (cle, valeur) in paires) this[cle] = valeur;
    }
}

/// <summary>Une valeur sort de la portée des nombres de la cible (<c>decimal</c>, 28 à 29 chiffres).</summary>
public sealed class ErreurDepassement(string message) : Exception(message)
{
    public string Code => "depassement";
}

/// <summary>
/// Valeurs JSON vues par le socle : <c>null</c>, <c>bool</c>, <c>decimal</c> (tous les nombres), <c>string</c>,
/// liste (<see cref="IReadOnlyList{T}"/>) et objet (<see cref="IReadOnlyDictionary{TKey,TValue}"/>, dont
/// <see cref="Objet"/>). Conversions depuis et vers <see cref="JsonNode"/>, égalité JSON, écriture des nombres.
/// </summary>
public static class Valeurs
{
    private static readonly JsonSerializerOptions OptionsEcriture = new()
    {
        Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    public static object? Lire(string json) => DepuisJson(JsonNode.Parse(json));

    /// <summary>
    /// Lit un texte JSON reçu (corps, paramètre <c>filter</c>) : une clé répétée dans un même objet vaut sa
    /// <b>dernière</b> valeur, à la place de la première occurrence, comme <c>JSON.parse</c> et Jackson
    /// (docs/contrat-api.md, « Principes »). <see cref="JsonNode.Parse(string, JsonNodeOptions?, JsonDocumentOptions)"/>
    /// accepte le texte mais lève ensuite une exception à la lecture de l'objet. Texte illisible : <see cref="JsonException"/>.
    /// </summary>
    /// <summary>Profondeur d'imbrication admise d'un JSON reçu (objets et tableaux) : au-delà, illisible (contrat-api.md, « Principes »).</summary>
    public const int ProfondeurMax = 256;

    public static JsonNode? LireNoeud(string texte, int profondeurMax = ProfondeurMax)
    {
        using var document = JsonDocument.Parse(texte, new JsonDocumentOptions { MaxDepth = profondeurMax });
        return Noeud(document.RootElement);
    }

    private static JsonNode? Noeud(JsonElement element)
    {
        switch (element.ValueKind)
        {
            case JsonValueKind.Object:
                var objet = new JsonObject();
                foreach (var propriete in element.EnumerateObject()) objet[propriete.Name] = Noeud(propriete.Value);
                return objet;
            case JsonValueKind.Array:
                var liste = new JsonArray();
                foreach (var x in element.EnumerateArray()) liste.Add(Noeud(x));
                return liste;
            case JsonValueKind.Null:
                return null;
            default:
                return JsonNode.Parse(element.GetRawText());
        }
    }

    /// <summary>Convertit un nœud JSON en valeur ; un nombre hors de la portée de <c>decimal</c> lève <see cref="ErreurDepassement"/>.</summary>
    public static object? DepuisJson(JsonNode? noeud)
    {
        switch (noeud)
        {
            case null:
                return null;
            case JsonObject objet:
            {
                var resultat = new Objet();
                foreach (var (cle, valeur) in objet) resultat[cle] = DepuisJson(valeur);
                return resultat;
            }
            case JsonArray liste:
            {
                var resultat = new List<object?>(liste.Count);
                foreach (var element in liste) resultat.Add(DepuisJson(element));
                return resultat;
            }
            case JsonValue valeur:
                return DepuisValeur(valeur);
            default:
                throw new InvalidOperationException("nœud JSON inattendu");
        }
    }

    private static object? DepuisValeur(JsonValue valeur)
    {
        if (valeur.TryGetValue<JsonElement>(out var element))
        {
            return element.ValueKind switch
            {
                JsonValueKind.String => element.GetString(),
                JsonValueKind.True => true,
                JsonValueKind.False => false,
                JsonValueKind.Null or JsonValueKind.Undefined => null,
                JsonValueKind.Number => Nombre(element.GetRawText()),
                _ => DepuisJson(JsonNode.Parse(element.GetRawText())),
            };
        }
        if (valeur.TryGetValue<string>(out var s)) return s;
        if (valeur.TryGetValue<bool>(out var b)) return b;
        if (valeur.TryGetValue<decimal>(out var d)) return d;
        if (valeur.TryGetValue<long>(out var l)) return (decimal)l;
        if (valeur.TryGetValue<int>(out var i)) return (decimal)i;
        if (valeur.TryGetValue<double>(out var x)) return Nombre(x.ToString("R", CultureInfo.InvariantCulture));
        throw new InvalidOperationException($"valeur JSON inattendue : {valeur.ToJsonString()}");
    }

    /// <summary>Lit l'écriture JSON d'un nombre en décimal exact.</summary>
    public static decimal Nombre(string ecriture)
    {
        if (decimal.TryParse(ecriture, NumberStyles.Float, CultureInfo.InvariantCulture, out var d)
            && (d != 0m || !MantisseNonNulle(ecriture))) return d;
        // Hors de portée, ou trop petit : un nombre non nul lu comme zéro (1e-40) est aussi un dépassement.
        throw new ErreurDepassement($"le nombre {ecriture} dépasse la portée des décimaux de la cible");
    }

    private static bool MantisseNonNulle(string ecriture)
    {
        foreach (var c in ecriture)
        {
            if (c is 'e' or 'E') return false;
            if (c is >= '1' and <= '9') return true;
        }
        return false;
    }

    public static JsonNode? VersJson(object? valeur) => valeur switch
    {
        null => null,
        bool b => JsonValue.Create(b),
        decimal d => JsonValue.Create(d),
        int i => JsonValue.Create((decimal)i),
        long l => JsonValue.Create((decimal)l),
        string s => JsonValue.Create(s),
        JsonNode n => n.DeepClone(),
        IReadOnlyDictionary<string, object?> objet => new JsonObject(objet.Select(p => KeyValuePair.Create(p.Key, VersJson(p.Value)))),
        IEnumerable<object?> liste => new JsonArray(liste.Select(VersJson).ToArray()),
        _ => throw new InvalidOperationException($"valeur non JSON : {valeur.GetType().Name}"),
    };

    public static string Ecrire(object? valeur) => VersJson(valeur)?.ToJsonString(OptionsEcriture) ?? "null";

    /// <summary>
    /// Égalité de deux valeurs JSON : même type, listes dans le même ordre, objets aux mêmes clés (ordre
    /// indifférent), nombres égaux en valeur (<c>4</c> et <c>4.0</c>). C'est la comparaison des vecteurs.
    /// </summary>
    public static bool EgalesJson(object? a, object? b)
    {
        switch (a)
        {
            case null: return b is null;
            case bool x: return b is bool yb && x == yb;
            case decimal x: return b is decimal yd && x == yd;
            case string x: return b is string ys && string.Equals(x, ys, StringComparison.Ordinal);
            case IReadOnlyDictionary<string, object?> x:
                if (b is not IReadOnlyDictionary<string, object?> oy || x.Count != oy.Count) return false;
                foreach (var (cle, valeur) in x)
                    if (!oy.TryGetValue(cle, out var autre) || !EgalesJson(valeur, autre)) return false;
                return true;
            case IReadOnlyList<object?> x:
                if (b is not IReadOnlyList<object?> ly || x.Count != ly.Count) return false;
                for (var i = 0; i < x.Count; i++) if (!EgalesJson(x[i], ly[i])) return false;
                return true;
            default:
                return false;
        }
    }

    /// <summary>Écriture d'un nombre sans zéro superflu (<c>12.50</c> donne <c>12.5</c>), en notation simple.</summary>
    public static string EcrireNombre(decimal d)
    {
        var normalise = d / 1.0000000000000000000000000000m;
        var texte = normalise.ToString(CultureInfo.InvariantCulture);
        if (texte.Contains('.')) texte = texte.TrimEnd('0').TrimEnd('.');
        return texte == "-0" ? "0" : texte;
    }

    /// <summary>Comparaison de deux textes dans l'ordre des points de code (celui d'un tri binaire UTF-8).</summary>
    public static int ComparerPointsDeCode(string a, string b)
    {
        var ea = a.EnumerateRunes();
        var eb = b.EnumerateRunes();
        while (true)
        {
            var sa = ea.MoveNext();
            var sb = eb.MoveNext();
            if (!sa || !sb) return sa == sb ? 0 : (sa ? 1 : -1);
            var c = ea.Current.Value.CompareTo(eb.Current.Value);
            if (c != 0) return c;
        }
    }

    public static bool EstListe(object? valeur) => valeur is IReadOnlyList<object?>;
    public static bool EstObjet(object? valeur) => valeur is IReadOnlyDictionary<string, object?>;

    /// <summary>Texte lisible d'une valeur dans un message d'erreur.</summary>
    public static string Apercu(object? valeur)
    {
        var texte = Ecrire(valeur);
        return texte.Length > 80 ? string.Concat(texte.AsSpan(0, 77), "...") : texte;
    }

    internal static string Echapper(string s)
    {
        var sb = new StringBuilder(s.Length + 2);
        foreach (var c in s) sb.Append(c == '\'' ? "''" : c.ToString());
        return sb.ToString();
    }
}
