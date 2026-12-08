package defar.socle.primitives;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import defar.socle.expressions.Temps;
import defar.socle.json.Json;
import defar.socle.json.Nombres;

/**
 * Simulateur, issues d'une tentative et conversion de la réponse (docs/execution.md, « Appels sortants » et
 * « Simulateur » ; port de {@code src/execution/appels.js}, figé par {@code tests/vecteurs/services.json},
 * familles « simulations », « issues », « delais », « pointeurs », « conversions » et « charges »).
 */
public final class Reponses {

    /** Délais entre deux tentatives : 1 min, 5 min, 15 min, 1 h, 4 h, puis 4 h. */
    public static final long[] DELAIS = {60_000, 300_000, 900_000, 3_600_000, 14_400_000};
    /** Taille maximale d'un corps de réponse lu (1 Mo). */
    public static final int TAILLE_MAX_REPONSE = 1_048_576;

    private static final Pattern INSTANT_DE_REPONSE = Pattern.compile("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?(Z|[+-]\\d{2}:\\d{2})");
    private static final Pattern HEURE_DE_REPONSE = Pattern.compile("\\d{2}:\\d{2}(:\\d{2})?");
    private static final Pattern DATE = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");
    private static final java.time.format.DateTimeFormatter HH_MM_SS = java.time.format.DateTimeFormatter.ofPattern("HH:mm:ss");
    private static final Pattern RANG = Pattern.compile("0|[1-9]\\d*");

    private Reponses() {
    }

    /**
     * Réponse simulée à la tentative n : le corps de la requête est d'abord contrôlé (non conforme : 400) ;
     * une simulation répond à chaque tentative, une liste donne sa n-ième réponse (la dernière se répète),
     * {@code {timeout: true}} est un délai dépassé ; sans simulation, 200 sans corps. {@code tropGros} pour
     * le corps de plus de 1 Mo d'une réponse 2xx.
     */
    @SuppressWarnings("unchecked")
    public static Map<String, Object> simuler(Object simulation, int tentative, Map<String, Object> operation, Object corpsDeRequete) {
        Map<String, Object> reponse = new LinkedHashMap<>();
        if (operation.get("body") != null && !SchemaJson.conforme(corpsDeRequete, operation.get("body"), "").isEmpty()) {
            reponse.put("status", BigDecimal.valueOf(400));
            return reponse;
        }
        Object r = simulation == null ? Map.of("status", BigDecimal.valueOf(200)) : simulation;
        if (r instanceof List<?> liste) {
            r = liste.get(Math.min(tentative, liste.size()) - 1);
        }
        Map<String, Object> s = (Map<String, Object>) r;
        if (Boolean.TRUE.equals(s.get("timeout"))) {
            reponse.put("timeout", true);
            return reponse;
        }
        reponse.put("status", s.get("status"));
        if (s.containsKey("body")) {
            reponse.put("body", s.get("body"));
            int statut = Nombres.decimal(s.get("status")).intValue();
            if (statut >= 200 && statut < 300 && Json.ecrire(s.get("body")).getBytes(StandardCharsets.UTF_8).length > TAILLE_MAX_REPONSE) {
                reponse.put("tropGros", true);
            }
        }
        return reponse;
    }

    private static boolean vrai(Map<String, Object> m, String cle) {
        return Boolean.TRUE.equals(m.get(cle));
    }

    /**
     * Catégorie d'un résultat de tentative : succes, renouveler, transitoire ou definitif. Le résultat porte
     * status, timeout, reseau, illisible, tropGros, jeton (statut du point de jeton, ou « injoignable »).
     */
    public static String categorie(Map<String, Object> resultat, boolean oauth2, boolean renouvele) {
        if (resultat.containsKey("jeton")) {
            Object jeton = resultat.get("jeton");
            if ("injoignable".equals(jeton) || (Nombres.decimal(jeton) != null && Nombres.decimal(jeton).intValue() >= 500)) {
                return "transitoire";
            }
            if (Nombres.decimal(jeton) != null && Nombres.decimal(jeton).intValue() >= 400) {
                return "definitif";
            }
        }
        if (vrai(resultat, "timeout") || vrai(resultat, "reseau")) {
            return "transitoire";
        }
        BigDecimal d = Nombres.decimal(resultat.get("status"));
        int s = d == null ? 0 : d.intValue();
        if (s >= 200 && s < 300) {
            return vrai(resultat, "illisible") || vrai(resultat, "tropGros") ? "definitif" : "succes";
        }
        if (s == 401 && oauth2 && !renouvele) {
            return "renouveler";
        }
        if (s == 408 || s == 425 || s == 429 || s >= 500) {
            return "transitoire";
        }
        return "definitif";
    }

    /** Issue d'une tentative : succeeded, retrying s'il reste des tentatives, sinon failed. */
    public static String issue(String categorie, int tentative, int reprises) {
        if ("succes".equals(categorie)) {
            return "succeeded";
        }
        if ("transitoire".equals(categorie) && tentative <= reprises) {
            return "retrying";
        }
        return "failed";
    }

    /** Délai avant la tentative suivante, après la tentative n (à partir de 1). */
    public static long delaiApres(int tentative) {
        return DELAIS[Math.min(tentative, DELAIS.length) - 1];
    }

    /** Valeur absente d'un pointeur (distincte de {@code null}). */
    public static final Object ABSENT = new Object() {
        @Override
        public String toString() {
            return "absent";
        }
    };

    /** Valeur désignée par un pointeur JSON (RFC 6901) ; {@link #ABSENT} si elle n'existe pas. */
    public static Object pointeur(Object document, Object chemin) {
        if ("".equals(chemin)) {
            return document;
        }
        if (!(chemin instanceof String texte) || !texte.startsWith("/")) {
            return ABSENT;
        }
        Object v = document;
        for (String brut : texte.substring(1).split("/", -1)) {
            String cle = brut.replace("~1", "/").replace("~0", "~");
            if (v instanceof List<?> liste) {
                if (!RANG.matcher(cle).matches() || cle.length() > 9 || Integer.parseInt(cle) >= liste.size()) {
                    return ABSENT;
                }
                v = liste.get(Integer.parseInt(cle));
            } else if (v instanceof Map<?, ?> objet && objet.containsKey(cle)) {
                v = objet.get(cle);
            } else {
                return ABSENT;
            }
        }
        return v;
    }

    /** Valeur de la réponse convertie au type déclaré d'un champ d'événement (table fermée) ; sinon null. */
    public static Object convertir(Object v, String type) {
        switch (type == null ? "" : type) {
            case "text", "email", "phone", "url", "enum":
                return v instanceof String ? v : null;
            case "integer": {
                BigDecimal d = v instanceof Boolean ? null : Nombres.decimal(v);
                return d != null && Nombres.estEntier(d) ? d : null;
            }
            case "decimal", "amount":
                return v instanceof Boolean ? null : Nombres.decimal(v);
            case "date":
                return v instanceof String s && DATE.matcher(s).matches() && Temps.lireDate(s) != null ? s : null;
            case "datetime": {
                if (!(v instanceof String s)) {
                    return null;
                }
                Matcher m = INSTANT_DE_REPONSE.matcher(s);
                if (!m.matches()) {
                    return null;
                }
                String texte = s;
                if (m.group(1) != null && m.group(1).length() > 4) {
                    texte = s.substring(0, m.start(1)) + m.group(1).substring(0, 4) + s.substring(m.end(1));
                }
                Instant instant = Temps.lireInstant(texte, ZoneOffset.UTC);
                return instant == null ? null : Temps.iso(Instant.ofEpochMilli(instant.toEpochMilli()));
            }
            case "time": {
                if (!(v instanceof String s) || !HEURE_DE_REPONSE.matcher(s).matches()) {
                    return null;
                }
                LocalTime heure = Temps.lireHeure(s);
                return heure == null ? null : HH_MM_SS.format(heure);
            }
            case "boolean":
                return v instanceof Boolean ? v : null;
            default:
                return null;
        }
    }

    /**
     * Charge utile de l'événement onSuccess : chaque champ prend la valeur désignée par la correspondance
     * (pointeur JSON), à défaut la propriété de premier niveau de même nom, convertie au type du champ.
     */
    @SuppressWarnings("unchecked")
    public static Map<String, Object> chargeDeSucces(Object corps, Map<String, Object> champs, Map<String, Object> correspondance) {
        Map<String, Object> charge = new LinkedHashMap<>();
        if (champs == null) {
            return charge;
        }
        for (Map.Entry<String, Object> e : champs.entrySet()) {
            String nom = e.getKey();
            Object chemin = correspondance != null && correspondance.containsKey(nom) ? correspondance.get(nom)
                    : "/" + nom.replace("~", "~0").replace("/", "~1");
            Object v = pointeur(corps, chemin);
            String type = e.getValue() instanceof Map<?, ?> champ ? (String) ((Map<String, Object>) champ).get("type") : null;
            charge.put(nom, v == ABSENT ? null : convertir(v, type));
        }
        return charge;
    }
}
