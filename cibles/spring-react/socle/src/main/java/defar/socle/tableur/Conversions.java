package defar.socle.tableur;

import java.math.BigDecimal;
import java.text.Normalizer;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import defar.socle.expressions.Temps;
import defar.socle.json.Blancs;
import defar.socle.modele.TypeAttribut;
import defar.socle.moteur.Cles;

/**
 * Conversions des cellules d'un fichier d'import selon le type du membre (docs/conception-reprise.md, section 6) :
 * règles fermées et formats déclarés, jamais devinés, identiques à celles du moteur de référence
 * ({@code src/tableur/conversions.js}, vecteurs {@code tests/vecteurs/import.json}).
 *
 * <p>Une colonne se décrit comme dans la référence, par une table : {@code type} (text, email, phone, url, integer,
 * decimal, amount, date, datetime, time, boolean, enum, state, relation, relations), {@code dateFormat},
 * {@code decimal}, {@code thousands}, {@code true}, {@code false}, {@code values}, {@code enum} ({@code [{ code, label }]}),
 * {@code key} (text, integer, date) et {@code split}. Une cellule vide vaut {@code null} ; une cellule non convertible
 * rend une erreur (code « conversion » au compte rendu).
 *
 * <p>Valeurs rendues : texte ({@code String}), nombre ({@link BigDecimal} : l'écriture la plus courte du double que
 * lit la référence, pour un décimal ; l'entier exact, pour un entier), date ({@code AAAA-MM-JJ}), date et heure (instant
 * UTC écrit comme la référence), heure ({@code HH:mm:ss}), booléen, code, clé canonique ou liste de clés.
 */
public final class Conversions {

    /** Formats de date admis (liste fermée). */
    public static final List<String> FORMATS_DE_DATE = List.of("YYYY-MM-DD", "DD/MM/YYYY", "DD-MM-YYYY", "DD.MM.YYYY", "MM/DD/YYYY");

    private static final Set<String> TEXTES = Set.of("text", "email", "phone", "url");
    private static final long MS_PAR_JOUR = 86_400_000L;
    private static final long JOUR_1900 = LocalDate.of(1899, 12, 30).toEpochDay();
    private static final long JOUR_1904 = LocalDate.of(1904, 1, 1).toEpochDay();
    private static final long JOUR_MAX = LocalDate.of(9999, 12, 31).toEpochDay();
    private static final double ENTIER_SUR_MAX = 9007199254740991d;
    private static final BigDecimal ENTIER_SUR = BigDecimal.valueOf(9007199254740991L);
    private static final Pattern HEURE = Pattern.compile("^(\\d{2}):(\\d{2})(?::(\\d{2}))?$");
    private static final Pattern DATE_ET_HEURE = Pattern.compile("^([^" + Blancs.CLASSE + "]+) ([^" + Blancs.CLASSE + "]+)$");
    private static final String HEURE_FAUSSE = "une heure HH:mm ou HH:mm:ss est attendue";

    private Conversions() {
    }

    /** Résultat d'une conversion : une valeur, ou une erreur (message). */
    public record Resultat(Object valeur, String erreur) {

        static Resultat de(Object valeur) {
            return new Resultat(valeur, null);
        }

        static Resultat refus(String erreur) {
            return new Resultat(null, erreur);
        }

        public boolean refuse() {
            return erreur != null;
        }
    }

    /** Texte d'une cellule : forme NFC, blancs de début et de fin retirés (ceux de {@code String.prototype.trim}). */
    public static String normaliserTexte(String texte) {
        return Blancs.sansBlancsAutour(Normalizer.normalize(texte, Normalizer.Form.NFC));
    }

    /**
     * Écriture d'un nombre sans exposant ni séparateur de milliers, au plus court (celle qui relit le même double) :
     * 1e21 → « 1000000000000000000000 », 1.5e-7 → « 0.00000015 », -0 → « 0 ».
     */
    public static String nombreEnTexte(double n) {
        if (n == 0) {
            return "0";
        }
        return new BigDecimal(Double.toString(n)).stripTrailingZeros().toPlainString();
    }

    /** {@code Number.isSafeInteger} de JavaScript. */
    static boolean entierSur(double n) {
        return Double.isFinite(n) && n == Math.rint(n) && Math.abs(n) <= ENTIER_SUR_MAX;
    }

    /** Décimal exact d'un double, par son écriture la plus courte (0.30000000000000004 reste tel). */
    static BigDecimal decimal(double n) {
        return n == 0 ? BigDecimal.ZERO : new BigDecimal(Double.toString(n));
    }

    private static String texte(Map<String, Object> colonne, String cle) {
        return colonne.get(cle) instanceof String s ? s : null;
    }

    /** Nombre lu d'un texte avec les séparateurs déclarés ; {@code null} s'il n'en est pas un. */
    private static BigDecimal nombreDuTexte(String texte, Map<String, Object> colonne, boolean entier) {
        String decimal = texte(colonne, "decimal") == null ? "." : texte(colonne, "decimal");
        String milliers = texte(colonne, "thousands");
        String motifMilliers = milliers != null ? "(?:\\d{1,3}(?:" + Pattern.quote(milliers) + "\\d{3})+|\\d+)" : "\\d+";
        String fraction = entier ? "" : "(?:" + Pattern.quote(decimal) + "(\\d+))?";
        Matcher m = Pattern.compile("^([+-]?)(" + motifMilliers + ")" + fraction + "$").matcher(texte);
        if (!m.matches()) {
            return null;
        }
        String chiffres = milliers != null ? m.group(2).replace(milliers, "") : m.group(2);
        String partie = !entier && m.group(3) != null ? "." + m.group(3) : "";
        if (entier) {
            // Number() de JavaScript, puis Number.isSafeInteger : un entier exact au-delà de 2^53 − 1 est refusé.
            BigDecimal n = new BigDecimal(m.group(1).equals("-") ? "-" + chiffres : chiffres);
            return n.abs().compareTo(ENTIER_SUR) > 0 ? null : n.signum() == 0 ? BigDecimal.ZERO : n;
        }
        double n = Double.parseDouble(m.group(1) + chiffres + partie);
        return Double.isFinite(n) ? decimal(n) : null;
    }

    /** Date AAAA-MM-JJ d'un texte au format déclaré, ou {@code null}. */
    static String dateDuTexte(String texte, String format) {
        String motif;
        int ia;
        int imo;
        int ij;
        switch (format) {
            case "YYYY-MM-DD" -> { motif = "^(\\d{4})-(\\d{2})-(\\d{2})$"; ia = 1; imo = 2; ij = 3; }
            case "DD/MM/YYYY" -> { motif = "^(\\d{2})/(\\d{2})/(\\d{4})$"; ia = 3; imo = 2; ij = 1; }
            case "DD-MM-YYYY" -> { motif = "^(\\d{2})-(\\d{2})-(\\d{4})$"; ia = 3; imo = 2; ij = 1; }
            case "DD.MM.YYYY" -> { motif = "^(\\d{2})\\.(\\d{2})\\.(\\d{4})$"; ia = 3; imo = 2; ij = 1; }
            case "MM/DD/YYYY" -> { motif = "^(\\d{2})/(\\d{2})/(\\d{4})$"; ia = 3; imo = 1; ij = 2; }
            default -> throw new IllegalArgumentException("format de date inconnu : " + format);
        }
        Matcher m = Pattern.compile(motif).matcher(texte);
        if (!m.matches()) {
            return null;
        }
        String iso = m.group(ia) + "-" + m.group(imo) + "-" + m.group(ij);
        return Cles.estDateDuCalendrier(iso) ? iso : null;
    }

    /** Heure « HH:mm » ou « HH:mm:ss » en secondes depuis minuit, ou -1. */
    private static int heureDuTexte(String texte) {
        Matcher m = HEURE.matcher(texte);
        if (!m.matches()) {
            return -1;
        }
        int h = Integer.parseInt(m.group(1));
        int mi = Integer.parseInt(m.group(2));
        int s = m.group(3) == null ? 0 : Integer.parseInt(m.group(3));
        if (h > 23 || mi > 59 || s > 59) {
            return -1;
        }
        return (h * 60 + mi) * 60 + s;
    }

    private static String deux(long n) {
        return n < 10 ? "0" + n : String.valueOf(n);
    }

    private static String heureEcrite(long secondes) {
        return deux(secondes / 3600) + ":" + deux(secondes / 60 % 60) + ":" + deux(secondes % 60);
    }

    /**
     * Numéro du jour (depuis le 1er janvier 1970) d'un numéro de série entier d'un tableur, ou {@code null}. Système
     * 1900 : le 1 est le 1er janvier 1900, et le 60 est le 29 février 1900, qui n'a pas existé (refusé, quand POI le
     * ramène au 1er mars) ; le 0 est refusé. Système 1904 : le 0 est le 1er janvier 1904.
     */
    public static Long jourDuNumeroDeSerie(double serie, boolean date1904) {
        if (!Double.isFinite(serie) || serie != Math.rint(serie) || Math.abs(serie) > 1e8) {
            return null;
        }
        long s = (long) serie;
        Long jour;
        if (date1904) {
            jour = s >= 0 ? JOUR_1904 + s : null;
        } else if (s >= 1 && s <= 59) {
            jour = JOUR_1900 + s + 1;
        } else if (s >= 61) {
            jour = JOUR_1900 + s;
        } else {
            jour = null;
        }
        return jour != null && jour <= JOUR_MAX ? jour : null;
    }

    private static String jourEnIso(long jour) {
        return Temps.ecrireDate(LocalDate.ofEpochDay(jour));
    }

    /** Instant ISO (UTC) d'une heure locale donnée en millisecondes depuis le 1er janvier 1970, lue dans le fuseau. */
    private static String instantLocal(long jour, long ms, ZoneId fuseau) {
        var local = LocalDate.ofEpochDay(jour).atStartOfDay().plusNanos(ms * 1_000_000L);
        // Heure qui n'existe pas : avancée de la durée du saut ; heure qui existe deux fois : le premier décalage
        // (instantLocal de src/operateurs.js fait de même).
        return Temps.iso(local.atZone(fuseau).toInstant());
    }

    /** Valeur convertie d'une cellule pour une colonne ; {@code cellule} nulle : la cellule est vide. */
    public static Resultat convertir(Cellule cellule, Map<String, Object> colonne, ZoneId fuseau, boolean date1904) {
        if (cellule == null) {
            return Resultat.de(null);
        }
        if (cellule.sorte() == Cellule.Sorte.ERREUR) {
            return Resultat.refus("la cellule est en erreur (" + cellule.valeur() + ")");
        }
        String type = texte(colonne, "type");
        if (cellule.sorte() == Cellule.Sorte.TEXTE) {
            String t = normaliserTexte((String) cellule.valeur());
            // Caractère nul (U+0000, « _x0000_ » d'un classeur) : PostgreSQL le refuse dans un texte ; refusé comme
            // la référence, sans citer le texte (docs/execution.md, « Reprise de données »).
            if (t.indexOf('\u0000') >= 0) {
                return Resultat.refus("le texte contient le caractère nul (U+0000), qu'une base de données ne peut pas ranger");
            }
            return t.isEmpty() ? Resultat.de(null) : depuisTexte(t, colonne, fuseau);
        }
        if (cellule.sorte() == Cellule.Sorte.BOOLEEN) {
            return "boolean".equals(type) ? Resultat.de(cellule.valeur()) : Resultat.refus("une valeur vrai ou faux ne convient pas à " + quoi(type));
        }
        double n = (Double) cellule.valeur();
        if (TEXTES.contains(type)) {
            return Resultat.de(nombreEnTexte(n));
        }
        switch (type) {
            case "integer":
                return entierSur(n) ? Resultat.de(decimal(n)) : Resultat.refus("un nombre entier est attendu");
            case "decimal", "amount":
                return Resultat.de(decimal(n));
            case "date": {
                Long jour = jourDuNumeroDeSerie(n, date1904);
                return jour == null ? Resultat.refus("une date sans heure est attendue (numéro de série entier d'une date existante)")
                        : Resultat.de(jourEnIso(jour));
            }
            case "datetime": {
                double entier = Math.floor(n);
                Long jour = jourDuNumeroDeSerie(entier, date1904);
                long ms = Math.round((n - entier) * MS_PAR_JOUR);
                if (ms == MS_PAR_JOUR) {
                    ms = 0;
                    jour = jourDuNumeroDeSerie(entier + 1, date1904);
                }
                if (jour == null) {
                    return Resultat.refus("une date et une heure sont attendues (numéro de série d'une date existante)");
                }
                return Resultat.de(instantLocal(jour, ms, fuseau));
            }
            case "time": {
                if (n < 0 || n >= 1) {
                    return Resultat.refus("une heure est attendue (fraction de jour, sans date)");
                }
                long s = Math.round(n * 86400);
                return s >= 86400 ? Resultat.refus(HEURE_FAUSSE) : Resultat.de(heureEcrite(s));
            }
            case "boolean":
                return Resultat.refus("vrai ou faux est attendu, pas un nombre");
            default:
                break;
        }
        if (("relation".equals(type) || "relations".equals(type)) && "date".equals(texte(colonne, "key"))) {
            // Clé date : le numéro de série d'une date du tableur, comme pour un membre date.
            Long jour = jourDuNumeroDeSerie(n, date1904);
            if (jour == null) {
                return Resultat.refus("une clé date est attendue (numéro de série entier d'une date existante)");
            }
            String canonique = Cles.canonique(TypeAttribut.DATE, jourEnIso(jour));
            return "relation".equals(type) ? Resultat.de(canonique) : Resultat.de(List.of(canonique));
        }
        // Énumération, état, relation : le nombre écrit en texte.
        return depuisTexte(nombreEnTexte(n), colonne, fuseau);
    }

    private static String quoi(String type) {
        return switch (type == null ? "" : type) {
            case "text" -> "un texte";
            case "email" -> "un courriel";
            case "phone" -> "un téléphone";
            case "url" -> "une adresse";
            default -> "ce membre";
        };
    }

    private static List<String> textesNormalises(Object valeur, String defaut) {
        List<String> textes = new ArrayList<>();
        if (valeur instanceof List<?> liste) {
            liste.forEach(x -> textes.add(normaliserTexte(String.valueOf(x))));
        } else {
            textes.add(defaut);
        }
        return textes;
    }

    private static String citer(List<String> textes) {
        return String.join(" ou ", textes.stream().map(x -> "« " + x + " »").toList());
    }

    /** Conversion d'un texte non vide (déjà normalisé). */
    private static Resultat depuisTexte(String t, Map<String, Object> colonne, ZoneId fuseau) {
        String type = texte(colonne, "type");
        if (TEXTES.contains(type)) {
            return Resultat.de(t);
        }
        switch (type) {
            case "integer": {
                BigDecimal n = nombreDuTexte(t, colonne, true);
                return n != null ? Resultat.de(n) : Resultat.refus("un nombre entier est attendu, pas « " + t + " »");
            }
            case "decimal", "amount": {
                BigDecimal n = nombreDuTexte(t, colonne, false);
                String sep = texte(colonne, "decimal") == null ? "." : texte(colonne, "decimal");
                String milliers = texte(colonne, "thousands");
                return n != null ? Resultat.de(n) : Resultat.refus("un nombre est attendu (séparateur décimal « " + sep + " »"
                        + (milliers != null ? ", milliers « " + milliers + " »" : "") + "), pas « " + t + " »");
            }
            case "date": {
                String format = texte(colonne, "dateFormat") == null ? "YYYY-MM-DD" : texte(colonne, "dateFormat");
                String d = dateDuTexte(t, format);
                return d != null ? Resultat.de(d) : Resultat.refus("une date au format " + format + " est attendue, pas « " + t + " »");
            }
            case "datetime": {
                String format = texte(colonne, "dateFormat") == null ? "YYYY-MM-DD" : texte(colonne, "dateFormat");
                Matcher m = DATE_ET_HEURE.matcher(t);
                String d = m.matches() ? dateDuTexte(m.group(1), format) : null;
                int h = m.matches() ? heureDuTexte(m.group(2)) : -1;
                if (d == null || h < 0) {
                    return Resultat.refus("une date et une heure au format « " + format + " HH:mm » ou « " + format + " HH:mm:ss » sont attendues, pas « " + t + " »");
                }
                return Resultat.de(instantLocal(LocalDate.parse(d).toEpochDay(), h * 1000L, fuseau));
            }
            case "time": {
                int h = heureDuTexte(t);
                return h < 0 ? Resultat.refus(HEURE_FAUSSE + ", pas « " + t + " »") : Resultat.de(heureEcrite(h));
            }
            case "boolean": {
                List<String> vrais = textesNormalises(colonne.get("true"), "true");
                List<String> faux = textesNormalises(colonne.get("false"), "false");
                if (vrais.contains(t)) {
                    return Resultat.de(true);
                }
                if (faux.contains(t)) {
                    return Resultat.de(false);
                }
                return Resultat.refus("« " + t + " » n'est ni " + citer(vrais) + " (vrai) ni " + citer(faux) + " (faux)");
            }
            case "enum", "state": {
                // Table déclarée : elle seule fait foi. Sans table : le code, ou le libellé exact d'une valeur.
                if (colonne.get("values") instanceof Map<?, ?> table) {
                    for (Map.Entry<?, ?> e : table.entrySet()) {
                        if (normaliserTexte(String.valueOf(e.getKey())).equals(t)) {
                            return Resultat.de(e.getValue());
                        }
                    }
                    return Resultat.refus("« " + t + " » n'est pas dans la table des valeurs de la colonne");
                }
                List<Map<?, ?>> valeurs = new ArrayList<>();
                if (colonne.get("enum") instanceof List<?> liste) {
                    liste.forEach(v -> {
                        if (v instanceof Map<?, ?> valeur) {
                            valeurs.add(valeur);
                        }
                    });
                }
                for (Map<?, ?> v : valeurs) {
                    if (t.equals(v.get("code"))) {
                        return Resultat.de(v.get("code"));
                    }
                }
                List<Map<?, ?>> parLibelle = valeurs.stream()
                        .filter(v -> v.get("label") instanceof String l && normaliserTexte(l).equals(t)).toList();
                if (parLibelle.size() == 1) {
                    return Resultat.de(parLibelle.get(0).get("code"));
                }
                return Resultat.refus(parLibelle.size() > 1 ? "le libellé « " + t + " » désigne plusieurs valeurs : écrivez le code"
                        : "« " + t + " » n'est ni un code ni le libellé d'une valeur admise");
            }
            case "relation":
                return cle(t, colonne);
            case "relations": {
                String split = texte(colonne, "split");
                List<String> morceaux = new ArrayList<>();
                if (split != null) {
                    for (String morceau : t.split(Pattern.quote(split), -1)) {
                        String x = normaliserTexte(morceau);
                        if (!x.isEmpty()) {
                            morceaux.add(x);
                        }
                    }
                } else {
                    morceaux.add(t);
                }
                List<String> cles = new ArrayList<>();
                for (String morceau : morceaux) {
                    Resultat c = cle(morceau, colonne);
                    if (c.refuse()) {
                        return c;
                    }
                    if (!cles.contains((String) c.valeur())) {
                        cles.add((String) c.valeur());
                    }
                }
                return Resultat.de(cles.isEmpty() ? null : List.copyOf(cles));
            }
            default:
                throw new IllegalArgumentException("type de colonne inconnu : " + type);
        }
    }

    /** Clé métier canonique d'une cible ({@link Cles}) lue d'un texte, selon le type de la clé. */
    private static Resultat cle(String t, Map<String, Object> colonne) {
        String typeCle = texte(colonne, "key") == null ? "text" : texte(colonne, "key");
        String format = texte(colonne, "dateFormat") == null ? "YYYY-MM-DD" : texte(colonne, "dateFormat");
        String canonique;
        switch (typeCle) {
            case "integer" -> {
                BigDecimal n = nombreDuTexte(t, colonne, true);
                canonique = n == null ? null : Cles.canonique(TypeAttribut.INTEGER, n);
            }
            case "date" -> {
                String d = dateDuTexte(t, format);
                canonique = d == null ? null : Cles.canonique(TypeAttribut.DATE, d);
            }
            default -> canonique = Cles.canonique(TypeAttribut.TEXT, t);
        }
        if (canonique != null) {
            return Resultat.de(canonique);
        }
        String nature = "integer".equals(typeCle) ? "une clé entière" : "une clé date au format " + format;
        return Resultat.refus("« " + t + " » n'est pas " + nature);
    }
}
