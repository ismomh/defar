package defar.socle.donnees;

import defar.socle.expressions.ErreurCodee;

/**
 * Filtre qui ne peut pas s'exécuter dans la base de données : il sort du « sous-ensemble traduisible en
 * requête » de docs/expressions.md, ou il désigne un attribut que l'entité n'a pas.
 */
public class ErreurFiltre extends RuntimeException implements ErreurCodee {

    public static final String CODE = "filtre-non-traduisible";

    private static final long serialVersionUID = 1L;

    private final boolean attributCalcule;

    public ErreurFiltre(String message) {
        this(message, false);
    }

    private ErreurFiltre(String message, boolean attributCalcule) {
        super(message);
        this.attributCalcule = attributCalcule;
    }

    /** Le filtre désigne un attribut calculé, que la base n'a pas : il peut encore s'évaluer en mémoire. */
    static ErreurFiltre attributCalcule(String message) {
        return new ErreurFiltre(message, true);
    }

    /** Vrai si le seul empêchement est un attribut calculé. */
    public boolean surAttributCalcule() {
        return attributCalcule;
    }

    @Override
    public String code() {
        return CODE;
    }
}
