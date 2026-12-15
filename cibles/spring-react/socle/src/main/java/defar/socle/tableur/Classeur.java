package defar.socle.tableur;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.Consumer;
import java.util.function.IntFunction;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.apache.poi.openxml4j.opc.OPCPackage;
import org.apache.poi.openxml4j.opc.PackagePart;
import org.apache.poi.openxml4j.opc.PackageRelationship;
import org.apache.poi.openxml4j.opc.TargetMode;
import org.apache.poi.openxml4j.util.ZipSecureFile;
import org.apache.poi.util.XMLHelper;
import org.apache.poi.xssf.eventusermodel.ReadOnlySharedStringsTable;
import org.xml.sax.Attributes;
import org.xml.sax.InputSource;
import org.xml.sax.SAXException;
import org.xml.sax.XMLReader;
import org.xml.sax.helpers.DefaultHandler;

/**
 * Classeur xlsx d'un import (docs/conception-reprise.md, décision 2, sections 13 et 18), lu par l'API événementielle
 * d'Apache POI : paquet OPC, chaînes partagées en lecture seule ({@link ReadOnlySharedStringsTable}, prononciations
 * ignorées), feuilles parcourues par un analyseur SAX sûr ({@link XMLHelper#newXMLReader()} : une déclaration de type de
 * document est refusée), jamais par {@code XSSFWorkbook}, qui monterait la feuille entière. Même comportement que
 * {@code src/tableur/xlsx.js}, vecteurs {@code tests/vecteurs/import.json}.
 *
 * <p>Une cellule n'est lue que de sa valeur en cache, jamais d'une formule, et sans style ni format d'affichage (jamais
 * {@code DataFormatter}) : texte (chaîne partagée, chaîne en ligne, résultat texte de formule {@code t="str"}, avec
 * leurs échappements {@code _xHHHH_} décodés ; date ISO {@code t="d"} lue telle quelle), nombre brut, booléen, erreur
 * ({@code t="e"}, ou formule sans valeur en cache). Une cellule fusionnée ne garde sa valeur que dans sa première
 * cellule ; une feuille ou une rangée masquée se lit comme les autres ; une feuille qui n'est pas une feuille de calcul
 * est {@code fichier-illisible}.
 *
 * <p>L'archive est d'abord contrôlée par {@link Archive} (borne de 100 Mio pour toute l'archive). Les gardes de
 * {@link ZipSecureFile} sont réglées pour ne refuser aucun classeur que cette borne admet : rapport de compression
 * minimal à 0, taille d'une entrée à la borne.
 */
public final class Classeur {

    private static final int COLONNES_MAX = 16384;
    private static final int RANGEES_MAX = 1048576;
    private static final Pattern NOMBRE = Pattern.compile("^[+-]?(\\d+(\\.\\d*)?|\\.\\d+)([eE][+-]?\\d+)?$");
    private static final Pattern REFERENCE = Pattern.compile("^\\$?([A-Z]{1,3})\\$?([0-9]{1,7})$");
    private static final Pattern XSTRING = Pattern.compile("_x([0-9A-Fa-f]{4})_");

    static {
        ZipSecureFile.setMinInflateRatio(0d);
        ZipSecureFile.setMaxEntrySize(Archive.DECOMPRESSION_MAX);
    }

    /** Feuille déclarée par le classeur. */
    public record Feuille(String nom, boolean masquee, boolean calcul) {
    }

    /** Rangée non vide d'une feuille : numéro de la rangée, cellules gardées (numéro de colonne → cellule). */
    public record Rangee(int ligne, Map<Integer, Cellule> cellules) {
    }

    private final OPCPackage paquet;
    private final PackagePart partieClasseur;
    private final List<Feuille> feuilles;
    private final Map<String, String> relationParFeuille;
    private final boolean date1904;
    private ReadOnlySharedStringsTable partagees;

    private Classeur(OPCPackage paquet, PackagePart partieClasseur, List<Feuille> feuilles, Map<String, String> relationParFeuille, boolean date1904) {
        this.paquet = paquet;
        this.partieClasseur = partieClasseur;
        this.feuilles = feuilles;
        this.relationParFeuille = relationParFeuille;
        this.date1904 = date1904;
    }

    /** Feuilles du classeur, dans l'ordre. */
    public List<Feuille> feuilles() {
        return feuilles;
    }

    /** Le classeur compte-t-il ses dates depuis 1904 ? */
    public boolean date1904() {
        return date1904;
    }

    /** Ouvre un classeur ; lève une {@link ErreurDeLot} ({@code fichier-illisible}, {@code decompression}). */
    public static Classeur ouvrir(byte[] octets) {
        return ouvrir(octets, Archive.DECOMPRESSION_MAX);
    }

    static Classeur ouvrir(byte[] octets, long decompressionMax) {
        Archive.controler(octets, decompressionMax);
        OPCPackage paquet;
        try {
            paquet = OPCPackage.open(new ByteArrayInputStream(octets));
        } catch (Exception | LinkageError e) {
            throw ErreurDeLot.illisible("ce n'est pas un classeur (" + e.getMessage() + ")");
        }
        try {
            PackagePart partie = null;
            for (PackageRelationship r : paquet.getRelationships()) {
                if (r.getTargetMode() != TargetMode.EXTERNAL && r.getRelationshipType().endsWith("/officeDocument")) {
                    partie = paquet.getPart(r);
                    break;
                }
            }
            if (partie == null) {
                partie = paquet.getParts().stream().filter(p -> "/xl/workbook.xml".equals(p.getPartName().getName())).findFirst().orElse(null);
            }
            if (partie == null) {
                throw ErreurDeLot.illisible("ce n'est pas un classeur (partie du classeur absente)");
            }
            List<String[]> declarees = new ArrayList<>();
            boolean[] date1904 = {false};
            analyser(partie, new DefaultHandler() {
                @Override
                public void startElement(String uri, String local, String qName, Attributes a) {
                    String b = nomLocal(local, qName);
                    if ("workbookPr".equals(b)) {
                        String d = attribut(a, "date1904");
                        date1904[0] = "1".equals(d) || "true".equals(d);
                    } else if ("sheet".equals(b)) {
                        String nom = attribut(a, "name");
                        String id = attribut(a, "id");
                        if (nom == null || id == null || id.isEmpty()) {
                            throw ErreurDeLot.illisible("feuille sans nom ou sans relation");
                        }
                        String etat = attribut(a, "state");
                        declarees.add(new String[] {nom, id, etat});
                    }
                }
            });
            Set<String> noms = new HashSet<>();
            List<Feuille> feuilles = new ArrayList<>();
            Map<String, String> relations = new LinkedHashMap<>();
            for (String[] d : declarees) {
                if (!noms.add(d[0])) {
                    throw ErreurDeLot.illisible("deux feuilles portent le même nom");
                }
                PackageRelationship r = partie.getRelationship(d[1]);
                // Une feuille sans relation n'est pas écartée : sa lecture dira que le classeur est abîmé.
                boolean calcul = r == null || r.getRelationshipType().endsWith("/worksheet");
                feuilles.add(new Feuille(d[0], "hidden".equals(d[2]) || "veryHidden".equals(d[2]), calcul));
                relations.put(d[0], d[1]);
            }
            return new Classeur(paquet, partie, List.copyOf(feuilles), relations, date1904[0]);
        } catch (ErreurDeLot e) {
            paquet.revert();
            throw e;
        } catch (Exception e) {
            paquet.revert();
            throw ErreurDeLot.illisible(e.getMessage());
        }
    }

    private static String nomLocal(String local, String qName) {
        if (local != null && !local.isEmpty()) {
            return local;
        }
        return qName.substring(qName.indexOf(':') + 1);
    }

    /** Attribut par son nom local (« r:id » se lit « id »), ou {@code null}. */
    private static String attribut(Attributes a, String nom) {
        for (int i = 0; i < a.getLength(); i++) {
            if (nom.equals(nomLocal(a.getLocalName(i), a.getQName(i)))) {
                return a.getValue(i);
            }
        }
        return null;
    }

    private static void analyser(PackagePart partie, DefaultHandler gestionnaire) {
        try (InputStream flux = partie.getInputStream()) {
            XMLReader lecteur = XMLHelper.newXMLReader();
            lecteur.setContentHandler(gestionnaire);
            lecteur.parse(new InputSource(flux));
        } catch (ErreurDeLot e) {
            throw e;
        } catch (SAXException e) {
            if (e.getException() instanceof ErreurDeLot erreur) {
                throw erreur;
            }
            throw ErreurDeLot.illisible(partie.getPartName().getName() + ", " + e.getMessage());
        } catch (IOException | RuntimeException | javax.xml.parsers.ParserConfigurationException e) {
            throw ErreurDeLot.illisible(partie.getPartName().getName() + ", " + e.getMessage());
        }
    }

    /** Décode les échappements {@code _xHHHH_} d'une chaîne OOXML (ST_Xstring) : « _x000D_ » est un retour chariot. */
    static String decoderXstring(String s) {
        if (s.indexOf("_x") < 0) {
            return s;
        }
        Matcher m = XSTRING.matcher(s);
        StringBuilder sortie = new StringBuilder();
        while (m.find()) {
            m.appendReplacement(sortie, Matcher.quoteReplacement(String.valueOf((char) Integer.parseInt(m.group(1), 16))));
        }
        m.appendTail(sortie);
        return sortie.toString();
    }

    /** Numéro (1 pour A) d'une colonne écrite en lettres, ou 0. */
    static int numeroDeColonne(String lettres) {
        int n = 0;
        for (char c : lettres.toCharArray()) {
            n = n * 26 + (c - 64);
        }
        return n <= COLONNES_MAX ? n : 0;
    }

    /** Lettres d'une colonne (1 → A). */
    static String lettresDeColonne(int n) {
        StringBuilder s = new StringBuilder();
        int k = n;
        while (k > 0) {
            int r = (k - 1) % 26;
            s.insert(0, (char) (65 + r));
            k = (k - 1) / 26;
        }
        return s.toString();
    }

    /** {colonne, rangée} d'une référence « B12 », ou {@code null}. */
    private static int[] referenceDeCellule(String ref) {
        Matcher m = REFERENCE.matcher(ref == null ? "" : ref);
        if (!m.matches()) {
            return null;
        }
        int colonne = numeroDeColonne(m.group(1));
        int rangee = Integer.parseInt(m.group(2));
        return colonne > 0 && rangee >= 1 && rangee <= RANGEES_MAX ? new int[] {colonne, rangee} : null;
    }

    private static boolean videOuBlanc(Cellule c) {
        return c.sorte() == Cellule.Sorte.TEXTE && defar.socle.json.Blancs.sansBlancsAutour((String) c.valeur()).isEmpty();
    }

    /**
     * Rangées non vides d'une feuille, lues au fil du texte (lecture bornée, décision 10) : {@code garder(ligne)} rend
     * {@code null} (toutes les cellules), un ensemble de numéros de colonne, ou un ensemble vide (aucune) ;
     * {@code surRangee} est appelé à la fin de chaque rangée non vide, avant l'effet des fusions, et peut lever une
     * erreur pour arrêter la lecture. Avec {@code rendre} faux, rien n'est gardé ni rendu (comptage seul). Les fusions
     * sont appliquées aux cellules gardées après la lecture des données. Lève {@code feuille-absente} ou
     * {@code fichier-illisible}.
     */
    public List<Rangee> lireFeuille(String nom, IntFunction<Set<Integer>> garder, Consumer<Rangee> surRangee, boolean rendre) {
        Feuille feuille = feuilles.stream().filter(f -> f.nom().equals(nom)).findFirst().orElse(null);
        if (feuille == null) {
            throw new ErreurDeLot("feuille-absente", "la feuille « " + nom + " » est absente du classeur (feuilles : "
                    + (feuilles.isEmpty() ? "aucune" : String.join(", ", feuilles.stream().map(f -> "« " + f.nom() + " »").toList())) + ")");
        }
        PackageRelationship relation = partieClasseur.getRelationship(relationParFeuille.get(nom));
        if (relation == null) {
            throw ErreurDeLot.illisible("la relation de la feuille « " + nom + " » est absente");
        }
        if (!feuille.calcul()) {
            throw ErreurDeLot.illisible("« " + nom + " » n'est pas une feuille de calcul");
        }
        PackagePart partie;
        try {
            partie = partieClasseur.getRelatedPart(relation);
        } catch (Exception e) {
            partie = null;
        }
        if (partie == null) {
            throw ErreurDeLot.illisible("la partie de la feuille « " + nom + " » est absente");
        }
        ReadOnlySharedStringsTable chaines = chainesPartagees();
        LecteurDeFeuille lecteur = new LecteurDeFeuille(chaines, garder, surRangee, rendre);
        analyser(partie, lecteur);
        return lecteur.fin();
    }

    private ReadOnlySharedStringsTable chainesPartagees() {
        if (partagees != null) {
            return partagees;
        }
        try {
            PackagePart partie = null;
            for (PackageRelationship r : partieClasseur.getRelationships()) {
                if (r.getTargetMode() != TargetMode.EXTERNAL && r.getRelationshipType().endsWith("/sharedStrings")) {
                    partie = partieClasseur.getRelatedPart(r);
                    break;
                }
            }
            partagees = partie == null ? null : new ReadOnlySharedStringsTable(partie, false);
        } catch (ErreurDeLot e) {
            throw e;
        } catch (Exception e) {
            throw ErreurDeLot.illisible("chaînes partagées : " + e.getMessage());
        }
        return partagees;
    }

    /** Lecteur SAX d'une feuille : portage de {@code rangeesDeFeuille} de la référence. */
    private static final class LecteurDeFeuille extends DefaultHandler {

        private final ReadOnlySharedStringsTable partagees;
        private final IntFunction<Set<Integer>> garder;
        private final Consumer<Rangee> surRangee;
        private final boolean rendre;
        private final List<Rangee> rangees = new ArrayList<>();
        private final List<int[]> fusions = new ArrayList<>();
        private int derniereRangee;
        private int derniereColonne;
        private boolean dansDonnees;
        // Rangée courante.
        private int ligne;
        private Map<Integer, Cellule> cellules;
        private Set<Integer> garde;
        private boolean nonVide;
        private boolean dansRangee;
        // Cellule courante.
        private boolean dansCellule;
        private int colonne;
        private String type;
        private StringBuilder v;
        private boolean f;
        private StringBuilder is;
        private String dans;
        private boolean dansIs;
        private int dansPhonetique;

        LecteurDeFeuille(ReadOnlySharedStringsTable partagees, IntFunction<Set<Integer>> garder, Consumer<Rangee> surRangee, boolean rendre) {
            this.partagees = partagees;
            this.garder = garder;
            this.surRangee = surRangee;
            this.rendre = rendre;
        }

        private String ou() {
            return "cellule " + lettresDeColonne(colonne) + ligne;
        }

        @Override
        public void startElement(String uri, String local, String qName, Attributes a) {
            String b = nomLocal(local, qName);
            if ("sheetData".equals(b)) {
                dansDonnees = true;
            } else if ("mergeCell".equals(b)) {
                String ref = attribut(a, "ref");
                String[] bouts = (ref == null ? "" : ref).split(":", -1);
                int[] d = referenceDeCellule(bouts[0]);
                int[] fi = referenceDeCellule(bouts.length > 1 ? bouts[1] : bouts[0]);
                if (bouts.length > 2 || d == null || fi == null || fi[0] < d[0] || fi[1] < d[1]) {
                    throw ErreurDeLot.illisible("fusion « " + ref + " » illisible");
                }
                if (rendre) {
                    fusions.add(new int[] {d[0], d[1], fi[0], fi[1]});
                }
            } else if (!dansDonnees) {
                // hors des données : colonnes, vues, mise en page…
            } else if ("row".equals(b)) {
                String r = attribut(a, "r");
                int l;
                try {
                    l = r == null ? derniereRangee + 1 : Integer.parseInt(r);
                } catch (NumberFormatException e) {
                    l = -1;
                }
                if (l < 1 || l > RANGEES_MAX || l <= derniereRangee) {
                    throw ErreurDeLot.illisible("rangée " + (r == null ? "" : r) + " hors d'ordre ou invalide");
                }
                derniereRangee = l;
                derniereColonne = 0;
                ligne = l;
                cellules = new TreeMap<>();
                garde = rendre ? garder.apply(l) : Set.of();
                nonVide = false;
                dansRangee = true;
            } else if ("c".equals(b)) {
                if (!dansRangee) {
                    throw ErreurDeLot.illisible("cellule hors d'une rangée");
                }
                int c = derniereColonne + 1;
                String r = attribut(a, "r");
                if (r != null) {
                    int[] ref = referenceDeCellule(r);
                    if (ref == null || ref[1] != ligne) {
                        throw ErreurDeLot.illisible("référence de cellule « " + r + " » invalide");
                    }
                    c = ref[0];
                }
                if (c <= derniereColonne || c > COLONNES_MAX) {
                    throw ErreurDeLot.illisible("cellule " + (r == null ? "" : r) + " hors d'ordre");
                }
                derniereColonne = c;
                colonne = c;
                type = attribut(a, "t");
                v = null;
                f = false;
                is = null;
                dans = null;
                dansCellule = true;
            } else if (dansCellule) {
                switch (b) {
                    case "v" -> {
                        dans = "v";
                        v = new StringBuilder();
                    }
                    case "f" -> f = true;
                    case "is" -> {
                        dansIs = true;
                        is = new StringBuilder();
                    }
                    case "rPh" -> dansPhonetique++;
                    case "t" -> {
                        if (dansIs) {
                            dans = "t";
                        }
                    }
                    default -> {
                    }
                }
            }
        }

        @Override
        public void endElement(String uri, String local, String qName) {
            String b = nomLocal(local, qName);
            if ("sheetData".equals(b)) {
                dansDonnees = false;
            } else if (!dansDonnees) {
                // rien
            } else if ("row".equals(b) && dansRangee) {
                finirRangee();
            } else if ("c".equals(b) && dansCellule) {
                finirCellule();
            } else if ("v".equals(b) || "t".equals(b)) {
                dans = null;
            } else if ("is".equals(b)) {
                dansIs = false;
            } else if ("rPh".equals(b)) {
                dansPhonetique = Math.max(0, dansPhonetique - 1);
            }
        }

        @Override
        public void characters(char[] ch, int debut, int longueur) {
            if (!dansCellule) {
                return;
            }
            if ("v".equals(dans)) {
                v.append(ch, debut, longueur);
            } else if ("t".equals(dans) && dansPhonetique == 0) {
                is.append(ch, debut, longueur);
            }
        }

        private void finirCellule() {
            dansCellule = false;
            String valeurV = v == null ? null : v.toString();
            Cellule cellule = null;
            switch (type == null ? "n" : type) {
                case "s" -> {
                    if (valeurV == null) {
                        break;
                    }
                    String k = defar.socle.json.Blancs.sansBlancsAutour(valeurV);
                    int indice = -1;
                    if (k.matches("\\d{1,9}")) {
                        indice = Integer.parseInt(k);
                    }
                    String chaine = null;
                    if (indice >= 0 && partagees != null) {
                        try {
                            chaine = partagees.getItemAt(indice).getString();
                        } catch (IndexOutOfBoundsException e) {
                            chaine = null;
                        }
                    }
                    if (chaine == null) {
                        throw ErreurDeLot.illisible(ou() + " : chaîne partagée " + valeurV + " inconnue");
                    }
                    cellule = Cellule.texte(chaine);
                }
                case "inlineStr" -> {
                    if (is != null) {
                        cellule = Cellule.texte(decoderXstring(is.toString()));
                    }
                }
                case "str" -> {
                    if (valeurV != null) {
                        cellule = Cellule.texte(decoderXstring(valeurV));
                    }
                }
                case "d" -> {
                    if (valeurV != null) {
                        cellule = Cellule.texte(valeurV);
                    }
                }
                case "b" -> {
                    if (valeurV == null) {
                        break;
                    }
                    String x = defar.socle.json.Blancs.sansBlancsAutour(valeurV);
                    if (!List.of("0", "1", "true", "false").contains(x)) {
                        throw ErreurDeLot.illisible(ou() + " : booléen " + valeurV + " illisible");
                    }
                    cellule = Cellule.booleen("1".equals(x) || "true".equals(x));
                }
                case "e" -> {
                    String x = valeurV == null ? "" : defar.socle.json.Blancs.sansBlancsAutour(valeurV);
                    cellule = Cellule.erreur(x.isEmpty() ? "erreur" : x);
                }
                case "n" -> {
                    if (valeurV == null || defar.socle.json.Blancs.sansBlancsAutour(valeurV).isEmpty()) {
                        break;
                    }
                    String x = defar.socle.json.Blancs.sansBlancsAutour(valeurV);
                    double n = NOMBRE.matcher(x).matches() ? Double.parseDouble(x) : Double.NaN;
                    if (!Double.isFinite(n)) {
                        throw ErreurDeLot.illisible(ou() + " : nombre " + valeurV + " illisible");
                    }
                    cellule = Cellule.nombre(n);
                }
                default -> throw ErreurDeLot.illisible(ou() + " : type « " + type + " » inconnu");
            }
            // Formule sans valeur en cache : on n'évalue jamais une formule.
            if (cellule == null && f && !"inlineStr".equals(type)) {
                cellule = Cellule.erreur("formule sans valeur en cache");
            }
            if (cellule == null) {
                return;
            }
            if (!nonVide && !videOuBlanc(cellule)) {
                nonVide = true;
            }
            if (garde == null || garde.contains(colonne)) {
                cellules.put(colonne, cellule);
            }
        }

        private void finirRangee() {
            dansRangee = false;
            if (!nonVide) {
                return;
            }
            Rangee lue = new Rangee(ligne, cellules);
            if (surRangee != null) {
                surRangee.accept(lue);
            }
            if (rendre) {
                rangees.add(lue);
            }
        }

        List<Rangee> fin() {
            // Fusions : seule la première cellule garde sa valeur (parmi les cellules gardées).
            for (Rangee r : rangees) {
                for (int[] fu : fusions) {
                    if (r.ligne() < fu[1] || r.ligne() > fu[3]) {
                        continue;
                    }
                    r.cellules().keySet().removeIf(col -> col >= fu[0] && col <= fu[2] && !(col == fu[0] && r.ligne() == fu[1]));
                }
            }
            return rangees;
        }
    }

    /** Ferme le paquet sans rien écrire. */
    public void fermer() {
        paquet.revert();
    }
}
