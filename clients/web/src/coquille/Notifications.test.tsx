// Lien d'un courriel (/notifications/<id>) contre un serveur simulé : marquage, ouverture de l'enregistrement,
// notification sans enregistrement, notification d'autrui.
import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as Antd } from 'antd';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { Api } from '../api/api';
import { ClientHttp } from '../api/client';
import type { MetaApplication, MetaPublique, MetaSession, Notification } from '../api/types';
import { ContexteApplication, ContexteSocle } from '../contexte';
import { SessionDEssai } from '../session/essai';
import { META as SANS_ECRAN, REGION } from '../tests/modele';
import { PageDUneNotification } from './Notifications';

const META = { ...SANS_ECRAN, screens: { 'atelier:commande-detail': { entity: 'atelier:Commande', template: 'form' } } } as unknown as MetaApplication;
const NOTIFICATION: Notification = {
  id: 'n1', template: 'approval-requested', label: "Demande d'approbation", channels: ['inApp', 'email'], subject: 'Votre décision est attendue', body: 'Étape « Chef »',
  entity: 'atelier:Commande', record: 'e1', screen: null, at: '2027-01-04T08:00:00Z', read: false,
};

function Adresse() {
  return <output>{useLocation().pathname}</output>;
}

function dessiner(n: Notification | null) {
  const appels: string[] = [];
  const fetch = ((adresse: RequestInfo | URL, init?: RequestInit) => {
    const { pathname } = new URL(String(adresse), 'http://essai');
    appels.push(`${init?.method ?? 'GET'} ${pathname}`);
    if (pathname.endsWith('/read')) return Promise.resolve(new Response(null, { status: 204 }));
    const [status, corps] = n ? [200, n] : [404, { code: 'not-found', detail: 'notification inconnue' }];
    return Promise.resolve(new Response(JSON.stringify(corps), { status: status as number, headers: { 'content-type': 'application/json' } }));
  }) as typeof globalThis.fetch;
  const socle = { api: new Api(new ClientHttp({ fetch })), fournisseur: new SessionDEssai(null), publique: { name: 'essai-unitaire' } as unknown as MetaPublique, region: REGION };
  render(
    <Antd>
      <ContexteSocle.Provider value={socle}>
        <QueryClientProvider client={new QueryClient()}>
          <ContexteApplication.Provider value={{ cle: 'u', session: {} as MetaSession, meta: META }}>
            <MemoryRouter initialEntries={['/notifications/n1']}>
              <Adresse />
              <Routes>
                <Route path="notifications/:id" element={<PageDUneNotification />} />
                <Route path="*" element={<p>enregistrement ouvert</p>} />
              </Routes>
            </MemoryRouter>
          </ContexteApplication.Provider>
        </QueryClientProvider>
      </ContexteSocle.Provider>
    </Antd>,
  );
  return appels;
}

describe('lien d’un courriel', () => {
  it('marque la notification lue et ouvre son enregistrement', async () => {
    const appels = dessiner(NOTIFICATION);
    await screen.findByText('enregistrement ouvert');
    expect(screen.getByRole('status').textContent).toMatch(/^\/e\/.+\/e1$/);
    await waitFor(() => expect(appels).toContain('POST /api/notifications/n1/read'));
    expect(appels.filter((a) => a.startsWith('POST'))).toHaveLength(1);
  });

  it('déjà lue : ouvre sans la marquer de nouveau', async () => {
    const appels = dessiner({ ...NOTIFICATION, read: true });
    await screen.findByText('enregistrement ouvert');
    expect(appels).toEqual(['GET /api/notifications/n1']);
  });

  it('sans enregistrement à ouvrir : la notification s’affiche', async () => {
    dessiner({ ...NOTIFICATION, entity: null, record: null });
    expect(await screen.findByText('Votre décision est attendue')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('/notifications/n1');
  });

  it('notification d’une autre personne : introuvable, avec la raison', async () => {
    dessiner(null);
    expect(await screen.findByText(/s'adresse à une autre personne/)).toBeTruthy();
  });
});
