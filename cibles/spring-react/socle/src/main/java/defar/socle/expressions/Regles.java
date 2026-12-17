package defar.socle.expressions;

import java.util.Map;

/**
 * Registre des règles nommées, appelé par l'opérateur {@code rule}. L'évaluateur ne connaît pas les
 * règles du modèle : c'est le moteur qui fournit ce registre.
 */
@FunctionalInterface
public interface Regles {

    /**
     * Évalue une règle nommée.
     *
     * @param ref      nom de la règle, tel qu'il est écrit dans l'expression
     * @param params   paramètres de l'appel, déjà évalués sur l'enregistrement courant
     * @param contexte contexte de l'appel ; ses données sont l'enregistrement courant
     * @return la valeur de la règle ; en général celle de son expression, évaluée dans ce contexte
     *         avec ces paramètres
     */
    Object appeler(String ref, Map<String, Object> params, Contexte contexte);
}
