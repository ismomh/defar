package defar.socle.expressions;

import java.util.List;

/**
 * Enregistrements que parcourt l'opérateur « measure » : ceux d'une entité, vivants, lus sans filtre de droits (les
 * règles voient tout). La condition de la mesure est donnée pour restreindre la lecture ; elle est vraie quand la mesure
 * n'en a pas. Le contexte est celui où la condition s'évalue : « self » y est l'enregistrement qui porte la mesure.
 */
public interface Enregistrements {

    /**
     * Enregistrements à mesurer : tous ceux que retient la condition, et peut-être d'autres (l'évaluateur rejuge la
     * condition sur chacun).
     */
    List<?> lire(String entite, Object condition, Contexte contexte);

    /** Nombre exact d'enregistrements que retient la condition, ou {@code null} s'il faut les lire pour le savoir. */
    default Long compter(String entite, Object condition, Contexte contexte) {
        return null;
    }
}
