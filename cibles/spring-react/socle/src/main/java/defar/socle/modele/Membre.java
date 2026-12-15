package defar.socle.modele;

import java.util.Map;

import defar.socle.expressions.Expression;

/**
 * Membre d'une entité : attribut ou relation. Un attribut de type {@code reference} du domaine est
 * déjà devenu, dans le modèle résolu, une relation {@code manyToOne} ({@link #reference()}).
 *
 * @param nom           nom du membre
 * @param type          type de l'attribut, ou {@code null} pour une relation
 * @param relation      sorte de la relation, ou {@code null} pour un attribut
 * @param cible         entité visée par la relation (référence qualifiée), ou {@code null}
 * @param reference     relation née d'un attribut de type {@code reference}
 * @param libelle       nom affiché
 * @param obligatoire   valeur exigée
 * @param lectureSeule  non modifiable par l'utilisateur
 * @param unique        valeur unique parmi les enregistrements vivants
 * @param enumeration   énumération d'un attribut {@code enum} (référence qualifiée), ou {@code null}
 * @param calcul        calcul d'un attribut calculé, ou {@code null}
 * @param defaut        valeur par défaut constante, ou {@code null}
 * @param defautCalcule valeur par défaut calculée, ou {@code null}
 * @param composition   les enregistrements liés appartiennent à celui-ci
 * @param inverse       membre de la cible qui porte la relation dans l'autre sens, ou {@code null}
 * @param cache         lien technique ajouté par la résolution, invisible de l'utilisateur
 * @param etat          attribut qui porte l'état d'un workflow
 * @param definition    le membre tel qu'il est écrit dans le modèle résolu : options de validation
 *                      ({@code maxLength}, {@code min}, {@code pattern}…), d'affichage et de dépôt
 */
public record Membre(String nom, TypeAttribut type, SorteRelation relation, String cible, boolean reference,
        String libelle, boolean obligatoire, boolean lectureSeule, boolean unique, String enumeration, Calcul calcul,
        Object defaut, Expression defautCalcule, boolean composition, String inverse, boolean cache, boolean etat,
        Map<String, Object> definition) {

    /**
     * Calcul d'un attribut calculé : une expression, ou une partie à implémenter.
     *
     * @param expr        expression, ou {@code null} si le calcul est à implémenter
     * @param element     référence de la partie à implémenter, ou {@code null}
     * @param description ce que calcule l'attribut, ou {@code null}
     */
    public record Calcul(Expression expr, String element, String description) {

        public boolean aImplementer() {
            return element != null;
        }
    }

    public boolean estAttribut() {
        return relation == null;
    }

    public boolean estRelation() {
        return relation != null;
    }

    public boolean estCalcule() {
        return calcul != null;
    }

    /** Relation vers un seul enregistrement. */
    public boolean versUn() {
        return relation != null && relation.versUn();
    }

    /**
     * Format de la référence séquentielle d'un attribut ({@code sequence.format}, capacité {@code sequences/1}), ou
     * {@code null} pour un attribut qui n'est pas numéroté par le moteur.
     */
    public String formatDeSequence() {
        return definition.get("sequence") instanceof Map<?, ?> sequence && sequence.get("format") instanceof String format ? format : null;
    }

    /** Option du membre ({@code maxLength}, {@code min}…), ou {@code null} si elle n'est pas donnée. */
    public Object option(String nomOption) {
        return definition.get(nomOption);
    }
}
