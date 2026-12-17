using System.Globalization;
using System.Text.RegularExpressions;
using NodaTime;
using NodaTime.Text;

namespace Defar.Socle.Expressions;

/// <summary>Nature d'une chaîne, lue à sa forme (tests/vecteurs/README.md, « Natures »).</summary>
public enum Nature { Texte, Date, Instant, Heure }

/// <summary>
/// Lecture et écriture des valeurs temporelles : une date est une chaîne <c>AAAA-MM-JJ</c>, un instant une
/// chaîne ISO 8601 avec l'heure (avec ou sans décalage ; sans décalage, elle est lue dans le fuseau de
/// l'application), une heure une chaîne <c>HH:MM:SS</c> ou <c>HH:MM</c> (docs/expressions.md, « Nature
/// d'une chaîne »). Une chaîne qui a la forme d'une date mais désigne un
/// jour qui n'existe pas (<c>2027-02-30</c>) est un texte.
/// </summary>
public static partial class Temps
{
    [GeneratedRegex(@"^(\d{4})-(\d{2})-(\d{2})$", RegexOptions.CultureInvariant)]
    private static partial Regex ReDate();

    [GeneratedRegex(@"^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:?\d{2})?$", RegexOptions.CultureInvariant)]
    private static partial Regex ReInstant();

    [GeneratedRegex(@"^(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?$", RegexOptions.CultureInvariant)]
    private static partial Regex ReHeure();

    private static readonly LocalDatePattern MotifDate = LocalDatePattern.Iso;

    public static Nature NatureDe(string s)
    {
        if (LireDate(s) is not null) return Nature.Date;
        if (ReInstant().IsMatch(s) && LireInstant(s, DateTimeZone.Utc) is not null) return Nature.Instant;
        if (LireHeure(s) is not null) return Nature.Heure;
        return Nature.Texte;
    }

    public static LocalDate? LireDate(string s)
    {
        var m = ReDate().Match(s);
        if (!m.Success) return null;
        return DateValide(Entier(m.Groups[1].Value), Entier(m.Groups[2].Value), Entier(m.Groups[3].Value));
    }

    private static LocalDate? DateValide(int annee, int mois, int jour)
    {
        if (annee < 1 || mois is < 1 or > 12 || jour < 1) return null;
        var calendrier = CalendarSystem.Iso;
        if (jour > calendrier.GetDaysInMonth(annee, mois)) return null;
        return new LocalDate(annee, mois, jour);
    }

    /// <summary>Instant d'une chaîne ISO 8601 ; sans décalage, l'heure est lue dans <paramref name="fuseau"/>.</summary>
    public static Instant? LireInstant(string s, DateTimeZone fuseau)
    {
        var m = ReInstant().Match(s);
        if (!m.Success) return null;
        var date = DateValide(Entier(m.Groups[1].Value), Entier(m.Groups[2].Value), Entier(m.Groups[3].Value));
        var heure = HeureValide(m.Groups[4].Value, m.Groups[5].Value, m.Groups[6].Success ? m.Groups[6].Value : "0",
            m.Groups[7].Success ? m.Groups[7].Value : "");
        if (date is null || heure is null) return null;
        var local = date.Value + heure.Value;
        if (!m.Groups[8].Success) return local.InZoneLeniently(fuseau).ToInstant();
        var decalage = m.Groups[8].Value;
        if (decalage == "Z") return local.InUtc().ToInstant();
        var signe = decalage[0] == '-' ? -1 : 1;
        var chiffres = decalage[1..].Replace(":", "");
        var h = Entier(chiffres[..2]);
        var mn = Entier(chiffres[2..]);
        if (h > 23 || mn > 59) return null; // comme la référence ; au-delà de ±18 h, Offset de NodaTime ne suffit plus
        return local.InUtc().ToInstant() - Duration.FromSeconds(signe * (h * 3600L + mn * 60L));
    }

    public static LocalTime? LireHeure(string s)
    {
        var m = ReHeure().Match(s);
        if (!m.Success) return null;
        return HeureValide(m.Groups[1].Value, m.Groups[2].Value, m.Groups[3].Success ? m.Groups[3].Value : "0",
            m.Groups[4].Success ? m.Groups[4].Value : "");
    }

    private static LocalTime? HeureValide(string heures, string minutes, string secondes, string fraction)
    {
        var (h, mn, sec) = (Entier(heures), Entier(minutes), Entier(secondes));
        if (h > 23 || mn > 59 || sec > 59) return null;
        var nanos = fraction.Length == 0 ? 0L : long.Parse(fraction.PadRight(9, '0'), CultureInfo.InvariantCulture);
        return LocalTime.FromHourMinuteSecondNanosecond(h, mn, sec, nanos);
    }

    public static string EcrireDate(LocalDate date) => MotifDate.Format(date);

    private static readonly InstantPattern MotifInstant = InstantPattern.CreateWithInvariantCulture("uuuu'-'MM'-'dd'T'HH':'mm':'ss'.'fff'Z'");

    /// <summary>
    /// Écriture d'un instant calculé (<c>now</c>) : UTC, à la milliseconde, <c>2027-01-11T09:00:00.000Z</c>, comme
    /// la référence (<c>toISOString</c>) et le socle Java (docs/expressions.md, « Opérateurs de la plateforme »).
    /// </summary>
    public static string EcrireInstant(Instant instant) => MotifInstant.Format(instant);

    public static string EcrireHeure(LocalTime heure) => LocalTimePattern.ExtendedIso.Format(heure);

    private static readonly InstantPattern MotifInstantServi = InstantPattern.CreateWithInvariantCulture("uuuu'-'MM'-'dd'T'HH':'mm':'ss'Z'");
    private static readonly InstantPattern MotifInstantServiMs = InstantPattern.CreateWithInvariantCulture("uuuu'-'MM'-'dd'T'HH':'mm':'ss'.'fff'Z'");
    private static readonly LocalTimePattern MotifHeureServie = LocalTimePattern.CreateWithInvariantCulture("HH':'mm':'ss;FFFFFFFFF");

    /// <summary>
    /// Écriture d'une date-heure servie par l'API ou rangée dans un enregistrement : UTC, sans fraction de
    /// seconde nulle (<c>2027-01-11T09:00:00Z</c>) ; sinon en millisecondes, tronquées, sur trois chiffres
    /// (<c>2027-01-11T09:00:00.500Z</c>), comme la référence (contrat d'API, « Principes »).
    /// </summary>
    public static string EcrireInstantServi(Instant instant)
    {
        var ms = instant.Minus(Instant.FromUnixTimeSeconds(instant.ToUnixTimeSeconds()));
        return ms.TotalMilliseconds >= 1 ? MotifInstantServiMs.Format(instant) : MotifInstantServi.Format(instant);
    }

    /// <summary>Écriture d'une heure servie : <c>HH:MM:SS</c>, fraction de seconde seulement si elle n'est pas nulle.</summary>
    public static string EcrireHeureServie(LocalTime heure) => MotifHeureServie.Format(heure);

    /// <summary>Fuseau IANA ; un nom inconnu est refusé (<c>fuseau</c>).</summary>
    public static DateTimeZone Fuseau(string? nom)
    {
        if (string.IsNullOrEmpty(nom) || nom == "UTC") return DateTimeZone.Utc;
        return DateTimeZoneProviders.Tzdb.GetZoneOrNull(nom)
            ?? throw new ErreurEvaluation("contexte-invalide", $"fuseau horaire inconnu : « {nom} » (nom IANA attendu, ex. « Africa/Dakar »)");
    }

    private static int Entier(string s) => int.Parse(s, NumberStyles.None, CultureInfo.InvariantCulture);

    [GeneratedRegex(@"^P(?:([0-9]+)Y)?(?:([0-9]+)M)?(?:([0-9]+)W)?(?:([0-9]+)D)?(?:T(?:([0-9]+)H)?(?:([0-9]+)M)?(?:([0-9]+)S)?)?$", RegexOptions.CultureInvariant)]
    private static partial Regex MotifDuree();

    /// <summary>
    /// Durée ISO 8601 en nombres entiers (années, mois, semaines, jours, heures, minutes, secondes), aux durées
    /// fixes : un mois vaut 30 jours, une année 365 (docs/execution.md, « Horloge »). Chiffres ASCII seuls (<c>\d</c> de
    /// .NET admet tous les chiffres Unicode). <c>null</c> si illisible ou hors de portée.
    /// </summary>
    public static Duration? LireDuree(string texte)
    {
        var m = MotifDuree().Match(texte);
        if (!m.Success || texte == "P" || texte.EndsWith('T')) return null;
        long N(int g) => m.Groups[g].Success ? long.Parse(m.Groups[g].Value, System.Globalization.CultureInfo.InvariantCulture) : 0;
        try
        {
            return Duration.FromDays(checked(N(1) * 365 + N(2) * 30 + N(3) * 7 + N(4)))
                   + Duration.FromHours(N(5)) + Duration.FromMinutes(N(6)) + Duration.FromSeconds(N(7));
        }
        catch (Exception e) when (e is OverflowException or ArgumentOutOfRangeException)
        {
            // Au-delà de la portée d'une durée NodaTime (plus de 16 millions de jours) : illisible.
            return null;
        }
    }
}
