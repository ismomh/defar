// Conversions d'une cellule lue vers la valeur d'un membre (docs/conception-reprise.md, section 6). Règles fermées,
// formats déclarés, jamais devinés ; identiques dans les deux moteurs, fixées par tests/vecteurs/import.json.
//
// convertir(cellule, membre, options, contexte) rend { valeur } ou { erreur: { code: 'conversion', message } }.
//   cellule  : valeur lue (src/tableur/commun.js) ;
//   membre   : { type } ; pour une énumération ou un membre d'état, { type: 'enum', valeurs: [{ code, label }] } ;
//              pour une relation, { type: 'relation', plusieurs, cle: 'text' | 'integer' | 'date' } (type de la clé
//              métier de la cible ; la valeur rendue est la clé en forme canonique, src/cles.js) ;
//   options  : celles de la colonne : dateFormat, decimal, thousands, true, false, values, split ;
//   contexte : { fuseau (locale.timezone de l'application), date1904 (système de dates du classeur) }.
// Une cellule vide vaut null pour tous les types. Confidentialité (décisions 11 et 17) : un message de refus ne
// reprend jamais la valeur de la cellule ; il dit ce qui était attendu. Une formule sans valeur en cache refuse la
// ligne avec son propre code, formule-sans-valeur (décision 2).
import { cleCanonique, estDateDuCalendrier } from '../cles.js';
import { lireInstant } from '../operateurs.js';
import { isoDe } from '../execution/commun.js';
import { nombreEnTexte } from './commun.js';

export const FORMATS_DE_DATE = ['YYYY-MM-DD', 'DD/MM/YYYY', 'DD-MM-YYYY', 'DD.MM.YYYY', 'MM/DD/YYYY'];
export const SEPARATEURS_DE_MILLIERS = ['', ' ', ' ', '.', ','];
export const SEPARATEURS_DECIMAUX = ['.', ','];
const TEXTES = new Set(['text', 'email', 'phone', 'url']);

const LIBELLES_CLE = { text: 'texte', integer: 'entière', date: 'date (AAAA-MM-JJ)' };
const refus = (message) => ({ erreur: { code: 'conversion', message } });
const ok = (valeur) => ({ valeur });
const deuxChiffres = (n) => String(n).padStart(2, '0');

/** Date AAAA-MM-JJ d'un texte selon un format déclaré, ou null. */
export function dateSelonFormat(texte, format = 'YYYY-MM-DD') {
  let m;
  let a; let mo; let j;
  if (format === 'YYYY-MM-DD') { m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texte); if (m) [, a, mo, j] = m; }
  else if (format === 'MM/DD/YYYY') { m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texte); if (m) [, mo, j, a] = m; }
  else {
    const sep = { 'DD/MM/YYYY': '/', 'DD-MM-YYYY': '-', 'DD.MM.YYYY': '.' }[format];
    if (!sep) return null;
    const s = sep === '.' ? '\\.' : sep === '/' ? '\\/' : sep;
    m = new RegExp(`^(\\d{2})${s}(\\d{2})${s}(\\d{4})$`).exec(texte);
    if (m) [, j, mo, a] = m;
  }
  if (!m) return null;
  const iso = `${a}-${mo}-${j}`;
  return estDateDuCalendrier(iso) ? iso : null;
}

/** Heure HH:mm:ss d'un texte « HH:mm » ou « HH:mm:ss » (00 à 23, 00 à 59), ou null. */
export function heureDeTexte(texte) {
  const m = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(texte);
  if (!m) return null;
  const [h, mi, s] = [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)];
  if (h > 23 || mi > 59 || s > 59) return null;
  return `${m[1]}:${m[2]}:${m[3] ?? '00'}`;
}

const JOUR_MS = 86400000;
const UNIX_1899_12_30 = Date.UTC(1899, 11, 30);
const UNIX_1899_12_31 = Date.UTC(1899, 11, 31);
const UNIX_1904_01_01 = Date.UTC(1904, 0, 1);

/** Date AAAA-MM-JJ d'un numéro de jour entier d'un classeur (systèmes 1900 et 1904), ou null. Dans le système 1900,
 * 1 est le 1er janvier 1900 et 60 le 29 février 1900, qui n'existe pas (refusé) ; 0 et les négatifs sont refusés. */
export function dateDeNumeroDeSerie(jour, date1904 = false) {
  if (!Number.isSafeInteger(jour)) return null;
  let ms;
  if (date1904) { if (jour < 0) return null; ms = UNIX_1904_01_01 + jour * JOUR_MS; }
  else {
    if (jour < 1 || jour === 60) return null;
    ms = (jour < 60 ? UNIX_1899_12_31 : UNIX_1899_12_30) + jour * JOUR_MS;
  }
  const d = new Date(ms);
  if (d.getUTCFullYear() > 9999) return null;
  return d.toISOString().slice(0, 10);
}

/** Secondes d'un nombre de jours, arrondies à la seconde la plus proche (la moitié vers le haut). */
const secondesDe = (jours) => Math.floor(jours * 86400 + 0.5);

/** Texte d'une cellule pour un type textuel : texte tel quel, nombre écrit sans exposant ; sinon null. */
function texteDe(cellule) {
  if (typeof cellule === 'string') return cellule;
  if (typeof cellule === 'number') return nombreEnTexte(cellule);
  return null;
}

/** Nombre d'un texte selon les séparateurs déclarés ; entier si `entier`. null si le texte n'est pas un nombre. */
export function nombreDeTexte(texte, { decimal = '.', thousands = '', entier = false } = {}) {
  let t = texte;
  let signe = '';
  if (t[0] === '-' || t[0] === '+') { signe = t[0] === '-' ? '-' : ''; t = t.slice(1); }
  let partieEntiere = t;
  let fraction = null;
  if (!entier) {
    const k = t.indexOf(decimal);
    if (k >= 0) { partieEntiere = t.slice(0, k); fraction = t.slice(k + 1); }
  }
  if (thousands && partieEntiere.includes(thousands)) {
    const groupes = partieEntiere.split(thousands);
    if (!/^\d{1,3}$/.test(groupes[0]) || !groupes.slice(1).every((g) => /^\d{3}$/.test(g))) return null;
    partieEntiere = groupes.join('');
  }
  if (!/^\d+$/.test(partieEntiere)) return null;
  if (fraction !== null && !/^\d+$/.test(fraction)) return null;
  const n = Number(`${signe}${partieEntiere}${fraction !== null ? `.${fraction}` : ''}`);
  if (!Number.isFinite(n)) return null;
  if (entier && !Number.isSafeInteger(n)) return null;
  return Object.is(n, -0) ? 0 : n;
}

function convertirDate(cellule, options, contexte) {
  if (typeof cellule === 'number') {
    const d = dateDeNumeroDeSerie(cellule, contexte.date1904);
    return d ? ok(d) : refus(Number.isInteger(cellule) ? 'numéro de date hors du calendrier' : 'une date sans heure est attendue (le classeur donne aussi une heure)');
  }
  if (typeof cellule !== 'string') return refus('une date est attendue');
  const format = options.dateFormat ?? 'YYYY-MM-DD';
  const d = dateSelonFormat(cellule, format);
  return d ? ok(d) : refus(`une date au format ${format} est attendue`);
}

function convertirInstant(cellule, options, contexte) {
  const fuseau = contexte.fuseau ?? 'UTC';
  let local;
  if (typeof cellule === 'number') {
    const total = secondesDe(cellule);
    const jours = Math.floor(total / 86400);
    const reste = total - jours * 86400;
    const d = dateDeNumeroDeSerie(jours, contexte.date1904);
    if (!d) return refus('numéro de date hors du calendrier');
    local = `${d}T${deuxChiffres(Math.floor(reste / 3600))}:${deuxChiffres(Math.floor((reste % 3600) / 60))}:${deuxChiffres(reste % 60)}`;
  } else if (typeof cellule === 'string') {
    const format = options.dateFormat ?? 'YYYY-MM-DD';
    const k = cellule.lastIndexOf(' ');
    const d = k > 0 ? dateSelonFormat(cellule.slice(0, k), format) : null;
    const h = k > 0 ? heureDeTexte(cellule.slice(k + 1)) : null;
    if (!d || !h) return refus(`une date et une heure au format ${format} HH:mm ou ${format} HH:mm:ss sont attendues`);
    local = `${d}T${h}`;
  } else return refus('une date et une heure sont attendues');
  const ms = lireInstant(local, fuseau);
  return ms === null ? refus('date et heure invalides') : ok(isoDe(ms));
}

function convertirHeure(cellule) {
  if (typeof cellule === 'number') {
    if (cellule < 0 || cellule >= 1) return refus('une heure est attendue (fraction de jour entre 0 et 1)');
    const s = secondesDe(cellule);
    if (s >= 86400) return refus('une heure est attendue (fraction de jour entre 0 et 1)');
    return ok(`${deuxChiffres(Math.floor(s / 3600))}:${deuxChiffres(Math.floor((s % 3600) / 60))}:${deuxChiffres(s % 60)}`);
  }
  if (typeof cellule !== 'string') return refus('une heure est attendue');
  const h = heureDeTexte(cellule);
  return h ? ok(h) : refus('une heure HH:mm ou HH:mm:ss est attendue');
}

function convertirEnumeration(cellule, membre, options) {
  const texte = texteDe(cellule);
  if (texte === null) return refus('une valeur de la liste est attendue');
  const valeurs = membre.valeurs ?? [];
  if (options.values && Object.hasOwn(options.values, texte)) return ok(options.values[texte]);
  if (valeurs.some((v) => v.code === texte)) return ok(texte);
  const parLibelle = valeurs.filter((v) => v.label === texte);
  if (parLibelle.length === 1) return ok(parLibelle[0].code);
  return refus('valeur inconnue de la liste (ni dans la table des valeurs, ni un code, ni un libellé)');
}

function cleDe(cellule, type, contexte) {
  if (type === 'date') {
    const d = convertirDate(cellule, {}, contexte);
    return d.erreur ? null : d.valeur;
  }
  if (type === 'integer') {
    if (typeof cellule === 'number') return cleCanonique('integer', cellule);
    return typeof cellule === 'string' ? cleCanonique('integer', nombreDeTexte(cellule, { entier: true })) : null;
  }
  const t = texteDe(cellule);
  return t === null ? null : cleCanonique('text', t);
}

function convertirRelation(cellule, membre, options, contexte) {
  const type = membre.cle ?? 'text';
  if (!membre.plusieurs) {
    const cle = cleDe(cellule, type, contexte);
    return cle === null ? refus(`une clé ${LIBELLES_CLE[type] ?? 'valide'} est attendue`) : ok(cle);
  }
  const texte = texteDe(cellule);
  if (texte === null) return refus('une liste de clés est attendue');
  const separateur = options.split ?? ',';
  const parties = texte.split(separateur).map((p) => p.normalize('NFC').trim());
  if (parties.some((p) => p === '')) return refus('la liste contient une clé vide');
  const cles = [];
  for (const p of parties) {
    const cle = cleDe(p, type, contexte);
    if (cle === null) return refus(`la liste contient une clé qui n'est pas ${LIBELLES_CLE[type] ? `une clé ${LIBELLES_CLE[type]}` : 'une clé valide'}`);
    if (!cles.includes(cle)) cles.push(cle);
  }
  return ok(cles);
}

/** Conversion d'une cellule lue vers la valeur d'un membre (voir l'en-tête du fichier). */
export function convertir(cellule, membre, options = {}, contexte = {}) {
  if (cellule === null || cellule === undefined) return ok(null);
  if (typeof cellule === 'object' && !Array.isArray(cellule) && 'formule' in cellule) {
    return { erreur: { code: 'formule-sans-valeur', message: 'la cellule porte une formule sans valeur en cache : ouvrez et enregistrez le classeur dans son tableur, defar ne recalcule jamais une formule' } };
  }
  if (typeof cellule === 'object' && !Array.isArray(cellule) && 'erreur' in cellule) return refus(`la cellule contient une erreur (${cellule.erreur})`);
  const type = membre.type;
  if (TEXTES.has(type)) {
    const t = texteDe(cellule);
    return t === null ? refus('un texte est attendu') : ok(t);
  }
  if (type === 'integer') {
    if (typeof cellule === 'number') return Number.isSafeInteger(cellule) ? ok(cellule) : refus('un nombre entier est attendu (au plus 2^53 - 1)');
    if (typeof cellule !== 'string') return refus('un nombre entier est attendu');
    const n = nombreDeTexte(cellule, { thousands: options.thousands ?? '', entier: true });
    return n === null ? refus('un nombre entier est attendu (chiffres, signe, séparateur de milliers déclaré)') : ok(n);
  }
  if (type === 'decimal' || type === 'amount') {
    if (typeof cellule === 'number') return ok(cellule);
    if (typeof cellule !== 'string') return refus('un nombre est attendu');
    const n = nombreDeTexte(cellule, { decimal: options.decimal ?? '.', thousands: options.thousands ?? '' });
    return n === null ? refus('un nombre est attendu (séparateurs décimal et de milliers déclarés, sans exposant)') : ok(n);
  }
  if (type === 'date') return convertirDate(cellule, options, contexte);
  if (type === 'datetime') return convertirInstant(cellule, options, contexte);
  if (type === 'time') return convertirHeure(cellule);
  if (type === 'boolean') {
    if (typeof cellule === 'boolean') return ok(cellule);
    if (typeof cellule !== 'string') return refus('vrai ou faux est attendu');
    const vrais = options.true ?? ['true'];
    const faux = options.false ?? ['false'];
    if (vrais.includes(cellule)) return ok(true);
    if (faux.includes(cellule)) return ok(false);
    return refus(`vrai ou faux est attendu (${[...vrais, ...faux].map((x) => `« ${x} »`).join(', ')})`);
  }
  if (type === 'enum') return convertirEnumeration(cellule, membre, options);
  if (type === 'relation') return convertirRelation(cellule, membre, options, contexte);
  return refus(`type de membre non repris : ${type}`);
}
