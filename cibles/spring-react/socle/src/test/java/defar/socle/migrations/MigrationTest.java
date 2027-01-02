package defar.socle.migrations;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.text.Normalizer;
import java.util.List;
import java.util.Map;

import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Nommage;
import defar.socle.donnees.Schema;
import defar.socle.modele.Modele;

/**
 * Migrations d'une version du modèle à la suivante et vérification de la base, sur PostgreSQL, pour les
 * évolutions qu'un analyste fait dans le studio : chaque cas part d'une base en version N <b>avec des
 * données</b>, applique la migration écrite, puis vérifie la base (comme au démarrage) et les données.
 * Ce qui s'applique tout seul rend la base conforme ; ce qui demande une décision la laisse non conforme
 * (ou, pour une suppression, avec un avertissement et les données intactes) jusqu'à la décision.
 */
class MigrationTest {

    private SingleConnectionDataSource source;
    private JdbcTemplate jdbc;
    private String schema;
    private String adresse;

    @BeforeEach
    void ouvrir() {
        adresse = BaseDeTest.adresseOuIgnorer();
        schema = BaseDeTest.nouveauSchema();
        source = new SingleConnectionDataSource(adresse, true);
        jdbc = new JdbcTemplate(source);
        jdbc.execute("CREATE SCHEMA " + Nommage.citer(schema));
        jdbc.execute("SET search_path TO " + Nommage.citer(schema));
    }

    @AfterEach
    void fermer() {
        if (jdbc != null) {
            jdbc.execute("DROP SCHEMA " + Nommage.citer(schema) + " CASCADE");
            source.destroy();
        }
    }

    // ---------------------------------------------------------------- outils

    private static Versions gs() {
        return Versions.de("gestion-salles");
    }

    /** Base en version {@code v1}, avec un type de salle et une salle ; rend la migration vers {@code v2}. */
    private Migration baseEtMigration(Modele v1, Modele v2, Renommages renommages) {
        jdbc.execute(Migration.initiale(Schema.de(v1), "v1").sql());
        return Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, renommages, "v2");
    }

    private void donneesGestionSalles() {
        jdbc.update("INSERT INTO reservations_type_salle (id, code, libelle) VALUES ('00000000-0000-0000-0000-000000000001', 'REUNION', 'Réunion')");
        jdbc.update("INSERT INTO reservations_salle (id, nom, type_id, capacite, localisation) VALUES "
                + "('00000000-0000-0000-0000-000000000011', 'Baobab', '00000000-0000-0000-0000-000000000001', 12, 'Bâtiment A')");
        jdbc.update("INSERT INTO reservations_reservation (id, objet, statut, salle_id) VALUES "
                + "('00000000-0000-0000-0000-000000000021', 'Comité', 'ANNULEE', '00000000-0000-0000-0000-000000000011')");
    }

    private VerificationDeLaBase verifier(Modele modele) {
        return VerificationDeLaBase.verifier(jdbc, Schema.de(modele));
    }

    private void conforme(Modele modele) {
        VerificationDeLaBase verification = verifier(modele);
        assertEquals(List.of(), verification.ecarts(), "écarts");
        assertEquals(List.of(), verification.avertissements(), "avertissements");
    }

    private Object valeur(String sql) {
        return jdbc.queryForObject(sql, Object.class);
    }

    // ---------------------------------------------------------------- base vide, initiale, tables du système

    @Test
    void uneBaseVideNEstPasConformeEtLeDit() {
        VerificationDeLaBase verification = verifier(gs().charger());
        assertFalse(verification.conforme());
        assertTrue(verification.ecarts().contains("séquence « defar_ordre » absente"), verification.ecarts().toString());
        assertTrue(verification.ecarts().contains("table « reservations_reservation » absente"), verification.ecarts().toString());
    }

    @Test
    void laMigrationInitialeDonneUneBaseConforme() {
        Migration initiale = Migration.initiale(Schema.de(gs().charger()), "initiale");
        assertTrue(initiale.sql().startsWith("-- initiale\n"));
        jdbc.execute(initiale.sql());
        conforme(gs().charger());
    }

    @Test
    void deuxVersionsQuiDonnentLeMemeSchemaNeDemandentPasDeMigration() {
        Migration suivante = Migration.suivante(gs().charger(), Schema.VERSION_SYSTEME, gs().version("0.2.0").charger(), Renommages.AUCUN, "v2");
        assertTrue(suivante.vide());
        assertEquals("", suivante.sql());
    }

    @Test
    void uneBaseCreeeParUnSocleAncienRecoitLesTablesDuSystemeQuiLuiManquent() {
        Modele v1 = gs().charger();
        // Base créée par un socle d'avant l'annuaire persistant (tables du système en version 1).
        jdbc.execute(Migration.initiale(Schema.de(v1, 1), "v1, socle d'avant").sql());
        assertEquals(List.of("table « defar_utilisateur » absente", "table « defar_donnee_initiale » absente"),
                VerificationDeLaBase.verifier(jdbc, Schema.de(v1, 3)).ecarts());

        // Même modèle : la migration suivante n'ajoute que les tables du système (ici jusqu'à la version 3).
        Migration suivante = Migration.suivante(Schema.de(v1, 1), Schema.de(v1, 3), "v1, socle d'après");
        assertEquals(2, suivante.automatiques());
        assertEquals(List.of(), suivante.aDecider());
        assertTrue(suivante.sql().contains("CREATE TABLE \"defar_utilisateur\" (\n  \"login\" text PRIMARY KEY,\n  \"libelle\" text,\n"
                + "  \"roles\" jsonb NOT NULL,\n  \"premiere_connexion\" timestamptz NOT NULL,\n  \"derniere_connexion\" timestamptz NOT NULL\n);\n"), suivante.sql());
        assertTrue(suivante.sql().contains("CREATE TABLE \"defar_donnee_initiale\" (\n  \"entite\" text NOT NULL,\n  \"identite\" text NOT NULL,\n"
                + "  \"enregistrement\" uuid NOT NULL,\n  \"version\" text NOT NULL,\n  \"installee_le\" timestamptz NOT NULL,\n  \"creee\" boolean NOT NULL,\n"
                + "  PRIMARY KEY (\"entite\", \"identite\")\n);\n"),
                suivante.sql());
        jdbc.update("INSERT INTO \"reservations_type_salle\" (\"id\", \"code\", \"libelle\") VALUES (gen_random_uuid(), 'R', 'Réunion')");
        jdbc.execute(suivante.sql());
        VerificationDeLaBase en3 = VerificationDeLaBase.verifier(jdbc, Schema.de(v1, 3));
        assertEquals(List.of(), en3.ecarts());
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM \"reservations_type_salle\"", Integer.class), "données gardées");

        // Base en version 2 (annuaire, sans les données de référence installées) : une seule table à ajouter.
        assertEquals(1, Migration.suivante(Schema.de(v1, 2), Schema.de(v1, 3), "v2").automatiques());
        assertTrue(Migration.suivante(Schema.de(v1), Schema.de(v1), "rien").vide(), "tables du système à jour : rien à migrer");
    }

    /**
     * Tables du système en version 4 (primitives d'exécution) : une base existante en version 3, avec des
     * événements et des échecs, reçoit la colonne profondeur, les obligations relâchées de defar_echec, sa
     * colonne minuteur et les trois tables nouvelles, sans décision à prendre ni donnée perdue ; un échec de
     * minuteur (sans abonnement ni événement) s'y écrit ensuite.
     */
    @Test
    void uneBaseEnVersion3EstMiseANiveauVersLesTablesDesPrimitives() {
        Modele v1 = gs().charger();
        jdbc.execute(Migration.initiale(Schema.de(v1, 3), "v1, socle de l'étape 5").sql());
        jdbc.update("INSERT INTO \"defar_evenement\" (\"id\", \"evenement\", \"version\", \"charge\", \"emis_le\") VALUES (gen_random_uuid(), 'm:E', 1, '{}', now())");
        jdbc.update("INSERT INTO \"defar_echec\" (\"id\", \"abonnement\", \"evenement\", \"evenement_id\", \"survenu_le\", \"code\", \"erreurs\")"
                + " VALUES (gen_random_uuid(), 'm:a', 'm:E', gen_random_uuid(), now(), 'internal', '[]')");
        assertEquals(List.of("colonne « defar_fichier.produit_document » absente (text)", "colonne « defar_fichier.produit_enregistrement » absente (text)",
                "colonne « defar_fichier.produit_sha256 » absente (text)", "colonne « defar_fichier.produit_code » absente (text)",
                "colonne « defar_fichier.specimen » absente (boolean)", "index « ix_defar_fichier_produit_code » absent", "colonne « defar_evenement.profondeur » absente (integer)", "colonne « defar_approbation.auteur_declare » absente (text)", "colonne « defar_approbation.definition » absente (text)",
                "index « ix_defar_approbation_etapes » absent", "index « ix_defar_notification_boite » absent", "index « ix_defar_notification_non_lues » absent",
                "colonne « defar_echec.abonnement » NOT NULL dans la base, facultative dans le modèle",
                "colonne « defar_echec.evenement » NOT NULL dans la base, facultative dans le modèle",
                "colonne « defar_echec.evenement_id » NOT NULL dans la base, facultative dans le modèle",
                "colonne « defar_echec.minuteur » absente (text)",
                "colonne « defar_echec.rejeu_demande_le » absente (timestamptz)", "colonne « defar_echec.rejoue_le » absente (timestamptz)", "table « defar_minuteur » absente", "table « defar_appel » absente",
                "table « defar_tentative » absente", "table « defar_parametre » absente", "table « defar_parametre_journal » absente",
                "table « defar_historique » absente", "table « defar_compteur » absente", "table « defar_courriel » absente", "table « defar_remplacement » absente", "table « defar_modification » absente", "table « defar_reprise » absente", "table « defar_reprise_ligne » absente", "table « defar_version » absente"), verifier(v1).ecarts());

        Migration suivante = Migration.suivante(Schema.de(v1, 3), Schema.de(v1), "v1, socle de l'étape 6");
        assertEquals(List.of(), suivante.aDecider());
        String sql = suivante.sql();
        assertTrue(sql.contains("ALTER TABLE \"defar_evenement\" ADD COLUMN \"profondeur\" integer NOT NULL DEFAULT 0"), sql);
        assertTrue(sql.contains("ALTER TABLE \"defar_echec\" ALTER COLUMN \"abonnement\" DROP NOT NULL"), sql);
        assertTrue(sql.contains("ALTER TABLE \"defar_echec\" ADD COLUMN \"minuteur\" text"), sql);
        assertTrue(sql.contains("CREATE TABLE \"defar_minuteur\" (\n  \"id\" text PRIMARY KEY,"), sql);
        jdbc.execute(sql);
        conforme(v1);
        assertEquals(0, jdbc.queryForObject("SELECT \"profondeur\" FROM \"defar_evenement\"", Integer.class), "événement existant : profondeur 0");
        jdbc.update("INSERT INTO \"defar_echec\" (\"id\", \"minuteur\", \"survenu_le\", \"code\", \"erreurs\") VALUES (gen_random_uuid(), 'm:f/t', now(), 'internal', '[]')");
        assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM \"defar_echec\"", Integer.class), "échec existant gardé, échec de minuteur écrit");
    }

    /**
     * Tables du système en version 7 (documents d'un enregistrement) : une base en version 6, avec un fichier déposé,
     * reçoit les colonnes de la marque d'un document figé et la marque spécimen de defar_fichier, sans décision à
     * prendre ; le fichier existant n'est ni produit ni spécimen.
     */
    @Test
    void uneBaseEnVersion6RecoitLesColonnesDesDocuments() {
        Modele v1 = gs().charger();
        jdbc.execute(Migration.initiale(Schema.de(v1, 6), "v1, socle de l'historique").sql());
        jdbc.update("INSERT INTO \"defar_fichier\" (\"id\", \"nom\", \"type_contenu\", \"taille\", \"contenu\", \"depose_par\", \"depose_le\")"
                + " VALUES (gen_random_uuid(), 'piece.png', 'image/png', 3, 'abc'::bytea, 'awa', now())");
        assertEquals(List.of("colonne « defar_fichier.produit_document » absente (text)", "colonne « defar_fichier.produit_enregistrement » absente (text)",
                "colonne « defar_fichier.produit_sha256 » absente (text)", "colonne « defar_fichier.produit_code » absente (text)",
                "colonne « defar_fichier.specimen » absente (boolean)", "index « ix_defar_fichier_produit_code » absent", "colonne « defar_approbation.auteur_declare » absente (text)", "colonne « defar_approbation.definition » absente (text)",
                "index « ix_defar_approbation_etapes » absent", "index « ix_defar_notification_boite » absent", "index « ix_defar_notification_non_lues » absent",
                "colonne « defar_echec.rejeu_demande_le » absente (timestamptz)", "colonne « defar_echec.rejoue_le » absente (timestamptz)",
                "table « defar_compteur » absente", "table « defar_courriel » absente", "table « defar_remplacement » absente", "table « defar_modification » absente", "table « defar_reprise » absente", "table « defar_reprise_ligne » absente", "table « defar_version » absente"), verifier(v1).ecarts());
        Migration suivante = Migration.suivante(Schema.de(v1, 6), Schema.de(v1), "v1, socle des documents");
        assertEquals(List.of(), suivante.aDecider());
        String sql = suivante.sql();
        assertTrue(sql.contains("ALTER TABLE \"defar_fichier\" ADD COLUMN \"specimen\" boolean NOT NULL DEFAULT false"), sql);
        assertTrue(sql.contains("ALTER TABLE \"defar_fichier\" ADD COLUMN \"produit_code\" text"), sql);
        jdbc.execute(sql);
        conforme(v1);
        assertEquals(Boolean.FALSE, jdbc.queryForObject("SELECT \"specimen\" FROM \"defar_fichier\"", Boolean.class), "fichier existant : pas un spécimen");
        assertEquals(null, jdbc.queryForObject("SELECT \"produit_document\" FROM \"defar_fichier\"", String.class), "fichier existant : pas produit");
    }

    /**
     * Tables du système en version 10 (docs/tenue-en-charge.md) : des index seulement ; une base en version 9 les reçoit,
     * avec les tables des versions 11 et 12,
     * sans décision à prendre, celui qu'ils remplacent disparaît, et ses lignes restent.
     */
    @Test
    void uneBaseEnVersion9RecoitLesIndexDeLaTenueEnCharge() {
        Modele v1 = gs().charger();
        jdbc.execute(Migration.initiale(Schema.de(v1, 9), "v1, socle de la reprise").sql());
        jdbc.update("INSERT INTO \"defar_notification\" (\"id\", \"destinataire\", \"modele\", \"canaux\", \"sujet\", \"corps\", \"emise_le\", \"lue\")"
                + " VALUES (gen_random_uuid(), 'awa', 'reservations:x', '[\"inApp\"]', 'Objet', 'Corps', now(), false)");
        assertEquals(List.of("colonne « defar_approbation.definition » absente (text)", "index « ix_defar_approbation_etapes » absent", "index « ix_defar_notification_boite » absent",
                "index « ix_defar_notification_non_lues » absent",
                "colonne « defar_echec.rejeu_demande_le » absente (timestamptz)", "colonne « defar_echec.rejoue_le » absente (timestamptz)", "table « defar_courriel » absente", "table « defar_remplacement » absente", "table « defar_modification » absente", "table « defar_version » absente"), verifier(v1).ecarts());
        Migration suivante = Migration.suivante(v1, 9, v1, Renommages.AUCUN, "v1, socle de la tenue en charge");
        assertEquals(List.of(), suivante.aDecider());
        jdbc.execute(suivante.sql());
        conforme(v1);
        assertEquals(List.of("ix_defar_notification_boite", "ix_defar_notification_non_lues"), jdbc.queryForList("SELECT indexname::text FROM pg_indexes"
                + " WHERE schemaname = current_schema() AND tablename = 'defar_notification' AND indexname LIKE 'ix%' ORDER BY 1", String.class));
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM \"defar_notification\"", Integer.class));
    }

    /**
     * Spécimens de signature (docs/execution.md, « Spécimens de signature ») : un attribut image déjà rempli qui devient
     * renderOnly ; le fichier attaché reçoit la marque specimen à la migration (le socle ne sert plus à personne un
     * fichier marqué, Lecture.lireFichier), un fichier qui n'est attaché nulle part ne la reçoit pas, et la migration
     * suivante, où l'attribut était déjà renderOnly, n'a plus rien à marquer.
     */
    @Test
    void unAttributImageDevenuRenderOnlyMarqueSesFichiersCommeSpecimens() {
        Modele v1 = gs().charger();
        Modele v2 = gs().version("0.2.0")
                .avec(m -> {
                    m.put("format", "defar-modele/2");
                    m.put("capabilities", List.of("changes/1", "documents/1"));
                })
                .modifierMembre("reservations:Salle", "photo", Map.of("renderOnly", Map.of("holder", "responsable")))
                .ajouterMembre("reservations:Salle", "responsable", Map.of("kind", "relation", "relation", "manyToOne", "target", "rh-socle:Agent"))
                .charger();
        Migration migration = baseEtMigration(v1, v2, Renommages.AUCUN);
        donneesGestionSalles();
        jdbc.update("INSERT INTO \"defar_fichier\" (\"id\", \"nom\", \"type_contenu\", \"taille\", \"contenu\", \"depose_par\", \"depose_le\") VALUES "
                + "('00000000-0000-0000-0000-0000000000f1', 'photo.png', 'image/png', 3, 'abc'::bytea, 'awa', now()), "
                + "('00000000-0000-0000-0000-0000000000f2', 'autre.png', 'image/png', 3, 'abc'::bytea, 'awa', now())");
        jdbc.update("UPDATE reservations_salle SET photo_id = '00000000-0000-0000-0000-0000000000f1'");
        assertTrue(migration.sql().contains("-- Spécimens de signature"), migration.sql());
        assertTrue(migration.sql().contains("UPDATE \"defar_fichier\" SET \"specimen\" = true WHERE \"id\" IN (SELECT \"photo_id\" FROM \"reservations_salle\" "
                + "WHERE \"photo_id\" IS NOT NULL) AND NOT \"specimen\";"), migration.sql());
        jdbc.execute(migration.sql());
        conforme(v2);
        assertEquals(Boolean.TRUE, valeur("SELECT specimen FROM defar_fichier WHERE nom = 'photo.png'"), "fichier attaché : spécimen");
        assertEquals(Boolean.FALSE, valeur("SELECT specimen FROM defar_fichier WHERE nom = 'autre.png'"), "fichier libre : inchangé");
        assertEquals(List.of(), Migration.specimens(v2, Schema.VERSION_SYSTEME, gs().version("0.3.0").avec(m -> {
            m.put("format", "defar-modele/2");
            m.put("capabilities", List.of("changes/1", "documents/1"));
        }).modifierMembre("reservations:Salle", "photo", Map.of("renderOnly", Map.of("holder", "responsable")))
                .ajouterMembre("reservations:Salle", "responsable", Map.of("kind", "relation", "relation", "manyToOne", "target", "rh-socle:Agent")).charger(),
                Correspondance.AUCUNE), "déjà renderOnly : rien à marquer");
        // Base en version 6 (la marque naît) : un attribut déjà renderOnly marque aussi ses fichiers.
        assertEquals(1, Migration.specimens(v2, 6, v2, Correspondance.AUCUNE).size());
    }

    // ---------------------------------------------------------------- ajouts : appliqués d'office

    @Test
    void entiteEtRelationsAjouteesSontCreeesEtLesDonneesRestent() {
        Modele v1 = gs().charger();
        Modele v2 = gs().version("0.2.0")
                .ajouterEntite("reservations:Equipement", "code", false, Map.of(
                        "code", Map.of("type", "text", "required", true, "unique", true),
                        "salle", Map.of("kind", "relation", "relation", "manyToOne", "target", "reservations:Salle")))
                .ajouterMembre("reservations:Salle", "responsable", Map.of("kind", "relation", "relation", "manyToOne", "target", "rh-socle:Agent"))
                .ajouterMembre("reservations:Salle", "typesAdmis", Map.of("kind", "relation", "relation", "manyToMany", "target", "reservations:TypeSalle"))
                .charger();
        Migration migration = baseEtMigration(v1, v2, Renommages.AUCUN);
        donneesGestionSalles();
        assertEquals(List.of(), migration.aDecider());
        assertTrue(migration.sql().contains("CREATE TABLE \"reservations_equipement\""), migration.sql());
        assertTrue(migration.sql().contains("ALTER TABLE \"reservations_salle\" ADD COLUMN \"responsable_id\" uuid;"), migration.sql());
        assertTrue(migration.sql().contains("CREATE TABLE \"reservations_salle__types_admis\""), migration.sql());
        jdbc.execute(migration.sql());
        conforme(v2);
        assertEquals("Baobab", valeur("SELECT nom FROM reservations_salle"));
        jdbc.update("INSERT INTO reservations_equipement (id, code, salle_id) VALUES (gen_random_uuid(), 'VIDEO', '00000000-0000-0000-0000-000000000011')");
        jdbc.update("INSERT INTO reservations_salle__types_admis (source_id, cible_id, rang) VALUES "
                + "('00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000001', 0)");
    }

    @Test
    void unAttributFacultatifAjouteLaisseLesEnregistrementsSansValeur() {
        Modele v1 = gs().charger();
        Modele v2 = gs().version("0.2.0").ajouterMembre("reservations:Salle", "etage", Map.of("type", "integer")).charger();
        Migration migration = baseEtMigration(v1, v2, Renommages.AUCUN);
        donneesGestionSalles();
        assertEquals(1, migration.automatiques());
        assertTrue(migration.sql().contains("ALTER TABLE \"reservations_salle\" ADD COLUMN \"etage\" bigint;\n"), migration.sql());
        assertEquals(List.of(), migration.aSavoir());
        jdbc.execute(migration.sql());
        conforme(v2);
        assertNull(valeur("SELECT etage FROM reservations_salle"));
    }

    @Test
    void unAttributDevenuObligatoireNeChangePasLaBaseEtLeDit() {
        Modele v1 = gs().charger();
        Modele v2 = gs().version("0.2.0").modifierMembre("reservations:Salle", "localisation", Map.of("required", true))
                .ajouterMembre("reservations:Salle", "batiment", Map.of("type", "text", "required", true, "default", "Siège")).charger();
        Migration migration = baseEtMigration(v1, v2, Renommages.AUCUN);
        donneesGestionSalles();
        jdbc.update("INSERT INTO reservations_salle (id, nom, type_id, capacite) VALUES (gen_random_uuid(), 'Fromager', '00000000-0000-0000-0000-000000000001', 4)");
        // Seule la colonne ajoutée change la base (facultative pour elle : l'obligation est contrôlée par le moteur).
        assertEquals(1, migration.automatiques());
        assertEquals(List.of(), migration.aDecider());
        assertEquals(2, migration.aSavoir().size(), migration.aSavoir().toString());
        assertTrue(migration.aSavoir().get(0).startsWith("« reservations:Salle.localisation » devient obligatoire : les enregistrements existants sans valeur "
                + "restent tels quels ; le moteur n'exige la valeur qu'à la création et quand l'attribut est modifié"), migration.aSavoir().toString());
        assertTrue(migration.aSavoir().get(1).startsWith("« reservations:Salle.batiment » est ajouté, obligatoire"), migration.aSavoir().toString());
        assertTrue(migration.sql().contains("-- SELECT count(*) FROM \"reservations_salle\" WHERE \"localisation\" IS NULL;\n"), migration.sql());
        assertTrue(migration.sql().contains("-- UPDATE \"reservations_salle\" SET \"batiment\" = 'Siège' WHERE \"batiment\" IS NULL"), migration.sql());
        assertEquals(List.of(), DecisionsEnAttente.dans(migration.sql()), "rien à trancher");
        jdbc.execute(migration.sql());
        conforme(v2);
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM reservations_salle WHERE localisation IS NULL", Integer.class), "valeur vide gardée");

        // Sans autre changement du schéma, aucune migration n'est écrite, mais la remarque est rendue.
        Migration seule = Migration.suivante(v1, Schema.VERSION_SYSTEME, gs().version("0.2.0")
                .modifierMembre("reservations:Salle", "localisation", Map.of("required", true)).charger(), Renommages.AUCUN, "v2");
        assertTrue(seule.vide());
        assertEquals(1, seule.aSavoir().size());
    }

    @Test
    void uneEnumerationEtendueEstAppliqueeEtLesValeursRestent() {
        Modele v1 = gs().charger();
        Versions v = gs().version("0.2.0");
        v.codes("reservations:StatutReservation").add(Map.of("code", "ARCHIVEE", "label", "Archivée"));
        Modele v2 = v.charger();
        Migration migration = baseEtMigration(v1, v2, Renommages.AUCUN);
        donneesGestionSalles();
        assertTrue(migration.sql().contains("ALTER TABLE \"reservations_reservation\" DROP CONSTRAINT \"ck_reservations_reservation_statut\";\n"
                + "ALTER TABLE \"reservations_reservation\" ADD CONSTRAINT \"ck_reservations_reservation_statut\" CHECK (\"statut\" IN "
                + "('BROUILLON', 'SOUMISE', 'VALIDEE', 'REJETEE', 'ANNULEE', 'ARCHIVEE'));\n"), migration.sql());
        jdbc.execute(migration.sql());
        conforme(v2);
        jdbc.update("UPDATE reservations_reservation SET statut = 'ARCHIVEE'");
    }

    @Test
    void uneEnumerationReduiteEstADeciderEtLaBaseNonConformeJusquALaDecision() {
        Modele v1 = gs().charger();
        Versions v = gs().version("0.2.0");
        v.codes("reservations:StatutReservation").removeIf(code -> "ANNULEE".equals(((Map<?, ?>) code).get("code")));
        Modele v2 = v.charger();
        Migration migration = baseEtMigration(v1, v2, Renommages.AUCUN);
        donneesGestionSalles();
        assertEquals(0, migration.automatiques());
        assertEquals(List.of("les codes permis de « reservations_reservation.statut » changent (retirés : ANNULEE) : les valeurs existantes sont à reprendre "
                + "(l'application refuse de démarrer d'ici là)"), migration.aDecider());
        assertEquals(1, DecisionsEnAttente.dans(migration.sql()).size());
        assertTrue(migration.sql().contains("-- avant, par exemple : UPDATE \"reservations_reservation\" SET \"statut\" = 'BROUILLON' WHERE \"statut\" IN ('ANNULEE')"),
                migration.sql());
        jdbc.execute(migration.sql()); // non tranchée : sans effet (Flyway la refuse, voir plus bas)
        List<String> ecarts = verifier(v2).ecarts();
        assertEquals(1, ecarts.size(), ecarts.toString());
        assertTrue(ecarts.get(0).startsWith("codes permis de « reservations_reservation.statut » : ") && ecarts.get(0).contains("ANNULEE")
                && ecarts.get(0).endsWith(" dans la base, [BROUILLON, SOUMISE, VALIDEE, REJETEE] dans le modèle"), ecarts.toString());
        // Décision : reprendre les valeurs, puis la contrainte.
        jdbc.update("UPDATE reservations_reservation SET statut = 'REJETEE' WHERE statut = 'ANNULEE'");
        jdbc.execute("ALTER TABLE reservations_reservation DROP CONSTRAINT ck_reservations_reservation_statut");
        jdbc.execute("ALTER TABLE reservations_reservation ADD CONSTRAINT ck_reservations_reservation_statut CHECK (statut IN ('BROUILLON', 'SOUMISE', 'VALIDEE', 'REJETEE'))");
        conforme(v2);
    }

    @Test
    void uneListeDeReferenceAjouteeEstCreeeSesDonneesSInstallentAuDemarrage() {
        Modele v1 = gs().charger();
        Modele v2 = gs().version("0.2.0")
                .ajouterEntite("reservations:Equipement", "code", true, Map.of("code", Map.of("type", "text", "required", true, "unique", true),
                        "libelle", Map.of("type", "text")))
                .donneesDeReference("reservations:Equipement", List.of(Map.of("code", "VIDEO", "libelle", "Vidéoprojecteur")))
                .donneesDeReference("reservations:TypeSalle", List.of(Map.of("code", "AMPHI", "libelle", "Amphithéâtre")))
                .charger();
        Migration migration = baseEtMigration(v1, v2, Renommages.AUCUN);
        assertTrue(migration.sql().contains("CREATE TABLE \"reservations_equipement\""));
        assertEquals(List.of("données de référence de « reservations:TypeSalle » : 1 ligne(s) ajoutée(s) (AMPHI), installée(s) au prochain démarrage"),
                migration.aSavoir());
        jdbc.execute(migration.sql());
        conforme(v2);
        // L'installation elle-même : DemarrageApresMigrationTest.
    }

    @Test
    void desDonneesDeReferenceModifieesOuRetireesNeChangentPasUneBaseEnServiceEtLeDit() {
        Modele v1 = gs().charger();
        Modele v2 = gs().version("0.2.0").avec(m -> {
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> lignes = (List<Map<String, Object>>) ((Map<String, Object>) ((List<?>) m.get("seed")).get(0)).get("rows");
            lignes.get(0).put("libelle", "Salle de réunion (petite)");
            lignes.remove(2);
        }).charger();
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, "v2");
        assertTrue(migration.vide());
        assertEquals(List.of("données de référence de « reservations:TypeSalle » : ligne(s) REUNION modifiée(s) dans le modèle ; une base en service garde les siennes "
                + "(les données de référence ne s'installent qu'une fois) : à reprendre à la main au besoin",
                "données de référence de « reservations:TypeSalle » : ligne(s) CONFERENCE retirée(s) du modèle ; elles restent dans une base en service"),
                migration.aSavoir());
    }

    // ---------------------------------------------------------------- unicité

    /**
     * Attribut devenu unique (écart 58, D23 de dotnet-react) : l'index peut être refusé par les lignes existantes,
     * il est donc « À DÉCIDER » ; l'instruction proposée, décommentée, garde la migration (message et requête
     * des doublons) avant de poser l'index.
     */
    @Test
    void uneUniciteAjouteeAUnAttributExistantEstADeciderEtGardeeUneFoisDecommentee() {
        Modele v1 = gs().charger();
        Modele v2 = gs().version("0.2.0").modifierMembre("reservations:TypeSalle", "libelle", Map.of("unique", true))
                .ajouterMembre("reservations:Salle", "etage", Map.of("type", "integer")).charger();
        Migration migration = baseEtMigration(v1, v2, Renommages.AUCUN);
        donneesGestionSalles();
        assertEquals(1, migration.aDecider().size(), migration.aDecider().toString());
        assertTrue(migration.aDecider().get(0).startsWith("« reservations_type_salle.libelle » devient unique (refusé si des enregistrements existants portent la même valeur)"),
                migration.aDecider().toString());
        String garde = "-- DO $defar$ BEGIN IF EXISTS (SELECT \"libelle\", count(*) FROM \"reservations_type_salle\" WHERE \"libelle\" IS NOT NULL "
                + "AND NOT \"_supprime\" GROUP BY \"libelle\" HAVING count(*) > 1) THEN RAISE EXCEPTION";
        String index = "-- CREATE UNIQUE INDEX \"ux_reservations_type_salle_libelle\" ON \"reservations_type_salle\" (\"libelle\") WHERE NOT \"_supprime\";";
        assertTrue(migration.sql().contains(garde), migration.sql());
        assertTrue(migration.sql().contains(index), migration.sql());
        assertFalse(migration.sql().lines().anyMatch(l -> l.startsWith("CREATE UNIQUE INDEX")), "aucun index unique posé d'office : " + migration.sql());

        // Non tranchée : le reste s'applique (sans effet sur l'unicité) ; la vérification voit l'index manquant.
        jdbc.update("INSERT INTO reservations_type_salle (id, code, libelle) VALUES (gen_random_uuid(), 'R2', 'Réunion')");
        jdbc.execute(migration.sql());
        assertTrue(verifier(v2).ecarts().stream().anyMatch(e -> e.contains("ux_reservations_type_salle_libelle")), verifier(v2).ecarts().toString());

        // Tranchée (garde et index décommentés), avec un doublon parmi les vivants : la garde arrête, rien n'est posé.
        String tranchee = migration.sql().replace(garde, garde.substring(3)).replace(index, index.substring(3))
                .replaceAll("(?m)^-- À DÉCIDER : (.*)$", "-- DÉCIDÉ : $1");
        String decision = tranchee.substring(tranchee.indexOf("-- DÉCIDÉ : « reservations_type_salle.libelle"));
        Exception arret = assertThrows(Exception.class, () -> jdbc.execute(decision));
        assertTrue(arret.getMessage().contains("Unicité de « reservations_type_salle.libelle » : des enregistrements existants ont la même valeur"), arret.getMessage());

        // Un doublon supprimé logiquement ne compte pas (index partiel) : la décision passe, la base est conforme.
        jdbc.update("UPDATE reservations_type_salle SET _supprime = true WHERE code = 'R2'");
        jdbc.execute(decision);
        conforme(v2);
        assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM reservations_type_salle", Integer.class));
    }

    @Test
    void uneUniciteSurUneColonneNouvelleOuRestreinteAuxVivantsSAppliqueDOffice() {
        Modele v1 = gs().charger();
        Modele v2 = gs().version("0.2.0").ajouterMembre("reservations:Salle", "inventaire", Map.of("type", "text", "unique", true)).charger();
        Migration migration = baseEtMigration(v1, v2, Renommages.AUCUN);
        donneesGestionSalles();
        assertEquals(List.of(), migration.aDecider());
        assertTrue(migration.sql().contains("\nCREATE UNIQUE INDEX \"ux_reservations_salle_inventaire\""), migration.sql());
        jdbc.execute(migration.sql());
        conforme(v2);
    }

    @Test
    void lUniciteRendueAToutesLesLignesParLeRetraitDeLaSuppressionLogiqueEstADecider() {
        Modele v1 = gs().charger();
        Modele v2 = gs().version("0.2.0").comportement("reservations:Salle", "softDelete", false).charger();
        Migration migration = baseEtMigration(v1, v2, Renommages.AUCUN);
        assertTrue(migration.aDecider().stream().anyMatch(d -> d.startsWith("« reservations_salle.nom » devient unique")), migration.aDecider().toString());
        assertTrue(migration.sql().contains("-- DROP INDEX IF EXISTS \"ux_reservations_salle_nom\";\n-- DO $defar$"), migration.sql());
    }

    // ---------------------------------------------------------------- suppression logique

    @Test
    void laSuppressionLogiqueActiveeAjouteLaMarqueEtRendLUniciteSurLesVivants() {
        Modele v1 = gs().comportement("reservations:Salle", "softDelete", false).charger();
        Modele v2 = gs().version("0.2.0").charger();
        Migration migration = baseEtMigration(v1, v2, Renommages.AUCUN);
        donneesGestionSalles();
        assertEquals(List.of(), migration.aDecider());
        assertTrue(migration.sql().contains("ALTER TABLE \"reservations_salle\" ADD COLUMN \"_supprime\" boolean NOT NULL DEFAULT false;\n"), migration.sql());
        assertTrue(migration.sql().contains("DROP INDEX \"ux_reservations_salle_nom\";\n"), migration.sql());
        assertTrue(migration.sql().contains("CREATE UNIQUE INDEX \"ux_reservations_salle_nom\" ON \"reservations_salle\" (\"nom\") WHERE NOT \"_supprime\";\n"),
                migration.sql());
        jdbc.execute(migration.sql());
        conforme(v2);
        assertEquals(Boolean.FALSE, valeur("SELECT _supprime FROM reservations_salle"));
    }

    @Test
    void laSuppressionLogiqueRetireeEstADeciderEtNeRendJamaisVisiblesLesSupprimes() {
        Modele v1 = gs().charger();
        Modele v2 = gs().version("0.2.0").comportement("reservations:Salle", "softDelete", false).charger();
        Migration migration = baseEtMigration(v1, v2, Renommages.AUCUN);
        donneesGestionSalles();
        jdbc.update("INSERT INTO reservations_salle (id, nom, type_id, capacite, _supprime) VALUES "
                + "(gen_random_uuid(), 'Ancienne', '00000000-0000-0000-0000-000000000001', 3, true)");
        // Deux décisions : les supprimés, et l'unicité du nom étendue à toutes les lignes (index sans filtre des vivants).
        assertEquals(2, migration.aDecider().size(), migration.aDecider().toString());
        assertTrue(migration.aDecider().get(0).startsWith("la suppression logique est retirée de « reservations_salle »"), migration.aDecider().toString());
        assertTrue(migration.aDecider().get(1).startsWith("« reservations_salle.nom » devient unique"), migration.aDecider().toString());
        assertTrue(migration.sql().contains("-- DELETE FROM \"reservations_salle\" WHERE \"_supprime\";\n-- SET CONSTRAINTS ALL IMMEDIATE;\n"
                + "-- ALTER TABLE \"reservations_salle\" DROP COLUMN \"_supprime\";\n-- SET CONSTRAINTS ALL DEFERRED;"),
                migration.sql());
        jdbc.execute(migration.sql());
        // Tant qu'il reste des supprimés et la colonne : écart (ils redeviendraient visibles).
        assertTrue(verifier(v2).ecarts().get(0).startsWith("colonne « reservations_salle._supprime » en trop, avec des enregistrements supprimés logiquement"),
                verifier(v2).ecarts().toString());
        jdbc.update("DELETE FROM reservations_salle WHERE _supprime");
        assertEquals(List.of("colonne « reservations_salle._supprime » en trop (absente du modèle)"), verifier(v2).avertissements());
        jdbc.execute("ALTER TABLE reservations_salle DROP COLUMN _supprime");
        // L'index partiel est parti avec la colonne : la seconde décision pose l'unicité sur toutes les lignes.
        jdbc.execute("CREATE UNIQUE INDEX \"ux_reservations_salle_nom\" ON \"reservations_salle\" (\"nom\")");
        conforme(v2);
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM reservations_salle", Integer.class));
    }

    /**
     * Les deux décisions de la suppression logique retirée, tranchées en décommentant chacune sa proposition
     * principale, donnent une migration qui s'applique entière : l'index partiel ({@code WHERE NOT _supprime}) part
     * avec la colonne, le retrait de l'index remplacé est donc proposé {@code IF EXISTS} (avant : « index
     * ux_reservations_salle_nom does not exist »).
     */
    @Test
    void laSuppressionLogiqueRetireeEtLUniciteEtendueSAppliquentEntieresUneFoisTranchees() {
        Modele v1 = gs().charger();
        Modele v2 = gs().version("0.2.0").comportement("reservations:Salle", "softDelete", false).charger();
        Migration migration = baseEtMigration(v1, v2, Renommages.AUCUN);
        donneesGestionSalles();
        jdbc.update("INSERT INTO reservations_salle (id, nom, type_id, capacite, _supprime) VALUES "
                + "(gen_random_uuid(), 'Baobab', '00000000-0000-0000-0000-000000000001', 3, true)");
        String tranchee = trancher(migration.sql(), "-- DELETE FROM ", "-- SET CONSTRAINTS ", "-- ALTER TABLE \"reservations_salle\" DROP COLUMN \"_supprime\";", "-- DROP INDEX ",
                "-- DO $defar$", "-- CREATE UNIQUE INDEX ");
        assertEquals(List.of(), DecisionsEnAttente.dans(tranchee), tranchee);
        jdbc.execute(tranchee);
        conforme(v2);
        assertEquals(List.of("Baobab"), jdbc.queryForList("SELECT nom FROM reservations_salle", String.class), "le supprimé homonyme est parti");
    }

    /** Colonne gardée (supprimés déjà purgés) : la même proposition d'unicité, décommentée, remplace l'index partiel. */
    @Test
    void laSuppressionLogiqueRetireeColonneGardeeLUniciteEtendueSAppliqueUneFoisTranchee() {
        Modele v1 = gs().charger();
        Modele v2 = gs().version("0.2.0").comportement("reservations:Salle", "softDelete", false).charger();
        Migration migration = baseEtMigration(v1, v2, Renommages.AUCUN);
        donneesGestionSalles();
        String tranchee = trancher(migration.sql(), "-- DROP INDEX ", "-- DO $defar$", "-- CREATE UNIQUE INDEX ");
        jdbc.execute(tranchee);
        assertEquals(List.of(), verifier(v2).ecarts(), verifier(v2).ecarts().toString());
        assertEquals(List.of("colonne « reservations_salle._supprime » en trop (absente du modèle)"), verifier(v2).avertissements());
        assertEquals("", valeur("SELECT COALESCE(pg_get_expr(indpred, indrelid), '') FROM pg_index WHERE indexrelid = 'ux_reservations_salle_nom'::regclass"),
                "index sur toutes les lignes");
    }

    /**
     * Relation renommée sans trace : la reprise proposée (recopier puis supprimer l'ancienne colonne), décommentée,
     * s'applique dans la transaction de la migration. La recopie d'une clé étrangère vérifiée en fin de transaction
     * laissait un contrôle en attente, et PostgreSQL refusait l'ALTER TABLE qui suit (« pending trigger events »).
     */
    @Test
    void laRepriseDUneRelationRenommeeSansTraceSAppliqueEntiere() {
        Modele v1 = gs().charger();
        Modele v2 = gs().version("0.2.0").renommer("demandeur", "auteur").charger();
        Migration migration = baseEtMigration(v1, v2, Renommages.AUCUN);
        donneesGestionSalles();
        jdbc.update("INSERT INTO rh_socle_agent (id, matricule, nom_complet) VALUES ('00000000-0000-0000-0000-0000000000a1', 'A001', 'Awa')");
        jdbc.update("UPDATE reservations_reservation SET demandeur_id = '00000000-0000-0000-0000-0000000000a1'");
        assertEquals(1, migration.aDecider().size(), migration.aDecider().toString());
        String tranchee = trancher(migration.sql(), "-- UPDATE ", "-- SET CONSTRAINTS ", "-- ALTER TABLE \"reservations_reservation\" DROP COLUMN ");
        jdbc.execute(tranchee);
        assertEquals("00000000-0000-0000-0000-0000000000a1", String.valueOf(valeur("SELECT auteur_id FROM reservations_reservation")));
        conforme(v2);
    }

    /** Tranche une migration comme l'analyste : marques remplacées par « DÉCIDÉ », lignes de ces débuts décommentées. */
    private static String trancher(String sql, String... debuts) {
        StringBuilder sortie = new StringBuilder();
        for (String ligne : sql.split("\n", -1)) {
            String l = ligne.replace("-- À DÉCIDER : ", "-- DÉCIDÉ : ");
            for (String debut : debuts) {
                if (l.startsWith(debut)) {
                    l = l.substring(3);
                    break;
                }
            }
            sortie.append(l).append('\n');
        }
        return sortie.toString();
    }

    // ---------------------------------------------------------------- renommages tracés

    @Test
    void uneEntiteRenommeeParLOutillageEstRenommeeDansLaBaseAvecSesDonnees() {
        Modele v1 = gs().charger();
        Modele v2 = gs().version("0.2.0").renommer("reservations:TypeSalle", "reservations:CategorieSalle").charger();
        Migration migration = baseEtMigration(v1, v2, Versions.trace("entite", "reservations", null, "TypeSalle", "CategorieSalle"));
        donneesGestionSalles();
        jdbc.update("INSERT INTO defar_approbation (id, entite, enregistrement, workflow, transition, circuit, statut, ouverte_le, etapes) VALUES "
                + "(gen_random_uuid(), 'reservations:TypeSalle', '00000000-0000-0000-0000-000000000001', 'w', 't', 'c', 'en cours', now(), '[]')");
        jdbc.update("INSERT INTO defar_donnee_initiale (entite, identite, enregistrement, version, installee_le, creee) VALUES "
                + "('reservations:TypeSalle', 'cle:REUNION', '00000000-0000-0000-0000-000000000001', '0.1.0', now(), true)");
        // L'historique des actes (tables du système, version 6) cite aussi l'entité : Historique.lignes filtre par « entite ».
        jdbc.update("INSERT INTO defar_historique (id, entite, enregistrement, sorte, instant, par_libelle, libelles, source) VALUES "
                + "(gen_random_uuid(), 'reservations:TypeSalle', '00000000-0000-0000-0000-000000000001', 'created', now(), 'Système', '{}', 'engine')");

        assertEquals(List.of(), migration.aDecider());
        assertEquals(List.of("entité « reservations:TypeSalle » renommée « reservations:CategorieSalle » (test)"), migration.renommages());
        String sql = migration.sql();
        assertTrue(sql.contains("ALTER TABLE \"reservations_type_salle\" RENAME TO \"reservations_categorie_salle\";\n"), sql);
        assertTrue(sql.contains("ALTER INDEX IF EXISTS \"reservations_type_salle_pkey\" RENAME TO \"reservations_categorie_salle_pkey\";\n"), sql);
        assertTrue(sql.contains("ALTER INDEX \"ux_reservations_type_salle_code\" RENAME TO \"ux_reservations_categorie_salle_code\";\n"), sql);
        assertTrue(sql.contains("UPDATE \"defar_approbation\" SET \"entite\" = 'reservations:CategorieSalle' WHERE \"entite\" = 'reservations:TypeSalle';\n"), sql);
        assertTrue(sql.contains("UPDATE \"defar_historique\" SET \"entite\" = 'reservations:CategorieSalle' WHERE \"entite\" = 'reservations:TypeSalle';\n"), sql);
        assertFalse(sql.contains("DROP TABLE"), sql);
        assertFalse(sql.contains("CREATE TABLE"), sql);

        jdbc.execute(sql);
        conforme(v2);
        assertEquals("Réunion", valeur("SELECT libelle FROM reservations_categorie_salle WHERE code = 'REUNION'"), "données gardées");
        assertEquals("reservations:CategorieSalle", valeur("SELECT entite FROM defar_approbation"));
        assertEquals("reservations:CategorieSalle", valeur("SELECT entite FROM defar_donnee_initiale"));
        assertEquals("reservations:CategorieSalle", valeur("SELECT entite FROM defar_historique"));
        // La clé étrangère de la salle suit la table renommée.
        assertThrows(Exception.class, () -> jdbc.update("UPDATE reservations_salle SET type_id = gen_random_uuid()"));
    }

    @Test
    void desAttributsEtUneRelationRenommesGardentLeursValeurs() {
        Modele v1 = gs().charger();
        Modele v2 = gs().version("0.2.0").renommer("capacite", "places").renommer("localisation", "emplacement").charger();
        // Trace réelle : capacite → nbPlaces → places (renommée deux fois), localisation → emplacement.
        Migration migration = baseEtMigration(v1, v2, Versions.trace(
                "membre", "reservations", "Salle", "capacite", "nbPlaces",
                "membre", "reservations", "Salle", "localisation", "emplacement",
                "role", "reservations", null, "gestionnaire", "responsable",
                "membre", "reservations", "Salle", "nbPlaces", "places"));
        donneesGestionSalles();
        assertEquals(List.of(), migration.aDecider());
        // Deux colonnes renommées, et les clés de l'historique des actes de l'entité (une instruction pour ses deux membres),
        // et le journal des modifications (valeurs changées et compositions).
        assertEquals(5, migration.automatiques(), migration.sql());
        assertTrue(migration.sql().contains("ALTER TABLE \"reservations_salle\" RENAME COLUMN \"capacite\" TO \"places\";\n"), migration.sql());
        jdbc.execute(migration.sql());
        conforme(v2);
        assertEquals(12L, ((Number) valeur("SELECT places FROM reservations_salle")).longValue());
        assertEquals("Bâtiment A", valeur("SELECT emplacement FROM reservations_salle"));
    }

    @Test
    void uneRelationRenommeeRenommeSaColonneSonIndexEtSaCleEtrangere() {
        Modele v1 = Versions.de("suivi-achats").charger();
        Modele v2 = Versions.de("suivi-achats").version("0.2.0").renommer("receptionnaire", "recepteur").charger();
        Migration migration = baseEtMigration(v1, v2, Versions.trace("membre", "achats", "Reception", "receptionnaire", "recepteur"));
        String sql = migration.sql();
        assertEquals(List.of(), migration.aDecider());
        assertTrue(sql.contains("ALTER TABLE \"achats_reception\" RENAME COLUMN \"receptionnaire_id\" TO \"recepteur_id\";\n"), sql);
        assertTrue(sql.contains("ALTER INDEX \"ix_achats_reception_receptionnaire_id\" RENAME TO \"ix_achats_reception_recepteur_id\";\n"), sql);
        assertTrue(sql.contains("ALTER TABLE \"achats_reception\" RENAME CONSTRAINT \"fk_achats_reception_receptionnaire_id\" TO \"fk_achats_reception_recepteur_id\";\n"), sql);
        jdbc.execute(sql);
        conforme(v2);
    }

    @Test
    void uneEntiteComposeeRenommeeEntraineLeLienCacheDeSaComposition() {
        Modele v1 = Versions.de("suivi-achats").charger();
        Modele v2 = Versions.de("suivi-achats").version("0.2.0").renommer("achats:DemandeAchat", "achats:Demande").renommer("lignes", "articles").charger();
        Migration migration = baseEtMigration(v1, v2, Versions.trace(
                "entite", "achats", null, "DemandeAchat", "Demande",
                "membre", "achats", "Demande", "lignes", "articles"));
        jdbc.update("INSERT INTO achats_demande_achat (id) VALUES ('00000000-0000-0000-0000-000000000031')");
        jdbc.update("INSERT INTO achats_ligne_demande (id, _demande_achat_lignes_id) VALUES (gen_random_uuid(), '00000000-0000-0000-0000-000000000031')");
        assertEquals(List.of(), migration.aDecider(), migration.sql());
        assertTrue(migration.renommages().contains("lien « achats:LigneDemande._DemandeAchat_lignes » renommé « _Demande_articles » (inverse de « achats:Demande.articles »)"),
                migration.renommages().toString());
        assertTrue(migration.sql().contains("ALTER TABLE \"achats_ligne_demande\" RENAME COLUMN \"_demande_achat_lignes_id\" TO \"_demande_articles_id\";\n"), migration.sql());
        jdbc.execute(migration.sql());
        conforme(v2);
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM achats_ligne_demande l JOIN achats_demande d ON d.id = l._demande_articles_id", Integer.class));
    }

    @Test
    void uneRelationPlusieursPlusieursRenommeeRenommeSaTableDeLiaison() {
        Modele v1 = Versions.de("suivi-achats").charger();
        Modele v2 = Versions.de("suivi-achats").version("0.2.0").renommer("achats:Fournisseur", "achats:Prestataire").renommer("categories", "familles").charger();
        Migration migration = baseEtMigration(v1, v2, Versions.trace(
                "membre", "achats", "Fournisseur", "categories", "familles",
                "entite", "achats", null, "Fournisseur", "Prestataire"));
        jdbc.update("INSERT INTO achats_categorie_achat (id) VALUES ('00000000-0000-0000-0000-000000000041')");
        jdbc.update("INSERT INTO achats_fournisseur (id) VALUES ('00000000-0000-0000-0000-000000000042')");
        jdbc.update("INSERT INTO achats_fournisseur__categories (source_id, cible_id, rang) VALUES "
                + "('00000000-0000-0000-0000-000000000042', '00000000-0000-0000-0000-000000000041', 0)");
        assertEquals(List.of(), migration.aDecider(), migration.sql());
        assertTrue(migration.sql().contains("ALTER TABLE \"achats_fournisseur__categories\" RENAME TO \"achats_prestataire__familles\";\n"), migration.sql());
        jdbc.execute(migration.sql());
        conforme(v2);
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM achats_prestataire__familles", Integer.class));
    }

    @Test
    void unRenommageTraceAmbiguEstEcarteEtLeDit() {
        Modele v1 = gs().charger();
        // localisation renommée « emplacement », puis un nouvel attribut « localisation » créé : la trace ne suffit plus
        // à dire ce que devient la colonne ; l'ancienne colonne reste, la décision revient à un humain.
        Modele v2 = gs().version("0.2.0").renommer("localisation", "emplacement").ajouterMembre("reservations:Salle", "localisation", Map.of("type", "text")).charger();
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Versions.trace("membre", "reservations", "Salle", "localisation", "emplacement"), "v2");
        assertEquals(List.of(), migration.renommages());
        assertEquals(List.of("renommage tracé du membre « reservations:Salle.localisation » en « emplacement » écarté : « localisation » existe encore (test)"),
                migration.aSavoir());
        assertTrue(migration.sql().contains("ADD COLUMN \"emplacement\" text"), migration.sql());
    }

    @Test
    void sansTraceUnRenommageResteADeciderAvecLIndice() {
        Modele v1 = gs().charger();
        Modele v2 = gs().version("0.2.0").renommer("localisation", "emplacement").charger();
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, "v2");
        assertEquals(List.of("la colonne « reservations_salle.localisation » n'est plus dans le modèle ; ses valeurs restent tant qu'elle n'est pas supprimée ; "
                + "si « emplacement » la remplace (renommage non tracé), recopier les valeurs avant de la supprimer"), migration.aDecider());
    }

    // ---------------------------------------------------------------- suppressions et types : à décider, sans perte

    @Test
    void unAttributSupprimeEstADeciderEtSesValeursRestent() {
        Modele v1 = gs().charger();
        Modele v2 = gs().version("0.2.0").retirerMembre("reservations:Salle", "localisation").charger();
        Migration migration = baseEtMigration(v1, v2, Renommages.AUCUN);
        donneesGestionSalles();
        assertEquals(List.of("la colonne « reservations_salle.localisation » n'est plus dans le modèle ; ses valeurs restent tant qu'elle n'est pas supprimée"),
                migration.aDecider());
        jdbc.execute(migration.sql());
        VerificationDeLaBase verification = verifier(v2);
        assertEquals(List.of(), verification.ecarts());
        assertEquals(List.of("colonne « reservations_salle.localisation » en trop (absente du modèle)"), verification.avertissements());
        assertEquals("Bâtiment A", valeur("SELECT localisation FROM reservations_salle"), "rien n'est perdu");
    }

    @Test
    void uneTableRetireeGardeSesDonneesEtNeRetientPlusCeQuElleDesigne() {
        Modele v1 = Versions.de("suivi-achats").charger();
        // Retrait d'une entité (ici sur le schéma seul : le modèle résolu entier citerait encore l'entité dans ses écrans et droits).
        Schema avant = Schema.de(v1);
        java.util.Map<String, Schema.Table> tables = new java.util.LinkedHashMap<>(avant.tables());
        tables.remove("budget_alerte_budgetaire");
        Schema apres = new Schema(avant.langueDuTri(), tables);
        jdbc.execute(Migration.initiale(avant, "v1").sql());
        jdbc.update("INSERT INTO rh_socle_structure (id, code) VALUES ('00000000-0000-0000-0000-000000000051', 'DAF')");
        jdbc.update("INSERT INTO budget_alerte_budgetaire (id, structure_id) VALUES (gen_random_uuid(), '00000000-0000-0000-0000-000000000051')");
        Migration migration = Migration.suivante(avant, apres, "v2");
        assertEquals(List.of("la table « budget_alerte_budgetaire » n'est plus dans le modèle ; ses données restent tant que la table n'est pas supprimée"),
                migration.aDecider());
        assertTrue(migration.sql().contains("ALTER TABLE \"budget_alerte_budgetaire\" DROP CONSTRAINT \"fk_budget_alerte_budgetaire_structure_id\";\n"), migration.sql());
        jdbc.execute(migration.sql());
        assertTrue(VerificationDeLaBase.verifier(jdbc, apres).conforme());
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM budget_alerte_budgetaire", Integer.class), "données gardées");
        // La structure désignée par une alerte gardée peut être supprimée.
        jdbc.update("DELETE FROM rh_socle_structure");
    }

    @Test
    void unChangementDeTypeEstADeciderEtBloqueLeDemarrageJusquALaDecision() {
        Modele v1 = gs().charger();
        Modele v2 = gs().version("0.2.0").modifierMembre("reservations:Reservation", "participants", Map.of("type", "decimal")).charger();
        Migration migration = baseEtMigration(v1, v2, Renommages.AUCUN);
        donneesGestionSalles();
        jdbc.update("UPDATE reservations_reservation SET participants = 8");
        assertEquals(1, migration.aDecider().size());
        assertTrue(migration.aDecider().get(0).startsWith("le type de « reservations_reservation.participants » passe de bigint à numeric"));
        jdbc.execute(migration.sql());
        assertEquals(List.of("colonne « reservations_reservation.participants » de type bigint dans la base, numeric dans le modèle"), verifier(v2).ecarts());
        jdbc.execute("ALTER TABLE \"reservations_reservation\" ALTER COLUMN \"participants\" TYPE numeric USING \"participants\"::numeric");
        conforme(v2);
        assertEquals(0, new java.math.BigDecimal("8").compareTo((java.math.BigDecimal) valeur("SELECT participants FROM reservations_reservation")));
    }

    @Test
    void laVerificationVoitUnIndexDUniciteOuDesCodesQuiManquent() {
        Schema attendu = Schema.de(gs().charger());
        jdbc.execute(Migration.initiale(attendu, "v1").sql());
        jdbc.execute("DROP INDEX \"ux_reservations_salle_nom\"");
        jdbc.execute("ALTER TABLE \"reservations_reservation\" DROP CONSTRAINT \"ck_reservations_reservation_statut\"");
        jdbc.execute("ALTER TABLE \"reservations_reservation\" ADD CONSTRAINT \"ck_reservations_reservation_statut\" CHECK (\"statut\" IN ('BROUILLON'))");
        List<String> ecarts = VerificationDeLaBase.verifier(jdbc, attendu).ecarts();
        assertEquals(2, ecarts.size(), ecarts.toString());
        assertTrue(ecarts.contains("index « ux_reservations_salle_nom » absent"), ecarts.toString());
        assertTrue(ecarts.contains("codes permis de « reservations_reservation.statut » : [BROUILLON] dans la base, "
                + "[BROUILLON, SOUMISE, VALIDEE, REJETEE, ANNULEE] dans le modèle"), ecarts.toString());
    }

    // ---------------------------------------------------------------- migration non tranchée

    @Test
    void lesMarquesADeciderSontReconnuesQuelleQueSoitLaFormeUnicode() {
        String sql = "-- À DÉCIDER : la colonne x.\n-- ALTER TABLE x;\n-- DÉCIDÉ : garder y.\n";
        assertEquals(List.of("la colonne x"), DecisionsEnAttente.dans(sql));
        assertEquals(List.of("la colonne x"), DecisionsEnAttente.dans(Normalizer.normalize(sql, Normalizer.Form.NFD)));
        assertEquals(List.of(), DecisionsEnAttente.dans("-- 1 décision(s) à prendre : les instructions « À DÉCIDER » sont en commentaire.\n"));
    }

    /**
     * Blancs de la marque : ceux de la référence ({@code \s} de JavaScript, {@code Blancs}), pas le {@code \s} ASCII de
     * Java. Une espace insécable ou fine insécable avant le deux-points (typographie française) laissait passer la
     * migration dans Flyway, alors que la fabrication ({@code decisionsEnAttente} de {@code cible.js}) la signalait.
     */
    @Test
    void lesMarquesADeciderSontReconnuesAvecLesBlancsUnicode() {
        for (String marque : List.of("-- À DÉCIDER\u00A0: x", "-- À DÉCIDER\u202F: x", "-- À\u00A0DÉCIDER : x", "\u3000--\u2003À  DÉCIDER\uFEFF:\u00A0x\u00A0",
                "\t--\tÀ\tDÉCIDER\t:\tx", "y\u2028-- À DÉCIDER : x", "y\r-- À DÉCIDER : x")) {
            assertEquals(List.of("x"), DecisionsEnAttente.dans(marque + "\n-- ALTER TABLE t;\n"), marque);
        }
        // Pas des marques : sans blanc entre « À » et « DÉCIDER », ou après autre chose qu'une fin de ligne de la référence.
        for (String texte : List.of("-- ÀDÉCIDER : x", "y\u0085-- À DÉCIDER : x", "y -- À DÉCIDER : x", "-- À DÉCIDER x")) {
            assertEquals(List.of(), DecisionsEnAttente.dans(texte), texte);
        }
    }

    @Test
    void flywayNAppliquePasUneMigrationMarqueeAvecUneEspaceInsecable(@TempDir Path dossier) throws Exception {
        Modele v1 = gs().charger();
        Modele v2 = gs().version("0.2.0").retirerMembre("reservations:Salle", "localisation").charger();
        Files.writeString(dossier.resolve("V1__initiale.sql"), Migration.initiale(Schema.de(v1), "v1").sql(), StandardCharsets.UTF_8);
        String v2Sql = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, "v2").sql();
        for (String blanc : List.of("\u00A0", "\u202F")) {
            Files.writeString(dossier.resolve("V2__version_0_2_0.sql"), v2Sql.replace("-- À DÉCIDER :", "-- À DÉCIDER" + blanc + ":"), StandardCharsets.UTF_8);
            FlywayException refus = assertThrows(FlywayException.class, () -> flyway(dossier).migrate(), "U+" + Integer.toHexString(blanc.charAt(0)));
            assertTrue(refus.getMessage().contains("n'est pas tranchée : 1 décision(s) « À DÉCIDER » en attente"), refus.getMessage());
            assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE success", Integer.class), "V1 seule appliquée");
        }
    }

    @Test
    void flywayNAppliquePasUneMigrationNonTrancheeEtLAppliqueUneFoisTranchee(@TempDir Path dossier) throws Exception {
        Modele v1 = gs().charger();
        Modele v2 = gs().version("0.2.0").retirerMembre("reservations:Salle", "localisation").ajouterMembre("reservations:Salle", "etage", Map.of("type", "integer"))
                .charger();
        Files.writeString(dossier.resolve("V1__initiale.sql"), Migration.initiale(Schema.de(v1), "v1").sql(), StandardCharsets.UTF_8);
        Migration v2Sql = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, "v2");
        // Enregistrée par un éditeur en forme décomposée : la marque reste reconnue.
        Files.writeString(dossier.resolve("V2__version_0_2_0.sql"), Normalizer.normalize(v2Sql.sql(), Normalizer.Form.NFD), StandardCharsets.UTF_8);
        FlywayException refus = assertThrows(FlywayException.class, () -> flyway(dossier).migrate());
        assertTrue(refus.getMessage().contains("La migration « V2__version_0_2_0.sql » n'est pas tranchée : 1 décision(s) « À DÉCIDER » en attente"), refus.getMessage());
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE success", Integer.class), "V1 seule appliquée");
        assertTrue(verifier(v2).ecarts().contains("colonne « reservations_salle.etage » absente (bigint)"));

        // Tranchée : garder la colonne (ses données restent).
        Files.writeString(dossier.resolve("V2__version_0_2_0.sql"), v2Sql.sql().replace("-- À DÉCIDER :", "-- DÉCIDÉ (garder la colonne) :"), StandardCharsets.UTF_8);
        flyway(dossier).migrate();
        assertTrue(verifier(v2).conforme(), verifier(v2).ecarts().toString());
        assertEquals(List.of("colonne « reservations_salle.localisation » en trop (absente du modèle)"), verifier(v2).avertissements());
    }

    /** Coupure au milieu d'une mise à jour : la connexion meurt une fois tout le SQL joué, avant la fin de la transaction. */
    @Test
    void uneCoupureAuMilieuDUneMigrationLaisseLaBaseIntacteEtLaSuivanteReussit(@TempDir Path dossier) throws Exception {
        Modele v1 = gs().charger();
        Modele v2 = gs().version("0.2.0").ajouterMembre("reservations:Salle", "etage", Map.of("type", "integer")).charger();
        Path suivante = dossier.resolve("V2__version_0_2_0.sql");
        Files.writeString(dossier.resolve("V1__initiale.sql"), Migration.initiale(Schema.de(v1), "v1").sql(), StandardCharsets.UTF_8);
        String sql = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, "v2").sql();
        Files.writeString(suivante, sql + "\nSELECT pg_terminate_backend(pg_backend_pid());\n", StandardCharsets.UTF_8);
        assertThrows(FlywayException.class, () -> flyway(dossier).migrate());
        assertTrue(verifier(v1).conforme(), verifier(v1).ecarts().toString());
        assertEquals(List.of("1"), jdbc.queryForList("SELECT version FROM flyway_schema_history", String.class), "la tentative coupée ne laisse pas de trace");

        Files.writeString(suivante, sql, StandardCharsets.UTF_8);
        flyway(dossier).migrate();
        assertTrue(verifier(v2).conforme(), verifier(v2).ecarts().toString());
    }

    private Flyway flyway(Path dossier) {
        return Flyway.configure().dataSource(adresse, null, null).schemas(schema).defaultSchema(schema).createSchemas(false)
                .locations("filesystem:" + dossier).callbacks(new DecisionsEnAttente()).load();
    }

    // ---------------------------------------------------------------- cloisonnement d'une entité qui a des données

    /** Épreuve du cloisonnement sans {@code behaviors.dataScope} sur {@code acces:Equipement}. */
    @SuppressWarnings("unchecked")
    private static Versions epreuveSansCloisonnementDesEquipements() {
        return Versions.de("epreuve-cloisonnement").avec(m -> ((Map<String, Object>) ((Map<String, Object>) ((Map<String, Object>) m.get("entities"))
                .get("acces:Equipement")).get("behaviors")).remove("dataScope"));
    }

    @Test
    void uneEntiteQuiDevientCloisonneeParUneRelationExistanteNeChangePasLaBaseEtLeDit() {
        Modele v1 = epreuveSansCloisonnementDesEquipements().charger();
        Modele v2 = Versions.de("epreuve-cloisonnement").version("0.2.0").charger();
        Migration migration = baseEtMigration(v1, v2, Renommages.AUCUN);
        // Schéma inchangé, mais la migration est écrite : sans elle, le décompte serait perdu (relecture de l'étape 8).
        assertFalse(migration.vide(), "une migration de remarques est écrite");
        assertEquals(0, migration.automatiques(), migration.sql());
        assertEquals(List.of(), migration.aDecider());
        assertTrue(migration.sql().contains("-- Schéma inchangé : cette migration n'a aucune instruction"), migration.sql());
        assertTrue(migration.sql().contains("-- SELECT count(*) FROM \"acces_equipement\" t0 WHERE t0.\"structure_id\" IS NULL AND NOT t0.\"_supprime\";\n"),
                migration.sql());
        assertEquals(1, migration.aSavoir().size(), migration.aSavoir().toString());
        assertTrue(migration.aSavoir().get(0).startsWith("« acces:Equipement » devient cloisonnée par « structure » : les enregistrements existants "
                + "sans structure au bout de ce chemin ne sont vus que des rôles de portée « all »"), migration.aSavoir().toString());
        // La relation existait : le décompte et l'UPDATE portent sur sa colonne.
        jdbc.update("INSERT INTO acces_equipement (id, libelle, statut) VALUES (gen_random_uuid(), 'Perceuse', 'EN_SERVICE')");
        jdbc.update("INSERT INTO acces_equipement (id, libelle, statut, _supprime) VALUES (gen_random_uuid(), 'Ancienne', 'EN_SERVICE', true)");
        Migration avecSql = Migration.suivante(v1, Schema.VERSION_SYSTEME, Versions.de("epreuve-cloisonnement").version("0.2.0")
                .ajouterMembre("acces:Equipement", "marque", Map.of("type", "text")).charger(), Renommages.AUCUN, "v2");
        String decompte = "SELECT count(*) FROM \"acces_equipement\" t0 WHERE t0.\"structure_id\" IS NULL AND NOT t0.\"_supprime\"";
        assertTrue(avecSql.sql().contains("-- À SAVOIR : « acces:Equipement » devient cloisonnée par « structure »"), avecSql.sql());
        assertTrue(avecSql.sql().contains("-- " + decompte + ";\n"), avecSql.sql());
        assertTrue(avecSql.sql().contains("-- UPDATE \"acces_equipement\" SET \"structure_id\" = (SELECT \"id\" FROM \"rh_socle_structure\" WHERE \"code\" = '<structure>') "
                + "WHERE \"structure_id\" IS NULL"), avecSql.sql());
        assertEquals(1, jdbc.queryForObject(decompte, Integer.class), "seul l'équipement vivant sans structure est compté");

        // Un chemin inchangé ne dit rien ; une entité nouvelle (sans données) non plus.
        assertEquals(List.of(), Migration.suivante(v2, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, "v2").aSavoir());
    }

    @Test
    void uneEntiteCloisonneeParUnCheminDejaPresentEcritUneMigrationDeRemarquesQueFlywayApplique(@TempDir Path dossier) throws Exception {
        Modele v1 = Versions.de("epreuve-cloisonnement").charger();
        Modele v2 = Versions.de("epreuve-cloisonnement").version("0.2.0").avec(m -> {
            @SuppressWarnings("unchecked")
            Map<String, Object> e = (Map<String, Object>) ((Map<String, Object>) m.get("entities")).get("acces:DemandeAcces");
            @SuppressWarnings("unchecked")
            Map<String, Object> b = (Map<String, Object>) e.computeIfAbsent("behaviors", k -> new java.util.LinkedHashMap<>());
            b.put("dataScope", List.of("demandeur", "structure"));
        }).charger();
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, "v2");
        assertFalse(migration.vide(), "le schéma ne change pas, mais la remarque et son décompte doivent rester dans l'historique");
        assertEquals(0, migration.automatiques());
        assertEquals(List.of(), migration.aDecider());
        assertEquals(1, migration.aSavoir().size(), migration.aSavoir().toString());
        assertTrue(migration.aSavoir().get(0).startsWith("« acces:DemandeAcces » devient cloisonnée par « demandeur.structure »"), migration.aSavoir().toString());
        String decompte = "SELECT count(*) FROM \"acces_demande_acces\" t0 LEFT JOIN \"rh_socle_agent\" t1 ON t1.\"id\" = t0.\"demandeur_id\" "
                + "WHERE t1.\"structure_id\" IS NULL AND NOT t0.\"_supprime\"";
        assertTrue(migration.sql().contains("-- À SAVOIR : « acces:DemandeAcces » devient cloisonnée par « demandeur.structure »"), migration.sql());
        assertTrue(migration.sql().contains("-- " + decompte + ";\n"), migration.sql());
        assertFalse(migration.sql().contains("-- UPDATE \"acces_demande_acces\""), "pas d'UPDATE proposé pour un chemin");

        // Flyway applique ce fichier sans instruction ; le décompte, lu dans le commentaire, se passe tel quel.
        Files.writeString(dossier.resolve("V1__initiale.sql"), Migration.initiale(Schema.de(v1), "v1").sql(), StandardCharsets.UTF_8);
        Files.writeString(dossier.resolve("V2__version_0_2_0.sql"), migration.sql(), StandardCharsets.UTF_8);
        flyway(dossier).migrate();
        assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE success AND version IS NOT NULL", Integer.class));
        conforme(v2);
        jdbc.update("INSERT INTO rh_socle_structure (id, code, libelle) VALUES ('00000000-0000-0000-0000-0000000000a1', 'SITE-NORD', 'Site Nord')");
        jdbc.update("INSERT INTO rh_socle_agent (id, matricule, nom_complet, structure_id) VALUES "
                + "('00000000-0000-0000-0000-0000000000b1', 'N101', 'Agent Nord', '00000000-0000-0000-0000-0000000000a1')");
        jdbc.update("INSERT INTO acces_demande_acces (id, objet, zone, date_acces, statut, demandeur_id) VALUES "
                + "(gen_random_uuid(), 'Badge', 'ENTREPOT', current_date, 'BROUILLON', '00000000-0000-0000-0000-0000000000b1')");
        assertEquals(0, jdbc.queryForObject(decompte, Integer.class), "le décompte, passé tel quel, ne compte pas une demande dont le demandeur a une structure");
    }

    @Test
    void uneEntiteCloisonneeParUneRelationNouvelleRecoitLaColonneEtLeDit() {
        Modele v1 = epreuveSansCloisonnementDesEquipements().retirerMembre("acces:Equipement", "structure").charger();
        Modele v2 = Versions.de("epreuve-cloisonnement").version("0.2.0").modifierMembre("acces:Equipement", "structure", Map.of("required", false)).charger();
        Migration migration = baseEtMigration(v1, v2, Renommages.AUCUN);
        jdbc.update("INSERT INTO rh_socle_structure (id, code, libelle) VALUES ('00000000-0000-0000-0000-0000000000a1', 'SITE-NORD', 'Site Nord')");
        jdbc.update("INSERT INTO acces_equipement (id, libelle, statut) VALUES (gen_random_uuid(), 'Perceuse', 'EN_SERVICE')");
        jdbc.update("INSERT INTO acces_equipement (id, libelle, statut) VALUES (gen_random_uuid(), 'Escabeau', 'EN_SERVICE')");
        assertEquals(3, migration.automatiques(), migration.sql());
        assertEquals(List.of(), migration.aDecider());
        assertEquals(1, migration.aSavoir().size(), migration.aSavoir().toString());
        assertTrue(migration.aSavoir().get(0).startsWith("« acces:Equipement » devient cloisonnée par « structure »"), migration.aSavoir().toString());
        jdbc.execute(migration.sql());
        conforme(v2);
        String decompte = "SELECT count(*) FROM \"acces_equipement\" t0 WHERE t0.\"structure_id\" IS NULL AND NOT t0.\"_supprime\"";
        assertTrue(migration.sql().contains("-- " + decompte + ";\n"), migration.sql());
        assertEquals(2, jdbc.queryForObject(decompte, Integer.class));
        String update = migration.sql().lines().filter(l -> l.startsWith("-- UPDATE \"acces_equipement\"")).findFirst().orElseThrow();
        jdbc.update(update.substring(3, update.indexOf(";")).replace("'<structure>'", "'SITE-NORD'"));
        assertEquals(0, jdbc.queryForObject(decompte, Integer.class), "l'UPDATE proposé donne une structure aux enregistrements existants");
    }

    @Test
    void unCheminDeCloisonnementQuiChangeEstSignaleAvecSaJointure() {
        Modele v1 = Versions.de("epreuve-cloisonnement").charger();
        Modele v2 = Versions.de("epreuve-cloisonnement").version("0.2.0").avec(m -> {
            @SuppressWarnings("unchecked")
            Map<String, Object> b = (Map<String, Object>) ((Map<String, Object>) ((Map<String, Object>) m.get("entities")).get("acces:DemandeMateriel")).get("behaviors");
            b.put("dataScope", List.of("equipement", "structure"));
        }).ajouterMembre("acces:Equipement", "marque", Map.of("type", "text")).charger();
        Migration migration = baseEtMigration(v1, v2, Renommages.AUCUN);
        assertTrue(migration.aSavoir().stream().anyMatch(r -> r.startsWith("« acces:DemandeMateriel » change de chemin de cloisonnement (« demandeur.structure » auparavant) "
                + "par « equipement.structure »")), migration.aSavoir().toString());
        assertTrue(migration.sql().contains("-- SELECT count(*) FROM \"acces_demande_materiel\" t0 LEFT JOIN \"acces_equipement\" t1 ON t1.\"id\" = t0.\"equipement_id\" "
                + "WHERE t1.\"structure_id\" IS NULL AND NOT t0.\"_supprime\";\n"), migration.sql());
        assertFalse(migration.sql().contains("-- UPDATE \"acces_demande_materiel\""), "pas d'UPDATE proposé pour un chemin");
    }
}
