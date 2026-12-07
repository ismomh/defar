using System.Globalization;
using Defar.Socle.Ilots;

namespace Defar.Ilots.Achats;

/// <summary>
/// Attribut calculé achats:DemandeAchat.joursOuvresAvantBesoin — « Nombre de jours ouvrés (du lundi au vendredi)
/// entre aujourd'hui et la date du besoin : aujourd'hui ne compte pas, la date du besoin compte si elle est ouvrée.
/// Zéro si la date du besoin est aujourd'hui ou passée ; vide si elle n'est pas renseignée. »
/// </summary>
[Ilot("achats:entities.DemandeAchat.attributes.joursOuvresAvantBesoin")]
public sealed class JoursOuvresAvantBesoin : IIlotCalcul
{
    private static DateOnly? Date(object? valeur) =>
        valeur is string s && s.Length >= 10
        && DateOnly.TryParseExact(s[..10], "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : null;

    public object? Calculer(ContexteIlot contexte)
    {
        if (Date(contexte.Enregistrement?.GetValueOrDefault("dateBesoin")) is not { } besoin) return null;
        if (Date(contexte.Aujourdhui) is not { } aujourdhui) return null;
        var ouvres = 0m;
        for (var jour = aujourdhui.AddDays(1); jour <= besoin; jour = jour.AddDays(1))
            if (jour.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday)) ouvres += 1;
        return ouvres;
    }
}
