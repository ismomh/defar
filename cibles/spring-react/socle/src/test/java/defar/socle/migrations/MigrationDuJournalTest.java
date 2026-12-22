package defar.socle.migrations;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.ArrayList;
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
 * Renommages suivis dans le journal des modifications (docs/conception-journal-probant.md, J9), sur PostgreSQL :
 * attribut, composition, entité, code et transition suivent ; les libellés, les rôles et les filtres d'un export restent
 * tels que la personne les a vus.
 */
class MigrationDuJournalTest {

    private static final String DEMANDE = "acces:DemandeMateriel";
    private static final String LIGNE = "acces:LigneMateriel";
    private static final String CONTENU = "{\"roles\": [{\"name\": \"acces:demandeur-materiel\", \"label\": \"Demandeur\"}]}";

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

    private void entree(String entite, String sorte, String transition, String contenants, String valeurs) {
        jdbc.update("INSERT INTO defar_modification (id, entite, enregistrement, sorte, instant, par, par_libelle, contenants, transition, valeurs, contenu, source)"
                + " VALUES (gen_random_uuid(), ?, gen_random_uuid(), ?, now(), 'lea', 'Léa Exemple', ?::jsonb, ?, ?::jsonb, ?::jsonb, 'user')",
                entite, sorte, contenants, transition, valeurs, CONTENU);
    }

    /** Une ligne par entrée : entité, transition, contenants et valeurs, dans l'ordre d'écriture. */
    private List<String> lues() {
        return jdbc.queryForList("SELECT entite || '|' || coalesce(transition, '') || '|' || contenants::text || '|' || coalesce(valeurs::text, '') FROM defar_modification ORDER BY rang", String.class);
    }

    @Test
    void attributCompositionEntiteCodeEtTransitionSuivent() {
        Modele v1 = Versions.de("epreuve-cloisonnement").charger();
        jdbc.execute(Migration.initiale(Schema.de(v1), "v1").sql());
        String parent = "[{\"id\": \"00000000-0000-4000-8000-000000000001\", \"entity\": \"" + DEMANDE + "\", \"member\": \"lignes\"}]";
        entree(DEMANDE, "updated", "soumettre", "[]",
                "[{\"name\": \"quantite\", \"after\": 2, \"label\": \"Quantité\", \"before\": 1}, {\"name\": \"statut\", \"after\": \"SOUMISE\", \"label\": \"Statut\", \"before\": \"BROUILLON\"}]");
        entree(LIGNE, "updated", null, parent, "[{\"name\": \"quantite\", \"after\": 3, \"label\": \"Quantité\", \"before\": 1}]");
        entree(LIGNE, "created", null, parent, null);

        Modele v2 = Versions.de("epreuve-cloisonnement").version("0.9.0").renommer("SOUMISE", "DEPOSEE").renommer("lignes", "articles").renommer(DEMANDE, "acces:Commande").avec(m -> {
            Map<String, Object> membres = Versions.objet(Versions.objet(Versions.objet(m, "entities"), LIGNE), "members");
            Map<String, Object> quantite = Versions.objet(membres, "quantite");
            quantite.put("name", "nombre");
            membres.remove("quantite");
            membres.put("nombre", quantite);
        }).charger();
        List<Renommages.Operation> trace = new ArrayList<>(Versions.trace("membre", "acces", "DemandeMateriel", "lignes", "articles",
                "membre", "acces", "LigneMateriel", "quantite", "nombre", "entite", "acces", null, "DemandeMateriel", "Commande").operations());
        trace.add(0, new Renommages.Operation("code", "acces", null, "StatutDemandeMateriel", "SOUMISE", "DEPOSEE", "test"));
        trace.add(0, new Renommages.Operation("code", "acces", null, "StatutDemandeAcces", "SOUMISE", "DEPOSEE", "test"));
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, new Renommages(trace), "v2");
        assertEquals(List.of(), migration.aDecider(), migration.sql());
        jdbc.execute(migration.sql());
        assertEquals(List.of(), VerificationDeLaBase.verifier(jdbc, Schema.de(v2)).ecarts());

        String apres = parent.replace(DEMANDE, "acces:Commande").replace("lignes", "articles");
        assertEquals(List.of(
                // « quantite » de la demande n'est pas celui de la ligne : seul l'attribut renommé suit.
                "acces:Commande|soumettre|[]|[{\"name\": \"quantite\", \"after\": 2, \"label\": \"Quantité\", \"before\": 1}, {\"name\": \"statut\", \"after\": \"DEPOSEE\", \"label\": \"Statut\", \"before\": \"BROUILLON\"}]",
                LIGNE + "||" + apres + "|[{\"name\": \"nombre\", \"after\": 3, \"label\": \"Quantité\", \"before\": 1}]",
                LIGNE + "||" + apres + "|"), lues());
        assertEquals(List.of(CONTENU), jdbc.queryForList("SELECT DISTINCT contenu::text FROM defar_modification", String.class), "rôles et libellés d'alors");
    }

    @Test
    void uneTransitionRenommeeSuitDansLeJournalDeSaSeuleEntite() {
        Modele v1 = Versions.de("epreuve-cloisonnement").charger();
        jdbc.execute(Migration.initiale(Schema.de(v1), "v1").sql());
        entree("acces:Equipement", "updated", "expedier", "[]", "[]");
        entree(DEMANDE, "updated", "expedier", "[]", "[]");
        Modele v2 = Versions.de("epreuve-cloisonnement").version("0.9.0").renommer("expedier", "envoyer").charger();
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Versions.trace("transition", "acces", "Equipement", "expedier", "envoyer"), "v2");
        assertEquals(List.of(), migration.aDecider(), migration.sql());
        jdbc.execute(migration.sql());
        assertEquals(List.of("acces:Equipement|envoyer|[]|[]", DEMANDE + "|expedier|[]|[]"), lues());
    }
}
