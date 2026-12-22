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
 * Transitions, circuits et étapes nommées renommés d'une version du modèle à la suivante
 * (docs/conception-mise-a-jour.md, M5), sur PostgreSQL. Une demande en cours qui finit sous les noms nouveaux est
 * éprouvée par {@code DemarrageApresMigrationTest}.
 */
class MigrationDesCyclesTest {

    private static final String ENTITE = "materiel:DemandeSortie";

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

    private void acte(String entite, String sorte, String transition, String circuit, String etape) {
        jdbc.update("INSERT INTO defar_historique (id, entite, enregistrement, sorte, instant, par, par_libelle, transition, circuit, etape, libelles, source)"
                + " VALUES (gen_random_uuid(), ?, gen_random_uuid(), ?, now(), 'awa', 'Awa Exemple', ?, ?, ?, '{\"stepLabel\": \"Visa du chef de service\"}', 'engine')",
                entite, sorte, transition, circuit, etape);
    }

    @Test
    void lesNomsSuiventDansLesCircuitsEtLHistoriqueDeLaSeuleEntite() {
        Modele v1 = Versions.de("epreuve-documents").charger();
        jdbc.execute(Migration.initiale(Schema.de(v1), "v1").sql());
        acte(ENTITE, "transition", "soumettre", null, null);
        acte(ENTITE, "step", "valider", "visas", "chef");
        acte(ENTITE, "step", "valider", "autre", "chef");
        acte("materiel:Equipement", "step", "valider", "visas", "chef");
        jdbc.update("INSERT INTO defar_approbation (id, entite, enregistrement, workflow, transition, circuit, statut, ouverte_par, ouverte_le, etapes)"
                + " VALUES (gen_random_uuid(), ?, gen_random_uuid(), 'materiel:demander-sortie/workflow', 'valider', 'visas', 'open', 'awa', now(), '[]')", ENTITE);

        // L'étape puis son circuit, puis l'entité : la trace cite chaque nom tel qu'il était alors.
        Modele v2 = Versions.de("epreuve-documents").version("0.9.0").avec(m -> {
            Map<String, Object> cycle = cycle(m);
            Map<String, Object> circuits = Versions.objet(cycle, "approvals");
            Map<String, Object> visas = Versions.objet(circuits, "visas");
            circuits.remove("visas");
            circuits.put("accords", visas);
            liste(visas, "steps").get(0).put("name", "responsable");
            liste(cycle, "transitions").stream().filter(t -> "valider".equals(t.get("id"))).forEach(t -> {
                t.put("id", "accorder");
                t.put("approval", "accords");
            });
        }).renommer(ENTITE, "materiel:Sortie").charger();
        Renommages trace = new Renommages(List.of(
                new Renommages.Operation("etape", "materiel", "DemandeSortie", "visas", "chef", "responsable", "t"),
                new Renommages.Operation("circuit", "materiel", "DemandeSortie", "visas", "accords", "t"),
                new Renommages.Operation("entite", "materiel", null, "DemandeSortie", "Sortie", "t"),
                new Renommages.Operation("transition", "materiel", "Sortie", "valider", "accorder", "t")));
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, trace, "v2");
        assertEquals(List.of(), migration.aDecider(), migration.sql());
        assertTrue(migration.renommages().containsAll(List.of("transition « valider » de « materiel:DemandeSortie » renommée « accorder » (t)",
                "circuit « visas » de « materiel:DemandeSortie » renommé « accords » (t)",
                "étape « chef » de « materiel:DemandeSortie », circuit « visas » renommée « responsable » (t)")), migration.renommages().toString());
        jdbc.execute(migration.sql());
        assertEquals(List.of(), VerificationDeLaBase.verifier(jdbc, Schema.de(v2)).ecarts());
        assertEquals(List.of("materiel:Sortie|soumettre||", "materiel:Sortie|accorder|accords|responsable", "materiel:Sortie|accorder|autre|chef",
                "materiel:Equipement|valider|visas|chef"),
                jdbc.queryForList("SELECT entite || '|' || transition || '|' || coalesce(circuit, '') || '|' || coalesce(etape, '') FROM defar_historique ORDER BY rang", String.class));
        assertEquals(List.of("Visa du chef de service"), jdbc.queryForList("SELECT DISTINCT libelles ->> 'stepLabel' FROM defar_historique", String.class), "libellés d'alors");
        assertEquals("materiel:Sortie|accorder|accords", jdbc.queryForObject("SELECT entite || '|' || transition || '|' || circuit FROM defar_approbation", String.class));
    }

    @Test
    void deuxNomsEchangesSontEcartesEtDits() {
        Modele v1 = Versions.de("epreuve-documents").charger();
        Renommages trace = Versions.trace("transition", "materiel", "DemandeSortie", "valider", "refuser");
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v1, trace, "v2");
        assertEquals(List.of(), migration.renommages());
        assertTrue(migration.aSavoir().contains("renommage tracé : transition « valider » de « materiel:DemandeSortie » en « refuser » écarté : « refuser » existait déjà (test)"),
                migration.aSavoir().toString());
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> cycle(Map<String, Object> modele) {
        return ((List<Map<String, Object>>) modele.get("workflows")).stream().filter(w -> ENTITE.equals(w.get("entity"))).findFirst().orElseThrow();
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> liste(Map<String, Object> objet, String cle) {
        return (List<Map<String, Object>>) objet.get(cle);
    }
}
