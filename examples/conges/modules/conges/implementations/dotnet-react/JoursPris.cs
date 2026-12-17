using System.Globalization;
using System.Text.Json.Nodes;
using Defar.Socle.Ilots;
using Defar.Socle.Json;

namespace Defar.Ilots.Conges;

/// <summary>
/// Attribut calculé conges:SoldeConge.joursPris — somme des jours ouvrés des demandes de congé annuel
/// (type ANNUEL) de l'agent, à l'état VALIDEE, dont la date de début tombe dans l'année du solde.
/// Une demande aux jours ouvrés vides compte pour zéro ; zéro s'il n'y a aucune demande.
/// </summary>
[Ilot("conges:entities.SoldeConge.attributes.joursPris")]
public sealed class JoursPris : IIlotCalcul
{
    public object? Calculer(ContexteIlot contexte)
    {
        var solde = contexte.Enregistrement;
        if (solde is null) return 0m;
        var agent = Identifiant(solde.GetValueOrDefault("agent"));
        var annee = Entier(solde.GetValueOrDefault("annee"));
        // Sans agent ni année, aucune demande ne peut être rattachée au solde.
        if (agent is null || annee is not { } a) return 0m;

        // Dates AAAA-MM-JJ comparées comme textes : seule l'année de la date de début compte, si bien qu'une
        // demande à cheval sur deux années est entièrement rattachée à l'année de son début.
        var filtre = new JsonObject
        {
            ["and"] = new JsonArray(
                Egal("agent.id", Valeurs.VersJson(agent)),
                Egal("type", "ANNUEL"),
                Egal("statut", "VALIDEE"),
                new JsonObject { [">="] = new JsonArray(new JsonObject { ["var"] = "dateDebut" }, $"{a:0000}-01-01") },
                new JsonObject { ["<="] = new JsonArray(new JsonObject { ["var"] = "dateDebut" }, $"{a:0000}-12-31") }),
        };

        var total = 0m;
        foreach (var demande in contexte.Donnees.Chercher("DemandeConge", filtre))
        {
            // Jours ouvrés vides (dates manquantes ou incohérentes) : la demande compte pour zéro.
            total += Nombre(demande.GetValueOrDefault("joursOuvres")) ?? 0m;
        }
        return total;
    }

    private static JsonObject Egal(string attribut, JsonNode? valeur) =>
        new() { ["=="] = new JsonArray(new JsonObject { ["var"] = attribut }, valeur) };

    /// <summary>Identifiant d'une relation, qu'elle soit fournie comme enregistrement ou comme simple identifiant.</summary>
    private static object? Identifiant(object? relation) =>
        relation is IReadOnlyDictionary<string, object?> objet ? objet.GetValueOrDefault("id") : relation;

    /// <summary>Valeur numérique d'un attribut, ou <c>null</c> s'il est vide.</summary>
    private static decimal? Nombre(object? valeur) => valeur switch
    {
        decimal d => d,
        int i => i,
        long l => l,
        double x when double.IsFinite(x) => (decimal)x,
        _ => null,
    };

    /// <summary>Année entière (nombre ou texte numérique), ou <c>null</c> si absente ou non entière.</summary>
    private static int? Entier(object? valeur)
    {
        var nombre = Nombre(valeur);
        if (nombre is null && valeur is string texte
            && decimal.TryParse(texte.Trim(), NumberStyles.Number, CultureInfo.InvariantCulture, out var lu))
            nombre = lu;
        if (nombre is not { } n || n != decimal.Truncate(n) || n < int.MinValue || n > int.MaxValue) return null;
        return (int)n;
    }
}
