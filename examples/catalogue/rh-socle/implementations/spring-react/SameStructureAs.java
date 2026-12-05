package defar.ilots.rhsocle;

import java.util.List;
import java.util.Map;

import defar.socle.ilots.ContexteIlot;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotFiltre;

/**
 * Règle rh-socle:sameStructureAs (filter) — « L'agent désigné par le champ appartient à la structure
 * de l'utilisateur connecté. »
 *
 * <p>params.field : attribut ou relation qui désigne un agent. Rend l'expression du filtre, ou
 * {@code false} (rien n'est visible) quand l'utilisateur n'est rattaché à aucune structure.
 */
@Ilot("rh-socle:rules.sameStructureAs")
public class SameStructureAs implements IlotFiltre {

    @Override
    public Object filtrer(ContexteIlot contexte) {
        Map<String, Object> utilisateur = contexte.utilisateur();
        if (utilisateur == null || !(utilisateur.get("structure") instanceof Map<?, ?> structure)) {
            return false;
        }
        return Map.of("==", List.of(Map.of("var", contexte.params().get("field") + ".structure"), structure.get("id")));
    }
}
