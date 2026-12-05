package defar.socle.moteur;

import java.util.List;

/**
 * Utilisateur pour le compte duquel le moteur agit.
 *
 * @param id       identifiant de l'utilisateur (nom du persona à l'essai), ou son identifiant de connexion
 * @param login    identifiant de connexion : la valeur de l'attribut {@code auth.user.login} de son enregistrement
 * @param label    nom affiché dans l'annuaire
 * @param appRoles rôles applicatifs
 * @param roles    rôles de module qui s'en déduisent
 * @param systeme  le moteur lui-même (réaction, chargement de données) : il voit et peut tout
 */
public record Session(String id, String login, String label, List<String> appRoles, List<String> roles, boolean systeme) {

    /** Le système : pas d'utilisateur, aucun contrôle de droits. */
    public static final Session SYSTEME = new Session(null, null, "Système", List.of(), List.of(), true);
}
