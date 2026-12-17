// Calendrier d'un écran (docs/metamodele.md, « Calendrier » ; docs/contrat-api.md, « Calendrier ») :
// période affichée, filtre de fenêtre de la liste, jours d'un élément, ordre et empilement des éléments,
// ordre des lignes d'un planning, rang des couleurs. Fonctions pures, partagées par l'exécuteur de
// scénarios, les maquettes et les contrôles de la fabrique ; figées par tests/vecteurs/calendrier.json.
import { lireInstant, dateDansFuseau } from './operateurs.js';

export const VUES = Object.freeze(['month', 'week', 'list']);
/** Nombre d'éléments au plus par période : la borne d'une liste. */
export const BORNE_CALENDRIER = 200;
/** Nombre de couleurs de série (--wf-chart-1 à --wf-chart-6). */
export const NOMBRE_COULEURS = 6;
const MS_PAR_JOUR = 86400000;
const RE_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const RE_PERIODE = /^(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2})$/;

const deux = (n) => String(n).padStart(2, '0');
const versDate = (d) => `${String(d.getUTCFullYear()).padStart(4, '0')}-${deux(d.getUTCMonth() + 1)}-${deux(d.getUTCDate())}`;
/** Jour AAAA-MM-JJ qui existe → Date à minuit UTC, ou null (le 30 février n'existe pas). */
const lireJour = (texte) => {
  const m = RE_DATE.exec(String(texte));
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) ? d : null;
};

/** Jour AAAA-MM-JJ décalé de n jours. */
export function ajouterJours(jour, n) {
  const d = lireJour(jour);
  if (!d) throw new TypeError(`date illisible : ${jour}`);
  return versDate(new Date(d.getTime() + n * MS_PAR_JOUR));
}

/** Jour de la semaine ISO : 1 pour lundi, 7 pour dimanche. */
export function jourDeSemaine(jour) {
  const d = lireJour(jour);
  if (!d) throw new TypeError(`date illisible : ${jour}`);
  return ((d.getUTCDay() + 6) % 7) + 1;
}

/**
 * Période affichée par une vue autour d'un jour : { debut, fin } (premier et dernier jour, compris).
 * month : le mois civil ; week : du lundi au dimanche ; list : la période de la vue précédente (month par défaut).
 */
export function fenetre(vue, jour, { precedente = 'month' } = {}) {
  const d = lireJour(jour);
  if (!d) throw new TypeError(`date illisible : ${jour}`);
  const v = vue === 'list' ? precedente : vue;
  if (v === 'week') {
    const debut = ajouterJours(jour, 1 - jourDeSemaine(jour));
    return { debut, fin: ajouterJours(debut, 6) };
  }
  if (v !== 'month') throw new TypeError(`vue inconnue : ${vue}`);
  const debut = versDate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)));
  const fin = versDate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
  return { debut, fin };
}

/** Période écrite « AAAA-MM-JJ/AAAA-MM-JJ » → { debut, fin }, ou null. */
export function lirePeriode(texte) {
  const m = RE_PERIODE.exec(String(texte));
  return m && lireJour(m[1]) && lireJour(m[2]) && m[1] <= m[2] ? { debut: m[1], fin: m[2] } : null;
}

/**
 * Filtre de fenêtre (sous-ensemble traduisible) : les éléments dont la période touche [debut, fin].
 * periode : { from, to?, type: 'date' | 'datetime', toObligatoire? }. Les bornes d'un instant sont écrites
 * en heure locale sans décalage (T1 = debutT00:00, T2 = (fin + 1 jour)T00:00) : le serveur les lit dans le
 * fuseau de l'application.
 */
export function filtreDeFenetre({ from, to, type, toObligatoire = false }, debut, fin) {
  const v = (nom) => ({ var: nom });
  if (type === 'date') {
    if (!to) return { '<=': [debut, v(from), fin] };
    const surFin = { '>=': [v(to), debut] };
    return { and: [{ '<=': [v(from), fin] }, toObligatoire ? surFin : { or: [surFin, { and: [{ '==': [v(to), null] }, { '>=': [v(from), debut] }] }] }] };
  }
  if (type !== 'datetime') throw new TypeError(`type de période inconnu : ${type}`);
  const t1 = `${debut}T00:00`;
  const t2 = `${ajouterJours(fin, 1)}T00:00`;
  if (!to) return { and: [{ '>=': [v(from), t1] }, { '<': [v(from), t2] }] };
  const surFin = { '>': [v(to), t1] };
  return { and: [{ '<': [v(from), t2] }, toObligatoire ? surFin : { or: [surFin, { and: [{ '==': [v(to), null] }, { '>=': [v(from), t1] }] }] }] };
}

/**
 * Requête de liste d'un calendrier (GET /api/data/{module}/{Entité}) : { size, sort, fields, filter }.
 * corps : le composant tel que servi (from, to, lane, color, bind, filter qualifié) ; membres : membres
 * de l'entité (forme des métadonnées : type, required) ; periode : { debut, fin } ; choisis : filtres
 * supplémentaires (expressions) pris dans filters.
 */
export function requeteCalendrier(corps, membres, { debut, fin }, choisis = []) {
  const m = membres[corps.from];
  const periode = { from: corps.from, to: corps.to, type: m?.type, toObligatoire: Boolean(corps.to && membres[corps.to]?.required) };
  const textes = corps.bind === undefined ? [] : [].concat(corps.bind);
  const fields = [...new Set([corps.from, corps.to, corps.lane, corps.color, ...textes].filter(Boolean))];
  // Une seule conjonction : la fenêtre, quand elle en est une, y est mise à plat.
  const fen = filtreDeFenetre(periode, debut, fin);
  const parties = [...(corps.filter ? [{ rule: corps.filter }] : []), ...choisis, ...(fen.and ?? [fen])];
  return { size: BORNE_CALENDRIER, sort: corps.from, fields, filter: parties.length === 1 ? parties[0] : { and: parties } };
}

/**
 * Jours (AAAA-MM-JJ) que touche un élément, dans le fuseau de l'application.
 * date : du début à la fin compris (fin vide ou antérieure : le seul jour du début) ; datetime : du jour
 * local du début au jour local de fin − 1 ms (fin vide ou pas après le début : un instant, sur le jour du début).
 */
export function joursDElement(debut, fin, type, fuseau = 'UTC') {
  let premier;
  let dernier;
  if (type === 'date') {
    premier = debut;
    dernier = fin && fin >= debut ? fin : debut;
  } else {
    const a = lireInstant(debut, fuseau);
    const b = fin ? lireInstant(fin, fuseau) : null;
    premier = dateDansFuseau(a, fuseau);
    dernier = b !== null && b > a ? dateDansFuseau(b - 1, fuseau) : premier;
  }
  const jours = [];
  for (let j = premier; j <= dernier; j = ajouterJours(j, 1)) jours.push(j);
  return jours;
}

/** Jours d'un élément compris dans une période. */
export function joursDansLaPeriode(jours, { debut, fin }) {
  return jours.filter((j) => j >= debut && j <= fin);
}

const comparerTextes = (x, y) => x.localeCompare(y, 'fr', { sensitivity: 'base' }) || (x < y ? -1 : x > y ? 1 : 0);

/**
 * Ordre des éléments : début croissant, fin décroissante (les plus longs d'abord, une fin vide comme
 * le début), texte à la française, identifiant. element : { id, debut, fin, texte } (instants en ms ou
 * dates AAAA-MM-JJ, comparables entre eux).
 */
export function comparerElements(a, b) {
  const finDe = (e) => e.fin ?? e.debut;
  if (a.debut !== b.debut) return a.debut < b.debut ? -1 : 1;
  if (finDe(a) !== finDe(b)) return finDe(a) > finDe(b) ? -1 : 1;
  return comparerTextes(a.texte ?? '', b.texte ?? '') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/**
 * Empilement d'un planning : les éléments d'une même ligne qui se chevauchent vont dans des sous-rangées,
 * rangées gloutonnement dans l'ordre de comparerElements. elements : { id, jours: [AAAA-MM-JJ] }.
 * Rend la liste des sous-rangées (listes d'identifiants).
 */
export function empiler(elements) {
  const rangees = [];
  for (const e of elements) {
    const [p, d] = [e.jours[0], e.jours.at(-1)];
    let place = rangees.find((r) => r.every((x) => x.d < p || x.p > d));
    if (!place) { place = []; rangees.push(place); }
    place.push({ id: e.id, p, d });
  }
  return rangees.map((r) => r.map((x) => x.id));
}

/**
 * Ordre des lignes d'un planning : les valeurs présentes, rangées comme les groupes d'un agrégat
 * (relation par _display à la française puis identifiant ; énumération dans l'ordre de déclaration ;
 * booléen false puis true ; textes à la française ; nombres dans l'ordre naturel), la valeur vide
 * (« Non renseigné ») en dernier. membre : { kind, type, enum: [codes] } ; valeurs : valeurs servies
 * (relation : { id, _display }). Rend les valeurs distinctes dans l'ordre.
 */
export function ordonnerLignes(membre, valeurs) {
  const cle = (v) => (v !== null && typeof v === 'object' ? `#${v.id}` : JSON.stringify(v ?? null));
  const distinctes = new Map();
  for (const v of valeurs) if (!distinctes.has(cle(v))) distinctes.set(cle(v), v ?? null);
  const presentes = [...distinctes.values()];
  const pleines = presentes.filter((v) => v !== null && v !== '');
  const relation = membre?.kind === 'relation' || membre?.type === 'reference' || pleines.some((v) => typeof v === 'object');
  const comparer = (a, b) => {
    if (relation) return comparerTextes(String(a._display ?? ''), String(b._display ?? '')) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    if (membre?.type === 'enum' && Array.isArray(membre.enum)) return membre.enum.indexOf(a) - membre.enum.indexOf(b);
    if (typeof a === 'boolean' || typeof a === 'number') return a < b ? -1 : a > b ? 1 : 0;
    return comparerTextes(String(a), String(b));
  };
  const sortie = [...pleines].sort(comparer);
  if (pleines.length !== presentes.length) sortie.push(null);
  return sortie;
}

/** Rang de couleur d'une valeur d'énumération (0 à 5, modulo 6), null pour une valeur vide ou inconnue. */
export function rangCouleur(code, codes) {
  const i = code === null || code === undefined ? -1 : codes.indexOf(code);
  return i < 0 ? null : i % NOMBRE_COULEURS;
}

/** Valeur d'un chemin dans un élément servi par une liste (fields avec chemins : { id, _display, reste }). */
export function valeurDuChemin(element, chemin) {
  const [premier, ...suite] = String(chemin).split('.');
  const v = element?.[premier] ?? null;
  if (!suite.length) return v;
  return v && typeof v === 'object' ? v[suite.join('.')] ?? null : null;
}
