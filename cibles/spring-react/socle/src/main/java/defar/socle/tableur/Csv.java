package defar.socle.tableur;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.StringReader;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.function.Consumer;

import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.apache.commons.io.input.BOMInputStream;

/**
 * Lecture d'un CSV d'import (docs/conception-reprise.md, décision 2, sections 13 et 18) : encodage et séparateur
 * déclarés, jamais devinés. Même comportement que {@code src/tableur/csv.js}, vecteurs {@code tests/vecteurs/import.json}.
 *
 * <p>Décodage strict, avant {@link BOMInputStream} : un classeur (signature ZIP) est {@code fichier-illisible} ; une
 * marque UTF-16, un caractère nul, en Windows-1252 la marque d'ordre des octets UTF-8 et les cinq octets que ce jeu ne
 * définit pas (0x81, 0x8D, 0x8F, 0x90, 0x9D), en UTF-8 une séquence invalide, sont {@code encodage}. La marque UTF-8
 * n'est retirée (par {@code BOMInputStream}) que dans un fichier déclaré en UTF-8.
 *
 * <p>Analyse par le {@link CSVParser} de commons-csv, enregistrement par enregistrement (RFC 4180 : guillemets doublés,
 * fin de ligne dans un champ entre guillemets, CRLF, LF ou CR seul). Un passage préalable sur le texte refuse ce que
 * commons-csv laisse passer et que la référence refuse : des blancs entre le guillemet fermant et le séparateur
 * (commons-csv les saute en silence). Un guillemet jamais fermé ou du texte après le guillemet fermant sont
 * {@code fichier-illisible}. Chaque enregistrement porte le numéro de la ligne physique où il commence.
 */
public final class Csv {

    /** Encodages admis d'un CSV. */
    public static final List<String> ENCODAGES = List.of("utf-8", "windows-1252");
    /** Séparateurs admis d'un CSV. */
    public static final List<String> SEPARATEURS = List.of(";", ",", "\t");
    private static final int[] NON_DEFINIS_1252 = {0x81, 0x8d, 0x8f, 0x90, 0x9d};

    private Csv() {
    }

    /** Enregistrement d'un CSV : numéro de la ligne physique où il commence, cellules brutes. */
    public record Enregistrement(int ligne, List<String> cellules) {
    }

    private static ErreurDeLot encodage(String detail) {
        return new ErreurDeLot("encodage", "le fichier n'est pas lisible dans l'encodage déclaré : " + detail);
    }

    /** Texte d'un CSV selon son encodage déclaré, ou {@link ErreurDeLot} {@code encodage} / {@code fichier-illisible}. */
    public static String decoder(byte[] o, String encodageDeclare) {
        if (!ENCODAGES.contains(encodageDeclare)) {
            throw new IllegalArgumentException("encodage non admis : " + encodageDeclare);
        }
        if (o.length >= 4 && o[0] == 0x50 && o[1] == 0x4b && o[2] == 0x03 && o[3] == 0x04) {
            throw new ErreurDeLot("fichier-illisible", "le fichier est une archive (un classeur xlsx ?), pas un CSV");
        }
        if (o.length >= 2 && ((o[0] == (byte) 0xff && o[1] == (byte) 0xfe) || (o[0] == (byte) 0xfe && o[1] == (byte) 0xff))) {
            throw encodage("le fichier est en UTF-16 ; enregistrez-le en CSV UTF-8 ou Windows-1252");
        }
        for (int i = 0; i < o.length; i++) {
            if (o[i] == 0) {
                throw encodage("caractère nul à l'octet " + (i + 1) + " (un export en UTF-16 ?)");
            }
        }
        boolean bomUtf8 = o.length >= 3 && o[0] == (byte) 0xef && o[1] == (byte) 0xbb && o[2] == (byte) 0xbf;
        if ("utf-8".equals(encodageDeclare)) {
            byte[] sansMarque;
            try (BOMInputStream flux = BOMInputStream.builder().setInputStream(new ByteArrayInputStream(o)).get()) {
                sansMarque = flux.readAllBytes();
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
            return strict(sansMarque, StandardCharsets.UTF_8, "séquence UTF-8 invalide");
        }
        if (bomUtf8) {
            throw encodage("le fichier commence par la marque d'ordre des octets UTF-8 : il est en UTF-8, pas en Windows-1252");
        }
        for (int i = 0; i < o.length; i++) {
            int octet = o[i] & 0xff;
            if (Arrays.stream(NON_DEFINIS_1252).anyMatch(x -> x == octet)) {
                throw encodage("octet 0x" + Integer.toHexString(octet).toUpperCase() + " non défini en Windows-1252, à l'octet " + (i + 1));
            }
        }
        return strict(o, Charset.forName("windows-1252"), "octet non défini en Windows-1252");
    }

    private static String strict(byte[] o, Charset jeu, String detail) {
        try {
            return jeu.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(o)).toString();
        } catch (CharacterCodingException e) {
            throw encodage(detail);
        }
    }

    /**
     * Passe les enregistrements d'un texte CSV à {@code surEnregistrement}, au fil de l'analyse, lignes vides comprises
     * (cellules brutes, ni normalisées ni retaillées). {@code surEnregistrement} peut lever une erreur pour arrêter
     * l'analyse (lot-trop-grand).
     */
    public static void analyser(String texte, String separateur, Consumer<Enregistrement> surEnregistrement) {
        if (!SEPARATEURS.contains(separateur)) {
            throw new IllegalArgumentException("séparateur non admis : " + separateur);
        }
        char sep = separateur.charAt(0);
        verifierGuillemets(texte, sep);
        int[] debutsDeLigne = debutsDeLigne(texte);
        CSVFormat format = CSVFormat.Builder.create().setDelimiter(sep).setQuote('"').setEscape(null).setIgnoreEmptyLines(false)
                .setIgnoreSurroundingSpaces(false).setTrim(false).setRecordSeparator("\n").get();
        try (CSVParser parser = format.parse(new StringReader(texte))) {
            for (CSVRecord enregistrement : parser) {
                int position = (int) enregistrement.getCharacterPosition();
                int k = Arrays.binarySearch(debutsDeLigne, position);
                int ligne = (k >= 0 ? k : -k - 2) + 1;
                surEnregistrement.accept(new Enregistrement(ligne, enregistrement.toList()));
            }
        } catch (UncheckedIOException | IOException e) {
            throw new ErreurDeLot("fichier-illisible", "le CSV est illisible : " + e.getMessage());
        }
    }

    /** Positions (dans le texte) du début de chaque ligne physique : CRLF, LF et CR seul terminent une ligne. */
    private static int[] debutsDeLigne(String texte) {
        int[] debuts = new int[16];
        int n = 0;
        debuts[n++] = 0;
        for (int i = 0; i < texte.length(); i++) {
            char c = texte.charAt(i);
            if (c == '\r' || c == '\n') {
                if (c == '\r' && i + 1 < texte.length() && texte.charAt(i + 1) == '\n') {
                    i++;
                }
                if (n == debuts.length) {
                    debuts = Arrays.copyOf(debuts, n * 2);
                }
                debuts[n++] = i + 1;
            }
        }
        return Arrays.copyOf(debuts, n);
    }

    /**
     * Guillemets d'un texte CSV, comme les juge la référence : un guillemet en tête d'un champ l'ouvre ; un guillemet
     * jamais fermé, ou tout caractère (blanc compris) entre le guillemet fermant et le séparateur ou la fin de ligne,
     * rendent le fichier illisible.
     */
    private static void verifierGuillemets(String texte, char separateur) {
        int n = texte.length();
        int i = 0;
        int ligne = 1;
        while (i < n) {
            // Début d'un champ.
            if (texte.charAt(i) == '"') {
                int debut = ligne;
                i++;
                for (;;) {
                    if (i >= n) {
                        throw new ErreurDeLot("fichier-illisible", "guillemet ouvert à la ligne " + debut + " et jamais fermé");
                    }
                    char c = texte.charAt(i);
                    if (c == '"') {
                        if (i + 1 < n && texte.charAt(i + 1) == '"') {
                            i += 2;
                            continue;
                        }
                        i++;
                        break;
                    }
                    if (c == '\r') {
                        ligne++;
                        if (i + 1 < n && texte.charAt(i + 1) == '\n') {
                            i++;
                        }
                    } else if (c == '\n') {
                        ligne++;
                    }
                    i++;
                }
                if (i < n && texte.charAt(i) != separateur && texte.charAt(i) != '\r' && texte.charAt(i) != '\n') {
                    throw new ErreurDeLot("fichier-illisible", "ligne " + ligne + " : texte après le guillemet fermant d'un champ (guillemet non doublé ?)");
                }
            } else {
                while (i < n && texte.charAt(i) != separateur && texte.charAt(i) != '\r' && texte.charAt(i) != '\n') {
                    i++;
                }
            }
            if (i >= n) {
                return;
            }
            char c = texte.charAt(i);
            if (c == separateur) {
                i++;
            } else {
                i += c == '\r' && i + 1 < n && texte.charAt(i + 1) == '\n' ? 2 : 1;
                ligne++;
            }
        }
    }
}
