using System.Text.Json.Nodes;
using Defar.Socle.Ilots;

namespace Defar.Ilots.Conges;

/// <summary>
/// Attribut calculé conges:DemandeConge.joursOuvres — nombre de jours ouvrés de la période, bornes comprises : jours
/// du lundi au vendredi qui ne sont pas des jours fériés (JourFerie). Vide si une date manque ou si la date de fin
/// précède la date de début.
/// </summary>
[Ilot("conges:entities.DemandeConge.attributes.joursOuvres")]
public sealed class JoursOuvres : IIlotCalcul
{
    public object? Calculer(ContexteIlot contexte)
    {
        var demande = contexte.Enregistrement;
        if (Outils.Date(demande?.GetValueOrDefault("dateDebut")) is not { } premier
            || Outils.Date(demande?.GetValueOrDefault("dateFin")) is not { } dernier || dernier < premier)
            return null;
        // Jours fériés lus au moment du calcul, limités à la période (qui peut couvrir deux années).
        var feries = contexte.Donnees.Chercher("JourFerie", new JsonObject
        {
            ["and"] = new JsonArray(
                new JsonObject { [">="] = new JsonArray(new JsonObject { ["var"] = "date" }, Outils.Ecrire(premier)) },
                new JsonObject { ["<="] = new JsonArray(new JsonObject { ["var"] = "date" }, Outils.Ecrire(dernier)) }),
        });
        var datesFeriees = feries.Select(f => Outils.Date(f.GetValueOrDefault("date"))).OfType<DateOnly>().ToHashSet();
        var total = 0m;
        for (var jour = premier; jour <= dernier; jour = jour.AddDays(1))
        {
            // Un férié tombant un week-end n'est pas compté deux fois : le week-end est déjà exclu.
            var ouvrable = jour.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday);
            if (ouvrable && !datesFeriees.Contains(jour)) total += 1;
        }
        return total;
    }
}
