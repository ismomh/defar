package defar.socle.expressions;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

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

    /** Opérateurs de la plateforme et leur arité, dans l'ordre où les messages d'erreur les citent. */
    public static final Map<String, Integer> PLATEFORME = plateforme();

    /** Opérateur spécial : appel d'une règle nommée. */
    public static final String REGLE = "rule";

    /**
     * Opérateur spécial : valeur courante d'un paramètre applicatif ({@code { "setting": "conges:seuil" }},
     * docs/conception-parametres.md, section 6). Le nom est écrit en clair ; la valeur vient du contexte
     * d'évaluation ({@link Contexte#parametresApplicatifs()}), liée avant la requête dans un filtre.
     */
    public static final String PARAMETRE = "setting";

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
        return Collections.unmodifiableMap(arites);
    }

    /**
     * Ce que le parcours d'une expression signale. Un chemin est la liste des segments (noms
     * d'opérateurs et de paramètres, indices) depuis la racine de l'expression.
     */
    public interface Visiteur {

        /** Opérateur absent de JSON Logic et de la bibliothèque ; le chemin est celui de l'opération. */
        default void operateurInconnu(List<Object> chemin, String op) {
        }

        /** Opérateur de la plateforme, ou « rule », appelé avec un nombre d'arguments impossible. */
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
        parcourir(expr, visiteur, List.of(), false);
    }

    @SuppressWarnings("unchecked")
    private static void parcourir(Object expr, Visiteur visiteur, List<Object> chemin, boolean dansListe) {
        if (expr instanceof List<?> liste) {
            for (int i = 0; i < liste.size(); i++) {
                parcourir(liste.get(i), visiteur, suite(chemin, i), dansListe);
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
            if (!dansListe && nom instanceof String texte && !texte.isEmpty()) {
                visiteur.variable(cheminArgs, texte);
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
                parcourir(parametre.getValue(), visiteur, suite(suite(cheminArgs, 1), parametre.getKey()), dansListe);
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
            if (n != arite) {
                visiteur.arite(chemin, op, arite, n);
            }
        } else if (!STANDARD.contains(op)) {
            visiteur.operateurInconnu(chemin, op);
        }
        if (DE_LISTE.contains(op) && brut instanceof List<?> liste) {
            // Le premier argument (la liste) se lit dans le contexte courant, les suivants sur chaque élément.
            for (int i = 0; i < liste.size(); i++) {
                parcourir(liste.get(i), visiteur, suite(cheminArgs, i), dansListe || i > 0);
            }
            return;
        }
        parcourir(brut, visiteur, cheminArgs, dansListe);
    }
}
