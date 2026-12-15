import { describe, expect, it } from 'vitest';
import { ErreurApi } from './api/client';
import type { MetaApplication } from './api/types';
import { couleurPrimaire, creerFournisseur, familleDePolice, PILE_SYSTEME, regionalisation, regleDePolice, teinte } from './App';
import { ressourceDuTheme } from './outils';
import { adresses } from './contexte';
import { adresseDeNotification } from './coquille/Notifications';
import { entreeDeMenu, premiereEntree } from './coquille/Coquille';
import { adresseDeTache } from './coquille/Taches';
import { detailDEtape } from './ecrans/Approbation';
import { sorteDe } from './ecrans/Erreurs';
import { formulaireGenere } from './ecrans/PageEcran';
import { META } from './tests/modele';

const AVEC_ECRANS = {
  ...META,
  menu: [
    { group: 'Atelier', items: [{ id: 'commandes', label: 'Commandes', screen: 'atelier:commande-liste', feature: 'atelier:commander' }] },
    { group: 'Référentiels', items: [{ id: 'clients', label: 'Clients', screen: 'atelier:clients', feature: 'atelier:administrer' }] },
  ],
  screens: {
    'atelier:commande-liste': { module: 'atelier', feature: 'atelier:commander', id: 'commande-liste', title: 'Commandes', template: 'list', entity: 'atelier:Commande', content: [] },
    'atelier:commande-detail': { module: 'atelier', feature: 'atelier:commander', id: 'commande-detail', title: 'Commande', template: 'form', entity: 'atelier:Commande', content: [] },
    'atelier:clients': { module: 'atelier', feature: 'atelier:administrer', id: 'clients', title: 'Clients', template: 'list', entity: 'atelier:Client', content: [] },
  },
} as unknown as MetaApplication;

describe('réglages servis par meta/public', () => {
  it('reprend la langue, le fuseau et la devise, avec des replis sûrs', () => {
    expect(regionalisation({ locale: { language: 'fr', timezone: 'Africa/Dakar', currency: 'XOF' } })).toEqual({ langue: 'fr', fuseau: 'Africa/Dakar', devise: 'XOF' });
    expect(regionalisation({ locale: { language: '<x>', timezone: 'Lune/Base', currency: 'sou' } })).toEqual({ langue: 'fr', fuseau: 'UTC', devise: null });
    expect(regionalisation({})).toEqual({ langue: 'fr', fuseau: 'UTC', devise: null });
  });

  it('reprend la couleur primaire du thème si elle est sûre', () => {
    expect(couleurPrimaire({ designSystem: { primaryColor: '#14532D' } })).toBe('#14532D');
    expect(couleurPrimaire({ designSystem: { primaryColor: 'red; background:url(x)' } })).toBe('#1F4E79');
    expect(couleurPrimaire({})).toBe('#1F4E79');
    expect(teinte('#000000', 0.5)).toBe('#808080');
    expect(teinte('#fff', 0.2)).toBe('#ffffff');
  });

  it('applique le logo et la police servis par le serveur, jamais une autre adresse', () => {
    const empreinte = 'a'.repeat(64);
    const chemin = `/api/meta/assets/${empreinte}`;
    expect(ressourceDuTheme(chemin)).toBe(chemin);
    expect(ressourceDuTheme('https://exemple.invalid/logo.png')).toBeNull();
    expect(ressourceDuTheme(`/api/meta/assets/${empreinte}?x`)).toBeNull();
    expect(ressourceDuTheme("/api/meta/assets/a') ; x")).toBeNull();
    expect(ressourceDuTheme(undefined)).toBeNull();
    expect(familleDePolice({ designSystem: { font: chemin } })).toBe(`'df-police-du-theme', ${PILE_SYSTEME}`);
    expect(regleDePolice({ designSystem: { font: chemin } })).toBe(`@font-face { font-family: 'df-police-du-theme'; src: url('${chemin}'); font-display: swap; }`);
    // Sans police déclarée (ou avec une valeur qui n'est pas un chemin du serveur), la pile système reste.
    expect(familleDePolice({})).toBe(PILE_SYSTEME);
    expect(familleDePolice({ designSystem: { font: 'assets/polices/texte.ttf' } })).toBe(PILE_SYSTEME);
    expect(regleDePolice({ designSystem: { font: 'https://exemple.invalid/p.ttf' } })).toBeNull();
  });

  it("choisit la session d'après le mode d'authentification", () => {
    expect(creerFournisseur({ name: 'a', auth: { mode: 'essai' }, trial: true } as never).mode).toBe('essai');
    expect(creerFournisseur({ name: 'a', auth: { mode: 'oidc', issuer: 'https://identite.exemple.org', clientId: 'app' }, trial: false } as never).mode).toBe('oidc');
    expect(() => creerFournisseur({ name: 'a', auth: { mode: 'oidc', issuer: null, clientId: null }, trial: false } as never)).toThrow(/n'est pas configurée/);
  });
});

describe('adresses', () => {
  it('écrit des adresses lisibles', () => {
    expect(adresses.ecran('atelier:commande-liste')).toBe('/e/atelier/commande-liste');
    expect(adresses.creation('atelier:commande-detail')).toBe('/e/atelier/commande-detail/nouveau');
    expect(adresses.enregistrement('atelier:commande-detail', 'a b')).toBe('/e/atelier/commande-detail/a%20b');
  });

  it("mène d'une tâche ou d'une notification à l'écran de l'enregistrement", () => {
    expect(adresseDeTache(AVEC_ECRANS, { entity: 'atelier:Commande', record: { id: 'c1', _display: 'Papier' }, screen: null })).toBe('/e/atelier/commande-detail/c1');
    expect(adresseDeTache(AVEC_ECRANS, { entity: 'atelier:Commande', record: { id: 'c1', _display: 'Papier' }, screen: 'atelier:commande-liste' })).toBe('/e/atelier/commande-liste/c1');
    expect(adresseDeTache(AVEC_ECRANS, { entity: 'atelier:Ligne', record: { id: 'l1', _display: 'x' }, screen: 'atelier:cache' })).toBeNull();
    expect(adresseDeNotification(AVEC_ECRANS, { entity: 'atelier:Commande', record: 'c1', screen: null })).toBe('/e/atelier/commande-detail/c1');
    expect(adresseDeNotification(AVEC_ECRANS, { entity: 'atelier:Commande', record: null, screen: null })).toBeNull();
    expect(adresseDeNotification(AVEC_ECRANS, { entity: null, record: 'c1', screen: null })).toBeNull();
  });

  it("retrouve l'entrée de menu d'un écran, par l'écran puis par sa fonctionnalité", () => {
    expect(entreeDeMenu(AVEC_ECRANS, 'atelier:clients')?.entree.id).toBe('clients');
    expect(entreeDeMenu(AVEC_ECRANS, 'atelier:commande-detail')?.entree.id).toBe('commandes');
    expect(entreeDeMenu(AVEC_ECRANS, 'atelier:inconnu')).toBeNull();
    expect(entreeDeMenu(AVEC_ECRANS, null)).toBeNull();
    expect(premiereEntree(AVEC_ECRANS)?.id).toBe('commandes');
    expect(premiereEntree(META)).toBeNull();
  });
});

describe('workflow et erreurs', () => {
  it("dit en une phrase où en est une étape d'approbation", () => {
    expect(detailDEtape({ label: 'Chef', status: 'approved', by: { login: 'A002', label: 'Moussa Fall' }, at: '2027-01-04T09:30:00Z' }, 'Africa/Dakar')).toBe('Approuvée par Moussa Fall le 04/01/2027 09:30');
    expect(detailDEtape({ label: 'Chef', status: 'rejected', by: { login: 'A002', label: 'Moussa Fall' } }, 'UTC')).toBe('Rejetée par Moussa Fall');
    expect(detailDEtape({ label: 'Contrôle', status: 'pending', since: '2027-01-04T08:00:00Z', approvers: [{ login: 'A005', label: 'Mariama Ba' }, { login: 'A004', label: 'Ibrahima Sow' }] }, 'Africa/Dakar')).toBe('En attente de Mariama Ba, Ibrahima Sow, depuis le 04/01/2027 08:00');
    expect(detailDEtape({ label: 'Contrôle', status: 'pending' }, 'UTC')).toBe('En attente de décision');
    expect(detailDEtape({ label: 'Chef', status: 'pending', since: '2027-01-04T08:00:00Z', approvers: [] }, 'UTC')).toBe('Bloquée : aucun approbateur ne peut décider, depuis le 04/01/2027 08:00');
    expect(detailDEtape({ label: 'Direction', status: 'waiting' }, 'UTC')).toBe('À venir');
    expect(detailDEtape({ label: 'Direction', status: 'skipped' }, 'UTC')).toBe('Non requise');
  });

  it("classe une erreur de lecture en page d'erreur", () => {
    expect(sorteDe(new ErreurApi(403))).toBe('refuse');
    expect(sorteDe(new ErreurApi(404))).toBe('introuvable');
    expect(sorteDe(new ErreurApi(500))).toBe('panne');
    expect(sorteDe(new Error('autre'))).toBe('panne');
  });

  it("génère un formulaire pour une entité sans écran décrit", () => {
    const noms: string[] = [];
    const visiter = (noeuds: ReturnType<typeof formulaireGenere>): void => {
      for (const n of noeuds) {
        if (n.type !== 'composant') continue;
        if (n.nom === 'field' && typeof n.attributs.bind === 'string') noms.push(n.attributs.bind);
        if (n.nom === 'button') noms.push(`bouton:${String(n.attributs.operation)}`);
        visiter(n.contenu);
      }
    };
    visiter(formulaireGenere(META, 'atelier:Client'));
    expect(noms).toEqual(expect.arrayContaining(['nom', 'ville', 'bouton:save']));
  });
});
