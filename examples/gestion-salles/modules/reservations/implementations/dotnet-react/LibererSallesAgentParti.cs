using System.Text.Json.Nodes;
using Defar.Socle.Ilots;
using Defar.Socle.Json;

namespace Defar.Ilots.Reservations;

/// <summary>
/// Réaction reservations:liberer-salles-agent-parti à l'événement rh-socle:AgentParti — « Annuler les
/// réservations soumises ou validées dont l'agent est le demandeur et qui n'ont pas encore commencé, et supprimer
/// ses brouillons. Les réservations déjà commencées ou closes ne changent pas. »
/// Charge : { matricule, structure }.
/// </summary>
[Ilot("reservations:subscriptions.liberer-salles-agent-parti")]
public sealed class LibererSallesAgentParti : IIlotReaction
{
    public void Reagir(ContexteIlot contexte)
    {
        var matricule = contexte.Charge?.GetValueOrDefault("matricule");
        // Sans matricule, aucun demandeur à reconnaître : rien à libérer.
        if (matricule is null) return;

        // Les brouillons de l'agent n'ont jamais été soumis : on les supprime purement et simplement.
        var brouillons = contexte.Donnees.Chercher("Reservation", new JsonObject
        {
            ["and"] = new JsonArray(
                DuDemandeur(matricule),
                new JsonObject { ["=="] = new JsonArray(Var("statut"), "BROUILLON") }),
        });
        foreach (var reservation in brouillons)
            contexte.Donnees.Supprimer("Reservation", (string)reservation["id"]!);

        // Les réservations en cours de circuit ou validées, et pas encore commencées (début strictement après
        // maintenant), sont annulées par leur transition pour libérer la salle ; les autres restent intactes.
        var aVenir = contexte.Donnees.Chercher("Reservation", new JsonObject
        {
            ["and"] = new JsonArray(
                DuDemandeur(matricule),
                new JsonObject { ["in"] = new JsonArray(Var("statut"), new JsonArray("SOUMISE", "VALIDEE")) },
                new JsonObject { [">"] = new JsonArray(Var("debut"), new JsonObject { ["now"] = new JsonArray() }) }),
        });
        foreach (var reservation in aVenir)
            contexte.Donnees.Transition("Reservation", (string)reservation["id"]!, "annuler");
    }

    // Réservations dont l'agent parti est le demandeur, reconnu par son matricule.
    private static JsonObject DuDemandeur(object matricule) =>
        new() { ["=="] = new JsonArray(Var("demandeur.matricule"), Valeurs.VersJson(matricule)) };

    private static JsonObject Var(string nom) => new() { ["var"] = nom };
}
