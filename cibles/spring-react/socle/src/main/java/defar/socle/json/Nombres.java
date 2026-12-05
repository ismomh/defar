package defar.socle.json;

import java.math.BigDecimal;
import java.math.BigInteger;

/**
 * Nombres du socle : toujours des décimaux exacts ({@link BigDecimal}). Les autres types numériques de
 * Java (entiers d'un pilote JDBC, littéraux d'un test) sont admis en entrée et ramenés à un décimal.
 */
public final class Nombres {

    private Nombres() {
    }

    /** Décimal exact d'une valeur si c'est un nombre fini, sinon {@code null}. */
    public static BigDecimal decimal(Object valeur) {
        if (valeur instanceof BigDecimal decimal) {
            return decimal;
        }
        if (valeur instanceof BigInteger entier) {
            return new BigDecimal(entier);
        }
        if (valeur instanceof Integer || valeur instanceof Long || valeur instanceof Short || valeur instanceof Byte) {
            return BigDecimal.valueOf(((Number) valeur).longValue());
        }
        if (valeur instanceof Double || valeur instanceof Float) {
            // L'écriture la plus courte du nombre binaire : 0.1 reste 0.1.
            return Double.isFinite(((Number) valeur).doubleValue()) ? new BigDecimal(valeur.toString()) : null;
        }
        if (valeur instanceof Number nombre) {
            try {
                return new BigDecimal(nombre.toString());
            } catch (NumberFormatException e) {
                return null;
            }
        }
        return null;
    }

    /** La valeur est-elle un nombre entier ? (2 et 2.0 le sont, 2.5 ne l'est pas) */
    public static boolean estEntier(BigDecimal nombre) {
        return nombre.signum() == 0 || nombre.stripTrailingZeros().scale() <= 0;
    }

    /** Écriture décimale d'un nombre, sans exposant ni zéro superflu : « 12.5 », « 0.00000015 », « 100 ». */
    public static String ecrire(BigDecimal nombre) {
        return nombre.stripTrailingZeros().toPlainString();
    }
}
