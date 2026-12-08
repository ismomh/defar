package defar.socle.primitives;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Échéances d'une périodicité de minuteur (docs/execution.md, « Minuteurs » ; port de
 * {@code src/execution/minuteurs.js}, figé par {@code tests/vecteurs/minuteurs.json}) : daily, weekly et
 * monthly à l'heure locale du fuseau de l'application (une heure qui n'existe pas est décalée de la durée du
 * saut, une heure qui existe deux fois compte à sa première occurrence : c'est la résolution de
 * {@link ZonedDateTime#of}) ; interval en multiples de l'intervalle depuis le 1er janvier 1970 à 00:00 UTC.
 */
public final class Echeances {

    private static final Pattern INTERVALLE = Pattern.compile("PT(\\d+)([MH])");

    private Echeances() {
    }

    /** Durée d'un intervalle admis (PT5M … PT12H) en millisecondes, ou {@code null}. */
    public static Long dureeDIntervalle(Object every) {
        Matcher m = every instanceof String texte ? INTERVALLE.matcher(texte) : null;
        if (m == null || !m.matches()) {
            return null;
        }
        return Long.parseLong(m.group(1)) * (m.group(2).equals("H") ? 60 : 1) * 60_000L;
    }

    /** Dernière échéance inférieure ou égale à l'instant. */
    public static Instant derniere(Map<String, Object> schedule, Instant instant, ZoneId fuseau) {
        if ("interval".equals(schedule.get("frequency"))) {
            long p = intervalle(schedule);
            return Instant.ofEpochMilli(Math.floorDiv(instant.toEpochMilli(), p) * p);
        }
        Instant meilleure = null;
        for (Instant t : occurrencesAutour(schedule, instant, fuseau)) {
            if (!t.isAfter(instant) && (meilleure == null || t.isAfter(meilleure))) {
                meilleure = t;
            }
        }
        return meilleure;
    }

    /** Première échéance strictement postérieure à l'instant. */
    public static Instant prochaine(Map<String, Object> schedule, Instant instant, ZoneId fuseau) {
        if ("interval".equals(schedule.get("frequency"))) {
            long p = intervalle(schedule);
            return Instant.ofEpochMilli((Math.floorDiv(instant.toEpochMilli(), p) + 1) * p);
        }
        Instant meilleure = null;
        for (Instant t : occurrencesAutour(schedule, instant, fuseau)) {
            if (t.isAfter(instant) && (meilleure == null || t.isBefore(meilleure))) {
                meilleure = t;
            }
        }
        return meilleure;
    }

    private static long intervalle(Map<String, Object> schedule) {
        Long p = dureeDIntervalle(schedule.get("every"));
        if (p == null || p <= 0) {
            throw new IllegalArgumentException("intervalle inconnu : " + schedule.get("every"));
        }
        return p;
    }

    private static int entier(Object valeur) {
        return ((Number) valeur).intValue();
    }

    /** Occurrences des jours (ou des mois) voisins de la date locale de l'instant, assez pour encadrer l'instant. */
    private static List<Instant> occurrencesAutour(Map<String, Object> schedule, Instant instant, ZoneId fuseau) {
        LocalDate jour = instant.atZone(fuseau).toLocalDate();
        LocalTime heure = LocalTime.parse((String) schedule.get("at"));
        Object frequence = schedule.get("frequency");
        List<Instant> liste = new ArrayList<>();
        if ("daily".equals(frequence)) {
            for (int n = -2; n <= 2; n++) {
                liste.add(ZonedDateTime.of(jour.plusDays(n), heure, fuseau).toInstant());
            }
        } else if ("weekly".equals(frequence)) {
            DayOfWeek voulu = DayOfWeek.of(entier(schedule.get("day")));
            for (int n = -8; n <= 8; n++) {
                LocalDate d = jour.plusDays(n);
                if (d.getDayOfWeek() == voulu) {
                    liste.add(ZonedDateTime.of(d, heure, fuseau).toInstant());
                }
            }
        } else if ("monthly".equals(frequence)) {
            int voulu = entier(schedule.get("day"));
            YearMonth mois = YearMonth.from(jour);
            for (int k = -2; k <= 2; k++) {
                YearMonth m = mois.plusMonths(k);
                LocalDate d = voulu == -1 ? m.atEndOfMonth() : m.atDay(voulu);
                liste.add(ZonedDateTime.of(d, heure, fuseau).toInstant());
            }
        } else {
            throw new IllegalArgumentException("périodicité inconnue : " + frequence);
        }
        return liste;
    }

    /**
     * État d'un minuteur : empreinte de la définition qui l'a produit, dernière échéance traitée, nombre
     * d'exécutions.
     */
    public record Etat(String empreinte, Instant derniere, int executions) {
    }

    /** Résultat d'un passage : nouvel état, et faut-il exécuter le minuteur. */
    public record Passage(Etat etat, boolean executer) {
    }

    /** Initialisation : la dernière échéance passée, sans exécution. */
    public static Etat initial(String empreinte, Map<String, Object> schedule, Instant instant, ZoneId fuseau) {
        return new Etat(empreinte, derniere(schedule, instant, fuseau), 0);
    }

    /**
     * Passage à l'instant : pas d'état → initialisation sans exécution ; empreinte changée → dernière
     * échéance := échéance due, sans exécution ; échéance due déjà traitée → rien ; sinon une exécution, qui
     * fusionne les échéances manquées.
     */
    public static Passage apresPassage(Etat etat, String empreinte, Map<String, Object> schedule, Instant instant, ZoneId fuseau) {
        if (etat == null) {
            return new Passage(initial(empreinte, schedule, instant, fuseau), false);
        }
        Instant due = derniere(schedule, instant, fuseau);
        if (!etat.empreinte().equals(empreinte)) {
            return new Passage(new Etat(empreinte, due, etat.executions()), false);
        }
        if (!due.isAfter(etat.derniere())) {
            return new Passage(etat, false);
        }
        return new Passage(new Etat(empreinte, due, etat.executions() + 1), true);
    }

    /** Horloge d'essai ramenée avant la dernière échéance traitée : celle-ci recule, sans exécution. */
    public static Etat recale(Etat etat, Map<String, Object> schedule, Instant instant, ZoneId fuseau) {
        Instant due = derniere(schedule, instant, fuseau);
        return etat.derniere().isAfter(due) ? new Etat(etat.empreinte(), due, etat.executions()) : etat;
    }
}
