// Fenêtres de la page des fonctionnalités.
import type { Element } from '../../api/types';
import { creerMagasin } from '../../magasin';

export type FenetreRegles = { sorte: 'fonctionnalite'; module: string } | { sorte: 'menu' | 'dupliquer'; fonctionnalite: Element };
export const fenetre = creerMagasin<FenetreRegles | null>(null);
export const fermerFenetre = () => fenetre.poser(null);
