// Filtre avancé d'une liste : des conditions liées par ET ou par OU, avec un seul niveau de sous-groupes, assez pour
// « A et (B ou C) » et encore lisible en une phrase (docs/conception-listes-avancees.md). Il s'ajoute par ET aux
// filtres en pastilles, à la vue et aux droits : il ne fait que restreindre.
import type { MetaApplication, Reference } from '../api/types';
import { estComplet, expressionDuFiltre, filtreAdmis, lireParametre, operateursDe, sorteDeFiltre, vaDansLAdresse, versParametre, type Filtre } from './filtres';
import { resoudreChemin } from './modele';

export type Lien = 'et' | 'ou';
export interface SousGroupe { lien: Lien; termes: Filtre[] }
export interface FiltreAvance { lien: Lien; termes: (Filtre | SousGroupe)[] }

export const CONDITIONS_AU_PLUS = 20;
export const SOUS_GROUPES_AU_PLUS = 5;

export const estSousGroupe = (t: Filtre | SousGroupe): t is SousGroupe => 'termes' in t;
export const conditionsDe = (a: FiltreAvance): Filtre[] => a.termes.flatMap((t): Filtre[] => (estSousGroupe(t) ? t.termes : [t]));

/** Le filtre sans ce qui reste à remplir, et sans groupe vide ; null s'il ne dit plus rien. */
export function sansIncomplets(a: FiltreAvance): FiltreAvance | null {
  const termes = a.termes.flatMap((t): (Filtre | SousGroupe)[] => {
    if (!estSousGroupe(t)) return estComplet(t) ? [t] : [];
    const complets = t.termes.filter(estComplet);
    return complets.length ? [{ ...t, termes: complets }] : [];
  });
  return termes.length ? { lien: a.lien, termes } : null;
}

/** Première condition proposée : un code (l'état, souvent), à défaut le premier champ. */
export function conditionInitiale(meta: MetaApplication, entite: Reference | null, chemins: string[]): Filtre | null {
  const sorte = (chemin: string) => sorteDeFiltre(meta, resoudreChemin(meta, entite, chemin).membre);
  const chemin = chemins.find((c) => sorte(c) === 'enumeration') ?? chemins[0];
  return chemin === undefined ? null : { chemin, operateur: operateursDe(sorte(chemin)!)[0]! };
}

export function expressionAvancee(meta: MetaApplication, entite: Reference | null, a: FiltreAvance | null, contexte: { fuseau: string; aujourdhui: string }): unknown {
  if (!a) return null;
  const lier = (lien: Lien, termes: unknown[]): unknown => {
    const presents = termes.filter((t) => t !== null);
    return presents.length === 0 ? null : presents.length === 1 ? presents[0] : { [lien === 'et' ? 'and' : 'or']: presents };
  };
  const une = (f: Filtre) => expressionDuFiltre(f, resoudreChemin(meta, entite, f.chemin).membre, contexte);
  return lier(a.lien, a.termes.map((t) => (estSousGroupe(t) ? lier(t.lien, t.termes.map(une)) : une(t))));
}

/** Relit un filtre gardé hors de la page (historique, vue enregistrée) : ce que le modèle n'admet plus est retiré. */
export function relireAvance(meta: MetaApplication, entite: Reference | null, chemins: string[], brut: unknown): FiltreAvance | null {
  const lire = (x: unknown): { lien: Lien; termes: unknown[] } | null => {
    if (!x || typeof x !== 'object') return null;
    const { lien, termes } = x as { lien?: unknown; termes?: unknown };
    return (lien === 'et' || lien === 'ou') && Array.isArray(termes) ? { lien, termes } : null;
  };
  const une = (x: unknown): Filtre[] => (filtreAdmis(meta, entite, chemins, x) ? [x] : []);
  const racine = lire(brut);
  return racine && borner(sansIncomplets({
    lien: racine.lien,
    termes: racine.termes.flatMap((t): (Filtre | SousGroupe)[] => {
      const groupe = lire(t);
      return groupe ? [{ lien: groupe.lien, termes: groupe.termes.flatMap(une) }] : une(t);
    }),
  }));
}

/** Un filtre fabriqué à la main dans une adresse ne dépasse pas ce que l'éditeur permet : il est ignoré en entier. */
const borner = (a: FiltreAvance | null): FiltreAvance | null =>
  (a && conditionsDe(a).length <= CONDITIONS_AU_PLUS && a.termes.filter(estSousGroupe).length <= SOUS_GROUPES_AU_PLUS ? a : null);

// ---------------------------------------------------------------- adresse

/** Paramètre d'adresse du filtre avancé. */
export const PARAMETRE_AVANCE = 'fa';

/** Écriture dans l'adresse, ou null si une condition porte une saisie libre : le filtre entier reste alors hors de l'adresse. */
export function avanceVersLAdresse(meta: MetaApplication, entite: Reference | null, a: FiltreAvance): string | null {
  if (!conditionsDe(a).every((f) => vaDansLAdresse(f, resoudreChemin(meta, entite, f.chemin).membre, meta))) return null;
  const une = (f: Filtre) => `${f.chemin}=${versParametre(f)[1]}`;
  return JSON.stringify([a.lien, ...a.termes.map((t) => (estSousGroupe(t) ? [t.lien, ...t.termes.map(une)] : une(t)))]);
}

export function avanceDepuisLAdresse(meta: MetaApplication, entite: Reference | null, chemins: string[], brut: string | null): FiltreAvance | null {
  if (!brut) return null;
  let lu: unknown;
  try { lu = JSON.parse(brut); } catch { return null; }
  const une = (x: unknown): Filtre | null => {
    if (typeof x !== 'string') return null;
    const i = x.indexOf('=');
    return i < 1 ? null : lireParametre(meta, entite, chemins, x.slice(0, i), x.slice(i + 1));
  };
  if (!Array.isArray(lu)) return null;
  const [lien, ...termes] = lu as unknown[];
  return relireAvance(meta, entite, chemins, { lien, termes: termes.map((t) => (Array.isArray(t) ? { lien: t[0], termes: t.slice(1).map(une) } : une(t))) });
}
