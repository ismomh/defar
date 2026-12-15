// Lecture d'un fichier d'import (docs/conception-reprise.md, section 6) : un lot est un fichier, CSV ou xlsx, dont les
// octets sont en mémoire et que l'on parcourt au fil du texte (lecture bornée, lireLot) ; les colonnes se désignent par le texte de leur en-tête, sur une ligne d'en-tête déclarée ; chaque
// cellule se convertit selon le type du membre (conversions.js). Aucune notion du modèle ici : la déclaration d'une
// reprise (imports.json) et le jugement des lignes viennent à l'étape 2.
//
// Erreurs de lot (ErreurDeLot, aucune ligne jugée) : fichier-illisible, encodage, feuille-absente, colonne-absente
// (une colonne déclarée manque à l'en-tête, ou la ligne d'en-tête est vide ou absente), colonne-en-double (deux en-têtes
// identiques), lot-trop-grand (plus de 10 000 lignes de données), decompression (xlsx au-delà de 100 Mio).
//
// Lignes : celles qui suivent la ligne d'en-tête, sauf les lignes entièrement vides (toutes leurs cellules vides,
// blancs compris, telles que le fichier les porte, avant l'effet des fusions), qui sont ignorées. Le numéro d'une ligne est celui que voit l'opérateur : la ligne physique où
// commence l'enregistrement d'un CSV, le numéro de rangée d'une feuille. Une ligne de CSV qui n'a pas autant de
// cellules que l'en-tête est refusée (code « colonnes ») ; une cellule non convertible refuse la ligne (code
// « conversion », avec la colonne et le membre). Les erreurs d'une ligne suivent l'ordre des colonnes du fichier.
import { analyserCsv, decoderCsv } from './csv.js';
import { ouvrirClasseur } from './xlsx.js';
import { convertirCellule, nombreEnTexte, normaliserTexte } from './conversions.js';
import { ErreurDeLot } from './erreurs.js';

/** Un lot compte au plus 10 000 lignes de données (décision 10). */
export const LIGNES_MAX_DU_LOT = 10000;
/** Un lot pèse au plus 10 Mio (décision 10 ; contrôlé par la route de la reprise, étape 2). */
export const TAILLE_MAX_DU_LOT = 10 * 1024 * 1024;

const estArchiveZip = (o) => o.length >= 4 && o[0] === 0x50 && o[1] === 0x4b && o[2] === 0x03 && o[3] === 0x04;

/** Texte d'en-tête d'une cellule (vide : ''). */
function texteDEnTete(cellule) {
  if (!cellule) return '';
  if (cellule.sorte === 'texte') return normaliserTexte(cellule.valeur);
  if (cellule.sorte === 'nombre') return nombreEnTexte(cellule.valeur);
  if (cellule.sorte === 'booleen') return cellule.valeur ? 'true' : 'false';
  return '';
}

/** Vrai si une cellule brute d'un CSV n'est faite que de blancs (vide comprise). */
const blanc = (v) => v === '' || v.trim() === '';

/**
 * Parcourt les rangées non vides d'un fichier selon sa source déclarée, au fil de la lecture (lecture bornée,
 * décision 10). `garder(ligne)` : true, un Set de positions (comptées à partir de 1) ou false ; `surRangee({ ligne,
 * cellules: Map position → cellule, nombreDeCellules? })` à la fin de chaque rangée non vide (nombreDeCellules pour un
 * CSV seulement). Rend { rangees (les rangées non vides, cellules gardées), date1904 }. `classeur` : un classeur déjà
 * ouvert (seconde feuille d'une composition), pour ne pas relire l'archive.
 */
function parcourirTableau(octets, source, { classeur = null, garder, surRangee }) {
  const o = Buffer.isBuffer(octets) ? octets : Buffer.from(octets ?? []);
  if (source?.format === 'csv') {
    const texte = decoderCsv(o, source.encoding ?? 'utf-8');
    const rangees = [];
    analyserCsv(texte, source.separator ?? ';', ({ ligne, cellules }) => {
      if (cellules.every(blanc)) return;
      const g = garder(ligne);
      const gardees = new Map();
      if (g === true) cellules.forEach((v, i) => { if (v !== '') gardees.set(i + 1, { sorte: 'texte', valeur: v }); });
      else if (g) for (const p of g) { const v = cellules[p - 1]; if (v !== undefined && v !== '') gardees.set(p, { sorte: 'texte', valeur: v }); }
      const rangee = { ligne, nombreDeCellules: cellules.length, cellules: gardees };
      surRangee(rangee);
      rangees.push(rangee);
    });
    return { rangees, date1904: false };
  }
  if (source?.format === 'xlsx') {
    if (!classeur && !estArchiveZip(o)) throw new ErreurDeLot('fichier-illisible', 'le fichier n\'est pas un classeur xlsx');
    const c = classeur ?? ouvrirClasseur(o);
    if (typeof source.sheet !== 'string') throw new ErreurDeLot('feuille-absente', 'aucune feuille n\'est déclarée');
    return { rangees: c.lireFeuille(source.sheet, { garder, surRangee }), date1904: c.date1904 };
  }
  throw new TypeError(`format de source inconnu : ${source?.format}`);
}

/**
 * Lit un lot : rend { ignoredColumns, rows: [{ line, values } | { line, errors }] }, ou lève une ErreurDeLot.
 * `colonnes` : texte de l'en-tête → description de la colonne ({ member, type, … }, conversions.js). Les valeurs d'une
 * ligne sont rangées par membre (par en-tête si la colonne ne nomme pas de membre).
 * Options : fuseau de l'application (datetime), lignesMax (10 000 par défaut), classeur déjà ouvert.
 *
 * Lecture bornée : la ligne d'en-tête est jugée dès qu'elle est lue (ou dès qu'une rangée la dépasse, si elle est
 * vide ou absente) ; seules les cellules des colonnes déclarées sont gardées ensuite ; la lecture s'arrête sur
 * `lot-trop-grand` à la (lignesMax + 1)-ième ligne de données non vide, sans lire la suite. Les erreurs de lot se
 * constatent donc dans l'ordre de lecture : décodage et archive d'abord, puis l'en-tête, puis le nombre de lignes, et
 * une rangée illisible n'est vue que si la lecture l'atteint.
 */
export function lireLot(octets, source, colonnes, { fuseau = 'UTC', lignesMax = LIGNES_MAX_DU_LOT, classeur = null } = {}) {
  const ligneDEnTete = source?.headerRow ?? 1;
  const declarees = Object.keys(colonnes).map((t) => [normaliserTexte(t), t]);
  const parTexte = new Map(declarees.map(([t, brut]) => [t, colonnes[brut]]));
  let enTete = null; // { lues, ignoredColumns, positions, nombreDeCellules }
  const jugerEnTete = (rangee) => {
    // En-têtes non vides, par position.
    const entetes = [];
    if (rangee) for (const [position, cellule] of [...rangee.cellules].sort(([a], [b]) => a - b)) {
      const texte = texteDEnTete(cellule);
      // Un en-tête qui contient le caractère nul (« _x0000_ » d'un classeur) rend le fichier illisible, comme un octet
      // nul d'un CSV : aucune base ne rangerait son texte parmi les colonnes ignorées du lot.
      if (texte.includes('\u0000')) throw new ErreurDeLot('encodage', `l'en-tête de la colonne ${position} contient le caractère nul (U+0000)`);
      if (texte !== '') entetes.push({ texte, position });
    }
    const doublons = [...new Set(entetes.map((e) => e.texte).filter((t, i, tous) => tous.indexOf(t) !== i))];
    if (doublons.length) throw new ErreurDeLot('colonne-en-double', `en-tête en double : ${doublons.map((t) => `« ${t} »`).join(', ')}`);
    const presents = new Set(entetes.map((e) => e.texte));
    const absentes = declarees.filter(([t]) => !presents.has(t)).map(([, t]) => t);
    if (absentes.length) {
      const ou = source.format === 'xlsx' ? `de la feuille « ${source.sheet} »` : 'du fichier';
      throw new ErreurDeLot('colonne-absente', `${absentes.length > 1 ? 'colonnes absentes' : 'colonne absente'} de la ligne d'en-tête ${ligneDEnTete} ${ou} : ${absentes.map((t) => `« ${t} »`).join(', ')}`);
    }
    const lues = entetes.filter((e) => parTexte.has(e.texte));
    enTete = {
      lues,
      ignoredColumns: entetes.filter((e) => !parTexte.has(e.texte)).map((e) => e.texte),
      positions: new Set(lues.map((e) => e.position)),
      nombreDeCellules: rangee?.nombreDeCellules,
    };
  };
  let donnees = 0;
  const garder = (ligne) => {
    if (ligne < ligneDEnTete) return false;
    if (ligne === ligneDEnTete) return true;
    if (!enTete) jugerEnTete(null); // ligne d'en-tête vide ou absente
    return enTete.positions;
  };
  const surRangee = (rangee) => {
    if (rangee.ligne === ligneDEnTete) jugerEnTete(rangee);
    else if (rangee.ligne > ligneDEnTete) {
      donnees += 1;
      if (donnees > lignesMax) throw new ErreurDeLot('lot-trop-grand', `plus de ${lignesMax} lignes de données : un lot en compte au plus ${lignesMax} ; découpez le fichier`);
    }
  };
  const { rangees, date1904 } = parcourirTableau(octets, source, { classeur, garder, surRangee });
  if (!enTete) jugerEnTete(null);
  const nombreDEnTete = enTete.nombreDeCellules;
  const rows = [];
  for (const l of rangees) {
    if (l.ligne <= ligneDEnTete) continue;
    if (nombreDEnTete !== undefined && l.nombreDeCellules !== nombreDEnTete) {
      rows.push({ line: l.ligne, errors: [{ code: 'colonnes', message: `la ligne compte ${l.nombreDeCellules} cellule${l.nombreDeCellules > 1 ? 's' : ''}, l'en-tête ${nombreDEnTete}` }] });
      continue;
    }
    const values = {};
    const errors = [];
    for (const { texte, position } of enTete.lues) {
      const colonne = parTexte.get(texte);
      const cle = colonne.member ?? texte;
      const r = convertirCellule(l.cellules.get(position) ?? null, colonne, { fuseau, date1904 });
      if (r.erreur) errors.push({ column: texte, ...(colonne.member ? { path: colonne.member } : {}), code: 'conversion', message: r.erreur });
      else values[cle] = r.valeur;
    }
    rows.push(errors.length ? { line: l.ligne, errors } : { line: l.ligne, values });
  }
  return { ignoredColumns: enTete.ignoredColumns, rows };
}

class Arret extends Error {}

/**
 * Lignes non vides d'un fichier d'import d'essai, sans sa déclaration (contrôle des ressources) : pour un CSV, les
 * lignes physiques non vides (une ligne de blancs ne compte pas ; un champ sur plusieurs lignes compte chacune) ; pour
 * un classeur, les rangées non vides de toutes ses feuilles de calcul, en-têtes comprises (une feuille de graphique, de
 * dialogue ou de macros n'est ni lue ni nommée). Le compte s'arrête à `lignesMax` + 1 : rend { lignes, feuilles?,
 * complet } (complet faux : il y en a au moins `lignes`), ou lève une ErreurDeLot (classeur illisible ou piégé).
 */
export function compterLignes(octets, { lignesMax = Infinity } = {}) {
  const o = Buffer.isBuffer(octets) ? octets : Buffer.from(octets ?? []);
  let lignes = 0;
  const compter = () => {
    lignes += 1;
    if (lignes > lignesMax) throw new Arret();
  };
  if (estArchiveZip(o)) {
    const c = ouvrirClasseur(o);
    const feuilles = c.feuilles.filter((f) => f.calcul).map((f) => f.nom);
    try {
      for (const nom of feuilles) c.lireFeuille(nom, { rendre: false, surRangee: compter });
    } catch (e) {
      if (!(e instanceof Arret)) throw e;
      return { lignes, feuilles, complet: false };
    }
    return { lignes, feuilles, complet: true };
  }
  const texte = o.toString('latin1');
  const fin = /\r\n|\n|\r/g;
  let debut = 0;
  try {
    for (;;) {
      const m = fin.exec(texte);
      const bout = m ? m.index : texte.length;
      if (texte.slice(debut, bout).trim() !== '') compter();
      if (!m) break;
      debut = fin.lastIndex;
    }
  } catch (e) {
    if (!(e instanceof Arret)) throw e;
    return { lignes, complet: false };
  }
  return { lignes, complet: true };
}
