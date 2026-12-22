// Préférences d'apparence de l'utilisateur : thème, densité, menu replié. Gardées dans le navigateur, par
// application et par utilisateur ; jamais une valeur de donnée (décision DT-5).
import { useSyncExternalStore } from 'react';
import type { Densite, Theme } from './jetons';

export type ThemeChoisi = Theme | 'systeme';
export interface Apparence { theme: ThemeChoisi; densite: Densite; menuReplie: boolean }

export const APPARENCE_PAR_DEFAUT: Apparence = { theme: 'systeme', densite: 'compacte', menuReplie: false };

const cleDeStockage = (application: string, utilisateur: string | null): string => `defar:${application}:${utilisateur ?? ''}:apparence`;

/** Relit des préférences gardées : tout ce qui n'est pas reconnu revient au défaut, sans rien dire. */
export function relireApparence(brut: string | null): Apparence {
  let lu: Partial<Record<keyof Apparence, unknown>> = {};
  try {
    const v: unknown = JSON.parse(brut ?? '{}');
    if (v && typeof v === 'object') lu = v;
  } catch { /* préférences illisibles : défaut */ }
  return {
    theme: lu.theme === 'clair' || lu.theme === 'sombre' || lu.theme === 'systeme' ? lu.theme : APPARENCE_PAR_DEFAUT.theme,
    densite: lu.densite === 'compacte' || lu.densite === 'confortable' ? lu.densite : APPARENCE_PAR_DEFAUT.densite,
    menuReplie: lu.menuReplie === true,
  };
}

let application = '';
let utilisateur: string | null = null;
let courante = APPARENCE_PAR_DEFAUT;
const abonnes = new Set<() => void>();
const prevenir = () => { for (const f of abonnes) f(); };

export const apparence = {
  lire: (): Apparence => courante,
  /** Change d'utilisateur (null : personne n'est connecté, la dernière apparence choisie sur ce poste reste). */
  pour(nom: string, cle: string | null): void {
    application = nom;
    utilisateur = cle;
    let brut: string | null = null;
    try { brut = window.localStorage.getItem(cleDeStockage(nom, cle)); } catch { /* stockage refusé par le navigateur */ }
    courante = relireApparence(brut);
    prevenir();
  },
  changer(changement: Partial<Apparence>): void {
    courante = { ...courante, ...changement };
    try {
      const ecrit = JSON.stringify(courante);
      window.localStorage.setItem(cleDeStockage(application, utilisateur), ecrit);
      // La page de connexion reprend la dernière apparence choisie sur ce poste.
      window.localStorage.setItem(cleDeStockage(application, null), ecrit);
    } catch { /* stockage refusé : la préférence vaut pour cette visite */ }
    prevenir();
  },
  abonner(f: () => void): () => void {
    abonnes.add(f);
    return () => { abonnes.delete(f); };
  },
};

export const useApparence = (): Apparence => useSyncExternalStore(apparence.abonner, apparence.lire);

/** Une requête média est-elle vraie ? Suit les changements (largeur, thème du système, impression). */
export function useMedia(requete: string): boolean {
  return useSyncExternalStore(
    (f) => {
      const m = window.matchMedia(requete);
      m.addEventListener('change', f);
      return () => m.removeEventListener('change', f);
    },
    () => window.matchMedia(requete).matches,
  );
}

/** Thème à dessiner : le choix de l'utilisateur, à défaut celui du système ; toujours clair à l'impression. */
export function useThemeEffectif(): Theme {
  const { theme } = useApparence();
  const systemeSombre = useMedia('(prefers-color-scheme: dark)');
  const impression = useMedia('print');
  if (impression) return 'clair';
  return theme === 'systeme' ? (systemeSombre ? 'sombre' : 'clair') : theme;
}
