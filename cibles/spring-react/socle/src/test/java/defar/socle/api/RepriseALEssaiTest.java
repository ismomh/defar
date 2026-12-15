package defar.socle.api;

import static defar.socle.api.SocleDeTest.items;
import static defar.socle.api.SocleDeTest.refus;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockPart;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Nommage;
import defar.socle.essai.AuthentificationEssai;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.Modeles;
import defar.socle.moteur.Moteur;
import defar.socle.moteur.Session;
import defar.socle.tableur.LectureDuLot;

/**
 * Reprise de données sur le socle (docs/conception-reprise.md, étape 3 ; docs/contrat-api.md, « Reprise de
 * données »), sur le projet d'épreuve {@code epreuve-reprise} : OpenAPI et {@code /api/meta/session} identiques à
 * ceux du moteur de référence, contrôle à blanc puis application et marque {@code _import}, refus dans l'ordre du
 * contrat, verrou consultatif sans attente ({@code import-busy}) propre au schéma, erreurs de lot (encodage,
 * décompression), caractère nul d'une cellule, corps de plus de 10 Mio, valeur unique prise par une écriture
 * concurrente (ligne refusée, jamais 500), fenêtre hors de l'essai réglée et éprouvée par la route (sa lecture au
 * démarrage : SocleAutoConfigurationTest).
 */
class RepriseALEssaiTest {

    private static final String I = "/api/imports";
    private static final String CATEGORIES = I + "/fournitures/categories";
    private static final String STRUCTURES = I + "/fournitures/structures";
    private static final List<String> PERSONAS = List.of("clara", "hugo", "ines", "leo", "sarah", "zoe");
    /** Fichiers d'import d'essai du projet, rangés par empreinte ({@code outils/modeles-de-test.sh}). */
    private static final String CSV_CATEGORIES = "66ae72555c69b0be66822c2634c917c477ecc332f6850e6ec56153d4d910d223.csv";

    private static SocleDeTest socle;

    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.de("epreuve-reprise", Modeles.epreuveReprise(), new Ilots(List.of()));
    }

    @AfterAll
    static void arreter() {
        if (socle != null) {
            socle.close();
        }
    }

    @BeforeEach
    void reinitialiser() {
        assertEquals(200, socle.appeler("POST", "/api/essai/reinitialiser", null, null).statut());
    }

    // ---------------------------------------------------------------- aides

    private static byte[] fichierDEssai(String nom) {
        try (InputStream flux = RepriseALEssaiTest.class.getResourceAsStream("/defar/epreuve-reprise/ressources/" + nom)) {
            return flux.readAllBytes();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static ControleurApi.Depot depot(String nom, byte[] octets) {
        ControleurApi.Depot d = new ControleurApi.Depot();
        d.put("name", nom);
        d.put("contentType", "application/octet-stream");
        d.put("content", Base64.getEncoder().encodeToString(octets));
        return d;
    }

    private static Reponse controler(String reprise, String persona, String nom, byte[] octets) {
        return socle.appeler("POST", reprise + "/check", persona, depot(nom, octets));
    }

    private static Reponse appliquer(String reprise, String persona, Object idLot, String nom, byte[] octets) {
        return socle.appeler("POST", reprise + "/runs/" + idLot + "/apply", persona, depot(nom, octets));
    }

    private static byte[] csv(String texte) {
        return texte.getBytes(Charset.forName("windows-1252"));
    }

    private static Object ressource(String chemin) {
        try (InputStream flux = RepriseALEssaiTest.class.getResourceAsStream(chemin)) {
            return Json.lire(flux);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static Object json(Reponse reponse) {
        return Json.lire(Json.ecrire(reponse.corps()));
    }

    private static int nombre(Object valeur) {
        return ((Number) valeur).intValue();
    }

    // ---------------------------------------------------------------- contrat

    @Test
    void openApiEtSessionSontCeuxDuMoteurDeReferencePourChaquePersona() {
        for (String persona : PERSONAS) {
            assertEquals(ressource("/defar/epreuve-reprise/openapi/" + persona + ".json"), json(socle.lire("/api/openapi.json", persona)), "OpenAPI de " + persona);
            assertEquals(ressource("/defar/epreuve-reprise/session/" + persona + ".json"), json(socle.lire("/api/meta/session", persona)), "session de " + persona);
        }
        assertEquals(List.of("import/1"), socle.moteur.modele().capacites().stream().filter(c -> c.startsWith("import")).toList());
    }

    @Test
    void unLotSeControleSAppliqueEtMarqueSesEnregistrements() {
        Map<?, ?> liste = (Map<?, ?>) socle.lire(I, "zoe").corps();
        assertEquals(Map.of("open", true), Map.of("open", valeur(liste, "window.open")));
        assertEquals(4, ((List<?>) liste.get("items")).size());
        assertEquals(List.of(), items(socle.lire(I, "clara")));

        byte[] octets = fichierDEssai(CSV_CATEGORIES);
        Reponse controle = controler(CATEGORIES, "zoe", "categories.csv", octets);
        assertEquals(201, controle.statut(), () -> Json.ecrire(controle.corps()));
        assertEquals("checked", valeur(controle, "status"));
        assertEquals(0, nombre(valeur(controle, "counts.rejected")), () -> Json.ecrire(controle.corps()));
        assertEquals(List.of("Ancienne note"), valeur(controle, "ignoredColumns"));
        Object lot = valeur(controle, "id");
        // Le contrôle à blanc n'écrit rien : aucune ligne n'a d'enregistrement.
        assertTrue(items(controle).stream().allMatch(l -> ((Map<?, ?>) l).get("record") == null), () -> Json.ecrire(controle.corps()));

        refus(appliquer(CATEGORIES, "zoe", lot, "categories.csv", csv("Code;Libellé\r\nAUTRE;Autre\r\n")), 409, "import-file-changed", null);
        Reponse application = appliquer(CATEGORIES, "zoe", lot, "categories.csv", octets);
        assertEquals(200, application.statut(), () -> Json.ecrire(application.corps()));
        assertEquals("applied", valeur(application, "status"));
        refus(appliquer(CATEGORIES, "zoe", lot, "categories.csv", octets), 409, "import-applied", null);

        Map<?, ?> creee = (Map<?, ?>) items(socle.lire(CATEGORIES + "/runs/" + lot, "zoe", Map.of("outcome", "created"))).get(0);
        String id = (String) creee.get("record");
        assertNotNull(id);
        Reponse fiche = socle.lire("/api/data/fournitures/CategorieFourniture/" + id, "zoe");
        assertEquals(200, fiche.statut());
        Map<?, ?> marque = (Map<?, ?>) valeur(fiche, "_import");
        assertEquals("fournitures:categories", marque.get("import"));
        assertEquals(lot, marque.get("run"));
        assertEquals("created", marque.get("outcome"));
        assertEquals(valeur(ressource("/defar/epreuve-reprise/session/zoe.json"), "login"), valeur(marque, "by.login"));

        Reponse journal = socle.lire(CATEGORIES + "/runs", "zoe");
        assertEquals(1, nombre(valeur(journal, "total")));
        refus(socle.lire(CATEGORIES + "/runs", "clara"), 403, "forbidden", null);
    }

    @Test
    void lesRefusSuiventLOrdreDuContrat() {
        refus(controler(I + "/fournitures/inconnue", "zoe", "x.csv", csv("x")), 404, "not-found", null);
        refus(controler(CATEGORIES, "clara", "categories.csv", fichierDEssai(CSV_CATEGORIES)), 403, "forbidden", null);
        refus(socle.appeler("POST", CATEGORIES + "/check", "zoe", null), 400, "bad-request", null);
        // Un corps JSON de même forme n'est pas un envoi de fichier.
        refus(socle.appeler("POST", CATEGORIES + "/check", "zoe", Map.of("name", "x.csv", "content", "eA==")), 400, "bad-request", null);
        refus(appliquer(CATEGORIES, "zoe", "00000000-0000-4000-8000-00000000ffff", "categories.csv", fichierDEssai(CSV_CATEGORIES)), 404, "not-found", null);

        // Fenêtre fermée à l'essai (importClosed) : 409 après les droits, lots toujours lisibles.
        assertEquals(400, socle.appeler("POST", "/api/essai/reinitialiser", null, Map.of("importClosed", "oui")).statut());
        assertEquals(200, socle.appeler("POST", "/api/essai/reinitialiser", null, Map.of("importClosed", true)).statut());
        assertEquals(false, valeur(socle.lire(I, "zoe"), "window.open"));
        refus(controler(CATEGORIES, "clara", "categories.csv", fichierDEssai(CSV_CATEGORIES)), 403, "forbidden", null);
        refus(controler(CATEGORIES, "zoe", "categories.csv", fichierDEssai(CSV_CATEGORIES)), 409, "import-closed", null);
        assertEquals(200, socle.lire(CATEGORIES + "/runs", "zoe").statut());
    }

    // ---------------------------------------------------------------- verrou consultatif

    /**
     * Le verrou d'une reprise est celui du schéma de l'application : un lot de la même reprise en cours dans ce schéma
     * refuse sans attendre le contrôle à blanc comme l'application ; dans un autre schéma de la même base, il ne gêne pas.
     */
    @Test
    void unSecondLotDeLaMemeRepriseEstRefuseSansAttendre() throws Exception {
        try (Connection autre = DriverManager.getConnection(BaseDeTest.adresseOuIgnorer())) {
            autre.setAutoCommit(false);
            try (Statement s = autre.createStatement()) {
                // Un lot de la même reprise en cours dans l'application d'un autre schéma de la base : il ne gêne pas.
                s.execute("SELECT pg_advisory_xact_lock(hashtext('defar_reprise'), hashtext('defar_autre_application' || '/' || 'fournitures:categories'))");
                Reponse ailleurs = controler(CATEGORIES, "zoe", "categories.csv", fichierDEssai(CSV_CATEGORIES));
                assertEquals(201, ailleurs.statut(), () -> Json.ecrire(ailleurs.corps()));
                Object lot = valeur(ailleurs, "id");

                // Un lot de la reprise « categories » en cours dans ce schéma, sur une autre instance : elle tient le verrou de sa transaction.
                s.execute("SET search_path TO " + Nommage.citer(socle.schema()));
                s.execute("SELECT pg_advisory_xact_lock(hashtext('defar_reprise'), hashtext(current_schema() || '/' || 'fournitures:categories'))");
                long debut = System.nanoTime();
                refus(controler(CATEGORIES, "zoe", "categories.csv", fichierDEssai(CSV_CATEGORIES)), 409, "import-busy", null);
                assertTrue(TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - debut) < 5_000, "le refus n'attend pas le verrou");
                // L'application d'un lot contrôlé auparavant aussi : sans le verrou, deux applications du même lot écriraient deux fois.
                debut = System.nanoTime();
                refus(appliquer(CATEGORIES, "zoe", lot, "categories.csv", fichierDEssai(CSV_CATEGORIES)), 409, "import-busy", null);
                assertTrue(TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - debut) < 5_000, "le refus n'attend pas le verrou");
                // Une autre reprise n'est pas gênée.
                Reponse structures = controler(STRUCTURES, "zoe", "structures.xlsx", classeurVide());
                assertTrue(structures.statut() != 409, () -> Json.ecrire(structures.corps()));
                autre.rollback();
            }
        }
        assertEquals(201, controler(CATEGORIES, "zoe", "categories.csv", fichierDEssai(CSV_CATEGORIES)).statut());
    }

    @Test
    void deuxControlesSimultanesNeSePassentPasLUnSurLAutre() {
        byte[] octets = fichierDEssai(CSV_CATEGORIES);
        List<CompletableFuture<Reponse>> envois = java.util.stream.IntStream.range(0, 4)
                .mapToObj(i -> CompletableFuture.supplyAsync(() -> controler(CATEGORIES, "zoe", "categories.csv", octets))).toList();
        List<Integer> statuts = envois.stream().map(CompletableFuture::join).map(Reponse::statut).toList();
        assertTrue(statuts.stream().allMatch(s -> s == 201 || s == 409), statuts::toString);
        assertTrue(statuts.contains(201), statuts::toString);
        envois.stream().map(CompletableFuture::join).filter(r -> r.statut() == 409).forEach(r -> assertEquals("import-busy", valeur(r, "code")));
    }

    // ---------------------------------------------------------------- erreurs de lot, taille

    @Test
    void unOctetNonDefiniEnWindows1252EstUneErreurDeLotQuiNEstPasJournalisee() {
        long avant = socle.lignes(Nommage.TABLE_REPRISES);
        byte[] octets = {'C', 'o', 'd', 'e', ';', 'L', 'i', 'b', 'e', 'l', 'l', (byte) 0xE9, '\r', '\n', 'X', ';', (byte) 0x81, '\r', '\n'};
        refus(controler(CATEGORIES, "zoe", "categories.csv", octets), 422, "encodage", null);
        assertEquals(avant, socle.lignes(Nommage.TABLE_REPRISES));
    }

    @Test
    void unClasseurQuiSeDecompresseAuDelaDeLaBorneEstRefuse() throws IOException {
        ByteArrayOutputStream sortie = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(sortie)) {
            zip.putNextEntry(new ZipEntry("[Content_Types].xml"));
            zip.write("<Types/>".getBytes(StandardCharsets.UTF_8));
            zip.closeEntry();
            zip.putNextEntry(new ZipEntry("xl/worksheets/sheet1.xml"));
            byte[] zeros = new byte[1024 * 1024];
            for (int i = 0; i < 101; i++) {
                zip.write(zeros);
            }
            zip.closeEntry();
        }
        assertTrue(sortie.size() < LectureDuLot.TAILLE_MAX);
        refus(controler(STRUCTURES, "zoe", "piege.xlsx", sortie.toByteArray()), 422, "decompression", null);
    }

    @Test
    void unFichierDePlusDeDixMioEstRefuse413() throws Exception {
        byte[] gros = new byte[LectureDuLot.TAILLE_MAX + 1];
        java.util.Arrays.fill(gros, (byte) 'a');
        refus(controler(CATEGORIES, "zoe", "gros.csv", gros), 413, "bad-request", null);
        // Par MockMvc, sans conteneur ni limite de taille : le contrôleur lit le dépôt et le passe à la route, qui rend 413.
        // La limite du conteneur (le plus grand des deux) est éprouvée dans un vrai conteneur par DepotDUnLotParHttpTest.
        MockMvc http = MockMvcBuilders.standaloneSetup(new ControleurApi(socle.routeur, new AuthentificationEssai())).build();
        http.perform(multipart(CATEGORIES + "/check").part(new MockPart("file", "gros.csv", gros))
                .header(HttpHeaders.AUTHORIZATION, "Basic " + Base64.getEncoder().encodeToString("zoe:ignore".getBytes(StandardCharsets.UTF_8))))
                .andExpect(status().is(413)).andExpect(jsonPath("$.code").value("bad-request"));
        http.perform(multipart(CATEGORIES + "/check").part(new MockPart("file", "categories.csv", fichierDEssai(CSV_CATEGORIES)))
                .header(HttpHeaders.AUTHORIZATION, "Basic " + Base64.getEncoder().encodeToString("zoe:ignore".getBytes(StandardCharsets.UTF_8))))
                .andExpect(status().is(201)).andExpect(jsonPath("$.status").value("checked"));
    }

    // ---------------------------------------------------------------- écriture concurrente

    /**
     * Une autre écriture prend la valeur unique d'une ligne pendant l'application (elle n'était pas encore validée au
     * jugement de l'identité) : l'insertion attend sa transaction, puis échoue sur l'index unique ; la ligne est
     * refusée (code {@code unique}), le lot entier n'écrit rien (422 {@code import-rejected}), jamais 500.
     */
    @Test
    void uneValeurUniquePriseParUneEcritureConcurrenteRefuseLaLigne() throws Exception {
        byte[] octets = csv("Code;Libellé\r\nNEUVE;Catégorie neuve\r\n");
        Reponse controle = controler(CATEGORIES, "zoe", "neuve.csv", octets);
        assertEquals(201, controle.statut(), () -> Json.ecrire(controle.corps()));
        assertEquals(1, nombre(valeur(controle, "counts.created")));
        String table = Nommage.table(socle.moteur.modele().entite("fournitures:CategorieFourniture"));
        try (Connection autre = DriverManager.getConnection(BaseDeTest.adresseOuIgnorer())) {
            autre.setAutoCommit(false);
            try (Statement s = autre.createStatement()) {
                s.execute("SET search_path TO " + Nommage.citer(socle.schema()));
                List<String> colonnes = socle.lireEnBase("SELECT column_name FROM information_schema.columns WHERE table_schema = '" + socle.schema()
                        + "' AND table_name = '" + table + "' ORDER BY ordinal_position", String.class);
                String liste = String.join(", ", colonnes.stream().map(Nommage::citer).toList());
                String valeurs = String.join(", ", colonnes.stream()
                        .map(c -> c.equals("id") ? "gen_random_uuid()" : c.equals("code") ? "'NEUVE'" : Nommage.citer(c)).toList());
                assertEquals(1, s.executeUpdate("INSERT INTO " + Nommage.citer(table) + " (" + liste + ") SELECT " + valeurs + " FROM " + Nommage.citer(table) + " LIMIT 1"));
                CompletableFuture<Reponse> application = CompletableFuture.supplyAsync(() -> appliquer(CATEGORIES, "zoe", valeur(controle, "id"), "neuve.csv", octets));
                // L'application attend l'écriture concurrente sur l'index unique.
                long limite = System.currentTimeMillis() + 10_000;
                while (!application.isDone() && System.currentTimeMillis() < limite && socle.lireEnBase(
                        "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE 'INSERT%%'", Long.class).get(0) == 0) {
                    Thread.sleep(50);
                }
                autre.commit();
                Reponse reponse = application.get(30, TimeUnit.SECONDS);
                refus(reponse, 422, "import-rejected", null);
                Map<?, ?> ligne = (Map<?, ?>) ((List<?>) valeur(reponse, "run.items")).get(0);
                assertEquals("rejected", ligne.get("outcome"));
                assertEquals("unique", valeur(ligne, "errors.0.code"));
                assertEquals("rejected", valeur(reponse, "run.status"));
            }
        }
        assertEquals(1L, socle.lireEnBase("SELECT count(*) FROM %s." + Nommage.citer(table) + " WHERE code = 'NEUVE'", Long.class).get(0));
    }

    // ---------------------------------------------------------------- fenêtre hors de l'essai

    @Test
    void horsDeLEssaiLaFenetreSeLitDeLaConfigurationAvecSonFuseau() {
        Moteur production = socle.moteurHorsEssai(new Ilots(List.of()));
        assertEquals(false, production.reprises().fenetre().get("open"));
        assertEquals("Reprise de données fermée (defar.reprise-de-donnees.jusqua absente)", production.reprises().reglerFenetre(null));
        assertEquals(Map.of("open", false), Map.of("open", production.reprises().fenetre().get("open")));
        assertNull(production.reprises().fenetre().get("until"));

        String sansFuseau = production.reprises().reglerFenetre("2999-03-31T18:00:00");
        assertTrue(sansFuseau.contains("n'est pas une date-heure ISO 8601 avec fuseau"), sansFuseau);
        assertEquals(false, production.reprises().fenetre().get("open"));
        assertTrue(production.reprises().reglerFenetre("31/03/2999 18:00").startsWith("Reprise de données fermée"));

        assertEquals("Reprise de données ouverte jusqu'au 2999-03-31T16:00:00Z (defar.reprise-de-donnees.jusqua)",
                production.reprises().reglerFenetre("2999-03-31T18:00:00+02:00"));
        assertEquals(Map.of("open", true, "until", "2999-03-31T16:00:00Z"), production.reprises().fenetre());

        production.reprises().reglerFenetre("2020-01-01T00:00:00.5Z");
        assertEquals(Map.of("open", false, "until", "2020-01-01T00:00:00.500Z"), production.reprises().fenetre());

        // Par la route, comme en production (personne inscrite par son jeton) : fenêtre passée, 409 import-closed après
        // les droits ; fenêtre ouverte, 201.
        Routeur routeur = new Routeur(production, Map.of("mode", "oidc"));
        Session zoe = socle.moteur.session("zoe");
        Session clara = socle.moteur.session("clara");
        production.inscrire(null, zoe.login(), zoe.label(), zoe.appRoles());
        production.inscrire(null, clara.login(), clara.label(), clara.appRoles());
        byte[] octets = fichierDEssai(CSV_CATEGORIES);
        refus(routeur.traiter(new Routeur.Appel("POST", CATEGORIES + "/check", Map.of(), depot("categories.csv", octets), clara.login())), 403, "forbidden", null);
        refus(routeur.traiter(new Routeur.Appel("POST", CATEGORIES + "/check", Map.of(), depot("categories.csv", octets), zoe.login())), 409, "import-closed", null);
        production.reprises().reglerFenetre("2999-03-31T18:00:00+02:00");
        Reponse ouverte = routeur.traiter(new Routeur.Appel("POST", CATEGORIES + "/check", Map.of(), depot("categories.csv", octets), zoe.login()));
        assertEquals(201, ouverte.statut(), () -> Json.ecrire(ouverte.corps()));
        assertEquals("2999-03-31T16:00:00Z", valeur(ouverte, "windowUntil"));
    }

    /**
     * Caractère nul d'une cellule (« _x0000_ » dans le classeur, U+0000 une fois lu) : PostgreSQL ne le range pas dans
     * un texte ; la ligne est refusée à sa conversion ({@code conversion}, sur la colonne), comme par la référence
     * (vecteurs {@code import-caractere-nul.xlsx}), jamais rangée en {@code unique} ni rendue en 500.
     */
    @Test
    void unCaractereNulDansUneCelluleRefuseLaLigneASaConversion() throws IOException {
        byte[] classeur;
        try (org.apache.poi.xssf.usermodel.XSSFWorkbook c = new org.apache.poi.xssf.usermodel.XSSFWorkbook();
                ByteArrayOutputStream sortie = new ByteArrayOutputStream()) {
            org.apache.poi.ss.usermodel.Sheet feuille = c.createSheet("Structures");
            String[][] rangees = {{"Code", "Libellé", "Niveau", "Rattachée à"}, {"S-NUL", "a-NUL-b", "Site", ""}, {"S-BON", "Sans nul", "Site", ""}};
            for (int i = 0; i < rangees.length; i++) {
                org.apache.poi.ss.usermodel.Row r = feuille.createRow(i);
                for (int j = 0; j < rangees[i].length; j++) {
                    if (!rangees[i][j].isEmpty()) {
                        r.createCell(j).setCellValue(rangees[i][j]);
                    }
                }
            }
            c.write(sortie);
            // POI retire le caractère nul à l'écriture : l'échappement « _x0000_ » est posé dans ses chaînes partagées.
            classeur = retoucher(sortie.toByteArray(), "xl/sharedStrings.xml", "a-NUL-b", "a_x0000_b");
        }
        Reponse controle = controler(STRUCTURES, "zoe", "structures.xlsx", classeur);
        assertEquals(201, controle.statut(), () -> Json.ecrire(controle.corps()));
        assertEquals(1, nombre(valeur(controle, "counts.rejected")), () -> Json.ecrire(controle.corps()));
        Map<?, ?> refusee = (Map<?, ?>) items(controle).stream().filter(l -> "rejected".equals(((Map<?, ?>) l).get("outcome"))).findFirst().orElseThrow();
        assertEquals(2, nombre(refusee.get("line")));
        assertEquals("conversion", valeur(refusee, "errors.0.code"));
        assertEquals("Libellé", valeur(refusee, "errors.0.column"));
    }

    /** Archive dont une partie a reçu un remplacement de texte (les autres sont recopiées telles quelles). */
    private static byte[] retoucher(byte[] archive, String partie, String ancien, String nouveau) throws IOException {
        ByteArrayOutputStream sortie = new ByteArrayOutputStream();
        boolean retouchee = false;
        try (java.util.zip.ZipInputStream entree = new java.util.zip.ZipInputStream(new java.io.ByteArrayInputStream(archive));
                ZipOutputStream zip = new ZipOutputStream(sortie)) {
            for (ZipEntry e = entree.getNextEntry(); e != null; e = entree.getNextEntry()) {
                byte[] octets = entree.readAllBytes();
                if (e.getName().equals(partie)) {
                    String texte = new String(octets, StandardCharsets.UTF_8);
                    retouchee = texte.contains(ancien);
                    octets = texte.replace(ancien, nouveau).getBytes(StandardCharsets.UTF_8);
                }
                zip.putNextEntry(new ZipEntry(e.getName()));
                zip.write(octets);
                zip.closeEntry();
            }
        }
        assertTrue(retouchee, partie + " sans « " + ancien + " »");
        return sortie.toByteArray();
    }

    /** Classeur minimal d'une feuille « Structures » sans ligne de données, écrit par POI. */
    private static byte[] classeurVide() throws IOException {
        try (org.apache.poi.xssf.usermodel.XSSFWorkbook classeur = new org.apache.poi.xssf.usermodel.XSSFWorkbook();
                ByteArrayOutputStream sortie = new ByteArrayOutputStream()) {
            org.apache.poi.ss.usermodel.Row entete = classeur.createSheet("Structures").createRow(0);
            String[] titres = {"Code", "Libellé", "Niveau", "Rattachée à"};
            for (int i = 0; i < titres.length; i++) {
                entete.createCell(i).setCellValue(titres[i]);
            }
            classeur.write(sortie);
            return sortie.toByteArray();
        }
    }
}
