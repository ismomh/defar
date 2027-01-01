// Une exigence se relie au cycle de vie, à une transition ou à un circuit d'approbation : « module:features.<f>.<cycle>… ».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ouvrirEspace, validerEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { comparer } from '../src/comparaison.js';
import { etatDuBesoin } from '../src/studio/besoin.js';
import { suggestionsPour } from '../src/studio/suggestions-besoin.js';

const espace = ouvrirEspace('examples/conges', { catalogue: 'examples/catalogue' });
const appliquer = (e, ...ops) => ({ ...appliquerOperations(e, ops).espace, dossier: espace.dossier });
const C = 'conges:features.saisir-demandes.workflow';
const circuit = Object.keys(espace.fichiers.get('modules/conges/features/saisir-demandes/workflow.json').approvals)[0];

test('le cycle, une transition et un circuit se relient, se lisent et suivent un renommage', async () => {
  const lie = appliquer(espace, ...[C, `${C}.transitions.valider`, `${C}.approvals.${circuit}`].map((element) => ({ op: 'lierExigence', identifiant: 'E1', element })));
  const neufs = (e) => etatDuBesoin(e).exigences.find((x) => x.id === 'E1').elements.slice(-3);
  assert.match(neufs(lie)[0].libelle, /^Cycle de vie « /);
  assert.equal(neufs(lie)[1].libelle, 'Transition « Valider »');
  assert.deepEqual(neufs(lie)[1].element, { sorte: 'transition', module: 'conges', fonctionnalite: 'saisir-demandes', cycle: 'workflow', nom: 'valider' });
  assert.match(neufs(lie)[2].libelle, /^Circuit « /);
  assert.ok(!(await validerEspace(lie)).anomalies.some((a) => a.gravite === 'erreur'));
  assert.ok(comparer(espace, lie).some((c) => /la transition « valider » du cycle de vie de/.test(c.resume)));
  const renomme = appliquer(lie, { op: 'renommer', genre: 'transition', module: 'conges', entite: 'DemandeConge', ancien: 'valider', nouveau: 'accorder' });
  assert.equal(neufs(renomme)[1].reference, `${C}.transitions.accorder`);
  assert.ok(!(await validerEspace(renomme)).anomalies.some((a) => a.code === 'reference-inconnue'));
});

test('ce qui n\'existe pas dans le cycle est refusé, et signalé si on le retire ensuite', async () => {
  for (const element of [`${C}.transitions.envoler`, `${C}.approvals.rien`, 'conges:features.saisir-demandes.autre', `${C}.etats.X`]) {
    assert.throws(() => appliquer(espace, { op: 'lierExigence', identifiant: 'E1', element }), (e) => e.code === 'reference-inconnue', element);
  }
  const lie = structuredClone(espace.fichiers.get('requirements.json'));
  lie.requirements[0].realizedBy.push(`${C}.transitions.envoler`);
  const casse = { ...espace, fichiers: new Map(espace.fichiers).set('requirements.json', lie) };
  assert.ok((await validerEspace(casse)).anomalies.some((a) => a.code === 'reference-inconnue' && /envoler/.test(a.message)));
});

test('une phrase qui parle d\'une décision propose le circuit ; un champ nommé en entier se propose sans son objet', () => {
  const avec = appliquer(espace, { op: 'ajouterExigence', identifiant: 'E90', texte: 'Le chef de service approuve avant le départ.' }, { op: 'ajouterExigence', identifiant: 'E91', texte: 'Les jours ouvrés se calculent seuls.' });
  assert.ok(suggestionsPour(avec, 'E90').elements.some((x) => x.reference.includes('.approvals.')));
  assert.ok(suggestionsPour(avec, 'E91').elements.some((x) => x.reference === 'conges:entities.DemandeConge.attributes.joursOuvres'));
});
