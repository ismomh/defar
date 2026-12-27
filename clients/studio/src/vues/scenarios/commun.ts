// Lectures des scénarios et passage sur le moteur de référence. Un passage ne vit que le temps du studio ouvert.
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { appeler } from '../../api/client';
import { clientRequetes } from '../../api/requetes';
import type { Element } from '../../api/types';
import { creerMagasin } from '../../magasin';
import type { Liste, Personne } from '../../metier/scenarios';

export const useBesoin = () => useQuery({ queryKey: ['besoin'], queryFn: () => appeler<any>('GET', '/api/besoin') });
const parametres = (e: Element) => new URLSearchParams({ module: e.module!, fonctionnalite: e.fonctionnalite!, nom: e.nom! });
export const useScenarios = () => useQuery({ queryKey: ['scenarios'], queryFn: () => appeler<Liste>('GET', '/api/scenarios') });
/** Transitions qu'aucun scénario ne franchit, par leur clé ; null tant que la liste n'est pas lue. */
export const useNonVerifiees = () => { const { data } = useScenarios(); return useMemo(() => (data ? new Set(data.nonVerifiees.map((t) => t.cle)) : null), [data]); };
export const usePassage = (e: Element) => useQuery({ queryKey: ['passage', e.module, e.nom], queryFn: () => appeler<any>('GET', `/api/scenarios/passage?${parametres(e)}`) });
export interface Vocabulaire { personas: Personne[]; objets: any[]; [autre: string]: any }
/** Ce qu'une étape peut dire, dans un module : lu quand un formulaire en a besoin. */
export const useVocabulaire = (module: string) => useQuery({ queryKey: ['vocabulaire', module], queryFn: () => appeler<Vocabulaire>('GET', `/api/scenarios/vocabulaire?module=${encodeURIComponent(module)}`) });

/** `*` : tous les scénarios. */
export const TOUS = '*';
export const jeu = creerMagasin<{ enCours: string | null; arret: { id: string; message: string } | null }>({ enCours: null, arret: null });
export async function jouer(id: string) {
  if (jeu.lire().enCours) return;
  jeu.poser({ enCours: id, arret: null });
  let arret = null;
  try { await appeler('POST', '/api/scenarios/jouer', id === TOUS ? {} : { scenario: id }); } catch (e) { arret = { id, message: (e as Error).message }; }
  await clientRequetes.invalidateQueries({ predicate: (q) => ['scenarios', 'passage', 'besoin', 'projet'].includes(String(q.queryKey[0])) });
  jeu.poser({ enCours: null, arret });
  if (id !== TOUS) requestAnimationFrame(() => document.querySelector('.etape-scenario.est-rouge')?.scrollIntoView({ block: 'center' }));
}
