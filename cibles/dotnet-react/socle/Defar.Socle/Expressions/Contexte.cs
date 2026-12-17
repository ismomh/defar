using NodaTime;

namespace Defar.Socle.Expressions;

/// <summary>
/// Utilisateur connecté vu par une expression : son enregistrement dans l'entité des utilisateurs (ou
/// <c>null</c>) et ses rôles de module (noms qualifiés dans une application, noms courts dans les vecteurs).
/// </summary>
public sealed record UtilisateurEvaluation(object? Enregistrement, IReadOnlySet<string> Roles);

/// <summary>
/// Contexte d'évaluation (docs/execution.md, « Expressions et règles ») : horloge (figée pendant toute
/// l'évaluation), fuseau de l'application, utilisateur (<c>null</c> : personne, ou le système) et registre
/// des règles nommées.
/// </summary>
public sealed record ContexteEvaluation
{
    public Instant Maintenant { get; init; }
    public DateTimeZone Fuseau { get; init; } = DateTimeZone.Utc;
    public UtilisateurEvaluation? Utilisateur { get; init; }
    public IRegistreRegles? Regles { get; init; }

    public ContexteEvaluation(Instant maintenant) => Maintenant = maintenant;

    public static ContexteEvaluation Depuis(IClock horloge) => new(horloge.GetCurrentInstant());

    public LocalDate Aujourdhui => Maintenant.InZone(Fuseau).Date;
}
