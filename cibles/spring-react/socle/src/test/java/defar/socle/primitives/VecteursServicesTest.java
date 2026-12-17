package defar.socle.primitives;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.nio.file.Path;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;

import defar.socle.json.Json;
import defar.socle.vecteurs.Vecteurs;

/**
 * Vecteurs des services ({@code tests/vecteurs/services.json}), les mêmes que rejoue la référence. La
 * famille « contrats » (lecture d'un contrat OpenAPI) relève de l'outillage et n'est pas rejouée ici.
 */
class VecteursServicesTest {

    @SuppressWarnings("unchecked")
    static Map<String, Object> vecteurs() {
        return (Map<String, Object>) Json.lire(Path.of("..", "..", "..", "tests", "vecteurs", "services.json"));
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> famille(Map<String, Object> v, String nom) {
        return (List<Map<String, Object>>) v.get(nom);
    }

    @SuppressWarnings("unchecked")
    @TestFactory
    Stream<DynamicTest> chaqueVecteur() {
        Map<String, Object> v = vecteurs();
        Map<String, Map<String, Object>> operations = (Map<String, Map<String, Object>>) v.get("operations");
        List<DynamicTest> tests = new ArrayList<>();
        for (Map<String, Object> x : famille(v, "valeurs")) {
            tests.add(DynamicTest.dynamicTest((String) x.get("nom"),
                    () -> assertEquals(x.get("conforme"), SchemaJson.conforme(x.get("valeur"), x.get("schema"), "").isEmpty())));
        }
        for (Map<String, Object> x : famille(v, "motifs")) {
            tests.add(DynamicTest.dynamicTest((String) x.get("nom"), () -> assertEquals(x.get("admis"), SchemaJson.motifAdmis(x.get("motif")))));
        }
        for (Map<String, Object> x : famille(v, "issues")) {
            tests.add(DynamicTest.dynamicTest((String) x.get("nom"), () -> {
                Map<String, Object> options = (Map<String, Object>) x.getOrDefault("options", Map.of());
                String c = Reponses.categorie((Map<String, Object>) x.get("resultat"), Boolean.TRUE.equals(options.get("oauth2")),
                        Boolean.TRUE.equals(options.get("renouvele")));
                assertEquals(x.get("categorie"), c);
                if (x.get("issue") != null) {
                    assertEquals(x.get("issue"), Reponses.issue(c, ((Number) x.get("tentative")).intValue(), ((Number) x.get("retries")).intValue()));
                }
            }));
        }
        for (Map<String, Object> x : famille(v, "delais")) {
            tests.add(DynamicTest.dynamicTest((String) x.get("nom"),
                    () -> assertEquals(((Number) x.get("ms")).longValue(), Reponses.delaiApres(((Number) x.get("tentative")).intValue()))));
        }
        for (Map<String, Object> x : famille(v, "encodages")) {
            tests.add(DynamicTest.dynamicTest((String) x.get("nom"), () -> {
                if (Boolean.TRUE.equals(x.get("erreur"))) {
                    assertThrows(RequeteSortante.TexteMalForme.class, () -> RequeteSortante.encoder((String) x.get("texte")));
                } else {
                    assertEquals(x.get("attendu"), RequeteSortante.encoder((String) x.get("texte")));
                }
            }));
        }
        for (Map<String, Object> x : famille(v, "jonctions")) {
            tests.add(DynamicTest.dynamicTest((String) x.get("nom"),
                    () -> assertEquals(x.get("attendu"), RequeteSortante.joindre((String) x.get("base"), (String) x.get("chemin")))));
        }
        for (Map<String, Object> x : famille(v, "requetes")) {
            tests.add(DynamicTest.dynamicTest((String) x.get("nom"), () -> {
                RequeteSortante.Construction r = RequeteSortante.construire(operations.get(x.get("operation")),
                        (Map<String, Object>) x.get("valeurs"), ZoneId.of((String) x.getOrDefault("fuseau", "UTC")));
                if (Boolean.TRUE.equals(x.get("refus"))) {
                    assertNotNull(r.problemes(), "refus attendu, requête " + r.requete());
                    assertFalse(r.problemes().isEmpty());
                } else {
                    assertNull(r.problemes(), () -> String.valueOf(r.problemes()));
                    Map<String, Object> attendu = (Map<String, Object>) x.get("attendu");
                    assertEquals(attendu.get("method"), r.requete().methode());
                    assertEquals(attendu.get("path"), r.requete().chemin());
                    assertTrue(Vecteurs.memeJson(attendu.get("body"), r.requete().corps()), () -> "corps " + Json.ecrire(r.requete().corps()));
                }
            }));
        }
        for (Map<String, Object> x : famille(v, "simulations")) {
            tests.add(DynamicTest.dynamicTest((String) x.get("nom"), () -> {
                Map<String, Object> requete = (Map<String, Object>) x.get("requete");
                Map<String, Object> obtenu = Reponses.simuler(x.get("simulation"), ((Number) x.get("tentative")).intValue(),
                        operations.get(x.get("operation")), requete.get("body"));
                assertTrue(Vecteurs.memeJson(x.get("attendu"), obtenu), () -> Json.ecrire(obtenu));
            }));
        }
        for (Map<String, Object> x : famille(v, "pointeurs")) {
            tests.add(DynamicTest.dynamicTest((String) x.get("nom"), () -> {
                Object obtenu = Reponses.pointeur(x.get("document"), x.get("chemin"));
                if (Boolean.TRUE.equals(x.get("absent"))) {
                    assertSame(Reponses.ABSENT, obtenu);
                } else {
                    assertTrue(Vecteurs.memeJson(x.get("attendu"), obtenu), () -> String.valueOf(obtenu));
                }
            }));
        }
        for (Map<String, Object> x : famille(v, "conversions")) {
            tests.add(DynamicTest.dynamicTest((String) x.get("nom"), () -> {
                Object obtenu = Reponses.convertir(x.get("valeur"), (String) x.get("type"));
                assertTrue(Vecteurs.memeJson(x.get("attendu"), obtenu), () -> String.valueOf(obtenu));
            }));
        }
        for (Map<String, Object> x : famille(v, "charges")) {
            tests.add(DynamicTest.dynamicTest((String) x.get("nom"), () -> {
                Object obtenu = Reponses.chargeDeSucces(x.get("corps"), (Map<String, Object>) x.get("champs"),
                        (Map<String, Object>) x.get("correspondance"));
                assertTrue(Vecteurs.memeJson(x.get("attendu"), obtenu), () -> Json.ecrire(obtenu));
            }));
        }
        for (Map<String, Object> x : famille(v, "configuration")) {
            tests.add(DynamicTest.dynamicTest((String) x.get("nom"), () -> assertEquals(x.get("attendu"),
                    RequeteSortante.nomDeConfig((String) x.get("module"), (String) x.get("service"))
                            + (x.get("cle") == null ? "" : "__" + x.get("cle")))));
        }
        assertTrue(tests.size() > 150);
        return tests.stream();
    }

    @TestFactory
    Stream<DynamicTest> tropGrosSeulementPourUnSucces() {
        String gros = "x".repeat(Reponses.TAILLE_MAX_REPONSE + 1);
        Map<String, Object> operation = Map.of("method", "GET", "path", "/a");
        return Stream.of(
                DynamicTest.dynamicTest("2xx de plus de 1 Mo : tropGros", () -> assertEquals(Boolean.TRUE,
                        Reponses.simuler(Map.of("status", BigDecimal.valueOf(200), "body", gros), 1, operation, null).get("tropGros"))),
                DynamicTest.dynamicTest("4xx de plus de 1 Mo : corps non lu", () -> assertNull(
                        Reponses.simuler(Map.of("status", BigDecimal.valueOf(422), "body", gros), 1, operation, null).get("tropGros"))));
    }
}
