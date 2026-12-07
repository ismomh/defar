using System.Text.Json.Nodes;
using Defar.Socle.Ilots;
using Defar.Socle.Json;

namespace Defar.Ilots.Reservations;

/// <summary>
/// Règle reservations:pasDeChevauchement (validation de Reservation) — « Une salle ne peut pas être réservée deux
/// fois sur des créneaux qui se chevauchent. Deux créneaux qui se suivent (l'un finit quand l'autre commence) ne se
/// chevauchent pas. Les réservations rejetées ou annulées ne comptent pas ; les brouillons comptent. »
/// </summary>
[Ilot("reservations:rules.pasDeChevauchement")]
public sealed class PasDeChevauchement : IIlotValidation
{
    // Statuts des réservations closes : elles n'occupent plus la salle.
    private static readonly string[] Closes = ["REJETEE", "ANNULEE"];

    public bool Valider(ContexteIlot contexte)
    {
        var reservation = contexte.Enregistrement;
        if (reservation is null) return true;

        var salleId = IdDe(reservation.GetValueOrDefault("salle"));
        var debut = reservation.GetValueOrDefault("debut");
        var fin = reservation.GetValueOrDefault("fin");
        var statut = reservation.GetValueOrDefault("statut") as string;

        // Rien à comparer tant que le créneau n'est pas complet ; une réservation close n'occupe plus la salle.
        if (EstVide(salleId) || EstVide(debut) || EstVide(fin) || (statut is not null && Closes.Contains(statut))) return true;

        // Chevauchement strict (autre.debut < fin et autre.fin > debut) : deux créneaux qui se touchent
        // seulement par une borne ne sont donc pas en conflit.
        var filtre = new JsonObject
        {
            ["and"] = new JsonArray(
                new JsonObject { ["!="] = new JsonArray(Var("id"), Valeurs.VersJson(reservation.GetValueOrDefault("id"))) },
                new JsonObject { ["=="] = new JsonArray(Var("salle"), Valeurs.VersJson(salleId)) },
                new JsonObject { ["!"] = new JsonObject { ["in"] = new JsonArray(Var("statut"), new JsonArray(Closes.Select(s => (JsonNode)s!).ToArray())) } },
                new JsonObject { ["<"] = new JsonArray(Var("debut"), Valeurs.VersJson(fin)) },
                new JsonObject { [">"] = new JsonArray(Var("fin"), Valeurs.VersJson(debut)) }),
        };
        return contexte.Donnees.Compter("Reservation", filtre) == 0;
    }

    private static JsonObject Var(string nom) => new() { ["var"] = nom };

    // Une relation se présente comme la vue de l'enregistrement lié ; on accepte aussi un identifiant seul.
    private static object? IdDe(object? relation) =>
        relation is IReadOnlyDictionary<string, object?> lie ? lie.GetValueOrDefault("id") : relation;

    private static bool EstVide(object? valeur) => valeur is null || valeur is string { Length: 0 };
}
