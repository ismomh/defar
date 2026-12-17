package defar.socle.securite;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import defar.socle.modele.Application;

/**
 * Utilisateur décrit par un jeton porteur (docs/contrat-api.md, « Authentification ») : identifiant de
 * connexion, nom affiché et rôles applicatifs.
 *
 * <ul>
 * <li>identifiant de connexion : la revendication {@code auth.user.claim} du modèle, à défaut
 * {@code preferred_username} ;</li>
 * <li>rôles : la revendication {@code auth.rolesClaim} du modèle (un chemin pointé est admis :
 * {@code resource_access.mon-client.roles}) ; à défaut {@code roles}, et sinon {@code realm_access.roles}
 * (Keycloak). Seuls les rôles applicatifs du modèle sont retenus : un fournisseur d'identité en ajoute
 * d'autres ({@code offline_access}…) ;</li>
 * <li>nom affiché : {@code name}, à défaut l'identifiant de connexion.</li>
 * </ul>
 *
 * @param login   identifiant de connexion
 * @param libelle nom affiché
 * @param roles   rôles applicatifs, dans l'ordre du jeton
 */
public record IdentiteDuJeton(String login, String libelle, List<String> roles) {

    static final String REVENDICATION_IDENTIFIANT = "preferred_username";
    static final String REVENDICATION_ROLES = "roles";
    static final String ROLES_KEYCLOAK = "realm_access.roles";

    /**
     * Lit l'utilisateur dans les revendications d'un jeton déjà vérifié.
     *
     * @throws IllegalArgumentException si le jeton ne porte pas l'identifiant de connexion
     */
    public static IdentiteDuJeton lire(Map<String, Object> revendications, Application application, Set<String> rolesApplicatifs) {
        String revendicationLogin = application.utilisateurs() != null && application.utilisateurs().revendication() != null
                ? application.utilisateurs().revendication() : REVENDICATION_IDENTIFIANT;
        Object login = chemin(revendications, revendicationLogin);
        if (!(login instanceof String texte) || texte.isBlank()) {
            throw new IllegalArgumentException("le jeton ne porte pas l'identifiant de connexion (revendication « " + revendicationLogin + " »)");
        }
        Object nom = revendications.get("name");
        Object roles = application.revendicationRoles() != null ? chemin(revendications, application.revendicationRoles())
                : chemin(revendications, REVENDICATION_ROLES) != null ? chemin(revendications, REVENDICATION_ROLES)
                : chemin(revendications, ROLES_KEYCLOAK);
        Set<String> retenus = new LinkedHashSet<>();
        for (String role : valeurs(roles)) {
            if (rolesApplicatifs.contains(role)) {
                retenus.add(role);
            }
        }
        return new IdentiteDuJeton(texte, nom instanceof String n && !n.isBlank() ? n : texte, List.copyOf(retenus));
    }

    /** Valeur d'une revendication désignée par un chemin pointé ({@code realm_access.roles}), ou {@code null}. */
    private static Object chemin(Map<String, Object> revendications, String chemin) {
        if (revendications.containsKey(chemin)) {
            return revendications.get(chemin);
        }
        Object courant = revendications;
        for (String segment : chemin.split("\\.")) {
            if (!(courant instanceof Map<?, ?> objet)) {
                return null;
            }
            courant = objet.get(segment);
        }
        return courant;
    }

    /** Une liste, ou un texte dont les rôles sont séparés par des espaces ou des virgules. */
    private static List<String> valeurs(Object roles) {
        List<String> liste = new ArrayList<>();
        if (roles instanceof Collection<?> collection) {
            collection.forEach(role -> liste.add(String.valueOf(role)));
        } else if (roles instanceof String texte) {
            for (String role : texte.split("[\\s,]+")) {
                if (!role.isEmpty()) {
                    liste.add(role);
                }
            }
        }
        return liste;
    }
}
