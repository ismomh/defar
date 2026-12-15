// Inventaire d'un fichier d'import (docs/conception-reprise.md, section 13) : ce que l'outillage montre d'un fichier
// d'import d'essai, jamais ses octets ni ses lignes. Pour chaque feuille (une seule pour un CSV) : la ligne d'en-tête,
// le nombre de lignes de données, et par colonne son en-tête, le type deviné de ses cellules, le nombre de cellules
// vides et ses valeurs distinctes quand il y en a vingt au plus. Il sert la fiche d'une reprise du studio, l'outil
// projet_fichiers de l'assistant et la comparaison d'un fichier remplacé.
//
// La source vient d'une reprise qui lit le fichier (encodage et séparateur d'un CSV, feuille et ligne d'en-tête d'un
// classeur) ; sans elle, l'encodage d'un CSV se devine (UTF-8 strict, sinon Windows-1252) et son séparateur aussi (le
// plus fréquent de la première ligne), ce qui ne vaut que pour l'affichage : une reprise déclare sa source, jamais
// devinée (décision 4).
import { analyserCsv, decoderCsv, SEPARATEURS_CSV } from './csv.js';
import { ouvrirClasseur } from './xlsx.js';
import { nombreEnTexte, normaliserTexte, FORMATS_DE_DATE } from './conversions.js';

/** Au plus vingt valeurs distinctes sont montrées (section 13). */
export const VALEURS_DISTINCTES_MAX = 20;
/** Lignes de données lues au plus par feuille (un fichier d'essai en compte 2 000 au plus). */
const LIGNES_LUES_MAX = 10000;

const estArchiveZip = (o) => o.length >= 4 && o[0] === 0x50 && o[1] === 0x4b && o[2] === 0x03 && o[3] === 0x04;

/** Libellés des types devinés. */
export const TYPES_DEVINES = Object.freeze({ texte: 'texte', nombre: 'nombre', date: 'date', booleen: 'oui/non', mixte: 'mixte', vide: 'vide' });

const MOTIFS_DE_DATE = [
  /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?$/, /^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}( \d{2}:\d{2}(:\d{2})?)?$/,
];
const NOMBRE_TEXTE = /^[+-]?\d{1,3}([  .,]?\d{3})*([.,]\d+)?$|^[+-]?\d+([.,]\d+)?$/;
const BOOLEENS = new Set(['oui', 'non', 'vrai', 'faux', 'true', 'false', 'o', 'n', 'x']);

/** Sorte devinée d'une valeur de cellule (texte, nombre, date, booleen). */
function sorteDeValeur(cellule) {
  if (cellule.sorte === 'nombre') return 'nombre';
  if (cellule.sorte === 'booleen') return 'booleen';
  if (cellule.sorte !== 'texte') return 'texte';
  const t = normaliserTexte(cellule.valeur);
  if (MOTIFS_DE_DATE.some((m) => m.test(t))) return 'date';
  if (NOMBRE_TEXTE.test(t)) return 'nombre';
  if (BOOLEENS.has(t.toLowerCase())) return 'booleen';
  return 'texte';
}

/** Texte montré d'une cellule. */
function texteDeCellule(cellule) {
  if (!cellule) return '';
  if (cellule.sorte === 'texte') return normaliserTexte(cellule.valeur);
  if (cellule.sorte === 'nombre') return nombreEnTexte(cellule.valeur);
  if (cellule.sorte === 'booleen') return cellule.valeur ? 'VRAI' : 'FAUX';
  return `#${cellule.valeur ?? 'erreur'}`;
}

/** Type deviné d'une colonne, d'après les sortes de ses cellules non vides. */
function typeDevine(sortes) {
  const s = [...sortes.keys()];
  if (!s.length) return 'vide';
  if (s.length === 1) return s[0];
  // Une colonne de booléens écrits « 1 » et « 0 », ou de nombres et de textes, reste mixte : l'analyste en décide.
  return 'mixte';
}

/** Inventaire des rangées lues d'une feuille, la ligne d'en-tête donnée. */
function inventaireDesRangees(rangees, ligneDEnTete) {
  const enTete = rangees.find((r) => r.ligne === ligneDEnTete);
  const colonnes = [];
  for (const [position, cellule] of [...(enTete?.cellules ?? new Map())].sort(([a], [b]) => a - b)) {
    const entete = texteDeCellule(cellule);
    if (entete) colonnes.push({ entete, position, sortes: new Map(), vides: 0, distinctes: new Map() });
  }
  const donnees = rangees.filter((r) => r.ligne > ligneDEnTete).slice(0, LIGNES_LUES_MAX);
  for (const r of donnees) {
    for (const c of colonnes) {
      const cellule = r.cellules.get(c.position);
      const texte = texteDeCellule(cellule);
      if (!cellule || texte === '') { c.vides += 1; continue; }
      const s = sorteDeValeur(cellule);
      c.sortes.set(s, (c.sortes.get(s) ?? 0) + 1);
      if (c.distinctes.size <= VALEURS_DISTINCTES_MAX) c.distinctes.set(texte, (c.distinctes.get(texte) ?? 0) + 1);
      else c.plusDe = true;
    }
  }
  return {
    ligneDEnTete,
    lignes: donnees.length,
    colonnes: colonnes.map((c) => ({
      entete: c.entete,
      type: typeDevine(c.sortes),
      vides: c.vides,
      ...(c.distinctes.size <= VALEURS_DISTINCTES_MAX && !c.plusDe
        ? { distinctes: [...c.distinctes.keys()].sort((a, b) => a.localeCompare(b, 'fr')) }
        : { distinctes: null, plusDeVingt: true }),
    })),
  };
}

/** Encodage deviné d'un CSV : UTF-8 s'il se décode strictement, sinon Windows-1252. */
function encodageDevine(o) {
  try {
    decoderCsv(o, 'utf-8');
    return 'utf-8';
  } catch {
    return 'windows-1252';
  }
}

/** Séparateur deviné d'un CSV : le plus fréquent de la première ligne non vide (« ; » à égalité). */
function separateurDevine(texte) {
  const premiere = texte.split(/\r\n|\n|\r/).find((l) => l.trim() !== '') ?? '';
  let choix = ';';
  let max = 0;
  for (const s of SEPARATEURS_CSV) {
    const n = premiere.split(s).length - 1;
    if (n > max) { max = n; choix = s; }
  }
  return choix;
}

/**
 * Inventaire d'un fichier d'import : { format: 'csv', encodage, separateur, devine, feuilles: [une] } ou
 * { format: 'xlsx', feuilles: [{ nom, masquee, … }] } (feuilles de calcul seulement), ou { format, erreur: { code,
 * message } } quand le fichier est illisible. Chaque feuille : { nom (null pour un CSV), ligneDEnTete, lignes,
 * colonnes: [{ entete, type, vides, distinctes (liste, ou null au-delà de vingt), plusDeVingt? }] }.
 * Options : `source` (déclarée par une reprise : format, encoding, separator, sheet, headerRow) ; `lignesDEnTete`,
 * feuille → ligne d'en-tête (seconde feuille d'une composition).
 */
export function inventaireDuFichier(octets, { source = null, lignesDEnTete = {} } = {}) {
  const o = Buffer.isBuffer(octets) ? octets : Buffer.from(octets ?? []);
  const format = estArchiveZip(o) ? 'xlsx' : 'csv';
  try {
    if (format === 'csv') {
      const declare = source?.format === 'csv';
      const encodage = declare ? (source.encoding ?? 'utf-8') : encodageDevine(o);
      const texte = decoderCsv(o, encodage);
      const separateur = declare ? (source.separator ?? ';') : separateurDevine(texte);
      const rangees = [];
      analyserCsv(texte, separateur, ({ ligne, cellules }) => {
        if (cellules.every((v) => v.trim() === '')) return;
        if (rangees.length > LIGNES_LUES_MAX) return;
        rangees.push({ ligne, cellules: new Map(cellules.map((v, i) => [i + 1, v === '' ? null : { sorte: 'texte', valeur: v }]).filter(([, c]) => c)) });
      });
      const ligneDEnTete = (declare ? source.headerRow : null) ?? 1;
      return { format, encodage, separateur, devine: !declare, feuilles: [{ nom: null, ...inventaireDesRangees(rangees, ligneDEnTete) }] };
    }
    const classeur = ouvrirClasseur(o);
    const feuilles = [];
    for (const f of classeur.feuilles.filter((x) => x.calcul)) {
      const ligneDEnTete = lignesDEnTete[f.nom] ?? (source?.format === 'xlsx' && source.sheet === f.nom ? source.headerRow : null) ?? 1;
      const rangees = classeur.lireFeuille(f.nom);
      feuilles.push({ nom: f.nom, masquee: f.masquee, ...inventaireDesRangees(rangees, ligneDEnTete) });
    }
    return { format, feuilles };
  } catch (e) {
    if (!e?.code) throw e;
    return { format, erreur: { code: e.code, message: e.message } };
  }
}

/** Feuille de l'inventaire lue par une source (la seule d'un CSV ; celle que nomme sheet), ou null. */
export function feuilleDeLaSource(inventaire, source) {
  if (!inventaire?.feuilles) return null;
  if (inventaire.format === 'csv') return inventaire.feuilles[0];
  return inventaire.feuilles.find((f) => f.nom === source?.sheet) ?? null;
}

/**
 * Phrases qui comparent deux inventaires d'un même fichier remplacé : « 2 colonnes ajoutées (« Urgent », « Motif »),
 * 20 lignes au lieu de 12 ». Rend une liste (vide : rien de visible ne change dans l'inventaire).
 */
export function comparerInventaires(avant, apres) {
  const phrases = [];
  if (!avant?.feuilles || !apres?.feuilles) return phrases;
  const nommer = (f) => (f.nom === null ? '' : ` (feuille « ${f.nom} »)`);
  const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;
  const liste = (xs) => xs.slice(0, 5).map((x) => `« ${x} »`).join(', ') + (xs.length > 5 ? '…' : '');
  const parNom = new Map(avant.feuilles.map((f) => [f.nom, f]));
  for (const b of apres.feuilles) {
    const a = parNom.get(b.nom);
    if (!a) { phrases.push(`feuille « ${b.nom} » ajoutée`); continue; }
    const ea = a.colonnes.map((c) => c.entete);
    const eb = b.colonnes.map((c) => c.entete);
    const ajoutees = eb.filter((x) => !ea.includes(x));
    const retirees = ea.filter((x) => !eb.includes(x));
    const morceaux = [];
    if (ajoutees.length) morceaux.push(`${pluriel(ajoutees.length, 'colonne ajoutée', 'colonnes ajoutées')} (${liste(ajoutees)})`);
    if (retirees.length) morceaux.push(`${pluriel(retirees.length, 'colonne retirée', 'colonnes retirées')} (${liste(retirees)})`);
    if (a.lignes !== b.lignes) morceaux.push(`${pluriel(b.lignes, 'ligne', 'lignes')} au lieu de ${a.lignes}`);
    if (morceaux.length) phrases.push(`${morceaux.join(', ')}${nommer(b)}`);
  }
  for (const a of avant.feuilles) if (!apres.feuilles.some((b) => b.nom === a.nom)) phrases.push(`feuille « ${a.nom} » retirée`);
  return phrases;
}

/** Formats de date reconnus (rappel pour les surfaces de saisie). */
export { FORMATS_DE_DATE };
