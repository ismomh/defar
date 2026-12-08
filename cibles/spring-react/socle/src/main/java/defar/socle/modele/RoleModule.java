package defar.socle.modele;

import java.util.List;
import java.util.Map;

import defar.socle.expressions.Expression;

/**
 * Rôle d'un module : les fonctionnalités qu'il ouvre et ses droits sur les entités.
 *
 * @param ref            référence qualifiée (« reservations:gestionnaire »)
 * @param module         module qui le déclare
 * @param nom            nom dans son module
 * @param libelle        nom affiché, ou {@code null}
 * @param description    description, ou {@code null}
 * @param fonctionnalites fonctionnalités ouvertes (références qualifiées)
 * @param entites        droits par entité (référence qualifiée → droits)
 * @param parametres     paramètres applicatifs que le rôle peut modifier (référence qualifiée → « write »),
 *                       vide s'il n'en a pas
 */
public record RoleModule(String ref, String module, String nom, String libelle, String description,
        List<String> fonctionnalites, Map<String, Droits> entites, Map<String, String> parametres) {

    /**
     * Droits d'un rôle sur une entité.
     *
     * @param acces     niveau d'accès
     * @param creer     peut créer
     * @param modifier  peut modifier
     * @param supprimer peut supprimer
     * @param attributs niveaux propres à certains attributs (les autres suivent {@code acces})
     * @param filtre    enregistrements que le rôle montre, ou {@code null} s'il les montre tous
     */
    public record Droits(NiveauAcces acces, boolean creer, boolean modifier, boolean supprimer,
            Map<String, NiveauAcces> attributs, FiltreDeRole filtre) {
    }

    /**
     * Filtre d'un rôle sur une entité : une expression, une partie à implémenter, ou une règle nommée
     * appelée avec des paramètres.
     *
     * @param expr        expression, ou {@code null}
     * @param element     référence de la partie à implémenter, ou {@code null}
     * @param description ce que retient la partie à implémenter, ou {@code null}
     * @param regle       règle nommée, ou {@code null}
     * @param avec        paramètres de la règle nommée
     */
    public record FiltreDeRole(Expression expr, String element, String description, String regle, Map<String, Object> avec) {

        public boolean aImplementer() {
            return element != null;
        }
    }
}
