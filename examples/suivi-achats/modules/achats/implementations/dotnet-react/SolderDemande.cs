using Defar.Socle.Ilots;

namespace Defar.Ilots.Achats;

/// <summary>
/// API achats:solder-demande — « Solde la demande désignée par son identifiant : si elle est commandée,
/// elle passe à l'état « Reçue » ; dans tout autre état, ou si la demande n'existe pas, rien ne change.
/// Rend l'identifiant reçu, le statut de la demande après l'appel (vide si elle n'existe pas) et « soldee »
/// (vrai si l'appel l'a fait passer à « Reçue »). »
/// Entrée : <c>demande</c> ; sortie : <c>demande</c>, <c>statut</c>, <c>soldee</c>.
/// </summary>
[Ilot("achats:api.solder-demande")]
public sealed class SolderDemande : IIlotApi
{
    public object? Appeler(ContexteIlot contexte)
    {
        // Seul un identifiant textuel non vide désigne une demande (comme la référence : une valeur
        // d'un autre type est rendue vide, sans lecture).
        var identifiant = (contexte.Entree as IReadOnlyDictionary<string, object?>)?.GetValueOrDefault("demande") as string;
        var demande = string.IsNullOrEmpty(identifiant) ? null : contexte.Donnees.Lire("DemandeAchat", identifiant);
        if (demande is null) return Resultat(identifiant, null, false);

        var statut = demande.GetValueOrDefault("statut");
        if (!Equals(statut, "COMMANDEE")) return Resultat(identifiant, statut, false);

        var apres = contexte.Donnees.Transition("DemandeAchat", identifiant!, "recevoir");
        return Resultat(identifiant, apres.GetValueOrDefault("statut"), true);
    }

    private static Dictionary<string, object?> Resultat(string? demande, object? statut, bool soldee) => new()
    {
        ["demande"] = demande,
        ["statut"] = statut,
        ["soldee"] = soldee,
    };
}
