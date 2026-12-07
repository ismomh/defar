using System.Reflection;
using Defar.Ilots.RhSocle;
using Defar.Socle.Ilots;
using Defar.Socle.Modele;

namespace Defar.Socle.Tests;

/// <summary>
/// Îlots C# des applications de référence (assemblage Defar.Ilots.Exemples) : les instances des parties à
/// implémenter d'un modèle, pour <see cref="RegistreIlots.Depuis"/>.
/// </summary>
public static class IlotsDesExemples
{
    private static readonly Assembly Assemblage = typeof(ManagerOf).Assembly;

    /// <summary>Une instance de chaque îlot dont l'élément est une partie à implémenter du modèle, sauf <paramref name="sauf"/>.</summary>
    public static Dictionary<string, object> Pour(ModeleResolu modele, params string[] sauf)
    {
        var elements = modele.AImplementer.Select(p => p.Element).Except(sauf).ToHashSet(StringComparer.Ordinal);
        var instances = new Dictionary<string, object>(StringComparer.Ordinal);
        foreach (var type in Assemblage.GetTypes())
            if (type.GetCustomAttribute<IlotAttribute>() is { } ilot && elements.Contains(ilot.Element))
                instances[ilot.Element] = Activator.CreateInstance(type)!;
        return instances;
    }
}
