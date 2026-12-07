using System.Text.Json.Nodes;
using Defar.Socle.Ilots;

namespace Defar.Ilots.Achats;

/// <summary>
/// Filtre du rôle achats:responsable sur DemandeAchat — « Les demandes des agents de la structure dont
/// l'utilisateur est responsable, et de toutes les structures qui en dépendent, à tous les niveaux. Rien s'il n'est
/// responsable d'aucune structure. » Rend l'expression du filtre, ou <c>false</c> (rien n'est visible).
/// </summary>
[Ilot("achats:roles.responsable.DemandeAchat")]
public sealed class DemandesDuPerimetre : IIlotFiltre
{
    private static string? Id(object? relation) => (relation as IReadOnlyDictionary<string, object?>)?.GetValueOrDefault("id") as string;

    public JsonNode? Filtre(ContexteIlot contexte)
    {
        if (contexte.Utilisateur?.GetValueOrDefault("id") is not string utilisateur) return JsonValue.Create(false);
        var structures = contexte.Donnees.Chercher("rh-socle:Structure");
        var perimetre = structures.Where(s => Id(s.GetValueOrDefault("responsable")) == utilisateur)
            .Select(s => (string)s["id"]!).ToHashSet(StringComparer.Ordinal);
        if (perimetre.Count == 0) return JsonValue.Create(false);
        // Descente dans l'organigramme, jusqu'à ne plus rien ajouter.
        for (var ajoute = true; ajoute;)
        {
            ajoute = false;
            foreach (var s in structures)
                if (Id(s.GetValueOrDefault("parent")) is { } parent && perimetre.Contains(parent) && perimetre.Add((string)s["id"]!))
                    ajoute = true;
        }
        var codes = new JsonArray(structures.Where(s => perimetre.Contains((string)s["id"]!))
            .Select(s => (JsonNode?)JsonValue.Create(s.GetValueOrDefault("code") as string)).ToArray());
        return new JsonObject { ["in"] = new JsonArray(new JsonObject { ["var"] = "demandeur.structure.code" }, codes) };
    }
}
