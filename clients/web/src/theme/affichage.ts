// Préférences d'affichage des listes : où s'ouvre une fiche, à quelle largeur, et les colonnes du tableau. Gardées dans le navigateur, par
// application, par utilisateur et par écran (décision DT-5). Seule une vue personnelle, que la personne enregistre
// elle-même, porte des valeurs : celles de ses filtres.
import { useSyncExternalStore } from 'react';
import type { Reference } from '../api/types';
import { relireVues, type VuePersonnelle } from '../modele/vuesPersonnelles';

/** Où s'ouvre la fiche d'une ligne. La pleine page n'en est pas un : c'est l'adresse propre de l'enregistrement. */
export type Conteneur = 'cote' | 'partage' | 'centre';
export const CONTENEURS: readonly Conteneur[] = ['cote', 'partage', 'centre'];
export type LargeurReglee = 'largeurDuPanneau' | 'largeurPartagee';

/** Colonnes d'un tableau, désignées par leur chemin dans le modèle : seuls les écarts à l'ordre de l'écran sont gardés. */
export interface ColonnesReglees {
  /** Ordre choisi ; vide : celui de l'écran. */
  ordre: string[];
  masquees: string[];
  /** Largeur en pixels des colonnes tirées. */
  largeurs: Record<string, number>;
}
/** Vue personnelle, avec ses colonnes : elle a les siennes. */
export type VueGardee = VuePersonnelle & { colonnes?: ColonnesReglees };
/** `conteneur` absent : la personne n'a rien choisi, l'écran propose (attribut open du modèle). */
export interface AffichageDEcran { conteneur?: Conteneur; colonnes?: ColonnesReglees; vues?: VueGardee[] }
export interface Affichage {
  /** Largeur du panneau latéral, en pixels ; null : celle que la page propose. */
  largeurDuPanneau: number | null;
  /** Largeur de la fiche en vue partagée, liste ou maître-détail ; null : celle que la page propose. */
  largeurPartagee: number | null;
  ecrans: Record<Reference, AffichageDEcran>;
}

export const LARGEUR_MINIMALE = 400;
export const LARGEUR_DE_COLONNE = { min: 72, max: 800 };
export const COLONNES_DE_L_ECRAN: ColonnesReglees = { ordre: [], masquees: [], largeurs: {} };
const ECRAN_PAR_DEFAUT: AffichageDEcran = {};
const PAR_DEFAUT: Affichage = { largeurDuPanneau: null, largeurPartagee: null, ecrans: {} };

const objet = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});

function relireColonnes(v: unknown): ColonnesReglees | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const lu = objet(v);
  const chemins = (l: unknown) => (Array.isArray(l) ? [...new Set(l.filter((c): c is string => typeof c === 'string'))] : []);
  const largeurs = Object.entries(objet(lu.largeurs)).filter((e): e is [string, number] => typeof e[1] === 'number' && e[1] >= LARGEUR_DE_COLONNE.min && e[1] <= LARGEUR_DE_COLONNE.max);
  return { ordre: chemins(lu.ordre), masquees: chemins(lu.masquees), largeurs: Object.fromEntries(largeurs) };
}

/** Relit des préférences gardées : tout ce qui n'est pas reconnu revient au défaut, sans rien dire. */
export function relireAffichage(brut: string | null): Affichage {
  let lu: Record<string, unknown> = {};
  try { lu = objet(JSON.parse(brut ?? '{}')); } catch { /* préférences illisibles : défaut */ }
  const largeur = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= LARGEUR_MINIMALE ? Math.round(v) : null);
  const ecrans: Affichage['ecrans'] = {};
  for (const [ref, v] of Object.entries(objet(lu.ecrans))) {
    const conteneur = CONTENEURS.find((c) => c === objet(v).conteneur);
    const colonnes = relireColonnes(objet(v).colonnes);
    const gardees = objet(v).vues;
    const vues = relireVues(gardees).map((vue): VueGardee => {
      const siennes = relireColonnes(objet((gardees as unknown[]).find((x) => objet(x).id === vue.id)).colonnes);
      return siennes ? { ...vue, colonnes: siennes } : vue;
    });
    if (conteneur || colonnes || vues.length) ecrans[ref] = { ...(conteneur ? { conteneur } : {}), ...(colonnes ? { colonnes } : {}), ...(vues.length ? { vues } : {}) };
  }
  return { largeurDuPanneau: largeur(lu.largeurDuPanneau), largeurPartagee: largeur(lu.largeurPartagee), ecrans };
}

let cleDeStockage = '';
let courant = PAR_DEFAUT;
const abonnes = new Set<() => void>();

const garder = (suivant: Affichage) => {
  courant = suivant;
  try { window.localStorage.setItem(cleDeStockage, JSON.stringify(courant)); } catch { /* stockage refusé : la préférence vaut pour cette visite */ }
  for (const f of abonnes) f();
};

export const affichage = {
  lire: (): Affichage => courant,
  pour(application: string, utilisateur: string | null): void {
    cleDeStockage = `defar:${application}:${utilisateur ?? ''}:affichage`;
    let brut: string | null = null;
    try { brut = window.localStorage.getItem(cleDeStockage); } catch { /* stockage refusé par le navigateur */ }
    courant = relireAffichage(brut);
    for (const f of abonnes) f();
  },
  changerLEcran(ref: Reference, changement: Partial<AffichageDEcran>): void {
    garder({ ...courant, ecrans: { ...courant.ecrans, [ref]: { ...courant.ecrans[ref], ...changement } } });
  },
  /** Ajoute une vue personnelle, ou change celle qui porte cet identifiant. */
  garderLaVue(ref: Reference, vue: VueGardee): void {
    const vues = courant.ecrans[ref]?.vues ?? [];
    affichage.changerLEcran(ref, { vues: vues.some((v) => v.id === vue.id) ? vues.map((v) => (v.id === vue.id ? vue : v)) : [...vues, vue] });
  },
  retirerLaVue(ref: Reference, id: string): void {
    affichage.changerLEcran(ref, { vues: courant.ecrans[ref]?.vues?.filter((v) => v.id !== id) });
  },
  changerLaLargeur(sorte: LargeurReglee, largeur: number): void {
    garder({ ...courant, [sorte]: Math.round(largeur) });
  },
  abonner(f: () => void): () => void {
    abonnes.add(f);
    return () => { abonnes.delete(f); };
  },
};

export const useAffichage = (): Affichage => useSyncExternalStore(affichage.abonner, affichage.lire);
export const useAffichageDEcran = (ref: Reference): AffichageDEcran => useAffichage().ecrans[ref] ?? ECRAN_PAR_DEFAUT;
