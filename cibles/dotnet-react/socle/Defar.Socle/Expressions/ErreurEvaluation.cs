namespace Defar.Socle.Expressions;

/// <summary>
/// Échec d'une évaluation (docs/expressions.md). Le code dit la famille de l'erreur, avec les mêmes noms que
/// l'évaluateur de référence (<c>src/evaluation.js</c>) et le socle Java : <c>operateur-inconnu</c>,
/// <c>arite-operateur</c>, <c>type-operande</c>, <c>variable-invalide</c>, <c>depassement</c>,
/// <c>regle-sans-registre</c>, <c>regle-en-echec</c>, <c>contexte-invalide</c> ; le registre des règles ajoute
/// <c>regle-inconnue</c> et <c>not-implemented</c>.
/// </summary>
public sealed class ErreurEvaluation(string code, string message) : Exception(message)
{
    public string Code { get; } = code;
}
