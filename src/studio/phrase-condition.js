// Une condition, une phrase (docs/conception-aider-l-analyste.md, section 1) : la même écriture pour une étape, un bouton,
// un champ, une liste et un contrôle. Module pur, au-dessus de l'arbre du composeur de règles : une phrase est une suite de
// lignes reliées par « et », chacune faite d'un champ, d'une comparaison et d'une valeur. Ce qu'elle ne sait pas dire
// (« ou », calculs, autres fiches) reste au composeur, et phraseDeLArbre rend alors null.
//
// Ligne : { champ, choix, b?, min?, max?, n? } ; `b`, `min` et `max` sont des blocs du composeur (constante, champ, today,
// reglage, currentUser) ; `n` est un nombre de jours, pour les choix d'écart (« apres> », « avant>= », « prochains »).
import { arbreDe, champDe, comparaisonDe, complet, comparaisonsDe, expressionDe, familleDe, ligneDe, natureDe, TROU } from './composeur-regle.js';

const SIMPLES = new Set(['constante', 'champ', 'today', 'now', 'reglage', 'currentUser', 'trou']);
const simple = (n) => SIMPLES.has(n?.v);
const nombre = (n) => n?.v === 'constante' && typeof n.valeur === 'number';
/** Comparaisons d'une date à une autre, en jours. */
export const ECARTS_EN_JOURS = {
  'apres>': 'est plus de … jours après', 'apres>=': 'est au moins … jours après', 'apres==': 'est exactement … jours après',
  'avant>': 'est plus de … jours avant', 'avant>=': 'est au moins … jours avant', 'avant==': 'est exactement … jours avant', prochains: 'est dans les … jours qui viennent',
};
const ecart = (de, a) => ({ v: 'ecart', op: 'daysBetween', de, a });
const SANS_VALEUR = new Set(['vide', 'renseigne', 'prochains']);

// ---- Arbre → phrase --------------------------------------------------------------------------------------------------

function lireLigne(n) {
  const l = comparaisonDe(n);
  if (!l) return null;
  if (l.a.v === 'champ') {
    if (l.b?.v === 'liste' ? !l.b.valeurs.every((x) => x.v === 'constante') : [l.b, l.min, l.max].some((x) => x && !simple(x))) return null;
    return { champ: l.a.chemin, choix: l.choix, ...(l.b ? { b: l.b } : {}), ...(l.min ? { min: l.min, max: l.max } : {}) };
  }
  if (l.a.v !== 'ecart' || l.a.op !== 'daysBetween' || !simple(l.a.de) || !simple(l.a.a)) return null;
  const { de, a } = l.a;
  if (l.choix === 'entre') return a.v === 'champ' && de.v === 'today' && nombre(l.min) && l.min.valeur === 0 && nombre(l.max) ? { champ: a.chemin, choix: 'prochains', n: l.max.valeur } : null;
  if (!['>', '>=', '=='].includes(l.choix) || !nombre(l.b)) return null;
  if (a.v === 'champ') return { champ: a.chemin, choix: `apres${l.choix}`, b: de, n: l.b.valeur };
  return de.v === 'champ' ? { champ: de.chemin, choix: `avant${l.choix}`, b: a, n: l.b.valeur } : null;
}
/** Phrase d'un arbre : { lignes, refuse } ; null s'il dit plus qu'une suite de lignes reliées par « et ». */
export function phraseDeLArbre(arbre) {
  if (arbre?.c !== 'groupe' || arbre.mode !== 'toutes') return null;
  let lignes = arbre.lignes.map(lireLigne);
  if (lignes.every(Boolean)) return { lignes, refuse: false };
  const seule = arbre.lignes.length === 1 && arbre.lignes[0].c === 'non' ? arbre.lignes[0].de : null;
  if (!seule) return null;
  lignes = (seule.c === 'groupe' && seule.mode === 'toutes' ? seule.lignes : [seule]).map(lireLigne);
  return lignes.length && lignes.every(Boolean) ? { lignes, refuse: true } : null;
}
export const phraseDeLExpression = (expr) => phraseDeLArbre(arbreDe(expr, 'condition'));

// ---- Phrase → arbre --------------------------------------------------------------------------------------------------

function ecrireLigne({ champ, choix, b = TROU, min = TROU, max = TROU, n = null }) {
  const a = champ ? { v: 'champ', chemin: champ } : TROU;
  const jours = typeof n === 'number' ? { v: 'constante', valeur: n } : TROU;
  if (choix === 'prochains') return ligneDe({ choix: 'entre', a: ecart({ v: 'today' }, a), min: { v: 'constante', valeur: 0 }, max: jours });
  const m = /^(apres|avant)(.+)$/.exec(choix);
  if (m) return ligneDe({ choix: m[2], a: m[1] === 'apres' ? ecart(b, a) : ecart(a, b), b: jours });
  return ligneDe({ choix, a, b, min, max });
}
/** Arbre d'une phrase, prêt pour le composeur et pour l'essai ; une ligne inachevée y garde ses places vides. */
export function arbreDeLaPhrase({ lignes, refuse = false }) {
  const l = lignes.map(ecrireLigne);
  return { c: 'groupe', mode: 'toutes', lignes: refuse && l.length ? [{ c: 'non', de: l.length === 1 ? l[0] : { c: 'groupe', mode: 'toutes', lignes: l } }] : l };
}
export const expressionDeLaPhrase = (p) => expressionDe(arbreDeLaPhrase(p));

// ---- Ce qu'une ligne peut dire ---------------------------------------------------------------------------------------

/** Comparaisons d'un champ : [{ valeur, libelle }]. */
export function choixDe(voc, objet, champ) {
  const { famille } = natureDe({ v: 'champ', chemin: champ }, voc, objet);
  const tous = comparaisonsDe(famille);
  if (famille === 'oui') return tous.filter((x) => ['renseigne', 'vide'].includes(x.valeur));
  if (famille === 'objet' && !valeursOffertes(voc, objet, { champ, choix: '==' }).length) return tous.filter((x) => ['renseigne', 'vide'].includes(x.valeur));
  return famille === 'date' ? [...tous.slice(0, -2), ...Object.entries(ECARTS_EN_JOURS).map(([valeur, libelle]) => ({ valeur, libelle })), ...tous.slice(-2)] : tous;
}
/** Ce qu'on peut comparer à ce champ, hors une valeur écrite : [{ cle, libelle, n }]. */
export function valeursOffertes(voc, objet, { champ, choix }) {
  const nature = natureDe({ v: 'champ', chemin: champ }, voc, objet);
  const { famille } = nature;
  const sortie = [];
  if (famille === 'date' || (famille === 'instant' && !ECARTS_EN_JOURS[choix])) sortie.push(famille === 'date' ? { cle: 'today', libelle: 'aujourd\'hui', n: { v: 'today' } } : { cle: 'now', libelle: 'maintenant', n: { v: 'now' } });
  if (famille === 'objet' && voc.personnes && nature.cible === voc.personnes) sortie.push({ cle: 'moi', libelle: 'la personne connectée', n: { v: 'currentUser' } });
  const memes = (voc.objets[objet]?.champs ?? []).filter((x) => x.nom !== champ && !x.plusieurs && familleDe(x.type) === famille && (famille !== 'objet' || x.cible === nature.cible)
    && (famille !== 'liste' || JSON.stringify(x.valeurs?.map((v) => v.code)) === JSON.stringify(nature.valeurs?.map((v) => v.code))));
  for (const x of memes) sortie.push({ cle: `champ:${x.nom}`, libelle: x.label, n: { v: 'champ', chemin: x.nom } });
  for (const r of voc.reglages ?? []) if (familleDe(r.type) === famille && ['nombre', 'date', 'heure'].includes(famille)) sortie.push({ cle: `reglage:${r.nom}`, libelle: `${r.label} (paramètre)`, n: { v: 'reglage', nom: r.nom } });
  return sortie;
}
/** Une valeur s'écrit-elle à côté de ce champ ? Pas pour un enregistrement lié, ni pour un oui ou non. */
export const sEcrit = (voc, objet, champ) => !['objet', 'oui', 'lignes', 'fichier'].includes(natureDe({ v: 'champ', chemin: champ }, voc, objet).famille);

const constante = (valeur) => ({ v: 'constante', valeur });
/**
 * Ligne de départ d'un champ, ou ligne dont la comparaison change : la valeur reste si elle a encore un sens.
 * @param {any} voc @param {string} objet @param {string} champ @param {any} [avant]
 */
export function ligneDuChamp(voc, objet, champ, avant = null) {
  const nature = natureDe({ v: 'champ', chemin: champ }, voc, objet);
  const offerts = choixDe(voc, objet, champ);
  const memeFamille = avant?.champ && natureDe({ v: 'champ', chemin: avant.champ }, voc, objet).famille === nature.famille;
  const meme = memeFamille && !nature.valeurs;
  const choix = memeFamille && offerts.some((x) => x.valeur === avant.choix) ? avant.choix : { nombre: '>', date: '<' }[nature.famille] ?? offerts[0].valeur;
  return surChoix(voc, objet, { ...(meme ? avant : {}), champ, choix });
}
/** @param {any} voc @param {string} objet @param {any} ligne */
export function surChoix(voc, objet, { champ, choix, b, min, max, n }) {
  const nature = natureDe({ v: 'champ', chemin: champ }, voc, objet);
  if (SANS_VALEUR.has(choix)) return { champ, choix, ...(choix === 'prochains' ? { n: n ?? 7 } : {}) };
  const offertes = valeursOffertes(voc, objet, { champ, choix });
  const une = b && b.v !== 'liste' && b.v !== 'trou' ? b : b?.v === 'liste' ? b.valeurs[0] : undefined;
  if (choix === 'entre') return { champ, choix, min: min ?? une ?? TROU, max: max ?? TROU };
  if (ECARTS_EN_JOURS[choix]) return { champ, choix, n: n ?? 3, b: une ?? offertes.find((x) => x.n.v === 'champ')?.n ?? offertes[0]?.n ?? TROU };
  if (choix === 'parmi' || choix === 'nonparmi') return { champ, choix, b: b?.v === 'liste' ? b : { v: 'liste', valeurs: une ? [une] : [] } };
  return { champ, choix, b: une ?? min ?? (nature.valeurs?.length ? constante(nature.valeurs[0].code) : sEcrit(voc, objet, champ) ? TROU : offertes[0]?.n ?? TROU) };
}

// ---- Dire ------------------------------------------------------------------------------------------------------------

const minuscule = (t) => (/^\p{Lu}\p{Lu}/u.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));
function direValeur(n, voc, objet, nature) {
  if (n?.v === 'champ') return minuscule(champDe(voc, objet, n.chemin).label);
  if (n?.v === 'reglage') return minuscule((voc.reglages ?? []).find((r) => r.nom === n.nom)?.label ?? n.nom);
  if (n?.v === 'today') return 'aujourd\'hui';
  if (n?.v === 'now') return 'maintenant';
  if (n?.v === 'currentUser') return 'la personne connectée';
  if (n?.v === 'liste') return n.valeurs.map((x) => direValeur(x, voc, objet, nature)).join(' ou ');
  if (n?.v !== 'constante') return '…';
  const v = n.valeur;
  const choisie = nature.valeurs?.find((x) => x.code === v);
  if (choisie) return `« ${choisie.label} »`;
  if (typeof v === 'number') return v.toLocaleString('fr-FR').replace(/[  ]/g, ' ');
  if (typeof v === 'boolean') return v ? 'oui' : 'non';
  return /^\d{4}-\d\d-\d\d$/.test(v) ? v.split('-').reverse().join('/') : `« ${v} »`;
}
/** « Montant dépasse 500 000 et date de retour est avant date de départ ». */
export function direLaPhrase({ lignes, refuse }, voc, objet = voc.objet) {
  const dites = lignes.map((l) => {
    const nature = natureDe({ v: 'champ', chemin: l.champ }, voc, objet);
    const champ = champDe(voc, objet, l.champ).label;
    const mot = choixDe(voc, objet, l.champ).find((x) => x.valeur === l.choix)?.libelle ?? comparaisonsDe(nature.famille).find((x) => x.valeur === l.choix)?.libelle ?? l.choix;
    const dire = (n) => direValeur(n, voc, objet, nature);
    if (l.n !== undefined) return [champ, mot.replace('…', String(l.n ?? '…')), l.choix === 'prochains' ? '' : dire(l.b)].filter(Boolean).join(' ');
    if (l.choix === 'entre') return `${champ} ${mot} ${dire(l.min)} et ${dire(l.max)}`;
    return [champ, mot, SANS_VALEUR.has(l.choix) ? '' : dire(l.b)].filter(Boolean).join(' ');
  });
  const phrase = dites.map((t, i) => (i ? minuscule(t) : t)).join(' et ');
  return refuse ? `Refusé si ${minuscule(phrase)}` : phrase;
}
/** Un oui ou non écrit « == true » par un autre chemin se montre « est oui », la seule forme offerte à l'écran. */
export const aMontrer = (lignes, voc, objet = voc.objet) => lignes.map((l) => {
  if (natureDe({ v: 'champ', chemin: l.champ }, voc, objet).famille !== 'oui' || l.b?.v !== 'constante') return l;
  return { champ: l.champ, choix: (l.choix === '==') === (l.b.valeur === true) ? 'renseigne' : 'vide' };
});
/** Une ligne a-t-elle tout ce qu'il lui faut ? */
export const ligneComplete = (l) => complet(ecrireLigne(l));
const LABEL_MAX = 90;
/** Nom d'une règle que l'analyste n'a pas nommée : sa phrase, coupée au besoin. */
export const nomDeLaPhrase = (phrase, voc, objet) => { const t = direLaPhrase(phrase, voc, objet); return t.length > LABEL_MAX ? `${t.slice(0, LABEL_MAX - 1).trimEnd()}…` : t; };
