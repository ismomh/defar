package defar.socle.expressions;

/**
 * Erreur qui porte un code stable. Quand une règle nommée échoue avec une telle erreur, l'erreur
 * d'évaluation qui l'enveloppe garde ce code (ex. {@code not-implemented}).
 */
public interface ErreurCodee {

    /** Code stable de l'erreur. */
    String code();
}
