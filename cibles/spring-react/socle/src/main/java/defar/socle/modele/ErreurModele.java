package defar.socle.modele;

/** Modèle résolu illisible, ou qui n'a pas la forme « defar-modele/1 ». */
public class ErreurModele extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public ErreurModele(String message) {
        super(message);
    }

    public ErreurModele(String message, Throwable cause) {
        super(message, cause);
    }
}
