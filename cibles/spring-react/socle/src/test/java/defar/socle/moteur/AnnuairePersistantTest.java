package defar.socle.moteur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.donnees.SchemaSql;
import defar.socle.ilots.Ilots;
import defar.socle.modele.JeuDEssai;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;
import defar.socle.processus.MoteurDeProcessus;

/**
 * Annuaire de la production rangé dans la base : plusieurs instances de l'application (chacune son moteur,
 * sa source de données et sa mémoire) sur la même base, redémarrage, rôles qui changent d'un jeton à
 * l'autre, personnes déclarées, réécriture limitée d'une personne inchangée.
 */
class AnnuairePersistantTest {

    private static final Modele MODELE = Modeles.gestionSalles();
    private static final String GESTIONNAIRE = "reservations:gestionnaire";
    private static final String DIRECTEUR = "reservations:directeur";

    private String adresse;
    private String schema;
    private JdbcTemplate administration;
    private JdbcTemplate base;

    /** Horloge réglable, partagée par les instances du test. */
    private static final class Horloge extends Clock {
        private Instant instant = Instant.parse("2026-12-07T08:00:00Z");

        @Override
        public Instant instant() {
            return instant;
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        void avancer(Duration duree) {
            instant = instant.plus(duree);
        }
    }

    private final Horloge horloge = new Horloge();

    @BeforeEach
    void ouvrir() {
        adresse = BaseDeTest.adresseOuIgnorer();
        schema = BaseDeTest.nouveauSchema();
        administration = new JdbcTemplate(new DriverManagerDataSource(adresse));
        administration.execute("CREATE SCHEMA " + Nommage.citer(schema));
        base = new JdbcTemplate(source());
        SchemaSql.instructions(MODELE).forEach(base::execute);
    }

    @AfterEach
    void fermer() {
        if (schema != null) {
            administration.execute("DROP SCHEMA IF EXISTS " + Nommage.citer(schema) + " CASCADE");
        }
    }

    private DriverManagerDataSource source() {
        return new DriverManagerDataSource(adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + schema);
    }

    /** Une instance de l'application de production : son moteur, sa source de données, son annuaire. */
    private Moteur instance(List<Annuaire.Personne> declarees) {
        DriverManagerDataSource source = source();
        JdbcTemplate jdbc = new JdbcTemplate(source);
        Magasin magasin = new Magasin(jdbc, new DataSourceTransactionManager(source), MODELE);
        return new Moteur(MODELE, magasin, new Ilots(List.of()), MoteurDeProcessus::new, null,
                new AnnuairePersistant(jdbc, horloge, Duration.ofMinutes(5), declarees));
    }

    private Moteur instance() {
        return instance(List.of());
    }

    /** Instance dont l'annuaire oublie les personnes qui ne se sont pas présentées depuis {@code conservation}. */
    private Moteur instanceAvecConservation(Duration conservation) {
        DriverManagerDataSource source = source();
        JdbcTemplate jdbc = new JdbcTemplate(source);
        Magasin magasin = new Magasin(jdbc, new DataSourceTransactionManager(source), MODELE);
        return new Moteur(MODELE, magasin, new Ilots(List.of()), MoteurDeProcessus::new, null,
                new AnnuairePersistant(jdbc, horloge, Duration.ofMinutes(5), conservation, List.of()));
    }

    private long lignes() {
        return base.queryForObject("SELECT count(*) FROM " + Nommage.citer(Nommage.TABLE_UTILISATEURS), Long.class);
    }

    @SuppressWarnings("unchecked")
    private static List<Object> membresParLaRegle(Moteur moteur, String role) {
        return (List<Object>) moteur.transaction(() -> moteur.appelerRegle("roleMembers", Map.of("role", role), null, Session.SYSTEME));
    }

    private Map<String, Object> ligne(String login) {
        return base.queryForMap("SELECT * FROM " + Nommage.citer(Nommage.TABLE_UTILISATEURS) + " WHERE \"login\" = ?", login);
    }

    private static Instant instant(Object valeur) {
        return valeur instanceof OffsetDateTime odt ? odt.toInstant() : ((java.sql.Timestamp) valeur).toInstant();
    }

    @Test
    void deuxInstancesSurLaMemeBaseVoientLesMemesMembresDUnRole() {
        Moteur a = instance();
        Moteur b = instance();
        a.inscrire(null, "G001", "Gaëlle Gestionnaire", List.of("gestionnaire-salles"));
        b.inscrire(null, "D001", "Daouda Directeur", List.of("directeur", "gestionnaire-salles"));
        a.inscrire(null, "A001", null, List.of("agent"));

        for (Moteur m : List.of(a, b)) {
            assertEquals(List.of("D001", "G001"), m.membresDuRole(GESTIONNAIRE));
            assertEquals(List.of("D001"), m.membresDuRole(DIRECTEUR));
            assertEquals(List.of("A001"), m.membresDuRole("reservations:demandeur"));
            // Sans fiche dans l'entité des utilisateurs, roleMembers rend les identifiants de connexion.
            assertEquals(List.of("D001", "G001"), membresParLaRegle(m, GESTIONNAIRE));
            assertEquals("Gaëlle Gestionnaire", m.transaction(() -> m.nomDe("G001")));
            assertEquals("A001", m.transaction(() -> m.nomDe("A001")), "sans libellé, l'identifiant de connexion");
            assertEquals("G001", m.loginDe("G001"));
            assertEquals(List.of("A001", "D001", "G001"), m.utilisateurs().stream().map(Session::login).toList());
        }
        // L'instance B connaît G001 (inscrit par A) : la session d'un appel lui est servie depuis la base.
        Session g = b.session("G001");
        assertEquals("Gaëlle Gestionnaire", g.label());
        assertEquals(List.of("gestionnaire-salles"), g.appRoles());
        assertEquals(List.of(GESTIONNAIRE, "rh-socle:lecteur"), g.roles());
    }

    @Test
    void unRedemarrageGardeLAnnuaire() {
        Moteur avant = instance();
        avant.inscrire(null, "G001", "Gaëlle Gestionnaire", List.of("gestionnaire-salles"));

        Moteur apres = instance();
        assertEquals(List.of("G001"), apres.membresDuRole(GESTIONNAIRE));
        assertEquals("Gaëlle Gestionnaire", apres.transaction(() -> apres.nomDe("G001")));
    }

    @Test
    void lesRolesSontCeuxDuDernierJetonMemeSurUneAutreInstance() {
        Moteur a = instance();
        Moteur b = instance();
        a.inscrire(null, "G001", "Gaëlle", List.of("gestionnaire-salles"));
        assertEquals(List.of("G001"), b.membresDuRole(GESTIONNAIRE));

        // Une minute plus tard (dans le délai de réécriture), le jeton de G001 porte d'autres rôles et un autre nom :
        // l'annuaire est réécrit tout de suite, et l'autre instance le voit.
        horloge.avancer(Duration.ofMinutes(1));
        Session nouvelle = a.inscrire(null, "G001", "Gaëlle N.", List.of("directeur"));
        assertEquals(List.of(DIRECTEUR), nouvelle.roles());
        assertEquals(List.of(), b.membresDuRole(GESTIONNAIRE));
        assertEquals(List.of("G001"), b.membresDuRole(DIRECTEUR));
        assertEquals("Gaëlle N.", b.transaction(() -> b.nomDe("G001")));
        assertEquals(List.of(DIRECTEUR), b.session("G001").roles());

        // Plus aucun rôle de l'application (jeton présenté à B) : G001 reste connu (son libellé), membre de rien,
        // y compris pour A, qui lit l'annuaire dans la base et non dans sa mémoire.
        b.inscrire(null, "G001", "G. N.", List.of());
        assertEquals(List.of(), a.membresDuRole(DIRECTEUR));
        assertEquals("G. N.", a.transaction(() -> a.nomDe("G001")));
        assertEquals(List.of(), a.annuaire().trouver("G001").roles());
    }

    @Test
    void unePersonneInchangeeNEstReecriteQuApresLeDelai() {
        Moteur a = instance();
        Instant premiere = horloge.instant();
        a.inscrire(null, "G001", "Gaëlle", List.of("gestionnaire-salles"));
        horloge.avancer(Duration.ofMinutes(4));
        a.inscrire(null, "G001", "Gaëlle", List.of("gestionnaire-salles"));
        assertEquals(premiere, instant(ligne("G001").get("derniere_connexion")), "dans le délai : pas d'écriture");

        horloge.avancer(Duration.ofMinutes(2));
        a.inscrire(null, "G001", "Gaëlle", List.of("gestionnaire-salles"));
        Map<String, Object> ligne = ligne("G001");
        assertEquals(horloge.instant(), instant(ligne.get("derniere_connexion")), "après le délai : dernière connexion réécrite");
        assertEquals(premiere, instant(ligne.get("premiere_connexion")));
        assertEquals("[\"gestionnaire-salles\"]", String.valueOf(ligne.get("roles")).replace(" ", ""));

        // Une autre instance à l'horloge en retard ne fait pas reculer la dernière connexion.
        Instant derniere = horloge.instant();
        Moteur b = instance();
        horloge.avancer(Duration.ofMinutes(-10));
        b.inscrire(null, "G001", "Gaëlle", List.of("gestionnaire-salles"));
        assertEquals(derniere, instant(ligne("G001").get("derniere_connexion")));
    }

    @Test
    void unUtilisateurJamaisVuNEstMembreDeRienEtSonLibelleEstSonIdentifiant() {
        Moteur a = instance();
        assertEquals(List.of(), a.membresDuRole(GESTIONNAIRE));
        assertEquals("X999", a.transaction(() -> a.nomDe("X999")));
        assertNull(a.annuaire().trouver("X999"));
        Probleme refus = assertThrows(Probleme.class, () -> a.session("X999"));
        assertEquals(401, refus.statut());
    }

    @Test
    void lesPersonnesDeclareesSontConnuesAvantDeSePresenterPuisLeurJetonLEmporte() {
        List<Annuaire.Personne> declarees = List.of(new Annuaire.Personne("D001", "D001", "Direction", List.of("directeur")));
        Moteur a = instance(declarees);
        Moteur b = instance(declarees);
        assertEquals(List.of("D001"), a.membresDuRole(DIRECTEUR));
        assertEquals("Direction", a.transaction(() -> a.nomDe("D001")));
        assertTrue(base.queryForList("SELECT 1 FROM " + Nommage.citer(Nommage.TABLE_UTILISATEURS)).isEmpty(), "une personne déclarée n'est pas écrite");

        b.inscrire(null, "D001", "Daouda Diallo", List.of("gestionnaire-salles"));
        assertEquals(List.of(), a.membresDuRole(DIRECTEUR));
        assertEquals(List.of("D001"), a.membresDuRole(GESTIONNAIRE));
        assertEquals("Daouda Diallo", a.transaction(() -> a.nomDe("D001")));
    }

    /**
     * Un gestionnaire a perdu son rôle dans le fournisseur d'identité sans s'être reconnecté avant l'ouverture
     * de l'étape « Gestionnaire des salles » : sa ligne périmée l'y fait désigner. Quand il se présente avec
     * son jeton rétrogradé, il ne peut ni approuver ni rejeter, ne voit plus la tâche, et un gestionnaire
     * qui a encore le rôle décide.
     */
    @Test
    void unApprobateurRetrogradeAvantLOuvertureDeLEtapeNeDecidePas() {
        DriverManagerDataSource source = source();
        JdbcTemplate jdbc = new JdbcTemplate(source);
        Magasin magasin = new Magasin(jdbc, new DataSourceTransactionManager(source), MODELE);
        JeuDEssai essai;
        try (InputStream flux = AnnuairePersistantTest.class.getResourceAsStream("/defar/gestion-salles/essai.json")) {
            essai = JeuDEssai.charger(flux);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        Moteur m = new Moteur(MODELE, magasin, new Ilots(List.of()), MoteurDeProcessus::new, essai,
                new AnnuairePersistant(jdbc, horloge, Duration.ofMinutes(5), List.of()));
        Map<String, Map<String, Object>> noms = m.chargement().reinitialiser(null, List.of());
        String id = (String) noms.get("atelier-budget").get("id");
        String ref = "reservations:Reservation";
        // Dernières connexions vues par l'annuaire : Fatou était encore gestionnaire des salles.
        m.inscrire(null, "A003", "Fatou Ndiaye", List.of("agent", "gestionnaire-salles"));
        Session gaelle = m.inscrire(null, "G001", "Gaëlle", List.of("gestionnaire-salles"));
        Session awa = m.inscrire(null, "A001", "Awa Diop", List.of("agent"));
        m.transition(awa, ref, id, "soumettre", Map.of());
        @SuppressWarnings("unchecked")
        Map<String, Object> approbation = (Map<String, Object>) m.transaction(() -> m.lecture().lire(gaelle, ref, id)).get("_approval");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> etapes = (List<Map<String, Object>>) approbation.get("steps");
        assertEquals(List.of("A003", "G001"), ((List<?>) etapes.get(1).get("approvers")).stream().map(u -> ((Map<?, ?>) u).get("login")).toList(),
                "la ligne périmée de Fatou la désigne");

        // Fatou se présente avec son jeton rétrogradé : agent seulement.
        Session fatou = m.inscrire(null, "A003", "Fatou Ndiaye", List.of("agent"));
        assertEquals(403, assertThrows(Probleme.class, () -> m.transition(fatou, ref, id, "valider", Map.of())).statut());
        assertEquals(403, assertThrows(Probleme.class,
                () -> m.transition(fatou, ref, id, "rejeter", Map.of("values", Map.of("commentaire", "non")))).statut());
        assertEquals(List.of(), m.transaction(() -> m.processus().taches(fatou)), "plus de tâche pour Fatou");
        @SuppressWarnings("unchecked")
        Map<String, Object> vue = (Map<String, Object>) m.transaction(() -> m.lecture().lire(fatou, ref, id)).get("_approval");
        assertTrue(vue == null || Boolean.FALSE.equals(vue.get("canDecide")), "Fatou ne peut pas décider");

        assertEquals("VALIDEE", m.transition(gaelle, ref, id, "valider", Map.of()).get("statut"));
    }

    /**
     * Une instance compare le jeton à la ligne de la base, et non à ce qu'elle-même a écrit : un changement fait
     * entre-temps par une autre instance ne masque pas le jeton suivant, même dans le délai de réécriture.
     */
    @Test
    void unJetonQuiContreditLaLigneEcriteParUneAutreInstanceEstEcritToutDeSuite() {
        Moteur a = instance();
        Moteur b = instance();
        a.inscrire(null, "A001", "Awa", List.of("agent"));
        horloge.avancer(Duration.ofMinutes(1));
        b.inscrire(null, "A001", "Awa", List.of("gestionnaire-salles"));
        horloge.avancer(Duration.ofMinutes(1));
        a.inscrire(null, "A001", "Awa", List.of("agent"));
        assertEquals("[\"agent\"]", String.valueOf(ligne("A001").get("roles")).replace(" ", ""));
        assertEquals(List.of("A001"), a.membresDuRole("reservations:demandeur"));
        assertEquals(List.of(), b.membresDuRole(GESTIONNAIRE));
    }

    /** Un porteur de jeton sans aucun rôle de l'application ne laisse pas de ligne ; quelqu'un qui en avait une perd ses rôles et garde son nom. */
    @Test
    void unePersonneSansRoleDeLApplicationNEstPasInscriteDansLaBase() {
        Moteur a = instance();
        Session intrus = a.inscrire(null, "X1", "Nom X1", List.of());
        assertEquals(List.of(), intrus.roles());
        assertEquals(0, lignes(), "aucune ligne pour une personne sans rôle");
        assertEquals("Nom X1", a.session("X1").label(), "sa session vient de son jeton");

        a.inscrire(null, "G001", "Gaëlle", List.of("gestionnaire-salles"));
        horloge.avancer(Duration.ofMinutes(1));
        a.inscrire(null, "G001", "Gaëlle", List.of());
        assertEquals(1, lignes());
        assertEquals("[]", String.valueOf(ligne("G001").get("roles")).replace(" ", ""));
        assertEquals("Gaëlle", a.transaction(() -> a.nomDe("G001")), "son nom reste pour l'historique");
        assertEquals(List.of(), a.membresDuRole(GESTIONNAIRE));
    }

    /** Durée de conservation : une personne qui ne s'est plus présentée n'est plus membre de rien, puis sa ligne est supprimée. */
    @Test
    void uneConservationOublieLesPersonnesQuiNeSePresententPlus() {
        Moteur a = instanceAvecConservation(Duration.ofDays(30));
        a.inscrire(null, "G001", "Gaëlle", List.of("gestionnaire-salles"));
        horloge.avancer(Duration.ofDays(20));
        a.inscrire(null, "D001", "Daouda", List.of("gestionnaire-salles"));
        assertEquals(List.of("D001", "G001"), a.membresDuRole(GESTIONNAIRE));

        horloge.avancer(Duration.ofDays(11));
        assertEquals(List.of("D001"), a.membresDuRole(GESTIONNAIRE), "G001 ne s'est pas présentée depuis 31 jours");
        assertEquals("G001", a.transaction(() -> a.nomDe("G001")));
        assertEquals(2, lignes(), "pas encore purgée");
        a.inscrire(null, "D001", "Daouda", List.of("gestionnaire-salles"));
        assertEquals(1, lignes(), "purgée à l'inscription suivante");
        assertNull(a.annuaire().trouver("G001"));
    }

    /** Une personne citée par un remplacement en cours ou à venir est gardée jusqu'à sa fin (docs/conception-remplacements.md, D13). */
    @Test
    void uneConservationGardeLesPersonnesDUnRemplacementEnCours() {
        Moteur a = instanceAvecConservation(Duration.ofDays(30));
        a.inscrire(null, "G001", "Gaëlle", List.of("gestionnaire-salles"));
        a.inscrire(null, "G002", "Gora", List.of("gestionnaire-salles"));
        a.inscrire(null, "G003", "Gnilane", List.of("gestionnaire-salles"));
        base.update("INSERT INTO defar_remplacement (id, absent, remplacant, du, au, cree_par, cree_le) VALUES"
                + " (gen_random_uuid(), 'G001', 'G002', '2026-12-08', '2027-01-15', 'G001', now())");
        horloge.avancer(Duration.ofDays(36));
        assertEquals(List.of("G001", "G002"), a.membresDuRole(GESTIONNAIRE));
        a.inscrire(null, "D001", "Daouda", List.of("gestionnaire-salles"));
        assertEquals(3, lignes(), "seule G003 est oubliée");
        horloge.avancer(Duration.ofDays(5));
        assertEquals(List.of("D001"), a.membresDuRole(GESTIONNAIRE), "le remplacement est fini depuis deux jours");
    }
}
