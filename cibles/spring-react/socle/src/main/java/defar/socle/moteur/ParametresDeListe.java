package defar.socle.moteur;

import java.util.List;

/**
 * Paramètres d'une liste (docs/contrat-api.md, « Paramètres d'une liste »).
 *
 * @param page   numéro de page, tel qu'il est reçu, ou {@code null}
 * @param size   taille de page, telle qu'elle est reçue, ou {@code null}
 * @param sort   clés de tri (« - » devant pour décroissant)
 * @param q      texte de la recherche simple, ou {@code null}
 * @param filter expression JSON Logic de l'appelant, ou {@code null}
 * @param fields attributs à renvoyer, ou {@code null} pour tous
 * @param screen écran dont on reprend le tableau (filtre, tri, recherche), ou {@code null}
 * @param rule   règle d'usage {@code filter} imposée par l'appel (API déclarée), ou {@code null}
 */
public record ParametresDeListe(String page, String size, List<String> sort, String q, Object filter, List<String> fields, String screen, String rule) {

    public static final ParametresDeListe AUCUN = new ParametresDeListe(null, null, List.of(), null, null, null, null, null);
}
