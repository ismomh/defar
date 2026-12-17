package defar.socle.tableur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import java.util.stream.Stream;

import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

import defar.socle.json.Json;
import defar.socle.vecteurs.Vecteurs;

/**
 * Conformité de la lecture des fichiers à reprendre (docs/conception-reprise.md, section 6 ; étape 3, première version
 * en CSV seul) : les listes {@code csv}, {@code conversions} et {@code lotTropGrand} de {@code tests/vecteurs/import.json},
 * rejouées par {@link LectureDuLot} (commons-csv) et {@link Conversions}. La liste {@code xlsx} et les conversions d'une
 * cellule que seul un classeur produit (formule sans valeur) ne sont pas rejouées : le xlsx est différé (section 0.8).
 */
class VecteursImportTest {

    @SuppressWarnings("unchecked")
    private static byte[] octets(Map<String, Object> v) {
        if (v.get("texte") instanceof String t) {
            return t.getBytes(StandardCharsets.UTF_8);
        }
        return Base64.getDecoder().decode((String) v.get("base64"));
    }

    @SuppressWarnings("unchecked")
    @TestFactory
    Stream<DynamicTest> csv() {
        List<Map<String, Object>> cas = Vecteurs.lire("import.json", "csv");
        assertTrue(cas.size() >= 20, "vecteurs CSV manquants");
        return cas.stream().map(v -> DynamicTest.dynamicTest((String) v.get("nom"), () -> {
            Map<String, Object> source = (Map<String, Object>) v.get("source");
            List<String> colonnes = (List<String>) v.get("colonnes");
            Map<String, Object> attendu = (Map<String, Object>) v.get("attendu");
            if (attendu.get("erreur") instanceof String code) {
                ErreurDeLot erreur = assertThrows(ErreurDeLot.class, () -> LectureDuLot.lire(octets(v), source, colonnes, LectureDuLot.LIGNES_MAX));
                assertEquals(code, erreur.code(), erreur.getMessage());
                return;
            }
            LectureDuLot.Lot lot = LectureDuLot.lire(octets(v), source, colonnes, LectureDuLot.LIGNES_MAX);
            Map<String, Object> obtenu = new LinkedHashMap<>();
            obtenu.put("entetes", lot.entetes());
            obtenu.put("ignorees", lot.ignorees());
            List<Object> lignes = new ArrayList<>();
            for (LectureDuLot.Ligne l : lot.lignes()) {
                Map<String, Object> x = new LinkedHashMap<>();
                x.put("numero", l.numero());
                if (l.refusee()) {
                    x.put("erreur", l.erreur());
                } else {
                    x.put("cellules", l.cellules());
                }
                lignes.add(x);
            }
            obtenu.put("lignes", lignes);
            assertTrue(Vecteurs.memeJson(attendu, obtenu), () -> "attendu " + Json.ecrire(attendu) + "\nobtenu  " + Json.ecrire(obtenu));
        }));
    }

    @SuppressWarnings("unchecked")
    @Test
    void lotTropGrand() {
        Map<String, Object> v = (Map<String, Object>) ((Map<String, Object>) Json.lire(java.nio.file.Path.of("..", "..", "..", "tests", "vecteurs", "import.json")))
                .get("lotTropGrand");
        Map<String, Object> source = (Map<String, Object>) v.get("source");
        int admis = ((Number) v.get("admis")).intValue();
        int refuse = ((Number) v.get("refuse")).intValue();
        java.util.function.IntFunction<byte[]> fichier = n -> ("N\n" + IntStream.rangeClosed(1, n).mapToObj(Integer::toString).collect(Collectors.joining("\n")) + "\n")
                .getBytes(StandardCharsets.UTF_8);
        assertEquals(admis, LectureDuLot.lire(fichier.apply(admis), source, null, LectureDuLot.LIGNES_MAX).lignes().size());
        ErreurDeLot e = assertThrows(ErreurDeLot.class, () -> LectureDuLot.lire(fichier.apply(refuse), source, null, LectureDuLot.LIGNES_MAX));
        assertEquals("lot-trop-grand", e.code());
    }

    /** Cellule d'un vecteur de conversion ; {@code null} si seul un classeur la produit (formule sans valeur). */
    @SuppressWarnings("unchecked")
    private static Object[] cellule(Object c) {
        if (c == null) {
            return new Object[] {null};
        }
        if (c instanceof String t) {
            return new Object[] {Cellule.texte(t)};
        }
        if (c instanceof Boolean b) {
            return new Object[] {Cellule.booleen(b)};
        }
        if (c instanceof Number n) {
            return new Object[] {Cellule.nombre(n.doubleValue())};
        }
        Map<String, Object> o = (Map<String, Object>) c;
        if (o.get("erreur") instanceof String e) {
            return new Object[] {Cellule.erreur(e)};
        }
        return null;
    }

    /** Description de colonne de {@link Conversions} pour le membre et les options d'un vecteur (forme de la référence). */
    @SuppressWarnings("unchecked")
    static Map<String, Object> colonne(Map<String, Object> membre, Map<String, Object> options) {
        Map<String, Object> d = new LinkedHashMap<>();
        String type = (String) membre.get("type");
        if ("relation".equals(type)) {
            d.put("type", Boolean.TRUE.equals(membre.get("plusieurs")) ? "relations" : "relation");
            d.put("key", membre.get("cle") instanceof String c ? c : "text");
        } else if ("enum".equals(type)) {
            d.put("type", "enum");
            d.put("enum", membre.get("valeurs") instanceof List<?> l ? l : List.of());
        } else {
            d.put("type", type);
        }
        if (options != null) {
            d.putAll(options);
        }
        return d;
    }

    @SuppressWarnings("unchecked")
    @TestFactory
    Stream<DynamicTest> conversions() {
        List<Map<String, Object>> cas = Vecteurs.lire("import.json", "conversions");
        assertTrue(cas.size() >= 60, "vecteurs de conversion manquants");
        return cas.stream().filter(v -> cellule(v.get("cellule")) != null).map(v -> DynamicTest.dynamicTest((String) v.get("nom"), () -> {
            Map<String, Object> contexte = v.get("contexte") instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
            ZoneId fuseau = ZoneId.of(contexte.get("fuseau") instanceof String f ? f : "UTC");
            boolean date1904 = Boolean.TRUE.equals(contexte.get("date1904"));
            Conversions.Resultat r = Conversions.convertir((Cellule) cellule(v.get("cellule"))[0],
                    colonne((Map<String, Object>) v.get("membre"), (Map<String, Object>) v.get("options")), fuseau, date1904);
            Map<String, Object> attendu = (Map<String, Object>) v.get("attendu");
            if (attendu.containsKey("erreur")) {
                assertTrue(r.refuse(), () -> "valeur rendue : " + Json.ecrire(r.valeur()));
                if (v.get("cellule") instanceof String t && t.length() > 2) {
                    assertFalse(r.erreur().contains(t), r.erreur());
                }
            } else {
                assertFalse(r.refuse(), r::erreur);
                assertTrue(Vecteurs.memeJson(attendu.get("valeur"), r.valeur()),
                        () -> "attendu " + Json.ecrire(attendu.get("valeur")) + "\nobtenu  " + Json.ecrire(r.valeur()));
            }
        }));
    }
}
