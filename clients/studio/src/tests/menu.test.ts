import { expect, it } from 'vitest';
import { entreeDe, menu, utilisees } from '../cadre/menu';

const index = (m: object) => ({ empreinte: 'x', rolesApplicatifs: [], modules: [{ nom: 'm', label: 'M', ...m }] }) as any;
const projet = (p: object = {}) => ({ validation: { erreurs: 0, avertissements: 3 }, vues: {}, brouillon: null, besoin: null, ...p }) as any;
const entrees = (g: ReturnType<typeof menu>) => g.flatMap((x) => x.entrees);

it('quatre verbes, dans l\'ordre du travail', () => {
  expect(menu({ projet: projet(), index: index({}) }).map((g) => g.titre)).toEqual([null, 'Décrire', 'Vérifier', 'Changer', 'Livrer']);
});
it('un compteur seulement quand il appelle une action', () => {
  const calme = entrees(menu({ projet: projet(), index: index({ entites: [{}, {}] }) }));
  expect(calme.filter((e) => e.compteur)).toEqual([]);
  const actif = entrees(menu({ projet: projet({ validation: { erreurs: 2, avertissements: 0 }, besoin: { aConfirmer: 1 } }), propositions: [{ statut: 'en attente' }, { statut: 'acceptée' }] }));
  expect(Object.fromEntries(actif.filter((e) => e.compteur).map((e) => [e.cle, e.compteur]))).toEqual({ besoin: 1, anomalies: 2, changements: 1 });
});
it('ce que le projet utilise quitte « Plus » et n\'y revient pas', () => {
  const i = index({ parametres: [{ nom: 'p' }] });
  expect(utilisees(projet(), i)).toEqual(['parametres']);
  const g = menu({ projet: projet(), index: i })[1];
  expect(g.entrees.map((e) => e.cle)).toContain('parametres');
  expect(g.plus!.map((e) => e.cle)).toEqual(['automatismes', 'documents', 'reprises', 'structures']);
  expect(menu({ projet: projet(), index: index({}), remontees: ['documents'] })[1].entrees.map((e) => e.cle)).toContain('documents');
});
it('l\'assistant éteint n\'a pas d\'entrée ; les vues réunies ont la leur', () => {
  expect(entrees(menu({ projet: projet(), assistant: false })).map((e) => e.cle)).not.toContain('assistant');
  expect([entreeDe('essai'), entreeDe('revue'), entreeDe('publier'), entreeDe('effet'), entreeDe('objets')]).toEqual(['scenarios', 'changements', 'changements', 'livraison', 'objets']);
});
