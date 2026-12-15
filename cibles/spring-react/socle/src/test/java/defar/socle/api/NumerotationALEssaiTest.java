package defar.socle.api;

import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;

import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.Entite;
import defar.socle.modele.Modeles;
import defar.socle.moteur.Probleme;

/**
 * Référence séquentielle par l'API (capacité {@code sequences/1} ; docs/conception-documents.md, section 5 et étape 8 ;
 * docs/execution.md, « Références séquentielles ») : projet d'épreuve fictif {@code epreuve-documents}, dont la
 * demande de sortie reçoit son numéro « DS-{year}-{n:4} » à la soumission ({@code assign}). Mêmes attendus que le
 * moteur de référence ({@code tests/numerotation.test.js}) ; l'horloge de l'essai est celle du jeu d'essai (2027).
 */
class NumerotationALEssaiTest {

    private static final String D = "/api/data/materiel/DemandeSortie";
    private static final String COMPTEUR = "SELECT valeur FROM %s.defar_compteur WHERE attribut = 'materiel:DemandeSortie.numero' AND periode = ?";

    private static SocleDeTest socle;
    private int rang;

    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.de("epreuve-documents", Modeles.epreuveDocuments(), new Ilots(List.of()));
    }

    @AfterAll
    static void arreter() {
        if (socle != null) {
            socle.close();
        }
    }

    @BeforeEach
    void reinitialiser() {
        ok(socle.appeler("POST", "/api/essai/reinitialiser", null, null));
    }

    @Test
    void leNumeroResteVideALaCreationPuisLaSoumissionDonneNPuisNPlusUn() {
        String a = demande("awa");
        assertNull(valeur(socle.lire(D + "/" + a, "awa"), "numero"));
        assertEquals("DS-2027-0001", valeur(soumettre(a, "awa"), "numero"));
        assertEquals("DS-2027-0002", valeur(soumettre(demande("mariama"), "mariama"), "numero"));
        assertEquals(2L, compteur("2027"));
    }

    @Test
    void uneValidationABlancNeConsommeAucunNumero() {
        String a = demande("awa");
        Reponse r = socle.appeler("POST", D + "/" + a + "/transitions/soumettre/validate", "awa", Map.of());
        assertEquals(200, r.statut(), () -> Json.ecrire(r.corps()));
        assertNull(compteur("2027"), "aucune ligne de compteur");
        assertEquals("DS-2027-0001", valeur(soumettre(a, "awa"), "numero"));
    }

    @Test
    void unRefusSuiviDUneNouvelleSoumissionGardeLeNumero() {
        String a = demande("awa");
        soumettre(a, "awa");
        ok(socle.appeler("POST", D + "/" + a + "/transitions/refuser", "moussa", Map.of("values", Map.of("motifRefus", "Pièce fictive manquante"))));
        ok(socle.appeler("POST", D + "/" + a + "/transitions/reprendre", "awa", Map.of()));
        assertEquals("DS-2027-0001", valeur(soumettre(a, "awa"), "numero"));
        assertEquals(1L, compteur("2027"));
    }

    @Test
    void leChargementPorteLeCompteurAuPlusGrandRangLuPeriodeParPeriode() {
        // Deux lignes de la même période, la plus haute d'abord : le compteur garde le maximum, pas la dernière lue.
        List<Map<String, Object>> lignes = List.of(ligne("C-1", "DS-2027-0041"), ligne("C-4", "DS-2027-0003"), ligne("C-2", "DS-2026-0007"), ligne("C-3", "LIBRE-99"));
        ok(socle.appeler("POST", "/api/essai/reinitialiser", null, Map.of("given", List.of(Map.of("entity", "materiel:DemandeSortie", "rows", lignes)))));
        assertEquals(41L, compteur("2027"));
        assertEquals(7L, compteur("2026"));
        assertEquals("DS-2027-0042", valeur(soumettre(demande("awa"), "awa"), "numero"));
        // Une réinitialisation sans ces lignes remet les compteurs à zéro.
        reinitialiser();
        assertNull(compteur("2027"));
    }

    @Test
    void leNumeroEstEnLectureSeule() {
        Map<String, Object> corps = corps();
        corps.put("numero", "DS-2027-0999");
        SocleDeTest.refus(socle.appeler("POST", D + "/validate", "awa", corps), 403, "attribute-not-writable", "« Numéro de sortie » ne se saisit pas");
        SocleDeTest.refus(socle.appeler("POST", D, "awa", corps), 403, "attribute-not-writable", "« Numéro de sortie » ne se saisit pas");
    }

    @Test
    void unePeriodeSeCalculeDansLeFuseauDeLApplication() {
        // 23 h 30 UTC le 31 décembre 2027 : 0 h 30 le 1er janvier 2028 à Paris, fuseau de l'application.
        String a = demande("awa");
        ok(socle.appeler("POST", "/api/essai/horloge", null, Map.of("instant", "2027-12-31T23:30:00Z")));
        assertEquals("DS-2028-0001", valeur(soumettre(a, "awa"), "numero"));
        assertNull(compteur("2027"));
    }

    /**
     * Numérotation à la création (aucune action {@code assign} ne cite l'attribut) : epreuve-documents sans l'action de
     * « soumettre » ({@code outils/modeles-numerotation.mjs}), mêmes attendus que {@code tests/numerotation.test.js}.
     */
    @Nested
    @TestInstance(TestInstance.Lifecycle.PER_CLASS)
    class ALaCreation {

        private SocleDeTest creation;

        @BeforeAll
        void demarrer() {
            creation = SocleDeTest.de("numerotation-creation", Modeles.numerotationCreation(), new Ilots(List.of()));
        }

        @AfterAll
        void arreter() {
            if (creation != null) {
                creation.close();
            }
        }

        @BeforeEach
        void reinitialiser() {
            ok(creation.appeler("POST", "/api/essai/reinitialiser", null, null));
        }

        private Map<String, Object> corps(String reference) {
            Map<String, Object> corps = new LinkedHashMap<>();
            corps.put("reference", reference);
            corps.put("equipement", creation.id("materiel:Equipement", "VID-01"));
            corps.put("dateSortie", "2027-01-15");
            corps.put("motif", "Essai fictif");
            return corps;
        }

        private Long compteurDeCreation() {
            List<Long> valeurs = creation.lireEnBase(COMPTEUR, Long.class, "2027");
            return valeurs.isEmpty() ? null : valeurs.get(0);
        }

        @Test
        void deuxCreationsRendentNPuisNPlusUn() {
            assertEquals("DS-2027-0001", valeur(ok(creation.appeler("POST", D, "awa", corps("CR-1"))), "numero"));
            assertEquals("DS-2027-0002", valeur(ok(creation.appeler("POST", D, "mariama", corps("CR-2"))), "numero"));
            assertEquals(2L, compteurDeCreation());
        }

        @Test
        void uneValidationABlancDeLaCreationNeConsommeRien() {
            Reponse r = creation.appeler("POST", D + "/validate", "awa", corps("CR-1"));
            assertEquals(200, r.statut(), () -> Json.ecrire(r.corps()));
            assertNull(compteurDeCreation());
            assertEquals("DS-2027-0001", valeur(ok(creation.appeler("POST", D, "awa", corps("CR-1"))), "numero"));
        }

        @Test
        void uneCreationRefuseeRestaureLeCompteur() {
            ok(creation.appeler("POST", D, "awa", corps("CR-1")));
            Map<String, Object> invalide = corps("CR-2");
            invalide.put("motif", null);
            Reponse r = creation.appeler("POST", D, "awa", invalide);
            assertEquals(422, r.statut(), () -> Json.ecrire(r.corps()));
            assertEquals(1L, compteurDeCreation());
            assertEquals("DS-2027-0002", valeur(ok(creation.appeler("POST", D, "awa", corps("CR-3"))), "numero"));
        }

        @Test
        void unNumeroEnvoyeALaCreationEstRefuse() {
            Map<String, Object> corps = corps("CR-1");
            corps.put("numero", "DS-2027-0001");
            SocleDeTest.refus(creation.appeler("POST", D, "awa", corps), 403, "attribute-not-writable", "« Numéro de sortie » ne se saisit pas");
            assertNull(compteurDeCreation());
        }
    }

    /**
     * Enfant de composition numéroté (epreuve-cloisonnement, {@code LigneMateriel.code} au format « L-{n:3} ») : écrit au
     * nom du système, mais jamais par le client, ni par une écriture interne.
     */
    @Nested
    @TestInstance(TestInstance.Lifecycle.PER_CLASS)
    class DansUneComposition {

        private static final String DM = "/api/data/acces/DemandeMateriel";
        private SocleDeTest compo;

        @BeforeAll
        void demarrer() {
            compo = SocleDeTest.de("numerotation-composition", Modeles.numerotationComposition(), new Ilots(List.of()));
        }

        @AfterAll
        void arreter() {
            if (compo != null) {
                compo.close();
            }
        }

        @BeforeEach
        void reinitialiser() {
            ok(compo.appeler("POST", "/api/essai/reinitialiser", null, null));
        }

        private static Map<String, Object> ligneDeDemande(String designation, Object code) {
            Map<String, Object> ligne = new LinkedHashMap<>();
            ligne.put("designation", designation);
            ligne.put("quantite", 1);
            if (code != null) {
                ligne.put("code", code);
            }
            return ligne;
        }

        private static Map<String, Object> demandeDeMateriel(List<Map<String, Object>> lignes) {
            Map<String, Object> corps = new LinkedHashMap<>();
            corps.put("objet", "Essai fictif");
            corps.put("quantite", 1);
            corps.put("lignes", lignes);
            return corps;
        }

        @Test
        void unCodeEnvoyeDansUneLigneALaCreationEstRefuseEtNeBloqueRien() {
            SocleDeTest.refus(compo.appeler("POST", DM, "lea", demandeDeMateriel(List.of(ligneDeDemande("A", "L-001")))), 403, "attribute-not-writable",
                    "« Code de ligne » ne se saisit pas");
            Reponse r = ok(compo.appeler("POST", DM, "lea", demandeDeMateriel(List.of(ligneDeDemande("B", null), ligneDeDemande("C", null)))));
            assertEquals("L-001", valeur(r, "lignes.0.code"));
            assertEquals("L-002", valeur(r, "lignes.1.code"));
        }

        @Test
        void unPatchQuiChangeLeCodeDUneLigneEstRefuseEtGardeLeNumero() {
            Reponse cree = ok(compo.appeler("POST", DM, "lea", demandeDeMateriel(List.of(ligneDeDemande("A", null)))));
            String id = (String) valeur(cree, "id");
            String ligne = (String) valeur(cree, "lignes.0.id");
            assertEquals("L-001", valeur(cree, "lignes.0.code"));
            Map<String, Object> changee = ligneDeDemande("A", "CHANGE");
            changee.put("id", ligne);
            SocleDeTest.refus(compo.appeler("PATCH", DM + "/" + id, "lea", Map.of("lignes", List.of(changee))), 403, "attribute-not-writable",
                    "« Code de ligne » ne se modifie pas");
            Map<String, Object> telle = ligneDeDemande("A modifiée", "L-001");
            telle.put("id", ligne);
            Reponse r = ok(compo.appeler("PATCH", DM + "/" + id, "lea", Map.of("lignes", List.of(telle))));
            assertEquals("L-001", valeur(r, "lignes.0.code"));
        }

        @Test
        void uneEcritureInterneNePoseNiNeChangeUnNumero() {
            Reponse cree = ok(compo.appeler("POST", DM, "lea", demandeDeMateriel(List.of(ligneDeDemande("A", null)))));
            String id = (String) valeur(cree, "id");
            String ligne = (String) valeur(cree, "lignes.0.id");
            Entite lignes = compo.moteur.modele().entite("acces:LigneMateriel");
            Map<String, Object> pose = ligneDeDemande("X", "L-009");
            pose.put("demande", id);
            Probleme refus = assertThrows(Probleme.class, () -> compo.moteur.ecriture().creerParLeSysteme(lignes, pose));
            assertEquals(403, refus.statut());
            Probleme change = assertThrows(Probleme.class, () -> compo.moteur.ecriture().modifierParLeSysteme(lignes, ligne, Map.of("code", "L-009")));
            assertEquals("attribute-not-writable", change.code());
            assertEquals("L-001", valeur(compo.lire(DM + "/" + id, "lea"), "lignes.0.code"));
        }
    }

    // ---------------------------------------------------------------- outils

    private Map<String, Object> corps() {
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put("reference", "ESSAI-" + (++rang));
        corps.put("equipement", socle.id("materiel:Equipement", "VID-01"));
        corps.put("dateSortie", "2027-01-15");
        corps.put("motif", "Essai fictif");
        return corps;
    }

    private String demande(String persona) {
        return (String) valeur(ok(socle.appeler("POST", D, persona, corps())), "id");
    }

    private static Reponse soumettre(String id, String persona) {
        return ok(socle.appeler("POST", D + "/" + id + "/transitions/soumettre", persona, Map.of()));
    }

    private static Map<String, Object> ligne(String reference, String numero) {
        Map<String, Object> ligne = new LinkedHashMap<>();
        ligne.put("reference", reference);
        ligne.put("numero", numero);
        ligne.put("statut", "SOUMISE");
        ligne.put("equipement", "VID-01");
        ligne.put("demandeur", "A001");
        ligne.put("dateSortie", "2027-01-15");
        ligne.put("motif", "Chargée");
        return ligne;
    }

    private static Long compteur(String periode) {
        List<Long> valeurs = socle.lireEnBase(COMPTEUR, Long.class, periode);
        return valeurs.isEmpty() ? null : valeurs.get(0);
    }

    private static Reponse ok(Reponse r) {
        assertTrue(r.statut() < 400, () -> r.statut() + " " + Json.ecrire(r.corps()));
        return r;
    }
}
