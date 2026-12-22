package defar.socle.moteur;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.math.BigDecimal;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

import defar.socle.modele.Enumeration;
import defar.socle.vecteurs.Vecteurs;

/**
 * Conformité des valeurs canoniques et du nom du fichier d'un export : listes {@code valeurs} et {@code noms} de
 * {@code tests/vecteurs/tableau.json} (voir aussi {@code defar.socle.tableur.VecteursTableauTest}).
 */
class VecteursExportsTest {

    private static final Map<String, Enumeration> ENUMERATIONS = Map.of("m:Statut",
            new Enumeration("m:Statut", "Statut", null, List.of(new Enumeration.Valeur("OUVERT", "Ouvert")), Map.of()));

    @TestFactory
    Stream<DynamicTest> valeurs() {
        return Vecteurs.lire("tableau.json", "valeurs").stream().map(v -> DynamicTest.dynamicTest((String) v.get("nom"), () -> {
            Map<?, ?> membre = (Map<?, ?>) v.get("membre");
            Object obtenue = Exports.canonique(ENUMERATIONS, ZoneId.of((String) v.get("fuseau")),
                    new Exports.Nature((String) membre.get("type"), (String) membre.get("enum")), v.get("valeur"));
            if (v.get("canonique") instanceof BigDecimal n) {
                assertEquals(0, n.compareTo((BigDecimal) obtenue));
            } else {
                assertEquals(v.get("canonique"), obtenue);
            }
        }));
    }

    @TestFactory
    Stream<DynamicTest> noms() {
        return Vecteurs.lire("tableau.json", "noms").stream().map(v -> DynamicTest.dynamicTest("nom : " + v.get("titre"),
                () -> assertEquals(v.get("nom"), Exports.nomDuFichier((String) v.get("titre"), (String) v.get("jour"), (String) v.get("extension")))));
    }

    @Test
    void refusAuDelaDeLaBorne() {
        assertDoesNotThrow(() -> Exports.verifierLignes(20_000, Exports.LIGNES_MAX));
        Probleme refus = assertThrows(Probleme.class, () -> Exports.verifierLignes(48_312, Exports.LIGNES_MAX));
        assertEquals(422, refus.statut());
        assertEquals("export-too-large", refus.code());
        assertEquals("48\u00a0312 lignes à exporter, 20\u00a0000 au plus : ajoutez un filtre, par exemple une période", refus.getMessage());
    }
}
