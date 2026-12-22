package defar.socle.migrations;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Nommage;
import defar.socle.donnees.Schema;
import defar.socle.modele.Modele;

/** Décisions de l'analyste traduites dans la migration (docs/conception-mise-a-jour.md, M6), sur PostgreSQL. */
class MigrationDecideeTest {

    private static final String SALLE = "reservations:Salle";
    private static final String TABLE = "reservations_salle";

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

    private static Decisions.Reponse reponse(String code, String element, String choix, Object valeur) {
        return new Decisions.Reponse(code, element, choix, valeur);
    }

    private static Map<String, Object> membre(Object... paires) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < paires.length; i += 2) {
            m.put((String) paires[i], paires[i + 1]);
        }
        return m;
    }

    /** gestion-salles, avec de quoi décider : une liste, un nombre en texte, une entité à retirer. */
    private static Versions v1() {
        return Versions.de("gestion-salles").avec(m -> Versions.objet(m, "enums").put("reservations:Confort", new LinkedHashMap<>(Map.of("module", "reservations",
                "name", "Confort", "label", "Confort", "values", new ArrayList<>(List.of(code("SIMPLE"), code("ANCIEN"), code("VETUSTE")))))))
                .ajouterMembre(SALLE, "confort", membre("type", "enum", "enum", "reservations:Confort"))
                .ajouterMembre(SALLE, "etage", membre("type", "text")).ajouterMembre(SALLE, "plan", membre("type", "text"))
                .ajouterEntite("reservations:Badge", "numero", false, Map.of("numero", membre("type", "text"), "salle", membre("kind", "relation",
                        "relation", "manyToOne", "target", SALLE)));
    }

    private static Map<String, Object> code(String code) {
        return new LinkedHashMap<>(Map.of("code", code, "label", code));
    }

    private Migration migrer(Modele v1, Modele v2, Decisions.Reponse... reponses) {
        return Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, List.of(reponses), "v2");
    }

    /** Joue la migration comme Flyway : entière, dans une transaction. */
    private void jouer(Migration migration) {
        jdbc.execute("BEGIN");
        try {
            jdbc.execute(migration.sql());
            jdbc.execute("COMMIT");
        } catch (DataAccessException e) {
            jdbc.execute("ROLLBACK");
            throw e;
        }
    }

    private void salle(String nom, String confort, String etage, boolean supprimee) {
        jdbc.update("INSERT INTO reservations_type_salle (id, code, libelle) VALUES ('00000000-0000-0000-0000-000000000001', 'REUNION', 'Réunion') ON CONFLICT DO NOTHING");
        jdbc.update("INSERT INTO reservations_salle (id, nom, type_id, capacite, confort, etage, plan, _supprime) VALUES (gen_random_uuid(), ?, "
                + "'00000000-0000-0000-0000-000000000001', 8, ?, ?, 'croquis', ?)", nom, confort, etage, supprimee);
    }

    private boolean existe(String table, String colonne) {
        return jdbc.queryForObject("SELECT count(*) FROM information_schema.columns WHERE table_schema = ? AND table_name = ? AND column_name = ?", Integer.class,
                schema, table, colonne) > 0;
    }

    @Test
    void toutesLesDecisionsPrisesDUnCoupMenentLaBaseAuModele() {
        Modele v1 = v1().charger();
        Versions suite = v1().version("0.2.0").retirerMembre(SALLE, "plan").modifierMembre(SALLE, "etage", Map.of("type", "integer"))
                .ajouterMembre(SALLE, "surface", membre("type", "integer", "required", true)).comportement(SALLE, "softDelete", false)
                .avec(m -> Versions.objet(m, "entities").remove("reservations:Badge"));
        suite.codes("reservations:Confort").removeIf(c -> !"SIMPLE".equals(((Map<?, ?>) c).get("code")));
        Modele v2 = suite.charger();
        jdbc.execute(Migration.initiale(Schema.de(v1), "v1").sql());
        salle("Baobab", "ANCIEN", " 2 ", false);
        salle("Fromager", "VETUSTE", "", false);
        salle("Fromager", "SIMPLE", "1", true);
        jdbc.update("INSERT INTO reservations_badge (id, numero, salle_id) SELECT gen_random_uuid(), 'B1', id FROM reservations_salle WHERE nom = 'Baobab'");

        assertFalse(migrer(v1, v2).aDecider().isEmpty(), "sans réponse, tout attend");
        Migration migration = migrer(v1, v2, reponse("membre-retire", SALLE + ".plan", "delete", null), reponse("type-change", SALLE + ".etage", "convert", null),
                reponse("membre-obligatoire-ajoute", SALLE + ".surface", "fixed", 20), reponse("suppression-logique-retiree", SALLE, "delete", null),
                reponse("entite-retiree", "reservations:Badge", "delete", null), reponse("code-retire", "reservations:Confort.ANCIEN", "replace", "SIMPLE"),
                reponse("code-retire", "reservations:Confort.VETUSTE", "clear", null));
        assertEquals(List.of(), migration.aDecider(), migration.sql());
        assertEquals(List.of(), migration.aSavoir(), "la surface est remplie : plus rien à savoir");
        jouer(migration);

        assertEquals(List.of(), VerificationDeLaBase.verifier(jdbc, Schema.de(v2)).ecarts());
        assertEquals(List.of(membre("nom", "Baobab", "confort", "SIMPLE", "etage", 2L, "surface", 20L), membre("nom", "Fromager", "confort", null, "etage", null, "surface", 20L)),
                jdbc.queryForList("SELECT nom, confort, etage, surface FROM reservations_salle ORDER BY nom"));
        assertFalse(existe(TABLE, "plan"));
        assertFalse(existe("reservations_badge", "id"));
    }

    @Test
    void garderEstEcritDansLHistoriqueEtNePerdRien() {
        Modele v1 = v1().charger();
        Modele v2 = v1().version("0.2.0").retirerMembre(SALLE, "plan").charger();
        jdbc.execute(Migration.initiale(Schema.de(v1), "v1").sql());
        salle("Baobab", "SIMPLE", "2", false);
        Migration migration = migrer(v1, v2, reponse("membre-retire", SALLE + ".plan", "keep", null));
        assertEquals(List.of(), migration.aDecider());
        assertEquals(0, migration.automatiques());
        assertFalse(migration.vide(), "la décision reste dans l'historique des migrations");
        assertTrue(migration.sql().contains("-- DÉCIDÉ : la colonne « reservations_salle.plan » n'est plus dans le modèle ; ses valeurs sont gardées."), migration.sql());
        jouer(migration);
        assertEquals("croquis", jdbc.queryForObject("SELECT plan FROM reservations_salle", String.class));
        assertEquals(List.of(), VerificationDeLaBase.verifier(jdbc, Schema.de(v2)).ecarts());
    }

    @Test
    void uneValeurQuiNeSeConvertitPasArreteTout() {
        Modele v1 = v1().charger();
        Modele v2 = v1().version("0.2.0").retirerMembre(SALLE, "plan").modifierMembre(SALLE, "etage", Map.of("type", "integer")).charger();
        jdbc.execute(Migration.initiale(Schema.de(v1), "v1").sql());
        salle("Baobab", "SIMPLE", "2", false);
        salle("Fromager", "SIMPLE", "rez-de-chaussée", false);
        Migration migration = migrer(v1, v2, reponse("membre-retire", SALLE + ".plan", "delete", null), reponse("type-change", SALLE + ".etage", "convert", null));
        DataAccessException refus = assertThrows(DataAccessException.class, () -> jouer(migration));
        assertTrue(refus.getMessage().contains("des valeurs ne se convertissent pas"), refus.getMessage());
        assertTrue(existe(TABLE, "plan"), "rien n'est appliqué");
        jdbc.update("UPDATE reservations_salle SET etage = '0' WHERE nom = 'Fromager'");
        jouer(migration);
        assertEquals(List.of(0L, 2L), jdbc.queryForList("SELECT etage FROM reservations_salle ORDER BY etage", Long.class));
    }

    @Test
    void uneDecisionPartielleOuConfieeADeveloppeurResteADecider() {
        Modele v1 = v1().charger();
        Versions suite = v1().version("0.2.0").modifierMembre(SALLE, "etage", Map.of("type", "integer"));
        suite.codes("reservations:Confort").removeIf(c -> !"SIMPLE".equals(((Map<?, ?>) c).get("code")));
        Migration partielle = migrer(v1, suite.charger(), reponse("code-retire", "reservations:Confort.ANCIEN", "replace", "SIMPLE"),
                reponse("type-change", SALLE + ".etage", "developer", null));
        assertEquals(2, partielle.aDecider().size(), partielle.aDecider().toString());
        assertEquals(2, DecisionsEnAttente.dans(partielle.sql()).size());
    }

    @Test
    void rendreVisiblesRefuseUnDoublonQuiReapparait() {
        Modele v1 = v1().charger();
        Modele v2 = v1().version("0.2.0").comportement(SALLE, "softDelete", false).charger();
        jdbc.execute(Migration.initiale(Schema.de(v1), "v1").sql());
        salle("Baobab", "SIMPLE", "1", false);
        salle("Baobab", "SIMPLE", "2", true);
        Migration migration = migrer(v1, v2, reponse("suppression-logique-retiree", SALLE, "show", null));
        assertEquals(List.of(), migration.aDecider(), migration.sql());
        assertTrue(assertThrows(DataAccessException.class, () -> jouer(migration)).getMessage().contains("corrigez les doublons"));
        jdbc.update("UPDATE reservations_salle SET nom = 'Fromager' WHERE _supprime");
        jouer(migration);
        assertEquals(List.of(), VerificationDeLaBase.verifier(jdbc, Schema.de(v2)).ecarts());
        assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM reservations_salle", Integer.class));
    }

    @Test
    void uneEntiteCloisonneeRecoitSaStructureParUnCheminOuParSonCode() {
        Versions sans = Versions.de("epreuve-cloisonnement").ajouterMembre("acces:DemandeAcces", "structure",
                membre("kind", "relation", "relation", "manyToOne", "target", "rh-socle:Structure"));
        Versions avec = sans.copie().version("0.2.0").avec(m -> Versions.objet(Versions.objet(Versions.objet(m, "entities"), "acces:DemandeAcces"), "behaviors")
                .put("dataScope", List.of("structure")));
        Modele v1 = sans.charger();
        Modele v2 = avec.charger();
        jdbc.execute(Migration.initiale(Schema.de(v1), "v1").sql());
        UUID nord = UUID.randomUUID();
        UUID sud = UUID.randomUUID();
        UUID awa = UUID.randomUUID();
        jdbc.update("INSERT INTO rh_socle_structure (id, code, libelle) VALUES (?, 'NORD', 'Site Nord'), (?, 'SUD', 'Site Sud')", nord, sud);
        jdbc.update("INSERT INTO rh_socle_agent (id, matricule, nom_complet, structure_id) VALUES (?, 'A1', 'Awa Exemple', ?)", awa, nord);
        jdbc.update("INSERT INTO acces_demande_acces (id, objet, demandeur_id, structure_id) VALUES (gen_random_uuid(), '1 à remplir', ?, NULL),"
                + " (gen_random_uuid(), '2 déjà au Sud', ?, ?), (gen_random_uuid(), '3 sans demandeur', NULL, NULL)", awa, awa, sud);

        String structures = "SELECT s.code FROM acces_demande_acces d LEFT JOIN rh_socle_structure s ON s.id = d.structure_id ORDER BY d.objet";
        jouer(migrer(v1, v2, reponse("entite-cloisonnee", "acces:DemandeAcces", "path", "demandeur.structure")));
        assertEquals(java.util.Arrays.asList("NORD", "SUD", null), jdbc.queryForList(structures, String.class));
        assertThrows(DataAccessException.class, () -> jouer(migrer(v1, v2, reponse("entite-cloisonnee", "acces:DemandeAcces", "structure", "EST"))));
        jouer(migrer(v1, v2, reponse("entite-cloisonnee", "acces:DemandeAcces", "structure", "SUD")));
        assertEquals(List.of("NORD", "SUD", "SUD"), jdbc.queryForList(structures, String.class));
    }

    @Test
    void lesConversionsDeLaTableFermee() {
        jdbc.execute("CREATE TABLE \"c\" (\"n\" bigint, \"d\" date, \"i\" timestamptz, \"b\" boolean, \"j\" text)");
        jdbc.execute("INSERT INTO \"c\" VALUES (12, '2026-12-22', '2026-12-22T10:00:00Z', true, '2026-01-31')");
        for (String[] cas : new String[][] { { "n", "bigint" }, { "d", "date" }, { "i", "timestamptz" }, { "b", "boolean" } }) {
            Decisions.convertir("c", cas[0], cas[1], "text").forEach(jdbc::execute);
        }
        Decisions.convertir("c", "j", "text", "date").forEach(jdbc::execute);
        assertEquals(Map.of("n", "12", "d", "2026-12-22", "i", "2026-12-22T10:00:00Z", "b", "true", "j", "2026-01-31"),
                jdbc.queryForMap("SELECT n, d, i, b, j::text AS j FROM c"));
        assertEquals(List.of(), Decisions.convertir("c", "b", "boolean", "date"), "hors de la table fermée");
        jdbc.execute("UPDATE \"c\" SET n = '01/02/2026'");
        assertThrows(DataAccessException.class, () -> Decisions.convertir("c", "n", "text", "date").forEach(jdbc::execute));
    }

    @Test
    void leFichierDesDecisionsSeLitOuSeRefuse(@TempDir Path dossier) throws Exception {
        Path fichier = dossier.resolve("update.json");
        Files.writeString(fichier, "{\"format\":\"defar-decisions/1\",\"decisions\":[{\"code\":\"membre-retire\",\"element\":\"m:E.a\",\"choice\":\"keep\"}]}");
        assertEquals(List.of(reponse("membre-retire", "m:E.a", "keep", null)), Decisions.lire(fichier));
        for (String faux : List.of("{}", "{\"format\":\"defar-decisions/1\",\"decisions\":[{\"code\":\"x\"}]}")) {
            Files.writeString(fichier, faux);
            assertThrows(IllegalArgumentException.class, () -> Decisions.lire(fichier));
        }
    }
}
