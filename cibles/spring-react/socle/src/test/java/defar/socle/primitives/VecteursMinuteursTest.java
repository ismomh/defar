package defar.socle.primitives;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Path;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;

import defar.socle.expressions.Temps;
import defar.socle.json.Json;

/** Vecteurs des minuteurs ({@code tests/vecteurs/minuteurs.json}), les mêmes que rejoue la référence. */
class VecteursMinuteursTest {

    @SuppressWarnings("unchecked")
    static Map<String, List<Map<String, Object>>> vecteurs() {
        return (Map<String, List<Map<String, Object>>>) Json.lire(Path.of("..", "..", "..", "tests", "vecteurs", "minuteurs.json"));
    }

    @SuppressWarnings("unchecked")
    @TestFactory
    Stream<DynamicTest> echeancesEtEtats() {
        Map<String, List<Map<String, Object>>> v = vecteurs();
        List<DynamicTest> tests = new ArrayList<>();
        for (Map<String, Object> e : v.get("echeances")) {
            tests.add(DynamicTest.dynamicTest((String) e.get("nom"), () -> {
                ZoneId fuseau = ZoneId.of((String) e.get("fuseau"));
                Instant instant = Instant.parse((String) e.get("instant"));
                Map<String, Object> schedule = (Map<String, Object>) e.get("schedule");
                assertEquals(e.get("derniere"), Temps.iso(Echeances.derniere(schedule, instant, fuseau)), "dernière échéance");
                assertEquals(e.get("prochaine"), Temps.iso(Echeances.prochaine(schedule, instant, fuseau)), "prochaine échéance");
            }));
        }
        for (Map<String, Object> e : v.get("etats")) {
            tests.add(DynamicTest.dynamicTest((String) e.get("nom"), () -> {
                ZoneId fuseau = ZoneId.of((String) e.get("fuseau"));
                Echeances.Etat etat = null;
                int rang = 0;
                for (Map<String, Object> etape : (List<Map<String, Object>>) e.get("etapes")) {
                    rang++;
                    Map<String, Object> minuteur = (Map<String, Object>) etape.getOrDefault("minuteur", e.get("minuteur"));
                    Map<String, Object> schedule = (Map<String, Object>) minuteur.get("schedule");
                    String empreinte = (String) minuteur.get("fingerprint");
                    Instant instant = Instant.parse((String) etape.get("instant"));
                    Boolean executer = null;
                    switch ((String) etape.get("action")) {
                        case "initialiser" -> etat = Echeances.initial(empreinte, schedule, instant, fuseau);
                        case "recaler" -> etat = Echeances.recale(etat, schedule, instant, fuseau);
                        default -> {
                            Echeances.Passage p = Echeances.apresPassage(etat, empreinte, schedule, instant, fuseau);
                            etat = p.etat();
                            executer = p.executer();
                        }
                    }
                    Map<String, Object> attendu = (Map<String, Object>) etape.get("attendu");
                    String ici = "étape " + rang + " (" + etape.get("action") + ") : ";
                    if (attendu.containsKey("executer")) {
                        assertEquals(attendu.get("executer"), executer, ici + "executer");
                    }
                    if (attendu.containsKey("fingerprint")) {
                        assertEquals(attendu.get("fingerprint"), etat.empreinte(), ici + "fingerprint");
                    }
                    if (attendu.containsKey("last")) {
                        assertEquals(attendu.get("last"), Temps.iso(etat.derniere()), ici + "last");
                    }
                    if (attendu.containsKey("runs")) {
                        assertEquals(((Number) attendu.get("runs")).intValue(), etat.executions(), ici + "runs");
                    }
                }
            }));
        }
        assertTrue(tests.size() > 20);
        return tests.stream();
    }
}
