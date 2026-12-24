// « Mes tâches » et panneau du circuit : la structure et l'échéance ne paraissent que si une tâche en porte
// (docs/conception-structure-des-taches.md, section 3).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as Antd } from 'antd';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router';
import { Api } from '../api/api';
import { ClientHttp } from '../api/client';
import type { Approbation, MetaPublique, Tache } from '../api/types';
import { ContexteApplication, ContexteSocle } from '../contexte';
import { BandeauDeDecision } from '../ecrans/Approbation';
import { SessionDEssai } from '../session/essai';
import { COMMANDES, fetchDeGalerie, META_DE_GALERIE, type Noter } from '../galerie/donnees';
import { META, REGION } from '../tests/modele';
import { PageTaches } from './Taches';

const TACHE: Tache = {
  id: 't1', entity: 'atelier:Commande', record: { id: 'c1', _display: 'Dix badges' }, transition: 'valider', transitionLabel: 'Valider',
  reject: 'rejeter', step: 'Chef de service', since: '2026-12-01T09:00:00Z', late: false, screen: null,
};

function socle(taches: Tache[] = []) {
  const fetch = (() => Promise.resolve(new Response(JSON.stringify({ items: taches, page: 1, size: 20, total: taches.length }), { status: 200, headers: { 'content-type': 'application/json' } }))) as typeof globalThis.fetch;
  return { api: new Api(new ClientHttp({ fetch })), fournisseur: new SessionDEssai(null), publique: { name: 'essai', auth: { mode: 'essai' } } as unknown as MetaPublique, region: REGION };
}

async function dessiner(taches: Tache[]) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ContexteSocle.Provider value={socle(taches)}>
        <ContexteApplication.Provider value={{ cle: 'essai', meta: META } as never}>
          <MemoryRouter><PageTaches /></MemoryRouter>
        </ContexteApplication.Provider>
      </ContexteSocle.Provider>
    </QueryClientProvider>,
  );
  await screen.findByText('Dix badges');
}

const entetes = () => screen.getAllByRole('columnheader').map((e) => e.textContent);

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('« Mes tâches »', () => {
  it('sans structure ni échéance, ne montre pas ces colonnes', async () => {
    await dessiner([TACHE, { ...TACHE, id: 't2', record: { id: 'c2', _display: 'Autre' }, structure: null }]);
    expect(entetes()).toEqual(['Demande', 'Étape qui vous attend', 'Décision attendue', 'En attente depuis', 'Ouvrir']);
  });

  it('montre la structure et l\'échéance dès qu\'une tâche en porte, le retard sous la date', async () => {
    await dessiner([
      { ...TACHE, structure: { id: 's1', _display: 'Site Nord' }, dueAt: '2026-12-03T09:00:00Z', late: true },
      { ...TACHE, id: 't2', record: { id: 'c2', _display: 'Autre' }, structure: null },
    ]);
    expect(entetes()).toEqual(['Demande', 'Structure', 'Étape qui vous attend', 'Décision attendue', 'En attente depuis', 'Échéance', 'Ouvrir']);
    expect(screen.getByRole('cell', { name: 'Site Nord' })).toBeTruthy();
    expect(screen.getAllByText('En retard')).toHaveLength(1);
  });

  it('sur téléphone, une carte par tâche, avec les mêmes informations', async () => {
    const origine = window.matchMedia;
    vi.spyOn(window, 'matchMedia').mockImplementation((requete) => ({ ...origine(requete), matches: requete.includes('719px') }));
    await dessiner([{ ...TACHE, structure: { id: 's1', _display: 'Site Nord' } }]);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByRole('listitem').textContent).toContain('StructureSite Nord');
    expect(screen.queryByText('Échéance')).toBeNull();
  });
});

describe('« Mes tâches », plusieurs dossiers', () => {
  const [a, b] = COMMANDES.filter((c) => c.statut === 'SOUMISE') as [typeof COMMANDES[0], typeof COMMANDES[0]];
  const tache = (id: string, c: { id: string; _display?: string }, plus = {}): Tache => ({ ...TACHE, id, record: { id: c.id, _display: c._display! }, reject: 'refuser', ...plus });
  // La même demande attend la personne deux fois : en son nom et comme remplaçante.
  const toutes = [tache('t1', a), tache('t2', b), tache('t3', a, { onBehalfOf: { login: 'A009', label: 'Fatou Sow' } }), tache('t4', { id: 'x', _display: 'Clôture de mars' }, { transition: 'clore', transitionLabel: 'Clore', reject: null })];

  async function ouvrir() {
    let presentes = toutes;
    const envois: string[] = [];
    const json = (corps: unknown) => Promise.resolve(new Response(JSON.stringify(corps), { status: 200, headers: { 'content-type': 'application/json' } }));
    const repondre: Noter = (appel) => {
      if (appel.startsWith('GET /api/tasks')) return json({ items: presentes, page: 1, size: 20, total: presentes.length });
      if (appel.startsWith('GET /api/data/atelier/Commande?')) return json({ items: [a, { ...b, _allowed: { ...b._allowed, transitions: [] } }], page: 1, size: 200, total: 2 });
      if (appel.startsWith('POST')) { envois.push(appel); presentes = presentes.filter((t) => t.record.id !== a.id); }
      return undefined;
    };
    const { api: _, ...reste } = socle();
    const routeur = createMemoryRouter([{ path: '/', element: <PageTaches /> }]);
    render(
      <Antd><QueryClientProvider client={new QueryClient()}>
        <ContexteSocle.Provider value={{ ...reste, api: new Api(new ClientHttp({ fetch: fetchDeGalerie(repondre) })) }}>
          <ContexteApplication.Provider value={{ cle: 'essai', meta: META_DE_GALERIE } as never}><RouterProvider router={routeur} /></ContexteApplication.Provider>
        </ContexteSocle.Provider>
      </QueryClientProvider></Antd>,
    );
    await screen.findByText('Clôture de mars');
    return envois;
  }

  it('coche ce que l\'analyste permet, lit les dossiers avant de confirmer, puis décide', async () => {
    const envois = await ouvrir();
    const individuelle = screen.getByRole('checkbox', { name: 'Sélectionner Clôture de mars' });
    expect(individuelle).toHaveProperty('disabled', true);
    expect(individuelle.getAttribute('aria-description')).toBe('Cette décision se prend dossier par dossier');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sélectionner les tâches affichées' }));
    const barre = screen.getByRole('toolbar', { name: 'Actions sur la sélection' });
    expect(within(barre).getAllByRole('button').map((x) => x.textContent)).toEqual(['Valider · 2 commandes', 'Refuser… · 2 commandes', '']);
    fireEvent.click(within(barre).getByRole('button', { name: 'Valider · 2 commandes' }));
    const fenetre = await screen.findByRole('dialog');
    expect(fenetre.textContent).toContain('Valider 1 commande ?');
    expect(fenetre.textContent).toContain('Sera laissé de côté : 1');
    fireEvent.click(within(fenetre).getByRole('button', { name: 'Valider' }));
    await screen.findByText('Valider : enregistré pour 1 commande');
    expect(envois).toEqual([`POST /api/data/atelier/Commande/${a.id}/transitions/valider`]);
    // Les deux tâches du dossier décidé ne sont plus cochées ; celle qui a été laissée le reste.
    await waitFor(() => expect(within(barre).getByRole('status').textContent).toBe('Sélection : 1'));
  });
});

describe('décision attendue', () => {
  const circuit = (canDecide: boolean, dueAt?: string) => ({
    label: 'Validation', transitionLabel: 'Valider', since: '2026-12-01T09:00:00Z', canDecide,
    steps: [{ label: 'Chef de service', status: 'pending', ...(dueAt ? { dueAt } : {}) }],
  }) as unknown as Approbation;
  const dessinerPanneau = (a: Approbation) => render(<QueryClientProvider client={new QueryClient()}><ContexteSocle.Provider value={socle()}><BandeauDeDecision approbation={a} login="A001" /></ContexteSocle.Provider></QueryClientProvider>).container.textContent;

  it('nomme l\'étape à la seule personne qui décide, avec la date limite si l\'étape a un délai', () => {
    expect(dessinerPanneau(circuit(true, '2026-12-03T09:00:00Z'))).toMatch(/Étape qui vous attend : Chef de service · .*À décider avant le /);
    cleanup();
    expect(dessinerPanneau(circuit(true))).not.toContain('À décider avant');
    cleanup();
    expect(dessinerPanneau(circuit(false, '2026-12-03T09:00:00Z'))).toBe('');
  });
});
