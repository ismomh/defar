package defar.socle.expressions;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

import defar.socle.json.Json;

/**
 * Filtres de fenêtre d'un calendrier ({@code tests/vecteurs/calendrier.json}, listes {@code filtres} et
 * {@code requetes} ; docs/contrat-api.md, « Calendrier ») : le socle n'a pas d'appel propre au calendrier,
 * il reçoit ces filtres par la liste. Chacun doit rester dans le sous-ensemble traduisible, et ses bornes
 * d'instant écrites sans décalage se lisent dans le fuseau de l'application (fin d'une date incluse, fin d'une
 * date-heure exclue). La traduction en SQL des bornes sans décalage est vérifiée par les cas « instant sans
 * décalage » de {@code filtres.json} ({@code VecteursFiltresSqlTest}).
 */
class VecteursCalendrierTest {

    @SuppressWarnings("unchecked")
    private static Map<String, List<Map<String, Object>>> vecteurs() {
        return (Map<String, List<Map<String, Object>>>) Json.lire(Path.of("..", "..", "..", "tests", "vecteurs", "calendrier.json"));
    }

    /** Filtre attendu d'un vecteur nommé de la liste {@code filtres}. */
    private static Object filtre(String nom) {
        return vecteurs().get("filtres").stream().filter(v -> nom.equals(v.get("nom"))).findFirst().orElseThrow().get("attendu");
    }

    /** Un appel de règle ({@code { "rule": … }}) vaut vrai : la règle du composant est contrôlée ailleurs. */
    private static Object sansRegle(Object expr) {
        if (expr instanceof List<?> liste) {
            return liste.stream().map(VecteursCalendrierTest::sansRegle).toList();
        }
        if (expr instanceof Map<?, ?> objet) {
            if (objet.containsKey("rule")) {
                return Boolean.TRUE;
            }
            Map<String, Object> copie = new LinkedHashMap<>();
            objet.forEach((op, args) -> copie.put((String) op, sansRegle(args)));
            return copie;
        }
        return expr;
    }

    @TestFactory
    Stream<DynamicTest> chaqueFiltreResteTraduisible() {
        Map<String, List<Map<String, Object>>> v = vecteurs();
        List<DynamicTest> tests = new ArrayList<>();
        for (Map<String, Object> f : v.get("filtres")) {
            tests.add(DynamicTest.dynamicTest((String) f.get("nom"),
                    () -> assertEquals(List.of(), SousEnsembleTraduisible.operateursNonTraduisibles(sansRegle(f.get("attendu"))))));
        }
        for (Map<String, Object> r : v.get("requetes")) {
            Object attendu = ((Map<?, ?>) r.get("attendu")).get("filter");
            tests.add(DynamicTest.dynamicTest((String) r.get("nom"),
                    () -> assertEquals(List.of(), SousEnsembleTraduisible.operateursNonTraduisibles(sansRegle(attendu)))));
        }
        assertTrue(tests.size() > 7);
        return tests.stream();
    }

    private static boolean dans(Object filtre, Map<String, Object> donnees, String fuseau) {
        return Valeurs.estVrai(Evaluateur.evaluer(filtre, new Contexte(donnees, null, Instant.parse("2027-01-04T08:00:00Z"), Temps.fuseau(fuseau), null, null, null)));
    }

    private static Map<String, Object> periode(String nomDebut, Object debut, String nomFin, Object fin) {
        Map<String, Object> donnees = new LinkedHashMap<>();
        donnees.put(nomDebut, debut);
        donnees.put(nomFin, fin);
        return donnees;
    }

    @Test
    void datesFinIncluse() {
        Object f = filtre("filtre : dates, fin obligatoire");
        assertEquals(false, dans(f, periode("dateDebut", "2026-12-21", "dateFin", "2026-12-31"), "Africa/Dakar"));
        assertEquals(true, dans(f, periode("dateDebut", "2026-12-28", "dateFin", "2027-01-01"), "Africa/Dakar"));
        assertEquals(true, dans(f, periode("dateDebut", "2027-01-31", "dateFin", "2027-02-02"), "Africa/Dakar"));
        assertEquals(false, dans(f, periode("dateDebut", "2027-02-01", "dateFin", "2027-02-02"), "Africa/Dakar"));
    }

    @Test
    void datesHeuresFinExclueBornesDansLeFuseau() {
        Object f = filtre("filtre : dates-heures, fin obligatoire (bornes en heure locale, sans décalage)");
        assertEquals(false, dans(f, periode("debut", "2027-01-03T22:00:00Z", "fin", "2027-01-04T00:00:00Z"), "Africa/Dakar"));
        assertEquals(true, dans(f, periode("debut", "2027-01-03T23:00:00Z", "fin", "2027-01-04T01:00:00Z"), "Africa/Dakar"));
        assertEquals(true, dans(f, periode("debut", "2027-01-10T23:00:00Z", "fin", "2027-01-11T02:00:00Z"), "Africa/Dakar"));
        assertEquals(false, dans(f, periode("debut", "2027-01-11T00:00:00Z", "fin", "2027-01-11T01:00:00Z"), "Africa/Dakar"));
        // À Porto-Novo (UTC+1), minuit du 4 janvier est 23:00 UTC le 3.
        assertEquals(true, dans(f, periode("debut", "2027-01-03T22:00:00Z", "fin", "2027-01-03T23:30:00Z"), "Africa/Porto-Novo"));
        assertEquals(false, dans(f, periode("debut", "2027-01-03T22:00:00Z", "fin", "2027-01-03T23:30:00Z"), "Africa/Dakar"));
    }

    @Test
    void finFacultativeUnJourOuUnInstant() {
        Object f = filtre("filtre : dates, fin facultative");
        assertEquals(true, dans(f, periode("dateDebut", "2027-01-05", "dateFin", null), "Africa/Dakar"));
        assertEquals(false, dans(f, periode("dateDebut", "2026-12-02", "dateFin", null), "Africa/Dakar"));
        Object g = filtre("filtre : dates-heures, fin facultative");
        assertEquals(true, dans(g, periode("debut", "2027-01-04T00:00:00Z", "fin", null), "Africa/Dakar"));
        assertEquals(false, dans(g, periode("debut", "2027-01-03T23:59:59Z", "fin", null), "Africa/Dakar"));
    }
}
