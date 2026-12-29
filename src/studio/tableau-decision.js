// Tableau de décision (docs/conception-regles-avancees.md, section 5) : un « selon » du composeur, lu en lignes et en
// colonnes. Le modèle ne le connaît pas : il s'écrit en { "if": [...] } ordinaire, et un « if » de cette forme se relit en
// tableau. Pur, sans dépendance autre que le composeur ; le client et les tests s'en servent.
import { champDe, natureDe } from './composeur-regle.js';

const cle = (n) => JSON.stringify(n);
const fixe = (n) => n?.v === 'constante';

/** Une condition → cases d'une ligne : [{ de, op, … }], ou null si une case ne sait pas la dire. */
function casesDe(n) {
  if (n.c === 'fixe' && n.valeur === true) return [];
  const lignes = n.c === 'groupe' && n.mode === 'toutes' ? n.lignes : [n];
  const cases = lignes.map((l) => {
    if (l.c === 'compare' && fixe(l.b) && l.op !== '!=') return { de: l.a, op: l.op, valeur: l.b.valeur };
    if (l.c === 'entre' && l.op === '<=' && fixe(l.min) && fixe(l.max)) return { de: l.a, op: 'entre', min: l.min.valeur, max: l.max.valeur };
    if (l.c === 'parmi' && l.b.v === 'liste' && l.b.valeurs.length && l.b.valeurs.every(fixe)) return { de: l.a, op: 'parmi', valeurs: l.b.valeurs.map((x) => x.valeur) };
    return null;
  });
  return cases.includes(null) || new Set(cases.map((c) => cle(c.de))).size !== cases.length ? null : cases;
}
/**
 * Tableau d'un « selon », ou null s'il ne s'écrit pas en cases : { colonnes: [valeur], lignes: [{ cases: [case | null],
 * alors }], sinon }.
 */
export function tableauDe(n) {
  if (n?.v !== 'selon') return null;
  const lignes = n.cas.map((c) => ({ cases: casesDe(c.si), alors: c.alors }));
  if (lignes.some((l) => !l.cases)) return null;
  const colonnes = [...new Map([...(n.colonnes ?? []), ...lignes.flatMap((l) => l.cases.map((c) => c.de))].map((v) => [cle(v), v])).values()];
  return { colonnes, sinon: n.sinon, lignes: lignes.map((l) => ({ alors: l.alors, cases: colonnes.map((v) => { const c = l.cases.find((x) => cle(x.de) === cle(v)); if (!c) return null; const { de, ...reste } = c; return reste; }) })) };
}
const caseEnCondition = (de, c) => {
  if (c.op === 'entre') return { c: 'entre', op: '<=', a: de, min: { v: 'constante', valeur: c.min }, max: { v: 'constante', valeur: c.max } };
  if (c.op === 'parmi') return { c: 'parmi', a: de, b: { v: 'liste', valeurs: c.valeurs.map((valeur) => ({ v: 'constante', valeur })) } };
  return { c: 'compare', op: c.op, a: de, b: { v: 'constante', valeur: c.valeur } };
};
/** « selon » d'un tableau ; les colonnes encore vides sont gardées à côté, jamais écrites dans le modèle. */
export function selonDe(t) {
  return {
    v: 'selon', colonnes: t.colonnes, sinon: t.sinon,
    cas: t.lignes.map((l) => {
      const cs = l.cases.map((c, i) => c && caseEnCondition(t.colonnes[i], c)).filter(Boolean);
      return { si: cs.length === 1 ? cs[0] : cs.length ? { c: 'groupe', mode: 'toutes', lignes: cs } : { c: 'fixe', valeur: true }, alors: l.alors };
    }),
  };
}

const JOUR = 86_400_000;
const decaler = (v, pas, famille) => (famille === 'date' ? new Date(Date.parse(v) + pas * JOUR).toISOString().slice(0, 10) : Math.round((v + pas) * 1e6) / 1e6);
const convient = (c, x) => {
  if (!c) return true;
  if (x === null) return c.op === '==' && c.valeur === null;
  switch (c.op) {
    case '==': return x === c.valeur;
    case 'parmi': return c.valeurs.includes(x);
    case 'entre': return c.min <= x && x <= c.max;
    case '<': return x < c.valeur;
    case '<=': return x <= c.valeur;
    case '>': return x > c.valeur;
    default: return x >= c.valeur;
  }
};
const AUTRE = ' autre';
/** Valeurs à essayer dans une colonne : toutes celles d'une liste, et autour de chaque borne d'un nombre ou d'une date. */
function pointsDe(voc, objet, colonne, cases) {
  const nature = natureDe(colonne, voc, objet);
  const champ = colonne.v === 'champ' ? champDe(voc, objet, colonne.chemin) : null;
  const vide = champ && !champ.requis && !colonne.chemin.includes('.') ? [null] : [];
  if (nature.valeurs) return { points: [...nature.valeurs.map((v) => v.code), ...vide], nature };
  if (nature.famille === 'oui') return { points: [true, false, ...vide], nature };
  const dits = [...new Set(cases.filter(Boolean).flatMap((c) => (c.op === 'entre' ? [c.min, c.max] : c.op === 'parmi' ? c.valeurs : [c.valeur])))].filter((x) => x !== null && x !== '');
  if (nature.famille !== 'nombre' && nature.famille !== 'date') return { points: [...dits, AUTRE, ...vide], nature };
  const pas = nature.famille === 'date' || dits.every(Number.isInteger) ? 1 : 0.01;
  const points = [...new Set(dits.flatMap((d) => [decaler(d, -pas, nature.famille), d, decaler(d, pas, nature.famille)]))].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return { points: points.length ? [...points, ...vide] : [AUTRE], nature, ordre: true, dernier: points.length - 1 };
}
const COMBINAISONS_MAX = 20_000;

/**
 * Ce qu'un tableau oublie et ce qui n'y sert pas : { trous: [{ cases }], jamais: [rang], trop }. Un trou n'est relevé que
 * si rien n'est dit pour les autres cas (« Sinon » vide). `cases` d'un trou s'ajoutent telles quelles en une ligne.
 */
export function analyserTableau(t, voc, objet) {
  const cols = t.colonnes.map((c, i) => pointsDe(voc, objet, c, t.lignes.map((l) => l.cases[i])));
  const total = cols.reduce((n, c) => n * c.points.length, 1);
  if (total > COMBINAISONS_MAX) return { trous: [], jamais: [], trop: true };
  const vues = new Set();
  const manques = new Map(); // rangs des points → rangs
  const rangs = cols.map(() => 0);
  for (let k = 0; k < total; k += 1) {
    const i = t.lignes.findIndex((l) => l.cases.every((c, j) => convient(c, cols[j].points[rangs[j]])));
    if (i >= 0) vues.add(i); else manques.set(rangs.join(','), [...rangs]);
    for (let j = 0; j < rangs.length; j += 1) { rangs[j] += 1; if (rangs[j] < cols[j].points.length) break; rangs[j] = 0; }
  }
  const jamais = t.lignes.map((_, i) => i).filter((i) => !vues.has(i));
  const dit = t.sinon && !(fixe(t.sinon) && t.sinon.valeur === null);
  const trous = [];
  while (!dit && manques.size && trous.length < 4) {
    // Le trou le plus large autour du premier cas oublié : chaque colonne s'étend tant que tout y est oublié.
    const bloc = [...manques.values().next().value].map((r) => [r]);
    const tous = (b) => b.reduce((acc, rs) => acc.flatMap((x) => rs.map((r) => [...x, r])), [[]]).every((x) => manques.has(x.join(',')));
    cols.forEach((c, j) => {
      for (let r = bloc[j][0] + 1; r < c.points.length; r += 1) { const b = bloc.map((x, m) => (m === j ? [...x, r] : x)); if (c.points[r] !== null && tous(b)) bloc[j] = b[j]; else if (c.ordre) break; }
    });
    for (const x of bloc.reduce((acc, rs) => acc.flatMap((y) => rs.map((r) => [...y, r])), [[]])) manques.delete(x.join(','));
    trous.push({ cases: bloc.map((rs, j) => caseDuTrou(cols[j], rs)) });
  }
  return { trous, jamais, trop: false, reste: manques.size > 0 };
}
function caseDuTrou(c, rs) {
  const valeurs = rs.map((r) => c.points[r]);
  if (rs.length === c.points.length || (valeurs.length === 1 && valeurs[0] === AUTRE)) return null;
  if (valeurs.length === 1 && valeurs[0] === null) return { op: '==', valeur: null };
  if (!c.ordre) return valeurs.length === 1 ? { op: '==', valeur: valeurs[0] } : { op: 'parmi', valeurs: valeurs.filter((v) => v !== AUTRE) };
  const [bas, haut] = [rs[0] === 0, rs.at(-1) === c.dernier];
  if (bas && haut) return null;
  if (bas) return { op: '<=', valeur: valeurs.at(-1) };
  if (haut) return { op: '>=', valeur: valeurs[0] };
  return valeurs.length === 1 ? { op: '==', valeur: valeurs[0] } : { op: 'entre', min: valeurs[0], max: valeurs.at(-1) };
}
/** Rang où monter une ligne qui ne sert jamais, pour qu'elle serve ; null si la monter n'y change rien. */
export function rangUtile(t, i, voc, objet) {
  for (let r = i - 1; r >= 0; r -= 1) {
    const lignes = [...t.lignes];
    lignes.splice(r, 0, ...lignes.splice(i, 1));
    if (!analyserTableau({ ...t, lignes }, voc, objet).jamais.includes(r)) return r;
  }
  return null;
}
