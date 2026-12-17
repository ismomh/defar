package defar.socle.moteur;

import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import defar.socle.expressions.Temps;

/**
 * Référence séquentielle (docs/execution.md, « Références séquentielles » ; docs/conception-documents.md, section 5) :
 * format fermé d'un attribut à propriété {@code sequence}, rendu d'un numéro, période d'une attribution et relecture
 * d'un numéro existant. Portage de {@code src/numerotation.js}, sans état ; rejoué sur
 * {@code tests/vecteurs/numerotation.json} ({@code VecteursNumerotationTest}).
 *
 * <p>Format : du texte littéral, {@code {year}} (quatre chiffres), {@code {month}} (deux chiffres), {@code {n}} ou
 * {@code {n:k}} (compteur complété par des zéros jusqu'à k chiffres, sans troncature), {@code {n}} une fois exactement.
 * Période : « 2027 » (annuelle), « 2027-03 » (mensuelle) ou vide (unique). Une valeur suit le format quand elle se
 * relit et que son rendu redonne exactement la valeur ; une autre valeur n'avance aucun compteur.
 */
public final class Numerotation {

    /** Largeur maximale du remplissage ({@code {n:k}}, k de 1 à 12). */
    public static final int LARGEUR_MAXIMALE = 12;

    /**
     * Plus grand rang relu ou rendu : 2^53 - 1, la borne du moteur de référence ({@code Number.MAX_SAFE_INTEGER}). Un
     * numéro dont le rang la dépasse ne suit pas le format : il n'avance aucun compteur, dans les deux moteurs.
     */
    public static final long RANG_MAXIMAL = 9_007_199_254_740_991L;

    private static final Pattern JETON = Pattern.compile("\\{(year|month|n)(?::([0-9]+))?\\}");

    /** Segment d'un format : texte littéral ({@code jeton} nul) ou jeton {@code year}, {@code month}, {@code n}. */
    public record Segment(String texte, String jeton, int largeur) {
    }

    /**
     * Analyse d'un format : segments et sorte de période ({@code annuelle}, {@code mensuelle}, {@code unique}), ou le
     * problème (message en français) d'un format invalide.
     */
    public record Format(List<Segment> segments, String periode, String probleme) {

        public boolean valide() {
            return probleme == null;
        }
    }

    /** Période et rang relus d'un numéro. */
    public record Lu(String periode, long n) {
    }

    private Numerotation() {
    }

    private static Format refus(String probleme) {
        return new Format(null, null, probleme);
    }

    /** Analyse d'un format (même problème, même message que le moteur de référence). */
    public static Format analyser(String format) {
        if (format == null || format.isEmpty()) {
            return refus("le format est un texte non vide");
        }
        List<Segment> segments = new ArrayList<>();
        int reste = 0;
        int annees = 0;
        int mois = 0;
        int compteurs = 0;
        Matcher m = JETON.matcher(format);
        while (m.find()) {
            if (m.start() > reste) {
                segments.add(new Segment(format.substring(reste, m.start()), null, 0));
            }
            String jeton = m.group(1);
            String largeur = m.group(2);
            if (largeur != null && !jeton.equals("n")) {
                return refus("{" + jeton + "} ne prend pas de largeur");
            }
            int k = 1;
            if (largeur != null) {
                // Sans zéro de tête ({n:05} est refusé, comme par le motif du schéma et par le moteur de référence).
                k = largeur.startsWith("0") ? 0 : largeur.length() > 3 ? Integer.MAX_VALUE : Integer.parseInt(largeur);
            }
            if (jeton.equals("n") && (k < 1 || k > LARGEUR_MAXIMALE)) {
                return refus("la largeur du compteur ({n:" + largeur + "}) va de 1 à " + LARGEUR_MAXIMALE);
            }
            switch (jeton) {
                case "year" -> annees++;
                case "month" -> mois++;
                default -> compteurs++;
            }
            segments.add(new Segment(null, jeton, jeton.equals("n") ? k : jeton.equals("year") ? 4 : 2));
            reste = m.end();
        }
        if (reste < format.length()) {
            segments.add(new Segment(format.substring(reste), null, 0));
        }
        StringBuilder litteral = new StringBuilder();
        segments.stream().filter(s -> s.jeton() == null).forEach(s -> litteral.append(s.texte()));
        if (litteral.indexOf("{") >= 0 || litteral.indexOf("}") >= 0) {
            return refus("seuls {year}, {month}, {n} et {n:k} s'écrivent entre accolades");
        }
        if (compteurs != 1) {
            return refus(compteurs > 0 ? "le compteur {n} figure plusieurs fois" : "le compteur {n} (ou {n:k}) manque");
        }
        if (annees > 1 || mois > 1) {
            return refus("{" + (annees > 1 ? "year" : "month") + "} figure plusieurs fois");
        }
        if (mois > 0 && annees == 0) {
            return refus("{month} demande {year} : sans l'année, un mois ne désigne pas une période");
        }
        return new Format(List.copyOf(segments), mois > 0 ? "mensuelle" : annees > 0 ? "annuelle" : "unique", null);
    }

    private static Format lu(String format) {
        Format f = analyser(format);
        if (!f.valide()) {
            throw new IllegalArgumentException("format de référence séquentielle invalide (" + format + ") : " + f.probleme());
        }
        return f;
    }

    /** Période d'une attribution faite à cet instant dans ce fuseau : « 2027 », « 2027-03 » ou vide. */
    public static String periodeDe(String format, Instant instant, ZoneId fuseau) {
        String periode = lu(format).periode();
        if (periode.equals("unique")) {
            return "";
        }
        String date = Temps.dateDansFuseau(instant, fuseau);
        return periode.equals("mensuelle") ? date.substring(0, 7) : date.substring(0, 4);
    }

    /** Numéro rendu pour une période et un rang n ≥ 1. */
    public static String rendre(String format, String periode, long n) {
        Format f = lu(format);
        if (n < 1 || n > RANG_MAXIMAL) {
            throw new IllegalArgumentException("rang de référence séquentielle invalide : " + n);
        }
        String[] parties = periode.split("-", -1);
        String annee = parties.length > 0 ? parties[0] : "";
        String mois = parties.length > 1 ? parties[1] : "";
        StringBuilder numero = new StringBuilder();
        for (Segment s : f.segments()) {
            if (s.jeton() == null) {
                numero.append(s.texte());
            } else if (s.jeton().equals("year")) {
                numero.append(annee);
            } else if (s.jeton().equals("month")) {
                numero.append(mois);
            } else {
                String chiffres = Long.toString(n);
                numero.append("0".repeat(Math.max(0, s.largeur() - chiffres.length()))).append(chiffres);
            }
        }
        return numero.toString();
    }

    /**
     * Relecture d'un numéro : sa période et son rang s'il suit exactement le format (son rendu le redonne), sinon
     * {@code null}. Les chiffres sont ceux de l'ASCII.
     */
    public static Lu relire(String format, Object valeur) {
        if (!(valeur instanceof String texte)) {
            return null;
        }
        Format f = analyser(format);
        if (!f.valide()) {
            return null;
        }
        StringBuilder motif = new StringBuilder("^");
        for (Segment s : f.segments()) {
            if (s.jeton() == null) {
                motif.append(Pattern.quote(s.texte()));
            } else if (s.jeton().equals("year")) {
                motif.append("([0-9]{4})");
            } else if (s.jeton().equals("month")) {
                motif.append("([0-9]{2})");
            } else {
                motif.append("([0-9]+)");
            }
        }
        Matcher m = Pattern.compile(motif.append("$").toString()).matcher(texte);
        if (!m.matches()) {
            return null;
        }
        String annee = null;
        String mois = null;
        Long n = null;
        int i = 1;
        for (Segment s : f.segments()) {
            if (s.jeton() == null) {
                continue;
            }
            String morceau = m.group(i++);
            switch (s.jeton()) {
                case "year" -> annee = morceau;
                case "month" -> mois = morceau;
                default -> n = morceau.length() > 18 ? null : Long.parseLong(morceau);
            }
        }
        if (n == null || n < 1 || n > RANG_MAXIMAL) {
            return null;
        }
        if (mois != null && (Integer.parseInt(mois) < 1 || Integer.parseInt(mois) > 12)) {
            return null;
        }
        String periode = annee == null ? "" : mois == null ? annee : annee + "-" + mois;
        return rendre(format, periode, n).equals(texte) ? new Lu(periode, n) : null;
    }

    /** Attribut d'un compteur, colonne {@code attribut} de {@code defar_compteur} : « module:Entité.attribut ». */
    public static String attribut(String entite, String nom) {
        return entite + "." + nom;
    }
}
