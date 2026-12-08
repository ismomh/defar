package defar.socle.json;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

import org.junit.jupiter.api.Test;

/**
 * Blancs de la référence (relecture adverse de dotnet-react, « LignesSansDoublon et les blancs Unicode ») :
 * la liste attendue est celle que donne {@code /\s/} de JavaScript sur tout le plan multilingue de base
 * ({@code node -e} sur les caractères U+0000 à U+FFFF), qui est aussi celle de {@code trim()}.
 */
class BlancsTest {

    private static final List<Integer> REFERENCE = List.of(0x0009, 0x000A, 0x000B, 0x000C, 0x000D, 0x0020, 0x00A0, 0x1680, 0x2000, 0x2001,
            0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200A, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF);

    @Test
    void lesBlancsSontExactementCeuxDeJavaScript() {
        List<Integer> blancs = new ArrayList<>();
        List<Integer> classe = new ArrayList<>();
        Pattern motif = Pattern.compile("[" + Blancs.CLASSE + "]");
        for (int c = 0; c <= 0xFFFF; c++) {
            if (Blancs.estBlanc((char) c)) {
                blancs.add(c);
            }
            if (motif.matcher(String.valueOf((char) c)).matches()) {
                classe.add(c);
            }
        }
        assertEquals(REFERENCE, blancs);
        assertEquals(REFERENCE, classe, "la classe d'expression rationnelle dit la même chose");
    }

    @Test
    void sansBlancsAutourEstLeTrimDeJavaScript() {
        assertEquals("Ramette A4", Blancs.sansBlancsAutour("  Ramette A4﻿　"));
        assertEquals("\u0085x\u001C", Blancs.sansBlancsAutour(" \u0085x\u001C "), "U+0085 et U+001C ne sont pas des blancs pour JavaScript");
        assertEquals("", Blancs.sansBlancsAutour("  "));
        assertEquals(null, Blancs.sansBlancsAutour(null));
        assertTrue(Blancs.estVideOuBlanc("  "));
        assertFalse(Blancs.estVideOuBlanc("᠎"), "U+180E n'est plus un blanc depuis Unicode 6.3");
    }
}
