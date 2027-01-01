// Composeur de règles (docs/conception-regles-avancees.md) : une expression du modèle en blocs que l'analyste touche,
// et retour. Module pur : le client dessine les blocs, le serveur les essaie, et tous deux désignent un
// bloc par le même chemin (« /lignes/0/a »).
//
// L'aller-retour est exact : ce que l'arbre ne sait pas dire est gardé tel quel (« brut »), montré en lecture, et rien de
// ce qu'il porte n'est perdu (tests/composeur-regle.test.js, sur toutes les expressions des exemples).
//
// Deux familles de blocs. Une valeur porte `v` : champ, constante, liste, date du jour, réglage, calcul, écart, selon,
// résumé de lignes, autres fiches, règle… Une condition porte `c` : groupe, comparaison, parmi, vide, lignes, sans doublon,
// règle, rôle… Dans le filtre d'« autres », un champ est lu sur la fiche mesurée, et « ici » sur la fiche jugée. Un bloc
// { v: 'trou' } reste à choisir : la ligne qui le porte ne compte pas encore.

import { COMMUNS, COMPARAISONS, familleDe } from '../comparaisons-dites.js';

export { FAMILLES, familleDe } from '../comparaisons-dites.js';
export const estObjet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const seule = (x) => (estObjet(x) && Object.keys(x).length === 1 ? Object.keys(x)[0] : null);
const tab = (x) => (Array.isArray(x) ? x : [x]);
const json = JSON.stringify;
/** { "!": x } et { "!": [x] } sont la même expression, sauf où l'argument est un nom. */
const canon = (x) => {
  if (Array.isArray(x)) return x.map(canon);
  if (!estObjet(x)) return x;
  return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, Object.keys(x).length === 1 && Array.isArray(y) && y.length === 1 ? canon(y[0]) : canon(y)]));
};
export const memeExpression = (a, b) => json(canon(a)) === json(canon(b));

const COMPARE = new Set(['==', '!=', '<', '<=', '>', '>=']);
const CALCULS = new Set(['+', '-', '*', '/', '%', 'min', 'max']);
/** Ce qui se dit « est vide » ou « est renseigné » : une valeur, jamais une condition. */
const LISIBLES = new Set(['var', 'reduce', 'map', 'filter', 'setting', 'currentUser', 'daysBetween', 'hoursBetween', 'workingDays', 'measure', 'self', 'startOf', 'endOf', 'datePart', 'normalize']);
const ECARTS = new Set(['daysBetween', 'hoursBetween', 'workingDays']);
const DATES = new Set(['startOf', 'endOf', 'datePart']);
const MESURE = /^(?:(count)|(sum|min|max|list):(.+))$/;
const ACC = { var: 'accumulator' };
const CUR = { var: 'current' };
const extreme = (s) => ({ if: [{ or: [{ '!': [ACC] }, { [s]: [CUR, ACC] }] }, CUR, ACC] });
const echec = () => { throw new Error('forme'); };

/** Condition neutre d'une règle qu'on n'a pas encore composée : toujours vraie, et valide dans le modèle. */
export const A_COMPOSER = { '==': [1, 1] };
/** Calcul neutre, de même. */
export const CALCUL_A_COMPOSER = { '+': [0] };
export const TROU = Object.freeze({ v: 'trou' });
export const vierge = (genre) => (genre === 'valeur' ? { v: 'trou' } : { c: 'groupe', mode: 'toutes', lignes: [] });

// ---- Lecture ------------------------------------------------------------------------------------------------------

/** Lit un bloc ; ce qui ne se réécrirait pas à l'identique est gardé brut. */
const sur = (lire, ecrire, cle) => (x) => {
  try { const n = lire(x); if (memeExpression(ecrire(n), x)) return n; } catch { /* une forme que les blocs ne disent pas */ }
  return { [cle]: 'brut', expr: x };
};
const appel = (x) => {
  const [ref, avec, ...reste] = tab(x.rule);
  if (typeof ref !== 'string' || reste.length || (avec !== undefined && !estObjet(avec))) echec();
  return { ref, avec: avec ? Object.fromEntries(Object.entries(avec).map(([k, y]) => [k, valeur(y)])) : null };
};
function lireValeur(x) {
  if (x === null || typeof x !== 'object') return { v: 'constante', valeur: x };
  if (Array.isArray(x)) return { v: 'liste', valeurs: x.map(valeur) };
  if (json(x) === json(CALCUL_A_COMPOSER)) return { v: 'trou' };
  const op = seule(x) ?? echec();
  const a = tab(x[op]);
  if (op === 'var') return a.length === 1 && typeof a[0] === 'string' && a[0] ? { v: 'champ', chemin: a[0] } : echec();
  if (op === 'today' || op === 'now' || op === 'currentUser') return { v: op };
  if (op === 'setting') return { v: 'reglage', nom: a[0] };
  if (ECARTS.has(op)) return { v: 'ecart', op, de: valeur(a[0]), a: valeur(a[1]), ...(a.length > 2 ? { feries: valeur(a[2]) } : {}) };
  if (DATES.has(op)) return typeof a[0] === 'string' ? { v: 'date', op, unite: a[0], de: valeur(a[1]) } : echec();
  if (op === 'normalize') return { v: 'normalise', de: valeur(a[0]) };
  if (op === 'self') return typeof a[0] === 'string' ? { v: 'ici', chemin: a[0] } : echec();
  if (op === 'measure') { const m = MESURE.exec(a[0]) ?? echec(); return { v: 'autres', mode: m[1] ?? m[2], champ: m[3] ?? null, objet: a[1], filtre: a.length > 2 ? condition(a[2]) : null }; }
  if (op === 'cat') return { v: 'texte', morceaux: a.map(valeur) };
  if (op === 'if' && a.length >= 2) {
    const cas = [];
    for (let i = 0; i + 1 < a.length; i += 2) cas.push({ si: condition(a[i]), alors: valeur(a[i + 1]) });
    return { v: 'selon', cas, sinon: a.length % 2 ? valeur(a.at(-1)) : null };
  }
  if (op === 'reduce') return resume(a);
  if (CALCULS.has(op)) return { v: 'calcul', op, termes: a.map(valeur) };
  if (op === 'rule') return { v: 'regle', ...appel(x) };
  if (op === 'map') return { v: 'colonne', liste: valeur(a[0]), de: valeur(a[1]) };
  const c = condition(x);
  return c.c === 'brut' ? echec() : { v: 'condition', de: c };
}
/** reduce → nombre, somme, plus petite ou plus grande valeur de lignes, retenues ou non par une condition. */
function resume([liste, corps, initial]) {
  let l = liste;
  let champ = null;
  let mode = null;
  if (seule(l) === 'map') { const m = l.map; if (seule(m[1]) !== 'var') echec(); champ = m[1].var; l = m[0]; }
  if (!champ && json(corps) === json({ '+': [ACC, 1] }) && initial === 0) mode = 'nombre';
  else if (champ && json(corps) === json({ '+': [ACC, CUR] }) && initial === 0) mode = 'somme';
  else if (champ && json(corps) === json(extreme('<')) && initial === null) mode = 'min';
  else if (champ && json(corps) === json(extreme('>')) && initial === null) mode = 'max';
  else if (!champ && seule(corps) === '+' && corps['+'].length === 2 && json(corps['+'][0]) === json(ACC) && seule(corps['+'][1]) === 'var' && String(corps['+'][1].var).startsWith('current.') && initial === 0) { champ = corps['+'][1].var.slice(8); mode = 'cumul'; } else echec();
  let ou = null;
  if (seule(l) === 'filter') { ou = condition(l.filter[1]); l = l.filter[0]; }
  if (seule(l) !== 'var') echec();
  return { v: 'resume', mode, champ, relation: l.var, ou };
}

function lireCondition(x) {
  if (x === true || x === false) return { c: 'fixe', valeur: x };
  if (json(x) === json(A_COMPOSER)) return vierge('condition');
  const op = seule(x) ?? echec();
  const a = tab(x[op]);
  if (op === 'or' && a.length > 1) {
    // « A est vide, ou B est vide, ou … » se dit « quand A et B sont renseignés, … ».
    const vides = a.slice(0, -1);
    const estVide = (y) => seule(y) === '!' && LISIBLES.has(seule(tab(y['!'])[0]));
    if (vides.every(estVide) && !estVide(a.at(-1))) return { c: 'quand', renseignes: vides.map((y) => valeur(tab(y['!'])[0])), alors: condition(a.at(-1)) };
  }
  if (op === 'and' || op === 'or') return { c: 'groupe', mode: op === 'and' ? 'toutes' : 'une', lignes: a.map(condition), ...(a.length === 1 ? { seul: true } : {}) };
  if (COMPARE.has(op)) return a.length === 3 ? { c: 'entre', op, a: valeur(a[1]), min: valeur(a[0]), max: valeur(a[2]) } : { c: 'compare', op, a: valeur(a[0]), b: valeur(a[1]) };
  if (op === 'in') return { c: 'parmi', a: valeur(a[0]), b: valeur(a[1]) };
  if (op === 'var' || op === 'if') return { c: 'oui', a: valeur(x) };
  if (op === '!!') return LISIBLES.has(seule(a[0])) ? { c: 'renseigne', a: valeur(a[0]) } : { c: 'vrai', de: condition(a[0]) };
  if (op === '!') {
    if (LISIBLES.has(seule(a[0]))) return { c: 'vide', a: valeur(a[0]) };
    const d = condition(a[0]);
    return d.c === 'groupe' && d.mode === 'une' ? { ...d, mode: 'aucune' } : { c: 'non', de: d };
  }
  if (op === 'some' || op === 'all' || op === 'none') return seule(a[0]) === 'var' ? { c: 'lignes', mode: op, relation: a[0].var, ou: condition(a[1]) } : echec();
  if (op === 'unique') return { c: 'sansDoublon', de: valeur(a[0]) };
  if (op === 'rule') return { c: 'regle', ...appel(x) };
  if (op === 'hasRole') return { c: 'role', role: a[0] };
  return echec();
}
export function valeur(x) { return sur(lireValeur, ecrireValeur, 'v')(x); }
export function condition(x) { return sur(lireCondition, ecrireCondition, 'c')(x); }
/** Arbre d'une expression ; `genre` : 'condition' (vrai ou faux) ou 'valeur'. Une condition se compose toujours en lignes. */
export function arbreDe(expr, genre) {
  if (genre === 'valeur') return valeur(expr);
  const n = condition(expr);
  return n.c === 'groupe' || n.c === 'brut' ? n : { c: 'groupe', mode: 'toutes', lignes: [n] };
}

// ---- Écriture -----------------------------------------------------------------------------------------------------

const ecrireAppel = (n) => ({ rule: n.avec && Object.keys(n.avec).length ? [n.ref, Object.fromEntries(Object.entries(n.avec).map(([k, y]) => [k, ecrireValeur(y)]))] : n.ref });
export function ecrireValeur(n) {
  switch (n?.v) {
    case 'brut': return n.expr;
    case 'constante': return n.valeur;
    case 'liste': return n.valeurs.map(ecrireValeur);
    case 'champ': return { var: n.chemin };
    case 'today': case 'now': case 'currentUser': return { [n.v]: [] };
    case 'reglage': return { setting: n.nom };
    case 'ecart': return { [n.op]: [ecrireValeur(n.de), ecrireValeur(n.a), ...(n.feries ? [ecrireValeur(n.feries)] : [])] };
    case 'date': return { [n.op]: [n.unite, ecrireValeur(n.de)] };
    case 'normalise': return { normalize: [ecrireValeur(n.de)] };
    case 'ici': return { self: n.chemin };
    case 'autres': return { measure: [n.champ ? `${n.mode}:${n.champ}` : n.mode, n.objet, ...(n.filtre ? [ecrireCondition(n.filtre)] : [])] };
    case 'texte': return { cat: n.morceaux.map(ecrireValeur) };
    case 'selon': return { if: [...n.cas.flatMap((c) => [ecrireCondition(c.si), ecrireValeur(c.alors)]), ...(n.sinon ? [ecrireValeur(n.sinon)] : [])] };
    case 'colonne': return { map: [ecrireValeur(n.liste), ecrireValeur(n.de)] };
    case 'calcul': return { [n.op]: n.termes.map(ecrireValeur) };
    case 'regle': return ecrireAppel(n);
    case 'condition': return ecrireCondition(n.de);
    case 'trou': return CALCUL_A_COMPOSER;
    case 'resume': {
      const l = n.ou ? { filter: [{ var: n.relation }, ecrireCondition(n.ou)] } : { var: n.relation };
      const m = { map: [l, { var: n.champ }] };
      if (n.mode === 'nombre') return { reduce: [l, { '+': [ACC, 1] }, 0] };
      if (n.mode === 'somme') return { reduce: [m, { '+': [ACC, CUR] }, 0] };
      if (n.mode === 'cumul') return { reduce: [l, { '+': [ACC, { var: `current.${n.champ}` }] }, 0] };
      if (n.mode === 'min' || n.mode === 'max') return { reduce: [m, extreme(n.mode === 'min' ? '<' : '>'), null] };
      return echec();
    }
    default: return echec();
  }
}
export function ecrireCondition(n) {
  switch (n?.c) {
    case 'brut': return n.expr;
    case 'fixe': return n.valeur;
    case 'groupe': {
      if (!n.lignes.length) return A_COMPOSER;
      const l = n.lignes.map(ecrireCondition);
      // Une seule ligne s'écrit sans son groupe, sauf si l'expression lue en portait un.
      if (l.length === 1 && n.mode !== 'aucune' && !n.seul) return l[0];
      return n.mode === 'toutes' ? { and: l } : n.mode === 'une' ? { or: l } : { '!': [{ or: l }] };
    }
    case 'quand': return { or: [...n.renseignes.map((r) => ({ '!': [ecrireValeur(r)] })), ecrireCondition(n.alors)] };
    case 'compare': return { [n.op]: [ecrireValeur(n.a), ecrireValeur(n.b)] };
    case 'entre': return { [n.op]: [ecrireValeur(n.min), ecrireValeur(n.a), ecrireValeur(n.max)] };
    case 'parmi': return { in: [ecrireValeur(n.a), ecrireValeur(n.b)] };
    case 'oui': return ecrireValeur(n.a);
    case 'renseigne': return { '!!': [ecrireValeur(n.a)] };
    case 'vide': return { '!': [ecrireValeur(n.a)] };
    case 'vrai': return { '!!': [ecrireCondition(n.de)] };
    case 'non': return { '!': [ecrireCondition(n.de)] };
    case 'lignes': return { [n.mode]: [{ var: n.relation }, ecrireCondition(n.ou)] };
    case 'regle': return ecrireAppel(n);
    case 'sansDoublon': return { unique: [ecrireValeur(n.de)] };
    case 'role': return { hasRole: n.role };
    default: return echec();
  }
}
const estCondition = (n) => typeof n?.c === 'string';
/** Expression à enregistrer : un groupe d'une seule ligne à la racine s'écrit comme cette ligne. */
export function expressionDe(arbre) {
  if (!estCondition(arbre)) return ecrireValeur(arbre);
  return arbre.c === 'groupe' && arbre.mode !== 'aucune' && arbre.lignes.length === 1 ? ecrireCondition(arbre.lignes[0]) : ecrireCondition(arbre);
}

// ---- Parcours -----------------------------------------------------------------------------------------------------

/** Clés d'un bloc qui portent d'autres blocs. */
const ENFANTS = ['a', 'b', 'min', 'max', 'de', 'ou', 'alors', 'sinon', 'si', 'liste', 'lignes', 'renseignes', 'termes', 'morceaux', 'valeurs', 'cas', 'avec', 'filtre', 'feries'];
/** Tous les blocs d'un arbre : [{ chemin, n, relation }] ; `relation` : la liste dont le bloc lit les lignes (« lignes »),
 * l'objet dont il lit les autres fiches (« @module:Objet »), ou null. */
export function blocs(arbre) {
  const sortie = [];
  const aller = (n, chemin, relation) => {
    if (Array.isArray(n)) { n.forEach((x, i) => aller(x, `${chemin}/${i}`, relation)); return; }
    if (!estObjet(n)) return;
    const bloc = typeof n.v === 'string' || typeof n.c === 'string';
    if (bloc) sortie.push({ chemin, n, relation });
    if (bloc && (n.v === 'brut' || n.c === 'brut')) return;
    const dedans = (cle) => (cle === 'filtre' ? versAutres(relation, n.objet) : cle === 'ou' ? (relation ? `${relation}.${n.relation}` : n.relation) : n.v === 'colonne' && cle === 'de' ? `${relation ?? ''}*` : relation);
    // Les paramètres d'une règle, et les cas d'un « selon », ne sont pas des blocs : on lit ce qu'ils contiennent.
    for (const cle of bloc ? ENFANTS : Object.keys(n)) if (n[cle] !== undefined && n[cle] !== null) aller(n[cle], `${chemin}/${cle}`, bloc ? dedans(cle) : relation);
  };
  aller(arbre, '', null);
  return sortie;
}
/** Place d'une condition posée sur les fiches d'un autre objet, écrite dans cette place. */
export const versAutres = (relation, objet) => `${relation ? `${relation}.` : ''}@${objet}`;
const segments = (chemin) => chemin.split('/').filter(Boolean);
export const lireA = (arbre, chemin) => segments(chemin).reduce((o, k) => o?.[k], arbre);
/** Le même arbre avec ce bloc remplacé ; `undefined` le retire de sa liste. L'arbre donné n'est pas touché. */
export function poserA(arbre, chemin, n) {
  const [k, ...reste] = segments(chemin);
  if (k === undefined) return n;
  const copie = Array.isArray(arbre) ? [...arbre] : { ...arbre };
  if (!reste.length && n === undefined && Array.isArray(copie)) copie.splice(Number(k), 1);
  else if (!reste.length && n === undefined) delete copie[k];
  else copie[k] = poserA(arbre[k], `/${reste.join('/')}`, n);
  return copie;
}
/** Un bloc est complet quand rien n'y reste à choisir. */
export const complet = (n) => !blocs(n).some((b) => b.n.v === 'trou' || (b.n.c === 'groupe' && b.chemin !== '' && !b.n.lignes.length) || (b.n.v === 'autres' && b.n.mode !== 'count' && !b.n.champ) || (b.n.v === 'liste' && !b.n.valeurs.length) || (b.n.v === 'selon' && !b.n.cas.length));
/** L'arbre sans ses lignes incomplètes : ce qui s'essaie pendant qu'on compose. null s'il n'en reste rien à calculer. */
export function utile(n) {
  if (n?.c === 'groupe') return { ...n, lignes: n.lignes.map(utile).filter((l) => l && !(l.c === 'groupe' && !l.lignes.length)) };
  if (n?.v === 'selon') {
    const cas = n.cas.filter((c) => complet(c.si) && complet(c.alors));
    return cas.length ? { ...n, cas, sinon: n.sinon && complet(n.sinon) ? n.sinon : null } : null;
  }
  if (n?.c === 'oui') { const a = utile(n.a); return a && { ...n, a }; }
  return complet(n) ? n : null;
}

// ---- Vocabulaire --------------------------------------------------------------------------------------------------
// Il vient du serveur (src/studio/essai-regle.js) : { objet, objets: { « module:Objet »: { label, pluriel, champs: [{ nom,
// label, type, valeurs?, cible?, plusieurs?, calcule? }] } }, module, mesurables: [« module:Objet »], reglages, roles, regles }.

/** Champ au bout d'un chemin : { label, type, valeurs, cible, plusieurs, calcule, inconnu }. */
export function champDe(voc, objet, chemin) {
  let ici = objet;
  let champ = null;
  const mots = [];
  let calcule = false;
  for (const s of String(chemin).split('.')) {
    champ = voc.objets[ici]?.champs.find((c) => c.nom === s) ?? (s === 'id' && voc.objets[ici] ? { nom: 'id', label: 'La fiche elle-même', type: 'relation', cible: ici } : null);
    mots.push(champ?.label ?? s);
    calcule ||= Boolean(champ?.calcule);
    ici = champ?.cible ?? null;
  }
  return { ...(champ ?? { nom: chemin, type: null, inconnu: true }), label: mots.join(' › '), calcule };
}
/** Référence complète d'un objet nommé dans une expression, et son nom le plus court depuis le module de la règle. */
export const objetNomme = (voc, nom) => (voc.objets[nom] || String(nom).includes(':') ? nom : `${voc.module ?? voc.objet?.split(':')[0]}:${nom}`);
export const nomCourt = (voc, ref) => (ref.startsWith(`${voc.module}:`) ? ref.slice(voc.module.length + 1) : ref);
/** Objet de la fiche jugée, vu depuis la condition d'une mesure (« ici ») ; null hors d'une mesure. */
export function objetIci(voc, objet, relation) {
  const s = (relation ?? '').split('.');
  const i = s.findLastIndex((x) => x.startsWith('@'));
  return i < 0 ? null : objetDuBloc(voc, objet, s.slice(0, i).join('.'));
}
/** Objet dont un bloc lit les champs : celui de la règle, ou celui des lignes d'une liste. */
export function objetDuBloc(voc, objet, relation) {
  if (!relation) return objet;
  return relation.split('.').reduce((ici, s) => (s.startsWith('@') ? objetNomme(voc, s.slice(1)) : ici ? voc.objets[ici]?.champs.find((c) => c.nom === s)?.cible ?? null : null), objet);
}
/** Ce qu'on sait d'une valeur : { famille, valeurs, cible } ; `ici` : objet de la fiche jugée, dans la condition d'une mesure. */
export function natureDe(n, voc, objet, ici = null) {
  switch (n?.v) {
    case 'ici': return natureDe({ v: 'champ', chemin: n.chemin }, voc, ici);
    case 'autres': return n.mode === 'count' ? { famille: 'nombre' } : n.mode === 'list' || !n.champ ? { famille: null } : natureDe({ v: 'champ', chemin: n.champ }, voc, objetNomme(voc, n.objet));
    case 'date': return { famille: n.op === 'datePart' ? 'nombre' : 'date' };
    case 'normalise': return { famille: 'texte' };
    case 'champ': { const c = champDe(voc, objet, n.chemin); return { famille: c.plusieurs ? 'lignes' : familleDe(c.type), valeurs: c.valeurs, cible: c.cible }; }
    case 'constante': return { famille: typeof n.valeur === 'number' ? 'nombre' : typeof n.valeur === 'boolean' ? 'oui' : /^\d{4}-\d\d-\d\d$/.test(n.valeur) ? 'date' : null };
    case 'today': return { famille: 'date' };
    case 'now': return { famille: 'instant' };
    case 'currentUser': return { famille: 'objet', cible: voc.personnes };
    case 'reglage': return { famille: familleDe(voc.reglages.find((r) => r.nom === n.nom)?.type) };
    case 'ecart': case 'calcul': return { famille: 'nombre' };
    case 'resume': return n.mode === 'nombre' ? { famille: 'nombre' } : { famille: familleDe(champDe(voc, objetDuBloc(voc, objet, n.relation), n.champ).type) };
    case 'texte': return { famille: 'texte' };
    case 'selon': return natureDe(n.cas[0]?.alors, voc, objet, ici);
    case 'condition': return { famille: 'oui' };
    default: return { famille: null };
  }
}

/** Comparaisons d'une famille de valeurs : [{ valeur, libelle }] ; `parmi` pour une liste, `contient` pour un texte. */
export function comparaisonsDe(famille) {
  const base = Object.entries(COMPARAISONS[famille] ?? COMMUNS).map(([valeur, libelle]) => ({ valeur, libelle }));
  return [
    ...(famille === 'lignes' || famille === 'fichier' ? [] : base),
    ...(famille === 'nombre' || famille === 'date' ? [{ valeur: 'entre', libelle: 'est entre' }] : []),
    ...(famille === 'liste' ? [{ valeur: 'parmi', libelle: 'est l\'un de' }, { valeur: 'nonparmi', libelle: 'n\'est aucun de' }] : []),
    ...(famille === 'texte' ? [{ valeur: 'contient', libelle: 'contient' }] : []),
    { valeur: 'renseigne', libelle: famille === 'oui' ? 'est oui' : 'est renseigné' }, { valeur: 'vide', libelle: famille === 'oui' ? 'n\'est pas oui' : 'est vide' },
  ];
}
/** Comparaison choisie dans une ligne : { choix, a, b, min, max }, ou null si la ligne n'en est pas une. */
export function comparaisonDe(n) {
  const x = n.c === 'non' ? n.de : n;
  if (n.c === 'non' && x.c !== 'parmi') return null;
  if (x.c === 'compare') return { choix: x.op, a: x.a, b: x.b };
  if (x.c === 'entre') return x.op === '<=' ? { choix: 'entre', a: x.a, min: x.min, max: x.max } : null;
  if (x.c === 'renseigne' || x.c === 'vide') return { choix: x.c, a: x.a };
  if (x.c === 'parmi' && x.b.v === 'liste') return { choix: n.c === 'non' ? 'nonparmi' : 'parmi', a: x.a, b: x.b };
  if (x.c === 'parmi' && n.c !== 'non' && x.b.v === 'champ') return { choix: 'contient', a: x.b, b: x.a };
  return null;
}
/** Ligne d'une comparaison ; l'inverse de `comparaisonDe`. Les chemins de ses blocs sont dits par `placesDe`. */
export function ligneDe({ choix, a, b = TROU, min = TROU, max = TROU }) {
  if (choix === 'renseigne' || choix === 'vide') return { c: choix, a };
  if (choix === 'entre') return { c: 'entre', op: '<=', a, min, max };
  if (choix === 'contient') return { c: 'parmi', a: b, b: a };
  if (choix === 'parmi' || choix === 'nonparmi') { const p = { c: 'parmi', a, b: b.v === 'liste' ? b : { v: 'liste', valeurs: b.v === 'constante' && b.valeur !== null ? [b] : [] } }; return choix === 'parmi' ? p : { c: 'non', de: p }; }
  return { c: 'compare', op: choix, a, b };
}
/** Où sont les deux côtés d'une comparaison, depuis sa ligne : { a, b, min, max }. */
export const placesDe = (choix) => (choix === 'nonparmi' ? { a: '/de/a', b: '/de/b' } : choix === 'contient' ? { a: '/b', b: '/a' } : { a: '/a', b: '/b', min: '/min', max: '/max' });

/** Une ligne dont le premier membre ou la comparaison change : la valeur comparée reste si elle a encore un sens. */
export function changerLigne(n, changement, voc, objet, ici = null) {
  const avant = comparaisonDe(n) ?? { choix: '==', a: TROU, b: TROU };
  const l = { ...avant, ...changement };
  const [fa, fb] = [natureDe(avant.a, voc, objet, ici), natureDe(l.a, voc, objet, ici)];
  if (changement.a) {
    const meme = fa.famille === fb.famille && json(fa.valeurs?.map((x) => x.code)) === json(fb.valeurs?.map((x) => x.code));
    if (!comparaisonsDe(fb.famille).some((c) => c.valeur === l.choix)) l.choix = fb.famille === 'lignes' || fb.famille === 'fichier' ? 'renseigne' : '==';
    if (!meme) { l.b = undefined; l.min = undefined; l.max = undefined; }
    if (fb.famille === 'oui' && !l.b) l.b = { v: 'constante', valeur: true };
    // Deux textes se comparent sous la même forme : simplifiés tous les deux, ou aucun.
    if (l.a.v === 'normalise' && l.b?.v !== 'normalise') l.b = { v: 'normalise', de: l.b ?? TROU };
    else if (avant.a?.v === 'normalise' && l.a.v !== 'normalise' && l.b?.v === 'normalise') l.b = l.b.de;
  }
  if (l.b?.v === 'liste' && l.choix !== 'parmi' && l.choix !== 'nonparmi') l.b = l.b.valeurs[0];
  if (l.choix === 'entre' && avant.choix !== 'entre' && l.b && l.b.v !== 'trou') l.min = l.b;
  if (avant.choix === 'entre' && l.choix !== 'entre' && !l.b) l.b = l.min;
  return ligneDe(Object.fromEntries(Object.entries(l).filter(([, x]) => x !== undefined)));
}

// ---- Écrire une ligne au clavier ------------------------------------------------------------------------------------

const plat = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, '\'').replace(/\s+/g, ' ').trim();
/** Mots d'une comparaison, tels qu'on les tape ; les plus longs d'abord. */
const MOTS = [
  ['est inferieur ou egal a', '<='], ['est superieur ou egal a', '>='], ['est au plus tard', '<='], ['est au plus tot', '>='], ['est different de', '!='], ['est superieur a', '>'], ['est inferieur a', '<'],
  ['ne depasse pas', '<='], ['est au moins', '>='], ['est au plus', '<='], ['est renseigne', 'renseigne'], ['est renseignee', 'renseigne'], ['est egal a', '=='], ['n\'est aucun de', 'nonparmi'], ['n\'est pas', '!='], ['est l\'un de', 'parmi'],
  ['est entre', 'entre'], ['est apres', '>'], ['est avant', '<'], ['est vide', 'vide'], ['contient', 'contient'], ['depasse', '>'], ['apres', '>'], ['avant', '<'], ['entre', 'entre'], ['parmi', 'parmi'], ['vide', 'vide'], ['>=', '>='], ['<=', '<='], ['!=', '!='], ['≥', '>='], ['≤', '<='], ['≠', '!='], ['>', '>'], ['<', '<'], ['=', '=='], ['est', '=='],
].sort((x, y) => y[0].length - x[0].length);

/** Champs qu'une ligne peut lire, ceux des objets liés compris : [{ chemin, label, champ }]. */
export function cheminsLisibles(voc, objet, { profondeur = 2, plusieurs = false } = {}) {
  const sortie = [];
  const aller = (ici, prefixe, mots, reste) => {
    for (const c of voc.objets[ici]?.champs ?? []) {
      const chemin = [...prefixe, c.nom].join('.');
      const label = [...mots, c.label].join(' › ');
      if (!c.plusieurs || plusieurs) sortie.push({ chemin, label, champ: c, niveau: prefixe.length });
      if (c.cible && !c.plusieurs && reste > 1 && voc.objets[c.cible]) aller(c.cible, [...prefixe, c.nom], [...mots, c.label], reste - 1);
    }
  };
  aller(objet, [], [], profondeur);
  return sortie.sort((x, y) => x.niveau - y.niveau);
}
const fini = (t, i) => i >= t.length || !/[\p{L}\p{N}]/u.test(t[i]);
function prefixe(texte, liste) {
  let mieux = null;
  for (const [mots, x] of liste) if (texte.startsWith(mots) && (!/[\p{L}\p{N}]$/u.test(mots) || fini(texte, mots.length)) && (!mieux || mots.length > mieux[0].length)) mieux = [mots, x];
  return mieux && [mieux[1], texte.slice(mieux[0].length).trim()];
}
const appellations = (chemins) => chemins.flatMap((x) => { const m = x.label.split(' › '); const c = { v: 'champ', chemin: x.chemin }; return [[plat(x.label.replaceAll(' › ', ' ')), c], ...(m.length === 2 ? [[plat(`${m[1]} de ${m[0]}`), c], [plat(`${m[1]} de la ${m[0]}`), c], [plat(`${m[1]} du ${m[0]}`), c]] : [])]; });

/** Une valeur tapée, selon ce qu'on lui compare. null si elle ne se comprend pas. */
function valeurTapee(texte, nature, noms, voc) {
  const t = texte.replace(/^(le |la |l'|les |a |au |aux )/, '');
  if (!t) return null;
  if (nature.valeurs) { const x = nature.valeurs.find((y) => plat(y.label) === t || plat(y.code) === t); if (x) return { v: 'constante', valeur: x.code }; }
  if (nature.famille === 'oui' && /^(oui|vrai|non|faux)$/.test(t)) return { v: 'constante', valeur: /^(oui|vrai)$/.test(t) };
  if (t === 'aujourd\'hui') return { v: 'today' };
  if (t === 'maintenant') return { v: 'now' };
  const champ = prefixe(t, noms) ?? prefixe(texte, noms);
  if (champ && !champ[1]) return champ[0];
  const reglage = voc.reglages.find((r) => plat(r.label) === t);
  if (reglage) return { v: 'reglage', nom: reglage.nom };
  if (/^-?\d[\d ]*([.,]\d+)?$/.test(t) && nature.famille !== 'texte') return { v: 'constante', valeur: Number(t.replace(/ /g, '').replace(',', '.')) };
  const d = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (d && nature.famille === 'date') return { v: 'constante', valeur: `${d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}` };
  return null;
}
const NOMBRES_ECRITS = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, dix: 10, quinze: 15, vingt: 20, trente: 30, soixante: 60, 'quatre-vingt-dix': 90 };
const DUREE = '(?:(au moins|plus de|moins de|au plus|exactement) )?(\\d+|[a-z-]+) (jours?|semaines?)';
/**
 * Un délai tapé : « quinze jours après la date de retour », « date de retour est passée depuis 15 jours », « 5 jours avant
 * le départ », « départ est dans moins de 5 jours ». Les jours se comptent entre la date et aujourd'hui. null si ce n'en est pas un.
 */
function delaiTape(t, noms, voc, objet) {
  const dateDe = (mots) => { const c = prefixe(mots.replace(/^(le |la |l'|les )/, ''), noms) ?? prefixe(mots, noms); return c && !c[1] && ['date', 'instant'].includes(String(natureDe(c[0], voc, objet).famille)) ? c[0] : null; };
  const lu = (m, [precision, nombre, unite, date]) => {
    const n = /^\d+$/.test(m[nombre]) ? Number(m[nombre]) : NOMBRES_ECRITS[m[nombre]];
    const a = n === undefined ? null : dateDe(m[date]);
    return a && { a, n: m[unite].startsWith('semaine') ? n * 7 : n, precision: m[precision] };
  };
  const essai = (motif, places) => { const m = new RegExp(`^${motif}$`).exec(t); return m && lu(m, places); };
  const today = { v: 'today' };
  const apres = essai(`${DUREE} apres (.+)`, [1, 2, 3, 4]) ?? essai(`(.+?) (?:est |remonte |date )?(?:passee? |depassee? )?(?:depuis|de|a) ${DUREE}`, [2, 3, 4, 1]);
  if (apres) {
    const choix = { 'plus de': '>', 'moins de': '<', 'au plus': '<=', exactement: '==' }[apres.precision] ?? '>=';
    return ligneDe({ choix, a: { v: 'ecart', op: 'daysBetween', de: apres.a, a: today }, b: { v: 'constante', valeur: apres.n } });
  }
  const avant = essai(`${DUREE} avant (.+)`, [1, 2, 3, 4]) ?? essai(`(.+?) (?:est |arrive )?dans ${DUREE}`, [2, 3, 4, 1]);
  if (!avant) return null;
  const a = { v: 'ecart', op: 'daysBetween', de: today, a: avant.a };
  const borne = (valeur) => ({ v: 'constante', valeur });
  if (avant.precision === 'exactement') return ligneDe({ choix: '==', a, b: borne(avant.n) });
  if (avant.precision === 'plus de' || avant.precision === 'au moins') return ligneDe({ choix: avant.precision === 'plus de' ? '>' : '>=', a, b: borne(avant.n) });
  return ligneDe({ choix: 'entre', a, min: borne(0), max: borne(avant.precision === 'moins de' ? avant.n - 1 : avant.n) });
}
/**
 * Une ligne tapée → { ligne } ou { erreur } : « fin est après début », « statut parmi brouillon ou soumise » ; dans la
 * condition d'une mesure du même objet, « véhicule est le même » compare à la fiche jugée.
 * @param {string} texte @param {any} voc @param {string} objet @param {string | null} ici
 */
export function lireLigne(texte, voc, objet, ici = null) {
  const t = plat(texte).replace(/[.]$/, '');
  if (!t) return { erreur: 'Écrivez une ligne : un champ, une comparaison, une valeur.' };
  const chemins = cheminsLisibles(voc, objet, { plusieurs: true });
  const noms = appellations(chemins);
  const delai = delaiTape(t, noms, voc, objet);
  if (delai) return { ligne: delai };
  const debut = prefixe(t.replace(/^(le |la |l'|les )/, ''), noms) ?? prefixe(t, noms);
  if (!debut) return { erreur: `Aucun champ ne commence cette ligne. Essayez « ${chemins[0]?.label ?? 'un champ'} ».` };
  const [a, suite] = debut;
  const nature = natureDe(a, voc, objet);
  const nom = champDe(voc, objet, a.chemin).label;
  const permis = comparaisonsDe(nature.famille);
  if (!suite) return nature.famille === 'oui' ? { ligne: { c: 'oui', a } } : { erreur: `Dites comment comparer « ${nom} » : ${permis.slice(0, 3).map((x) => `« ${x.libelle} »`).join(', ')}…` };
  const op = prefixe(suite, MOTS);
  if (!op) return { erreur: `« ${suite} » ne se comprend pas après « ${nom} ». Essayez ${permis.slice(0, 3).map((x) => `« ${x.libelle} »`).join(', ')}.` };
  let [choix, reste] = op;
  if (choix === 'vide' || choix === 'renseigne') return reste ? { erreur: `« ${reste} » est en trop.` } : { ligne: { c: choix, a } };
  const plusieurs = reste.split(/ ou |, /).filter(Boolean);
  if (nature.famille === 'liste' && plusieurs.length > 1) choix = choix === '!=' || choix === 'nonparmi' ? 'nonparmi' : 'parmi';
  if (!permis.some((x) => x.valeur === choix)) return { erreur: `« ${nom} » ne se compare pas ainsi.` };
  // Le texte garde ses accents et ses majuscules : on le reprend dans ce qui a été tapé.
  const brut = () => { const r = String(texte).trim(); return { v: 'constante', valeur: r.slice(r.length - reste.length).replace(/^[«"\s]+|[»"\s]+$/g, '') }; };
  const lire = (x) => valeurTapee(x, nature, noms, voc) ?? (nature.famille === 'texte' && x ? brut() : null);
  if (choix === 'parmi' || choix === 'nonparmi') {
    const lues = plusieurs.map(lire);
    const i = lues.findIndex((x) => x?.v !== 'constante');
    return i >= 0 || !lues.length ? { erreur: `« ${plusieurs[i] ?? ''} » n'est pas une valeur de « ${nom} »${nature.valeurs ? ` : ${nature.valeurs.map((x) => x.label).join(', ')}` : ''}.` } : { ligne: ligneDe({ choix, a, b: { v: 'liste', valeurs: lues } }) };
  }
  if (choix === 'entre') {
    const [min, max] = reste.split(' et ').map(lire);
    return min && max ? { ligne: ligneDe({ choix, a, min, max }) } : { erreur: 'Dites les deux bornes : « entre 1 et 10 ».' };
  }
  const b = ici === objet && /^(?:le |la |les )?memes?$/.test(reste) ? { v: 'ici', chemin: a.chemin } : lire(reste);
  if (!b) return { erreur: reste ? `« ${reste} » n'est ni un champ, ni une valeur de « ${nom} »${nature.valeurs ? ` : ${nature.valeurs.map((x) => x.label).join(', ')}` : ''}.` : 'Il manque la valeur à comparer.' };
  const fb = natureDe(b, voc, objet, ici).famille;
  if (b.v !== 'constante' && fb && nature.famille && fb !== nature.famille) return { erreur: `« ${nom} » et « ${reste} » ne sont pas de même nature.` };
  return { ligne: ligneDe({ choix, a, b }) };
}
