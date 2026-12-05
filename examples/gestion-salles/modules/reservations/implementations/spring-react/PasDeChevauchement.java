package defar.ilots.reservations;

import java.util.List;
import java.util.Map;

import defar.socle.ilots.ContexteIlot;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotValidation;

/**
 * Règle reservations:pasDeChevauchement (validation de Reservation) — « Une salle ne peut pas être
 * réservée deux fois sur des créneaux qui se chevauchent. Deux créneaux qui se suivent (l'un finit
 * quand l'autre commence) ne se chevauchent pas. Les réservations rejetées ou annulées ne comptent
 * pas ; les brouillons comptent. »
 */
@Ilot("reservations:rules.pasDeChevauchement")
public class PasDeChevauchement implements IlotValidation {

    private static final List<String> CLOSES = List.of("REJETEE", "ANNULEE");

    @Override
    public boolean valider(ContexteIlot contexte) {
        Map<String, Object> reservation = contexte.enregistrement();
        Object debut = reservation.get("debut");
        Object fin = reservation.get("fin");
        // Rien à comparer tant que le créneau n'est pas complet ; une réservation close n'occupe plus la salle.
        if (!(reservation.get("salle") instanceof Map<?, ?> salle) || debut == null || fin == null || CLOSES.contains(reservation.get("statut"))) {
            return true;
        }
        long enConflit = contexte.donnees().compter("Reservation", Map.of("and", List.of(
                Map.of("!=", List.of(Map.of("var", "id"), reservation.get("id"))),
                Map.of("==", List.of(Map.of("var", "salle"), salle.get("id"))),
                Map.of("!", Map.of("in", List.of(Map.of("var", "statut"), CLOSES))),
                Map.of("<", List.of(Map.of("var", "debut"), fin)),
                Map.of(">", List.of(Map.of("var", "fin"), debut)))));
        return enConflit == 0;
    }
}
