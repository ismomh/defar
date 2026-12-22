package defar.socle.api;

import static defar.socle.api.SocleDeTest.refus;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Consumer;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDResources;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.interactive.form.PDAcroForm;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import defar.socle.documents.Pdf;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.ErreurModele;
import defar.socle.modele.Modele;
import defar.socle.modele.Ressources;
import defar.socle.moteur.Moteur;
import defar.socle.processus.MoteurDeProcessus;

/**
 * Jetons minimaux du thème (docs/conception-documents.md, décision 10 et section 7 ; étape 6) : le logo et la police du
 * système de design sont des ressources du modèle résolu, servies sans authentification par
 * {@code GET /api/meta/assets/{empreinte}} et citées sous ce chemin par {@code /api/meta/public} et {@code /api/meta/app} ;
 * la police du projet est celle des documents. Projet d'épreuve fictif {@code epreuve-documents} (logo fictif, police
 * DejaVu Serif), mêmes attendus que le moteur de référence ({@code tests/jetons-du-theme.test.js}).
 */
class JetonsDuThemeTest {

    private static final String PROJET = "epreuve-documents";
    private static final String D = "/api/data/materiel/DemandeSortie";
    private static SocleDeTest socle;
    /** Modèle retouché : le système de design ne déclare pas de police ; les documents prennent celle du socle. */
    private static SocleDeTest sansPolice;

    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.de(PROJET, modele(m -> {
        }), new Ilots(List.of()));
        sansPolice = SocleDeTest.de(PROJET, modele(m -> design(m).remove("font")), new Ilots(List.of()));
    }

    @AfterAll
    static void arreter() {
        for (SocleDeTest s : new SocleDeTest[] { socle, sansPolice }) {
            if (s != null) {
                s.close();
            }
        }
    }

    /** {@code /api/meta/public} (anonyme) et {@code /api/meta/app} citent le logo et la police par leur chemin sur le serveur. */
    @Test
    void lesMetadonneesCitentLeLogoEtLaPoliceParLeurChemin() {
        Map<String, Object> design = design(socle.moteur.modele());
        String logo = "/api/meta/assets/" + empreinte(design, "logo");
        String police = "/api/meta/assets/" + empreinte(design, "font");
        Reponse publique = socle.lire("/api/meta/public", null);
        assertEquals(200, publique.statut());
        assertEquals(logo, valeur(publique, "designSystem.logo"));
        assertEquals(police, valeur(publique, "designSystem.font"));
        assertEquals("#7A3E12", valeur(publique, "designSystem.primaryColor"));
        Reponse app = socle.lire("/api/meta/app", "awa");
        assertEquals(logo, valeur(app, "app.designSystem.logo"));
        assertEquals(police, valeur(app, "app.designSystem.font"));
        assertNull(valeur(sansPolice.lire("/api/meta/public", null), "designSystem.font"));
    }

    /** Le thème de l'organisation, réglage de l'installation, est servi à part du modèle, et seulement s'il existe. */
    @Test
    void lesMetadonneesPubliquesServentLeThemeDeLOrganisation() {
        assertNull(valeur(sansPolice.lire("/api/meta/public", null), "theme"));
        sansPolice.moteur.reglerTheme(Map.of("name", "sobre", "band", "#E8AD19"));
        try {
            assertEquals("#E8AD19", valeur(sansPolice.lire("/api/meta/public", null), "theme.band"));
        } finally {
            sansPolice.moteur.reglerTheme(null);
        }
    }

    /** La route est anonyme, rend les octets transportés avec leur type et un cache immuable. */
    @Test
    void laRouteSertLeLogoEtLaPoliceSansAuthentification() {
        Map<String, Object> design = design(socle.moteur.modele());
        Ressources ressources = SocleDeTest.ressources(PROJET);
        for (String jeton : List.of("logo", "font")) {
            String empreinte = empreinte(design, jeton);
            Reponse r = socle.lire("/api/meta/assets/" + empreinte, null);
            assertEquals(200, r.statut(), () -> String.valueOf(r.corps()));
            assertEquals(jeton.equals("logo") ? "image/png" : "font/ttf", r.type());
            assertArrayEquals(ressources.ressource(empreinte).octets(), r.fichier());
            assertEquals(empreinte + (jeton.equals("logo") ? ".png" : ".ttf"), r.nom());
            assertEquals("public, max-age=31536000, immutable", r.cache());
        }
    }

    /** Seules les ressources citées par designSystem sont servies : ni le gabarit, ni un fichier d'essai, ni une empreinte inconnue. */
    @Test
    void laRouteNeSertQueLesRessourcesDuTheme() {
        Map<String, Object> design = design(socle.moteur.modele());
        Ressources ressources = SocleDeTest.ressources(PROJET);
        assertTrue(ressources.taille() > 2, "le projet transporte d'autres ressources que le logo et la police");
        int refusees = 0;
        for (String autre : ressourcesDuDossier()) {
            if (!autre.equals(empreinte(design, "logo")) && !autre.equals(empreinte(design, "font"))) {
                refus(socle.lire("/api/meta/assets/" + autre, null), 404, "not-found", null);
                refusees++;
            }
        }
        assertTrue(refusees > 0);
        refus(socle.lire("/api/meta/assets/" + "0".repeat(64), null), 404, "not-found", null);
        refus(sansPolice.lire("/api/meta/assets/" + empreinte(design, "font"), null), 404, "not-found", null);
    }

    /** Le logo ou la police absents des ressources reçues avec le modèle empêchent le démarrage. */
    @Test
    void uneRessourceDuThemeAbsenteEmpecheLeDemarrage() {
        Moteur sans = new Moteur(socle.moteur.modele(), socle.moteur.magasin(), new Ilots(List.of()), MoteurDeProcessus::new, null);
        sans.reglerRessources(Ressources.AUCUNE);
        ErreurModele erreur = assertThrows(ErreurModele.class, sans::verifierRessourcesDuTheme);
        assertTrue(erreur.getMessage().startsWith("le logo du système de design"), erreur.getMessage());
        sans.reglerRessources(SocleDeTest.ressources(PROJET));
        sans.verifierRessourcesDuTheme();
    }

    /** Le document est écrit dans la police du projet, embarquée ; sans police déclarée, dans DejaVu Sans du socle. */
    @Test
    void lesDocumentsEmbarquentLaPoliceDuProjet() throws IOException {
        assertEquals(Set.of("DejaVuSerif"), polices(document(socle)), "police du projet seule");
        assertEquals(Set.of("DejaVuSans"), polices(document(sansPolice)), "police par défaut sans police déclarée");
        assertArrayEquals(Pdf.octetsDeLaPoliceParDefaut(), sansPolice.moteur.policeDesDocuments());
    }

    // ---------------------------------------------------------------- outils

    private static byte[] document(SocleDeTest s) {
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put("reference", "DS-2027-0201");
        corps.put("equipement", s.id("materiel:Equipement", "VID-01"));
        corps.put("quantite", 1);
        corps.put("urgent", false);
        corps.put("priorite", "HAUTE");
        corps.put("dateSortie", "2027-01-15");
        corps.put("motif", "Essai fictif");
        assertEquals(200, s.appeler("POST", "/api/essai/reinitialiser", null, null).statut());
        Reponse creee = s.appeler("POST", D, "awa", corps);
        assertTrue(creee.statut() < 300, () -> Json.ecrire(creee.corps()));
        Reponse pdf = s.lire(D + "/" + valeur(creee, "id") + "/_documents/bon-de-sortie", "awa");
        assertEquals(200, pdf.statut(), () -> String.valueOf(pdf.corps()));
        assertNotNull(pdf.fichier());
        return pdf.fichier();
    }

    /**
     * Familles des polices embarquées que le rendu ajoute (ressources par défaut du formulaire et polices de chaque page
     * qui ne viennent pas du gabarit), préfixe de sous-ensemble retiré.
     */
    private static TreeSet<String> polices(byte[] pdf) throws IOException {
        TreeSet<String> familles = new TreeSet<>();
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            PDAcroForm form = doc.getDocumentCatalog().getAcroForm(null);
            if (form != null) {
                relever(form.getDefaultResources(), familles);
            }
            for (PDPage page : doc.getPages()) {
                relever(page.getResources(), familles);
            }
        }
        familles.removeIf(f -> !f.startsWith("DejaVu"));
        assertFalse(familles.isEmpty(), "aucune police embarquée relevée");
        return familles;
    }

    private static void relever(PDResources ressources, TreeSet<String> familles) throws IOException {
        if (ressources == null) {
            return;
        }
        for (COSName nom : ressources.getFontNames()) {
            PDFont police = ressources.getFont(nom);
            if (police != null && police.isEmbedded()) {
                familles.add(police.getName().replaceFirst("^[A-Z]{6}\\+", ""));
            }
        }
    }

    /** Empreintes des ressources transportées du projet ({@code defar/<projet>/ressources/<empreinte>.<ext>}). */
    private static List<String> ressourcesDuDossier() {
        try {
            java.net.URL dossier = JetonsDuThemeTest.class.getResource("/defar/" + PROJET + "/ressources");
            try (var fichiers = java.nio.file.Files.list(java.nio.file.Path.of(dossier.toURI()))) {
                return fichiers.map(f -> f.getFileName().toString().replaceFirst("\\..*$", "")).sorted().toList();
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        } catch (java.net.URISyntaxException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String empreinte(Map<String, Object> design, String jeton) {
        return (String) ((Map<?, ?>) design.get(jeton)).get("resource");
    }

    private static Map<String, Object> design(Modele modele) {
        return modele.app().designSystem();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> design(Map<String, Object> modele) {
        return (Map<String, Object>) ((Map<String, Object>) modele.get("app")).get("designSystem");
    }

    @SuppressWarnings("unchecked")
    private static Modele modele(Consumer<Map<String, Object>> retouche) {
        try (InputStream flux = JetonsDuThemeTest.class.getResourceAsStream("/defar/" + PROJET + "/modele.json")) {
            Map<String, Object> doc = (Map<String, Object>) SocleDeTest.modifiable(Json.lire(new String(flux.readAllBytes(), StandardCharsets.UTF_8)));
            retouche.accept(doc);
            return ChargeurModele.charger(new ByteArrayInputStream(Json.ecrire(doc).getBytes(StandardCharsets.UTF_8)));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
