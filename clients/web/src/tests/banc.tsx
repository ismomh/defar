// Banc de test du rendu : un écran, son enregistrement et une API simulée autour d'un contenu wf.
import type { ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult } from '@testing-library/react';
import { App as Antd, Form } from 'antd';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { Api } from '../api/api';
import { ClientHttp } from '../api/client';
import type { Ecran, EnTeteDEcran, Enregistrement, FormatDExport, MetaPublique, MetaSession, ModeleDEcran, Reference } from '../api/types';
import { ContexteApplication, ContexteSocle } from '../contexte';
import type { Formulaire } from '../ecrans/formulaire';
import { Contenu } from '../rendu';
import { ContexteEcran, type ContexteDEcran } from '../rendu/contexte';
import { normaliserContenu } from '../rendu/noeuds';
import { SessionDEssai } from '../session/essai';
import { META, REGION } from './modele';

export interface OptionsDeBanc {
  entite?: Reference | null;
  /** Enregistrement affiché : il fait de l'écran un formulaire. */
  enregistrement?: Enregistrement | null;
  formulaire?: Partial<Formulaire>;
  conditions?: Record<string, boolean> | null;
  /** Réponses de l'API simulée, par début de chemin (« GET /api/data/atelier/Commande »). */
  reponses?: Record<string, unknown>;
  /** Modèle d'écran (défaut : form avec un formulaire, dashboard sinon). */
  template?: ModeleDEcran;
  /** En-tête déclaré par l'écran. */
  header?: EnTeteDEcran;
  /** Adresse de départ du routeur (« /?etape=2 »). */
  adresse?: string;
  /** Délai des réponses de l'API simulée, en millisecondes. */
  delai?: number;
  /** Formats que le serveur annonce savoir exporter. */
  exports?: FormatDExport[];
}

/** Formulaire factice autour d'un enregistrement : les écritures sont des espions. */
export function formulaireFactice(enregistrement: Enregistrement | null, surcharges: Partial<Formulaire> = {}): Formulaire {
  return {
    entite: 'atelier:Commande',
    definition: META.entities['atelier:Commande']!,
    creation: enregistrement === null,
    id: enregistrement?.id ?? null,
    chargement: false,
    erreur: null,
    enregistrement,
    valeurs: enregistrement ?? {},
    modifie: false,
    erreurs: {},
    alertes: [],
    occupation: null,
    permissionsDeCreation: null,
    definir: vi.fn(),
    enregistrer: vi.fn(() => Promise.resolve(enregistrement)),
    corps: vi.fn(() => ({})),
    afficherErreurs: vi.fn(),
    supprimer: vi.fn(() => Promise.resolve(true)),
    declencher: vi.fn(() => Promise.resolve(enregistrement)),
    abandonner: vi.fn(),
    emporter: vi.fn(),
    recharger: vi.fn(() => Promise.resolve()),
    ...surcharges,
  };
}

export function dessiner(contenuBrut: unknown, options: OptionsDeBanc = {}): RenderResult & { formulaire: Formulaire | null; appels: string[]; compter: ContexteDEcran['compter'] } {
  const appels: string[] = [];
  const http = new ClientHttp({
    fetch: ((adresse: RequestInfo | URL, init?: RequestInit) => {
      const cle = `${init?.method ?? 'GET'} ${decodeURIComponent(String(adresse))}`;
      appels.push(cle);
      const trouvee = Object.entries(options.reponses ?? {}).find(([debut]) => cle.startsWith(debut));
      const reponse = () => new Response(JSON.stringify(trouvee ? trouvee[1] : { items: [], page: 1, size: 20, total: 0 }), { status: 200 });
      return options.delai ? new Promise<Response>((ok) => setTimeout(() => ok(reponse()), options.delai)) : Promise.resolve(reponse());
    }) as typeof fetch,
  });
  const contenu = normaliserContenu(contenuBrut);
  const entite = options.entite === undefined ? 'atelier:Commande' : options.entite;
  const formulaire = options.enregistrement !== undefined || options.formulaire ? formulaireFactice(options.enregistrement ?? null, options.formulaire) : null;
  const ecran: Ecran = { module: 'atelier', feature: 'atelier:commander', id: 'banc', title: 'Banc', template: options.template ?? (formulaire ? 'form' : 'dashboard'), entity: entite, header: options.header, content: [] };
  const contexte: ContexteDEcran = {
    ref: 'atelier:banc', ecran, entite, contenu, formulaire,
    conditions: options.conditions === undefined ? {} : options.conditions,
    selection: null, exportables: new Map(), compte: null, compter: vi.fn(), panneau: null, ouverts: new Set(), ouvrir: vi.fn(), fermer: vi.fn(), aller: vi.fn(),
  };
  const socle = { api: new Api(http), fournisseur: new SessionDEssai(null), publique: { name: 'essai-unitaire', auth: { mode: 'essai' }, trial: true } as unknown as MetaPublique, region: REGION };
  const application = { cle: 'awa', session: { login: 'A001', label: 'Awa Diop', roles: ['agent'] } as unknown as MetaSession, meta: options.exports ? { ...META, exports: options.exports } : META };
  const memoire = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const arbre: ReactElement = (
    <Antd>
      <QueryClientProvider client={memoire}>
        <MemoryRouter initialEntries={[options.adresse ?? '/']}>
          <ContexteSocle.Provider value={socle}>
            <ContexteApplication.Provider value={application}>
              <ContexteEcran.Provider value={contexte}>
                <Form layout="vertical" component="div"><Contenu noeuds={contenu} bloc /></Form>
              </ContexteEcran.Provider>
            </ContexteApplication.Provider>
          </ContexteSocle.Provider>
        </MemoryRouter>
      </QueryClientProvider>
    </Antd>
  );
  return { ...render(arbre), formulaire, appels, compter: contexte.compter };
}
