package defar.socle.expressions;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Opérateurs autorisés dans les expressions : JSON Logic standard et bibliothèque fermée de la
 * plateforme (portage de {@code src/operateurs.js}). Le parcours d'une expression sert au contrôle
 * d'ensemble avant évaluation et à l'analyse des expressions du modèle (variables lues, règles appelées).
 */
public final class Operateurs {

    /** Opérateurs de JSON Logic standard. */
    public static final Set<String> STANDARD = Set.of(
            "var", "missing", "missing_some",
            "if", "?:", "==", "===", "!=", "!==", "!", "!!", "or", "and",
            ">", ">=", "<", "<=", "max", "min",
            "+", "-", "*", "/", "%",
            "map", "reduce", "filter", "all", "none", "some", "merge", "in",
            "cat", "substr", "log");

    /** Opérateurs dont certains arguments s'évaluent sur chaque élément d'une liste. */
    public static final Set<String> DE_LISTE = Set.of("map", "reduce", "filter", "all", "none", "some");

    /** Opérateurs de la plateforme et leur arité (la plus petite, voir {@link #ariteMax}), dans l'ordre où les messages d'erreur les citent. */
    public static final Map<String, Integer> PLATEFORME = plateforme();

    /** Opérateur spécial : appel d'une règle nommée. */
    public static final String REGLE = "rule";

    /**
     * Opérateur spécial : valeur courante d'un paramètre applicatif ({@code { "setting": "conges:seuil" }},
     * docs/conception-parametres.md, section 6). Le nom est écrit en clair ; la valeur vient du contexte
     * d'évaluation ({@link Contexte#parametresApplicatifs()}), liée avant la requête dans un filtre.
     */
    public static final String PARAMETRE = "setting";

    /**
     * Opérateurs spéciaux : ce que valent, ensemble, les enregistrements d'une entité
     * ({@code { "measure": ["sum:montant", "budget:Engagement", condition] }}). Dans la condition, « var » lit
     * l'enregistrement mesuré et « self » celui où la mesure est écrite (docs/expressions.md).
     */
    public static final String MESURE = "measure";
    public static final String SOI = "self";

    /**
     * Opérateur spécial « found » : une fiche trouvée par une étape d'une action, ou un de ses champs
     * ({@code { "found": "ligne.disponible" }}). Il ne s'écrit que dans une action, où « self » est la fiche de départ.
     */
    public static final String TROUVEE = "found";

    /** Opérateurs de dates admis dans un filtre quand ils ne lisent pas l'enregistrement. */
    static final Set<String> DATES_CONSTANTES = Set.of("startOf", "endOf", "datePart");

    /** Capacité d'exécution d'un modèle qui emploie l'un des mots ajoutés aux expressions. */
    public static final String CAPACITE_DES_MOTS = "expressions/2";
    private static final Set<String> MOTS = Set.of(MESURE, SOI, "workingDays", "startOf", "endOf", "datePart", "unique", "normalize");

    static final String MESSAGE_MESURE = "« measure » attend une mesure (« count », « sum:montant », « min:… », « max:… » ou « list:… »), le nom d'un objet et, éventuellement, une condition";
    static final String MESSAGE_MESURE_IMBRIQUEE = "« measure » ne s'écrit pas dans la condition d'une autre mesure";
    static final String MESSAGE_SOI = "« self » attend le nom d'un champ, écrit en clair, et ne s'écrit que dans la condition de « measure »";
    static final String MESSAGE_DEPART = "« self » attend le nom d'un champ de la fiche de départ, écrit en clair";
    static final String MESSAGE_TROUVEE = "« found » attend le nom d'une fiche trouvée, écrit en clair (« ligne » ou « ligne.disponible »), et ne s'écrit que dans une action";
    private static final Pattern RE_CHEMIN = Pattern.compile("[A-Za-z_][A-Za-z0-9_]*(\\.[A-Za-z_][A-Za-z0-9_]*)*");
    private static final Pattern RE_MESURE = Pattern.compile("(?:(count)|(sum|min|max|list):([A-Za-z_][A-Za-z0-9_.]*))");

    static final String ARITE_REGLE = "1 nom de règle et, éventuellement, un objet de paramètres";
    static final String ARITE_PARAMETRE = "1 nom de paramètre écrit en clair";

    private Operateurs() {
    }

    private static Map<String, Integer> plateforme() {
        Map<String, Integer> arites = new LinkedHashMap<>();
        arites.put("hoursBetween", 2);
        arites.put("daysBetween", 2);
        arites.put("today", 0);
        arites.put("now", 0);
        arites.put("currentUser", 0);
        arites.put("hasRole", 1);
        arites.put("workingDays", 2);
        arites.put("startOf", 2);
        arites.put("endOf", 2);
        arites.put("datePart", 2);
        arites.put("unique", 1);
        arites.put("normalize", 1);
        return Collections.unmodifiableMap(arites);
    }

    /** Plus grand nombre d'arguments d'un opérateur de la plateforme : le troisième de « workingDays » est facultatif. */
    static int ariteMax(String op) {
        return op.equals("workingDays") ? 3 : PLATEFORME.get(op);
    }

    /** Nombre d'arguments d'un opérateur de la plateforme, pour un message (« 2 », « 2 ou 3 »). */
    static String ariteEnClair(String op) {
        int min = PLATEFORME.get(op);
        return min == ariteMax(op) ? String.valueOf(min) : min + " ou " + ariteMax(op);
    }

    /**
     * Mesure écrite dans une expression.
     *
     * @param fonction  « count », « sum », « min », « max » ou « list »
     * @param champ     champ mesuré, ou {@code null} pour « count »
     * @param entite    entité mesurée
     */
    record Mesure(String fonction, String champ, String entite) {
    }

    /** La mesure que décrivent les arguments de « measure » ; {@code null} si elle est mal formée. */
    static Mesure lireMesure(Object brut) {
        if (!(brut instanceof List<?> args) || args.size() < 2 || args.size() > 3 || !(args.get(0) instanceof String quoi)
                || !(args.get(1) instanceof String entite) || entite.isEmpty()) {
            return null;
        }
        Matcher m = RE_MESURE.matcher(quoi);
        return m.matches() ? new Mesure(m.group(1) != null ? m.group(1) : m.group(2), m.group(3), entite) : null;
    }

    /** Mots de la capacité {@link #CAPACITE_DES_MOTS} employés dans une valeur JSON (un modèle), triés. */
    public static Set<String> motsEmployes(Object valeur) {
        Set<String> vus = new TreeSet<>();
        motsEmployes(valeur, vus);
        return vus;
    }

    /**
     * Mots de la capacité {@link #CAPACITE_DES_MOTS} qu'emploie un modèle résolu. Dans une action, « self » appartient à
     * {@code actions/1} : il y désigne la fiche de départ, hors de toute mesure.
     */
    public static Set<String> motsDuModele(Map<String, Object> modele) {
        Set<String> vus = motsEmployes(modele.get("actions"));
        vus.remove(SOI);
        modele.forEach((rubrique, v) -> {
            if (!rubrique.equals("actions")) {
                motsEmployes(v, vus);
            }
        });
        return vus;
    }

    private static void motsEmployes(Object valeur, Set<String> vus) {
        if (valeur instanceof List<?> liste) {
            liste.forEach(v -> motsEmployes(v, vus));
        } else if (valeur instanceof Map<?, ?> objet) {
            objet.forEach((cle, v) -> {
                // Une opération a pour arguments une liste ou une autre opération : une propriété du modèle de même nom n'en est pas une.
                if (objet.size() == 1 && MOTS.contains(cle) && (SOI.equals(cle) || v instanceof List || v instanceof Map)) {
                    vus.add((String) cle);
                }
                motsEmployes(v, vus);
            });
        }
    }

    /**
     * Ce que le parcours d'une expression signale. Un chemin est la liste des segments (noms
     * d'opérateurs et de paramètres, indices) depuis la racine de l'expression.
     */
    public interface Visiteur {

        /** Opérateur absent de JSON Logic et de la bibliothèque ; le chemin est celui de l'opération. */
        default void operateurInconnu(List<Object> chemin, String op) {
        }

        /** Opérateur de la plateforme ou opérateur spécial mal appelé ; pour « measure », « self » et « found », {@code attendu} est le message entier. */
        default void arite(List<Object> chemin, String op, Object attendu, int obtenu) {
        }

        /** Variable lue hors d'un opérateur de liste ; le chemin est celui de l'argument de « var ». */
        default void variable(List<Object> chemin, String nom) {
        }

        /** Appel d'une règle nommée ; le chemin est celui de l'opération. */
        default void regle(List<Object> chemin, String ref, Map<String, Object> params) {
        }

        /** Lecture d'un paramètre applicatif ({@code setting}) ; le chemin est celui de l'opération. */
        default void parametre(List<Object> chemin, String ref) {
        }
    }

    /** Arguments d'un opérateur : { "!": x } vaut { "!": [x] }. */
    public static List<?> arguments(Object brut) {
        if (brut instanceof List<?> liste) {
            return liste;
        }
        List<Object> seul = new ArrayList<>(1);
        seul.add(brut);
        return seul;
    }

    static List<Object> suite(List<Object> chemin, Object segment) {
        List<Object> suite = new ArrayList<>(chemin.size() + 1);
        suite.addAll(chemin);
        suite.add(segment);
        return suite;
    }

    /** Parcourt une expression et signale opérateurs inconnus, arités impossibles, variables, règles et paramètres applicatifs. */
    public static void parcourir(Object expr, Visiteur visiteur) {
        parcourir(expr, visiteur, List.of(), false, false, false);
    }

    /** Même parcours, pour une expression écrite dans une action : « self » et « found » s'y écrivent partout. */
    public static void parcourirDansUneAction(Object expr, Visiteur visiteur) {
        parcourir(expr, visiteur, List.of(), false, false, true);
    }

    @SuppressWarnings("unchecked")
    private static void parcourir(Object expr, Visiteur visiteur, List<Object> chemin, boolean dansListe, boolean dansMesure, boolean dansAction) {
        if (expr instanceof List<?> liste) {
            for (int i = 0; i < liste.size(); i++) {
                parcourir(liste.get(i), visiteur, suite(chemin, i), dansListe, dansMesure, dansAction);
            }
            return;
        }
        if (!Valeurs.estOperation(expr)) {
            return;
        }
        String op = Valeurs.operateur(expr);
        Object brut = Valeurs.brut(expr);
        List<?> arguments = arguments(brut);
        List<Object> cheminArgs = suite(chemin, op);

        if (op.equals("var")) {
            Object nom = arguments.isEmpty() ? null : arguments.get(0);
            if (!dansListe && !dansMesure && nom instanceof String texte && !texte.isEmpty()) {
                visiteur.variable(cheminArgs, texte);
            }
            return;
        }
        if (dansAction && (op.equals(SOI) || op.equals(TROUVEE))) {
            if (arguments.size() != 1 || !(arguments.get(0) instanceof String nom) || !RE_CHEMIN.matcher(nom).matches()) {
                visiteur.arite(chemin, op, op.equals(SOI) ? MESSAGE_DEPART : MESSAGE_TROUVEE, arguments.size());
            }
            return;
        }
        if (op.equals(TROUVEE)) {
            visiteur.arite(chemin, op, MESSAGE_TROUVEE, arguments.size());
            return;
        }
        if (op.equals(SOI)) {
            if (!dansMesure || arguments.size() != 1 || !(arguments.get(0) instanceof String nom) || nom.isEmpty()) {
                visiteur.arite(chemin, op, MESSAGE_SOI, arguments.size());
            }
            return;
        }
        if (op.equals(MESURE)) {
            if (dansMesure || lireMesure(brut) == null) {
                visiteur.arite(chemin, op, dansMesure ? MESSAGE_MESURE_IMBRIQUEE : MESSAGE_MESURE, arguments.size());
                return;
            }
            if (arguments.size() == 3) {
                parcourir(arguments.get(2), visiteur, suite(cheminArgs, 2), false, true, dansAction);
            }
            return;
        }
        if (op.equals(REGLE)) {
            Object ref = arguments.isEmpty() ? null : arguments.get(0);
            boolean sansParams = arguments.size() < 2;
            Object params = sansParams ? Map.of() : arguments.get(1);
            if (!(ref instanceof String) || !(params instanceof Map) || arguments.size() > 2) {
                visiteur.arite(chemin, op, ARITE_REGLE, arguments.size());
                return;
            }
            Map<String, Object> parametres = (Map<String, Object>) params;
            visiteur.regle(chemin, (String) ref, parametres);
            for (Map.Entry<String, Object> parametre : parametres.entrySet()) {
                parcourir(parametre.getValue(), visiteur, suite(suite(cheminArgs, 1), parametre.getKey()), dansListe, dansMesure, dansAction);
            }
            return;
        }
        if (op.equals(PARAMETRE)) {
            if (arguments.size() != 1 || !(arguments.get(0) instanceof String ref) || ref.isEmpty()) {
                visiteur.arite(chemin, op, ARITE_PARAMETRE, arguments.size());
                return;
            }
            visiteur.parametre(chemin, ref);
            return;
        }
        Integer arite = PLATEFORME.get(op);
        if (arite != null) {
            int n = brut == null ? 0 : arguments.size();
            if (n < arite || n > ariteMax(op)) {
                visiteur.arite(chemin, op, ariteEnClair(op), n);
            }
        } else if (!STANDARD.contains(op)) {
            visiteur.operateurInconnu(chemin, op);
        }
        if (DE_LISTE.contains(op) && brut instanceof List<?> liste) {
            // Le premier argument (la liste) se lit dans le contexte courant, les suivants sur chaque élément.
            for (int i = 0; i < liste.size(); i++) {
                parcourir(liste.get(i), visiteur, suite(cheminArgs, i), dansListe || i > 0, dansMesure, dansAction);
            }
            return;
        }
        parcourir(brut, visiteur, cheminArgs, dansListe, dansMesure, dansAction);
    }
}
