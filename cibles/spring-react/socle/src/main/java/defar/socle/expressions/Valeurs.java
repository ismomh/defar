package defar.socle.expressions;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;

import defar.socle.json.Json;
import defar.socle.json.Nombres;

/**
 * Sens des valeurs dans les expressions (docs/expressions.md) : vérité, égalité sans conversion,
 * comparaison entre valeurs de même nature. Une valeur est {@code null}, un {@link Boolean}, un nombre,
 * une {@link String}, une {@link List} ou un enregistrement ({@link Map} à clés textuelles).
 */
public final class Valeurs {

    /** Nature d'une chaîne, déduite de sa forme. */
    public enum Nature { DATE, INSTANT, HEURE, CHAINE }

    /** Nature d'une chaîne et rang qui la compare aux chaînes de même nature. */
    private record Naturee(Nature nature, Comparable<?> rang) {
    }

    private static final int LONGUEUR_DECRITE = 40;

    private Valeurs() {
    }

    /** Vérité d'une valeur : sont faux null, false, 0, "" et [] ; tout le reste est vrai. */
    public static boolean estVrai(Object valeur) {
        if (valeur == null) {
            return false;
        }
        if (valeur instanceof Boolean booleen) {
            return booleen;
        }
        if (valeur instanceof String texte) {
            return !texte.isEmpty();
        }
        if (valeur instanceof List<?> liste) {
            return !liste.isEmpty();
        }
        BigDecimal nombre = Nombres.decimal(valeur);
        return nombre == null || nombre.signum() != 0;
    }

    public static boolean estNombre(Object valeur) {
        return Nombres.decimal(valeur) != null;
    }

    /** Le nombre est-il entier ? (faux pour toute autre valeur) */
    public static boolean estEntier(Object valeur) {
        BigDecimal nombre = Nombres.decimal(valeur);
        return nombre != null && Nombres.estEntier(nombre);
    }

    /** JSON Logic : seul un objet à une clé est une opération ; les autres objets sont des données. */
    public static boolean estOperation(Object expr) {
        return expr instanceof Map<?, ?> objet && objet.size() == 1;
    }

    /** Nom de l'opérateur d'une opération. */
    public static String operateur(Object operation) {
        return (String) ((Map<?, ?>) operation).keySet().iterator().next();
    }

    /** Arguments bruts d'une opération (ce qui suit le nom de l'opérateur). */
    public static Object brut(Object operation) {
        return ((Map<?, ?>) operation).values().iterator().next();
    }

    /** Décrit une valeur dans un message d'erreur. */
    public static String decrire(Object valeur) {
        if (valeur == null) {
            return "une valeur vide";
        }
        if (valeur instanceof List) {
            return "une liste";
        }
        if (valeur instanceof String texte) {
            return "le texte " + Json.citer(texte.length() > LONGUEUR_DECRITE ? texte.substring(0, LONGUEUR_DECRITE) + "…" : texte);
        }
        if (valeur instanceof Boolean) {
            return "le booléen " + valeur;
        }
        BigDecimal nombre = Nombres.decimal(valeur);
        return nombre == null ? "un enregistrement" : "le nombre " + Nombres.ecrire(nombre);
    }

    /** Nature d'une chaîne : date AAAA-MM-JJ, instant ISO 8601, heure HH:MM[:SS], ou simple chaîne. */
    public static Nature nature(String texte, ZoneId fuseau) {
        return natureDe(texte, fuseau).nature();
    }

    private static Naturee natureDe(String texte, ZoneId fuseau) {
        LocalDate date = Temps.lireDate(texte);
        if (date != null) {
            return new Naturee(Nature.DATE, date);
        }
        Instant instant = Temps.lireInstant(texte, fuseau);
        if (instant != null) {
            return new Naturee(Nature.INSTANT, instant);
        }
        LocalTime heure = Temps.lireHeure(texte);
        if (heure != null) {
            return new Naturee(Nature.HEURE, heure);
        }
        return new Naturee(Nature.CHAINE, texte);
    }

    /** Ordre de deux chaînes par points de code (celui d'un tri binaire en UTF-8). */
    public static int comparerTextes(String a, String b) {
        int i = 0;
        int j = 0;
        while (i < a.length() && j < b.length()) {
            int x = a.codePointAt(i);
            int y = b.codePointAt(j);
            if (x != y) {
                return Integer.compare(x, y);
            }
            i += Character.charCount(x);
            j += Character.charCount(y);
        }
        return Integer.compare(a.length() - i, b.length() - j);
    }

    /**
     * Compare deux valeurs : négatif, 0 ou positif. Rend {@code null} si elles ne se comparent pas :
     * l'une est vide, ou elles ne sont pas de même nature (deux nombres, deux dates, deux instants, deux
     * heures, deux chaînes).
     */
    @SuppressWarnings({"unchecked", "rawtypes"})
    public static Integer comparer(Object a, Object b, ZoneId fuseau) {
        BigDecimal x = Nombres.decimal(a);
        BigDecimal y = Nombres.decimal(b);
        if (x != null && y != null) {
            return x.compareTo(y);
        }
        if (!(a instanceof String texteA) || !(b instanceof String texteB)) {
            return null;
        }
        Naturee na = natureDe(texteA, fuseau);
        Naturee nb = natureDe(texteB, fuseau);
        if (na.nature() != nb.nature()) {
            return null;
        }
        return na.nature() == Nature.CHAINE ? comparerTextes(texteA, texteB) : ((Comparable) na.rang()).compareTo(nb.rang());
    }

    /** Identifiant d'un enregistrement (texte ou nombre), ou {@code null}. */
    public static Object identifiant(Object valeur) {
        Object id = valeur instanceof Map<?, ?> objet ? objet.get("id") : null;
        return id instanceof String || estNombre(id) ? id : null;
    }

    /**
     * Égalité sans conversion. Deux enregistrements sont égaux s'ils ont le même identifiant ; un
     * enregistrement est égal à la chaîne qui est son identifiant ; null n'est égal qu'à null ; deux
     * instants (ou deux heures) écrits différemment sont égaux s'ils désignent le même moment ; deux
     * listes sont égales si leurs éléments le sont, dans l'ordre.
     */
    public static boolean egal(Object a, Object b, ZoneId fuseau) {
        if (a == null || b == null) {
            return a == b;
        }
        if (a instanceof List<?> || b instanceof List<?>) {
            if (!(a instanceof List<?> la) || !(b instanceof List<?> lb) || la.size() != lb.size()) {
                return false;
            }
            for (int i = 0; i < la.size(); i++) {
                if (!egal(la.get(i), lb.get(i), fuseau)) {
                    return false;
                }
            }
            return true;
        }
        if (a instanceof Map || b instanceof Map) {
            Object cleA = cle(a);
            return cleA != null && memeScalaire(cleA, cle(b));
        }
        if (memeScalaire(a, b)) {
            return true;
        }
        if (!(a instanceof String texteA) || !(b instanceof String texteB)) {
            return false;
        }
        Naturee na = natureDe(texteA, fuseau);
        Naturee nb = natureDe(texteB, fuseau);
        return na.nature() == nb.nature() && na.nature() != Nature.CHAINE && na.rang().equals(nb.rang());
    }

    /** Ce qui identifie une valeur comparée à un enregistrement : son identifiant, ou la chaîne elle-même. */
    private static Object cle(Object valeur) {
        if (valeur instanceof Map) {
            return identifiant(valeur);
        }
        return valeur instanceof String ? valeur : null;
    }

    /** Deux textes identiques, deux booléens identiques, ou deux nombres de même valeur (2 et 2.0). */
    private static boolean memeScalaire(Object a, Object b) {
        BigDecimal x = Nombres.decimal(a);
        BigDecimal y = Nombres.decimal(b);
        if (x != null || y != null) {
            return x != null && y != null && x.compareTo(y) == 0;
        }
        return (a instanceof String || a instanceof Boolean) && a.equals(b);
    }

    /** Attribut d'un enregistrement ou élément d'une liste ; {@code null} s'il est absent. */
    public static Object membre(Object valeur, String segment) {
        if (valeur instanceof List<?> liste) {
            if (segment.isEmpty() || !segment.chars().allMatch(c -> c >= '0' && c <= '9')) {
                return null;
            }
            // Un indice trop long pour un entier dépasse forcément la liste.
            return segment.length() > 9 || Integer.parseInt(segment) >= liste.size() ? null : liste.get(Integer.parseInt(segment));
        }
        return valeur instanceof Map<?, ?> objet ? objet.get(segment) : null;
    }
}
