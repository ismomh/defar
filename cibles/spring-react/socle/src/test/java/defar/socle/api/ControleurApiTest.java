package defar.socle.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockPart;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import defar.socle.essai.AuthentificationEssai;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;

/** Habillage HTTP de l'API : authentification Basic du mode essai, corps, paramètres, fichiers, réponses. */
class ControleurApiTest {

    private static SocleDeTest socle;
    private static MockMvc http;

    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.gestionSalles(new Ilots(List.of()));
        http = MockMvcBuilders.standaloneSetup(new ControleurApi(socle.routeur, new AuthentificationEssai())).build();
    }

    @AfterAll
    static void arreter() {
        if (socle != null) {
            socle.close();
        }
    }

    private static String basic(String persona) {
        return "Basic " + Base64.getEncoder().encodeToString((persona + ":ignore").getBytes(StandardCharsets.UTF_8));
    }

    @Test
    void lAuthentificationBasicDesigneUnPersonaParSonNomOuSonIdentifiantDeConnexion() throws Exception {
        http.perform(get("/api/meta/session").header(HttpHeaders.AUTHORIZATION, basic("awa"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.login").value("A001"));
        http.perform(get("/api/meta/session").header(HttpHeaders.AUTHORIZATION, basic("A003"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value("fatou"));
        http.perform(get("/api/meta/session")).andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, "Basic realm=\"essai\", charset=\"UTF-8\""))
                .andExpect(content().contentType("application/problem+json;charset=utf-8"))
                .andExpect(jsonPath("$.code").value("unauthenticated"));
        MockHttpServletRequest sansNom = new MockHttpServletRequest();
        sansNom.addHeader(HttpHeaders.AUTHORIZATION, "Basic " + Base64.getEncoder().encodeToString(":x".getBytes(StandardCharsets.UTF_8)));
        assertNull(new AuthentificationEssai().identifiant(sansNom));
    }

    @Test
    void lesParametresSeLisentCommeURLSearchParams() throws Exception {
        assertEquals(Map.of("q", "bâtiment b", "sort", "-nom", "vide", ""), ControleurApi.parametres("q=b%C3%A2timent+b&sort=nom&sort=-nom&vide"));
        http.perform(get(URI.create("/api/data/reservations/Salle?q=B%C3%A2timent+B&sort=-nom")).header(HttpHeaders.AUTHORIZATION, basic("awa")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].nom").value("Teranga")).andExpect(jsonPath("$.total").value(2));
    }

    @Test
    void unCorpsIllisibleEstRefuseEtUneSuppressionNARienACorps() throws Exception {
        http.perform(post("/api/data/reservations/TypeSalle").header(HttpHeaders.AUTHORIZATION, basic("fatou"))
                .contentType(MediaType.APPLICATION_JSON).content("{ pas du json")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("corps JSON illisible"));
        MvcResult creee = http.perform(post("/api/data/reservations/TypeSalle").header(HttpHeaders.AUTHORIZATION, basic("fatou"))
                .contentType(MediaType.APPLICATION_JSON).content("{\"code\":\"AMPHI\",\"libelle\":\"Amphithéâtre\"}"))
                .andExpect(status().isCreated()).andExpect(content().contentType("application/json;charset=utf-8")).andReturn();
        String id = (String) ((Map<?, ?>) Json.lire(creee.getResponse().getContentAsString(StandardCharsets.UTF_8))).get("id");
        MvcResult supprimee = http.perform(delete("/api/data/reservations/TypeSalle/" + id).header(HttpHeaders.AUTHORIZATION, basic("fatou")))
                .andExpect(status().isNoContent()).andReturn();
        assertEquals(0, supprimee.getResponse().getContentAsByteArray().length);
    }

    @Test
    void unFichierSeDeposeEnMultipartEtSeTelecharge() throws Exception {
        MvcResult depose = http.perform(multipart("/api/files").part(fichier("plan de salle.png", MediaType.IMAGE_PNG, "image")).part(champs())
                .header(HttpHeaders.AUTHORIZATION, basic("fatou")))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.name").value("plan de salle.png")).andExpect(jsonPath("$.size").value(5)).andReturn();
        String id = (String) ((Map<?, ?>) Json.lire(depose.getResponse().getContentAsString(StandardCharsets.UTF_8))).get("id");
        http.perform(get("/api/files/" + id).header(HttpHeaders.AUTHORIZATION, basic("fatou"))).andExpect(status().isOk())
                .andExpect(content().contentType("image/png")).andExpect(content().bytes("image".getBytes(StandardCharsets.UTF_8)))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, "inline; filename*=UTF-8''plan%20de%20salle.png"));
        http.perform(multipart("/api/files").part(fichier("notes.txt", MediaType.TEXT_PLAIN, "x")).part(champs())
                .header(HttpHeaders.AUTHORIZATION, basic("fatou")))
                .andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.errors[0].code").value("format"));
    }

    private static MockPart fichier(String nom, MediaType type, String contenu) {
        MockPart partie = new MockPart("file", nom, contenu.getBytes(StandardCharsets.UTF_8));
        partie.getHeaders().setContentType(type);
        return partie;
    }

    /** Champs entity et attribute du dépôt : ils contrôlent accept et maxSize. */
    private static MockPart[] champs() {
        return new MockPart[] {new MockPart("entity", "reservations:Salle".getBytes(StandardCharsets.UTF_8)),
                new MockPart("attribute", "photo".getBytes(StandardCharsets.UTF_8))};
    }

    @Test
    void laSondeDeSanteRepondSansAuthentification() throws Exception {
        http.perform(get("/sante")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("UP"));
    }

    /** docs/contrat-api.md, « Fichiers de l'interface web » (écart 53 de dotnet-react) : sans icône, 204 sans contenu. */
    @Test
    void lIconeAbsenteRepond204SansContenu() throws Exception {
        MvcResult icone = http.perform(get("/favicon.ico")).andExpect(status().isNoContent()).andReturn();
        assertEquals(0, icone.getResponse().getContentAsByteArray().length);
    }

    /**
     * docs/contrat-api.md, « Authentification », résolution d'une requête (écart 42 de dotnet-react) : le corps
     * est lu avant tout, un corps illisible ou fait de blancs vaut 400 même sur un chemin inconnu ou sans
     * authentification.
     */
    @Test
    void unCorpsIllisibleOuBlancVaut400AvantLaResolution() throws Exception {
        for (String corps : List.of("{ pas du json", "   ", "\n\t ")) {
            http.perform(post("/api/inconnu").header(HttpHeaders.AUTHORIZATION, basic("fatou")).contentType(MediaType.APPLICATION_JSON).content(corps))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("corps JSON illisible"));
            http.perform(post("/api/data/reservations/TypeSalle").contentType(MediaType.APPLICATION_JSON).content(corps))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("corps JSON illisible"));
            http.perform(post("/api/meta/public").contentType(MediaType.APPLICATION_JSON).content(corps))
                    .andExpect(status().isBadRequest());
        }
        // Un corps vide reste un corps absent : la résolution suit son cours.
        http.perform(post("/api/inconnu").header(HttpHeaders.AUTHORIZATION, basic("fatou"))).andExpect(status().isNotFound());
    }
}
