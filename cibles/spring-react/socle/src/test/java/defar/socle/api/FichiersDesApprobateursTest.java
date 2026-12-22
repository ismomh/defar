package defar.socle.api;

import static defar.socle.api.SocleDeTest.refus;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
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

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.Modele;
import defar.socle.moteur.Session;

/**
 * Décision 15 du second pilote ({@code docs/analyse-pilote-formulaires.md}, constat 10 ter) : qui lit une
 * fiche télécharge le fichier que porte un de ses attributs file, approbateur sans rôle sur l'entité
 * compris, et rien de plus. Modèle de suivi-achats retouché : le chef de service (moussa) et l'acheteuse
 * (fatou) n'ont plus aucun rôle sur {@code DemandeAchat} ; moussa reste approbateur des demandes d'awa
 * ({@code rh-socle:managerOf}). Mêmes attendus que {@code tests/execution-achats.test.js} (référence).
 */
class FichiersDesApprobateursTest {

    private static final String D = "/api/data/achats/DemandeAchat";
    private static final String INCONNU = "00000000-0000-4000-8000-00000000ffff";

    private static SocleDeTest achats;

    @BeforeAll
    static void demarrer() {
        achats = SocleDeTest.de("suivi-achats", sansRole(), new Ilots(List.of(new ProcessusTest.Responsable())));
    }

    @AfterAll
    static void arreter() {
        if (achats != null) {
            achats.close();
        }
    }

    @BeforeEach
    void reinitialiser() {
        assertEquals(200, achats.appeler("POST", "/api/essai/reinitialiser", null, null).statut());
    }

    @Test
    void lApprobateurSansRoleLitLaDemandeEtTelechargeSonDevis() {
        assertEquals(List.of("achats:responsable"), valeur(achats.lire("/api/meta/session", "moussa"), "moduleRoles"));
        Map<?, ?> f1 = depot("devis-1.pdf");
        String d1 = demande("Écran", f1);
        Reponse soumise = achats.appeler("POST", D + "/" + d1 + "/transitions/soumettre", "awa", Map.of());
        assertEquals(200, soumise.statut(), () -> Json.ecrire(soumise.corps()));
        assertEquals(List.of("A002"), valeur(observer(d1), "awaiting"));

        Reponse lue = achats.lire(D + "/" + d1, "moussa");
        assertEquals(200, lue.statut(), () -> Json.ecrire(lue.corps()));
        assertEquals(f1.get("id"), valeur(lue, "devis.id"));
        Reponse telecharge = achats.lire("/api/files/" + f1.get("id"), "moussa");
        assertEquals(200, telecharge.statut());
        assertEquals("application/pdf", telecharge.type());
        assertEquals("%PDF devis-1.pdf", new String(telecharge.fichier(), StandardCharsets.UTF_8));
        refus(achats.lire(D, "moussa"), 403, "forbidden", null);
        // Ni une transition que son rôle ne permet pas, ni une modification.
        refus(achats.appeler("POST", D + "/" + d1 + "/transitions/annuler", "moussa", Map.of()), 403, "transition-forbidden", null);
        refus(achats.appeler("PATCH", D + "/" + d1, "moussa", Map.of("objet", "Autre")), 403, "forbidden", null);
        // Ses conditions d'affichage s'évaluent sur la demande.
        Reponse conditions = achats.appeler("POST", "/api/screens/achats/demande-detail/conditions", "moussa", Map.of("id", d1));
        assertEquals(200, conditions.statut(), () -> Json.ecrire(conditions.corps()));
        assertEquals(Map.of("achats:devisManquant", false), valeur(conditions, "conditions"));

        // fatou n'a aucun rôle sur l'entité et n'est approbateur d'aucun circuit de la demande.
        refus(achats.lire(D + "/" + d1, "fatou"), 403, "forbidden", null);
        Reponse refuse = achats.lire("/api/files/" + f1.get("id"), "fatou");
        refus(refuse, 404, "not-found", "fichier inconnu");
        assertEquals(achats.lire("/api/files/" + INCONNU, "fatou").corps(), refuse.corps(), "un fichier inaccessible répond comme un fichier absent");
        // Conditions d'affichage avec un id : refus comme visible, 403 sans rôle, que la demande existe ou non.
        for (String id : List.of(d1, INCONNU)) {
            refus(achats.appeler("POST", "/api/screens/achats/demande-detail/conditions", "fatou", Map.of("id", id)), 403, "forbidden", null);
        }
    }

    @Test
    void lApprobateurDUnAutreEnregistrementNiUnFichierOrphelinNeSeTelechargent() {
        String d1 = demande("Écran", depot("devis-1.pdf"));
        achats.appeler("POST", D + "/" + d1 + "/transitions/soumettre", "awa", Map.of());
        Map<?, ?> f2 = depot("devis-2.pdf");
        String d2 = demande("Clavier", f2); // brouillon : aucun circuit ouvert
        Map<?, ?> orphelin = depot("orphelin.pdf");
        Object absent = achats.lire("/api/files/" + INCONNU, "moussa").corps();
        for (Map<?, ?> fichier : List.of(f2, orphelin)) {
            Reponse reponse = achats.lire("/api/files/" + fichier.get("id"), "moussa");
            refus(reponse, 404, "not-found", "fichier inconnu");
            assertEquals(absent, reponse.corps());
        }
        refus(achats.lire(D + "/" + d2, "moussa"), 403, "forbidden", null);
        assertEquals(200, achats.lire("/api/files/" + f2.get("id"), "awa").statut(), "la déposante garde son fichier");
    }

    @Test
    void unFichierRemplacePuisUneDemandeSupprimeeNeSeTelechargentPlus() {
        Map<?, ?> f1 = depot("devis-1.pdf");
        String d1 = demande("Écran", f1);
        achats.appeler("POST", D + "/" + d1 + "/transitions/soumettre", "awa", Map.of());
        Reponse refusee = achats.appeler("POST", D + "/" + d1 + "/transitions/refuser", "moussa", Map.of("values", Map.of("motifRefus", "Devis illisible")));
        assertEquals(200, refusee.statut(), () -> Json.ecrire(refusee.corps()));
        Map<?, ?> f3 = depot("devis-3.pdf");
        Object version = valeur(achats.lire(D + "/" + d1, "awa"), "_version");
        Map<String, Object> remplacement = new LinkedHashMap<>();
        remplacement.put("devis", f3);
        remplacement.put("_version", version);
        Reponse remplace = achats.appeler("PATCH", D + "/" + d1, "awa", remplacement);
        assertEquals(200, remplace.statut(), () -> Json.ecrire(remplace.corps()));
        Object absent = achats.lire("/api/files/" + INCONNU, "moussa").corps();
        Reponse ancien = achats.lire("/api/files/" + f1.get("id"), "moussa");
        refus(ancien, 404, "not-found", "fichier inconnu");
        assertEquals(absent, ancien.corps(), "l'ancien devis n'est plus porté par la demande");
        assertEquals(200, achats.lire("/api/files/" + f3.get("id"), "moussa").statut(), "le nouveau se télécharge tant que la demande vit");

        assertEquals(204, achats.appeler("DELETE", D + "/" + d1, "awa", null).statut());
        refus(achats.lire(D + "/" + d1, "moussa"), 403, "forbidden", null);
        Reponse supprime = achats.lire("/api/files/" + f3.get("id"), "moussa");
        refus(supprime, 404, "not-found", "fichier inconnu");
        assertEquals(absent, supprime.corps(), "le devis d'une demande supprimée ne se télécharge plus");
        assertEquals(200, achats.lire("/api/files/" + f3.get("id"), "awa").statut(), "sauf par sa déposante");
    }

    @Test
    void leCircuitDoitPorterSurLEntite() {
        String d1 = demande("Écran", depot("devis-1.pdf"));
        achats.appeler("POST", D + "/" + d1 + "/transitions/soumettre", "awa", Map.of());
        Session moussa = achats.moteur.session("moussa");
        assertTrue(achats.moteur.processus().estApprobateur(moussa, "achats:DemandeAchat", d1));
        assertFalse(achats.moteur.processus().estApprobateur(moussa, "achats:LigneDemande", d1), "un même identifiant dans une autre entité ne rend pas approbateur");
    }

    @Test
    void lAncienApprobateurLitToujoursLaDemandeEtSonDevis() {
        Map<?, ?> f1 = depot("devis-1.pdf");
        String d1 = demande("Écran", f1);
        achats.appeler("POST", D + "/" + d1 + "/transitions/soumettre", "awa", Map.of());
        Reponse vise = achats.appeler("POST", D + "/" + d1 + "/transitions/viser", "moussa", Map.of());
        assertEquals(200, vise.statut(), () -> Json.ecrire(vise.corps()));
        assertEquals(List.of(), valeur(observer(d1), "awaiting"));
        assertEquals(200, achats.lire(D + "/" + d1, "moussa").statut());
        assertEquals(200, achats.lire("/api/files/" + f1.get("id"), "moussa").statut());
    }

    /** Matrice des voies d'accès (docs/matrice-acces.md) : mêmes attendus que tests/voies-acces.test.js. */
    @Test
    void unFichierNeSeRattacheQueLuEtAdmisParLAttribut() {
        String d1 = demande("Écran", depot("devis-1.pdf"));
        Map<?, ?> dAutrui = depot("prive.pdf", "application/pdf", 8, "fatou");
        Reponse vole = rattacher(d1, dAutrui);
        refus(vole, 422, "validation", null);
        assertTrue(Json.ecrire(vole.corps()).contains("fichier inconnu"), () -> Json.ecrire(vole.corps()));
        refus(achats.lire("/api/files/" + dAutrui.get("id"), "awa"), 404, "not-found", "fichier inconnu");

        Reponse type = rattacher(d1, depot("note.txt", "text/plain", 8, "awa"));
        refus(type, 422, "validation", null);
        assertTrue(Json.ecrire(type.corps()).contains("type de fichier non admis (application/pdf)"), () -> Json.ecrire(type.corps()));
        Reponse taille = rattacher(d1, depot("gros.pdf", "application/pdf", 200 * 1024 + 1, "awa"));
        refus(taille, 422, "validation", null);
        assertTrue(Json.ecrire(taille.corps()).contains("le fichier dépasse 200KB"), () -> Json.ecrire(taille.corps()));

        assertEquals(200, rattacher(d1, depot("bon.pdf", "application/pdf", 200 * 1024, "awa")).statut(), "un fichier admis, déposé sans nommer l'attribut");
        // Le fichier déjà porté se renvoie avec la fiche sans être rejugé.
        assertEquals(200, rattacher(d1, (Map<?, ?>) valeur(achats.lire(D + "/" + d1, "awa"), "devis")).statut());
    }

    // ---------------------------------------------------------------- outils

    private static Reponse rattacher(String demande, Map<?, ?> fichier) {
        return achats.appeler("PATCH", D + "/" + demande, "awa", Map.of("devis", fichier));
    }

    /** Dépôt d'un fichier d'une taille donnée, sans nommer l'attribut qui le portera. */
    private static Map<?, ?> depot(String nom, String type, int taille, String persona) {
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put("name", nom);
        corps.put("contentType", type);
        corps.put("content", Base64.getEncoder().encodeToString(new byte[taille]));
        Reponse depose = achats.appeler("POST", "/api/files", persona, corps);
        assertEquals(201, depose.statut(), () -> Json.ecrire(depose.corps()));
        return (Map<?, ?>) depose.corps();
    }

    private static Map<?, ?> depot(String nom) {
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put("name", nom);
        corps.put("contentType", "application/pdf");
        corps.put("content", Base64.getEncoder().encodeToString(("%PDF " + nom).getBytes(StandardCharsets.UTF_8)));
        corps.put("entity", "achats:DemandeAchat");
        corps.put("attribute", "devis");
        Reponse depose = achats.appeler("POST", "/api/files", "awa", corps);
        assertEquals(201, depose.statut(), () -> Json.ecrire(depose.corps()));
        return (Map<?, ?>) depose.corps();
    }

    private static String demande(String objet, Map<?, ?> devis) {
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put("objet", objet);
        corps.put("categorie", achats.id("achats:CategorieAchat", "INFO"));
        corps.put("dateBesoin", "2027-02-01");
        // Urgente : le délai en jours ouvrés est une partie à implémenter, absente de ce socle de test.
        corps.put("urgence", "URGENTE");
        corps.put("justification", "Remplacement d'un poste en panne");
        corps.put("devis", devis);
        corps.put("lignes", List.of(Map.of("designation", objet, "quantite", 1, "prixUnitaire", 1000)));
        Reponse creee = achats.appeler("POST", D, "awa", corps);
        assertEquals(201, creee.statut(), () -> Json.ecrire(creee.corps()));
        return (String) valeur(creee, "id");
    }

    private static Object observer(String id) {
        return achats.appeler("POST", "/api/essai/observer", null, Map.of("entity", "achats:DemandeAchat", "id", id, "paths", List.of())).corps();
    }

    /** suivi-achats sans rôle du chef de service ni de l'acheteuse sur DemandeAchat. */
    @SuppressWarnings("unchecked")
    private static Modele sansRole() {
        Map<String, Object> modele;
        try (InputStream flux = FichiersDesApprobateursTest.class.getResourceAsStream("/defar/suivi-achats/modele.json")) {
            modele = (Map<String, Object>) modifiable(Json.lire(flux));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        Map<String, Object> chef = (Map<String, Object>) ((Map<String, Object>) modele.get("roles")).get("chef-service");
        chef.put("includes", List.of("achats:responsable"));
        Map<String, Object> rolesDeModule = (Map<String, Object>) modele.get("moduleRoles");
        for (String role : List.of("achats:responsable", "achats:acheteur")) {
            ((Map<String, Object>) ((Map<String, Object>) rolesDeModule.get(role)).get("entities")).remove("achats:DemandeAchat");
        }
        return ChargeurModele.charger(new ByteArrayInputStream(Json.ecrire(modele).getBytes(StandardCharsets.UTF_8)));
    }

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
}
