// Ce que partagent la fiche, les panneaux et le schéma d'un cycle de vie : les fenêtres ouvertes.
import type { Element } from '../../api/types';
import { creerMagasin } from '../../magasin';

/** Fenêtre ouverte par-dessus la page. `cycle` : le cycle qu'on modifie. */
export type FenetreCycles =
  | { sorte: 'cycle'; module: string; entite?: string; fonctionnalite?: string }
  | { sorte: 'garder'; cycle: Element }
  | { sorte: 'etat'; cycle: Element }
  | { sorte: 'transition'; cycle: Element; de?: string; vers?: string; carte?: string | true }
  // Posés dans le dessin, près du bloc ou du trait nommé par `carte`, ou là où l'on a cliqué (Gestes.tsx).
  | { sorte: 'suivant'; cycle: Element; depuis?: string; carte: string | true }
  | { sorte: 'inserer' | 'nommer'; cycle: Element; transition: string; carte: string | true }
  | { sorte: 'circuit'; cycle: Element; transition?: string }
  | { sorte: 'prevenir'; cycle: Element; transition: string; position?: number }
  | { sorte: 'etape'; cycle: Element; circuit: string };
export const fenetre = creerMagasin<FenetreCycles | null>(null);
export const fermerFenetre = () => fenetre.poser(null);
