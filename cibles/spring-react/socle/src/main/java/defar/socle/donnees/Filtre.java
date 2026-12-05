package defar.socle.donnees;

import java.util.Map;

import defar.socle.expressions.Contexte;
import defar.socle.expressions.Evaluateur;
import defar.socle.expressions.Expression;
import defar.socle.expressions.Valeurs;

/**
 * Filtre sur les enregistrements d'une entité, une fois résolu pour un utilisateur : tout, rien, ou
 * ceux qui rendent vraie une expression. C'est ce que rendent le filtre d'un rôle et une règle d'usage
 * {@code filter} ; il s'évalue en mémoire sur un enregistrement, ou se traduit en requête.
 */
public sealed interface Filtre {

    /** Pas de filtre : tous les enregistrements. */
    Filtre TOUT = new Tout();
    /** Aucun enregistrement. */
    Filtre RIEN = new Rien();

    record Tout() implements Filtre {
    }

    record Rien() implements Filtre {
    }

    /**
     * Les enregistrements qui rendent vraie une expression.
     *
     * @param expr   l'expression, limitée au sous-ensemble traduisible en requête
     * @param params paramètres de l'expression (ceux de la règle dont elle vient)
     */
    record Expr(Expression expr, Map<String, Object> params) implements Filtre {

        public Expr {
            params = params == null ? Map.of() : params;
        }
    }

    static Filtre de(Expression expr, Map<String, Object> params) {
        return new Expr(expr, params);
    }

    /** L'enregistrement est-il retenu ? Le contexte donne l'horloge, l'utilisateur et les règles. */
    default boolean satisfait(Object enregistrement, Contexte contexte) {
        return switch (this) {
            case Tout tout -> true;
            case Rien rien -> false;
            case Expr e -> Valeurs.estVrai(Evaluateur.evaluer(e.expr(), contexte.avecDonnees(enregistrement).avecParams(e.params())));
        };
    }
}
