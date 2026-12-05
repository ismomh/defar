package defar.socle.expressions;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;

import defar.socle.json.Json;
import defar.socle.vecteurs.Vecteurs;

/**
 * Conformité de l'évaluateur : tous les vecteurs de {@code tests/vecteurs/expressions.json}, et tous ceux
 * de {@code tests/vecteurs/filtres.json} évalués en mémoire. Un test par vecteur, aucun n'est écarté.
 */
class VecteursExpressionsTest {

    @TestFactory
    Stream<DynamicTest> expressions() {
        return Vecteurs.lire("expressions.json").stream()
                .map(vecteur -> DynamicTest.dynamicTest((String) vecteur.get("nom"), () -> rejouer(vecteur)));
    }

    private static void rejouer(Map<String, Object> vecteur) {
        if (Boolean.TRUE.equals(vecteur.get("erreur"))) {
            // Ni le code ni le message ne sont comparés : l'évaluation doit seulement échouer.
            assertThrows(RuntimeException.class, () -> evaluer(vecteur));
            return;
        }
        assertTrue(vecteur.containsKey("attendu"), "vecteur sans « attendu » ni « erreur »");
        Object obtenu = evaluer(vecteur);
        assertTrue(Vecteurs.memeJson(vecteur.get("attendu"), obtenu),
                () -> "attendu " + Json.ecrire(vecteur.get("attendu")) + ", obtenu " + Json.ecrire(obtenu));
    }

    private static Object evaluer(Map<String, Object> vecteur) {
        return Evaluateur.evaluer(vecteur.get("expr"), Vecteurs.contexte(vecteur, vecteur.get("donnees")));
    }

    @TestFactory
    Stream<DynamicTest> filtresEnMemoire() {
        return Vecteurs.lire("filtres.json").stream()
                .map(cas -> DynamicTest.dynamicTest((String) cas.get("nom"), () -> filtrer(cas)));
    }

    @SuppressWarnings("unchecked")
    private static void filtrer(Map<String, Object> cas) {
        Expression filtre = Expression.de(cas.get("filtre"));
        List<Object> retenus = new ArrayList<>();
        for (Map<String, Object> enregistrement : (List<Map<String, Object>>) cas.get("enregistrements")) {
            if (Valeurs.estVrai(Evaluateur.evaluer(filtre, Vecteurs.contexte(cas, enregistrement)))) {
                retenus.add(enregistrement.get("id"));
            }
        }
        assertTrue(Vecteurs.memeJson(cas.get("attendus"), retenus),
                () -> "attendus " + Json.ecrire(cas.get("attendus")) + ", retenus " + Json.ecrire(retenus));
    }
}
