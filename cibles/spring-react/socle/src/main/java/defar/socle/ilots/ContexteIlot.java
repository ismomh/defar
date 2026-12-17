package defar.socle.ilots;

import java.util.List;
import java.util.Map;

/**
 * Ce que reçoit une partie à implémenter (le même contrat que les implémentations de référence en
 * JavaScript, {@code ilot} de {@code src/execution/moteur.js}).
 *
 * @param enregistrement enregistrement sur lequel porte l'appel : attributs, attributs calculés et
 *                       relations, lus à la demande et sans filtre de droits ; vide s'il n'y en a pas
 * @param params         paramètres de la règle, déjà évalués
 * @param donnees        accès aux données, en lecture et sans filtre de droits
 * @param maintenant     instant courant de l'application (ISO 8601, temps universel)
 * @param aujourdhui     date du jour dans le fuseau de l'application (« AAAA-MM-JJ »)
 * @param utilisateur    enregistrement de l'utilisateur connecté, ou {@code null} (action du système, ou
 *                       utilisateur sans enregistrement)
 * @param roles          rôles de module de l'utilisateur connecté
 */
public record ContexteIlot(Map<String, Object> enregistrement, Map<String, Object> params, Donnees donnees, String maintenant,
        String aujourdhui, Map<String, Object> utilisateur, List<String> roles) {
}
