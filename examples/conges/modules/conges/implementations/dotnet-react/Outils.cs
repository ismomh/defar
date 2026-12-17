using System.Globalization;

namespace Defar.Ilots.Conges;

/// <summary>Outils communs des îlots du module conges : dates AAAA-MM-JJ, identifiant d'une relation, nombre.</summary>
internal static class Outils
{
    /// <summary>Date AAAA-MM-JJ (les dix premiers caractères), ou <c>null</c> si elle est illisible.</summary>
    public static DateOnly? Date(object? valeur) =>
        valeur is string s && s.Length >= 10
        && DateOnly.TryParseExact(s[..10], "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : null;

    public static string Ecrire(DateOnly date) => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    /// <summary>Identifiant d'une relation, qu'elle soit fournie comme enregistrement ou comme simple identifiant.</summary>
    public static object? Identifiant(object? relation) =>
        relation is IReadOnlyDictionary<string, object?> objet ? objet.GetValueOrDefault("id") : relation;

    /// <summary>Nombre d'un attribut, ou <c>null</c> s'il est vide.</summary>
    public static decimal? Nombre(object? valeur) => valeur switch
    {
        decimal d => d,
        int i => i,
        long l => l,
        double x => (decimal)x,
        _ => null,
    };
}
