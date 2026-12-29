package defar.socle.expressions;

import java.util.List;

/**
 * Erreur levée quand une expression ne peut pas être évaluée ; le message est en français, le même que
 * celui de l'évaluateur de référence.
 *
 * <p>{@link #chemin()} désigne l'opérateur fautif : la liste des segments (noms d'opérateurs et de
 * paramètres, indices d'arguments) depuis la racine de l'expression.
 */
public class ErreurEvaluation extends RuntimeException implements ErreurCodee {

    public static final String OPERATEUR_INCONNU = "operateur-inconnu";
    public static final String ARITE_OPERATEUR = "arite-operateur";
    public static final String TYPE_OPERANDE = "type-operande";
    public static final String VARIABLE_INVALIDE = "variable-invalide";
    public static final String REGLE_SANS_REGISTRE = "regle-sans-registre";
    public static final String REGLE_EN_ECHEC = "regle-en-echec";
    /** Opérateur {@code setting} : paramètre applicatif absent du contexte d'évaluation. */
    public static final String PARAMETRE_APPLICATIF_INCONNU = "parametre-applicatif-inconnu";

    /** Opérateur {@code measure} : le contexte ne fournit pas les enregistrements à mesurer. */
    public static final String MESURE_SANS_DONNEES = "mesure-sans-donnees";

    private static final long serialVersionUID = 1L;

    private final String code;
    private final transient List<Object> chemin;

    public ErreurEvaluation(String message, String code, List<Object> chemin, Throwable cause) {
        super(message, cause);
        this.code = code;
        this.chemin = List.copyOf(chemin);
    }

    public ErreurEvaluation(String message, String code) {
        this(message, code, List.of(), null);
    }

    @Override
    public String code() {
        return code;
    }

    /** Segments ({@link String} ou {@link Integer}) qui mènent à l'opérateur fautif. */
    public List<Object> chemin() {
        return chemin;
    }
}
