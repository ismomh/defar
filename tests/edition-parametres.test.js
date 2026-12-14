// Paramètres applicatifs, étape 6 (docs/conception-parametres.md, sections 10 et 15 « Édition ») : renommage dans
// les expressions, roles.json, exports, scénarios et besoin ; hasRole suivi par le renommage d'un rôle (« trou
// voisin », section 2) ; refus de supprimer un paramètre lu ; opérations typées ; phrases de la comparaison ;
// trace des renommages ; assistant (schémas d'outils, périmètre, résumé, consigne).
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace, validerEspace } from '../src/espace.js';
import { appliquerOperations, ErreurEdition, proposer } from '../src/edition.js';
import { comparer } from '../src/comparaison.js';
import { lecturesDuParametre, sorteDeFichier } from '../src/references.js';
import { decrireLieu, lecteurEspace } from '../src/lieux.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { cibleDe, dansPerimetre, ouvrirSession, resumerProjet, SCHEMA_OPERATION } from '../src/assistant/outils.js';
import { CONSIGNE_SYSTEME } from '../src/assistant/moteurs/consigne.js';
import { creerOutils } from '../src/assistant/outils-mcp.js';
import { lireRenommages, renommagesDuProjet } from '../src/fabrication/renommages.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const conges = ouvrirEspace(join(racine, 'examples/conges'), { catalogue: CATALOGUE });
const salles = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
const achats = ouvrirEspace(join(racine, 'examples/suivi-achats'), { catalogue: CATALOGUE });

const WORKFLOW = 'modules/conges/features/saisir-demandes/workflow.json';
const SCENARIOS = 'modules/conges/features/valider-demandes/scenarios.json';
const RENOMMER_SEUIL = { op: 'renommer', genre: 'parametre', module: 'conges', ancien: 'seuilValidationDrh', nouveau: 'seuilDrh' };
const doc = (espace, fichier) => espace.fichiers.get(fichier);
const erreurs = async (espace) => (await validerEspace(espace)).anomalies.filter((a) => a.gravite === 'erreur');
const refus = (code, motif) => (e) => e instanceof ErreurEdition && (!code || e.code === code) && (!motif || motif.test(e.message));

/**
 * suivi-achats avec un paramètre exporté par achats et lu par budget (« achats:margeDepassement », dans la règle
 * enDepassement), déclaré par les opérations typées elles-mêmes.
 */
function achatsAvecParametre() {
  const { espace } = appliquerOperations(achats, [
    { op: 'ajouterParametre', module: 'achats', parametre: 'margeDepassement', definition: { label: 'Marge de dépassement tolérée', type: 'amount', default: 0, min: 0, max: 1000000, unit: 'XOF' } },
    { op: 'accorderParametre', module: 'achats', role: 'administrateur', parametre: 'margeDepassement' },
    { op: 'exporter', module: 'achats', genre: 'parametre', element: 'margeDepassement' },
    { op: 'ajouterDependance', module: 'budget', dependance: 'achats', utilise: ['settings.margeDepassement'] },
    { op: 'modifierRegle', module: 'budget', regle: 'enDepassement', changements: { expr: { '<': [{ var: 'disponible' }, { '-': [0, { setting: 'achats:margeDepassement' }] }] } } },
  ]);
  return espace;
}

describe('renommage d\'un paramètre applicatif', () => {
  test('conges : définition, droit, lecture du workflow, scénarios (covers, étapes) et besoin, sans anomalie', async () => {
    const { espace, journal } = appliquerOperations(conges, [RENOMMER_SEUIL]);
    const lieux = journal[0].modifications.map((m) => `${m.fichier} /${m.chemin.join('/')}`);
    assert.deepEqual(lieux.sort(), [
      `${WORKFLOW} /approvals/validation/steps/1/when/rule/1/seuil/setting`,
      `${SCENARIOS} /scenarios/13/covers/0`,
      `${SCENARIOS} /scenarios/13/steps/5/setting`,
      `${SCENARIOS} /scenarios/14/covers/0`,
      `${SCENARIOS} /scenarios/14/steps/0/setting`,
      `${SCENARIOS} /scenarios/14/steps/1/setting`,
      'modules/conges/roles.json /roles/drh/settings/seuilValidationDrh',
      'modules/conges/settings.json /settings/seuilValidationDrh',
      'requirements.json /assumptions/22/realizedBy/0',
      'requirements.json /requirements/18/realizedBy/0',
      'requirements.json /requirements/7/realizedBy/2',
    ]);
    assert.ok(doc(espace, 'modules/conges/settings.json').settings.seuilDrh);
    assert.equal(doc(espace, 'modules/conges/roles.json').roles.drh.settings.seuilDrh, 'write');
    assert.deepEqual(doc(espace, WORKFLOW).approvals.validation.steps[1].when.rule[1].seuil, { setting: 'seuilDrh' });
    assert.deepEqual(await erreurs(espace), []);
    assert.deepEqual((await validerEspace(espace)).anomalies, (await validerEspace(conges)).anomalies, 'mêmes anomalies qu\'avant');
    // L'original n'a pas bougé.
    assert.ok(doc(conges, 'modules/conges/settings.json').settings.seuilValidationDrh);
  });

  test('suivi-achats : la référence qualifiée d\'un autre module, son uses et l\'export suivent', async () => {
    const base = achatsAvecParametre();
    assert.deepEqual(await erreurs(base), [], formaterAnomalies(await erreurs(base)));
    const { espace, journal } = appliquerOperations(base, [{ op: 'renommer', genre: 'parametre', module: 'achats', ancien: 'margeDepassement', nouveau: 'margeTolere' }]);
    const lieux = journal[0].modifications.map((m) => `${m.fichier} /${m.chemin.join('/')} ${m.avant} → ${m.apres}`);
    assert.deepEqual(lieux.sort(), [
      'modules/achats/module.json /exports/settings/0 margeDepassement → margeTolere',
      'modules/achats/roles.json /roles/administrateur/settings/margeDepassement margeDepassement → margeTolere',
      'modules/achats/settings.json /settings/margeDepassement margeDepassement → margeTolere',
      'modules/budget/features/suivre-budget/rules.json /rules/enDepassement/expr/</1/-/1/setting achats:margeDepassement → achats:margeTolere',
      'modules/budget/module.json /dependsOn/0/uses/3 settings.margeDepassement → settings.margeTolere',
    ]);
    assert.deepEqual(await erreurs(espace), []);
  });

  test('un paramètre homonyme d\'un autre module n\'est pas touché ; la valeur d\'un scénario sous « module:nom » suit', () => {
    const base = achatsAvecParametre();
    const { espace: avecHomonyme } = appliquerOperations(base, [
      { op: 'ajouterParametre', module: 'budget', parametre: 'margeDepassement', definition: { label: 'Homonyme', type: 'integer', default: 1, min: 0, max: 9 } },
      { op: 'ajouter', fichier: 'modules/budget/features/suivre-budget/scenarios.json', chemin: '/scenarios/0/settings', valeur: { 'achats:margeDepassement': 10, margeDepassement: 2 } },
    ]);
    const { espace } = appliquerOperations(avecHomonyme, [{ op: 'renommer', genre: 'parametre', module: 'achats', ancien: 'margeDepassement', nouveau: 'margeTolere' }]);
    assert.ok(doc(espace, 'modules/budget/settings.json').settings.margeDepassement, 'paramètre de budget gardé');
    assert.deepEqual(doc(espace, 'modules/budget/features/suivre-budget/scenarios.json').scenarios[0].settings, { margeDepassement: 2, 'achats:margeTolere': 10 });
  });

  test('refus : paramètre absent, nom déjà pris, nom mal formé', () => {
    assert.throws(() => appliquerOperations(conges, [{ ...RENOMMER_SEUIL, ancien: 'inconnu' }]), refus('parametre-inconnu', /n'existe pas/));
    const { espace } = appliquerOperations(conges, [{ op: 'ajouterParametre', module: 'conges', parametre: 'autre', definition: { label: 'Autre', type: 'boolean', default: false } }]);
    assert.throws(() => appliquerOperations(espace, [{ ...RENOMMER_SEUIL, nouveau: 'autre' }]), refus(null, /existe déjà/));
    assert.throws(() => appliquerOperations(conges, [{ ...RENOMMER_SEUIL, nouveau: 'Seuil-DRH' }]), refus('parametres-invalides', /camelCase/));
    assert.throws(() => appliquerOperations(salles, [{ op: 'renommer', genre: 'parametre', module: 'reservations', ancien: 'x', nouveau: 'y' }]), refus('parametre-inconnu', /aucun paramètre/));
  });

  test('la comparaison dit le renommage en une ligne, avec ses lieux', () => {
    const { espace, journal } = appliquerOperations(conges, [RENOMMER_SEUIL]);
    const [c, ...reste] = comparer(conges, espace, { journal });
    assert.deepEqual(reste, []);
    assert.equal(c.nature, 'renommage');
    assert.equal(c.bloc, 'parametres');
    assert.equal(c.resume, 'Renommage du paramètre applicatif « Jours ouvrés au-delà desquels la DRH valide » (seuilValidationDrh) en « seuilDrh » (11 références mises à jour).');
    assert.ok(c.details.includes('Cycle de vie « Cycle de vie d\'une demande de congé », circuit « Validation de la demande », étape « DRH »'));
  });
});

describe('hasRole suit le renommage d\'un rôle (trou voisin, section 2)', () => {
  test('confirmé puis comblé : { hasRole } est réécrit, sous ses deux formes, sans anomalie nouvelle', async () => {
    const regles = 'modules/reservations/features/reserver-salle/rules.json';
    const { espace: base } = appliquerOperations(salles, [
      { op: 'ajouterRegle', module: 'reservations', fonctionnalite: 'reserver-salle', regle: 'parGestionnaire', definition: { label: 'Par le gestionnaire', usage: 'condition', expr: { or: [{ hasRole: 'gestionnaire' }, { hasRole: ['gestionnaire'] }, { hasRole: 'directeur' }] } } },
    ]);
    const avant = (await validerEspace(base)).anomalies;
    const { espace, journal } = appliquerOperations(base, [{ op: 'renommer', genre: 'role', module: 'reservations', ancien: 'gestionnaire', nouveau: 'responsable' }]);
    assert.deepEqual(doc(espace, regles).rules.parGestionnaire.expr, { or: [{ hasRole: 'responsable' }, { hasRole: ['responsable'] }, { hasRole: 'directeur' }] });
    assert.ok(journal[0].modifications.some((m) => m.fichier === regles && m.chemin.join('/') === 'rules/parGestionnaire/expr/or/1/hasRole/0'));
    assert.deepEqual((await validerEspace(espace)).anomalies.map((a) => a.code), avant.map((a) => a.code));
  });
});

describe('opérations typées des paramètres', () => {
  test('ajouter, modifier, accorder, retirer : settings.json et roles.json écrits comme le schéma l\'attend', async () => {
    const { espace } = appliquerOperations(salles, [
      { op: 'ajouterParametre', module: 'reservations', parametre: 'seuilGrandeReunion', definition: { label: 'Seuil', type: 'integer', default: 50, min: 1, max: 500, unit: 'participants' } },
      { op: 'modifierParametre', module: 'reservations', parametre: 'seuilGrandeReunion', changements: { label: 'Participants d\'une grande réunion', unit: null } },
      { op: 'accorderParametre', module: 'reservations', role: 'gestionnaire', parametre: 'seuilGrandeReunion' },
      { op: 'accorderParametre', module: 'reservations', role: 'directeur', parametre: 'seuilGrandeReunion' },
      { op: 'retirerParametre', module: 'reservations', role: 'directeur', parametre: 'seuilGrandeReunion' },
    ]);
    assert.deepEqual(doc(espace, 'modules/reservations/settings.json'), {
      $schema: 'https://fabrique.local/schemas/settings/v1.json',
      settings: { seuilGrandeReunion: { label: 'Participants d\'une grande réunion', type: 'integer', default: 50, min: 1, max: 500 } },
    });
    const roles = doc(espace, 'modules/reservations/roles.json').roles;
    assert.deepEqual(roles.gestionnaire.settings, { seuilGrandeReunion: 'write' });
    assert.equal(roles.directeur.settings, undefined, 'rubrique vide retirée');
    assert.deepEqual(await erreurs(espace), []);
  });

  test('refus des opérations', () => {
    const def = { label: 'X', type: 'boolean', default: false };
    assert.throws(() => appliquerOperations(conges, [{ op: 'ajouterParametre', module: 'conges', parametre: 'seuilValidationDrh', definition: def }]), refus('parametre-existant'));
    assert.throws(() => appliquerOperations(conges, [{ op: 'ajouterParametre', module: 'conges', parametre: 'mal-nomme', definition: def }]), refus('parametres-invalides'));
    assert.throws(() => appliquerOperations(conges, [{ op: 'ajouterParametre', module: 'conges', parametre: 'x', definition: [] }]), refus('parametres-invalides'));
    assert.throws(() => appliquerOperations(conges, [{ op: 'modifierParametre', module: 'conges', parametre: 'inconnu', changements: {} }]), refus('parametre-inconnu'));
    assert.throws(() => appliquerOperations(conges, [{ op: 'accorderParametre', module: 'conges', role: 'drh', parametre: 'seuilValidationDrh' }]), refus(null, /peut déjà/));
    assert.throws(() => appliquerOperations(conges, [{ op: 'accorderParametre', module: 'conges', role: 'inconnu', parametre: 'seuilValidationDrh' }]), refus(null, /rôle « inconnu »/));
    assert.throws(() => appliquerOperations(conges, [{ op: 'accorderParametre', module: 'conges', role: 'drh', parametre: 'inconnu' }]), refus('parametre-inconnu'));
    assert.throws(() => appliquerOperations(conges, [{ op: 'retirerParametre', module: 'conges', role: 'demandeur', parametre: 'seuilValidationDrh' }]), refus(null, /ne peut pas modifier/));
    assert.throws(() => appliquerOperations(conges, [{ op: 'exporter', module: 'conges', genre: 'parametre', element: 'inconnu' }]), refus('parametre-inconnu'));
  });

  test('exporter un paramètre l\'écrit dans exports.settings', () => {
    const { espace } = appliquerOperations(conges, [{ op: 'exporter', module: 'conges', genre: 'parametre', element: 'seuilValidationDrh' }]);
    assert.deepEqual(doc(espace, 'modules/conges/module.json').exports.settings, ['seuilValidationDrh']);
    assert.throws(() => appliquerOperations(espace, [{ op: 'exporter', module: 'conges', genre: 'parametre', element: 'seuilValidationDrh' }]), refus(null, /déjà exporté/));
  });
});

describe('suppression d\'un paramètre', () => {
  test('refusée tant qu\'une expression le lit, en nommant le lieu', () => {
    assert.deepEqual(lecturesDuParametre(conges, 'conges', 'seuilValidationDrh'), [{ fichier: WORKFLOW, chemin: ['approvals', 'validation', 'steps', '1', 'when', 'rule', '1', 'seuil'] }]);
    assert.throws(() => appliquerOperations(conges, [{ op: 'supprimerParametre', module: 'conges', parametre: 'seuilValidationDrh' }]),
      refus('parametre-encore-lu', /est encore lu par une expression \(Cycle de vie « Cycle de vie d'une demande de congé », circuit « Validation de la demande », étape « DRH »\)/));
    // Une lecture depuis un autre module (« achats:… ») compte aussi.
    assert.throws(() => appliquerOperations(achatsAvecParametre(), [{ op: 'supprimerParametre', module: 'achats', parametre: 'margeDepassement' }]), refus('parametre-encore-lu', /Règle « Lignes en dépassement »/));
  });

  test('sans lecture : définition, fichier vide, droit write et export retirés avec lui', async () => {
    const lu = achatsAvecParametre();
    const { espace: base } = appliquerOperations(lu, [
      { op: 'modifierRegle', module: 'budget', regle: 'enDepassement', changements: { expr: doc(achats, 'modules/budget/features/suivre-budget/rules.json').rules.enDepassement.expr } },
      { op: 'remplacer', fichier: 'modules/budget/module.json', chemin: '/dependsOn/0/uses', valeur: doc(achats, 'modules/budget/module.json').dependsOn[0].uses },
    ]);
    const { espace, journal } = appliquerOperations(base, [{ op: 'supprimerParametre', module: 'achats', parametre: 'margeDepassement' }]);
    assert.equal(espace.fichiers.has('modules/achats/settings.json'), false);
    assert.equal(doc(espace, 'modules/achats/roles.json').roles.administrateur.settings, undefined);
    assert.equal(doc(espace, 'modules/achats/module.json').exports.settings, undefined);
    assert.deepEqual(journal[0].droitsRetires, ['administrateur']);
    assert.equal(journal[0].exportRetire, true);
    assert.deepEqual((await validerEspace(espace)).anomalies, (await validerEspace(achats)).anomalies, 'retour à l\'état de départ');
  });

  test('qui retire un droit write : hors du périmètre sans le rôle déclaré, et la phrase nomme le paramètre par son libellé', () => {
    const { espace: base } = appliquerOperations(salles, [
      { op: 'ajouterParametre', module: 'reservations', parametre: 'seuil', definition: { label: 'Seuil', type: 'integer', default: 50, min: 1, max: 500 } },
      { op: 'accorderParametre', module: 'reservations', role: 'gestionnaire', parametre: 'seuil' },
    ]);
    const op = { op: 'supprimerParametre', module: 'reservations', parametre: 'seuil' };
    // Le droit d'un rôle disparaît avec le paramètre : toucher aux droits est un changement à part (comme accorderParametre).
    assert.equal(dansPerimetre(op, [{ module: 'reservations' }], base), false);
    assert.equal(dansPerimetre(op, [{ module: 'reservations' }, { module: 'reservations', role: 'gestionnaire' }], base), true);
    assert.equal(dansPerimetre({ op: 'accorderParametre', module: 'reservations', role: 'gestionnaire', parametre: 'seuil' }, [{ module: 'reservations' }], base), false);
    // Sans droit accordé, le module suffit.
    const { espace: sansDroit } = appliquerOperations(salles, [{ op: 'ajouterParametre', module: 'reservations', parametre: 'seuil', definition: { label: 'Seuil', type: 'integer', default: 50, min: 1, max: 500 } }]);
    assert.equal(dansPerimetre(op, [{ module: 'reservations' }], sansDroit), true);
    // Le libellé n'existe plus dans l'état d'arrivée : il est lu dans l'état de départ.
    const { espace: apres } = appliquerOperations(base, [op]);
    assert.ok(comparer(base, apres).some((c) => c.resume === 'Le rôle « Gestionnaire des salles » ne peut plus modifier le paramètre « Seuil ».'),
      comparer(base, apres).map((c) => c.resume).join('\n'));
  });

  test('une valeur posée par un scénario reste, et sort en anomalie de la proposition', async () => {
    const { espace: base } = appliquerOperations(salles, [
      { op: 'ajouterParametre', module: 'reservations', parametre: 'inutile', definition: { label: 'Inutile', type: 'integer', default: 1, min: 0, max: 5 } },
      { op: 'ajouter', fichier: 'modules/reservations/features/reserver-salle/scenarios.json', chemin: '/scenarios/0/settings', valeur: { inutile: 2 } },
    ]);
    const bilan = await proposer(base, [{ op: 'supprimerParametre', module: 'reservations', parametre: 'inutile' }]);
    assert.equal(bilan.valide, false);
    assert.ok(bilan.introduites.some((a) => a.fichier === 'modules/reservations/features/reserver-salle/scenarios.json'), formaterAnomalies(bilan.introduites));
  });
});

describe('phrases de la comparaison', () => {
  test('ajout, droit, défaut et bornes, resserrement, suppression', () => {
    const { espace: ajoute } = appliquerOperations(salles, [
      { op: 'ajouterParametre', module: 'reservations', parametre: 'seuil', definition: { label: 'Seuil d\'une grande réunion', type: 'integer', default: 50, min: 1, max: 500, unit: 'participants' } },
      { op: 'accorderParametre', module: 'reservations', role: 'gestionnaire', parametre: 'seuil' },
    ]);
    // Fichiers dans l'ordre : roles.json, puis settings.json.
    assert.deepEqual(comparer(salles, ajoute).map((c) => c.resume), [
      'Le rôle « Gestionnaire des salles » peut désormais modifier le paramètre « Seuil d\'une grande réunion ».',
      'Ajout du paramètre applicatif « Seuil d\'une grande réunion » (nombre entier, défaut 50 participants, de 1 à 500 participants).',
    ]);
    const { espace: modifie } = appliquerOperations(ajoute, [
      { op: 'modifierParametre', module: 'reservations', parametre: 'seuil', changements: { default: 40, min: 10 } },
      { op: 'retirerParametre', module: 'reservations', role: 'gestionnaire', parametre: 'seuil' },
    ]);
    const [droit, definition] = comparer(ajoute, modifie);
    assert.equal(droit.resume, 'Le rôle « Gestionnaire des salles » ne peut plus modifier le paramètre « Seuil d\'une grande réunion ».');
    assert.equal(definition.resume, 'Modification du paramètre applicatif « Seuil d\'une grande réunion » : défaut passé de 50 participants à 40 participants ; minimum passé de 1 à 10 participants.');
    assert.match(definition.details[0], /revient au défaut à la mise à jour, journalisée « Système »/);
    // Bornes élargies : rien ne revient au défaut, rien à dire.
    const { espace: elargi } = appliquerOperations(ajoute, [{ op: 'modifierParametre', module: 'reservations', parametre: 'seuil', changements: { max: 900 } }]);
    assert.equal(comparer(ajoute, elargi)[0].details, undefined);
    const { espace: enum_ } = appliquerOperations(salles, [
      { op: 'ajouterParametre', module: 'reservations', parametre: 'statut', definition: { label: 'Statut mis en avant', type: 'enum', enum: 'StatutReservation', default: 'SOUMISE' } },
    ]);
    assert.match(comparer(salles, enum_)[0].resume, /^Ajout du paramètre applicatif « Statut mis en avant » \(liste « [^»]+ », défaut « [^»]+ »\)\.$/);
    const { espace: retire } = appliquerOperations(elargi, [
      { op: 'retirerParametre', module: 'reservations', role: 'gestionnaire', parametre: 'seuil' },
      { op: 'supprimerParametre', module: 'reservations', parametre: 'seuil' },
    ]);
    assert.ok(comparer(elargi, retire).some((c) => c.resume === 'Suppression du paramètre applicatif « Seuil d\'une grande réunion » (sa valeur en service est oubliée).'));
  });

  test('lieux : settings.json et le droit d\'un rôle', () => {
    const lire = lecteurEspace(conges);
    assert.equal(sorteDeFichier('modules/conges/settings.json').sorte, 'settings');
    assert.equal(decrireLieu('modules/conges/settings.json', '/settings/seuilValidationDrh', lire), 'Paramètre applicatif « Jours ouvrés au-delà desquels la DRH valide »');
    assert.equal(decrireLieu('modules/conges/roles.json', '/roles/drh/settings/seuilValidationDrh', lire), 'Rôle « DRH », droit de modifier le paramètre « Jours ouvrés au-delà desquels la DRH valide »');
  });
});

describe('trace des renommages et assistant', () => {
  let temporaire;
  before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-parametres-')); });
  after(() => rmSync(temporaire, { recursive: true, force: true }));

  test('un paramètre renommé par une proposition acceptée entre dans la trace (genre parametre)', async () => {
    const dossier = join(temporaire, 'conges');
    cpSync(join(racine, 'examples/conges'), dossier, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const p = await session.proposer({ demande: 'Nom plus court', perimetre: [{ module: 'conges' }], operations: [{ ...RENOMMER_SEUIL, pourquoi: 'demande' }] });
    assert.equal(p.valide, true);
    await session.accepter(p.id);
    const { renommages } = renommagesDuProjet(dossier);
    assert.deepEqual(renommages.map(({ date, ...r }) => r), [{ genre: 'parametre', module: 'conges', ancien: 'seuilValidationDrh', nouveau: 'seuilDrh', source: `proposition ${p.id}, ligne 1` }]);
  });

  test('lireRenommages accepte le genre parametre', () => {
    const fichier = join(temporaire, 'trace.json');
    writeFileSync(fichier, JSON.stringify({ format: 'defar-renommages/1', renommages: [{ genre: 'parametre', module: 'conges', ancien: 'a', nouveau: 'b' }] }));
    assert.equal(lireRenommages(fichier).renommages[0].genre, 'parametre');
  });

  test('schémas d\'outils, cible et périmètre des opérations', () => {
    const noms = SCHEMA_OPERATION.oneOf.map((s) => s.properties.op.const);
    for (const op of ['ajouterParametre', 'modifierParametre', 'supprimerParametre', 'accorderParametre', 'retirerParametre']) assert.ok(noms.includes(op), op);
    const renommer = SCHEMA_OPERATION.oneOf.find((s) => s.properties.op.const === 'renommer');
    assert.ok(renommer.properties.genre.enum.includes('parametre'));
    assert.deepEqual(cibleDe({ op: 'ajouterParametre', module: 'conges', parametre: 'x' }), { module: 'conges', fichier: 'settings.json' });
    assert.deepEqual(cibleDe({ op: 'accorderParametre', module: 'conges', role: 'drh', parametre: 'x' }), { module: 'conges', role: 'drh' });
    assert.equal(dansPerimetre({ op: 'ajouterParametre', module: 'conges', parametre: 'x' }, [{ module: 'conges' }]), true);
    // Toucher aux droits est un changement à part : le rôle doit être déclaré.
    assert.equal(dansPerimetre({ op: 'accorderParametre', module: 'conges', role: 'drh', parametre: 'x' }, [{ module: 'conges' }]), false);
    assert.equal(dansPerimetre({ op: 'accorderParametre', module: 'conges', role: 'drh', parametre: 'x' }, [{ module: 'conges', role: 'drh' }]), true);
  });

  test('résumé du projet et consigne', () => {
    const r = resumerProjet(conges).modules.conges;
    assert.deepEqual(r.parametres, { seuilValidationDrh: { label: 'Jours ouvrés au-delà desquels la DRH valide', type: 'integer', defaut: 10, min: 1, max: 60, unite: 'jours ouvrés' } });
    assert.deepEqual(r.roles.drh.parametres, ['seuilValidationDrh']);
    assert.equal(resumerProjet(salles).modules.reservations.parametres, undefined);
    assert.match(CONSIGNE_SYSTEME, /ajouterParametre/);
    assert.match(CONSIGNE_SYSTEME, /\{ "setting": "nom" \}/);
    assert.match(CONSIGNE_SYSTEME, /Pas de paramètre dans un filtre de rôle/);
    // Un moteur qui n'a que la description de l'outil MCP, sans la consigne, apprend aussi que la rubrique existe.
    const description = creerOutils({ resumer: () => ({}) }).find((o) => o.name === 'projet_resume').description;
    assert.match(description, /paramètres applicatifs de chaque module/);
    assert.match(description, /ceux que chaque rôle peut modifier/);
  });
});
