package defar.socle.modele;

import java.util.List;
import java.util.Map;

/**
 * Jeu de données d'une entité : données de référence du modèle, ou données d'un jeu d'essai.
 *
 * @param entite référence qualifiée de l'entité
 * @param lignes enregistrements, dans la forme de docs/metamodele.md (relations désignées par clé métier)
 */
public record JeuDeDonnees(String entite, List<Map<String, Object>> lignes) {
}
