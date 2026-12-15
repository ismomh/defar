// Erreur de lot de la lecture d'un fichier d'import (docs/conception-reprise.md, section 6) : aucune ligne n'est jugée.
// Codes : fichier-illisible, encodage, feuille-absente, colonne-absente, colonne-en-double, lot-trop-grand,
// decompression. Le code est garanti, le message non.

/** Codes des erreurs de lot, en liste fermée. */
export const CODES_D_ERREUR_DE_LOT = Object.freeze([
  'fichier-illisible', 'encodage', 'feuille-absente', 'colonne-absente', 'colonne-en-double', 'lot-trop-grand', 'decompression',
]);

export class ErreurDeLot extends Error {
  constructor(code, message) {
    super(message);
    if (!CODES_D_ERREUR_DE_LOT.includes(code)) throw new TypeError(`code d'erreur de lot inconnu : ${code}`);
    this.name = 'ErreurDeLot';
    this.code = code;
  }
}
