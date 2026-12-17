package defar.socle.tableur;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import defar.socle.json.Blancs;

/**
 * Lecture d'un fichier à reprendre (docs/conception-reprise.md, section 6 ; première version en CSV seul, section 0.8) :
 * portage de {@code lireFichier} de {@code src/tableur/index.js} et de {@code lireCsv} de {@code src/tableur/csv.js},
 * vecteurs {@code tests/vecteurs/import.json}. Les cellules sont rendues telles que lues (texte en forme NFC, blancs
 * de début et de fin retirés, vide → {@code null}) ; les conversions vers les membres sont faites ensuite, colonne par
 * colonne, par {@link Conversions}.
 *
 * <p>Numéro d'une ligne : celui de la ligne physique du fichier où elle commence. La ligne d'en-tête est la ligne
 * physique {@code headerRow} ; les lignes qui la précèdent sont ignorées, comme les lignes entièrement vides. Une ligne
 * de données dont le nombre de cellules diffère de celui de l'en-tête est refusée (code de ligne {@code colonnes}),
 * sans arrêter la lecture.
 */
public final class LectureDuLot {

    /** Un lot compte au plus 10 000 lignes de données (décision 10). */
    public static final int LIGNES_MAX = 10000;
    /** Un lot pèse au plus 10 Mio (décision 10 ; contrôlé par la route de la reprise). */
    public static final int TAILLE_MAX = 10 * 1024 * 1024;

    private LectureDuLot() {
    }

    /**
     * Ligne lue : ses cellules par en-tête (colonnes gardées seulement), ou une erreur de ligne ({@code erreur} :
     * {@code colonnes}) et son message, qui ne cite aucune valeur.
     */
    public record Ligne(int numero, Map<String, String> cellules, String erreur, String message) {

        public boolean refusee() {
            return erreur != null;
        }
    }

    /** Fichier lu : en-têtes non vides dans l'ordre du fichier, en-têtes non déclarés (ignorés), lignes. */
    public record Lot(List<String> entetes, List<String> ignorees, List<Ligne> lignes) {
    }

    /** Texte d'une cellule : NFC, blancs de début et de fin retirés ; vide → {@code null}. */
    public static String texteDeCellule(String brut) {
        if (brut == null) {
            return null;
        }
        String t = Conversions.normaliserTexte(brut);
        return t.isEmpty() ? null : t;
    }

    private static String texte(Map<String, Object> source, String cle, String defaut) {
        return source.get(cle) instanceof String s ? s : defaut;
    }

    /**
     * Lit un fichier selon sa source déclarée ({@code format} csv, {@code encoding}, {@code separator},
     * {@code headerRow}) et, si {@code colonnes} n'est pas {@code null}, contrôle les colonnes déclarées
     * ({@code colonne-absente}) ; lève une {@link ErreurDeLot}.
     */
    public static Lot lire(byte[] octets, Map<String, Object> source, List<String> colonnes, int lignesMax) {
        String format = texte(source, "format", null);
        if (!"csv".equals(format)) {
            throw new ErreurDeLot("fichier-illisible", "format de source non pris en charge : « " + format + " » (csv)");
        }
        String separateur = texte(source, "separator", ",");
        if (!Csv.SEPARATEURS.contains(separateur)) {
            throw new ErreurDeLot("fichier-illisible", "séparateur non pris en charge : « " + separateur + " »");
        }
        String encodage = texte(source, "encoding", "utf-8");
        if (!Csv.ENCODAGES.contains(encodage)) {
            throw new ErreurDeLot("fichier-illisible", "encodage non pris en charge : « " + encodage + " » (utf-8 ou windows-1252)");
        }
        int ligneDEnTete = source.get("headerRow") instanceof Number n ? n.intValue() : 1;
        String texteDuFichier = Csv.decoder(octets, encodage);
        List<Csv.Enregistrement> enregistrements = new ArrayList<>();
        Csv.analyser(texteDuFichier, separateur, enregistrements::add);

        Csv.Enregistrement enTete = enregistrements.stream().filter(e -> e.ligne() == ligneDEnTete).findFirst().orElse(null);
        if (enTete == null || vide(enTete)) {
            throw new ErreurDeLot("fichier-illisible", "ligne d'en-tête " + ligneDEnTete + " introuvable ou vide");
        }
        List<String> nomsParPosition = new ArrayList<>();
        List<String> entetes = new ArrayList<>();
        Set<String> vus = new HashSet<>();
        for (String brut : enTete.cellules()) {
            String nom = texteDeCellule(brut);
            nomsParPosition.add(nom);
            if (nom == null) {
                continue;
            }
            if (!vus.add(nom)) {
                throw new ErreurDeLot("colonne-en-double", "la colonne « " + nom + " » figure deux fois dans l'en-tête");
            }
            entetes.add(nom);
        }
        List<String> ignorees = new ArrayList<>();
        if (colonnes != null) {
            List<String> absentes = colonnes.stream().filter(c -> !vus.contains(c)).toList();
            if (!absentes.isEmpty()) {
                throw new ErreurDeLot("colonne-absente", (absentes.size() > 1 ? "colonnes absentes" : "colonne absente") + " de l'en-tête : "
                        + String.join(", ", absentes.stream().map(a -> "« " + a + " »").toList()));
            }
            entetes.stream().filter(n -> !colonnes.contains(n)).forEach(ignorees::add);
        }
        int largeur = enTete.cellules().size();
        List<Ligne> lignes = new ArrayList<>();
        boolean apres = false;
        for (Csv.Enregistrement e : enregistrements) {
            if (e == enTete) {
                apres = true;
                continue;
            }
            if (!apres || vide(e)) {
                continue;
            }
            if (lignes.size() >= lignesMax) {
                throw new ErreurDeLot("lot-trop-grand", "plus de " + lignesMax + " lignes de données : découpez le fichier");
            }
            int n = e.cellules().size();
            if (n != largeur) {
                lignes.add(new Ligne(e.ligne(), null, "colonnes", n + " cellule" + (n > 1 ? "s" : "") + " au lieu de " + largeur));
                continue;
            }
            Map<String, String> cellules = new LinkedHashMap<>();
            for (int i = 0; i < largeur; i++) {
                String nom = nomsParPosition.get(i);
                if (nom != null && (colonnes == null || colonnes.contains(nom))) {
                    cellules.put(nom, texteDeCellule(e.cellules().get(i)));
                }
            }
            lignes.add(new Ligne(e.ligne(), cellules, null, null));
        }
        return new Lot(List.copyOf(entetes), List.copyOf(ignorees), lignes);
    }

    private static boolean vide(Csv.Enregistrement e) {
        return e.cellules().stream().allMatch(Blancs::estVideOuBlanc);
    }
}
