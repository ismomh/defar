package defar.socle.expressions;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import defar.socle.json.Json;

/**
 * Lecture et écriture des valeurs temporelles des expressions (docs/expressions.md, « Valeurs ») : une
 * date est une chaîne {@code AAAA-MM-JJ}, un instant une chaîne ISO 8601, une heure une chaîne
 * {@code HH:MM[:SS]}. Une date-heure écrite sans décalage (« 2027-01-11T09:00 ») est lue dans le fuseau
 * de l'application ; autour d'un changement d'heure, la règle est celle de {@code java.time} (une heure
 * qui existe deux fois désigne son premier passage, une heure qui n'existe pas est décalée du saut).
 */
public final class Temps {

    private static final Pattern DATE = Pattern.compile("(\\d{4})-(\\d{2})-(\\d{2})");
    private static final Pattern INSTANT = Pattern.compile(
            "(\\d{4})-(\\d{2})-(\\d{2})T(\\d{2}):(\\d{2})(?::(\\d{2})(?:\\.(\\d{1,9}))?)?(Z|[+-]\\d{2}:?\\d{2})?");
    private static final Pattern HEURE = Pattern.compile("(\\d{2}):(\\d{2})(?::(\\d{2})(?:\\.(\\d{1,9}))?)?");
    private static final Pattern DUREE = Pattern.compile("^P(?!$)(?:(\\d+)Y)?(?:(\\d+)M)?(?:(\\d+)W)?(?:(\\d+)D)?(?:T(?=\\d)(?:(\\d+)H)?(?:(\\d+)M)?(?:(\\d+)S)?)?$");
    private static final long[] MILLISECONDES = {365L * 86_400_000, 30L * 86_400_000, 7L * 86_400_000, 86_400_000, 3_600_000, 60_000, 1_000};

    private static final DateTimeFormatter ECRITURE_INSTANT =
            DateTimeFormatter.ofPattern("uuuu-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC);
    private static final DateTimeFormatter ECRITURE_DATE = DateTimeFormatter.ofPattern("uuuu-MM-dd");

    private Temps() {
    }

    /** Fuseau d'un nom IANA ; l'erreur d'un nom inconnu porte le message de l'évaluateur de référence. */
    public static ZoneId fuseau(String nom) {
        try {
            return ZoneId.of(nom);
        } catch (DateTimeException | NullPointerException e) {
            throw new IllegalArgumentException("fuseau horaire inconnu : " + (nom == null ? "null" : Json.citer(nom))
                    + " (nom IANA attendu, ex. « Africa/Dakar »)", e);
        }
    }

    /** Date d'une chaîne « AAAA-MM-JJ » ; {@code null} si ce n'en est pas une, ou si elle n'existe pas. */
    public static LocalDate lireDate(Object valeur) {
        Matcher m = valeur instanceof String texte ? DATE.matcher(texte) : null;
        return m != null && m.matches() ? date(m) : null;
    }

    /**
     * Instant d'une chaîne ISO 8601 (« 2027-01-11T09:00:00Z », « 2027-01-11T10:00:00+01:00 ») ;
     * {@code null} si ce n'en est pas un. Sans décalage, l'heure est lue dans le fuseau donné.
     */
    public static Instant lireInstant(Object valeur, ZoneId fuseau) {
        Matcher m = valeur instanceof String texte ? INSTANT.matcher(texte) : null;
        if (m == null || !m.matches()) {
            return null;
        }
        LocalDate jour = date(m);
        LocalTime heure = heure(m.group(4), m.group(5), m.group(6), m.group(7));
        if (jour == null || heure == null) {
            return null;
        }
        LocalDateTime local = LocalDateTime.of(jour, heure);
        String decalage = m.group(8);
        if (decalage == null) {
            return local.atZone(fuseau).toInstant();
        }
        if (decalage.equals("Z")) {
            return local.toInstant(ZoneOffset.UTC);
        }
        // Calcul à la main : ZoneOffset refuse les décalages de plus de 18 heures, que le format admet.
        int heures = Integer.parseInt(decalage.substring(1, 3));
        int minutes = Integer.parseInt(decalage.substring(decalage.length() - 2));
        if (heures > 23 || minutes > 59) {
            return null;
        }
        long secondes = heures * 3600L + minutes * 60L;
        return local.toInstant(ZoneOffset.UTC).plusSeconds(decalage.charAt(0) == '-' ? secondes : -secondes);
    }

    /** Heure d'une chaîne « HH:MM » ou « HH:MM:SS » ; {@code null} si ce n'en est pas une. */
    public static LocalTime lireHeure(Object valeur) {
        Matcher m = valeur instanceof String texte ? HEURE.matcher(texte) : null;
        return m != null && m.matches() ? heure(m.group(1), m.group(2), m.group(3), m.group(4)) : null;
    }

    /** Date « AAAA-MM-JJ » d'un instant dans un fuseau. */
    public static String dateDansFuseau(Instant instant, ZoneId fuseau) {
        return ecrireDate(instant.atZone(fuseau).toLocalDate());
    }

    /**
     * Durée ISO 8601 (P2D, PT4H, P1W…) en millisecondes ; {@code null} si ce n'en est pas une. Les durées
     * sont fixes : un jour vaut 24 heures, une semaine 7 jours, un mois 30 jours, une année 365 jours
     * ({@code dureeEnMs} de {@code src/execution/commun.js}).
     */
    public static Long dureeEnMs(Object duree) {
        Matcher m = duree instanceof String texte ? DUREE.matcher(texte) : null;
        if (m == null || !m.matches()) {
            return null;
        }
        long total = 0;
        for (int i = 0; i < MILLISECONDES.length; i++) {
            total += m.group(i + 1) == null ? 0 : Long.parseLong(m.group(i + 1)) * MILLISECONDES[i];
        }
        return total;
    }

    /** Écriture « AAAA-MM-JJ » d'une date. */
    public static String ecrireDate(LocalDate date) {
        return ECRITURE_DATE.format(date);
    }

    /** Écriture d'un instant en UTC, à la milliseconde : « 2027-01-11T09:00:00.000Z ». */
    public static String ecrireInstant(Instant instant) {
        return ECRITURE_INSTANT.format(instant);
    }

    /** Écriture d'un instant en UTC, à la milliseconde et sans millisecondes inutiles : « 2027-01-11T09:00:00Z ». */
    public static String iso(Instant instant) {
        return ecrireInstant(instant).replace(".000Z", "Z");
    }

    private static LocalDate date(Matcher m) {
        try {
            return LocalDate.of(Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2)), Integer.parseInt(m.group(3)));
        } catch (DateTimeException e) {
            return null; // 2027-02-30, 2027-13-01
        }
    }

    private static LocalTime heure(String heures, String minutes, String secondes, String fraction) {
        int h = Integer.parseInt(heures);
        int m = Integer.parseInt(minutes);
        int s = secondes == null ? 0 : Integer.parseInt(secondes);
        if (h > 23 || m > 59 || s > 59) {
            return null;
        }
        int nanos = fraction == null ? 0 : Integer.parseInt((fraction + "000000000").substring(0, 9));
        return LocalTime.of(h, m, s, nanos);
    }
}
