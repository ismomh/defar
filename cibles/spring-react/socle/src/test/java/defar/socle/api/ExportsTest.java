package defar.socle.api;

import static defar.socle.api.SocleDeTest.refus;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.ErreurModele;
import defar.socle.modele.Modele;
import defar.socle.moteur.Exports;

/**
 * Export d'un tableau d'écran (docs/contrat-api.md, « Export d'un tableau ») : pour chaque écran et chaque persona, les
 * mêmes valeurs et les mêmes refus que le moteur de référence ({@code defar/<projet>/exports.json}, écrit par
 * {@code outils/exports-de-reference.mjs}) ; fichiers, bornes, capacité {@code exports/1}, lecture seule.
 */
class ExportsTest {

    private static final String DEMANDES = "/api/screens/achats/demande-list/export";

    private static byte[] ressource(String chemin) throws IOException {
        try (InputStream flux = ExportsTest.class.getResourceAsStream(chemin)) {
            return flux.readAllBytes();
        }
    }

    private static Modele modele(String projet) throws IOException {
        return ChargeurModele.charger(new ByteArrayInputStream(ressource("/defar/" + projet + "/modele.json")));
    }

    @SuppressWarnings("unchecked")
    @ParameterizedTest
    @ValueSource(strings = {"suivi-achats", "conges", "epreuve-cloisonnement"})
    void memesValeursQueLaReference(String projet) throws IOException {
        List<Map<String, Object>> cas = (List<Map<String, Object>>) Json.lire(new String(ressource("/defar/" + projet + "/exports.json"), StandardCharsets.UTF_8));
        try (SocleDeTest socle = SocleDeTest.de(projet, modele(projet), new Ilots(List.of()))) {
            assertTrue(cas.size() > 40, "exports de référence manquants");
            for (Map<String, Object> c : cas) {
                Reponse obtenue = socle.lire((String) c.get("chemin"), (String) c.get("persona"), (Map<String, String>) c.get("requete"));
                // Comparaison sur le JSON relu : un nombre y a la même écriture des deux côtés.
                assertEquals(Json.ecrire(c.get("corps")), Json.ecrire(Json.lire(Json.ecrire(obtenue.corps()))),
                        c.get("persona") + " " + c.get("chemin") + " " + c.get("requete"));
                assertEquals(c.get("statut").toString(), String.valueOf(obtenue.statut()));
            }
        }
    }

    @Test
    void fichiersBornesEtMetadonnees() throws IOException {
        try (SocleDeTest socle = SocleDeTest.suiviAchats(new Ilots(List.of()))) {
            Reponse classeur = socle.lire(DEMANDES, "fatou");
            assertEquals(200, classeur.statut());
            assertEquals("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", classeur.type());
            assertEquals("Mes demandes d'achat 2027-01-04.xlsx", classeur.nom());
            assertEquals("no-store", classeur.cache());
            Map<String, String> parties = new LinkedHashMap<>();
            try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(classeur.fichier()))) {
                for (ZipEntry e = zip.getNextEntry(); e != null; e = zip.getNextEntry()) {
                    parties.put(e.getName(), new String(zip.readAllBytes(), StandardCharsets.UTF_8));
                }
            }
            String apropos = parties.get("xl/worksheets/sheet2.xml");
            assertTrue(apropos.contains("Fatou Ndiaye") && apropos.contains("04/01/2027 à 08:00") && apropos.contains("Filtre de l'écran"), apropos);

            Reponse csv = socle.lire(DEMANDES, "fatou", Map.of("format", "csv"));
            assertEquals("text/csv;charset=utf-8", csv.type());
            assertTrue(new String(csv.fichier(), StandardCharsets.UTF_8).startsWith("\ufeffObjet;Catégorie;"), new String(csv.fichier(), StandardCharsets.UTF_8));

            assertEquals(List.of("xlsx", "csv"), valeur(socle.lire("/api/meta/app", "fatou"), "exports"));

            // Bornes : comptées avant la lecture, sur la liste, sur la liste filtrée en mémoire et sur la synthèse.
            socle.moteur.exports().borner(1, Exports.COLONNES_MAX);
            String detail = "2 lignes à exporter, 1 au plus : ajoutez un filtre, par exemple une période";
            Reponse trop = socle.lire("/api/screens/rh-socle/structure-list/export", "ibrahima");
            assertEquals(422, trop.statut(), () -> Json.ecrire(trop.corps()));
            assertEquals("export-too-large", valeur(trop, "code"));
            assertEquals("Export trop volumineux", valeur(trop, "title"));
            assertTrue(((String) valeur(trop, "detail")).endsWith(detail.substring(1)), (String) valeur(trop, "detail"));
            socle.moteur.exports().borner(Exports.LIGNES_MAX, 2);
            refus(socle.lire(DEMANDES, "fatou"), 422, "export-too-large", "6 colonnes à exporter, 2 au plus");
        }
    }

    @Test
    void uneSeuleImageEnLectureSeule() throws IOException {
        try (SocleDeTest socle = SocleDeTest.suiviAchats(new Ilots(List.of()))) {
            List<String> reglages = socle.moteur.magasin().lectureSurUneImage(() -> List.of(
                    socle.moteur.magasin().jdbc().queryForObject("SHOW transaction_isolation", String.class),
                    socle.moteur.magasin().jdbc().queryForObject("SHOW transaction_read_only", String.class)));
            assertEquals(List.of("repeatable read", "on"), reglages);
        }
    }

    @Test
    void targetSansLaCapaciteEstRefuse() throws IOException {
        @SuppressWarnings("unchecked")
        Map<String, Object> modele = (Map<String, Object>) SocleDeTest.modifiable(Json.lire(new String(ressource("/defar/conges/modele.json"), StandardCharsets.UTF_8)));
        ((List<?>) modele.get("capabilities")).remove("exports/1");
        ErreurModele refus = assertThrows(ErreurModele.class,
                () -> ChargeurModele.charger(new ByteArrayInputStream(Json.ecrire(modele).getBytes(StandardCharsets.UTF_8))));
        assertTrue(refus.getMessage().endsWith("export d'un tableau désigné (target) sans la capacité exports/1 : écran conges:tableau-absences"), refus.getMessage());
    }
}
