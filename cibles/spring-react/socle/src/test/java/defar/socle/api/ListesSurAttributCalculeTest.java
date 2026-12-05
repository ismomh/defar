package defar.socle.api;

import static defar.socle.api.SocleDeTest.items;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import defar.socle.ilots.Ilots;

/**
 * Filtre et tri sur un attribut calculé ({@code duree} d'une réservation, sans colonne) : la liste est
 * filtrée et triée en mémoire après la requête, comme le fait le moteur de référence ; les droits, la
 * pagination et le total restent ceux d'une liste ordinaire.
 */
class ListesSurAttributCalculeTest {

    private static final String R = "/api/data/reservations/Reservation";
    private static SocleDeTest socle;

    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.gestionSalles(new Ilots(List.of()));
    }

    @AfterAll
    static void arreter() throws Exception {
        if (socle != null) {
            socle.close();
        }
    }

    private static List<BigDecimal> durees(Reponse reponse) {
        List<BigDecimal> durees = new ArrayList<>();
        items(reponse).forEach(item -> durees.add((BigDecimal) ((Map<?, ?>) item).get("duree")));
        return durees;
    }

    @Test
    void triDecroissantSurUnAttributCalcule() {
        List<BigDecimal> durees = durees(socle.lire(R, "fatou", Map.of("sort", "-duree,objet", "size", "200")));
        assertTrue(durees.size() >= 4, "le jeu d'essai a des réservations");
        List<BigDecimal> attendu = new ArrayList<>(durees);
        attendu.sort(Comparator.nullsLast(Comparator.<BigDecimal>reverseOrder()));
        assertEquals(attendu, durees);
    }

    @Test
    void filtreSurUnAttributCalculeAvecPagination() {
        Map<String, String> filtre = Map.of("filter", "{\">=\":[{\"var\":\"duree\"},2]}", "sort", "duree", "size", "1");
        Reponse premiere = socle.lire(R, "fatou", filtre);
        long total = ((Number) valeur(premiere, "total")).longValue();
        long attendu = durees(socle.lire(R, "fatou", Map.of("size", "200"))).stream().filter(d -> d != null && d.compareTo(BigDecimal.TWO) >= 0).count();
        assertEquals(attendu, total);
        assertEquals(1, items(premiere).size());
        assertTrue(durees(premiere).get(0).compareTo(BigDecimal.TWO) >= 0);
    }

    @Test
    void lesDroitsSAppliquentAvantLeFiltreEnMemoire() {
        // awa ne voit que ses réservations : le filtre en mémoire ne porte que sur elles.
        long siennes = ((Number) valeur(socle.lire(R, "awa", Map.of()), "total")).longValue();
        long filtrees = ((Number) valeur(socle.lire(R, "awa", Map.of("filter", "{\">=\":[{\"var\":\"duree\"},0]}")), "total")).longValue();
        assertEquals(siennes, filtrees);
    }
}
