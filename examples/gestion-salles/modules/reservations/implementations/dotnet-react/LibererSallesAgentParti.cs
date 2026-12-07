using System.Text.Json.Nodes;
using Defar.Socle.Ilots;
using Defar.Socle.Json;

namespace Defar.Ilots.Reservations;

/// <summary>
/// Réaction reservations:liberer-salles-agent-parti à l'événement rh-socle:AgentParti — « Annuler les réservations
/// soumises ou validées dont l'agent est le demandeur et qui n'ont pas encore commencé, et supprimer ses
/// brouillons. Les réservations déjà commencées ou closes ne changent pas. » Charge utile : <c>{ matricule, structure }</c>.
/// </summary>
[Ilot("reservations:subscriptions.liberer-salles-agent-parti")]
public sealed class LibererSallesAgentParti : IIlotReaction
{
    public void Reagir(ContexteIlot contexte)
    {
        var matricule = Valeurs.VersJson(contexte.Charge?.GetValueOrDefault("matricule"));
        JsonObject DuDemandeur() => new() { ["=="] = new JsonArray(new JsonObject { ["var"] = "demandeur.matricule" }, matricule?.DeepClone()) };

        var brouillons = contexte.Donnees.Chercher("Reservation", new JsonObject
        {
            ["and"] = new JsonArray(DuDemandeur(), new JsonObject { ["=="] = new JsonArray(new JsonObject { ["var"] = "statut" }, "BROUILLON") }),
        });
        foreach (var reservation in brouillons) contexte.Donnees.Supprimer("Reservation", (string)reservation["id"]!);

        var aVenir = contexte.Donnees.Chercher("Reservation", new JsonObject
        {
            ["and"] = new JsonArray(
                DuDemandeur(),
                new JsonObject { ["in"] = new JsonArray(new JsonObject { ["var"] = "statut" }, new JsonArray("SOUMISE", "VALIDEE")) },
                new JsonObject { [">"] = new JsonArray(new JsonObject { ["var"] = "debut" }, new JsonObject { ["now"] = new JsonArray() }) }),
        });
        foreach (var reservation in aVenir) contexte.Donnees.Transition("Reservation", (string)reservation["id"]!, "annuler");
    }
}
