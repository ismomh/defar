package defar.socle.json;

/**
 * Blancs au sens de l'implémentation de référence (JavaScript : {@code \s} d'une expression rationnelle,
 * {@code trim()}, {@code Number()}) : ceux de l'ASCII (tabulation, saut de ligne, tabulation verticale, saut de
 * page, retour chariot, espace), l'espace insécable, les espaces Unicode (U+1680, U+2000 à U+200A, fine insécable
 * U+202F, U+205F, U+3000), les séparateurs de ligne et de paragraphe (U+2028, U+2029) et U+FEFF.
 *
 * <p>Ni {@code String.trim()} (tout caractère jusqu'à U+0020, contrôles compris, mais pas l'espace insécable), ni
 * {@code String.strip()} et {@code Character.isWhitespace} (sans l'espace insécable ni U+FEFF, avec U+001C à
 * U+001F), ni le {@code \s} de Java (ASCII seul) ne font la même chose : le socle passe par cette classe partout où
 * la référence ignore ou reconnaît des blancs dans ce qu'elle reçoit (relecture adverse de dotnet-react, blancs
 * Unicode).
 */
public final class Blancs {

    /** Contenu d'une classe de caractères d'expression rationnelle Java : {@code "[" + CLASSE + "]"}. */
    public static final String CLASSE = "\\t\\n\\u000B\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF";

    private Blancs() {
    }

    /** Ce caractère est-il un blanc pour la référence ? */
    public static boolean estBlanc(char c) {
        return switch (c) {
            case '\t', '\n', '\u000B', '\f', '\r', ' ', '\u00A0', '\u1680', '\u2028', '\u2029', '\u202F', '\u205F', '\u3000', '\uFEFF' -> true;
            default -> c >= '\u2000' && c <= '\u200A';
        };
    }

    /** Le texte sans ses blancs de début et de fin ({@code trim()} de JavaScript) ; {@code null} reste {@code null}. */
    public static String sansBlancsAutour(String texte) {
        if (texte == null) {
            return null;
        }
        int debut = 0;
        int fin = texte.length();
        while (debut < fin && estBlanc(texte.charAt(debut))) {
            debut++;
        }
        while (fin > debut && estBlanc(texte.charAt(fin - 1))) {
            fin--;
        }
        return texte.substring(debut, fin);
    }

    /** Le texte est-il vide ou fait de blancs seulement ? */
    public static boolean estVideOuBlanc(String texte) {
        return texte == null || sansBlancsAutour(texte).isEmpty();
    }
}
