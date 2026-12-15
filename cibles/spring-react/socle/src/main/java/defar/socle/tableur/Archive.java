package defar.socle.tableur;

import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Set;
import java.util.zip.CRC32;
import java.util.zip.DataFormatException;
import java.util.zip.Inflater;

/**
 * Contrôle d'une archive ZIP (le contenant d'un classeur xlsx) avant qu'Apache POI ne l'ouvre (docs/conception-reprise.md,
 * décision 10 et section 18) : mêmes refus que {@code src/tableur/zip.js}, sous une borne de décompression commune à toute
 * l'archive (100 Mio). POI garde ses propres gardes ({@code ZipSecureFile}), mais aucune ne borne le total décompressé,
 * et son rapport de compression minimal refuserait des classeurs que la référence lit : la borne est tenue ici.
 *
 * <p>Refusés ({@code fichier-illisible}) : ce qui n'est pas une archive ZIP, une archive ZIP64, chiffrée, multi-volume,
 * une méthode autre que « stockée » (0) ou « deflate » (8), deux entrées de même nom, un en-tête local qui ne répond pas
 * au répertoire central, une somme de contrôle fausse, une taille décompressée autre que celle annoncée. Refusés
 * ({@code decompression}) : des tailles annoncées au-delà de la borne, une entrée qui se décompresse au-delà de sa taille
 * annoncée ou de ce qui reste de la borne.
 *
 * <p>Écart à la référence : toutes les entrées sont décompressées et contrôlées, quand la référence ne lit que les
 * parties dont elle a besoin (une entrée abîmée qu'elle ne lit pas ne la gêne pas).
 */
final class Archive {

    private static final int MIO = 1024 * 1024;
    /** Borne de la décompression d'un classeur : 100 Mio pour toute l'archive (décision 10). */
    static final long DECOMPRESSION_MAX = 100L * MIO;

    private static final int SIGNATURE_FIN = 0x06054b50;
    private static final int SIGNATURE_CENTRALE = 0x02014b50;
    private static final int SIGNATURE_LOCALE = 0x04034b50;

    private Archive() {
    }

    private static ErreurDeLot piege(String detail) {
        return new ErreurDeLot("decompression", "le classeur décompressé dépasse " + DECOMPRESSION_MAX / MIO + " Mio (" + detail + ") : fichier refusé");
    }

    private static int u16(byte[] o, int i) {
        return (o[i] & 0xff) | (o[i + 1] & 0xff) << 8;
    }

    private static long u32(byte[] o, int i) {
        return (u16(o, i) | (long) u16(o, i + 2) << 16) & 0xffffffffL;
    }

    private static int finDuRepertoire(byte[] o) {
        int plusTot = Math.max(0, o.length - 22 - 0xffff);
        for (int i = o.length - 22; i >= plusTot; i--) {
            if (u32(o, i) == SIGNATURE_FIN && i + 22 + u16(o, i + 20) == o.length) {
                return i;
            }
        }
        return -1;
    }

    /** Contrôle l'archive entière ; lève une {@link ErreurDeLot} si elle est refusée. */
    static void controler(byte[] o, long decompressionMax) {
        if (o.length < 22 || u32(o, 0) != SIGNATURE_LOCALE) {
            throw ErreurDeLot.illisible("ce n'est pas une archive ZIP");
        }
        int fin = finDuRepertoire(o);
        if (fin < 0) {
            throw ErreurDeLot.illisible("fin du répertoire central introuvable");
        }
        int disque = u16(o, fin + 4);
        int disqueDuRepertoire = u16(o, fin + 6);
        int entreesDuDisque = u16(o, fin + 8);
        int entrees = u16(o, fin + 10);
        long tailleRepertoire = u32(o, fin + 12);
        long debutRepertoire = u32(o, fin + 16);
        if (disque != 0 || disqueDuRepertoire != 0 || entreesDuDisque != entrees) {
            throw ErreurDeLot.illisible("archive en plusieurs volumes");
        }
        if (entrees == 0xffff || tailleRepertoire == 0xffffffffL || debutRepertoire == 0xffffffffL) {
            throw ErreurDeLot.illisible("archive ZIP64, non prise en charge");
        }
        if (debutRepertoire + tailleRepertoire > fin) {
            throw ErreurDeLot.illisible("répertoire central hors de l'archive");
        }
        Set<String> noms = new HashSet<>();
        long[][] table = new long[entrees][];
        String[] nomsParEntree = new String[entrees];
        long annonce = 0;
        int p = (int) debutRepertoire;
        for (int k = 0; k < entrees; k++) {
            if (p + 46 > fin || u32(o, p) != SIGNATURE_CENTRALE) {
                throw ErreurDeLot.illisible("répertoire central abîmé");
            }
            int drapeaux = u16(o, p + 8);
            int methode = u16(o, p + 10);
            long crc = u32(o, p + 16);
            long tailleCompressee = u32(o, p + 20);
            long taille = u32(o, p + 24);
            int longueurNom = u16(o, p + 28);
            int longueurExtra = u16(o, p + 30);
            int longueurCommentaire = u16(o, p + 32);
            long decalageLocal = u32(o, p + 42);
            if (p + 46 + longueurNom > fin) {
                throw ErreurDeLot.illisible("répertoire central abîmé");
            }
            // Bit 11 : nom en UTF-8 ; sinon CP437, dont l'ASCII suffit aux parties d'un classeur.
            String nom = new String(o, p + 46, longueurNom, (drapeaux & 0x800) != 0 ? StandardCharsets.UTF_8 : StandardCharsets.ISO_8859_1);
            p += 46 + longueurNom + longueurExtra + longueurCommentaire;
            if ((drapeaux & 0x1) != 0 || (drapeaux & 0x40) != 0) {
                throw ErreurDeLot.illisible("l'entrée « " + nom + " » est chiffrée");
            }
            if (tailleCompressee == 0xffffffffL || taille == 0xffffffffL || decalageLocal == 0xffffffffL) {
                throw ErreurDeLot.illisible("archive ZIP64, non prise en charge");
            }
            if (methode != 0 && methode != 8) {
                throw ErreurDeLot.illisible("l'entrée « " + nom + " » est compressée par une méthode non prise en charge (" + methode + ")");
            }
            if (methode == 0 && tailleCompressee != taille) {
                throw ErreurDeLot.illisible("l'entrée stockée « " + nom + " » a deux tailles");
            }
            if (!noms.add(nom)) {
                throw ErreurDeLot.illisible("l'entrée « " + nom + " » figure deux fois");
            }
            annonce += taille;
            if (annonce > decompressionMax) {
                throw piege("tailles annoncées par l'archive");
            }
            table[k] = new long[] {methode, crc, tailleCompressee, taille, decalageLocal};
            nomsParEntree[k] = nom;
        }
        long consomme = 0;
        for (int k = 0; k < entrees; k++) {
            consomme += lire(o, nomsParEntree[k], table[k], decompressionMax - consomme);
        }
    }

    /** Décompresse et contrôle une entrée ; rend sa taille. */
    private static long lire(byte[] o, String nom, long[] e, long reste) {
        int methode = (int) e[0];
        long tailleCompressee = e[2];
        long taille = e[3];
        long l = e[4];
        if (l + 30 > o.length || u32(o, (int) l) != SIGNATURE_LOCALE) {
            throw ErreurDeLot.illisible("en-tête local de « " + nom + " » introuvable");
        }
        long debut = l + 30 + u16(o, (int) l + 26) + u16(o, (int) l + 28);
        if (debut + tailleCompressee > o.length) {
            throw ErreurDeLot.illisible("l'entrée « " + nom + " » déborde de l'archive");
        }
        CRC32 crc = new CRC32();
        long lus;
        if (methode == 0) {
            crc.update(o, (int) debut, (int) tailleCompressee);
            lus = tailleCompressee;
        } else {
            if (taille > reste) {
                throw piege("entrée « " + nom + " »");
            }
            // Un octet de plus que la taille annoncée : un dépassement dit que l'archive ment sur sa taille.
            long plafond = Math.max(1, Math.min(reste, taille + 1));
            Inflater inflater = new Inflater(true);
            try {
                inflater.setInput(o, (int) debut, (int) tailleCompressee);
                byte[] tampon = new byte[64 * 1024];
                lus = 0;
                while (!inflater.finished()) {
                    int n = inflater.inflate(tampon);
                    if (n == 0 && (inflater.needsInput() || inflater.needsDictionary())) {
                        throw ErreurDeLot.illisible("l'entrée « " + nom + " » ne se décompresse pas");
                    }
                    lus += n;
                    if (lus >= plafond && lus > taille) {
                        throw piege("entrée « " + nom + " », plus grande que sa taille annoncée");
                    }
                    if (lus > reste) {
                        throw piege("entrée « " + nom + " »");
                    }
                    crc.update(tampon, 0, n);
                }
            } catch (DataFormatException ex) {
                throw ErreurDeLot.illisible("l'entrée « " + nom + " » ne se décompresse pas");
            } finally {
                inflater.end();
            }
        }
        if (lus != taille) {
            throw ErreurDeLot.illisible("l'entrée « " + nom + " » n'a pas la taille annoncée");
        }
        if (crc.getValue() != e[1]) {
            throw ErreurDeLot.illisible("la somme de contrôle de « " + nom + " » est fausse");
        }
        return lus;
    }
}
