package defar.socle.tableur;

import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.Consumer;
import java.util.function.IntFunction;

import defar.socle.json.Blancs;

/**
 * Lecture d'un lot d'import (docs/conception-reprise.md, section 6), portage de {@code lireLot} de
 * {@code src/tableur/lecture.js} : un fichier CSV ou xlsx dont les octets sont en mémoire, parcouru au fil du texte ;
 * les colonnes se désignent par le texte de leur en-tête, sur une ligne d'en-tête déclarée ; chaque cellule se
 * convertit selon le type du membre ({@link Conversions}).
 *
 * <p>Erreurs de lot ({@link ErreurDeLot}, aucune ligne jugée) : fichier-illisible, encodage, feuille-absente,
 * colonne-absente, colonne-en-double, lot-trop-grand (à la 10 001e ligne de données non vide, sans lire la suite),
 * decompression. Les lignes entièrement vides sont ignorées ; une ligne de CSV qui n'a pas autant de cellules que
 * l'en-tête est refusée (code « colonnes ») ; une cellule non convertible refuse la ligne (code « conversion »).
 */
public final class LectureDuLot {

    /** Un lot compte au plus 10 000 lignes de données (décision 10). */
    public static final int LIGNES_MAX = 10000;
    /** Un lot pèse au plus 10 Mio (décision 10 ; contrôlé par la route de la reprise). */
    public static final int TAILLE_MAX = 10 * 1024 * 1024;

    private LectureDuLot() {
    }

    /**
     * Ligne lue d'un lot : ses valeurs (par membre, ou par en-tête si la colonne ne nomme pas de membre), ou ses
     * erreurs ({@code column}, {@code path}, {@code code}, {@code message}).
     */
    public record Ligne(int ligne, Map<String, Object> valeurs, List<Map<String, Object>> erreurs) {

        public boolean refusee() {
            return erreurs != null;
        }
    }

    /** Lot lu : colonnes ignorées (en-têtes non déclarés), lignes dans l'ordre du fichier. */
    public record Lot(List<String> colonnesIgnorees, List<Ligne> lignes) {
    }

    private record Rangee(int ligne, Integer nombreDeCellules, Map<Integer, Cellule> cellules) {
    }

    private record EnTete(String texte, int position) {
    }

    /** Le fichier est-il une archive ZIP (signature d'en-tête local) ? */
    public static boolean estArchiveZip(byte[] o) {
        return o.length >= 4 && o[0] == 0x50 && o[1] == 0x4b && o[2] == 0x03 && o[3] == 0x04;
    }

    private static String texteDEnTete(Cellule c) {
        if (c == null) {
            return "";
        }
        return switch (c.sorte()) {
            case TEXTE -> Conversions.normaliserTexte((String) c.valeur());
            case NOMBRE -> Conversions.nombreEnTexte((Double) c.valeur());
            case BOOLEEN -> (Boolean) c.valeur() ? "true" : "false";
            case ERREUR -> "";
        };
    }

    private static String texte(Map<String, Object> source, String cle, String defaut) {
        return source.get(cle) instanceof String s ? s : defaut;
    }

    /** Ouvre le classeur d'une source xlsx (pour lire deux feuilles d'une même archive) ; contrôle la signature. */
    public static Classeur ouvrirClasseur(byte[] octets) {
        if (!estArchiveZip(octets)) {
            throw new ErreurDeLot("fichier-illisible", "le fichier n'est pas un classeur xlsx");
        }
        return Classeur.ouvrir(octets);
    }

    /**
     * Lit un lot. {@code source} : {@code format} (csv, xlsx), {@code encoding}, {@code separator}, {@code sheet},
     * {@code headerRow} ; {@code colonnes} : texte de l'en-tête → description de la colonne, dans l'ordre déclaré ;
     * {@code classeur} : un classeur déjà ouvert (seconde feuille d'une composition), ou {@code null}.
     */
    public static Lot lire(byte[] octets, Map<String, Object> source, Map<String, Map<String, Object>> colonnes, ZoneId fuseau, int lignesMax,
            Classeur classeur) {
        int ligneDEnTete = source.get("headerRow") instanceof Number n ? n.intValue() : 1;
        Map<String, Map<String, Object>> parTexte = new LinkedHashMap<>();
        List<String[]> declarees = new ArrayList<>();
        colonnes.forEach((brut, colonne) -> {
            String t = Conversions.normaliserTexte(brut);
            declarees.add(new String[] {t, brut});
            parTexte.put(t, colonne);
        });
        String format = texte(source, "format", null);
        String sheet = texte(source, "sheet", null);
        Object[] enTete = {null}; // [lues, ignorees, positions, nombreDeCellules]
        Consumer<Rangee> jugerEnTete = rangee -> {
            List<EnTete> entetes = new ArrayList<>();
            if (rangee != null) {
                new TreeMap<>(rangee.cellules()).forEach((position, cellule) -> {
                    String t = texteDEnTete(cellule);
                    // Un en-tête qui contient le caractère nul (« _x0000_ » d'un classeur) rend le fichier illisible,
                    // comme un octet nul d'un CSV : PostgreSQL ne rangerait pas son texte parmi les colonnes ignorées.
                    if (t.indexOf('\u0000') >= 0) {
                        throw new ErreurDeLot("encodage", "l'en-tête de la colonne " + position + " contient le caractère nul (U+0000)");
                    }
                    if (!t.isEmpty()) {
                        entetes.add(new EnTete(t, position));
                    }
                });
            }
            Set<String> vus = new HashSet<>();
            Set<String> doublons = new LinkedHashSet<>();
            entetes.forEach(e -> {
                if (!vus.add(e.texte())) {
                    doublons.add(e.texte());
                }
            });
            if (!doublons.isEmpty()) {
                throw new ErreurDeLot("colonne-en-double", "en-tête en double : " + String.join(", ", doublons.stream().map(t -> "« " + t + " »").toList()));
            }
            List<String> absentes = declarees.stream().filter(d -> !vus.contains(d[0])).map(d -> d[1]).toList();
            if (!absentes.isEmpty()) {
                String ou = "xlsx".equals(format) ? "de la feuille « " + sheet + " »" : "du fichier";
                throw new ErreurDeLot("colonne-absente", (absentes.size() > 1 ? "colonnes absentes" : "colonne absente") + " de la ligne d'en-tête "
                        + ligneDEnTete + " " + ou + " : " + String.join(", ", absentes.stream().map(t -> "« " + t + " »").toList()));
            }
            List<EnTete> lues = entetes.stream().filter(e -> parTexte.containsKey(e.texte())).toList();
            List<String> ignorees = entetes.stream().filter(e -> !parTexte.containsKey(e.texte())).map(EnTete::texte).toList();
            Set<Integer> positions = new HashSet<>();
            lues.forEach(e -> positions.add(e.position()));
            enTete[0] = new Object[] {lues, ignorees, positions, rangee == null ? null : rangee.nombreDeCellules()};
        };
        int[] donnees = {0};
        IntFunction<Set<Integer>> garder = ligne -> {
            if (ligne < ligneDEnTete) {
                return Set.of();
            }
            if (ligne == ligneDEnTete) {
                return null;
            }
            if (enTete[0] == null) {
                jugerEnTete.accept(null); // ligne d'en-tête vide ou absente
            }
            @SuppressWarnings("unchecked")
            Set<Integer> positions = (Set<Integer>) ((Object[]) enTete[0])[2];
            return positions;
        };
        Consumer<Rangee> surRangee = rangee -> {
            if (rangee.ligne() == ligneDEnTete) {
                jugerEnTete.accept(rangee);
            } else if (rangee.ligne() > ligneDEnTete) {
                donnees[0]++;
                if (donnees[0] > lignesMax) {
                    throw new ErreurDeLot("lot-trop-grand", "plus de " + lignesMax + " lignes de données : un lot en compte au plus " + lignesMax
                            + " ; découpez le fichier");
                }
            }
        };
        List<Rangee> rangees = new ArrayList<>();
        boolean date1904 = false;
        if ("csv".equals(format)) {
            String texteDuFichier = Csv.decoder(octets, texte(source, "encoding", "utf-8"));
            Csv.analyser(texteDuFichier, texte(source, "separator", ";"), e -> {
                if (e.cellules().stream().allMatch(Blancs::estVideOuBlanc)) {
                    return;
                }
                Set<Integer> g = garder.apply(e.ligne());
                Map<Integer, Cellule> gardees = new TreeMap<>();
                for (int i = 0; i < e.cellules().size(); i++) {
                    String v = e.cellules().get(i);
                    if (!v.isEmpty() && (g == null || g.contains(i + 1))) {
                        gardees.put(i + 1, Cellule.texte(v));
                    }
                }
                Rangee r = new Rangee(e.ligne(), e.cellules().size(), gardees);
                surRangee.accept(r);
                rangees.add(r);
            });
        } else if ("xlsx".equals(format)) {
            Classeur c = classeur != null ? classeur : ouvrirClasseur(octets);
            if (sheet == null) {
                throw new ErreurDeLot("feuille-absente", "aucune feuille n'est déclarée");
            }
            for (Classeur.Rangee r : c.lireFeuille(sheet, garder, rangee -> surRangee.accept(new Rangee(rangee.ligne(), null, rangee.cellules())), true)) {
                rangees.add(new Rangee(r.ligne(), null, r.cellules()));
            }
            date1904 = c.date1904();
        } else {
            throw new IllegalArgumentException("format de source inconnu : " + format);
        }
        if (enTete[0] == null) {
            jugerEnTete.accept(null);
        }
        Object[] e = (Object[]) enTete[0];
        @SuppressWarnings("unchecked")
        List<EnTete> lues = (List<EnTete>) e[0];
        @SuppressWarnings("unchecked")
        List<String> ignorees = (List<String>) e[1];
        Integer nombreDEnTete = (Integer) e[3];
        List<Ligne> lignes = new ArrayList<>();
        for (Rangee l : rangees) {
            if (l.ligne() <= ligneDEnTete) {
                continue;
            }
            if (nombreDEnTete != null && !nombreDEnTete.equals(l.nombreDeCellules())) {
                Map<String, Object> erreur = new LinkedHashMap<>();
                erreur.put("code", "colonnes");
                erreur.put("message", "la ligne compte " + l.nombreDeCellules() + " cellule" + (l.nombreDeCellules() > 1 ? "s" : "") + ", l'en-tête " + nombreDEnTete);
                lignes.add(new Ligne(l.ligne(), null, List.of(erreur)));
                continue;
            }
            Map<String, Object> valeurs = new LinkedHashMap<>();
            List<Map<String, Object>> erreurs = new ArrayList<>();
            for (EnTete en : lues) {
                Map<String, Object> colonne = parTexte.get(en.texte());
                String membre = colonne.get("member") instanceof String m ? m : null;
                Conversions.Resultat r = Conversions.convertir(l.cellules().get(en.position()), colonne, fuseau, date1904);
                if (r.refuse()) {
                    Map<String, Object> erreur = new LinkedHashMap<>();
                    erreur.put("column", en.texte());
                    if (membre != null) {
                        erreur.put("path", membre);
                    }
                    erreur.put("code", "conversion");
                    erreur.put("message", r.erreur());
                    erreurs.add(erreur);
                } else {
                    valeurs.put(membre != null ? membre : en.texte(), r.valeur());
                }
            }
            lignes.add(erreurs.isEmpty() ? new Ligne(l.ligne(), valeurs, null) : new Ligne(l.ligne(), null, erreurs));
        }
        return new Lot(ignorees, lignes);
    }
}
