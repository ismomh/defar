using System.Reflection;
using Defar.Socle.Modele;

namespace Defar.Socle.Ilots;

/// <summary>Une partie à implémenter sans implémentation a été appelée hors du mode essai (<c>500</c>, <c>not-implemented</c>).</summary>
public sealed class ErreurPartieAbsente(string element) : Exception($"la partie « {element} » n'est pas implémentée")
{
    public string Element { get; } = element;
    public string Code => "not-implemented";
}

/// <summary>Partie sans implémentation, telle que la sert <c>GET /api/essai/non-implementes</c>.</summary>
public sealed record PartieNonImplementee(string Element, string Usage, string? Description, bool Called);

/// <summary>
/// Recensement des parties à implémenter (docs/execution.md, « Parties à implémenter ») : les classes marquées
/// <see cref="IlotAttribute"/> des assemblages de l'application, chacune derrière l'interface de son usage.
/// Une classe qui ne correspond à aucune partie du modèle, ou qui n'a pas l'interface de son usage, est refusée
/// au démarrage. En mode essai, une partie absente prend le comportement par défaut de son usage et son appel est
/// consigné ; sinon l'appel échoue (<see cref="ErreurPartieAbsente"/>).
/// </summary>
public sealed class RegistreIlots
{
    private readonly Dictionary<string, object> implementations;
    private readonly Dictionary<string, PartieAImplementer> parties;
    private readonly HashSet<string> integrees;
    private readonly HashSet<string> appelees = new(StringComparer.Ordinal);
    private readonly Lock verrou = new();

    public bool Essai { get; }

    private RegistreIlots(ModeleResolu modele, Dictionary<string, object> implementations, bool essai, IEnumerable<string> integrees)
    {
        this.implementations = implementations;
        parties = modele.AImplementer.ToDictionary(p => p.Element, StringComparer.Ordinal);
        this.integrees = new HashSet<string>(integrees, StringComparer.Ordinal);
        Essai = essai;
    }

    /// <summary>Interface attendue pour un usage, ou <c>null</c> pour un usage inconnu.</summary>
    public static Type? InterfaceDe(string usage) => usage switch
    {
        "validation" => typeof(IIlotValidation),
        "condition" => typeof(IIlotCondition),
        "computation" => typeof(IIlotCalcul),
        "filter" => typeof(IIlotFiltre),
        "approver" => typeof(IIlotApprobateur),
        "reaction" => typeof(IIlotReaction),
        "api" => typeof(IIlotApi),
        _ => null,
    };

    /// <summary>
    /// Recense les classes marquées des <paramref name="assemblages"/>. <paramref name="integrees"/> : parties
    /// fournies par le socle lui-même (<c>business-lifecycle:rules.awaitingDecision</c>), jamais absentes.
    /// </summary>
    public static RegistreIlots Recenser(ModeleResolu modele, IEnumerable<Assembly> assemblages, bool essai, IEnumerable<string>? integrees = null)
    {
        var parties = modele.AImplementer.ToDictionary(p => p.Element, StringComparer.Ordinal);
        var trouvees = new Dictionary<string, object>(StringComparer.Ordinal);
        foreach (var assemblage in assemblages.Distinct())
            foreach (var type in TypesDe(assemblage))
            {
                if (type.GetCustomAttribute<IlotAttribute>() is not { } marque) continue;
                if (!parties.TryGetValue(marque.Element, out var partie))
                    throw new InvalidOperationException($"îlot {type.FullName} : « {marque.Element} » n'est pas une partie à implémenter du modèle");
                var attendue = InterfaceDe(partie.Usage);
                if (attendue is not null && !attendue.IsAssignableFrom(type))
                    throw new InvalidOperationException($"îlot {type.FullName} : la partie « {marque.Element} » (usage {partie.Usage}) demande l'interface {attendue.Name}");
                if (type.IsAbstract || type.GetConstructor(Type.EmptyTypes) is null)
                    throw new InvalidOperationException($"îlot {type.FullName} : une classe concrète avec un constructeur sans paramètre est attendue");
                if (!trouvees.TryAdd(marque.Element, Activator.CreateInstance(type)!))
                    throw new InvalidOperationException($"deux îlots implémentent « {marque.Element} »");
            }
        return new RegistreIlots(modele, trouvees, essai, integrees ?? []);
    }

    /// <summary>Registre fait d'instances données (tests, application qui construit ses îlots elle-même).</summary>
    public static RegistreIlots Depuis(ModeleResolu modele, IReadOnlyDictionary<string, object> instances, bool essai, IEnumerable<string>? integrees = null) =>
        new(modele, new Dictionary<string, object>(instances, StringComparer.Ordinal), essai, integrees ?? []);

    private static IEnumerable<Type> TypesDe(Assembly assemblage)
    {
        try
        {
            return assemblage.GetTypes();
        }
        catch (ReflectionTypeLoadException e)
        {
            return e.Types.Where(t => t is not null)!;
        }
    }

    public bool EstImplementee(string element) => implementations.ContainsKey(element) || integrees.Contains(element);

    /// <summary>
    /// L'implémentation de <paramref name="element"/> derrière <typeparamref name="T"/> ; absente : <c>null</c> en
    /// mode essai (l'appel est consigné, l'appelant applique le comportement par défaut), sinon
    /// <see cref="ErreurPartieAbsente"/>.
    /// </summary>
    public T? Obtenir<T>(string element) where T : class
    {
        if (implementations.TryGetValue(element, out var impl))
            return impl as T ?? throw new InvalidOperationException($"l'îlot de « {element} » n'est pas un {typeof(T).Name}");
        if (!Essai) throw new ErreurPartieAbsente(element);
        lock (verrou) appelees.Add(element);
        return null;
    }

    /// <summary>Parties sans implémentation (hors parties fournies par le socle), dans l'ordre du modèle.</summary>
    public IReadOnlyList<PartieNonImplementee> NonImplementees()
    {
        lock (verrou)
            return parties.Values
                .Where(p => !EstImplementee(p.Element))
                .Select(p => new PartieNonImplementee(p.Element, p.Usage, p.Description, appelees.Contains(p.Element)))
                .ToList();
    }

    /// <summary>Oublie les appels consignés (réinitialisation du mode essai).</summary>
    public void OublierAppels()
    {
        lock (verrou) appelees.Clear();
    }
}
