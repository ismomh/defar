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
import defar.socle.moteur.CompteursAuDemarrage;

/**
 * Compteurs des références séquentielles d'une version du modèle à la suivante (docs/conception-documents.md,
 * section 9 et étape 8), sur PostgreSQL : la table {@code defar_compteur} arrive avec les tables du système en
 * version 8, ses lignes suivent le renommage tracé d'un attribut numéroté ou de son entité (la numérotation reprend
 * où elle en était, sans numéro réattribué), et un changement de période est dit en « À SAVOIR ».
 */
class MigrationDesCompteursTest {

    private static final String ATTRIBUT = "materiel:DemandeSortie.numero";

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

    private static Versions documents() {
        return Versions.de("epreuve-documents");
    }

    /** Base du modèle {@code v1} dont l'attribut numéroté a déjà attribué 5 numéros en 2027 et 7 en 2026. */
    private void baseAvecDesCompteurs(Modele v1) {
        jdbc.execute(Migration.initiale(Schema.de(v1), "v1").sql());
        jdbc.update("INSERT INTO defar_compteur (attribut, periode, valeur) VALUES (?, '2027', 5), (?, '2026', 7)", ATTRIBUT, ATTRIBUT);
    }

    private List<String> attributsDesCompteurs() {
        return jdbc.queryForList("SELECT DISTINCT attribut FROM defar_compteur ORDER BY attribut", String.class);
    }

    @Test
    void uneBaseEnVersion7RecoitLaTableDesCompteurs() {
        Modele v1 = documents().charger();
        jdbc.execute(Migration.initiale(Schema.de(v1, 7), "v1, socle des documents").sql());
        assertEquals(List.of("colonne « defar_approbation.auteur_declare » absente (text)", "colonne « defar_approbation.definition » absente (text)",
                "index « ix_defar_approbation_etapes » absent", "index « ix_defar_notification_boite » absent", "index « ix_defar_notification_non_lues » absent",
                "colonne « defar_echec.rejeu_demande_le » absente (timestamptz)", "colonne « defar_echec.rejoue_le » absente (timestamptz)", "table « defar_compteur » absente", "table « defar_courriel » absente", "table « defar_remplacement » absente", "table « defar_modification » absente", "table « defar_reprise » absente", "table « defar_reprise_ligne » absente", "table « defar_version » absente"),
                VerificationDeLaBase.verifier(jdbc, Schema.de(v1)).ecarts());
        Migration suivante = Migration.suivante(v1, 7, v1, Renommages.AUCUN, "v1, socle de la numérotation");
        assertEquals(List.of(), suivante.aDecider());
        assertTrue(suivante.sql().contains("CREATE TABLE \"defar_compteur\""), suivante.sql());
        jdbc.execute(suivante.sql());
        VerificationDeLaBase verification = VerificationDeLaBase.verifier(jdbc, Schema.de(v1));
        assertEquals(List.of(), verification.ecarts());
        assertEquals(List.of(), verification.avertissements());
        // Depuis une base en version 7, même avec un renommage, il n'y a aucun compteur à suivre.
        assertEquals(List.of(), Migration.compteursRenommes(v1, 7, Correspondance.AUCUNE));
    }

    @Test
    void unAttributNumeroteRenommeEmporteSesCompteurs() {
        Modele v1 = documents().charger();
        Modele v2 = documents().version("0.2.0").renommer("numero", "numeroDeSortie").charger();
        assertTrue(v2.entite("materiel:DemandeSortie").membre("numeroDeSortie").formatDeSequence() != null);
        baseAvecDesCompteurs(v1);
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2,
                Versions.trace("membre", "materiel", "DemandeSortie", "numero", "numeroDeSortie"), "v2");
        assertEquals(List.of(), migration.aDecider());
        assertTrue(migration.sql().contains("UPDATE \"defar_compteur\" SET \"attribut\" = 'materiel:DemandeSortie.numeroDeSortie'"
                + " WHERE \"attribut\" = 'materiel:DemandeSortie.numero'"), migration.sql());
        jdbc.execute(migration.sql());
        assertEquals(List.of("materiel:DemandeSortie.numeroDeSortie"), attributsDesCompteurs());
        assertEquals(5L, jdbc.queryForObject("SELECT valeur FROM defar_compteur WHERE periode = '2027'", Long.class));
    }

    @Test
    void uneEntiteRenommeeEmporteLesCompteursDeSesAttributs() {
        Modele v1 = documents().charger();
        Modele v2 = documents().version("0.2.0").renommer("materiel:DemandeSortie", "materiel:SortieDeMateriel").charger();
        baseAvecDesCompteurs(v1);
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2,
                Versions.trace("entite", "materiel", null, "DemandeSortie", "SortieDeMateriel"), "v2");
        assertEquals(List.of(), migration.aDecider(), migration.sql());
        jdbc.execute(migration.sql());
        assertEquals(List.of("materiel:SortieDeMateriel.numero"), attributsDesCompteurs());
    }

    @Test
    void sansTraceLesCompteursRestent() {
        Modele v1 = documents().charger();
        baseAvecDesCompteurs(v1);
        assertTrue(Migration.suivante(v1, Schema.VERSION_SYSTEME, v1, Renommages.AUCUN, "v2").vide());
        assertEquals(List.of(ATTRIBUT), attributsDesCompteurs());
    }

    /**
     * Un attribut texte en service qui devient numéroté (definirReferenceSequentielle) : la migration le dit en « À
     * SAVOIR » (portage des compteurs, unicité ajoutée et doublons), et le portage au démarrage
     * ({@link CompteursAuDemarrage}) avance le compteur au plus grand numéro déjà en base qui suit le format, si bien
     * que la première attribution ne rend pas un numéro pris.
     */
    @Test
    void unAttributExistantDevenuNumeroteVoitSesCompteursPortesAuDemarrage() {
        Modele v2 = documents().charger();
        Modele v1 = documents().version("0.1.0").avec(m -> {
            @SuppressWarnings("unchecked")
            Map<String, Object> inventaire = (Map<String, Object>) ((Map<String, Object>) ((Map<String, Object>) ((Map<String, Object>) m.get("entities"))
                    .get("materiel:Equipement")).get("members")).get("inventaire");
            inventaire.remove("sequence");
            inventaire.remove("readOnly");
            inventaire.remove("unique");
        }).charger();
        assertTrue(v1.entite("materiel:Equipement").membre("inventaire").formatDeSequence() == null);
        jdbc.execute(Migration.initiale(Schema.de(v1), "v1").sql());
        // Valeurs saisies à la main : deux suivent le format (la plus haute d'abord), une autre non, une est vide.
        jdbc.update("INSERT INTO materiel_equipement (id, code, libelle, inventaire) VALUES (gen_random_uuid(), 'A', 'Fictif A', 'EQ-012'),"
                + " (gen_random_uuid(), 'B', 'Fictif B', 'EQ-007'), (gen_random_uuid(), 'C', 'Fictif C', 'Réserve 3'), (gen_random_uuid(), 'D', 'Fictif D', NULL)");

        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, "v2");
        // L'unicité ajoutée d'office est une décision, avec sa requête des doublons ; le portage des compteurs, une remarque.
        assertEquals(1, migration.aDecider().size(), migration.sql());
        assertTrue(migration.aDecider().get(0).contains("« materiel_equipement.inventaire » devient unique"), migration.aDecider().get(0));
        String remarque = migration.aSavoir().stream().filter(r -> r.contains("materiel:Equipement.inventaire")).findFirst().orElseThrow(
                () -> new AssertionError(String.join("\n", migration.aSavoir())));
        assertTrue(remarque.contains("devient une référence séquentielle (« EQ-{n:3} »)") && remarque.contains("plus grand numéro déjà en base")
                && remarque.contains("devient unique d'office : voir la décision « À DÉCIDER »"), remarque);
        assertTrue(migration.sql().contains("-- SELECT \"inventaire\" FROM \"materiel_equipement\" WHERE \"inventaire\" IS NOT NULL ORDER BY \"inventaire\""),
                migration.sql());
        // Décision prise (aucun doublon) : la garde et l'index sont décommentés, comme l'exploitant le ferait.
        jdbc.execute(migration.sql().replace("\n-- DO $defar$", "\nDO $defar$").replace("\n-- CREATE UNIQUE INDEX", "\nCREATE UNIQUE INDEX"));
        assertEquals(List.of(), VerificationDeLaBase.verifier(jdbc, Schema.de(v2)).ecarts());

        assertEquals(List.of(), jdbc.queryForList("SELECT valeur FROM defar_compteur", Long.class));
        assertEquals(1, CompteursAuDemarrage.porter(jdbc, v2));
        assertEquals(12L, jdbc.queryForObject("SELECT valeur FROM defar_compteur WHERE attribut = 'materiel:Equipement.inventaire' AND periode = ''", Long.class));
        // Idempotent : un second démarrage ne change rien, et un compteur déjà plus loin n'est pas reculé.
        jdbc.update("UPDATE defar_compteur SET valeur = 20");
        CompteursAuDemarrage.porter(jdbc, v2);
        assertEquals(20L, jdbc.queryForObject("SELECT valeur FROM defar_compteur WHERE attribut = 'materiel:Equipement.inventaire'", Long.class));
    }

    @Test
    void unChangementDePeriodeEstDitEnASavoir() {
        Modele v1 = documents().charger();
        Modele v2 = documents().version("0.2.0")
                .modifierMembre("materiel:DemandeSortie", "numero", Map.of("sequence", Map.of("format", "DS-{year}-{month}-{n:4}"))).charger();
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, "v2");
        assertEquals(1, migration.aSavoir().size(), String.join("\n", migration.aSavoir()));
        String remarque = migration.aSavoir().get(0);
        assertTrue(remarque.contains("« materiel:DemandeSortie.numero » passe d'une numérotation annuelle") && remarque.contains("mensuelle")
                && remarque.contains("de nouveaux compteurs partent de 1"), remarque);
        // Le seul format qui change, sans changer de période, ne dit rien de plus.
        Modele v3 = documents().version("0.3.0")
                .modifierMembre("materiel:DemandeSortie", "numero", Map.of("sequence", Map.of("format", "SORTIE-{year}-{n:5}"))).charger();
        assertEquals(List.of(), Migration.suivante(v1, Schema.VERSION_SYSTEME, v3, Renommages.AUCUN, "v3").aSavoir());
    }
}
