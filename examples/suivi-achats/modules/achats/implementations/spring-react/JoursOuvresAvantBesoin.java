package defar.ilots.achats;

import java.time.DayOfWeek;
import java.time.LocalDate;

import defar.socle.ilots.ContexteIlot;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotCalcul;

/**
 * Attribut calculé achats:DemandeAchat.joursOuvresAvantBesoin — « Nombre de jours ouvrés (du lundi au
 * vendredi) entre aujourd'hui et la date du besoin : aujourd'hui ne compte pas, la date du besoin compte
 * si elle est ouvrée. Zéro si la date du besoin est aujourd'hui ou passée ; vide si elle n'est pas
 * renseignée. »
 */
@Ilot("achats:entities.DemandeAchat.attributes.joursOuvresAvantBesoin")
public class JoursOuvresAvantBesoin implements IlotCalcul {

    @Override
    public Object calculer(ContexteIlot contexte) {
        Object dateBesoin = contexte.enregistrement().get("dateBesoin");
        if (dateBesoin == null || dateBesoin.toString().isBlank()) {
            return null;
        }
        LocalDate fin = LocalDate.parse(dateBesoin.toString().substring(0, 10));
        int ouvres = 0;
        for (LocalDate jour = LocalDate.parse(contexte.aujourdhui()).plusDays(1); !jour.isAfter(fin); jour = jour.plusDays(1)) {
            if (jour.getDayOfWeek() != DayOfWeek.SATURDAY && jour.getDayOfWeek() != DayOfWeek.SUNDAY) {
                ouvres++;
            }
        }
        return ouvres;
    }
}
