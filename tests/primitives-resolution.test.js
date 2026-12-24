// Résolution des primitives d'exécution (docs/conception-primitives.md, sections 5, 7.2, 8.4 et 8.7) :
// format minimal (defar-modele/1 inchangé sans primitive nouvelle, sinon defar-modele/2 et capabilities),
// minuteurs (fingerprint, origin), services (config, origin), réactions callService et transition,
// éléments non traduits (provider, version), jeu d'essai. Projet de test : tests/projets/primitives.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { resoudreProjet, ErreurResolution, FORMAT_MODELE, FORMAT_MODELE_2 } from '../src/resolution.js';
import { sansSuivi } from './projets/sans-suivi.js';
import { ajvPartage, valider } from '../src/schemas.js';
import { empreinte, nomDeConfig, capacitesRequises, canonique } from '../src/primitives.js';
import { formaterAnomalies } from '../src/anomalies.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const PROJET = join(racine, 'tests/projets/primitives');
const CATALOGUE = join(racine, 'examples/catalogue');
const RESOLUES = 'https://fabrique.local/schemas/primitives/v1.json#/$defs/resolved';

const base = await chargerProjet(PROJET, { catalogue: CATALOGUE });
const feat = (p) => p.modules.get('dossiers').features.get('suivre-dossiers');
const resoudre = (mutation = () => {}) => {
  const projet = structuredClone(base);
  mutation(projet);
  return resoudreProjet(projet);
};
const { modele, essai } = resoudre();

describe('format defar-modele/2', () => {
  test('capacités requises, triées, juste après format', () => {
    assert.equal(modele.format, FORMAT_MODELE_2);
    assert.deepEqual(modele.capabilities, ['services/1', 'systemTransitions/1', 'timers/1']);
    const cles = Object.keys(modele);
    assert.deepEqual(cles.slice(0, 3), ['format', 'capabilities', 'app']);
    assert.deepEqual(cles.slice(cles.indexOf('subscriptions'), cles.indexOf('subscriptions') + 3), ['subscriptions', 'timers', 'services']);
  });

  test('rubriques des primitives conformes au schéma des primitives résolues', () => {
    const { capabilities, timers, services, subscriptions } = modele;
    const { valide, erreurs } = valider(ajvPartage(), RESOLUES, { capabilities, timers, services, subscriptions });
    assert.ok(valide, JSON.stringify(erreurs, null, 2));
  });

  test('minuteurs : périodicité résolue, empreinte de schedule, emit et forEach, origine', () => {
    const [classement, rappel] = modele.timers;
    assert.deepEqual(classement.schedule, { frequency: 'daily', at: '02:00' });
    assert.deepEqual(rappel.schedule, { frequency: 'weekly', day: 1, at: '08:00' });
    assert.equal(classement.fingerprint, empreinte({ schedule: classement.schedule, emit: 'dossiers:DossierPerime', forEach: { entity: 'dossiers:Dossier', filter: 'dossiers:dossiersPerimes' }, timezone: 'Africa/Dakar' }));
    assert.equal(rappel.fingerprint, empreinte({ schedule: rappel.schedule, emit: 'dossiers:RappelHebdomadaire', timezone: 'Africa/Dakar' }));
    assert.deepEqual(classement.origin, { type: 'planification:job', version: 1, element: 'dossiers:suivre-dossiers/classement' });
    // L'empreinte suit la périodicité, pas le libellé.
    const autre = resoudre((p) => { feat(p).elements.get('classement.json').document.label = 'Autre libellé'; }).modele.timers[0];
    assert.equal(autre.fingerprint, classement.fingerprint);
    const decale = resoudre((p) => { feat(p).elements.get('classement.json').document.schedule = { daily: '03:00' }; }).modele.timers[0];
    assert.notEqual(decale.fingerprint, classement.fingerprint);
  });

  test("empreinte : le fuseau de l'application y entre pour une heure locale (daily, weekly, monthly), pas pour un intervalle", () => {
    // Sans le fuseau, un daily 02:00 passé de Paris à Dakar garderait son empreinte et s'exécuterait deux
    // fois la même nuit (conception 7.4, règle 3).
    const fuseau = (tz) => (p) => { p.app.locale = { ...p.app.locale, timezone: tz }; };
    const [classement, rappel] = modele.timers;
    const [classementParis, rappelParis] = resoudre(fuseau('Europe/Paris')).modele.timers;
    assert.notEqual(classementParis.fingerprint, classement.fingerprint);
    assert.notEqual(rappelParis.fingerprint, rappel.fingerprint);
    const mensuel = (p) => { feat(p).elements.get('classement.json').document.schedule = { monthly: { day: 'last', at: '02:00' } }; };
    assert.notEqual(
      resoudre((p) => { mensuel(p); fuseau('Europe/Paris')(p); }).modele.timers[0].fingerprint,
      resoudre(mensuel).modele.timers[0].fingerprint,
    );
    // interval : multiples de l'intervalle depuis 1970 à 00:00 UTC, indépendants du fuseau.
    const intervalle = (p) => { feat(p).elements.get('classement.json').document.schedule = { every: 'PT15M' }; };
    const dakar = resoudre(intervalle).modele.timers[0];
    const paris = resoudre((p) => { intervalle(p); fuseau('Europe/Paris')(p); }).modele.timers[0];
    assert.equal(paris.fingerprint, dakar.fingerprint);
    assert.equal(dakar.fingerprint, empreinte({ schedule: dakar.schedule, emit: 'dossiers:DossierPerime', forEach: { entity: 'dossiers:Dossier', filter: 'dossiers:dossiersPerimes' } }));
  });

  test('services : préfixe des variables, contrat normalisé, origine avec l\'empreinte du contrat', () => {
    const service = modele.services['dossiers:registre'];
    assert.equal(service.config, 'DEFAR_SERVICE__DOSSIERS__REGISTRE');
    assert.deepEqual(service.auth, { kind: 'none' });
    assert.equal(service.operations.enregistrerDossier.response.status, 201);
    assert.equal(service.operations.enregistrerDossier.body.properties.echeance.format, 'date', '$ref résolu');
    const texte = readFileSync(join(PROJET, 'modules/dossiers/contracts/registre.openapi.json'), 'utf8');
    assert.deepEqual(service.origin, { type: 'integrations:service', version: 1, element: 'dossiers:suivre-dossiers/registre', contract: empreinte(canonique(JSON.parse(texte))) });
  });

  test('réactions callService et transition qualifiées ; transition réservée au système', () => {
    const reaction = (id) => modele.subscriptions.find((a) => a.id === `dossiers:${id}`).reaction;
    assert.deepEqual(reaction('classer-perime'), { transition: 'classer' });
    assert.deepEqual(reaction('enregistrer-au-registre'), {
      callService: {
        service: 'dossiers:registre', operation: 'enregistrerDossier',
        with: { reference: { var: 'reference' }, echeance: { var: 'echeance' }, statut: { var: 'statut' } },
        onSuccess: { emit: 'dossiers:DossierEnregistre', payload: { referenceExterne: '/numero' } },
        onFailure: { emit: 'dossiers:EnregistrementEchoue' },
      },
    });
    const [transmettre, classer] = modele.workflows[0].transitions;
    assert.equal(classer.system, true);
    assert.equal(Object.hasOwn(transmettre, 'system'), false);
  });

  test('événement sans entité : entity null, charge utile vide', () => {
    const rappel = modele.events['dossiers:RappelHebdomadaire'];
    assert.equal(rappel.entity, null);
    assert.deepEqual(rappel.payload, {});
  });

  test('jeu d\'essai : simulations recopiées, services d\'un scénario qualifiés', () => {
    assert.deepEqual(essai.services, { 'dossiers:registre': { enregistrerDossier: { status: 201, body: { numero: 'REG-2027-0001' } } } });
    const avecScenario = resoudre((p) => {
      feat(p).scenarios = { fichier: 'x', document: { scenarios: [{ id: 'reprise', label: 'Reprise', services: { registre: { enregistrerDossier: [{ status: 503 }, { timeout: true }] } }, steps: [{ wait: 'PT1M', expect: { called: [{ service: 'registre', outcome: 'retrying' }, { operation: 'enregistrerDossier' }] } }] }] } };
    }).essai.scenarios[0];
    assert.deepEqual(Object.keys(avecScenario.services), ['dossiers:registre']);
    assert.deepEqual(avecScenario.steps[0].expect.called, [{ service: 'dossiers:registre', outcome: 'retrying' }, { operation: 'enregistrerDossier' }]);
  });
});

describe('format minimal', () => {
  const sans = (...fichiers) => (p) => {
    for (const f of fichiers) feat(p).elements.delete(f);
  };

  test('sans primitive nouvelle : defar-modele/1, sans capabilities, timers ni services', () => {
    const { modele: m } = resoudre((p) => {
      sans('classement.json', 'rappel.json', 'registre.json')(p);
      feat(p).subscriptions = null;
      delete feat(p).elements.get('workflow.json').document.transitions[1].system;
      feat(p).elements.get('workflow.json').document.transitions[1].roles = ['gestionnaire'];
    });
    assert.equal(m.format, FORMAT_MODELE);
    for (const cle of ['capabilities', 'timers', 'services']) assert.equal(Object.hasOwn(m, cle), false, cle);
  });

  test('un seul minuteur : timers/1 seulement', () => {
    const { modele: m } = resoudre((p) => {
      sans('classement.json', 'registre.json')(p);
      feat(p).subscriptions.document.subscriptions = feat(p).subscriptions.document.subscriptions.filter((a) => a.id === 'rappeler');
      delete feat(p).elements.get('workflow.json').document.transitions[1].system;
    });
    assert.deepEqual(m.capabilities, ['timers/1']);
    assert.deepEqual(m.services, {});
  });

  test('type sans traducteur : élément recopié avec provider et version, capacité d\'extension de socle', () => {
    const { modele: m } = resoudre((p) => { p.modules.get('integrations').types.service.traducteur = null; });
    assert.deepEqual(m.elements, [{
      module: 'dossiers', feature: 'dossiers:suivre-dossiers', file: 'registre.json', type: 'service', provider: 'integrations', version: 1,
      document: feat(base).elements.get('registre.json').document,
    }]);
    assert.deepEqual(m.capabilities, ['element:integrations:service/1', 'services/1', 'systemTransitions/1', 'timers/1']);
    assert.deepEqual(m.services, {});
  });

  test('capacités calculées sur le modèle résolu', () => {
    assert.deepEqual(capacitesRequises({ subscriptions: [{ reaction: { callService: {} } }] }), ['services/1']);
    assert.deepEqual(capacitesRequises({ subscriptions: [{ reaction: { transition: 'x' } }], timers: [] }), ['systemTransitions/1']);
    assert.deepEqual(capacitesRequises({ workflows: [{ transitions: [{ id: 'a' }] }] }), []);
  });

  test('traducteur en défaut à la résolution : ErreurResolution', () => {
    assert.throws(() => resoudre((p) => { p.modules.get('dossiers').annexes = {}; }), ErreurResolution);
  });
});

describe('nom des variables de configuration (section 8.4)', () => {
  test('préfixe en majuscules, tirets remplacés par des soulignés', () => {
    assert.equal(nomDeConfig('conges', 'sirh'), 'DEFAR_SERVICE__CONGES__SIRH');
    assert.equal(nomDeConfig('rh-socle', 'paie-mensuelle'), 'DEFAR_SERVICE__RH_SOCLE__PAIE_MENSUELLE');
  });

  test('les deux collisions de la forme à un seul souligné n\'existent pas', () => {
    // Module rh + service socle-paie contre module rh-socle + service paie.
    assert.notEqual(nomDeConfig('rh', 'socle-paie'), nomDeConfig('rh-socle', 'paie'));
    // Service sirh, clé JETON_URL contre service sirh-jeton, clé URL.
    assert.notEqual(`${nomDeConfig('conges', 'sirh')}__JETON_URL`, `${nomDeConfig('conges', 'sirh-jeton')}__URL`);
    // Le découpage sur « __ » rend module, service et clé.
    assert.deepEqual(`${nomDeConfig('rh-socle', 'paie')}__JETON_URL`.split('__'), ['DEFAR_SERVICE', 'RH_SOCLE', 'PAIE', 'JETON_URL']);
  });
});

describe('applications de référence', () => {
  // Depuis que rh-socle suit ses objets (1.7.0), gestion-salles requiert changes/1 et rien d'autre ; sans ce suivi, il
  // reste le témoin de /1.
  for (const app of ['gestion-salles']) {
    test(`${app} : defar-modele/2 pour le seul journal des modifications, identique octet pour octet au modèle livré à spring-react`, async () => {
      const projet = await chargerProjet(join(racine, 'examples', app), { catalogue: CATALOGUE });
      const { anomalies } = verifierProjet(projet);
      assert.deepEqual(anomalies, [], formaterAnomalies(anomalies));
      const resolu = resoudreProjet(projet).modele;
      assert.deepEqual([resolu.format, resolu.capabilities], ['defar-modele/2', ['changes/1']]);
      const temoin = resoudreProjet(sansSuivi(projet)).modele;
      assert.equal(temoin.format, FORMAT_MODELE);
      for (const cle of ['capabilities', 'timers', 'services']) assert.equal(Object.hasOwn(temoin, cle), false, cle);
      // Le modèle embarqué par l'application spring-react est la résolution d'avant les primitives (écrit par
      // la fabrication) : la résolution ne l'a pas changé. À régénérer si l'exemple change.
      const livre = readFileSync(join(racine, 'cibles/spring-react/applications', app, 'src/main/resources/defar/modele.json'), 'utf8');
      assert.equal(`${JSON.stringify(resolu, null, 2)}\n`, livre);
    });
  }
  test('suivi-achats : defar-modele/2 pour ses délais par étape et leur export, identique octet pour octet au modèle livré à spring-react', async () => {
    const resolu = resoudreProjet(await chargerProjet(join(racine, 'examples', 'suivi-achats'), { catalogue: CATALOGUE })).modele;
    assert.equal(resolu.format, 'defar-modele/2');
    assert.deepEqual([resolu.capabilities, resolu.timers, resolu.services], [['changes/1', 'exports/1', 'stepDurations/1'], [], {}]);
    for (const dossier of ['cibles/spring-react/applications/suivi-achats/src/main/resources/defar', 'cibles/spring-react/socle/src/test/resources/defar/suivi-achats']) {
      assert.equal(`${JSON.stringify(resolu, null, 2)}\n`, readFileSync(join(racine, dossier, 'modele.json'), 'utf8'), dossier);
    }
  });
  // Étape 7 : conges reçoit le classement nocturne et la déclaration au SIRH (section 9) et passe en
  // defar-modele/2 ; le modèle livré à spring-react a été régénéré (outils/modeles-de-test.sh). Étape 4 des
  // paramètres applicatifs : le seuil de la DRH devient un paramètre, d'où settings/1 et la rubrique settings.
  test('conges : defar-modele/2 et ses six capacités, identique octet pour octet au modèle livré à spring-react', async () => {
    const projet = await chargerProjet(join(racine, 'examples', 'conges'), { catalogue: CATALOGUE });
    const { anomalies } = verifierProjet(projet);
    assert.deepEqual(anomalies, [], formaterAnomalies(anomalies));
    const resolu = resoudreProjet(projet).modele;
    assert.equal(resolu.format, 'defar-modele/2');
    assert.deepEqual(resolu.capabilities, ['changes/1', 'exports/1', 'services/1', 'settings/1', 'systemTransitions/1', 'timers/1']);
    assert.deepEqual(resolu.timers.map((t) => t.id), ['conges:saisir-demandes/classement']);
    assert.deepEqual(Object.keys(resolu.services), ['conges:sirh']);
    assert.deepEqual(Object.keys(resolu.settings), ['conges:seuilValidationDrh']);
    for (const dossier of ['cibles/spring-react/applications/conges/src/main/resources/defar', 'cibles/spring-react/socle/src/test/resources/defar/conges']) {
      assert.equal(`${JSON.stringify(resolu, null, 2)}\n`, readFileSync(join(racine, dossier, 'modele.json'), 'utf8'), dossier);
    }
  });
});
