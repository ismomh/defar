using System.Text.Json.Nodes;

namespace Defar.Socle.Ilots;

// Parties « à implémenter » (docs/execution.md, « Parties à implémenter ») : le seul code propre à une
// application. Une partie est une classe de l'application qui porte l'attribut [Ilot("module:élément")] et
// met en œuvre l'interface de son usage. Elle n'a pas d'état partagé entre deux appels et n'accède aux données
// que par son contexte. Les usages du workflow et des événements (approbateur, réaction, API d'opération) sont
// appelés par le moteur de processus (Defar.Socle.Processus).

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
/// Approbateurs d'une étape (règle d'usage <c>approver</c>) : un ou plusieurs utilisateurs (enregistrements de
/// l'entité des utilisateurs, ou identifiants de connexion), ou <c>null</c>. Paramètres dans
/// <see cref="ContexteIlot.Parametres"/> (un enregistrement désigné y est sa vue).
/// </summary>
public interface IIlotApprobateur
{
    object? Approbateurs(ContexteIlot contexte);
}

/// <summary>
/// Réaction à un événement (usage <c>reaction</c>) : <see cref="ContexteIlot.Charge"/> (charge utile) et
/// <see cref="ContexteIlot.Evenement"/> (<c>{ name, version, at, record }</c>). Écrit par les données du contexte,
/// au nom du système ; une exception fait échouer la réaction (ses seules écritures sont annulées).
/// </summary>
public interface IIlotReaction
{
    void Reagir(ContexteIlot contexte);
}

/// <summary>Opération <c>custom</c> d'une API déclarée (usage <c>api</c>) : reçoit <see cref="ContexteIlot.Entree"/>, rend la réponse.</summary>
public interface IIlotApi
{
    object? Appeler(ContexteIlot contexte);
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

    /// <summary>Réaction et API seulement : crée un enregistrement au nom du système (validé comme toute écriture) ; rend sa vue.</summary>
    IReadOnlyDictionary<string, object?> Creer(string entite, IReadOnlyDictionary<string, object?> valeurs) =>
        throw new InvalidOperationException("les écritures ne sont permises qu'à une réaction ou à une API");

    /// <summary>Réaction et API seulement : modifie un enregistrement au nom du système ; rend sa vue.</summary>
    IReadOnlyDictionary<string, object?> Modifier(string entite, string id, IReadOnlyDictionary<string, object?> valeurs) =>
        throw new InvalidOperationException("les écritures ne sont permises qu'à une réaction ou à une API");

    /// <summary>Réaction et API seulement : supprime un enregistrement au nom du système.</summary>
    void Supprimer(string entite, string id) =>
        throw new InvalidOperationException("les écritures ne sont permises qu'à une réaction ou à une API");

    /// <summary>Réaction et API seulement : franchit une transition au nom du système ; rend la vue de l'enregistrement après elle.</summary>
    IReadOnlyDictionary<string, object?> Transition(string entite, string id, string transition, IReadOnlyDictionary<string, object?>? valeurs = null) =>
        throw new InvalidOperationException("les écritures ne sont permises qu'à une réaction ou à une API");
}

/// <summary>
/// Contexte d'un appel : l'enregistrement (vue : attributs, calculés, relations lues à la demande), les
/// paramètres de la règle (un enregistrement désigné y est sa vue, un nom de champ reste un texte), les données,
/// l'horloge et l'utilisateur ; pour une réaction, la charge utile et l'événement ; pour une API, l'entrée.
/// </summary>
public sealed record ContexteIlot(
    string Element,
    IReadOnlyDictionary<string, object?>? Enregistrement,
    IReadOnlyDictionary<string, object?> Parametres,
    IDonneesIlot Donnees,
    string Maintenant,
    string Aujourdhui,
    IReadOnlyDictionary<string, object?>? Utilisateur,
    IReadOnlySet<string> Roles,
    IReadOnlyDictionary<string, object?>? Charge = null,
    IReadOnlyDictionary<string, object?>? Evenement = null,
    object? Entree = null);
