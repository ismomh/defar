package defar.socle.expressions;

import java.util.List;
import java.util.Map;

/**
 * Utilisateur connecté, vu par les expressions.
 *
 * @param enregistrement son enregistrement dans l'entité des utilisateurs, ou {@code null} s'il n'en a pas
 * @param roles          ses rôles de module, qualifiés (« reservations:gestionnaire »)
 */
public record Utilisateur(Map<String, Object> enregistrement, List<String> roles) {

    public Utilisateur {
        roles = roles == null ? List.of() : List.copyOf(roles);
    }
}
