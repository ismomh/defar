package defar.socle.modele;

import java.util.Arrays;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Types d'attributs du métamodèle. */
public enum TypeAttribut {
    TEXT("text"), EMAIL("email"), PHONE("phone"), URL("url"),
    INTEGER("integer"), DECIMAL("decimal"), AMOUNT("amount"),
    BOOLEAN("boolean"), DATE("date"), DATETIME("datetime"), TIME("time"),
    ENUM("enum"), FILE("file"), IMAGE("image");

    private static final Map<String, TypeAttribut> PAR_CODE =
            Arrays.stream(values()).collect(Collectors.toUnmodifiableMap(TypeAttribut::code, Function.identity()));

    private final String code;

    TypeAttribut(String code) {
        this.code = code;
    }

    /** Nom du type dans le modèle. */
    public String code() {
        return code;
    }

    /** Type d'un nom du modèle, ou {@code null} s'il est inconnu. */
    public static TypeAttribut deCode(String code) {
        return PAR_CODE.get(code);
    }

    public boolean estFichier() {
        return this == FILE || this == IMAGE;
    }
}
