using System.Text.Json.Nodes;
using Defar.Socle.Ilots;

namespace Defar.Ilots.Conges;

/// <summary>
/// Règle conges:rules.absencesDuMois (filtre de DemandeConge) — demandes VALIDEE dont la période chevauche le mois
/// civil en cours : date de début au plus tard le dernier jour du mois et date de fin au plus tôt le premier jour
/// du mois (bornes incluses). Le mois vient de la date du jour de l'application, jamais de l'horloge du système.
/// </summary>
[Ilot("conges:rules.absencesDuMois")]
public sealed class AbsencesDuMois : IIlotFiltre
{
    public JsonNode? Filtre(ContexteIlot contexte)
    {
        if (Outils.Date(contexte.Aujourdhui) is not { } aujourdhui) return JsonValue.Create(false);
        var premier = new DateOnly(aujourdhui.Year, aujourdhui.Month, 1);
        var dernier = premier.AddMonths(1).AddDays(-1);
        // Dates AAAA-MM-JJ : l'ordre des chaînes est celui des dates.
        return new JsonObject
        {
            ["and"] = new JsonArray(
                new JsonObject { ["=="] = new JsonArray(new JsonObject { ["var"] = "statut" }, "VALIDEE") },
                new JsonObject { ["<="] = new JsonArray(new JsonObject { ["var"] = "dateDebut" }, Outils.Ecrire(dernier)) },
                new JsonObject { [">="] = new JsonArray(new JsonObject { ["var"] = "dateFin" }, Outils.Ecrire(premier)) }),
        };
    }
}
