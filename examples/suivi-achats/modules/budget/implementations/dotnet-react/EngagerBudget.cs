using System.Text.Json.Nodes;
using Defar.Socle.Ilots;
using Defar.Socle.Json;

namespace Defar.Ilots.Budget;

/// <summary>
/// Réaction budget:engager-budget à l'événement achats:DemandeApprouvee — « Créer un engagement du montant de la
/// demande approuvée (même objet, lié à la demande quand l'événement la désigne) sur la ligne budgétaire de
/// l'exercice ouvert dont les dates contiennent aujourd'hui, pour la catégorie de la demande et la structure du
/// demandeur. Si cette structure n'a pas de ligne pour la catégorie, prendre la ligne de la structure parente la
/// plus proche qui en a une. Une demande qui a déjà un engagement n'est pas engagée une seconde fois. Sans exercice
/// ouvert ou sans ligne budgétaire, l'engagement est impossible : la réaction échoue. »
/// Charge utile : <c>{ objet, demandeur, structure, categorie, montant, urgence }</c> ; <c>evenement.record</c> : la demande.
/// </summary>
[Ilot("budget:subscriptions.engager-budget")]
public sealed class EngagerBudget : IIlotReaction
{
    private static JsonObject Egal(string chemin, object? valeur) =>
        new() { ["=="] = new JsonArray(new JsonObject { ["var"] = chemin }, Valeurs.VersJson(valeur)) };

    public void Reagir(ContexteIlot contexte)
    {
        var charge = contexte.Charge ?? new Dictionary<string, object?>();
        var demande = contexte.Evenement?.GetValueOrDefault("record") as string;
        if (demande is not null && contexte.Donnees.Compter("Engagement", Egal("demande", demande)) > 0) return;

        var aujourdhui = contexte.Aujourdhui;
        var exercices = contexte.Donnees.Chercher("Exercice", new JsonObject
        {
            ["and"] = new JsonArray(
                Egal("ouvert", true),
                new JsonObject { ["<="] = new JsonArray(new JsonObject { ["var"] = "debut" }, aujourdhui) },
                new JsonObject { [">="] = new JsonArray(new JsonObject { ["var"] = "fin" }, aujourdhui) }),
        });
        if (exercices.Count == 0)
            throw new InvalidOperationException($"aucun exercice ouvert au {aujourdhui} : la demande « {charge.GetValueOrDefault("objet")} » ne peut pas être engagée");
        var exercice = exercices[0];

        var vues = new HashSet<string>(StringComparer.Ordinal);
        var structure = contexte.Donnees.Chercher("rh-socle:Structure", Egal("code", charge.GetValueOrDefault("structure"))).FirstOrDefault();
        IReadOnlyDictionary<string, object?>? ligne = null;
        // Remontée vers la structure parente la plus proche qui a une ligne pour la catégorie.
        while (structure is not null && structure.GetValueOrDefault("id") is string id && vues.Add(id) && ligne is null)
        {
            ligne = contexte.Donnees.Chercher("LigneBudgetaire", new JsonObject
            {
                ["and"] = new JsonArray(Egal("exercice", exercice["id"]), Egal("structure", id), Egal("categorie.code", charge.GetValueOrDefault("categorie"))),
            }).FirstOrDefault();
            structure = structure.GetValueOrDefault("parent") as IReadOnlyDictionary<string, object?>;
        }
        if (ligne is null)
            throw new InvalidOperationException(
                $"aucune ligne budgétaire {Texte(exercice.GetValueOrDefault("annee"))} pour la catégorie {charge.GetValueOrDefault("categorie")} et la structure {charge.GetValueOrDefault("structure")}");

        contexte.Donnees.Creer("Engagement", new Dictionary<string, object?>
        {
            ["objet"] = charge.GetValueOrDefault("objet"), ["montant"] = charge.GetValueOrDefault("montant"), ["ligne"] = ligne["id"], ["demande"] = demande,
        });
    }

    private static string Texte(object? valeur) => valeur is decimal d ? Valeurs.EcrireNombre(d) : valeur?.ToString() ?? "";
}
