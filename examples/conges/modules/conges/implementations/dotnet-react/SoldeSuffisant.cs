using System.Globalization;
using System.Text.Json.Nodes;
using Defar.Socle.Ilots;
using Defar.Socle.Json;

namespace Defar.Ilots.Conges;

/// <summary>
/// Règle conges:rules.soldeSuffisant (validation de DemandeConge) — une demande de congé annuel ni refusée
/// ni annulée ne doit pas faire passer sous zéro le solde de l'agent pour l'année de sa date de début.
/// Total contrôlé : jours ouvrés de la demande + ceux des autres demandes ANNUEL du même agent, même année
/// de début, à l'état SOUMISE ou VALIDEE. Respectée si ce total ne dépasse pas les droits (0 sans solde).
/// </summary>
[Ilot("conges:rules.soldeSuffisant")]
public sealed class SoldeSuffisant : IIlotValidation
{
    public bool Valider(ContexteIlot contexte)
    {
        var demande = contexte.Enregistrement;
        // Maladie, congé exceptionnel : jamais contrôlés.
        if (demande is null || demande.GetValueOrDefault("type") as string != "ANNUEL") return true;
        if (demande.GetValueOrDefault("statut") is "REFUSEE" or "ANNULEE") return true;
        // Jours vides (dates manquantes ou incohérentes) : d'autres contrôles refusent la demande.
        if (Jours(demande) is not { } joursDemande) return true;
        if (demande.GetValueOrDefault("dateDebut") is not string dateDebut || dateDebut.Length == 0) return true;

        var agent = Outils.Identifiant(demande.GetValueOrDefault("agent"));
        // Sans agent (ou sans année lisible), impossible de retrouver un solde : les droits valent 0.
        if (agent is null || Annee(dateDebut) is not { } annee) return joursDemande <= 0m;

        var duMemeAgent = Egal("agent.id", Valeurs.VersJson(agent));
        var filtreSolde = new JsonObject { ["and"] = new JsonArray(duMemeAgent, Egal("annee", annee)) };
        var solde = contexte.Donnees.Chercher("SoldeConge", filtreSolde).FirstOrDefault();
        var droits = (solde is null ? null : Outils.Nombre(solde.GetValueOrDefault("droits"))) ?? 0m;

        // Comparaison de dates AAAA-MM-JJ par textes : seule l'année de la date de début compte, une demande
        // à cheval sur deux années est donc entièrement rattachée à l'année de son début.
        var filtreAutres = new JsonObject
        {
            ["and"] = new JsonArray(
                Egal("agent.id", Valeurs.VersJson(agent)),
                Egal("type", "ANNUEL"),
                new JsonObject { ["in"] = new JsonArray(new JsonObject { ["var"] = "statut" }, new JsonArray("SOUMISE", "VALIDEE")) },
                new JsonObject { [">="] = new JsonArray(new JsonObject { ["var"] = "dateDebut" }, $"{annee:0000}-01-01") },
                new JsonObject { ["<="] = new JsonArray(new JsonObject { ["var"] = "dateDebut" }, $"{annee:0000}-12-31") }),
        };

        var id = demande.GetValueOrDefault("id");
        var joursAutres = 0m;
        foreach (var autre in contexte.Donnees.Chercher("DemandeConge", filtreAutres))
        {
            // La demande elle-même (déjà enregistrée) est comptée une seule fois, avec ses valeurs en cours.
            if (id is not null && MemeId(autre.GetValueOrDefault("id"), id)) continue;
            joursAutres += Jours(autre) ?? 0m;
        }

        return joursDemande + joursAutres <= droits;
    }

    /// <summary>Jours ouvrés d'une demande, ou <c>null</c> s'ils sont vides.</summary>
    private static decimal? Jours(IReadOnlyDictionary<string, object?> demande) =>
        Outils.Nombre(demande.GetValueOrDefault("joursOuvres"));

    /// <summary>Année (quatre premiers caractères) d'une date AAAA-MM-JJ, ou <c>null</c> si illisible.</summary>
    private static int? Annee(string date) =>
        date.Length >= 4 && int.TryParse(date[..4], NumberStyles.None, CultureInfo.InvariantCulture, out var a) ? a : null;

    /// <summary>Deux identifiants égaux, quel que soit leur type d'origine (nombre ou texte).</summary>
    private static bool MemeId(object? a, object? b) =>
        a is not null && b is not null
        && (a.Equals(b) || Convert.ToString(a, CultureInfo.InvariantCulture) == Convert.ToString(b, CultureInfo.InvariantCulture));

    private static JsonObject Egal(string attribut, JsonNode? valeur) =>
        new() { ["=="] = new JsonArray(new JsonObject { ["var"] = attribut }, valeur) };
}
