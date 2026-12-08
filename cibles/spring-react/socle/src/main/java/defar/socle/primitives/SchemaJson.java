package defar.socle.primitives;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.regex.PatternSyntaxException;

import defar.socle.json.Json;
import defar.socle.json.Nombres;

/**
 * Sous-ensemble de JSON Schema des services (docs/conception-primitives.md, section 8.2 ; port de
 * {@code conformeAuSchema} et {@code motifAdmis} de {@code src/primitives.js}, figés par
 * {@code tests/vecteurs/services.json}, familles « valeurs » et « motifs »).
 */
public final class SchemaJson {

    private static final Pattern DATE = Pattern.compile("\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])");
    private static final Pattern DATE_HEURE = Pattern.compile(
            "\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])T([01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(\\.\\d+)?(Z|[+-]([01]\\d|2[0-3]):[0-5]\\d)");
    /** Blancs de \s en ECMAScript. */
    private static final String BLANCS = "\\t\\n\\x0B\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF";
    private static final Map<String, Pattern> MOTIFS = new java.util.concurrent.ConcurrentHashMap<>();

    private SchemaJson() {
    }

    // ------------------------------------------------------------------ valeurs

    /** JSON canonique : clés triées, nombres sans zéro superflu. */
    public static String canonique(Object valeur) {
        return Json.ecrire(trier(valeur));
    }

    private static Object trier(Object v) {
        if (v instanceof Map<?, ?> objet) {
            Map<String, Object> trie = new TreeMap<>();
            objet.forEach((k, x) -> trie.put((String) k, trier(x)));
            return trie;
        }
        if (v instanceof List<?> liste) {
            return liste.stream().map(SchemaJson::trier).toList();
        }
        BigDecimal d = Nombres.decimal(v);
        return d != null ? new BigDecimal(Nombres.ecrire(d)) : v;
    }

    /** La date AAAA-MM-JJ existe-t-elle au calendrier ? */
    public static boolean dateCivile(String texte) {
        try {
            java.time.LocalDate.of(Integer.parseInt(texte.substring(0, 4)), Integer.parseInt(texte.substring(5, 7)),
                    Integer.parseInt(texte.substring(8, 10)));
            return true;
        } catch (RuntimeException e) {
            return false;
        }
    }

    private static List<String> types(Object v) {
        if (v == null) {
            return List.of("null");
        }
        if (v instanceof List<?>) {
            return List.of("array");
        }
        if (v instanceof Map<?, ?>) {
            return List.of("object");
        }
        if (v instanceof Boolean) {
            return List.of("boolean");
        }
        if (v instanceof String) {
            return List.of("string");
        }
        BigDecimal d = Nombres.decimal(v);
        if (d != null) {
            return Nombres.estEntier(d) ? List.of("integer", "number") : List.of("number");
        }
        return List.of("inconnu");
    }

    /** Problèmes d'une valeur contre un schéma du sous-ensemble (vide si conforme). */
    public static List<String> conforme(Object valeur, Object schema, String lieu) {
        List<String> problemes = new ArrayList<>();
        controler(valeur, schema, lieu == null ? "" : lieu, problemes);
        return problemes;
    }

    @SuppressWarnings("unchecked")
    private static void controler(Object valeur, Object schemaBrut, String lieu, List<String> problemes) {
        if (!(schemaBrut instanceof Map<?, ?>)) {
            return;
        }
        Map<String, Object> schema = (Map<String, Object>) schemaBrut;
        String ici = lieu.isEmpty() ? "valeur" : lieu;
        List<String> lesTypes = types(valeur);
        if (schema.get("type") != null) {
            List<Object> admis = schema.get("type") instanceof List<?> l ? (List<Object>) l : List.of(schema.get("type"));
            if (lesTypes.stream().noneMatch(admis::contains)) {
                problemes.add(ici + " : type " + lesTypes.get(0) + ", attendu " + String.join(" ou ", admis.stream().map(String::valueOf).toList()));
                return;
            }
        }
        if (schema.get("enum") instanceof List<?> enumeration) {
            String c = canonique(valeur);
            if (enumeration.stream().noneMatch(e -> canonique(e).equals(c))) {
                problemes.add(ici + " : valeur hors de l'énumération (" + String.join(", ", enumeration.stream().map(String::valueOf).toList()) + ")");
            }
        }
        if (valeur instanceof String texte) {
            int longueur = texte.codePointCount(0, texte.length());
            BigDecimal min = Nombres.decimal(schema.get("minLength"));
            BigDecimal max = Nombres.decimal(schema.get("maxLength"));
            if (min != null && longueur < min.doubleValue()) {
                problemes.add(ici + " : au moins " + Nombres.ecrire(min) + " caractère(s)");
            }
            if (max != null && longueur > max.doubleValue()) {
                problemes.add(ici + " : au plus " + Nombres.ecrire(max) + " caractère(s)");
            }
            if (schema.get("pattern") instanceof String motif && !trouve(motif, texte)) {
                problemes.add(ici + " : ne respecte pas le motif " + motif);
            }
            Object format = schema.get("format");
            Pattern f = "date".equals(format) ? DATE : "date-time".equals(format) ? DATE_HEURE : null;
            if (f != null && !(f.matcher(texte).matches() && dateCivile(texte.substring(0, 10)))) {
                problemes.add(ici + " : format " + format + " attendu");
            }
        }
        BigDecimal nombre = valeur instanceof Boolean || valeur instanceof String ? null : Nombres.decimal(valeur);
        if (nombre != null) {
            BigDecimal min = Nombres.decimal(schema.get("minimum"));
            BigDecimal max = Nombres.decimal(schema.get("maximum"));
            if (min != null && nombre.compareTo(min) < 0) {
                problemes.add(ici + " : au moins " + Nombres.ecrire(min));
            }
            if (max != null && nombre.compareTo(max) > 0) {
                problemes.add(ici + " : au plus " + Nombres.ecrire(max));
            }
        }
        if (valeur instanceof List<?> liste && schema.get("items") != null) {
            for (int i = 0; i < liste.size(); i++) {
                controler(liste.get(i), schema.get("items"), lieu + "/" + i, problemes);
            }
        }
        if (valeur instanceof Map<?, ?> objet) {
            if (schema.get("required") instanceof List<?> requis) {
                for (Object r : requis) {
                    if (!objet.containsKey(r)) {
                        problemes.add(lieu + "/" + r + " : obligatoire");
                    }
                }
            }
            Map<String, Object> proprietes = schema.get("properties") instanceof Map<?, ?> p ? (Map<String, Object>) p : null;
            Object autres = schema.get("additionalProperties");
            for (Map.Entry<?, ?> e : objet.entrySet()) {
                String k = (String) e.getKey();
                if (proprietes != null && proprietes.containsKey(k)) {
                    controler(e.getValue(), proprietes.get(k), lieu + "/" + k, problemes);
                } else if (Boolean.FALSE.equals(autres)) {
                    problemes.add(lieu + "/" + k + " : propriété non prévue");
                } else if (autres instanceof Map<?, ?>) {
                    controler(e.getValue(), autres, lieu + "/" + k, problemes);
                }
            }
        }
    }

    // ------------------------------------------------------------------ motifs

    /** Le texte contient-il une correspondance du motif (sémantique ECMAScript, drapeau u) ? */
    public static boolean trouve(String motif, String texte) {
        Pattern p = MOTIFS.computeIfAbsent(motif, m -> Pattern.compile(versJava(m)));
        return p.matcher(texte).find();
    }

    /**
     * Traduction d'un motif ECMAScript du sous-ensemble en motif Java : {@code $} ne correspond qu'à la fin du
     * texte, {@code \s} prend les blancs d'ECMAScript, {@code \v} est la tabulation verticale, {@code \\u{…}} (u suivi d’accolades)
     * s'écrit {@code \x{…}}.
     */
    static String versJava(String motif) {
        StringBuilder sortie = new StringBuilder();
        boolean dansClasse = false;
        for (int i = 0; i < motif.length(); i++) {
            char c = motif.charAt(i);
            if (c == '\\' && i + 1 < motif.length()) {
                char d = motif.charAt(i + 1);
                if (d == 's') {
                    sortie.append(dansClasse ? BLANCS : "[" + BLANCS + "]");
                } else if (d == 'S') {
                    sortie.append(dansClasse ? "[^" + BLANCS + "]" : "[^" + BLANCS + "]");
                } else if (d == 'v') {
                    sortie.append("\\x0B");
                } else if (d == 'u' && i + 2 < motif.length() && motif.charAt(i + 2) == '{') {
                    sortie.append("\\x");
                } else {
                    sortie.append(c).append(d);
                }
                i++;
            } else if (dansClasse) {
                if (c == ']') {
                    dansClasse = false;
                } else if (c == '[' || c == '&') {
                    sortie.append('\\'); // littéraux en ECMAScript, opérateurs de classe en Java
                }
                sortie.append(c);
            } else if (c == '[') {
                dansClasse = true;
                sortie.append(c);
                if (i + 1 < motif.length() && motif.charAt(i + 1) == '^') {
                    sortie.append('^');
                    i++;
                }
            } else if (c == '$') {
                sortie.append("\\z");
            } else {
                sortie.append(c);
            }
        }
        return sortie.toString();
    }

    private static final String SYNTAXE = "^$\\.*+?()[]{}|/-";
    private static final String CLASSES = "dDwWsS";
    private static final String CONTROLES = "tnrfv";
    private static final Pattern CODE = Pattern.compile("^\\\\(u[0-9A-Fa-f]{4}|u\\{[0-9A-Fa-f]{1,6}\\}|x[0-9A-Fa-f]{2}|[pP]\\{[A-Za-z_=]+\\})");
    private static final Pattern QUANTITE = Pattern.compile("^\\{(\\d+)(,(\\d*))?\\}");

    /**
     * Le motif appartient-il au sous-ensemble sans retour arrière ? (même algorithme que
     * {@code motifAdmis} de {@code src/primitives.js})
     */
    public static boolean motifAdmis(Object brut) {
        if (!(brut instanceof String motif)) {
            return false;
        }
        try {
            Pattern.compile(versJava(motif));
        } catch (PatternSyntaxException e) {
            return false;
        }
        return new Analyse(motif).admis();
    }

    private static final class Analyse {
        private final String motif;
        private final int n;
        private int i;
        private int variables;

        Analyse(String motif) {
            this.motif = motif;
            this.n = motif.length();
        }

        private char at(int k) {
            return k < n ? motif.charAt(k) : '\0';
        }

        private boolean echappement(boolean dansClasse) {
            if (i + 1 >= n) {
                return false;
            }
            char c = motif.charAt(i + 1);
            // En mode u, « \- » n'est admis que dans une classe (SyntaxError ailleurs).
            if (c == '-' && !dansClasse) {
                return false;
            }
            if (CLASSES.indexOf(c) >= 0 || CONTROLES.indexOf(c) >= 0 || SYNTAXE.indexOf(c) >= 0) {
                i += 2;
                return true;
            }
            Matcher code = CODE.matcher(motif.substring(i));
            if (code.find()) {
                i += code.group().length();
                return true;
            }
            return false;
        }

        private boolean classe() {
            i += 1;
            if (at(i) == '^' && i < n) {
                i += 1;
            }
            int elements = 0;
            while (i < n && motif.charAt(i) != ']') {
                if (motif.charAt(i) == '\\') {
                    if (!echappement(true)) {
                        return false;
                    }
                } else if (motif.charAt(i) == '[') {
                    return false;
                } else {
                    i += 1;
                }
                elements += 1;
            }
            if (i >= n || motif.charAt(i) != ']' || elements == 0) {
                return false;
            }
            i += 1;
            return true;
        }

        private boolean quantificateur() {
            char c = at(i);
            if (i < n && (c == '?' || c == '*' || c == '+')) {
                i += 1;
                variables += 1;
            } else if (i < n && c == '{') {
                Matcher m = QUANTITE.matcher(motif.substring(i));
                if (!m.find()) {
                    return false;
                }
                String bas = m.group(1);
                String virgule = m.group(2);
                String haut = m.group(3);
                if (haut != null && !haut.isEmpty() && new BigDecimal(haut).compareTo(new BigDecimal(bas)) < 0) {
                    return false;
                }
                if (virgule != null && (haut.isEmpty() || new BigDecimal(haut).compareTo(new BigDecimal(bas)) > 0)) {
                    variables += 1;
                }
                i += m.group().length();
            } else {
                return true;
            }
            return !(i < n && "?*+{".indexOf(motif.charAt(i)) >= 0);
        }

        boolean admis() {
            while (i <= n) {
                boolean ancree = i < n && motif.charAt(i) == '^';
                if (ancree) {
                    i += 1;
                }
                variables = 0;
                while (i < n && motif.charAt(i) != '|' && !(motif.charAt(i) == '$' && (i + 1 == n || motif.charAt(i + 1) == '|'))) {
                    char c = motif.charAt(i);
                    if (c == '\\') {
                        if (!echappement(false)) {
                            return false;
                        }
                    } else if (c == '[') {
                        if (!classe()) {
                            return false;
                        }
                    } else if ("()]{}*+?^$|".indexOf(c) >= 0) {
                        return false;
                    } else {
                        i += 1;
                    }
                    if (!quantificateur()) {
                        return false;
                    }
                }
                if (variables > 1 || (variables == 1 && !ancree)) {
                    return false;
                }
                if (i < n && motif.charAt(i) == '$') {
                    i += 1;
                }
                if (i >= n) {
                    return true;
                }
                if (motif.charAt(i) != '|') {
                    return false;
                }
                i += 1;
            }
            return true;
        }
    }

    /** Motifs d'un schéma, à toute profondeur. */
    public static List<String> motifsDuSchema(Object schema, List<String> motifs) {
        if (!(schema instanceof Map<?, ?> s)) {
            return motifs;
        }
        if (s.get("pattern") != null) {
            motifs.add(String.valueOf(s.get("pattern")));
        }
        if (s.get("properties") instanceof Map<?, ?> p) {
            p.values().forEach(x -> motifsDuSchema(x, motifs));
        }
        motifsDuSchema(s.get("items"), motifs);
        motifsDuSchema(s.get("additionalProperties"), motifs);
        return motifs;
    }

    /** Motifs hors du sous-ensemble dans les opérations de services résolus. */
    @SuppressWarnings("unchecked")
    public static List<String> motifsRefuses(Map<String, Object> services) {
        List<String> refuses = new ArrayList<>();
        if (services == null) {
            return refuses;
        }
        for (Map.Entry<String, Object> s : services.entrySet()) {
            Map<String, Object> operations = (Map<String, Object>) ((Map<String, Object>) s.getValue()).getOrDefault("operations", Map.of());
            for (Map.Entry<String, Object> o : operations.entrySet()) {
                Map<String, Object> op = (Map<String, Object>) o.getValue();
                List<Object> schemas = new ArrayList<>();
                schemas.add(op.get("body"));
                if (op.get("response") instanceof Map<?, ?> r) {
                    schemas.add(r.get("schema"));
                }
                for (String rubrique : List.of("pathParams", "queryParams")) {
                    if (op.get(rubrique) instanceof List<?> params) {
                        params.forEach(p -> schemas.add(((Map<?, ?>) p).get("schema")));
                    }
                }
                for (Object x : schemas) {
                    for (String motif : motifsDuSchema(x, new ArrayList<>())) {
                        if (!motifAdmis(motif)) {
                            refuses.add(s.getKey() + " " + o.getKey() + " : " + motif);
                        }
                    }
                }
            }
        }
        return refuses;
    }
}
