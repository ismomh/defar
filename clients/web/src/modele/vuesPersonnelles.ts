// Vue personnelle d'une liste : filtres et tri qu'une personne garde sous un nom, d'après une vue de l'écran
// (docs/conception-listes-avancees.md). Elle vit dans son navigateur et ne donne aucun droit.
import type { MetaApplication, Reference } from '../api/types';
import { conditionsDe, estSousGroupe, relireAvance, type FiltreAvance } from './filtreAvance';
import { filtreAdmis, versParametre, type Filtre } from './filtres';

export interface TriDeVue { chemin: string; ordre: 'ascend' | 'descend' }
/** Ce que la personne a changé d'une liste. */
export interface Reglages { filtres: Filtre[]; avance: FiltreAvance | null; tri: TriDeVue | null; groupe: string | null }
export interface VuePersonnelle extends Reglages {
  id: string;
  nom: string;
  /** Vue de l'écran dont elle garde la règle ; null : la première, ou une liste sans vues. */
  base: string | null;
}

export const VUES_AU_PLUS = 20;
export const NOM_AU_PLUS = 40;
export const SANS_REGLAGE: Reglages = { filtres: [], avance: null, tri: null, groupe: null };

/** Le nom d'un enregistrement lié n'est pas gardé : il est relu, avec les droits du moment. */
function anonyme(f: Filtre): Filtre {
  const un = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) && 'id' in v ? { id: (v as { id: string }).id } : v);
  return f.valeur === undefined ? f : { ...f, valeur: Array.isArray(f.valeur) ? f.valeur.map(un) : un(f.valeur) };
}
export const aGarder = ({ filtres, avance, tri, groupe }: Reglages): Reglages => ({
  filtres: filtres.map(anonyme),
  avance: avance && { lien: avance.lien, termes: avance.termes.map((t) => (estSousGroupe(t) ? { ...t, termes: t.termes.map(anonyme) } : anonyme(t))) },
  tri,
  groupe,
});

const ecrire = (r: Reglages): string => {
  const un = (f: Filtre) => [f.chemin, versParametre(f)[1]];
  return JSON.stringify([
    r.filtres.map(un).sort((a, b) => a[0]!.localeCompare(b[0]!)),
    r.avance && [r.avance.lien, r.avance.termes.map((t) => (estSousGroupe(t) ? [t.lien, t.termes.map(un)] : un(t)))],
    r.tri && [r.tri.chemin, r.tri.ordre],
    r.groupe,
  ]);
};
/** L'ordre des pastilles ne compte pas : il ne change pas la liste. */
export const memesReglages = (a: Reglages, b: Reglages): boolean => ecrire(a) === ecrire(b);

interface Admis { meta: MetaApplication; entite: Reference | null; chemins: string[]; triables: string[]; groupables: string[]; vues: string[] }

/**
 * Réglages qu'une vue gardée peut encore appliquer. `reduite` : une condition ou la vue de l'écran n'existe plus, si bien
 * que la liste peut montrer plus que son nom ne l'annonce ; la personne doit le savoir.
 */
export function reglagesDe({ meta, entite, chemins, triables, groupables, vues }: Admis, v: VuePersonnelle): Reglages & { base: string | null; reduite: boolean } {
  const filtres = v.filtres.filter((f, i) => filtreAdmis(meta, entite, chemins, f) && v.filtres.findIndex((x) => x.chemin === f.chemin) === i);
  const avance = relireAvance(meta, entite, chemins, v.avance);
  const base = v.base !== null && vues.includes(v.base) ? v.base : null;
  const nombre = (a: FiltreAvance | null) => (a ? conditionsDe(a).length : 0);
  return {
    filtres,
    avance,
    tri: v.tri && triables.includes(v.tri.chemin) ? v.tri : null,
    groupe: v.groupe !== null && groupables.includes(v.groupe) ? v.groupe : null,
    base,
    reduite: filtres.length < v.filtres.length || nombre(avance) < nombre(v.avance) || base !== v.base,
  };
}

const objet = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});

/** Relit les vues gardées dans le navigateur : leur forme seulement, le modèle les juge à l'emploi. */
export function relireVues(brut: unknown): VuePersonnelle[] {
  if (!Array.isArray(brut)) return [];
  const filtre = (x: unknown): x is Filtre => typeof objet(x).chemin === 'string' && typeof objet(x).operateur === 'string';
  const groupe = (x: unknown): boolean => { const { lien, termes } = objet(x); return (lien === 'et' || lien === 'ou') && Array.isArray(termes); };
  return brut.map(objet).flatMap((v): VuePersonnelle[] => {
    if (typeof v.id !== 'string' || typeof v.nom !== 'string' || !v.id || !v.nom || !Array.isArray(v.filtres) || !v.filtres.every(filtre)) return [];
    const avance = v.avance ?? null;
    if (avance !== null && !(groupe(avance) && (objet(avance).termes as unknown[]).every((t) => filtre(t) || (groupe(t) && (objet(t).termes as unknown[]).every(filtre))))) return [];
    const { chemin, ordre } = objet(v.tri);
    return [{ id: v.id, nom: v.nom.slice(0, NOM_AU_PLUS), base: typeof v.base === 'string' ? v.base : null, filtres: v.filtres, avance: avance as FiltreAvance | null, tri: typeof chemin === 'string' && (ordre === 'ascend' || ordre === 'descend') ? { chemin, ordre } : null, groupe: typeof v.groupe === 'string' ? v.groupe : null }];
  }).slice(0, VUES_AU_PLUS);
}
