package defar.socle.moteur;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.LinkedHashMap;
import java.util.Map;

import org.junit.jupiter.api.Test;

/**
 * Nombre reçu dans la requête ({@code page}, {@code size}, {@code depuis}) : lu comme {@code Number()} de la référence
 * ({@code entierLu} de {@code src/execution/commun.js}), écriture décimale ASCII seulement. {@code BigDecimal}
 * acceptait les chiffres de toute écriture (« ١٢ », « ５ », « १० ») que la référence tient pour illisibles.
 */
class NombreLuTest {

    @Test
    void seulesLesEcrituresDecimalesAsciiSontLues() {
        Map<String, Integer> attendus = new LinkedHashMap<>();
        attendus.put("١٢", 7);
        attendus.put("５", 7);
        attendus.put("१०", 7);
        attendus.put("1٢", 7);
        attendus.put("0x10", 7);
        attendus.put("Infinity", 7);
        attendus.put("", 7);
        attendus.put("0", 7);
        attendus.put(" 2 ", 2);
        attendus.put(" 2　", 2);
        attendus.put("2.9", 2);
        attendus.put("+3", 3);
        attendus.put("-3", -3);
        attendus.put(".5e1", 5);
        attendus.put("4.", 4);
        attendus.put("1e1", 10);
        attendus.put("1E+1", 10);
        attendus.put("1e400", 7);
        attendus.forEach((recu, attendu) -> assertEquals(attendu, Lecture.nombre(recu, 7), recu));
    }
}
