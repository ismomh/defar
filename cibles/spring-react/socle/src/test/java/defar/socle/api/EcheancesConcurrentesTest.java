package defar.socle.api;

import static defar.socle.api.SocleDeTest.items;
import static org.junit.jupiter.api.Assertions.assertEquals;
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

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Nommage;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;

/**
 * Échéances sous concurrence (défaut D19 relevé sur la cible dotnet-react, sondé ici) : une transaction qui
 * verrouille plusieurs circuits l'un après l'autre (une réaction qui annule plusieurs réservations), dans un autre
 * ordre que les rangs, pendant que les échéances passent. Sur dotnet-react, les échéances verrouillaient tous les
 * circuits ouverts d'un coup en attendant les verrous : interblocage (40P01). Ici, elles les prennent par
 * {@code FOR UPDATE SKIP LOCKED} : elles n'attendent jamais un circuit tenu ailleurs, le laissent au passage suivant,
 * et l'autre transaction attend seulement leur fin. Pas d'interblocage ; la relance sautée part au passage suivant.
 */
class EcheancesConcurrentesTest {

    private static final String R = "/api/data/reservations/Reservation";
    private static final String VERROU = "SELECT 1 FROM \"defar_approbation\" WHERE \"enregistrement\" = ?::uuid AND \"statut\" = 'open' FOR UPDATE";

    private static SocleDeTest socle;

    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.gestionSalles(new Ilots(List.of(new ProcessusTest.Responsable())));
    }

    @AfterAll
    static void arreter() {
        if (socle != null) {
            socle.close();
        }
    }

    private String ancien;

    @BeforeEach
    void reinitialiser() {
        Reponse remise = socle.appeler("POST", "/api/essai/reinitialiser", null, null);
        assertEquals(200, remise.statut());
        ancien = (String) SocleDeTest.valeur(remise, "refs.point-projet.id");
    }

    private String soumise(String objet) {
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put("objet", objet);
        corps.put("debut", "2027-01-12T09:00");
        corps.put("fin", "2027-01-12T10:30");
        corps.put("participants", 12);
        corps.put("salle", socle.id("reservations:Salle", "Baobab"));
        Reponse creee = socle.appeler("POST", R, "awa", corps);
        assertEquals(201, creee.statut(), () -> Json.ecrire(creee.corps()));
        String id = (String) SocleDeTest.valeur(creee, "id");
        Reponse soumise = socle.appeler("POST", R + "/" + id + "/transitions/soumettre", "awa", null);
        assertEquals(200, soumise.statut(), () -> Json.ecrire(soumise.corps()));
        return id;
    }

    private List<Object> relancees() {
        return items(socle.lire("/api/essai/notifications", null)).stream().map(n -> (Map<?, ?>) n)
                .filter(n -> "approval-reminder".equals(n.get("template"))).map(n -> n.get("record")).map(Object.class::cast).toList();
    }

    @Test
    void lesEcheancesNInterbloquentPasAvecUneTransactionSurPlusieursCircuits() throws Exception {
        // Deux circuits ouverts : celui de « point-projet » (jeu d'essai, rang le plus bas) et un nouveau.
        String nouveau = soumise("Revue d'architecture");
        try (Connection autre = DriverManager.getConnection(BaseDeTest.adresseOuIgnorer())) {
            autre.setAutoCommit(false);
            try (Statement s = autre.createStatement()) {
                s.execute("SET search_path TO " + Nommage.citer(socle.schema()));
                s.execute("SET lock_timeout = '20s'");
            }
            // L'autre transaction verrouille d'abord le circuit le plus récent…
            try (PreparedStatement verrou = autre.prepareStatement(VERROU)) {
                verrou.setString(1, nouveau);
                verrou.executeQuery().close();
            }
            // … pendant que les échéances passent (deux jours plus tard : les deux relances sont dues)…
            CompletableFuture<Reponse> echeances = CompletableFuture.supplyAsync(
                    () -> socle.appeler("POST", "/api/essai/horloge", null, Map.of("avancer", "P2DT1H")));
            Thread.sleep(400);
            // … puis le plus ancien : avec des échéances qui attendraient chaque verrou, l'une des deux transactions
            // serait tuée par PostgreSQL (40P01).
            try (PreparedStatement verrou = autre.prepareStatement(VERROU)) {
                verrou.setString(1, ancien);
                verrou.executeQuery().close();
            }
            autre.commit();
            assertEquals(200, echeances.get(30, TimeUnit.SECONDS).statut());
        }
        // Le circuit tenu par l'autre transaction a été laissé au passage suivant.
        List<Object> premierPassage = relancees();
        assertTrue(premierPassage.contains(ancien) && !premierPassage.contains(nouveau), () -> "relances : " + premierPassage);
        // Passage suivant (une minute plus tard, comme la reprise périodique) : la relance due part.
        assertEquals(200, socle.appeler("POST", "/api/essai/horloge", null, Map.of("avancer", "PT1M")).statut());
        List<Object> ensuite = relancees();
        assertTrue(ensuite.contains(ancien) && ensuite.contains(nouveau), () -> "relances : " + ensuite);
        assertEquals(2, ensuite.size(), () -> "une relance par circuit : " + ensuite);
    }
}
