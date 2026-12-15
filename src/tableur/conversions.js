// Conversions des cellules d'un fichier d'import selon le type du membre (docs/conception-reprise.md, section 6) :
// règles fermées et formats déclarés, jamais devinés, identiques sur les deux moteurs (tests/vecteurs/import.json).
//
// Une colonne se décrit par { type, … } :
//   type        text, email, phone, url, integer, decimal, amount, date, datetime, time, boolean, enum, state,
//               relation (une relation vers un, ou un attribut `reference`), relations (une relation vers plusieurs) ;
//   dateFormat  date et datetime (YYYY-MM-DD par défaut) ;
//   decimal     séparateur décimal, « . » (défaut) ou « , » ; thousands : séparateur de milliers, aucun par défaut ;
//   true, false textes du vrai et du faux (défaut : ["true"], ["false"]) ;
//   values      table des valeurs d'une énumération ou d'un état (texte du fichier → code) ;
//   enum        valeurs admises d'un enum ou d'un état : [{ code, label }] ;
//   key         type de la clé métier de la cible d'une relation (text, integer, date ; text par défaut) ;
//   split       séparateur des clés d'une relation vers plusieurs.
// Une cellule vide vaut null pour tous les types ; une cellule non convertible rend { erreur: message } (code
// « conversion » au compte rendu, avec la colonne).
import { cleCanonique, estDateDuCalendrier } from '../cles.js';
import { instantLocal } from '../operateurs.js';
import { isoDe } from '../execution/commun.js';

/** Formats de date admis (liste fermée). */
export const FORMATS_DE_DATE = Object.freeze(['YYYY-MM-DD', 'DD/MM/YYYY', 'DD-MM-YYYY', 'DD.MM.YYYY', 'MM/DD/YYYY']);
/** Séparateurs décimaux admis. */
export const SEPARATEURS_DECIMAUX = Object.freeze(['.', ',']);
/** Séparateurs de milliers admis (espace, espace insécable, espace fine insécable, point, virgule). */
export const SEPARATEURS_DE_MILLIERS = Object.freeze([' ', ' ', ' ', '.', ',']);
/** Types de membres qu'une colonne peut remplir. */
export const TYPES_CONVERTIBLES = Object.freeze([
  'text', 'email', 'phone', 'url', 'integer', 'decimal', 'amount', 'date', 'datetime', 'time', 'boolean', 'enum', 'state', 'relation', 'relations',
]);

const TEXTES = new Set(['text', 'email', 'phone', 'url']);
const MS_PAR_JOUR = 86400000;
const JOUR_1900 = Date.UTC(1899, 11, 30) / MS_PAR_JOUR; // numéro de série 0 du système 1900, hors des 59 premiers jours
const JOUR_1904 = Date.UTC(1904, 0, 1) / MS_PAR_JOUR; // numéro de série 0 du système 1904
const JOUR_MAX = Date.UTC(9999, 11, 31) / MS_PAR_JOUR;

/** Texte d'une cellule : forme NFC, blancs de début et de fin retirés (ceux de String.prototype.trim). */
export const normaliserTexte = (t) => t.normalize('NFC').trim();

/**
 * Écriture d'un nombre sans exposant ni séparateur de milliers, au plus court (celle qui relit le même double) :
 * 1e21 → « 1000000000000000000000 », 1.5e-7 → « 0.00000015 », -0 → « 0 ».
 */
export function nombreEnTexte(n) {
  if (Object.is(n, -0)) return '0';
  const s = String(n);
  const m = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(s);
  if (!m) return s;
  const [, signe, entier, fraction = '', exposant] = m;
  const chiffres = entier + fraction;
  const point = 1 + Number(exposant); // position de la virgule dans `chiffres`
  if (point <= 0) return `${signe}0.${'0'.repeat(-point)}${chiffres}`;
  if (point >= chiffres.length) return `${signe}${chiffres}${'0'.repeat(point - chiffres.length)}`;
  return `${signe}${chiffres.slice(0, point)}.${chiffres.slice(point)}`;
}

const echapper = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Nombre lu d'un texte avec les séparateurs déclarés ; null s'il n'en est pas un. `entier` : pas de partie décimale. */
function nombreDuTexte(texte, { decimal = '.', thousands = null } = {}, entier = false) {
  const milliers = thousands ? `(?:\\d{1,3}(?:${echapper(thousands)}\\d{3})+|\\d+)` : '\\d+';
  const fraction = entier ? '' : `(?:${echapper(decimal)}(\\d+))?`;
  const m = new RegExp(`^([+-]?)(${milliers})${fraction}$`).exec(texte);
  if (!m) return null;
  const chiffres = thousands ? m[2].split(thousands).join('') : m[2];
  const n = Number(`${m[1]}${chiffres}${m[3] !== undefined ? `.${m[3]}` : ''}`);
  return Number.isFinite(n) ? n : null;
}

const deux = (n) => String(n).padStart(2, '0');
const dateIso = (a, mo, j) => `${String(a).padStart(4, '0')}-${deux(mo)}-${deux(j)}`;

/** Date AAAA-MM-JJ d'un texte au format déclaré, ou null. */
function dateDuTexte(texte, format = 'YYYY-MM-DD') {
  const motifs = {
    'YYYY-MM-DD': [/^(\d{4})-(\d{2})-(\d{2})$/, 1, 2, 3],
    'DD/MM/YYYY': [/^(\d{2})\/(\d{2})\/(\d{4})$/, 3, 2, 1],
    'DD-MM-YYYY': [/^(\d{2})-(\d{2})-(\d{4})$/, 3, 2, 1],
    'DD.MM.YYYY': [/^(\d{2})\.(\d{2})\.(\d{4})$/, 3, 2, 1],
    'MM/DD/YYYY': [/^(\d{2})\/(\d{2})\/(\d{4})$/, 3, 1, 2],
  };
  const [motif, ia, imo, ij] = motifs[format];
  const m = motif.exec(texte);
  if (!m) return null;
  const iso = dateIso(Number(m[ia]), Number(m[imo]), Number(m[ij]));
  return estDateDuCalendrier(iso) ? iso : null;
}

/** Heure « HH:mm » ou « HH:mm:ss » → millisecondes depuis minuit, ou null. */
function heureDuTexte(texte) {
  const m = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(texte);
  if (!m) return null;
  const [h, mi, s] = [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)];
  if (h > 23 || mi > 59 || s > 59) return null;
  return ((h * 60 + mi) * 60 + s) * 1000;
}

const jourEnIso = (jour) => new Date(jour * MS_PAR_JOUR).toISOString().slice(0, 10);

/**
 * Numéro du jour (depuis le 1er janvier 1970) d'un numéro de série entier d'un tableur, ou null. Système 1900 : le
 * 1 est le 1er janvier 1900, et le 60 est le 29 février 1900, qui n'a pas existé (refusé) ; système 1904 : le 0 est le
 * 1er janvier 1904.
 */
export function jourDuNumeroDeSerie(serie, date1904 = false) {
  if (!Number.isInteger(serie)) return null;
  let jour;
  if (date1904) jour = serie >= 0 ? JOUR_1904 + serie : null;
  else if (serie >= 1 && serie <= 59) jour = JOUR_1900 + serie + 1;
  else if (serie >= 61) jour = JOUR_1900 + serie;
  else jour = null;
  return jour !== null && jour <= JOUR_MAX ? jour : null;
}

const HEURE_FAUSSE = 'une heure HH:mm ou HH:mm:ss est attendue';

/** Valeur convertie d'une cellule ({ valeur } ou { erreur }) pour une colonne. `contexte` : { fuseau, date1904 }. */
export function convertirCellule(cellule, colonne, { fuseau = 'UTC', date1904 = false } = {}) {
  if (cellule === null || cellule === undefined) return { valeur: null };
  if (cellule.sorte === 'erreur') return { erreur: `la cellule est en erreur (${cellule.valeur})` };
  const { type } = colonne;
  if (cellule.sorte === 'texte') {
    const t = normaliserTexte(cellule.valeur);
    // Caractère nul (U+0000, « _x0000_ » d'un classeur) : aucune base ne le range dans un texte ; refusé sur les deux
    // moteurs, sans citer le texte (docs/execution.md, « Reprise de données »).
    if (t.includes('\u0000')) return { erreur: 'le texte contient le caractère nul (U+0000), qu\'une base de données ne peut pas ranger' };
    if (t === '') return { valeur: null };
    return depuisTexte(t, colonne, fuseau);
  }
  if (cellule.sorte === 'booleen') {
    if (type === 'boolean') return { valeur: cellule.valeur };
    return { erreur: `une valeur vrai ou faux ne convient pas à ${quoi(colonne)}` };
  }
  // Nombre brut d'un classeur.
  const n = cellule.valeur;
  if (TEXTES.has(type)) return { valeur: nombreEnTexte(n) };
  if (type === 'integer') return Number.isSafeInteger(n) ? { valeur: n } : { erreur: 'un nombre entier est attendu' };
  if (type === 'decimal' || type === 'amount') return { valeur: n };
  if (type === 'date') {
    const jour = jourDuNumeroDeSerie(n, date1904);
    return jour === null ? { erreur: 'une date sans heure est attendue (numéro de série entier d\'une date existante)' } : { valeur: jourEnIso(jour) };
  }
  if (type === 'datetime') {
    const entier = Math.floor(n);
    let jour = jourDuNumeroDeSerie(entier, date1904);
    let ms = Math.round((n - entier) * MS_PAR_JOUR);
    if (ms === MS_PAR_JOUR) { ms = 0; jour = jourDuNumeroDeSerie(entier + 1, date1904); }
    if (jour === null) return { erreur: 'une date et une heure sont attendues (numéro de série d\'une date existante)' };
    return { valeur: isoDe(instantLocal(jour * MS_PAR_JOUR + ms, fuseau)) };
  }
  if (type === 'time') {
    if (n < 0 || n >= 1) return { erreur: 'une heure est attendue (fraction de jour, sans date)' };
    const s = Math.round(n * 86400);
    if (s >= 86400) return { erreur: HEURE_FAUSSE };
    return { valeur: `${deux(Math.floor(s / 3600))}:${deux(Math.floor(s / 60) % 60)}:${deux(s % 60)}` };
  }
  if (type === 'boolean') return { erreur: 'vrai ou faux est attendu, pas un nombre' };
  if ((type === 'relation' || type === 'relations') && colonne.key === 'date') {
    // Clé date : le numéro de série d'une date du tableur, comme pour un membre `date`.
    const jour = jourDuNumeroDeSerie(n, date1904);
    if (jour === null) return { erreur: 'une clé date est attendue (numéro de série entier d\'une date existante)' };
    const canonique = cleCanonique('date', jourEnIso(jour));
    return type === 'relation' ? { valeur: canonique } : { valeur: [canonique] };
  }
  // Énumération, état, relation : le nombre écrit en texte.
  return depuisTexte(nombreEnTexte(n), colonne, fuseau);
}

const quoi = (colonne) => ({ text: 'un texte', email: 'un courriel', phone: 'un téléphone', url: 'une adresse' }[colonne.type] ?? 'ce membre');

/** Conversion d'un texte non vide (déjà normalisé). */
function depuisTexte(t, colonne, fuseau) {
  const { type } = colonne;
  if (TEXTES.has(type)) return { valeur: t };
  if (type === 'integer') {
    const n = nombreDuTexte(t, colonne, true);
    return n !== null && Number.isSafeInteger(n) ? { valeur: n } : { erreur: `un nombre entier est attendu, pas « ${t} »` };
  }
  if (type === 'decimal' || type === 'amount') {
    const n = nombreDuTexte(t, colonne);
    const sep = colonne.decimal ?? '.';
    return n !== null ? { valeur: n } : { erreur: `un nombre est attendu (séparateur décimal « ${sep} »${colonne.thousands ? `, milliers « ${colonne.thousands} »` : ''}), pas « ${t} »` };
  }
  if (type === 'date') {
    const format = colonne.dateFormat ?? 'YYYY-MM-DD';
    const d = dateDuTexte(t, format);
    return d ? { valeur: d } : { erreur: `une date au format ${format} est attendue, pas « ${t} »` };
  }
  if (type === 'datetime') {
    const format = colonne.dateFormat ?? 'YYYY-MM-DD';
    const m = /^(\S+) (\S+)$/.exec(t);
    const d = m ? dateDuTexte(m[1], format) : null;
    const h = m ? heureDuTexte(m[2]) : null;
    if (d === null || h === null) return { erreur: `une date et une heure au format « ${format} HH:mm » ou « ${format} HH:mm:ss » sont attendues, pas « ${t} »` };
    return { valeur: isoDe(instantLocal(Date.parse(`${d}T00:00:00Z`) + h, fuseau)) };
  }
  if (type === 'time') {
    const h = heureDuTexte(t);
    if (h === null) return { erreur: `${HEURE_FAUSSE}, pas « ${t} »` };
    const s = h / 1000;
    return { valeur: `${deux(Math.floor(s / 3600))}:${deux(Math.floor(s / 60) % 60)}:${deux(s % 60)}` };
  }
  if (type === 'boolean') {
    const vrais = (colonne.true ?? ['true']).map(normaliserTexte);
    const faux = (colonne.false ?? ['false']).map(normaliserTexte);
    if (vrais.includes(t)) return { valeur: true };
    if (faux.includes(t)) return { valeur: false };
    return { erreur: `« ${t} » n'est ni ${vrais.map((x) => `« ${x} »`).join(' ou ')} (vrai) ni ${faux.map((x) => `« ${x} »`).join(' ou ')} (faux)` };
  }
  if (type === 'enum' || type === 'state') {
    // Table déclarée : elle seule fait foi. Sans table : le code, ou le libellé exact d'une valeur.
    if (colonne.values) {
      const trouve = Object.entries(colonne.values).find(([source]) => normaliserTexte(source) === t);
      return trouve ? { valeur: trouve[1] } : { erreur: `« ${t} » n'est pas dans la table des valeurs de la colonne` };
    }
    const valeurs = colonne.enum ?? [];
    const parCode = valeurs.find((v) => v.code === t);
    if (parCode) return { valeur: parCode.code };
    const parLibelle = valeurs.filter((v) => typeof v.label === 'string' && normaliserTexte(v.label) === t);
    if (parLibelle.length === 1) return { valeur: parLibelle[0].code };
    return { erreur: parLibelle.length > 1 ? `le libellé « ${t} » désigne plusieurs valeurs : écrivez le code` : `« ${t} » n'est ni un code ni le libellé d'une valeur admise` };
  }
  if (type === 'relation') return cle(t, colonne);
  if (type === 'relations') {
    const morceaux = colonne.split ? t.split(colonne.split).map(normaliserTexte).filter((x) => x !== '') : [t];
    const cles = [];
    for (const m of morceaux) {
      const c = cle(m, colonne);
      if (c.erreur) return c;
      if (!cles.includes(c.valeur)) cles.push(c.valeur);
    }
    return { valeur: cles.length ? cles : null };
  }
  throw new TypeError(`type de colonne inconnu : ${type}`);
}

/** Clé métier canonique d'une cible (src/cles.js) lue d'un texte, selon le type de la clé. */
function cle(t, colonne) {
  const typeCle = colonne.key ?? 'text';
  let valeur = t;
  if (typeCle === 'integer') {
    const n = nombreDuTexte(t, colonne, true);
    valeur = n !== null && Number.isSafeInteger(n) ? n : null;
  } else if (typeCle === 'date') valeur = dateDuTexte(t, colonne.dateFormat ?? 'YYYY-MM-DD');
  const canonique = valeur === null ? null : cleCanonique(typeCle, valeur);
  if (canonique !== null) return { valeur: canonique };
  const nature = typeCle === 'integer' ? 'une clé entière' : `une clé date au format ${colonne.dateFormat ?? 'YYYY-MM-DD'}`;
  return { erreur: `« ${t} » n'est pas ${nature}` };
}

/**
 * Problèmes des formats déclarés d'une colonne (liste fermée) : format de date, séparateurs. `separateurCsv` : le
 * séparateur du fichier, qu'un séparateur de nombre ne peut pas être. Rend une liste de messages.
 */
export function problemesDeFormats(colonne, separateurCsv = null) {
  const p = [];
  if (!TYPES_CONVERTIBLES.includes(colonne.type)) p.push(`type de colonne inconnu : ${colonne.type}`);
  if (colonne.dateFormat !== undefined && !FORMATS_DE_DATE.includes(colonne.dateFormat)) p.push(`format de date « ${colonne.dateFormat} » hors de la liste (${FORMATS_DE_DATE.join(', ')})`);
  if (colonne.decimal !== undefined && !SEPARATEURS_DECIMAUX.includes(colonne.decimal)) p.push(`séparateur décimal « ${colonne.decimal} » non admis`);
  if (colonne.thousands !== undefined && !SEPARATEURS_DE_MILLIERS.includes(colonne.thousands)) p.push(`séparateur de milliers « ${colonne.thousands} » non admis`);
  if (colonne.thousands !== undefined && colonne.thousands === (colonne.decimal ?? '.')) p.push('le séparateur de milliers est aussi le séparateur décimal');
  if (separateurCsv && [colonne.decimal, colonne.thousands].includes(separateurCsv)) p.push(`un séparateur de nombre est aussi le séparateur du fichier (« ${separateurCsv} »)`);
  const vrais = colonne.true ?? [];
  if ((colonne.false ?? []).some((x) => vrais.includes(x))) p.push('un même texte vaut vrai et faux');
  if (colonne.split !== undefined && (typeof colonne.split !== 'string' || colonne.split === '')) p.push('séparateur des clés vide');
  return p;
}
