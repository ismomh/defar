package defar.socle.securite;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Nommage;
import defar.socle.donnees.Schema;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.migrations.Migration;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;
import defar.socle.tableur.LectureDuLot;

/**
 * Dépôt d'un lot de reprise de données par HTTP, dans un vrai conteneur (Tomcat, port aléatoire), en production
 * (docs/cibles/spring-react.md, « Reprise de données », taille du corps) : avec une taille admise des fichiers déposés
 * plus petite qu'un lot ({@code defar.fichiers.taille-maximale=1MB}), le conteneur laisse passer un lot de 5 Mio
 * (sa limite est le plus grand des deux), que la route juge ({@code 422} ici : l'en-tête n'est pas celui de la
 * reprise) ; un envoi au-delà de la limite du conteneur rend {@code 413} {@code bad-request}, dans la forme du contrat.
 */
@SpringBootTest(classes = DepotDUnLotParHttpTest.Application.class, webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class DepotDUnLotParHttpTest {

    private static final JetonsDeTest EMETTEUR = JetonsDeTest.nouveau("cle-de-la-reprise");
    private static final long MIO = 1024 * 1024;

    private static String adresse;
    private static String schema;
    private static Path dossier;

    @LocalServerPort
    private int port;

    /** L'application : le modèle d'epreuve-reprise, aucun îlot ; tout le reste vient des auto-configurations du socle. */
    @SpringBootConfiguration
    @EnableAutoConfiguration
    static class Application {

        @Bean
        Modele modele() {
            return Modeles.epreuveReprise();
        }

        @Bean
        Ilots ilots() {
            return new Ilots(List.of());
        }
    }

    @BeforeAll
    static void preparer() throws IOException {
        adresse = BaseDeTest.adresseOuIgnorer();
        schema = BaseDeTest.nouveauSchema();
        new JdbcTemplate(new DriverManagerDataSource(adresse)).execute("CREATE SCHEMA " + Nommage.citer(schema));
        dossier = Files.createTempDirectory("defar-depot-reprise");
        Path migrations = Files.createDirectories(dossier.resolve("migrations"));
        Files.writeString(migrations.resolve("V1__initiale.sql"), Migration.initiale(Schema.de(Modeles.epreuveReprise()), "test").sql(), StandardCharsets.UTF_8);
    }

    @AfterAll
    static void nettoyer() {
        if (schema != null) {
            new JdbcTemplate(new DriverManagerDataSource(adresse)).execute("DROP SCHEMA IF EXISTS " + Nommage.citer(schema) + " CASCADE");
        }
    }

    @DynamicPropertySource
    static void reglages(DynamicPropertyRegistry reglages) {
        reglages.add("spring.datasource.url", () -> adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + schema);
        reglages.add("spring.flyway.locations", () -> "filesystem:" + dossier.resolve("migrations"));
        reglages.add("defar.oidc.issuer", () -> JetonsDeTest.EMETTEUR);
        reglages.add("defar.oidc.jwk-set-uri", () -> EMETTEUR.ecrireJwks(dossier));
        reglages.add("defar.oidc.client-id", () -> "epreuve-reprise");
        reglages.add("defar.web.adresse-publique", () -> "https://reprise.exemple.test/");
        reglages.add("defar.reprise-de-donnees.jusqua", () -> "2999-01-01T00:00:00Z");
        reglages.add("defar.fichiers.taille-maximale", () -> "1MB");
    }

    private HttpResponse<String> deposer(byte[] fichier) throws IOException, InterruptedException {
        String frontiere = "----defar-reprise-" + System.nanoTime();
        ByteArrayOutputStream corps = new ByteArrayOutputStream();
        corps.write(("--" + frontiere + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"categories.csv\"\r\n"
                + "Content-Type: text/csv\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        corps.write(fichier);
        corps.write(("\r\n--" + frontiere + "--\r\n").getBytes(StandardCharsets.UTF_8));
        String jeton = EMETTEUR.jeton(Map.of("preferred_username", "N001", "name", "Agent N001", "roles", List.of("repreneur"), "aud", "epreuve-reprise"));
        HttpRequest requete = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/imports/fournitures/categories/check"))
                .header("Authorization", "Bearer " + jeton)
                .header("Content-Type", "multipart/form-data; boundary=" + frontiere)
                .POST(HttpRequest.BodyPublishers.ofByteArray(corps.toByteArray())).build();
        try (HttpClient client = HttpClient.newBuilder().proxy(HttpClient.Builder.NO_PROXY).build()) {
            return client.send(requete, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        }
    }

    private static byte[] octets(long taille) {
        byte[] o = new byte[(int) taille];
        Arrays.fill(o, (byte) 'a');
        return o;
    }

    @Test
    void unLotPlusGrosQueLaTailleDesFichiersPasseLeConteneurEtLaRouteLeJuge() throws Exception {
        HttpResponse<String> reponse = deposer(octets(5 * MIO));
        assertEquals(422, reponse.statusCode(), reponse.body());
        // Un seul en-tête fait de « a » : la colonne déclarée manque (erreur de lot), ce n'est pas le conteneur qui refuse.
        assertEquals("colonne-absente", ((Map<?, ?>) Json.lire(reponse.body())).get("code"), reponse.body());
    }

    @Test
    void unEnvoiAuDelaDeLaLimiteDuConteneurRend413DansLaFormeDuContrat() throws Exception {
        HttpResponse<String> reponse = deposer(octets(LectureDuLot.TAILLE_MAX + MIO));
        assertEquals(413, reponse.statusCode(), reponse.body());
        Map<?, ?> probleme = (Map<?, ?>) Json.lire(reponse.body());
        assertEquals("bad-request", probleme.get("code"), reponse.body());
        assertTrue(reponse.headers().firstValue("Content-Type").orElse("").startsWith("application/problem+json"), reponse.headers().toString());
    }
}
