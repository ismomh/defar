using System.Text.Json.Nodes;

namespace Defar.Socle.Expressions;

/// <summary>
/// Contrôle syntaxique du « sous-ensemble traduisible en requête » (docs/expressions.md) sur le paramètre
/// <c>filter</c> d'une liste ou d'un agrégat : un opérateur hors de la liste, même dans une sous-expression qui ne
/// lit pas l'enregistrement, ou admis sous une forme non traduisible, est refusé. Les chemins vers plusieurs
/// enregistrements et les règles appelées relèvent de la traduction elle-même.
/// </summary>
public static class SousEnsembleTraduisible
{
    private static readonly HashSet<string> Traduisibles = new(StringComparer.Ordinal)
    {
        "var", "==", "===", "!=", "!==", "<", "<=", ">", ">=", "in", "and", "or", "!", "!!",
        "rule", "today", "now", "currentUser", "hasRole",
    };

    /// <summary>Opérateurs évalués avant la requête : leur valeur ne dépend pas de l'enregistrement.</summary>
    private static readonly HashSet<string> Constants = new(StringComparer.Ordinal) { "today", "now", "currentUser", "hasRole" };

    private static bool EstOperation(JsonNode? e) => e is JsonObject { Count: 1 };

    private static bool EstVariable(JsonNode? e) => e is JsonObject { Count: 1 } o && o.ContainsKey("var");

    private static bool EstConstante(JsonNode? e) => e switch
    {
        JsonArray liste => liste.All(EstConstante),
        JsonObject { Count: 1 } o => Constants.Contains(o.First().Key),
        _ => true,
    };

    private static bool FormeTraduisible(string op, IReadOnlyList<JsonNode?> args) => op switch
    {
        // var : un attribut désigné par son nom, sans valeur par défaut ({ "var": "" } n'est pas un attribut).
        "var" => args.Count == 1 && args[0] is JsonValue v && v.TryGetValue<string>(out var nom) && nom.Length > 0,
        // in : variable dans une liste littérale, ou sous-chaîne dans une variable texte.
        "in" => args.Count == 2 && (EstVariable(args[1]) || (args[1] is JsonArray && EstConstante(args[1]))),
        // hasRole : le rôle est connu avant la requête.
        "hasRole" => args.Count > 0 && args[0] is JsonValue r && r.TryGetValue<string>(out _),
        _ => true,
    };

    /// <summary>Opérateurs hors du sous-ensemble, dans l'ordre de leur rencontre (vide si le filtre se traduit).</summary>
    public static IReadOnlyList<string> OperateursHors(JsonNode? expression)
    {
        var hors = new List<string>();
        Visiter(expression, hors);
        return hors;
    }

    private static void Visiter(JsonNode? e, List<string> hors)
    {
        if (e is JsonArray liste)
        {
            foreach (var element in liste) Visiter(element, hors);
            return;
        }
        if (!EstOperation(e)) return;
        var (op, brut) = ((JsonObject)e!).First();
        IReadOnlyList<JsonNode?> args = brut is JsonArray a ? [.. a] : [brut];
        if (!Traduisibles.Contains(op) || !FormeTraduisible(op, args)) hors.Add(op);
        if (op == "var") return;
        if (op == "rule")
        {
            // Les paramètres sont des expressions du filtre ; l'objet qui les porte n'est pas une opération.
            if (args.Count > 1 && args[1] is JsonObject parametres)
                foreach (var (_, valeur) in parametres) Visiter(valeur, hors);
            return;
        }
        Visiter(brut, hors);
    }
}
