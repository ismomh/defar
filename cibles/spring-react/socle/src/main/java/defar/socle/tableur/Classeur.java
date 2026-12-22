package defar.socle.tableur;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStreamWriter;
import java.io.UncheckedIOException;
import java.io.Writer;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.IntFunction;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import defar.socle.expressions.Temps;
import defar.socle.json.Blancs;
import defar.socle.json.Nombres;

/**
 * Écriture d'un tableau exporté (docs/conception-rapports.md, décisions R4 et R5) : classeur xlsx à deux feuilles,
 * « Données » et « À propos », ou CSV de la seule feuille « Données ». Portage de {@code src/tableur/ecrire-xlsx.js}, sur
 * {@code java.util.zip} : aucune formule, aucun lien, aucune macro. Les vecteurs {@code tests/vecteurs/tableau.json}
 * fixent les cellules attendues, jamais les octets du fichier.
 */
public final class Classeur {

    /** Longueur maximale d'un texte de cellule, comptée comme un tableur la compte (unités UTF-16). */
    public static final int TEXTE_MAX = 32_767;
    private static final String COUPE = "… [coupé]";
    private static final int CHIFFRES_MAX = 15;
    /** Un tableur compte les jours depuis le 30 décembre 1899, et se trompe avant le 1er mars 1900 : ces dates restent du texte. */
    private static final LocalDate EPOQUE = LocalDate.of(1899, 12, 30);
    private static final LocalDate PREMIER_JOUR_SUR = LocalDate.of(1900, 3, 1);
    private static final String GROUPE_VIDE = "Non renseigné";
    private static final Pattern NOMBRE_SIGNE = Pattern.compile("[+-][0-9][0-9.," + Blancs.CLASSE + "]*");
    private static final Pattern A_CITER = Pattern.compile("[\";\\n\\r]");
    /** Date des entrées de l'archive : le même tableau donne le même fichier. */
    private static final LocalDateTime DATE_FIXE = LocalDateTime.of(1980, 1, 1, 0, 0);

    private static final String ENTETE_XML = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n";
    private static final String MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    private static final String RELS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    private static final String PAQUET = "http://schemas.openxmlformats.org/package/2006";
    private static final String FEUILLE = "application/vnd.openxmlformats-officedocument.spreadsheetml.";

    /**
     * Colonne d'un tableau canonique {@code defar-tableau/1}.
     *
     * @param type    text, integer, decimal, amount, date, datetime, time ou boolean
     * @param echelle nombre de décimales, ou {@code null}
     * @param devise  devise d'un montant, ou {@code null}
     * @param groupe  regroupement d'une synthèse : une valeur vide s'y écrit « Non renseigné »
     */
    public record Colonne(String cle, String libelle, String type, Integer echelle, String devise, boolean groupe) {

        /** Titre de la colonne, avec sa devise : « Montant (XOF) ». */
        public String titre() {
            return devise == null || devise.isEmpty() ? libelle : libelle + " (" + devise + ")";
        }

        boolean nombre() {
            return type.equals("integer") || type.equals("decimal") || type.equals("amount");
        }
    }

    /**
     * Cellule du classeur : un texte (coupé ou non), ou un nombre et son style ({@code integer}, {@code scale:<n>},
     * {@code general}, {@code date}, {@code datetime}, {@code time}).
     */
    public record Cellule(String texte, boolean coupe, BigDecimal nombre, String style) {

        static Cellule de(String texte) {
            return new Cellule(texte, false, null, null);
        }

        static Cellule de(BigDecimal nombre, String style) {
            return new Cellule(null, false, nombre, style);
        }
    }

    private Classeur() {
    }

    // ---------------------------------------------------------------- cellules

    /** Nombre écrit sans séparateur de milliers, avec une virgule décimale. */
    public static String nombreEnClair(BigDecimal n) {
        return Nombres.ecrire(n).replace('.', ',');
    }

    /** « 2027-02-03… » → « 03/02/2027 ». */
    public static String dateEnClair(String d) {
        return d.substring(8, 10) + "/" + d.substring(5, 7) + "/" + d.substring(0, 4);
    }

    /** Texte au plus long qu'une cellule accepte ; coupé, il le dit. Une paire de substitution n'est jamais séparée. */
    static String couper(String texte) {
        if (texte.length() <= TEXTE_MAX) {
            return texte;
        }
        int fin = TEXTE_MAX - COUPE.length();
        if (Character.isHighSurrogate(texte.charAt(fin - 1))) {
            fin--;
        }
        return texte.substring(0, fin) + COUPE;
    }

    /**
     * Au-delà de quinze chiffres significatifs, un tableur arrondirait le nombre en silence : il s'écrit en texte. Seuls
     * comptent les chiffres que la colonne montre : les décimales de trop d'un quotient calculé (un taux) ne disent rien.
     */
    private static boolean tropPrecis(Colonne colonne, BigDecimal n) {
        BigDecimal montre = n.setScale(colonne.echelle() == null ? 0 : colonne.echelle(), RoundingMode.DOWN);
        return montre.signum() != 0 && montre.stripTrailingZeros().precision() > CHIFFRES_MAX;
    }

    /** Numéro de jour d'une date dans un tableur, ou {@code null} si elle est trop ancienne. */
    private static Long jourSerie(String date) {
        LocalDate jour = Temps.lireDate(date);
        return jour == null || jour.isBefore(PREMIER_JOUR_SUR) ? null : ChronoUnit.DAYS.between(EPOQUE, jour);
    }

    private static int minutes(String heure) {
        return Integer.parseInt(heure.substring(0, 2)) * 60 + Integer.parseInt(heure.substring(3, 5));
    }

    /** Cellule d'une valeur canonique ; {@code null} pour une cellule vide. */
    public static Cellule cellule(Colonne colonne, Object valeur) {
        if (valeur == null) {
            return colonne.groupe() ? Cellule.de(GROUPE_VIDE) : null;
        }
        if (colonne.nombre()) {
            BigDecimal n = Nombres.decimal(valeur);
            if (tropPrecis(colonne, n)) {
                return Cellule.de(nombreEnClair(n));
            }
            return Cellule.de(n, colonne.type().equals("integer") ? "integer" : colonne.echelle() == null ? "general" : "scale:" + colonne.echelle());
        }
        switch (colonne.type()) {
            case "boolean" -> {
                return Cellule.de(Boolean.TRUE.equals(valeur) ? "Oui" : "Non");
            }
            case "date" -> {
                Long jour = jourSerie((String) valeur);
                return jour == null ? Cellule.de(dateEnClair((String) valeur)) : Cellule.de(BigDecimal.valueOf(jour), "date");
            }
            case "datetime" -> {
                String texte = (String) valeur;
                Long jour = jourSerie(texte.substring(0, 10));
                String heure = texte.substring(11, 16);
                return jour == null ? Cellule.de(dateEnClair(texte) + " " + heure)
                        : Cellule.de(Nombres.decimal(jour + minutes(heure) / 1440d), "datetime");
            }
            case "time" -> {
                return Cellule.de(Nombres.decimal(minutes((String) valeur) / 1440d), "time");
            }
            default -> {
                String texte = couper((String) valeur);
                return new Cellule(texte, !texte.equals(valeur), null, null);
            }
        }
    }

    // ---------------------------------------------------------------- CSV

    /** Une cellule qu'un tableur prendrait pour une formule est préfixée d'une apostrophe ; un nombre signé reste tel quel. */
    private static String neutraliser(String t) {
        if (t.isEmpty() || "=+-@\t\r".indexOf(t.charAt(0)) < 0 || NOMBRE_SIGNE.matcher(t).matches()) {
            return t;
        }
        return "'" + t;
    }

    private static String texteDeCsv(Colonne colonne, Object valeur) {
        if (valeur == null) {
            return colonne.groupe() ? GROUPE_VIDE : "";
        }
        if (colonne.nombre()) {
            return nombreEnClair(Nombres.decimal(valeur));
        }
        return switch (colonne.type()) {
            case "boolean" -> Boolean.TRUE.equals(valeur) ? "Oui" : "Non";
            case "date" -> dateEnClair((String) valeur);
            case "datetime" -> dateEnClair((String) valeur) + " " + ((String) valeur).substring(11, 16);
            default -> neutraliser(couper((String) valeur));
        };
    }

    private static void ligneCsv(StringBuilder sortie, List<String> textes) {
        for (int i = 0; i < textes.size(); i++) {
            String t = textes.get(i);
            sortie.append(i == 0 ? "" : ";").append(A_CITER.matcher(t).find() ? "\"" + t.replace("\"", "\"\"") + "\"" : t);
        }
        sortie.append("\r\n");
    }

    /** CSV d'un tableau pour un tableur français : point-virgule, marque d'ordre des octets, formules neutralisées. */
    public static byte[] csv(List<Colonne> colonnes, List<List<Object>> lignes) {
        StringBuilder sortie = new StringBuilder("\ufeff");
        ligneCsv(sortie, colonnes.stream().map(c -> neutraliser(couper(c.titre()))).toList());
        for (List<Object> ligne : lignes) {
            List<String> textes = new ArrayList<>();
            for (int i = 0; i < colonnes.size(); i++) {
                textes.add(texteDeCsv(colonnes.get(i), ligne.get(i)));
            }
            ligneCsv(sortie, textes);
        }
        return sortie.toString().getBytes(StandardCharsets.UTF_8);
    }

    // ---------------------------------------------------------------- xlsx

    private static boolean interdit(char c) {
        return c < 0x20 && c != '\t' && c != '\n' || c == '\ufffe' || c == '\uffff';
    }

    /** Un souligné qui ouvre un texte de la forme {@code _xHHHH_}, qu'un tableur prendrait pour un caractère. */
    private static boolean echappementLitteral(String t, int i) {
        if (i + 6 >= t.length() || t.charAt(i + 1) != 'x') {
            return false;
        }
        for (int k = i + 2; k < i + 6; k++) {
            char c = t.charAt(k);
            if (!(c >= '0' && c <= '9' || c >= 'a' && c <= 'f' || c >= 'A' && c <= 'F')) {
                return false;
            }
        }
        return t.charAt(i + 6) == '_' || interdit(t.charAt(i + 6));
    }

    /**
     * Texte écrit dans le XML d'un classeur : un caractère que XML refuse (et le retour chariot, que XML change) s'écrit
     * {@code _xHHHH_}, et un texte qui contient déjà cette écriture garde son souligné sous la forme {@code _x005F_}.
     */
    static String texteXml(String texte) {
        StringBuilder sortie = new StringBuilder(texte.length() + 16);
        for (int i = 0; i < texte.length(); i++) {
            char c = texte.charAt(i);
            if (Character.isHighSurrogate(c) && i + 1 < texte.length() && Character.isLowSurrogate(texte.charAt(i + 1))) {
                sortie.append(c).append(texte.charAt(++i));
            } else if (Character.isSurrogate(c)) {
                sortie.append('\ufffd');
            } else if (c == '_' && echappementLitteral(texte, i)) {
                sortie.append("_x005F_");
            } else if (interdit(c)) {
                sortie.append(String.format("_x%04X_", (int) c));
            } else {
                switch (c) {
                    case '&' -> sortie.append("&amp;");
                    case '<' -> sortie.append("&lt;");
                    case '>' -> sortie.append("&gt;");
                    case '"' -> sortie.append("&quot;");
                    default -> sortie.append(c);
                }
            }
        }
        return sortie.toString();
    }

    /** Nom de colonne d'un tableur : 0 → A, 26 → AA. */
    static String lettres(int i) {
        StringBuilder nom = new StringBuilder();
        for (int n = i + 1; n > 0; n = (n - 1) / 26) {
            nom.insert(0, (char) ('A' + (n - 1) % 26));
        }
        return nom.toString();
    }

    /** Code de format d'un style de cellule (écrit comme Excel l'attend, quelle que soit la langue du poste). */
    private static String formatDe(String style) {
        return switch (style) {
            case "date" -> "dd/mm/yyyy";
            case "datetime" -> "dd/mm/yyyy hh:mm";
            case "time" -> "hh:mm";
            case "integer" -> "0"; // sans séparateur : une année reste lisible
            default -> {
                int decimales = Integer.parseInt(style.substring("scale:".length()));
                yield decimales == 0 ? "#,##0" : "#,##0." + "0".repeat(decimales);
            }
        };
    }

    /** Styles du classeur : 0 ordinaire, 1 en-tête (gras), puis un par format de nombre rencontré. */
    private static final class Styles {

        private final Map<String, Integer> formats = new LinkedHashMap<>();

        int indice(String style) {
            return style.equals("general") ? 0 : formats.computeIfAbsent(style, s -> formats.size() + 2);
        }

        String xml() {
            StringBuilder numFmts = new StringBuilder();
            StringBuilder xfs = new StringBuilder();
            int i = 164;
            for (String style : formats.keySet()) {
                numFmts.append("<numFmt numFmtId=\"").append(i).append("\" formatCode=\"").append(formatDe(style)).append("\"/>");
                xfs.append("<xf numFmtId=\"").append(i).append("\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyNumberFormat=\"1\"/>");
                i++;
            }
            String police = "<sz val=\"11\"/><name val=\"Calibri\"/><family val=\"2\"/>";
            return ENTETE_XML + "<styleSheet xmlns=\"" + MAIN + "\">"
                    + (formats.isEmpty() ? "" : "<numFmts count=\"" + formats.size() + "\">" + numFmts + "</numFmts>")
                    + "<fonts count=\"2\"><font>" + police + "</font><font><b/>" + police + "</font></fonts>"
                    + "<fills count=\"2\"><fill><patternFill patternType=\"none\"/></fill><fill><patternFill patternType=\"gray125\"/></fill></fills>"
                    + "<borders count=\"1\"><border><left/><right/><top/><bottom/><diagonal/></border></borders>"
                    + "<cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs>"
                    + "<cellXfs count=\"" + (formats.size() + 2) + "\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\"/>"
                    + "<xf numFmtId=\"0\" fontId=\"1\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyFont=\"1\"/>" + xfs + "</cellXfs>"
                    + "<cellStyles count=\"1\"><cellStyle name=\"Normal\" xfId=\"0\" builtinId=\"0\"/></cellStyles></styleSheet>";
        }
    }

    private static String celluleTexte(String ref, String texte, int style) {
        return "<c r=\"" + ref + "\"" + (style == 0 ? "" : " s=\"" + style + "\"") + " t=\"inlineStr\"><is><t xml:space=\"preserve\">" + texteXml(texte) + "</t></is></c>";
    }

    /** Largeur d'une colonne d'après son type et son titre (le contenu n'est pas mesuré). */
    private static int largeur(Colonne colonne) {
        int parType = switch (colonne.type()) {
            case "date", "integer" -> 12;
            case "datetime" -> 17;
            case "time", "boolean" -> 9;
            case "decimal" -> 14;
            case "amount" -> 16;
            default -> 28;
        };
        return Math.min(Math.max(parType, colonne.titre().length() + 4), 60);
    }

    /**
     * Classeur xlsx d'un tableau.
     *
     * @param apropos lignes (libellé, texte) de la feuille « À propos », d'après le nombre de textes coupés
     */
    public static byte[] xlsx(List<Colonne> colonnes, List<List<Object>> lignes, IntFunction<List<String[]>> apropos) {
        ByteArrayOutputStream octets = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(octets, StandardCharsets.UTF_8)) {
            Writer sortie = new OutputStreamWriter(zip, StandardCharsets.UTF_8);
            List<String> noms = new ArrayList<>();
            for (int i = 0; i < colonnes.size(); i++) {
                noms.add(lettres(i));
            }
            String derniere = noms.get(noms.size() - 1);
            int fin = lignes.size() + 1;
            partie(zip, sortie, "[Content_Types].xml", ENTETE_XML + "<Types xmlns=\"" + PAQUET + "/content-types\">"
                    + "<Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/>"
                    + surcharge("workbook.xml", "sheet.main") + surcharge("worksheets/sheet1.xml", "worksheet") + surcharge("worksheets/sheet2.xml", "worksheet")
                    + surcharge("styles.xml", "styles") + "</Types>");
            partie(zip, sortie, "_rels/.rels", ENTETE_XML + "<Relationships xmlns=\"" + PAQUET + "/relationships\">" + relation(1, "officeDocument", "xl/workbook.xml") + "</Relationships>");
            partie(zip, sortie, "xl/workbook.xml", ENTETE_XML + "<workbook xmlns=\"" + MAIN + "\" xmlns:r=\"" + RELS + "\"><sheets><sheet name=\"Données\" sheetId=\"1\" r:id=\"rId1\"/>"
                    + "<sheet name=\"À propos\" sheetId=\"2\" r:id=\"rId2\"/></sheets><definedNames><definedName name=\"_xlnm._FilterDatabase\" localSheetId=\"0\" hidden=\"1\">'Données'!$A$1:$"
                    + derniere + "$" + fin + "</definedName></definedNames></workbook>");
            partie(zip, sortie, "xl/_rels/workbook.xml.rels", ENTETE_XML + "<Relationships xmlns=\"" + PAQUET + "/relationships\">" + relation(1, "worksheet", "worksheets/sheet1.xml")
                    + relation(2, "worksheet", "worksheets/sheet2.xml") + relation(3, "styles", "styles.xml") + "</Relationships>");
            Styles styles = new Styles();
            int coupes = donnees(zip, sortie, colonnes, lignes, noms, "A1:" + derniere + fin, styles);
            partie(zip, sortie, "xl/styles.xml", styles.xml());
            StringBuilder details = new StringBuilder(ENTETE_XML + "<worksheet xmlns=\"" + MAIN + "\"><sheetViews><sheetView workbookViewId=\"0\"/></sheetViews>"
                    + "<cols><col min=\"1\" max=\"1\" width=\"24\" customWidth=\"1\"/><col min=\"2\" max=\"2\" width=\"90\" customWidth=\"1\"/></cols><sheetData>");
            int k = 1;
            for (String[] detail : apropos.apply(coupes)) {
                details.append("<row r=\"").append(k).append("\">").append(celluleTexte("A" + k, detail[0], 1)).append(celluleTexte("B" + k, couper(detail[1]), 0)).append("</row>");
                k++;
            }
            partie(zip, sortie, "xl/worksheets/sheet2.xml", details + "</sheetData></worksheet>");
        } catch (IOException erreur) {
            throw new UncheckedIOException(erreur);
        }
        return octets.toByteArray();
    }

    /** Écrit la feuille « Données » en flux ; rend le nombre de textes coupés. */
    private static int donnees(ZipOutputStream zip, Writer sortie, List<Colonne> colonnes, List<List<Object>> lignes, List<String> noms, String zone, Styles styles)
            throws IOException {
        ouvrir(zip, "xl/worksheets/sheet1.xml");
        sortie.write(ENTETE_XML + "<worksheet xmlns=\"" + MAIN + "\"><dimension ref=\"" + zone + "\"/><sheetViews><sheetView tabSelected=\"1\" workbookViewId=\"0\">"
                + "<pane ySplit=\"1\" topLeftCell=\"A2\" activePane=\"bottomLeft\" state=\"frozen\"/><selection pane=\"bottomLeft\" activeCell=\"A2\" sqref=\"A2\"/></sheetView></sheetViews><cols>");
        for (int i = 0; i < colonnes.size(); i++) {
            sortie.write("<col min=\"" + (i + 1) + "\" max=\"" + (i + 1) + "\" width=\"" + largeur(colonnes.get(i)) + "\" customWidth=\"1\"/>");
        }
        sortie.write("</cols><sheetData><row r=\"1\">");
        for (int i = 0; i < colonnes.size(); i++) {
            sortie.write(celluleTexte(noms.get(i) + "1", couper(colonnes.get(i).titre()), 1));
        }
        sortie.write("</row>");
        int coupes = 0;
        for (int k = 0; k < lignes.size(); k++) {
            int rang = k + 2;
            sortie.write("<row r=\"" + rang + "\">");
            for (int i = 0; i < colonnes.size(); i++) {
                Cellule cellule = cellule(colonnes.get(i), lignes.get(k).get(i));
                if (cellule == null) {
                    continue;
                }
                String ref = noms.get(i) + rang;
                if (cellule.texte() != null) {
                    coupes += cellule.coupe() ? 1 : 0;
                    sortie.write(celluleTexte(ref, cellule.texte(), 0));
                } else {
                    int s = styles.indice(cellule.style());
                    sortie.write("<c r=\"" + ref + "\"" + (s == 0 ? "" : " s=\"" + s + "\"") + "><v>" + Nombres.ecrire(cellule.nombre()) + "</v></c>");
                }
            }
            sortie.write("</row>");
        }
        sortie.write("</sheetData><autoFilter ref=\"" + zone + "\"/></worksheet>");
        fermer(zip, sortie);
        return coupes;
    }

    private static void ouvrir(ZipOutputStream zip, String nom) throws IOException {
        ZipEntry entree = new ZipEntry(nom);
        entree.setTimeLocal(DATE_FIXE);
        zip.putNextEntry(entree);
    }

    private static void fermer(ZipOutputStream zip, Writer sortie) throws IOException {
        sortie.flush();
        zip.closeEntry();
    }

    private static void partie(ZipOutputStream zip, Writer sortie, String nom, String xml) throws IOException {
        ouvrir(zip, nom);
        sortie.write(xml);
        fermer(zip, sortie);
    }

    private static String surcharge(String partie, String type) {
        return "<Override PartName=\"/xl/" + partie + "\" ContentType=\"" + FEUILLE + type + "+xml\"/>";
    }

    private static String relation(int n, String type, String cible) {
        return "<Relationship Id=\"rId" + n + "\" Type=\"" + RELS + "/" + type + "\" Target=\"" + cible + "\"/>";
    }
}
