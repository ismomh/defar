import { describe, expect, it } from 'vitest';
import { Api, cheminDesDonnees, decouperReference, requeteDeListe } from './api';
import { ClientHttp } from './client';

interface Appel { methode: string; adresse: string; corps: unknown; autorisation: string | undefined }

/** API dont le réseau est simulé : chaque appel reçoit la réponse suivante de la file. */
function apiSimulee(reponses: unknown[]) {
  const appels: Appel[] = [];
  const file = [...reponses];
  const http = new ClientHttp({
    autorisation: () => 'Basic cGVyc29uYTplc3NhaQ==',
    fetch: ((adresse: RequestInfo | URL, init?: RequestInit) => {
      const corps = init?.body;
      appels.push({
        methode: init?.method ?? 'GET',
        adresse: decodeURIComponent(String(adresse)),
        corps: typeof corps === 'string' ? JSON.parse(corps) : corps,
        autorisation: (init?.headers as Record<string, string>).authorization,
      });
      const suivante = file.shift();
      return Promise.resolve(new Response(suivante === undefined ? null : JSON.stringify(suivante), { status: suivante === undefined ? 204 : 200 }));
    }) as typeof fetch,
  });
  return { api: new Api(http), appels };
}

describe('références et chemins', () => {
  it('découpe une référence qualifiée', () => {
    expect(decouperReference('reservations:Salle')).toEqual({ module: 'reservations', nom: 'Salle' });
    expect(cheminDesDonnees('rh-socle:Agent')).toBe('/data/rh-socle/Agent');
  });

  it('refuse une référence sans module', () => {
    expect(() => decouperReference('Salle')).toThrow(/non qualifiée/);
    expect(() => decouperReference(':Salle')).toThrow();
    expect(() => decouperReference('reservations:')).toThrow();
  });
});

describe('paramètres de liste', () => {
  it('écrit tri, champs et filtre comme le contrat les attend', () => {
    expect(requeteDeListe({ page: 2, size: 20, sort: ['-debut', 'salle.nom'], q: '  baobab ', filter: { '==': [{ var: 'salle' }, 'id-1'] }, fields: ['objet', 'salle.nom'], screen: 'm:liste' })).toEqual({
      page: 2, size: 20, sort: '-debut,salle.nom', q: 'baobab', filter: '{"==":[{"var":"salle"},"id-1"]}', fields: 'objet,salle.nom', screen: 'm:liste',
    });
  });

  it('omet ce qui est vide', () => {
    expect(requeteDeListe({ sort: [], q: '   ', fields: [] })).toEqual({ page: undefined, size: undefined, sort: undefined, q: undefined, filter: undefined, fields: undefined, screen: undefined });
  });
});

describe('opérations du contrat', () => {
  it('lit les métadonnées : publiques sans authentification, les autres avec', async () => {
    const { api, appels } = apiSimulee([{ name: 'a' }, { login: 'A001' }, { format: 'x' }]);
    await api.metaPublique();
    await api.metaSession();
    await api.metaApplication();
    expect(appels.map((a) => [a.adresse, a.autorisation !== undefined])).toEqual([['/api/meta/public', false], ['/api/meta/session', true], ['/api/meta/app', true]]);
  });

  it('liste, lit, crée, modifie, supprime', async () => {
    const { api, appels } = apiSimulee([{ items: [], page: 0, size: 20, total: 0 }, { id: '1' }, { objet: 'x' }, { id: '2' }, { id: '1' }, undefined]);
    await api.lister('m:E', { page: 0, size: 20, sort: ['-debut'], screen: 'm:liste' });
    await api.lire('m:E', 'a/b');
    await api.defauts('m:E');
    await api.creer('m:E', { objet: 'Point hebdomadaire' });
    await api.modifier('m:E', '1', { objet: 'Revue', _version: 3 });
    await api.supprimer('m:E', '1');
    expect(appels.map((a) => `${a.methode} ${a.adresse}`)).toEqual([
      'GET /api/data/m/E?page=0&size=20&sort=-debut&screen=m:liste',
      'GET /api/data/m/E/a/b',
      'GET /api/data/m/E/defaults',
      'POST /api/data/m/E',
      'PATCH /api/data/m/E/1',
      'DELETE /api/data/m/E/1',
    ]);
    expect(appels[3]!.corps).toEqual({ objet: 'Point hebdomadaire' });
    expect(appels[4]!.corps).toEqual({ objet: 'Revue', _version: 3 });
  });

  it("encode l'identifiant dans le chemin", async () => {
    const appels: string[] = [];
    const api = new Api(new ClientHttp({ fetch: ((a: RequestInfo | URL) => { appels.push(String(a)); return Promise.resolve(new Response('{}')); }) as typeof fetch }));
    await api.lire('m:E', 'a/b ?');
    expect(appels[0]).toBe('/api/data/m/E/a%2Fb%20%3F');
  });

  it('valide sans enregistrer et rend les erreurs', async () => {
    const { api, appels } = apiSimulee([{ errors: [{ path: 'fin', code: 'after', message: 'La fin doit suivre le début' }] }, {}]);
    await expect(api.valider('m:E', { fin: 'x' })).resolves.toEqual([{ path: 'fin', code: 'after', message: 'La fin doit suivre le début' }]);
    await expect(api.valider('m:E', {})).resolves.toEqual([]);
    expect(appels[0]!.adresse).toBe('/api/data/m/E/validate');
  });

  it('lit les enregistrements liés par une relation', async () => {
    const { api, appels } = apiSimulee([{ items: [] }]);
    await api.lies('m:Salle', 's1', 'reservations', { sort: ['-debut'], size: 10 });
    expect(appels[0]!.adresse).toBe('/api/data/m/Salle/s1/reservations?size=10&sort=-debut');
  });

  it("déclenche une transition avec les valeurs exigées et la version, sans rien d'inutile", async () => {
    const { api, appels } = apiSimulee([{ id: '1' }, { id: '1' }]);
    await api.declencher('m:E', '1', 'refuser', { values: { motifRefus: 'Salle indisponible' }, _version: 4 });
    await api.declencher('m:E', '1', 'soumettre', { values: {} });
    expect(appels[0]!.adresse).toBe('/api/data/m/E/1/transitions/refuser');
    expect(appels[0]!.corps).toEqual({ values: { motifRefus: 'Salle indisponible' }, _version: 4 });
    expect(appels[1]!.corps).toEqual({});
  });

  it('valide une transition à blanc et rend ses erreurs de validation', async () => {
    const { api, appels } = apiSimulee([{ errors: [{ path: 'motifRefus', code: 'required', message: 'Obligatoire' }] }, { errors: [] }]);
    await expect(api.validerTransition('m:E', '1', 'refuser', { values: {}, _version: 4 })).resolves.toEqual([{ path: 'motifRefus', code: 'required', message: 'Obligatoire' }]);
    await expect(api.validerTransition('m:E', '1', 'refuser', { values: { motifRefus: 'Non' } })).resolves.toEqual([]);
    expect(appels[0]!.adresse).toBe('/api/data/m/E/1/transitions/refuser/validate');
    expect(appels[0]!.corps).toEqual({ _version: 4 });
    expect(appels[1]!.corps).toEqual({ values: { motifRefus: 'Non' } });
  });

  it("évalue les conditions d'affichage d'un écran", async () => {
    const { api, appels } = apiSimulee([{ conditions: { 'm:estGrande': true } }, {}]);
    await expect(api.conditions('m:detail', { capacite: 40 })).resolves.toEqual({ 'm:estGrande': true });
    await expect(api.conditions('m:detail', {})).resolves.toEqual({});
    expect(appels[0]!.adresse).toBe('/api/screens/m/detail/conditions');
    expect(appels[0]!.corps).toEqual({ capacite: 40 });
  });

  it('compte et lit les tâches et les notifications', async () => {
    const { api, appels } = apiSimulee([{ count: 3 }, { items: [] }, { count: 1 }, { items: [] }, undefined]);
    await expect(api.nombreDeTaches()).resolves.toBe(3);
    await api.taches({ page: 0, size: 20 });
    await expect(api.nombreDeNotifications()).resolves.toBe(1);
    await api.notifications({ unread: true, size: 5 });
    await api.marquerLue('n1');
    expect(appels.map((a) => `${a.methode} ${a.adresse}`)).toEqual([
      'GET /api/tasks/count', 'GET /api/tasks?page=0&size=20', 'GET /api/notifications/count', 'GET /api/notifications?size=5&unread=true', 'POST /api/notifications/n1/read',
    ]);
  });

  it("dépose un fichier avec l'entité et l'attribut qui le contrôlent", async () => {
    const { api, appels } = apiSimulee([{ id: 'f1', name: 'devis.pdf', size: 3, contentType: 'application/pdf' }]);
    await api.deposer(new File(['abc'], 'devis.pdf', { type: 'application/pdf' }), { entite: 'm:E', attribut: 'devis' });
    const formulaire = appels[0]!.corps as FormData;
    expect(appels[0]!.adresse).toBe('/api/files');
    expect([...formulaire.keys()]).toEqual(['entity', 'attribute', 'file']);
    expect(formulaire.get('entity')).toBe('m:E');
    expect((formulaire.get('file') as File).name).toBe('devis.pdf');
  });

  it('contrôle puis applique une reprise de données, le fichier dans le champ file, et lit le journal et un lot', async () => {
    const { api, appels } = apiSimulee([{ window: { open: true, until: null }, items: [] }, { id: 'l1' }, { id: 'l1' }, { items: [] }, { id: 'l1' }]);
    const fichier = new File(['Code;Libellé'], 'categories.csv', { type: 'text/csv' });
    await api.reprises();
    await api.controlerReprise('fournitures:categories', fichier);
    await api.appliquerReprise('fournitures:categories', 'l1', fichier);
    await api.lotsDeReprise('fournitures:categories', { page: 2, size: 10 });
    await api.lotDeReprise('fournitures:categories', 'l1', { outcome: 'warnings', page: 1, size: 50 });
    expect(appels.map((a) => `${a.methode} ${a.adresse}`)).toEqual([
      'GET /api/imports',
      'POST /api/imports/fournitures/categories/check',
      'POST /api/imports/fournitures/categories/runs/l1/apply',
      'GET /api/imports/fournitures/categories/runs?page=2&size=10',
      'GET /api/imports/fournitures/categories/runs/l1?outcome=warnings&page=1&size=50',
    ]);
    for (const appel of appels.slice(1, 3)) {
      const formulaire = appel.corps as FormData;
      expect([...formulaire.keys()]).toEqual(['file']);
      expect((formulaire.get('file') as File).name).toBe('categories.csv');
    }
  });

  it("pilote le mode essai sans en-tête d'authentification", async () => {
    const { api, appels } = apiSimulee([{ personas: { awa: { label: 'Awa', login: 'A001', roles: ['agent'] } } }, { instant: '2027-01-04T09:00:00Z' }, { instant: '2027-01-04T08:00:00Z' }, { items: [] }]);
    await expect(api.personas()).resolves.toHaveProperty('awa.login', 'A001');
    await expect(api.avancerHorloge('PT1H')).resolves.toBe('2027-01-04T09:00:00Z');
    await expect(api.reinitialiser()).resolves.toBe('2027-01-04T08:00:00Z');
    await expect(api.nonImplementes()).resolves.toEqual([]);
    expect(appels.map((a) => `${a.methode} ${a.adresse}`)).toEqual(['GET /api/essai/personas', 'POST /api/essai/horloge', 'POST /api/essai/reinitialiser', 'GET /api/essai/non-implementes']);
    expect(appels[1]!.corps).toEqual({ avancer: 'PT1H' });
    expect(appels.every((a) => a.autorisation === undefined)).toBe(true);
  });

  it("lit l'horloge de l'essai sans la changer (GET /api/essai/horloge)", async () => {
    const { api, appels } = apiSimulee([{ instant: '2027-01-04T08:00:00Z', frozen: true }, { instant: '2026-06-01T00:00:00.500Z', frozen: false }]);
    await expect(api.lireHorloge()).resolves.toEqual({ instant: '2027-01-04T08:00:00Z', reelle: false });
    await expect(api.lireHorloge()).resolves.toEqual({ instant: '2026-06-01T00:00:00.500Z', reelle: true });
    expect(appels.map((a) => `${a.methode} ${a.adresse}`)).toEqual(['GET /api/essai/horloge', 'GET /api/essai/horloge']);
    expect(appels.every((a) => a.autorisation === undefined)).toBe(true);
  });
});
