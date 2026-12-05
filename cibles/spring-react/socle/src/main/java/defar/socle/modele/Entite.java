package defar.socle.modele;

import java.util.List;
import java.util.Map;

/**
 * Entité du domaine.
 *
 * @param ref              référence qualifiée (« reservations:Reservation »)
 * @param module           module qui la déclare
 * @param nom              nom dans son module
 * @param singulier        libellé au singulier
 * @param pluriel          libellé au pluriel
 * @param description      description, ou {@code null}
 * @param affichage        attribut qui désigne un enregistrement ({@code _display}), ou {@code null}
 * @param cle              attribut qui porte la clé métier, ou {@code null}
 * @param listeDeReference liste de référence (nomenclature simple)
 * @param comportements    comportements techniques
 * @param membres          attributs et relations, dans l'ordre du modèle
 * @param contraintes      contraintes du domaine, telles qu'elles sont écrites dans le modèle résolu
 * @param validations      règles de validation appliquées d'office (références qualifiées)
 * @param workflows        workflows qui portent sur l'entité (identifiants)
 */
public record Entite(String ref, String module, String nom, String singulier, String pluriel, String description,
        String affichage, String cle, boolean listeDeReference, Comportements comportements, Map<String, Membre> membres,
        List<Map<String, Object>> contraintes, List<String> validations, List<String> workflows) {

    /**
     * Comportements techniques d'une entité.
     *
     * @param audit             auteur et date de création et de dernière modification
     * @param suppressionLogique un enregistrement supprimé est marqué, pas effacé
     * @param verrouOptimiste   la version reçue doit être la version courante
     * @param historique        historisation des modifications (différée)
     */
    public record Comportements(boolean audit, boolean suppressionLogique, boolean verrouOptimiste, boolean historique) {
    }

    /** Membre de ce nom, ou {@code null}. */
    public Membre membre(String nomMembre) {
        return membres.get(nomMembre);
    }
}
