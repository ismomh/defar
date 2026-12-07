package defar.socle.migrations;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Nommage;
import defar.socle.donnees.Schema;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.Modele;
import tools.jackson.databind.json.JsonMapper;

/**
 * Migrations d'une version du modèle à la suivante et vérification de la base au démarrage, sur
 * gestion-salles : la migration initiale crée une base conforme ; la suivante applique les ajouts,
 * laisse en commentaire ce qui demande une décision, et la base reste non conforme tant qu'une décision
 * manque.
 */
class MigrationTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private SingleConnectionDataSource source;
    private JdbcTemplate jdbc;
    private String schema;

    @BeforeEach
    void ouvrir() {
        String adresse = BaseDeTest.adresseOuIgnorer();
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

    @Test
    void uneBaseVideNEstPasConformeEtLeDit() {
        VerificationDeLaBase verification = VerificationDeLaBase.verifier(jdbc, Schema.de(modele(m -> { })));
        assertFalse(verification.conforme());
        assertTrue(verification.ecarts().contains("séquence « defar_ordre » absente"), verification.ecarts().toString());
        assertTrue(verification.ecarts().contains("table « reservations_reservation » absente"), verification.ecarts().toString());
    }

    @Test
    void laMigrationInitialeDonneUneBaseConforme() {
        Migration initiale = Migration.initiale(Schema.de(modele(m -> { })), "initiale");
        assertTrue(initiale.sql().startsWith("-- initiale\n"));
        jdbc.execute(initiale.sql());
        VerificationDeLaBase verification = VerificationDeLaBase.verifier(jdbc, Schema.de(modele(m -> { })));
        assertEquals(List.of(), verification.ecarts());
        assertEquals(List.of(), verification.avertissements());
    }

    @Test
    void deuxVersionsQuiDonnentLeMemeSchemaNeDemandentPasDeMigration() {
        Migration suivante = Migration.suivante(Schema.de(modele(m -> { })), Schema.de(modele(m -> app(m).put("version", "0.2.0"))), "v2");
        assertTrue(suivante.vide());
        assertEquals("", suivante.sql());
    }

    @Test
    void uneBaseCreeeAvantLAnnuairePersistantRecoitSaTableParLaMigrationSuivante() {
        Modele v1 = modele(m -> { });
        // Base créée par un socle d'avant l'annuaire persistant (tables du système en version 1).
        jdbc.execute(Migration.initiale(Schema.de(v1, 1), "v1, socle d'avant").sql());
        VerificationDeLaBase avant = VerificationDeLaBase.verifier(jdbc, Schema.de(v1));
        assertEquals(List.of("table « defar_utilisateur » absente"), avant.ecarts());

        // Même modèle : la migration suivante n'ajoute que la table de l'annuaire.
        Migration suivante = Migration.suivante(Schema.de(v1, 1), Schema.de(v1), "v1, socle d'après");
        assertEquals(1, suivante.automatiques());
        assertEquals(List.of(), suivante.aDecider());
        assertTrue(suivante.sql().contains("CREATE TABLE \"defar_utilisateur\" (\n  \"login\" text PRIMARY KEY,\n  \"libelle\" text,\n"
                + "  \"roles\" jsonb NOT NULL,\n  \"premiere_connexion\" timestamptz NOT NULL,\n  \"derniere_connexion\" timestamptz NOT NULL\n);\n"), suivante.sql());
        jdbc.update("INSERT INTO \"reservations_type_salle\" (\"id\", \"code\", \"libelle\") VALUES (gen_random_uuid(), 'R', 'Réunion')");
        jdbc.execute(suivante.sql());
        assertTrue(VerificationDeLaBase.verifier(jdbc, Schema.de(v1)).conforme());
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM \"reservations_type_salle\"", Integer.class), "données gardées");

        // Avec un changement du modèle en même temps : les deux ajouts dans la même migration.
        Migration avecModele = Migration.suivante(Schema.de(v1, 1), Schema.de(modele(MigrationTest::versionDeux)), "v2");
        assertTrue(avecModele.sql().contains("CREATE TABLE \"defar_utilisateur\""));
        assertTrue(avecModele.sql().contains("ADD COLUMN \"etage\" bigint"));
        assertEquals(4, avecModele.automatiques());
        assertTrue(Migration.suivante(Schema.de(v1), Schema.de(v1), "rien").vide(), "tables du système à jour : rien à migrer");
    }

    @Test
    void laMigrationSuivanteAppliqueLesAjoutsEtLaisseLeResteADecider() {
        Modele v1 = modele(m -> { });
        Modele v2 = modele(MigrationTest::versionDeux);
        Migration suivante = Migration.suivante(Schema.de(v1), Schema.de(v2), "v2");
        String sql = suivante.sql();

        // Ajouts : écrits tels quels.
        assertTrue(sql.contains("ALTER TABLE \"reservations_salle\" ADD COLUMN \"etage\" bigint;\n"), sql);
        assertTrue(sql.contains("ALTER TABLE \"reservations_reservation\" DROP CONSTRAINT \"ck_reservations_reservation_statut\";\n"
                + "ALTER TABLE \"reservations_reservation\" ADD CONSTRAINT \"ck_reservations_reservation_statut\" CHECK (\"statut\" IN "
                + "('BROUILLON', 'SOUMISE', 'VALIDEE', 'REJETEE', 'ANNULEE', 'ARCHIVEE'));\n"), sql);
        assertEquals(3, suivante.automatiques());
        // Suppression et changement de type : en commentaire, à décider.
        assertEquals(2, suivante.aDecider().size(), suivante.aDecider().toString());
        assertTrue(sql.contains("-- À DÉCIDER : la colonne « reservations_reservation.commentaire » n'est plus dans le modèle.\n"
                + "-- ALTER TABLE \"reservations_reservation\" DROP COLUMN \"commentaire\";\n"), sql);
        assertTrue(sql.contains("-- À DÉCIDER : le type de « reservations_type_salle.libelle » passe de text à bigint"), sql);
        assertTrue(sql.contains("-- ALTER TABLE \"reservations_type_salle\" ALTER COLUMN \"libelle\" TYPE bigint USING \"libelle\"::bigint;"), sql);

        // Base en version 1, migrée : les ajouts sont là, la décision sur le type manque encore.
        jdbc.execute(Migration.initiale(Schema.de(v1), "v1").sql());
        jdbc.execute(sql);
        VerificationDeLaBase avantDecision = VerificationDeLaBase.verifier(jdbc, Schema.de(v2));
        assertEquals(List.of("colonne « reservations_type_salle.libelle » de type text dans la base, bigint dans le modèle"), avantDecision.ecarts());
        assertEquals(List.of("colonne « reservations_reservation.commentaire » en trop (absente du modèle)"), avantDecision.avertissements());

        // La décision prise (instruction décommentée), la base est conforme.
        jdbc.execute("ALTER TABLE \"reservations_type_salle\" ALTER COLUMN \"libelle\" TYPE bigint USING \"libelle\"::bigint");
        assertTrue(VerificationDeLaBase.verifier(jdbc, Schema.de(v2)).conforme());
    }

    @Test
    void desCodesRetiresSontADecider() {
        Migration suivante = Migration.suivante(Schema.de(modele(m -> { })), Schema.de(modele(m -> {
            List<Object> codes = liste(objet(objet(m, "enums"), "reservations:StatutReservation").get("values"));
            codes.removeIf(code -> "ANNULEE".equals(((Map<?, ?>) code).get("code")));
        })), "v2");
        assertEquals(0, suivante.automatiques());
        assertEquals(List.of("les codes permis de « reservations_reservation.statut » changent (retirés : ANNULEE) : les valeurs existantes sont à reprendre"),
                suivante.aDecider());
    }

    @Test
    void laVerificationVoitUnIndexDUniciteOuDesCodesQuiManquent() {
        Schema schema = Schema.de(modele(m -> { }));
        jdbc.execute(Migration.initiale(schema, "v1").sql());
        jdbc.execute("DROP INDEX \"ux_reservations_salle_nom\"");
        jdbc.execute("ALTER TABLE \"reservations_reservation\" DROP CONSTRAINT \"ck_reservations_reservation_statut\"");
        jdbc.execute("ALTER TABLE \"reservations_reservation\" ADD CONSTRAINT \"ck_reservations_reservation_statut\" CHECK (\"statut\" IN ('BROUILLON'))");
        List<String> ecarts = VerificationDeLaBase.verifier(jdbc, schema).ecarts();
        assertEquals(2, ecarts.size(), ecarts.toString());
        assertTrue(ecarts.contains("index « ux_reservations_salle_nom » absent"), ecarts.toString());
        assertTrue(ecarts.contains("codes permis de « reservations_reservation.statut » : [BROUILLON] dans la base, "
                + "[BROUILLON, SOUMISE, VALIDEE, REJETEE, ANNULEE] dans le modèle"), ecarts.toString());
    }

    // ---------------------------------------------------------------- modèles

    /** Version 2 : un attribut ajouté, un code ajouté, un attribut retiré, un type changé. */
    private static void versionDeux(Map<String, Object> m) {
        app(m).put("version", "0.2.0");
        Map<String, Object> entites = objet(m, "entities");
        Map<String, Object> etage = new LinkedHashMap<>();
        etage.put("kind", "attribute");
        etage.put("type", "integer");
        etage.put("name", "etage");
        etage.put("label", "Étage");
        objet(objet(entites, "reservations:Salle"), "members").put("etage", etage);
        List<Object> codes = liste(objet(objet(m, "enums"), "reservations:StatutReservation").get("values"));
        codes.add(new LinkedHashMap<>(Map.of("code", "ARCHIVEE", "label", "Archivée")));
        objet(objet(entites, "reservations:Reservation"), "members").remove("commentaire");
        objet(objet(objet(entites, "reservations:TypeSalle"), "members"), "libelle").put("type", "integer");
    }

    private static Modele modele(Consumer<Map<String, Object>> modification) {
        try (InputStream flux = MigrationTest.class.getResourceAsStream("/defar/gestion-salles/modele.json")) {
            @SuppressWarnings("unchecked")
            Map<String, Object> json = JSON.readValue(flux, LinkedHashMap.class);
            modification.accept(json);
            return ChargeurModele.charger(new ByteArrayInputStream(JSON.writeValueAsString(json).getBytes(StandardCharsets.UTF_8)));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static Map<String, Object> app(Map<String, Object> m) {
        return objet(m, "app");
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> objet(Map<String, Object> m, String cle) {
        return (Map<String, Object>) m.get(cle);
    }

    @SuppressWarnings("unchecked")
    private static List<Object> liste(Object valeur) {
        return valeur instanceof ArrayList<?> ? (List<Object>) valeur : new ArrayList<>((List<Object>) valeur);
    }
}
