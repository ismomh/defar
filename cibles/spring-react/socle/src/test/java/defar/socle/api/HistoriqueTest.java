package defar.socle.api;

import static defar.socle.api.SocleDeTest.items;
import static defar.socle.api.SocleDeTest.refus;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.moteur.Session;

/**
 * Historique des actes du cycle de vie sur PostgreSQL (chantier 18, étape 2 ; docs/execution.md, « Historique » ;
 * docs/conception-documents.md, section 4) : entrées écrites dans la transaction de l'acte et dans l'ordre de la
 * référence, personnes et libellés figés à l'acte, rien pendant un chargement, clôture annulée à la suppression,
 * lecture soumise à la règle de la fiche (décision 2), pagination et route absente d'une entité sans cycle de vie.
 * Les attendus sont ceux de {@code tests/execution-historique.test.js}, joués avec les personas du socle de test.
 */
class HistoriqueTest {

    private static final String R = "/api/data/reservations/Reservation";

    private static SocleDeTest socle;
    private String baobab;

    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.gestionSalles(new Ilots(List.of(new ProcessusTest.Responsable())));
    }

    @AfterAll
    static void arreter() {
        if (socle != null) {
            socle.close();
        }
    }

    @BeforeEach
    void reinitialiser() {
        assertEquals(200, socle.appeler("POST", "/api/essai/reinitialiser", null, null).statut());
        baobab = socle.id("reservations:Salle", "Baobab");
    }

    private String reservation(String persona, int participants) {
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put("objet", "Réunion fictive");
        corps.put("debut", "2027-01-11T09:00");
        corps.put("fin", "2027-01-11T10:30");
        corps.put("participants", participants);
        corps.put("salle", baobab);
        Reponse creee = socle.appeler("POST", R, persona, corps);
        assertEquals(201, creee.statut(), () -> Json.ecrire(creee.corps()));
        return (String) valeur(creee, "id");
    }

    private void reussie(String persona, String id, String transition, Object corps) {
        Reponse reponse = socle.appeler("POST", R + "/" + id + "/transitions/" + transition, persona, corps);
        assertEquals(200, reponse.statut(), () -> Json.ecrire(reponse.corps()));
    }

    private Reponse historique(String persona, String id, Map<String, String> requete) {
        return socle.lire(R + "/" + id + "/_history", persona, requete);
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> entrees(String persona, String id) {
        Reponse reponse = historique(persona, id, Map.of());
        assertEquals(200, reponse.statut(), () -> Json.ecrire(reponse.corps()));
        return (List<Map<String, Object>>) items(reponse);
    }

    /** Résumé d'une entrée : sorte, transition (ou libellé d'étape, ou circuit), issue, nom de la personne. */
    private static List<Object> resume(Map<String, Object> e) {
        Object quoi = e.containsKey("transition") ? e.get("transition") : e.containsKey("stepLabel") ? e.get("stepLabel") : e.get("circuit");
        return Arrays.asList(e.get("kind"), quoi, e.get("outcome"), ((Map<?, ?>) e.get("by")).get("label"));
    }

    private int lignes(String id) {
        JdbcTemplate jdbc = new JdbcTemplate(new DriverManagerDataSource(BaseDeTest.adresseOuIgnorer()));
        return jdbc.queryForObject("SELECT count(*) FROM " + socle.schema() + ".defar_historique WHERE enregistrement = CAST(? AS uuid)", Integer.class, id);
    }

    @Test
    void unDernierAccordEcritLesEtapesLaTransitionPuisLaClotureEtUneEtapePasseeAuNomDuSysteme() {
        String id = reservation("awa", 8);
        reussie("awa", id, "soumettre", null);
        reussie("moussa", id, "valider", null);
        reussie("fatou", id, "valider", null);
        Reponse reponse = historique("awa", id, Map.of());
        assertEquals(Map.of("total", 7, "page", 1, "size", 50),
                Map.of("total", valeur(reponse, "total"), "page", valeur(reponse, "page"), "size", valeur(reponse, "size")));
        List<Map<String, Object>> items = entrees("awa", id);
        Object awa = ((Map<?, ?>) items.get(0).get("by")).get("label");
        Object fatou = ((Map<?, ?>) items.get(3).get("by")).get("label");
        assertEquals(List.of(
                Arrays.asList("created", null, null, awa),
                Arrays.asList("transition", "soumettre", null, awa),
                Arrays.asList("step", "Chef de service", "approved", "Moussa Fall"),
                Arrays.asList("step", "Gestionnaire des salles", "approved", fatou),
                Arrays.asList("step", "Directeur", "skipped", "Système"),
                Arrays.asList("transition", "valider", null, fatou),
                Arrays.asList("closed", "circuit-validation", "approved", fatou)), items.stream().map(HistoriqueTest::resume).toList());
        // Forme d'une entrée, dans l'ordre de la référence ; run désigne le circuit ouvert.
        assertEquals(List.of("kind", "circuit", "circuitLabel", "run", "round", "rank", "stepLabel", "openedAt", "outcome", "at", "by", "source"),
                new ArrayList<>(items.get(2).keySet()));
        assertEquals(List.of("kind", "circuit", "circuitLabel", "run", "round", "outcome", "closedBy", "at", "by", "source"), new ArrayList<>(items.get(6).keySet()));
        assertEquals(List.of("kind", "transition", "transitionLabel", "from", "fromLabel", "to", "toLabel", "roles", "at", "by", "source"),
                new ArrayList<>(items.get(1).keySet()));
        assertEquals(Arrays.asList(null, "Système"), Arrays.asList(((Map<?, ?>) items.get(4).get("by")).get("login"), ((Map<?, ?>) items.get(4).get("by")).get("label")));
        // Rôle exercé (docs/conception-journal-probant.md, J7) : le chef de service est désigné par une règle, sans rôle.
        List<Map<String, String>> demandeur = List.of(Map.of("name", "reservations:demandeur", "label", "Demandeur"));
        List<Map<String, String>> gestionnaire = List.of(Map.of("name", "reservations:gestionnaire", "label", "Gestionnaire des salles"));
        assertEquals(Arrays.asList(demandeur, demandeur, null, gestionnaire, null, gestionnaire, null), items.stream().map(e -> e.get("roles")).toList());
        assertEquals("valider", items.get(6).get("closedBy"));
        assertEquals(items.get(2).get("run"), items.get(6).get("run"));
        assertEquals(1, items.get(2).get("round"));
        assertEquals(1, items.get(6).get("round"));
        assertTrue(items.stream().allMatch(e -> "engine".equals(e.get("source"))));
    }

    @Test
    void unRefusEcritLaTransitionAvecSonMotifLEtapeRejeteePuisLaCloture() {
        String id = reservation("awa", 8);
        reussie("awa", id, "soumettre", null);
        reussie("moussa", id, "rejeter", Map.of("values", Map.of("commentaire", "Salle trop grande")));
        List<Map<String, Object>> items = entrees("moussa", id);
        assertEquals(List.of(Arrays.asList("transition", null, Map.of("commentaire", "Salle trop grande")), Arrays.asList("step", "rejected", null),
                Arrays.asList("closed", "rejected", null)),
                items.subList(2, items.size()).stream().map(e -> Arrays.asList(e.get("kind"), e.get("outcome"), e.get("values"))).toList());
        assertEquals("rejeter", items.get(4).get("closedBy"));
    }

    @Test
    void unActeRefuseNEcritRien() {
        String id = reservation("awa", 8);
        reussie("awa", id, "soumettre", null);
        int avant = lignes(id);
        assertEquals(422, socle.appeler("POST", R + "/" + id + "/transitions/rejeter", "fatou", null).statut());
        assertEquals(200, socle.appeler("POST", R + "/" + id + "/transitions/rejeter/validate", "fatou", Map.of("values", Map.of("commentaire", "Non"))).statut());
        assertEquals(avant, lignes(id), "ni le refus ni la validation à blanc n'écrivent");
        assertEquals(422, socle.appeler("POST", R, "awa", Map.of("objet", "Sans salle")).statut());
    }

    @Test
    void unEnregistrementChargeNAPasDeJournal() {
        JdbcTemplate jdbc = new JdbcTemplate(new DriverManagerDataSource(BaseDeTest.adresseOuIgnorer()));
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM " + socle.schema() + ".defar_historique", Integer.class), "le jeu d'essai ne consigne rien");
        String ouvert = jdbc.queryForObject("SELECT CAST(enregistrement AS text) FROM " + socle.schema() + ".defar_approbation WHERE statut = 'open' LIMIT 1",
                String.class);
        assertNotNull(ouvert, "le jeu d'essai ouvre un circuit");
        assertEquals(List.of(), entrees("fatou", ouvert));
    }

    @Test
    void uneSuppressionFermeLeCircuitAuNomDeQuiSupprimePuisLaLectureEstRefuseeEtLEssaiObserveEncore() {
        String id = reservation("awa", 8);
        reussie("awa", id, "soumettre", null);
        socle.moteur.ecriture().supprimer(Session.SYSTEME, "reservations:Reservation", id);
        assertEquals(404, historique("awa", id, Map.of()).statut());
        Reponse observe = socle.appeler("POST", "/api/essai/observer", null, Map.of("entity", "reservations:Reservation", "id", id, "history", true));
        assertEquals(false, valeur(observe, "exists"));
        List<?> journal = (List<?>) valeur(observe, "history");
        Map<?, ?> dernier = (Map<?, ?>) journal.get(journal.size() - 1);
        assertEquals(Arrays.asList("closed", "cancelled", "deleted", null, "Système"), Arrays.asList(dernier.get("kind"), dernier.get("outcome"),
                dernier.get("closedBy"), ((Map<?, ?>) dernier.get("by")).get("login"), ((Map<?, ?>) dernier.get("by")).get("label")));
    }

    @Test
    void laLectureSuitCelleDeLaFicheAncienApprobateurCompris() {
        String id = reservation("awa", 8);
        reussie("awa", id, "soumettre", null);
        reussie("moussa", id, "valider", null);
        for (String persona : List.of("awa", "moussa", "fatou", "ibrahima", "mariama")) {
            int fiche = socle.lire(R + "/" + id, persona).statut();
            int journal = historique(persona, id, Map.of()).statut();
            assertEquals(fiche, journal, persona);
        }
        assertEquals(200, historique("moussa", id, Map.of()).statut(), "l'ancien approbateur lit");
        // Le dernier accord ferme le circuit : ceux qui ont décidé une étape lisent encore, circuit clos.
        reussie("fatou", id, "valider", null);
        for (String persona : List.of("awa", "moussa", "fatou", "ibrahima", "mariama")) {
            assertEquals(socle.lire(R + "/" + id, persona).statut(), historique(persona, id, Map.of()).statut(), persona + ", circuit clos");
        }
        assertEquals(200, historique("fatou", id, Map.of()).statut(), "l'auteur du dernier accord lit, circuit clos");
        assertEquals(200, historique("moussa", id, Map.of()).statut(), "l'approbateur d'une étape intermédiaire lit, circuit clos");
    }

    @Test
    void laPaginationCommenceAUnEtPlafonneA200() {
        String id = reservation("awa", 8);
        reussie("awa", id, "soumettre", null);
        Reponse p2 = historique("awa", id, Map.of("page", "2", "size", "1"));
        assertEquals(Arrays.asList(2, 1, 2, "transition"), Arrays.asList(valeur(p2, "page"), valeur(p2, "size"), valeur(p2, "total"), valeur(p2, "items.0.kind")));
        assertEquals(200, valeur(historique("awa", id, Map.of("size", "1000")), "size"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void orderDescInverseExactementAvantLaPaginationEtKindFiltreAvantLaPagination() {
        String id = reservation("awa", 8);
        reussie("awa", id, "soumettre", null);
        reussie("moussa", id, "valider", null);
        reussie("fatou", id, "valider", null);
        List<Map<String, Object>> asc = entrees("awa", id);
        assertEquals(asc, items(historique("awa", id, Map.of("order", "asc"))));
        List<Map<String, Object>> desc = new ArrayList<>(asc);
        java.util.Collections.reverse(desc);
        assertEquals(desc, items(historique("awa", id, Map.of("order", "desc"))));
        Reponse page = historique("awa", id, Map.of("order", "desc", "page", "2", "size", "2"));
        assertEquals(desc.subList(2, 4), items(page));
        assertEquals(7, valeur(page, "total"));
        Reponse filtre = historique("awa", id, Map.of("kind", " step, closed "));
        assertEquals(asc.stream().filter(e -> List.of("step", "closed").contains(e.get("kind"))).toList(), items(filtre));
        assertEquals(4, valeur(filtre, "total"));
        Reponse dernier = historique("awa", id, Map.of("kind", "transition", "order", "desc", "size", "1"));
        assertEquals(Arrays.asList("valider", 2), Arrays.asList(valeur(dernier, "items.0.transition"), valeur(dernier, "total")));
    }

    @Test
    void unOrderOuUnKindInconnuEstRefuseAvantToutControleDAcces() {
        String id = reservation("awa", 8);
        for (Map<String, String> requete : List.of(Map.of("order", "recent"), Map.of("kind", "etape"), Map.of("kind", ""), Map.of("kind", "step,inconnu"))) {
            assertEquals(400, historique("awa", id, requete).statut(), requete::toString);
            assertEquals(400, historique("ibrahima", "00000000-0000-0000-0000-000000000000", requete).statut(), requete::toString);
        }
    }

    @Test
    void uneEntiteSansCycleDeVieNAPasDHistorique() {
        refus(socle.lire("/api/data/reservations/Salle/" + baobab + "/_history", "fatou"), 404, "not-found",
                "« Salle » n'a pas de cycle de vie, donc pas d'historique");
        Map<?, ?> chemins = (Map<?, ?>) valeur(socle.lire("/api/openapi.json", "fatou"), "paths");
        assertTrue(chemins.containsKey(R + "/{id}/_history"));
        assertFalse(chemins.containsKey("/api/data/reservations/Salle/{id}/_history"));
    }
}
