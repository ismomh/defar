package defar.socle.securite;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Nommage;
import defar.socle.donnees.Schema;
import defar.socle.ilots.Ilots;
import defar.socle.migrations.Migration;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;

/**
 * Application de production complète (gestion-salles) : base menée par une migration Flyway puis vérifiée
 * au démarrage, jetons porteurs signés par une clé de test et vérifiés sur un JWKS local, rôles lus dans le
 * jeton, refus {@code 401} et {@code 403}, en-têtes de sécurité, CORS.
 */
@SpringBootTest(classes = SecuriteProductionTest.Application.class, webEnvironment = SpringBootTest.WebEnvironment.MOCK)
@AutoConfigureMockMvc
class SecuriteProductionTest {

    private static final String PORTAIL = "https://portail.exemple.test";
    private static final JetonsDeTest EMETTEUR = JetonsDeTest.nouveau("cle-de-test");
    private static final JetonsDeTest INTRUS = JetonsDeTest.nouveau("cle-intruse");

    private static String adresse;
    private static String schema;
    private static Path dossier;

    @Autowired
    private MockMvc http;

    /** L'application : le modèle de gestion-salles, aucun îlot ; tout le reste vient des auto-configurations du socle. */
    @SpringBootConfiguration
    @EnableAutoConfiguration
    static class Application {

        @Bean
        Modele modele() {
            return Modeles.gestionSalles();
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
        dossier = Files.createTempDirectory("defar-securite");
        Path migrations = Files.createDirectories(dossier.resolve("migrations"));
        Files.writeString(migrations.resolve("V1__initiale.sql"), Migration.initiale(Schema.de(Modeles.gestionSalles()), "test").sql(), StandardCharsets.UTF_8);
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
        reglages.add("defar.oidc.client-id", () -> "gestion-salles");
        reglages.add("defar.web.origines-autorisees", () -> PORTAIL);
    }

    private static MockHttpServletRequestBuilder avec(MockHttpServletRequestBuilder requete, String jeton) {
        return requete.header("Authorization", "Bearer " + jeton);
    }

    private static String jeton(String login, Object roles) {
        return EMETTEUR.jeton(Map.of("preferred_username", login, "name", "Agent " + login, "roles", roles));
    }

    @Test
    void lesMetadonneesPubliquesDonnentLeFournisseurDIdentite() throws Exception {
        http.perform(get("/api/meta/public"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.auth.mode").value("oidc"))
                .andExpect(jsonPath("$.auth.issuer").value(JetonsDeTest.EMETTEUR))
                .andExpect(jsonPath("$.auth.clientId").value("gestion-salles"))
                .andExpect(jsonPath("$.auth.scope").value("openid profile"))
                .andExpect(jsonPath("$.trial").value(false))
                .andExpect(header().string("Content-Security-Policy", containsString("connect-src 'self' https://identite.exemple.test")))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("X-Frame-Options", "DENY"))
                .andExpect(header().string("Referrer-Policy", "same-origin"));
    }

    @Test
    void sansJetonLApiRepond401() throws Exception {
        http.perform(get("/api/meta/session"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string("WWW-Authenticate", containsString("Bearer")))
                .andExpect(jsonPath("$.code").value("unauthenticated"))
                .andExpect(jsonPath("$.detail").value("authentification requise"));
        http.perform(get("/api/essai/personas")).andExpect(status().isUnauthorized());
    }

    @Test
    void unJetonQueLaCleDeLEmetteurNAPasSigneEstRefuse() throws Exception {
        http.perform(avec(get("/api/meta/session"), INTRUS.jeton(Map.of("preferred_username", "A001", "roles", List.of("agent")))))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string("WWW-Authenticate", containsString("invalid_token")))
                .andExpect(jsonPath("$.code").value("unauthenticated"));
    }

    @Test
    void unJetonExpireOuDUnAutreEmetteurEstRefuse() throws Exception {
        http.perform(avec(get("/api/meta/session"), EMETTEUR.jeton(JetonsDeTest.EMETTEUR, Instant.now().minusSeconds(600),
                Map.of("preferred_username", "A001")))).andExpect(status().isUnauthorized());
        http.perform(avec(get("/api/meta/session"), EMETTEUR.jeton("https://ailleurs.exemple.test", Instant.now().plusSeconds(600),
                Map.of("preferred_username", "A001")))).andExpect(status().isUnauthorized());
    }

    @Test
    void unJetonSansIdentifiantDeConnexionEstRefuse() throws Exception {
        http.perform(avec(get("/api/meta/session"), EMETTEUR.jeton(Map.of("roles", List.of("agent")))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value(containsString("le jeton ne porte pas l'identifiant de connexion (revendication « preferred_username »)")));
    }

    @Test
    void leDocumentOpenApiDemandeUnJetonEtDeclareLAuthentificationParJeton() throws Exception {
        http.perform(get("/api/openapi.json")).andExpect(status().isUnauthorized());
        http.perform(avec(get("/api/openapi.json"), jeton("A001", List.of("agent"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.openapi").value("3.1.0"))
                .andExpect(jsonPath("$.components.securitySchemes.oidc.scheme").value("bearer"))
                .andExpect(jsonPath("$.security[0].oidc").isArray())
                .andExpect(jsonPath("$.paths['/api/data/reservations/Reservation'].post").exists())
                .andExpect(jsonPath("$.paths['/api/data/rh-socle/Agent']").doesNotExist());
    }

    @Test
    void lUtilisateurEtSesRolesSontLusDansLeJeton() throws Exception {
        http.perform(avec(get("/api/meta/session"), jeton("A001", List.of("agent", "offline_access"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.login").value("A001"))
                .andExpect(jsonPath("$.label").value("Agent A001"))
                .andExpect(jsonPath("$.roles[0]").value("agent"))
                .andExpect(jsonPath("$.roles.length()").value(1))
                .andExpect(jsonPath("$.moduleRoles[0]").value("reservations:demandeur"));
    }

    @Test
    void lesRolesDeKeycloakSontLusDansRealmAccess() throws Exception {
        String jeton = EMETTEUR.jeton(Map.of("preferred_username", "B007", "realm_access", Map.of("roles", List.of("default-roles-defar", "directeur"))));
        http.perform(avec(get("/api/meta/session"), jeton))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.roles[0]").value("directeur"))
                .andExpect(jsonPath("$.moduleRoles[0]").value("reservations:directeur"));
    }

    @Test
    void ecritureEtLectureSelonLesRolesDuJeton() throws Exception {
        String gestionnaire = jeton("G001", List.of("gestionnaire-salles"));
        String agent = jeton("A002", List.of("agent"));
        http.perform(avec(post("/api/data/reservations/TypeSalle"), gestionnaire).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"AMPHI\",\"libelle\":\"Amphithéâtre\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.code").value("AMPHI"));
        http.perform(avec(get("/api/data/reservations/TypeSalle").param("filter", "{\"==\":[{\"var\":\"code\"},\"AMPHI\"]}"), agent))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].libelle").value("Amphithéâtre"));
        // Refus du modèle : un agent lit les types de salle mais ne les écrit pas, et n'a pas accès à l'annuaire.
        http.perform(avec(post("/api/data/reservations/TypeSalle"), agent).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"SALLE\",\"libelle\":\"Salle\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("forbidden"));
        http.perform(avec(get("/api/data/rh-socle/Agent"), agent)).andExpect(status().isForbidden());
    }

    @Test
    void corsNOuvreQueLesOriginesDeclarees() throws Exception {
        http.perform(options("/api/meta/public").header("Origin", PORTAIL).header("Access-Control-Request-Method", "GET"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", PORTAIL));
        http.perform(options("/api/meta/public").header("Origin", "https://ailleurs.exemple.test").header("Access-Control-Request-Method", "GET"))
                .andExpect(status().isForbidden())
                .andExpect(header().string("Access-Control-Allow-Origin", nullValue()));
    }
}
