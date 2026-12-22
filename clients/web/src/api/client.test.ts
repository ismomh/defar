import { describe, expect, it, vi } from 'vitest';
import { chaineDeRequete, ClientHttp, ErreurApi, estErreurApi, nomDuFichier } from './client';

function reponse(status: number, corps?: unknown, entetes: Record<string, string> = { 'content-type': 'application/json' }): Response {
  return new Response(corps === undefined ? null : typeof corps === 'string' ? corps : JSON.stringify(corps), { status, headers: entetes });
}

/** Client dont le réseau est simulé ; rend aussi les appels reçus. */
function clientSimule(repondre: (adresse: string, init: RequestInit) => Response | Promise<Response>, options: { autorisation?: string | null } = {}) {
  const appels: { adresse: string; init: RequestInit }[] = [];
  const sessionPerdue = vi.fn();
  const http = new ClientHttp({
    autorisation: () => (options.autorisation === undefined ? 'Basic YXdhOmVzc2Fp' : options.autorisation),
    surSessionPerdue: sessionPerdue,
    fetch: ((adresse: RequestInfo | URL, init?: RequestInit) => {
      appels.push({ adresse: String(adresse), init: init ?? {} });
      return Promise.resolve(repondre(String(adresse), init ?? {}));
    }) as typeof fetch,
  });
  return { http, appels, sessionPerdue };
}

const entetes = (init: RequestInit) => init.headers as Record<string, string>;

describe('fichier nommé par le serveur', () => {
  it('lit la forme encodée, sinon la forme simple', () => {
    expect(nomDuFichier("inline; filename*=UTF-8''Demandes%20d%27achat.xlsx")).toBe("Demandes d'achat.xlsx");
    expect(nomDuFichier('attachment; filename="liste.csv"')).toBe('liste.csv');
    expect(nomDuFichier("attachment; filename=\"x.csv\"; filename*=UTF-8''%C3%A9t%C3%A9.csv")).toBe('été.csv');
    expect(nomDuFichier("inline; filename*=UTF-8''%E0%A4%A")).toBeNull();
    expect(nomDuFichier(null)).toBeNull();
  });
});

describe('chaîne de requête', () => {
  it("n'envoie ni les valeurs absentes ni les valeurs vides", () => {
    expect(chaineDeRequete({ page: 0, size: 20, q: '', sort: undefined, filter: null, actif: false })).toBe('?page=0&size=20&actif=false');
    expect(chaineDeRequete({})).toBe('');
  });

  it('encode les valeurs', () => {
    expect(chaineDeRequete({ q: 'salle à manger', filter: '{"==":[{"var":"a"},1]}' })).toBe('?q=salle+%C3%A0+manger&filter=%7B%22%3D%3D%22%3A%5B%7B%22var%22%3A%22a%22%7D%2C1%5D%7D');
  });
});

describe('client HTTP', () => {
  it("appelle sous /api avec l'en-tête d'authentification et lit le JSON", async () => {
    const { http, appels } = clientSimule(() => reponse(200, { items: [] }));
    await expect(http.get('/data/m/E', { page: 1 })).resolves.toEqual({ items: [] });
    expect(appels[0]!.adresse).toBe('/api/data/m/E?page=1');
    expect(appels[0]!.init.method).toBe('GET');
    expect(entetes(appels[0]!.init)).toEqual({ accept: 'application/json', authorization: 'Basic YXdhOmVzc2Fp' });
    expect(appels[0]!.init.body).toBeUndefined();
  });

  it('envoie le corps en JSON', async () => {
    const { http, appels } = clientSimule(() => reponse(201, { id: 'x' }));
    await http.post('/data/m/E', { nom: 'Baobab' });
    expect(entetes(appels[0]!.init)['content-type']).toBe('application/json');
    expect(appels[0]!.init.body).toBe('{"nom":"Baobab"}');
  });

  it("n'authentifie pas un appel anonyme", async () => {
    const { http, appels } = clientSimule(() => reponse(200, {}));
    await http.appeler('GET', '/meta/public', { anonyme: true });
    expect(entetes(appels[0]!.init).authorization).toBeUndefined();
  });

  it('rend undefined pour une réponse sans contenu', async () => {
    const { http } = clientSimule(() => reponse(204));
    await expect(http.supprimer('/data/m/E/1')).resolves.toBeUndefined();
  });

  it('rend le contenu brut quand on le demande', async () => {
    const { http } = clientSimule(() => reponse(200, 'abc', { 'content-type': 'text/plain' }));
    const contenu = await http.appeler<Blob>('GET', '/files/1', { brut: true });
    expect(contenu.size).toBe(3);
  });

  it('transforme un problème RFC 9457 en ErreurApi, erreurs par champ comprises', async () => {
    const probleme = {
      type: 'about:blank', title: 'Données invalides', status: 422, code: 'validation', detail: 'La réservation est invalide.',
      errors: [{ path: 'fin', code: 'after', message: 'La fin doit suivre le début' }],
    };
    const { http, sessionPerdue } = clientSimule(() => reponse(422, probleme, { 'content-type': 'application/problem+json' }));
    const erreur = await http.patch('/data/m/E/1', {}).catch((e: unknown) => e);
    expect(estErreurApi(erreur)).toBe(true);
    const e = erreur as ErreurApi;
    expect(e.status).toBe(422);
    expect(e.code).toBe('validation');
    expect(e.titre).toBe('Données invalides');
    expect(e.detail).toBe('La réservation est invalide.');
    expect(e.erreurs).toEqual(probleme.errors);
    expect(sessionPerdue).not.toHaveBeenCalled();
  });

  it("donne un message en français quand le serveur n'en donne pas", async () => {
    const { http } = clientSimule(() => reponse(403, '<html>refusé</html>', { 'content-type': 'text/html' }));
    const e = await http.get('/data/m/E').catch((x: unknown) => x) as ErreurApi;
    expect(e.status).toBe(403);
    expect(e.code).toBe('http-403');
    expect(e.titre).toBe('Action non autorisée');
    expect(e.detail).toBe("Vous n'avez pas le droit de faire cette action.");
    expect(e.erreurs).toEqual([]);
  });

  it('signale la session perdue sur un 401 authentifié, pas sur un 401 anonyme', async () => {
    const connecte = clientSimule(() => reponse(401, { code: 'unauthenticated' }));
    await expect(connecte.http.get('/meta/session')).rejects.toMatchObject({ status: 401, code: 'unauthenticated' });
    expect(connecte.sessionPerdue).toHaveBeenCalledTimes(1);

    const anonyme = clientSimule(() => reponse(401, {}), { autorisation: null });
    await expect(anonyme.http.get('/meta/session')).rejects.toMatchObject({ status: 401 });
    expect(anonyme.sessionPerdue).not.toHaveBeenCalled();
  });

  it('présente une panne de réseau comme un serveur injoignable', async () => {
    const http = new ClientHttp({ fetch: (() => Promise.reject(new TypeError('Failed to fetch'))) as typeof fetch });
    const e = await http.get('/meta/public').catch((x: unknown) => x) as ErreurApi;
    expect(e.status).toBe(0);
    expect(e.code).toBe('network');
    expect(e.titre).toBe('Serveur injoignable');
  });

  it("laisse passer l'annulation d'un appel sans en faire une panne", async () => {
    const http = new ClientHttp({ fetch: (() => Promise.reject(new DOMException('annulé', 'AbortError'))) as typeof fetch });
    const e = await http.get('/x').catch((x: unknown) => x);
    expect(estErreurApi(e)).toBe(false);
    expect((e as DOMException).name).toBe('AbortError');
  });

  it('donne la référence d\'une panne du serveur, pas celle d\'un refus', async () => {
    const panne = clientSimule(() => reponse(500, { code: 'internal', detail: 'erreur inattendue', requestId: '9f3c' }));
    await expect(panne.http.get('/x')).rejects.toMatchObject({ detail: 'erreur inattendue. Référence à communiquer : 9f3c' });
    const refus = clientSimule(() => reponse(403, { code: 'forbidden', detail: 'non', requestId: '9f3c' }));
    await expect(refus.http.get('/x')).rejects.toMatchObject({ detail: 'non' });
  });

  it('refuse une réponse 200 illisible', async () => {
    const { http } = clientSimule(() => reponse(200, '<html>', { 'content-type': 'text/html' }));
    await expect(http.get('/meta/app')).rejects.toMatchObject({ code: 'bad-response' });
  });
});
