package defar.socle.api;

import static defar.socle.api.SocleDeTest.items;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.ErreurModele;
import defar.socle.modele.Modele;

/**
 * Personnes écartées des approbateurs d'un circuit ({@code excludeApprovers}, capacité {@code excludedApprovers/1} ;
 * docs/conception-exclusion-approbateurs.md) sur PostgreSQL : gestion-salles où une réservation se fait pour un tiers.
 * Mêmes attendus que le moteur de référence ({@code tests/exclusion-approbateurs.test.js}). Fatou (A003) est seule à
 * porter le rôle gestionnaire, Ibrahima (A004) est le directeur.
 */
class ExclusionDesApprobateursTest {

    private static final String R = "/api/data/reservations/Reservation";
    private static final Map<String, Object> GESTIONNAIRE = Map.of("role", "reservations:gestionnaire");
    private static final Map<String, Object> IBRAHIMA = Map.of("user", "A004");

    private SocleDeTest socle;
    private int jour = 10;

    @AfterEach
    void arreter() {
        if (socle != null) {
            socle.close();
        }
    }

    // ---------------------------------------------------------------- outils

    @SuppressWarnings("unchecked")
    private static Map<String, Object> objet(Object valeur, Object... chemin) {
        Object v = valeur;
        for (Object pas : chemin) {
            v = pas instanceof Integer i ? ((List<Object>) v).get(i) : ((Map<String, Object>) v).get(pas);
        }
        return (Map<String, Object>) v;
    }

    private static Map<String, Object> lire(String projet) {
        try (InputStream flux = ExclusionDesApprobateursTest.class.getResourceAsStream("/defar/" + projet + "/modele.json")) {
            return objet(SocleDeTest.modifiable(Json.lire(new String(flux.readAllBytes(), StandardCharsets.UTF_8))));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static Modele charger(Map<String, Object> document) {
        return ChargeurModele.charger(new ByteArrayInputStream(Json.ecrire(document).getBytes(StandardCharsets.UTF_8)));
    }

    private static Map<String, Object> etape(Map<String, Object> approbateur) {
        return new LinkedHashMap<>(Map.of("label", "Accord", "approver", approbateur));
    }

    /** Déclare la capacité (un modèle /2 porte aussi les rubriques des primitives). */
    private static void capacite(Map<String, Object> document) {
        document.put("format", "defar-modele/2");
        List<Object> capacites = new ArrayList<>(document.get("capabilities") instanceof List<?> l ? l : List.of());
        capacites.add("excludedApprovers/1");
        document.put("capabilities", capacites);
        document.putIfAbsent("timers", List.of());
        document.putIfAbsent("services", Map.of());
    }

    /** gestion-salles : le demandeur se choisit, le rôle demandeur voit tout, le circuit écarte le demandeur. */
    private static Map<String, Object> pourUnTiers(Consumer<Map<String, Object>> circuit) {
        Map<String, Object> document = lire("gestion-salles");
        objet(document, "entities", "reservations:Reservation", "members", "demandeur").put("readOnly", false);
        objet(document, "moduleRoles", "reservations:demandeur", "entities", "reservations:Reservation").remove("filter");
        Map<String, Object> c = objet(document, "workflows", 0, "approvals", "circuit-validation");
        c.put("excludeApprovers", List.of("demandeur"));
        circuit.accept(c);
        capacite(document);
        return document;
    }

    private void demarrer(Consumer<Map<String, Object>> circuit) {
        demarrer(pourUnTiers(circuit));
    }

    private void demarrer(Map<String, Object> document) {
        socle = SocleDeTest.de("gestion-salles", charger(document), new Ilots(List.of()));
    }

    private Reponse ok(Reponse reponse) {
        assertTrue(reponse.statut() < 400, () -> reponse.statut() + " " + Json.ecrire(reponse.corps()));
        return reponse;
    }

    private String demander(String auteur, String beneficiaire) {
        jour++;
        Map<String, Object> corps = new LinkedHashMap<>(Map.of("objet", "Réunion fictive", "salle", socle.id("reservations:Salle", "Baobab"),
                "debut", "2027-01-" + jour + "T09:00", "fin", "2027-01-" + jour + "T10:00", "participants", 5, "demandeur", agent(beneficiaire)));
        String id = (String) valeur(ok(socle.appeler("POST", R, auteur, corps)), "id");
        ok(socle.appeler("POST", R + "/" + id + "/transitions/soumettre", auteur, null));
        return id;
    }

    private String agent(String matricule) {
        return socle.id("rh-socle:Agent", matricule);
    }

    private int accord(String persona, String id) {
        return socle.appeler("POST", R + "/" + id + "/transitions/valider", persona, null).statut();
    }

    private Object lire(String id, String persona, String chemin) {
        return valeur(ok(socle.lire(R + "/" + id, persona)), chemin);
    }

    private List<?> attendus(String id) {
        return attendus("reservations:Reservation", id);
    }

    private List<?> attendus(String entite, String id) {
        return (List<?>) valeur(ok(socle.appeler("POST", "/api/essai/observer", null, Map.of("entity", entite, "id", id, "paths", List.of()))), "awaiting");
    }

    private boolean aUneTache(String persona, String id) {
        return items(socle.lire("/api/tasks", persona)).stream().anyMatch(t -> id.equals(((Map<?, ?>) ((Map<?, ?>) t).get("record")).get("id")));
    }

    // ---------------------------------------------------------------- cas

    @Test
    void leSocleRefuseUnModeleQuiEcarteDesPersonnesSansDeclarerLaCapacite() {
        Map<String, Object> document = pourUnTiers(c -> {
        });
        document.put("capabilities", List.of());
        String message = assertThrows(ErreurModele.class, () -> charger(document)).getMessage();
        assertTrue(message.contains("sans la capacité excludedApprovers/1"), message);
    }

    @Test
    void sansLOptionLeBeneficiaireApprouveLaDemandeFaitePourLui() {
        demarrer(c -> {
            c.remove("excludeApprovers");
            c.put("steps", List.of(etape(GESTIONNAIRE)));
        });
        assertEquals(200, accord("fatou", demander("awa", "A003")));
    }

    @ParameterizedTest
    @ValueSource(strings = {"skip", "block"})
    void uneEtapeDontLeBeneficiaireEstLeSeulApprobateurAttend(String onNoApprover) {
        demarrer(c -> {
            c.put("onNoApprover", onNoApprover);
            c.put("steps", List.of(etape(IBRAHIMA), etape(GESTIONNAIRE)));
        });
        String id = demander("awa", "A003");
        assertEquals(200, accord("ibrahima", id));
        assertEquals("pending", lire(id, "awa", "_approval.steps.1.status"));
        assertEquals("SOUMISE", lire(id, "awa", "statut"));
        assertEquals(List.of(), attendus(id));
        assertEquals(false, lire(id, "fatou", "_approval.canDecide"));
        assertFalse(aUneTache("fatou", id));
        assertEquals(403, accord("fatou", id));

        // Témoin : pour quelqu'un d'autre, la même personne approuve.
        String temoin = demander("awa", "A005");
        assertEquals(200, accord("ibrahima", temoin));
        assertTrue(aUneTache("fatou", temoin));
        assertEquals(200, accord("fatou", temoin));
        assertEquals("VALIDEE", lire(temoin, "awa", "statut"));
    }

    @Test
    void skipPasseToujoursLEtapeDontLAuteurEstLeSeulApprobateur() {
        demarrer(c -> c.put("steps", List.of(etape(GESTIONNAIRE))));
        assertEquals("VALIDEE", lire(demander("fatou", "A005"), "awa", "statut"));
        // Auteur et bénéficiaire à la fois : l'option l'emporte, l'étape attend.
        assertEquals("SOUMISE", lire(demander("fatou", "A003"), "awa", "statut"));
    }

    @Test
    void uneDesignationParPersonneEstEcarteeAussi() {
        demarrer(c -> c.put("steps", List.of(etape(Map.of("user", "A003")))));
        String id = demander("awa", "A003");
        assertEquals(List.of(), attendus(id));
        assertEquals(403, accord("fatou", id));
    }

    @Test
    void devenueBeneficiairePendantLAttenteLaPersonneNeDecidePlus() {
        Map<String, Object> document = pourUnTiers(c -> c.put("steps", List.of(etape(GESTIONNAIRE))));
        objet(document, "workflows", 0).put("editableStates", List.of("BROUILLON", "SOUMISE"));
        demarrer(document);
        String id = demander("awa", "A005");
        assertEquals(List.of("A003"), attendus(id));
        ok(socle.appeler("PATCH", R + "/" + id, "awa", Map.of("demandeur", agent("A003"))));
        assertEquals(false, lire(id, "fatou", "_approval.canDecide"));
        assertFalse(aUneTache("fatou", id));
        assertEquals(403, accord("fatou", id));
        ok(socle.appeler("PATCH", R + "/" + id, "awa", Map.of("demandeur", agent("A005"))));
        assertEquals(200, accord("fatou", id));
    }

    @Test
    void lAutoApprobationNeRetablitPasLeBeneficiaire() {
        demarrer(c -> {
            c.put("allowSelfApproval", true);
            c.put("steps", List.of(etape(GESTIONNAIRE)));
        });
        assertEquals(403, accord("fatou", demander("fatou", "A003")));
        assertEquals(200, accord("fatou", demander("fatou", "A005")));
    }

    @Test
    void enParalleleUnAccordSuffitMaisPasCeluiDuBeneficiaire() {
        demarrer(c -> {
            c.put("mode", "parallel");
            c.put("quorum", "any");
            c.put("steps", List.of(etape(GESTIONNAIRE), etape(IBRAHIMA)));
        });
        String id = demander("awa", "A003");
        assertEquals(403, accord("fatou", id));
        assertEquals(200, accord("ibrahima", id));
        assertEquals("VALIDEE", lire(id, "awa", "statut"));
    }

    @Test
    void lEscaladeNAjoutePasLaPersonneEcartee() {
        demarrer(c -> {
            Map<String, Object> etape = etape(IBRAHIMA);
            etape.putAll(Map.of("timeout", "P2D", "onTimeout", "escalate", "escalateTo", GESTIONNAIRE));
            c.put("steps", List.of(etape));
        });
        String pourFatou = demander("awa", "A003");
        String pourMariama = demander("awa", "A005");
        ok(socle.appeler("POST", "/api/essai/horloge", null, Map.of("avancer", "P3D")));
        assertEquals(List.of("A004"), attendus(pourFatou));
        assertEquals(List.of("A003", "A004"), attendus(pourMariama).stream().sorted().toList());
    }

    /**
     * Reprise de données : l'auteur déclaré est écarté à l'escalade comme à l'ouverture (docs/conception-reprise.md,
     * « Écart de l'auteur »), et la prévision des circuits applique excludeApprovers.
     */
    @Test
    void uneRepriseEcarteLAuteurDeclareALEscaladeEtAppliqueLExclusion() {
        Map<String, Object> document = lire("epreuve-reprise");
        Map<String, Object> circuit = objet(document, "workflows", 0, "approvals", "chef");
        Map<String, Object> etape = etape(Map.of("user", "A002"));
        etape.putAll(Map.of("timeout", "P2D", "onTimeout", "escalate", "escalateTo", IBRAHIMA));
        circuit.put("steps", List.of(etape));
        socle = SocleDeTest.de("epreuve-reprise", charger(document), new Ilots(List.of()));
        String deLAuteur = reprendre("R-010", "A004");
        String dUnAutre = reprendre("R-011", "A001");
        ok(socle.appeler("POST", "/api/essai/horloge", null, Map.of("avancer", "P3D")));
        assertEquals(List.of("A002"), attendus("fournitures:Demande", deLAuteur));
        assertEquals(List.of("A002", "A004"), attendus("fournitures:Demande", dUnAutre).stream().sorted().toList());
        socle.close();

        circuit.put("allowSelfApproval", true);
        circuit.put("excludeApprovers", List.of("demandeur"));
        circuit.put("onNoApprover", "skip");
        capacite(document);
        socle = SocleDeTest.de("epreuve-reprise", charger(document), new Ilots(List.of()));
        assertEquals("circuit-sans-approbateur", valeur(controler("R-012", "A002"), "items.0.errors.0.code"));
        assertEquals(0, valeur(controler("R-013", "A001"), "counts.rejected"));
    }

    /** Envoi multipart du lot, tel que le reçoit le routeur. */
    private static Map<String, Object> fichier(String numero, String matricule) {
        String texte = "N° registre;Référence;Objet;Date de la demande;Date du besoin;Demandeur (matricule);Catégorie;Montant estimé;Urgent;Statut;Motif du refus\r\n"
                + numero + ";;Bureau;03/06/2026;20/06/2026;" + matricule + ";BUREAU;;Non;En attente;\r\n";
        ControleurApi.Depot depot = new ControleurApi.Depot();
        depot.put("name", "demandes.csv");
        depot.put("content", Base64.getEncoder().encodeToString(texte.getBytes(StandardCharsets.UTF_8)));
        return depot;
    }

    private Reponse controler(String numero, String matricule) {
        return ok(socle.appeler("POST", "/api/imports/fournitures/demandes/check", "mariama", fichier(numero, matricule)));
    }

    private String reprendre(String numero, String matricule) {
        Reponse lot = controler(numero, matricule);
        assertEquals(0, valeur(lot, "counts.rejected"), () -> Json.ecrire(lot.corps()));
        Map<String, Object> corps = fichier(numero, matricule);
        corps.put("plan", valeur(lot, "plan.sha256"));
        ok(socle.appeler("POST", "/api/imports/fournitures/demandes/runs/" + valeur(lot, "id") + "/apply", "mariama", corps));
        return socle.lireEnBase("SELECT id::text FROM %s.fournitures_demande WHERE numero_ancien = ?", String.class, numero).get(0);
    }
}
