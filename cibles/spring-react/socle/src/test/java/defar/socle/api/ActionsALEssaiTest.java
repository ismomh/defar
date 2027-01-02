package defar.socle.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;

import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.Modele;
import defar.socle.vecteurs.Vecteurs;

/**
 * Actions métier en phrases : chaque suite d'étapes de {@code defar/actions-salles/cas.json} est jouée par l'API et rend ce
 * qu'a rendu le moteur de référence ({@code outils/modeles-actions.mjs}) : réponses, fiches, historique, échecs.
 */
class ActionsALEssaiTest {

    @TestFactory
    @SuppressWarnings("unchecked")
    Stream<DynamicTest> commeLaReference() {
        return ((List<Map<String, Object>>) lire("actions-salles/cas.json")).stream()
                .map(cas -> DynamicTest.dynamicTest((String) cas.get("nom"), () -> jouer(cas)));
    }

    @SuppressWarnings("unchecked")
    private static void jouer(Map<String, Object> cas) {
        try (SocleDeTest socle = SocleDeTest.de("actions-salles", avecActions("actions-salles", cas.get("actions")), new Ilots(List.of()))) {
            Map<String, String> gardes = new LinkedHashMap<>();
            for (Map<String, Object> r : (List<Map<String, Object>>) cas.get("requetes")) {
                String chemin = ((String) r.get("chemin")).replace("{r}", gardes.getOrDefault("r", "{r}"));
                Map<String, Object> corps = r.get("corps") == null ? null : new LinkedHashMap<>((Map<String, Object>) r.get("corps"));
                if (corps != null) {
                    corps.replaceAll((nom, valeur) -> valeur instanceof String s && s.startsWith("@") ? socle.id(s.substring(1, s.indexOf('/')), s.substring(s.indexOf('/') + 1)) : valeur);
                }
                Reponse reponse = socle.appeler((String) r.get("methode"), chemin, (String) r.get("persona"), corps,
                        r.get("requete") == null ? Map.of() : (Map<String, String>) r.get("requete"));
                if (r.get("garder") instanceof String nom) {
                    Object fiche = r.get("choisir") == null ? reponse.corps() : SocleDeTest.items(reponse).stream()
                            .filter(x -> r.get("choisir").equals(((Map<?, ?>) x).get("objet"))).findFirst().orElseThrow();
                    gardes.put(nom, (String) ((Map<?, ?>) fiche).get("id"));
                }
                Map<String, Object> attendu = (Map<String, Object>) r.get("attendu");
                assertEquals(((Number) attendu.get("statut")).intValue(), reponse.statut(), () -> chemin + " : " + Json.ecrire(reponse.corps()));
                Object obtenu = reduire(reponse.corps(), (List<String>) r.get("voir"));
                assertTrue(Vecteurs.memeJson(attendu.get("corps"), obtenu),
                        () -> chemin + "\nattendu " + Json.ecrire(attendu.get("corps")) + "\nobtenu  " + Json.ecrire(obtenu));
            }
        }
    }

    /** Ce que l'on compare d'une réponse : les champs nommés, de chaque élément pour une liste. */
    private static Object reduire(Object corps, List<String> voir) {
        if (corps instanceof Map<?, ?> m && m.get("items") instanceof List<?> items) {
            return items.stream().map(x -> reduire(x, voir)).toList();
        }
        Map<String, Object> sortie = new LinkedHashMap<>();
        for (String chemin : voir) {
            Object valeur = corps;
            for (String segment : chemin.split("\\.")) {
                valeur = valeur instanceof Map<?, ?> m ? m.get(segment) : null;
            }
            sortie.put(chemin, valeur);
        }
        return sortie;
    }

    /** Modèle de test dont les actions sont remplacées. */
    @SuppressWarnings("unchecked")
    static Modele avecActions(String projet, Object actions) {
        Map<String, Object> modele = new LinkedHashMap<>((Map<String, Object>) lire(projet + "/modele.json"));
        modele.put("actions", actions);
        return modele(modele);
    }

    static Modele modele(Map<String, Object> modele) {
        return ChargeurModele.charger(new ByteArrayInputStream(Json.ecrire(modele).getBytes(StandardCharsets.UTF_8)));
    }

    static Object lire(String ressource) {
        try (InputStream flux = ActionsALEssaiTest.class.getResourceAsStream("/defar/" + ressource)) {
            return Json.lire(new String(flux.readAllBytes(), StandardCharsets.UTF_8));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
