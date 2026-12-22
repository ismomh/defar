// Écrans du client sur les données inventées de la galerie : une page seule, avec son propre routeur.
import { useState, type ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { Api } from '../api/api';
import { ClientHttp } from '../api/client';
import type { MetaPublique, MetaSession } from '../api/types';
import { ContexteApplication, ContexteSocle } from '../contexte';
import { PageEcran } from '../ecrans/PageEcran';
import { SessionDEssai } from '../session/essai';
import { REGION } from '../tests/modele';
import { fetchDeGalerie, META_DE_GALERIE } from './donnees';

const APPLICATION = { cle: 'galerie', session: { login: 'A001', label: 'Awa Diop', roles: ['agent'] } as unknown as MetaSession, meta: META_DE_GALERIE };

export const routeurDeGalerie = (adresse: string) => createMemoryRouter([
  { path: '/e/:module/:ecran', element: <PageEcran /> },
  { path: '/e/:module/:ecran/nouveau', element: <PageEcran creation /> },
  { path: '/e/:module/:ecran/:id', element: <PageEcran /> },
], { initialEntries: [adresse] });

export function PageDeGalerie({ adresse, routeur, noter }: { adresse?: string; routeur?: ReturnType<typeof routeurDeGalerie>; noter?: (appel: string) => void }): ReactElement {
  const [r] = useState(() => routeur ?? routeurDeGalerie(adresse ?? '/'));
  const [memoire] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  const [socle] = useState(() => ({ api: new Api(new ClientHttp({ fetch: fetchDeGalerie(noter) })), fournisseur: new SessionDEssai(null), publique: { name: 'galerie', auth: { mode: 'essai' }, trial: true } as unknown as MetaPublique, region: REGION }));
  return (
    <QueryClientProvider client={memoire}>
      <ContexteSocle.Provider value={socle}>
        <ContexteApplication.Provider value={APPLICATION}><RouterProvider router={r} /></ContexteApplication.Provider>
      </ContexteSocle.Provider>
    </QueryClientProvider>
  );
}
