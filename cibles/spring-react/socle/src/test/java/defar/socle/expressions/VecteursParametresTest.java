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
 * Conformité de l'opérateur {@code setting} (paramètres applicatifs, capacité {@code settings/1}) : tous les
 * vecteurs de {@code tests/vecteurs/parametres.json}, évalués en mémoire (les filtres sont aussi rejoués en
 * base par {@code VecteursFiltresSqlTest}). Un vecteur peut porter un registre de règles ({@code regles} : nom
 * → expression), pour le passage d'un paramètre en paramètre de règle ; une règle s'évalue avec les
 * paramètres reçus, dans le même contexte.
 */
class VecteursParametresTest {

    @TestFactory
    Stream<DynamicTest> expressions() {
        return Vecteurs.lire("parametres.json", "expressions").stream()
                .map(vecteur -> DynamicTest.dynamicTest((String) vecteur.get("nom"), () -> rejouer(vecteur)));
    }

    private static void rejouer(Map<String, Object> vecteur) {
        if (Boolean.TRUE.equals(vecteur.get("erreur"))) {
            assertThrows(RuntimeException.class, () -> evaluer(vecteur));
            return;
        }
        assertTrue(vecteur.containsKey("attendu"), "vecteur sans « attendu » ni « erreur »");
        Object obtenu = evaluer(vecteur);
        assertTrue(Vecteurs.memeJson(vecteur.get("attendu"), obtenu),
                () -> "attendu " + Json.ecrire(vecteur.get("attendu")) + ", obtenu " + Json.ecrire(obtenu));
    }

    @SuppressWarnings("unchecked")
    private static Object evaluer(Map<String, Object> vecteur) {
        Contexte contexte = Vecteurs.contexte(vecteur, vecteur.get("donnees"));
        if (vecteur.get("regles") instanceof Map<?, ?> regles) {
            contexte = contexte.avecRegles((nom, params, ctx) -> {
                if (!regles.containsKey(nom)) {
                    throw new IllegalArgumentException("règle inconnue : " + nom);
                }
                return Evaluateur.evaluer(regles.get(nom), ctx.avecParams(params));
            });
        }
        return Evaluateur.evaluer(vecteur.get("expr"), contexte);
    }

    @TestFactory
    Stream<DynamicTest> filtresEnMemoire() {
        return Vecteurs.lire("parametres.json", "filtres").stream()
                .map(cas -> DynamicTest.dynamicTest((String) cas.get("nom"), () -> filtrer(cas)));
    }

    @SuppressWarnings("unchecked")
    private static void filtrer(Map<String, Object> cas) {
        assertEquals(List.of(), SousEnsembleTraduisible.operateursNonTraduisibles(cas.get("filtre")), "filtre hors du sous-ensemble traduisible");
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

    /** Codes et messages des erreurs, les mêmes que ceux de l'évaluateur de référence (tests/evaluation.test.js). */
    @Test
    void unNomAbsentLeveParametreApplicatifInconnuUnArgumentNonLitteralAriteOperateur() {
        ErreurEvaluation absent = assertThrows(ErreurEvaluation.class,
                () -> Evaluateur.evaluer(Map.of("setting", "conges:inconnu"), Contexte.de(null).avecParametresApplicatifs(Map.of("conges:seuil", 1))));
        assertEquals(ErreurEvaluation.PARAMETRE_APPLICATIF_INCONNU, absent.code());
        assertEquals("le paramètre applicatif « conges:inconnu » n'est pas connu du modèle", absent.getMessage());
        ErreurEvaluation sansContexte = assertThrows(ErreurEvaluation.class, () -> Evaluateur.evaluer(Map.of("setting", "conges:seuil"), Contexte.de(null)));
        assertEquals(ErreurEvaluation.PARAMETRE_APPLICATIF_INCONNU, sansContexte.code());
        assertEquals("le paramètre applicatif « conges:seuil » n'est pas connu du contexte d'évaluation (parametresApplicatifs)", sansContexte.getMessage());
        ErreurEvaluation calcule = assertThrows(ErreurEvaluation.class, () -> Evaluateur.evaluer(Map.of("setting", Map.of("var", "nom")),
                Contexte.de(Map.of("nom", "conges:seuil")).avecParametresApplicatifs(Map.of("conges:seuil", 1))));
        assertEquals(ErreurEvaluation.ARITE_OPERATEUR, calcule.code());
        assertEquals(Evaluateur.MESSAGE_PARAMETRE, calcule.getMessage());
        // Le contrôle d'ensemble refuse l'argument non littéral même dans une branche qui ne serait pas évaluée.
        ErreurEvaluation brancheMorte = assertThrows(ErreurEvaluation.class,
                () -> Evaluateur.evaluer(Map.of("if", List.of(false, Map.of("setting", List.of("a", "b")), 1)), Contexte.de(null)));
        assertEquals(ErreurEvaluation.ARITE_OPERATEUR, brancheMorte.code());
        assertEquals(List.of("if", 1), brancheMorte.chemin());
    }

    /** Un nom écrit en clair est traduisible ; un nom calculé ne l'est pas (la valeur se lie avant la requête). */
    @Test
    void leSousEnsembleTraduisibleAdmetUnNomEcritEnClair() {
        assertEquals(List.of(), SousEnsembleTraduisible.operateursNonTraduisibles(Map.of(">", List.of(Map.of("var", "jours"), Map.of("setting", "conges:seuil")))));
        assertEquals("setting", SousEnsembleTraduisible.operateursNonTraduisibles(Map.of("setting", Map.of("var", "nom"))).get(0).op());
    }
}
