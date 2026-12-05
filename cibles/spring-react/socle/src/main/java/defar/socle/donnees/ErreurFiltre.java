package defar.socle.donnees;

import defar.socle.expressions.ErreurCodee;

/**
 * Filtre qui ne peut pas s'exécuter dans la base de données : il sort du « sous-ensemble traduisible en
 * requête » de docs/expressions.md, ou il désigne un attribut que l'entité n'a pas.
 */
public class ErreurFiltre extends RuntimeException implements ErreurCodee {

    public static final String CODE = "filtre-non-traduisible";

    private static final long serialVersionUID = 1L;

    public ErreurFiltre(String message) {
        super(message);
    }

    @Override
    public String code() {
        return CODE;
    }
}
