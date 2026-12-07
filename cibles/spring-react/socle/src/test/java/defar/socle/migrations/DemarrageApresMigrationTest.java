package defar.socle.migrations;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import defar.socle.ilots.Ilots;
import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Nommage;
import defar.socle.donnees.Schema;
import defar.socle.modele.Modele;

/**
 * Une application de production démarrée pour de vrai (Spring, Flyway, vérification de la base,
 * installation des données de référence) sur la même base, version après version, comme lors d'une
 * livraison : V1 avec des données, V2 (renommages tracés, attribut obligatoire, liste de référence et
 * ligne de référence ajoutées), V3 (attribut retiré, type changé) qui doit être tranchée avant de démarrer.
 */
class DemarrageApresMigrationTest {

    /** Modèle servi par l'application démarrée (une version à la fois). */
    private static Modele modeleCourant;

    @SpringBootConfiguration
    @EnableAutoConfiguration
    static class Application {

        @Bean
        Modele modele() {
            return modeleCourant;
        }

        @Bean
        Ilots ilots() {
            return new Ilots(List.of());
        }
    }

    private String adresse;
    private String schema;
    private JdbcTemplate jdbc;

    @TempDir
    Path migrations;

    @BeforeEach
    void preparer() {
        adresse = BaseDeTest.adresseOuIgnorer();
        schema = BaseDeTest.nouveauSchema();
        DriverManagerDataSource source = new DriverManagerDataSource(adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + schema);
        jdbc = new JdbcTemplate(source);
        new JdbcTemplate(new DriverManagerDataSource(adresse)).execute("CREATE SCHEMA " + Nommage.citer(schema));
    }

    @AfterEach
    void nettoyer() {
        if (schema != null && adresse != null) {
            new JdbcTemplate(new DriverManagerDataSource(adresse)).execute("DROP SCHEMA IF EXISTS " + Nommage.citer(schema) + " CASCADE");
        }
    }

    private ConfigurableApplicationContext demarrer(Modele modele) {
        modeleCourant = modele;
        return new SpringApplicationBuilder(Application.class).web(WebApplicationType.NONE).properties(Map.of(
                "spring.datasource.url", adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + schema,
                "spring.flyway.locations", "filesystem:" + migrations,
                "defar.processus.reprise", "1h",
                "spring.main.banner-mode", "off",
                "logging.level.root", "warn")).run();
    }

    private void ecrire(String fichier, String sql) throws Exception {
        Files.writeString(migrations.resolve(fichier), sql, StandardCharsets.UTF_8);
    }

    private int compter(String sql) {
        return jdbc.queryForObject(sql, Integer.class);
    }

    @Test
    void troisVersionsSurLaMemeBase() throws Exception {
        // ---- V1 : base neuve ; les données de référence (trois types de salle) s'installent au démarrage.
        Modele v1 = Versions.de("gestion-salles").charger();
        ecrire("V1__initiale.sql", Migration.initiale(Schema.de(v1), "v1").sql());
        try (ConfigurableApplicationContext application = demarrer(v1)) {
            assertEquals(3, compter("SELECT count(*) FROM reservations_type_salle"));
            assertEquals(3, compter("SELECT count(*) FROM defar_donnee_initiale WHERE creee AND version = '0.1.0'"));
        }
        // L'exploitation modifie une ligne de référence, en supprime une autre pour de bon, saisit une salle.
        jdbc.update("UPDATE reservations_type_salle SET libelle = 'Réunion (modifié)' WHERE code = 'REUNION'");
        jdbc.update("DELETE FROM reservations_type_salle WHERE code = 'CONFERENCE'");
        jdbc.update("INSERT INTO reservations_salle (id, nom, type_id, capacite, localisation) SELECT gen_random_uuid(), 'Baobab', id, 12, 'Bâtiment A' "
                + "FROM reservations_type_salle WHERE code = 'REUNION'");
        try (ConfigurableApplicationContext application = demarrer(v1)) {
            assertEquals(2, compter("SELECT count(*) FROM reservations_type_salle"), "une ligne supprimée n'est pas rétablie");
            assertEquals("Réunion (modifié)", jdbc.queryForObject("SELECT libelle FROM reservations_type_salle WHERE code = 'REUNION'", String.class));
        }

        // ---- V2 : entité et attribut renommés dans le studio, attribut devenu obligatoire, liste de référence et ligne ajoutées.
        Modele v2 = Versions.de("gestion-salles").version("0.2.0")
                .renommer("reservations:TypeSalle", "reservations:CategorieSalle").renommer("capacite", "places")
                .modifierMembre("reservations:Salle", "localisation", Map.of("required", true))
                .ajouterEntite("reservations:Equipement", "code", true, Map.of("code", Map.of("type", "text", "required", true, "unique", true),
                        "libelle", Map.of("type", "text")))
                .donneesDeReference("reservations:Equipement", List.of(Map.of("code", "VIDEO", "libelle", "Vidéoprojecteur"),
                        Map.of("code", "TABLEAU", "libelle", "Tableau blanc")))
                .donneesDeReference("reservations:CategorieSalle", List.of(Map.of("code", "AMPHI", "libelle", "Amphithéâtre")))
                .charger();
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Versions.trace(
                "entite", "reservations", null, "TypeSalle", "CategorieSalle",
                "membre", "reservations", "Salle", "capacite", "places"), "v2");
        assertEquals(List.of(), migration.aDecider());
        ecrire("V2__version_0_2_0.sql", migration.sql());
        try (ConfigurableApplicationContext application = demarrer(v2)) {
            assertEquals(12, compter("SELECT places FROM reservations_salle WHERE nom = 'Baobab'"), "valeur gardée sous le nouveau nom");
            assertEquals("Réunion (modifié)", jdbc.queryForObject("SELECT libelle FROM reservations_categorie_salle WHERE code = 'REUNION'", String.class));
            // Nouvelles lignes installées ; les anciennes, renommées, reconnues par leur clé (pas de doublon, pas de retour de CONFERENCE).
            assertEquals(List.of("AMPHI", "FORMATION", "REUNION"), jdbc.queryForList("SELECT code FROM reservations_categorie_salle ORDER BY code", String.class));
            assertEquals(2, compter("SELECT count(*) FROM reservations_equipement"));
            assertEquals(3, compter("SELECT count(*) FROM defar_donnee_initiale WHERE version = '0.2.0' AND creee"));
            assertEquals(0, compter("SELECT count(*) FROM defar_donnee_initiale WHERE entite = 'reservations:TypeSalle'"));
        }

        // ---- V3 : attribut retiré et type changé : la migration attend des décisions, l'application refuse de démarrer.
        Modele v3 = Versions.de("gestion-salles").version("0.3.0")
                .renommer("reservations:TypeSalle", "reservations:CategorieSalle").renommer("capacite", "places")
                .modifierMembre("reservations:Salle", "localisation", Map.of("required", true))
                .ajouterEntite("reservations:Equipement", "code", true, Map.of("code", Map.of("type", "text", "required", true, "unique", true),
                        "libelle", Map.of("type", "text")))
                .donneesDeReference("reservations:Equipement", List.of(Map.of("code", "VIDEO", "libelle", "Vidéoprojecteur"),
                        Map.of("code", "TABLEAU", "libelle", "Tableau blanc")))
                .donneesDeReference("reservations:CategorieSalle", List.of(Map.of("code", "AMPHI", "libelle", "Amphithéâtre")))
                .retirerMembre("reservations:Equipement", "libelle")
                .avec(m -> ((List<?>) m.get("seed")).stream().map(j -> (Map<?, ?>) j).filter(j -> "reservations:Equipement".equals(j.get("entity")))
                        .forEach(j -> ((List<?>) j.get("rows")).forEach(ligne -> ((Map<?, ?>) ligne).remove("libelle"))))
                .modifierMembre("reservations:Salle", "places", Map.of("type", "decimal"))
                .charger();
        Migration troisieme = Migration.suivante(v2, Schema.VERSION_SYSTEME, v3, Renommages.AUCUN, "v3");
        assertEquals(2, troisieme.aDecider().size(), troisieme.aDecider().toString());
        ecrire("V3__version_0_3_0.sql", troisieme.sql());
        Exception refus = assertThrows(Exception.class, () -> demarrer(v3).close());
        assertTrue(cause(refus).contains("n'est pas tranchée : 2 décision(s) « À DÉCIDER » en attente"), cause(refus));

        // Tranchée à moitié : la colonne retirée est gardée, mais le type n'est pas converti → la vérification refuse.
        String garder = troisieme.sql().replaceFirst("-- À DÉCIDER : la colonne", "-- DÉCIDÉ (garder) : la colonne")
                .replace("-- À DÉCIDER : le type", "-- DÉCIDÉ (oublié) : le type");
        ecrire("V3__version_0_3_0.sql", garder);
        refus = assertThrows(Exception.class, () -> demarrer(v3).close());
        assertTrue(cause(refus).contains("La base ne correspond pas au modèle « gestion-salles » version 0.3.0 (1 écart(s))"), cause(refus));
        assertTrue(cause(refus).contains("colonne « reservations_salle.places » de type bigint dans la base, numeric dans le modèle"), cause(refus));

        // Flyway a appliqué V3 (sans effet sur le type) : la décision se prend par une migration V4 écrite à la main.
        ecrire("V4__decision_places.sql", "ALTER TABLE \"reservations_salle\" ALTER COLUMN \"places\" TYPE numeric USING \"places\"::numeric;\n");
        try (ConfigurableApplicationContext application = demarrer(v3)) {
            assertEquals(0, new java.math.BigDecimal("12").compareTo(jdbc.queryForObject("SELECT places FROM reservations_salle", java.math.BigDecimal.class)));
            assertEquals("Vidéoprojecteur", jdbc.queryForObject("SELECT libelle FROM reservations_equipement WHERE code = 'VIDEO'", String.class),
                    "colonne retirée du modèle, gardée avec ses valeurs");
        }
    }

    /**
     * Retour à la version précédente de l'application sur une base déjà migrée : refusé avec un message qui dit
     * de redéployer la version récente ou de restaurer la sauvegarde (et non d'écrire une migration) quand la base
     * ne lui convient plus ; toléré, avec un avertissement, quand la version récente n'a fait qu'ajouter.
     */
    @Test
    void revenirALaVersionPrecedente() throws Exception {
        Modele v1 = Versions.de("gestion-salles").charger();
        ecrire("V1__initiale.sql", Migration.initiale(Schema.de(v1), "v1").sql());
        try (ConfigurableApplicationContext application = demarrer(v1)) {
            assertEquals(3, compter("SELECT count(*) FROM reservations_type_salle"));
        }
        // V2 n'ajoute qu'une entité : l'ancienne application démarre encore sur la base migrée.
        Modele v2 = Versions.de("gestion-salles").version("0.2.0")
                .ajouterEntite("reservations:Equipement", "code", true, Map.of("code", Map.of("type", "text", "required", true, "unique", true)))
                .charger();
        ecrire("V2__version_0_2_0.sql", Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, "v2").sql());
        try (ConfigurableApplicationContext application = demarrer(v2)) {
            assertEquals(0, compter("SELECT count(*) FROM reservations_equipement"));
        }
        // V3 renomme un attribut.
        Modele v3 = Versions.de("gestion-salles").version("0.3.0")
                .ajouterEntite("reservations:Equipement", "code", true, Map.of("code", Map.of("type", "text", "required", true, "unique", true)))
                .renommer("localisation", "emplacement").charger();
        String troisieme = Migration.suivante(v2, Schema.VERSION_SYSTEME, v3,
                Versions.trace("membre", "reservations", "Salle", "localisation", "emplacement"), "v3").sql();
        ecrire("V3__version_0_3_0.sql", troisieme);
        try (ConfigurableApplicationContext application = demarrer(v3)) {
            assertEquals(0, compter("SELECT count(*) FROM reservations_salle"));
        }

        // Retour à la 0.2.0 (ses migrations s'arrêtent à V2) : la colonne « localisation » n'existe plus.
        Files.delete(migrations.resolve("V3__version_0_3_0.sql"));
        Exception refus = assertThrows(Exception.class, () -> demarrer(v2).close());
        assertTrue(cause(refus).contains("La base est en version 3 (« V3__version_0_3_0.sql »), l'application « gestion-salles » 0.2.0 n'a ses migrations "
                + "que jusqu'à la version 2"), cause(refus));
        assertTrue(cause(refus).contains("Redéployez la version de l'application qui a appliqué ces migrations, ou restaurez la sauvegarde"), cause(refus));
        assertFalse(cause(refus).contains("écrivez et appliquez la migration"), cause(refus));

        // Base remise en V2 à la main (comme une sauvegarde restaurée) puis migrée par V3 encore : retour à la 0.1.0 sur une
        // base en V2 (ajout seulement) toléré.
        jdbc.execute("ALTER TABLE reservations_salle RENAME COLUMN emplacement TO localisation");
        jdbc.update("DELETE FROM flyway_schema_history WHERE version = '3'");
        Files.delete(migrations.resolve("V2__version_0_2_0.sql"));
        try (ConfigurableApplicationContext application = demarrer(v1)) {
            assertEquals(3, compter("SELECT count(*) FROM reservations_type_salle"));
        }
    }

    private static String cause(Throwable erreur) {
        StringBuilder messages = new StringBuilder();
        for (Throwable t = erreur; t != null; t = t.getCause()) {
            messages.append(t.getMessage()).append(" | ");
        }
        return messages.toString();
    }
}
