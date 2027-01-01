import { beforeEach, expect, it } from 'vitest';
import { abandonner, adresseDePage, lireRoute, noterEnCours, question, route } from '../cadre/route';

beforeEach(() => { location.hash = ''; });
const attendre = () => new Promise((ok) => { setTimeout(ok, 0); });

it('lit les adresses de l\'ancien studio', () => {
  expect(lireRoute('#/')).toMatchObject({ vue: 'accueil', element: null });
  expect(lireRoute('#/propositions/p3')).toMatchObject({ vue: 'revue', id: 'p3' });
  expect(lireRoute('#/modele/objets/achats/Demande')).toMatchObject({ vue: 'objets', element: { sorte: 'entite', module: 'achats', nom: 'Demande' }, panneau: null });
  expect(lireRoute('#/modele/ecrans?nouveau=achats/demander')).toMatchObject({ vue: 'ecrans', creation: { module: 'achats', fonctionnalite: 'demander' } });
  expect(lireRoute('#/modele/objets/a/b/c/d')).toMatchObject({ vue: 'objets', element: null, invalide: true });
});
it('une adresse inconnue le dit, au lieu de montrer l\'accueil', () => {
  for (const a of ['#/livraison', '#/modele/rien', '#/propositions/x']) expect(lireRoute(a).vue).toBe('inconnue');
  expect(lireRoute('').vue).toBe('accueil');
});
it('un attribut ou une transition ouvre le panneau de sa fiche', () => {
  const m = lireRoute('#/modele/objets/achats/Demande?membre=objet');
  expect(m.element).toMatchObject({ sorte: 'entite', nom: 'Demande' });
  expect(m.panneau).toMatchObject({ sorte: 'membre', nom: 'objet' });
  expect(adresseDePage(m)).toBe('#/modele/objets/achats/Demande');
  const t = lireRoute('#/modele/cycles/achats/demander/workflow/valider');
  expect(t.element).toMatchObject({ sorte: 'cycle', nom: 'workflow' });
  expect(t.panneau).toMatchObject({ sorte: 'transition', nom: 'valider' });
});
it('un élément s\'ouvre dans le panneau de n\'importe quelle page', () => {
  const r = lireRoute('#/modele/droits?panneau=objets%2Fachats%2FDemande&vue=schema');
  expect(r).toMatchObject({ vue: 'droits', schema: true, panneau: { sorte: 'entite', module: 'achats', nom: 'Demande' } });
  expect(adresseDePage(r)).toBe('#/modele/droits?vue=schema');
});
it('une saisie non enregistrée demande avant de changer de page', async () => {
  location.hash = '#/besoin';
  await attendre();
  noterEnCours('f', 'Nouvel attribut');
  location.hash = '#/anomalies';
  await attendre();
  expect(route.lire().vue).toBe('besoin');
  expect(question.lire()).toMatchObject({ quoi: ['Nouvel attribut'], vers: '#/anomalies' });
  abandonner();
  await attendre();
  expect(route.lire().vue).toBe('anomalies');
});
