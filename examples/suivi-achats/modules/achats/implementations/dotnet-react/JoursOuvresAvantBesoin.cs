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
    // Seule la partie date (AAAA-MM-JJ) compte, même si un instant complet était transmis.
    private static DateOnly? EnDate(object? valeur) =>
        valeur is string texte && texte.Length >= 10
        && DateOnly.TryParseExact(texte[..10], "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
            ? date
            : null;

    public object? Calculer(ContexteIlot contexte)
    {
        if (EnDate(contexte.Enregistrement?.GetValueOrDefault("dateBesoin")) is not { } besoin) return null;
        if (EnDate(contexte.Aujourdhui) is not { } aujourdhui) return null;

        // Du lendemain d'aujourd'hui jusqu'à la date du besoin incluse ; aucune itération si elle est passée.
        var ouvres = 0;
        for (var jour = aujourdhui.AddDays(1); jour <= besoin; jour = jour.AddDays(1))
            if (jour.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday))
                ouvres++;
        return (decimal)ouvres;
    }
}
