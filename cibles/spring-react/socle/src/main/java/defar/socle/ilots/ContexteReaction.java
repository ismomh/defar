package defar.socle.ilots;

import java.util.Map;

/**
 * Ce que reçoit une réaction à un événement (contrat de {@code reagir} dans
 * {@code src/execution/evenements.js}).
 *
 * @param charge     charge utile de l'événement
 * @param evenement  {@code name}, {@code version}, {@code at} (instant d'émission), {@code record}
 *                   (identifiant de l'enregistrement concerné, ou {@code null})
 * @param donnees    accès aux données, en lecture et en écriture, au nom du système
 * @param maintenant instant courant de l'application (ISO 8601, temps universel)
 * @param aujourdhui date du jour dans le fuseau de l'application (« AAAA-MM-JJ »)
 */
public record ContexteReaction(Map<String, Object> charge, Map<String, Object> evenement, DonneesEnEcriture donnees,
        String maintenant, String aujourdhui) {
}
