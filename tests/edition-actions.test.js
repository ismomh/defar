// Actions métier en phrases dans l'outillage (docs/conception-actions-metier.md, étape 1 ; docs/edition.md, « Actions en
// phrases ») : opérations typées et refus, renommages suivis, « où est utilisé », phrases de la comparaison, relecture
// (écriture automatique signalée, question posée, jamais d'application d'office).
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations, proposer, ErreurEdition, NOMS_OPERATIONS } from '../src/edition.js';
import { comparer } from '../src/comparaison.js';
import { releverSensibles } from '../src/sensibles.js';
import { indexDesUtilisations } from '../src/utilisations.js';
import { schemaOperations, ouvrirSession } from '../src/assistant/outils.js';
import { raisonsDeRelire } from '../src/assistant/office.js';
import { composerRevue } from '../src/studio/blocs-revue.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { CATALOGUE, ENGAGER, LIBERER, achatsAvecAction, copie, sallesAvecAction } from './projets/actions.js';

const copies = [achatsAvecAction(), sallesAvecAction(), copie('gestion-salles'), copie('suivi-achats')];
after(() => copies.forEach((c) => c.effacer()));
const [achats, salles, sallesAvant, achatsAvant] = copies.map((c) => ouvrirEspace(c.dossier, { catalogue: CATALOGUE }));
const M = 'reservations';
const F = 'reserver-salle';
const SALLE = `modules/${M}/features/${F}`;
const SUIVRE = 'modules/budget/features/suivre-budget';
const ENREGISTRER = { op: 'enregistrerAction', module: M, fonctionnalite: F, action: 'liberer-salles', definition: LIBERER };
const LANCER = { op: 'modifierAbonnement', module: M, fonctionnalite: F, abonnement: 'liberer-salles-agent-parti', changements: { reaction: { run: 'liberer-salles' } } };
const faire = (espace, ...operations) => appliquerOperations(espace, operations).espace;
const engager = (espace, nom = 'engager-budget') => espace.fichiers.get(`${SUIVRE}/actions.json`).actions[nom];

function refus(espace, operation, code, message) {
  assert.throws(() => faire(espace, operation), (e) => {
    assert.ok(e instanceof ErreurEdition, String(e));
    assert.equal(e.code, code, e.message);
    if (message) assert.match(e.message, message);
    return true;
  });
}

describe('opérations', () => {
  test('enregistrer une action, puis la lancer : valide, et dit en français', async () => {
    for (const op of ['enregistrerAction', 'supprimerAction']) {
      assert.ok(NOMS_OPERATIONS.includes(op), op);
      assert.ok(JSON.stringify(schemaOperations()).includes(`"${op}"`), op);
    }
    const p = await proposer(sallesAvant, [ENREGISTRER, LANCER]);
    // Le scénario d'origine émet l'événement sans dire quel agent part : seule anomalie, et elle le dit.
    assert.deepEqual(p.introduites.map((a) => a.code), ['lancement-d-action-invalide'], formaterAnomalies(p.introduites));
    assert.deepEqual(p.espace.fichiers.get(`${SALLE}/actions.json`), { $schema: 'https://fabrique.local/schemas/actions/v1.json', actions: { 'liberer-salles': LIBERER } });
    const ajout = p.changements.find((c) => /action/.test(c.resume));
    assert.equal(ajout.resume, 'Ajout de l\'action « Libérer les salles », qui part d\'une fiche « Agent ».');
    assert.deepEqual(ajout.details, [
      'Supprimer chaque fiche « Réservation » où Demandeur est la fiche de départ et Statut est « Brouillon »',
      'Faire « Annuler » sur chaque fiche « Réservation » où Demandeur est la fiche de départ et Statut parmi « Soumise », « Validée » et Début est après maintenant',
    ]);
  });

  test('réécrire une action la remplace ; la dernière supprimée emporte le fichier', () => {
    const e = faire(salles, { ...ENREGISTRER, fonctionnalite: undefined, definition: { ...LIBERER, label: 'Rendre les salles' } });
    assert.equal(e.fichiers.get(`${SALLE}/actions.json`).actions['liberer-salles'].label, 'Rendre les salles');
    const seule = faire(sallesAvant, ENREGISTRER);
    assert.equal(faire(seule, { op: 'supprimerAction', module: M, action: 'liberer-salles' }).fichiers.has(`${SALLE}/actions.json`), false);
  });

  test('un abonnement en même temps, et l\'événement que les autres modules peuvent refuser', () => {
    const e = faire(achatsAvant,
      { op: 'exporter', module: 'achats', genre: 'evenement', element: 'DemandeApprouvee', refusable: true },
      { op: 'enregistrerAction', module: 'budget', fonctionnalite: 'suivre-budget', action: 'engager-budget', definition: ENGAGER },
      { op: 'ajouterAbonnement', module: 'budget', fonctionnalite: 'suivre-budget', abonnement: 'engager', evenement: 'achats:DemandeApprouvee', reaction: { run: 'engager-budget' }, bloquant: true });
    assert.deepEqual(e.fichiers.get('modules/achats/module.json').exports.blockingEvents, ['DemandeApprouvee']);
    assert.deepEqual(e.fichiers.get(`${SUIVRE}/subscriptions.json`).subscriptions.find((s) => s.id === 'engager'), { id: 'engager', event: 'achats:DemandeApprouvee', reaction: { run: 'engager-budget' }, blocking: true });
  });

  test('refus', () => {
    refus(salles, { op: 'supprimerAction', module: M, action: 'liberer-salles' }, 'action-utilisee', /lancée par/);
    refus(salles, { op: 'supprimerAction', module: M, action: 'autre' }, 'action-inconnue');
    refus(salles, { ...ENREGISTRER, fonctionnalite: 'valider-reservation' }, 'action-existante');
    refus(sallesAvant, { ...ENREGISTRER, fonctionnalite: undefined }, 'parametres-invalides');
    refus(sallesAvant, LANCER, 'action-inconnue', /enregistrerAction/);
    refus(achatsAvant, { op: 'exporter', module: 'achats', genre: 'entite', element: 'DemandeAchat', refusable: true }, 'parametres-invalides');
  });
});

describe('renommages', () => {
  const renommer = (espace, module, genre, ancien, nouveau, extra = {}) => faire(espace, { op: 'renommer', module, genre, ancien, nouveau, ...extra });
  test('l\'action : ce qui la lance suit', () => {
    const e = renommer(achats, 'budget', 'action', 'engager-budget', 'reserver-budget');
    assert.deepEqual(engager(e, 'reserver-budget'), ENGAGER);
    assert.deepEqual(e.fichiers.get(`${SUIVRE}/subscriptions.json`).subscriptions[0].reaction, { run: 'reserver-budget' });
  });
  test('un champ de la fiche de départ, de la fiche cherchée, et rien d\'autre', () => {
    const depart = engager(renommer(achats, 'achats', 'membre', 'total', 'montantTotal', { entite: 'DemandeAchat' }));
    assert.deepEqual(depart.steps[2].create.set.montant, { self: 'montantTotal' });
    const cherchee = engager(renommer(achats, 'budget', 'membre', 'structure', 'service', { entite: 'LigneBudgetaire' }));
    assert.deepEqual(cherchee.steps[1].find.upward, { field: 'service', from: 'demandeur.structure' });
    // « categorie » existe des deux côtés : seul celui de la ligne change.
    const homonyme = engager(renommer(achats, 'budget', 'membre', 'categorie', 'famille', { entite: 'LigneBudgetaire' }));
    assert.deepEqual(homonyme.steps[1].find.where.and[3], { '==': [{ var: 'famille' }, { self: 'categorie' }] });
    const ecrit = engager(renommer(achats, 'budget', 'membre', 'montant', 'somme', { entite: 'Engagement' }));
    assert.deepEqual(ecrit.steps[2].create.set.somme, { self: 'total' });
  });
  test('un objet, une transition et un code', () => {
    const objet = engager(renommer(achats, 'budget', 'entite', 'Engagement', 'Reservation'));
    assert.deepEqual([objet.steps[0].check.exists, objet.steps[2].create.entity], ['Reservation', 'Reservation']);
    assert.equal(engager(renommer(achats, 'achats', 'entite', 'DemandeAchat', 'Demande')).entity, 'achats:Demande');
    const e = renommer(renommer(salles, M, 'transition', 'annuler', 'liberer', { entite: 'Reservation' }), M, 'code', 'SOUMISE', 'DEMANDEE', { enumeration: 'StatutReservation' });
    const { advance } = e.fichiers.get(`${SALLE}/actions.json`).actions['liberer-salles'].steps[1];
    assert.equal(advance.transition, 'liberer');
    assert.deepEqual(advance.where.and[1].in[1], ['DEMANDEE', 'VALIDEE']);
  });
});

test('« où est utilisé » : un champ, un objet et l\'action elle-même', () => {
  const index = indexDesUtilisations(achats);
  const texte = (cible) => JSON.stringify(index.pour(cible));
  assert.match(texte({ sorte: 'entite', module: 'budget', nom: 'LigneBudgetaire' }), /engager-budget/);
  assert.match(texte({ sorte: 'action', module: 'budget', nom: 'engager-budget' }), /"sorte":"abonnement"/);
});

describe('relecture', () => {
  test('ce que l\'application pourra faire seule est signalé, à la création comme au changement', () => {
    const [s] = releverSensibles(sallesAvant, salles).filter((x) => x.nature === 'action');
    assert.equal(s.etiquette, 'Écriture automatique');
    assert.match(s.titre, /supprimer des fiches « Réservation ».*à la place des personnes/);
    assert.match(s.pourquoi, /sans regarder les droits/);
    const plus = faire(salles, { ...ENREGISTRER, fonctionnalite: undefined, definition: { ...LIBERER, steps: LIBERER.steps.slice(1) } });
    assert.equal(releverSensibles(salles, plus).filter((x) => x.nature === 'action').length, 1);
    assert.deepEqual(releverSensibles(salles, salles), []);
  });
  test('une phrase ne dit jamais un nom technique', () => {
    const { details } = comparer(achatsAvant, achats).find((c) => /action « Engager/.test(c.resume));
    for (const nom of ['demandeur.', 'exercice.', 'structure ', 'LigneBudgetaire', 'DemandeAchat', 'self', 'found']) assert.ok(!details.join(' ; ').includes(nom), `${nom} : ${details.join(' ; ')}`);
  });
  test('une proposition qui ajoute une action pose sa question et ne s\'applique jamais d\'office', async () => {
    const p = copies[1];
    const s = ouvrirSession(p.dossier, { catalogue: CATALOGUE, enregistrer: true });
    const AUTRE = { label: 'Effacer les brouillons', entity: 'rh-socle:Agent', steps: [LIBERER.steps[0]] };
    const { id } = await s.proposer({ demande: 'Effacer', perimetre: [{ module: M }], operations: [{ ...ENREGISTRER, action: 'effacer-brouillons', definition: AUTRE, pourquoi: 'demandé' }] });
    const proposition = s.proposition(id);
    assert.ok(raisonsDeRelire(proposition).length, 'à relire');
    const { questions } = composerRevue(s.actualiser(), proposition);
    assert.match(Object.values(questions)[0].question, /^L'application peut-elle supprimer .*Réservation.* \?$/);
  });
});
