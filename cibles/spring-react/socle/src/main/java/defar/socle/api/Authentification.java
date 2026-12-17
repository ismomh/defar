package defar.socle.api;

import jakarta.servlet.http.HttpServletRequest;

/**
 * Identifie l'auteur d'une requête. En mode essai : le persona de l'authentification HTTP Basic ; en
 * production : l'utilisateur du jeton porteur. Sans mise en œuvre, personne n'est identifié et seules
 * les routes anonymes répondent.
 */
@FunctionalInterface
public interface Authentification {

    /** Personne n'est identifié. */
    Authentification AUCUNE = requete -> null;

    /** Identifiant de l'utilisateur authentifié (identifiant de connexion, ou nom d'un persona à l'essai), ou {@code null}. */
    String identifiant(HttpServletRequest requete);

    /** Valeur de l'en-tête {@code WWW-Authenticate} d'une réponse {@code 401}, ou {@code null} pour ne pas l'écrire. */
    default String defi() {
        return null;
    }
}
