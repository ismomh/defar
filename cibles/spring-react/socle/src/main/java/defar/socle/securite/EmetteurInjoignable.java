package defar.socle.securite;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.authentication.AuthenticationServiceException;
import org.springframework.web.filter.OncePerRequestFilter;

import defar.socle.api.Reponse;
import defar.socle.json.Json;
import defar.socle.moteur.Probleme;

/**
 * Le jeton n'a pas pu être vérifié parce que le fournisseur d'identité ne répond pas (découverte ou clés) :
 * {@code 503} {@code identity-unavailable}, et non {@code 401}, qui ferait croire à la personne que sa session est
 * refusée et relancerait une connexion elle aussi impossible. Placé avant le filtre des jetons porteurs, qui
 * laisse remonter {@link AuthenticationServiceException}.
 */
final class EmetteurInjoignable extends OncePerRequestFilter {

    private static final Logger JOURNAL = LoggerFactory.getLogger(EmetteurInjoignable.class);
    static final String DETAIL = "le service de connexion ne répond pas : réessayez dans quelques instants";

    @Override
    protected void doFilterInternal(HttpServletRequest requete, HttpServletResponse reponse, FilterChain suite) throws ServletException, IOException {
        try {
            suite.doFilter(requete, reponse);
        } catch (AuthenticationServiceException e) {
            JOURNAL.error("Fournisseur d'identité injoignable : aucun jeton ne peut être vérifié ({})", racine(e));
            reponse.setStatus(HttpServletResponse.SC_SERVICE_UNAVAILABLE);
            reponse.setHeader("Retry-After", "10");
            reponse.setContentType(Reponse.PROBLEME + "; charset=utf-8");
            reponse.getOutputStream().write(Json.ecrire(new Probleme(503, "identity-unavailable", DETAIL).enJson()).getBytes(StandardCharsets.UTF_8));
        }
    }

    /** Cause première, celle qui dit quoi réparer : nom inconnu, connexion refusée, certificat non reconnu… */
    static String racine(Throwable erreur) {
        Throwable cause = erreur;
        while (cause.getCause() != null && cause.getCause() != cause) {
            cause = cause.getCause();
        }
        return cause.getClass().getSimpleName() + " : " + cause.getMessage();
    }
}
