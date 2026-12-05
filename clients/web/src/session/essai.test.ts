import { describe, expect, it, vi } from 'vitest';
import { base64, CLE_PERSONA, enteteBasic, SessionDEssai } from './essai';

describe('session du mode essai', () => {
  it("écrit l'en-tête Basic du persona, accents compris", () => {
    expect(enteteBasic('awa')).toBe('Basic YXdhOmVzc2Fp');
    expect(atob(enteteBasic('awa').slice(6))).toBe('awa:essai');
    expect(base64('é')).toBe('w6k=');
  });

  it("n'a personne de connecté au départ", async () => {
    const session = new SessionDEssai();
    await expect(session.demarrer()).resolves.toBeNull();
    expect(session.estConnecte()).toBe(false);
    expect(session.cle()).toBeNull();
    await expect(session.autorisation()).resolves.toBeNull();
  });

  it('connecte un persona, le garde dans sessionStorage et prévient les abonnés', async () => {
    const session = new SessionDEssai();
    const ecouteur = vi.fn();
    const desabonner = session.abonner(ecouteur);
    await session.connecter({ persona: 'moussa' });
    expect(session.estConnecte()).toBe(true);
    expect(session.cle()).toBe('moussa');
    await expect(session.autorisation()).resolves.toBe(enteteBasic('moussa'));
    expect(window.sessionStorage.getItem(CLE_PERSONA)).toBe('moussa');
    expect(ecouteur).toHaveBeenCalledTimes(1);

    await session.connecter({ persona: 'moussa' });
    expect(ecouteur).toHaveBeenCalledTimes(1);

    desabonner();
    await session.connecter({ persona: 'awa' });
    expect(ecouteur).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem(CLE_PERSONA)).toBe('awa');
  });

  it("reprend le persona au rechargement de l'onglet", async () => {
    window.sessionStorage.setItem(CLE_PERSONA, 'fatou');
    const session = new SessionDEssai();
    expect(session.estConnecte()).toBe(false);
    await session.demarrer();
    expect(session.cle()).toBe('fatou');
  });

  it('oublie le persona à la déconnexion et quand le serveur ne le reconnaît plus', async () => {
    const session = new SessionDEssai();
    await session.connecter({ persona: 'awa' });
    await session.deconnecter();
    expect(session.estConnecte()).toBe(false);
    expect(window.sessionStorage.getItem(CLE_PERSONA)).toBeNull();

    await session.connecter({ persona: 'awa' });
    const ecouteur = vi.fn();
    session.abonner(ecouteur);
    session.oublier();
    expect(session.estConnecte()).toBe(false);
    expect(ecouteur).toHaveBeenCalledTimes(1);
  });

  it('refuse une connexion sans persona', async () => {
    await expect(new SessionDEssai().connecter()).rejects.toThrow(/persona/);
  });

  it('fonctionne sans stockage (navigation privée) le temps de la page', async () => {
    const stockage = { getItem: () => { throw new Error('refusé'); }, setItem: () => { throw new Error('refusé'); }, removeItem: () => { throw new Error('refusé'); } } as unknown as Storage;
    const session = new SessionDEssai(stockage);
    await session.demarrer();
    await session.connecter({ persona: 'awa' });
    expect(session.cle()).toBe('awa');
    const sans = new SessionDEssai(null);
    await sans.connecter({ persona: 'awa' });
    expect(sans.estConnecte()).toBe(true);
  });
});
