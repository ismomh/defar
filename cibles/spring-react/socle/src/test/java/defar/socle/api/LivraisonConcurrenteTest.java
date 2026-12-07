package defar.socle.api;

import static defar.socle.api.SocleDeTest.items;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.Statement;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Nommage;
import defar.socle.ilots.ContexteReaction;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotReaction;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;

/**
 * Livraison des événements sous concurrence (défaut D20 relevé sur la cible dotnet-react, sondé ici) :
 * {@code docs/execution.md}, « Événements » : un seul livreur à la fois, dans l'ordre d'émission. Avec
 * {@code FOR UPDATE SKIP LOCKED} seul, un second livreur sautait l'événement en cours de livraison et livrait le
 * suivant avant lui.
 */
class LivraisonConcurrenteTest {

    private static final String R = "/api/data/reservations/Reservation";

    /** Réaction au départ d'un agent : supprime ses brouillons (comme liberer-salles). */
    @Ilot("reservations:subscriptions.liberer-salles-agent-parti")
    static final class Liberer implements IlotReaction {
        @Override
        public void reagir(ContexteReaction contexte) {
            Map<String, Object> filtre = Map.of("and", List.of(Map.of("==", List.of(Map.of("var", "demandeur.matricule"), contexte.charge().get("matricule"))),
                    Map.of("==", List.of(Map.of("var", "statut"), "BROUILLON"))));
            for (Map<String, Object> brouillon : contexte.donnees().chercher("Reservation", filtre)) {
                contexte.donnees().supprimer("Reservation", (String) brouillon.get("id"));
            }
        }
    }

    private static SocleDeTest socle;

    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.gestionSalles(new Ilots(List.of(new Liberer())));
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

    private String brouillonDAwa() {
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put("objet", "Séminaire");
        corps.put("debut", "2027-01-13T09:00");
        corps.put("fin", "2027-01-13T10:00");
        corps.put("participants", 8);
        corps.put("salle", socle.id("reservations:Salle", "Baobab"));
        Reponse creee = socle.appeler("POST", R, "awa", corps);
        assertEquals(201, creee.statut(), () -> Json.ecrire(creee.corps()));
        return (String) valeur(creee, "id");
    }

    private Reponse emettre(String evenement, Map<String, Object> charge) {
        return socle.appeler("POST", "/api/essai/evenement", null, Map.of("event", evenement, "payload", charge));
    }

    @Test
    void unSecondLivreurAttendLePremierAuLieuDeLeDoubler() throws Exception {
        String id = brouillonDAwa();
        String table = Nommage.citer(Nommage.table(socle.moteur.modele().entite("reservations:Reservation")));
        try (Connection autre = DriverManager.getConnection(BaseDeTest.adresseOuIgnorer())) {
            autre.setAutoCommit(false);
            try (Statement s = autre.createStatement()) {
                s.execute("SET search_path TO " + Nommage.citer(socle.schema()));
            }
            // Une écriture en cours (un autre utilisateur, une autre instance) tient le brouillon d'Awa.
            try (PreparedStatement verrou = autre.prepareStatement("SELECT 1 FROM " + table + " WHERE \"id\" = ?::uuid FOR UPDATE")) {
                verrou.setString(1, id);
                verrou.executeQuery().close();
            }
            // Premier événement : Awa quitte l'organisation ; la réaction (supprimer son brouillon) attend le verrou.
            CompletableFuture<Reponse> premier = CompletableFuture.supplyAsync(() -> emettre("rh-socle:AgentParti", Map.of("matricule", "A001", "structure", "ETU")));
            Thread.sleep(400);
            // Second événement, émis après : il ne doit pas être livré avant le premier.
            CompletableFuture<Reponse> second = CompletableFuture.supplyAsync(() -> emettre("reservations:ReservationValidee",
                    Map.of("objet", "Grand oral", "participants", 30, "debut", "2027-01-20T09:00:00Z", "fin", "2027-01-20T10:00:00Z")));
            boolean livreAvant;
            try {
                second.get(1500, TimeUnit.MILLISECONDS);
                livreAvant = true;
            } catch (TimeoutException attendu) {
                livreAvant = false;
            }
            autre.commit();
            assertEquals(202, premier.get(30, TimeUnit.SECONDS).statut());
            assertEquals(202, second.get(30, TimeUnit.SECONDS).statut());
            assertFalse(livreAvant, "le second événement a été livré pendant que le premier attendait");
        }
        Reponse lu = socle.appeler("GET", R + "/" + id, "awa", null);
        assertEquals(404, lu.statut(), "le brouillon d'Awa est supprimé par la réaction");
        assertTrue(items(socle.lire("/api/essai/notifications", null)).stream().anyMatch(n -> "reservations:preparer-salle".equals(((Map<?, ?>) n).get("template"))));
        assertEquals(0, ((Number) valeur(socle.lire("/api/essai/echecs", null), "total")).intValue());
    }
}
