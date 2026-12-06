using System.Text.Json.Nodes;
using Defar.Socle.Ilots;
using Defar.Socle.Json;

namespace Defar.Ilots.Reservations;

/// <summary>
/// Règle reservations:pasDeChevauchement (validation de Reservation) — « Une salle ne peut pas être
/// réservée deux fois sur des créneaux qui se chevauchent. Deux créneaux qui se suivent (l'un finit
/// quand l'autre commence) ne se chevauchent pas. Les réservations rejetées ou annulées ne comptent
/// pas ; les brouillons comptent. »
/// </summary>
[Ilot("reservations:rules.pasDeChevauchement")]
public sealed class PasDeChevauchement : IIlotValidation
{
    private static readonly string[] Closes = ["REJETEE", "ANNULEE"];

    public bool Valider(ContexteIlot contexte)
    {
        var reservation = contexte.Enregistrement;
        if (reservation is null) return true;
        var debut = reservation.GetValueOrDefault("debut");
        var fin = reservation.GetValueOrDefault("fin");
        var statut = reservation.GetValueOrDefault("statut") as string;
        // Rien à comparer tant que le créneau n'est pas complet ; une réservation close n'occupe plus la salle.
        if (reservation.GetValueOrDefault("salle") is not IReadOnlyDictionary<string, object?> salle || debut is null || fin is null
            || (statut is not null && Closes.Contains(statut)))
            return true;
        var filtre = new JsonObject
        {
            ["and"] = new JsonArray(
                Operation("!=", new JsonObject { ["var"] = "id" }, Valeurs.VersJson(reservation.GetValueOrDefault("id"))),
                Operation("==", new JsonObject { ["var"] = "salle" }, Valeurs.VersJson(salle.GetValueOrDefault("id"))),
                new JsonObject { ["!"] = new JsonObject { ["in"] = new JsonArray(new JsonObject { ["var"] = "statut" }, new JsonArray(Closes.Select(c => (JsonNode)c).ToArray())) } },
                Operation("<", new JsonObject { ["var"] = "debut" }, Valeurs.VersJson(fin)),
                Operation(">", new JsonObject { ["var"] = "fin" }, Valeurs.VersJson(debut))),
        };
        return contexte.Donnees.Compter("Reservation", filtre) == 0;
    }

    private static JsonObject Operation(string operateur, JsonNode gauche, JsonNode? droite) =>
        new() { [operateur] = new JsonArray(gauche, droite) };
}
