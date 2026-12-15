// Page « Reprise de données » contre un serveur simulé qui suit le contrat (docs/contrat-api.md, « Reprise de
// données ») : reprises permises, contrôle à blanc, application tout ou rien avec le même fichier, refus rejugé
// à l'application (422 import-rejected), fenêtre fermée, journal des lots ; entrée de menu selon la session.
import { describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as Antd } from 'antd';
import { MemoryRouter, Route, Routes } from 'react-router';
import { Api } from '../api/api';
import { ClientHttp } from '../api/client';
import type { CompteRenduDeLot, LigneDeLot, MetaApplication, MetaPublique, MetaSession } from '../api/types';
import { ContexteApplication, ContexteSocle } from '../contexte';
import { SessionDEssai } from '../session/essai';
import { META, REGION } from '../tests/modele';
import { Coquille } from './Coquille';
import { PageReprise } from './Reprise';

const REPRISE = { id: 'atelier:commandes', label: "Commandes de l'ancien outil", description: 'Export CSV du tableur.', entity: 'atelier:Commande', source: { format: 'csv' } };
const ZOE = { login: 'A009', label: 'Zoé Exemple' };

/** Lignes jugées d'après le nom du fichier : « propre » sans refus, sinon une ligne et une ligne de composition refusées. */
function juger(nom: string): LigneDeLot[] {
  const lignes: LigneDeLot[] = [
    { line: 2, outcome: 'created', record: 'c1', errors: [] },
    { line: 3, outcome: 'unchanged', record: 'c2', errors: [] },
    { line: 4, outcome: 'created', record: 'c3', errors: [{ column: 'Référence', path: 'reference', code: 'reference-absente', message: '« Référence » reste vide', warning: true }] },
  ];
  if (nom.includes('propre')) return lignes;
  return [...lignes,
    { line: 5, outcome: 'rejected', errors: [{ column: 'Quantité', path: 'quantite', code: 'format', message: 'nombre entier attendu' }] },
    { line: 5, sheet: 'Lignes', outcome: 'rejected', errors: [{ path: '', code: 'parent', message: 'la ligne 5 de la feuille principale, son parent, est refusée' }] },
  ];
}

function serveur(options: { ouverte?: boolean; rejetALApplication?: boolean } = {}) {
  const lots = new Map<string, { lot: Omit<CompteRenduDeLot, 'items' | 'page' | 'size' | 'total'>; lignes: LigneDeLot[]; fichier: string }>();
  const appels: { methode: string; chemin: string; fichier: string | null }[] = [];
  const repondre = (status: number, corps: unknown) => Promise.resolve(new Response(JSON.stringify(corps), { status, headers: { 'content-type': 'application/json' } }));
  // Comme le contrat : warnings compte les lignes reprises (non refusées) qui portent au moins un avertissement.
  const avecAvertissement = (l: LigneDeLot) => l.outcome !== 'rejected' && l.errors.some((x) => x.warning);
  const servir = (id: string, filtre = 'rejected') => {
    const { lot, lignes } = lots.get(id)!;
    const items = lignes.filter((l) => filtre === 'all' || l.outcome === filtre || (filtre === 'warnings' && avecAvertissement(l)));
    return { ...lot, items, page: 1, size: 50, total: items.length };
  };
  const comptes = (lignes: LigneDeLot[]) => ({
    created: lignes.filter((l) => l.outcome === 'created').length, updated: 0, unchanged: lignes.filter((l) => l.outcome === 'unchanged').length,
    rejected: lignes.filter((l) => l.outcome === 'rejected').length, warnings: lignes.filter(avecAvertissement).length,
  });
  const fetch = ((adresse: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(adresse), 'http://essai');
    const methode = init?.method ?? 'GET';
    const fichier = init?.body instanceof FormData ? (init.body.get('file') as File).name : null;
    appels.push({ methode, chemin: `${url.pathname}${url.search}`, fichier });
    if (url.pathname === '/api/tasks/count' || url.pathname === '/api/notifications/count') return repondre(200, { count: 0 });
    if (url.pathname === '/api/notifications') return repondre(200, { items: [], page: 1, size: 20, total: 0 });
    if (url.pathname === '/api/imports') return repondre(200, { window: { open: options.ouverte ?? true, until: null }, items: [REPRISE] });
    if (url.pathname === '/api/imports/atelier/commandes/check' && methode === 'POST') {
      const lignes = juger(fichier!);
      const id = `l${lots.size + 1}`;
      lots.set(id, { lot: { id, import: REPRISE.id, label: REPRISE.label, status: 'checked', by: ZOE, checkedAt: '2027-01-04T08:00:00Z', appliedAt: null, windowUntil: null, file: { sha256: fichier!, size: 10, lines: 4 }, counts: comptes(lignes), ignoredColumns: ['Observations'] }, lignes, fichier: fichier! });
      return repondre(201, servir(id));
    }
    if (url.pathname === '/api/imports/atelier/commandes/runs') {
      const items = [...lots.values()].reverse().map((x) => x.lot);
      return repondre(200, { items, page: 1, size: 10, total: items.length });
    }
    const m = /^\/api\/imports\/atelier\/commandes\/runs\/([^/]+)(\/apply)?$/.exec(url.pathname);
    const enregistre = m ? lots.get(m[1]!) : undefined;
    if (!m || !enregistre) return repondre(404, { code: 'not-found', detail: 'chemin inconnu' });
    if (!m[2]) return repondre(200, servir(m[1]!, url.searchParams.get('outcome') ?? 'rejected'));
    if (enregistre.fichier !== fichier) return repondre(409, { code: 'import-file-changed', detail: "le fichier n'est pas celui du contrôle : contrôlez-le de nouveau" });
    if (options.rejetALApplication) {
      enregistre.lignes = [...enregistre.lignes.slice(1), { line: 2, outcome: 'rejected', errors: [{ column: 'Code', path: 'code', code: 'existe', message: 'un enregistrement de même identité existe déjà' }] }];
      enregistre.lot = { ...enregistre.lot, status: 'rejected', counts: comptes(enregistre.lignes) };
      return repondre(422, { code: 'import-rejected', detail: "1 ligne(s) refusée(s) à l'application : rien n'a été écrit", run: servir(m[1]!) });
    }
    enregistre.lot = { ...enregistre.lot, status: 'applied', appliedAt: '2027-01-04T08:05:00Z' };
    return repondre(200, servir(m[1]!));
  }) as typeof globalThis.fetch;
  return { fetch, appels };
}

function dessiner(options: { imports?: boolean; ouverte?: boolean; rejetALApplication?: boolean; coquille?: boolean } = {}) {
  const s = serveur(options);
  const api = new Api(new ClientHttp({ fetch: s.fetch }));
  const socle = { api, fournisseur: new SessionDEssai(null), publique: { name: 'essai-unitaire', auth: { mode: 'essai' }, trial: false } as unknown as MetaPublique, region: REGION };
  const session = { login: 'A009', label: 'Zoé Exemple', roles: ['repreneur'], ...(options.imports === false ? {} : { imports: true }) } as unknown as MetaSession;
  const application = { cle: 'zoe', session, meta: META as MetaApplication };
  const page = <Route path="reprise" element={<PageReprise />} />;
  render(
    <Antd>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/reprise']}>
          <ContexteSocle.Provider value={socle}>
            <ContexteApplication.Provider value={application}>
              <Routes>
                {options.coquille ? <Route element={<Coquille />}>{page}<Route path="*" element={<p>Ailleurs</p>} /></Route> : page}
              </Routes>
            </ContexteApplication.Provider>
          </ContexteSocle.Provider>
        </MemoryRouter>
      </QueryClientProvider>
    </Antd>,
  );
  return s;
}

const carte = async () => {
  await waitFor(() => expect(document.querySelector('[data-reprise="atelier:commandes"]')).toBeTruthy());
  return document.querySelector('[data-reprise="atelier:commandes"]') as HTMLElement;
};
const choisir = (c: HTMLElement, nom: string) => {
  fireEvent.change(within(c).getByLabelText('Fichier à reprendre'), { target: { files: [new File(['…'], nom, { type: 'text/csv' })] } });
};
const bouton = (c: HTMLElement, nom: string) => within(c).getByRole('button', { name: nom }) as HTMLButtonElement;

describe('page « Reprise de données »', () => {
  it('liste les reprises permises et la fenêtre ; « Contrôler » attend un fichier, « Appliquer » un contrôle sans refus', async () => {
    dessiner();
    const c = await carte();
    expect(screen.getByRole('heading', { level: 1, name: 'Reprise de données' })).toBeTruthy();
    expect(screen.getByText('La reprise de données est ouverte.')).toBeTruthy();
    expect(within(c).getByRole('heading', { level: 2, name: REPRISE.label })).toBeTruthy();
    expect(within(c).getByText('Enregistrements repris : Commandes.')).toBeTruthy();
    expect((within(c).getByLabelText('Fichier à reprendre') as HTMLInputElement).accept).toBe('.csv,text/csv');
    expect(bouton(c, 'Contrôler').disabled).toBe(true);
    expect(bouton(c, 'Appliquer').disabled).toBe(true);
  });

  it('contrôle à blanc avec refus : compte rendu par ligne, feuille des lignes comprise, avertissements à part ; pas d\'application', async () => {
    const s = dessiner();
    const c = await carte();
    choisir(c, 'commandes.csv');
    fireEvent.click(bouton(c, 'Contrôler'));
    const rendu = await within(c).findByRole('region', { name: 'Compte rendu du lot' });
    expect(within(rendu).getByText(/^Contrôle à blanc, rien n'a été écrit : 4 lignes lues, 2 créées, 0 mise à jour, 1 inchangée, 2 refusées ; 1 avertissement\./)).toBeTruthy();
    expect(within(rendu).getByText('Colonnes ignorées : Observations.')).toBeTruthy();
    await waitFor(() => expect(within(rendu).getByText('Lignes, ligne 5')).toBeTruthy());
    expect(within(rendu).getByText('Ligne 5')).toBeTruthy();
    expect(within(rendu).getByText('nombre entier attendu')).toBeTruthy();
    expect(bouton(c, 'Appliquer').disabled).toBe(true);
    fireEvent.click(within(rendu).getByText('Avertissements'));
    await waitFor(() => expect(within(rendu).getByText('« Référence » reste vide')).toBeTruthy());
    expect(within(rendu).getByText('Avertissement')).toBeTruthy();
    expect(s.appels.filter((a) => a.methode === 'POST').map((a) => `${a.chemin} ${a.fichier}`)).toEqual(['/api/imports/atelier/commandes/check commandes.csv']);
    expect(s.appels.some((a) => a.chemin === '/api/imports/atelier/commandes/runs/l1?outcome=warnings&page=1&size=50')).toBe(true);
  });

  it('contrôle sans refus, puis application confirmée avec le même fichier ; un autre fichier se contrôle de nouveau', async () => {
    const s = dessiner();
    const c = await carte();
    choisir(c, 'commandes-propre.csv');
    fireEvent.click(bouton(c, 'Contrôler'));
    expect(await within(c).findByText(/Le lot peut être appliqué, avec le même fichier\.$/)).toBeTruthy();
    expect(bouton(c, 'Appliquer').disabled).toBe(false);
    fireEvent.click(bouton(c, 'Appliquer'));
    const confirmation = await screen.findByRole('tooltip');
    await act(async () => { fireEvent.click(within(confirmation).getByRole('button', { name: 'Appliquer' })); });
    expect(await within(c).findByText('Lot appliqué : 4 lignes lues, 2 créées, 0 mise à jour, 1 inchangée, 0 refusée ; 1 avertissement.')).toBeTruthy();
    expect(await screen.findByText(/^Lot appliqué : 2 créées/)).toBeTruthy();
    expect(s.appels.filter((a) => a.methode === 'POST').map((a) => `${a.chemin} ${a.fichier}`)).toEqual([
      '/api/imports/atelier/commandes/check commandes-propre.csv',
      '/api/imports/atelier/commandes/runs/l1/apply commandes-propre.csv',
    ]);
    // Appliqué : le bouton ne repart plus ; choisir un autre fichier efface le compte rendu.
    expect(bouton(c, 'Appliquer').disabled).toBe(true);
    choisir(c, 'autre.csv');
    await waitFor(() => expect(within(c).queryByRole('region', { name: 'Compte rendu du lot' })).toBeNull());
  });

  it("422 import-rejected : le lot rejugé à l'application a un refus ; rien n'est écrit et le nouveau compte rendu le dit", async () => {
    dessiner({ rejetALApplication: true });
    const c = await carte();
    choisir(c, 'commandes-propre.csv');
    fireEvent.click(bouton(c, 'Contrôler'));
    await within(c).findByText(/Le lot peut être appliqué/);
    fireEvent.click(bouton(c, 'Appliquer'));
    const confirmation = await screen.findByRole('tooltip');
    await act(async () => { fireEvent.click(within(confirmation).getByRole('button', { name: 'Appliquer' })); });
    expect(await within(c).findByText(/^Lot refusé à l'application, rien n'a été écrit/)).toBeTruthy();
    await waitFor(() => expect(within(c).getByText('un enregistrement de même identité existe déjà')).toBeTruthy());
    expect(within(c).getByRole('region', { name: 'Compte rendu du lot' }).getAttribute('data-statut')).toBe('rejected');
  });

  it('fenêtre fermée : ni fichier ni bouton, le journal des lots reste lisible', async () => {
    const s = dessiner({ ouverte: false });
    const c = await carte();
    expect(screen.getByText(/^La reprise de données est fermée/)).toBeTruthy();
    expect(within(c).queryByLabelText('Fichier à reprendre')).toBeNull();
    expect(within(c).queryByRole('button', { name: 'Contrôler' })).toBeNull();
    fireEvent.click(within(c).getByText('Journal des lots'));
    expect(await within(c).findByText("Aucun lot : ce fichier n'a jamais été contrôlé.")).toBeTruthy();
    expect(s.appels.some((a) => a.chemin === '/api/imports/atelier/commandes/runs?page=1&size=10')).toBe(true);
  });

  it('journal : le lot contrôlé y paraît et son compte rendu se rouvre par « Voir le compte rendu »', async () => {
    dessiner();
    const c = await carte();
    choisir(c, 'commandes.csv');
    fireEvent.click(bouton(c, 'Contrôler'));
    await within(c).findByRole('region', { name: 'Compte rendu du lot' });
    fireEvent.click(within(c).getByText('Journal des lots'));
    expect(await within(c).findByText('Contrôlé à blanc')).toBeTruthy();
    expect(within(c).getByText('Zoé Exemple')).toBeTruthy();
    fireEvent.click(within(c).getByRole('button', { name: 'Voir le compte rendu' }));
    await waitFor(() => expect(within(c).getByRole('region', { name: 'Compte rendu du lot' }).getAttribute('data-lot')).toBe('l1'));
  });

  it('sans reprise permise : page introuvable, sans appel au serveur', async () => {
    const s = dessiner({ imports: false });
    expect(await screen.findByText('Page introuvable')).toBeTruthy();
    expect(s.appels).toEqual([]);
  });
});

describe('coquille : entrée « Reprise de données »', () => {
  it('présente dans le groupe Administration pour qui a une reprise permise, sélectionnée sur la page, fil d\'Ariane', async () => {
    dessiner({ coquille: true });
    const menu = screen.getByRole('navigation', { name: 'Menu principal' });
    expect(within(menu).getByText('Administration')).toBeTruthy();
    const lien = within(menu).getByRole('link', { name: 'Reprise de données' });
    expect(lien.getAttribute('href')).toBe('/reprise');
    expect(lien.closest('.ant-menu-item-selected')).toBeTruthy();
    expect(document.querySelector('.df-fil')?.textContent).toBe('Reprise de données');
    await carte();
  });

  it('absente sans reprise permise', async () => {
    dessiner({ coquille: true, imports: false });
    const menu = screen.getByRole('navigation', { name: 'Menu principal' });
    expect(within(menu).queryByRole('link', { name: 'Reprise de données' })).toBeNull();
  });
});
