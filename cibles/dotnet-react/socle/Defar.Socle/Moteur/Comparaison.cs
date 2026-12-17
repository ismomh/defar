using System.Globalization;
using Defar.Socle.Expressions;
using Defar.Socle.Json;
using Defar.Socle.Modele;
using NodaTime;

namespace Defar.Socle.Moteur;

/// <summary>
/// Comparaisons des tris (listes en mémoire, agrégats) : textes à la française, insensibles à la casse et aux
/// accents, puis par points de code à égalité ; nombres, dates, instants et heures dans leur ordre naturel ;
/// <c>false</c> avant <c>true</c>. Les valeurs vides se rangent à part (toujours à la fin, quel que soit le sens).
/// </summary>
public sealed class Comparaison(string langue, DateTimeZone fuseau)
{
    private readonly CompareInfo collateur = Culture(langue).CompareInfo;
    private const CompareOptions Primaire = CompareOptions.IgnoreCase | CompareOptions.IgnoreNonSpace | CompareOptions.IgnoreKanaType | CompareOptions.IgnoreWidth;

    private static CultureInfo Culture(string langue)
    {
        try
        {
            return CultureInfo.GetCultureInfo(langue);
        }
        catch (CultureNotFoundException)
        {
            return CultureInfo.InvariantCulture;
        }
    }

    public int Textes(string a, string b)
    {
        var c = collateur.Compare(a, b, Primaire);
        return c != 0 ? Math.Sign(c) : Math.Sign(Valeurs.ComparerPointsDeCode(a, b));
    }

    /// <summary>Deux valeurs non vides de même type (pour un texte, la collation de la langue).</summary>
    public int ComparerValeurs(object a, object b)
    {
        switch (a, b)
        {
            case (decimal x, decimal y): return x.CompareTo(y);
            case (bool x, bool y): return x.CompareTo(y);
            case (string x, string y):
            {
                var nx = Temps.NatureDe(x);
                if (nx != Nature.Texte && nx == Temps.NatureDe(y)) return Evaluateur.Comparer(x, y, fuseau) ?? 0;
                return Textes(x, y);
            }
            case (IReadOnlyDictionary<string, object?> x, IReadOnlyDictionary<string, object?> y):
            {
                var c = Textes(x.GetValueOrDefault("_display") as string ?? "", y.GetValueOrDefault("_display") as string ?? "");
                return c != 0 ? c : string.CompareOrdinal(x.GetValueOrDefault("id") as string, y.GetValueOrDefault("id") as string);
            }
            default:
                return 0;
        }
    }

    /// <summary>Compare deux valeurs, vides à la fin quel que soit le sens.</summary>
    public int AvecSens(object? a, object? b, bool descendant, Func<object, object, int>? comparateur = null)
    {
        if (a is null || b is null) return a is null ? (b is null ? 0 : 1) : -1;
        var c = (comparateur ?? ComparerValeurs)(a, b);
        return descendant ? -c : c;
    }

    /// <summary>Comparateur d'une énumération : l'ordre de déclaration de ses codes.</summary>
    public static Func<object, object, int> OrdreEnum(Enumeration enumeration)
    {
        var rangs = enumeration.Values.Select((v, i) => (v.Code, i)).ToDictionary(p => p.Code, p => p.i, StringComparer.Ordinal);
        return (a, b) =>
        {
            var ra = a is string sa && rangs.TryGetValue(sa, out var x) ? x : int.MaxValue;
            var rb = b is string sb && rangs.TryGetValue(sb, out var y) ? y : int.MaxValue;
            return ra != rb ? ra.CompareTo(rb) : string.CompareOrdinal(a as string, b as string);
        };
    }
}

/// <summary>
/// Forme canonique d'une clé métier (docs/modele-resolu.md, <c>key</c> ; docs/conception-agregats.md, 9.3) :
/// <c>text</c> la chaîne, <c>integer</c> l'écriture décimale sans fraction (<c>5</c>, <c>5.0</c> et <c>"5"</c>
/// donnent <c>"5"</c>), <c>date</c> <c>AAAA-MM-JJ</c> d'une date du calendrier ; <c>null</c> sinon.
/// </summary>
public static class Cles
{
    public static string? Canonique(Attribut attribut, object? valeur)
    {
        switch (attribut.Type)
        {
            case "integer":
            {
                decimal? d = valeur switch
                {
                    decimal x => x,
                    string s when decimal.TryParse(s, NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var x) => x,
                    _ => null,
                };
                return d is { } n && n == decimal.Truncate(n) ? decimal.Truncate(n).ToString(CultureInfo.InvariantCulture) : null;
            }
            case "date":
                return valeur is string sd && Temps.LireDate(sd) is { } date ? Temps.EcrireDate(date) : null;
            default:
                return valeur switch
                {
                    string s => s,
                    decimal d => Valeurs.EcrireNombre(d),
                    _ => null,
                };
        }
    }
}
