using System.Collections;
using System.Globalization;
using System.Text.RegularExpressions;
using Defar.Socle.Ilots;

namespace Defar.Ilots.Achats;

/// <summary>
/// Règle achats:lignesSansDoublon (validation de DemandeAchat) — « Deux lignes d'une même demande ne
/// portent pas la même désignation. La comparaison ne tient compte ni de la casse, ni des espaces en
/// début, en fin ou répétés (« Ramette  A4 » et « ramette a4 » sont la même désignation). Une demande
/// sans ligne est valide. »
/// </summary>
[Ilot("achats:rules.lignesSansDoublon")]
public sealed class LignesSansDoublon : IIlotValidation
{
    private static readonly CultureInfo Francais = CultureInfo.GetCultureInfo("fr");
    private static readonly Regex Espaces = new(@"\s+", RegexOptions.Compiled);

    public bool Valider(ContexteIlot contexte)
    {
        // Pas de lignes (absentes ou vides) : rien à comparer, la demande est valide.
        if (contexte.Enregistrement?.GetValueOrDefault("lignes") is not IEnumerable lignes || lignes is string)
            return true;

        var vues = new HashSet<string>(StringComparer.Ordinal);
        foreach (var ligne in lignes)
        {
            var designation = ligne is IReadOnlyDictionary<string, object?> l ? l.GetValueOrDefault("designation") : null;
            if (!vues.Add(Normaliser(designation))) return false;
        }
        return true;
    }

    // Comme la référence : espaces répétés réduits à un seul, bords retirés, minuscules (culture française).
    // Une désignation absente vaut le texte vide.
    private static string Normaliser(object? designation)
    {
        var texte = Convert.ToString(designation, CultureInfo.InvariantCulture) ?? "";
        return Espaces.Replace(texte, " ").Trim(' ').ToLower(Francais);
    }
}
