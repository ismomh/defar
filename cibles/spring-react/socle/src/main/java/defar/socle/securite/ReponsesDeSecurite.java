package defar.socle.securite;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.server.resource.web.BearerTokenAuthenticationEntryPoint;
import org.springframework.security.web.AuthenticationEntryPoint;

import defar.socle.api.Reponse;
import defar.socle.json.Json;
import defar.socle.moteur.Probleme;

/**
 * Refus d'authentification rendu comme les autres erreurs de l'API : {@code 401}
 * {@code application/problem+json}, code {@code unauthenticated} ; l'en-tête {@code WWW-Authenticate}
 * est celui de la RFC 6750.
 */
final class ReponsesDeSecurite implements AuthenticationEntryPoint {

    private static final Logger JOURNAL = LoggerFactory.getLogger(ReponsesDeSecurite.class);

    private final BearerTokenAuthenticationEntryPoint entete = new BearerTokenAuthenticationEntryPoint();

    @Override
    public void commence(HttpServletRequest requete, HttpServletResponse reponse, AuthenticationException refus) throws IOException {
        entete.commence(requete, reponse, refus);
        String detail = requete.getHeader("Authorization") == null ? "authentification requise" : "jeton refusé : " + raison(refus);
        JOURNAL.debug("{} {} : {}", requete.getMethod(), requete.getRequestURI(), detail);
        reponse.setStatus(401);
        reponse.setContentType(Reponse.PROBLEME + "; charset=utf-8");
        reponse.getOutputStream().write(Json.ecrire(new Probleme(401, "unauthenticated", detail).enJson()).getBytes(StandardCharsets.UTF_8));
    }

    /** Raison du refus : celle du socle si c'est lui qui refuse, sinon la description de l'erreur OAuth 2. */
    private static String raison(AuthenticationException refus) {
        for (Throwable cause = refus; cause != null; cause = cause.getCause()) {
            if (cause instanceof IdentiteIllisible illisible) {
                return illisible.getMessage();
            }
        }
        if (refus instanceof OAuth2AuthenticationException oauth && oauth.getError().getDescription() != null) {
            return oauth.getError().getDescription();
        }
        return refus.getMessage();
    }
}
