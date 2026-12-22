package defar.socle.processus;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import defar.socle.courriels.EnvoiSmtp;
import defar.socle.courriels.ReglagesCourriel;
import defar.socle.courriels.ServeurSmtpDeTest;
import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.modele.JeuDEssai;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;
import defar.socle.ilots.Ilots;
import defar.socle.moteur.Moteur;

/**
 * Envoi des courriels en production (docs/conception-courriels.md, C6 à C9) : deux instances de l'application sur la
 * même base et un serveur SMTP local. File écrite avec la notification, envoi unique, reprises, abandon, suivi.
 */
class CourrielsEnProductionTest {

    private static final String RAPPEL = "approval-requested";

    private String adresse;
    private String schema;
    private JdbcTemplate administration;
    private JdbcTemplate base;
    private ServeurSmtpDeTest serveur;
    private Moteur a;
    private Moteur b;

    @BeforeEach
    void installer() throws IOException {
        adresse = BaseDeTest.adresseOuIgnorer();
        schema = BaseDeTest.nouveauSchema();
        administration = new JdbcTemplate(new DriverManagerDataSource(adresse));
        administration.execute("CREATE SCHEMA " + Nommage.citer(schema));
        base = new JdbcTemplate(new DriverManagerDataSource(adresseDuSchema()));
        // Fiches des personnes : celles du jeu d'essai, chargées avant que l'application ne serve en production.
        Moteur essai = instance(JeuDEssai.charger(getClass().getResourceAsStream("/defar/gestion-salles/essai.json")));
        essai.magasin().recreerSchema();
        essai.chargement().reinitialiser(null, List.of());
        base.update("DELETE FROM \"defar_notification\"");
        a = instance(null);
        b = instance(null);
        serveur = new ServeurSmtpDeTest();
    }

    @AfterEach
    void supprimerLeSchema() throws IOException {
        if (serveur != null) {
            serveur.close();
        }
        if (administration != null) {
            administration.execute("DROP SCHEMA " + Nommage.citer(schema) + " CASCADE");
        }
    }

    private String adresseDuSchema() {
        return adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + schema;
    }

    private Moteur instance(JeuDEssai essai) {
        Modele modele = Modeles.gestionSalles();
        DriverManagerDataSource source = new DriverManagerDataSource(adresseDuSchema());
        Magasin magasin = new Magasin(new JdbcTemplate(source), new DataSourceTransactionManager(source), modele);
        return new Moteur(modele, magasin, new Ilots(List.of()), MoteurDeProcessus::new, essai);
    }

    private ReglagesCourriel reglages() {
        return ReglagesCourriel.lire(Map.of("DEFAR_COURRIEL_SERVEUR", "127.0.0.1", "DEFAR_COURRIEL_PORT", String.valueOf(serveur.port()),
                "DEFAR_COURRIEL_CHIFFREMENT", "aucun", "DEFAR_COURRIEL_EXPEDITEUR", "defar@exemple.org", "DEFAR_COURRIEL_DEBIT", "600")::get,
                "https://salles.exemple.org");
    }

    private ExpediteurDeCourriels expediteur(Moteur moteur) {
        return new ExpediteurDeCourriels(moteur, reglages());
    }

    private static void notifier(Moteur moteur, String login) {
        moteur.transaction(() -> {
            ((MoteurDeProcessus) moteur.processus()).notifications().notifier(login, RAPPEL, Map.of(), null, null, Map.of("_step", "Chef"));
            return null;
        });
    }

    private Map<String, Object> ligne() {
        return base.queryForMap("SELECT * FROM \"defar_courriel\"");
    }

    private void rendreDu() {
        base.update("UPDATE \"defar_courriel\" SET \"prochaine\" = now() - interval '1 second'");
    }

    @Test
    void sansServeurRienNEstMisEnFile() {
        ExpediteurDeCourriels inactif = new ExpediteurDeCourriels(a, null);
        notifier(a, "A001");
        assertFalse(inactif.active());
        assertEquals(0L, base.queryForObject("SELECT count(*) FROM \"defar_courriel\"", Long.class));
        assertEquals(1L, base.queryForObject("SELECT count(*) FROM \"defar_notification\"", Long.class));
        inactif.start();
        assertFalse(inactif.isRunning());
    }

    @Test
    void leCourrielSuitLaTransactionDeSaNotification() {
        ExpediteurDeCourriels e = expediteur(a);
        assertThrows(IllegalArgumentException.class, () -> a.transaction(() -> {
            ((MoteurDeProcessus) a.processus()).notifications().notifier("A001", RAPPEL, Map.of(), null, null, Map.of());
            throw new IllegalArgumentException("écriture annulée");
        }));
        assertNull(e.envoyerUn(), "l'écriture annulée n'annonce rien");
        notifier(a, "A001");
        assertEquals(EnvoiSmtp.Issue.ENVOYE, e.envoyerUn());
        assertNull(e.envoyerUn());
        assertEquals("awa.diop@exemple.org", serveur.recus.get(0).destinataire());
        String id = base.queryForObject("SELECT \"id\"::text FROM \"defar_notification\"", String.class);
        assertTrue(serveur.recus.get(0).brut().contains("<" + id + "@exemple.org>"));
        assertEquals("envoye", ligne().get("etat"));
        assertNotNull(ligne().get("termine_le"));
        assertFalse(ligne().toString().contains("exemple.org"), "ni adresse ni texte dans la file");
    }

    @Test
    void deuxInstancesEnvoientChaqueCourrielUneFois() throws Exception {
        ExpediteurDeCourriels ea = expediteur(a);
        ExpediteurDeCourriels eb = expediteur(b);
        for (int i = 0; i < 40; i++) {
            notifier(i % 2 == 0 ? a : b, "A00" + (1 + i % 5));
        }
        CompletableFuture<Integer> fa = CompletableFuture.supplyAsync(() -> vider(ea));
        CompletableFuture<Integer> fb = CompletableFuture.supplyAsync(() -> vider(eb));
        int na = fa.get(60, TimeUnit.SECONDS);
        int nb = fb.get(60, TimeUnit.SECONDS);
        // Une instance peut trouver la seule ligne restante verrouillée par l'autre et s'arrêter : le total, lui, est exact.
        assertEquals(40, na + nb);
        assertEquals(40, serveur.recus.size());
        assertEquals(40, serveur.recus.stream().map(r -> r.brut().lines().filter(l -> l.startsWith("Message-ID")).findFirst()).distinct().count());
        assertEquals(40.0, ea.nombre("envoye"));
        assertEquals(0.0, ea.ageDuPlusAncien());
    }

    private static int vider(ExpediteurDeCourriels e) {
        int n = 0;
        while (e.envoyerUn() != null) {
            n++;
        }
        return n;
    }

    @Test
    void reprisesPuisAbandonApresVingtQuatreHeures() {
        ExpediteurDeCourriels e = expediteur(a);
        notifier(a, "A001");
        serveur.destinataire = "451 4.7.1 <awa.diop@exemple.org> plus tard";
        int[] attentes = {1, 5, 15, 60, 240, 240};
        for (int i = 0; i < attentes.length; i++) {
            assertEquals(EnvoiSmtp.Issue.A_REPRENDRE, e.envoyerUn());
            assertEquals("a_reprendre", ligne().get("etat"));
            assertEquals(i + 1, ligne().get("tentative"));
            double minutes = base.queryForObject("SELECT (EXTRACT(EPOCH FROM \"prochaine\" - now()) / 60)::float8 FROM \"defar_courriel\"", Double.class);
            assertEquals(attentes[i], minutes, 0.5);
            assertNull(e.envoyerUn(), "pas avant l'heure");
            rendreDu();
        }
        assertFalse(String.valueOf(ligne().get("derniere_erreur")).contains("awa.diop"));
        assertTrue(e.ageDuPlusAncien() >= 0);
        base.update("UPDATE \"defar_courriel\" SET \"cree_le\" = now() - interval '25 hours'");
        assertTrue(e.ageDuPlusAncien() > 24 * 3600);
        assertNull(e.envoyerUn());
        assertEquals("expire", ligne().get("etat"));
        assertEquals(1.0, e.nombre("expire"));
        assertTrue(serveur.recus.isEmpty());
    }

    @Test
    void refusDefinitifSansAdresseEtNotificationDejaLue() {
        ExpediteurDeCourriels e = expediteur(a);
        notifier(a, "A001");
        serveur.destinataire = "550 5.1.1 inconnu";
        assertEquals(EnvoiSmtp.Issue.REFUSE, e.envoyerUn());
        rendreDu();
        assertNull(e.envoyerUn(), "un refus définitif ne repart pas");
        assertEquals("echec", ligne().get("etat"));

        serveur.destinataire = "250 OK";
        base.update("UPDATE \"rh_socle_agent\" SET \"email\" = 'awa@exemple.org,tous@exemple.org' WHERE \"matricule\" = 'A001'");
        notifier(a, "A001");
        notifier(a, "INCONNU");
        assertNull(e.envoyerUn());
        assertEquals(2.0, e.nombre("sans-adresse"));

        notifier(a, "A002");
        base.update("UPDATE \"defar_notification\" SET \"lue\" = true");
        assertNull(e.envoyerUn());
        assertEquals(1.0, e.nombre("inutile"));
        assertTrue(serveur.recus.isEmpty());
    }

    @Test
    void lAdresseEstCelleDeLaFicheAuMomentDEnvoyer() {
        ExpediteurDeCourriels e = expediteur(a);
        notifier(a, "A001");
        base.update("UPDATE \"rh_socle_agent\" SET \"email\" = 'nouvelle@exemple.org' WHERE \"matricule\" = 'A001'");
        assertEquals(EnvoiSmtp.Issue.ENVOYE, e.envoyerUn());
        assertEquals("nouvelle@exemple.org", serveur.recus.get(0).destinataire());
    }

    @Test
    void bailExpirePendantLEnvoiEtInstanceArretee() {
        ExpediteurDeCourriels ea = expediteur(a);
        ExpediteurDeCourriels eb = expediteur(b);
        Courriels fileB = ((MoteurDeProcessus) b.processus()).courriels();
        notifier(a, "A001");
        // L'instance A s'éternise : son bail expire, B reprend le courriel et l'envoie ; l'issue de A est jetée.
        serveur.avantLaReponse = () -> {
            serveur.avantLaReponse = () -> { };
            fileB.entretenir();
            assertNull(fileB.prendre(), "bail en cours : personne d'autre ne le prend");
            base.update("UPDATE \"defar_courriel\" SET \"bail\" = now() - interval '1 second'");
            fileB.entretenir();
            assertEquals(EnvoiSmtp.Issue.ENVOYE, eb.envoyerUn());
        };
        ea.envoyerUn();
        assertEquals("envoye", ligne().get("etat"));
        assertEquals(2, ligne().get("tentative"));
        assertEquals(2, serveur.recus.size(), "seul cas de doublon, à identifiant de message égal");
        assertNull(eb.envoyerUn());

        base.update("UPDATE \"defar_courriel\" SET \"termine_le\" = now() - interval '29 days'");
        fileB.entretenir();
        assertEquals("envoye", ligne().get("etat"));
        base.update("UPDATE \"defar_courriel\" SET \"termine_le\" = now() - interval '31 days'");
        fileB.entretenir();
        assertEquals(0L, base.queryForObject("SELECT count(*) FROM \"defar_courriel\"", Long.class));
    }

    @Test
    void leFilEnvoieTermineLeMessageEnCoursEtAttendUnServeurInjoignable() throws Exception {
        ExpediteurDeCourriels e = expediteur(a);
        notifier(a, "A001");
        e.start();
        attendreQue(() -> serveur.recus.size() == 1);
        attendreQue(() -> e.nombre("envoye") == 1.0);
        e.stop();
        assertFalse(e.isRunning());

        serveur.expediteur = "550 adresse d'envoi refusée";
        notifier(a, "A001");
        notifier(a, "A002");
        e.start();
        attendreQue(() -> e.nombre("a_reprendre") == 1.0);
        Thread.sleep(500);
        e.stop();
        assertEquals(1.0, e.nombre("a_reprendre"), "une seule tentative, puis une pause pour tous");
        assertEquals(1.0, e.nombre("a_envoyer"));
    }

    private static void attendreQue(java.util.function.BooleanSupplier condition) throws InterruptedException {
        long fin = System.nanoTime() + Duration.ofSeconds(20).toNanos();
        while (!condition.getAsBoolean()) {
            assertNotEquals(true, System.nanoTime() > fin, "attente trop longue");
            Thread.sleep(20);
        }
    }
}
