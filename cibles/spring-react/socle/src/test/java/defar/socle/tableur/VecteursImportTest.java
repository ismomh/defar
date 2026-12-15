package defar.socle.tableur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;

import defar.socle.json.Json;
import defar.socle.vecteurs.Vecteurs;

/**
 * Conformité des lecteurs d'import (docs/conception-reprise.md, sections 6 et 12, étape 3) : les cas de
 * {@code tests/vecteurs/import.json}, rejoués par {@link LectureDuLot} (commons-csv, POI) sur les fichiers de
 * {@code tests/vecteurs/fichiers/} : mêmes lignes typées que la référence (messages exceptés) ou même erreur de lot.
 */
class VecteursImportTest {

    private static final Path FICHIERS = Path.of("..", "..", "..", "tests", "vecteurs", "fichiers");

    @SuppressWarnings("unchecked")
    @TestFactory
    Stream<DynamicTest> cas() {
        List<Map<String, Object>> cas = Vecteurs.lire("import.json", "cas");
        assertTrue(cas.size() >= 30, "vecteurs d'import manquants");
        return cas.stream().map(v -> DynamicTest.dynamicTest((String) v.get("nom"), () -> {
            byte[] octets = Files.readAllBytes(FICHIERS.resolve((String) v.get("fichier")));
            ZoneId fuseau = ZoneId.of(v.get("fuseau") instanceof String f ? f : "UTC");
            Map<String, Map<String, Object>> colonnes = new LinkedHashMap<>((Map<String, Map<String, Object>>) v.get("colonnes"));
            Map<String, Object> source = (Map<String, Object>) v.get("source");
            if (v.get("erreur") instanceof String code) {
                ErreurDeLot erreur = assertThrows(ErreurDeLot.class, () -> LectureDuLot.lire(octets, source, colonnes, fuseau, LectureDuLot.LIGNES_MAX, null));
                assertEquals(code, erreur.code(), erreur.getMessage());
                return;
            }
            LectureDuLot.Lot lot = LectureDuLot.lire(octets, source, colonnes, fuseau, LectureDuLot.LIGNES_MAX, null);
            Object attendu = v.get("attendu");
            Object obtenu = sansMessages(lot);
            assertTrue(Vecteurs.memeJson(attendu, obtenu), () -> "attendu " + Json.ecrire(attendu) + "\nobtenu  " + Json.ecrire(obtenu));
        }));
    }

    /** Le lot comme le compare la référence : colonnes ignorées, lignes ({@code line} et {@code values} ou {@code errors} sans message). */
    static Map<String, Object> sansMessages(LectureDuLot.Lot lot) {
        List<Object> rows = new ArrayList<>();
        for (LectureDuLot.Ligne l : lot.lignes()) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("line", l.ligne());
            if (l.refusee()) {
                List<Object> erreurs = new ArrayList<>();
                for (Map<String, Object> e : l.erreurs()) {
                    Map<String, Object> sans = new LinkedHashMap<>(e);
                    sans.remove("message");
                    erreurs.add(sans);
                }
                row.put("errors", erreurs);
            } else {
                row.put("values", l.valeurs());
            }
            rows.add(row);
        }
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("ignoredColumns", lot.colonnesIgnorees());
        r.put("rows", rows);
        return r;
    }

    static byte[] lire(String nom) throws IOException {
        return Files.readAllBytes(FICHIERS.resolve(nom));
    }
}
