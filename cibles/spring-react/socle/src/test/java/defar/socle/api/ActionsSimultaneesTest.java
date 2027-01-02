package defar.socle.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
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
import defar.socle.ilots.IlotCalcul;
import defar.socle.ilots.IlotFiltre;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.Modele;

/**
 * Plusieurs personnes à la fois autour d'une action ({@code docs/cibles/spring-react.md}, « Actions métier ») : deux
 * approbations sur la même ligne budgétaire ne dépassent jamais le disponible, et rien de ce qu'écrit l'une ou l'autre
 * n'est perdu.
 */
class ActionsSimultaneesTest {

    private static final String DEMANDE = "/api/data/achats/DemandeAchat";
    private static final String LIGNE = "2027-ETU-INFO";
    private static final int ESSAIS = 12;

    /** Partie codée sans rapport avec les actions : le besoin est toujours assez lointain. */
    @Ilot("achats:entities.DemandeAchat.attributes.joursOuvresAvantBesoin")
    static final class JoursOuvres implements IlotCalcul {
        @Override
        public Object calculer(ContexteIlot contexte) {
            return 20;
        }
    }

    /** De même : un responsable lit toutes les demandes. */
    @Ilot("achats:roles.responsable.DemandeAchat")
    static final class ToutesLesDemandes implements IlotFiltre {
        @Override
        public Object filtrer(ContexteIlot contexte) {
            return true;
        }
    }

    private static SocleDeTest socle;

    @BeforeAll
    @SuppressWarnings("unchecked")
    static void demarrer() {
        Map<String, Object> modele = (Map<String, Object>) ActionsALEssaiTest.lire("actions-achats/modele.json");
        socle = SocleDeTest.de("actions-achats", ActionsALEssaiTest.modele(modele), new Ilots(List.of(new JoursOuvres(), new ToutesLesDemandes(), new ProcessusTest.Responsable())));
    }

    @AfterAll
    static void arreter() {
        if (socle != null) {
            socle.close();
        }
    }

    /** La ligne du service des études porte 2 250 000 engagés : 750 000 restent disponibles. */
    @BeforeEach
    void reinitialiser() {
        ok(socle.appeler("POST", "/api/essai/reinitialiser", null, null));
        assertEquals(1, executer("UPDATE %s SET dotation = 3000000 WHERE code = '" + LIGNE + "'", "budget:LigneBudgetaire"));
    }

    private static Reponse ok(Reponse r) {
        assertTrue(r.statut() < 300, () -> r.statut() + " " + Json.ecrire(r.corps()));
        return r;
    }

    /** Demande d'Awa de 600 000, visée par son chef : il ne reste que l'accord de Mariama. */
    private String demande(String objet) {
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put("objet", objet);
        corps.put("categorie", socle.id("achats:CategorieAchat", "INFO"));
        corps.put("dateBesoin", "2027-02-01");
        corps.put("lignes", List.of(Map.of("designation", "Écran 27 pouces", "quantite", 2, "prixUnitaire", 300000)));
        String id = (String) SocleDeTest.valeur(ok(socle.appeler("POST", DEMANDE, "awa", corps)), "id");
        ok(socle.appeler("POST", DEMANDE + "/" + id + "/transitions/soumettre", "awa", Map.of()));
        ok(viser("moussa", id));
        return id;
    }

    private Reponse viser(String persona, String id) {
        return socle.appeler("POST", DEMANDE + "/" + id + "/transitions/viser", persona, Map.of());
    }

    private String statut(String id) {
        return (String) SocleDeTest.valeur(ok(socle.lire(DEMANDE + "/" + id, "mariama")), "statut");
    }

    private Map<?, ?> ligne() {
        return (Map<?, ?>) ok(socle.lire("/api/data/budget/LigneBudgetaire/" + socle.id("budget:LigneBudgetaire", LIGNE), "mariama")).corps();
    }

    private static String table(String ref) {
        Modele modele = socle.moteur.modele();
        return Nommage.citer(socle.schema()) + "." + Nommage.citer(Nommage.table(modele.entite(ref)));
    }

    private static int executer(String sql, String ref) {
        try (Connection c = DriverManager.getConnection(BaseDeTest.adresseOuIgnorer()); Statement s = c.createStatement()) {
            return s.executeUpdate(sql.formatted(table(ref)));
        } catch (SQLException e) {
            throw new IllegalStateException(e);
        }
    }

    @Test
    void deuxApprobationsSimultaneesNeDepassentJamaisLeDisponible() throws Exception {
        for (int essai = 1; essai <= ESSAIS; essai++) {
            reinitialiser();
            List<String> demandes = List.of(demande("Écrans un"), demande("Écrans deux"));
            CyclicBarrier depart = new CyclicBarrier(2);
            List<CompletableFuture<Reponse>> envois = demandes.stream().map(id -> CompletableFuture.supplyAsync(() -> {
                try {
                    depart.await(10, TimeUnit.SECONDS);
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
                return viser("mariama", id);
            })).toList();
            Reponse premiere = envois.get(0).get(30, TimeUnit.SECONDS);
            Reponse seconde = envois.get(1).get(30, TimeUnit.SECONDS);
            assertEquals(List.of(200, 409), Stream.of(premiere, seconde).map(Reponse::statut).sorted().toList(),
                    "essai " + essai + " : " + Json.ecrire(premiere.corps()) + Json.ecrire(seconde.corps()));
            SocleDeTest.refus(premiere.statut() == 409 ? premiere : seconde, 409, "action-refused", "Le budget disponible ne suffit pas");
            assertEquals(1, demandes.stream().filter(id -> statut(id).equals("APPROUVEE")).count());
            assertEquals(150000, ((Number) ligne().get("disponible")).intValue());
        }
    }

    /** Une dotation baissée par une autre personne, pas encore enregistrée : l'action attend, puis juge la nouvelle. */
    @Test
    void uneFicheTrouveeEstJugeeApresLaSaisieEnCours() throws Exception {
        String id = demande("Écrans");
        try (Connection autre = DriverManager.getConnection(BaseDeTest.adresseOuIgnorer()); Statement s = autre.createStatement()) {
            autre.setAutoCommit(false);
            s.executeUpdate("UPDATE " + table("budget:LigneBudgetaire") + " SET dotation = 2300000, " + Nommage.citer(Nommage.VERSION) + " = "
                    + Nommage.citer(Nommage.VERSION) + " + 1 WHERE code = '" + LIGNE + "'");
            CompletableFuture<Reponse> accord = CompletableFuture.supplyAsync(() -> viser("mariama", id));
            assertThrows(TimeoutException.class, () -> accord.get(700, TimeUnit.MILLISECONDS));
            autre.commit();
            SocleDeTest.refus(accord.get(30, TimeUnit.SECONDS), 409, "action-refused", "Le budget disponible ne suffit pas");
        }
        assertEquals("SOUMISE", statut(id));
    }

    /** La demande change pendant son accord : l'acte entier est rejoué sur la demande à jour, aucune écriture n'est perdue. */
    @Test
    void unActeContrarieEstRejoueSurLesDonneesAJour() throws Exception {
        String id = demande("Écrans");
        try (Connection autre = DriverManager.getConnection(BaseDeTest.adresseOuIgnorer()); Statement s = autre.createStatement()) {
            autre.setAutoCommit(false);
            s.executeUpdate("UPDATE " + table("achats:DemandeAchat") + " SET objet = 'Écrans et câbles', " + Nommage.citer(Nommage.VERSION) + " = "
                    + Nommage.citer(Nommage.VERSION) + " + 1 WHERE " + Nommage.citer(Nommage.ID) + " = '" + id + "'");
            CompletableFuture<Reponse> accord = CompletableFuture.supplyAsync(() -> viser("mariama", id));
            assertThrows(TimeoutException.class, () -> accord.get(700, TimeUnit.MILLISECONDS));
            autre.commit();
            ok(accord.get(30, TimeUnit.SECONDS));
        }
        Map<?, ?> demande = (Map<?, ?>) ok(socle.lire(DEMANDE + "/" + id, "mariama")).corps();
        assertEquals("APPROUVEE", demande.get("statut"));
        assertEquals("Écrans et câbles", demande.get("objet"));
        List<?> engagements = SocleDeTest.items(socle.lire("/api/data/budget/Engagement", "mariama", Map.of("size", "100")));
        assertEquals(1, engagements.stream().filter(e -> "Écrans et câbles".equals(((Map<?, ?>) e).get("objet"))).count(), () -> Json.ecrire(engagements));
    }

    /** Le même accord envoyé deux fois en même temps : un seul passe, un seul engagement. */
    @Test
    void leMemeAccordDeuxFoisNEngageQuUneFois() throws Exception {
        String id = demande("Écrans");
        List<CompletableFuture<Reponse>> envois = Stream.of(1, 2).map(n -> CompletableFuture.supplyAsync(() -> viser("mariama", id))).toList();
        int reussis = 0;
        for (CompletableFuture<Reponse> envoi : envois) {
            Reponse reponse = envoi.get(30, TimeUnit.SECONDS);
            reussis += reponse.statut() == 200 ? 1 : 0;
            assertTrue(reponse.statut() < 500, () -> Json.ecrire(reponse.corps()));
        }
        assertEquals(1, reussis);
        assertEquals(150000, ((Number) ligne().get("disponible")).intValue());
    }
}
