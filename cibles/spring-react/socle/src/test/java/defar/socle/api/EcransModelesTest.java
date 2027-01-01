package defar.socle.api;

import static defar.socle.api.SocleDeTest.refus;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import defar.socle.ilots.ContexteIlot;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotCalcul;
import defar.socle.ilots.IlotValidation;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;
import defar.socle.moteur.Ecrans;

/**
 * Ce que les modèles d'écran calendrier et assistant ajoutent au contrat (docs/contrat-api.md, « Création
 * suivie d'une transition », « Valeurs par défaut », « Validation d'une étape », « Conditions d'affichage »,
 * « Calendrier » ; docs/execution.md, « Écran d'un enregistrement »), sur suivi-achats et gestion-salles en
 * mode essai : portage de {@code tests/execution-ecrans-modeles.test.js}. Ordre des refus, atomicité, étape de
 * chaque erreur, conditions avec les lignes en cours de saisie, retrait du calendrier, rang des écrans, OpenAPI.
 */
class EcransModelesTest {

    private static final String DEMANDES = "/api/data/achats/DemandeAchat";
    private static final String ETAPE = "/api/screens/achats/demande-assistant/validate";
    private static final String CONDITIONS = "/api/screens/achats/demande-assistant/conditions";

    /** La règle à implémenter de suivi-achats, réduite à l'essentiel : deux lignes ne portent pas la même désignation (casse ignorée). */
    @Ilot("achats:rules.lignesSansDoublon")
    static final class LignesSansDoublon implements IlotValidation {
        @Override
        public boolean valider(ContexteIlot contexte) {
            Set<String> vues = new HashSet<>();
            for (Object ligne : contexte.enregistrement().get("lignes") instanceof List<?> lignes ? lignes : List.of()) {
                Object designation = ((Map<?, ?>) ligne).get("designation");
                if (!vues.add(String.valueOf(designation).toLowerCase(Locale.ROOT))) {
                    return false;
                }
            }
            return true;
        }
    }

    /** Calcul à implémenter de suivi-achats, figé : la date de besoin des tests est à 20 jours ouvrés de l'horloge d'essai. */
    @Ilot("achats:entities.DemandeAchat.attributes.joursOuvresAvantBesoin")
    static final class JoursOuvres implements IlotCalcul {
        @Override
        public Object calculer(ContexteIlot contexte) {
            return contexte.enregistrement().get("dateBesoin") == null ? null : BigDecimal.valueOf(20);
        }
    }

    private static SocleDeTest achats;

    @BeforeAll
    static void demarrer() {
        achats = SocleDeTest.suiviAchats(new Ilots(List.of(new LignesSansDoublon(), new JoursOuvres(), new ProcessusTest.Responsable())));
    }

    @AfterAll
    static void arreter() {
        if (achats != null) {
            achats.close();
        }
    }

    @BeforeEach
    void reinitialiser() {
        achats.appeler("POST", "/api/essai/reinitialiser", null, Map.of());
    }

    // ---------------------------------------------------------------- outils

    private static Map<String, Object> demande(Map<String, Object> plus) {
        Map<String, Object> ligne = new LinkedHashMap<>();
        ligne.put("designation", "Chaise");
        ligne.put("quantite", 12);
        ligne.put("unite", achats.id("achats:UniteMesure", "U"));
        ligne.put("prixUnitaire", 25000);
        Map<String, Object> demande = new LinkedHashMap<>();
        demande.put("objet", "Chaises de réunion");
        demande.put("categorie", achats.id("achats:CategorieAchat", "MOB"));
        demande.put("dateBesoin", "2027-02-01");
        demande.put("lignes", List.of(ligne));
        demande.putAll(plus);
        return demande;
    }

    private static Map<String, Object> demande() {
        return demande(Map.of());
    }

    private static Map<String, Object> plus(Object... paires) {
        Map<String, Object> sortie = new HashMap<>();
        for (int i = 0; i < paires.length; i += 2) {
            sortie.put((String) paires[i], paires[i + 1]);
        }
        return sortie;
    }

    private static Map<String, Object> ligne(String designation, int quantite, int prix) {
        Map<String, Object> ligne = new LinkedHashMap<>();
        ligne.put("designation", designation);
        ligne.put("quantite", quantite);
        ligne.put("prixUnitaire", prix);
        return ligne;
    }

    private static long nombreDeDemandes() {
        return ((Number) valeur(achats.lire(DEMANDES, "awa"), "total")).longValue();
    }

    private static long evenements() {
        return ((Number) valeur(achats.lire("/api/essai/evenements", null), "total")).longValue();
    }

    private static Reponse creer(Object corps, String transition) {
        return achats.appeler("POST", DEMANDES, "awa", corps, transition == null ? Map.of() : Map.of("transition", transition));
    }

    /** Erreurs d'une étape, chacune réduite à [règle ou « chemin:code », étape]. */
    private static List<List<Object>> parEtape(Map<String, Object> corps, String step) {
        Reponse r = achats.appeler("POST", ETAPE, "awa", corps, Map.of("step", step));
        assertEquals(200, r.statut(), () -> Json.ecrire(r.corps()));
        List<List<Object>> sortie = new ArrayList<>();
        for (Object e : (List<?>) valeur(r, "errors")) {
            Map<?, ?> erreur = (Map<?, ?>) e;
            sortie.add(Arrays.asList(erreur.get("rule") != null ? erreur.get("rule") : erreur.get("path") + ":" + erreur.get("code"), erreur.get("step")));
        }
        return sortie;
    }

    // ---------------------------------------------------------------- création suivie d'une transition

    @Test
    void creeEtSoumetDansUneSeuleTransaction() {
        Reponse r = creer(demande(), "soumettre");
        assertEquals(201, r.statut(), () -> Json.ecrire(r.corps()));
        assertEquals("SOUMISE", valeur(r, "statut"));
        assertEquals("2027-01-04", valeur(r, "dateSoumission"));
        assertEquals(List.of("annuler"), valeur(r, "_allowed.transitions"));
        assertEquals("viser", valeur(r, "_approval.transition"));
        // Une transition vide vaut une création simple.
        assertEquals("BROUILLON", valeur(creer(demande(), ""), "statut"));
    }

    @Test
    void transitionInconnueRefuseeAvantLeDroitDeCreer() {
        assertEquals(404, achats.appeler("POST", "/api/data/achats/Inconnue", "awa", Map.of(), Map.of("transition", "soumettre")).statut());
        assertEquals(400, creer(List.of(), "soumettre").statut());
        refus(creer(demande(), "decoller"), 400, "bad-request", "« decoller » n'est pas une transition de « DemandeAchat »");
        // Sans droit de création : la transition inconnue passe avant.
        assertEquals(400, achats.appeler("POST", "/api/data/achats/CategorieAchat", "awa", Map.of(), Map.of("transition", "x")).statut());
        assertEquals(403, achats.appeler("POST", "/api/data/achats/CategorieAchat", "awa", Map.of()).statut());
    }

    @Test
    void auMoindreRefusRienNEstCree() {
        long avant = nombreDeDemandes();
        long evenementsAvant = evenements();
        Map<String, Object> sansObjet = demande();
        sansObjet.put("objet", null);
        Reponse invalide = creer(sansObjet, "soumettre");
        assertEquals(422, invalide.statut());
        assertEquals("required", valeur(invalide, "errors.0.code"));
        refus(creer(demande(), "commander"), 409, "transition-not-available", "« Commander » n'est pas possible à la création");
        Reponse garde = creer(demande(plus("lignes", List.of())), "soumettre");
        refus(garde, 409, "transition-not-available", null);
        assertEquals("achats:soumissible", valeur(garde, "errors.0.rule"));
        assertEquals(avant, nombreDeDemandes());
        assertEquals(evenementsAvant, evenements());
    }

    @Test
    void uneTransitionAApprobationNeSeDeclenchePasALaCreation() {
        // Aucune transition à approbation ne part du brouillon : l'état de départ est contrôlé d'abord.
        refus(creer(demande(), "viser"), 409, "transition-not-available", null);
        // Variante du modèle : « soumettre » passe par le circuit de « viser ».
        Modele variante = retouche("suivi-achats", modele -> {
            for (Object w : (List<?>) modele.get("workflows")) {
                @SuppressWarnings("unchecked")
                Map<String, Object> workflow = (Map<String, Object>) w;
                if (!"achats:DemandeAchat".equals(workflow.get("entity"))) {
                    continue;
                }
                Object circuit = null;
                for (Object t : (List<?>) workflow.get("transitions")) {
                    if ("viser".equals(((Map<?, ?>) t).get("id"))) {
                        circuit = ((Map<?, ?>) t).get("approval");
                    }
                }
                for (Object t : (List<?>) workflow.get("transitions")) {
                    if ("soumettre".equals(((Map<?, ?>) t).get("id"))) {
                        @SuppressWarnings("unchecked")
                        Map<String, Object> soumettre = (Map<String, Object>) t;
                        soumettre.put("approval", circuit);
                    }
                }
            }
        });
        try (SocleDeTest autre = SocleDeTest.de("suivi-achats", variante, new Ilots(List.of()))) {
            Map<String, Object> corps = demande(plus("categorie", autre.id("achats:CategorieAchat", "MOB"), "lignes", List.of()));
            long avant = ((Number) valeur(autre.lire(DEMANDES, "awa"), "total")).longValue();
            refus(autre.appeler("POST", DEMANDES, "awa", corps, Map.of("transition", "soumettre")), 403, "transition-forbidden",
                    "« Soumettre » est soumise à approbation : elle ne se déclenche pas à la création");
            assertEquals(avant, ((Number) valeur(autre.lire(DEMANDES, "awa"), "total")).longValue());
            assertFalse(((List<?>) valeur(autre.lire(DEMANDES + "/defaults", "awa"), "_allowed.transitions")).contains("soumettre"));
            assertEquals("forbidden", valeur(autre.lire(DEMANDES + "/defaults", "awa"), "_allowed.unavailable.soumettre.code"));
        }
    }

    @Test
    void validationABlancAvecTransition() {
        long avant = nombreDeDemandes();
        long evenementsAvant = evenements();
        Reponse ok = achats.appeler("POST", DEMANDES + "/validate", "awa", demande(), Map.of("transition", "soumettre"));
        assertEquals(200, ok.statut(), () -> Json.ecrire(ok.corps()));
        assertEquals(Map.of("errors", List.of()), ok.corps());
        Reponse requis = achats.appeler("POST", DEMANDES + "/validate", "awa", demande(plus("urgence", "URGENTE")), Map.of("transition", "soumettre"));
        assertEquals(List.of("requiredIf"), ((List<?>) valeur(requis, "errors")).stream().map(e -> ((Map<?, ?>) e).get("code")).toList());
        assertEquals(409, achats.appeler("POST", DEMANDES + "/validate", "awa", demande(plus("lignes", List.of())), Map.of("transition", "soumettre")).statut());
        assertEquals(avant, nombreDeDemandes());
        assertEquals(evenementsAvant, evenements());
        // Un enregistrement existant ne se valide pas avec une transition enchaînée.
        Object id = valeur(creer(demande(), null), "id");
        refus(achats.appeler("POST", DEMANDES + "/validate", "awa", Map.of("id", id, "objet", "x"), Map.of("transition", "soumettre")), 400, "bad-request", null);
    }

    // ---------------------------------------------------------------- valeurs par défaut

    @Test
    void permissionsDUnEnregistrementNeuf() {
        Reponse d = achats.lire(DEMANDES + "/defaults", "awa");
        assertEquals(200, d.statut());
        assertEquals(true, valeur(d, "_allowed.create"));
        assertEquals(List.of("soumettre"), valeur(d, "_allowed.transitions"));
        assertEquals("state", valeur(d, "_allowed.unavailable.viser.code"));
        assertEquals("Impossible dans l'état « Brouillon »", valeur(d, "_allowed.unavailable.viser.message"));
        assertEquals(List.of("_allowed"), ((Map<?, ?>) d.corps()).keySet().stream().filter(k -> ((String) k).startsWith("_")).toList());
        // Entité sans workflow : rien à déclencher.
        Reponse sansWorkflow = achats.lire("/api/data/achats/Fournisseur/defaults", "ibrahima");
        if (sansWorkflow.statut() == 200) {
            assertEquals(Map.of("create", true, "transitions", List.of(), "unavailable", Map.of()), valeur(sansWorkflow, "_allowed"));
        }
    }

    // ---------------------------------------------------------------- validation d'une étape

    @Test
    void membresDeChaqueEtape() {
        Object contenu = Modeles.suiviAchats().ecrans().get("achats:demande-assistant").get("content");
        assertEquals(List.of(
                List.of("objet", "categorie", "dateBesoin", "urgence", "justification"),
                List.of("lignes", "total"),
                List.of("devis"),
                List.of("objet", "categorie", "dateBesoin", "joursOuvresAvantBesoin", "urgence", "total")),
                Ecrans.etapesDeLAssistant(contenu).stream().map(List::copyOf).toList());
    }

    @Test
    void etapeDeChaqueErreur() {
        Map<String, Object> serveurs = demande(plus("categorie", achats.id("achats:CategorieAchat", "FOUR"),
                "lignes", List.of(ligne("Serveur", 4, 1_000_000), ligne("serveur", 0, 1))));
        assertEquals(List.of(), parEtape(serveurs, "1"));
        List<List<Object>> deux = List.of(List.of("achats:plafondCategorie", 2), List.of("lignes.1.quantite:greaterThan", 2));
        assertEquals(deux, parEtape(serveurs, "2"));
        assertEquals(deux, parEtape(serveurs, " 3 "));
        // Dernière étape : tout ce que …/validate rend, dont la règle à implémenter (étape null), dans le même ordre.
        List<List<Object>> quatre = parEtape(serveurs, "4");
        assertEquals(List.of(Arrays.asList("achats:lignesSansDoublon", null), List.of("achats:plafondCategorie", 2), List.of("lignes.1.quantite:greaterThan", 2)), quatre);
        List<?> tout = (List<?>) valeur(achats.appeler("POST", DEMANDES + "/validate", "awa", serveurs), "errors");
        assertEquals(tout.size(), quatre.size());
        assertNull(valeur(achats.appeler("POST", ETAPE, "awa", serveurs, Map.of("step", "4")), "errors.0.step"));
        assertEquals(0L, nombreDeDemandes(), "rien n'est écrit");
    }

    @Test
    void controlesDeLaValidationDUneEtape() {
        refus(achats.appeler("POST", "/api/screens/achats/inconnu/validate", "awa", Map.of(), Map.of("step", "1")), 404, "not-found", null);
        refus(achats.appeler("POST", "/api/screens/achats/demande-list/validate", "awa", Map.of(), Map.of("step", "1")), 400, "bad-request", null);
        for (String step : Arrays.asList(null, "", "0", "5", "deux", "1.5", "-1")) {
            Map<String, String> requete = new HashMap<>();
            requete.put("step", step);
            refus(achats.appeler("POST", ETAPE, "awa", Map.of(), requete), 400, "bad-request", step == null ? null : "step : un numéro d'étape de 1 à 4 est attendu");
        }
        refus(achats.appeler("POST", ETAPE, "awa", List.of(), Map.of("step", "1")), 400, "bad-request", "le corps de la requête est un objet JSON");
    }

    @Test
    void etapeEnModification() {
        Object id = valeur(creer(demande(), null), "id");
        Reponse r = achats.appeler("POST", ETAPE, "awa", Map.of("id", id, "objet", ""), Map.of("step", "1"));
        assertEquals(1, ((List<?>) valeur(r, "errors")).size(), () -> Json.ecrire(r.corps()));
        assertEquals(List.of("objet", "required", 1), List.of(valeur(r, "errors.0.path"), valeur(r, "errors.0.code"), valeur(r, "errors.0.step")));
    }

    // ---------------------------------------------------------------- conditions avec les compositions

    private static Object devisExige(Map<String, Object> corps) {
        Reponse r = achats.appeler("POST", CONDITIONS, "awa", corps);
        assertEquals(200, r.statut(), () -> Json.ecrire(r.corps()));
        return valeur(r, "conditions.achats:devisExige");
    }

    @Test
    void lesLignesEnCoursDeSaisieComptent() {
        assertEquals(false, devisExige(demande()));
        assertEquals(true, devisExige(demande(plus("lignes", List.of(ligne("Serveur", 1, 1_000_000))))), "remise par défaut appliquée à la ligne");
        assertEquals(0L, nombreDeDemandes(), "rien n'est écrit");
    }

    @Test
    void lesLignesRecuesRemplacentCellesDeLEnregistrement() {
        Object id = valeur(creer(demande(), null), "id");
        assertEquals(false, devisExige(Map.of("id", id)));
        assertEquals(true, devisExige(Map.of("id", id, "lignes", List.of(ligne("Serveur", 2, 600_000)))));
        assertEquals(0, new BigDecimal("300000").compareTo(new BigDecimal(String.valueOf(valeur(achats.lire(DEMANDES + "/" + id, "awa"), "total")))),
                "les lignes enregistrées n'ont pas changé");
        // Un identifiant qui ne désigne aucun enregistrement visible : 404, comme une lecture.
        assertEquals(404, achats.appeler("POST", CONDITIONS, "awa", Map.of("id", "")).statut());
    }

    @Test
    void leTotalDeLaSaisieSeLitAvantDEnregistrer() {
        Reponse r = achats.appeler("POST", CONDITIONS, "awa", demande());
        assertEquals(0, new BigDecimal("300000").compareTo(new BigDecimal(String.valueOf(valeur(r, "computed.total")))), () -> Json.ecrire(r.corps()));
        Object id = valeur(creer(demande(), null), "id");
        Reponse modifiee = achats.appeler("POST", CONDITIONS, "awa", Map.of("id", id, "lignes", List.of(ligne("Serveur", 2, 600_000))));
        assertEquals(0, new BigDecimal("1200000").compareTo(new BigDecimal(String.valueOf(valeur(modifiee, "computed.total")))));
    }

    // ---------------------------------------------------------------- rang des écrans

    @Test
    void uneTacheSOuvreDansLaFichePasDansLAssistant() {
        assertEquals(201, creer(demande(), "soumettre").statut());
        List<?> taches = (List<?>) valeur(achats.lire("/api/tasks", "moussa"), "items");
        assertFalse(taches.isEmpty());
        taches.forEach(t -> assertEquals("achats:demande-detail", ((Map<?, ?>) t).get("screen")));
    }

    // ---------------------------------------------------------------- OpenAPI

    @Test
    void documentOpenApi() {
        Reponse doc = achats.lire("/api/openapi.json", "awa");
        Map<?, ?> creation = (Map<?, ?>) valeur(doc, "paths./api/data/achats/DemandeAchat.post");
        assertEquals("transition", valeur(creation, "parameters.0.name"));
        assertTrue(((List<?>) valeur(creation, "parameters.0.schema.enum")).contains("soumettre"));
        Map<?, ?> chemins = (Map<?, ?>) valeur(doc, "paths");
        Map<?, ?> defauts = (Map<?, ?>) chemins.get(DEMANDES + "/defaults");
        assertEquals(Map.of("$ref", "#/components/schemas/PermissionsCreation"),
                valeur(defauts, "get.responses.200.content.application/json.schema.properties._allowed"));
        Map<?, ?> etape = (Map<?, ?>) chemins.get(ETAPE);
        assertEquals("step", valeur(etape, "post.parameters.0.name"));
        assertEquals(4, valeur(etape, "post.parameters.0.schema.maximum"));
        assertNotNull(valeur(doc, "components.schemas.ErreursEtape"));
    }

    // ---------------------------------------------------------------- calendrier

    @Test
    void calendrierRetireQuandLaPeriodeNEstPasLisiblePartout() {
        try (SocleDeTest salles = SocleDeTest.gestionSalles(new Ilots(List.of()))) {
            assertNotNull(planning(salles, "fatou"));
            assertNull(valeur(salles.lire("/api/meta/app", "awa"), "screens.reservations:planning-salles"), "pas d'accès à la fonctionnalité : écran absent");
        }
        // Le directeur ne lit plus la fin de ses réservations : le calendrier lui est retiré, l'écran reste.
        Modele ferme = retouche("gestion-salles", modele -> roleEntite(modele, "reservations:directeur", "reservations:Reservation")
                .put("attributes", Map.of("fin", "none")));
        try (SocleDeTest salles = SocleDeTest.de("gestion-salles", ferme, new Ilots(List.of()))) {
            assertNotNull(valeur(salles.lire("/api/meta/app", "ibrahima"), "screens.reservations:planning-salles"));
            assertNull(planning(salles, "ibrahima"));
            assertNotNull(planning(salles, "fatou"), "la gestionnaire garde le sien");
        }
    }

    /** Le composant calendrier du planning des salles servi à la persona, ou null. */
    private static Object planning(SocleDeTest salles, String persona) {
        Object ecran = valeur(salles.lire("/api/meta/app", persona), "screens.reservations:planning-salles");
        return ecran == null ? null : calendrier(((Map<?, ?>) ecran).get("content"));
    }

    private static Object calendrier(Object noeud) {
        if (noeud instanceof List<?> liste) {
            return liste.stream().map(EcransModelesTest::calendrier).filter(x -> x != null).findFirst().orElse(null);
        }
        if (!(noeud instanceof Map<?, ?> objet) || objet.isEmpty()) {
            return null;
        }
        Map.Entry<?, ?> composant = objet.entrySet().iterator().next();
        if ("calendar".equals(composant.getKey())) {
            return composant.getValue();
        }
        return composant.getValue() instanceof Map<?, ?> corps ? calendrier(corps.get("content")) : calendrier(composant.getValue());
    }

    // ---------------------------------------------------------------- modèles retouchés

    @SuppressWarnings("unchecked")
    private static Map<String, Object> roleEntite(Map<String, Object> modele, String role, String entite) {
        return (Map<String, Object>) ((Map<String, Object>) ((Map<String, Object>) ((Map<String, Object>) modele.get("moduleRoles")).get(role)).get("entities")).get(entite);
    }

    @SuppressWarnings("unchecked")
    private static Modele retouche(String projet, Consumer<Map<String, Object>> retouche) {
        Map<String, Object> modele;
        try (InputStream flux = EcransModelesTest.class.getResourceAsStream("/defar/" + projet + "/modele.json")) {
            modele = (Map<String, Object>) modifiable(Json.lire(flux));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        retouche.accept(modele);
        return ChargeurModele.charger(new ByteArrayInputStream(Json.ecrire(modele).getBytes(StandardCharsets.UTF_8)));
    }

    private static Object modifiable(Object valeur) {
        if (valeur instanceof Map<?, ?> table) {
            Map<String, Object> copie = new LinkedHashMap<>();
            table.forEach((cle, v) -> copie.put((String) cle, modifiable(v)));
            return copie;
        }
        if (valeur instanceof List<?> liste) {
            return new ArrayList<>(liste.stream().map(EcransModelesTest::modifiable).toList());
        }
        return valeur;
    }
}
