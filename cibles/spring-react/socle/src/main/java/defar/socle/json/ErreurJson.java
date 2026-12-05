package defar.socle.json;

/** Document JSON illisible, ou valeur qui ne s'écrit pas en JSON. */
public class ErreurJson extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public ErreurJson(String message) {
        super(message);
    }

    public ErreurJson(String message, Throwable cause) {
        super(message, cause);
    }
}
