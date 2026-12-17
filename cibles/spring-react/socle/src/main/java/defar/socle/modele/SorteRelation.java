package defar.socle.modele;

import java.util.Arrays;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Sortes de relations du métamodèle. */
public enum SorteRelation {
    MANY_TO_ONE("manyToOne"), ONE_TO_ONE("oneToOne"), ONE_TO_MANY("oneToMany"), MANY_TO_MANY("manyToMany");

    private static final Map<String, SorteRelation> PAR_CODE =
            Arrays.stream(values()).collect(Collectors.toUnmodifiableMap(SorteRelation::code, Function.identity()));

    private final String code;

    SorteRelation(String code) {
        this.code = code;
    }

    /** Nom de la sorte dans le modèle. */
    public String code() {
        return code;
    }

    /** Sorte d'un nom du modèle, ou {@code null} s'il est inconnu. */
    public static SorteRelation deCode(String code) {
        return PAR_CODE.get(code);
    }

    /** La relation désigne-t-elle un seul enregistrement ? */
    public boolean versUn() {
        return this == MANY_TO_ONE || this == ONE_TO_ONE;
    }
}
