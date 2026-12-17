package defar.ilots.conges;

import defar.socle.ilots.ContexteIlot;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotCalcul;

import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Attribut calculé conges:DemandeConge.joursOuvres — nombre de jours ouvrés de la période, bornes comprises :
 * jours du lundi au vendredi qui ne sont pas des jours fériés (JourFerie). Vide si une date manque, est
 * illisible, ou si la date de fin précède la date de début.
 */
@Ilot("conges:entities.DemandeConge.attributes.joursOuvres")
public class JoursOuvres implements IlotCalcul {

    @Override
    public Object calculer(ContexteIlot contexte) {
        Map<String, Object> enregistrement = contexte.enregistrement();
        if (enregistrement == null) return null;
        LocalDate debut = enDate(enregistrement.get("dateDebut"));
        LocalDate fin = enDate(enregistrement.get("dateFin"));
        if (debut == null || fin == null || fin.isBefore(debut)) return null;

        // Jours fériés lus au moment du calcul, limités à la période (qui peut couvrir deux années).
        // Les dates AAAA-MM-JJ se comparent comme des textes.
        Object filtre = Map.of("and", List.of(
                Map.of(">=", List.of(Map.of("var", "date"), debut.toString())),
                Map.of("<=", List.of(Map.of("var", "date"), fin.toString()))));
        Set<LocalDate> datesFeriees = new HashSet<>();
        for (Map<String, Object> ferie : contexte.donnees().chercher("JourFerie", filtre)) {
            LocalDate date = enDate(ferie.get("date"));
            if (date != null) datesFeriees.add(date);
        }

        long total = 0;
        for (LocalDate jour = debut; !jour.isAfter(fin); jour = jour.plusDays(1)) {
            DayOfWeek jourSemaine = jour.getDayOfWeek();
            boolean ouvrable = jourSemaine != DayOfWeek.SATURDAY && jourSemaine != DayOfWeek.SUNDAY;
            // Un férié tombant un week-end n'est pas compté deux fois : le week-end est déjà exclu.
            if (ouvrable && !datesFeriees.contains(jour)) total += 1;
        }
        return BigDecimal.valueOf(total);
    }

    /** Date AAAA-MM-JJ (les 10 premiers caractères d'un texte ISO), ou null si absente ou illisible. */
    private static LocalDate enDate(Object valeur) {
        if (valeur == null) return null;
        String texte = valeur.toString().trim();
        if (texte.length() < 10) return null;
        try {
            return LocalDate.parse(texte.substring(0, 10));
        } catch (DateTimeParseException e) {
            return null;
        }
    }
}
