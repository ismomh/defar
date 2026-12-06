// Agrégats servis par l'API (docs/contrat-api.md, « Agrégat ») : mise en forme des cellules selon le
// type décrit par le serveur, et passage des rangées aux données d'un graphique (second regroupement
// = séries).
import type { Agregat, ColonneDAgregat, Membre, MetaApplication } from '../api/types';
import { formaterDate } from '../formats/dates';
import { formaterNombre } from '../formats/nombres';
import type { DonneesDeGraphique } from '../rendu/graphique';
import { texteDeValeur, type Regionalisation } from './valeurs';

/** Libellé d'un groupe vide. */
export const NON_RENSEIGNE = 'Non renseigné';

const estNombre = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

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

/** Texte d'une cellule d'agrégat : groupe vide « Non renseigné », mesure vide « — ». */
export function texteDeCellule(meta: MetaApplication, col: ColonneDAgregat, valeur: unknown, region: Regionalisation): string {
  if (valeur === null || valeur === undefined || valeur === '') return col.kind === 'group' ? NON_RENSEIGNE : '—';
  if (col.granularity && typeof valeur === 'string') return texteDePeriode(col.granularity, valeur, region.langue);
  if (col.type === 'decimal' && estNombre(valeur)) return formaterNombre(valeur, region.langue, col.scale);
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
    if (!categories.some((x) => x.cle === c)) categories.push({ cle: c, texte: texteDeCellule(meta, premier, rangee[premier.key], region) });
    const s = second ? cleDeGroupe(rangee[second.key]) : '';
    if (!series.some((x) => x.cle === s)) series.push({ cle: s, texte: second ? texteDeCellule(meta, second, rangee[second.key], region) : mesure.label, valeur: second ? rangee[second.key] : null });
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
