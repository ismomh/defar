// Référence séquentielle (docs/conception-documents.md, section 5 ; décisions 4, 5 et 14) : format fermé d'un
// attribut à propriété sequence, rendu d'un numéro, période d'une attribution et relecture d'un numéro existant.
//
// Fichier pur (aucun état) : lu par le validateur, le moteur de référence, l'outillage et les vecteurs de
// conformité (tests/vecteurs/numerotation.json), que toute cible rejoue.
//
// Format : du texte littéral, {year} (quatre chiffres), {month} (deux chiffres), {n} ou {n:k} (compteur complété par
// des zéros jusqu'à k chiffres, sans troncature au-delà), {n} une fois exactement. Période : annuelle avec {year}
// (« 2027 »), mensuelle avec {year} et {month} (« 2027-03 »), unique sans l'un ni l'autre (chaîne vide).
//
// Un format est réversible : l'année et le mois ont une largeur fixe et le compteur est le seul segment de largeur
// variable, si bien qu'un numéro rendu se relit en sa période et son rang. Une valeur « suit le format » quand elle
// se relit et que son rendu à partir de la période et du rang relus redonne exactement la valeur (pas de zéro de
// trop, rang au moins 1, mois de 01 à 12) ; une autre valeur n'avance aucun compteur.

import { dateDansFuseau } from './operateurs.js';

const JETON = /\{(year|month|n)(?::([0-9]+))?\}/g;

/** Largeur maximale du remplissage ({n:k}, k de 1 à 12) : le compteur tient dans un entier de 64 bits. */
export const LARGEUR_MAXIMALE = 12;

/**
 * Plus grand rang relu ou rendu : 2^53 - 1 (Number.MAX_SAFE_INTEGER), la borne commune des deux moteurs. Un numéro
 * dont le rang la dépasse ne suit pas le format : il n'avance aucun compteur (tests/vecteurs/numerotation.json).
 */
export const RANG_MAXIMAL = Number.MAX_SAFE_INTEGER;

/**
 * Analyse d'un format : { segments, periode, probleme }. segments : [{ texte } | { jeton: 'year'|'month'|'n', largeur }] ;
 * periode : 'annuelle', 'mensuelle' ou 'unique' ; probleme : message en français si le format est invalide (alors
 * segments et periode sont null).
 */
export function analyserFormat(format) {
  if (typeof format !== 'string' || format === '') return { segments: null, periode: null, probleme: 'le format est un texte non vide' };
  const segments = [];
  let reste = 0;
  const compte = { year: 0, month: 0, n: 0 };
  for (const correspondance of format.matchAll(JETON)) {
    if (correspondance.index > reste) segments.push({ texte: format.slice(reste, correspondance.index) });
    const [, jeton, largeur] = correspondance;
    if (largeur !== undefined && jeton !== 'n') return { segments: null, periode: null, probleme: `{${jeton}} ne prend pas de largeur` };
    // Une largeur s'écrit sans zéro de tête ({n:05} est refusé, comme par le motif du schéma) : les deux moteurs lisent
    // un modèle résolu qui ne repasse pas par le schéma du domaine.
    const k = largeur === undefined ? 1 : /^[1-9][0-9]*$/.test(largeur) ? Number(largeur) : 0;
    if (jeton === 'n' && (!Number.isInteger(k) || k < 1 || k > LARGEUR_MAXIMALE)) {
      return { segments: null, periode: null, probleme: `la largeur du compteur ({n:${largeur}}) va de 1 à ${LARGEUR_MAXIMALE}` };
    }
    compte[jeton] += 1;
    segments.push({ jeton, largeur: jeton === 'n' ? k : jeton === 'year' ? 4 : 2 });
    reste = correspondance.index + correspondance[0].length;
  }
  if (reste < format.length) segments.push({ texte: format.slice(reste) });
  const litteral = segments.filter((s) => s.texte !== undefined).map((s) => s.texte).join('');
  if (/[{}]/.test(litteral)) return { segments: null, periode: null, probleme: 'seuls {year}, {month}, {n} et {n:k} s\'écrivent entre accolades' };
  if (compte.n !== 1) return { segments: null, periode: null, probleme: compte.n ? 'le compteur {n} figure plusieurs fois' : 'le compteur {n} (ou {n:k}) manque' };
  if (compte.year > 1 || compte.month > 1) return { segments: null, periode: null, probleme: `{${compte.year > 1 ? 'year' : 'month'}} figure plusieurs fois` };
  if (compte.month && !compte.year) return { segments: null, periode: null, probleme: '{month} demande {year} : sans l\'année, un mois ne désigne pas une période' };
  return { segments, periode: compte.month ? 'mensuelle' : compte.year ? 'annuelle' : 'unique', probleme: null };
}

/** Période d'une attribution faite à l'instant ms dans le fuseau : « 2027 », « 2027-03 » ou « » (période unique). */
export function periodeDe(format, ms, fuseau = 'UTC') {
  const { periode, probleme } = analyserFormat(format);
  if (probleme) throw new Error(`format de référence séquentielle invalide (${format}) : ${probleme}`);
  return periodeDeLaDate(periode, dateDansFuseau(ms, fuseau));
}

/** Période d'une date civile « AAAA-MM-JJ » selon la sorte de période. */
export function periodeDeLaDate(periode, date) {
  if (periode === 'unique') return '';
  return periode === 'mensuelle' ? date.slice(0, 7) : date.slice(0, 4);
}

/** Numéro rendu pour une période (« 2027 », « 2027-03 », « ») et un rang n ≥ 1. */
export function rendreNumero(format, periode, n) {
  const { segments, probleme } = analyserFormat(format);
  if (probleme) throw new Error(`format de référence séquentielle invalide (${format}) : ${probleme}`);
  if (!Number.isSafeInteger(n) || n < 1) throw new Error(`rang de référence séquentielle invalide : ${n}`);
  const [annee = '', mois = ''] = periode.split('-');
  return segments.map((s) => {
    if (s.texte !== undefined) return s.texte;
    if (s.jeton === 'year') return annee;
    if (s.jeton === 'month') return mois;
    return String(n).padStart(s.largeur, '0');
  }).join('');
}

const echapper = (texte) => texte.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Relecture d'un numéro : { periode, n } s'il suit exactement le format (son rendu le redonne), sinon null. Les
 * chiffres sont ceux de l'ASCII (0 à 9).
 */
export function relireNumero(format, valeur) {
  if (typeof valeur !== 'string') return null;
  const { segments, probleme } = analyserFormat(format);
  if (probleme) return null;
  const motif = segments.map((s) => {
    if (s.texte !== undefined) return echapper(s.texte);
    if (s.jeton === 'year') return '([0-9]{4})';
    if (s.jeton === 'month') return '([0-9]{2})';
    return '([0-9]+)';
  }).join('');
  const lu = new RegExp(`^${motif}$`).exec(valeur);
  if (!lu) return null;
  let i = 1;
  let annee = null;
  let mois = null;
  let n = null;
  for (const s of segments) {
    if (s.texte !== undefined) continue;
    const morceau = lu[i++];
    if (s.jeton === 'year') annee = morceau;
    else if (s.jeton === 'month') mois = morceau;
    else n = Number(morceau);
  }
  if (!Number.isSafeInteger(n) || n < 1) return null;
  if (mois !== null && (Number(mois) < 1 || Number(mois) > 12)) return null;
  const periode = annee === null ? '' : mois === null ? annee : `${annee}-${mois}`;
  return rendreNumero(format, periode, n) === valeur ? { periode, n } : null;
}

/** Clé d'un compteur : « module:Entité.attribut|période » (docs/conception-documents.md, section 5). */
export function cleDeCompteur(entite, attribut, periode) {
  return `${entite}.${attribut}|${periode}`;
}
