package defar.socle.ilots;

import java.util.List;
import java.util.Map;

/**
 * Ce que reçoit une API déclarée d'opération {@code custom}.
 *
 * @param entree      corps de la requête (ou charge utile de l'événement quand l'API est appelée en réaction)
 * @param donnees     accès aux données, en lecture et en écriture, au nom du système
 * @param maintenant  instant courant de l'application (ISO 8601, temps universel)
 * @param aujourdhui  date du jour dans le fuseau de l'application (« AAAA-MM-JJ »)
 * @param utilisateur enregistrement de l'utilisateur qui appelle, ou {@code null}
 * @param roles       rôles de module de l'utilisateur qui appelle
 */
public record ContexteApi(Map<String, Object> entree, DonneesEnEcriture donnees, String maintenant, String aujourdhui,
        Map<String, Object> utilisateur, List<String> roles) {
}
