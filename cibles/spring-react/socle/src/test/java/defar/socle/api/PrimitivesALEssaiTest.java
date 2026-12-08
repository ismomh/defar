package defar.socle.api;

import static defar.socle.api.SocleDeTest.items;
import static defar.socle.api.SocleDeTest.refus;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.Modeles;

/**
 * Primitives d'exécution à l'essai, par l'API (docs/contrat-api.md, routes d'essai ; docs/execution.md,
 * « Minuteurs », « Appels sortants », « Passage à l'essai ») : application d'épreuve des primitives.
 */
class PrimitivesALEssaiTest {

    private static final String R = "/api/data/fournitures/DemandeFourniture";

    private static SocleDeTest socle;

    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.de("epreuve-primitives", Modeles.epreuvePrimitives(), new Ilots(List.of()));
    }

    @AfterAll
    static void arreter() {
        if (socle != null) {
            socle.close();
        }
    }

    @BeforeEach
    void reinitialiser() {
        assertEquals(200, socle.appeler("POST", "/api/essai/reinitialiser", null, null).statut());
    }

    private Map<?, ?> minuteur(String id) {
        return items(socle.lire("/api/essai/minuteurs", null)).stream().map(m -> (Map<?, ?>) m).filter(m -> id.equals(m.get("id"))).findFirst().orElseThrow();
    }

    private String demandeSoumise(String article) {
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put("article", article);
        corps.put("quantite", 5);
        corps.put("dateBesoin", "2027-01-15");
        Reponse creee = socle.appeler("POST", R, "awa", corps);
        assertEquals(201, creee.statut(), () -> Json.ecrire(creee.corps()));
        String id = (String) valeur(creee, "id");
        Reponse soumise = socle.appeler("POST", R + "/" + id + "/transitions/soumettre", "awa", null);
        assertEquals(200, soumise.statut(), () -> Json.ecrire(soumise.corps()));
        return id;
    }

    @Test
    void lesMinuteursSontInitialisesSansExecutionPuisPassentAvecLHorloge() {
        // Jeu d'essai : lundi 4 janvier 2027 à 08:00 ; le rappel du lundi 08:00 vient de passer, sans exécution.
        Map<?, ?> rappel = minuteur("fournitures:commander-fournitures/rappel");
        assertEquals(0, rappel.get("runs"));
        assertEquals("2027-01-04T07:00:00Z", rappel.get("last"));
        assertEquals("2027-01-11T07:00:00Z", rappel.get("next"));
        // Une semaine plus tard : une exécution, la notification de l'acheteuse.
        assertEquals(200, socle.appeler("POST", "/api/essai/horloge", null, Map.of("avancer", "P7D")).statut());
        assertEquals(1, minuteur("fournitures:commander-fournitures/rappel").get("runs"));
        assertEquals(1, minuteur("fournitures:demander-fournitures/classement").get("runs"), "les nuits manquées sont fusionnées en une exécution");
        assertTrue(items(socle.lire("/api/essai/notifications", null)).stream()
                .anyMatch(n -> "fournitures:rappel-hebdomadaire".equals(((Map<?, ?>) n).get("template"))));
        // L'horloge ramenée en arrière recale les minuteurs, sans exécution.
        assertEquals(200, socle.appeler("POST", "/api/essai/horloge", null, Map.of("instant", "2027-01-05T09:00")).statut());
        assertEquals("2027-01-04T07:00:00Z", minuteur("fournitures:commander-fournitures/rappel").get("last"));
        assertEquals(1, minuteur("fournitures:commander-fournitures/rappel").get("runs"));
    }

    @Test
    void unAppelSortantVaAuSimulateurEtSonResultatEstLivre() {
        // Le fournisseur est indisponible une fois, puis accepte (simulations remplacées pour ce cas).
        Map<String, Object> simulation = Map.of("fournitures:fournisseur", Map.of("passerCommande",
                List.of(Map.of("status", 503), Map.of("status", 201, "body", Map.of("numero", "CMD-9", "livraisonPrevue", "2027-01-20")))));
        assertEquals(200, socle.appeler("POST", "/api/essai/reinitialiser", null, Map.of("services", simulation)).statut());
        String id = demandeSoumise("Toner");
        Reponse commandee = socle.appeler("POST", R + "/" + id + "/transitions/commander", "fatou", null);
        assertEquals(200, commandee.statut(), () -> Json.ecrire(commandee.corps()));
        List<?> journal = items(socle.lire("/api/essai/appels", null));
        assertEquals(1, journal.size(), "première tentative faite pendant l'action, la suivante attend son délai");
        assertEquals("retrying", valeur(journal.get(0), "outcome"));
        assertEquals(503, valeur(journal.get(0), "status"));
        assertEquals("/commandes", valeur(journal.get(0), "path"));
        assertNull(valeur(socle.lire(R + "/" + id, "fatou"), "numeroCommande"));
        // Une minute plus tard, la tentative due part : succès, numéro rangé par la réaction.
        assertEquals(200, socle.appeler("POST", "/api/essai/horloge", null, Map.of("avancer", "PT1M")).statut());
        List<?> ensuite = items(socle.lire("/api/essai/appels", null));
        assertEquals(2, ensuite.size());
        assertEquals("succeeded", valeur(ensuite.get(1), "outcome"));
        assertEquals(valeur(ensuite.get(0), "key"), valeur(ensuite.get(1), "key"));
        assertEquals("CMD-9", valeur(socle.lire(R + "/" + id, "fatou"), "numeroCommande"));
        assertEquals(0, ((Number) valeur(socle.lire("/api/essai/echecs", null), "total")).intValue());
    }

    @Test
    void desSimulationsMalFormeesSontRefuseesSansRienReinitialiser() {
        String id = demandeSoumise("Agrafes");
        refus(socle.appeler("POST", "/api/essai/reinitialiser", null, Map.of("services", Map.of("fournitures:fournisseur",
                Map.of("passerCommande", Map.of("status", 99))))), 400, "bad-request", null);
        refus(socle.appeler("POST", "/api/essai/reinitialiser", null, Map.of("services", List.of())), 400, "bad-request", null);
        assertEquals(200, socle.lire(R + "/" + id, "awa").statut(), "rien n'a été réinitialisé");
    }

    @Test
    void lesTransitionsSystemeNeSontOffertesNiDecritesAPersonne() {
        String id = demandeSoumise("Classeurs");
        Map<?, ?> permises = (Map<?, ?>) valeur(socle.lire(R + "/" + id, "fatou"), "_allowed");
        assertEquals(List.of("commander"), permises.get("transitions"), () -> Json.ecrire(permises));
        assertFalse(Json.ecrire(permises).contains("rouvrir"), () -> Json.ecrire(permises));
        assertEquals(200, socle.appeler("POST", R + "/" + id + "/transitions/commander", "fatou", null).statut());
        // Commandée : « rouvrir » est possible dans cet état, mais réservée au système.
        assertFalse(Json.ecrire(valeur(socle.lire(R + "/" + id, "fatou"), "_allowed")).contains("rouvrir"));
        refus(socle.appeler("POST", R + "/" + id + "/transitions/rouvrir", "fatou", null), 403, "transition-forbidden", null);
        for (String persona : List.of("awa", "fatou")) {
            String openapi = Json.ecrire(socle.lire("/api/openapi.json", persona).corps());
            assertFalse(openapi.contains("/transitions/classer") || openapi.contains("/transitions/rouvrir"), "OpenAPI de " + persona);
        }
    }
}
