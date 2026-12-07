using System.Text.Json.Nodes;
using Defar.Socle.Ilots;

namespace Defar.Ilots.Conges;

/// <summary>
/// Règle conges:rules.absencesDuMois (filtre de DemandeConge) — demandes VALIDEE dont la période chevauche
/// le mois civil en cours : date de début au plus tard le dernier jour du mois et date de fin au plus tôt
/// le premier jour du mois (bornes incluses).
/// </summary>
[Ilot("conges:rules.absencesDuMois")]
public sealed class AbsencesDuMois : IIlotFiltre
{
    public JsonNode? Filtre(ContexteIlot contexte)
    {
        // « Aujourdhui » est déjà la date du jour dans le fuseau de l'application, selon son horloge :
        // on en tire le mois en cours sans jamais consulter l'horloge du système.
        if (Outils.Date(contexte.Aujourdhui) is not { } aujourdhui) return false;

        var premier = new DateOnly(aujourdhui.Year, aujourdhui.Month, 1);
        var dernier = premier.AddMonths(1).AddDays(-1);

        // Dates AAAA-MM-JJ : l'ordre des chaînes est celui des dates.
        return new JsonObject
        {
            ["and"] = new JsonArray(
                Comparer("==", "statut", "VALIDEE"),
                Comparer("<=", "dateDebut", Outils.Ecrire(dernier)),
                Comparer(">=", "dateFin", Outils.Ecrire(premier))),
        };
    }

    private static JsonObject Comparer(string operateur, string attribut, string valeur) =>
        new() { [operateur] = new JsonArray(new JsonObject { ["var"] = attribut }, valeur) };
}
