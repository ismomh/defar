package defar.socle.documents;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

import defar.socle.json.Blancs;
import defar.socle.json.Json;

/**
 * Code de vérification d'un document figé et texte JSON canonique de ses valeurs (docs/conception-documents.md,
 * section 6) : portage de {@code codeDeVerification}, {@code codeNormalise} et {@code jsonCanonique} de
 * {@code src/documents.js}. Le code ne dépend pas des octets du PDF, qui le portent : il est tiré de l'identifiant du
 * fichier produit et de l'empreinte des valeurs canoniques sans code.
 */
public final class CodeDeVerification {

    private static final String CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
    private static final Pattern SAISIE = Pattern.compile("[0-9A-HJKMNP-TV-Z]{12}");
    /** Blancs de la référence ({@code \s} de JavaScript : espace insécable et espace fine compris, {@link Blancs}) et tirets. */
    private static final Pattern BLANCS_ET_TIRETS = Pattern.compile("[" + Blancs.CLASSE + "-]");

    private CodeDeVerification() {
    }

    /**
     * Douze caractères de la base 32 de Crockford, groupés par quatre (« 7KQ2-M9XD-4TRE ») : les 60 premiers bits de
     * sha256(« idFichier:empreinteDesValeurs »).
     */
    public static String code(String idFichier, String empreinteDesValeurs) {
        byte[] h = digest((idFichier + ":" + empreinteDesValeurs).getBytes(StandardCharsets.UTF_8));
        long bits = 0;
        for (int i = 0; i < 8; i++) {
            bits = (bits << 8) | (h[i] & 0xff);
        }
        bits >>>= 4;
        StringBuilder code = new StringBuilder();
        for (int i = 11; i >= 0; i--) {
            code.append(CROCKFORD.charAt((int) ((bits >>> (i * 5)) & 31)));
        }
        return code.substring(0, 4) + "-" + code.substring(4, 8) + "-" + code.substring(8);
    }

    /** Forme normalisée d'un code saisi (casse, blancs et tirets, O → 0, I et L → 1), ou {@code null} s'il n'a pas douze caractères. */
    public static String normalise(String saisi) {
        if (saisi == null) {
            return null;
        }
        String brut = BLANCS_ET_TIRETS.matcher(saisi.toUpperCase(Locale.ROOT)).replaceAll("").replace('O', '0').replace('I', '1').replace('L', '1');
        if (!SAISIE.matcher(brut).matches()) {
            return null;
        }
        return brut.substring(0, 4) + "-" + brut.substring(4, 8) + "-" + brut.substring(8);
    }

    /** Texte JSON canonique (clés triées par unités UTF-16, comme {@code Object.keys(…).sort()}). */
    public static String jsonCanonique(Object valeur) {
        if (valeur instanceof List<?> liste) {
            List<String> elements = new ArrayList<>();
            liste.forEach(x -> elements.add(jsonCanonique(x)));
            return "[" + String.join(",", elements) + "]";
        }
        if (valeur instanceof Map<?, ?> objet) {
            List<String> cles = new ArrayList<>();
            objet.keySet().forEach(k -> cles.add(String.valueOf(k)));
            cles.sort(null);
            List<String> proprietes = new ArrayList<>();
            for (String cle : cles) {
                proprietes.add(Json.citer(cle) + ":" + jsonCanonique(objet.get(cle)));
            }
            return "{" + String.join(",", proprietes) + "}";
        }
        return Json.ecrire(valeur);
    }

    /** SHA-256 en hexadécimal minuscule. */
    public static String sha256(byte[] octets) {
        return HexFormat.of().formatHex(digest(octets));
    }

    /** SHA-256 d'un texte (UTF-8), en hexadécimal minuscule. */
    public static String sha256(String texte) {
        return sha256(texte.getBytes(StandardCharsets.UTF_8));
    }

    private static byte[] digest(byte[] octets) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(octets);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
