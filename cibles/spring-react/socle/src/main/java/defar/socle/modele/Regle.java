package defar.socle.modele;

import java.util.Map;

import defar.socle.expressions.Expression;

/**
 * Règle nommée.
 *
 * @param ref           référence : qualifiée (« reservations:capaciteMax »), ou nom nu pour une règle de la plateforme
 * @param sorte         comment la règle s'évalue
 * @param usage         ce que rend la règle
 * @param module        module qui la déclare, ou {@code null} pour une règle de la plateforme
 * @param fonctionnalite fonctionnalité qui la déclare, ou {@code null}
 * @param entite        entité sur laquelle elle porte, ou {@code null}
 * @param libelle       nom affiché, ou {@code null}
 * @param description   description, ou {@code null}
 * @param message       message d'une validation non respectée, ou {@code null}
 * @param params        paramètres déclarés (nom → description), tels qu'ils sont écrits dans le modèle
 * @param expr          expression ({@link Sorte#EXPRESSION}), sinon {@code null}
 * @param regleAppelee  règle appelée ({@link Sorte#APPEL}), sinon {@code null}
 * @param avec          paramètres passés à la règle appelée : un texte est un nom (d'attribut, de rôle),
 *                      toute autre valeur une expression
 * @param element       référence de la partie à implémenter ({@link Sorte#A_IMPLEMENTER}), sinon {@code null}
 */
public record Regle(String ref, Sorte sorte, Usage usage, String module, String fonctionnalite, String entite,
        String libelle, String description, String message, Map<String, Object> params, Expression expr,
        String regleAppelee, Map<String, Object> avec, String element) {

    /** Comment une règle s'évalue ({@code kind} du modèle résolu). */
    public enum Sorte {
        /** Fournie par la plateforme ({@code currentUser}, {@code roleMembers}). */
        PLATEFORME,
        /** Expression JSON Logic. */
        EXPRESSION,
        /** Appel d'une autre règle, avec des paramètres. */
        APPEL,
        /** Partie à implémenter. */
        A_IMPLEMENTER
    }
}
