package defar.socle.api;

import static defar.socle.api.SocleDeTest.items;
import static defar.socle.api.SocleDeTest.refus;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.Modele;

/**
 * Écarts entre le moteur de référence et le contrat d'API, tranchés (docs/execution.md) : document
 * OpenAPI, ordre des contrôles en écriture, erreurs d'une composition, droit sur l'entité avant
 * l'existence, forme des tâches, precision, refus 409 qui ne nomme pas l'état. Mêmes attendus que
 * {@code tests/execution-ecarts.test.js}.
 */
class EcartsDuContratTest {

    private static final String R = "/api/data/reservations/Reservation";
    private static final String A = "/api/data/rh-socle/Agent";
    private static final String D = "/api/data/achats/DemandeAchat";
    private static final String INCONNU = "00000000-0000-4000-8000-00000000ffff";

    private static SocleDeTest salles;
    private static SocleDeTest achats;

    @BeforeAll
    static void demarrer() {
        salles = SocleDeTest.gestionSalles(new Ilots(List.of(new ProcessusTest.Responsable())));
        achats = SocleDeTest.suiviAchats(new Ilots(List.of()));
    }

    @AfterAll
    static void arreter() {
        if (salles != null) {
            salles.close();
        }
        if (achats != null) {
            achats.close();
        }
    }

    @BeforeEach
    void reinitialiser() {
        assertEquals(200, salles.appeler("POST", "/api/essai/reinitialiser", null, null).statut());
        assertEquals(200, achats.appeler("POST", "/api/essai/reinitialiser", null, null).statut());
    }

    private static Map<String, Object> reservation(String objet) {
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put("objet", objet);
        corps.put("salle", salles.id("reservations:Salle", "Baobab"));
        corps.put("debut", "2027-01-11T09:00");
        corps.put("fin", "2027-01-11T10:00");
        corps.put("participants", 3);
        return corps;
    }

    @SuppressWarnings("unchecked")
    private static List<List<Object>> cheminsEtCodes(Reponse reponse) {
        List<List<Object>> sortie = new ArrayList<>();
        for (Object erreur : (List<Object>) valeur(reponse, "errors")) {
            Map<String, Object> e = (Map<String, Object>) erreur;
            sortie.add(List.of(e.get("path"), e.get("code")));
        }
        return sortie;
    }

    // ---------------------------------------------------------------- document OpenAPI

    @Test
    void leDocumentOpenApiEstCeluiDuMoteurDeReferencePourChaquePersona() {
        assertEquals(401, salles.lire("/api/openapi.json", null).statut());
        for (String persona : List.of("awa", "moussa", "fatou", "ibrahima", "mariama")) {
            Object attendu;
            try (InputStream flux = getClass().getResourceAsStream("/defar/gestion-salles/openapi/" + persona + ".json")) {
                attendu = Json.lire(flux);
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
            Reponse reponse = salles.lire("/api/openapi.json", persona);
            assertEquals(200, reponse.statut());
            assertEquals(attendu, Json.lire(Json.ecrire(reponse.corps())), persona);
        }
    }

    @Test
    void leDocumentOpenApiNeDecritQueCeQueLUtilisateurPeutLire() {
        Reponse awa = salles.lire("/api/openapi.json", "awa");
        assertNull(((Map<?, ?>) valeur(awa, "paths")).get(A));
        assertNull(((Map<?, ?>) valeur(awa, "components.schemas")).get("rh-socle.Agent"));
        assertNull(((Map<?, ?>) ((Map<?, ?>) valeur(awa, "paths")).get("/api/data/reservations/Salle")).get("post"));
        Reponse fatou = salles.lire("/api/openapi.json", "fatou");
        assertNull(((Map<?, ?>) ((Map<?, ?>) ((Map<?, ?>) valeur(fatou, "components.schemas")).get("rh-socle.Agent")).get("properties")).get("email"));
        assertEquals(List.of(), valeur(fatou, "paths./api/meta/public.get.security"));
    }

    // ---------------------------------------------------------------- ordre des contrôles en écriture

    @Test
    void unAttributNonModifiableEstRefuseAvantLaValidationDeSaValeur() {
        refus(salles.appeler("POST", R, "awa", Map.of("objet", "X", "statut", 42)), 403, "attribute-not-writable", null);
        String id = (String) valeur(salles.appeler("POST", R, "awa", reservation("Réunion")), "id");
        refus(salles.appeler("PATCH", R + "/" + id, "awa", Map.of("statut", 42)), 403, "attribute-not-writable", null);
        assertEquals(400, salles.appeler("POST", R, "awa", Map.of("inconnu", 1, "statut", 42)).statut());
    }

    @Test
    void lesValeursMalFormeesSontRenduesAvecLesAutresErreurs() {
        Map<String, Object> corps = Map.of("participants", "beaucoup", "debut", "2027-01-11T09:00", "fin", "2027-01-11T08:00");
        Reponse reponse = salles.appeler("POST", R, "awa", corps);
        assertEquals(422, reponse.statut());
        List<List<Object>> erreurs = cheminsEtCodes(reponse);
        assertEquals(List.of("participants", "format"), erreurs.get(0));
        assertTrue(erreurs.contains(List.of("objet", "required")), erreurs::toString);
        assertTrue(erreurs.contains(List.of("fin", "after")), erreurs::toString);
        assertEquals(1, erreurs.stream().filter(e -> e.get(0).equals("participants")).count());
        assertEquals(valeur(reponse, "errors"), valeur(salles.appeler("POST", R + "/validate", "awa", corps), "errors"));
        String id = (String) valeur(salles.appeler("POST", R, "awa", reservation("Réunion")), "id");
        assertEquals(List.of(List.of("participants", "format"), List.of("objet", "required")),
                cheminsEtCodes(salles.appeler("PATCH", R + "/" + id, "awa", Map.of("participants", "beaucoup", "objet", ""))));
    }

    @Test
    void lesErreursDesLignesSontRenduesAvecCellesDuParent() {
        Map<String, Object> corps = Map.of(
                "categorie", achats.id("achats:CategorieAchat", "INFO"), "dateBesoin", "2027-02-01",
                "lignes", List.of(Map.of("designation", "a", "quantite", 1, "prixUnitaire", 1), Map.of("designation", "b", "quantite", -1, "prixUnitaire", "cher")));
        Reponse reponse = achats.appeler("POST", D, "awa", corps);
        assertEquals(422, reponse.statut());
        List<List<Object>> erreurs = cheminsEtCodes(reponse);
        assertEquals(List.of(List.of("lignes.1.prixUnitaire", "format"), List.of("lignes.1.quantite", "greaterThan")),
                erreurs.stream().filter(e -> ((String) e.get(0)).startsWith("lignes.")).toList());
        assertTrue(erreurs.contains(List.of("objet", "required")), erreurs::toString);
        assertEquals(0, ((Number) valeur(achats.lire(D, "awa"), "total")).intValue());
    }

    // ---------------------------------------------------------------- droits, forme des réponses, precision

    @Test
    void sansAucunDroitSurLEntiteLeRefusEst403QueLEnregistrementExisteOuNon() {
        String agent = (String) ((Map<?, ?>) items(salles.lire(A, "fatou")).get(0)).get("id");
        for (String id : List.of(agent, INCONNU)) {
            assertEquals(403, salles.lire(A + "/" + id, "awa").statut());
            assertEquals(403, salles.appeler("PATCH", A + "/" + id, "awa", Map.of()).statut());
            assertEquals(403, salles.appeler("DELETE", A + "/" + id, "awa", null).statut());
        }
        assertEquals(404, salles.appeler("PATCH", R + "/" + INCONNU, "awa", Map.of()).statut());
        assertEquals(404, salles.appeler("DELETE", R + "/" + INCONNU, "awa", null).statut());
    }

    @Test
    void uneTachePorteToujoursRejectEtLate() {
        List<?> taches = items(salles.lire("/api/tasks", "moussa"));
        assertTrue(!taches.isEmpty());
        for (Object tache : taches) {
            Map<?, ?> t = (Map<?, ?>) tache;
            assertTrue(t.containsKey("reject"), t::toString);
            assertEquals(Boolean.FALSE, t.get("late"), t::toString);
        }
    }

    @Test
    void precisionCompteTousLesChiffres() {
        java.util.function.Function<Object, Map<String, Object>> demande = quantite -> Map.of(
                "objet", "X", "categorie", achats.id("achats:CategorieAchat", "INFO"), "dateBesoin", "2027-02-01",
                "lignes", List.of(Map.of("designation", "a", "quantite", quantite, "prixUnitaire", 0)));
        Reponse reponse = achats.appeler("POST", D + "/validate", "awa", demande.apply(new java.math.BigDecimal("1234567890.5")));
        assertEquals(List.of(Map.of("path", "lignes.0.quantite", "code", "format", "message", "« Quantité » admet au plus 12 chiffre(s) dont 3 décimale(s)")),
                valeur(reponse, "errors"));
        assertEquals(List.of(), valeur(achats.appeler("POST", D + "/validate", "awa", demande.apply(new java.math.BigDecimal("123456789.5"))), "errors"));
    }

    // ---------------------------------------------------------------- modèle retouché

    /** Copie modifiable d'une valeur JSON (Json.lire rend des tables immuables). */
    private static Object modifiable(Object valeur) {
        if (valeur instanceof Map<?, ?> table) {
            Map<String, Object> copie = new LinkedHashMap<>();
            table.forEach((cle, v) -> copie.put((String) cle, modifiable(v)));
            return copie;
        }
        if (valeur instanceof List<?> liste) {
            List<Object> copie = new ArrayList<>();
            liste.forEach(v -> copie.add(modifiable(v)));
            return copie;
        }
        return valeur;
    }

    @SuppressWarnings("unchecked")
    private static Modele retouche() {
        Map<String, Object> modele;
        try (InputStream flux = EcartsDuContratTest.class.getResourceAsStream("/defar/gestion-salles/modele.json")) {
            modele = (Map<String, Object>) modifiable(Json.lire(flux));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        Map<String, Object> demandeur = (Map<String, Object>) ((Map<String, Object>) modele.get("moduleRoles")).get("reservations:demandeur");
        Map<String, Object> droits = (Map<String, Object>) ((Map<String, Object>) demandeur.get("entities")).get("reservations:Reservation");
        droits.put("attributes", Map.of("statut", "none"));
        for (Object w : (List<Object>) modele.get("workflows")) {
            for (Object circuit : ((Map<String, Object>) ((Map<String, Object>) w).get("approvals")).values()) {
                ((Map<String, Object>) circuit).remove("onReject");
            }
        }
        return ChargeurModele.charger(new ByteArrayInputStream(Json.ecrire(modele).getBytes(StandardCharsets.UTF_8)));
    }

    @Test
    void sansLireLAttributDEtatLeRefus409NeNommePasLEtatEtRejectVautNull() {
        String id = (String) ((Map<?, ?>) items(salles.lire(R, "awa", Map.of("size", "200"))).stream()
                .filter(x -> "Point projet SI".equals(((Map<?, ?>) x).get("objet"))).findFirst().orElseThrow()).get("id");
        Reponse nomme = salles.appeler("POST", R + "/" + id + "/transitions/soumettre", "awa", Map.of());
        refus(nomme, 409, "transition-not-available", "« Soumettre » n'est pas possible dans l'état « Soumise »");
        try (SocleDeTest retouche = SocleDeTest.de("gestion-salles", retouche(), new Ilots(List.of(new ProcessusTest.Responsable())))) {
            refus(retouche.appeler("POST", R + "/" + id + "/transitions/soumettre", "awa", Map.of()), 409, "transition-not-available",
                    "« Soumettre » n'est pas possible dans l'état actuel");
            assertEquals(Map.of("code", "state", "message", "Impossible dans l'état actuel"), valeur(retouche.lire(R + "/" + id, "awa"), "_allowed.unavailable.soumettre"));
            Map<?, ?> tache = (Map<?, ?>) items(retouche.lire("/api/tasks", "moussa")).get(0);
            assertTrue(tache.containsKey("reject"));
            assertNull(tache.get("reject"));
        }
    }
    /**
     * Lignes de composition d'un jeu de données (docs/execution.md, « Données » : identifiant déterministe) : les
     * mêmes identifiants à chaque réinitialisation, dérivés du parent ; un client de l'API, lui, ne choisit jamais
     * celui d'une ligne qu'il crée. Avant : identifiants tirés au hasard à chaque réinitialisation, d'où l'écart
     * « lignes.N.id » de la comparaison différentielle de suivi-achats.
     */
    @Test
    void lesLignesDesDonneesDEssaiOntLeMemeIdentifiantAChaqueReinitialisation() {
        List<Object> avant = identifiantsDesLignes();
        assertTrue(avant.size() >= 2, avant::toString);
        assertEquals(200, achats.appeler("POST", "/api/essai/reinitialiser", null, null).statut());
        assertEquals(avant, identifiantsDesLignes());

        String impose = "11111111-1111-4111-8111-111111111111";
        Map<String, Object> ligne = new LinkedHashMap<>(Map.of("id", impose, "designation", "Agrafeuse", "quantite", 1, "prixUnitaire", 5000));
        // Une demande encore modifiable (au brouillon) du jeu d'essai.
        Reponse modifiee = null;
        for (Object demande : items(achats.lire(D, "moussa"))) {
            modifiee = achats.appeler("PATCH", D + "/" + ((Map<?, ?>) demande).get("id"), "moussa", Map.of("lignes", List.of(ligne)));
            if (modifiee.statut() != 409) {
                break;
            }
        }
        Reponse vue = modifiee;
        assertEquals(200, vue.statut(), () -> Json.ecrire(vue.corps()));
        Object id = valeur(modifiee, "lignes.0.id");
        assertTrue(id instanceof String && !impose.equals(id), "identifiant reçu ignoré : " + id);
    }

    /**
     * Fin de texte (relecture du socle) : la référence ancre motifs et formats sur la fin réelle du texte ({@code $}
     * de JavaScript). Le {@code $} de Java, sans MULTILINE, correspond aussi juste avant un saut de ligne final :
     * « F001\n » passait le motif « F[0-9]{3} » et la clé unique, et s'enregistrait à côté de « F001 ».
     */
    @Test
    void unSautDeLigneFinalNePassePasLesMotifsNiLesFormats() {
        String f = "/api/data/achats/Fournisseur";
        for (String fin : List.of("\n", "\r\n", "\r", "\u2028")) {
            assertEquals(List.of(List.of("code", "pattern")), cheminsEtCodes(achats.appeler("POST", f + "/validate", "ibrahima",
                    Map.of("code", "F998" + fin, "raisonSociale", "Essai"))), fin);
            for (String[] cas : new String[][] { { "email", "a@b.cd" }, { "siteWeb", "https://x.org" }, { "telephone", "+221 77 000" } }) {
                assertEquals(List.of(), cheminsEtCodes(achats.appeler("POST", f + "/validate", "ibrahima",
                        Map.of("code", "F998", "raisonSociale", "Essai", cas[0], cas[1]))), cas[0]);
                assertEquals(List.of(List.of(cas[0], "format")), cheminsEtCodes(achats.appeler("POST", f + "/validate", "ibrahima",
                        Map.of("code", "F998", "raisonSociale", "Essai", cas[0], cas[1] + fin))), cas[0] + " " + fin);
            }
        }
        Reponse creation = achats.appeler("POST", f, "ibrahima", Map.of("code", "F001\n", "raisonSociale", "Doublon", "email", "a@b.cd\n"));
        assertEquals(422, creation.statut(), () -> Json.ecrire(creation.corps()));
        assertEquals(List.of(List.of("code", "pattern"), List.of("email", "format")), cheminsEtCodes(creation));
    }

    /** Pagination : des chiffres d'une autre écriture que l'ASCII sont illisibles, comme pour {@code Number()} de la référence. */
    @Test
    void desChiffresNonAsciiNeSontPasUnNumeroDePageNiUneTaille() {
        for (String chemin : List.of("/api/notifications", "/api/data/reservations/Salle")) {
            Reponse arabe = salles.lire(chemin, "awa", Map.of("page", "\u0661\u0662", "size", "\u0661"));
            assertEquals(List.of(1, 20), List.of(valeur(arabe, "page"), valeur(arabe, "size")), chemin);
            Reponse pleineChasse = salles.lire(chemin, "awa", Map.of("page", "\uFF12", "size", "1"));
            assertEquals(List.of(1, 1), List.of(valeur(pleineChasse, "page"), valeur(pleineChasse, "size")), chemin);
        }
    }

    /** `bulk` d'une transition (docs/contrat-api.md) : servi quand l'analyste l'a permis, absent sinon, comme la référence. */
    @Test
    void uneActionPermiseEnNombreEstServieEtElleSeule() {
        List<Object> permises = new ArrayList<>();
        for (Object workflow : (List<?>) valeur(achats.lire("/api/meta/app", "ibrahima"), "workflows")) {
            for (Object t : (List<?>) ((Map<?, ?>) workflow).get("transitions")) {
                Map<?, ?> transition = (Map<?, ?>) t;
                if (transition.containsKey("bulk")) {
                    assertEquals(true, transition.get("bulk"));
                    permises.add(transition.get("id"));
                }
            }
        }
        assertEquals(List.of("viser", "approuver", "refuser"), permises);
    }

    private static List<Object> identifiantsDesLignes() {
        List<Object> ids = new ArrayList<>();
        for (Object demande : items(achats.lire(D, "moussa"))) {
            for (Object ligne : (List<?>) ((Map<?, ?>) demande).get("lignes")) {
                ids.add(((Map<?, ?>) ligne).get("id"));
            }
        }
        return ids;
    }
}
