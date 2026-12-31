// Agrégats servis par l'API (docs/contrat-api.md, « Agrégat ») : mise en forme des cellules selon le
// type décrit par le serveur, et passage des rangées aux données d'un graphique (second regroupement
// = séries).
import type { Agregat, ColonneDAgregat, Membre, MetaApplication, Reference } from '../api/types';
import { formaterDate } from '../formats/dates';
import { decimalesDeDevise, formaterMontant, formaterNombre } from '../formats/nombres';
import type { DonneesDeGraphique } from '../rendu/graphique';
import { resoudreChemin } from './modele';
import { texteDeValeur, type Regionalisation } from './valeurs';

/** Libellé d'un groupe vide. */
export const NON_RENSEIGNE = 'Non renseigné';

const estNombre = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Source des délais : une rangée comptée par étape décidée (docs/contrat-api.md, « Délais par étape »). */
export const SOURCE_DES_ETAPES = 'steps';

const membreDEtape = (label: string, type: string, plus: object = {}): Membre => ({ kind: 'attribute', type, label, ...plus }) as unknown as Membre;
const MEMBRES_DES_ETAPES: Record<string, Membre> = {
  step: membreDEtape('Étape', 'text'),
  circuit: membreDEtape('Circuit', 'text'),
  outcome: membreDEtape('Décision', 'text'),
  round: membreDEtape('Tour', 'integer'),
  openedAt: membreDEtape('Attendue depuis', 'datetime'),
  decidedAt: membreDEtape('Décidée le', 'datetime'),
  duration: membreDEtape('Délai', 'decimal', { scale: 2 }),
};

/** Métadonnées vues par un composant agrégé : avec la source des étapes, son entité porte aussi les membres d'une étape. */
export function metaDeLaSource(meta: MetaApplication, entite: Reference | null, source: string | undefined): MetaApplication {
  const e = entite ? meta.entities[entite] : undefined;
  if (source !== SOURCE_DES_ETAPES || !entite || !e) return meta;
  return { ...meta, entities: { ...meta.entities, [entite]: { ...e, members: { ...e.members, ...MEMBRES_DES_ETAPES } } } };
}

/** Durée en heures : « 45 min », « 5 h 30 », « 3 j 4 h » (un jour y vaut 24 heures, comme les échéances des étapes). */
export function texteDeDuree(heures: number): string {
  const minutes = Math.round(heures * 60);
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${String(minutes % 60).padStart(2, '0')}` : ''}`;
  const h = Math.round(minutes / 60);
  return `${Math.floor(h / 24)} j${h % 24 ? ` ${h % 24} h` : ''}`;
}

/** Membre équivalent à une colonne, pour reprendre la mise en forme des valeurs d'enregistrement. */
function membreDe(col: ColonneDAgregat): Membre {
  return {
    kind: col.type === 'relation' ? 'relation' : 'attribute',
    type: col.type === 'relation' ? undefined : col.type,
    enum: col.enum,
    currency: col.currency,
    scale: col.scale,
    target: col.target,
    label: col.label,
  } as unknown as Membre;
}

/**
 * Montant d'un agrégat, écrit comme dans une liste. Le serveur sert toujours une échelle, deux décimales pour un montant qui
 * n'en déclare pas : elle borne l'écriture, elle ne l'impose que si le modèle la déclare (« 6 000 000 F CFA », et
 * « 21 476,55 F CFA » s'il y a des centimes). Une moyenne garde deux décimales au plus.
 */
function texteDeMontant(meta: MetaApplication, entite: Reference | null, col: ColonneDAgregat, valeur: number, region: Regionalisation): string {
  const devise = col.currency ?? region.devise;
  const declaree = entite && col.path ? resoudreChemin(meta, entite, col.path).membre?.scale : undefined;
  if (declaree !== undefined && col.function !== 'avg') return formaterMontant(valeur, devise, region.langue, declaree);
  return formaterMontant(valeur, devise, region.langue, undefined, decimalesDAgregat(col, devise));
}

/** Décimales au plus d'une mesure : l'échelle servie, sauf la moyenne d'un montant, à deux (ou à celles de sa devise). */
export const decimalesDAgregat = (col: ColonneDAgregat, devise: string | null | undefined): number | undefined =>
  (col.type === 'amount' && col.function === 'avg' ? Math.max(2, decimalesDeDevise(col.currency ?? devise)) : col.scale ?? (col.type === 'integer' ? 0 : undefined));

/** Période d'un regroupement par granularité : « 2027 », « février 2027 », « 03/02/2027 ». */
export function texteDePeriode(granularite: string, valeur: string, langue: string): string {
  if (granularite === 'month') {
    const m = /^(\d{4})-(\d{2})$/.exec(valeur);
    if (!m) return valeur;
    return new Intl.DateTimeFormat(langue, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1)));
  }
  if (granularite === 'day') return formaterDate(valeur) || valeur;
  return valeur;
}

/** Texte d'une cellule d'agrégat : groupe vide « Non renseigné », mesure vide « — ». `entite` : celle de l'agrégat, pour lire ce que le modèle déclare. */
export function texteDeCellule(meta: MetaApplication, col: ColonneDAgregat, valeur: unknown, region: Regionalisation, entite: Reference | null = null): string {
  if (valeur === null || valeur === undefined || valeur === '') return col.kind === 'group' ? NON_RENSEIGNE : '—';
  if (col.granularity && typeof valeur === 'string') return texteDePeriode(col.granularity, valeur, region.langue);
  if (col.unit === 'hours' && estNombre(valeur)) return texteDeDuree(valeur);
  if (col.type === 'decimal' && estNombre(valeur)) return formaterNombre(valeur, region.langue, col.scale);
  if (col.type === 'amount' && estNombre(valeur)) return texteDeMontant(meta, entite, col, valeur, region);
  return texteDeValeur(meta, membreDe(col), valeur, region) || '—';
}

/** Les colonnes numériques s'alignent à droite. */
export const estNumerique = (col: ColonneDAgregat): boolean => ['integer', 'decimal', 'amount'].includes(col.type);

/** Clé d'égalité d'une valeur de groupe (une relation compte par son identifiant). */
export function cleDeGroupe(valeur: unknown): string {
  if (valeur !== null && typeof valeur === 'object' && 'id' in (valeur as Record<string, unknown>)) return `#${String((valeur as { id: unknown }).id)}`;
  return JSON.stringify(valeur ?? null);
}

/**
 * Données d'un graphique : le premier regroupement donne les catégories, le second (s'il y en a un) les
 * séries, la mesure unique les valeurs. Catégories et séries gardent l'ordre des rangées ; les séries
 * d'une énumération suivent l'ordre de sa déclaration. Une mesure vide vaut zéro.
 */
export function donneesDeGraphique(meta: MetaApplication, agregat: Agregat, region: Regionalisation, nomsDesSeries: string[] = []): DonneesDeGraphique {
  const groupes = agregat.columns.filter((c) => c.kind === 'group');
  const mesure = agregat.columns.find((c) => c.kind === 'measure');
  const [premier, second] = groupes;
  if (!premier || !mesure) return { categories: [], series: [], valeurs: [] };
  const categories: { cle: string; texte: string }[] = [];
  const series: { cle: string; texte: string; valeur: unknown }[] = [];
  const valeurs = new Map<string, number>();
  for (const rangee of agregat.rows) {
    const c = cleDeGroupe(rangee[premier.key]);
    if (!categories.some((x) => x.cle === c)) categories.push({ cle: c, texte: texteDeCellule(meta, premier, rangee[premier.key], region, agregat.entity) });
    const s = second ? cleDeGroupe(rangee[second.key]) : '';
    if (!series.some((x) => x.cle === s)) series.push({ cle: s, texte: second ? texteDeCellule(meta, second, rangee[second.key], region, agregat.entity) : mesure.label, valeur: second ? rangee[second.key] : null });
    const v = rangee[mesure.key];
    valeurs.set(`${c}|${s}`, estNombre(v) ? v : 0);
  }
  if (second?.type === 'enum' && second.enum) {
    const ordre = (meta.enums[second.enum]?.values ?? []).map((v) => v.code);
    const rang = (v: unknown) => (typeof v === 'string' && ordre.includes(v) ? ordre.indexOf(v) : v === null || v === undefined ? Infinity : ordre.length);
    series.sort((a, b) => rang(a.valeur) - rang(b.valeur));
  }
  return {
    categories: categories.map((c) => c.texte),
    series: series.map((s, i) => nomsDesSeries[i] ?? s.texte),
    valeurs: categories.map((c) => series.map((s) => valeurs.get(`${c.cle}|${s.cle}`) ?? 0)),
  };
}
