package defar.socle.securite;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;
import org.springframework.boot.health.contributor.Status;

import com.sun.net.httpserver.HttpServer;

/** Santé du fournisseur d'identité, sondé comme le lit l'application. */
class SanteIdentiteTest {

    private static ReglagesOidc reglages(String emetteur, String cles) {
        return new ReglagesOidc(emetteur, cles, "client", "openid", List.of("app"), Duration.ofSeconds(60));
    }

    @Test
    void ilRepondPuisNeRepondPlus() throws IOException {
        AtomicInteger sondes = new AtomicInteger();
        HttpServer serveur = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        serveur.createContext("/royaume/.well-known/openid-configuration", echange -> {
            sondes.incrementAndGet();
            echange.sendResponseHeaders(200, -1);
            echange.close();
        });
        serveur.start();
        String emetteur = "http://127.0.0.1:" + serveur.getAddress().getPort() + "/royaume";
        try {
            SanteIdentite sante = new SanteIdentite(reglages(emetteur, ""));
            assertEquals(Status.UP, sante.health().getStatus());
            assertEquals(Status.UP, sante.health().getStatus());
            assertEquals(1, sondes.get(), "une supervision serrée ne sonde pas le fournisseur à chaque fois");
            assertEquals(Status.DOWN, new SanteIdentite(reglages(emetteur, emetteur + "/cles-absentes")).health().getStatus());
        } finally {
            serveur.stop(0);
        }
        assertEquals(Status.DOWN, new SanteIdentite(reglages(emetteur, null)).health().getStatus());
    }

    @Test
    void desClesLuesDansUnFichierNeDependentPasDuFournisseur() {
        assertEquals(Status.UP, new SanteIdentite(reglages("https://injoignable.exemple.test", "file:/cles.json")).health().getStatus());
    }
}
