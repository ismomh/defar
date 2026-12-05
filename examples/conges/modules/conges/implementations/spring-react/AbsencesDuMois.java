package defar.ilots.conges;

import defar.socle.ilots.ContexteIlot;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotFiltre;

import java.time.DateTimeException;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;

/**
 * Règle conges:rules.absencesDuMois (filtre de DemandeConge) — demandes VALIDEE dont la période chevauche
 * le mois civil en cours : date de début au plus tard le dernier jour du mois et date de fin au plus tôt
 * le premier jour du mois (bornes incluses).
 */
@Ilot("conges:rules.absencesDuMois")
public class AbsencesDuMois implements IlotFiltre {

    @Override
    public Object filtrer(ContexteIlot contexte) {
        // « aujourdhui » est déjà la date du jour dans le fuseau de l'application, selon son horloge :
        // on en tire le mois en cours sans jamais consulter l'horloge du système.
        YearMonth mois = moisEnCours(contexte.aujourdhui());
        if (mois == null) return false;

        String premier = mois.atDay(1).toString();
        String dernier = mois.atEndOfMonth().toString();

        // Dates AAAA-MM-JJ : l'ordre des textes est celui des dates.
        return Map.of("and", List.of(
                Map.of("==", List.of(Map.of("var", "statut"), "VALIDEE")),
                Map.of("<=", List.of(Map.of("var", "dateDebut"), dernier)),
                Map.of(">=", List.of(Map.of("var", "dateFin"), premier))));
    }

    /** Mois de la date AAAA-MM-JJ fournie, ou null si elle est absente ou illisible. */
    private static YearMonth moisEnCours(Object aujourdhui) {
        if (aujourdhui == null) return null;
        String texte = aujourdhui.toString();
        if (texte.length() < 7) return null;
        try {
            return YearMonth.of(Integer.parseInt(texte.substring(0, 4)), Integer.parseInt(texte.substring(5, 7)));
        } catch (NumberFormatException | DateTimeException e) {
            return null;
        }
    }
}
