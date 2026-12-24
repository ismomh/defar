import { beforeEach, describe, expect, it } from 'vitest';
import type { MetaApplication } from '../api/types';
import { META } from '../tests/modele';
import { destinationsDe, proposer, trouver, type EntreeOuvrable } from './allerA';
import { dossiersRecents, RECENTS_AU_PLUS, type DossierRecent } from './dossiersRecents';

const ecran = (id: string, title: string, extra: object = {}, template = 'list') => ({ module: 'atelier', feature: 'atelier:gerer', id, title, template, entity: 'atelier:Commande', content: [{ table: { columns: ['Objet'], bind: ['objet'], ...extra } }] });
const meta = {
  ...META,
  screens: {
    'atelier:commandes': ecran('commandes', 'Commandes', { search: ['objet'], views: [{ name: 'toutes', label: 'Tout le suivi' }, { name: 'a-commander', label: 'À commander' }] }),
    'atelier:mes': ecran('mes', 'Mes demandes', { search: ['objet'] }),
    'atelier:sans': ecran('sans', 'Réceptions'),
    'atelier:fiche': ecran('fiche', 'Commande', { search: ['objet'] }, 'form'),
  },
} as unknown as MetaApplication;
const entree = (id: string, libelle: string): EntreeOuvrable => ({ cle: id, libelle, groupe: 'Achats', icone: 'file', adresse: `/e/atelier/${id}`, ecran: `atelier:${id}` });
const entrees = [entree('mes', 'Mes demandes'), entree('commandes', 'Commandes'), entree('sans', 'Réceptions'), entree('fiche', 'Saisir')];
const dossier = (n: number, plus: Partial<DossierRecent> = {}): DossierRecent => ({ entite: 'atelier:Commande', id: `c${n}`, titre: `Commande ${n}`, ecran: 'atelier:commandes', aCote: true, etat: null, ...plus });
const tout = (recents: DossierRecent[] = [], taches = 1) => destinationsDe({ meta, entrees, recents, taches, ici: 'atelier:commandes', nomDeLEcran: (r) => meta.screens[r]!.title });
const libelles = (d: ReturnType<typeof proposer>) => d.groupes.map((g) => [g.titre, ...g.destinations.map((x) => x.libelle)]);

describe('saisie comparée à un libellé', () => {
  it('au début d\'un mot, sans accents ni majuscules', () => {
    expect(trouver('Réceptions', 'rec')).toEqual([0, 3]);
    expect(trouver('À commander', 'COM')).toEqual([2, 5]);
    expect(trouver("Demandes d’achat", "d'ach")).toEqual([9, 14]);
    expect(trouver('Mes demandes', ' mes   dem ')).toEqual([0, 7]);
    expect(trouver('Recommandes', 'com')).toBeNull();
    expect(trouver('Commandes', '  ')).toBeNull();
  });
  it('garde les bonnes places quand une lettre en vaut deux ou n\'est pas composée', () => {
    expect('Re\u0301gie a\u0300 part'.slice(...trouver('Re\u0301gie a\u0300 part', 'a pa')!)).toBe('a\u0300 pa');
    expect('İle Commandes'.slice(...trouver('İle Commandes', 'com')!)).toBe('Com');
  });
});

describe('propositions de la fenêtre', () => {
  it('à l\'ouverture : dossiers récents, puis « Mes tâches » et le menu', () => {
    const d = proposer(tout([dossier(1)]), ' ');
    expect(libelles(d)).toEqual([['Ouverts récemment', 'Commande 1'], ['Écrans', 'Mes tâches', 'Mes demandes', 'Commandes', 'Réceptions', 'Saisir']]);
    expect(d.groupes[1]!.destinations[0]!.detail).toBe('1 en attente');
    expect(d.groupes[0]!.destinations[0]!.adresse).toBe('/e/atelier/commandes?ouvert=c1');
    expect(libelles(proposer(tout(), ''))).toHaveLength(1);
  });
  it('une saisie : écrans et vues, récents, puis les listes qui savent chercher, celle où l\'on est d\'abord', () => {
    const d = proposer(tout([dossier(1), dossier(2, { titre: 'Badges' })]), 'com');
    expect(libelles(d)).toEqual([
      ['Écrans et vues', 'Commandes', 'À commander'],
      ['Ouverts récemment', 'Commande 1'],
      ['Chercher dans une liste', 'Chercher « com » dans Commandes', 'Chercher « com » dans Mes demandes'],
    ]);
    expect(d.groupes[0]!.destinations[1]).toMatchObject({ adresse: '/e/atelier/commandes?vue=a-commander', detail: 'Vue de Commandes', trouve: [2, 5] });
    // Le texte cherché n'entre pas dans l'adresse.
    expect(d.groupes[2]!.destinations[0]).toMatchObject({ adresse: '/e/atelier/commandes', historique: { recherche: 'com' } });
    // La première vue s'ouvre avec l'écran.
    expect(proposer(tout(), 'tout').rien).toBe(true);
  });
  it('rien de ce nom : seulement les listes', () => {
    const d = proposer(tout(), 'ordinateur');
    expect(d.rien).toBe(true);
    expect(d.groupes.map((g) => g.titre)).toEqual(['Chercher dans une liste']);
  });
  it('tait un dossier dont l\'écran ou l\'entité n\'est plus servi', () => {
    expect(tout([dossier(1, { ecran: 'atelier:retire' }), dossier(2, { entite: 'atelier:Retiree' })]).recents).toEqual([]);
  });
});

describe('dossiers récents', () => {
  beforeEach(() => dossiersRecents.pour('essai', 'awa'));

  it('dix au plus, le dernier ouvert en tête, une fois chacun', () => {
    for (let n = 1; n <= 12; n += 1) dossiersRecents.retenir(dossier(n));
    dossiersRecents.retenir(dossier(5, { titre: 'Nouveau titre' }));
    expect(dossiersRecents.lire()).toHaveLength(RECENTS_AU_PLUS);
    expect(dossiersRecents.lire().slice(0, 2).map((d) => d.titre)).toEqual(['Nouveau titre', 'Commande 12']);
    dossiersRecents.oublier('atelier:Commande', 'c5');
    expect(dossiersRecents.lire()[0]!.id).toBe('c12');
  });
  it('survivent au rechargement de l\'onglet, jamais à la déconnexion ni à un autre utilisateur', () => {
    dossiersRecents.retenir(dossier(1));
    dossiersRecents.pour('essai', 'awa');
    expect(dossiersRecents.lire()).toHaveLength(1);
    dossiersRecents.pour('essai', 'fatou');
    expect(dossiersRecents.lire()).toHaveLength(0);
    expect(window.sessionStorage).toHaveLength(0);
    dossiersRecents.retenir(dossier(1));
    dossiersRecents.pour('essai', null);
    expect(window.sessionStorage).toHaveLength(0);
    dossiersRecents.retenir(dossier(1));
    expect(dossiersRecents.lire()).toHaveLength(0);
  });
  it('un stockage illisible ou altéré est ignoré', () => {
    for (const brut of ['{', '[]', '{"utilisateur":"awa","dossiers":[null,{"id":3}]}']) {
      window.sessionStorage.setItem('defar:essai:recents', brut);
      dossiersRecents.pour('essai', 'awa');
      expect(dossiersRecents.lire()).toEqual([]);
    }
  });
});
