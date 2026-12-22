package defar.ilots.rhsocle;

import java.util.List;
import java.util.Map;

import defar.socle.ilots.ContexteIlot;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotFiltre;

/**
 * Règle rh-socle:myStructure (filter) — « La structure désignée par le champ est celle de l'utilisateur
 * connecté, exactement : ni ses structures filles, ni sa structure parente. »
 *
 * <p>params.field : relation qui désigne une structure. Rend l'expression du filtre, ou
 * {@code false} (rien n'est visible) quand l'utilisateur n'est rattaché à aucune structure.
 */
@Ilot("rh-socle:rules.myStructure")
public class MyStructure implements IlotFiltre {

    @Override
    public Object filtrer(ContexteIlot contexte) {
        Map<String, Object> utilisateur = contexte.utilisateur();
        if (utilisateur == null || !(utilisateur.get("structure") instanceof Map<?, ?> structure)) {
            return false;
        }
        return Map.of("==", List.of(Map.of("var", contexte.params().get("field")), structure.get("id")));
    }
}
