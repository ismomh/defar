// Dossiers ouverts récemment, proposés par la fenêtre « Aller à » (docs/conception-listes-avancees.md). Leurs titres sont
// des données : ils ne vivent que dans l'onglet, pour une seule personne, et disparaissent à sa déconnexion.
import type { Reference } from '../api/types';

export interface DossierRecent {
  entite: Reference;
  id: string;
  titre: string;
  /** Écran de l'adresse : la liste, si la fiche s'est ouverte à côté d'elle. */
  ecran: Reference;
  aCote: boolean;
  etat: { attribut: string; code: string } | null;
}

export const RECENTS_AU_PLUS = 10;

const texte = (v: unknown): v is string => typeof v === 'string' && v !== '';
const memeDossier = (a: Pick<DossierRecent, 'entite' | 'id'>, b: Pick<DossierRecent, 'entite' | 'id'>): boolean => a.entite === b.entite && a.id === b.id;

/** Relit ce que l'onglet a gardé ; rien d'une autre personne. */
export function relireRecents(brut: string | null, utilisateur: string): DossierRecent[] {
  try {
    const lu = JSON.parse(brut ?? 'null') as { utilisateur?: unknown; dossiers?: unknown } | null;
    if (lu?.utilisateur !== utilisateur || !Array.isArray(lu.dossiers)) return [];
    return (lu.dossiers as Partial<DossierRecent>[]).flatMap((d): DossierRecent[] => {
      if (!d || !texte(d.entite) || !texte(d.id) || !texte(d.titre) || !texte(d.ecran)) return [];
      const etat = d.etat && texte(d.etat.attribut) && texte(d.etat.code) ? { attribut: d.etat.attribut, code: d.etat.code } : null;
      return [{ entite: d.entite, id: d.id, titre: d.titre, ecran: d.ecran, aCote: d.aCote === true, etat }];
    }).slice(0, RECENTS_AU_PLUS);
  } catch { return []; }
}

let cleDeStockage = '';
let utilisateur: string | null = null;
let dossiers: DossierRecent[] = [];

const garder = (suivants: DossierRecent[]): void => {
  dossiers = suivants;
  try { window.sessionStorage.setItem(cleDeStockage, JSON.stringify({ utilisateur, dossiers })); } catch { /* stockage refusé : ils valent jusqu'au prochain chargement */ }
};

export const dossiersRecents = {
  lire: (): readonly DossierRecent[] => dossiers,
  /** À chaque changement d'utilisateur ; personne de connecté, ou une autre personne : tout est effacé. */
  pour(application: string, personne: string | null): void {
    cleDeStockage = `defar:${application}:recents`;
    utilisateur = personne;
    try {
      dossiers = personne === null ? [] : relireRecents(window.sessionStorage.getItem(cleDeStockage), personne);
      if (dossiers.length === 0) window.sessionStorage.removeItem(cleDeStockage);
    } catch { dossiers = []; }
  },
  /** Le dossier ouvert passe en tête, avec son titre et son état du moment. */
  retenir(dossier: DossierRecent): void {
    if (utilisateur === null) return;
    garder([dossier, ...dossiers.filter((d) => !memeDossier(d, dossier))].slice(0, RECENTS_AU_PLUS));
  },
  oublier(entite: Reference, id: string): void {
    if (dossiers.some((d) => memeDossier(d, { entite, id }))) garder(dossiers.filter((d) => !memeDossier(d, { entite, id })));
  },
};
