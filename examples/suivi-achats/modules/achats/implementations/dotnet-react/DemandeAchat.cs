using System.Text.Json.Nodes;
using Defar.Socle.Ilots;
using Defar.Socle.Json;

namespace Defar.Ilots.Achats;

/// <summary>
/// Filtre du rôle achats:responsable sur DemandeAchat — « Les demandes des agents de la structure dont
/// l'utilisateur est responsable, et de toutes les structures qui en dépendent, à tous les niveaux. Rien
/// s'il n'est responsable d'aucune structure. » Rend l'expression du filtre, ou <c>false</c> (rien n'est visible).
/// </summary>
[Ilot("achats:roles.responsable.DemandeAchat")]
public sealed class DemandeAchat : IIlotFiltre
{
    public JsonNode? Filtre(ContexteIlot contexte)
    {
        var utilisateur = contexte.Utilisateur?.GetValueOrDefault("id");
        if (utilisateur is null) return JsonValue.Create(false);

        var structures = contexte.Donnees.Chercher("rh-socle:Structure");
        var perimetre = new HashSet<object>(
            structures.Where(s => Equals(IdDe(s.GetValueOrDefault("responsable")), utilisateur))
                      .Select(s => s.GetValueOrDefault("id"))
                      .OfType<object>());
        if (perimetre.Count == 0) return JsonValue.Create(false);

        // Descente dans l'organigramme, jusqu'à ne plus rien ajouter (une structure déjà vue n'est pas
        // ré-ajoutée : une boucle éventuelle dans l'organigramme termine donc).
        for (var ajoute = true; ajoute;)
        {
            ajoute = false;
            foreach (var s in structures)
            {
                var parent = IdDe(s.GetValueOrDefault("parent"));
                if (parent is not null && perimetre.Contains(parent)
                    && s.GetValueOrDefault("id") is { } id && perimetre.Add(id))
                    ajoute = true;
            }
        }

        // Filtre par code de structure, comme l'implémentation de référence.
        var codes = new JsonArray(structures
            .Where(s => s.GetValueOrDefault("id") is { } id && perimetre.Contains(id))
            .Select(s => Valeurs.VersJson(s.GetValueOrDefault("code")))
            .ToArray());
        return new JsonObject
        {
            ["in"] = new JsonArray(new JsonObject { ["var"] = "demandeur.structure.code" }, codes),
        };
    }

    private static object? IdDe(object? relation) =>
        relation is IReadOnlyDictionary<string, object?> cible ? cible.GetValueOrDefault("id") : null;
}
