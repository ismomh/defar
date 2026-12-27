// Fenêtres de la page « Droits ».
import type { Element } from '../../api/types';
import { creerMagasin } from '../../magasin';

export type FenetreDroits = { sorte: 'role'; module: string } | { sorte: 'roleApplicatif' } | { sorte: 'acces'; role: Element } | { sorte: 'renommer'; role: Element; libelle: string };
export const fenetre = creerMagasin<FenetreDroits | null>(null);
export const fermerFenetre = () => fenetre.poser(null);
