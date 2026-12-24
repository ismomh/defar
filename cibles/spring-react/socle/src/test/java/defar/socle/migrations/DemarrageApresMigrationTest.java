package defar.socle.migrations;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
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
import defar.socle.json.Json;
import defar.socle.modele.Modele;
import defar.socle.moteur.Moteur;
import defar.socle.moteur.Session;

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
        return demarrer(modele, Map.of());
    }

    /** Application démarrée sur {@code modele}, avec des valeurs de configuration en plus (services sortants). */
    private ConfigurableApplicationContext demarrer(Modele modele, Map<String, String> configuration) {
        modeleCourant = modele;
        Map<String, Object> proprietes = new HashMap<>(Map.of(
                "spring.datasource.url", adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + schema,
                "spring.flyway.locations", "filesystem:" + migrations,
                "defar.processus.reprise", "1h",
                "spring.main.banner-mode", "off",
                "logging.level.root", "warn"));
        proprietes.putAll(configuration);
        return new SpringApplicationBuilder(Application.class).web(WebApplicationType.NONE).properties(proprietes).run();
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

    /**
     * Version servie (docs/conception-mise-a-jour.md, M1) : une version qui ne change aucune table laisse quand même son
     * étape, et une base qui n'est pas celle de l'application, ou restée à une autre version, est refusée.
     */
    @Test
    void laBaseDitQuelleVersionElleSert() throws Exception {
        Modele v1 = Versions.de("gestion-salles").version("0.1.0").charger();
        Modele v2 = Versions.de("gestion-salles").version("0.2.0").charger();
        String nom = v1.app().nom();
        ecrire("V1__initiale.sql", Migration.initiale(Schema.de(v1), "v1").avecVersion(nom, "0.1.0", "e1", true, "v1").sql());
        demarrer(v1).close();
        Modele autre = Versions.de("gestion-salles").version("0.1.0").avec(m -> Versions.objet(m, "app").put("name", "autre-application")).charger();
        String refus = cause(assertThrows(Exception.class, () -> demarrer(autre).close()));
        assertTrue(refus.contains("base-inattendue : la base est celle de « gestion-salles » version 0.1.0, l'application est « autre-application »"), refus);

        // La 0.2.0 sans son étape est refusée ; sa migration, sans aucune table changée, l'inscrit.
        String sansEtape = cause(assertThrows(Exception.class, () -> demarrer(v2).close()));
        assertTrue(sansEtape.contains("base-inattendue") && sansEtape.contains("refaites la fabrication avec cet historique"), sansEtape);
        Migration seconde = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, "v2");
        assertTrue(seconde.vide() && seconde.avecVersion(nom, "0.2.0", "e2", false, "v2").vide(), "même version : aucune étape");
        ecrire("V2__version_0_2_0.sql", seconde.avecVersion(nom, "0.2.0", "e2", true, "v2").sql());
        demarrer(v2).close();
        assertEquals(List.of("0.1.0 e1", "0.2.0 e2"), jdbc.queryForList("SELECT version || ' ' || modele_sha256 FROM defar_version ORDER BY rang", String.class));

        // Base en avance, tables inchangées : la version précédente démarre encore, comme avant.
        Files.delete(migrations.resolve("V2__version_0_2_0.sql"));
        demarrer(v1).close();
    }

    /**
     * Paramètres applicatifs (docs/conception-parametres.md, étape 4, et section 12) : la DRH de conges abaisse en
     * service le seuil au-delà duquel elle valide ; la version suivante du modèle (attribut ajouté, défaut du seuil
     * changé, bornes élargies) est livrée par une migration sans décision ; l'application redémarrée garde la valeur,
     * sa version et son journal, et l'étape de la DRH la lit toujours.
     */
    @Test
    void uneValeurDeParametreChangeeSurvitAUneMonteeDeVersion() throws Exception {
        Map<String, String> services = Map.of("DEFAR_SERVICE__CONGES__SIRH__URL", "https://sirh.example",
                "DEFAR_SERVICE__CONGES__SIRH__CLIENT_ID", "defar", "DEFAR_SERVICE__CONGES__SIRH__CLIENT_SECRET", "secret");
        Map<String, Object> neufJours = Map.of("joursOuvres", 9);
        Modele v1 = Versions.de("conges").charger();
        // Condition d'ouverture de l'étape de la DRH, telle que le modèle résolu l'écrit.
        Map<?, ?> circuit = (Map<?, ?>) ((List<?>) ((Map<?, ?>) Json.lire(Versions.de("conges").json())).get("workflows")).get(0);
        Object condition = ((Map<?, ?>) ((List<?>) ((Map<?, ?>) ((Map<?, ?>) circuit.get("approvals")).get("validation")).get("steps")).get(1)).get("when");
        assertEquals("{\"rule\":[\"conges:plusDeJoursQue\",{\"seuil\":{\"setting\":\"conges:seuilValidationDrh\"}}]}", Json.ecrire(condition));
        ecrire("V1__initiale.sql", Migration.initiale(Schema.de(v1), "v1").sql());
        try (ConfigurableApplicationContext application = demarrer(v1, services)) {
            Moteur moteur = application.getBean(Moteur.class);
            Session khady = moteur.inscrire("khady", "khady", "Khady Sarr", List.of("drh"));
            assertEquals(false, moteur.transaction(() -> moteur.evaluer(condition, neufJours, khady)), "9 jours ouvrés, seuil livré (10) : pas d'étape DRH");
            Map<String, Object> change = moteur.parametres().modifier(khady, "conges", "seuilValidationDrh", Map.of("value", 8, "_version", 0));
            assertEquals(8, ((Number) change.get("value")).intValue());
            assertEquals(true, moteur.transaction(() -> moteur.evaluer(condition, neufJours, khady)), "seuil abaissé à 8 : étape DRH");
        }

        Modele v2 = Versions.de("conges").version("0.2.0")
                .ajouterMembre("conges:DemandeConge", "commentaireDrh", Map.of("type", "text", "label", "Commentaire de la DRH"))
                .avec(m -> Versions.objet(Versions.objet(m, "settings"), "conges:seuilValidationDrh").putAll(Map.of("default", 12, "max", 90)))
                .charger();
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, "v2");
        assertEquals(List.of(), migration.aDecider());
        assertTrue(migration.aSavoir().contains("défaut du paramètre applicatif « conges:seuilValidationDrh » passé de 10 à 12 : la valeur change en service s'il est à son défaut"),
                migration.aSavoir().toString());
        ecrire("V2__version_0_2_0.sql", migration.sql());
        try (ConfigurableApplicationContext application = demarrer(v2, services)) {
            Moteur moteur = application.getBean(Moteur.class);
            Session khady = moteur.session("khady");
            Map<?, ?> seuil = (Map<?, ?>) ((List<?>) moteur.parametres().lister(khady).get("items")).get(0);
            assertEquals("conges:seuilValidationDrh", seuil.get("id"));
            assertEquals(8, ((Number) seuil.get("value")).intValue(), "la valeur changée en service survit à la montée de version");
            assertEquals(false, seuil.get("isDefault"));
            assertEquals(1, ((Number) seuil.get("_version")).intValue());
            List<Map<String, Object>> journal = moteur.parametres().historique(khady, "conges", "seuilValidationDrh");
            assertEquals(1, journal.size(), journal.toString());
            assertEquals("khady", ((Map<?, ?>) journal.get(0).get("by")).get("login"));
            assertEquals(true, moteur.transaction(() -> moteur.evaluer(condition, neufJours, khady)), "l'étape de la DRH lit toujours 8");
            // Revenir au défaut donne le défaut de la nouvelle version (12) : 9 jours ouvrés ne passent plus par la DRH.
            moteur.parametres().revenirAuDefaut(khady, "conges", "seuilValidationDrh", Map.of("_version", 1));
            assertEquals(12, ((Number) moteur.parametres().valeursCourantes().get("conges:seuilValidationDrh")).intValue());
            assertEquals(false, moteur.transaction(() -> moteur.evaluer(condition, neufJours, khady)));
        }
    }

    /**
     * Demandes en cours d'approbation (docs/conception-mise-a-jour.md, section 2 et M4). Une réservation de 60 personnes
     * attend le gestionnaire, puis le directeur. Aucune des versions suivantes ne change le schéma, donc aucune migration
     * ne parle du circuit : sans contrôle au démarrage, le gestionnaire viserait l'étape du directeur à sa place.
     */
    @Test
    void unCircuitOuvertQuiNeRetrouvePasSaDefinitionEmpecheDeDemarrer() throws Exception {
        Modele v1 = salles("0.1.0").charger();
        String id = demandeEnCours(v1);

        // Un visa inséré : c'est le cas où un visa faux serait donné sans aucun signe.
        Versions securite = salles("0.2.0").avec(m -> etapes(m).add(1, Map.of("label", "Sécurité", "approver", Map.of("role", "reservations:gestionnaire"))));
        assertTrue(Migration.suivante(v1, Schema.VERSION_SYSTEME, securite.charger(), Renommages.AUCUN, "v2").vide(), "la migration ne voit pas le circuit");
        assertRefus(securite, "étapes « Chef de service », « Gestionnaire des salles », « Directeur » à l'ouverture, "
                + "« Chef de service », « Sécurité », « Gestionnaire des salles », « Directeur » dans le modèle");
        // Deux visas échangés, puis retirés.
        assertRefus(salles("0.2.0").avec(m -> java.util.Collections.swap(etapes(m), 1, 2)), "« Chef de service », « Directeur », « Gestionnaire des salles » dans le modèle");
        assertRefus(salles("0.2.0").avec(m -> etapes(m).subList(1, 3).clear()), "à l'ouverture, « Chef de service » dans le modèle");
        // Transition renommée, qui ne passe plus par un circuit, ou qui ne part plus de l'état.
        assertRefus(salles("0.2.0").avec(m -> transition(m).put("id", "approuver")), "la transition n'est plus dans le modèle");
        assertRefus(salles("0.2.0").avec(m -> transition(m).put("approval", null)), "la transition ne passe plus par ce circuit");
        assertRefus(salles("0.2.0").avec(m -> transition(m).put("from", List.of("BROUILLON"))), "la transition ne part plus de l'état « SOUMISE »");
        // Se passer de la vérification de la base ne lève pas ce refus.
        Exception refus = assertThrows(Exception.class, () -> demarrer(securite.charger(), Map.of("defar.base.verifier", "false")).close());
        assertTrue(cause(refus).contains("1 demande(s) en cours d'approbation"), cause(refus));

        // Une version qui ne touche pas au circuit démarre ; la demande finit avec ses trois visas, chacun de la bonne personne.
        try (ConfigurableApplicationContext application = demarrer(salles("0.2.0").avec(m -> transition(m).put("label", "Accorder")).charger())) {
            Moteur moteur = application.getBean(Moteur.class);
            moteur.transition(moteur.session("gestion"), RESERVATION, id, "valider", Map.of());
            assertEquals("SOUMISE", jdbc.queryForObject("SELECT statut FROM reservations_reservation", String.class));
            assertThrows(Exception.class, () -> moteur.transition(moteur.session("gestion"), RESERVATION, id, "valider", Map.of()));
            moteur.transition(moteur.session("direction"), RESERVATION, id, "valider", Map.of());
            assertEquals("VALIDEE", jdbc.queryForObject("SELECT statut FROM reservations_reservation", String.class));
        }
        // Plus aucune demande en cours : la version refusée démarre.
        demarrer(securite.charger()).close();
        // Un circuit resté ouvert sur un enregistrement supprimé ne compte pas.
        jdbc.update("UPDATE defar_approbation SET statut = 'open'");
        jdbc.update("UPDATE reservations_reservation SET _supprime = true");
        demarrer(securite.charger()).close();
    }

    /** Un état, une transition et un circuit renommés pendant qu'une demande attend son dernier visa : elle finit normalement. */
    @Test
    void uneDemandeEnCoursSuitLesNomsDeSonCycleDeVie() throws Exception {
        Modele v1 = salles("0.1.0").charger();
        String id = demandeEnCours(v1);
        Modele v2 = salles("0.2.0").renommer("SOUMISE", "DEPOSEE").renommer("valider", "approuver").renommer("circuit-validation", "circuit-accord").charger();
        List<Renommages.Operation> trace = new java.util.ArrayList<>(Versions.traceDuCode("StatutReservation", "SOUMISE", "DEPOSEE").operations());
        trace.addAll(Versions.trace("transition", "reservations", "Reservation", "valider", "approuver",
                "circuit", "reservations", "Reservation", "circuit-validation", "circuit-accord").operations());
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, new Renommages(trace), "v2");
        assertEquals(List.of(), migration.aDecider());
        ecrire("V2__version_0_2_0.sql", migration.sql());
        try (ConfigurableApplicationContext application = demarrer(v2)) {
            Moteur moteur = application.getBean(Moteur.class);
            moteur.transition(moteur.session("gestion"), RESERVATION, id, "approuver", Map.of());
            assertEquals("DEPOSEE", jdbc.queryForObject("SELECT statut FROM reservations_reservation", String.class));
            moteur.transition(moteur.session("direction"), RESERVATION, id, "approuver", Map.of());
            assertEquals("VALIDEE", jdbc.queryForObject("SELECT statut FROM reservations_reservation", String.class));
        }
        assertEquals(List.of("circuit-accord"), jdbc.queryForList("SELECT DISTINCT circuit FROM defar_historique WHERE circuit IS NOT NULL", String.class));
        assertEquals(0, compter("SELECT count(*) FROM defar_historique WHERE transition = 'valider' OR 'SOUMISE' IN (etat_depart, etat_arrivee)"));
    }

    /**
     * Un état retiré pendant qu'une demande y attend un visa (docs/conception-mise-a-jour.md, M8) : elle va à l'état choisi,
     * avec sa trace ; son circuit est clos, et si le nouvel état en ouvre un, il s'ouvre au démarrage, une seule fois, avec
     * le même auteur, qui ne peut toujours pas approuver sa propre demande.
     */
    @Test
    void uneDemandeQuitteUnEtatRetire() throws Exception {
        Modele v1 = salles("0.1.0").charger();
        String id = demandeEnCours(v1);
        String auteur = jdbc.queryForObject("SELECT ouverte_par FROM defar_approbation", String.class);
        int notifications = compter("SELECT count(*) FROM defar_notification");
        Modele v2 = salles("0.2.0").renommer("SOUMISE", "EN_EXAMEN").charger();
        Migration sansReponse = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, "v2");
        assertEquals(1, sansReponse.aDecider().size(), sansReponse.aDecider().toString());
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN,
                List.of(new Decisions.Reponse("etat-retire", "reservations:StatutReservation.SOUMISE", "replace", "EN_EXAMEN")), "v2");
        assertEquals(List.of(), migration.aDecider());
        ecrire("V2__version_0_2_0.sql", migration.sql());
        for (int demarrage = 1; demarrage <= 2; demarrage++) {
            demarrer(v2).close();
            assertEquals(List.of("cancelled", "open"), jdbc.queryForList("SELECT statut FROM defar_approbation ORDER BY rang", String.class), "démarrage " + demarrage);
        }
        assertEquals(auteur, jdbc.queryForObject("SELECT ouverte_par FROM defar_approbation WHERE statut = 'open'", String.class));
        assertEquals(notifications, compter("SELECT count(*) FROM defar_notification"), "aucune notification");
        assertEquals(List.of("migrated SOUMISE EN_EXAMEN update", "closed cancelled update"), jdbc.queryForList("SELECT concat_ws(' ', sorte, etat_depart, etat_arrivee, issue, source) "
                + "FROM defar_historique WHERE source = 'update' ORDER BY rang", String.class));
        try (ConfigurableApplicationContext application = demarrer(v2)) {
            Moteur moteur = application.getBean(Moteur.class);
            List<?> entrees = (List<?>) moteur.processus().historique(moteur.session("gestion"), RESERVATION, id, null, null, null, "migrated,closed").get("items");
            Map<?, ?> deplacee = (Map<?, ?>) entrees.get(0);
            assertEquals("migrated", deplacee.get("kind"));
            assertEquals("Mise à jour 0.2.0", ((Map<?, ?>) deplacee.get("by")).get("label"));
            assertEquals("update", ((Map<?, ?>) entrees.get(1)).get("closedBy"));
            // Le nouveau tour repart du premier visa : le gestionnaire n'est pas encore attendu.
            assertThrows(Exception.class, () -> moteur.transition(moteur.session("gestion"), RESERVATION, id, "valider", Map.of()));
            for (String approbateur : List.of("chef", "gestion", "direction")) {
                moteur.transition(moteur.session(approbateur), RESERVATION, id, "valider", Map.of());
            }
            assertEquals("VALIDEE", jdbc.queryForObject("SELECT statut FROM reservations_reservation", String.class));
        }
    }

    /**
     * Un visa ajouté pendant qu'une demande est en cours (docs/conception-mise-a-jour.md, M7) : elle finit avec les visas de
     * sa version, et la demande suivante passe par le nouveau. L'action de refus gardée vaut aussi.
     */
    @Test
    void uneDemandeEnCoursFinitCommePrevu() throws Exception {
        Modele v1 = salles("0.1.0").charger();
        String id = demandeEnCours(v1);
        Versions securite = salles("0.2.0").avec(m -> {
            garder(m, "0.1.0");
            etapes(m).add(0, new HashMap<>(Map.of("label", "Sécurité", "approver", Map.of("user", "gestion"))));
        });
        Modele v2 = securite.charger();
        Migration sansReponse = migrer(v1, v2, new Decisions.Reponse("circuit-change", CIRCUIT, "pending", "Le circuit change : finir ou recommencer ?"));
        assertEquals(List.of("Le circuit change : finir ou recommencer ?"), sansReponse.aDecider());
        Migration migration = migrer(v1, v2, new Decisions.Reponse("circuit-change", CIRCUIT, "finish", null));
        assertEquals(List.of(), migration.aDecider());
        ecrire("V2__version_0_2_0.sql", migration.sql());
        try (ConfigurableApplicationContext application = demarrer(v2)) {
            Moteur moteur = application.getBean(Moteur.class);
            Session gestion = moteur.session("gestion");
            assertEquals("0.1.0", jdbc.queryForObject("SELECT definition FROM defar_approbation", String.class));
            moteur.transition(gestion, RESERVATION, id, "valider", Map.of());
            assertThrows(Exception.class, () -> moteur.transition(gestion, RESERVATION, id, "valider", Map.of()));
            moteur.transition(moteur.session("direction"), RESERVATION, id, "valider", Map.of());
            assertEquals("VALIDEE", jdbc.queryForObject("SELECT statut FROM reservations_reservation", String.class));
            assertEquals(List.of("Chef de service", "Gestionnaire des salles", "Directeur"),
                    jdbc.queryForList("SELECT libelles ->> 'stepLabel' FROM defar_historique WHERE sorte = 'step' ORDER BY rang", String.class));

            String suivante = demande(moteur, "2099-02-05");
            assertEquals(List.of("gestion"), moteur.processus().attendus(suivante), "la demande suivante commence par la sécurité");
            assertEquals(1, compter("SELECT count(*) FROM defar_approbation WHERE statut = 'open' AND definition IS NULL"));
        }
        // Un modèle livré sans la définition gardée ne peut pas servir une demande qui la suit encore.
        jdbc.update("UPDATE defar_approbation SET statut = 'open' WHERE definition IS NOT NULL");
        jdbc.update("UPDATE reservations_reservation SET statut = 'SOUMISE'");
        Exception refus = assertThrows(Exception.class, () -> demarrer(salles("0.2.0").avec(m -> etapes(m).add(0,
                new HashMap<>(Map.of("label", "Sécurité", "approver", Map.of("user", "gestion"))))).charger()).close());
        assertTrue(cause(refus).contains("le circuit de la version 0.1.0, que ces demandes suivent encore, n'est pas dans le modèle"), cause(refus));
    }

    /** Recommencer (M7) : le circuit ouvert est clos, celui de la nouvelle version s'ouvre une seule fois ; les visas donnés ne comptent plus. */
    @Test
    void uneDemandeEnCoursRecommence() throws Exception {
        Modele v1 = salles("0.1.0").charger();
        String id = demandeEnCours(v1);
        jdbc.update("UPDATE defar_approbation SET auteur_declare = 'direction'");
        Modele v2 = salles("0.2.0").avec(m -> etapes(m).add(0, new HashMap<>(Map.of("label", "Sécurité", "approver", Map.of("user", "gestion"))))).charger();
        Migration migration = migrer(v1, v2, new Decisions.Reponse("circuit-change", CIRCUIT, "restart", null));
        ecrire("V2__version_0_2_0.sql", migration.sql());
        for (int demarrage = 1; demarrage <= 2; demarrage++) {
            demarrer(v2).close();
            assertEquals(List.of("cancelled awa direction", "open awa direction"), jdbc.queryForList(
                    "SELECT concat_ws(' ', statut, ouverte_par, auteur_declare) FROM defar_approbation ORDER BY rang", String.class), "démarrage " + demarrage);
        }
        assertEquals(List.of("closed cancelled update"), jdbc.queryForList("SELECT concat_ws(' ', sorte, issue, source) FROM defar_historique WHERE source = 'update'", String.class));
        try (ConfigurableApplicationContext application = demarrer(v2)) {
            Moteur moteur = application.getBean(Moteur.class);
            assertEquals("SOUMISE", jdbc.queryForObject("SELECT statut FROM reservations_reservation", String.class));
            assertEquals(List.of("gestion"), moteur.processus().attendus(id));
            moteur.transition(moteur.session("gestion"), RESERVATION, id, "valider", Map.of());
            assertEquals(List.of("chef"), moteur.processus().attendus(id), "le visa donné avant la mise à jour ne compte plus");
        }
    }

    /**
     * Répéter une mise à jour sur une copie de la base (docs/conception-mise-a-jour.md, M9) : la version démarre, compte,
     * relit les dossiers en cours et rend des nombres, sans rien envoyer ni traiter d'échéance.
     */
    @Test
    void uneRepetitionNeRendQueDesNombres() throws Exception {
        Modele v1 = salles("0.1.0").charger();
        demandeEnCours(v1);
        Modele v2 = salles("0.2.0").avec(m -> {
            garder(m, "0.1.0");
            etapes(m).add(0, new HashMap<>(Map.of("label", "Sécurité", "approver", Map.of("user", "gestion"))));
        }).charger();
        ecrire("V2__version_0_2_0.sql", migrer(v1, v2, new Decisions.Reponse("circuit-change", CIRCUIT, "finish", null)).sql()
                + "\nDELETE FROM rh_socle_agent WHERE matricule = 'direction';\n");
        Path feuille = migrations.resolve("feuille.json");
        Files.writeString(feuille, Json.ecrire(Map.of("format", "defar-feuille-de-repetition/1", "application", "gestion-salles", "from", "0.1.0", "to", "0.2.0",
                "plan", "0".repeat(64), "questions", List.of(
                        Map.of("question", "a".repeat(16), "count", Map.of("what", "approvals", "entity", RESERVATION, "transition", "valider")),
                        Map.of("question", "b".repeat(16), "count", Map.of("what", "value", "value", "SOUMISE", "fields",
                                List.of(Map.of("module", "reservations", "entity", "Reservation", "member", "statut")))),
                        Map.of("question", "c".repeat(16), "count", Map.of("what", "filled", "module", "reservations", "entity", "Salle", "member", "type", "link", true)),
                        Map.of("question", "d".repeat(16), "count", Map.of("what", "empty", "module", "reservations", "entity", "Salle", "member", "localisation"))))));
        java.io.PrintStream console = System.out;
        java.io.ByteArrayOutputStream ecrit = new java.io.ByteArrayOutputStream();
        System.setOut(new java.io.PrintStream(ecrit, true, StandardCharsets.UTF_8));
        try (ConfigurableApplicationContext application = demarrer(v2, Map.of("spring.profiles.active", "repetition", "defar.repetition.feuille", "file:" + feuille))) {
            assertEquals(0, application.getBeanNamesForType(defar.socle.processus.ReprisePeriodique.class).length, "aucune échéance traitée");
            assertEquals(0, application.getBeanNamesForType(defar.socle.processus.Expediteur.class).length, "aucun envoi");
            assertEquals(0, application.getBeanNamesForType(defar.socle.processus.ExpediteurDeCourriels.class).length,
                    "aucun courriel : la file de la base copiée s'adresse à de vraies personnes");
        } finally {
            System.setOut(console);
        }
        String ligne = ecrit.toString(StandardCharsets.UTF_8).lines().filter(l -> l.startsWith(defar.socle.processus.Repetition.MARQUE)).findFirst().orElseThrow();
        String json = ligne.substring(defar.socle.processus.Repetition.MARQUE.length());
        for (String valeur : List.of("Baobab", "awa", "Awa", "Séminaire", "Structure fictive")) {
            assertFalse(json.contains(valeur), "aucune valeur saisie : " + json);
        }
        Map<String, Object> rendu = objet(Json.lire(json));
        assertEquals("{\"before\":1,\"kept\":1,\"closed\":0,\"reopened\":0,\"moved\":0}", Json.ecrire(rendu.get("approvals")));
        assertEquals("{\"people\":1,\"unreadableTasks\":0,\"records\":1,\"unreadableRecords\":0}", Json.ecrire(rendu.get("reading")));
        assertEquals("[1,1,1,1]", Json.ecrire(((List<?>) rendu.get("questions")).stream().map(q -> ((Map<?, ?>) q).get("records")).toList()));
        // Une ligne perdue par la migration, que personne n'a décidée, se voit.
        assertEquals("[\"rows\"]", Json.ecrire(rendu.get("problems")));
        assertEquals(false, rendu.get("succeeded"));
        assertTrue(json.contains("{\"table\":\"rh_socle_agent\",\"before\":4,\"after\":3}"), json);
    }

    private static final String CIRCUIT = "reservations:reserver-salle/workflow.valider";

    private static Migration migrer(Modele v1, Modele v2, Decisions.Reponse reponse) {
        return Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, List.of(reponse), "v2");
    }

    /** Garde le circuit tel que le modèle le décrit à cet instant, comme le fait la livraison d'une mise à jour. */
    @SuppressWarnings("unchecked")
    private static void garder(Map<String, Object> m, String version) {
        Object copie = Json.lire(Json.ecrire(Map.of("version", version, "workflow", workflow(m).get("id"), "transition", transition(m),
                "reject", ((List<Map<String, Object>>) workflow(m).get("transitions")).stream().filter(t -> "rejeter".equals(t.get("id"))).findFirst().orElseThrow(),
                "approval", Versions.objet(Versions.objet(workflow(m), "approvals"), "circuit-validation"))));
        m.put("format", "defar-modele/2");
        m.put("capabilities", List.of("changes/1", "formerCircuits/1"));
        m.put("formerCircuits", List.of(copie));
    }

    /** Base du modèle {@code v1}, où une réservation de 60 personnes a reçu le visa du chef et attend les deux suivants : son identifiant. */
    private String demandeEnCours(Modele v1) throws Exception {
        ecrire("V1__initiale.sql", Migration.initiale(Schema.de(v1), "v1").sql());
        try (ConfigurableApplicationContext application = demarrer(v1)) {
            jdbc.update("INSERT INTO rh_socle_structure (id, code, libelle) VALUES (gen_random_uuid(), 'S1', 'Structure fictive')");
            for (String matricule : List.of("chef", "awa", "gestion", "direction")) {
                jdbc.update("INSERT INTO rh_socle_agent (id, matricule, nom_complet, structure_id) SELECT gen_random_uuid(), ?, ?, id FROM rh_socle_structure",
                        matricule, matricule);
            }
            jdbc.update("INSERT INTO reservations_salle (id, nom, type_id, capacite) SELECT gen_random_uuid(), 'Baobab', id, 100 FROM reservations_type_salle WHERE code = 'REUNION'");
            Moteur moteur = application.getBean(Moteur.class);
            Session chef = moteur.inscrire("chef", "chef", "Chef", List.of("agent"));
            moteur.inscrire("awa", "awa", "Awa", List.of("agent"));
            moteur.inscrire("gestion", "gestion", "Gestion", List.of("gestionnaire-salles"));
            moteur.inscrire("direction", "direction", "Direction", List.of("directeur"));
            String id = demande(moteur, "2099-01-05");
            moteur.transition(chef, RESERVATION, id, "valider", Map.of());
            return id;
        }
    }

    /** Réservation de 60 personnes, saisie et soumise par Awa : son identifiant. */
    private String demande(Moteur moteur, String jour) {
        Session awa = moteur.session("awa");
        String id = (String) moteur.ecriture().creer(awa, RESERVATION, Map.of("objet", "Séminaire", "debut", jour + "T09:00:00Z", "fin", jour + "T11:00:00Z",
                "participants", 60, "salle", jdbc.queryForObject("SELECT id::text FROM reservations_salle", String.class))).get("id");
        moteur.transition(awa, RESERVATION, id, "soumettre", Map.of());
        return id;
    }

    private static final String RESERVATION = "reservations:Reservation";

    /** gestion-salles sans ses parties à implémenter, que le socle seul n'a pas : pas de contrôle de chevauchement, chef nommé. */
    private static Versions salles(String version) {
        return Versions.de("gestion-salles").version(version).avec(m -> {
            Versions.objet(Versions.objet(m, "entities"), RESERVATION).put("validations", List.of());
            etapes(m).set(0, new HashMap<>(Map.of("label", "Chef de service", "approver", Map.of("user", "chef"))));
        });
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> workflow(Map<String, Object> modele) {
        return (Map<String, Object>) ((List<?>) modele.get("workflows")).get(0);
    }

    /** Transition « valider », celle du circuit. */
    @SuppressWarnings("unchecked")
    private static Map<String, Object> transition(Map<String, Object> modele) {
        return ((List<Map<String, Object>>) workflow(modele).get("transitions")).stream().filter(t -> "valider".equals(t.get("id"))).findFirst().orElseThrow();
    }

    @SuppressWarnings("unchecked")
    private static List<Object> etapes(Map<String, Object> modele) {
        return (List<Object>) Versions.objet(Versions.objet(workflow(modele), "approvals"), "circuit-validation").get("steps");
    }

    private void assertRefus(Versions version, String motif) {
        Exception refus = assertThrows(Exception.class, () -> demarrer(version.charger()).close());
        assertTrue(cause(refus).contains("1 demande(s) en cours d'approbation ne correspondent plus au modèle « gestion-salles » version 0.2.0"), cause(refus));
        assertTrue(cause(refus).contains("1 × « reservations:Reservation », transition « valider », circuit « circuit-validation » : "), cause(refus));
        assertTrue(cause(refus).contains(motif), cause(refus));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> objet(Object lu) {
        return (Map<String, Object>) lu;
    }

    private static String cause(Throwable erreur) {
        StringBuilder messages = new StringBuilder();
        for (Throwable t = erreur; t != null; t = t.getCause()) {
            messages.append(t.getMessage()).append(" | ");
        }
        return messages.toString();
    }
}
