package defar.socle.api;

import static defar.socle.api.SocleDeTest.items;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import defar.socle.ilots.Ilots;
import defar.socle.json.Json;

/**
 * Ce que la tenue en charge demande au socle (docs/tenue-en-charge.md), sans mesurer de durée : le nombre de requêtes
 * d'une page ne dépend pas de sa longueur, et les compteurs et les pages calculés en base disent la même chose que la
 * liste entière. Les durées sont mesurées par {@code outils/banc-charge}.
 */
class TenueEnChargeTest {

    private static final String R = "/api/data/reservations/Reservation";
    private static final int DEMANDES = 12;

    private static SocleDeTest socle;

    /** Douze réservations d'Awa, soumises : douze circuits ouverts, douze tâches et douze notifications pour Moussa. */
    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.gestionSalles(new Ilots(List.of(new ProcessusTest.Responsable(), new ProcessusTest.Liberer())));
        String baobab = socle.id("reservations:Salle", "Baobab");
        for (int i = 0; i < DEMANDES; i++) {
            Map<String, Object> corps = new LinkedHashMap<>();
            corps.put("objet", "Charge " + i);
            corps.put("debut", "2027-01-" + (11 + i) + "T09:00");
            corps.put("fin", "2027-01-" + (11 + i) + "T10:00");
            corps.put("participants", 4);
            corps.put("salle", baobab);
            Reponse creee = socle.appeler("POST", R, "awa", corps);
            assertEquals(201, creee.statut(), () -> Json.ecrire(creee.corps()));
            Reponse soumise = socle.appeler("POST", R + "/" + valeur(creee, "id") + "/transitions/soumettre", "awa", null);
            assertEquals(200, soumise.statut(), () -> Json.ecrire(soumise.corps()));
        }
    }

    @AfterAll
    static void arreter() {
        if (socle != null) {
            socle.close();
        }
    }

    private static Reponse page(String chemin, String persona, int page, int taille) {
        Reponse reponse = socle.lire(chemin, persona, Map.of("page", String.valueOf(page), "size", String.valueOf(taille)));
        assertEquals(200, reponse.statut(), () -> Json.ecrire(reponse.corps()));
        return reponse;
    }

    private static int total(Reponse reponse) {
        return ((Number) valeur(reponse, "total")).intValue();
    }

    /** Requêtes d'une page de {@code taille} lignes, qui en rend bien autant. */
    private static List<String> requetes(String chemin, String persona, int taille) {
        SocleDeTest.REQUETES.clear();
        assertEquals(taille, items(page(chemin, persona, 1, taille)).size());
        return List.copyOf(SocleDeTest.REQUETES);
    }

    @Test
    void leNombreDeRequetesDUnePageNeDependPasDeSaLongueur() {
        for (String chemin : List.of(R, "/api/tasks", "/api/notifications")) {
            List<String> courte = requetes(chemin, "moussa", 3);
            List<String> longue = requetes(chemin, "moussa", DEMANDES);
            assertTrue(!courte.isEmpty(), "les requêtes sont comptées");
            assertEquals(courte.size(), longue.size(), () -> chemin + " :\n" + String.join("\n", longue));
        }
    }

    /** Une page lue avec ses liens et ses circuits préparés d'avance rend, ligne à ligne, ce que rend la fiche. */
    @Test
    void uneLigneDeListeDitLaMemeChoseQueLaFiche() {
        for (Object ligne : items(page(R, "moussa", 1, DEMANDES))) {
            Map<?, ?> fiche = (Map<?, ?>) socle.lire(R + "/" + valeur(ligne, "id"), "moussa").corps();
            Map<?, ?> resume = (Map<?, ?>) ligne;
            for (Object cle : resume.keySet()) {
                assertEquals(Json.ecrire(fiche.get(cle)), Json.ecrire(resume.get(cle)), () -> cle + " de " + resume.get("objet"));
            }
        }
    }

    @Test
    void lesCompteursEtLesPagesDisentLaMemeChoseQueLaListeEntiere() {
        for (String chemin : List.of("/api/tasks", "/api/notifications")) {
            Reponse entiere = page(chemin, "moussa", 1, 200);
            int nombre = items(entiere).size();
            assertTrue(nombre >= DEMANDES, chemin);
            assertEquals(nombre, total(entiere), chemin);
            assertEquals(nombre, ((Number) valeur(socle.lire(chemin + "/count", "moussa"), "count")).intValue(), chemin);
            List<Object> parPages = new ArrayList<>();
            for (int p = 1; p <= nombre / 5 + 1; p++) {
                Reponse reponse = page(chemin, "moussa", p, 5);
                assertEquals(nombre, total(reponse), chemin);
                parPages.addAll(items(reponse));
            }
            assertEquals(Json.ecrire(items(entiere)), Json.ecrire(parPages), chemin);
            assertEquals(List.of(), items(page(chemin, "moussa", 99, 5)), chemin);
        }
    }

    /** Awa, qui a déposé les demandes, n'a rien à décider. */
    @Test
    void lesTachesDUnePersonneNeSontPasCellesDUneAutre() {
        assertEquals(0, ((Number) valeur(socle.lire("/api/tasks/count", "awa"), "count")).intValue());
        assertEquals(List.of(), items(page("/api/tasks", "awa", 1, 20)));
    }

    /** Une page se cherche depuis le bout le plus proche : toutes les pages, mises bout à bout, redonnent la liste entière, triée ou non. */
    @Test
    void lesPagesDUneListeSeSuiventDansLOrdreDeLaListeEntiere() {
        for (String tri : List.of("", "objet", "-debut", "salle,-objet", "commentaire", "recherche")) {
            Map<String, String> requete = tri.isEmpty() ? Map.of() : "recherche".equals(tri) ? Map.of("q", "charge") : Map.of("sort", tri);
            Map<String, String> tout = new LinkedHashMap<>(requete);
            tout.put("size", "200");
            Reponse entiere = socle.lire(R, "fatou", tout);
            List<Object> parPages = new ArrayList<>();
            for (int p = 1; p <= total(entiere) / 5 + 1; p++) {
                Map<String, String> une = new LinkedHashMap<>(requete);
                une.put("size", "5");
                une.put("page", String.valueOf(p));
                parPages.addAll(items(socle.lire(R, "fatou", une)));
            }
            assertTrue(parPages.size() >= DEMANDES, tri);
            assertEquals(total(entiere), parPages.size(), tri);
            assertEquals(Json.ecrire(items(entiere)), Json.ecrire(parPages), "tri « " + tri + " »");
        }
    }
}
