package defar.socle.expressions;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

import defar.socle.json.Json;
import defar.socle.vecteurs.Vecteurs;

/**
 * Ce que les vecteurs ne vérifient pas : codes, messages et chemins des erreurs, décimal exact, appel
 * des règles nommées. Les cas reprennent ceux de {@code tests/evaluation.test.js}.
 */
class EvaluateurTest {

    private static Object evaluer(String expr, Contexte contexte) {
        return Evaluateur.evaluer(Json.lire(expr), contexte);
    }

    private static Object calculer(String expr) {
        return evaluer(expr, Contexte.de(Json.lire("{\"id\":\"r1\"}")));
    }

    private static ErreurEvaluation erreurDe(String expr) {
        return assertThrows(ErreurEvaluation.class, () -> calculer(expr), expr);
    }

    private static void assertNombre(String attendu, Object obtenu) {
        assertTrue(Vecteurs.memeJson(new BigDecimal(attendu), obtenu), () -> "attendu " + attendu + ", obtenu " + obtenu);
    }

    @Test
    void operateurInconnuRefuseMemeDansUneBrancheMorte() {
        ErreurEvaluation e = erreurDe("{\"if\":[true,1,{\"heuresEntre\":[]}]}");
        assertEquals("operateur-inconnu", e.code());
        assertEquals(List.of("if", 2), e.chemin());
        assertEquals("l'opérateur « heuresEntre » n'existe ni dans JSON Logic ni dans la bibliothèque de la plateforme "
                + "(hoursBetween, daysBetween, today, now, currentUser, hasRole, workingDays, startOf, endOf, datePart, unique, normalize)", e.getMessage());
    }

    @Test
    void arite() {
        Map<String, String> cas = Map.of(
                "{\"today\":[1]}", "« today » attend 0 argument(s), 1 fourni(s)",
                "{\"hoursBetween\":[\"2027-01-11T09:00:00Z\"]}", "« hoursBetween » attend 2 argument(s), 1 fourni(s)",
                "{\"hasRole\":[]}", "« hasRole » attend 1 argument(s), 0 fourni(s)",
                "{\"==\":[1]}", "« == » attend 2 argument(s), 1 fourni(s)",
                "{\"<\":[1,2,3,4]}", "« < » attend 2 ou 3 argument(s), 4 fourni(s)",
                "{\"-\":[]}", "« - » attend 1 ou 2 argument(s), 0 fourni(s)",
                "{\"max\":[]}", "« max » attend au moins 1 argument(s), 0 fourni(s)",
                "{\"var\":[\"a\",1,2]}", "« var » attend 0 à 2 argument(s), 3 fourni(s)",
                "{\"rule\":[\"r\",null]}", "« rule » attend le nom d'une règle et, éventuellement, un objet de paramètres");
        cas.forEach((expr, message) -> {
            ErreurEvaluation e = erreurDe(expr);
            assertEquals("arite-operateur", e.code(), expr);
            assertEquals(message, e.getMessage());
            assertEquals(List.of(), e.chemin());
        });
    }

    @Test
    void operandesDuMauvaisType() {
        Map<String, String> cas = Map.ofEntries(
                Map.entry("{\"+\":[\"1\",2]}", "« + » attend des nombres, pas le texte \"1\""),
                Map.entry("{\"*\":[true,2]}", "« * » attend des nombres, pas le booléen true"),
                Map.entry("{\"min\":[1,[2]]}", "« min » attend des nombres, pas une liste"),
                Map.entry("{\"map\":[\"abc\",{\"var\":\"\"}]}", "« map » attend une liste, pas le texte \"abc\""),
                Map.entry("{\"all\":[{\"var\":\"\"},true]}", "« all » attend une liste, pas un enregistrement"),
                Map.entry("{\"cat\":[\"a\",[1]]}", "« cat » assemble des textes, des nombres et des booléens, pas une liste"),
                Map.entry("{\"substr\":[12,0]}", "« substr » attend un texte, pas le nombre 12"),
                Map.entry("{\"substr\":[\"abc\",0.5]}", "« substr » attend un début et une longueur entiers"),
                Map.entry("{\"missing_some\":[\"1\",[\"a\"]]}", "« missing_some » attend un nombre minimal de variables présentes et une liste de noms"),
                Map.entry("{\"hasRole\":[5]}", "« hasRole » attend le nom d'un rôle du module, pas 5"),
                Map.entry("{\"hoursBetween\":[\"2027-01-10\",\"2027-01-11\"]}", "« hoursBetween » attend un instant ISO 8601 (ex. « 2027-01-11T09:00:00Z »), pas \"2027-01-11\""),
                Map.entry("{\"daysBetween\":[\"2027-02-30\",\"2027-03-01\"]}", "« daysBetween » attend une date AAAA-MM-JJ ou un instant ISO 8601, pas \"2027-02-30\""));
        cas.forEach((expr, message) -> {
            ErreurEvaluation e = erreurDe(expr);
            assertEquals("type-operande", e.code(), expr);
            assertEquals(message, e.getMessage());
        });
    }

    @Test
    void nomDeVariableInvalide() {
        assertEquals("variable-invalide", erreurDe("{\"var\":{\"var\":\"champ\"}}").code());
        assertEquals("variable-invalide", erreurDe("{\"var\":[true]}").code());
        assertEquals("variable-invalide", erreurDe("{\"missing\":[1.5]}").code());
    }

    @Test
    void calculsExactsEnDecimal() {
        assertNombre("0.3", calculer("{\"+\":[0.1,0.2]}"));
        assertEquals(true, calculer("{\"==\":[{\"+\":[0.1,0.2]},0.3]}"));
        assertNombre("59.97", calculer("{\"*\":[19.99,3]}"));
        assertNombre("3", calculer("{\"/\":[0.3,0.1]}"));
        assertNombre("0", calculer("{\"%\":[1,0.1]}"));
        assertNombre("359.9982", calculer("{\"/\":[{\"*\":[1999.99,18]},100]}"));
        assertNombre("1000000000000000000001", calculer("{\"+\":[1e21,1]}"));
        assertNombre("0.3333333333333333333333333333333333", calculer("{\"/\":[1,3]}"));
        assertNull(calculer("{\"/\":[1,0]}"));
    }

    @Test
    void textes() {
        assertEquals("1000000000000000000000 0.00000015 -0.25 100 0 12.5", calculer("{\"cat\":[1e21,\" \",1.5e-7,\" \",-0.25,\" \",100,\" \",0,\" \",12.50]}"));
        String cle = "𝄞"; // clé de sol, hors du plan de base
        assertEquals(cle, calculer("{\"substr\":[\"a" + cle + "b\",1,1]}"));
        assertEquals("b", calculer("{\"substr\":[\"a" + cle + "b\",-1]}"));
        assertEquals(true, calculer("{\"<\":[\"�\",\"" + cle + "\"]}"));
    }

    @Test
    void horlogeEcriteALaMilliseconde() {
        Contexte contexte = Contexte.de(null).avecHorloge(Instant.parse("2027-01-10T23:30:00Z"));
        assertEquals("2027-01-10T23:30:00.000Z", evaluer("{\"now\":[]}", contexte));
    }

    // ---------------------------------------------------------------- règles nommées

    private static final Map<String, Object> REGLES = Map.of(
            "capaciteMax", Json.lire("{\"<=\":[{\"var\":\"participants\"},{\"var\":\"salle.capacite\"}]}"),
            "auMoins", Json.lire("{\">=\":[{\"var\":\"participants\"},{\"var\":\"seuil\"}]}"),
            "grandeReunion", Json.lire("{\"rule\":[\"auMoins\",{\"seuil\":50}]}"));

    /** Erreur d'un registre : elle porte son code, que garde l'erreur d'évaluation. */
    private static final class NonImplemente extends RuntimeException implements ErreurCodee {
        private static final long serialVersionUID = 1L;

        NonImplemente() {
            super("aucune implémentation fournie");
        }

        @Override
        public String code() {
            return "not-implemented";
        }
    }

    private final List<Map<String, Object>> appels = new ArrayList<>();

    private Object regles(String ref, Map<String, Object> params, Contexte contexte) {
        appels.add(params);
        if (ref.equals("pasDeChevauchement")) {
            throw new NonImplemente();
        }
        if (!REGLES.containsKey(ref)) {
            throw new IllegalArgumentException("règle inconnue : « " + ref + " »");
        }
        return Evaluateur.evaluer(REGLES.get(ref), contexte.avecParams(params));
    }

    private Contexte surReservation(int participants) {
        return Contexte.de(Json.lire("{\"id\":\"r1\",\"participants\":" + participants + ",\"seuil\":1,\"salle\":{\"id\":\"s1\",\"capacite\":12}}"))
                .avecRegles(this::regles);
    }

    @Test
    void regleEvalueeSurLEnregistrementCourant() {
        assertEquals(true, evaluer("{\"rule\":\"capaciteMax\"}", surReservation(8)));
        assertEquals(false, evaluer("{\"rule\":[\"capaciteMax\"]}", surReservation(15)));
        assertEquals(true, evaluer("{\"rule\":\"grandeReunion\"}", surReservation(80)));
    }

    @Test
    void parametresEvaluesAvantLAppelEtSansFuite() {
        assertEquals(true, evaluer("{\"rule\":[\"auMoins\",{\"seuil\":{\"/\":[{\"var\":\"salle.capacite\"},2]}}]}", surReservation(8)));
        assertNombre("6", appels.get(0).get("seuil"));
        // Un paramètre vide reste un paramètre : il masque l'attribut de même nom.
        assertEquals(false, evaluer("{\"rule\":[\"auMoins\",{\"seuil\":{\"var\":\"inconnu\"}}]}", surReservation(8)));
        // Après l'appel, l'appelant retrouve ses paramètres.
        Object resultat = evaluer("[{\"rule\":[\"auMoins\",{\"seuil\":5}]},{\"var\":\"seuil\"}]",
                surReservation(8).avecParams(Map.of("seuil", new BigDecimal(100))));
        assertTrue(Vecteurs.memeJson(Json.lire("[true,100]"), resultat));
    }

    @Test
    void erreursDesRegles() {
        ErreurEvaluation sansRegistre = erreurDe("{\"rule\":\"capaciteMax\"}");
        assertEquals("regle-sans-registre", sansRegistre.code());

        ErreurEvaluation nonImplemente = assertThrows(ErreurEvaluation.class, () -> evaluer("{\"rule\":\"pasDeChevauchement\"}", surReservation(8)));
        assertEquals("not-implemented", nonImplemente.code());
        assertEquals("la règle « pasDeChevauchement » a échoué : aucune implémentation fournie", nonImplemente.getMessage());
        assertInstanceOf(NonImplemente.class, nonImplemente.getCause());

        ErreurEvaluation inconnue = assertThrows(ErreurEvaluation.class, () -> evaluer("{\"rule\":\"inconnue\"}", surReservation(8)));
        assertEquals("regle-en-echec", inconnue.code());
        assertEquals("la règle « inconnue » a échoué : règle inconnue : « inconnue »", inconnue.getMessage());
    }
}
