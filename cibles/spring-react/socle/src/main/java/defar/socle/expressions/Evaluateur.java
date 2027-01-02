package defar.socle.expressions;

import java.math.BigDecimal;
import java.math.MathContext;
import java.text.Normalizer;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.BiFunction;
import java.util.function.BiPredicate;
import java.util.function.Function;
import java.util.function.IntPredicate;
import java.util.function.Predicate;
import java.util.regex.Pattern;

import defar.socle.json.Json;
import defar.socle.json.Nombres;

/**
 * Évaluateur des expressions : portage de l'évaluateur de référence ({@code src/evaluation.js}). Le
 * sens de chaque opérateur est fixé par docs/expressions.md : JSON Logic limité à une bibliothèque
 * fermée d'opérateurs, sans conversion implicite (égalité sans conversion, comparaisons fausses sur une
 * valeur vide ou entre natures différentes, arithmétique vide sur une valeur vide, vérité de JSON
 * Logic, sous-chaîne sans tenir compte de la casse). Les nombres sont des décimaux exacts.
 *
 * <p>Les vecteurs de {@code tests/vecteurs/} lient cet évaluateur à celui de référence et à la
 * traduction des filtres en requêtes.
 */
public final class Evaluateur {

    static final String MESSAGE_REGLE = "« rule » attend le nom d'une règle et, éventuellement, un objet de paramètres";
    static final String MESSAGE_PARAMETRE = "« setting » attend le nom d'un paramètre applicatif, écrit en clair (« seuilValidationDrh » ou « conges:seuilValidationDrh »)";

    /** Précision d'un quotient qui ne tombe pas juste (celle de decimal128). */
    private static final MathContext PRECISION_DU_QUOTIENT = MathContext.DECIMAL128;
    private static final BigDecimal NANOS_PAR_HEURE = BigDecimal.valueOf(Duration.ofHours(1).toNanos());
    private static final int SANS_LIMITE = Integer.MAX_VALUE;

    private static final Map<String, Definition> OPERATEURS = operateurs();

    private Evaluateur() {
    }

    /**
     * Opérateur standard : arité et calcul. Un opérateur « paresseux » reçoit l'appel et évalue lui-même
     * ses arguments (var, if, and, or, opérateurs de liste) ; les autres reçoivent les valeurs de leurs
     * arguments, puis l'appel.
     */
    private record Definition(int min, int max, Function<Appel, Object> paresseux, BiFunction<List<Object>, Appel, Object> calcul) {

        static Definition paresseux(int min, int max, Function<Appel, Object> paresseux) {
            return new Definition(min, max, paresseux, null);
        }

        static Definition calcul(int min, int max, BiFunction<List<Object>, Appel, Object> calcul) {
            return new Definition(min, max, null, calcul);
        }

        String arite() {
            if (min == max) {
                return String.valueOf(min);
            }
            if (max == SANS_LIMITE) {
                return "au moins " + min;
            }
            return max == min + 1 ? min + " ou " + max : min + " à " + max;
        }
    }

    /** Un appel d'opérateur : ses arguments bruts, les données que lit « var », le contexte et son chemin. */
    private static final class Appel {
        final String op;
        final Object brut;
        final Object donnees;
        final Contexte env;
        final List<Object> chemin;
        final List<?> args;

        Appel(String op, Object brut, Object donnees, Contexte env, List<Object> chemin) {
            this.op = op;
            this.brut = brut;
            this.donnees = donnees;
            this.env = env;
            this.chemin = chemin;
            // Comme JSON Logic : { "!": x } vaut { "!": [x] } ; un opérateur de la plateforme s'écrit aussi { "today": null }.
            this.args = brut == null && Operateurs.PLATEFORME.containsKey(op) ? List.of() : Operateurs.arguments(brut);
        }

        int n() {
            return args.size();
        }

        List<Object> cheminArg(int i) {
            List<Object> suite = Operateurs.suite(chemin, op);
            return brut instanceof List ? Operateurs.suite(suite, i) : suite;
        }

        /** Valeur du i-ième argument, évalué sur les données de l'appel. */
        Object arg(int i) {
            return arg(i, donnees);
        }

        /** Valeur du i-ième argument, évalué sur les données qu'on lui donne. */
        Object arg(int i, Object autresDonnees) {
            return valeur(args.get(i), autresDonnees, env, cheminArg(i));
        }

        List<Object> valeurs() {
            List<Object> valeurs = new ArrayList<>(n());
            for (int i = 0; i < n(); i++) {
                valeurs.add(arg(i));
            }
            return valeurs;
        }

        ErreurEvaluation erreur(String code, String message) {
            return new ErreurEvaluation(message, code, chemin, null);
        }
    }

    // ---------------------------------------------------------------- variables

    /**
     * Valeur d'une variable : un paramètre de la règle s'il en existe un de ce nom, sinon un attribut ou
     * une relation des données courantes ; « a.b » traverse une relation, null si une étape est vide.
     */
    private static Object lireVariable(Appel a, Object nom) {
        boolean indice = Valeurs.estEntier(nom) && Nombres.decimal(nom).signum() >= 0;
        if (nom != null && !(nom instanceof String) && !indice) {
            throw a.erreur(ErreurEvaluation.VARIABLE_INVALIDE, "« " + a.op + " » : le nom d'une variable est un texte, comme « salle.capacite », pas " + Valeurs.decrire(nom));
        }
        if (nom == null || "".equals(nom)) {
            return a.donnees;
        }
        String[] segments = (indice ? Nombres.decimal(nom).toBigInteger().toString() : (String) nom).split("\\.", -1);
        Object v = a.env.params().containsKey(segments[0]) ? a.env.params() : a.donnees;
        for (String segment : segments) {
            v = Valeurs.membre(v, segment);
            if (v == null) {
                break;
            }
        }
        return v;
    }

    /** Noms, parmi ceux donnés, des variables absentes (null ou chaîne vide). */
    private static List<Object> absentes(Appel a, List<?> noms) {
        List<Object> absentes = new ArrayList<>();
        for (Object nom : noms) {
            Object v = lireVariable(a, nom);
            if (v == null || "".equals(v)) {
                absentes.add(nom);
            }
        }
        return absentes;
    }

    // ---------------------------------------------------------------- listes, nombres, textes

    /** Liste d'un opérateur de liste : une valeur vide compte pour une liste vide. */
    private static List<?> liste(Appel a) {
        Object l = a.arg(0);
        if (l == null) {
            return List.of();
        }
        if (!(l instanceof List<?> liste)) {
            throw a.erreur(ErreurEvaluation.TYPE_OPERANDE, "« " + a.op + " » attend une liste, pas " + Valeurs.decrire(l));
        }
        return liste;
    }

    /** Nombres d'un calcul : null si un opérande est vide, erreur si l'un d'eux n'est pas un nombre. */
    private static List<BigDecimal> nombres(Appel a, List<Object> valeurs) {
        List<BigDecimal> nombres = new ArrayList<>(valeurs.size());
        boolean vide = false;
        for (Object v : valeurs) {
            BigDecimal nombre = Nombres.decimal(v);
            if (v != null && nombre == null) {
                throw a.erreur(ErreurEvaluation.TYPE_OPERANDE, "« " + a.op + " » attend des nombres, pas " + Valeurs.decrire(v));
            }
            vide |= v == null;
            nombres.add(nombre);
        }
        return vide ? null : nombres;
    }

    private static Definition calculNumerique(int min, int max, Function<List<BigDecimal>, BigDecimal> operation) {
        return Definition.calcul(min, max, (v, a) -> {
            List<BigDecimal> nombres = nombres(a, v);
            return nombres == null ? null : operation.apply(nombres);
        });
    }

    /** Quotient exact s'il tient dans la précision retenue, sinon arrondi à cette précision. */
    private static BigDecimal diviser(BigDecimal x, BigDecimal y) {
        return x.divide(y, PRECISION_DU_QUOTIENT);
    }

    /** Texte d'une valeur dans « cat » : une valeur vide compte pour une chaîne vide. */
    private static String texte(Appel a, Object v) {
        if (v == null) {
            return "";
        }
        if (v instanceof String || v instanceof Boolean) {
            return v.toString();
        }
        BigDecimal nombre = Nombres.decimal(v);
        if (nombre == null) {
            throw a.erreur(ErreurEvaluation.TYPE_OPERANDE, "« cat » assemble des textes, des nombres et des booléens, pas " + Valeurs.decrire(v));
        }
        return Nombres.ecrire(nombre);
    }

    /** Partie d'un texte, comptée en caractères ; début et longueur négatifs se comptent depuis la fin. */
    private static Object extraire(Appel a, List<Object> v) {
        Object source = v.get(0);
        Object debut = v.get(1);
        boolean avecLongueur = v.size() > 2;
        Object longueur = avecLongueur ? v.get(2) : null;
        if (source == null || debut == null || (avecLongueur && longueur == null)) {
            return null;
        }
        if (!(source instanceof String texte)) {
            throw a.erreur(ErreurEvaluation.TYPE_OPERANDE, "« substr » attend un texte, pas " + Valeurs.decrire(source));
        }
        if (!Valeurs.estEntier(debut) || (avecLongueur && !Valeurs.estEntier(longueur))) {
            throw a.erreur(ErreurEvaluation.TYPE_OPERANDE, "« substr » attend un début et une longueur entiers");
        }
        int[] caracteres = texte.codePoints().toArray();
        long n = caracteres.length;
        long d = borne(debut);
        long i = d < 0 ? Math.max(n + d, 0) : Math.min(d, n);
        long fin = n;
        if (avecLongueur) {
            long l = borne(longueur);
            fin = l < 0 ? n + l : Math.min(i + l, n);
        }
        fin = Math.max(i, fin);
        return new String(caracteres, (int) i, (int) (fin - i));
    }

    /** Entier ramené à une étendue qui dépasse toute longueur de texte, sans risque de débordement. */
    private static long borne(Object entier) {
        BigDecimal limite = BigDecimal.valueOf(Integer.MAX_VALUE);
        return Nombres.decimal(entier).min(limite).max(limite.negate()).longValue();
    }

    /** Appartenance à une liste (avec l'égalité des expressions) ou sous-chaîne (sans tenir compte de la casse). */
    private static boolean contient(Appel a, Object cherche, Object dans) {
        if (dans instanceof List<?> liste) {
            return liste.stream().anyMatch(element -> Valeurs.egal(cherche, element, a.env.fuseau()));
        }
        return cherche instanceof String aiguille && dans instanceof String botte
                && botte.toLowerCase(Locale.ROOT).contains(aiguille.toLowerCase(Locale.ROOT));
    }

    // ---------------------------------------------------------------- opérateurs standard

    private static Definition egalite(boolean attendue) {
        return Definition.calcul(2, 2, (v, a) -> Valeurs.egal(v.get(0), v.get(1), a.env.fuseau()) == attendue);
    }

    /** Comparaison à deux ou trois arguments ({ "<=": [a, x, b] } : a <= x et x <= b). */
    private static Definition comparaison(IntPredicate accepte) {
        return Definition.calcul(2, 3, (v, a) -> {
            for (int i = 1; i < v.size(); i++) {
                Integer ordre = Valeurs.comparer(v.get(i - 1), v.get(i), a.env.fuseau());
                if (ordre == null || !accepte.test(ordre)) {
                    return false;
                }
            }
            return true;
        });
    }

    private static Definition quantificateur(BiPredicate<List<?>, Predicate<Object>> conclure) {
        return Definition.paresseux(2, 2, a -> conclure.test(liste(a), element -> Valeurs.estVrai(a.arg(1, element))));
    }

    private static Map<String, Definition> operateurs() {
        Map<String, Definition> ops = new HashMap<>();
        ops.put("var", Definition.paresseux(0, 2, a -> {
            // Le nom est écrit dans l'expression, jamais calculé ; la valeur par défaut remplace une valeur vide ou absente.
            Object nom = a.n() == 0 ? "" : a.args.get(0);
            if (Valeurs.estOperation(nom)) {
                throw a.erreur(ErreurEvaluation.VARIABLE_INVALIDE, "« var » : le nom d'une variable ne se calcule pas, il s'écrit dans l'expression (« salle.capacite »)");
            }
            Object v = lireVariable(a, nom);
            return v == null && a.n() == 2 ? a.arg(1) : v;
        }));
        ops.put("missing", Definition.calcul(0, SANS_LIMITE, (v, a) -> absentes(a, !v.isEmpty() && v.get(0) instanceof List<?> noms ? noms : v)));
        ops.put("missing_some", Definition.calcul(2, 2, (v, a) -> {
            if (!Valeurs.estEntier(v.get(0)) || !(v.get(1) instanceof List<?> noms)) {
                throw a.erreur(ErreurEvaluation.TYPE_OPERANDE, "« missing_some » attend un nombre minimal de variables présentes et une liste de noms");
            }
            List<Object> manquantes = absentes(a, noms);
            boolean assez = BigDecimal.valueOf(noms.size() - manquantes.size()).compareTo(Nombres.decimal(v.get(0))) >= 0;
            return assez ? List.of() : manquantes;
        }));
        ops.put("if", Definition.paresseux(0, SANS_LIMITE, a -> {
            // [condition, valeur, condition, valeur, …, sinon] : seule la branche retenue est évaluée.
            int i = 0;
            for (; i + 1 < a.n(); i += 2) {
                if (Valeurs.estVrai(a.arg(i))) {
                    return a.arg(i + 1);
                }
            }
            return i < a.n() ? a.arg(i) : null;
        }));
        ops.put("==", egalite(true));
        ops.put("!=", egalite(false));
        ops.put("!", Definition.calcul(1, 1, (v, a) -> !Valeurs.estVrai(v.get(0))));
        ops.put("!!", Definition.calcul(1, 1, (v, a) -> Valeurs.estVrai(v.get(0))));
        ops.put("or", Definition.paresseux(0, SANS_LIMITE, a -> {
            // Premier opérande vrai, sinon le dernier ; sans opérande : faux.
            Object v = false;
            for (int i = 0; i < a.n(); i++) {
                v = a.arg(i);
                if (Valeurs.estVrai(v)) {
                    break;
                }
            }
            return v;
        }));
        ops.put("and", Definition.paresseux(0, SANS_LIMITE, a -> {
            // Premier opérande faux, sinon le dernier ; sans opérande : vrai.
            Object v = true;
            for (int i = 0; i < a.n(); i++) {
                v = a.arg(i);
                if (!Valeurs.estVrai(v)) {
                    break;
                }
            }
            return v;
        }));
        ops.put(">", comparaison(ordre -> ordre > 0));
        ops.put(">=", comparaison(ordre -> ordre >= 0));
        ops.put("<", comparaison(ordre -> ordre < 0));
        ops.put("<=", comparaison(ordre -> ordre <= 0));
        ops.put("max", calculNumerique(1, SANS_LIMITE, Collections::max));
        ops.put("min", calculNumerique(1, SANS_LIMITE, Collections::min));
        ops.put("+", calculNumerique(0, SANS_LIMITE, d -> d.stream().reduce(BigDecimal.ZERO, BigDecimal::add)));
        ops.put("-", calculNumerique(1, 2, d -> d.size() == 1 ? d.get(0).negate() : d.get(0).subtract(d.get(1))));
        ops.put("*", calculNumerique(1, SANS_LIMITE, d -> d.stream().reduce(BigDecimal.ONE, BigDecimal::multiply)));
        // Une division par zéro rend null ; le reste est du signe du dividende (comme en SQL).
        ops.put("/", calculNumerique(2, 2, d -> d.get(1).signum() == 0 ? null : diviser(d.get(0), d.get(1))));
        ops.put("%", calculNumerique(2, 2, d -> d.get(1).signum() == 0 ? null : d.get(0).remainder(d.get(1))));
        ops.put("map", Definition.paresseux(2, 2, a -> {
            List<Object> resultat = new ArrayList<>();
            for (Object element : liste(a)) {
                resultat.add(a.arg(1, element));
            }
            return resultat;
        }));
        ops.put("filter", Definition.paresseux(2, 2, a -> {
            List<Object> resultat = new ArrayList<>();
            for (Object element : liste(a)) {
                if (Valeurs.estVrai(a.arg(1, element))) {
                    resultat.add(element);
                }
            }
            return resultat;
        }));
        ops.put("reduce", Definition.paresseux(2, 3, a -> {
            List<?> elements = liste(a);
            Object accumulateur = a.n() == 3 ? a.arg(2) : null;
            for (Object element : elements) {
                Map<String, Object> portee = new HashMap<>();
                portee.put("current", element);
                portee.put("accumulator", accumulateur);
                accumulateur = a.arg(1, portee);
            }
            return accumulateur;
        }));
        // Comme JSON Logic : « tous » est faux sur une liste vide.
        ops.put("all", quantificateur((l, test) -> !l.isEmpty() && l.stream().allMatch(test)));
        ops.put("none", quantificateur((l, test) -> l.stream().noneMatch(test)));
        ops.put("some", quantificateur((l, test) -> l.stream().anyMatch(test)));
        ops.put("merge", Definition.calcul(0, SANS_LIMITE, (v, a) -> {
            List<Object> aplatie = new ArrayList<>();
            for (Object x : v) {
                if (x instanceof List<?> liste) {
                    aplatie.addAll(liste);
                } else {
                    aplatie.add(x);
                }
            }
            return aplatie;
        }));
        ops.put("in", Definition.calcul(2, 2, (v, a) -> contient(a, v.get(0), v.get(1))));
        ops.put("cat", Definition.calcul(0, SANS_LIMITE, (v, a) -> {
            StringBuilder assemble = new StringBuilder();
            for (Object x : v) {
                assemble.append(texte(a, x));
            }
            return assemble.toString();
        }));
        ops.put("substr", Definition.calcul(2, 3, (v, a) -> extraire(a, v)));
        // Pas d'effet de bord : la valeur est remise au « journal » du contexte, s'il y en a un.
        ops.put("log", Definition.calcul(1, 1, (v, a) -> {
            if (a.env.journal() != null) {
                a.env.journal().accept(v.get(0));
            }
            return v.get(0);
        }));
        ops.put("?:", ops.get("if"));
        ops.put("===", ops.get("=="));
        ops.put("!==", ops.get("!="));
        for (String op : Operateurs.STANDARD) {
            if (!ops.containsKey(op)) {
                throw new IllegalStateException("opérateur standard sans implémentation : " + op);
            }
        }
        return Map.copyOf(ops);
    }

    // ---------------------------------------------------------------- opérateurs de la plateforme

    static String messageInconnu(String op) {
        return "l'opérateur « " + op + " » n'existe ni dans JSON Logic ni dans la bibliothèque de la plateforme ("
                + String.join(", ", Operateurs.PLATEFORME.keySet()) + ")";
    }

    static String messageArite(String op, Object attendu, int obtenu) {
        return "« " + op + " » attend " + attendu + " argument(s), " + obtenu + " fourni(s)";
    }

    private static ErreurEvaluation refuser(Appel a, String attendu, Object valeur) {
        return a.erreur(ErreurEvaluation.TYPE_OPERANDE, "« " + a.op + " » attend " + attendu + ", pas " + Json.ecrire(valeur));
    }

    private static Instant instantDe(Appel a, Object valeur) {
        Instant instant = Temps.lireInstant(valeur, a.env.fuseau());
        if (instant == null) {
            throw refuser(a, "un instant ISO 8601 (ex. « 2027-01-11T09:00:00Z »)", valeur);
        }
        return instant;
    }

    /** Jour calendaire d'un argument : date, ou instant vu dans le fuseau de l'application. */
    private static LocalDate jourDe(Appel a, Object valeur) {
        LocalDate jour = Temps.lireDate(valeur);
        if (jour != null) {
            return jour;
        }
        Instant instant = Temps.lireInstant(valeur, a.env.fuseau());
        if (instant == null) {
            throw refuser(a, "une date AAAA-MM-JJ ou un instant ISO 8601", valeur);
        }
        return instant.atZone(a.env.fuseau()).toLocalDate();
    }

    private static Object appelerPlateforme(Appel a) {
        if (a.n() < Operateurs.PLATEFORME.get(a.op) || a.n() > Operateurs.ariteMax(a.op)) {
            throw a.erreur(ErreurEvaluation.ARITE_OPERATEUR, messageArite(a.op, Operateurs.ariteEnClair(a.op), a.n()));
        }
        List<Object> v = a.valeurs();
        Utilisateur utilisateur = a.env.utilisateur();
        switch (a.op) {
            case "hoursBetween": {
                if (v.get(0) == null || v.get(1) == null) {
                    return null;
                }
                Instant fin = instantDe(a, v.get(1));
                Duration ecart = Duration.between(instantDe(a, v.get(0)), fin);
                return diviser(new BigDecimal(ecart.getSeconds()).scaleByPowerOfTen(9).add(BigDecimal.valueOf(ecart.getNano())), NANOS_PAR_HEURE)
                        .stripTrailingZeros();
            }
            case "daysBetween": {
                if (v.get(0) == null || v.get(1) == null) {
                    return null;
                }
                LocalDate fin = jourDe(a, v.get(1));
                return BigDecimal.valueOf(ChronoUnit.DAYS.between(jourDe(a, v.get(0)), fin));
            }
            case "today":
                return Temps.dateDansFuseau(a.env.horloge(), a.env.fuseau());
            case "now":
                return Temps.ecrireInstant(a.env.horloge());
            case "currentUser":
                return utilisateur == null ? null : utilisateur.enregistrement();
            case "hasRole":
                if (!(v.get(0) instanceof String role)) {
                    throw refuser(a, "le nom d'un rôle du module", v.get(0));
                }
                return utilisateur != null && utilisateur.roles().contains(role);
            case "workingDays":
                return joursOuvres(a, v.get(0), v.get(1), v.size() > 2 ? v.get(2) : null);
            case "startOf", "endOf", "datePart":
                return periode(a, v.get(0), v.get(1));
            case "unique":
                return sansDoublon(a, v.get(0));
            case "normalize":
                return normaliser(a, v.get(0));
            default:
                throw new IllegalStateException("opérateur de la plateforme sans implémentation : " + a.op);
        }
    }

    // ---------------------------------------------------------------- dates, doublons, écritures d'un texte

    /** Jours du lundi au vendredi entre deux jours, bornes comprises, moins les jours fériés ; null sans début ni fin, ou si la fin précède. */
    private static Object joursOuvres(Appel a, Object debut, Object fin, Object feries) {
        if (feries != null && !(feries instanceof List)) {
            throw refuser(a, "une liste de jours fériés en troisième", feries);
        }
        Set<LocalDate> exclus = new HashSet<>();
        if (feries != null) {
            for (Object ferie : (List<?>) feries) {
                if (ferie != null) {
                    exclus.add(jourDe(a, ferie));
                }
            }
        }
        if (debut == null || fin == null) {
            return null;
        }
        LocalDate de = jourDe(a, debut);
        LocalDate jusqua = jourDe(a, fin);
        if (jusqua.isBefore(de)) {
            return null;
        }
        long feriesOuvres = exclus.stream().filter(j -> !j.isBefore(de) && !j.isAfter(jusqua) && j.getDayOfWeek().getValue() < 6).count();
        return BigDecimal.valueOf(semaineJusqua(jusqua) - semaineJusqua(de.minusDays(1)) - feriesOuvres);
    }

    /** Jours du lundi au vendredi depuis le lundi 29 décembre 1969, ce jour compris (négatif avant). */
    private static long semaineJusqua(LocalDate jour) {
        long lundi = jour.toEpochDay() + 3;
        long semaines = Math.floorDiv(lundi, 7L);
        return semaines * 5 + Math.min(lundi - semaines * 7 + 1, 5);
    }

    /** « startOf », « endOf » et « datePart » : l'année ou le mois d'une date. */
    private static Object periode(Appel a, Object unite, Object date) {
        if (date == null) {
            return null;
        }
        boolean annee = "year".equals(unite);
        if (!annee && !"month".equals(unite)) {
            throw refuser(a, "« year » ou « month » en premier", unite);
        }
        LocalDate jour = jourDe(a, date);
        return switch (a.op) {
            case "startOf" -> Temps.ecrireDate(annee ? jour.withDayOfYear(1) : jour.withDayOfMonth(1));
            case "endOf" -> Temps.ecrireDate(annee ? jour.with(TemporalAdjusters.lastDayOfYear()) : jour.with(TemporalAdjusters.lastDayOfMonth()));
            default -> BigDecimal.valueOf(annee ? jour.getYear() : jour.getMonthValue());
        };
    }

    /** « unique » : aucune valeur ne revient deux fois ; une valeur vide ne compte pas. */
    private static boolean sansDoublon(Appel a, Object valeurs) {
        if (valeurs == null) {
            return true;
        }
        if (!(valeurs instanceof List<?> liste)) {
            throw refuser(a, "une liste", valeurs);
        }
        Set<List<Object>> vues = new HashSet<>();
        boolean sansDoublon = true;
        for (Object v : liste) {
            if (v != null && !"".equals(v)) {
                sansDoublon &= vues.add(cleDEgalite(a, v));
            }
        }
        return sansDoublon;
    }

    /** Ce qui rend deux valeurs égales au sens des expressions ({@link Valeurs#egal}) : leur sorte et leur valeur. */
    private static List<Object> cleDEgalite(Appel a, Object v) {
        if (v instanceof List || v instanceof Map) {
            Object id = Valeurs.identifiant(v);
            if (id == null) {
                throw refuser(a, "une liste de valeurs simples ou d'enregistrements", v);
            }
            return List.of("texte", id instanceof String ? id : Nombres.ecrire(Nombres.decimal(id)));
        }
        BigDecimal nombre = Nombres.decimal(v);
        if (nombre != null) {
            return List.of("nombre", nombre.signum() == 0 ? BigDecimal.ZERO : nombre.stripTrailingZeros());
        }
        if (v instanceof String) {
            Instant instant = Temps.lireInstant(v, a.env.fuseau());
            if (instant != null) {
                return List.of("instant", instant);
            }
            LocalTime heure = Temps.lireHeure(v);
            if (heure != null) {
                return List.of("heure", heure);
            }
        }
        return List.of("texte", v);
    }

    /** Marques d'accent, et espaces de toutes sortes écrits en clair (« \\s » n'a pas le même sens dans tous les langages). */
    private static final Pattern ACCENTS = Pattern.compile("\\p{Mn}+");
    private static final Pattern ESPACES = Pattern.compile(
            "[\\t\\n\\x0B\\f\\r \\x{85}\\x{A0}\\x{1680}\\x{2000}-\\x{200A}\\x{2028}\\x{2029}\\x{202F}\\x{205F}\\x{3000}\\x{FEFF}]+");

    /** « normalize » : un texte sans majuscules, sans accents et sans espaces en trop. */
    private static Object normaliser(Appel a, Object v) {
        if (v == null) {
            return null;
        }
        if (!(v instanceof String texte)) {
            throw refuser(a, "un texte", v);
        }
        String nu = ACCENTS.matcher(Normalizer.normalize(texte.toLowerCase(Locale.ROOT), Normalizer.Form.NFD)).replaceAll("");
        String reduit = ESPACES.matcher(nu).replaceAll(" ");
        int debut = reduit.startsWith(" ") ? 1 : 0;
        int fin = reduit.endsWith(" ") ? reduit.length() - 1 : reduit.length();
        return debut > fin ? "" : reduit.substring(debut, fin);
    }

    // ---------------------------------------------------------------- mesures d'autres enregistrements

    /** Opérateur « found » : une fiche trouvée par l'action en cours, ou un de ses champs. */
    private static Object lireTrouvee(Appel a) {
        if (a.env.action() == null || a.n() != 1 || !(a.args.get(0) instanceof String nom) || nom.isEmpty()) {
            throw a.erreur(ErreurEvaluation.ARITE_OPERATEUR, Operateurs.MESSAGE_TROUVEE);
        }
        return suivre(a.env.action().trouvees(), nom);
    }

    /**
     * Opérateur « self » : un champ de l'enregistrement où la mesure en cours est écrite (jamais un paramètre) ; dans une
     * action, un champ de la fiche de départ, où que « self » soit écrit.
     */
    private static Object lireSoi(Appel a) {
        if (a.env.action() != null && a.n() == 1 && a.args.get(0) instanceof String champ && !champ.isEmpty()) {
            return suivre(a.env.action().depart(), champ);
        }
        if (a.env.soi() == null || a.n() != 1 || !(a.args.get(0) instanceof String nom) || nom.isEmpty()) {
            throw a.erreur(ErreurEvaluation.ARITE_OPERATEUR, Operateurs.MESSAGE_SOI);
        }
        return suivre(a.env.soi().donnees(), nom);
    }

    private static Object suivre(Object depart, String chemin) {
        Object v = depart;
        for (String segment : chemin.split("\\.", -1)) {
            v = Valeurs.membre(v, segment);
            if (v == null) {
                break;
            }
        }
        return v;
    }

    /**
     * Opérateur « measure » : nombre, somme, plus petite ou plus grande valeur, ou liste, prises dans les
     * enregistrements d'une entité qui remplissent une condition. Une valeur vide ne compte pas ; une liste est rendue
     * en ordre croissant.
     */
    private static Object mesurer(Appel a) {
        Operateurs.Mesure mesure = Operateurs.lireMesure(a.brut);
        if (mesure == null) {
            throw a.erreur(ErreurEvaluation.ARITE_OPERATEUR, Operateurs.MESSAGE_MESURE);
        }
        Enregistrements source = a.env.enregistrements();
        if (source == null) {
            throw a.erreur(ErreurEvaluation.MESURE_SANS_DONNEES, "« " + mesure.entite() + " » ne peut pas être mesuré : le contexte ne fournit pas de fonction « enregistrements »");
        }
        Object condition = a.n() < 3 ? Boolean.TRUE : a.args.get(2);
        Contexte env = a.env.pourLaMesureDe(a.donnees);
        if (mesure.fonction().equals("count")) {
            Long nombre = source.compter(mesure.entite(), condition, env);
            if (nombre != null) {
                return BigDecimal.valueOf(nombre);
            }
        }
        List<Object> lignes = new ArrayList<>();
        for (Object ligne : source.lire(mesure.entite(), condition, env)) {
            if (Valeurs.estVrai(valeur(condition, ligne, env, a.cheminArg(2)))) {
                lignes.add(ligne);
            }
        }
        if (mesure.fonction().equals("count")) {
            return BigDecimal.valueOf(lignes.size());
        }
        List<Object> valeurs = new ArrayList<>();
        for (Object ligne : lignes) {
            Object v = suivre(ligne, mesure.champ());
            if (v != null) {
                valeurs.add(v);
            }
        }
        if (mesure.fonction().equals("sum")) {
            return nombres(a, valeurs).stream().reduce(BigDecimal.ZERO, BigDecimal::add);
        }
        valeurs.sort((x, y) -> {
            if (x instanceof Boolean p && y instanceof Boolean q) {
                return p.compareTo(q);
            }
            Integer ordre = Valeurs.comparer(x, y, a.env.fuseau());
            if (ordre == null) {
                throw a.erreur(ErreurEvaluation.TYPE_OPERANDE, "« measure » compare des valeurs de même nature, pas " + Valeurs.decrire(x) + " et " + Valeurs.decrire(y));
            }
            return ordre;
        });
        if (mesure.fonction().equals("list")) {
            return valeurs;
        }
        return valeurs.isEmpty() ? null : valeurs.get(mesure.fonction().equals("min") ? 0 : valeurs.size() - 1);
    }

    /** Opérateur « rule » : les paramètres sont évalués ici, la règle par le registre du contexte. */
    @SuppressWarnings("unchecked")
    private static Object appelerRegle(Appel a) {
        Object ref = a.args.isEmpty() ? null : a.args.get(0);
        Object parametres = a.n() < 2 ? Map.of() : a.args.get(1);
        if (a.n() > 2 || !(ref instanceof String nom) || !(parametres instanceof Map)) {
            throw a.erreur(ErreurEvaluation.ARITE_OPERATEUR, MESSAGE_REGLE);
        }
        if (a.env.regles() == null) {
            throw a.erreur(ErreurEvaluation.REGLE_SANS_REGISTRE, "la règle « " + nom + " » ne peut pas être évaluée : le contexte ne fournit pas de fonction « regles »");
        }
        Map<String, Object> params = new LinkedHashMap<>();
        List<Object> cheminParams = Operateurs.suite(Operateurs.suite(a.chemin, a.op), 1);
        for (Map.Entry<String, Object> parametre : ((Map<String, Object>) parametres).entrySet()) {
            params.put(parametre.getKey(), valeur(parametre.getValue(), a.donnees, a.env, Operateurs.suite(cheminParams, parametre.getKey())));
        }
        try {
            return a.env.regles().appeler(nom, params, a.env.avecDonnees(a.donnees));
        } catch (RuntimeException e) {
            String code = e instanceof ErreurCodee codee ? codee.code() : ErreurEvaluation.REGLE_EN_ECHEC;
            throw new ErreurEvaluation("la règle « " + nom + " » a échoué : " + e.getMessage(), code, a.chemin, e);
        }
    }

    /**
     * Opérateur « setting » : valeur courante du paramètre applicatif nommé, lue dans le contexte
     * ({@link Contexte#parametresApplicatifs()}). Le nom est écrit en clair, tel que la résolution l'a
     * qualifié ; un nom absent du contexte est une erreur, jamais une valeur vide.
     */
    private static Object lireParametre(Appel a) {
        Object nom = a.n() == 1 ? a.args.get(0) : null;
        if (!(nom instanceof String ref) || ref.isEmpty()) {
            throw a.erreur(ErreurEvaluation.ARITE_OPERATEUR, MESSAGE_PARAMETRE);
        }
        Map<String, Object> valeurs = a.env.parametresApplicatifs();
        if (valeurs == null || !valeurs.containsKey(ref)) {
            throw a.erreur(ErreurEvaluation.PARAMETRE_APPLICATIF_INCONNU, "le paramètre applicatif « " + ref + " » n'est pas connu "
                    + (valeurs != null ? "du modèle" : "du contexte d'évaluation (parametresApplicatifs)"));
        }
        return valeurs.get(ref);
    }

    // ---------------------------------------------------------------- évaluation

    /** Contrôle l'arité d'un opérateur standard ; lève l'erreur de l'évaluateur si elle est impossible. */
    public static void controlerArite(String op, int n, List<Object> chemin) {
        Definition def = OPERATEURS.get(op);
        if (def == null) {
            throw new ErreurEvaluation(messageInconnu(op), ErreurEvaluation.OPERATEUR_INCONNU, chemin, null);
        }
        if (n < def.min() || n > def.max()) {
            throw new ErreurEvaluation(messageArite(op, def.arite(), n), ErreurEvaluation.ARITE_OPERATEUR, chemin, null);
        }
    }

    /** Valeur d'une expression sur des données. */
    private static Object valeur(Object expr, Object donnees, Contexte env, List<Object> chemin) {
        if (expr instanceof List<?> liste) {
            List<Object> valeurs = new ArrayList<>(liste.size());
            for (int i = 0; i < liste.size(); i++) {
                valeurs.add(valeur(liste.get(i), donnees, env, Operateurs.suite(chemin, i)));
            }
            return valeurs;
        }
        if (!Valeurs.estOperation(expr)) {
            return expr;
        }
        String op = Valeurs.operateur(expr);
        Appel a = new Appel(op, Valeurs.brut(expr), donnees, env, chemin);
        if (op.equals(Operateurs.REGLE)) {
            return appelerRegle(a);
        }
        if (op.equals(Operateurs.PARAMETRE)) {
            return lireParametre(a);
        }
        if (op.equals(Operateurs.MESURE)) {
            return mesurer(a);
        }
        if (op.equals(Operateurs.SOI)) {
            return lireSoi(a);
        }
        if (op.equals(Operateurs.TROUVEE)) {
            return lireTrouvee(a);
        }
        if (Operateurs.PLATEFORME.containsKey(op)) {
            return appelerPlateforme(a);
        }
        controlerArite(op, a.n(), chemin);
        Definition def = OPERATEURS.get(op);
        return def.paresseux() != null ? def.paresseux().apply(a) : def.calcul().apply(a.valeurs(), a);
    }

    /**
     * Évalue une expression selon docs/expressions.md. Rend une valeur JSON ; lève une
     * {@link ErreurEvaluation} si l'expression ne peut pas être évaluée. Ni l'expression ni les données
     * ne sont modifiées.
     */
    public static Object evaluer(Expression expression, Contexte contexte) {
        if (contexte.action() == null) {
            expression.verifier();
        } else {
            expression.verifierDansUneAction();
        }
        return valeur(expression.arbre(), contexte.donnees(), contexte, List.of());
    }

    /** Évalue un arbre JSON Logic ; préférer {@link #evaluer(Expression, Contexte)} pour une expression réutilisée. */
    public static Object evaluer(Object arbre, Contexte contexte) {
        return evaluer(Expression.de(arbre), contexte);
    }
}
