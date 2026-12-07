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

    ReponsesDeSecurite() {
        this(null);
    }

    /**
     * @param adressePublique adresse publique de l'application, ou {@code null} : l'adresse des métadonnées
     *                        annoncée par {@code WWW-Authenticate} se déduit alors de la requête
     */
    ReponsesDeSecurite(String adressePublique) {
        if (adressePublique != null) {
            String metadonnees = adressePublique + "/.well-known/oauth-protected-resource";
            entete.setResourceMetadataParameterResolver(requete -> metadonnees);
        }
    }

    @Override
    public void commence(HttpServletRequest requete, HttpServletResponse reponse, AuthenticationException refus) throws IOException {
        entete.commence(requete, reponse, refus);
        String detail = requete.getHeader("Authorization") == null ? "authentification requise" : "jeton refusé : " + raison(refus);
        JOURNAL.debug("{} {} : {}", requete.getMethod(), requete.getRequestURI(), detail);
        reponse.setStatus(401);
        reponse.setContentType(Reponse.PROBLEME + "; charset=utf-8");
        reponse.getOutputStream().write(Json.ecrire(new Probleme(401, "unauthenticated", detail).enJson()).getBytes(StandardCharsets.UTF_8));
    }

    /**
     * Raison du refus : celle du socle si c'est lui qui refuse ; sinon, en français, la nature de l'écart
     * relevé par Spring Security ou Nimbus (dont la description, en anglais, reste dans
     * {@code WWW-Authenticate}).
     */
    static String raison(AuthenticationException refus) {
        for (Throwable cause = refus; cause != null; cause = cause.getCause()) {
            if (cause instanceof IdentiteIllisible illisible) {
                return illisible.getMessage();
            }
        }
        String description = refus instanceof OAuth2AuthenticationException oauth && oauth.getError().getDescription() != null
                ? oauth.getError().getDescription() : String.valueOf(refus.getMessage());
        return enFrancais(description);
    }

    /** Descriptions de Spring Security et de Nimbus les plus courantes, rendues en français. */
    static String enFrancais(String description) {
        if (description.contains("Jwt expired at")) {
            return "jeton expiré";
        }
        if (description.contains("exp is required")) {
            return "jeton sans date d'expiration";
        }
        if (description.contains("Jwt used before")) {
            return "jeton pas encore valable";
        }
        if (description.contains("The iss claim is not valid")) {
            return "émetteur inattendu";
        }
        if (description.contains("The aud claim is not valid")) {
            return "audience inattendue";
        }
        if (description.contains("Invalid signature") || description.contains("no matching key")) {
            return "signature invalide ou clé inconnue de l'émetteur";
        }
        if (description.contains("Malformed") || description.contains("Invalid JWT serialization") || description.contains("Invalid unsecured")) {
            return "jeton illisible";
        }
        if (description.contains("the given typ value needs to be one of") || description.contains("JOSE header typ (type)")) {
            return "type de jeton refusé";
        }
        if (description.contains("Unsupported algorithm") || description.contains("Another algorithm expected")) {
            return "algorithme de signature refusé";
        }
        return description;
    }
}
