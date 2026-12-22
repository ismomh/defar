package defar.socle.migrations;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;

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
 * Renommage d'un document d'une version du modèle à la suivante (docs/conception-documents.md, décision 20), sur
 * PostgreSQL : la marque d'un document déjà figé ({@code defar_fichier.produit_document}) suit le renommage tracé,
 * pour que son code de vérification retrouve le document (son libellé, son entité) et donc son enregistrement.
 */
class MigrationDesDocumentsTest {

    private static final String CODE = "ABCD-EFGH-JKMN";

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

    /** Base du modèle {@code v1} qui porte un document figé de {@code materiel:bon-de-sortie}. */
    private void baseAvecUnDocumentFige(Modele v1) {
        jdbc.execute(Migration.initiale(Schema.de(v1), "v1").sql());
        jdbc.update("INSERT INTO defar_fichier (id, nom, type_contenu, taille, contenu, depose_par, depose_le, produit_document, produit_enregistrement,"
                + " produit_sha256, produit_code) VALUES (gen_random_uuid(), 'bon-de-sortie.pdf', 'application/pdf', 4, '\\x25504446'::bytea, NULL, now(),"
                + " 'materiel:bon-de-sortie', '00000000-0000-0000-0000-000000000001', 'aa', ?)", CODE);
    }

    private String documentDuCode() {
        return jdbc.queryForObject("SELECT produit_document FROM defar_fichier WHERE produit_code = ?", String.class, CODE);
    }

    @Test
    void unDocumentRenommeEmporteLaMarqueDeSesDocumentsFiges() {
        Modele v1 = Versions.de("epreuve-documents").charger();
        Modele v2 = Versions.de("epreuve-documents").version("0.2.0").renommer("materiel:bon-de-sortie", "materiel:bon-sortie").charger();
        assertTrue(v2.documents().containsKey("materiel:bon-sortie"));
        baseAvecUnDocumentFige(v1);
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Versions.trace("document", "materiel", null, "bon-de-sortie", "bon-sortie"), "v2");
        assertEquals(List.of(), migration.aDecider());
        assertEquals(1, migration.automatiques(), migration.sql());
        assertEquals(List.of("document « materiel:bon-de-sortie » renommé « materiel:bon-sortie » (test)"), migration.renommages());
        assertTrue(migration.sql().contains("UPDATE \"defar_fichier\" SET \"produit_document\" = 'materiel:bon-sortie' WHERE \"produit_document\" = 'materiel:bon-de-sortie'"),
                migration.sql());
        jdbc.execute(migration.sql());
        // La vérification du code (Documents.verifier) lit le document par cette marque dans le modèle en service.
        assertEquals("materiel:bon-sortie", documentDuCode());
        assertTrue(v2.documents().containsKey(documentDuCode()));
    }

    /** Borne posée ou abaissée sur une liste existante (docs/conception-rapports.md, R7) : dite, avec la requête qui compte les dépassements. */
    @Test
    void uneListeNouvellementBorneeEstDiteAvecSonDecompte() {
        Modele sansBorne = Versions.de("epreuve-documents").avec(m -> complements(m).remove("maxItems")).charger();
        Modele bornee = Versions.de("epreuve-documents").version("0.2.0").charger();
        jdbc.execute(Migration.initiale(Schema.de(sansBorne), "v1").sql());
        Migration migration = Migration.suivante(sansBorne, Schema.VERSION_SYSTEME, bornee, Renommages.AUCUN, "v2");
        assertEquals(List.of(), migration.aDecider());
        assertTrue(migration.sql().contains("« Équipements complémentaires » (materiel:DemandeSortie.complements) : 10 lignes au plus"), migration.sql());
        String requete = migration.sql().lines().filter(l -> l.contains("SELECT count(*) FROM (")).findFirst().orElseThrow();
        assertEquals(0, jdbc.queryForObject(requete.substring(requete.indexOf("SELECT")).replaceAll(";\\s*$", ""), Integer.class));
        jdbc.execute(migration.sql());
        // Une borne relevée, ou la même, n'a rien à dire.
        Modele relevee = Versions.de("epreuve-documents").version("0.3.0").avec(m -> complements(m).put("maxItems", 12)).charger();
        assertTrue(Migration.suivante(bornee, Schema.VERSION_SYSTEME, relevee, Renommages.AUCUN, "v3").vide());
        assertTrue(!Migration.suivante(relevee, Schema.VERSION_SYSTEME, bornee, Renommages.AUCUN, "v4").vide(), "une borne abaissée se dit");
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> complements(Map<String, Object> m) {
        Map<String, Object> demande = (Map<String, Object>) ((Map<String, Object>) m.get("entities")).get("materiel:DemandeSortie");
        return (Map<String, Object>) ((Map<String, Object>) demande.get("members")).get("complements");
    }

    @Test
    void sansTraceLaMarqueResteEtUnRenommageAmbiguEstEcarte() {
        Modele v1 = Versions.de("epreuve-documents").charger();
        Modele v2 = Versions.de("epreuve-documents").version("0.2.0").renommer("materiel:bon-de-sortie", "materiel:bon-sortie").charger();
        baseAvecUnDocumentFige(v1);
        assertTrue(Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, "v2").vide());
        // Le nouveau nom existait déjà dans l'ancien modèle : écarté, dit, rien n'est réécrit.
        Migration ambigu = Migration.suivante(v1, Schema.VERSION_SYSTEME, v1, Versions.trace("document", "materiel", null, "bon-de-sortie", "bon-de-sortie"), "v2");
        assertTrue(ambigu.vide(), ambigu.sql());
        assertEquals("materiel:bon-de-sortie", documentDuCode());
    }
}
