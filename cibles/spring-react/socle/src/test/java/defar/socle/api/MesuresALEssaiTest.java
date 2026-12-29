package defar.socle.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import defar.socle.expressions.Contexte;
import defar.socle.expressions.Evaluateur;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.ErreurModele;
import defar.socle.modele.Modeles;
import defar.socle.moteur.SondeDesMesures;

/**
 * Mesures d'autres enregistrements sur PostgreSQL (capacité {@code expressions/2}, docs/execution.md), sur le projet
 * d'épreuve {@code epreuve-regles} : ce que la base sait juger de la condition l'est dans la requête, avec le même
 * résultat qu'en mémoire ; deux écritures simultanées ne passent jamais toutes les deux un contrôle qu'elles violent ensemble.
 */
class MesuresALEssaiTest {

    private static final int ESSAIS = 14;
    private static SocleDeTest socle;

    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.de("epreuve-regles", Modeles.epreuveRegles(), new Ilots(List.of()));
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

    private static Object id(String entite, String nom) {
        return SocleDeTest.items(socle.lire("/api/data/vehicules/" + entite, "fatou")).stream().map(e -> (Map<?, ?>) e)
                .filter(e -> nom.equals(e.get("nom"))).findFirst().orElseThrow().get("id");
    }

    private static Reponse reserver(String persona, String debut, String fin) {
        return socle.appeler("POST", "/api/data/vehicules/Reservation", persona, Map.of("objet", "Sortie", "debut", debut, "fin", fin,
                "service", id("Service", "Logistique"), "vehicule", id("Vehicule", "Minibus")));
    }

    @Test
    void deuxReservationsSimultaneesDuMemeJourNePassentJamaisToutesLesDeux() throws Exception {
        for (int essai = 1; essai <= ESSAIS; essai++) {
            String jour = "2027-%02d-07".formatted(essai <= 7 ? essai + 5 : essai - 2);
            String annee = essai <= 7 ? jour : "2028" + jour.substring(4);
            CyclicBarrier depart = new CyclicBarrier(2);
            List<CompletableFuture<Reponse>> envois = Stream.of("awa", "fatou").map(persona -> CompletableFuture.supplyAsync(() -> {
                try {
                    depart.await(10, TimeUnit.SECONDS);
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
                return reserver(persona, annee, annee);
            })).toList();
            List<Integer> statuts = Stream.of(envois.get(0).get(30, TimeUnit.SECONDS), envois.get(1).get(30, TimeUnit.SECONDS))
                    .map(Reponse::statut).sorted().toList();
            assertEquals(List.of(201, 422), statuts, "essai " + essai + " (" + annee + ")");
        }
    }

    /** Chaque condition rend la même mesure que la base la juge, en partie, en entier ou pas du tout. */
    @Test
    void laBaseEtLaMemoireMesurentLaMemeChose() {
        assertEquals(201, reserver("awa", "2027-05-18", "2027-05-20").statut());
        Object minibus = id("Vehicule", "Minibus");
        Map<String, Object> soi = Map.of("id", minibus, "jour", "2027-05-01", "nom", " minibus", "un", Map.of("id", minibus), "liste", List.of(minibus));
        // condition, nombre attendu, la base compte-t-elle seule ?
        Object[][] cas = {
                {"true", 3, true},
                {"{\"==\":[{\"var\":\"vehicule\"},{\"self\":\"id\"}]}", 2, true},
                {"{\"==\":[{\"var\":\"vehicule\"},{\"self\":\"un\"}]}", 2, true},
                {"{\"!=\":[{\"var\":\"vehicule\"},{\"self\":\"absent\"}]}", 3, true},
                {"{\"and\":[{\"==\":[{\"var\":\"vehicule.nom\"},\"Minibus\"]},{\">=\":[{\"var\":\"debut\"},{\"startOf\":[\"month\",{\"self\":\"jour\"}]}]}]}", 1, true},
                {"{\"in\":[{\"var\":\"vehicule.id\"},{\"self\":\"liste\"}]}", 2, false},
                {"{\"and\":[{\"==\":[{\"var\":\"vehicule\"},{\"self\":\"id\"}]},{\">\":[{\"var\":\"joursOuvres\"},2]}]}", 1, false},
                {"{\"==\":[{\"normalize\":[{\"var\":\"vehicule.nom\"}]},{\"normalize\":[{\"self\":\"nom\"}]}]}", 2, false},
        };
        socle.moteur.magasin().lectureSurUneImage(() -> {
            Contexte contexte = SondeDesMesures.contexte(socle.moteur, soi);
            for (Object[] c : cas) {
                Object condition = Json.lire((String) c[0]);
                Object mesure = Evaluateur.evaluer(Map.of("measure", List.of("count", "vehicules:Reservation", condition)), contexte);
                assertEquals(((Integer) c[1]).longValue(), ((Number) mesure).longValue(), (String) c[0]);
                Object liste = Evaluateur.evaluer(Map.of("measure", List.of("list:id", "vehicules:Reservation", condition)), contexte);
                assertEquals(c[1], ((List<?>) liste).size(), (String) c[0]);
                Long compte = SondeDesMesures.compter(socle.moteur, "vehicules:Reservation", condition, soi);
                if ((Boolean) c[2]) {
                    assertNotNull(compte, (String) c[0]);
                } else {
                    assertNull(compte, (String) c[0]);
                }
            }
            return null;
        });
    }

    @Test
    void sansLaCapaciteLeModeleEstRefuse() throws IOException {
        try (InputStream flux = MesuresALEssaiTest.class.getResourceAsStream("/defar/epreuve-regles/modele.json")) {
            String modele = new String(flux.readAllBytes(), StandardCharsets.UTF_8).replace("\"expressions/2\"", "\"settings/1\"");
            ErreurModele refus = assertThrows(ErreurModele.class, () -> ChargeurModele.charger(new ByteArrayInputStream(modele.getBytes(StandardCharsets.UTF_8))));
            assertTrue(refus.getMessage().endsWith("expressions sans la capacité expressions/2 : datePart, endOf, measure, normalize, self, startOf, unique, workingDays"),
                    refus.getMessage());
        }
    }
}
