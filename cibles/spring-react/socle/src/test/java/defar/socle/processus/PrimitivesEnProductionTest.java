package defar.socle.processus;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.classic.spi.IThrowableProxy;
import ch.qos.logback.classic.spi.StackTraceElementProxy;
import ch.qos.logback.core.read.ListAppender;
import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.Entite;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;
import defar.socle.moteur.Moteur;
import defar.socle.moteur.Session;
import defar.socle.primitives.Echeances;

/**
 * Critères de sortie de l'étape 6 (docs/conception-primitives.md) : deux moteurs de production sur la même base
 * (deux instances de l'application), avec l'application d'épreuve des primitives. Une seule exécution par échéance,
 * initialisation simultanée, horloges des machines décalées de deux minutes, bail expiré pendant la requête,
 * aucun secret journalisé, minuteur forEach de 800 enregistrements suivi d'une écriture qui répond sans les livrer.
 */
class PrimitivesEnProductionTest {

    private static final String CLASSEMENT = "fournitures:demander-fournitures/classement";
    private static final String RAPPEL = "fournitures:commander-fournitures/rappel";
    private static final String DEMANDE = "fournitures:DemandeFourniture";
    private static final String PREFIXE = "DEFAR_SERVICE__FOURNITURES__FOURNISSEUR";

    private String adresse;
    private String schema;
    private JdbcTemplate administration;
    private JdbcTemplate base;
    private HttpServer serveur;

    @BeforeEach
    void creerLeSchema() {
        adresse = BaseDeTest.adresseOuIgnorer();
        schema = BaseDeTest.nouveauSchema();
        administration = new JdbcTemplate(new DriverManagerDataSource(adresse));
        administration.execute("CREATE SCHEMA " + Nommage.citer(schema));
        base = new JdbcTemplate(new DriverManagerDataSource(adresseDuSchema()));
    }

    @AfterEach
    void supprimerLeSchema() {
        if (serveur != null) {
            serveur.stop(0);
        }
        if (administration != null) {
            administration.execute("DROP SCHEMA " + Nommage.citer(schema) + " CASCADE");
        }
    }

    private String adresseDuSchema() {
        return adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + schema;
    }

    /** Une instance de l'application en production (sans jeu d'essai) ; la première crée les tables. */
    private Moteur instance(Modele modele, boolean premiere) {
        DriverManagerDataSource source = new DriverManagerDataSource(adresseDuSchema());
        Magasin magasin = new Magasin(new JdbcTemplate(source), new DataSourceTransactionManager(source), modele);
        if (premiere) {
            magasin.recreerSchema();
        }
        return new Moteur(modele, magasin, new Ilots(List.of()), MoteurDeProcessus::new, null);
    }

    private static MoteurDeProcessus processus(Moteur moteur) {
        return (MoteurDeProcessus) moteur.processus();
    }

    private int compter(String sql, Object... parametres) {
        Integer n = base.queryForObject(sql, Integer.class, parametres);
        return n == null ? 0 : n;
    }

    private int executions(String minuteur) {
        return compter("SELECT \"executions\" FROM \"defar_minuteur\" WHERE \"id\" = ?", minuteur);
    }

    private int evenements(String nom) {
        return compter("SELECT count(*) FROM \"defar_evenement\" WHERE \"evenement\" = ?", nom);
    }

    private String tableDesDemandes(Modele modele) {
        return Nommage.citer(Nommage.table(modele.entite(DEMANDE)));
    }

    /** Lance les actions en même temps (barrière), attend leur fin et relève la première erreur. */
    @SafeVarargs
    private static void ensemble(Runnable... actions) throws Exception {
        CyclicBarrier barriere = new CyclicBarrier(actions.length);
        List<CompletableFuture<Void>> fils = new ArrayList<>();
        for (Runnable action : actions) {
            fils.add(CompletableFuture.runAsync(() -> {
                try {
                    barriere.await(10, TimeUnit.SECONDS);
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
                action.run();
            }));
        }
        for (CompletableFuture<Void> f : fils) {
            f.get(60, TimeUnit.SECONDS);
        }
    }

    // ---------------------------------------------------------------- minuteurs

    @Test
    void initialisationSimultaneePuisUneSeuleExecutionParEcheance() throws Exception {
        Modele modele = Modeles.epreuvePrimitives();
        Moteur a = instance(modele, true);
        Moteur b = instance(modele, false);

        // Deux instances démarrent ensemble : chacune initialise les minuteurs (INSERT … ON CONFLICT DO NOTHING).
        ensemble(() -> processus(a).installer(), () -> processus(b).installer());
        assertEquals(2, compter("SELECT count(*) FROM \"defar_minuteur\""));
        assertEquals(0, executions(CLASSEMENT) + executions(RAPPEL), "l'initialisation n'exécute rien");
        assertEquals(0, compter("SELECT count(*) FROM \"defar_evenement\""));

        ZoneId fuseau = modele.app().fuseau();
        for (int tour = 1; tour <= 5; tour++) {
            // Une semaine d'échéances manquées (instances arrêtées) : une seule exécution par minuteur, qui les fusionne.
            base.update("UPDATE \"defar_minuteur\" SET \"derniere\" = \"derniere\" - interval '7 days'");
            ensemble(() -> processus(a).lesMinuteurs().passer(), () -> processus(b).lesMinuteurs().passer());
            assertEquals(tour, executions(RAPPEL), "tour " + tour + " : une exécution du rappel, pas deux");
            assertEquals(tour, executions(CLASSEMENT), "tour " + tour + " : une exécution du classement, pas deux");
            assertEquals(tour, evenements("fournitures:RappelHebdomadaire"), "tour " + tour + " : un seul rappel émis");
            Instant maintenant = base.queryForObject("SELECT now()", OffsetDateTime.class).toInstant();
            Instant derniere = base.queryForObject("SELECT \"derniere\" FROM \"defar_minuteur\" WHERE \"id\" = ?", OffsetDateTime.class, RAPPEL).toInstant();
            assertEquals(Echeances.derniere(Map.of("frequency", "weekly", "day", 1, "at", "08:00"), maintenant, fuseau), derniere,
                    "la dernière échéance traitée est la plus récente");
        }
        // Un nouveau passage sans échéance due ne fait rien.
        ensemble(() -> processus(a).lesMinuteurs().passer(), () -> processus(b).lesMinuteurs().passer());
        assertEquals(5, executions(RAPPEL));
        assertEquals(0, compter("SELECT count(*) FROM \"defar_echec\""));
    }

    /**
     * Horloges des machines décalées de deux minutes (l'une en avance, l'autre en retard) : les échéances se
     * comparent à l'horloge de la base, pas à celle de la machine. Une échéance passée d'une minute et demie
     * selon la base est exécutée une fois (l'instance en retard l'aurait crue à venir) ; une échéance à venir
     * dans moins d'une minute n'est pas exécutée (l'instance en avance l'aurait crue passée).
     */
    @Test
    void horlogesDesMachinesDecaleesDeDeuxMinutes() throws Exception {
        Modele epreuve = Modeles.epreuvePrimitives();
        ZoneId fuseau = epreuve.app().fuseau();
        Instant maintenantBase = administration.queryForObject("SELECT now()", OffsetDateTime.class).toInstant();
        DateTimeFormatter hhmm = DateTimeFormatter.ofPattern("HH:mm");
        String passee = ZonedDateTime.ofInstant(maintenantBase.minus(1, ChronoUnit.MINUTES), fuseau).format(hhmm);
        String aVenir = ZonedDateTime.ofInstant(maintenantBase.plus(1, ChronoUnit.MINUTES), fuseau).format(hhmm);
        Modele modele = avecPeriodicites(Map.of(RAPPEL, Map.of("frequency", "daily", "at", passee), CLASSEMENT, Map.of("frequency", "daily", "at", aVenir)));
        Moteur enAvance = instance(modele, true);
        Moteur enRetard = instance(modele, false);
        enAvance.figerHorloge(Instant.now().plus(2, ChronoUnit.MINUTES).toString());
        enRetard.figerHorloge(Instant.now().minus(2, ChronoUnit.MINUTES).toString());

        processus(enRetard).installer();
        // Le rappel a été initialisé avant son échéance d'aujourd'hui (instance démarrée la veille).
        base.update("UPDATE \"defar_minuteur\" SET \"derniere\" = \"derniere\" - interval '1 day' WHERE \"id\" = ?", RAPPEL);
        Instant classementAvant = base.queryForObject("SELECT \"derniere\" FROM \"defar_minuteur\" WHERE \"id\" = ?", OffsetDateTime.class, CLASSEMENT).toInstant();

        ensemble(() -> processus(enAvance).lesMinuteurs().passer(), () -> processus(enRetard).lesMinuteurs().passer());
        assertEquals(1, executions(RAPPEL), "échéance passée selon la base : exécutée une fois, par l'une des deux instances");
        assertEquals(1, evenements("fournitures:RappelHebdomadaire"));
        assertEquals(0, executions(CLASSEMENT), "échéance à venir selon la base : pas exécutée, même par l'instance en avance");
        assertEquals(classementAvant, base.queryForObject("SELECT \"derniere\" FROM \"defar_minuteur\" WHERE \"id\" = ?", OffsetDateTime.class, CLASSEMENT).toInstant());
        Instant lue = processus(enAvance).lesMinuteurs().maintenant();
        assertTrue(Math.abs(lue.toEpochMilli() - processus(enRetard).lesMinuteurs().maintenant().toEpochMilli()) < 5_000,
                "les deux instances lisent la même horloge, celle de la base");
    }

    /** Modèle d'épreuve dont les minuteurs ont d'autres périodicités. */
    @SuppressWarnings("unchecked")
    private static Modele avecPeriodicites(Map<String, Map<String, Object>> periodicites) throws IOException {
        Map<String, Object> doc;
        try (var flux = PrimitivesEnProductionTest.class.getResourceAsStream("/defar/epreuve-primitives/modele.json")) {
            doc = (Map<String, Object>) Json.lire(flux);
        }
        List<Map<String, Object>> minuteurs = new ArrayList<>();
        for (Object m : (List<Object>) doc.get("timers")) {
            Map<String, Object> copie = new LinkedHashMap<>((Map<String, Object>) m);
            if (periodicites.containsKey(copie.get("id"))) {
                copie.put("schedule", periodicites.get(copie.get("id")));
            }
            minuteurs.add(copie);
        }
        Map<String, Object> retouche = new LinkedHashMap<>(doc);
        retouche.put("timers", minuteurs);
        return ChargeurModele.charger(new ByteArrayInputStream(Json.ecrire(retouche).getBytes(StandardCharsets.UTF_8)));
    }

    // ---------------------------------------------------------------- appels sortants

    /** Service du fournisseur simulé localement : chaque requête est consignée, la réponse est choisie par le test. */
    private final List<Map<String, String>> recues = Collections.synchronizedList(new ArrayList<>());

    private interface Repondeur {
        void repondre(HttpExchange echange, int rang) throws Exception;
    }

    private String demarrerLeFournisseur(Repondeur repondeur) throws IOException {
        serveur = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        AtomicInteger rang = new AtomicInteger();
        serveur.createContext("/", echange -> {
            Map<String, String> requete = new HashMap<>();
            requete.put("chemin", echange.getRequestURI().getPath());
            requete.put("authorization", echange.getRequestHeaders().getFirst("Authorization"));
            requete.put("idempotency-key", echange.getRequestHeaders().getFirst("Idempotency-Key"));
            requete.put("corps", new String(echange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            recues.add(requete);
            try {
                repondeur.repondre(echange, rang.incrementAndGet());
            } catch (Exception e) {
                throw new IOException(e);
            } finally {
                echange.close();
            }
        });
        serveur.setExecutor(java.util.concurrent.Executors.newCachedThreadPool());
        serveur.start();
        return "http://127.0.0.1:" + serveur.getAddress().getPort();
    }

    private static void repondre(HttpExchange echange, int statut, String corps) throws IOException {
        byte[] octets = corps.getBytes(StandardCharsets.UTF_8);
        echange.getResponseHeaders().add("Content-Type", "application/json");
        echange.sendResponseHeaders(statut, octets.length);
        try (OutputStream sortie = echange.getResponseBody()) {
            sortie.write(octets);
        }
    }

    private static Map<String, String> configuration(String url, String jeton) {
        Map<String, String> c = new HashMap<>();
        c.put(PREFIXE + "__URL", url);
        c.put(PREFIXE + "__JETON", jeton);
        c.put(PREFIXE + "__HTTP_ADMIS", "oui");
        return c;
    }

    /** Une demande, puis l'événement DemandeCommandee livré : l'appel au fournisseur est mis en file. Rend l'identifiant de la demande. */
    private String commander(Moteur moteur) {
        Entite entite = moteur.modele().entite(DEMANDE);
        MoteurDeProcessus p = processus(moteur);
        String id = moteur.transaction(() -> {
            Map<String, Object> valeurs = new LinkedHashMap<>();
            valeurs.put("article", "Ramettes de papier");
            valeurs.put("quantite", 12);
            valeurs.put("dateBesoin", "2027-01-15");
            valeurs.put("service", "DAF");
            Map<String, Object> enr = moteur.ecriture().creerParLeSysteme(entite, valeurs);
            p.evenements().emettreDepuis("fournitures:DemandeCommandee", entite, enr, 0);
            return (String) enr.get(Magasin.ID);
        });
        p.evenements().livrer();
        assertEquals(1, compter("SELECT count(*) FROM \"defar_appel\" WHERE \"etat\" = 'a_envoyer'"), "l'appel est en file");
        return id;
    }

    /**
     * Bail expiré pendant la requête : la première instance attend la réponse du fournisseur ; son bail expire,
     * la seconde reprend l'appel (tentative interrompue, puis nouvelle tentative, même Idempotency-Key) et le
     * réussit. La réponse tardive de la première est jetée : CommandeConfirmee n'est émis qu'une fois.
     */
    @Test
    void bailExpirePendantLaRequeteUneSeuleEmissionDuSucces() throws Exception {
        CountDownLatch premiereRecue = new CountDownLatch(1);
        CountDownLatch liberer = new CountDownLatch(1);
        String url = demarrerLeFournisseur((echange, rang) -> {
            if (rang == 1) {
                premiereRecue.countDown();
                liberer.await(20, TimeUnit.SECONDS);
                repondre(echange, 201, "{\"numero\":\"CMD-TARDIVE\",\"livraisonPrevue\":\"2027-01-20\"}");
            } else {
                repondre(echange, 201, "{\"numero\":\"CMD-0002\",\"livraisonPrevue\":\"2027-01-12\"}");
            }
        });
        Modele modele = Modeles.epreuvePrimitives();
        Moteur a = instance(modele, true);
        Moteur b = instance(modele, false);
        Map<String, String> conf = configuration(url, "jeton-du-fournisseur");
        Expediteur expediteurA = new Expediteur(a, conf::get, 1);
        Expediteur expediteurB = new Expediteur(b, conf::get, 1);
        String demande = commander(a);

        CompletableFuture<Boolean> lente = CompletableFuture.supplyAsync(expediteurA::envoyerUn);
        assertTrue(premiereRecue.await(10, TimeUnit.SECONDS), "la première tentative atteint le fournisseur");
        assertEquals(1, compter("SELECT count(*) FROM \"defar_appel\" WHERE \"etat\" = 'en_cours' AND \"tentative\" = 1 AND \"bail\" > now()"));
        // Le bail expire (requête bloquée) ; la seconde instance reprend l'appel.
        base.update("UPDATE \"defar_appel\" SET \"bail\" = now() - interval '1 second'");
        assertEquals(1, processus(b).appels().reprendreLesBauxExpires());
        assertEquals(1, compter("SELECT count(*) FROM \"defar_appel\" WHERE \"etat\" = 'a_reprendre' AND \"tentative\" = 1"));
        base.update("UPDATE \"defar_appel\" SET \"prochaine\" = now()");
        assertTrue(expediteurB.envoyerUn(), "la seconde instance fait la tentative 2");
        // La réponse tardive arrive ensuite : sa mise à jour conditionnelle ne touche rien, l'issue est jetée.
        liberer.countDown();
        assertTrue(lente.get(20, TimeUnit.SECONDS));

        assertEquals(1, evenements("fournitures:CommandeConfirmee"), "onSuccess émis exactement une fois");
        assertEquals(0, evenements("fournitures:CommandeEchouee"));
        assertEquals(1, compter("SELECT count(*) FROM \"defar_appel\" WHERE \"etat\" = 'succeeded' AND \"tentative\" = 2"));
        List<Map<String, Object>> tentatives = base.queryForList("SELECT \"tentative\", \"interrompue\", \"issue\", \"statut\" FROM \"defar_tentative\" ORDER BY \"rang\"");
        assertEquals(2, tentatives.size(), () -> "tentatives : " + tentatives);
        assertEquals(Boolean.TRUE, tentatives.get(0).get("interrompue"));
        assertEquals("retrying", tentatives.get(0).get("issue"));
        assertEquals("succeeded", tentatives.get(1).get("issue"));
        assertEquals(201, ((Number) tentatives.get(1).get("statut")).intValue());
        assertEquals(2, recues.size());
        assertNotNull(recues.get(0).get("idempotency-key"));
        assertEquals(recues.get(0).get("idempotency-key"), recues.get(1).get("idempotency-key"), "même Idempotency-Key à chaque tentative");
        assertEquals("/commandes", recues.get(1).get("chemin"));
        // La réaction au succès (API ranger-commande) a rangé le numéro de la seconde tentative, livrée par l'instance qui l'a conclue.
        assertEquals("CMD-0002", base.queryForObject("SELECT \"numero_commande\" FROM " + tableDesDemandes(modele) + " WHERE \"id\" = ?::uuid",
                String.class, demande));
        assertEquals(0, compter("SELECT count(*) FROM \"defar_echec\""));
    }

    /**
     * Aucun secret journalisé : le jeton du service n'apparaît ni dans le journal (messages et piles), ni dans la
     * file, le journal des tentatives, les échecs et les événements, quelles que soient les issues (indisponible,
     * puis refus définitif) ; la configuration manquante nomme la variable, jamais une valeur.
     */
    @Test
    void aucunSecretJournalise() throws Exception {
        String secret = "jeton-tres-secret-" + UUID.randomUUID();
        String url = demarrerLeFournisseur((echange, rang) -> {
            // Le fournisseur renvoie ce qu'il a reçu, en-tête compris : un corps hors 2xx n'est jamais lu.
            String recu = echange.getRequestHeaders().getFirst("Authorization");
            repondre(echange, rang == 1 ? 503 : 401, "{\"recu\":\"" + recu + "\"}");
        });
        Logger racine = (Logger) LoggerFactory.getLogger(org.slf4j.Logger.ROOT_LOGGER_NAME);
        Level niveau = racine.getLevel();
        ListAppender<ILoggingEvent> journal = new ListAppender<>();
        journal.start();
        racine.addAppender(journal);
        racine.setLevel(Level.DEBUG);
        try {
            Modele modele = Modeles.epreuvePrimitives();
            Moteur a = instance(modele, true);
            Map<String, String> conf = configuration(url, secret);
            Expediteur expediteur = new Expediteur(a, conf::get, 1);
            commander(a);
            assertTrue(expediteur.envoyerUn());
            assertEquals(1, compter("SELECT count(*) FROM \"defar_appel\" WHERE \"etat\" = 'a_reprendre'"), "503 : nouvelle tentative prévue");
            base.update("UPDATE \"defar_appel\" SET \"prochaine\" = now()");
            assertTrue(expediteur.envoyerUn());
            assertEquals(1, compter("SELECT count(*) FROM \"defar_appel\" WHERE \"etat\" = 'failed'"), "401 : échec définitif");
            assertEquals(1, evenements("fournitures:CommandeEchouee"), "onFailure émis");
            assertEquals("Bearer " + secret, recues.get(0).get("authorization"), "le jeton est bien envoyé au service");
            // La transition système « rouvrir » ne s'applique pas à un brouillon : échec consigné, journalisé.
            List<String> echecs = base.queryForList("SELECT \"abonnement\" || ' ' || \"code\" FROM \"defar_echec\"", String.class);
            assertEquals(1, echecs.stream().filter(e -> e.contains("remettre-a-commander")).count(), () -> "échecs : " + echecs);
            // Configuration incomplète (production) : le message nomme la variable.
            Map<String, String> sansJeton = new HashMap<>(conf);
            sansJeton.remove(PREFIXE + "__JETON");
            IllegalStateException refus = assertThrows(IllegalStateException.class, () -> ConfigurationDesServices.verifier(modele, sansJeton::get, false));
            assertTrue(refus.getMessage().contains(PREFIXE + "__JETON"), refus.getMessage());
            // Mode essai avec une adresse : refus, sans la valeur des secrets.
            IllegalStateException essai = assertThrows(IllegalStateException.class, () -> ConfigurationDesServices.verifier(modele, conf::get, true));
            assertFalse(essai.getMessage().contains(secret));
            JournalDesSecrets.verifier(journal.list, secret, refus.getMessage() + essai.getMessage());
        } finally {
            racine.detachAppender(journal);
            racine.setLevel(niveau);
        }
        for (String table : List.of("defar_appel", "defar_tentative", "defar_echec", "defar_evenement", "defar_notification")) {
            List<String> lignes = base.queryForList("SELECT row_to_json(t)::text FROM " + Nommage.citer(table) + " t", String.class);
            assertTrue(lignes.stream().noneMatch(l -> l.contains(secret)), "secret présent dans " + table);
        }
    }

    /**
     * Secret mal formé, terminé par un retour chariot (fin de ligne CRLF d'un fichier .env) : la tentative ne lève
     * pas (le JDK refuse l'en-tête en citant sa valeur), elle est conclue en erreur transitoire au message fixe ;
     * le secret n'apparaît ni dans le journal ni dans la base. Au démarrage en production, la variable est
     * refusée, nommée, sans sa valeur.
     */
    @Test
    void aucunSecretJournaliseMemeTermineParUnRetourChariot() throws Exception {
        String secret = "jeton-tres-secret-" + UUID.randomUUID();
        String url = demarrerLeFournisseur((echange, rang) -> repondre(echange, 201, "{\"numero\":\"C1\"}"));
        Logger racine = (Logger) LoggerFactory.getLogger(org.slf4j.Logger.ROOT_LOGGER_NAME);
        Level niveau = racine.getLevel();
        ListAppender<ILoggingEvent> journal = new ListAppender<>();
        journal.start();
        racine.addAppender(journal);
        racine.setLevel(Level.DEBUG);
        Modele modele = Modeles.epreuvePrimitives();
        try {
            Moteur a = instance(modele, true);
            Map<String, String> conf = configuration(url, secret + "\r");
            Expediteur expediteur = new Expediteur(a, conf::get, 1);
            commander(a);
            assertTrue(expediteur.envoyerUn(), "la tentative est faite et conclue, sans exception");
            assertEquals(0, recues.size(), "rien n'est envoyé avec un en-tête invalide");
            assertEquals(1, compter("SELECT count(*) FROM \"defar_appel\" WHERE \"etat\" = 'a_reprendre' AND \"tentative\" = 1"));
            IllegalStateException refus = assertThrows(IllegalStateException.class, () -> ConfigurationDesServices.verifier(modele, conf::get, false));
            assertTrue(refus.getMessage().contains(PREFIXE + "__JETON"), refus.getMessage());
            JournalDesSecrets.verifier(journal.list, secret, refus.getMessage());
        } finally {
            racine.detachAppender(journal);
            racine.setLevel(niveau);
        }
        for (String table : List.of("defar_appel", "defar_tentative", "defar_echec", "defar_evenement")) {
            List<String> lignes = base.queryForList("SELECT row_to_json(t)::text FROM " + Nommage.citer(table) + " t", String.class);
            assertTrue(lignes.stream().noneMatch(l -> l.contains(secret)), "secret présent dans " + table);
        }
    }

    /** Recherche d'un secret dans les événements du journal : messages, arguments et piles d'exception. */
    private static final class JournalDesSecrets {
        static void verifier(List<ILoggingEvent> evenements, String secret, String autres) {
            assertFalse(autres.contains(secret));
            for (ILoggingEvent e : evenements) {
                StringBuilder texte = new StringBuilder(e.getFormattedMessage() == null ? "" : e.getFormattedMessage());
                for (IThrowableProxy t = e.getThrowableProxy(); t != null; t = t.getCause()) {
                    texte.append('\n').append(t.getClassName()).append(": ").append(t.getMessage());
                    for (StackTraceElementProxy ligne : t.getStackTraceElementProxyArray()) {
                        texte.append('\n').append(ligne.getSTEAsString());
                    }
                }
                assertFalse(texte.toString().contains(secret), () -> "secret journalisé par " + e.getLoggerName() + " : " + e.getFormattedMessage());
            }
        }
    }

    /**
     * Appel resté en file d'une version précédente du modèle, dont le service a été retiré ou renommé : il passe
     * {@code failed} (code {@code service-inconnu}), consigné dans {@code defar_echec}, sans tentative ; il
     * n'arrête ni la file (l'appel suivant part), ni la reprise des baux expirés, ni la purge.
     */
    @Test
    void appelDUnServiceRetireDuModeleNeBloquePasLaFile() throws Exception {
        String url = demarrerLeFournisseur((echange, rang) -> repondre(echange, 201, "{\"numero\":\"C" + rang + "\",\"livraisonPrevue\":\"2027-01-20\"}"));
        Modele modele = Modeles.epreuvePrimitives();
        Moteur a = instance(modele, true);
        Expediteur expediteur = new Expediteur(a, configuration(url, "jeton")::get, 1);
        commander(a);
        base.update("UPDATE \"defar_appel\" SET \"service\" = 'fournitures:ancien-fournisseur'");
        String seconde = a.transaction(() -> {
            Entite entite = a.modele().entite(DEMANDE);
            Map<String, Object> valeurs = new LinkedHashMap<>();
            valeurs.put("article", "Toner");
            valeurs.put("quantite", 1);
            valeurs.put("dateBesoin", "2027-01-15");
            valeurs.put("service", "DAF");
            Map<String, Object> enr = a.ecriture().creerParLeSysteme(entite, valeurs);
            processus(a).evenements().emettreDepuis("fournitures:DemandeCommandee", entite, enr, 0);
            return (String) enr.get(Magasin.ID);
        });
        processus(a).evenements().livrer();
        assertTrue(expediteur.envoyerUn(), "l'appel valide est envoyé malgré l'appel au service inconnu en tête de file");
        assertEquals(1, recues.size());
        assertEquals(1, compter("SELECT count(*) FROM \"defar_appel\" WHERE \"service\" = 'fournitures:fournisseur' AND \"etat\" = 'succeeded'"));
        assertEquals(1, compter("SELECT count(*) FROM \"defar_appel\" WHERE \"service\" = 'fournitures:ancien-fournisseur' AND \"etat\" = 'failed'"
                + " AND \"derniere_erreur\"::jsonb ->> 'code' = 'service-inconnu' AND \"termine_le\" IS NOT NULL"));
        assertEquals(List.of("service-inconnu"), base.queryForList("SELECT \"code\" FROM \"defar_echec\" WHERE \"abonnement\" IS NOT NULL"
                + " AND \"evenement_id\" IS NOT NULL", String.class));
        assertEquals(1, compter("SELECT count(*) FROM \"defar_tentative\""), "aucune tentative pour l'appel au service inconnu");
        assertFalse(expediteur.envoyerUn(), "plus rien à envoyer");
        assertNotNull(seconde);

        // Même chose pour un bail expiré : l'appel au service inconnu échoue, l'autre est repris, la purge a lieu.
        base.update("DELETE FROM \"defar_echec\"");
        base.update("UPDATE \"defar_appel\" SET \"etat\" = 'en_cours', \"tentative\" = 1, \"bail\" = now() - interval '1 minute',"
                + " \"derniere_erreur\" = NULL, \"termine_le\" = NULL");
        base.update("INSERT INTO \"defar_appel\" (\"id\", \"service\", \"operation\", \"methode\", \"chemin\", \"cle\", \"etat\", \"tentative\", \"prochaine\","
                + " \"profondeur\", \"evenement\", \"evenement_id\", \"abonnement\", \"valeurs\", \"cree_le\", \"termine_le\")"
                + " SELECT gen_random_uuid(), \"service\", \"operation\", \"methode\", \"chemin\", \"cle\" || ':ancien', 'succeeded', 1, now(), 0,"
                + " \"evenement\", \"evenement_id\", \"abonnement\", \"valeurs\", \"cree_le\", now() - interval '400 days' FROM \"defar_appel\""
                + " WHERE \"service\" = 'fournitures:fournisseur'");
        processus(a).echeances();
        assertEquals(1, compter("SELECT count(*) FROM \"defar_appel\" WHERE \"service\" = 'fournitures:fournisseur' AND \"etat\" = 'a_reprendre'"),
                "l'appel valide au bail expiré est repris");
        assertEquals(1, compter("SELECT count(*) FROM \"defar_appel\" WHERE \"service\" = 'fournitures:ancien-fournisseur' AND \"etat\" = 'failed'"));
        assertEquals(List.of("service-inconnu"), base.queryForList("SELECT \"code\" FROM \"defar_echec\"", String.class));
        assertEquals(0, compter("SELECT count(*) FROM \"defar_appel\" WHERE \"cle\" LIKE '%:ancien'"), "la purge a eu lieu");
    }

    /**
     * Arrêt de l'expéditeur pendant une requête : la tentative interrompue n'est pas conclue (ni issue, ni
     * entrée au journal, ni reprise consommée) ; l'appel reste {@code en_cours} et la reprise des baux expirés le
     * compte comme une tentative interrompue ({@code interrupted: true}, statut {@code null}).
     */
    @Test
    void arretDeLExpediteurPendantUneRequeteLaTentativeEstAbandonnee() throws Exception {
        CountDownLatch recue = new CountDownLatch(1);
        CountDownLatch liberer = new CountDownLatch(1);
        String url = demarrerLeFournisseur((echange, rang) -> {
            recue.countDown();
            liberer.await(20, TimeUnit.SECONDS);
            repondre(echange, 201, "{\"numero\":\"C1\",\"livraisonPrevue\":\"2027-01-20\"}");
        });
        Modele modele = Modeles.epreuvePrimitives();
        Moteur a = instance(modele, true);
        Expediteur expediteur = new Expediteur(a, configuration(url, "jeton")::get, 1);
        commander(a);
        try {
            expediteur.start();
            expediteur.reveiller();
            assertTrue(recue.await(20, TimeUnit.SECONDS), "la requête atteint le fournisseur");
            expediteur.stop();
            Thread.sleep(1000);
            assertEquals(1, compter("SELECT count(*) FROM \"defar_appel\" WHERE \"etat\" = 'en_cours' AND \"tentative\" = 1 AND \"bail\" IS NOT NULL"),
                    () -> "appel : " + base.queryForList("SELECT \"etat\", \"tentative\" FROM \"defar_appel\""));
            assertEquals(0, compter("SELECT count(*) FROM \"defar_tentative\""), "la tentative interrompue n'est pas conclue");
        } finally {
            liberer.countDown();
        }
        base.update("UPDATE \"defar_appel\" SET \"bail\" = now() - interval '1 second'");
        assertEquals(1, processus(a).appels().reprendreLesBauxExpires());
        List<Map<String, Object>> tentatives = base.queryForList("SELECT \"tentative\", \"issue\", \"interrompue\", \"statut\" FROM \"defar_tentative\"");
        assertEquals(1, tentatives.size());
        assertEquals(Boolean.TRUE, tentatives.get(0).get("interrompue"));
        assertEquals("retrying", tentatives.get(0).get("issue"));
        assertEquals(null, tentatives.get(0).get("statut"));
    }

    /**
     * Le filtre d'un minuteur {@code forEach} est évalué à l'instant du passage, celui de la base, et non à
     * l'horloge de la machine (docs/execution.md, « Minuteurs » ; conception 7.4) : un brouillon dont la date de
     * besoin est la veille selon la base est classé, même si la machine est encore la veille.
     */
    @Test
    void filtreForEachEvalueALInstantDuPassageSelonLaBase() throws Exception {
        Modele modele = Modeles.epreuvePrimitives();
        Moteur a = instance(modele, true);
        Entite entite = modele.entite(DEMANDE);
        ZoneId fuseau = modele.app().fuseau();
        Instant maintenantBase = base.queryForObject("SELECT now()", OffsetDateTime.class).toInstant();
        String hierSelonLaBase = maintenantBase.atZone(fuseau).toLocalDate().minusDays(1).toString();
        a.transaction(() -> {
            Map<String, Object> valeurs = new LinkedHashMap<>();
            valeurs.put("article", "Périmé hier");
            valeurs.put("quantite", 1);
            valeurs.put("dateBesoin", hierSelonLaBase);
            return a.ecriture().creerParLeSysteme(entite, valeurs);
        });
        // Horloge de la machine en retard d'un jour sur la base (décalage exagéré : à ±2 min, l'effet est le même près de minuit).
        a.figerHorloge(Instant.now().minus(1, ChronoUnit.DAYS).toString());
        processus(a).installer();
        base.update("UPDATE \"defar_minuteur\" SET \"derniere\" = \"derniere\" - interval '2 days'");
        processus(a).lesMinuteurs().passer();
        assertEquals(1, executions(CLASSEMENT));
        assertEquals(1, evenements("fournitures:DemandePerimee"), "le brouillon de la veille (selon la base) est retenu par le filtre");
        Instant emis = base.queryForObject("SELECT \"emis_le\" FROM \"defar_evenement\" WHERE \"evenement\" = 'fournitures:DemandePerimee'",
                OffsetDateTime.class).toInstant();
        assertTrue(Math.abs(emis.toEpochMilli() - maintenantBase.toEpochMilli()) < 60_000, "émis à l'instant du passage selon la base : " + emis);
    }

    // ---------------------------------------------------------------- livraison bornée

    /**
     * Minuteur forEach sur 800 enregistrements (800 événements DemandePerimee en attente), puis une écriture d'un
     * utilisateur sur une autre instance : elle livre ses propres événements (DemandeCommandee, appel mis en file)
     * et répond sans livrer les 800 ; la reprise périodique les livre ensuite (800 demandes classées par la
     * transition système).
     */
    @Test
    void minuteurSur800EnregistrementsPuisUneEcritureQuiRepondSansLesLivrer() throws Exception {
        Modele modele = Modeles.epreuvePrimitives();
        Moteur a = instance(modele, true);
        Moteur b = instance(modele, false);
        Entite entite = modele.entite(DEMANDE);
        a.transaction(() -> {
            for (int i = 0; i < 800; i++) {
                Map<String, Object> valeurs = new LinkedHashMap<>();
                valeurs.put("article", "Article " + i);
                valeurs.put("quantite", 1 + i % 10);
                valeurs.put("dateBesoin", "2026-01-05");
                a.ecriture().creerParLeSysteme(entite, valeurs);
            }
            return null;
        });
        processus(a).installer();
        base.update("UPDATE \"defar_minuteur\" SET \"derniere\" = \"derniere\" - interval '1 day' WHERE \"id\" = ?", CLASSEMENT);
        processus(a).lesMinuteurs().passer();
        assertEquals(1, executions(CLASSEMENT));
        assertEquals(800, compter("SELECT count(*) FROM \"defar_evenement\" WHERE \"evenement\" = 'fournitures:DemandePerimee' AND NOT \"livre\""));

        // Écriture d'un utilisateur (seconde instance) : une demande soumise, puis commandée par l'acheteur.
        Session acheteur = new Session("acheteur-1", "acheteur", "Acheteur", List.of("acheteur"), List.of("fournitures:acheteur", "fournitures:demandeur"), false);
        long debut = System.nanoTime();
        Map<String, Object> valeurs = new LinkedHashMap<>();
        valeurs.put("article", "Toner");
        valeurs.put("quantite", 2);
        valeurs.put("dateBesoin", "2099-01-05");
        String id = (String) b.transaction(() -> b.ecriture().creer(Session.SYSTEME, DEMANDE, valeurs)).get(Magasin.ID);
        b.processus().livrer();
        b.processus().declencher(Session.SYSTEME, DEMANDE, id, "soumettre", Map.of());
        b.processus().livrer();
        b.processus().declencher(acheteur, DEMANDE, id, "commander", Map.of());
        b.processus().livrer();
        long duree = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - debut);

        assertEquals(0, compter("SELECT count(*) FROM \"defar_evenement\" WHERE \"evenement\" = 'fournitures:DemandeCommandee' AND NOT \"livre\""),
                "l'écriture livre ses propres événements");
        assertEquals(1, compter("SELECT count(*) FROM \"defar_appel\""), "l'appel au fournisseur est en file");
        assertEquals(800, compter("SELECT count(*) FROM \"defar_evenement\" WHERE \"evenement\" = 'fournitures:DemandePerimee' AND NOT \"livre\""),
                "l'écriture répond sans livrer les événements du minuteur");
        assertEquals(800, compter("SELECT count(*) FROM " + tableDesDemandes(modele) + " WHERE \"statut\" = 'BROUILLON'"));
        assertTrue(duree < 15_000, "l'écriture répond vite : " + duree + " ms");

        // La reprise périodique (échéances de la première instance) livre les 800 événements.
        processus(a).echeances();
        assertEquals(0, compter("SELECT count(*) FROM \"defar_evenement\" WHERE NOT \"livre\""));
        assertEquals(800, compter("SELECT count(*) FROM " + tableDesDemandes(modele) + " WHERE \"statut\" = 'CLASSEE'"));
        assertEquals(0, compter("SELECT count(*) FROM \"defar_echec\""));
    }
}
