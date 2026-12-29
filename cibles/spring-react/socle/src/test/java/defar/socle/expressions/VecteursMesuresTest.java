package defar.socle.expressions;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

import defar.socle.json.Json;
import defar.socle.vecteurs.Vecteurs;

/**
 * Conformité des mots de la capacité {@code expressions/2} ({@code measure}, {@code self}, {@code workingDays},
 * {@code startOf}, {@code endOf}, {@code datePart}, {@code unique}, {@code normalize}) : tous les vecteurs de
 * {@code tests/vecteurs/mesures.json}, évalués en mémoire (les filtres sont aussi rejoués en base par
 * {@code VecteursFiltresSqlTest}, les mesures par {@code MesuresALEssaiTest}).
 */
class VecteursMesuresTest {

    @TestFactory
    Stream<DynamicTest> expressions() {
        return Vecteurs.lire("mesures.json", "expressions").stream()
                .map(vecteur -> DynamicTest.dynamicTest((String) vecteur.get("nom"), () -> rejouer(vecteur)));
    }

    private static void rejouer(Map<String, Object> vecteur) {
        if (Boolean.TRUE.equals(vecteur.get("erreur"))) {
            assertThrows(ErreurEvaluation.class, () -> evaluer(vecteur));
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
        return Vecteurs.lire("mesures.json", "filtres").stream()
                .map(cas -> DynamicTest.dynamicTest((String) cas.get("nom"), () -> filtrer(cas)));
    }

    @SuppressWarnings("unchecked")
    private static void filtrer(Map<String, Object> cas) {
        assertEquals(List.of(), SousEnsembleTraduisible.operateursNonTraduisibles(cas.get("filtre")), "filtre hors du sous-ensemble traduisible");
        List<Object> retenus = new ArrayList<>();
        for (Map<String, Object> enregistrement : (List<Map<String, Object>>) cas.get("enregistrements")) {
            if (Valeurs.estVrai(Evaluateur.evaluer(cas.get("filtre"), Vecteurs.contexte(Map.of("contexte", contexteDuFiltre(cas)), enregistrement)))) {
                retenus.add(enregistrement.get("id"));
            }
        }
        assertEquals(cas.get("attendus"), retenus);
    }

    private static Object contexteDuFiltre(Map<String, Object> cas) {
        return cas.getOrDefault("contexte", Map.of());
    }

    /** Une date qui lit l'enregistrement ne se calcule pas avant la requête ; une mesure ne sert jamais dans un filtre. */
    @Test
    void horsDuSousEnsembleTraduisible() {
        assertEquals(List.of(new SousEnsembleTraduisible.Hors("startOf", List.of("==", 0))),
                SousEnsembleTraduisible.operateursNonTraduisibles(Json.lire("{\"==\":[{\"startOf\":[\"month\",{\"var\":\"jour\"}]},\"2027-01-01\"]}")));
        assertEquals(List.of(new SousEnsembleTraduisible.Hors("measure", List.of("<", 0))),
                SousEnsembleTraduisible.operateursNonTraduisibles(Json.lire("{\"<\":[{\"measure\":[\"count\",\"m:E\",{\"var\":\"x\"}]},3]}")));
    }

    /** Codes des erreurs, les mêmes que ceux de l'évaluateur de référence. */
    @Test
    void codesDesErreurs() {
        ErreurEvaluation sansDonnees = assertThrows(ErreurEvaluation.class,
                () -> Evaluateur.evaluer(Json.lire("{\"measure\":[\"count\",\"m:E\"]}"), Contexte.de(null)));
        assertEquals("mesure-sans-donnees", sansDonnees.code());
        ErreurEvaluation soiSeul = assertThrows(ErreurEvaluation.class, () -> Evaluateur.evaluer(Json.lire("{\"self\":\"x\"}"), Contexte.de(null)));
        assertEquals("arite-operateur", soiSeul.code());
        assertEquals(Operateurs.MESSAGE_SOI, soiSeul.getMessage());
    }
}
