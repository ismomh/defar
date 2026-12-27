// Page « Application » : fenêtre ouverte et calculs partagés.
import type { Construite } from '../../api/saisies';
import type { Element, Fiche } from '../../api/types';
import { creerMagasin } from '../../magasin';

export const APPLICATION: Element = { sorte: 'application' };
export type FenetreApplication = { sorte: 'module' } | { sorte: 'catalogue' } | { sorte: 'groupe' } | { sorte: 'connexion' } | { sorte: 'entree'; groupe: string } | { sorte: 'capacite'; capacite: string };
export const fenetre = creerMagasin<FenetreApplication | null>(null);
export const fermerFenetre = () => fenetre.poser(null);

/** Modules du projet qui n'ont pas encore tout ce que fournit un module du catalogue. */
export const modulesSans = (f: Fiche, nom: string, elements: string[]): any[] => f.modules.filter((m: any) => { const u = m.utilise.find((x: any) => x.module === nom); return !u || elements.some((e) => !u.elements.includes(e)); });

export const etatCapacite = (c: { verifiee?: boolean; activee?: boolean; level?: string }) => (!c.verifiee ? 'Déclarée, non vérifiée' : c.level === 'core' ? 'Toujours présente' : c.activee ? 'Activée' : 'Non activée');

/** Entrées d'un groupe du menu après un geste, sur la fiche que la page tient au moment de partir. */
export function apresGeste(f: Fiche | undefined, groupe: string, entree: string, geste: 'monter' | 'descendre' | 'retirer'): Construite {
  const items = [...(f?.menu?.find((g: any) => g.groupe === groupe)?.entrees ?? [])];
  const i = items.indexOf(entree);
  if (i < 0) return { erreur: 'cette entrée n\'est plus dans le groupe' };
  items.splice(i, 1);
  if (geste !== 'retirer') items.splice(Math.max(0, geste === 'monter' ? i - 1 : i + 1), 0, entree);
  return { op: 'modifierGroupeMenu', groupe, changements: { items } };
}
