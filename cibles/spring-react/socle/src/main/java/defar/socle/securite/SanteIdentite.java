package defar.socle.securite;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.HealthIndicator;

/**
 * Santé du fournisseur d'identité, vue de l'application (même réseau, mêmes autorités de certification) :
 * {@code DOWN} quand personne ne peut se connecter. Elle compte dans {@code /actuator/health} et se lit seule dans
 * {@code /actuator/health/connexion}, mais pas dans {@code readiness} : relancer l'application n'y changerait rien.
 */
final class SanteIdentite implements HealthIndicator {

    private static final Duration DELAI = Duration.ofSeconds(5);
    /** Une supervision serrée ne doit pas peser sur le fournisseur. */
    private static final long VALIDITE = Duration.ofSeconds(20).toNanos();

    private final URI adresse;
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(DELAI).followRedirects(HttpClient.Redirect.NORMAL).build();
    private Health derniere;
    private long lueA;

    SanteIdentite(ReglagesOidc reglages) {
        String cles = reglages.jwkSetUri();
        if (!ReglagesOidc.present(cles)) {
            adresse = URI.create(reglages.issuer().replaceAll("/+$", "") + "/.well-known/openid-configuration");
        } else {
            // Clés lues dans un fichier : l'application ne joint jamais le fournisseur, il n'y a rien à sonder.
            adresse = cles.startsWith("http") ? URI.create(cles) : null;
        }
    }

    @Override
    public synchronized Health health() {
        if (derniere == null || System.nanoTime() - lueA > VALIDITE) {
            derniere = adresse == null ? Health.up().build() : sonder();
            lueA = System.nanoTime();
        }
        return derniere;
    }

    private Health sonder() {
        try {
            int statut = client.send(HttpRequest.newBuilder(adresse).timeout(DELAI).GET().build(), HttpResponse.BodyHandlers.discarding()).statusCode();
            return (statut == 200 ? Health.up() : Health.down()).withDetail("statut", statut).build();
        } catch (IOException e) {
            return Health.down().withDetail("cause", EmetteurInjoignable.racine(e)).build();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return Health.unknown().build();
        }
    }
}
