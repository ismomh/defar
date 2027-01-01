// Fenêtres de la page « Droits ».
import type { Element } from '../../api/types';
import { creerMagasin } from '../../magasin';

export type FenetreDroits = { sorte: 'role'; module: string; /** Rôle dont copier les droits. */ copie?: string } | { sorte: 'roleApplicatif'; /** Rôle de module qu'il réunit d'abord : le nouveau rôle en reprend le nom. */ depuis?: { cle: string; label: string } } | { sorte: 'acces'; role: Element } | { sorte: 'plusieurs'; module: string } | { sorte: 'renommer'; role: Element; libelle: string };
export const fenetre = creerMagasin<FenetreDroits | null>(null);
export const fermerFenetre = () => fenetre.poser(null);
