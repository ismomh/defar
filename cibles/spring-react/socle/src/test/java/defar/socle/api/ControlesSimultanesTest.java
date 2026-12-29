package defar.socle.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.stream.Stream;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Nommage;
import defar.socle.ilots.ContexteIlot;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotValidation;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;

/**
 * Deux écritures simultanées jugées l'une d'après l'autre ({@code docs/cibles/spring-react.md}, « Contrôles qui lisent
 * d'autres enregistrements ») : sans verrou, deux réservations du même créneau passaient toutes les deux.
 */
class ControlesSimultanesTest {

    private static final String R = "/api/data/reservations/Reservation";
    private static final int ESSAIS = 15;

    /** Même lecture que l'implémentation livrée de la règle ; la courte attente élargit la fenêtre du défaut. */
    @Ilot("reservations:rules.pasDeChevauchement")
    static final class SalleLibre implements IlotValidation {
        @Override
        public boolean valider(ContexteIlot contexte) {
            Map<String, Object> r = contexte.enregistrement();
            boolean libre = contexte.donnees().compter("Reservation", Map.of("and", List.of(
                    Map.of("!=", List.of(Map.of("var", "id"), r.get("id"))),
                    Map.of("==", List.of(Map.of("var", "salle"), ((Map<?, ?>) r.get("salle")).get("id"))),
                    Map.of("<", List.of(Map.of("var", "debut"), r.get("fin"))),
                    Map.of(">", List.of(Map.of("var", "fin"), r.get("debut")))))) == 0;
            try {
                Thread.sleep(30);
            } catch (InterruptedException e) {
                throw new IllegalStateException(e);
            }
            return libre;
        }
    }

    private static SocleDeTest socle;

    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.gestionSalles(new Ilots(List.of(new SalleLibre())));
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

    private Reponse reserver(String persona, int jour) {
        String date = "2027-03-%02d".formatted(jour);
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put("objet", "Atelier");
        corps.put("debut", date + "T09:00");
        corps.put("fin", date + "T10:00");
        corps.put("participants", 3);
        corps.put("salle", socle.id("reservations:Salle", "Baobab"));
        return socle.appeler("POST", R, persona, corps);
    }

    @Test
    void deuxReservationsSimultaneesDuMemeCreneauNePassentJamaisToutesLesDeux() throws Exception {
        for (int essai = 1; essai <= ESSAIS; essai++) {
            int jour = essai;
            CyclicBarrier depart = new CyclicBarrier(2);
            List<CompletableFuture<Reponse>> envois = Stream.of("awa", "fatou").map(persona -> CompletableFuture.supplyAsync(() -> {
                try {
                    depart.await(10, TimeUnit.SECONDS);
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
                return reserver(persona, jour);
            })).toList();
            List<Integer> statuts = Stream.of(envois.get(0).get(30, TimeUnit.SECONDS), envois.get(1).get(30, TimeUnit.SECONDS))
                    .map(Reponse::statut).sorted().toList();
            assertEquals(List.of(201, 422), statuts, "essai " + essai);
        }
    }

    @Test
    void unControleSansLectureNAttendPas() throws Exception {
        try (Connection autre = DriverManager.getConnection(BaseDeTest.adresseOuIgnorer()); Statement s = autre.createStatement()) {
            autre.setAutoCommit(false);
            s.execute("SET search_path TO " + Nommage.citer(socle.schema()));
            s.execute("SELECT pg_advisory_xact_lock(hashtext('defar-controles'), hashtext(current_schema()))");
            // Une salle n'a aucune règle qui lise d'autres enregistrements : elle s'écrit tout de suite.
            Reponse salle = CompletableFuture.supplyAsync(() -> socle.appeler("POST", "/api/data/reservations/Salle", "fatou",
                    Map.of("nom", "Teck", "capacite", 8, "type", socle.id("reservations:TypeSalle", "REUNION")))).get(10, TimeUnit.SECONDS);
            assertEquals(201, salle.statut(), () -> Json.ecrire(salle.corps()));
            // Une réservation attend la fin de l'autre contrôle, puis passe.
            CompletableFuture<Reponse> reservation = CompletableFuture.supplyAsync(() -> reserver("awa", 20));
            assertThrows(TimeoutException.class, () -> reservation.get(700, TimeUnit.MILLISECONDS));
            autre.commit();
            assertEquals(201, reservation.get(30, TimeUnit.SECONDS).statut());
        }
    }
}
