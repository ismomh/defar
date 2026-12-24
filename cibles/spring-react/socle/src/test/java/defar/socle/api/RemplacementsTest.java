package defar.socle.api;

import static defar.socle.api.SocleDeTest.items;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.ErreurModele;
import defar.socle.modele.Modele;

/**
 * Remplacement d'un approbateur absent ({@code delegation}, capacité {@code delegation/1} ;
 * docs/conception-remplacements.md) sur PostgreSQL : gestion-salles où une réservation se fait pour un tiers. Mêmes
 * attendus que le moteur de référence ({@code tests/remplacements.test.js}). Awa (A001) soumet ; Ibrahima (A004) décide
 * pour la direction, puis Fatou (A003), seule à porter le rôle gestionnaire. L'horloge est au 4 janvier 2027.
 */
class RemplacementsTest {

    private static final String R = "/api/data/reservations/Reservation";
    private static final String DEMANDEUR = "reservations:demandeur";
    private static final Map<String, Object> GESTIONNAIRE = Map.of("role", "reservations:gestionnaire");
    private static final Map<String, Object> IBRAHIMA = Map.of("user", "A004");
    private static final Map<String, String> LOGIN = Map.of("awa", "A001", "moussa", "A002", "fatou", "A003", "ibrahima", "A004", "mariama", "A005");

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

    private static Modele charger(Map<String, Object> document) {
        return ChargeurModele.charger(new ByteArrayInputStream(Json.ecrire(document).getBytes(StandardCharsets.UTF_8)));
    }

    private static Map<String, Object> etape(String libelle, Map<String, Object> approbateur) {
        return new LinkedHashMap<>(Map.of("label", libelle, "approver", approbateur));
    }

    private static Map<String, Object> circuit(Map<String, Object> document) {
        return objet(document, "workflows", 0, "approvals", "circuit-validation");
    }

    private static Consumer<Map<String, Object>> etapes(Object... etapes) {
        return d -> circuit(d).put("steps", new ArrayList<>(Arrays.asList(etapes)));
    }

    private static Map<String, Object> avis(String id, String sujet, String corps) {
        return new LinkedHashMap<>(Map.of("id", id, "builtin", true, "label", id, "channels", List.of("inApp", "email"), "subject", sujet, "body", corps));
    }

    /** Direction puis gestion ; tout utilisateur peut remplacer ; la demande se fait pour un tiers. */
    @SafeVarargs
    private static Map<String, Object> document(Consumer<Map<String, Object>>... retouches) {
        Map<String, Object> document;
        try (InputStream flux = RemplacementsTest.class.getResourceAsStream("/defar/gestion-salles/modele.json")) {
            document = objet(SocleDeTest.modifiable(Json.lire(new String(flux.readAllBytes(), StandardCharsets.UTF_8))));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        objet(document, "entities", "reservations:Reservation", "members", "demandeur").put("readOnly", false);
        Map<String, Object> c = circuit(document);
        c.put("delegation", new LinkedHashMap<>());
        c.put("steps", new ArrayList<>(List.of(etape("Direction", IBRAHIMA), etape("Gestion", GESTIONNAIRE))));
        Map<String, Object> avis = objet(document, "notifications");
        avis.put("replacement-started", avis("replacement-started", "Vous remplacez {{_absent}}", "Du {{_from}} au {{_to}} : {{_pending}}."));
        avis.put("replacement-changed", avis("replacement-changed", "{{_absent}} par {{_replacement}}", "{{_change}} par {{_by}}."));
        document.put("format", "defar-modele/2");
        List<Object> capacites = new ArrayList<>(document.get("capabilities") instanceof List<?> l ? l : List.of());
        capacites.addAll(List.of("delegation/1", "excludedApprovers/1"));
        document.put("capabilities", capacites);
        document.putIfAbsent("timers", List.of());
        document.putIfAbsent("services", Map.of());
        for (Consumer<Map<String, Object>> retouche : retouches) {
            retouche.accept(document);
        }
        return document;
    }

    /** Le rôle demandeur voit tout : les cas où la lecture ne compte pas. */
    private static void toutVoir(Map<String, Object> document) {
        objet(document, "moduleRoles", DEMANDEUR, "entities", "reservations:Reservation").remove("filter");
    }

    /** Moussa gère les remplacements du module, par un rôle de module ajouté à ceux du demandeur. */
    private static void gestion(Map<String, Object> document) {
        Map<String, Object> role = new LinkedHashMap<>(Map.of("module", "reservations", "name", "gestion-absences", "label", "Gestion des absences",
                "features", List.of(), "entities", Map.of(), "replacements", "write"));
        objet(document, "moduleRoles").put("reservations:gestion-absences", role);
        objet(document, "roles").put("absences", new LinkedHashMap<>(Map.of("label", "Gestion des absences", "includes", List.of("reservations:gestion-absences"))));
    }

    @SafeVarargs
    private void demarrer(Consumer<Map<String, Object>>... retouches) {
        socle = SocleDeTest.de("gestion-salles", charger(document(retouches)), new Ilots(List.of()), essai -> {
            Object personas = essai.get("personas");
            Map<String, Object> moussa = objet(personas instanceof Map<?, ?> m ? m.get("moussa") : personas);
            List<Object> roles = new ArrayList<>((List<?>) moussa.get("roles"));
            roles.add("absences");
            moussa.put("roles", roles);
        });
    }

    private Reponse ok(Reponse reponse) {
        assertTrue(reponse.statut() < 400, () -> reponse.statut() + " " + Json.ecrire(reponse.corps()));
        return reponse;
    }

    private String demander(String auteur, String beneficiaire) {
        jour++;
        Map<String, Object> corps = new LinkedHashMap<>(Map.of("objet", "Réunion fictive", "salle", socle.id("reservations:Salle", "Baobab"),
                "debut", "2027-01-" + jour + "T09:00", "fin", "2027-01-" + jour + "T10:00", "participants", 5,
                "demandeur", socle.id("rh-socle:Agent", LOGIN.get(beneficiaire))));
        String id = (String) valeur(ok(socle.appeler("POST", R, auteur, corps)), "id");
        ok(socle.appeler("POST", R + "/" + id + "/transitions/soumettre", auteur, null));
        return id;
    }

    private String demander() {
        return demander("awa", "awa");
    }

    private int accord(String persona, String id) {
        return socle.appeler("POST", R + "/" + id + "/transitions/valider", persona, null).statut();
    }

    private int refus(String persona, String id) {
        return socle.appeler("POST", R + "/" + id + "/transitions/rejeter", persona, Map.of("values", Map.of("commentaire", "Salle en travaux"))).statut();
    }

    private int lit(String persona, String id) {
        return socle.lire(R + "/" + id, persona).statut();
    }

    private boolean liste(String persona, String id) {
        return items(ok(socle.lire(R, persona, Map.of("size", "200")))).stream().anyMatch(x -> id.equals(((Map<?, ?>) x).get("id")));
    }

    private Object lire(String id, String persona, String chemin) {
        return valeur(ok(socle.lire(R + "/" + id, persona)), chemin);
    }

    /** Titres auxquels la demande attend cette personne : login remplacé, ou « soi ». */
    private List<String> attendu(String persona, String id) {
        List<String> titres = items(ok(socle.lire("/api/tasks", persona, Map.of("size", "200")))).stream()
                .filter(t -> id.equals(objet(t, "record").get("id")))
                .map(t -> objet(t).get("onBehalfOf") == null ? "soi" : (String) objet(t, "onBehalfOf").get("login")).toList();
        return titres;
    }

    private Map<String, Object> corps(String par, Object... plus) {
        Map<String, Object> corps = new LinkedHashMap<>(Map.of("replacement", LOGIN.get(par), "from", "2027-01-04", "to", "2027-01-31"));
        for (int i = 0; i < plus.length; i += 2) {
            corps.put((String) plus[i], plus[i + 1]);
        }
        return corps;
    }

    private Reponse declarer(String persona, Map<String, Object> corps) {
        return socle.appeler("POST", "/api/replacements", persona, corps);
    }

    private String remplacer(String absent, String par, Object... plus) {
        return (String) valeur(ok(declarer(absent, corps(par, plus))), "id");
    }

    private Reponse arreter(String persona, String id) {
        return socle.appeler("POST", "/api/replacements/" + id + "/stop", persona, null);
    }

    private void avancer(String duree) {
        ok(socle.appeler("POST", "/api/essai/horloge", null, Map.of("avancer", duree)));
    }

    /** Actes de l'historique : sorte, issue ou transition, auteur, personne remplacée. */
    private List<String> actes(String id) {
        return items(ok(socle.lire(R + "/" + id + "/_history", "awa"))).stream().map(x -> objet(x))
                .filter(x -> List.of("step", "transition").contains(x.get("kind")) && !"soumettre".equals(x.get("transition")))
                .map(x -> x.get("kind") + " " + (x.get("outcome") != null ? x.get("outcome") : x.get("transition")) + " " + objet(x, "by").get("login") + " "
                        + (x.get("onBehalfOf") == null ? "-" : objet(x, "onBehalfOf").get("login"))).toList();
    }

    private List<Map<String, Object>> avis(String persona, String modele) {
        return socle.moteur.processus().journal("notifications").stream()
                .filter(n -> LOGIN.get(persona).equals(n.get("to")) && modele.equals(n.get("template"))).toList();
    }

    private static List<String> codes(Reponse reponse) {
        assertEquals(422, reponse.statut(), () -> Json.ecrire(reponse.corps()));
        return ((List<?>) valeur(reponse, "errors")).stream().map(e -> objet(e)).map(e -> e.get("path") + " " + e.get("code")).toList();
    }

    // ---------------------------------------------------------------- décider à la place d'une personne absente

    @Test
    void leSocleRefuseUnModeleQuiAdmetUnRemplacantSansDeclarerLaCapacite() {
        String message = assertThrows(ErreurModele.class, () -> charger(document(RemplacementsTest::gestion, d -> d.put("capabilities", List.of())))).getMessage();
        assertTrue(message.contains("remplacement d'un approbateur (delegation) sans la capacité delegation/1 : circuit "), message);
        assertTrue(message.contains("remplacements du rôle reservations:gestion-absences"), message);
    }

    @Test
    void unRemplacementVautPourLesDemandesDejaEnAttenteEtLaPersonneAbsenteGardeLesSiennes() {
        demarrer();
        String id = demander();
        assertEquals(404, lit("mariama", id));
        assertEquals(404, accord("mariama", id));
        assertFalse(liste("mariama", id));
        remplacer("ibrahima", "mariama");
        assertEquals(List.of("A004"), attendu("mariama", id));
        // Le jeu d'essai a déjà une demande qui attend Ibrahima.
        assertEquals(2, valeur(socle.lire("/api/tasks/count", "mariama"), "count"));
        assertEquals(List.of("soi"), attendu("ibrahima", id));
        assertTrue(liste("mariama", id));
        assertEquals(true, lire(id, "mariama", "_approval.canDecide"));
        assertEquals("A005", lire(id, "awa", "_approval.steps.0.approvers.0.replacedBy.0.login"));
        assertEquals(200, accord("mariama", id));
        assertEquals("A005", lire(id, "awa", "_approval.steps.0.by.login"));
        assertEquals("A004", lire(id, "awa", "_approval.steps.0.onBehalfOf.login"));
        assertEquals(List.of("step approved A005 A004"), actes(id));
        assertEquals(List.of(), attendu("ibrahima", id));
    }

    @Test
    void apresLaFinLeRemplacantNeLitQueCeQuIlADecide() {
        demarrer();
        String decidee = demander();
        String autre = demander();
        remplacer("ibrahima", "mariama", "to", "2027-01-05");
        assertEquals(200, accord("mariama", decidee));
        assertEquals(List.of(200, 200), List.of(lit("mariama", decidee), lit("mariama", autre)));
        avancer("P2D");
        assertEquals(List.of(200, 404), List.of(lit("mariama", decidee), lit("mariama", autre)));
        assertEquals(List.of(true, false), List.of(liste("mariama", decidee), liste("mariama", autre)));
        assertEquals(404, accord("mariama", autre));
        assertEquals(200, accord("ibrahima", autre));
    }

    @Test
    void leDernierAccordEtLeRefusEnRemplacementPortentLesDeuxNoms() {
        demarrer(etapes(etape("Accord", IBRAHIMA)));
        remplacer("ibrahima", "mariama");
        String accordee = demander();
        assertEquals(200, accord("mariama", accordee));
        assertEquals("VALIDEE", lire(accordee, "awa", "statut"));
        assertEquals(List.of("step approved A005 A004", "transition valider A005 A004"), actes(accordee));
        String refusee = demander();
        assertEquals(200, refus("mariama", refusee));
        assertEquals(List.of("transition rejeter A005 A004", "step rejected A005 A004"), actes(refusee));
    }

    @Test
    void leFiltreDesDecisionsAttenduesSuitLaMemeRegle() {
        demarrer(RemplacementsTest::toutVoir);
        String id = demander();
        remplacer("ibrahima", "mariama");
        Map<String, String> filtre = Map.of("filter", "{\"rule\":\"business-lifecycle:awaitingDecision\"}");
        assertTrue(Json.ecrire(ok(socle.lire(R, "mariama", filtre)).corps()).contains(id));
        assertTrue(enAttenteDe("A005").contains(id));
        assertEquals(200, accord("mariama", id));
        assertFalse(Json.ecrire(ok(socle.lire(R, "mariama", filtre)).corps()).contains(id));
        assertFalse(enAttenteDe("A005").contains(id));
    }

    private List<?> enAttenteDe(String login) {
        Object filtre = socle.moteur.transaction(() -> socle.moteur.processus().filtreIntegre("business-lifecycle:rules.awaitingDecision", socle.moteur.session(login)));
        return (List<?>) ((List<?>) ((Map<?, ?>) filtre).get("in")).get(1);
    }

    // ---------------------------------------------------------------- séparation des tâches

    @Test
    void lAuteurEtUnePersonneEcarteeNeDecidentPasEnRemplacement() {
        demarrer(RemplacementsTest::toutVoir, d -> circuit(d).put("excludeApprovers", List.of("demandeur")));
        remplacer("ibrahima", "awa");
        remplacer("ibrahima", "mariama");
        String deLAuteur = demander("awa", "moussa");
        assertEquals(403, accord("awa", deLAuteur));
        assertEquals(List.of(), attendu("awa", deLAuteur));
        assertEquals(List.of("A005"), ((List<?>) lire(deLAuteur, "awa", "_approval.steps.0.approvers.0.replacedBy")).stream().map(x -> objet(x).get("login")).toList());
        assertEquals(403, accord("mariama", demander("awa", "mariama")));
        assertEquals(200, accord("mariama", deLAuteur));
    }

    @Test
    void uneSeuleDecisionParTourPourQuiRemplace() {
        demarrer(RemplacementsTest::toutVoir);
        remplacer("ibrahima", "fatou");
        String id = demander();
        assertEquals(200, accord("fatou", id));
        assertEquals(403, accord("fatou", id));
        assertEquals(false, lire(id, "fatou", "_approval.canDecide"));
        assertEquals("Vous avez déjà décidé une étape de cette demande en remplacement", lire(id, "fatou", "_allowed.unavailable.valider.message"));
        assertEquals(List.of(), attendu("fatou", id));
        remplacer("fatou", "mariama");
        assertEquals(200, accord("mariama", id));
        assertEquals("VALIDEE", lire(id, "awa", "statut"));
    }

    @Test
    void quiADecideEnSonNomNeDecidePlusEnRemplacement() {
        demarrer(RemplacementsTest::toutVoir, etapes(etape("Gestion", GESTIONNAIRE), etape("Direction", IBRAHIMA)));
        remplacer("ibrahima", "fatou");
        String id = demander();
        assertEquals(200, accord("fatou", id));
        assertEquals(403, accord("fatou", id));
        assertTrue(((String) lire(id, "fatou", "_allowed.unavailable.valider.message")).startsWith("Vous avez déjà décidé une étape de cette demande : "));
        assertEquals(200, accord("ibrahima", id));
    }

    @Test
    void enParalleleUnAccordEnRemplacementNeVautQuePourUneEtapeEtLeNomPropreLEmporte() {
        demarrer(RemplacementsTest::toutVoir, d -> circuit(d).put("mode", "parallel"));
        remplacer("ibrahima", "mariama");
        remplacer("fatou", "mariama");
        String id = demander();
        assertEquals(200, accord("mariama", id));
        assertEquals("approved", lire(id, "awa", "_approval.steps.0.status"));
        assertEquals("pending", lire(id, "awa", "_approval.steps.1.status"));
        assertEquals(403, accord("mariama", id));
        remplacer("ibrahima", "fatou");
        String autre = demander();
        assertEquals(200, accord("fatou", autre));
        assertEquals("pending", lire(autre, "awa", "_approval.steps.0.status"));
        assertEquals("approved", lire(autre, "awa", "_approval.steps.1.status"));
        assertNull(objet(lire(autre, "awa", "_approval.steps.1")).get("onBehalfOf"));
    }

    @Test
    void pasDeChaineNiDeRemplacantSansLeRoleExige() {
        demarrer(RemplacementsTest::toutVoir, d -> circuit(d).put("delegation", new LinkedHashMap<>(GESTIONNAIRE)));
        assertEquals(List.of("replacement noEffect"), codes(declarer("ibrahima", corps("mariama"))));
        remplacer("ibrahima", "fatou");
        assertEquals(List.of("A004"), attendu("fatou", demander()));
        socle.close();

        demarrer(RemplacementsTest::toutVoir);
        remplacer("ibrahima", "moussa");
        remplacer("moussa", "mariama");
        String id = demander();
        assertEquals(List.of(), attendu("mariama", id));
        assertEquals(403, accord("mariama", id));
        assertEquals(true, valeur(socle.lire("/api/replacements", "ibrahima"), "items.0.replacementAbsent"));
    }

    @Test
    void laPersonneAbsenteAPerduSonRoleSonRemplacantAussi() {
        demarrer(RemplacementsTest::toutVoir, etapes(etape("Gestion", GESTIONNAIRE)));
        remplacer("fatou", "mariama");
        String id = demander();
        assertEquals(List.of("A003"), attendu("mariama", id));
        socle.moteur.inscrire("fatou", "A003", "Fatou", List.of());
        assertEquals(List.of(), attendu("mariama", id));
        assertEquals(403, accord("mariama", id));
    }

    // ---------------------------------------------------------------- déclarer et arrêter

    @Test
    void laPeriodeEtLeRemplacantSontControles() {
        demarrer();
        assertEquals(List.of("replacement required", "from required", "to format"), codes(declarer("awa", Map.of("to", "31/01/2027"))));
        assertEquals(List.of("from notInPast"), codes(declarer("awa", corps("mariama", "from", "2027-01-03"))));
        assertEquals(List.of("to after"), codes(declarer("awa", corps("mariama", "from", "2027-02-01"))));
        assertEquals(List.of("to max"), codes(declarer("awa", corps("mariama", "to", "2028-01-06"))));
        ok(declarer("awa", corps("fatou", "to", "2028-01-05")));
        assertEquals(List.of("replacement self"), codes(declarer("awa", corps("awa"))));
        assertEquals(List.of("replacement reference"), codes(declarer("awa", corps("awa", "replacement", "inconnue"))));
        assertEquals(List.of("modules reference"), codes(declarer("awa", corps("mariama", "modules", List.of("rh-socle")))));
        remplacer("awa", "mariama");
        assertEquals(List.of("replacement unique"), codes(declarer("awa", corps("mariama", "from", "2027-01-31", "to", "2027-02-10"))));
        remplacer("awa", "mariama", "from", "2027-02-01", "to", "2027-02-10", "modules", List.of("reservations"));
        assertEquals(400, declarer("awa", corps("mariama", "motif", "congé")).statut());
        assertEquals(403, declarer("awa", corps("mariama", "absent", "A004")).statut());
    }

    @Test
    void lesBornesSontInclusesDansLeFuseauDeLApplication() {
        demarrer(RemplacementsTest::toutVoir);
        String id = demander();
        remplacer("ibrahima", "mariama", "from", "2027-01-05", "to", "2027-01-05");
        assertEquals("upcoming", valeur(socle.lire("/api/replacements", "mariama"), "items.0.status"));
        assertEquals(List.of(), attendu("mariama", id));
        assertEquals(0, avis("mariama", "replacement-started").size());
        avancer("P1D");
        assertEquals("active", valeur(socle.lire("/api/replacements", "mariama"), "items.0.status"));
        assertEquals(List.of("A004"), attendu("mariama", id));
        assertEquals(1, avis("mariama", "replacement-started").size());
        assertTrue(((String) avis("mariama", "replacement-started").get(0).get("body")).endsWith(": 2."), "celle du jeu d'essai comprise");
        avancer("P1D");
        assertEquals("ended", valeur(socle.lire("/api/replacements", "mariama"), "items.0.status"));
        assertEquals(List.of(), attendu("mariama", id));
        assertEquals(1, avis("mariama", "replacement-started").size());
    }

    @Test
    void chacunLitLesSiensEtLArretEstImmediat() {
        demarrer(RemplacementsTest::toutVoir);
        String id = demander();
        String x = remplacer("ibrahima", "mariama");
        assertEquals(List.of(1, 1, 0), List.of("ibrahima", "mariama", "fatou").stream().map(p -> valeur(socle.lire("/api/replacements", p), "total")).toList());
        assertEquals(404, arreter("fatou", x).statut());
        assertEquals(404, arreter("fatou", "inconnu").statut());
        Reponse arrete = ok(arreter("mariama", x));
        assertEquals("stopped", valeur(arrete, "status"));
        assertEquals("A005", valeur(arrete, "stoppedBy.login"));
        assertEquals(409, arreter("ibrahima", x).statut());
        assertEquals(403, accord("mariama", id));
        assertEquals(List.of(1, 0), List.of(avis("ibrahima", "replacement-changed").size(), avis("mariama", "replacement-changed").size()));
    }

    @Test
    void unGestionnaireNommePourUneAutrePersonneJamaisLuiMeme() {
        demarrer(RemplacementsTest::toutVoir, RemplacementsTest::gestion);
        assertEquals(List.of("replacement self"), codes(declarer("moussa", corps("moussa", "absent", "A004"))));
        Reponse x = ok(declarer("moussa", corps("mariama", "absent", "A004")));
        assertEquals(List.of("reservations"), valeur(x, "modules"));
        assertEquals("A002", valeur(x, "createdBy.login"));
        assertEquals(1, avis("ibrahima", "replacement-changed").size());
        assertEquals(0, avis("mariama", "replacement-changed").size());
        assertEquals(1, avis("mariama", "replacement-started").size());
        remplacer("fatou", "mariama");
        assertEquals(2, valeur(socle.lire("/api/replacements", "moussa", Map.of("scope", "managed")), "total"));
        assertEquals(403, socle.lire("/api/replacements", "awa", Map.of("scope", "managed")).statut());
        assertEquals(400, socle.lire("/api/replacements", "moussa", Map.of("scope", "tous")).statut());
        assertEquals(List.of("reservations"), valeur(ok(socle.lire("/api/meta/app", "moussa")), "replacements.managed"));
        assertEquals(200, arreter("moussa", (String) valeur(x, "id")).statut());
    }

    @Test
    void chercherUnePersonne() {
        demarrer(RemplacementsTest::gestion);
        assertEquals(List.of(), items(ok(socle.lire("/api/replacements/candidates", "awa", Map.of("q", "a")))));
        String nom = (String) valeur(ok(socle.lire("/api/replacements/candidates", "awa", Map.of("q", "a005"))), "items.0.label");
        assertEquals(socle.moteur.nomDe("A005"), nom);
        assertEquals(1, items(ok(socle.lire("/api/replacements/candidates", "awa", Map.of("q", nom.toUpperCase(java.util.Locale.ROOT))))).size());
        assertEquals(List.of(), items(ok(socle.lire("/api/replacements/candidates", "awa", Map.of("q", "A001")))));
        assertEquals(403, socle.lire("/api/replacements/candidates", "awa", Map.of("q", "A005", "role", "absent")).statut());
        assertEquals(1, items(ok(socle.lire("/api/replacements/candidates", "moussa", Map.of("q", "A002", "role", "absent")))).size());
    }

    @Test
    void lesRoutesEtLesMetadonneesNeSontServiesQuAvecLOption() {
        demarrer();
        assertTrue(objet(valeur(ok(socle.lire("/api/openapi.json", "awa")), "paths")).containsKey("/api/replacements/{id}/stop"));
        socle.close();
        demarrer(d -> {
            circuit(d).remove("delegation");
            d.put("capabilities", List.of("changes/1", "excludedApprovers/1"));
        });
        assertEquals(404, socle.lire("/api/replacements", "awa").statut());
        assertFalse(objet(ok(socle.lire("/api/meta/app", "awa")).corps()).containsKey("replacements"));
        assertFalse(objet(valeur(ok(socle.lire("/api/openapi.json", "awa")), "paths")).containsKey("/api/replacements"));
    }

    // ---------------------------------------------------------------- notifications

    @Test
    void leRemplacantRecoitLaDemandeUneFoisAvecLeNomRemplace() {
        Map<String, Object> direction = etape("Direction", IBRAHIMA);
        direction.putAll(Map.of("timeout", "P2D", "onTimeout", "remind"));
        demarrer(etapes(direction));
        remplacer("ibrahima", "mariama");
        demander();
        assertEquals(1, avis("ibrahima", "approval-requested").size());
        assertEquals(1, avis("mariama", "approval-requested").size());
        String phrase = "En remplacement de " + socle.moteur.nomDe("A004") + ".";
        assertTrue(((String) avis("mariama", "approval-requested").get(0).get("body")).endsWith(phrase));
        assertFalse(((String) avis("ibrahima", "approval-requested").get(0).get("body")).contains("En remplacement"));
        avancer("P2D");
        assertEquals(avis("ibrahima", "approval-reminder").size(), avis("mariama", "approval-reminder").size());
        assertFalse(avis("mariama", "approval-reminder").isEmpty());
    }

    // ---------------------------------------------------------------- mise à jour de l'application

    /** Une demande ouverte par une version dont le circuit admettait un remplaçant finit ainsi ; les nouvelles, non. */
    @Test
    void unCircuitGardeDUneVersionPrecedenteAdmetEncoreUnRemplacant() throws Exception {
        demarrer(RemplacementsTest::toutVoir, d -> {
            Map<String, Object> workflow = objet(d, "workflows", 0);
            Map<String, Map<String, Object>> transitions = new LinkedHashMap<>();
            ((List<?>) workflow.get("transitions")).forEach(t -> transitions.put((String) objet(t).get("id"), objet(t)));
            Object garde = Json.lire(Json.ecrire(Map.of("version", "0.0.9", "workflow", workflow.get("id"), "transition", transitions.get("valider"),
                    "reject", transitions.get("rejeter"), "approval", circuit(d))));
            d.put("formerCircuits", new ArrayList<>(List.of(garde)));
            d.put("capabilities", List.of("changes/1", "delegation/1", "excludedApprovers/1", "formerCircuits/1"));
            circuit(d).remove("delegation");
        });
        String ancienne = demander();
        String nouvelle = demander();
        String adresse = BaseDeTest.adresseOuIgnorer();
        try (Connection base = new DriverManagerDataSource(adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + socle.schema()).getConnection();
                PreparedStatement ouverture = base.prepareStatement("UPDATE defar_approbation SET definition = '0.0.9' WHERE enregistrement = ?::uuid")) {
            ouverture.setString(1, ancienne);
            assertEquals(1, ouverture.executeUpdate());
        }
        remplacer("ibrahima", "mariama");
        assertEquals(List.of("A004"), attendu("mariama", ancienne));
        assertEquals(List.of(), attendu("mariama", nouvelle));
        assertEquals(403, accord("mariama", nouvelle));
        assertEquals(200, accord("mariama", ancienne));
        assertEquals(List.of("step approved A005 A004"), actes(ancienne));
    }

    // ---------------------------------------------------------------- gestes simultanés

    /** L'arrêt écrit pendant que la décision attend l'empêche : la décision relit le remplacement une fois le verrou levé. */
    @Test
    void unArretEnCoursEmpecheLaDecisionQuiLAttend() throws Exception {
        demarrer(RemplacementsTest::toutVoir);
        String id = demander();
        String x = remplacer("ibrahima", "mariama");
        String adresse = BaseDeTest.adresseOuIgnorer();
        try (Connection autre = new DriverManagerDataSource(adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + socle.schema()).getConnection()) {
            autre.setAutoCommit(false);
            try (PreparedStatement arret = autre.prepareStatement("UPDATE defar_remplacement SET arrete_par = 'A004', arrete_le = now() WHERE id = ?::uuid")) {
                arret.setString(1, x);
                assertEquals(1, arret.executeUpdate());
            }
            CompletableFuture<Integer> decision = CompletableFuture.supplyAsync(() -> accord("mariama", id));
            assertThrows(java.util.concurrent.TimeoutException.class, () -> decision.get(700, TimeUnit.MILLISECONDS));
            autre.commit();
            assertEquals(403, decision.get(20, TimeUnit.SECONDS));
        }
        assertEquals(List.of(), actes(id));
    }

    /** Deux accords simultanés de la même personne, à deux titres : un seul passe (D9). */
    @Test
    void deuxAccordsSimultanesDUnRemplacantNEnFontQuUn() throws Exception {
        demarrer(RemplacementsTest::toutVoir);
        remplacer("ibrahima", "fatou");
        for (int n = 0; n < 5; n++) {
            String id = demander();
            CompletableFuture<Integer> a = CompletableFuture.supplyAsync(() -> accord("fatou", id));
            CompletableFuture<Integer> b = CompletableFuture.supplyAsync(() -> accord("fatou", id));
            assertEquals(List.of(200, 403), List.of(a.get(20, TimeUnit.SECONDS), b.get(20, TimeUnit.SECONDS)).stream().sorted().toList());
            assertEquals(List.of("step approved A003 A004"), actes(id));
        }
    }
}
