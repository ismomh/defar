// Fenêtres et essai des reprises de données.
import { useQuery } from '@tanstack/react-query';
import { appeler } from '../../api/client';
import type { Element, Fiche } from '../../api/types';
import { creerMagasin } from '../../magasin';

export type FenetreReprises = { sorte: 'creer' | 'fichier'; module: string } | { sorte: 'fixer'; reprise: Fiche; membre: string | null } | { sorte: 'lier'; reprise: Fiche } | { sorte: 'renommer'; reprise: Element; libelle: string };
export const fenetre = creerMagasin<FenetreReprises | null>(null);
export const fermerFenetre = () => fenetre.poser(null);
/** Fichier d'essai contrôlé à blanc par le moteur de référence : inventaire de ses colonnes et compte rendu. */
export const useEssai = (d: Fiche, fichier: string | null) => useQuery({ queryKey: ['reprises', 'essai', d.module, d.nom, fichier, d.empreinte], queryFn: () => appeler<any>('GET', `/api/reprises/essai?${new URLSearchParams({ module: d.module!, nom: d.nom!, ...(fichier ? { fichier } : {}) })}`), placeholderData: (avant: any, q) => (q?.queryKey[3] === d.nom && q?.queryKey[2] === d.module ? avant : undefined) });
