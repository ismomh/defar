package defar.socle.processus;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;
import java.util.function.Supplier;
import java.util.stream.IntStream;
import java.util.stream.Stream;

import org.apache.fontbox.FontBoxFont;
import org.apache.fontbox.ttf.TrueTypeFont;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDResources;
import org.apache.pdfbox.pdmodel.font.CIDFontMapping;
import org.apache.pdfbox.pdmodel.font.FontMapper;
import org.apache.pdfbox.pdmodel.font.FontMappers;
import org.apache.pdfbox.pdmodel.font.FontMapping;
import org.apache.pdfbox.pdmodel.font.PDCIDSystemInfo;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDFontDescriptor;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.apache.pdfbox.pdmodel.graphics.form.PDFormXObject;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationWidget;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAppearanceDictionary;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAppearanceStream;
import org.apache.pdfbox.pdmodel.interactive.form.PDAcroForm;
import org.apache.pdfbox.pdmodel.interactive.form.PDField;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import defar.socle.documents.CodeDeVerification;
import defar.socle.documents.Pdf;
import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.Entite;
import defar.socle.modele.Modele;
import defar.socle.moteur.Moteur;
import defar.socle.moteur.Probleme;
import defar.socle.moteur.Session;

/**
 * Conformité des documents (docs/conception-documents.md, section 12, étape 5 ; décision 20) : les vecteurs de
 * {@code tests/vecteurs/documents.json} sont rejoués contre une vraie base PostgreSQL, par le calcul des valeurs
 * canoniques du socle ({@link Documents#valeursCanoniques}), sur le modèle minimal que
 * {@code tests/vecteurs/modele-documents.js} construit pour chaque vecteur (écrit par {@code outils/modeles-de-test.sh}
 * sous {@code defar/documents/NN.json}). Les lignes du vecteur (enregistrements, fichiers, tours de circuit, entrées
 * de l'historique) sont écrites dans les tables du modèle et du système, identifiants traduits en UUID stables. On
 * compare les valeurs, jamais les octets d'un PDF. Le vecteur de {@code gabarits.json} est rejoué par
 * {@link Pdf#inventaire}.
 */
class VecteursDocumentsTest {

    private static final Path DOSSIER = Path.of("..", "..", "..", "tests", "vecteurs");

    @SuppressWarnings("unchecked")
    private static Map<String, Object> lire(String nom) {
        return (Map<String, Object>) Json.lire(DOSSIER.resolve(nom));
    }

    @SuppressWarnings("unchecked")
    @TestFactory
    Stream<DynamicTest> valeursCanoniquesEnBase() {
        Map<String, Object> doc = lire("documents.json");
        List<Map<String, Object>> vecteurs = (List<Map<String, Object>>) doc.get("vecteurs");
        assertTrue(vecteurs.size() >= 18, "vecteurs de documents introuvables ou incomplets");
        return IntStream.range(0, vecteurs.size())
                .mapToObj(i -> DynamicTest.dynamicTest((String) vecteurs.get(i).get("nom"), () -> rejouer(doc, vecteurs.get(i), i + 1)));
    }

    @SuppressWarnings("unchecked")
    private static void rejouer(Map<String, Object> doc, Map<String, Object> v, int rang) throws IOException {
        Modele modele = modeleDuVecteur(rang);
        String adresse = BaseDeTest.adresseOuIgnorer();
        String schema = BaseDeTest.nouveauSchema();
        JdbcTemplate administration = new JdbcTemplate(new DriverManagerDataSource(adresse));
        administration.execute("CREATE SCHEMA " + Nommage.citer(schema));
        try {
            DriverManagerDataSource donnees = new DriverManagerDataSource(adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + schema);
            JdbcTemplate jdbc = new JdbcTemplate(donnees);
            Magasin magasin = new Magasin(jdbc, new DataSourceTransactionManager(donnees), modele);
            Moteur moteur = new Moteur(modele, magasin, new Ilots(List.of()), MoteurDeProcessus::new, null);
            magasin.recreerSchema();
            Map<String, Object> document = (Map<String, Object>) doc.get("document");
            Map<String, Object> entites = (Map<String, Object>) doc.get("entites");
            String ref = "vecteurs:" + document.get("entity");
            Map<String, String> empreintes = new LinkedHashMap<>();
            moteur.transaction(() -> {
                // Fichiers cités par le vecteur : déposés sous l'identifiant « fichier-<nom> ».
                ((Map<String, String>) doc.get("fichiers")).forEach((nom, chemin) -> {
                    byte[] octets = octets(chemin);
                    empreintes.put(nom, CodeDeVerification.sha256(octets));
                    magasin.deposerFichier(new Magasin.Fichier(uuid("fichier-" + nom), Path.of(chemin).getFileName().toString(), "image/png",
                            octets.length, octets, null), Instant.parse("2027-01-01T00:00:00Z"));
                });
                ((Map<String, List<Map<String, Object>>>) v.get("donnees")).forEach((nomEntite, lignes) -> {
                    Map<String, Object> membres = (Map<String, Object>) ((Map<String, Object>) entites.get(nomEntite)).get("membres");
                    Entite e = modele.entite("vecteurs:" + nomEntite);
                    for (Map<String, Object> ligne : lignes) {
                        Map<String, Object> enr = new LinkedHashMap<>();
                        enr.put(Magasin.ID, uuid((String) ligne.get("id")));
                        enr.put(Magasin.VERSION, 1);
                        ligne.forEach((cle, valeur) -> {
                            if (cle.equals("id")) {
                                return;
                            }
                            Map<String, Object> d = (Map<String, Object>) membres.get(cle);
                            Object type = d == null ? null : d.get("type");
                            if (valeur instanceof String s && ("image".equals(type) || "file".equals(type))) {
                                enr.put(cle, uuid("fichier-" + s));
                            } else if (valeur instanceof String s && d != null && d.get("relation") != null) {
                                enr.put(cle, uuid(s));
                            } else if (valeur instanceof Number n) {
                                enr.put(cle, new BigDecimal(n.toString()));
                            } else {
                                enr.put(cle, valeur);
                            }
                        });
                        magasin.inserer(e, enr);
                    }
                });
                String enregistrement = uuid((String) v.get("enregistrement"));
                for (Map<String, Object> t : (List<Map<String, Object>>) v.getOrDefault("tours", List.of())) {
                    jdbc.update("INSERT INTO " + Nommage.citer(Nommage.TABLE_APPROBATIONS) + " (\"id\", \"entite\", \"enregistrement\", \"workflow\", "
                            + "\"transition\", \"circuit\", \"statut\", \"ouverte_le\", \"etapes\") VALUES (?, ?, ?, 'cycle', 'soumettre', ?, 'closed', ?, '[]'::jsonb)",
                            UUID.fromString(uuid((String) t.get("id"))), ref, UUID.fromString(enregistrement), t.get("circuit"),
                            OffsetDateTime.parse("2027-01-10T00:00:00Z"));
                }
                int n = 0;
                for (Map<String, Object> h : (List<Map<String, Object>>) v.getOrDefault("historique", List.of())) {
                    Map<String, Object> par = (Map<String, Object>) h.get("by");
                    jdbc.update("INSERT INTO " + Nommage.citer(Nommage.TABLE_HISTORIQUE) + " (\"id\", \"entite\", \"enregistrement\", \"sorte\", \"instant\", "
                            + "\"par\", \"par_libelle\", \"transition\", \"circuit\", \"circuit_ouvert\", \"etape\", \"issue\", \"etat_depart\", "
                            + "\"etat_arrivee\", \"libelles\", \"source\") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, 'engine')",
                            UUID.fromString(uuid("h" + ++n)), ref, UUID.fromString(enregistrement), h.get("kind"), OffsetDateTime.parse((String) h.get("at")),
                            par.get("login"), par.get("label"), h.get("transition"), h.get("circuit"),
                            h.get("run") == null ? null : UUID.fromString(uuid((String) h.get("run"))), h.get("step"), h.get("outcome"), h.get("from"),
                            h.get("to"), Json.ecrire(h.get("onBehalfOf") == null ? Map.of() : Map.of("onBehalfOf", h.get("onBehalfOf"))));
                }
                return null;
            });
            Map<String, Object> options = (Map<String, Object>) v.get("options");
            Supplier<Map<String, Object>> calculer = () -> moteur.transaction(() -> {
                Documents documents = new Documents(moteur, new Historique(moteur, new Workflows(modele), jdbc));
                Map<String, Object> enr = magasin.lire(modele.entite(ref), uuid((String) v.get("enregistrement")));
                return documents.valeursCanoniques("vecteurs:fiche", modele.entite(ref), enr, Session.SYSTEME, List.of(),
                        Boolean.TRUE.equals(options.get("definitive")), (String) options.get("code"), (String) options.get("producedAt")).valeurs();
            });
            if (v.get("refus") != null) {
                Probleme refus = org.junit.jupiter.api.Assertions.assertThrows(Probleme.class, calculer::get);
                assertEquals(Json.ecrire(List.of(new TreeMap<>((Map<String, Object>) v.get("refus")))),
                        Json.ecrire(refus.erreurs().stream().map(TreeMap::new).toList()));
                return;
            }
            Map<String, Object> valeurs = calculer.get();
            assertEquals(Documents.FORMAT, valeurs.get("format"));
            assertEquals(options.get("definitive"), valeurs.get("definitive"));
            assertEquals(options.get("producedAt"), valeurs.get("producedAt"));
            assertEquals(empreintes.get(document.get("gabarit")), valeurs.get("template"));
            Map<String, Object> champs = (Map<String, Object>) valeurs.get("fields");
            Map<String, Object> attendu = (Map<String, Object>) v.get("attendu");
            Map<String, Object> vus = new TreeMap<>();
            attendu.keySet().forEach(k -> vus.put(k, champs.get(k)));
            assertEquals(Json.ecrire(new TreeMap<>(attendu)), Json.ecrire(vus));
            TreeSet<String> cites = new TreeSet<>(((Map<String, Object>) v.get("fields")).keySet());
            cites.addAll((List<String>) v.getOrDefault("blank", List.of()));
            assertEquals(cites, new TreeSet<>(champs.keySet()), "un champ par champ lié ou laissé vide");
        } finally {
            administration.execute("DROP SCHEMA IF EXISTS " + Nommage.citer(schema) + " CASCADE");
        }
    }

    /** Le vecteur des gabarits : l'inventaire du gabarit fictif, relu par PDFBox, est celui de la référence (pdf-lib). */
    @SuppressWarnings("unchecked")
    @Test
    void inventaireDesGabarits() throws IOException {
        for (Map<String, Object> v : (List<Map<String, Object>>) lire("gabarits.json").get("vecteurs")) {
            byte[] octets = octets((String) v.get("gabarit"));
            assertEquals(v.get("empreinte"), CodeDeVerification.sha256(octets), (String) v.get("nom"));
            Map<String, Object> attendu = (Map<String, Object>) v.get("attendu");
            Pdf.Inventaire inventaire = Pdf.inventaire(octets);
            Map<String, Object> obtenu = new LinkedHashMap<>();
            obtenu.put("pages", inventaire.pages());
            List<Object> champs = new ArrayList<>();
            for (Pdf.Champ c : inventaire.champs()) {
                Map<String, Object> champ = new LinkedHashMap<>();
                champ.put("name", c.nom());
                champ.put("type", c.type());
                champ.put("page", c.page());
                champ.put("rect", c.rect());
                if (c.maxLength() != null) {
                    champ.put("maxLength", c.maxLength());
                }
                if (c.multiline()) {
                    champ.put("multiline", true);
                }
                if (c.options() != null) {
                    champ.put("options", c.options());
                }
                champs.add(champ);
            }
            obtenu.put("champs", champs);
            obtenu.put("problemes", inventaire.problemes());
            obtenu.put("actions", inventaire.actions());
            // Les nombres se comparent par leur valeur (301 et 301.0 sont le même rectangle).
            assertEquals(Json.ecrire(normaliser(attendu)), Json.ecrire(normaliser(obtenu)), (String) v.get("nom"));
        }
    }

    /**
     * Vecteurs de rendu (« rendus » de {@code documents.json}, décision 10) : le gabarit fictif rempli dans une police
     * donnée ; un caractère sans glyphe ou une police dont la licence interdit l'embarquement font échouer le rendu avec
     * le message de la référence, mot pour mot.
     */
    @SuppressWarnings("unchecked")
    @TestFactory
    Stream<DynamicTest> rendusDansUnePolice() {
        Map<String, Object> rendus = (Map<String, Object>) lire("documents.json").get("rendus");
        List<Map<String, Object>> vecteurs = (List<Map<String, Object>>) rendus.get("vecteurs");
        assertTrue(vecteurs.size() >= 8, "vecteurs de rendu introuvables ou incomplets");
        byte[] gabarit = octets((String) rendus.get("gabarit"));
        byte[] image = octets("fichiers/image-fictive.png");
        return vecteurs.stream().map(v -> DynamicTest.dynamicTest((String) v.get("nom"), () -> {
            byte[] police = v.get("police") == null ? Pdf.octetsDeLaPoliceParDefaut() : octets((String) v.get("police"));
            List<Pdf.Valeur> champs = new ArrayList<>();
            for (Map<String, Object> c : (List<Map<String, Object>>) v.get("champs")) {
                champs.add(new Pdf.Valeur((String) c.get("name"), (String) c.get("type"), c.get("valeur")));
            }
            Map<String, Object> attendu = (Map<String, Object>) v.get("attendu");
            Pdf.Remplissage spec = new Pdf.Remplissage(gabarit, police, champs, Map.of("image", image), (String) v.get("mention"), "{}",
                    "2027-01-15T10:00:00Z");
            if (attendu.get("erreur") != null) {
                Pdf.ErreurDeRendu e = org.junit.jupiter.api.Assertions.assertThrows(Pdf.ErreurDeRendu.class, () -> Pdf.remplir(spec));
                assertEquals(attendu.get("erreur"), e.getMessage());
                return;
            }
            Map<String, Pdf.ChampRempli> remplis = Pdf.champsRemplis(Pdf.remplir(spec));
            for (Pdf.Valeur c : champs) {
                if (c.type().equals("text")) {
                    // PDFBox relit une fin de ligne CR ou CR LF comme elle a été écrite ; seul le texte compte ici.
                    assertEquals(String.valueOf(c.valeur()).replace("\r\n", "\n").replace('\r', '\n'),
                            String.valueOf(remplis.get(c.nom()).valeur()).replace("\r\n", "\n").replace('\r', '\n'), c.nom());
                }
            }
        }));
    }

    /**
     * La garde de licence de {@link Pdf#interditDEmbarquer} suit PDFBox : sans elle, PDFBox refuserait lui-même la police
     * restreinte du vecteur (« This font does not permit embedding ») ; il charge la police réduite, sans restriction.
     */
    @Test
    void pdfboxRefuseLaPoliceRestreinte() throws IOException {
        try (PDDocument doc = new PDDocument()) {
            IOException e = org.junit.jupiter.api.Assertions.assertThrows(IOException.class,
                    () -> PDType0Font.load(doc, new java.io.ByteArrayInputStream(octets("fichiers/police-restreinte.ttf")), false));
            assertTrue(e.getMessage().contains("does not permit embedding"), e.getMessage());
            PDType0Font.load(doc, new java.io.ByteArrayInputStream(octets("fichiers/police-reduite.ttf")), false);
        }
        assertEquals(null, Pdf.interditDEmbarquer(octets("fichiers/police-reduite.ttf")));
        assertTrue(Pdf.interditDEmbarquer(octets("fichiers/police-restreinte.ttf")).contains("Restricted License embedding"));
    }

    /** Le gabarit des vecteurs, rempli par le socle, garde les valeurs jointes et ses champs en lecture seule. */
    @Test
    void remplissageDuGabaritFictif() throws IOException {
        Map<String, Object> valeurs = new LinkedHashMap<>();
        valeurs.put("format", Documents.FORMAT);
        valeurs.put("fields", Map.of("texte", "VEC-0001"));
        // Police par défaut, sans police du système (section 14) : un FontMapper qui refuse toute demande remplace celui de
        // PDFBox le temps du remplissage ; si PDFBox cherchait une police du système (pour un champ ou pour la mention),
        // le remplissage échouerait.
        FontMapper precedent = FontMappers.instance();
        FontMappers.set(new SansPoliceDuSysteme());
        byte[] pdf;
        try {
            pdf = remplirLeGabaritFictif(valeurs);
        } finally {
            FontMappers.set(precedent);
        }
        assertEquals(Json.ecrire(valeurs), Json.ecrire(Json.lire(Pdf.valeursJointes(pdf))));
        Map<String, Pdf.ChampRempli> champs = Pdf.champsRemplis(pdf);
        assertEquals("VEC-0001", champs.get("texte").valeur());
        assertEquals("Première ligne\nSeconde ligne ŋ", champs.get("multiligne").valeur());
        assertEquals("Agent Un", champs.get("nom_ŋ").valeur());
        assertTrue(champs.values().stream().allMatch(Pdf.ChampRempli::lectureSeule), "tous les champs en lecture seule");
        // Relu par PDFBox : toute police de l'apparence d'un champ est DejaVu Sans, embarquée ; chaque page porte DejaVu
        // Sans embarquée (la mention), et n'a pas d'autre police que celles que le gabarit y avait déjà (ses textes fixes).
        Map<String, String> duGabarit = new TreeMap<>();
        try (PDDocument doc = Loader.loadPDF(octets("fichiers/gabarit-fictif.pdf"))) {
            relever(doc, duGabarit);
        }
        Map<String, String> polices = new TreeMap<>();
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            relever(doc, polices);
        }
        Map<String, String> champsSeuls = new TreeMap<>(polices);
        champsSeuls.keySet().removeIf(o -> !o.startsWith("champ"));
        assertTrue(!champsSeuls.isEmpty(), "aucune police relevée dans les champs : " + polices);
        champsSeuls.forEach((ou, police) -> assertTrue(police.equals("Type0 embarquée DejaVuSans") || police.matches("Type0 embarquée [A-Z]{6}\\+DejaVuSans"),
                ou + " : " + police));
        int pages;
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            pages = doc.getNumberOfPages();
        }
        for (int rang = 1; rang <= pages; rang++) {
            String page = "page " + rang + "/";
            assertTrue(polices.entrySet().stream().anyMatch(x -> x.getKey().startsWith(page) && x.getValue().startsWith("Type0 embarquée") && x.getValue().contains("DejaVuSans")),
                    "la mention est écrite en DejaVu Sans embarquée : " + polices);
        }
        polices.forEach((ou, police) -> assertTrue(!ou.startsWith("page") || police.contains("DejaVuSans") || duGabarit.containsValue(police),
                ou + " : police qui n'est ni DejaVu Sans ni une police du gabarit : " + police));
    }

    /** Polices de l'apparence normale des widgets de chaque champ, et des ressources de chaque page. */
    private static void relever(PDDocument doc, Map<String, String> polices) throws IOException {
        PDAcroForm form = doc.getDocumentCatalog().getAcroForm(null);
        if (form != null) {
            for (PDField champ : form.getFieldTree()) {
                for (PDAnnotationWidget widget : champ.getWidgets()) {
                    PDAppearanceDictionary apparence = widget.getAppearance();
                    PDAppearanceStream normale = apparence == null || apparence.getNormalAppearance() == null || apparence.getNormalAppearance().isSubDictionary()
                            ? null : apparence.getNormalAppearance().getAppearanceStream();
                    if (normale != null) {
                        relever(normale.getResources(), "champ « " + champ.getFullyQualifiedName() + " »", polices);
                    }
                }
            }
        }
        int rang = 0;
        for (PDPage page : doc.getPages()) {
            rang++;
            relever(page.getResources(), "page " + rang, polices);
        }
    }

    private static byte[] remplirLeGabaritFictif(Map<String, Object> valeurs) {
        byte[] gabarit = octets("fichiers/gabarit-fictif.pdf");
        byte[] image = octets("fichiers/image-fictive.png");
        return Pdf.remplir(new Pdf.Remplissage(gabarit, Pdf.octetsDeLaPoliceParDefaut(),
                List.of(new Pdf.Valeur("texte", "text", "VEC-0001"), new Pdf.Valeur("multiligne", "text", "Première ligne\nSeconde ligne ŋ"),
                        new Pdf.Valeur("case", "checkbox", true), new Pdf.Valeur("radio", "radio", "Deux"),
                        new Pdf.Valeur("deroulante", "dropdown", "Bêta"), new Pdf.Valeur("liste", "list", null), new Pdf.Valeur("nom_ŋ", "text", "Agent Un")),
                Map.of("image", image), "Document non définitif", Json.ecrire(valeurs), "2027-01-15T10:00:00Z"));
    }

    /** Polices de ces ressources (et des XObject de formulaire qu'elles contiennent) : « origine/nom » → description. */
    private static void relever(PDResources ressources, String origine, Map<String, String> polices) throws IOException {
        if (ressources == null) {
            return;
        }
        for (COSName nom : ressources.getFontNames()) {
            PDFont police = ressources.getFont(nom);
            polices.put(origine + "/" + nom.getName(), (police instanceof PDType0Font ? "Type0" : police.getClass().getSimpleName())
                    + (police.isEmbedded() ? " embarquée " : " non embarquée ") + police.getName());
        }
        for (COSName nom : ressources.getXObjectNames()) {
            if (ressources.getXObject(nom) instanceof PDFormXObject formulaire) {
                relever(formulaire.getResources(), origine + "/" + nom.getName(), polices);
            }
        }
    }

    /** FontMapper qui refuse toute police du système. */
    private static final class SansPoliceDuSysteme implements FontMapper {
        @Override
        public FontMapping<TrueTypeFont> getTrueTypeFont(String nom, PDFontDescriptor descripteur) {
            throw new AssertionError("police du système demandée : " + nom);
        }

        @Override
        public FontMapping<FontBoxFont> getFontBoxFont(String nom, PDFontDescriptor descripteur) {
            throw new AssertionError("police du système demandée : " + nom);
        }

        @Override
        public CIDFontMapping getCIDFont(String nom, PDFontDescriptor descripteur, PDCIDSystemInfo systeme) {
            throw new AssertionError("police du système demandée : " + nom);
        }
    }

    /** La police par défaut est DejaVu Sans, embarquée dans le socle avec sa licence. */
    @Test
    void policeParDefaut() throws IOException {
        byte[] police = Pdf.octetsDeLaPoliceParDefaut();
        assertTrue(police.length > 100_000, "police par défaut introuvable");
        try (InputStream licence = Pdf.class.getClassLoader().getResourceAsStream("defar/socle/polices/LICENCE-DejaVu.txt")) {
            assertTrue(licence != null, "licence de la police introuvable");
        }
    }

    /** Code de vérification : mêmes valeurs que {@code src/execution/documents.js}. */
    @Test
    void codeDeVerification() {
        assertEquals("XHCN-518V-G18Y", CodeDeVerification.code("abc", "def"));
        assertEquals("7KQ2-M9XD-4TRE", CodeDeVerification.normalise(" 7kq2-m9xd-4tre "));
        assertEquals("0110-0000-0000", CodeDeVerification.normalise("OIL0-0000-0000"));
        // Blancs de JavaScript : espace insécable (U+00A0) et espace fine insécable (U+202F), courants dans un texte français.
        assertEquals("7KQ2-M9XD-4TRE", CodeDeVerification.normalise("7KQ2\u00A0M9XD\u202F4TRE"));
        assertEquals("7KQ2-M9XD-4TRE", CodeDeVerification.normalise("7KQ2 M9XD 4TRE"));
    }

    @SuppressWarnings("unchecked")
    private static Object normaliser(Object o) {
        if (o instanceof Map<?, ?> m) {
            Map<String, Object> copie = new LinkedHashMap<>();
            ((Map<String, Object>) m).forEach((k, v) -> copie.put(k, normaliser(v)));
            return copie;
        }
        if (o instanceof List<?> l) {
            return l.stream().map(VecteursDocumentsTest::normaliser).toList();
        }
        if (o instanceof Number n) {
            BigDecimal d = new BigDecimal(n.toString()).stripTrailingZeros();
            return d.scale() <= 0 ? d.toBigInteger() : d;
        }
        return o;
    }

    private static Modele modeleDuVecteur(int rang) {
        String nom = String.format("/defar/documents/%02d.json", rang);
        try (InputStream flux = VecteursDocumentsTest.class.getResourceAsStream(nom)) {
            if (flux == null) {
                throw new IllegalStateException("ressource de test introuvable : " + nom + " (outils/modeles-de-test.sh)");
            }
            return ChargeurModele.charger(flux);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static byte[] octets(String chemin) {
        try {
            return Files.readAllBytes(DOSSIER.resolve(chemin));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** UUID stable qui écrit un identifiant du vecteur. */
    private static String uuid(String nom) {
        return UUID.nameUUIDFromBytes(nom.getBytes(StandardCharsets.UTF_8)).toString();
    }
}
