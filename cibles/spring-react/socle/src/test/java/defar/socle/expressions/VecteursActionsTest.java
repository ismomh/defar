package defar.socle.expressions;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;

import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

import defar.socle.json.Json;
import defar.socle.vecteurs.Vecteurs;

/**
 * Conformité des expressions écrites dans une action en phrases ({@code self}, {@code found}) : tous les vecteurs de
 * {@code tests/vecteurs/actions.json}, les mêmes que rejoue la référence.
 */
class VecteursActionsTest {

    @TestFactory
    Stream<DynamicTest> expressions() {
        return Vecteurs.lire("actions.json", "expressions").stream()
                .map(vecteur -> DynamicTest.dynamicTest((String) vecteur.get("nom"), () -> rejouer(vecteur)));
    }

    private static void rejouer(Map<String, Object> vecteur) {
        if (Boolean.TRUE.equals(vecteur.get("erreur"))) {
            assertThrows(ErreurEvaluation.class, () -> evaluer(vecteur));
            return;
        }
        Object obtenu = evaluer(vecteur);
        assertTrue(Vecteurs.memeJson(vecteur.get("attendu"), obtenu),
                () -> "attendu " + Json.ecrire(vecteur.get("attendu")) + ", obtenu " + Json.ecrire(obtenu));
    }

    private static Object evaluer(Map<String, Object> vecteur) {
        return Evaluateur.evaluer(vecteur.get("expr"), Vecteurs.contexte(vecteur, vecteur.get("donnees")));
    }

    /** Une expression contrôlée dans une action reste refusée hors d'une action, et inversement. */
    @Test
    void leControleDistingueDansEtHorsDUneAction() {
        Expression trouvee = Expression.de(Map.of("found", "ligne"));
        Contexte action = Contexte.de(null).avecAction(new Contexte.ActionEnCours(Map.of(), Map.of("ligne", "l1")));
        assertEquals("l1", Evaluateur.evaluer(trouvee, action));
        assertEquals(Operateurs.MESSAGE_TROUVEE, assertThrows(ErreurEvaluation.class, () -> Evaluateur.evaluer(trouvee, Contexte.de(null))).getMessage());
    }

    /** Dans une action, « self » relève de {@code actions/1} ; ailleurs, et pour les autres mots, de {@code expressions/2}. */
    @Test
    void motsDuModele() {
        Map<String, Object> modele = Map.of("actions", Map.of("m:a", Map.of("steps", Map.of("self", "total"))), "rules", Map.of());
        assertEquals(Set.of(), Operateurs.motsDuModele(modele));
        assertEquals(Set.of("self"), Operateurs.motsDuModele(Map.of("rules", Map.of("self", "total"))));
    }
}
