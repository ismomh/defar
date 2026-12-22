package defar.socle.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.junit.jupiter.api.Test;

import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.ErreurModele;

/**
 * Délais par étape (docs/contrat-api.md, « Délais par étape ») : après les mêmes demandes et les mêmes décisions, les
 * mêmes réponses et les mêmes refus que le moteur de référence ({@code defar/suivi-achats/delais.json}, écrit par
 * {@code outils/delais-de-reference.mjs}), que le calcul se fasse en SQL ou, sur un attribut calculé, en mémoire.
 */
class DelaisParEtapeTest {

    private static final Pattern NOM = Pattern.compile("/\\$([a-z]+)");

    private final Map<String, String> noms = new HashMap<>();

    private static String ressource(String chemin) throws IOException {
        try (InputStream flux = DelaisParEtapeTest.class.getResourceAsStream(chemin)) {
            return new String(flux.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    /** « $nom » : enregistrement créé sous ce nom ; « $module:Entité:clé » : celui de cette clé. */
    private Object resoudre(SocleDeTest socle, Object valeur) {
        if (valeur instanceof String texte) {
            if (texte.startsWith("$")) {
                int fin = texte.lastIndexOf(':');
                return socle.id(texte.substring(1, fin), texte.substring(fin + 1));
            }
            Matcher m = NOM.matcher(texte);
            return m.find() ? m.replaceFirst("/" + noms.get(m.group(1))) : texte;
        }
        if (valeur instanceof List<?> liste) {
            return new ArrayList<>(liste.stream().map(x -> resoudre(socle, x)).toList());
        }
        if (valeur instanceof Map<?, ?> objet) {
            Map<String, Object> resolu = new LinkedHashMap<>();
            objet.forEach((cle, x) -> resolu.put((String) cle, resoudre(socle, x)));
            return resolu;
        }
        return valeur;
    }

    /** Réponse sans les identifiants, propres à chaque moteur. */
    private static Object sansId(Object valeur) {
        if (valeur instanceof List<?> liste) {
            return liste.stream().map(DelaisParEtapeTest::sansId).toList();
        }
        if (valeur instanceof Map<?, ?> objet) {
            Map<String, Object> reste = new LinkedHashMap<>();
            objet.forEach((cle, x) -> {
                if (!"id".equals(cle)) {
                    reste.put((String) cle, sansId(x));
                }
            });
            return reste;
        }
        return valeur;
    }

    @SuppressWarnings("unchecked")
    @Test
    void memesDelaisQueLaReference() throws IOException {
        Map<String, Object> document = (Map<String, Object>) Json.lire(ressource("/defar/suivi-achats/delais.json"));
        Ilots ilots = new Ilots(List.of(new EcransModelesTest.LignesSansDoublon(), new EcransModelesTest.JoursOuvres(), new ProcessusTest.Responsable()));
        try (SocleDeTest socle = SocleDeTest.suiviAchats(ilots)) {
            for (Map<String, Object> acte : (List<Map<String, Object>>) document.get("actes")) {
                Reponse reponse = socle.appeler((String) acte.get("methode"), (String) resoudre(socle, acte.get("chemin")), (String) acte.get("persona"),
                        resoudre(socle, acte.get("corps")));
                assertTrue(reponse.statut() < 400, () -> acte.get("chemin") + " : " + Json.ecrire(reponse.corps()));
                if (acte.get("nom") != null) {
                    noms.put((String) acte.get("nom"), (String) SocleDeTest.valeur(reponse, "id"));
                }
            }
            List<Map<String, Object>> lectures = (List<Map<String, Object>>) document.get("lectures");
            assertTrue(lectures.size() > 60, "délais de référence manquants");
            List<String> ecarts = new ArrayList<>();
            for (Map<String, Object> l : lectures) {
                Reponse obtenue = socle.lire((String) l.get("chemin"), (String) l.get("persona"), (Map<String, String>) l.get("requete"));
                String attendu = l.get("statut") + " " + Json.ecrire(l.get("corps"));
                String rendu = obtenue.statut() + " " + Json.ecrire(sansId(Json.lire(Json.ecrire(obtenue.corps()))));
                if (!attendu.equals(rendu)) {
                    ecarts.add(l.get("persona") + " " + l.get("requete") + "\n  attendu " + attendu + "\n  obtenu  " + rendu);
                }
            }
            assertEquals(List.of(), ecarts, () -> String.join("\n", ecarts));
        }
    }

    @Test
    void delaisSansLaCapaciteSontRefuses() throws IOException {
        @SuppressWarnings("unchecked")
        Map<String, Object> modele = (Map<String, Object>) SocleDeTest.modifiable(Json.lire(ressource("/defar/suivi-achats/modele.json")));
        ((List<?>) modele.get("capabilities")).remove("stepDurations/1");
        ErreurModele refus = assertThrows(ErreurModele.class,
                () -> ChargeurModele.charger(new ByteArrayInputStream(Json.ecrire(modele).getBytes(StandardCharsets.UTF_8))));
        assertTrue(refus.getMessage().contains("stepDurations/1") && refus.getMessage().contains("achats:pilotage-achats"), refus.getMessage());
    }
}
