package defar.socle.expressions;

import java.util.List;
import java.util.Map;

import defar.socle.json.Json;

/**
 * Expression du modèle : un arbre JSON Logic (valeurs de {@link defar.socle.json.Json}). Le type
 * distingue une expression d'une donnée, et une expression absente ({@code null}) de l'expression
 * {@code null}, qui est une expression comme une autre.
 *
 * <p>Le contrôle d'ensemble (opérateur inconnu, opérateur de la plateforme mal appelé) est fait à la
 * première évaluation et n'est pas refait : une même expression s'évalue sur de nombreux
 * enregistrements.
 */
public final class Expression {

    private final Object arbre;
    private volatile boolean verifiee;
    private volatile boolean verifieeDansUneAction;

    private Expression(Object arbre) {
        this.arbre = arbre;
    }

    public static Expression de(Object arbre) {
        return new Expression(arbre);
    }

    /** L'expression telle qu'elle est écrite dans le modèle. */
    public Object arbre() {
        return arbre;
    }

    /**
     * Contrôle d'ensemble, avant toute évaluation : un opérateur inconnu, ou un opérateur de la plateforme
     * mal appelé, est une erreur même dans une branche qui ne serait pas évaluée (comme pour une
     * traduction en requête).
     */
    public void verifier() {
        if (!verifiee) {
            Operateurs.parcourir(arbre, CONTROLE);
            verifiee = true;
        }
    }

    /** Même contrôle pour une expression évaluée dans une action, où « self » et « found » s'écrivent partout. */
    void verifierDansUneAction() {
        if (!verifieeDansUneAction) {
            Operateurs.parcourirDansUneAction(arbre, CONTROLE);
            verifieeDansUneAction = true;
        }
    }

    private static final Operateurs.Visiteur CONTROLE = new Operateurs.Visiteur() {
        @Override
        public void operateurInconnu(List<Object> chemin, String op) {
            throw new ErreurEvaluation(Evaluateur.messageInconnu(op), ErreurEvaluation.OPERATEUR_INCONNU, chemin, null);
        }

        @Override
        public void arite(List<Object> chemin, String op, Object attendu, int obtenu) {
            String message = op.equals(Operateurs.REGLE) ? Evaluateur.MESSAGE_REGLE
                    : op.equals(Operateurs.PARAMETRE) ? Evaluateur.MESSAGE_PARAMETRE
                    : op.equals(Operateurs.MESURE) || op.equals(Operateurs.SOI) || op.equals(Operateurs.TROUVEE) ? (String) attendu : Evaluateur.messageArite(op, attendu, obtenu);
            throw new ErreurEvaluation(message, ErreurEvaluation.ARITE_OPERATEUR, chemin, null);
        }
    };

    @Override
    public String toString() {
        return String.valueOf(arbre instanceof Map || arbre instanceof List ? Json.ecrire(arbre) : arbre);
    }
}
