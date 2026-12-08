package defar.ilots.achats;

import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import defar.socle.ilots.ContexteIlot;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotValidation;

/**
 * Règle achats:lignesSansDoublon (validation de DemandeAchat) — « Deux lignes d'une même demande ne
 * portent pas la même désignation. La comparaison ne tient compte ni de la casse, ni des espaces en
 * début, en fin ou répétés (« Ramette  A4 » et « ramette a4 » sont la même désignation). Une demande
 * sans ligne est valide. »
 */
@Ilot("achats:rules.lignesSansDoublon")
public class LignesSansDoublon implements IlotValidation {

    private static final Locale FRANCAIS = Locale.forLanguageTag("fr");

    /**
     * Blancs de l'implémentation de référence ({@code \s} et {@code trim()} de JavaScript) : ceux de l'ASCII, l'espace
     * insécable, les espaces Unicode (U+2000 à U+200A, fine insécable…), les séparateurs de ligne et de paragraphe,
     * et U+FEFF. Le {@code \s} de Java et {@code strip()} n'en prennent qu'une partie (pas l'espace insécable).
     */
    private static final Pattern BLANCS = Pattern.compile("[\\t\\n\\u000B\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]+");

    @Override
    public boolean valider(ContexteIlot contexte) {
        if (!(contexte.enregistrement().get("lignes") instanceof Iterable<?> lignes)) {
            return true;
        }
        Set<String> vues = new HashSet<>();
        for (Object ligne : lignes) {
            Object designation = ligne instanceof Map<?, ?> l ? l.get("designation") : null;
            if (!vues.add(normaliser(designation))) {
                return false;
            }
        }
        return true;
    }

    private static String normaliser(Object designation) {
        String texte = BLANCS.matcher(designation == null ? "" : designation.toString()).replaceAll(" ");
        int debut = texte.startsWith(" ") ? 1 : 0;
        int fin = texte.endsWith(" ") && texte.length() > debut ? texte.length() - 1 : texte.length();
        return texte.substring(debut, fin).toLowerCase(FRANCAIS);
    }
}
