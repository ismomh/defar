// Calendrier d'un écran (docs/contrat-api.md, « Calendrier ») : période affichée, requête de liste avec
// son filtre de fenêtre, jours d'un élément, ordre et empilement, ordre des lignes d'un planning, rang
// des couleurs. Même logique que src/calendrier.js (exécuteur de scénarios, maquettes, contrôles), figée
// par les mêmes vecteurs (tests/vecteurs/calendrier.json).
import { enInstant, instantVersLocal, lireDate, lireInstant } from '../formats/dates';

export type Vue = 'month' | 'week' | 'list';
export const VUES: readonly Vue[] = ['month', 'week', 'list'];
/** Nombre d'éléments au plus par période : la borne d'une liste. */
export const BORNE_CALENDRIER = 200;
/** Nombre de couleurs de série (--df-graphique-1 à 6, comme --wf-chart-1 à 6). */
export const NOMBRE_COULEURS = 6;
const MS_PAR_JOUR = 86_400_000;

const deux = (n: number) => String(n).padStart(2, '0');
const versDate = (d: Date) => `${String(d.getUTCFullYear()).padStart(4, '0')}-${deux(d.getUTCMonth() + 1)}-${deux(d.getUTCDate())}`;

function jourUtc(jour: string): Date {
  const d = lireDate(jour);
  if (!d) throw new TypeError(`date illisible : ${jour}`);
  return new Date(Date.UTC(d.annee, d.mois - 1, d.jour));
}

/** Jour AAAA-MM-JJ décalé de n jours. */
export function ajouterJours(jour: string, n: number): string {
  return versDate(new Date(jourUtc(jour).getTime() + n * MS_PAR_JOUR));
}

/** Jour AAAA-MM-JJ décalé de n mois, ramené au 1er du mois. */
export function ajouterMois(jour: string, n: number): string {
  const d = jourUtc(jour);
  return versDate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)));
}

/** Jour de la semaine ISO : 1 pour lundi, 7 pour dimanche. */
export function jourDeSemaine(jour: string): number {
  return ((jourUtc(jour).getUTCDay() + 6) % 7) + 1;
}

export interface Periode { debut: string; fin: string }

/**
 * Période affichée par une vue autour d'un jour (premier et dernier jour, compris). month : le mois
 * civil ; week : du lundi au dimanche ; list : la période de la vue précédente (month par défaut).
 */
export function fenetre(vue: Vue, jour: string, precedente: 'month' | 'week' = 'month'): Periode {
  const d = jourUtc(jour);
  const v = vue === 'list' ? precedente : vue;
  if (v === 'week') {
    const debut = ajouterJours(jour, 1 - jourDeSemaine(jour));
    return { debut, fin: ajouterJours(debut, 6) };
  }
  return {
    debut: versDate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))),
    fin: versDate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))),
  };
}

/** Jours d'une période, dans l'ordre. */
export function joursDe({ debut, fin }: Periode): string[] {
  const jours: string[] = [];
  for (let j = debut; j <= fin; j = ajouterJours(j, 1)) jours.push(j);
  return jours;
}

export type TypeDePeriode = 'date' | 'datetime';
export interface DefinitionDePeriode { from: string; to?: string | null; type: TypeDePeriode; toObligatoire?: boolean }

type Expression = Record<string, unknown>;

/**
 * Filtre de fenêtre (sous-ensemble traduisible) : les éléments dont la période touche [debut, fin].
 * Les bornes d'un instant sont écrites en heure locale sans décalage (T1 = debutT00:00, T2 = (fin +
 * 1 jour)T00:00) : le serveur les lit dans le fuseau de l'application.
 */
export function filtreDeFenetre({ from, to, type, toObligatoire = false }: DefinitionDePeriode, debut: string, fin: string): Expression {
  const v = (nom: string) => ({ var: nom });
  if (type === 'date') {
    if (!to) return { '<=': [debut, v(from), fin] };
    const surFin = { '>=': [v(to), debut] };
    return { and: [{ '<=': [v(from), fin] }, toObligatoire ? surFin : { or: [surFin, { and: [{ '==': [v(to), null] }, { '>=': [v(from), debut] }] }] }] };
  }
  const t1 = `${debut}T00:00`;
  const t2 = `${ajouterJours(fin, 1)}T00:00`;
  if (!to) return { and: [{ '>=': [v(from), t1] }, { '<': [v(from), t2] }] };
  const surFin = { '>': [v(to), t1] };
  return { and: [{ '<': [v(from), t2] }, toObligatoire ? surFin : { or: [surFin, { and: [{ '==': [v(to), null] }, { '>=': [v(from), t1] }] }] }] };
}

export interface ComposantDeCalendrier {
  from: string;
  to?: string | null;
  lane?: string | null;
  color?: string | null;
  bind?: string | string[] | null;
  /** Règle de filtre qualifiée. */
  filter?: string | null;
}

export interface RequeteDeCalendrier { size: number; sort: string; fields: string[]; filter: unknown }

/** Membres de l'entité, tels que la requête en a besoin. */
export type MembresDePeriode = Record<string, { type?: string; required?: boolean } | undefined>;

/** Textes d'un élément (attribut bind) : un chemin ou une liste de chemins. */
export const textesDe = (bind: ComposantDeCalendrier['bind']): string[] => (bind === undefined || bind === null || bind === '' ? [] : ([] as string[]).concat(bind).filter(Boolean));

/**
 * Requête de liste d'un calendrier : GET /api/data/{module}/{Entité}?size=200&sort=<from>&fields=…&filter=…
 * choisis : filtres supplémentaires (expressions) pris dans filters.
 */
export function requeteCalendrier(corps: ComposantDeCalendrier, membres: MembresDePeriode, { debut, fin }: Periode, choisis: unknown[] = []): RequeteDeCalendrier {
  const type = membres[corps.from]?.type === 'datetime' ? 'datetime' : 'date';
  const periode: DefinitionDePeriode = { from: corps.from, to: corps.to, type, toObligatoire: Boolean(corps.to && membres[corps.to]?.required) };
  const fields = [...new Set([corps.from, corps.to, corps.lane, corps.color, ...textesDe(corps.bind)].filter((x): x is string => Boolean(x)))];
  // Une seule conjonction : la fenêtre, quand elle en est une, y est mise à plat.
  const fen = filtreDeFenetre(periode, debut, fin);
  const parties = [...(corps.filter ? [{ rule: corps.filter }] : []), ...choisis, ...((fen.and as unknown[] | undefined) ?? [fen])];
  return { size: BORNE_CALENDRIER, sort: corps.from, fields, filter: parties.length === 1 ? parties[0] : { and: parties } };
}

/** Jour local (AAAA-MM-JJ) d'un instant en millisecondes. */
function jourLocal(ms: number, fuseau: string): string {
  return instantVersLocal(enInstant(ms), fuseau)!.slice(0, 10);
}

/**
 * Jours (AAAA-MM-JJ) que touche un élément, dans le fuseau de l'application. date : du début à la fin
 * compris (fin vide ou antérieure : le seul jour du début) ; datetime : du jour local du début au jour
 * local de fin − 1 ms (fin vide ou pas après le début : un instant, sur le jour du début). Rend [] si
 * le début est illisible.
 */
export function joursDElement(debut: unknown, fin: unknown, type: TypeDePeriode, fuseau: string): string[] {
  let premier: string;
  let dernier: string;
  if (type === 'date') {
    if (typeof debut !== 'string' || !lireDate(debut)) return [];
    premier = debut;
    dernier = typeof fin === 'string' && lireDate(fin) && fin >= debut ? fin : debut;
  } else {
    const a = lireInstant(debut);
    if (a === null) return [];
    const b = lireInstant(fin);
    premier = jourLocal(a, fuseau);
    dernier = b !== null && b > a ? jourLocal(b - 1, fuseau) : premier;
  }
  const jours: string[] = [];
  for (let j = premier; j <= dernier; j = ajouterJours(j, 1)) jours.push(j);
  return jours;
}

const comparerTextes = (x: string, y: string) => x.localeCompare(y, 'fr', { sensitivity: 'base' }) || (x < y ? -1 : x > y ? 1 : 0);

export interface ElementOrdonnable { id: string; debut: number | string; fin: number | string | null; texte?: string }

/** Ordre des éléments : début croissant, fin décroissante (une fin vide vaut le début), texte à la française, identifiant. */
export function comparerElements(a: ElementOrdonnable, b: ElementOrdonnable): number {
  const finDe = (e: ElementOrdonnable) => e.fin ?? e.debut;
  if (a.debut !== b.debut) return a.debut < b.debut ? -1 : 1;
  if (finDe(a) !== finDe(b)) return finDe(a) > finDe(b) ? -1 : 1;
  return comparerTextes(a.texte ?? '', b.texte ?? '') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/**
 * Empilement d'un planning : les éléments d'une même ligne qui se chevauchent (au jour près) vont dans
 * des sous-rangées, rangées gloutonnement dans l'ordre reçu. Rend les sous-rangées (identifiants).
 */
export function empiler(elements: { id: string; jours: string[] }[]): string[][] {
  const rangees: { id: string; p: string; d: string }[][] = [];
  for (const e of elements) {
    const [p, d] = [e.jours[0]!, e.jours[e.jours.length - 1]!];
    let place = rangees.find((r) => r.every((x) => x.d < p || x.p > d));
    if (!place) { place = []; rangees.push(place); }
    place.push({ id: e.id, p, d });
  }
  return rangees.map((r) => r.map((x) => x.id));
}

export interface MembreDeLigne { kind?: string; type?: string; enum?: string[]; reference?: boolean }
const estObjet = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Clé d'une valeur de ligne : l'identifiant d'une relation, sinon la valeur écrite. */
export const cleDeLigne = (v: unknown): string => (estObjet(v) ? `#${String(v.id)}` : JSON.stringify(v ?? null));

/**
 * Ordre des lignes d'un planning : les valeurs présentes, rangées comme les groupes d'un agrégat
 * (relation par _display à la française puis identifiant ; énumération dans l'ordre de déclaration ;
 * booléen false puis true ; textes à la française ; nombres dans l'ordre naturel), la valeur vide
 * (« Non renseigné ») en dernier.
 */
export function ordonnerLignes(membre: MembreDeLigne | null | undefined, valeurs: unknown[]): unknown[] {
  const distinctes = new Map<string, unknown>();
  for (const v of valeurs) if (!distinctes.has(cleDeLigne(v))) distinctes.set(cleDeLigne(v), v ?? null);
  const presentes = [...distinctes.values()];
  const pleines = presentes.filter((v) => v !== null && v !== '');
  const relation = membre?.kind === 'relation' || membre?.reference === true || pleines.some(estObjet);
  const comparer = (a: unknown, b: unknown): number => {
    if (relation) {
      const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
      return comparerTextes(String(x._display ?? ''), String(y._display ?? '')) || (String(x.id) < String(y.id) ? -1 : String(x.id) > String(y.id) ? 1 : 0);
    }
    if (membre?.type === 'enum' && Array.isArray(membre.enum)) return membre.enum.indexOf(a as string) - membre.enum.indexOf(b as string);
    if (typeof a === 'boolean' || typeof a === 'number') return (a as number) < (b as number) ? -1 : (a as number) > (b as number) ? 1 : 0;
    return comparerTextes(String(a), String(b));
  };
  const sortie = [...pleines].sort(comparer);
  if (pleines.length !== presentes.length) sortie.push(null);
  return sortie;
}

/** Rang de couleur d'une valeur d'énumération (0 à 5, modulo 6), null pour une valeur vide ou inconnue. */
export function rangCouleur(code: unknown, codes: string[]): number | null {
  const i = typeof code === 'string' ? codes.indexOf(code) : -1;
  return i < 0 ? null : i % NOMBRE_COULEURS;
}

// ---------------------------------------------------------------- textes

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

export const nomDuJour = (jour: string): string => JOURS[jourDeSemaine(jour) - 1]!;
export const abregeDuJour = (jour: string): string => `${nomDuJour(jour).slice(0, 3)}.`;

/** « mercredi 6 janvier 2027 » (sans l'année : « mercredi 6 janvier »). */
export function jourEnToutesLettres(jour: string, avecAnnee = true): string {
  const d = lireDate(jour)!;
  return `${nomDuJour(jour)} ${d.jour === 1 ? '1er' : d.jour} ${MOIS[d.mois - 1]}${avecAnnee ? ` ${d.annee}` : ''}`;
}

/** Titre d'une période : « janvier 2027 », « semaine du 4 au 10 janvier 2027 ». */
export function titreDePeriode(vue: 'month' | 'week', { debut, fin }: Periode): string {
  const a = lireDate(debut)!;
  const b = lireDate(fin)!;
  if (vue === 'month') return `${MOIS[a.mois - 1]} ${a.annee}`;
  const jour = (d: { jour: number }) => (d.jour === 1 ? '1er' : String(d.jour));
  if (a.annee !== b.annee) return `semaine du ${jour(a)} ${MOIS[a.mois - 1]} ${a.annee} au ${jour(b)} ${MOIS[b.mois - 1]} ${b.annee}`;
  if (a.mois !== b.mois) return `semaine du ${jour(a)} ${MOIS[a.mois - 1]} au ${jour(b)} ${MOIS[b.mois - 1]} ${b.annee}`;
  return `semaine du ${jour(a)} au ${jour(b)} ${MOIS[b.mois - 1]} ${b.annee}`;
}

/** Période désignée par un jour : la période précédente ou suivante d'une vue. */
export function periodeVoisine(vue: 'month' | 'week', jour: string, sens: -1 | 1): string {
  return vue === 'week' ? ajouterJours(fenetre('week', jour).debut, 7 * sens) : ajouterMois(jour, sens);
}

/** Heure locale « HH:MM » d'un instant de l'API. */
export function heureLocale(instant: unknown, fuseau: string): string {
  return typeof instant === 'string' ? instantVersLocal(instant, fuseau)?.slice(11, 16) ?? '' : '';
}

/** Jour local d'un instant de l'API, ou la date elle-même. */
export function jourDeValeur(valeur: unknown, type: TypeDePeriode, fuseau: string): string | null {
  if (type === 'date') return typeof valeur === 'string' && lireDate(valeur) ? valeur : null;
  const ms = lireInstant(valeur);
  return ms === null ? null : jourLocal(ms, fuseau);
}
