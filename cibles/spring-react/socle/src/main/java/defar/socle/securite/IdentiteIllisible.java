package defar.socle.securite;

import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.server.resource.BearerTokenErrors;

/**
 * Jeton valide qui ne dit pas qui est l'utilisateur. La raison, en français, va dans le corps de la
 * réponse {@code 401} ; l'en-tête {@code WWW-Authenticate}, limité à l'ASCII par la RFC 6750, ne porte que
 * {@code invalid_token}.
 */
final class IdentiteIllisible extends OAuth2AuthenticationException {

    private static final long serialVersionUID = 1L;

    IdentiteIllisible(String raison) {
        super(BearerTokenErrors.invalidToken("the token does not identify the user"), raison);
    }
}
