package defar.socle.api;

import static defar.socle.api.SocleDeTest.items;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;

/**
 * Historique des actes et chargement de données sur suivi-achats (chantier 18, étape 2 ; docs/execution.md,
 * « Historique », « Enregistrement chargé ») : son jeu d'essai charge des demandes soumises dont le circuit de
 * visa s'ouvre, et sous le seuil l'étape du contrôle budgétaire y est passée à l'ouverture. Rien n'est consigné,
 * ni au démarrage ni par un {@code given} : un enregistrement chargé a un journal vide. Pendant de
 * {@code tests/execution-historique.test.js} (« suivi-achats : les étapes passées à l'ouverture d'un circuit
 * chargé ne sont pas consignées »).
 */
class HistoriqueDuChargementTest {

    private static SocleDeTest socle;

    @BeforeAll
    static void demarrer() {
        // Le responsable d'une personne (rh-socle:rules.managerOf) est servi par l'îlot de test, comme dans la référence.
        socle = SocleDeTest.suiviAchats(new Ilots(List.of(new ProcessusTest.Responsable())));
    }

    @AfterAll
    static void arreter() {
        if (socle != null) {
            socle.close();
        }
    }

    private JdbcTemplate jdbc() {
        return new JdbcTemplate(new DriverManagerDataSource(BaseDeTest.adresseOuIgnorer()));
    }

    private int entreesDuJournal() {
        return jdbc().queryForObject("SELECT count(*) FROM " + socle.schema() + ".defar_historique", Integer.class);
    }

    @Test
    void lesEtapesPasseesALOuvertureDUnCircuitChargeNeSontPasConsigneesAuDemarrageCommeParUnGiven() {
        assertEquals(200, socle.appeler("POST", "/api/essai/reinitialiser", null, null).statut());
        List<String> ouverts = jdbc().queryForList("SELECT CAST(enregistrement AS text) FROM " + socle.schema()
                + ".defar_approbation WHERE statut = 'open' AND entite = 'achats:DemandeAchat'", String.class);
        assertFalse(ouverts.isEmpty(), "le jeu d'essai ouvre des circuits");
        assertEquals(0, entreesDuJournal(), "le jeu d'essai ne consigne rien");
        for (String id : ouverts) {
            Reponse r = socle.lire("/api/data/achats/DemandeAchat/" + id + "/_history", "ibrahima");
            assertEquals(200, r.statut(), () -> Json.ecrire(r.corps()));
            assertEquals(List.of(), items(r));
        }

        // Une demande soumise sous le seuil, chargée par un given : son visa s'ouvre, l'étape du contrôle budgétaire
        // est passée, et rien n'est consigné.
        Map<String, Object> ligne = new LinkedHashMap<>();
        ligne.put("designation", "Crayon");
        ligne.put("quantite", 10);
        ligne.put("unite", "U");
        ligne.put("prixUnitaire", 100);
        Map<String, Object> demande = new LinkedHashMap<>();
        demande.put("_ref", "crayons");
        demande.put("objet", "Crayons");
        demande.put("categorie", "FOUR");
        demande.put("demandeur", "A001");
        demande.put("dateBesoin", "2027-02-01");
        demande.put("statut", "SOUMISE");
        demande.put("dateSoumission", "2027-01-02");
        demande.put("lignes", List.of(ligne));
        Reponse reinitialise = socle.appeler("POST", "/api/essai/reinitialiser", null,
                Map.of("given", List.of(Map.of("entity", "achats:DemandeAchat", "rows", List.of(demande)))));
        assertEquals(200, reinitialise.statut(), () -> Json.ecrire(reinitialise.corps()));
        String crayons = (String) valeur(reinitialise, "refs.crayons.id");
        List<String> etapes = jdbc().queryForList("SELECT e->>'status' FROM " + socle.schema() + ".defar_approbation a, "
                + "jsonb_array_elements(a.etapes) WITH ORDINALITY AS t(e, n) WHERE a.enregistrement = CAST(? AS uuid) AND a.statut = 'open' ORDER BY t.n",
                String.class, crayons);
        assertEquals(List.of("pending", "skipped"), etapes, "le contrôle budgétaire est passé à l'ouverture");
        assertEquals(0, entreesDuJournal(), "le given ne consigne rien");
        Reponse h = socle.lire("/api/data/achats/DemandeAchat/" + crayons + "/_history", "ibrahima");
        assertEquals(200, h.statut(), () -> Json.ecrire(h.corps()));
        assertEquals(List.of(), items(h));
    }
}
