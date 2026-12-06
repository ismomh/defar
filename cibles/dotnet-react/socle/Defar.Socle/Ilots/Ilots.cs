using System.Text.Json.Nodes;

namespace Defar.Socle.Ilots;

// Parties « à implémenter » (docs/execution.md, « Parties à implémenter ») : le seul code propre à une
// application. Une partie est une classe de l'application qui porte l'attribut [Ilot("module:élément")] et
// met en œuvre l'interface de son usage. Elle n'a pas d'état partagé entre deux appels et n'accède aux données
// que par son contexte. Les usages du workflow et des événements (approbateur, réaction, API d'opération)
// viendront avec le moteur de processus (étape 3 du chantier).

/// <summary>Repère une partie à implémenter : la référence de l'élément du modèle (<c>reservations:rules.pasDeChevauchement</c>).</summary>
[AttributeUsage(AttributeTargets.Class, AllowMultiple = false, Inherited = false)]
public sealed class IlotAttribute(string element) : Attribute
{
    public string Element { get; } = element;
}

/// <summary>Règle d'usage <c>validation</c> : vraie si l'enregistrement la respecte.</summary>
public interface IIlotValidation
{
    bool Valider(ContexteIlot contexte);
}

/// <summary>Règle d'usage <c>condition</c> : vraie si la condition est remplie.</summary>
public interface IIlotCondition
{
    bool Evaluer(ContexteIlot contexte);
}

/// <summary>Attribut calculé (usage <c>computation</c>) : la valeur, dans le type de l'attribut (ou <c>null</c>).</summary>
public interface IIlotCalcul
{
    object? Calculer(ContexteIlot contexte);
}

/// <summary>
/// Filtre (usage <c>filter</c> : règle de filtre ou filtre de rôle) : une expression sur l'entité, dans le
/// sous-ensemble traduisible en requête ; <c>null</c> ou <c>false</c> : rien n'est visible.
/// </summary>
public interface IIlotFiltre
{
    JsonNode? Filtre(ContexteIlot contexte);
}

/// <summary>
/// Données vues par une partie : vues des enregistrements vivants, sans droits. Une entité se désigne par son
/// nom court (module de la partie) ou sa référence qualifiée ; un filtre est une expression traduisible.
/// </summary>
public interface IDonneesIlot
{
    IReadOnlyDictionary<string, object?>? Lire(string entite, string id);
    IReadOnlyList<IReadOnlyDictionary<string, object?>> Chercher(string entite, JsonNode? filtre = null, string? tri = null, int? limite = null);
    long Compter(string entite, JsonNode? filtre = null);
}

/// <summary>
/// Contexte d'un appel : l'enregistrement (vue : attributs, calculés, relations lues à la demande), les
/// paramètres de la règle (un enregistrement désigné y est sa vue, un nom de champ reste un texte), les données,
/// l'horloge et l'utilisateur.
/// </summary>
public sealed record ContexteIlot(
    string Element,
    IReadOnlyDictionary<string, object?>? Enregistrement,
    IReadOnlyDictionary<string, object?> Parametres,
    IDonneesIlot Donnees,
    string Maintenant,
    string Aujourdhui,
    IReadOnlyDictionary<string, object?>? Utilisateur,
    IReadOnlySet<string> Roles);
