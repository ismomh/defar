// Lectures du modèle, gardées par TanStack Query : une clé par route. Le flux (flux.ts) périme ce qui a changé ; une
// fiche est relue avec son ETag, et garde son identité quand le serveur répond qu'elle n'a pas changé.
import { QueryClient, useQuery } from '@tanstack/react-query';
import { appeler, ErreurApi, lireSiChange } from './client';
import type { Anomalie, Element, Fiche, Index, Projet } from './types';

export const clientRequetes = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: Infinity, // le flux dit ce qui a changé
      gcTime: 10 * 60_000,
      refetchOnWindowFocus: false,
      retry: (n, e) => n < 1 && !(e instanceof ErreurApi),
    },
  },
});

const PARAMETRES = ['sorte', 'module', 'nom', 'fonctionnalite', 'cycle', 'entite', 'personne', 'role', 'objet', 'action', 'enregistrement', 'structure'] as const;
/** Élément dont on lit la fiche : celle de l'objet pour un attribut ou une relation. */
export function elementDeFiche(e: Element): Element {
  if (e.sorte === 'membre') return { sorte: 'entite', module: e.module, nom: e.entite };
  if (e.sorte === 'module') return { sorte: 'module', module: e.module };
  return e;
}
export function cleFiche(element: Element): string {
  const e = elementDeFiche(element);
  const q = new URLSearchParams();
  for (const k of PARAMETRES) if (e[k]) q.set(k, e[k]);
  return q.toString();
}

export const CLES = {
  projet: ['projet'] as const,
  index: ['index'] as const,
  propositions: ['propositions'] as const,
  conversation: ['conversation'] as const,
  saisies: ['saisies'] as const,
  fiche: (e: Element) => ['fiche', cleFiche(e)] as const,
};

/** Nombre de fois où le modèle a changé sous la page. */
let peremptions = 0;
const etags = new Map<string, string | undefined>();
/** Lit une fiche ; exportée pour la lire d'avance au survol d'un lien. */
export const requeteFiche = (e: Element) => ({
  queryKey: CLES.fiche(e),
  queryFn: async ({ signal }: { signal?: AbortSignal }) => {
    const cle = cleFiche(e);
    // Une fiche demandée avant une écriture et reçue après dirait l'état d'avant en passant pour à jour : elle est relue.
    for (;;) {
      const rang = peremptions;
      const { donnees, etag } = await lireSiChange<Fiche>(`/api/modele/element?${cle}`, clientRequetes.getQueryData<Fiche>(['fiche', cle]), etags.get(cle), signal);
      if (rang !== peremptions && !signal?.aborted) continue;
      etags.set(cle, etag);
      return donnees;
    }
  },
  // La fiche garde son identité ou en change entière : la comparer en profondeur ne sert à rien.
  structuralSharing: false,
});
export const useFiche = (e: Element | null) => useQuery({ ...requeteFiche(e ?? { sorte: 'aucune' }), enabled: e !== null });
export const ficheConnue = (e: Element) => clientRequetes.getQueryData<Fiche>(CLES.fiche(e));
/** Fiche rendue par une saisie : plus à jour que celle de la page, son ETag n'est pas connu. */
export function rangerFiche(e: Element, fiche: Fiche) {
  etags.set(cleFiche(e), fiche.empreinte ? `"${fiche.empreinte}"` : undefined);
  clientRequetes.setQueryData(CLES.fiche(e), fiche);
}

export const useProjet = () => useQuery({ queryKey: CLES.projet, queryFn: () => appeler<Projet>('GET', '/api/projet') });
export const useIndex = () => useQuery({ queryKey: CLES.index, queryFn: () => appeler<Index>('GET', '/api/modele/index') });
export const usePropositions = () => useQuery({ queryKey: CLES.propositions, queryFn: () => appeler<any[]>('GET', '/api/propositions') });
export const useConversation = () => useQuery({ queryKey: CLES.conversation, queryFn: async () => appeler<{ conversation: any; moteur?: any }>('GET', '/api/conversation') });

export interface Geste { numero: number; libelle?: string; [autre: string]: any }
export const useSaisies = () => useQuery({ queryKey: CLES.saisies, queryFn: () => appeler<{ brouillon: string | null; lignes: any[]; annuler: Geste | null; refaire: Geste | null }>('GET', '/api/saisies') });
export const useAnomalies = (filtre = '') => useQuery({ queryKey: ['anomalies', filtre], queryFn: () => appeler<{ anomalies: Anomalie[]; [autre: string]: any }>('GET', `/api/anomalies${filtre}`) });

/** Module relu seul après une saisie : l'index entier d'un grand projet n'est pas redemandé pour un libellé. */
export async function relireModules(modules: string[]) {
  const avant = clientRequetes.getQueryData<Index>(CLES.index);
  if (!avant || !modules.length) { await clientRequetes.invalidateQueries({ queryKey: CLES.index }); return; }
  const r = await appeler<Index & { ordre: string[] }>('GET', `/api/modele/index?modules=${encodeURIComponent(modules.join(','))}`);
  const neufs = new Map([...avant.modules, ...r.modules].map((m) => [m.nom, m]));
  clientRequetes.setQueryData<Index>(CLES.index, { ...avant, ...r, modules: r.ordre.flatMap((n) => neufs.get(n) ?? []) });
}

/** Tout ce qui se tire du modèle est à relire, sauf ce que la page vient de recevoir (`sauf`). */
export const perimer = (sauf: readonly (readonly unknown[])[] = []) => {
  peremptions += 1;
  return clientRequetes.invalidateQueries({ predicate: (q) => !sauf.some((cle) => cle.every((x, i) => q.queryKey[i] === x)) });
};

/** Range la réponse d'une action. Une lecture partie avant elle dirait l'état d'avant : elle est abandonnée. */
export async function rangerReponse<T>(cle: readonly unknown[], reponse: T): Promise<T> {
  await clientRequetes.cancelQueries({ queryKey: cle });
  clientRequetes.setQueryData(cle, reponse);
  return reponse;
}
