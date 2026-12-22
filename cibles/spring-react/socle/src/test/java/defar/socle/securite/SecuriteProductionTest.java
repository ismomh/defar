package defar.socle.securite;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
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
import defar.socle.moteur.AnnuairePersistant;
import defar.socle.moteur.Moteur;

/**
 * Application de production complète (gestion-salles) : base menée par une migration Flyway puis vérifiée
 * au démarrage, jetons porteurs signés par une clé de test et vérifiés sur un JWKS local, rôles lus dans le
 * jeton, refus {@code 401} et {@code 403}, en-têtes de sécurité, CORS.
 */
@SpringBootTest(classes = SecuriteProductionTest.Application.class, webEnvironment = SpringBootTest.WebEnvironment.MOCK)
@AutoConfigureMockMvc
class SecuriteProductionTest {

    private static final String PORTAIL = "https://portail.exemple.test";
    private static final String PUBLIQUE = "https://salles.exemple.test";
    private static final JetonsDeTest EMETTEUR = JetonsDeTest.nouveau("cle-de-test");
    private static final JetonsDeTest INTRUS = JetonsDeTest.nouveau("cle-intruse");

    private static String adresse;
    private static String schema;
    private static Path dossier;

    @Autowired
    private MockMvc http;

    @Autowired
    private Moteur moteur;

    @Autowired
    private JdbcTemplate jdbc;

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
        reglages.add("defar.web.adresse-publique", () -> PUBLIQUE + "/");
        // Pas de defar.oidc.audiences : l'audience exigée est le nom de l'application.
        reglages.add("defar.annuaire.personnes[0].login", () -> "D900");
        reglages.add("defar.annuaire.personnes[0].libelle", () -> "Direction (déclarée)");
        reglages.add("defar.annuaire.personnes[0].roles", () -> "directeur,role-inconnu");
    }

    private static MockHttpServletRequestBuilder avec(MockHttpServletRequestBuilder requete, String jeton) {
        return requete.header("Authorization", "Bearer " + jeton);
    }

    private static String jeton(String login, Object roles) {
        return EMETTEUR.jeton(Map.of("preferred_username", login, "name", "Agent " + login, "roles", roles));
    }

    /**
     * Hors de l'API, sans jeton (docs/contrat-api.md, « Fichiers de l'interface web », écart 53 de dotnet-react) :
     * l'icône absente répond 204 sans contenu, pas 404 ni 401.
     */
    @Test
    void lIconeAbsenteRepond204SansJeton() throws Exception {
        http.perform(get("/favicon.ico")).andExpect(status().isNoContent());
        http.perform(get("/sante")).andExpect(status().isOk());
    }

    @Test
    void touteReponsePorteSaReferenceMemeUnRefusDeLaSecurite() throws Exception {
        http.perform(get("/api/meta/session")).andExpect(status().isUnauthorized()).andExpect(header().exists("X-Request-Id"));
        http.perform(get("/api/meta/public").header("X-Request-Id", "appelant-42")).andExpect(header().string("X-Request-Id", "appelant-42"));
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
        // Connecté non plus : le mode essai n'existe pas en production (docs/matrice-acces.md).
        http.perform(avec(get("/api/essai/personas"), jeton("G001", List.of("gestionnaire-salles")))).andExpect(status().isNotFound());
        http.perform(avec(get("/api/essai/notifications"), jeton("G001", List.of("gestionnaire-salles")))).andExpect(status().isNotFound());
    }

    /**
     * Logo et police du système de design : la route est ouverte sans jeton (la page de connexion les montre), mais ne
     * sert que ce que designSystem cite ; gestion-salles n'en cite pas, d'où 404 et non 401. Rien d'autre sous
     * /api/meta/assets n'est ouvert.
     */
    @Test
    void lesRessourcesDuThemeSontOuvertesSansJeton() throws Exception {
        http.perform(get("/api/meta/assets/" + "0".repeat(64)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("not-found"));
        http.perform(get("/api/meta/assets/" + "0".repeat(64) + "/autre")).andExpect(status().isUnauthorized());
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
                Map.of("preferred_username", "A001")))).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value("jeton refusé : jeton expiré"));
        http.perform(avec(get("/api/meta/session"), EMETTEUR.jeton("https://ailleurs.exemple.test", Instant.now().plusSeconds(600),
                Map.of("preferred_username", "A001")))).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value("jeton refusé : émetteur inattendu"));
        http.perform(avec(get("/api/meta/session"), "pas-un-jeton")).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value("jeton refusé : jeton illisible"));
    }

    @Test
    void sansAudienceRegleeLAudienceExigeeEstLeNomDeLApplication() throws Exception {
        http.perform(avec(get("/api/meta/session"), EMETTEUR.jeton(Map.of("preferred_username", "A003", "aud", "autre-app",
                "roles", List.of("gestionnaire-salles"))))).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value("jeton refusé : audience inattendue"));
        assertTrue(jdbc.queryForList("SELECT 1 FROM defar_utilisateur WHERE login = 'A003' AND roles @> '[\"gestionnaire-salles\"]'").isEmpty(),
                "personne n'est inscrit par un jeton refusé");
        http.perform(avec(get("/api/meta/session"), EMETTEUR.jeton(Map.of("preferred_username", "A001", "aud", List.of("account", "gestion-salles")))))
                .andExpect(status().isOk());
    }

    @Test
    void unJetonSansDateDExpirationEstRefuse() throws Exception {
        String jeton = EMETTEUR.signer(null, new com.nimbusds.jwt.JWTClaimsSet.Builder().issuer(JetonsDeTest.EMETTEUR).audience(JetonsDeTest.AUDIENCE)
                .claim("preferred_username", "A004").claim("roles", List.of("directeur")).build());
        http.perform(avec(get("/api/meta/session"), jeton)).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value("jeton refusé : jeton sans date d'expiration"));
    }

    @Test
    void unPorteurSansRoleDeLApplicationNEstPasInscrit() throws Exception {
        http.perform(avec(get("/api/meta/session"), jeton("X1", List.of("administrateur", "reservations:gestionnaire", "admin"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.login").value("X1"))
                .andExpect(jsonPath("$.roles.length()").value(0));
        assertTrue(jdbc.queryForList("SELECT 1 FROM defar_utilisateur WHERE login = 'X1'").isEmpty());
    }

    @Test
    void unJetonExpireDepuisMoinsQueLaToleranceEstEncoreAccepte() throws Exception {
        // Tolérance d'horloge par défaut : 60 s (defar.oidc.tolerance).
        http.perform(avec(get("/api/meta/session"), EMETTEUR.jeton(JetonsDeTest.EMETTEUR, Instant.now().minusSeconds(20),
                Map.of("preferred_username", "A001")))).andExpect(status().isOk());
    }

    @Test
    void seulLeCheminDeRetourOidcPeutEtreEncadreEtSeulementParLApplication() throws Exception {
        // Le renouvellement silencieux revient dans un cadre caché de l'interface sur /oidc/retour.
        http.perform(get("/oidc/retour").queryParam("code", "x").queryParam("state", "y"))
                .andExpect(header().string("X-Frame-Options", "SAMEORIGIN"))
                .andExpect(header().string("Content-Security-Policy", containsString("frame-ancestors 'self';")))
                .andExpect(header().string("Content-Security-Policy", containsString("frame-src 'self' https://identite.exemple.test;")));
        for (String chemin : List.of("/", "/oidc/retour/autre", "/api/meta/public")) {
            http.perform(get(chemin))
                    .andExpect(header().string("X-Frame-Options", "DENY"))
                    .andExpect(header().string("Content-Security-Policy", containsString("frame-ancestors 'none';")))
                    .andExpect(header().string("Content-Security-Policy", containsString("frame-src 'self' https://identite.exemple.test;")));
        }
    }

    @Test
    void lesMetadonneesDeLaRessourceProtegeeNommentLEmetteur() throws Exception {
        // L'adresse publique réglée nomme la ressource, quel que soit l'en-tête Host de la requête.
        http.perform(get("/api/meta/session").header("Host", "attaquant.exemple"))
                .andExpect(header().string("WWW-Authenticate",
                        containsString("resource_metadata=\"" + PUBLIQUE + "/.well-known/oauth-protected-resource\"")));
        http.perform(get("/.well-known/oauth-protected-resource").header("Host", "attaquant.exemple"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resource").value(PUBLIQUE))
                .andExpect(jsonPath("$.tls_client_certificate_bound_access_tokens").value(false))
                .andExpect(jsonPath("$.authorization_servers[0]").value(JetonsDeTest.EMETTEUR))
                .andExpect(jsonPath("$.resource_name").value("Gestion des salles"));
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
        http.perform(avec(get("/api/data/reservations/TypeSalle?filter={f}", "{\"==\":[{\"var\":\"code\"},\"AMPHI\"]}"), agent))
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

    /**
     * Le corps se lit avant toute résolution, quel que soit son type déclaré (docs/contrat-api.md,
     * « Authentification », résolution d'une requête) : seul un envoi {@code multipart/form-data} n'est pas du JSON. Le filtre {@code FormContentFilter}
     * de Spring Boot, actif par défaut, consommait le corps des PUT, PATCH et DELETE déclarés
     * {@code application/x-www-form-urlencoded} : 405 ou 404 au lieu de 400, et une modification valide refusée.
     */
    @Test
    void unCorpsDeclareCommeFormulaireSeLitCommeDuJsonEnPutEtPatch() throws Exception {
        String gestionnaire = jeton("G001", List.of("gestionnaire-salles"));
        MediaType formulaire = MediaType.APPLICATION_FORM_URLENCODED;
        for (var methode : List.of(patch("/api/data/reservations/TypeSalle"), put("/api/data/reservations/TypeSalle"))) {
            http.perform(avec(methode, gestionnaire).contentType(formulaire).content("{ pas du json"))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("bad-request"));
        }
        for (var methode : List.of(patch("/api/inconnu"), put("/api/inconnu"))) {
            http.perform(avec(methode, gestionnaire).contentType(formulaire).content("a=b"))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("bad-request"));
        }
        String cree = http.perform(avec(post("/api/data/reservations/TypeSalle"), gestionnaire).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"FORM\",\"libelle\":\"Formulaire\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        String id = (String) ((Map<?, ?>) defar.socle.json.Json.lire(cree)).get("id");
        http.perform(avec(patch("/api/data/reservations/TypeSalle/" + id), gestionnaire).contentType(formulaire)
                        .content("{\"libelle\":\"Changé\"}".getBytes(StandardCharsets.UTF_8)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.libelle").value("Changé"));
    }

    @Test
    void lAnnuaireEstRangeDansLaBaseEtSuitLesRolesDuDernierJeton() throws Exception {
        assertInstanceOf(AnnuairePersistant.class, moteur.annuaire());
        // Personne déclarée par la configuration : connue sans s'être présentée, rôles hors modèle ignorés.
        assertEquals(List.of("D900"), moteur.membresDuRole("reservations:directeur").stream().filter("D900"::equals).toList());
        assertEquals(List.of("directeur"), moteur.annuaire().trouver("D900").roles());

        http.perform(avec(get("/api/meta/session"), jeton("Z001", List.of("gestionnaire-salles", "offline_access")))).andExpect(status().isOk());
        Map<String, Object> ligne = jdbc.queryForMap("SELECT * FROM defar_utilisateur WHERE login = 'Z001'");
        assertEquals("Agent Z001", ligne.get("libelle"));
        assertEquals("[\"gestionnaire-salles\"]", String.valueOf(ligne.get("roles")).replace(" ", ""));
        assertNotNull(ligne.get("premiere_connexion"));
        assertTrue(moteur.membresDuRole("reservations:gestionnaire").contains("Z001"));

        // Nouveau jeton, autres rôles et autre nom : l'annuaire suit tout de suite.
        http.perform(avec(get("/api/meta/session"), EMETTEUR.jeton(Map.of("preferred_username", "Z001", "name", "Zoé", "roles", List.of("directeur")))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.roles[0]").value("directeur"))
                .andExpect(jsonPath("$.label").value("Zoé"));
        assertEquals("[\"directeur\"]", String.valueOf(jdbc.queryForMap("SELECT roles FROM defar_utilisateur WHERE login = 'Z001'").get("roles")).replace(" ", ""));
        assertFalse(moteur.membresDuRole("reservations:gestionnaire").contains("Z001"));
        assertTrue(moteur.membresDuRole("reservations:directeur").containsAll(List.of("D900", "Z001")));

        // Le libellé d'audit d'un auteur sans fiche vient de l'annuaire, même lu par un autre utilisateur.
        http.perform(avec(post("/api/data/reservations/TypeSalle"), EMETTEUR.jeton(Map.of("preferred_username", "G777", "name", "Gilles Sept", "roles",
                        List.of("gestionnaire-salles")))).contentType(MediaType.APPLICATION_JSON).content("{\"code\":\"G7\",\"libelle\":\"Salle G7\"}"))
                .andExpect(status().isCreated());
        http.perform(avec(get("/api/data/reservations/TypeSalle?filter={f}", "{\"==\":[{\"var\":\"code\"},\"G7\"]}"), jeton("A003", List.of("agent"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0]._audit.createdBy.login").value("G777"))
                .andExpect(jsonPath("$.items[0]._audit.createdBy.label").value("Gilles Sept"));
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
