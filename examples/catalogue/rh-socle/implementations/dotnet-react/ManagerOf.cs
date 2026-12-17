using Defar.Socle.Ilots;

namespace Defar.Ilots.RhSocle;

/// <summary>
/// Règle rh-socle:managerOf (approver) — « Responsable de la structure de l'agent ; si l'agent est lui-même
/// responsable, celui de la structure parente. » Paramètre <c>of</c> : l'agent dont on cherche le responsable
/// (sa vue). Rend un agent, ou <c>null</c> s'il n'en a pas.
/// </summary>
[Ilot("rh-socle:rules.managerOf")]
public sealed class ManagerOf : IIlotApprobateur
{
    public object? Approbateurs(ContexteIlot contexte)
    {
        if (contexte.Parametres.GetValueOrDefault("of") is not IReadOnlyDictionary<string, object?> agent) return null;
        var vues = new HashSet<string>(StringComparer.Ordinal);
        // Remontée de l'organigramme, en se gardant d'une boucle (structure déjà vue).
        for (var structure = agent.GetValueOrDefault("structure") as IReadOnlyDictionary<string, object?>;
             structure is not null && structure.GetValueOrDefault("id") is string id && vues.Add(id);
             structure = structure.GetValueOrDefault("parent") as IReadOnlyDictionary<string, object?>)
        {
            if (structure.GetValueOrDefault("responsable") is IReadOnlyDictionary<string, object?> responsable
                && !Equals(responsable.GetValueOrDefault("id"), agent.GetValueOrDefault("id")))
                return responsable;
        }
        return null;
    }
}
