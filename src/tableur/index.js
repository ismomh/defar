// Lecture d'un fichier à reprendre (docs/conception-reprise.md, section 6) : lecteurs CSV et xlsx, colonnes
// déclarées et conversions. Point d'entrée commun de la reprise de données et des vecteurs tests/vecteurs/import.json.
import { lireCsv } from './csv.js';
import { lireXlsx } from './xlsx.js';
import { ErreurDeLot, confronterColonnes, LIGNES_MAX } from './commun.js';

export { ErreurDeLot, LIGNES_MAX } from './commun.js';
export { convertir, FORMATS_DE_DATE, SEPARATEURS_DE_MILLIERS, SEPARATEURS_DECIMAUX } from './conversions.js';
export { ENCODAGES_CSV, SEPARATEURS_CSV, OCTETS_NON_DEFINIS_1252, decoderCsv, enregistrementsCsv } from './csv.js';
export { feuillesDuClasseur, rangeesDUneFeuille } from './xlsx.js';
export { DECOMPRESSION_MAX_XLSX } from './zip.js';

/**
 * Lit un fichier selon sa source déclarée ({ format: 'csv', encoding, separator, headerRow } ou { format: 'xlsx',
 * sheet, headerRow }) et, si `colonnes` est donné, contrôle les colonnes déclarées. Rend { date1904, ignorees, lignes:
 * [{ numero, cellules: { <en-tête>: cellule } } | { numero, erreur: 'colonnes', message }] } ; lève ErreurDeLot.
 */
export function lireFichier(octets, source, { colonnes = null, lignesMax = LIGNES_MAX } = {}) {
  let lu;
  if (source?.format === 'csv') lu = lireCsv(octets, source, { lignesMax });
  else if (source?.format === 'xlsx') lu = lireXlsx(octets, source, { lignesMax });
  else throw new ErreurDeLot('fichier-illisible', `format de source inconnu : « ${source?.format} » (csv ou xlsx)`);
  const ignorees = colonnes ? confronterColonnes(lu.entetes, colonnes) : [];
  const gardees = colonnes ? lu.entetes.filter((e) => colonnes.includes(e.nom)) : lu.entetes;
  const lignes = lu.lignes.map((l) => {
    if (l.erreur) return l;
    const cellules = {};
    for (const e of gardees) cellules[e.nom] = l.cellules[e.position] ?? null;
    return { numero: l.numero, cellules };
  });
  return { date1904: lu.date1904 ?? false, entetes: lu.entetes.map((e) => e.nom), ignorees, lignes };
}
