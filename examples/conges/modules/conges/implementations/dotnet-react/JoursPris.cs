using System.Text.Json.Nodes;
using Defar.Socle.Ilots;
using Defar.Socle.Json;

namespace Defar.Ilots.Conges;

/// <summary>
/// Attribut calculé conges:SoldeConge.joursPris — somme des jours ouvrés des demandes de congé annuel (type ANNUEL)
/// de l'agent, à l'état VALIDEE, dont la date de début tombe dans l'année du solde. Une demande aux jours ouvrés
/// vides compte pour zéro ; zéro s'il n'y a aucune demande.
/// </summary>
[Ilot("conges:entities.SoldeConge.attributes.joursPris")]
public sealed class JoursPris : IIlotCalcul
{
    public object? Calculer(ContexteIlot contexte)
    {
        var solde = contexte.Enregistrement;
        var agent = Outils.Identifiant(solde?.GetValueOrDefault("agent"));
        // Sans agent ni année entière, aucune demande ne peut être rattachée au solde.
        if (agent is null || Outils.Nombre(solde?.GetValueOrDefault("annee")) is not { } annee || annee != decimal.Truncate(annee)) return 0m;
        var demandes = contexte.Donnees.Chercher("DemandeConge", new JsonObject
        {
            ["and"] = new JsonArray(
                new JsonObject { ["=="] = new JsonArray(new JsonObject { ["var"] = "agent.id" }, Valeurs.VersJson(agent)) },
                new JsonObject { ["=="] = new JsonArray(new JsonObject { ["var"] = "type" }, "ANNUEL") },
                new JsonObject { ["=="] = new JsonArray(new JsonObject { ["var"] = "statut" }, "VALIDEE") },
                new JsonObject { [">="] = new JsonArray(new JsonObject { ["var"] = "dateDebut" }, $"{annee:0000}-01-01") },
                new JsonObject { ["<="] = new JsonArray(new JsonObject { ["var"] = "dateDebut" }, $"{annee:0000}-12-31") }),
        });
        return demandes.Sum(d => Outils.Nombre(d.GetValueOrDefault("joursOuvres")) ?? 0m);
    }
}
