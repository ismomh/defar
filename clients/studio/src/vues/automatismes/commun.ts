// Ce que partagent la chaîne, la liste, les fiches et les panneaux des automatismes : lectures et fenêtre.
import { useQuery } from '@tanstack/react-query';
import { appeler } from '../../api/client';
import { useFiche } from '../../api/requetes';
import type { Element } from '../../api/types';
import { creerMagasin } from '../../magasin';
import type { Chaine } from '../../metier/automatismes';

export const useChaine = (module: string | null | undefined) => useQuery({ queryKey: ['schema', 'automatismes', module], queryFn: () => appeler<Chaine>('GET', `/api/modele/schema?vue=automatismes&module=${encodeURIComponent(module!)}`), enabled: Boolean(module) });
/** Ce qu'il faut pour créer dans un module : objets, rôles, fonctionnalités, noms pris, capacités. */
export const useChoix = (module: string | null | undefined) => useQuery({ queryKey: ['automatismes', 'creation', module], queryFn: () => appeler<any>('GET', `/api/automatismes/creation?module=${encodeURIComponent(module!)}`), enabled: Boolean(module) });
export const useFormat = (format: string) => useQuery({ queryKey: ['automatismes', 'format', format], queryFn: () => appeler<any>('GET', `/api/automatismes/format?format=${encodeURIComponent(format)}`), placeholderData: (avant: any) => avant });
/** Essai d'un traitement à une date, sur le jeu d'essai ; il dépend de sa fiche, relue à chaque saisie. */
export function useEssai(e: Element, date: string | null) {
  const { data: f } = useFiche(e);
  return useQuery({ queryKey: ['automatismes', 'essai', e.module, e.fonctionnalite, e.nom, date, f?.empreinte], queryFn: () => appeler<any>('GET', `/api/automatismes/essai?${new URLSearchParams({ module: e.module!, fonctionnalite: e.fonctionnalite!, nom: e.nom!, ...(date ? { date } : {}) })}`), placeholderData: (avant: any) => avant, enabled: Boolean(f) });
}

/** Ajouter une réaction à un événement du module. */
export const fenetre = creerMagasin<{ module: string; evenement: string } | null>(null);
export const reagirA = (module: string, evenement: string) => fenetre.poser({ module, evenement });
export const fermerFenetre = () => fenetre.poser(null);
export const adresseNouveau = (module?: string) => `#/modele/automatismes/@nouveau${module ? `?module=${encodeURIComponent(module)}` : ''}`;
