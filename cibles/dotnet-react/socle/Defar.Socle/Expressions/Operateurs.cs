using System.Text.Json.Nodes;

namespace Defar.Socle.Expressions;

/// <summary>
/// Bibliothèque fermée des opérateurs (docs/expressions.md) : JSON Logic standard, opérateurs de la
/// plateforme et appel de règle. Tout autre opérateur est refusé, même dans une branche non évaluée.
/// </summary>
public static class Operateurs
{
    public static readonly IReadOnlySet<string> Standard = new HashSet<string>(StringComparer.Ordinal)
    {
        "var", "missing", "missing_some",
        "if", "?:", "==", "===", "!=", "!==", "!", "!!", "or", "and",
        ">", ">=", "<", "<=", "max", "min",
        "+", "-", "*", "/", "%",
        "map", "reduce", "filter", "all", "none", "some", "merge", "in",
        "cat", "substr", "log",
    };

    public static readonly IReadOnlySet<string> Plateforme = new HashSet<string>(StringComparer.Ordinal)
    {
        "today", "now", "hoursBetween", "daysBetween", "currentUser", "hasRole",
    };

    public static readonly IReadOnlySet<string> DeListe = new HashSet<string>(StringComparer.Ordinal)
    {
        "map", "reduce", "filter", "all", "none", "some",
    };

    public static bool Connu(string nom) => Standard.Contains(nom) || Plateforme.Contains(nom) || nom == "rule";

    /// <summary>Opérateurs sans argument : <c>null</c> vaut la liste vide (<c>{ "today": null }</c>).</summary>
    public static bool SansArgument(string nom) => nom is "today" or "now" or "currentUser";

    /// <summary>Nombre d'arguments admis (minimum, maximum ; maximum <c>-1</c> : sans limite).</summary>
    public static (int Min, int Max) Arite(string nom) => nom switch
    {
        "==" or "===" or "!=" or "!==" or "/" or "%" or "in" or "missing_some" => (2, 2),
        "map" or "filter" or "all" or "none" or "some" => (2, 2),
        "hoursBetween" or "daysBetween" => (2, 2),
        "!" or "!!" or "hasRole" or "log" => (1, 1),
        "<" or "<=" or ">" or ">=" => (2, 3),
        "reduce" or "substr" => (2, 3),
        "-" => (1, 2),
        "*" or "max" or "min" => (1, -1),
        "today" or "now" or "currentUser" => (0, 0),
        _ => (0, -1),
    };

    /// <summary>Arguments d'un opérateur : un tableau donne ses éléments, toute autre valeur est l'unique argument.</summary>
    public static IReadOnlyList<JsonNode?> Arguments(string nom, JsonNode? argument)
    {
        if (argument is JsonArray tableau) return tableau.ToList();
        if (argument is null && SansArgument(nom)) return [];
        return [argument];
    }
}
