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
 * @param pour           condition de rattachement ({@code for}) : le rôle ne vaut que pour les personnes rattachées
 *                       à cette structure ; {@code null} pour un rôle sans condition
 * @param portee         portée du rôle sur les entités cloisonnées ({@code scope}, capacité {@code dataScope/1}), ou
 *                       {@code null} : un rôle sans portée ne voit rien d'une entité cloisonnée
 * @param documents      documents que le rôle obtient à la demande ({@code documents}, capacité {@code documents/1} :
 *                       références qualifiées), vide s'il n'en cite pas
 * @param imports        reprises de données que le rôle peut lancer ({@code imports}, capacité {@code import/1} :
 *                       références qualifiées), vide s'il n'en cite pas
 * @param remplacements  le rôle déclare et arrête les remplacements d'autrui dans son module ({@code replacements},
 *                       capacité {@code delegation/1})
 */
public record RoleModule(String ref, String module, String nom, String libelle, String description,
        List<String> fonctionnalites, Map<String, Droits> entites, Map<String, String> parametres, Condition pour, Portee portee,
        List<String> documents, List<String> imports, boolean remplacements) {

    public RoleModule(String ref, String module, String nom, String libelle, String description,
            List<String> fonctionnalites, Map<String, Droits> entites, Map<String, String> parametres, Condition pour, Portee portee,
            List<String> documents, List<String> imports) {
        this(ref, module, nom, libelle, description, fonctionnalites, entites, parametres, pour, portee, documents, imports, false);
    }

    public RoleModule(String ref, String module, String nom, String libelle, String description,
            List<String> fonctionnalites, Map<String, Droits> entites, Map<String, String> parametres, Condition pour, Portee portee,
            List<String> documents) {
        this(ref, module, nom, libelle, description, fonctionnalites, entites, parametres, pour, portee, documents, List.of());
    }

    public RoleModule(String ref, String module, String nom, String libelle, String description,
            List<String> fonctionnalites, Map<String, Droits> entites, Map<String, String> parametres, Condition pour, Portee portee) {
        this(ref, module, nom, libelle, description, fonctionnalites, entites, parametres, pour, portee, List.of(), List.of());
    }

    public RoleModule(String ref, String module, String nom, String libelle, String description,
            List<String> fonctionnalites, Map<String, Droits> entites, Map<String, String> parametres, Condition pour) {
        this(ref, module, nom, libelle, description, fonctionnalites, entites, parametres, pour, null, List.of(), List.of());
    }

    /**
     * Portée d'un rôle (docs/conception-cloisonnement.md, décision 2 ; docs/execution.md, « Portée d'un rôle ») :
     * {@code structure}, {@code descendants}, {@code { level }} ou {@code all}.
     *
     * @param forme  {@code structure}, {@code descendants}, {@code level} ou {@code all}
     * @param niveau code du niveau pour la forme {@code level}, {@code null} sinon
     */
    public record Portee(String forme, String niveau) {

        public boolean tout() {
            return "all".equals(forme);
        }
    }

    /**
     * Condition de rattachement d'un rôle réservé à une structure (docs/conception-cloisonnement.md, décision 8).
     *
     * @param structure   clé métier de la structure
     * @param descendants le rôle vaut aussi pour les personnes rattachées en dessous ({@code includeDescendants})
     */
    public record Condition(String structure, boolean descendants) {
    }

    /**
     * Droits d'un rôle sur une entité.
     *
     * @param acces     niveau d'accès
     * @param creer     peut créer
     * @param modifier  peut modifier
     * @param supprimer peut supprimer
     * @param attributs niveaux propres à certains attributs (les autres suivent {@code acces})
     * @param filtre    enregistrements que le rôle montre, ou {@code null} s'il les montre tous
     * @param modifications peut lire le journal des modifications ({@code history}, capacité {@code changes/1})
     */
    public record Droits(NiveauAcces acces, boolean creer, boolean modifier, boolean supprimer,
            Map<String, NiveauAcces> attributs, FiltreDeRole filtre, boolean modifications) {

        public Droits(NiveauAcces acces, boolean creer, boolean modifier, boolean supprimer, Map<String, NiveauAcces> attributs, FiltreDeRole filtre) {
            this(acces, creer, modifier, supprimer, attributs, filtre, false);
        }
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
