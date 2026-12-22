package defar.socle.processus;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import com.sun.net.httpserver.HttpServer;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.ilots.Ilots;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;
import defar.socle.moteur.Moteur;

/**
 * Tests de panne de la livraison des événements (DA-11, lot L4) : ils qualifient la garantie écrite dans
 * docs/execution.md, « Événements ». L'application est arrêtée net dans un vrai processus ({@link InstanceArretee}), la
 * base ferme la connexion, ou la confirmation d'une transaction se perd ; à chaque fois, tout événement d'une action
 * acquise est livré, dans l'ordre, et ses effets en base sont là une fois et une seule.
 */
class PannesDeLivraisonTest {

    private String adresse;
    private String schema;
    private JdbcTemplate administration;
    private JdbcTemplate base;

    @BeforeEach
    void creerLeSchema() {
        String racine = BaseDeTest.adresseOuIgnorer();
        schema = BaseDeTest.nouveauSchema();
        administration = new JdbcTemplate(new DriverManagerDataSource(racine));
        administration.execute("CREATE SCHEMA " + Nommage.citer(schema));
        adresse = racine + (racine.contains("?") ? "&" : "?") + "currentSchema=" + schema;
        base = new JdbcTemplate(new DriverManagerDataSource(adresse));
    }

    @AfterEach
    void supprimerLeSchema() {
        if (administration != null) {
            administration.execute("DROP SCHEMA " + Nommage.citer(schema) + " CASCADE");
        }
    }

    private void creerLesTables(Modele modele) {
        new Magasin(base, new org.springframework.jdbc.datasource.DataSourceTransactionManager(base.getDataSource()), modele).recreerSchema();
    }

    /** Une instance saine (redémarrage), dont la réaction n'est jamais interrompue. */
    private Moteur instanceSaine() {
        return InstanceArretee.moteur(Modeles.gestionSalles(), new DriverManagerDataSource(adresse),
                new Ilots(List.of(new InstanceArretee.Temoin(null, () -> { }))));
    }

    private Process lancer(String... arguments) throws Exception {
        List<String> commande = new ArrayList<>(List.of(Path.of(System.getProperty("java.home"), "bin", "java").toString(), "-cp",
                System.getProperty("java.class.path"), InstanceArretee.class.getName()));
        commande.addAll(List.of(arguments));
        return new ProcessBuilder(commande).redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.DISCARD).start();
    }

    private void arreterNet(String point) throws Exception {
        creerLesTables(Modeles.gestionSalles());
        Process instance = lancer(point, adresse);
        assertTrue(instance.waitFor(60, TimeUnit.SECONDS), "l'instance s'arrête");
        assertEquals(InstanceArretee.ARRET_VOULU, instance.exitValue(), "arrêtée au point voulu, pas par une erreur");
    }

    private int compter(String sql) {
        return base.queryForObject(sql, Integer.class);
    }

    private int enAttente() {
        return compter("SELECT count(*) FROM \"defar_evenement\" WHERE NOT \"livre\"");
    }

    /** Agents dont le départ a produit son effet, dans l'ordre des effets. */
    private List<String> effets() {
        String table = Nommage.citer(Nommage.table(Modeles.gestionSalles().entite("reservations:TypeSalle")));
        return base.queryForList("SELECT \"libelle\" FROM " + table + " ORDER BY \"_cree_le\"", String.class);
    }

    private void verifierToutLivreUneFois() {
        assertEquals(List.of("A001", "A002"), effets(), "chaque effet une fois et une seule, dans l'ordre d'émission");
        assertEquals(0, enAttente());
        assertEquals(0, compter("SELECT count(*) FROM \"defar_echec\""), "une panne n'est pas un échec de la réaction");
    }

    // ---------------------------------------------------------------- arrêt net de l'application

    @Test
    void arretApresLActionLesEvenementsSontLivresAuRedemarrage() throws Exception {
        arreterNet("apres-l-action");
        assertEquals(2, enAttente(), "l'action est acquise, rien n'est livré");
        assertEquals(List.of(), effets());

        Moteur redemarree = instanceSaine();
        redemarree.processus().echeances();
        verifierToutLivreUneFois();
        redemarree.processus().echeances();
        verifierToutLivreUneFois();
    }

    @Test
    void arretPendantUneReactionSonEffetEstAnnulePuisRefaitUneFois() throws Exception {
        arreterNet("pendant-la-reaction");
        assertEquals(List.of("A001"), effets(), "le premier événement est livré, l'écriture du second est perdue avec l'instance");
        assertEquals(1, enAttente());

        instanceSaine().processus().echeances();
        verifierToutLivreUneFois();
    }

    @Test
    void deuxInstancesQuiReprennentEnsembleNeDoublentRien() throws Exception {
        arreterNet("apres-l-action");
        Moteur a = instanceSaine();
        Moteur b = instanceSaine();
        CompletableFuture<Void> autre = CompletableFuture.runAsync(() -> InstanceArretee.evenements(a).livrerTout());
        InstanceArretee.evenements(b).livrerTout();
        autre.get(30, TimeUnit.SECONDS);
        verifierToutLivreUneFois();
    }

    // ---------------------------------------------------------------- panne de la base

    /** Une instance dont la base ferme la connexion ({@code coupures} fois) après l'écriture de la réaction à A002. */
    private Moteur instanceCoupee(int coupures) {
        creerLesTables(Modeles.gestionSalles());
        AtomicInteger restantes = new AtomicInteger(coupures);
        AtomicReference<Moteur> moteur = new AtomicReference<>();
        moteur.set(InstanceArretee.moteur(Modeles.gestionSalles(), new DriverManagerDataSource(adresse),
                new Ilots(List.of(new InstanceArretee.Temoin("A002", () -> {
                    if (restantes.getAndDecrement() > 0) {
                        JdbcTemplate courante = moteur.get().magasin().jdbc();
                        Integer session = courante.queryForObject("SELECT pg_backend_pid()", Integer.class);
                        administration.queryForObject("SELECT pg_terminate_backend(?, 5000)", Boolean.class, session);
                        courante.queryForObject("SELECT 1", Integer.class); // la réaction continue, sur une connexion morte
                    }
                })))));
        return moteur.get();
    }

    @Test
    void connexionFermeePendantUneReactionLaLivraisonReprendAussitot() {
        Moteur moteur = instanceCoupee(1);
        InstanceArretee.annoncerDeuxDeparts(moteur);
        InstanceArretee.evenements(moteur).livrer();
        verifierToutLivreUneFois();
    }

    @Test
    void connexionFermeeDeuxFoisLActionResteAcquiseEtLaReprisePeriodiqueLivre() {
        Moteur moteur = instanceCoupee(2);
        InstanceArretee.annoncerDeuxDeparts(moteur);
        InstanceArretee.evenements(moteur).livrer(); // ne lève pas : l'action est acquise
        assertEquals(List.of("A001"), effets());
        assertEquals(1, enAttente());

        moteur.processus().echeances();
        verifierToutLivreUneFois();
    }

    /**
     * La base valide la livraison, mais la réponse se perd : l'instance croit à un échec et reprend. L'événement est déjà
     * marqué livré, dans la même transaction que ses effets : rien n'est refait.
     */
    @Test
    void confirmationDeLaLivraisonPerdueRienNEstRefait() {
        creerLesTables(Modeles.gestionSalles());
        AtomicBoolean perdre = new AtomicBoolean();
        AtomicInteger perdues = new AtomicInteger();
        DriverManagerDataSource source = new DriverManagerDataSource(adresse) {
            @Override
            public Connection getConnection() throws SQLException {
                Connection reelle = super.getConnection();
                return (Connection) Proxy.newProxyInstance(getClass().getClassLoader(), new Class<?>[] { Connection.class }, (p, methode, arguments) -> {
                    try {
                        Object resultat = methode.invoke(reelle, arguments);
                        if (methode.getName().equals("commit") && perdre.compareAndSet(true, false)) {
                            perdues.incrementAndGet();
                            throw new SQLException("connexion perdue avant la réponse", "08006");
                        }
                        return resultat;
                    } catch (InvocationTargetException e) {
                        throw e.getCause();
                    }
                });
            }
        };
        Moteur moteur = InstanceArretee.moteur(Modeles.gestionSalles(), source,
                new Ilots(List.of(new InstanceArretee.Temoin("A001", () -> perdre.set(true)))));
        InstanceArretee.annoncerDeuxDeparts(moteur);
        InstanceArretee.evenements(moteur).livrer();
        assertEquals(1, perdues.get(), "une confirmation perdue");
        verifierToutLivreUneFois();
    }

    // ---------------------------------------------------------------- appel sortant

    /**
     * L'application est tuée alors que le service a reçu la demande et n'a pas répondu : l'appel repart au redémarrage, avec
     * la même clé d'idempotence. Le service le reçoit donc deux fois (au moins une fois), et l'application n'en retient qu'un.
     */
    @Test
    void arretPendantUnAppelIlRepartAvecLaMemeCle() throws Exception {
        List<String> cles = Collections.synchronizedList(new ArrayList<>());
        CountDownLatch recue = new CountDownLatch(1);
        CountDownLatch tuee = new CountDownLatch(1);
        HttpServer service = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        var fils = Executors.newCachedThreadPool();
        service.setExecutor(fils);
        service.createContext("/", echange -> {
            echange.getRequestBody().readAllBytes();
            cles.add(String.valueOf(echange.getRequestHeaders().getFirst("Idempotency-Key")));
            if (cles.size() == 1) {
                recue.countDown();
                try {
                    tuee.await(30, TimeUnit.SECONDS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }
            byte[] corps = "{\"numero\":\"CMD-0001\",\"livraisonPrevue\":\"2027-01-12\"}".getBytes(StandardCharsets.UTF_8);
            try (echange) {
                echange.getResponseHeaders().add("Content-Type", "application/json");
                echange.sendResponseHeaders(201, corps.length);
                echange.getResponseBody().write(corps);
            }
        });
        service.start();
        String url = "http://127.0.0.1:" + service.getAddress().getPort();
        Process instance = null;
        try {
            creerLesTables(Modeles.epreuvePrimitives());
            instance = lancer("appel", adresse, url);
            assertTrue(recue.await(60, TimeUnit.SECONDS), "le service reçoit la demande");
            instance.destroyForcibly();
            assertTrue(instance.waitFor(30, TimeUnit.SECONDS));
            tuee.countDown();
            assertEquals(1, compter("SELECT count(*) FROM \"defar_appel\" WHERE \"etat\" = 'en_cours'"), "l'issue n'a pas été écrite");

            Moteur redemarree = InstanceArretee.moteur(Modeles.epreuvePrimitives(), new DriverManagerDataSource(adresse), new Ilots(List.of()));
            Expediteur expediteur = InstanceArretee.expediteur(redemarree, url);
            assertEquals(false, expediteur.envoyerUn(), "rien ne repart avant la fin du bail");
            base.update("UPDATE \"defar_appel\" SET \"bail\" = now() - interval '1 second'");
            redemarree.processus().echeances();
            base.update("UPDATE \"defar_appel\" SET \"prochaine\" = now()");
            assertTrue(expediteur.envoyerUn());
        } finally {
            tuee.countDown();
            if (instance != null) {
                instance.destroyForcibly();
            }
            service.stop(0);
            fils.shutdownNow();
        }
        assertEquals(2, cles.size());
        assertNotNull(cles.get(0));
        assertTrue(cles.get(0).contains(":"), () -> "clé d'idempotence : " + cles.get(0));
        assertEquals(cles.get(0), cles.get(1), "même clé : le service reconnaît le doublon");
        assertEquals(1, compter("SELECT count(*) FROM \"defar_evenement\" WHERE \"evenement\" = 'fournitures:CommandeConfirmee'"));
        assertEquals(1, compter("SELECT count(*) FROM \"defar_appel\" WHERE \"etat\" = 'succeeded'"));
        assertEquals(0, compter("SELECT count(*) FROM \"defar_echec\""));
    }
}
