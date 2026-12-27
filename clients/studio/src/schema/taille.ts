// Taille d'un bloc de schéma, calculée de son contenu, sans la bibliothèque de disposition.
import type { NoeudSchema } from './types';

export const LARGEUR = 208;
const LIGNE = 24;
/** Taille d'un nœud, calculée de son contenu : la disposition et l'image exportée la partagent. */
export function tailleDe(n: NoeudSchema): { width: number; height: number } {
  if (n.forme === 'etat' || n.forme === 'fin' || n.forme === 'depart') return { width: Math.max(120, Math.min(LARGEUR, 38 + n.titre.length * 10), Math.min(LARGEUR, 36 + (n.detail?.length ?? 0) * 6.4)), height: n.detail || n.marque ? 56 : 38 };
  return { width: n.largeur ?? LARGEUR, height: 38 + (n.detail || n.marque ? 19 : 0) + (n.lignes?.length || n.saisie ? ((n.lignes?.length ?? 0) + (n.saisie ? 1 : 0)) * LIGNE + 9 : 0) };
}
