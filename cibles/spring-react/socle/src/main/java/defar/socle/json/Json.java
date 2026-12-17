package defar.socle.json;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.cfg.JsonNodeFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * Valeurs JSON telles que le socle les manipule : {@code null}, {@link Boolean}, {@link BigDecimal},
 * {@link String}, {@link List} et {@link Map} à clés textuelles (dans l'ordre du document).
 *
 * <p>Tout nombre est lu en décimal exact : c'est ce qui permet de calculer sans arrondi binaire du
 * modèle jusqu'à la base de données. Les valeurs lues sont immuables.
 */
public final class Json {

    private static final JsonMapper LECTEUR = JsonMapper.builder()
            .enable(JsonNodeFeature.USE_BIG_DECIMAL_FOR_FLOATS)
            .disable(JsonNodeFeature.STRIP_TRAILING_BIGDECIMAL_ZEROES)
            .build();

    private static final char[] HEXA = "0123456789abcdef".toCharArray();

    private Json() {
    }

    /** Lit un document JSON. */
    public static Object lire(String texte) {
        try {
            return valeur(LECTEUR.readTree(texte));
        } catch (JacksonException e) {
            throw new ErreurJson("document JSON illisible : " + e.getOriginalMessage(), e);
        }
    }

    /** Lit un document JSON (UTF-8) ; le flux n'est pas fermé. */
    public static Object lire(InputStream flux) {
        try {
            return valeur(LECTEUR.readTree(flux));
        } catch (JacksonException e) {
            throw new ErreurJson("document JSON illisible : " + e.getOriginalMessage(), e);
        }
    }

    /** Lit un fichier JSON (UTF-8). */
    public static Object lire(Path fichier) {
        try (InputStream flux = Files.newInputStream(fichier)) {
            return lire(flux);
        } catch (IOException e) {
            throw new UncheckedIOException("fichier illisible : " + fichier, e);
        }
    }

    private static Object valeur(JsonNode noeud) {
        if (noeud == null || noeud.isNull() || noeud.isMissingNode()) {
            return null;
        }
        if (noeud.isObject()) {
            Map<String, Object> objet = new LinkedHashMap<>();
            for (Map.Entry<String, JsonNode> propriete : noeud.properties()) {
                objet.put(propriete.getKey(), valeur(propriete.getValue()));
            }
            return Collections.unmodifiableMap(objet);
        }
        if (noeud.isArray()) {
            List<Object> liste = new ArrayList<>(noeud.size());
            for (JsonNode element : noeud.values()) {
                liste.add(valeur(element));
            }
            return Collections.unmodifiableList(liste);
        }
        if (noeud.isString()) {
            return noeud.stringValue();
        }
        if (noeud.isBoolean()) {
            return noeud.booleanValue();
        }
        if (noeud.isNumber()) {
            return noeud.decimalValue();
        }
        throw new ErreurJson("valeur JSON inattendue : " + noeud.getNodeType());
    }

    /**
     * Écrit une valeur en JSON compact, comme {@code JSON.stringify} : c'est l'écriture qu'emploient
     * les messages d'erreur, identiques à ceux du moteur de référence. Un nombre s'écrit sans exposant.
     */
    public static String ecrire(Object valeur) {
        StringBuilder sortie = new StringBuilder();
        ecrire(valeur, sortie);
        return sortie.toString();
    }

    private static void ecrire(Object valeur, StringBuilder sortie) {
        if (valeur == null) {
            sortie.append("null");
        } else if (valeur instanceof String texte) {
            citer(texte, sortie);
        } else if (valeur instanceof Boolean) {
            sortie.append(valeur);
        } else if (valeur instanceof Number nombre) {
            BigDecimal decimal = Nombres.decimal(nombre);
            sortie.append(decimal == null ? "null" : Nombres.ecrire(decimal));
        } else if (valeur instanceof List<?> liste) {
            sortie.append('[');
            String separateur = "";
            for (Object element : liste) {
                sortie.append(separateur);
                ecrire(element, sortie);
                separateur = ",";
            }
            sortie.append(']');
        } else if (valeur instanceof Map<?, ?> objet) {
            sortie.append('{');
            String separateur = "";
            for (Map.Entry<?, ?> propriete : objet.entrySet()) {
                sortie.append(separateur);
                citer(String.valueOf(propriete.getKey()), sortie);
                sortie.append(':');
                ecrire(propriete.getValue(), sortie);
                separateur = ",";
            }
            sortie.append('}');
        } else {
            throw new ErreurJson("pas une valeur JSON : " + valeur.getClass().getName());
        }
    }

    /** Écrit un texte entre guillemets, avec les échappements de JSON. */
    public static String citer(String texte) {
        StringBuilder sortie = new StringBuilder(texte.length() + 2);
        citer(texte, sortie);
        return sortie.toString();
    }

    private static void citer(String texte, StringBuilder sortie) {
        sortie.append('"');
        for (int i = 0; i < texte.length(); i++) {
            char c = texte.charAt(i);
            switch (c) {
                case '"' -> sortie.append("\\\"");
                case '\\' -> sortie.append("\\\\");
                case '\b' -> sortie.append("\\b");
                case '\f' -> sortie.append("\\f");
                case '\n' -> sortie.append("\\n");
                case '\r' -> sortie.append("\\r");
                case '\t' -> sortie.append("\\t");
                default -> {
                    if (c < 0x20 || estSubstitutIsole(texte, i)) {
                        sortie.append("\\u").append(HEXA[c >> 12]).append(HEXA[(c >> 8) & 0xf])
                                .append(HEXA[(c >> 4) & 0xf]).append(HEXA[c & 0xf]);
                    } else {
                        sortie.append(c);
                    }
                }
            }
        }
        sortie.append('"');
    }

    /** Une moitié de paire de substitution sans sa moitié : elle ne s'écrit pas telle quelle en UTF-8. */
    private static boolean estSubstitutIsole(String texte, int i) {
        char c = texte.charAt(i);
        if (Character.isHighSurrogate(c)) {
            return i + 1 >= texte.length() || !Character.isLowSurrogate(texte.charAt(i + 1));
        }
        if (Character.isLowSurrogate(c)) {
            return i == 0 || !Character.isHighSurrogate(texte.charAt(i - 1));
        }
        return false;
    }
}
