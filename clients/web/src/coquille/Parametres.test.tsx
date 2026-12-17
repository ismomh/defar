// Page « Paramètres » contre un serveur simulé qui suit le contrat (docs/contrat-api.md, « Paramètres
// applicatifs ») : lecture pour tout connecté, écriture avec le droit, 409 et 422 rendus, journal.
import { describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as Antd } from 'antd';
import { MemoryRouter, Route, Routes } from 'react-router';
import { Api } from '../api/api';
import { ClientHttp } from '../api/client';
import type { ChangementDeParametre, MetaApplication, MetaPublique, MetaSession, Parametre } from '../api/types';
import { ContexteApplication, ContexteSocle } from '../contexte';
import { SessionDEssai } from '../session/essai';
import { espaces, META, REGION } from '../tests/modele';
import { Coquille } from './Coquille';
import { PageParametres } from './Parametres';

const SEUIL: Parametre = {
  id: 'atelier:seuil', module: 'atelier', name: 'seuil', label: 'Jours au-delà desquels la direction valide', description: 'Une demande plus longue passe par la direction.',
  type: 'integer', default: 10, min: 1, max: 60, unit: 'jours ouvrés', value: 10, isDefault: true, editable: true, _version: 0,
};

/** Serveur simulé : état des paramètres, journal, contrôles du contrat dans l'ordre (403, 409, 422). */
function serveur(parametres: Parametre[]) {
  const etat = new Map(parametres.map((p) => [p.id, structuredClone(p)]));
  const journaux = new Map<string, ChangementDeParametre[]>();
  const appels: { methode: string; chemin: string; corps: unknown }[] = [];
  const par = { login: 'K001', label: 'Khady Sarr' };
  const repondre = (status: number, corps: unknown) => Promise.resolve(new Response(JSON.stringify(corps), { status, headers: { 'content-type': 'application/json' } }));
  const fetch = ((adresse: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(adresse), 'http://essai');
    const methode = init?.method ?? 'GET';
    const corps = typeof init?.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : undefined;
    appels.push({ methode, chemin: url.pathname, corps });
    if (url.pathname === '/api/tasks/count' || url.pathname === '/api/notifications/count') return repondre(200, { count: 0 });
    if (url.pathname === '/api/notifications') return repondre(200, { items: [], page: 1, size: 20, total: 0 });
    if (url.pathname === '/api/settings') return repondre(200, { items: [...etat.values()] });
    const m = /^\/api\/settings\/([^/]+)\/([^/]+)(\/history)?$/.exec(url.pathname);
    const p = m ? etat.get(`${m[1]}:${m[2]}`) : undefined;
    if (!m || !p) return repondre(404, { code: 'not-found', detail: 'chemin inconnu' });
    if (m[3]) {
      if (!p.editable) return repondre(403, { code: 'forbidden', detail: 'droit write absent' });
      const items = journaux.get(p.id) ?? [];
      return repondre(200, { items, page: 1, size: 10, total: items.length });
    }
    if (!p.editable) return repondre(403, { code: 'forbidden', detail: 'Vous ne pouvez pas modifier ce paramètre.' });
    if (corps?._version !== undefined && corps._version !== p._version) return repondre(409, { code: 'conflict', detail: 'version périmée' });
    const avant = p.value;
    if (methode === 'PUT') {
      const v = corps?.value;
      if (typeof v !== 'number' || !Number.isInteger(v)) return repondre(422, { code: 'validation', detail: 'Données invalides', errors: [{ path: 'value', code: 'format', message: `« ${p.label} » attend un nombre entier` }] });
      if (v > Number(p.max)) return repondre(422, { code: 'validation', detail: 'Données invalides', errors: [{ path: 'value', code: 'range', message: `« ${p.label} » doit être au plus ${p.max}` }] });
      if (v === p.value && !p.isDefault) return repondre(200, p);
      p.value = v;
      p.isDefault = false;
    } else {
      if (p.isDefault) return repondre(200, p);
      p.value = p.default;
      p.isDefault = true;
    }
    p._version += 1;
    journaux.set(p.id, [{ at: '2027-01-04T09:00:00Z', by: par, before: avant, after: p.value, reset: methode === 'DELETE' }, ...(journaux.get(p.id) ?? [])]);
    return repondre(200, p);
  }) as typeof globalThis.fetch;
  /** Changement fait par quelqu'un d'autre, sans passer par la page. */
  const autre = (id: string, valeur: number) => {
    const p = etat.get(id)!;
    journaux.set(id, [{ at: '2027-01-04T08:00:00Z', by: { login: 'D001', label: 'Directrice' }, before: p.value, after: valeur, reset: false }, ...(journaux.get(id) ?? [])]);
    Object.assign(p, { value: valeur, isDefault: false, _version: p._version + 1 });
  };
  /** Journal posé d'avance. */
  const journal = (id: string, entrees: ChangementDeParametre[]) => journaux.set(id, entrees);
  return { fetch, appels, autre, journal };
}

function dessiner(options: { parametres?: Parametre[]; settings?: string[] | null; adresse?: string; coquille?: boolean; menu?: MetaApplication['menu'] } = {}) {
  const s = serveur(options.parametres ?? [SEUIL]);
  const api = new Api(new ClientHttp({ fetch: s.fetch }));
  const socle = { api, fournisseur: new SessionDEssai(null), publique: { name: 'essai-unitaire', auth: { mode: 'essai' }, trial: false } as unknown as MetaPublique, region: REGION };
  const settings = options.settings === undefined ? ['atelier:seuil'] : options.settings;
  const meta = { ...META, menu: options.menu ?? META.menu, ...(settings === null ? {} : { settings }) } as MetaApplication;
  const application = { cle: 'khady', session: { login: 'K001', label: 'Khady Sarr', roles: ['direction'] } as unknown as MetaSession, meta };
  const page = <Route path="parametres" element={<PageParametres />} />;
  render(
    <Antd>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={[options.adresse ?? '/parametres']}>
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

const carte = async (id = 'atelier:seuil') => {
  await waitFor(() => expect(document.querySelector(`[data-parametre="${id}"]`)).toBeTruthy());
  return document.querySelector(`[data-parametre="${id}"]`) as HTMLElement;
};
const valeurAffichee = (c: HTMLElement) => espaces(c.querySelector('.df-parametre-valeur')!.textContent ?? '');
const saisir = (c: HTMLElement, texte: string) => {
  const champ = within(c).getByLabelText('Nouvelle valeur');
  fireEvent.change(champ, { target: { value: texte } });
  fireEvent.blur(champ);
};

describe('page « Paramètres »', () => {
  it('lecture seule sans le droit write : valeur, défaut livré, bornes ; ni saisie ni journal, aucune écriture', async () => {
    const s = dessiner({ parametres: [{ ...SEUIL, editable: false }], settings: [] });
    const c = await carte();
    expect(screen.getByRole('heading', { level: 1, name: 'Paramètres' })).toBeTruthy();
    expect(screen.getByText(/seuls les rôles habilités les changent/)).toBeTruthy();
    expect(screen.getByText(/tout utilisateur connecté peut les lire/)).toBeTruthy();
    expect(within(c).getByRole('heading', { level: 2, name: SEUIL.label })).toBeTruthy();
    expect(c.getAttribute('role')).toBe('region');
    expect(valeurAffichee(c)).toBe('10 jours ouvrés');
    expect(within(c).getByText('Valeur par défaut')).toBeTruthy();
    expect(within(c).getByText('De 1 à 60 jours ouvrés')).toBeTruthy();
    expect(within(c).queryByLabelText('Nouvelle valeur')).toBeNull();
    expect(within(c).queryByRole('button', { name: 'Enregistrer' })).toBeNull();
    expect(within(c).queryByText('Journal des changements')).toBeNull();
    expect(s.appels.map((a) => `${a.methode} ${a.chemin}`)).toEqual(['GET /api/settings']);
  });

  it('avec le droit : la nouvelle valeur part avec la version lue, puis la carte montre la valeur relue', async () => {
    const s = dessiner();
    const c = await carte();
    expect((within(c).getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement).disabled).toBe(true);
    saisir(c, '8');
    fireEvent.click(within(c).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(valeurAffichee(c)).toBe('8 jours ouvrés'));
    expect(s.appels.find((a) => a.methode === 'PUT')).toEqual({ methode: 'PUT', chemin: '/api/settings/atelier/seuil', corps: { value: 8, _version: 0 } });
    expect(within(c).getByText('Modifiée')).toBeTruthy();
    expect(await screen.findByText(/vaut désormais 8 jours ouvrés/)).toBeTruthy();
  });

  it('422 : le refus du serveur (borne) s\'affiche sous le champ, la valeur ne change pas', async () => {
    dessiner();
    const c = await carte();
    saisir(c, '61');
    fireEvent.click(within(c).getByRole('button', { name: 'Enregistrer' }));
    const alerte = await within(c).findByRole('alert');
    expect(alerte.textContent).toContain('doit être au plus 60');
    expect(valeurAffichee(c)).toBe('10 jours ouvrés');
    // Une nouvelle saisie efface le refus.
    saisir(c, '12');
    await waitFor(() => expect(within(c).queryByRole('alert')).toBeNull());
  });

  it('409 : changé par un autre entre-temps ; la valeur est relue, la saisie gardée, et le second envoi part sur la nouvelle version', async () => {
    const s = dessiner();
    const c = await carte();
    s.autre('atelier:seuil', 12);
    saisir(c, '8');
    fireEvent.click(within(c).getByRole('button', { name: 'Enregistrer' }));
    expect(await within(c).findByText('Changé entre-temps')).toBeTruthy();
    expect(within(c).getByText(/changé par quelqu'un d'autre depuis que vous l'avez lu/)).toBeTruthy();
    await waitFor(() => expect(valeurAffichee(c)).toBe('12 jours ouvrés'));
    expect((within(c).getByLabelText('Nouvelle valeur') as HTMLInputElement).value).toBe('8');
    fireEvent.click(within(c).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(valeurAffichee(c)).toBe('8 jours ouvrés'));
    expect(s.appels.filter((a) => a.methode === 'PUT').map((a) => a.corps)).toEqual([{ value: 8, _version: 0 }, { value: 8, _version: 1 }]);
    expect(within(c).queryByText('Changé entre-temps')).toBeNull();
  });

  it('retour au défaut, après confirmation : DELETE avec la version lue ; bouton inactif au défaut', async () => {
    const s = dessiner({ parametres: [{ ...SEUIL, value: 8, isDefault: false, _version: 1 }] });
    const c = await carte();
    expect(within(c).getByText('Modifiée')).toBeTruthy();
    fireEvent.click(within(c).getByRole('button', { name: 'Revenir au défaut' }));
    const confirmation = await screen.findByRole('tooltip');
    expect(espaces(confirmation.textContent ?? '')).toContain('vaudra 10 jours ouvrés, le défaut livré');
    await act(async () => { fireEvent.click(within(confirmation).getByRole('button', { name: 'Revenir au défaut' })); });
    await waitFor(() => expect(valeurAffichee(c)).toBe('10 jours ouvrés'));
    expect(s.appels.find((a) => a.methode === 'DELETE')).toEqual({ methode: 'DELETE', chemin: '/api/settings/atelier/seuil', corps: { _version: 1 } });
    await waitFor(() => expect((within(c).getByRole('button', { name: 'Revenir au défaut' }) as HTMLButtonElement).disabled).toBe(true));
    expect(within(c).getByText('Valeur par défaut')).toBeTruthy();
  });

  it('409 sur le retour au défaut : la saisie suit la valeur relue, « Enregistrer » reste inactif, rien n\'est renvoyé', async () => {
    const s = dessiner({ parametres: [{ ...SEUIL, value: 8, isDefault: false, _version: 1 }] });
    const c = await carte();
    s.autre('atelier:seuil', 12);
    fireEvent.click(within(c).getByRole('button', { name: 'Revenir au défaut' }));
    const confirmation = await screen.findByRole('tooltip');
    await act(async () => { fireEvent.click(within(confirmation).getByRole('button', { name: 'Revenir au défaut' })); });
    expect(await within(c).findByText('Changé entre-temps')).toBeTruthy();
    await waitFor(() => expect(valeurAffichee(c)).toBe('12 jours ouvrés'));
    // L'ancienne valeur (8) ne doit pas rester dans le champ : personne ne l'a saisie, la renvoyer écraserait 12.
    await waitFor(() => expect((within(c).getByLabelText('Nouvelle valeur') as HTMLInputElement).value).toBe('12'));
    const enregistrer = within(c).getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement;
    expect(enregistrer.disabled).toBe(true);
    fireEvent.click(enregistrer);
    expect(s.appels.filter((a) => a.methode === 'PUT')).toEqual([]);
    expect(valeurAffichee(c)).toBe('12 jours ouvrés');
  });

  it('journal, lu à l\'ouverture : modification, retour au défaut et valeur fixée au défaut, avec l\'auteur', async () => {
    const s = dessiner();
    s.journal('atelier:seuil', [
      { at: '2027-01-05T10:00:00Z', by: { login: 'K001', label: 'Khady Sarr' }, before: 10, after: 10, reset: false },
      { at: '2027-01-04T10:00:00Z', by: { login: null, label: 'Système' }, before: 8, after: 10, reset: true },
      { at: '2027-01-03T10:00:00Z', by: { login: 'K001', label: 'Khady Sarr' }, before: 10, after: 8, reset: false },
    ]);
    const c = await carte();
    expect(s.appels.some((a) => a.chemin.endsWith('/history'))).toBe(false);
    fireEvent.click(within(c).getByText('Journal des changements'));
    expect(await within(c).findByText('Fixé à 10 jours ouvrés : ne suit plus le défaut livré')).toBeTruthy();
    expect(within(c).getByText('Retour au défaut : 8 jours ouvrés → 10 jours ouvrés')).toBeTruthy();
    expect(within(c).getByText('10 jours ouvrés → 8 jours ouvrés')).toBeTruthy();
    expect(within(c).getByText('Système')).toBeTruthy();
    expect(within(c).getAllByText('Khady Sarr')).toHaveLength(2);
  });

  it('types : énumération par son libellé, booléen, date et montant mis en forme ; plusieurs modules titrés', async () => {
    dessiner({
      settings: [],
      parametres: [
        { ...SEUIL, id: 'atelier:priorite', name: 'priorite', label: 'Priorité par défaut', type: 'enum', enum: 'atelier:Priorite', default: 'BASSE', value: 'HAUTE', isDefault: false, min: undefined, max: undefined, unit: undefined, editable: false },
        { ...SEUIL, id: 'atelier:renforce', name: 'renforce', label: 'Contrôle renforcé', type: 'boolean', default: false, value: false, min: undefined, max: undefined, unit: undefined, editable: false },
        { ...SEUIL, id: 'compta:ouverture', module: 'compta', name: 'ouverture', label: 'Ouverture', type: 'date', default: '2026-09-01', value: '2026-09-01', min: '2026-01-01', max: '2027-12-31', unit: undefined, editable: false },
        { ...SEUIL, id: 'compta:tarif', module: 'compta', name: 'tarif', label: 'Tarif', type: 'amount', default: 12500, value: 12500, min: 0, max: 50000, unit: undefined, editable: false },
      ],
    });
    expect(valeurAffichee(await carte('atelier:priorite'))).toBe('Haute');
    expect(within(await carte('atelier:priorite')).getByText('Basse')).toBeTruthy();
    expect(valeurAffichee(await carte('atelier:renforce'))).toBe('Non');
    expect(valeurAffichee(await carte('compta:ouverture'))).toBe('01/09/2026');
    expect(within(await carte('compta:ouverture')).getByText('Du 01/01/2026 au 31/12/2027')).toBeTruthy();
    expect(valeurAffichee(await carte('compta:tarif'))).toBe('12 500 F CFA');
    expect(screen.getByRole('heading', { level: 2, name: 'Atelier' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'compta' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: 'Tarif' })).toBeTruthy();
  });

  it('modèle sans paramètre (pas de clé settings) : page introuvable, sans appel au serveur', async () => {
    const s = dessiner({ settings: null });
    expect(await screen.findByText('Page introuvable')).toBeTruthy();
    expect(s.appels).toEqual([]);
  });
});

describe('coquille : entrée « Paramètres »', () => {
  it('présente dans le groupe Administration si l\'utilisateur peut modifier un paramètre, sélectionnée sur la page, fil d\'Ariane', async () => {
    dessiner({ coquille: true });
    const menu = screen.getByRole('navigation', { name: 'Menu principal' });
    expect(within(menu).getByText('Administration')).toBeTruthy();
    const lien = within(menu).getByRole('link', { name: 'Paramètres' });
    expect(lien.getAttribute('href')).toBe('/parametres');
    expect(lien.closest('.ant-menu-item-selected')).toBeTruthy();
    expect(document.querySelector('.df-fil')?.textContent).toBe('Paramètres');
    await carte();
  });

  it('absente sans paramètre modifiable (liste vide) ou sans paramètre déclaré ; la page reste lisible par adresse', async () => {
    dessiner({ coquille: true, settings: [], parametres: [{ ...SEUIL, editable: false }] });
    expect(within(screen.getByRole('navigation', { name: 'Menu principal' })).queryByText('Paramètres')).toBeNull();
    expect(valeurAffichee(await carte())).toBe('10 jours ouvrés');
  });

  it('rejoint le groupe « Administration » du modèle s\'il en a un, après ses entrées', async () => {
    dessiner({ coquille: true, menu: [{ group: 'Administration', items: [{ id: 'salles', label: 'Salles', screen: 'atelier:salles', feature: 'atelier:gerer' }] }] });
    const menu = screen.getByRole('navigation', { name: 'Menu principal' });
    expect(within(menu).getAllByText('Administration')).toHaveLength(1);
    expect(within(menu).getAllByRole('link').map((l) => l.textContent)).toEqual(['Salles', 'Paramètres']);
    await carte();
  });

  it('absente quand le modèle ne déclare aucun paramètre', () => {
    dessiner({ coquille: true, settings: null, adresse: '/ailleurs' });
    expect(within(screen.getByRole('navigation', { name: 'Menu principal' })).queryByText('Administration')).toBeNull();
  });
});
