package defar.socle.modele;

import java.util.Arrays;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Usage d'une règle ou d'une partie à implémenter : ce qu'elle rend et où elle sert. */
public enum Usage {
    VALIDATION("validation"), CONDITION("condition"), CALCUL("computation"), APPROBATEUR("approver"),
    FILTRE("filter"), REACTION("reaction"), API("api");

    private static final Map<String, Usage> PAR_CODE =
            Arrays.stream(values()).collect(Collectors.toUnmodifiableMap(Usage::code, Function.identity()));

    private final String code;

    Usage(String code) {
        this.code = code;
    }

    /** Nom de l'usage dans le modèle. */
    public String code() {
        return code;
    }

    /** Usage d'un nom du modèle, ou {@code null} s'il est inconnu. */
    public static Usage deCode(String code) {
        return PAR_CODE.get(code);
    }
}
