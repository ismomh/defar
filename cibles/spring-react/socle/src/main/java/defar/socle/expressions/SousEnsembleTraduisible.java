package defar.socle.expressions;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * « Sous-ensemble traduisible en requête » de docs/expressions.md : ce qu'un filtre peut employer pour
 * s'exécuter dans la base de données. L'analyse est syntaxique (portage de
 * {@code operateursNonTraduisibles} de l'évaluateur de référence) ; le contrôle des chemins et des
 * règles appelées, qui demande le modèle, revient à la traduction.
 */
public final class SousEnsembleTraduisible {

    private static final Set<String> TRADUISIBLES = Set.of(
            "var", "==", "===", "!=", "!==", "<", "<=", ">", ">=", "in", "and", "or", "!", "!!",
            Operateurs.REGLE, "today", "now", "currentUser", "hasRole", Operateurs.PARAMETRE, "startOf", "endOf", "datePart", "daysBetween");

    /** Opérateurs évalués avant la requête : leur valeur ne dépend pas de l'enregistrement (un paramètre applicatif est lié avant la requête). */
    private static final Set<String> CONSTANTS = Set.of("today", "now", "currentUser", "hasRole", Operateurs.PARAMETRE);

    /**
     * Opérateur hors du sous-ensemble.
     *
     * @param op     l'opérateur
     * @param chemin segments qui mènent à l'opération, depuis la racine de l'expression
     */
    public record Hors(String op, List<Object> chemin) {
    }

    private SousEnsembleTraduisible() {
    }

    /** La valeur de l'expression est-elle connue avant la requête ? (littéraux, today, now, currentUser, hasRole, setting) */
    private static boolean estConstante(Object expr) {
        if (expr instanceof List<?> liste) {
            return liste.stream().allMatch(SousEnsembleTraduisible::estConstante);
        }
        if (!Valeurs.estOperation(expr)) {
            return true;
        }
        String op = Valeurs.operateur(expr);
        // Dates calculées avant la requête, si ce qu'elles lisent l'est aussi (« le début du mois en cours »).
        return CONSTANTS.contains(op) || ((Operateurs.DATES_CONSTANTES.contains(op) || op.equals("daysBetween")) && estConstante(Valeurs.brut(expr)));
    }

    private static boolean estVariable(Object expr) {
        return Valeurs.estOperation(expr) && Valeurs.operateur(expr).equals("var");
    }

    /** La forme de l'appel reste-t-elle dans le sous-ensemble ? */
    private static boolean formeTraduisible(String op, List<?> args) {
        return switch (op) {
            // var : un attribut désigné par son nom, sans valeur par défaut ({ "var": "" } n'est pas un attribut).
            case "var" -> args.size() == 1 && args.get(0) instanceof String nom && !nom.isEmpty();
            // in : variable dans une liste littérale, ou sous-chaîne dans une variable texte.
            case "in" -> args.size() == 2 && (estVariable(args.get(1)) || (args.get(1) instanceof List && estConstante(args.get(1))));
            // hasRole : le rôle est connu avant la requête.
            case "hasRole" -> !args.isEmpty() && args.get(0) instanceof String;
            // setting : le nom du paramètre est écrit en clair ; sa valeur est liée avant la requête.
            case Operateurs.PARAMETRE -> args.size() == 1 && args.get(0) instanceof String nom && !nom.isEmpty();
            case "startOf", "endOf", "datePart" -> estConstante(args);
            // daysBetween : chaque date est un champ, ou connue avant la requête ; la base compte les jours qui les séparent.
            case "daysBetween" -> args.size() == 2 && args.stream().allMatch(date -> estVariable(date) || estConstante(date));
            default -> true;
        };
    }

    /**
     * Opérateurs d'une expression qui sortent du sous-ensemble : un opérateur hors de la liste, ou admis
     * sous une forme non traduisible (var avec valeur par défaut, in vers autre chose qu'une liste
     * littérale ou une variable, hasRole calculé). Liste vide si le filtre peut s'exécuter dans la base.
     */
    public static List<Hors> operateursNonTraduisibles(Object expr) {
        List<Hors> hors = new ArrayList<>();
        visiter(expr, List.of(), hors);
        return hors;
    }

    private static void visiter(Object expr, List<Object> chemin, List<Hors> hors) {
        if (expr instanceof List<?> liste) {
            for (int i = 0; i < liste.size(); i++) {
                visiter(liste.get(i), Operateurs.suite(chemin, i), hors);
            }
            return;
        }
        if (!Valeurs.estOperation(expr)) {
            return;
        }
        String op = Valeurs.operateur(expr);
        Object brut = Valeurs.brut(expr);
        List<?> args = Operateurs.arguments(brut);
        if (!TRADUISIBLES.contains(op) || !formeTraduisible(op, args)) {
            hors.add(new Hors(op, chemin));
        }
        if (op.equals("var") || op.equals(Operateurs.PARAMETRE) || op.equals(Operateurs.MESURE) || Operateurs.DATES_CONSTANTES.contains(op)) {
            return;
        }
        List<Object> cheminArgs = Operateurs.suite(chemin, op);
        if (op.equals(Operateurs.REGLE)) {
            // Les paramètres sont des expressions du filtre ; l'objet qui les porte n'est pas une opération.
            if (args.size() > 1 && args.get(1) instanceof Map<?, ?> parametres) {
                parametres.forEach((nom, valeur) -> visiter(valeur, Operateurs.suite(Operateurs.suite(cheminArgs, 1), nom), hors));
            }
            return;
        }
        visiter(brut, cheminArgs, hors);
    }
}
