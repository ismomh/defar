package defar.socle.moteur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

/**
 * Texte d'une valeur dans la recherche simple faite en mémoire : {@code String(valeur ?? '')} de JavaScript.
 * Valeurs attendues relevées avec Node ({@code String(n)}).
 */
class TexteDeRechercheTest {

    @Test
    void nombresEcritsCommeJavaScript() {
        Map<Double, String> attendus = Map.ofEntries(
                Map.entry(12.5, "12.5"), Map.entry(100.0, "100"), Map.entry(1e21, "1e+21"), Map.entry(1e-7, "1e-7"),
                Map.entry(0.000001, "0.000001"), Map.entry(-0.5, "-0.5"), Map.entry(1.5e300, "1.5e+300"),
                Map.entry(123456789012345680000.0, "123456789012345680000"), Map.entry(0.1, "0.1"),
                Map.entry(2.0 / 3, "0.6666666666666666"), Map.entry(-1e-7, "-1e-7"), Map.entry(5e-324, "5e-324"),
                Map.entry(1.7976931348623157e308, "1.7976931348623157e+308"), Map.entry(1234.5678, "1234.5678"),
                Map.entry(1e20, "100000000000000000000"), Map.entry(0.0000015, "0.0000015"), Map.entry(-0.0, "0"));
        attendus.forEach((nombre, texte) -> assertEquals(texte, Lecture.nombreEnJavaScript(nombre), String.valueOf(nombre)));
    }

    @Test
    void valeursDUneVue() {
        assertEquals("", Lecture.texteDeRecherche(null));
        assertEquals("Awa", Lecture.texteDeRecherche("Awa"));
        assertEquals("true", Lecture.texteDeRecherche(true));
        assertEquals("12.5", Lecture.texteDeRecherche(new BigDecimal("12.50")), "un décimal lu avec l'échelle de sa colonne");
        assertEquals("2027", Lecture.texteDeRecherche(BigDecimal.valueOf(2027)));
        assertNull(Lecture.texteDeRecherche(Map.of("id", "x")), "un enregistrement : rien n'y est cherché");
        assertNull(Lecture.texteDeRecherche(List.of()), "une liste d'enregistrements : rien n'y est cherché");
    }
}
