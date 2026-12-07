package defar.socle.api;

import static defar.socle.api.SocleDeTest.items;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import defar.socle.ilots.Ilots;
import defar.socle.json.Json;

/**
 * Caractère NUL (U+0000) reçu par l'API (docs/contrat-api.md, « Textes » et « Lecture du paramètre
 * {@code filter} ») : PostgreSQL le refuse dans un texte, il ne doit donc jamais être lié en paramètre (sinon
 * {@code 500}). Une recherche {@code q} qui le contient ne trouve rien ; un {@code filter} qui en contient est
 * refusé à sa lecture ({@code 400}) ; un texte écrit qui en contient est une erreur {@code format}
 * ({@code 422}) ; un nom de fichier déposé aussi ({@code 400}).
 */
class CaractereNulTest {

    private static final String S = "/api/data/reservations/Salle";

    private static SocleDeTest socle;

    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.gestionSalles(new Ilots(List.of()));
    }

    @AfterAll
    static void arreter() {
        if (socle != null) {
            socle.close();
        }
    }

    private static Map<String, Object> nom() {
        return Map.of("var", "nom");
    }

    private static Map<?, ?> refus(Reponse reponse, int statut, String code, String detail) {
        assertEquals(statut, reponse.statut(), () -> Json.ecrire(reponse.corps()));
        Map<?, ?> corps = (Map<?, ?>) reponse.corps();
        assertEquals(code, corps.get("code"), () -> Json.ecrire(corps));
        if (detail != null) {
            assertEquals(detail, corps.get("detail"), () -> Json.ecrire(corps));
        }
        return corps;
    }

    private static void erreurDeFormatSurLeNom(Object corps) {
        String json = Json.ecrire(corps);
        assertTrue(json.contains("\"path\":\"nom\",\"code\":\"format\""), json);
    }

    @Test
    void laRechercheSimpleNeTrouveRien() {
        for (String q : List.of("\u0000", "a\u0000", "Bao\u0000bab")) {
            Reponse reponse = socle.lire(S, "fatou", Map.of("q", q));
            assertEquals(200, reponse.statut(), () -> Json.ecrire(reponse.corps()));
            assertEquals(List.of(), items(reponse));
        }
        assertEquals(1, items(socle.lire(S, "fatou", Map.of("q", "baobab"))).size(), "témoin");
    }

    @Test
    void unFiltreQuiEnContientEstRefuseALaLecture() {
        List<Object> filtres = List.of(
                Map.of("==", List.of(nom(), "\u0000")),
                Map.of("!=", List.of(nom(), "Baobab\u0000")),
                Map.of("in", List.of("Bao\u0000", nom())),
                Map.of("in", List.of(nom(), List.of("Baobab", "Teranga\u0000"))),
                Map.of("<", List.of(nom(), "Fromager\u0000z")),
                Map.of("var", "no\u0000m"),
                Map.of("==\u0000", List.of(nom(), "Baobab")));
        for (Object filtre : filtres) {
            refus(socle.lire(S, "fatou", Map.of("filter", Json.ecrire(filtre))), 400, "bad-request", "filter : le caractère U+0000 n'est pas admis");
            refus(socle.lire(S + "/aggregate", "fatou", Map.of("measure", "count", "filter", Json.ecrire(filtre))), 400, "bad-request",
                    "filter : le caractère U+0000 n'est pas admis");
        }
        // Lu comme un filtre illisible : après l'entité inconnue.
        refus(socle.lire("/api/data/reservations/Inconnue", "fatou", Map.of("filter", Json.ecrire(Map.of("==", List.of(nom(), "\u0000"))))),
                404, "not-found", null);
    }

    @Test
    void unTexteEcritQuiEnContientEstUneErreurDeFormat() {
        Reponse creation = socle.appeler("POST", S, "fatou", Map.of("nom", "Sal\u0000le", "capacite", 4));
        erreurDeFormatSurLeNom(refus(creation, 422, "validation", null));

        Map<?, ?> baobab = (Map<?, ?>) items(socle.lire(S, "fatou", Map.of("q", "baobab"))).get(0);
        erreurDeFormatSurLeNom(refus(socle.appeler("PATCH", S + "/" + baobab.get("id"), "fatou", Map.of("nom", "Baobab\u0000")), 422, "validation", null));

        Reponse blanc = socle.appeler("POST", S + "/validate", "fatou", Map.of("nom", "\u0000"));
        assertEquals(200, blanc.statut(), () -> Json.ecrire(blanc.corps()));
        erreurDeFormatSurLeNom(blanc.corps());
    }

    @Test
    void unNomDeFichierQuiEnContientEstRefuse() {
        Map<String, Object> depot = new LinkedHashMap<>();
        depot.put("name", "plan\u0000.png");
        depot.put("contentType", "image/png");
        depot.put("content", Base64.getEncoder().encodeToString("image".getBytes(StandardCharsets.UTF_8)));
        refus(socle.appeler("POST", "/api/files", "fatou", depot), 400, "bad-request", null);
    }
}
