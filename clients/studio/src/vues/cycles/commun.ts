// Ce que partagent la fiche, les panneaux et le schéma d'un cycle de vie : les fenêtres ouvertes.
import type { Element } from '../../api/types';
import { creerMagasin } from '../../magasin';

/** Fenêtre ouverte par-dessus la page. `cycle` : le cycle qu'on modifie. */
export type FenetreCycles =
  | { sorte: 'cycle'; module: string; entite?: string; fonctionnalite?: string }
  | { sorte: 'etat'; cycle: Element; depuis?: string }
  | { sorte: 'transition'; cycle: Element; de?: string; vers?: string }
  | { sorte: 'circuit'; cycle: Element; transition?: string }
  | { sorte: 'etape'; cycle: Element; circuit: string };
export const fenetre = creerMagasin<FenetreCycles | null>(null);
export const fermerFenetre = () => fenetre.poser(null);
