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
}
