package defar.ilots.rhsocle;

import java.util.HashSet;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import defar.socle.ilots.ContexteIlot;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotApprobateur;

/**
 * Règle rh-socle:managerOf (approver) — « Responsable de la structure de l'agent ; si l'agent est
 * lui-même responsable, celui de la structure parente. »
 *
 * <p>params.of : l'agent dont on cherche le responsable. Rend un agent, ou {@code null} s'il n'en a pas.
 */
@Ilot("rh-socle:rules.managerOf")
public class ManagerOf implements IlotApprobateur {

    @Override
    public Object designer(ContexteIlot contexte) {
        if (!(contexte.params().get("of") instanceof Map<?, ?> agent)) {
            return null;
        }
        Set<Object> vues = new HashSet<>();
        Object structure = agent.get("structure");
        // Remonte les structures parentes ; une boucle dans l'organigramme s'arrête à la structure déjà vue.
        while (structure instanceof Map<?, ?> s && vues.add(s.get("id"))) {
            if (s.get("responsable") instanceof Map<?, ?> responsable && !Objects.equals(responsable.get("id"), agent.get("id"))) {
                return responsable;
            }
            structure = s.get("parent");
        }
        return null;
    }
}
