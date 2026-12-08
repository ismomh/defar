package defar.ilots.achats;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

import defar.socle.ilots.ContexteIlot;

/**
 * Îlot achats:rules.lignesSansDoublon, comparé à son implémentation de référence
 * ({@code implementations/reference/rules.lignesSansDoublon.js}) : mêmes blancs que le {@code \s} et le
 * {@code trim()} de JavaScript (relecture adverse de dotnet-react : l'espace insécable n'était pas un blanc ici).
 * Les résultats attendus sont ceux de la référence, rendus par node sur les mêmes désignations.
 */
class LignesSansDoublonTest {

    private static boolean valide(String... designations) {
        List<Object> lignes = new ArrayList<>();
        for (String designation : designations) {
            Map<String, Object> ligne = new HashMap<>();
            ligne.put("designation", designation);
            lignes.add(ligne);
        }
        return new LignesSansDoublon().valider(new ContexteIlot(Map.of("lignes", lignes), Map.of(), null, null, null, null, List.of()));
    }

    @Test
    void lesBlancsSontCeuxDeLaReference() {
        assertEquals(false, valide("Ramette\u00A0A4", "ramette a4"), "espace insécable");
        assertEquals(false, valide("Ramette  A4", " ramette a4 "), "espaces répétés et bords");
        assertEquals(false, valide("\u2003Ramette\u202FA4\uFEFF", "RAMETTE A4"), "cadratin, fine insécable, U+FEFF");
        assertEquals(false, valide("\u2028x\u3000y", "x y"), "séparateur de ligne, espace idéographique");
        assertEquals(true, valide("Ramette\u0085A4", "Ramette A4"), "U+0085 n'est pas un blanc pour JavaScript");
        assertEquals(true, valide("Ramette\u180EA4", "RametteA4"), "U+180E n'est plus un blanc pour JavaScript");
        assertEquals(true, valide("Ramette A4", "Ramette A5"));
    }

    @Test
    void uneDesignationAbsenteVautLeTexteVideEtSansLigneLaDemandeEstValide() {
        assertEquals(false, valide((String) null, null));
        assertEquals(true, new LignesSansDoublon().valider(new ContexteIlot(Map.of(), Map.of(), null, null, null, null, List.of())));
        assertEquals(true, valide());
        assertEquals(true, valide("seule"));
    }
}
