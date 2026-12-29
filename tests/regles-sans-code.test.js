// Les huit mots de la capacité expressions/2 (measure, self, workingDays, startOf, endOf, datePart, unique, normalize ;
// docs/conception-regles-avancees.md, section 6) : sept parties à implémenter des exemples dites par une expression,
// puis validateur, renommages, utilisations, capacité et dépendances des contrôles.
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { demarrer } from '../src/execution/demarrage.js';
import { jouerScenarios, transportLocal } from '../src/execution/scenarios.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { indexDesUtilisations } from '../src/utilisations.js';
import { CATALOGUE, PARTIES, sansCode } from './projets/sans-code.js';

const copies = Object.fromEntries(Object.keys(PARTIES).map((e) => [e, sansCode(e)]));
after(() => Object.values(copies).forEach((c) => c.retirer()));

describe('parties à implémenter dites sans code', () => {
  for (const exemple of Object.keys(PARTIES)) {
    test(`${exemple} : le projet reste valide et tous ses scénarios passent`, async () => {
      const application = await demarrer(copies[exemple].dossier, { catalogue: CATALOGUE });
      assert.ok(application.modele.capabilities.includes('expressions/2'));
      const bilan = await jouerScenarios({ modele: application.modele, essai: application.essai, transport: transportLocal(application.api) });
      assert.deepEqual(bilan.resultats.filter((r) => !r.ok).map((r) => [r.id, r.erreur, r.etapes?.filter((e) => !e.ok)]), []);
      assert.ok(bilan.resultats.length > 20);
    });
  }
});

/** Anomalies d'une copie de conges dont une mutation a changé le modèle chargé. */
async function anomalies(muter, exemple = 'conges') {
  const projet = await chargerProjet(copies[exemple].dossier, { catalogue: CATALOGUE });
  muter(projet.modules);
  return verifierProjet(projet).anomalies.map((a) => [a.code, a.chemin]);
}
const soldes = (modules) => modules.get('conges').domain.entities.SoldeConge.attributes;
const regle = (modules, f, nom) => modules.get('conges').features.get(f).rules.document.rules[nom];

describe('validateur', () => {
  const PTR = '/entities/SoldeConge/attributes/joursPris/computed/expr';
  const avecMesure = (expr) => anomalies((m) => { soldes(m).joursPris.computed.expr = expr; });

  test('objet, champ, variables et « self » inconnus', async () => {
    assert.deepEqual(await avecMesure({ measure: ['sum:joursOuvres', 'Absente'] }), [['reference-inconnue', `${PTR}/measure/1`]]);
    assert.deepEqual(await avecMesure({ measure: ['sum:absent', 'DemandeConge'] }), [['reference-inconnue', `${PTR}/measure/0`]]);
    assert.deepEqual(await avecMesure({ measure: ['count', 'DemandeConge', { '==': [{ var: 'absent' }, 1] }] }), [['reference-inconnue', `${PTR}/measure/2/==/0/var`]]);
    // « annee » est un champ du solde, pas de la demande mesurée ; « dateDebut » l'inverse.
    assert.deepEqual(await avecMesure({ measure: ['count', 'DemandeConge', { '==': [{ var: 'annee' }, { self: 'dateDebut' }] }] }),
      [['reference-inconnue', `${PTR}/measure/2/==/0/var`], ['reference-inconnue', `${PTR}/measure/2/==/1/self`]]);
  });
  test('l\'objet d\'un autre module doit être exporté par une dépendance déclarée', async () => {
    assert.deepEqual(await avecMesure({ measure: ['count', 'budget:Exercice'] }), [['dependance-non-declaree', `${PTR}/measure/1`]]);
    assert.deepEqual(await avecMesure({ measure: ['count', 'rh-socle:Agent', { '==': [{ var: 'id' }, { self: 'agent' }] }] }), []);
  });
  test('un champ se mesure selon sa nature', async () => {
    assert.deepEqual(await avecMesure({ measure: ['sum:dateDebut', 'DemandeConge'] }), [['mesure-invalide', `${PTR}/measure/0`]]);
    assert.deepEqual(await avecMesure({ measure: ['max:statut', 'DemandeConge'] }), [['mesure-invalide', `${PTR}/measure/0`]]);
    assert.deepEqual(await avecMesure({ measure: ['list:agent', 'DemandeConge'] }), [['mesure-invalide', `${PTR}/measure/0`]]);
  });
  test('formes refusées : mesure mal écrite, imbriquée, « self » hors d\'une mesure, unité inconnue', async () => {
    assert.deepEqual(await avecMesure({ measure: ['avg:joursOuvres', 'DemandeConge'] }), [['arite-operateur', PTR]]);
    assert.deepEqual(await avecMesure({ measure: ['count', 'DemandeConge', { measure: ['count', 'JourFerie'] }] }), [['arite-operateur', `${PTR}/measure/2`]]);
    assert.deepEqual(await avecMesure({ self: 'annee' }), [['arite-operateur', PTR]]);
    assert.deepEqual(await avecMesure({ datePart: ['week', { today: [] }] }), [['mot-invalide', `${PTR}/datePart/0`]]);
    assert.deepEqual(await avecMesure({ workingDays: [{ today: [] }] }), [['arite-operateur', PTR]]);
  });
  test('un calcul qui a besoin de lui-même, de mesure en mesure', async () => {
    const codes = await anomalies((m) => {
      m.get('conges').domain.entities.DemandeConge.attributes.joursOuvres.computed.expr = { measure: ['sum:joursPris', 'SoldeConge'] };
    });
    assert.deepEqual(codes, [
      ['cycle-de-mesures', '/entities/SoldeConge/attributes/joursPris/computed/expr'],
      ['cycle-de-mesures', '/entities/DemandeConge/attributes/joursOuvres/computed/expr'],
    ].sort((a, b) => codes.findIndex((c) => c[1] === a[1]) - codes.findIndex((c) => c[1] === b[1])));
  });
  test('un filtre ne mesure pas, et n\'admet les dates calculées que connues d\'avance', async () => {
    const PTR_FILTRE = '/rules/absencesDuMois/expr';
    const avec = (expr) => anomalies((m) => { regle(m, 'tableau-de-bord', 'absencesDuMois').expr = expr; });
    assert.deepEqual(await avec({ '>': [{ measure: ['count', 'JourFerie'] }, 0] }), [['filtre-non-traduisible', `${PTR_FILTRE}/>/0`]]);
    assert.deepEqual(await avec({ '==': [{ datePart: ['year', { var: 'dateDebut' }] }, 2027] }), [['filtre-non-traduisible', `${PTR_FILTRE}/==/0`]]);
    assert.deepEqual(await avec({ '>=': [{ var: 'dateDebut' }, { startOf: ['year', { today: [] }] }] }), []);
  });
});

describe('renommages et utilisations', () => {
  const espaceDe = () => ouvrirEspace(copies.conges.dossier, { catalogue: CATALOGUE });
  const calcul = (espace, entite, membre) => espace.fichiers.get('modules/conges/domain.json').entities[entite].attributes[membre].computed.expr;

  test('l\'objet mesuré, le champ mesuré, « var » et « self » suivent chacun leur entité', () => {
    const { espace } = appliquerOperations(espaceDe(), [
      { op: 'renommer', genre: 'entite', module: 'conges', ancien: 'DemandeConge', nouveau: 'Absence' },
      { op: 'renommer', genre: 'membre', module: 'conges', entite: 'Absence', ancien: 'joursOuvres', nouveau: 'jours' },
      { op: 'renommer', genre: 'membre', module: 'conges', entite: 'Absence', ancien: 'agent', nouveau: 'demandeur' },
    ]);
    const { measure } = calcul(espace, 'SoldeConge', 'joursPris');
    assert.deepEqual(measure.slice(0, 2), ['sum:jours', 'Absence']);
    assert.deepEqual(measure[2].and[0], { '==': [{ var: 'demandeur' }, { self: 'agent' }] });
  });
  test('un code comparé dans la condition d\'une mesure suit son renommage', () => {
    const avant = espaceDe();
    const statut = avant.fichiers.get('modules/conges/domain.json').entities.DemandeConge.attributes.type.enum;
    const { espace } = appliquerOperations(avant, [{ op: 'renommer', genre: 'code', module: 'conges', enumeration: statut, ancien: 'ANNUEL', nouveau: 'CONGE_ANNUEL' }]);
    assert.deepEqual(calcul(espace, 'SoldeConge', 'joursPris').measure[2].and[1], { '==': [{ var: 'type' }, 'CONGE_ANNUEL'] });
  });
  test('« utilisé par » voit l\'objet et les champs mesurés', () => {
    const index = indexDesUtilisations(espaceDe());
    const lieux = (e) => index.pour(e).flatMap((u) => [u.source.nom, ...u.lieux.map((l) => l.membre)]);
    assert.ok(lieux({ sorte: 'entite', module: 'conges', nom: 'JourFerie' }).includes('joursOuvres'));
    assert.ok(lieux({ sorte: 'membre', module: 'conges', entite: 'JourFerie', nom: 'date' }).includes('joursOuvres'));
    assert.ok(lieux({ sorte: 'membre', module: 'conges', entite: 'SoldeConge', nom: 'droits' }).includes('soldeSuffisant'));
  });
});

test('un moteur refuse un modèle qui emploie ces mots sans en déclarer la capacité', async () => {
  const { modele, essai } = await demarrer(copies['suivi-achats'].dossier, { catalogue: CATALOGUE });
  const sans = structuredClone(modele);
  sans.capabilities = sans.capabilities.filter((c) => c !== 'expressions/2');
  assert.throws(() => creerMoteur(sans, { essai }), /expressions\/2 : normalize, unique, workingDays/);
});
