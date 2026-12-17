package defar.socle.modele;

import java.util.List;
import java.util.Map;

/**
 * Énumération du domaine.
 *
 * @param ref         référence qualifiée (« reservations:StatutReservation »)
 * @param libelle     nom affiché
 * @param description description, ou {@code null}
 * @param valeurs     valeurs, dans l'ordre du modèle
 * @param definition  l'énumération telle qu'elle est écrite dans le modèle résolu (servie aux interfaces)
 */
public record Enumeration(String ref, String libelle, String description, List<Valeur> valeurs, Map<String, Object> definition) {

    /** Valeur d'une énumération : son code (ce qui est enregistré) et son libellé. */
    public record Valeur(String code, String libelle) {
    }

    public List<String> codes() {
        return valeurs.stream().map(Valeur::code).toList();
    }
}
