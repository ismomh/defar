package defar.socle.essai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.io.InputStream;
import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.donnees.Schema;
import defar.socle.ilots.Ilots;
import defar.socle.migrations.Migration;
import defar.socle.modele.JeuDEssai;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;
import defar.socle.moteur.Moteur;
import defar.socle.processus.MoteurDeProcessus;

/**
 * Garde du mode essai sur un schéma de production (D25 de dotnet-react) : le mode essai recrée son schéma à
 * chaque démarrage ; pointé par erreur sur une base menée par les migrations, il en effacerait les données.
 */
class DemarrageEssaiTest {

    private static final String UNE_SALLE = "INSERT INTO reservations_type_salle (id, code, libelle) VALUES "
            + "('00000000-0000-0000-0000-000000000001', 'PRODUCTION', 'Donnée de production')";

    private String adresse;
    private String schema;
    private JdbcTemplate administration;
    private JdbcTemplate jdbc;
    private Magasin magasin;
    private Moteur moteur;

    @BeforeEach
    void ouvrir() throws IOException {
        adresse = BaseDeTest.adresseOuIgnorer();
        schema = BaseDeTest.nouveauSchema();
        administration = new JdbcTemplate(new DriverManagerDataSource(adresse));
        administration.execute("CREATE SCHEMA " + Nommage.citer(schema));
        DriverManagerDataSource donnees = new DriverManagerDataSource(adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + schema);
        jdbc = new JdbcTemplate(donnees);
        Modele modele = Modeles.gestionSalles();
        magasin = new Magasin(jdbc, new DataSourceTransactionManager(donnees), modele);
        try (InputStream flux = DemarrageEssaiTest.class.getResourceAsStream("/defar/gestion-salles/essai.json")) {
            moteur = new Moteur(modele, magasin, new Ilots(List.of()), MoteurDeProcessus::new, JeuDEssai.charger(flux));
        }
        // Une base de production : le schéma écrit par la migration initiale, des données.
        jdbc.execute(Migration.initiale(Schema.de(modele), "production").sql());
        jdbc.update(UNE_SALLE);
    }

    @AfterEach
    void fermer() {
        if (administration != null) {
            administration.execute("DROP SCHEMA " + Nommage.citer(schema) + " CASCADE");
        }
    }

    private long donneesDeProduction() {
        return jdbc.queryForObject("SELECT count(*) FROM reservations_type_salle WHERE code = 'PRODUCTION'", Long.class);
    }

    @Test
    void leModeEssaiNeRecreePasLeSchemaDUneBaseMeneeParFlyway() {
        jdbc.execute("CREATE TABLE flyway_schema_history (installed_rank integer PRIMARY KEY, version varchar(50))");
        IllegalStateException refus = assertThrows(IllegalStateException.class,
                () -> new DemarrageEssai(magasin, moteur, "flyway_schema_history", null).afterSingletonsInstantiated());
        assertTrue(refus.getMessage().contains("« flyway_schema_history »"), refus.getMessage());
        assertEquals(1, donneesDeProduction(), "rien n'est effacé");
    }

    @Test
    void laTableDHistoriqueSeRegleEtCelleDeDotnetReactCompteAussi() {
        jdbc.execute("CREATE TABLE historique_migrations (installed_rank integer PRIMARY KEY)");
        assertThrows(IllegalStateException.class, () -> new DemarrageEssai(magasin, moteur, "historique_migrations", null).afterSingletonsInstantiated());
        jdbc.execute("DROP TABLE historique_migrations");
        jdbc.execute("CREATE TABLE defar_migration (version integer PRIMARY KEY)");
        IllegalStateException refus = assertThrows(IllegalStateException.class,
                () -> new DemarrageEssai(magasin, moteur, "flyway_schema_history", null).afterSingletonsInstantiated());
        assertTrue(refus.getMessage().contains("« defar_migration »"), refus.getMessage());
        assertEquals(1, donneesDeProduction());
    }

    @Test
    void sansHistoriqueDeMigrationsLeSchemaDEssaiEstRecree() {
        new DemarrageEssai(magasin, moteur, "flyway_schema_history", null).afterSingletonsInstantiated();
        assertEquals(0, donneesDeProduction(), "schéma recréé, jeu d'essai chargé");
        assertTrue(jdbc.queryForObject("SELECT count(*) FROM reservations_type_salle", Long.class) > 0);
    }

    @Test
    void unScenarioDeMiseAJourReprendLaBaseTelleQuElleEst() {
        jdbc.execute("ALTER TABLE reservations_salle RENAME TO ailleurs");
        IllegalStateException refus = assertThrows(IllegalStateException.class,
                () -> new DemarrageEssai(magasin, moteur, "flyway_schema_history", "2027-01-05T09:00:00Z").afterSingletonsInstantiated());
        assertTrue(refus.getMessage().contains("reservations_salle"), refus.getMessage());
        jdbc.execute("ALTER TABLE ailleurs RENAME TO reservations_salle");
        new DemarrageEssai(magasin, moteur, "flyway_schema_history", "2027-01-05T09:00:00Z").afterSingletonsInstantiated();
        assertEquals(1, donneesDeProduction(), "rien n'est effacé");
        assertEquals("2027-01-05T09:00:00.000Z", moteur.instant());
    }
}
