package defar.socle.tableur;

import java.util.List;

/**
 * Erreur de lot de la lecture d'un fichier d'import (docs/conception-reprise.md, section 6) : aucune ligne n'est jugée.
 * Portage de {@code src/tableur/erreurs.js}. Le code est garanti, le message non.
 */
public final class ErreurDeLot extends RuntimeException {

    /** Codes des erreurs de lot, en liste fermée. */
    public static final List<String> CODES = List.of("fichier-illisible", "encodage", "feuille-absente", "colonne-absente", "colonne-en-double",
            "lot-trop-grand", "decompression");

    private final String code;

    public ErreurDeLot(String code, String message) {
        super(message);
        if (!CODES.contains(code)) {
            throw new IllegalArgumentException("code d'erreur de lot inconnu : " + code);
        }
        this.code = code;
    }

    /** Code de l'erreur ({@link #CODES}). */
    public String code() {
        return code;
    }

    static ErreurDeLot illisible(String detail) {
        return new ErreurDeLot("fichier-illisible", "le classeur est illisible : " + detail);
    }
}
