package defar.socle.tableur;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import javax.xml.parsers.DocumentBuilderFactory;

import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

import defar.socle.json.Nombres;
import defar.socle.vecteurs.Vecteurs;

/**
 * Conformité de l'écriture d'un tableau exporté (docs/conception-rapports.md, décisions R4 et R5) : les listes
 * {@code cellules}, {@code textes} et {@code csv} de {@code tests/vecteurs/tableau.json}, et la forme du classeur. Les
 * listes {@code valeurs} et {@code noms} sont rejouées par {@code defar.socle.moteur.VecteursExportsTest}.
 */
class VecteursTableauTest {

    /** Texte long d'un vecteur : {@code { debut, repete, fois, suite }}. */
    private static Object deplier(Object v) {
        if (v instanceof Map<?, ?> m && m.get("repete") instanceof String repete) {
            return (m.get("debut") == null ? "" : m.get("debut")) + repete.repeat(Nombres.decimal(m.get("fois")).intValue()) + (m.get("suite") == null ? "" : m.get("suite"));
        }
        return v;
    }

    private static Classeur.Colonne colonne(Map<?, ?> c) {
        return new Classeur.Colonne("c", c.get("label") == null ? "C" : (String) c.get("label"), (String) c.get("type"),
                c.get("scale") == null ? null : Nombres.decimal(c.get("scale")).intValue(), (String) c.get("currency"), "group".equals(c.get("kind")));
    }

    @TestFactory
    Stream<DynamicTest> cellules() {
        List<Map<String, Object>> cas = Vecteurs.lire("tableau.json", "cellules");
        assertTrue(cas.size() >= 25, "vecteurs manquants");
        return cas.stream().map(v -> DynamicTest.dynamicTest((String) v.get("nom"), () -> {
            Classeur.Cellule obtenue = Classeur.cellule(colonne((Map<?, ?>) v.get("colonne")), deplier(v.get("valeur")));
            if (!(v.get("cellule") instanceof Map<?, ?> attendue)) {
                assertNull(obtenue);
                return;
            }
            assertNotNull(obtenue);
            assertEquals(deplier(attendue.get("texte")), obtenue.texte());
            assertEquals(Boolean.TRUE.equals(attendue.get("coupe")), obtenue.coupe());
            assertEquals(attendue.get("style"), obtenue.style());
            if (attendue.get("nombre") != null) {
                assertEquals(0, Nombres.decimal(attendue.get("nombre")).compareTo(obtenue.nombre()), String.valueOf(obtenue.nombre()));
            }
        }));
    }

    @TestFactory
    Stream<DynamicTest> textes() {
        return Vecteurs.lire("tableau.json", "textes").stream().map(v -> DynamicTest.dynamicTest((String) v.get("nom"),
                () -> assertEquals(v.get("xml"), Classeur.texteXml((String) v.get("texte")))));
    }

    @SuppressWarnings("unchecked")
    @TestFactory
    Stream<DynamicTest> csv() {
        return Vecteurs.lire("tableau.json", "csv").stream().map(v -> DynamicTest.dynamicTest((String) v.get("nom"), () -> {
            Map<String, Object> tableau = (Map<String, Object>) v.get("tableau");
            List<Classeur.Colonne> colonnes = ((List<Map<?, ?>>) tableau.get("columns")).stream().map(VecteursTableauTest::colonne).toList();
            assertEquals(v.get("texte"), new String(Classeur.csv(colonnes, (List<List<Object>>) tableau.get("rows")), StandardCharsets.UTF_8));
        }));
    }

    private static Map<String, String> parties(byte[] classeur) throws IOException {
        Map<String, String> parties = new LinkedHashMap<>();
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(classeur))) {
            for (ZipEntry e = zip.getNextEntry(); e != null; e = zip.getNextEntry()) {
                parties.put(e.getName(), new String(zip.readAllBytes(), StandardCharsets.UTF_8));
            }
        }
        return parties;
    }

    @Test
    void classeurBienFormeSansFormule() throws Exception {
        List<Classeur.Colonne> colonnes = List.of(new Classeur.Colonne("a", "Texte", "text", null, null, false),
                new Classeur.Colonne("b", "Montant", "amount", 2, "XOF", false), new Classeur.Colonne("c", "Quand", "datetime", null, null, false));
        List<List<Object>> lignes = new ArrayList<>();
        for (String t : List.of("=1+1", "a\u0001b", "x".repeat(40_000), "é & <b>")) {
            lignes.add(List.of(t, new BigDecimal("1500.50"), "2027-02-03T12:00"));
        }
        int[] coupes = {-1};
        byte[] octets = Classeur.xlsx(colonnes, lignes, n -> {
            coupes[0] = n;
            return List.<String[]>of(new String[] {"Écran", "Essai"});
        });
        assertEquals(1, coupes[0]);
        Map<String, String> parties = parties(octets);
        assertEquals(7, parties.size());
        for (Map.Entry<String, String> p : parties.entrySet()) {
            DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(new ByteArrayInputStream(p.getValue().getBytes(StandardCharsets.UTF_8)));
            assertFalse(p.getValue().matches("(?s).*(<f>|<f |hyperlink|vbaProject|externalLink).*"), p.getKey());
        }
        String feuille = parties.get("xl/worksheets/sheet1.xml");
        assertTrue(feuille.contains("<autoFilter ref=\"A1:C5\"/>"), feuille);
        assertTrue(feuille.contains("Montant (XOF)"), feuille);
        assertTrue(feuille.contains("<v>1500.5</v>"), feuille);
        assertTrue(feuille.contains("a_x0001_b"), feuille);
        assertTrue(parties.get("xl/styles.xml").contains("formatCode=\"#,##0.00\""));
        assertArrayEquals(octets, Classeur.xlsx(colonnes, lignes, n -> List.<String[]>of(new String[] {"Écran", "Essai"})), "le même tableau donne les mêmes octets");
    }

    @Test
    void nomsDeColonnes() {
        assertEquals(List.of("A", "Z", "AA", "AZ", "BA", "ZZ", "AAA"), Stream.of(0, 25, 26, 51, 52, 701, 702).map(Classeur::lettres).toList());
    }
}
