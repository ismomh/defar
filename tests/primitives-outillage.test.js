// Primitives d'exécution, étape 8 (docs/conception-primitives.md, sections 9.4, 14.3, 15 et 19) : assistant et
// studio. Opérations apportées par un type (job, service) et du noyau (événements, abonnements, API,
// simulations), chacune de leurs erreurs par son code ; cadrage de 9.1 et 9.2 par le moteur « simulé » sans
// opération générique, comparé à examples/conges ; import d'un contrat de fournisseur (YAML, OpenAPI 3.0,
// allOf) ; migration de démonstration (planification 2.0.0, type job en version 2 : catalogue de test
// tests/primitives-outillage/catalogue-v2) appliquée et tracée ; résumés en phrases ; vue des automatismes
// du studio ; lecteur YAML ; table des opérations ouverte aux types disponibles (capacités, décision 6).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { appliquerOperations, proposer } from '../src/edition.js';
import { comparer } from '../src/comparaison.js';
import { ecrireEspace, ouvrirEspace, validerEspace } from '../src/espace.js';
import { chargerTableDesTypes } from '../src/operations-types.js';
import { dureeAvantEchec, minutesAvantEchec, phraseAbonnement, phraseElement } from '../src/phrases-primitives.js';
import { canonique } from '../src/primitives.js';
import { ErreurYaml, lireDocument, lireYaml } from '../src/yaml.js';
import { lireReference, ouvrirSession, resumerCatalogue, schemaOperations, verifierEntree } from '../src/assistant/outils.js';
import { creerOutils } from '../src/assistant/outils-mcp.js';
import { moteurSimule } from '../src/assistant/moteurs/simule.js';
import { automatismes, vuesEtat, vuesMetier } from '../src/studio/vues.js';
import { decrireElement } from '../src/studio/modele.js';
import { demarrerStudio } from '../src/studio/serveur.js';
import { elementsDeLIndex } from '../src/studio/index-modele.js';
import * as S from '../src/studio/interface.js';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { resoudreProjet } from '../src/resolution.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { phraseHoraire } from '../examples/catalogue/planification/operations/job.js';
import { CONTRAT_FOURNISSEUR, PROPOSITION_9_1, PROPOSITION_9_2, SCRIPT_9_1, SCRIPT_9_2 } from './primitives-outillage/cadrage.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const ICI = join(racine, 'tests/primitives-outillage');
// Parcours dans Chromium : avec Playwright et un clone de wf (comme tests/studio-modele.test.js).
const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const sansNavigateur = (playwright && existsSync(join(WF, 'lib', 'wf.js'))) || obligatoire ? false : `wf (${WF}) ou Playwright absent`;
let temporaire;
let CATALOGUE_V2;
let CATALOGUE_FAUTIF;
before(async () => {
  temporaire = mkdtempSync(join(tmpdir(), 'defar-test-primitives-outillage-'));
  // Catalogues de test : celui des exemples, avec planification 2.0.0 (migration de démonstration) ou avec un
  // module « fautif » dont les opérations et migrations échouent.
  CATALOGUE_V2 = join(temporaire, 'catalogue-v2');
  cpSync(CATALOGUE, CATALOGUE_V2, { recursive: true });
  cpSync(join(ICI, 'catalogue-v2'), CATALOGUE_V2, { recursive: true });
  CATALOGUE_FAUTIF = join(temporaire, 'catalogue-fautif');
  cpSync(CATALOGUE, CATALOGUE_FAUTIF, { recursive: true });
  cpSync(join(ICI, 'catalogue-fautif'), CATALOGUE_FAUTIF, { recursive: true });
  await Promise.all([CATALOGUE, CATALOGUE_V2, CATALOGUE_FAUTIF].map(chargerTableDesTypes));
});
after(() => rmSync(temporaire, { recursive: true, force: true }));

const sansDefar = (s) => !/[\\/]\.defar($|[\\/])/.test(s);
const copier = (source, nom) => {
  const d = join(temporaire, nom);
  cpSync(source, d, { recursive: true, filter: sansDefar });
  return d;
};
/** conges d'avant l'étape 7 (commit fa5c5ac^) : les fichiers de l'étape 7 retirés, les autres remis comme avant. */
function congesAvantEtape7(nom) {
  const d = copier(join(racine, 'examples/conges'), nom);
  const avant = (f) => join(ICI, 'conges-avant-etape-7', f);
  for (const f of ['app.json', 'trial.json', 'requirements.json', 'modules/conges/module.json', 'modules/conges/domain.json', 'modules/conges/notifications.json',
    'modules/conges/features/saisir-demandes/scenarios.json', 'modules/conges/features/valider-demandes/scenarios.json',
    'modules/conges/features/saisir-demandes/rules.json', 'modules/conges/features/saisir-demandes/workflow.json', 'modules/conges/features/valider-demandes/feature.json']) {
    cpSync(avant(f), join(d, f));
  }
  // Le seuil de la DRH est un paramètre applicatif depuis l'étape 4 des paramètres (settings.json et droit de la
  // DRH, copiés avec le projet) : l'étape du circuit d'avant l'étape 7 le lit aussi, comme examples/conges.
  const circuit = join(d, 'modules/conges/features/saisir-demandes/workflow.json');
  const workflow = JSON.parse(readFileSync(circuit, 'utf8'));
  workflow.approvals.validation.steps[1].when.rule[1].seuil = { setting: 'seuilValidationDrh' };
  // De même pour les actions permises sur plusieurs dossiers (chantier 21), et la version du catalogue qu'elles demandent.
  for (const id of ['valider', 'refuser']) workflow.transitions.find((t) => t.id === id).bulk = true;
  for (const f of ['app.json', 'modules/conges/module.json']) {
    const texte = readFileSync(join(d, f), 'utf8');
    writeFileSync(join(d, f), texte.replace(/("business-lifecycle"[^{}\]]*?)\^2\.0/, '$1^2.8'));
  }
  writeFileSync(circuit, `${JSON.stringify(workflow, null, 2)}\n`);
  for (const f of ['modules/conges/events.json', 'modules/conges/contracts', 'modules/conges/features/saisir-demandes/classement.json', 'modules/conges/features/saisir-demandes/subscriptions.json',
    'modules/conges/features/valider-demandes/sirh.json', 'modules/conges/features/valider-demandes/subscriptions.json']) {
    rmSync(join(d, f), { recursive: true, force: true });
  }
  return d;
}

const conges = () => ouvrirEspace(join(racine, 'examples/conges'), { catalogue: CATALOGUE });
/** Code de l'ErreurEdition levée par des opérations (null si elles s'appliquent). */
function codeDe(espace, operations) {
  try {
    appliquerOperations(espace, operations);
  } catch (e) {
    return e.code ?? `(sans code) ${e.message}`;
  }
  return null;
}

// ---------------------------------------------------------------- cadrage de 9.1 et 9.2

describe('cadrage de 9.1 et 9.2 par le moteur simulé, sans opération générique', () => {
  test('les deux propositions n\'utilisent que des opérations typées', () => {
    const ops = [...PROPOSITION_9_1.operations, ...PROPOSITION_9_2.operations].map((o) => o.op);
    for (const generique of ['ajouter', 'remplacer', 'supprimer']) assert.ok(!ops.includes(generique), generique);
    assert.ok(ops.includes('job.planifier') && ops.includes('service.declarerService') && ops.includes('ajouterEvenement') && ops.includes('ajouterAbonnement'));
  });

  test('conges d\'avant l\'étape 7 → propositions acceptées → les fichiers de examples/conges', async () => {
    const dossier = congesAvantEtape7('cadrage');
    const evenements = [];
    for (const script of [SCRIPT_9_1, SCRIPT_9_2]) {
      await moteurSimule({ script }).lancer({ demande: 'cadrage', dossier, catalogue: CATALOGUE, evenement: (e) => evenements.push(e) });
      const erreurs = evenements.splice(0).filter((e) => e.type === 'resultat' && e.erreur);
      assert.deepEqual(erreurs, []);
      // L'analyste accepte, dans le studio (session à part, même registre).
      const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'analyste' });
      const [p] = session.propositions();
      assert.deepEqual([p.statut, p.valide, p.introduites, p.source], ['en attente', true, 0, 'assistant']);
      await session.accepter(p.id);
    }
    const obtenu = ouvrirEspace(dossier);
    const attendu = ouvrirEspace(join(racine, 'examples/conges'));
    // Hors comparaison : les descriptions du manifeste, du module et de la fonctionnalité (aucune opération
    // typée ne les change), les scénarios et le besoin (cadrés à part), l'empreinte du contrat original.
    const comparable = (f, doc) => {
      const d = structuredClone(doc);
      if (f === 'app.json' || f.endsWith('/module.json') || f.endsWith('/feature.json')) delete d.description;
      if (f.endsWith('.openapi.json')) delete d['x-defar-original'];
      return canonique(d);
    };
    const fichiers = [...new Set([...obtenu.fichiers.keys(), ...attendu.fichiers.keys()])].filter((f) => !/scenarios\.json$|^requirements\.json$/.test(f)).sort();
    const ecarts = fichiers.filter((f) => !obtenu.fichiers.has(f) || !attendu.fichiers.has(f) || comparable(f, obtenu.fichiers.get(f)) !== comparable(f, attendu.fichiers.get(f)));
    assert.deepEqual(ecarts, []);
    // Le contrat réduit garde l'empreinte de l'original et sa version.
    assert.match(obtenu.fichiers.get('modules/conges/contracts/sirh.openapi.json')['x-defar-original'].empreinte, /^sha256:[0-9a-f]{64}$/);
    assert.equal(obtenu.fichiers.get('modules/conges/contracts/sirh.openapi.json')['x-defar-original'].openapi, '3.0.3');
    // Le projet obtenu est valide et se résout comme examples/conges (minuteur, service, capacités).
    const projet = await chargerProjet(dossier, { catalogue: CATALOGUE });
    const { anomalies } = verifierProjet(projet);
    assert.deepEqual(anomalies, [], formaterAnomalies(anomalies));
    const resolu = resoudreProjet(projet).modele;
    assert.deepEqual(resolu.capabilities, ['changes/1', 'exports/1', 'services/1', 'settings/1', 'systemTransitions/1', 'timers/1']);
    assert.deepEqual(resolu.timers.map((t) => t.id), ['conges:saisir-demandes/classement']);
  });

  test('le registre trace chaque proposition : opérations du type, journal et phrases', async () => {
    const dossier = congesAvantEtape7('trace');
    await moteurSimule({ script: SCRIPT_9_1 }).lancer({ demande: 'cadrage', dossier, catalogue: CATALOGUE });
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
    const p = session.proposition(session.propositions()[0].id);
    const job = p.lignes.find((l) => l.operation.op === 'job.planifier');
    assert.deepEqual(job.signalements, []);
    assert.equal(job.changements[0].resume, 'Ajout de l\'élément « Classer les brouillons périmés » (traitement planifié).');
    assert.deepEqual(job.changements[0].details, ['Chaque nuit à 02:00 (heure de Dakar), pour chaque demande de congé parmi les brouillons dont la date de début est passée : classer sans suite un brouillon périmé.']);
    assert.equal(p.operations.length, PROPOSITION_9_1.operations.length);
    assert.ok(readdirSync(join(dossier, '.defar/propositions')).length >= 1);
  });
});

// ---------------------------------------------------------------- opérations du noyau : codes d'erreur

describe('opérations du noyau : un refus par code', () => {
  const M = 'conges';
  const evt = (x) => ({ op: 'ajouterEvenement', module: M, evenement: 'DemandeArchivee', label: 'Demande archivée', entite: 'DemandeConge', ...x });
  const abo = (x) => ({ op: 'ajouterAbonnement', module: M, fonctionnalite: 'valider-demandes', abonnement: 'nouvel-abonnement', evenement: 'DemandeValidee', reaction: { toImplement: 'Archiver' }, ...x });
  const api = (x) => ({ op: 'ajouterApi', module: M, fonctionnalite: 'valider-demandes', api: { id: 'archiver', label: 'Archiver', operation: 'update', entity: 'DemandeConge', fields: ['motifRefus'], ...x } });
  const sim = (x) => ({ op: 'definirSimulation', module: M, service: 'sirh', operation: 'declarerAbsence', reponse: { status: 500 }, ...x });
  const cas = {
    'ajouterEvenement module-inconnu': [evt({ module: 'absent' }), 'module-inconnu'],
    'ajouterEvenement nom-invalide': [evt({ evenement: 'demandeArchivee' }), 'nom-invalide'],
    'ajouterEvenement evenement-existant': [evt({ evenement: 'DemandeValidee' }), 'evenement-existant'],
    'ajouterEvenement entite-inconnue': [evt({ entite: 'Inconnue' }), 'entite-inconnue'],
    'ajouterEvenement charge-invalide (from hors de l\'entité)': [evt({ charge: { x: { type: 'text', from: 'inexistant' } } }), 'charge-invalide'],
    'ajouterEvenement charge-invalide (from sans entité)': [evt({ entite: undefined, charge: { x: { type: 'text', from: 'agent' } } }), 'charge-invalide'],
    'ajouterAbonnement fonctionnalite-inconnue': [abo({ fonctionnalite: 'nulle-part' }), 'fonctionnalite-inconnue'],
    'ajouterAbonnement nom-invalide': [abo({ abonnement: 'Pas_Bon' }), 'nom-invalide'],
    'ajouterAbonnement abonnement-existant': [abo({ abonnement: 'declarer-absence-sirh' }), 'abonnement-existant'],
    'ajouterAbonnement evenement-inconnu': [abo({ evenement: 'Inconnu' }), 'evenement-inconnu'],
    'ajouterAbonnement reaction-invalide (deux réactions)': [abo({ reaction: { toImplement: 'a', callApi: 'ranger-reference-sirh' } }), 'reaction-invalide'],
    'ajouterAbonnement reaction-invalide (modèle de notification absent)': [abo({ reaction: { notify: { to: { role: 'drh' }, template: 'absent' } } }), 'reaction-invalide'],
    'ajouterAbonnement service-inconnu': [abo({ reaction: { callService: { service: 'erp', operation: 'x' } } }), 'service-inconnu'],
    'ajouterAbonnement transition-inconnue (absente)': [abo({ evenement: 'DemandePerimee', reaction: { transition: 'inexistante' } }), 'transition-inconnue'],
    'ajouterAbonnement transition-inconnue (pas réservée au système)': [abo({ evenement: 'DemandePerimee', reaction: { transition: 'valider' } }), 'transition-inconnue'],
    'ajouterAbonnement api-inconnue': [abo({ reaction: { callApi: 'nulle-part' } }), 'api-inconnue'],
    'ajouterApi nom-invalide': [api({ id: 'Archiver' }), 'nom-invalide'],
    'ajouterApi api-existante': [api({ id: 'ranger-reference-sirh' }), 'api-existante'],
    'ajouterApi entite-inconnue': [api({ entity: 'Inconnue' }), 'entite-inconnue'],
    'ajouterApi membre-inconnu': [api({ fields: ['inexistant'] }), 'membre-inconnu'],
    'definirSimulation service-inconnu': [sim({ service: 'erp' }), 'service-inconnu'],
    'definirSimulation simulation-invalide': [sim({ reponse: { statut: 200 } }), 'simulation-invalide'],
    'opération inconnue': [{ op: 'job.inconnue', module: M, element: 'x' }, 'operation-inconnue'],
  };
  for (const [nom, [op, code]] of Object.entries(cas)) {
    test(nom, () => assert.equal(codeDe(conges(), [op]), code));
  }

  test('les mêmes opérations, bien formées, s\'appliquent', () => {
    const { espace } = appliquerOperations(conges(), [evt(), api(), abo({ evenement: 'DemandeArchivee', reaction: { callApi: 'archiver' } }), sim()]);
    assert.deepEqual(espace.fichiers.get('modules/conges/events.json').events.DemandeArchivee, { label: 'Demande archivée', version: 1, entity: 'DemandeConge' });
    assert.equal(espace.fichiers.get('modules/conges/features/valider-demandes/subscriptions.json').subscriptions.at(-1).id, 'nouvel-abonnement');
    assert.deepEqual(espace.fichiers.get('trial.json').services['conges:sirh'].declarerAbsence, { status: 500 });
  });

  test('un abonnement à l\'événement d\'une dépendance locale ou du catalogue est admis tel quel', () => {
    assert.equal(codeDe(conges(), [abo({ evenement: 'rh-socle:AgentParti' })]), null);
  });
});

// ---------------------------------------------------------------- opérations des types : codes d'erreur

describe('opérations des types : un refus par code', () => {
  const M = 'conges';
  const planifier = (x) => ({
    op: 'job.planifier', module: M, fonctionnalite: 'saisir-demandes', element: 'relance', label: 'Relancer',
    periodicite: { daily: '07:00' }, evenement: 'DemandePerimee', pourChaque: { entite: 'DemandeConge', filtre: 'brouillonsPerimes' }, ...x,
  });
  const declarer = (x) => ({ op: 'service.declarerService', module: M, fonctionnalite: 'valider-demandes', element: 'paie', label: 'Paie', contrat: CONTRAT_FOURNISSEUR, operations: ['declarerAbsence'], ...x });
  const HORS = JSON.stringify({ openapi: '3.1.0', info: { title: 'T', version: '1' }, paths: { '/a': { post: { operationId: 'deuxFormes', summary: 'Déclarer une absence', requestBody: { content: { 'application/json': { schema: { oneOf: [{ type: 'object' }, { type: 'string' }] } } } }, responses: { 200: { description: 'ok' } } } } } });
  const cas = {
    'parametres-invalides': [planifier({ label: undefined }), 'parametres-invalides'],
    'module-inconnu': [planifier({ module: 'absent' }), 'module-inconnu'],
    'nom-invalide': [planifier({ element: 'Relance' }), 'nom-invalide'],
    'element-existant': [planifier({ element: 'classement' }), 'element-existant'],
    'fonctionnalite-inconnue': [planifier({ fonctionnalite: 'nulle-part' }), 'fonctionnalite-inconnue'],
    'element-inexistant': [{ op: 'job.modifierPlanification', module: M, element: 'absent', changements: { label: 'x' } }, 'element-inexistant'],
    'element-d-un-autre-type': [{ op: 'job.modifierPlanification', module: M, element: 'sirh', changements: { label: 'x' } }, 'element-d-un-autre-type'],
    'job : evenement-inconnu': [planifier({ evenement: 'Inconnu' }), 'evenement-inconnu'],
    'job : entite-inconnue': [planifier({ pourChaque: { entite: 'Inconnue', filtre: 'brouillonsPerimes' } }), 'entite-inconnue'],
    'job : regle-inconnue': [planifier({ pourChaque: { entite: 'DemandeConge', filtre: 'nulle' } }), 'regle-inconnue'],
    'job : evenement-incoherent': [planifier({ pourChaque: undefined }), 'evenement-incoherent'],
    'job : périodicité hors du schéma du type (resultat-de-type-invalide)': [planifier({ periodicite: { daily: '25:00' } }), 'resultat-de-type-invalide'],
    'service : contrat-illisible': [declarer({ contrat: '{ pas: [du json' }), 'contrat-illisible'],
    'service : operation-inconnue': [declarer({ operations: ['nulle'] }), 'operation-inconnue'],
    'service : contrat-hors-sous-ensemble': [declarer({ contrat: HORS, operations: ['deuxFormes'] }), 'contrat-hors-sous-ensemble'],
  };
  for (const [nom, [op, code]] of Object.entries(cas)) {
    test(nom, () => assert.equal(codeDe(conges(), [op]), code));
  }

  test('contrat-hors-sous-ensemble : le refus le dit en langage métier', () => {
    try {
      appliquerOperations(conges(), [declarer({ contrat: HORS, operations: ['deuxFormes'] })]);
      assert.fail('refus attendu');
    } catch (e) {
      assert.match(e.message, /l'opération « déclarer une absence » accepte 2 formes de corps ; une seule peut être utilisée/);
    }
  });

  test('module-du-type-non-declare : l\'opération est offerte, son application le refuse en nommant activerCapacite', () => {
    const salles = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
    const op = { op: 'job.planifier', module: 'reservations', fonctionnalite: 'reserver-salle', element: 'purge', label: 'Purger', periodicite: { daily: '03:00' }, evenement: 'ReservationValidee' };
    try {
      appliquerOperations(salles, [op]);
      assert.fail('refus attendu');
    } catch (e) {
      assert.equal(e.code, 'module-du-type-non-declare');
      // planification est une capacité (bloc activation) : l'opération qui la déclare est activerCapacite
      // (docs/conception-capacites.md, décision 6 ; chantier 15, étape 5).
      assert.match(e.message, /activerCapacite, capacité « planification » \(Traitements planifiés\), module « reservations », version « \^1\.1 »/);
    }
    // Déclarer le module puis utiliser l'opération de son type, dans la même proposition : ajouterDependance
    // reste une déclaration permise (activation implicite, dite « capacité activée » par la comparaison).
    const declare = { op: 'ajouterDependance', module: 'reservations', dependance: 'planification', version: '^1.0', utilise: ['elementTypes.job'] };
    const evtSansEntite = { op: 'ajouterEvenement', module: 'reservations', evenement: 'PurgeDemandee', label: 'Purge demandée' };
    const { espace } = appliquerOperations(salles, [declare, evtSansEntite, { ...op, evenement: 'PurgeDemandee' }]);
    assert.equal(espace.fichiers.get('modules/reservations/features/reserver-salle/purge.json').type, 'job');
  });

  describe('type fautif (catalogue de test)', () => {
    const preparer = () => {
      const espace = ouvrirEspace(join(racine, 'examples/conges'), { catalogue: CATALOGUE_FAUTIF });
      return appliquerOperations(espace, [
        { op: 'ajouterDependance', module: M, dependance: 'fautif', version: '^1.0', utilise: ['elementTypes.essai', 'elementTypes.trou'] },
        { op: 'ajouter', fichier: 'modules/conges/features/saisir-demandes/vieil-essai.json', chemin: '', valeur: { $schema: 'https://fabrique.local/catalogue/fautif/schemas/essai/v1.json', type: 'essai', label: 'Ancien' } },
        { op: 'essai.creer', module: M, fonctionnalite: 'saisir-demandes', element: 'essai', valeur: 1 },
      ]).espace;
    };
    const sur = (op) => ({ op: `essai.${op}`, module: M, element: 'essai' });
    const cas2 = {
      'element-perime': [{ op: 'essai.changer', module: M, element: 'vieil-essai', valeur: 2 }, 'element-perime'],
      'operation-de-type-en-echec (exception)': [sur('casser'), 'operation-de-type-en-echec'],
      'operation-de-type-en-echec (promesse)': [sur('asynchrone'), 'operation-de-type-en-echec'],
      'operation-de-type-en-echec (élément reçu modifié : copie gelée)': [sur('modifierEnPlace'), 'operation-de-type-en-echec'],
      'code propre au type (valeur-refusee)': [sur('coder'), 'valeur-refusee'],
      'resultat-de-type-invalide (schéma du type)': [sur('malformer'), 'resultat-de-type-invalide'],
      'resultat-de-type-invalide (autre type)': [sur('changerDeType'), 'resultat-de-type-invalide'],
      'fichier-hors-element (non cité)': [sur('fuir'), 'fichier-hors-element'],
      'fichier-hors-element (fichier réservé)': [sur('reserve'), 'fichier-hors-element'],
    };
    for (const [nom, [op, code]] of Object.entries(cas2)) {
      test(nom, () => assert.equal(codeDe(preparer(), [op]), code));
    }
    test('l\'opération qui marche écrit l\'élément avec le $schema de la version courante', () => {
      const { espace } = appliquerOperations(preparer(), [{ op: 'essai.changer', module: M, element: 'essai', valeur: 3 }]);
      assert.deepEqual(espace.fichiers.get('modules/conges/features/saisir-demandes/essai.json'), { $schema: 'https://fabrique.local/catalogue/fautif/schemas/essai/v2.json', type: 'essai', label: 'Essai', valeur: 3 });
    });

    // Migrations : un refus par code.
    const migrer = (x) => ({ op: 'migrerElements', module: M, type: 'essai', ...x });
    test('migration : module-inconnu', () => assert.equal(codeDe(preparer(), [migrer({ module: 'absent' })]), 'module-inconnu'));
    test('migration : type-inconnu', () => assert.equal(codeDe(preparer(), [migrer({ type: 'inexistant' })]), 'type-inconnu'));
    test('migration : module-du-type-non-declare', () => {
      const salles = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE_FAUTIF });
      assert.equal(codeDe(salles, [{ op: 'migrerElements', module: 'reservations', type: 'essai' }]), 'module-du-type-non-declare');
    });
    test('migration : migration-manquante', () => {
      const espace = appliquerOperations(preparer(), [{ op: 'ajouter', fichier: 'modules/conges/features/saisir-demandes/trou.json', chemin: '', valeur: { type: 'trou', label: 'Sans $schema : version 1' } }]).espace;
      assert.equal(codeDe(espace, [migrer({ type: 'trou' })]), 'migration-manquante');
    });
    test('migration : migration-en-echec (tout ou rien)', () => {
      const espace = appliquerOperations(preparer(), [{ op: 'ajouter', fichier: 'modules/conges/features/saisir-demandes/casse.json', chemin: '', valeur: { type: 'essai', label: 'Cassé', casse: true } }]).espace;
      assert.equal(codeDe(espace, [migrer()]), 'migration-en-echec');
    });
    test('migration : aucun-element-a-migrer', () => {
      const espace = appliquerOperations(preparer(), [migrer()]).espace;
      assert.equal(codeDe(espace, [migrer()]), 'aucun-element-a-migrer');
    });
  });
});

// ---------------------------------------------------------------- migration de démonstration

describe('migration de démonstration : planification 2.0.0, type job en version 2', () => {
  test('conges en version 1 : élément périmé, migré par une proposition tracée, puis valide et résolu à l\'identique', async () => {
    const dossier = copier(join(racine, 'examples/conges'), 'migration');
    const avant = await chargerProjet(dossier, { catalogue: CATALOGUE_V2 });
    const codes = verifierProjet(avant).anomalies.map((a) => a.code);
    assert.ok(codes.includes('type-element-perime'), codes.join(', '));

    const session = ouvrirSession(dossier, { catalogue: CATALOGUE_V2, enregistrer: true, source: 'analyste' });
    const operations = [
      // Nouvelle version majeure du module fournisseur (section 15) : la contrainte suit.
      { op: 'remplacer', fichier: 'app.json', chemin: '/modules/catalog/2/version', valeur: '^2.0', pourquoi: 'planification passe en 2.0' },
      { op: 'remplacer', fichier: 'modules/conges/module.json', chemin: '/dependsOn/2/version', valeur: '^2.0', pourquoi: 'planification passe en 2.0' },
      { op: 'migrerElements', module: 'conges', type: 'job', pourquoi: 'le type job passe en version 2' },
    ];
    const p = await session.proposer({ demande: 'Passer à planification 2.0', perimetre: [{ module: 'conges' }, { application: true }], operations });
    assert.equal(p.valide, true);
    assert.deepEqual(p.introduites, []);
    const ligne = p.lignes[2];
    assert.equal(ligne.changements.length, 1);
    assert.equal(ligne.changements[0].resume, 'Migration de 1 élément de type « Traitement planifié » du module « conges » vers la version 2 du type (depuis la version 1).');
    assert.deepEqual(ligne.changements[0].technique, ['modules/conges/features/saisir-demandes/classement.json : $schema v1 → v2']);
    await session.accepter(p.id);

    // Trace : la proposition acceptée garde l'opération et sa décision dans le registre.
    const trace = session.proposition(p.id);
    assert.equal(trace.statut, 'acceptée');
    assert.equal(trace.operations[2].op, 'migrerElements');

    const job = JSON.parse(readFileSync(join(dossier, 'modules/conges/features/saisir-demandes/classement.json'), 'utf8'));
    assert.equal(job.$schema, 'https://fabrique.local/catalogue/planification/schemas/job/v2.json');
    assert.deepEqual(job.schedule, { daily: { at: '02:00' } });

    const apres = await chargerProjet(dossier, { catalogue: CATALOGUE_V2 });
    const { anomalies } = verifierProjet(apres);
    assert.deepEqual(anomalies, [], formaterAnomalies(anomalies));
    // Le minuteur résolu est celui de conges en version 1, à la version du type près.
    const sans = (t) => { const { origin, fingerprint, ...reste } = t; return { ...reste, origin: { ...origin, version: undefined } }; };
    const v2 = resoudreProjet(apres).modele.timers.map(sans);
    const v1 = resoudreProjet(await chargerProjet(join(racine, 'examples/conges'), { catalogue: CATALOGUE })).modele.timers.map(sans);
    assert.deepEqual(v2, v1);
  });

  test('le catalogue des exemples reste en version majeure 1, type en version 1 : les applications existantes ne sont pas touchées', () => {
    // 1.1.0 : descripteur de capacité ajouté en version mineure (conception-capacites.md, section 6).
    const m = JSON.parse(readFileSync(join(CATALOGUE, 'planification/module.json'), 'utf8'));
    assert.deepEqual([m.version, m.elementTypes.job.version ?? 1, m.elementTypes.job.migrations], ['1.1.0', 1, undefined]);
  });
});

// ---------------------------------------------------------------- phrases

describe('résumés en phrases (section 9.4)', () => {
  test('traitement planifié, service et abonnements de conges', async () => {
    const e = conges();
    const table = await chargerTableDesTypes(CATALOGUE);
    assert.equal(phraseElement(e, table, 'conges', e.fichiers.get('modules/conges/features/saisir-demandes/classement.json')),
      'Chaque nuit à 02:00 (heure de Dakar), pour chaque demande de congé parmi les brouillons dont la date de début est passée : classer sans suite un brouillon périmé.');
    assert.equal(phraseElement(e, table, 'conges', e.fichiers.get('modules/conges/features/valider-demandes/sirh.json')),
      'Service externe « SIRH de la direction » : l\'application lui demande de déclarer une absence ; un appel qui échoue est retenté 5 fois, environ cinq heures, avant l\'échec définitif.');
    const [declarer] = e.fichiers.get('modules/conges/features/valider-demandes/subscriptions.json').subscriptions;
    assert.equal(phraseAbonnement(e, 'conges', declarer),
      'Quand « Demande validée » survient : déclarer l\'absence au SIRH ; si l\'appel réussit : ranger la référence du SIRH sur la demande ; si « SIRH de la direction » refuse ou reste indisponible environ cinq heures : prévenir la DRH d\'une déclaration échouée.');
  });

  test('durée avant l\'échec définitif : délais de 1, 5, 15, 60, 240 minutes, puis 240', () => {
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(minutesAvantEchec), [0, 1, 6, 21, 81, 321, 561]);
    assert.deepEqual([2, 4, 5, 20].map(dureeAvantEchec), ['environ 6 minutes', 'environ une heure', 'environ cinq heures', `environ ${Math.round(minutesAvantEchec(20) / 60)} heures`]);
  });

  test('périodicités', () => {
    assert.deepEqual([
      phraseHoraire({ daily: '02:00' }, 'Africa/Dakar'), phraseHoraire({ daily: '14:30' }, null), phraseHoraire({ weekly: { day: 'monday', at: '07:00' } }, 'Africa/Abidjan'),
      phraseHoraire({ monthly: { day: 'last', at: '06:00' } }, null), phraseHoraire({ monthly: { day: 1, at: '06:00' } }, null), phraseHoraire({ every: 'PT15M' }), phraseHoraire({ every: 'PT1H' }), phraseHoraire({ every: 'PT4H' }),
    ], ['Chaque nuit à 02:00 (heure de Dakar)', 'Chaque jour à 14:30', 'Chaque lundi à 07:00 (heure de Abidjan)', 'Le dernier jour de chaque mois à 06:00', 'Le 1er de chaque mois à 06:00', 'Toutes les 15 minutes', 'Toutes les heures', 'Toutes les 4 heures']);
  });

  test('comparaison : élément typé ajouté et modifié, abonnement, contrat importé, simulation, événement sans entité', () => {
    const e = conges();
    const ops = [
      { op: 'job.modifierPlanification', module: 'conges', element: 'classement', changements: { periodicite: { weekly: { day: 'sunday', at: '23:00' } } } },
      { op: 'service.importerContrat', module: 'conges', element: 'sirh', contrat: CONTRAT_FOURNISSEUR, operations: ['declarerAbsence', 'listerAbsences'] },
      { op: 'definirSimulation', module: 'conges', service: 'sirh', operation: 'listerAbsences', reponse: [{ timeout: true }, { status: 200, body: [] }] },
      { op: 'ajouterEvenement', module: 'conges', evenement: 'InventaireDemande', label: 'Inventaire demandé' },
    ];
    const { espace, journal } = appliquerOperations(e, ops);
    const resumes = comparer(e, espace, { journal });
    const job = resumes.find((c) => c.fichier.endsWith('classement.json'));
    assert.match(job.resume, /^Modification de l'élément « Classer les brouillons périmés » \(traitement planifié\)/);
    assert.deepEqual(job.details, ['Chaque dimanche à 23:00 (heure de Dakar), pour chaque demande de congé parmi les brouillons dont la date de début est passée : classer sans suite un brouillon périmé.']);
    const contrat = resumes.find((c) => c.fichier.endsWith('sirh.openapi.json'));
    assert.equal(contrat.resume, 'Remplacement du fichier « contracts/sirh.openapi.json », cité par l\'élément « SIRH de la direction ».');
    assert.ok(contrat.details.includes('Contrat « SIRH de la direction » (version 1.0.0) : 2 opérations gardées sur 3, déclarer une absence (declarerAbsence), lister les absences d\'un agent (listerAbsences).'));
    assert.ok(resumes.some((c) => c.resume === 'En essai, le service « conges:sirh » répond à « listerAbsences » : délai dépassé, puis statut 200.'));
    assert.ok(resumes.some((c) => c.resume === 'Ajout de l\'événement « Inventaire demandé », sans entité.'));
  });
});

// ---------------------------------------------------------------- studio

describe('studio : vue des automatismes', () => {
  test('vuesEtat de conges : le job et le service lus par leur phrase, le JSON à part ; réactions non recomposées ailleurs', () => {
    const v = vuesEtat(conges()).automatismes;
    assert.deepEqual(v.elements.map((a) => [a.nom, a.type, a.typeLabel, a.label, a.nature]), [
      ['classement', 'job', 'Traitement planifié', 'Classer les brouillons périmés', null],
      ['sirh', 'service', 'Service externe', 'SIRH de la direction', null],
    ]);
    assert.match(v.elements[0].phrase, /^Chaque nuit à 02:00 \(heure de Dakar\)/);
    assert.equal(JSON.parse(v.elements[1].document).contract, 'contracts/sirh.openapi.json');
    // L'abonnement au minuteur et ceux des issues de l'appel sont dans d'autres phrases : seul reste celui de la validation.
    assert.deepEqual(v.reactions.map((r) => r.id), ['declarer-absence-sirh']);
    assert.match(v.reactions[0].phrase, /^Quand « Demande validée » survient : déclarer l'absence au SIRH ; si l'appel réussit/);
  });

  test('vuesMetier : les automatismes d\'une proposition, marqués ; absents si rien n\'y change', () => {
    const e = conges();
    const { espace } = appliquerOperations(e, [{ op: 'job.modifierPlanification', module: 'conges', element: 'classement', changements: { label: 'Classer les brouillons' } }]);
    const v = vuesMetier(e, espace);
    assert.deepEqual(v.automatismes.elements.map((a) => [a.nom, a.nature]), [['classement', 'modification']]);
    assert.ok(v.automatismes.elements[0].details.length);
    const salles = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
    assert.equal(Object.hasOwn(vuesMetier(salles, salles), 'automatismes'), false);
    // gestion-salles n'a ni job ni service, mais des abonnements : ses réactions sont lues en phrases.
    const a = automatismes(salles, salles, [], { tout: true });
    assert.deepEqual(a.elements, []);
    assert.ok(a.reactions.some((r) => r.phrase === 'Quand « Réservation validée » survient : prévenir les gestionnaires pour préparer la salle (sous condition).'));
  });

  test('« Proposer un changement » sur un automatisme : l\'élément est retrouvé dans le modèle', () => {
    const d = decrireElement(conges(), { sorte: 'automatisme', module: 'conges', fonctionnalite: 'valider-demandes', nom: 'sirh' });
    assert.equal(d.libelle, 'SIRH de la direction');
    assert.match(d.texte, /de type service/);
    assert.throws(() => decrireElement(conges(), { sorte: 'automatisme', module: 'conges', fonctionnalite: 'saisir-demandes', nom: 'workflow' }), /n'existe pas/);
  });

  test('menu : l\'entrée « Automatismes » toujours là, avec son compte (maquette UX-L5)', () => {
    const avec = JSON.parse(JSON.stringify(S.itemsMenu({ projet: { modules: [{ automatismes: [{}, {}] }] }, vue: 'automatismes' })));
    assert.ok(avec.includes('*[clock]Automatismes@#/modele/automatismes{2}'), avec.join('\n'));
    const sans = JSON.parse(JSON.stringify(S.itemsMenu({ projet: { modules: [{}] }, vue: 'accueil' })));
    assert.ok(sans.includes('[clock]Automatismes@#/modele/automatismes{0}'));
  });

  test('API du studio : l\'index et la fiche d\'un automatisme portent les automatismes (GET /api/modele retiré)', async () => {
    const dossier = copier(join(racine, 'examples/conges'), 'studio');
    const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE });
    try {
      const appeler = async (chemin) => (await fetch(`${studio.base}${chemin}`, { headers: { 'x-defar-jeton': studio.jeton } })).json();
      const index = await appeler('/api/modele/index');
      assert.equal((await appeler('/api/projet')).compteurs[0].automatismes, 2);
      assert.deepEqual(elementsDeLIndex(index).filter((e) => e.sorte === 'automatisme').map((a) => [a.fonctionnalite, a.nom, a.type]), [['saisir-demandes', 'classement', 'job'], ['valider-demandes', 'sirh', 'service']]);
      const sirh = await appeler('/api/modele/element?sorte=automatisme&module=conges&fonctionnalite=valider-demandes&nom=sirh');
      assert.match(sirh.phrase, /^Service externe « SIRH de la direction »/);
      // Le résumé du module (fiche du module) porte la phrase de chacun et les réactions aux événements.
      const module = await appeler('/api/modele/element?sorte=module&module=conges');
      assert.deepEqual(module.automatismes.map((a) => a.nom), ['classement', 'sirh']);
      assert.equal(module.reactions.length, 1);
      assert.equal((await fetch(`${studio.base}/api/modele`, { headers: { 'x-defar-jeton': studio.jeton } })).status, 404);
    } finally { await studio.fermer(); }
  });

  test('navigateur : menu « Automatismes », phrases par défaut, JSON en dépliant, sans erreur', { skip: sansNavigateur }, async () => {
    const dossier = copier(join(racine, 'examples/conges'), 'studio-navigateur');
    const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF });
    const nav = await playwright.chromium.launch();
    try {
      const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
      const problemes = [];
      page.on('pageerror', (e) => problemes.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
      // Étape 4 du chantier 14 : la colonne d'objet liste les automatismes ; le résumé du module dit la phrase de
      // chacun et les réactions aux événements ; la fiche d'un automatisme montre son JSON en dépliant.
      await page.goto(`${studio.adresse}#/modele/automatismes`);
      await page.locator('[data-automatismes-module]').waitFor();
      // Deux traitements, et les quatre réactions du module dans leur groupe.
      assert.equal(await page.locator('[data-colonne="automatismes"] a[data-ligne-objet]').count(), 6);
      assert.equal(await page.locator('[data-automatismes-module] > li').count(), 2);
      const lien = page.locator('wf-sidebar .wf-sidebar-link', { hasText: 'Automatismes' });
      assert.equal((await lien.locator('.wf-sidebar-badge').textContent()).trim(), '6');
      assert.match(await page.locator('[data-automatisme-module="conges:saisir-demandes:classement"] [data-phrase]').textContent(), /^Chaque nuit à 02:00 \(heure de Dakar\)/);
      assert.equal(await page.locator('[data-reactions] li').count(), 1);
      await page.locator('[data-colonne="automatismes"] a[data-ligne-objet]', { hasText: 'SIRH de la direction' }).click();
      await page.waitForFunction(() => location.hash === '#/modele/automatismes/conges/valider-demandes/sirh');
      await page.locator('[data-modele-automatisme="conges:valider-demandes:sirh"]').waitFor();
      // Le JSON est replié : visible seulement une fois le dépliant ouvert.
      const json = page.locator('[data-modele-automatisme="conges:valider-demandes:sirh"] .studio-technique pre');
      assert.equal(await json.isVisible(), false);
      await page.locator('[data-modele-automatisme="conges:valider-demandes:sirh"] .studio-technique summary').click();
      assert.match(await json.textContent(), /"contract": "contracts\/sirh\.openapi\.json"/);
      await page.goto(`${studio.adresse}#/modele/automatismes/conges`);
      await page.locator('[data-reactions]').waitFor();
      assert.equal(await page.locator('[data-reactions] li').count(), 1);
      assert.deepEqual(problemes, []);
    } finally {
      await nav.close();
      await studio.fermer();
    }
  });
});

// ---------------------------------------------------------------- assistant

describe('assistant : opérations des types et documentation de référence', () => {
  test('schéma de proposer : opérations du noyau puis celles des types disponibles', async () => {
    const table = await chargerTableDesTypes(CATALOGUE);
    const noms = schemaOperations(table).oneOf.map((s) => s.properties.op.const);
    for (const n of ['ajouterEvenement', 'ajouterAbonnement', 'ajouterApi', 'definirSimulation', 'migrerElements', 'job.planifier', 'job.modifierPlanification', 'service.declarerService', 'service.importerContrat', 'service.choisirOperations']) {
      assert.ok(noms.includes(n), n);
    }
    const planifier = schemaOperations(table).oneOf.find((s) => s.properties.op.const === 'job.planifier');
    assert.deepEqual(planifier.required, ['op', 'module', 'element', 'fonctionnalite', 'label', 'periodicite', 'evenement']);
    // pourquoi est exigé une fois, par le schéma englobant (docs/assistant.md, « Reprises de données »).
    assert.deepEqual(schemaOperations(table).required, ['op', 'pourquoi']);
    assert.match(planifier.description, /module du catalogue « planification »/);
  });

  test('outil proposer du serveur MCP : son schéma suit la table chargée', async () => {
    const session = ouvrirSession(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
    await session.types();
    const outil = creerOutils(session).find((o) => o.name === 'proposer');
    const noms = outil.inputSchema.properties.operations.items.oneOf.map((s) => s.properties.op.const);
    // Capacités (décision 6) : gestion-salles ne déclare pas planification, l'opération est offerte quand même.
    assert.ok(noms.includes('job.planifier'));
  });

  test('verifierEntree contrôle les paramètres d\'une opération de type', async () => {
    const table = await chargerTableDesTypes(CATALOGUE);
    assert.throws(() => verifierEntree({ demande: 'x', perimetre: [], operations: [{ op: 'job.planifier', module: 'conges', element: 'x', pourquoi: 'p' }] }, table), /paramètre manquant : « fonctionnalite »/);
    assert.throws(() => verifierEntree({ demande: 'x', perimetre: [], operations: [{ op: 'job.planifier', pourquoi: 'p' }] }), /opération inconnue/);
  });

  test('résumé du catalogue : les opérations de chaque type', () => {
    const r = resumerCatalogue(CATALOGUE);
    assert.deepEqual(r.modules.planification.operations, { 'job.planifier': 'Planifier un traitement', 'job.modifierPlanification': 'Modifier un traitement planifié' });
    assert.deepEqual(Object.keys(r.modules.integrations.operations), ['service.declarerService', 'service.modifierService', 'service.importerContrat', 'service.choisirOperations']);
  });

  test('reference_lire : l\'application d\'épreuve des primitives est lisible', () => {
    const liste = lireReference();
    assert.ok(liste.includes('examples/epreuve-primitives/app.json'));
    assert.equal(lireReference('examples/epreuve-primitives/app.json').name, JSON.parse(readFileSync(join(racine, 'examples/epreuve-primitives/app.json'), 'utf8')).name);
  });

  test('service.choisirOperations réduit le contrat d\'un service ; une opération absente est refusée', () => {
    const e = conges();
    const { espace } = appliquerOperations(e, [{ op: 'service.importerContrat', module: 'conges', element: 'sirh', contrat: CONTRAT_FOURNISSEUR, operations: ['declarerAbsence', 'listerAbsences'] }]);
    const { espace: reduit } = appliquerOperations(espace, [{ op: 'service.choisirOperations', module: 'conges', element: 'sirh', operations: ['declarerAbsence'] }]);
    const sans = (c) => { const { 'x-defar-original': o, ...reste } = c; return reste; };
    assert.equal(canonique(sans(reduit.fichiers.get('modules/conges/contracts/sirh.openapi.json'))), canonique(e.fichiers.get('modules/conges/contracts/sirh.openapi.json')));
    assert.equal(reduit.fichiers.get('modules/conges/contracts/sirh.openapi.json')['x-defar-original'].openapi, '3.0.3', 'l\'empreinte de l\'original est gardée');
    assert.equal(codeDe(e, [{ op: 'service.choisirOperations', module: 'conges', element: 'sirh', operations: ['listerAbsences'] }]), 'operation-inconnue');
  });

  test('renommer une règle met à jour le job qui la cite (references du type)', () => {
    const e = conges();
    const { espace } = appliquerOperations(e, [{ op: 'renommer', module: 'conges', genre: 'regle', ancien: 'brouillonsPerimes', nouveau: 'brouillonsAClasser' }]);
    assert.equal(espace.fichiers.get('modules/conges/features/saisir-demandes/classement.json').forEach.filter, 'brouillonsAClasser');
  });

  test('proposer() : une opération de type passe par la validation de l\'ensemble', async () => {
    const e = conges();
    const p = await proposer(e, [{ op: 'job.modifierPlanification', module: 'conges', element: 'classement', changements: { periodicite: { every: 'PT30M' } } }]);
    assert.equal(p.valide, true);
    assert.equal((await validerEspace(p.espace)).valide, true);
  });
});

// ---------------------------------------------------------------- lecteur YAML

describe('lecteur YAML restreint (src/yaml.js)', () => {
  test('correspondances, listes, scalaires, blocs et formes en ligne', () => {
    const texte = [
      '# commentaire', '---', 'nom: SIRH', 'version: "1.0"', 'actif: true', 'vide: null', 'nombre: 42', 'reel: -1.5', 'oui: yes',
      'liste:', '  - a', '  - b: 1', '    c: [x, "y z", 3]', 'ligne: { k: v, n: 2 }', 'bloc: |', '  ligne 1', '  ligne 2', 'replie: >', '  un', '  deux', "cle 'citee': 'l''apostrophe'",
    ].join('\n');
    assert.deepEqual(lireYaml(texte), {
      nom: 'SIRH', version: '1.0', actif: true, vide: null, nombre: 42, reel: -1.5, oui: 'yes',
      liste: ['a', { b: 1, c: ['x', 'y z', 3] }], ligne: { k: 'v', n: 2 }, bloc: 'ligne 1\nligne 2\n', replie: 'un deux\n', "cle 'citee'": "l'apostrophe",
    });
  });
  test('le contrat du fournisseur se lit, et un texte JSON passe par JSON', () => {
    const c = lireYaml(CONTRAT_FOURNISSEUR);
    assert.equal(c.openapi, '3.0.3');
    assert.deepEqual(Object.keys(c.paths), ['/absences', '/absences/{reference}']);
    assert.deepEqual(lireDocument('{"a": [1, 2]}'), { a: [1, 2] });
  });
  for (const [nom, texte] of Object.entries({ ancre: 'a: &x 1\nb: *x', etiquette: 'a: !!str 1', tabulation: 'a:\n\tb: 1', 'clé en double': 'a: 1\na: 2', 'plusieurs documents': 'a: 1\n---\nb: 2' })) {
    test(`refus : ${nom}`, () => assert.throws(() => lireYaml(texte), ErreurYaml));
  }
});

test('les fichiers de conges d\'avant l\'étape 7 sont ceux du commit fa5c5ac^ (copie gardée pour les tests)', () => {
  assert.ok(existsSync(join(ICI, 'conges-avant-etape-7/app.json')));
  assert.equal(JSON.parse(readFileSync(join(ICI, 'conges-avant-etape-7/modules/conges/module.json'), 'utf8')).dependsOn.length, 2);
});

// ---------------------------------------------------------------- corrections après la relecture de l'étape 8

describe('corrections après la relecture de l\'étape 8', () => {
  const M = 'conges';
  const planifierSous = (nom, x = {}) => ({
    op: 'job.planifier', module: M, fonctionnalite: 'saisir-demandes', element: nom, label: 'X',
    periodicite: { daily: '03:00' }, evenement: 'DemandePerimee', pourChaque: { entite: 'DemandeConge', filtre: 'brouillonsPerimes' }, ...x,
  });

  describe('une opération de type ne crée pas son élément sous un nom de fichier réservé', () => {
    for (const nom of ['feature', 'rules', 'scenarios', 'subscriptions', 'workflow']) {
      test(`nom-reserve : ${nom}`, () => assert.equal(codeDe(conges(), [planifierSous(nom)]), 'nom-reserve'));
    }
    test('nom-reserve : épreuve des primitives, fonctionnalité sans workflow ni abonnement', () => {
      const e = ouvrirEspace(join(racine, 'examples/epreuve-primitives'), { catalogue: CATALOGUE });
      for (const nom of ['feature', 'rules', 'subscriptions', 'scenarios']) {
        const op = { op: 'job.planifier', module: 'fournitures', element: nom, fonctionnalite: 'demander-fournitures', label: 'X', periodicite: { daily: '02:00' }, evenement: 'RappelHebdomadaire' };
        assert.equal(codeDe(e, [op]), 'nom-reserve', nom);
      }
    });
    test('element-existant : un fichier non typé déjà présent sous ce nom n\'est pas remplacé', () => {
      const e = appliquerOperations(conges(), [{ op: 'ajouter', fichier: 'modules/conges/features/saisir-demandes/notes.json', chemin: '', valeur: { texte: 'à garder' } }]).espace;
      assert.equal(codeDe(e, [planifierSous('notes')]), 'element-existant');
    });
  });

  describe('noms des opérations de type : stables, résolus par la dépendance déclarée', () => {
    let homonymes;
    before(async () => {
      // Catalogue des exemples augmenté d'un module « ordonnanceur » qui fournit lui aussi un type « job ».
      homonymes = join(temporaire, 'catalogue-homonymes');
      cpSync(CATALOGUE, homonymes, { recursive: true });
      cpSync(join(CATALOGUE, 'planification'), join(homonymes, 'ordonnanceur'), { recursive: true });
      const desc = JSON.parse(readFileSync(join(homonymes, 'ordonnanceur/module.json'), 'utf8'));
      writeFileSync(join(homonymes, 'ordonnanceur/module.json'), JSON.stringify({ ...desc, name: 'ordonnanceur', label: 'Ordonnanceur (tests)' }, null, 2));
      const cheminSchema = join(homonymes, 'ordonnanceur', desc.elementTypes.job.schema);
      const schema = JSON.parse(readFileSync(cheminSchema, 'utf8'));
      writeFileSync(cheminSchema, JSON.stringify({ ...schema, $id: schema.$id.replace('/planification/', '/ordonnanceur/') }, null, 2));
      await chargerTableDesTypes(homonymes);
    });
    test('un module du catalogue non déclaré ne renomme pas « job.modifierPlanification »', () => {
      const e = ouvrirEspace(join(racine, 'examples/conges'), { catalogue: homonymes });
      const op = { op: 'job.modifierPlanification', module: M, element: 'classement', changements: { label: 'Classer' } };
      assert.equal(codeDe(e, [op]), null);
      assert.equal(codeDe(e, [{ ...op, op: 'planification:job.modifierPlanification' }]), null);
      // Le nom qualifié par un module que conges ne déclare pas est refusé à l'application.
      assert.equal(codeDe(e, [{ ...op, op: 'ordonnanceur:job.modifierPlanification' }]), 'module-du-type-non-declare');
    });
    test('schéma de proposer : le nom court reste offert, les noms qualifiés s\'y ajoutent pour lever l\'ambiguïté', async () => {
      const noms = schemaOperations(await chargerTableDesTypes(homonymes)).oneOf.map((s) => s.properties.op.const);
      for (const n of ['job.planifier', 'job.modifierPlanification', 'planification:job.planifier', 'ordonnanceur:job.planifier']) assert.ok(noms.includes(n), n);
      assert.equal(new Set(noms).size, noms.length, 'chaque nom une seule fois');
      verifierEntree({ demande: 'x', perimetre: [], operations: [{ op: 'job.modifierPlanification', module: M, element: 'classement', changements: { label: 'X' }, pourquoi: 'p' }] }, await chargerTableDesTypes(homonymes));
    });
    test('operation-ambigue : seulement si le module visé déclare lui-même deux fournisseurs', () => {
      const e = ouvrirEspace(join(racine, 'examples/conges'), { catalogue: homonymes });
      const declarer = { op: 'ajouterDependance', module: M, dependance: 'ordonnanceur', version: '^1.0', utilise: ['elementTypes.job'] };
      const op = { op: 'job.modifierPlanification', module: M, element: 'classement', changements: { label: 'Classer' } };
      assert.equal(codeDe(e, [declarer, op]), 'operation-ambigue');
      assert.equal(codeDe(e, [declarer, { ...op, op: 'planification:job.modifierPlanification' }]), null);
    });
  });

  test('renommer l\'attribut rangé par une API appelée sur un événement : le validateur le signale', async () => {
    const p = await proposer(conges(), [{ op: 'renommer', genre: 'membre', module: M, entite: 'DemandeConge', ancien: 'referenceSirh', nouveau: 'refSirh' }]);
    assert.equal(p.valide, false);
    const a = p.introduites.find((x) => x.code === 'champ-hors-charge');
    assert.ok(a, JSON.stringify(p.introduites));
    assert.equal(a.fichier, 'modules/conges/features/valider-demandes/subscriptions.json');
    assert.match(a.message, /écrit « refSirh », qui n'est pas un champ de la charge utile de « AbsenceDeclaree »/);
  });

  test('détails en phrase d\'une ligne : calculés sur l\'état final de la proposition (9.2)', async () => {
    const dossier = congesAvantEtape7('phrases-finales');
    for (const script of [SCRIPT_9_1, SCRIPT_9_2]) {
      await moteurSimule({ script }).lancer({ demande: 'cadrage', dossier, catalogue: CATALOGUE });
      const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'analyste' });
      const [resume] = session.propositions();
      if (script === SCRIPT_9_2) {
        const p = session.proposition(resume.id);
        const ligne = p.lignes.find((l) => l.operation.op === 'ajouterAbonnement' && l.operation.abonnement === 'declarer-absence-sirh');
        assert.deepEqual(ligne.changements[0].details, ['Quand « Demande validée » survient : déclarer l\'absence au SIRH ; si l\'appel réussit : ranger la référence du SIRH sur la demande ; si « SIRH de la direction » refuse ou reste indisponible environ cinq heures : prévenir la DRH d\'une déclaration échouée.']);
      }
      await session.accepter(resume.id);
    }
  });

  describe('refus des nouvelles opérations du noyau : toujours un code', () => {
    const cas = {
      'ajouterAbonnement position-invalide': [{ op: 'ajouterAbonnement', module: M, fonctionnalite: 'saisir-demandes', abonnement: 'x-y', evenement: 'DemandePerimee', reaction: { transition: 'classer' }, position: 99 }, 'position-invalide'],
      'ajouterApi position-invalide': [{ op: 'ajouterApi', module: M, fonctionnalite: 'valider-demandes', api: { id: 'zz', operation: 'update', entity: 'DemandeConge', fields: ['statut'] }, position: -1 }, 'position-invalide'],
      'ajouterApi api-invalide': [{ op: 'ajouterApi', module: M, fonctionnalite: 'valider-demandes', api: 'pas un objet' }, 'api-invalide'],
      'definirSimulation simulation-invalide (__proto__)': [{ op: 'definirSimulation', module: M, service: 'sirh', operation: '__proto__', reponse: { status: 500 } }, 'simulation-invalide'],
      'definirSimulation simulation-invalide (constructor)': [{ op: 'definirSimulation', module: M, service: 'sirh', operation: 'constructor', reponse: { status: 500 } }, 'simulation-invalide'],
    };
    for (const [nom, [op, code]] of Object.entries(cas)) test(nom, () => assert.equal(codeDe(conges(), [op]), code));
  });

  describe('fichiers annexes : jamais ceux d\'un autre élément', () => {
    const preparer = () => appliquerOperations(ouvrirEspace(join(racine, 'examples/conges'), { catalogue: CATALOGUE_FAUTIF }), [
      { op: 'ajouterDependance', module: M, dependance: 'fautif', version: '^1.0', utilise: ['elementTypes.essai'] },
      { op: 'essai.creer', module: M, fonctionnalite: 'saisir-demandes', element: 'premier', valeur: 1 },
      { op: 'essai.creer', module: M, fonctionnalite: 'saisir-demandes', element: 'second', valeur: 2 },
      { op: 'essai.annexer', module: M, element: 'premier', chemin: 'annexes/commun.json' },
    ]).espace;
    test('le contrat du service d\'un autre élément, cité dans un label', () => {
      assert.equal(codeDe(preparer(), [{ op: 'essai.annoncer', module: M, element: 'second', chemin: 'contracts/sirh.openapi.json' }]), 'fichier-d-un-autre-element');
    });
    test('l\'annexe d\'un autre élément du même type', () => {
      assert.equal(codeDe(preparer(), [{ op: 'essai.annexer', module: M, element: 'second', chemin: 'annexes/commun.json' }]), 'fichier-d-un-autre-element');
    });
    test('un fichier existant que la version précédente de l\'élément ne citait pas', () => {
      const e = appliquerOperations(preparer(), [{ op: 'ajouter', fichier: 'modules/conges/annexes/orphelin.json', chemin: '', valeur: { a: 1 } }]).espace;
      assert.equal(codeDe(e, [{ op: 'essai.annexer', module: M, element: 'second', chemin: 'annexes/orphelin.json' }]), 'fichier-d-un-autre-element');
    });
    test('service.declarerService ne remplace pas le contrat d\'un autre service', () => {
      const e = ouvrirEspace(join(racine, 'examples/epreuve-primitives'), { catalogue: CATALOGUE });
      const contrat = e.fichiers.get('modules/fournitures/features/commander-fournitures/fournisseur.json').contract;
      const deplace = appliquerOperations(e, [{ op: 'remplacer', fichier: 'modules/fournitures/features/commander-fournitures/fournisseur.json', chemin: '/contract', valeur: 'contracts/stock.openapi.json' },
        { op: 'ajouter', fichier: 'modules/fournitures/contracts/stock.openapi.json', chemin: '', valeur: e.fichiers.get(`modules/fournitures/${contrat}`) }]).espace;
      const op = { op: 'service.declarerService', module: 'fournitures', fonctionnalite: 'commander-fournitures', element: 'stock', label: 'Stock', contrat: CONTRAT_FOURNISSEUR, operations: ['declarerAbsence'] };
      assert.equal(codeDe(deplace, [op]), 'fichier-d-un-autre-element');
    });
    test('l\'élément qui cite déjà son annexe peut la réécrire', () => {
      assert.equal(codeDe(preparer(), [{ op: 'essai.annexer', module: M, element: 'premier', chemin: 'annexes/commun.json' }]), null);
    });
  });

  test('table des types : paramètres mal déclarés écartés au chargement, avec une anomalie', async () => {
    const table = await chargerTableDesTypes(CATALOGUE_FAUTIF);
    const noms = [...table.operations.values()].map((o) => o.nom);
    assert.ok(!noms.includes('essai.schemaFaux') && !noms.includes('essai.redefinir'), noms.join(', '));
    assert.ok(table.anomalies.some((a) => a.module === 'fautif' && /schemaFaux/.test(a.message) && /paramètres invalides/.test(a.message)), JSON.stringify(table.anomalies));
    assert.ok(table.anomalies.some((a) => a.module === 'fautif' && /redefinir/.test(a.message) && /« module »/.test(a.message)), JSON.stringify(table.anomalies));
    // Le schéma de proposer reste compilable (il part tel quel vers l'API et le serveur MCP).
    const Ajv = createRequire(import.meta.url)('ajv/dist/2020.js');
    assert.doesNotThrow(() => new (Ajv.default ?? Ajv)({ strict: false }).compile(schemaOperations(table)));
  });

  test('acceptation : le contenu écrit est celui qui a été relu (opération non pure refusée)', async () => {
    const dossier = copier(join(racine, 'examples/conges'), 'non-pure');
    const s = ouvrirSession(dossier, { catalogue: CATALOGUE_FAUTIF, enregistrer: true });
    const operations = [
      { op: 'ajouterDependance', module: M, dependance: 'fautif', version: '^1.0', utilise: ['elementTypes.essai'], pourquoi: 'p' },
      { op: 'essai.creer', module: M, fonctionnalite: 'saisir-demandes', element: 'horloge', valeur: 1, pourquoi: 'p' },
      { op: 'essai.horodater', module: M, element: 'horloge', pourquoi: 'p' },
    ];
    await assert.rejects(s.proposer({ demande: 'x', perimetre: [{ module: M }, { application: true }], operations }), (e) => e.code === 'operation-non-deterministe');
    // Une proposition enregistrée avant ce contrôle (ou rejouée autrement) est refusée à l'acceptation.
    const pure = operations.slice(0, 2);
    const { id } = await s.proposer({ demande: 'x', perimetre: [{ module: M }, { application: true }], operations: pure });
    const chemin = join(dossier, '.defar/propositions', `${id}.json`);
    const enregistree = JSON.parse(readFileSync(chemin, 'utf8'));
    writeFileSync(chemin, JSON.stringify({ ...enregistree, operations }, null, 2));
    await assert.rejects(s.accepter(id), (e) => e.code === 'operation-non-deterministe');
    assert.ok(!existsSync(join(dossier, 'modules/conges/features/saisir-demandes/horloge.json')), 'rien n\'est écrit');
  });

  test('table des types relue quand le catalogue change (migration sans redémarrer)', async () => {
    const catalogue = join(temporaire, 'catalogue-qui-change');
    cpSync(CATALOGUE, catalogue, { recursive: true });
    const dossier = copier(join(racine, 'examples/conges'), 'catalogue-qui-change-projet');
    const s = ouvrirSession(dossier, { catalogue, enregistrer: true });
    await s.types();
    // Pendant que la session tourne : planification 2.0.0 (type job en version 2), dépendance passée à ^2.0.
    cpSync(join(ICI, 'catalogue-v2'), catalogue, { recursive: true });
    for (const f of ['app.json', 'modules/conges/module.json']) {
      const chemin = join(dossier, f);
      writeFileSync(chemin, readFileSync(chemin, 'utf8').replace(/("(?:name|module)": "planification",\s*"version": ")\^1\.0/, '$1^2.0'));
    }
    const codes = (await s.valider()).anomalies.map((a) => a.code);
    assert.ok(codes.includes('type-element-perime'), codes.join(', '));
    const { id, valide } = await s.proposer({ demande: 'migrer', perimetre: [{ module: M }], operations: [{ op: 'migrerElements', module: M, type: 'job', pourquoi: 'p' }] });
    assert.equal(valide, true);
    await s.accepter(id);
    const migre = JSON.parse(readFileSync(join(dossier, 'modules/conges/features/saisir-demandes/classement.json'), 'utf8'));
    assert.match(migre.$schema, /\/v2\.json$/);
    assert.deepEqual(migre.schedule, { daily: { at: '02:00' } });
  });
});

describe('import d\'un contrat : temps borné (relecture de l\'étape 8)', () => {
  const declarer = (texte) => ({ op: 'service.declarerService', module: 'fournitures', element: 'essai', fonctionnalite: 'commander-fournitures', label: 'E', contrat: texte, operations: ['faire'] });
  const epreuve = () => ouvrirEspace(join(racine, 'examples/epreuve-primitives'), { catalogue: CATALOGUE });
  const mesurer = (texte) => {
    const t0 = Date.now();
    const code = codeDe(epreuve(), [declarer(texte)]);
    return { code, ms: Date.now() - t0 };
  };
  test('corps en graphe de références sur 30 niveaux : refusé ou réduit en moins d\'une seconde', () => {
    const schemas = {};
    for (let i = 0; i < 30; i += 1) schemas[`S${i}`] = { type: 'object', properties: { a: { $ref: `#/components/schemas/S${i + 1}` }, b: { $ref: `#/components/schemas/S${i + 1}` } } };
    schemas.S30 = { type: 'object', properties: { z: { type: 'string' } } };
    const texte = JSON.stringify({ openapi: '3.0.3', info: { title: 't', version: '1' }, paths: { '/x': { post: { operationId: 'faire', requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/S0' } } } }, responses: { 200: { description: 'ok' } } } } }, components: { schemas } });
    const { ms } = mesurer(texte);
    assert.ok(ms < 1000, `${ms} ms`);
  });
  test('composant inutilisé en allOf de références sur 30 niveaux : en moins d\'une seconde', () => {
    const schemas = {};
    for (let i = 0; i < 30; i += 1) schemas[`S${i}`] = { type: 'object', properties: { p: { allOf: [{ $ref: `#/components/schemas/S${i + 1}` }, { $ref: `#/components/schemas/S${i + 1}` }, { format: 'x' }] } } };
    schemas.S30 = { type: 'object', properties: { z: { type: 'string' } } };
    const texte = JSON.stringify({ openapi: '3.0.3', info: { title: 't', version: '1' }, paths: { '/x': { post: { operationId: 'faire', responses: { 200: { description: 'ok' } } } } }, components: { schemas } });
    const { ms } = mesurer(texte);
    assert.ok(ms < 1000, `${ms} ms`);
  });
  test('contrat trop long : refusé sans être lu', () => {
    const texte = JSON.stringify({ openapi: '3.0.3', info: { title: 't', version: '1', description: 'x'.repeat(2_100_000) }, paths: { '/x': { post: { operationId: 'faire', responses: { 200: { description: 'ok' } } } } } });
    assert.equal(mesurer(texte).code, 'contrat-illisible');
  });
  test('une propriété « __proto__ » du contrat est gardée comme une propriété', () => {
    const texte = '{"openapi":"3.0.3","info":{"title":"t","version":"1"},"paths":{"/x":{"post":{"operationId":"faire","requestBody":{"content":{"application/json":{"schema":{"type":"object","properties":{"__proto__":{"type":"string"},"nom":{"type":"string"}}}}}},"responses":{"200":{"description":"ok"}}}}}}';
    const { espace } = appliquerOperations(epreuve(), [declarer(texte)]);
    const reduit = espace.fichiers.get('modules/fournitures/contracts/essai.openapi.json');
    const proprietes = reduit.paths['/x'].post.requestBody.content['application/json'].schema.properties;
    assert.deepEqual(Object.keys(proprietes), ['__proto__', 'nom']);
    assert.equal(Object.getPrototypeOf(proprietes), Object.prototype);
  });
});

describe('lecteur YAML : jamais une lecture approximative (relecture de l\'étape 8)', () => {
  test('« a: b: c » est refusé', () => assert.throws(() => lireYaml('a: b: c'), ErreurYaml));
  test('« - a: b: c » est refusé', () => assert.throws(() => lireYaml('- a: b: c'), ErreurYaml));
  test('une clé « __proto__ » est une clé comme une autre', () => {
    const v = lireYaml('__proto__:\n  swagger: "2.0"\nopenapi: 3.0.3');
    assert.deepEqual(Object.keys(v), ['__proto__', 'openapi']);
    assert.equal(v.swagger, undefined);
    assert.equal(Object.getPrototypeOf(v), Object.prototype);
    const w = lireYaml('x: 1\n__proto__: 2');
    assert.deepEqual(Object.keys(w), ['x', '__proto__']);
    assert.deepEqual(Object.keys(lireYaml('{ __proto__: 1, y: 2 }')), ['__proto__', 'y']);
  });
  test('entiers octaux et hexadécimaux du schéma core ; .inf et .nan refusés (pas de JSON)', () => {
    assert.deepEqual(lireYaml('a: 0x1F\nc: 0o17\nd: -0x10'), { a: 31, c: 15, d: '-0x10' });
    for (const t of ['b: .inf', 'b: -.Inf', 'b: .NaN']) assert.throws(() => lireYaml(t), ErreurYaml, t);
  });
});
