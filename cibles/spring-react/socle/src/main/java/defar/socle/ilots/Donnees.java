package defar.socle.ilots;

import java.util.List;
import java.util.Map;

/**
 * Accès aux données offert aux parties à implémenter : sans filtre de droits (une règle voit tout), sur
 * les enregistrements vivants. Une entité se désigne par son nom dans le module de la partie
 * (« Reservation ») ou par sa référence qualifiée (« rh-socle:Agent »).
 */
public interface Donnees {

    /** Enregistrement d'un identifiant, ou {@code null}. */
    Map<String, Object> lire(String entite, String id);

    /**
     * Enregistrements qui satisfont un filtre, dans l'ordre de création ou dans celui du tri.
     *
     * @param filtre expression JSON Logic du sous-ensemble traduisible en requête (docs/expressions.md),
     *               écrite en valeurs Java ({@code Map}, {@code List}, textes, nombres) ; {@code null} : tous
     * @param tri    chemins d'attributs, « - » devant pour décroissant
     * @param limite nombre maximal d'enregistrements, ou {@code null}
     */
    List<Map<String, Object>> chercher(String entite, Object filtre, List<String> tri, Integer limite);

    default List<Map<String, Object>> chercher(String entite, Object filtre) {
        return chercher(entite, filtre, List.of(), null);
    }

    /** Nombre d'enregistrements qui satisfont un filtre. */
    long compter(String entite, Object filtre);
}
