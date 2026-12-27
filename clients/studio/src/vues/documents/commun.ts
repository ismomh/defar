// Fenêtres et lecture de l'aperçu des documents.
import { useQuery } from '@tanstack/react-query';
import { appeler } from '../../api/client';
import type { Fiche } from '../../api/types';
import { creerMagasin } from '../../magasin';

export type FenetreDocuments = { sorte: 'creer'; module: string } | { sorte: 'gabarit'; module: string; nom: string; citee: string } | { sorte: 'produire'; document: Fiche };
export const fenetre = creerMagasin<FenetreDocuments | null>(null);
export const fermerFenetre = () => fenetre.poser(null);

export interface Choix { scenario?: string; persona?: string }
export const cleApercu = (d: Fiche, c: Choix) => ['documents', 'apercu', d.module, d.nom, c.scenario ?? null, c.persona ?? null, d.empreinte];
export const parametresApercu = (d: Fiche, c: Record<string, string | undefined>) => new URLSearchParams({ module: d.module!, nom: d.nom!, ...Object.fromEntries(Object.entries(c).filter(([, v]) => v) as [string, string][]) });
/** Document rendu par le moteur de référence à la fin d'un scénario, pour une personne. */
export const useApercu = (d: Fiche, c: Choix) => useQuery({ queryKey: cleApercu(d, c), queryFn: () => appeler<any>('GET', `/api/documents/apercu?${parametresApercu(d, { ...c })}`), placeholderData: (avant: any, q) => (q?.queryKey[3] === d.nom && q?.queryKey[2] === d.module ? avant : undefined) });
