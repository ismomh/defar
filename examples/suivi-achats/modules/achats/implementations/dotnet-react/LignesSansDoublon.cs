using System.Globalization;
using System.Text.RegularExpressions;
using Defar.Socle.Ilots;

namespace Defar.Ilots.Achats;

/// <summary>
/// Règle achats:lignesSansDoublon (validation de DemandeAchat) — « Deux lignes d'une même demande ne portent pas la
/// même désignation. La comparaison ne tient compte ni de la casse, ni des espaces en début, en fin ou répétés
/// (« Ramette  A4 » et « ramette a4 » sont la même désignation). Une demande sans ligne est valide. »
/// </summary>
[Ilot("achats:rules.lignesSansDoublon")]
public sealed partial class LignesSansDoublon : IIlotValidation
{
    private static readonly CultureInfo Francais = CultureInfo.GetCultureInfo("fr-FR");

    [GeneratedRegex(@"\s+")]
    private static partial Regex Espaces();

    private static string Normaliser(object? designation) =>
        Espaces().Replace((designation as string ?? "").Trim(), " ").ToLower(Francais);

    public bool Valider(ContexteIlot contexte)
    {
        var vues = new HashSet<string>(StringComparer.Ordinal);
        foreach (var ligne in contexte.Enregistrement?.GetValueOrDefault("lignes") as IEnumerable<object?> ?? [])
            if (!vues.Add(Normaliser((ligne as IReadOnlyDictionary<string, object?>)?.GetValueOrDefault("designation")))) return false;
        return true;
    }
}
