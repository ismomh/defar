import { describe, expect, it, vi } from 'vitest';
import { UserManager } from 'oidc-client-ts';
import { CHEMIN_DE_RETOUR, reglagesOidc, retourSur, SessionOidc, type GestionnaireOidc, type UtilisateurOidc } from './oidc';

const utilisateur = (partiel: Partial<UtilisateurOidc> = {}): UtilisateurOidc => ({ access_token: 'jeton-1', expired: false, profile: { sub: 'A001' }, ...partiel });

/** Gestionnaire OIDC simulé : ce que ferait la bibliothèque, sans navigateur ni fournisseur d'identité. */
function gestionnaireSimule(surcharges: Partial<GestionnaireOidc> = {}) {
  const g = {
    getUser: vi.fn<GestionnaireOidc['getUser']>(() => Promise.resolve(null)),
    signinRedirect: vi.fn<GestionnaireOidc['signinRedirect']>(() => Promise.resolve()),
    signinCallback: vi.fn<GestionnaireOidc['signinCallback']>(() => Promise.resolve(undefined)),
    signinSilent: vi.fn<GestionnaireOidc['signinSilent']>(() => Promise.resolve(null)),
    signoutRedirect: vi.fn<GestionnaireOidc['signoutRedirect']>(() => Promise.resolve()),
    removeUser: vi.fn<GestionnaireOidc['removeUser']>(() => Promise.resolve()),
    ...surcharges,
  };
  return g;
}

describe('réglages OIDC', () => {
  it("reprend l'émetteur, le client et la portée servis par meta/public", () => {
    expect(reglagesOidc({ issuer: 'https://identite.exemple.org/realms/app', clientId: 'app-web', scope: 'openid profile email' }, 'https://app.exemple.org')).toEqual({
      authority: 'https://identite.exemple.org/realms/app',
      client_id: 'app-web',
      redirect_uri: 'https://app.exemple.org/oidc/retour',
      post_logout_redirect_uri: 'https://app.exemple.org/',
      response_type: 'code',
      scope: 'openid profile email',
      automaticSilentRenew: false,
    });
    expect(reglagesOidc({ issuer: 'https://i', clientId: 'c' }, 'https://a').scope).toBe('openid profile');
  });

  it("refuse de démarrer sans émetteur ou sans client", () => {
    expect(() => reglagesOidc({ issuer: null, clientId: 'c' }, 'https://a')).toThrow(/n'est pas configurée/);
    expect(() => reglagesOidc({ issuer: 'https://i', clientId: null }, 'https://a')).toThrow();
  });

  it("produit une demande d'autorisation par code avec PKCE (S256)", async () => {
    const gestionnaire = new UserManager({
      ...reglagesOidc({ issuer: 'https://identite.exemple.org', clientId: 'app-web', scope: 'openid profile' }, 'https://app.exemple.org'),
      metadata: { issuer: 'https://identite.exemple.org', authorization_endpoint: 'https://identite.exemple.org/authorize', token_endpoint: 'https://identite.exemple.org/token' },
    });
    // La demande est construite comme pour une redirection, sans quitter la page.
    const demande = await (gestionnaire as unknown as { _client: { createSigninRequest(a: { state: unknown }): Promise<{ url: string }> } })._client.createSigninRequest({ state: { retour: '/taches' } });
    const adresse = new URL(demande.url);
    expect(`${adresse.origin}${adresse.pathname}`).toBe('https://identite.exemple.org/authorize');
    expect(adresse.searchParams.get('response_type')).toBe('code');
    expect(adresse.searchParams.get('client_id')).toBe('app-web');
    expect(adresse.searchParams.get('redirect_uri')).toBe('https://app.exemple.org/oidc/retour');
    expect(adresse.searchParams.get('scope')).toBe('openid profile');
    expect(adresse.searchParams.get('code_challenge_method')).toBe('S256');
    expect(adresse.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(adresse.searchParams.get('state')).toBeTruthy();
    expect(adresse.searchParams.has('client_secret')).toBe(false);
  });
});

describe('adresse de retour', () => {
  it("n'accepte qu'un chemin de l'application", () => {
    expect(retourSur('/e/achats/demandes?x=1')).toBe('/e/achats/demandes?x=1');
    expect(retourSur('https://ailleurs.exemple.org/')).toBe('/');
    expect(retourSur('//ailleurs.exemple.org/')).toBe('/');
    expect(retourSur(undefined)).toBe('/');
    expect(retourSur(12)).toBe('/');
  });
});

describe('session OIDC', () => {
  it('reprend la session gardée par la bibliothèque', async () => {
    const g = gestionnaireSimule({ getUser: vi.fn(() => Promise.resolve(utilisateur())) });
    const session = new SessionOidc(g, () => '/taches');
    await expect(session.demarrer()).resolves.toBeNull();
    expect(session.estConnecte()).toBe(true);
    expect(session.cle()).toBe('A001');
    await expect(session.autorisation()).resolves.toBe('Bearer jeton-1');
    expect(g.signinCallback).not.toHaveBeenCalled();
  });

  it("n'a personne de connecté sans session gardée, même si le stockage échoue", async () => {
    const session = new SessionOidc(gestionnaireSimule({ getUser: vi.fn(() => Promise.reject(new Error('stockage'))) }), () => '/');
    await session.demarrer();
    expect(session.estConnecte()).toBe(false);
    await expect(session.autorisation()).resolves.toBeNull();
  });

  it("envoie chez le fournisseur d'identité en gardant l'adresse à retrouver", async () => {
    const g = gestionnaireSimule();
    const session = new SessionOidc(g, () => '/');
    await session.connecter({ retour: '/e/achats/demandes' });
    expect(g.signinRedirect).toHaveBeenCalledWith({ state: { retour: '/e/achats/demandes' } });
    await session.connecter({ retour: 'https://ailleurs.exemple.org' });
    expect(g.signinRedirect).toHaveBeenLastCalledWith({ state: { retour: '/' } });
  });

  it("au retour du fournisseur, échange le code et rend l'adresse d'avant la connexion", async () => {
    const g = gestionnaireSimule({ signinCallback: vi.fn(() => Promise.resolve(utilisateur({ state: { retour: '/taches' } }))) });
    const session = new SessionOidc(g, () => CHEMIN_DE_RETOUR);
    await expect(session.demarrer()).resolves.toBe('/taches');
    expect(session.estConnecte()).toBe(true);
    expect(g.getUser).not.toHaveBeenCalled();
    await expect(session.autorisation()).resolves.toBe('Bearer jeton-1');
  });

  it("revient à l'écran de connexion quand le retour est refusé ou rejoué", async () => {
    const g = gestionnaireSimule({ signinCallback: vi.fn(() => Promise.reject(new Error('No matching state found in storage'))) });
    const session = new SessionOidc(g, () => CHEMIN_DE_RETOUR);
    await expect(session.demarrer()).resolves.toBe('/');
    expect(session.estConnecte()).toBe(false);
  });

  it("renouvelle en silence un jeton expiré, une seule fois pour des appels simultanés", async () => {
    const perime = utilisateur({ expired: true });
    const g = gestionnaireSimule({ getUser: vi.fn(() => Promise.resolve(utilisateur())), signinSilent: vi.fn(() => Promise.resolve(utilisateur({ access_token: 'jeton-2' }))) });
    const session = new SessionOidc(g, () => '/');
    await session.demarrer();
    (session as unknown as { utilisateur: UtilisateurOidc }).utilisateur = perime;
    const [a, b] = await Promise.all([session.autorisation(), session.autorisation()]);
    expect(a).toBe('Bearer jeton-2');
    expect(b).toBe('Bearer jeton-2');
    expect(g.signinSilent).toHaveBeenCalledTimes(1);
  });

  it('renouvelle dès le démarrage une session gardée mais expirée', async () => {
    const g = gestionnaireSimule({ getUser: vi.fn(() => Promise.resolve(utilisateur({ expired: true }))), signinSilent: vi.fn(() => Promise.resolve(utilisateur({ access_token: 'jeton-3' }))) });
    const session = new SessionOidc(g, () => '/');
    await session.demarrer();
    await expect(session.autorisation()).resolves.toBe('Bearer jeton-3');
  });

  it('oublie la session quand le renouvellement échoue, et prévient', async () => {
    const g = gestionnaireSimule({ getUser: vi.fn(() => Promise.resolve(utilisateur())), signinSilent: vi.fn(() => Promise.reject(new Error('login_required'))) });
    const session = new SessionOidc(g, () => '/');
    await session.demarrer();
    const ecouteur = vi.fn();
    session.abonner(ecouteur);
    (session as unknown as { utilisateur: UtilisateurOidc }).utilisateur = utilisateur({ expired: true });
    await expect(session.autorisation()).resolves.toBeNull();
    expect(session.estConnecte()).toBe(false);
    expect(g.removeUser).toHaveBeenCalledTimes(1);
    expect(ecouteur).toHaveBeenCalledTimes(1);
  });

  it("déconnecte aussi chez le fournisseur d'identité, et localement s'il ne répond pas", async () => {
    const g = gestionnaireSimule({ getUser: vi.fn(() => Promise.resolve(utilisateur())) });
    const session = new SessionOidc(g, () => '/');
    await session.demarrer();
    const ecouteur = vi.fn();
    session.abonner(ecouteur);
    await session.deconnecter();
    expect(session.estConnecte()).toBe(false);
    expect(g.signoutRedirect).toHaveBeenCalledTimes(1);
    expect(g.removeUser).not.toHaveBeenCalled();
    expect(ecouteur).toHaveBeenCalledTimes(1);

    const sourd = gestionnaireSimule({ getUser: vi.fn(() => Promise.resolve(utilisateur())), signoutRedirect: vi.fn(() => Promise.reject(new Error('pas de end_session_endpoint'))) });
    const autre = new SessionOidc(sourd, () => '/');
    await autre.demarrer();
    await autre.deconnecter();
    expect(sourd.removeUser).toHaveBeenCalledTimes(1);
  });
});
