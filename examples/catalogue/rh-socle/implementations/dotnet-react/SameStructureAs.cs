using System.Text.Json.Nodes;
using Defar.Socle.Ilots;
using Defar.Socle.Json;

namespace Defar.Ilots.RhSocle;

/// <summary>
/// Règle rh-socle:sameStructureAs (filter) — « L'agent désigné par le champ appartient à la structure de
/// l'utilisateur connecté. » Paramètre <c>field</c> : attribut ou relation qui désigne un agent. Rend l'expression
/// du filtre, ou <c>false</c> (rien n'est visible) quand l'utilisateur n'est rattaché à aucune structure.
/// </summary>
[Ilot("rh-socle:rules.sameStructureAs")]
public sealed class SameStructureAs : IIlotFiltre
{
    public JsonNode? Filtre(ContexteIlot contexte)
    {
        if (contexte.Utilisateur?.GetValueOrDefault("structure") is not IReadOnlyDictionary<string, object?> structure) return JsonValue.Create(false);
        var champ = contexte.Parametres.GetValueOrDefault("field") as string;
        return new JsonObject
        {
            ["=="] = new JsonArray(new JsonObject { ["var"] = $"{champ}.structure" }, Valeurs.VersJson(structure.GetValueOrDefault("id"))),
        };
    }
}
