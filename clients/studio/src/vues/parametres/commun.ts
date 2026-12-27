// Fenêtre de création d'un paramètre, ouverte depuis la page ou la recherche.
import { creerMagasin } from '../../magasin';

export const fenetre = creerMagasin<{ module: string } | null>(null);
