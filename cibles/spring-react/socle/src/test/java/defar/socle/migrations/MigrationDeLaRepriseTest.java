package defar.socle.migrations;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Nommage;
import defar.socle.donnees.Schema;
import defar.socle.modele.Modele;

/**
 * Journal de la reprise de données d'une version du modèle à la suivante (docs/conception-reprise.md, étape 3), sur
 * PostgreSQL : les tables {@code defar_reprise} et {@code defar_reprise_ligne} arrivent avec les tables du système en
 * version 9, et leur colonne {@code entite} suit le renommage tracé d'une entité, comme les autres tables du système.
 */
class MigrationDeLaRepriseTest {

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

    private static Versions reprise() {
        return Versions.de("epreuve-reprise");
    }

    @Test
    void uneBaseEnVersion8RecoitLesTablesDuJournalDesReprises() {
        Modele v1 = reprise().charger();
        jdbc.execute(Migration.initiale(Schema.de(v1, 8), "v1, socle de la numérotation").sql());
        assertEquals(List.of("table « defar_reprise » absente", "table « defar_reprise_ligne » absente"),
                VerificationDeLaBase.verifier(jdbc, Schema.de(v1)).ecarts());
        Migration suivante = Migration.suivante(v1, 8, v1, Renommages.AUCUN, "v1, socle de la reprise");
        assertEquals(List.of(), suivante.aDecider());
        assertTrue(suivante.sql().contains("CREATE TABLE \"defar_reprise\""), suivante.sql());
        assertTrue(suivante.sql().contains("CREATE TABLE \"defar_reprise_ligne\""), suivante.sql());
        jdbc.execute(suivante.sql());
        VerificationDeLaBase verification = VerificationDeLaBase.verifier(jdbc, Schema.de(v1));
        assertEquals(List.of(), verification.ecarts());
        assertEquals(List.of(), verification.avertissements());
        // Rien de plus à migrer ensuite : la base est en version 9.
        assertTrue(Migration.suivante(v1, Schema.VERSION_SYSTEME, v1, Renommages.AUCUN, "v1").vide());
    }

    @Test
    void uneEntiteRenommeeEmporteLeJournalDeSesReprises() {
        Modele v1 = reprise().charger();
        Modele v2 = reprise().version("0.2.0").renommer("fournitures:CategorieFourniture", "fournitures:Categorie").charger();
        jdbc.execute(Migration.initiale(Schema.de(v1), "v1").sql());
        jdbc.update("INSERT INTO defar_reprise (id, reprise, libelle, entite, statut, par_libelle, controle_le, fichier_sha256, fichier_taille,"
                + " fichier_lignes, modele_sha256, comptes, colonnes_ignorees) VALUES (gen_random_uuid(), 'fournitures:categories', 'Catégories',"
                + " 'fournitures:CategorieFourniture', 'applied', 'Personne fictive', now(), 'x', 1, 1, 'y', '{}', '[]')");
        jdbc.update("INSERT INTO defar_reprise_ligne (id, lot, reprise, entite, ligne, issue, erreurs, appliquee) SELECT gen_random_uuid(), id,"
                + " reprise, entite, 2, 'created', '[]', true FROM defar_reprise");
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2,
                Versions.trace("entite", "fournitures", null, "CategorieFourniture", "Categorie"), "v2");
        assertEquals(List.of(), migration.aDecider(), migration.sql());
        jdbc.execute(migration.sql());
        assertEquals(List.of("fournitures:Categorie"), jdbc.queryForList("SELECT DISTINCT entite FROM defar_reprise", String.class));
        assertEquals(List.of("fournitures:Categorie"), jdbc.queryForList("SELECT DISTINCT entite FROM defar_reprise_ligne", String.class));
    }
}
