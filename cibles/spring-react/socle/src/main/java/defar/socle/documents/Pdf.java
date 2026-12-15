package defar.socle.documents;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.GregorianCalendar;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.TreeSet;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSArray;
import org.apache.pdfbox.cos.COSBase;
import org.apache.pdfbox.cos.COSDictionary;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.cos.COSNumber;
import org.apache.pdfbox.cos.COSObject;
import org.apache.pdfbox.pdfwriter.compress.CompressParameters;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDDocumentCatalog;
import org.apache.pdfbox.pdmodel.PDDocumentInformation;
import org.apache.pdfbox.pdmodel.PDDocumentNameDictionary;
import org.apache.pdfbox.pdmodel.PDEmbeddedFilesNameTreeNode;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.PDResources;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.common.filespecification.PDComplexFileSpecification;
import org.apache.pdfbox.pdmodel.common.filespecification.PDEmbeddedFile;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotation;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationWidget;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAppearanceDictionary;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAppearanceStream;
import org.apache.pdfbox.pdmodel.interactive.form.PDAcroForm;
import org.apache.pdfbox.pdmodel.interactive.form.PDCheckBox;
import org.apache.pdfbox.pdmodel.interactive.form.PDChoice;
import org.apache.pdfbox.pdmodel.interactive.form.PDComboBox;
import org.apache.pdfbox.pdmodel.interactive.form.PDField;
import org.apache.pdfbox.pdmodel.interactive.form.PDListBox;
import org.apache.pdfbox.pdmodel.interactive.form.PDPushButton;
import org.apache.pdfbox.pdmodel.interactive.form.PDRadioButton;
import org.apache.pdfbox.pdmodel.interactive.form.PDSignatureField;
import org.apache.pdfbox.pdmodel.interactive.form.PDTerminalField;
import org.apache.pdfbox.pdmodel.interactive.form.PDTextField;
import org.apache.pdfbox.pdmodel.interactive.form.PDVariableText;

/**
 * Lecture et remplissage des gabarits PDF à champs par PDFBox (docs/conception-documents.md, section 6, décisions 16
 * et 17) : portage de {@code src/pdf/pdf.js}, qui le fait avec pdf-lib dans le moteur de référence. Rien ici ne lit le
 * modèle : on reçoit des octets et des valeurs déjà mises en forme, on rend des octets ou un inventaire.
 * <p>
 * Les deux moteurs ne rendent pas les mêmes octets (bibliothèques, sous-ensembles de police, identifiant du document) :
 * on ne compare jamais que les valeurs canoniques jointes ({@value #NOM_DES_VALEURS}) et les valeurs des champs.
 */
public final class Pdf {

    /** Nom du fichier joint qui porte les valeurs canoniques. */
    public static final String NOM_DES_VALEURS = "valeurs.json";

    /**
     * Police par défaut des documents : DejaVu Sans (licence Bitstream Vera, modifications de DejaVu dans le domaine
     * public ; {@code defar/socle/polices/LICENCE-DejaVu.txt}), embarquée dans le socle avec les mêmes octets que la
     * référence ({@code src/pdf/polices/}) : aucune police du système n'est lue.
     */
    public static final String POLICE_PAR_DEFAUT = "defar/socle/polices/DejaVuSans.ttf";

    /** Clés qui portent du JavaScript ou une action (liste fermée de {@code src/ressources.js}, {@code CLES_ACTIONS}). */
    static final List<String> CLES_ACTIONS = List.of("JavaScript", "JS", "OpenAction", "AA", "Launch", "SubmitForm", "ImportData", "GoToR", "GoToE",
            "RichMedia");
    /** Types d'action (/S), tous refusés ({@code TYPES_D_ACTION} de {@code src/ressources.js}). */
    static final List<String> TYPES_D_ACTION = List.of("GoTo", "GoToR", "GoToE", "GoToDp", "Launch", "Thread", "URI", "Sound", "Movie", "Hide", "Named",
            "SubmitForm", "ResetForm", "ImportData", "SetOCGState", "Rendition", "Trans", "GoTo3DView", "JavaScript", "RichMediaExecute");

    private static volatile byte[] policeParDefaut;

    private Pdf() {
    }

    /** Octets de la police par défaut, lus une fois depuis le socle. */
    public static byte[] octetsDeLaPoliceParDefaut() {
        byte[] lus = policeParDefaut;
        if (lus == null) {
            try (InputStream flux = Pdf.class.getClassLoader().getResourceAsStream(POLICE_PAR_DEFAUT)) {
                if (flux == null) {
                    throw new IllegalStateException("police par défaut absente du socle : " + POLICE_PAR_DEFAUT);
                }
                lus = flux.readAllBytes();
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
            policeParDefaut = lus;
        }
        return lus;
    }

    // ---------------------------------------------------------------- inventaire

    /**
     * Champ d'un gabarit.
     *
     * @param nom       nom complet
     * @param type      text, checkbox, radio, dropdown, list, button, signature
     * @param page      page du premier widget (à partir de 1 ; 0 si on ne la trouve pas)
     * @param rect      [x, y, largeur, hauteur] du premier widget, arrondis à deux décimales
     * @param maxLength longueur maximale d'un texte, ou {@code null}
     * @param multiline texte sur plusieurs lignes
     * @param options   options d'un radio, d'une liste déroulante ou d'une liste, ou {@code null}
     */
    public record Champ(String nom, String type, int page, List<Double> rect, Integer maxLength, boolean multiline, List<String> options) {
    }

    /**
     * Inventaire d'un gabarit.
     *
     * @param pages     nombre de pages
     * @param champs    champs dans l'ordre du formulaire
     * @param problemes ce qui rend le gabarit inutilisable (chiffré, XFA, champ sans nom, noms en double, illisible)
     * @param actions   JavaScript et actions trouvés en parcourant les objets (« /Clé » ou « /S /Type »), triés
     */
    public record Inventaire(int pages, List<Champ> champs, List<String> problemes, List<String> actions) {
    }

    /** Inventaire d'un gabarit, comme {@code inventaire} de {@code src/pdf/pdf.js}. */
    public static Inventaire inventaire(byte[] octets) {
        PDDocument doc;
        try {
            doc = Loader.loadPDF(octets);
        } catch (IOException | RuntimeException e) {
            return new Inventaire(0, List.of(), List.of("PDF illisible par la bibliothèque PDF : " + e.getMessage()), List.of());
        }
        try (doc) {
            List<String> problemes = new ArrayList<>();
            if (doc.isEncrypted()) {
                problemes.add("le gabarit est chiffré : déposez-le sans mot de passe ni restriction");
            }
            List<PDPage> pages = new ArrayList<>();
            doc.getPages().forEach(pages::add);
            PDAcroForm form = doc.getDocumentCatalog().getAcroForm(null);
            List<Champ> champs = new ArrayList<>();
            if (form != null) {
                if (form.hasXFA()) {
                    problemes.add("le gabarit est un formulaire XFA : seul un PDF à champs (AcroForm) est admis");
                }
                Set<String> vus = new LinkedHashSet<>();
                for (PDField champ : form.getFieldTree()) {
                    if (!(champ instanceof PDTerminalField terminal)) {
                        continue;
                    }
                    String partiel = champ.getPartialName();
                    String nom = champ.getFullyQualifiedName();
                    if (partiel == null || partiel.isEmpty() || nom == null || nom.isEmpty()) {
                        problemes.add("un champ du gabarit n'a pas de nom");
                        continue;
                    }
                    if (!vus.add(nom)) {
                        problemes.add("deux champs du gabarit s'appellent « " + nom + " »");
                        continue;
                    }
                    champs.add(champ(doc, pages, terminal, nom));
                }
            }
            return new Inventaire(pages.size(), List.copyOf(champs), List.copyOf(problemes), actions(doc));
        } catch (IOException e) {
            return new Inventaire(0, List.of(), List.of("PDF illisible par la bibliothèque PDF : " + e.getMessage()), List.of());
        }
    }

    private static Champ champ(PDDocument doc, List<PDPage> pages, PDTerminalField champ, String nom) {
        String type = sorte(champ);
        List<PDAnnotationWidget> widgets = champ.getWidgets();
        int page = 0;
        List<Double> rect = List.of(0d, 0d, 0d, 0d);
        if (!widgets.isEmpty()) {
            PDAnnotationWidget premier = widgets.get(0);
            rect = rectangle(premier);
            COSBase p = premier.getCOSObject().getDictionaryObject(COSName.P);
            for (int i = 0; i < pages.size() && p != null; i++) {
                if (pages.get(i).getCOSObject() == p) {
                    page = i + 1;
                }
            }
            if (page == 0) {
                page = pageParLesAnnotations(pages, premier) + 1;
            }
        }
        Integer maxLength = null;
        boolean multiline = false;
        List<String> options = null;
        if (champ instanceof PDTextField texte) {
            if (texte.getMaxLen() >= 0) {
                maxLength = texte.getMaxLen();
            }
            multiline = texte.isMultiline();
        } else if (champ instanceof PDRadioButton radio) {
            options = optionsDuRadio(radio);
        } else if (champ instanceof PDChoice choix) {
            options = List.copyOf(choix.getOptionsDisplayValues());
        }
        return new Champ(nom, type, page, rect, maxLength, multiline, options);
    }

    private static int pageParLesAnnotations(List<PDPage> pages, PDAnnotationWidget widget) {
        for (int i = 0; i < pages.size(); i++) {
            try {
                for (PDAnnotation annotation : pages.get(i).getAnnotations()) {
                    if (annotation.getCOSObject() == widget.getCOSObject()) {
                        return i;
                    }
                }
            } catch (IOException e) {
                // page sans annotations lisibles : on passe à la suivante
            }
        }
        return -1;
    }

    /** Options d'un groupe de boutons radio : ses valeurs d'export (/Opt), sinon les valeurs « activé » de ses widgets. */
    private static List<String> optionsDuRadio(PDRadioButton radio) {
        List<String> export = radio.getExportValues();
        if (export != null && !export.isEmpty()) {
            return List.copyOf(export);
        }
        List<String> actives = new ArrayList<>();
        for (PDAnnotationWidget widget : radio.getWidgets()) {
            PDAppearanceDictionary apparence = widget.getAppearance();
            if (apparence == null || apparence.getNormalAppearance() == null || !apparence.getNormalAppearance().isSubDictionary()) {
                continue;
            }
            for (COSName etat : apparence.getNormalAppearance().getSubDictionary().keySet()) {
                if (!COSName.Off.equals(etat)) {
                    actives.add(etat.getName());
                }
            }
        }
        return List.copyOf(actives);
    }

    /** Rectangle brut (/Rect) du widget : [x1, y1, x2 − x1, y2 − y1], comme pdf-lib, arrondi à deux décimales. */
    private static List<Double> rectangle(PDAnnotationWidget widget) {
        COSArray brut = widget.getCOSObject().getCOSArray(COSName.RECT);
        if (brut == null || brut.size() < 4) {
            return List.of(0d, 0d, 0d, 0d);
        }
        double[] r = new double[4];
        for (int i = 0; i < 4; i++) {
            r[i] = brut.getObject(i) instanceof COSNumber n ? Double.parseDouble(Float.toString(n.floatValue())) : 0;
        }
        return List.of(arrondi(r[0]), arrondi(r[1]), arrondi(r[2] - r[0]), arrondi(r[3] - r[1]));
    }

    /** Arrondi à deux décimales, comme {@code Math.round(x * 100) / 100}. */
    private static double arrondi(double x) {
        return Math.floor(x * 100 + 0.5) / 100;
    }

    /** Sorte d'un champ de formulaire. */
    static String sorte(PDField champ) {
        if (champ instanceof PDTextField) {
            return "text";
        }
        if (champ instanceof PDCheckBox) {
            return "checkbox";
        }
        if (champ instanceof PDRadioButton) {
            return "radio";
        }
        if (champ instanceof PDComboBox) {
            return "dropdown";
        }
        if (champ instanceof PDListBox) {
            return "list";
        }
        if (champ instanceof PDPushButton) {
            return "button";
        }
        if (champ instanceof PDSignatureField) {
            return "signature";
        }
        return "inconnu";
    }

    /** JavaScript et actions trouvés dans les objets du document : « /Clé » ou « /S /Type », triés. */
    private static List<String> actions(PDDocument doc) {
        Set<String> trouvees = new TreeSet<>();
        Map<COSBase, Boolean> vus = new IdentityHashMap<>();
        List<COSBase> aVoir = new ArrayList<>();
        aVoir.add(doc.getDocument().getTrailer());
        for (COSObject objet : doc.getDocument().getXrefTable().keySet().stream().map(cle -> doc.getDocument().getObjectFromPool(cle)).toList()) {
            aVoir.add(objet);
        }
        while (!aVoir.isEmpty()) {
            COSBase objet = aVoir.remove(aVoir.size() - 1);
            if (objet instanceof COSObject indirect) {
                objet = indirect.getObject();
            }
            if (objet == null || vus.put(objet, Boolean.TRUE) != null) {
                continue;
            }
            if (objet instanceof COSDictionary dict) {
                for (Map.Entry<COSName, COSBase> entree : dict.entrySet()) {
                    String cle = entree.getKey().getName();
                    if (CLES_ACTIONS.contains(cle)) {
                        trouvees.add("/" + cle);
                    }
                    COSBase valeur = entree.getValue() instanceof COSObject indirect ? indirect.getObject() : entree.getValue();
                    if ("S".equals(cle) && valeur instanceof COSName type && TYPES_D_ACTION.contains(type.getName())) {
                        trouvees.add("/S /" + type.getName());
                    }
                    aVoir.add(entree.getValue());
                }
            } else if (objet instanceof COSArray tableau) {
                for (int i = 0; i < tableau.size(); i++) {
                    aVoir.add(tableau.get(i));
                }
            }
        }
        return List.copyOf(trouvees);
    }

    // ---------------------------------------------------------------- remplissage

    /**
     * Valeur à écrire dans un champ : texte (text, radio, dropdown, list), booléen (checkbox) ou {@code null}.
     *
     * @param nom    nom complet du champ
     * @param type   sorte du champ dans l'inventaire du modèle
     * @param valeur valeur rendue
     */
    public record Valeur(String nom, String type, Object valeur) {
    }

    /**
     * Ce qu'il faut pour remplir un gabarit.
     *
     * @param gabarit octets du gabarit
     * @param police  octets TrueType ou OpenType de la police d'écriture
     * @param champs  valeurs des champs (hors boutons)
     * @param images  nom d'un bouton → octets PNG ou JPEG
     * @param mention texte dessiné au bas de chaque page, ou {@code null}
     * @param valeurs texte JSON joint sous {@value #NOM_DES_VALEURS}
     * @param instant dates du document (ISO), ou {@code null}
     */
    public record Remplissage(byte[] gabarit, byte[] police, List<Valeur> champs, Map<String, byte[]> images, String mention, String valeurs,
            String instant) {
    }

    /**
     * Remplit un gabarit, comme {@code remplir} de {@code src/pdf/pdf.js} : l'apparence des champs est écrite dans la
     * police reçue, embarquée entière (voir plus bas) ; chaque champ est ensuite marqué en lecture seule ; le PDF n'est pas
     * aplati (décision 17). Les valeurs canoniques sont jointes, la mention dessinée sur chaque page.
     *
     * @throws ErreurDeRendu si une valeur ne peut pas être écrite (option absente, longueur maximale dépassée, image
     *                       illisible, gabarit illisible)
     */
    public static byte[] remplir(Remplissage spec) {
        try (PDDocument doc = Loader.loadPDF(spec.gabarit())) {
            PDDocumentCatalog catalogue = doc.getDocumentCatalog();
            PDAcroForm form = catalogue.getAcroForm(null);
            // Police embarquée entière : l'apparence des champs est écrite par PDFBox avec la police relue dans /DR (une autre
            // instance), qu'un sous-ensemble laisserait sans programme de glyphes jusqu'à l'enregistrement ; PDFBox la
            // remplacerait alors par une police du système. Les documents sont plus lourds que ceux de la référence.
            String interdit = interditDEmbarquer(spec.police());
            if (interdit != null) {
                throw new ErreurDeRendu("la police du document ne peut pas être embarquée : " + interdit);
            }
            PDType0Font police = PDType0Font.load(doc, new ByteArrayInputStream(spec.police()), false);
            if (form != null) {
                PDResources ressources = form.getDefaultResources();
                if (ressources == null) {
                    ressources = new PDResources();
                    form.setDefaultResources(ressources);
                }
                String apparence = "/" + ressources.add(police).getName() + " 0 Tf 0 g";
                form.setNeedAppearances(false);
                for (Valeur v : spec.champs()) {
                    PDField champ = form.getField(v.nom());
                    if (champ == null) {
                        throw new ErreurDeRendu("le gabarit n'a pas de champ « " + v.nom() + " »");
                    }
                    ecrire(champ, v, apparence, police);
                }
                for (Map.Entry<String, byte[]> image : spec.images() == null ? List.<Map.Entry<String, byte[]>>of() : spec.images().entrySet()) {
                    if (form.getField(image.getKey()) instanceof PDPushButton bouton) {
                        poserImage(doc, bouton, image.getValue());
                    }
                }
                for (PDField champ : form.getFieldTree()) {
                    if (champ instanceof PDTerminalField) {
                        champ.setReadOnly(true);
                    }
                }
            }
            if (spec.mention() != null) {
                exigerGlyphes(police, spec.mention(), "mention « " + spec.mention() + " »");
                for (PDPage page : doc.getPages()) {
                    mention(doc, page, police, spec.mention());
                }
            }
            Calendar instant = calendrier(spec.instant());
            PDDocumentInformation info = doc.getDocumentInformation();
            info.setProducer("defar");
            info.setCreator("defar");
            info.setCreationDate(instant);
            info.setModificationDate(instant);
            joindre(doc, catalogue, spec.valeurs() == null ? "{}" : spec.valeurs(), instant);
            ByteArrayOutputStream sortie = new ByteArrayOutputStream();
            doc.save(sortie, CompressParameters.NO_COMPRESSION);
            return sortie.toByteArray();
        } catch (ErreurDeRendu e) {
            throw e;
        } catch (IllegalArgumentException e) {
            // Filet : un caractère sans glyphe qu'exigerGlyphes n'aurait pas vu (« No glyph for U+00E7 … »).
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("No glyph for U\\+([0-9A-F]{4,6})").matcher(String.valueOf(e.getMessage()));
            if (m.find()) {
                throw new ErreurDeRendu("la police du document ne dessine pas " + caractereCite(Integer.parseInt(m.group(1), 16)));
            }
            throw new ErreurDeRendu(e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage());
        } catch (IOException | RuntimeException e) {
            throw new ErreurDeRendu(e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage());
        }
    }

    /**
     * Pourquoi la licence inscrite dans une police (champ fsType de sa table OS/2) en interdit l'embarquement, ou
     * {@code null} : les bits que PDFBox refuse (0x0002, 0x0200), avec les messages de {@code interditDEmbarquer} de
     * {@code src/ressources.js}. Le bit 0x0100 (« No subsetting ») n'est pas un refus : la police est embarquée entière.
     */
    public static String interditDEmbarquer(byte[] police) {
        int fsType = fsType(police);
        if ((fsType & 0x0002) != 0) {
            return "sa licence, inscrite dans la police (fsType de la table OS/2), en interdit l'embarquement (« Restricted License embedding »)";
        }
        if ((fsType & 0x0200) != 0) {
            return "sa licence, inscrite dans la police (fsType de la table OS/2), n'en permet que l'embarquement en image (« Bitmap embedding only »)";
        }
        return null;
    }

    /** Champ fsType de la table OS/2 d'une police (décalage 8), ou 0 si elle n'en a pas de lisible. */
    static int fsType(byte[] o) {
        try {
            int tables = lire16(o, 4);
            for (int t = 0; t < tables; t++) {
                int e = 12 + 16 * t;
                if (new String(o, e, 4, StandardCharsets.ISO_8859_1).equals("OS/2")) {
                    int debut = (int) lire32(o, e + 8);
                    return lire32(o, e + 12) >= 10 ? lire16(o, debut + 8) : 0;
                }
            }
        } catch (ArrayIndexOutOfBoundsException e) {
            // répertoire illisible : rien à lire
        }
        return 0;
    }

    private static int lire16(byte[] o, int i) {
        return ((o[i] & 0xff) << 8) | (o[i + 1] & 0xff);
    }

    private static long lire32(byte[] o, int i) {
        return ((long) lire16(o, i) << 16) | lire16(o, i + 2);
    }

    /** Un caractère tel qu'un message le cite : « ç », ou U+0009 pour un blanc ou un caractère invisible (comme la référence). */
    static String caractereCite(int cp) {
        int type = Character.getType(cp);
        boolean invisible = Character.isWhitespace(cp) || Character.isSpaceChar(cp) || type == Character.CONTROL || type == Character.FORMAT
                || type == Character.SURROGATE || type == Character.PRIVATE_USE || type == Character.UNASSIGNED;
        return invisible ? String.format("U+%04X", cp) : "« " + new String(Character.toChars(cp)) + " »";
    }

    /**
     * Refuse un texte dont un caractère (hors fins de ligne) n'a pas de glyphe dans la police : PDFBox lèverait une
     * {@code IllegalArgumentException}, pdf-lib dessinerait .notdef sans rien dire ; les deux moteurs refusent ici avec le
     * même message (« la police du document ne dessine pas « ç » (champ « reference ») »).
     */
    static void exigerGlyphes(PDType0Font police, String texte, String ou) {
        texte.codePoints().filter(cp -> cp != '\r' && cp != '\n' && cp != 0x2028 && cp != 0x2029).forEachOrdered(cp -> {
            try {
                police.encode(new String(Character.toChars(cp)));
            } catch (IllegalArgumentException | IOException e) {
                throw new ErreurDeRendu("la police du document ne dessine pas " + caractereCite(cp) + " (" + ou + ")");
            }
        });
    }

    private static void ecrire(PDField champ, Valeur v, String apparence, PDType0Font police) throws IOException {
        Object valeur = v.valeur();
        String nom = v.nom();
        String ou = "champ « " + nom + " »";
        if (champ instanceof PDVariableText texteVariable) {
            texteVariable.setDefaultAppearance(apparence);
            // L'apparence est réécrite par PDFBox dans la police reçue. L'apparence du gabarit et un /DA propre à un widget
            // sont retirés d'abord : PDFBox chargerait sinon les polices qu'ils citent (Helvetica d'un gabarit fait par
            // pdf-lib, par exemple), et pour une police standard non embarquée il irait la chercher parmi celles du
            // système (VecteursDocumentsTest, police par défaut sans police du système).
            for (PDAnnotationWidget widget : champ.getWidgets()) {
                widget.getCOSObject().removeItem(COSName.DA);
                widget.setAppearance(null);
            }
        }
        switch (champ) {
            case PDTextField texte -> {
                String t = valeur == null ? "" : String.valueOf(valeur);
                exigerGlyphes(police, t, ou);
                if (texte.getMaxLen() >= 0 && t.length() > texte.getMaxLen()) {
                    throw new ErreurDeRendu("le champ « " + nom + " » accepte au plus " + texte.getMaxLen() + " caractères");
                }
                texte.setValue(t);
            }
            case PDCheckBox caseACocher -> {
                if (Boolean.TRUE.equals(valeur)) {
                    caseACocher.check();
                } else {
                    caseACocher.unCheck();
                }
            }
            case PDRadioButton radio -> {
                if (valeur == null) {
                    radio.setValue(COSName.Off.getName());
                } else {
                    List<String> options = optionsDuRadio(radio);
                    if (!options.contains(String.valueOf(valeur))) {
                        throw new ErreurDeRendu("le champ « " + nom + " » n'a pas d'option « " + valeur + " »");
                    }
                    radio.setValue(String.valueOf(valeur));
                }
            }
            case PDChoice choix -> {
                // Une liste montre toutes ses options, une liste déroulante l'option choisie : leurs textes sont dessinés.
                if (choix instanceof PDListBox) {
                    for (String option : choix.getOptionsDisplayValues()) {
                        exigerGlyphes(police, option, ou);
                    }
                } else if (valeur != null) {
                    exigerGlyphes(police, String.valueOf(valeur), ou);
                }
                if (valeur == null) {
                    choix.setValue(List.of());
                } else {
                    List<String> affichees = choix.getOptionsDisplayValues();
                    int i = affichees.indexOf(String.valueOf(valeur));
                    if (i < 0) {
                        throw new ErreurDeRendu("le champ « " + nom + " » n'a pas d'option « " + valeur + " »");
                    }
                    choix.setValue(choix.getOptionsExportValues().get(i));
                }
            }
            default -> {
                // bouton (image posée à part), signature : rien à écrire
            }
        }
    }

    /** Pose une image dans l'apparence d'un bouton : réduite pour tenir dans le cadre, proportions gardées, centrée. */
    private static void poserImage(PDDocument doc, PDPushButton bouton, byte[] octets) throws IOException {
        PDImageXObject image;
        try {
            image = PDImageXObject.createFromByteArray(doc, octets, "image");
        } catch (IOException | IllegalArgumentException e) {
            throw new ErreurDeRendu("l'image du champ « " + bouton.getFullyQualifiedName() + " » est illisible");
        }
        for (PDAnnotationWidget widget : bouton.getWidgets()) {
            PDRectangle cadre = widget.getRectangle();
            float largeur = cadre.getWidth();
            float hauteur = cadre.getHeight();
            float echelle = Math.min(largeur / image.getWidth(), hauteur / image.getHeight());
            float l = image.getWidth() * echelle;
            float h = image.getHeight() * echelle;
            PDAppearanceStream flux = new PDAppearanceStream(doc);
            flux.setBBox(new PDRectangle(largeur, hauteur));
            flux.setResources(new PDResources());
            try (PDPageContentStream dessin = new PDPageContentStream(doc, flux)) {
                dessin.drawImage(image, (largeur - l) / 2, (hauteur - h) / 2, l, h);
            }
            PDAppearanceDictionary apparence = new PDAppearanceDictionary();
            apparence.setNormalAppearance(flux);
            widget.setAppearance(apparence);
        }
    }

    private static void mention(PDDocument doc, PDPage page, PDType0Font police, String mention) throws IOException {
        float taille = 9;
        float largeurPage = page.getMediaBox().getWidth();
        float largeur = police.getStringWidth(mention) / 1000 * taille;
        try (PDPageContentStream dessin = new PDPageContentStream(doc, page, PDPageContentStream.AppendMode.APPEND, true, true)) {
            dessin.beginText();
            dessin.setFont(police, taille);
            dessin.setNonStrokingColor(0.6f, 0.1f, 0.1f);
            dessin.newLineAtOffset(Math.max(8, (largeurPage - largeur) / 2), 12);
            dessin.showText(mention);
            dessin.endText();
        }
    }

    private static Calendar calendrier(String iso) {
        GregorianCalendar calendrier = new GregorianCalendar(TimeZone.getTimeZone("UTC"));
        calendrier.setTimeInMillis(iso == null ? 0 : Instant.parse(iso).toEpochMilli());
        return calendrier;
    }

    /** Joint les valeurs canoniques sous {@value #NOM_DES_VALEURS} : /Names → /EmbeddedFiles → /Names, à plat. */
    private static void joindre(PDDocument doc, PDDocumentCatalog catalogue, String valeurs, Calendar instant) throws IOException {
        byte[] octets = valeurs.getBytes(StandardCharsets.UTF_8);
        PDEmbeddedFile fichier = new PDEmbeddedFile(doc, new ByteArrayInputStream(octets));
        fichier.setSubtype("application/json");
        fichier.setSize(octets.length);
        fichier.setCreationDate(instant);
        fichier.setModDate(instant);
        PDComplexFileSpecification spec = new PDComplexFileSpecification();
        spec.setFile(NOM_DES_VALEURS);
        spec.setFileUnicode(NOM_DES_VALEURS);
        spec.setEmbeddedFile(fichier);
        spec.setEmbeddedFileUnicode(fichier);
        spec.setFileDescription("Valeurs canoniques du document (defar-document-valeurs/1)");
        PDDocumentNameDictionary noms = catalogue.getNames();
        if (noms == null) {
            noms = new PDDocumentNameDictionary(catalogue);
        }
        Map<String, PDComplexFileSpecification> joints = new LinkedHashMap<>();
        PDEmbeddedFilesNameTreeNode existant = noms.getEmbeddedFiles();
        if (existant != null && existant.getNames() != null) {
            joints.putAll(existant.getNames());
        }
        joints.put(NOM_DES_VALEURS, spec);
        PDEmbeddedFilesNameTreeNode arbre = new PDEmbeddedFilesNameTreeNode();
        arbre.setNames(joints);
        noms.setEmbeddedFiles(arbre);
        catalogue.setNames(noms);
    }

    // ---------------------------------------------------------------- relecture

    /** Texte des valeurs canoniques jointes à un PDF ({@value #NOM_DES_VALEURS}), ou {@code null} s'il n'en porte pas. */
    public static String valeursJointes(byte[] octets) {
        try (PDDocument doc = Loader.loadPDF(octets)) {
            PDDocumentNameDictionary noms = doc.getDocumentCatalog().getNames();
            PDEmbeddedFilesNameTreeNode arbre = noms == null ? null : noms.getEmbeddedFiles();
            PDComplexFileSpecification spec = arbre == null ? null : chercher(arbre, NOM_DES_VALEURS);
            PDEmbeddedFile fichier = spec == null ? null : spec.getEmbeddedFileUnicode() != null ? spec.getEmbeddedFileUnicode() : spec.getEmbeddedFile();
            return fichier == null ? null : new String(fichier.toByteArray(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new ErreurDeRendu("PDF illisible : " + e.getMessage());
        }
    }

    private static PDComplexFileSpecification chercher(PDEmbeddedFilesNameTreeNode noeud, String nom) throws IOException {
        Map<String, PDComplexFileSpecification> noms = noeud.getNames();
        if (noms != null && noms.containsKey(nom)) {
            return noms.get(nom);
        }
        if (noeud.getKids() != null) {
            for (var enfant : noeud.getKids()) {
                PDComplexFileSpecification trouve = chercher((PDEmbeddedFilesNameTreeNode) enfant, nom);
                if (trouve != null) {
                    return trouve;
                }
            }
        }
        return null;
    }

    /**
     * Valeur d'un champ relu dans un PDF rempli.
     *
     * @param valeur       texte, booléen, option ou {@code null}
     * @param lectureSeule champ marqué en lecture seule
     */
    public record ChampRempli(Object valeur, boolean lectureSeule) {
    }

    /** Valeurs des champs d'un PDF rempli : nom → valeur et lecture seule (tests et vérifications). */
    public static Map<String, ChampRempli> champsRemplis(byte[] octets) {
        try (PDDocument doc = Loader.loadPDF(octets)) {
            Map<String, ChampRempli> sortie = new LinkedHashMap<>();
            PDAcroForm form = doc.getDocumentCatalog().getAcroForm(null);
            if (form == null) {
                return sortie;
            }
            for (PDField champ : form.getFieldTree()) {
                if (!(champ instanceof PDTerminalField)) {
                    continue;
                }
                Object valeur = switch (champ) {
                    case PDTextField texte -> texte.getValue() == null || texte.getValue().isEmpty() ? null : texte.getValue();
                    case PDCheckBox caseACocher -> caseACocher.isChecked();
                    case PDRadioButton radio -> valeurDuRadio(radio);
                    case PDChoice choix -> choisie(choix);
                    default -> null;
                };
                sortie.put(champ.getFullyQualifiedName(), new ChampRempli(valeur, champ.isReadOnly()));
            }
            return sortie;
        } catch (IOException e) {
            throw new ErreurDeRendu("PDF illisible : " + e.getMessage());
        }
    }

    private static String valeurDuRadio(PDRadioButton radio) {
        String valeur = radio.getValue();
        if (valeur == null || valeur.isEmpty() || COSName.Off.getName().equals(valeur)) {
            return null;
        }
        List<String> export = radio.getExportValues();
        if (export != null && !export.isEmpty()) {
            try {
                int i = Integer.parseInt(valeur);
                return i >= 0 && i < export.size() ? export.get(i) : valeur;
            } catch (NumberFormatException e) {
                return valeur;
            }
        }
        return valeur;
    }

    private static String choisie(PDChoice choix) {
        List<String> valeurs = choix.getValue();
        if (valeurs == null || valeurs.isEmpty()) {
            return null;
        }
        int i = choix.getOptionsExportValues().indexOf(valeurs.get(0));
        return i >= 0 ? choix.getOptionsDisplayValues().get(i) : valeurs.get(0);
    }

    /** Un rendu impossible : option absente, texte trop long, image illisible, gabarit illisible. */
    public static final class ErreurDeRendu extends RuntimeException {
        private static final long serialVersionUID = 1L;

        public ErreurDeRendu(String message) {
            super(message);
        }
    }
}
