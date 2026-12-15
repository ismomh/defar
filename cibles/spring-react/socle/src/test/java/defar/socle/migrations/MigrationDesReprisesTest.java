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
 * Renommage d'une reprise de données, ou de son entité, d'une version du modèle à la suivante
 * (docs/conception-reprise.md, section 13), sur PostgreSQL : les lots déjà contrôlés ou appliqués et leurs lignes
 * ({@code defar_reprise}, {@code defar_reprise_ligne}) suivent, pour que la reprise suivante reconnaisse ses propres
 * écritures (décision 11 : {@code unchanged}, {@code existe}, {@code modifie-depuis}) et que la marque {@code _import}
 * d'un enregistrement reste lisible.
 */
class MigrationDesReprisesTest {

    private static final String LOT = "00000000-0000-0000-0000-0000000000a1";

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

    /** Base du modèle {@code v1} qui porte un lot appliqué de {@code fournitures:categories} et une ligne écrite. */
    private void baseAvecUnLotApplique(Modele v1) {
        jdbc.execute(Migration.initiale(Schema.de(v1), "v1").sql());
        jdbc.update("INSERT INTO defar_reprise (id, reprise, libelle, entite, statut, par, par_libelle, controle_le, applique_le, fichier_sha256,"
                + " fichier_taille, fichier_lignes, modele_sha256, comptes, colonnes_ignorees) VALUES (?::uuid, 'fournitures:categories', 'Catégories',"
                + " 'fournitures:CategorieFourniture', 'applied', 'exploitant', 'Exploitant', now(), now(), 'aa', 3, 1, 'bb', '{}'::jsonb, '[]'::jsonb)", LOT);
        jdbc.update("INSERT INTO defar_reprise_ligne (id, lot, reprise, entite, ligne, issue, enregistrement, version, historique, erreurs, appliquee)"
                + " VALUES (gen_random_uuid(), ?::uuid, 'fournitures:categories', 'fournitures:CategorieFourniture', 2, 'created',"
                + " '00000000-0000-0000-0000-000000000001', 1, 1, '[]'::jsonb, true)", LOT);
    }

    private String lu(String table, String colonne) {
        return jdbc.queryForObject("SELECT DISTINCT \"" + colonne + "\" FROM " + table, String.class);
    }

    @Test
    void uneRepriseRenommeeEmporteSesLotsEtLeursLignes() {
        Modele v1 = Versions.de("epreuve-reprise").charger();
        Modele v2 = Versions.de("epreuve-reprise").version("0.2.0").renommer("fournitures:categories", "fournitures:familles")
                .avec(m -> Versions.objet(Versions.objet(m, "imports"), "fournitures:familles").put("name", "familles")).charger();
        assertTrue(v2.imports().containsKey("fournitures:familles"));
        baseAvecUnLotApplique(v1);
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Versions.trace("reprise", "fournitures", null, "categories", "familles"), "v2");
        assertEquals(List.of(), migration.aDecider());
        assertEquals(2, migration.automatiques(), migration.sql());
        assertEquals(List.of("reprise « fournitures:categories » renommée « fournitures:familles » (test)"), migration.renommages());
        assertTrue(migration.sql().contains("UPDATE \"defar_reprise\" SET \"reprise\" = 'fournitures:familles' WHERE \"reprise\" = 'fournitures:categories'"),
                migration.sql());
        assertTrue(migration.sql().contains("-- Reprises de données : les lots"), migration.sql());
        jdbc.execute(migration.sql());
        assertEquals("fournitures:familles", lu("defar_reprise", "reprise"));
        assertEquals("fournitures:familles", lu("defar_reprise_ligne", "reprise"));
    }

    @Test
    void uneEntiteRenommeeEstSuivieDansLesLotsDeReprise() {
        Modele v1 = Versions.de("epreuve-reprise").charger();
        Modele v2 = Versions.de("epreuve-reprise").version("0.2.0").renommer("fournitures:CategorieFourniture", "fournitures:Famille").charger();
        baseAvecUnLotApplique(v1);
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2,
                Versions.trace("entite", "fournitures", null, "CategorieFourniture", "Famille"), "v2");
        assertEquals(List.of(), migration.aDecider());
        assertTrue(migration.sql().contains("UPDATE \"defar_reprise_ligne\" SET \"entite\" = 'fournitures:Famille' WHERE \"entite\" = 'fournitures:CategorieFourniture'"),
                migration.sql());
        jdbc.execute(migration.sql());
        assertEquals("fournitures:Famille", lu("defar_reprise", "entite"));
        assertEquals("fournitures:Famille", lu("defar_reprise_ligne", "entite"));
        assertEquals("fournitures:categories", lu("defar_reprise", "reprise"));
    }

    @Test
    void sansTraceLesLotsRestentEtAvantLaVersionNeufRienNEstEcrit() {
        Modele v1 = Versions.de("epreuve-reprise").charger();
        Modele v2 = Versions.de("epreuve-reprise").version("0.2.0").renommer("fournitures:categories", "fournitures:familles")
                .avec(m -> Versions.objet(Versions.objet(m, "imports"), "fournitures:familles").put("name", "familles")).charger();
        baseAvecUnLotApplique(v1);
        assertTrue(Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, "v2").vide());
        Correspondance c = Correspondance.de(v1, v2, Versions.trace("reprise", "fournitures", null, "categories", "familles"));
        assertEquals(List.of(), Migration.reprisesRenommees(8, c));
        assertEquals(2, Migration.reprisesRenommees(9, c).size());
        assertEquals("fournitures:categories", lu("defar_reprise", "reprise"));
    }
}
