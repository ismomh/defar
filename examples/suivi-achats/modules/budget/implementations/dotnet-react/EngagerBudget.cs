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
/// Charge : { objet, demandeur, structure, categorie, montant, urgence } ; l'enregistrement de l'événement est la demande.
/// </summary>
[Ilot("budget:subscriptions.engager-budget")]
public sealed class EngagerBudget : IIlotReaction
{
    public void Reagir(ContexteIlot contexte)
    {
        var charge = contexte.Charge ?? new Dictionary<string, object?>();
        var donnees = contexte.Donnees;
        var aujourdhui = contexte.Aujourdhui;

        // L'événement désigne la demande par son identifiant ; déjà engagée : rien à faire (pas de double engagement).
        var demande = contexte.Evenement?.GetValueOrDefault("record") as string;
        if (demande is not null && donnees.Compter("Engagement", Egal("demande", demande)) > 0) return;

        var exercice = Premier(donnees.Chercher("Exercice", new JsonObject
        {
            ["and"] = new JsonArray(
                Egal("ouvert", true),
                new JsonObject { ["<="] = new JsonArray(Var("debut"), aujourdhui) },
                new JsonObject { [">="] = new JsonArray(Var("fin"), aujourdhui) }),
        }));
        if (exercice is null)
            throw new InvalidOperationException(
                $"aucun exercice ouvert au {aujourdhui} : la demande « {charge.GetValueOrDefault("objet")} » ne peut pas être engagée");

        // Remonte de la structure du demandeur vers ses parentes jusqu'à trouver une ligne pour la catégorie ;
        // une boucle dans l'organigramme s'arrête à la structure déjà vue.
        var vues = new HashSet<string>();
        var structure = Premier(donnees.Chercher("rh-socle:Structure", Egal("code", charge.GetValueOrDefault("structure"))));
        IReadOnlyDictionary<string, object?>? ligne = null;
        while (structure is not null && structure.GetValueOrDefault("id") is string id && vues.Add(id) && ligne is null)
        {
            ligne = Premier(donnees.Chercher("LigneBudgetaire", new JsonObject
            {
                ["and"] = new JsonArray(
                    Egal("exercice", exercice["id"]),
                    Egal("structure", id),
                    Egal("categorie.code", charge.GetValueOrDefault("categorie"))),
            }));
            structure = Parent(donnees, structure);
        }
        if (ligne is null)
            throw new InvalidOperationException(
                $"aucune ligne budgétaire {exercice.GetValueOrDefault("annee")} pour la catégorie {charge.GetValueOrDefault("categorie")} et la structure {charge.GetValueOrDefault("structure")}");

        donnees.Creer("Engagement", new Dictionary<string, object?>
        {
            ["objet"] = charge.GetValueOrDefault("objet"),
            ["montant"] = charge.GetValueOrDefault("montant"),
            ["ligne"] = ligne["id"],
            ["demande"] = demande,
        });
    }

    // La relation « parent » d'une vue donne l'enregistrement lié ; par prudence, un identifiant seul est relu.
    private static IReadOnlyDictionary<string, object?>? Parent(IDonneesIlot donnees, IReadOnlyDictionary<string, object?> structure) =>
        structure.GetValueOrDefault("parent") switch
        {
            IReadOnlyDictionary<string, object?> vue => vue,
            string id => donnees.Lire("rh-socle:Structure", id),
            _ => null,
        };

    private static IReadOnlyDictionary<string, object?>? Premier(IReadOnlyList<IReadOnlyDictionary<string, object?>> enregistrements) =>
        enregistrements.Count > 0 ? enregistrements[0] : null;

    private static JsonObject Egal(string chemin, object? valeur) =>
        new() { ["=="] = new JsonArray(Var(chemin), Valeurs.VersJson(valeur)) };

    private static JsonObject Var(string nom) => new() { ["var"] = nom };
}
