// « Mes tâches » et panneau du circuit : la structure et l'échéance ne paraissent que si une tâche en porte
// (docs/conception-structure-des-taches.md, section 3).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { Api } from '../api/api';
import { ClientHttp } from '../api/client';
import type { Approbation, MetaPublique, Tache } from '../api/types';
import { ContexteApplication, ContexteSocle } from '../contexte';
import { BandeauDeDecision } from '../ecrans/Approbation';
import { SessionDEssai } from '../session/essai';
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
