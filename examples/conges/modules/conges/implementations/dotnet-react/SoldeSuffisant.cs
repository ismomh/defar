using System.Text.Json.Nodes;
using Defar.Socle.Ilots;
using Defar.Socle.Json;

namespace Defar.Ilots.Conges;

/// <summary>
/// Règle conges:rules.soldeSuffisant (validation de DemandeConge) — une demande de congé annuel ni refusée ni
/// annulée ne doit pas faire passer sous zéro le solde de l'agent pour l'année de sa date de début. Total contrôlé :
/// jours ouvrés de la demande + ceux des autres demandes ANNUEL du même agent, même année de début, à l'état SOUMISE
/// ou VALIDEE. Respectée si ce total ne dépasse pas les droits (0 sans solde).
/// </summary>
[Ilot("conges:rules.soldeSuffisant")]
public sealed class SoldeSuffisant : IIlotValidation
{
    public bool Valider(ContexteIlot contexte)
    {
        var demande = contexte.Enregistrement;
        // Maladie, exceptionnel : jamais contrôlés ; une demande refusée ou annulée ne consomme rien.
        if (demande is null || demande.GetValueOrDefault("type") as string != "ANNUEL") return true;
        if (demande.GetValueOrDefault("statut") is "REFUSEE" or "ANNULEE") return true;
        // Jours vides (dates manquantes ou incohérentes) : d'autres contrôles refusent la demande.
        if (Outils.Nombre(demande.GetValueOrDefault("joursOuvres")) is not { } joursDemande
            || Outils.Date(demande.GetValueOrDefault("dateDebut")) is not { } debut)
            return true;

        var agent = Outils.Identifiant(demande.GetValueOrDefault("agent"));
        var annee = debut.Year;
        var droits = 0m;
        var joursAutres = 0m;
        if (agent is not null)
        {
            JsonObject DuMemeAgent() => new() { ["=="] = new JsonArray(new JsonObject { ["var"] = "agent.id" }, Valeurs.VersJson(agent)) };
            var soldes = contexte.Donnees.Chercher("SoldeConge", new JsonObject
            {
                ["and"] = new JsonArray(DuMemeAgent(), new JsonObject { ["=="] = new JsonArray(new JsonObject { ["var"] = "annee" }, annee) }),
            });
            if (soldes.Count > 0 && Outils.Nombre(soldes[0].GetValueOrDefault("droits")) is { } d) droits = d;

            // L'année de la date de début seule compte : une demande à cheval sur deux années est rattachée à son début.
            var autres = contexte.Donnees.Chercher("DemandeConge", new JsonObject
            {
                ["and"] = new JsonArray(
                    DuMemeAgent(),
                    new JsonObject { ["=="] = new JsonArray(new JsonObject { ["var"] = "type" }, "ANNUEL") },
                    new JsonObject { ["in"] = new JsonArray(new JsonObject { ["var"] = "statut" }, new JsonArray("SOUMISE", "VALIDEE")) },
                    new JsonObject { [">="] = new JsonArray(new JsonObject { ["var"] = "dateDebut" }, $"{annee:0000}-01-01") },
                    new JsonObject { ["<="] = new JsonArray(new JsonObject { ["var"] = "dateDebut" }, $"{annee:0000}-12-31") }),
            });
            var id = demande.GetValueOrDefault("id");
            foreach (var autre in autres)
            {
                // La demande elle-même (déjà enregistrée) est comptée une seule fois, avec ses valeurs en cours.
                if (id is not null && Equals(autre.GetValueOrDefault("id"), id)) continue;
                joursAutres += Outils.Nombre(autre.GetValueOrDefault("joursOuvres")) ?? 0m;
            }
        }
        return joursDemande + joursAutres <= droits;
    }
}
