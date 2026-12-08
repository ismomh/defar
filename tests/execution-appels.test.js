// Appels sortants du moteur de référence (docs/execution.md, « Appels sortants » ; docs/conception-
// primitives.md, sections 8.2 à 8.6 et 11). Deux parties : les vecteurs de conformité
// tests/vecteurs/services.json (sous-ensemble de JSON Schema, motifs, contrats, issues, délais, requête
// sortante, simulateur, conversion de la réponse, noms des variables), que toute cible doit passer, puis le
// moteur sur le projet de test tests/projets/primitives.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  encoder, joindre, construireRequete, simuler, categorie, issue, delaiApres, pointeur, convertir, chargeDeSucces,
} from '../src/execution/appels.js';
import { conformeAuSchema, motifAdmis, nomDeConfig } from '../src/primitives.js';
import { analyserContrat, motifAdmis as motifAdmisDuModule } from '../examples/catalogue/integrations/lib/contrat.js';

const V = JSON.parse(readFileSync(new URL('./vecteurs/services.json', import.meta.url), 'utf8'));
const SECTIONS = Object.keys(V).filter((k) => k !== 'operations');

/** Contrats engendrés (README des vecteurs, « services.json ») : chaîne imbriquée, arbre de références. */
function contratEngendre({ chaine, arbre }) {
  const contrat = { openapi: '3.1.0', info: { title: 't', version: '1' }, paths: {} };
  let schema;
  if (chaine !== undefined) {
    schema = { type: 'string' };
    for (let i = 0; i < chaine; i += 1) schema = { type: 'object', properties: { n: schema } };
  } else {
    const schemas = { N0: { type: 'string' } };
    for (let k = 1; k <= arbre; k += 1) schemas[`N${k}`] = { type: 'object', properties: { a: { $ref: `#/components/schemas/N${k - 1}` }, b: { $ref: `#/components/schemas/N${k - 1}` } } };
    contrat.components = { schemas };
    schema = { $ref: `#/components/schemas/N${arbre}` };
  }
  contrat.paths['/depots'] = { post: { operationId: 'deposer', requestBody: { content: { 'application/json': { schema } } }, responses: { 200: { description: 'ok' } } } };
  return contrat;
}

describe('vecteurs des services (tests/vecteurs/services.json)', () => {
  for (const v of V.valeurs) test(v.nom, () => assert.equal(conformeAuSchema(v.valeur, v.schema).length === 0, v.conforme));
  for (const v of V.motifs) {
    test(v.nom, () => {
      assert.equal(motifAdmis(v.motif), v.admis, 'noyau (src/primitives.js)');
      assert.equal(motifAdmisDuModule(v.motif), v.admis, 'module integrations (lib/contrat.js)');
    });
  }
  for (const v of V.contrats) {
    test(v.nom, () => {
      const r = analyserContrat(JSON.stringify(v.contrat ?? contratEngendre(v.genere)));
      assert.deepEqual(r.problemes.map((p) => p.code), v.attendu.codes);
      if (v.attendu.contient) assert.ok(r.problemes.some((p) => p.message.includes(v.attendu.contient)), r.problemes.map((p) => p.message).join(' | '));
      assert.deepEqual(Object.keys(r.operations), v.attendu.operations);
      if ('auth' in v.attendu) assert.deepEqual(r.auth, v.attendu.auth);
    });
  }
  for (const v of V.issues) {
    test(v.nom, () => {
      const c = categorie(v.resultat, v.options);
      assert.equal(c, v.categorie);
      if (v.issue) assert.equal(issue(c, v.tentative, v.retries), v.issue);
    });
  }
  for (const v of V.delais) test(v.nom, () => assert.equal(delaiApres(v.tentative), v.ms));
  for (const v of V.encodages) {
    test(v.nom, () => {
      if (v.erreur) assert.throws(() => encoder(v.texte));
      else assert.equal(encoder(v.texte), v.attendu);
    });
  }
  for (const v of V.jonctions) test(v.nom, () => assert.equal(joindre(v.base, v.chemin), v.attendu));
  for (const v of V.requetes) {
    test(v.nom, () => {
      const r = construireRequete(V.operations[v.operation], v.valeurs, v.fuseau ?? 'UTC');
      if (v.refus) assert.ok(r.problemes?.length, `refus attendu, requête ${JSON.stringify(r.requete)}`);
      else assert.deepEqual(r, { requete: v.attendu });
    });
  }
  for (const v of V.simulations) test(v.nom, () => assert.deepEqual(simuler(v.simulation, v.tentative, V.operations[v.operation], v.requete), v.attendu));
  for (const v of V.pointeurs) {
    test(v.nom, () => {
      if (v.absent) assert.equal(pointeur(v.document, v.chemin), undefined);
      else assert.deepEqual(pointeur(v.document, v.chemin), v.attendu);
    });
  }
  for (const v of V.conversions) test(v.nom, () => assert.deepEqual(convertir(v.valeur, v.type), v.attendu));
  for (const v of V.charges) test(v.nom, () => assert.deepEqual(chargeDeSucces(v.corps, v.champs, v.correspondance), v.attendu));
  for (const v of V.configuration) test(v.nom, () => assert.equal(nomDeConfig(v.module, v.service) + (v.cle ? `__${v.cle}` : ''), v.attendu));
});

describe('simulateur : taille du corps de réponse', () => {
  test("le corps n'est borné (tropGros) que pour une réponse 2xx", () => {
    const gros = 'x'.repeat(1_100_000);
    assert.deepEqual(simuler({ status: 200, body: gros }, 1, V.operations.lireDossier, { body: null }), { status: 200, body: gros, tropGros: true });
    assert.deepEqual(simuler({ status: 503, body: gros }, 1, V.operations.lireDossier, { body: null }), { status: 503, body: gros });
    assert.equal(categorie(simuler({ status: 503, body: gros }, 1, V.operations.lireDossier, { body: null })), 'transitoire');
  });
});

describe('tenue des vecteurs des services', () => {
  test('les noms sont uniques', () => {
    const noms = SECTIONS.flatMap((s) => V[s]).map((v) => v.nom);
    assert.deepEqual(noms.filter((n, i) => noms.indexOf(n) !== i), []);
  });
  test('les deux collisions à un seul « _ » donnent des noms distincts', () => {
    const noms = V.configuration.map((v) => v.attendu);
    assert.equal(new Set(noms).size, noms.length);
  });
  test('chaque motif des opérations de référence est admis', () => {
    for (const op of Object.values(V.operations)) {
      const motifs = JSON.stringify(op).match(/"pattern":"((?:[^"\\]|\\.)*)"/g) ?? [];
      for (const m of motifs) assert.ok(motifAdmis(JSON.parse(`{${m}}`).pattern), m);
    }
  });
});

// ---------------------------------------------------------------- moteur (tests/projets/primitives)

import { demarrer, passagePeriodique } from '../src/execution/demarrage.js';
import { creerMoteur, controlerModele } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { jouerScenarios, transportLocal } from '../src/execution/scenarios.js';
import * as faits from '../src/execution/evenements.js';

const PROJET = new URL('./projets/primitives', import.meta.url).pathname;
const CATALOGUE = new URL('../examples/catalogue', import.meta.url).pathname;
const { modele: MODELE, essai: ESSAI } = await demarrer(PROJET, { catalogue: CATALOGUE });
const DOSSIER = 'dossiers:Dossier';
const REGISTRE = 'dossiers:registre';
const CHEMIN = '/api/data/dossiers/Dossier';
const unDossier = [{ entity: DOSSIER, rows: [{ _ref: 'd', reference: 'D1', echeance: '2027-01-10' }] }];

/** Moteur d'essai sur le modèle résolu, éventuellement modifié ; données et simulations de l'essai. */
function monter({ muter, donnees = unDossier, services } = {}) {
  const modele = structuredClone(MODELE);
  muter?.(modele);
  const moteur = creerMoteur(modele, { essai: ESSAI });
  const api = creerApi(moteur);
  const t = (methode, chemin, o = {}) => api.traiter({ methode, chemin, ...o });
  const r = t('POST', '/api/essai/reinitialiser', { corps: { given: donnees, ...(services ? { services } : {}) } });
  assert.equal(r.status, 200, JSON.stringify(r.corps));
  const refs = r.corps.refs;
  const journal = (nom) => t('GET', `/api/essai/${nom}`).corps.items;
  const lire = (ref) => moteur.magasin.lire(DOSSIER, refs[ref].id);
  const transmettre = (ref = 'd') => t('POST', `${CHEMIN}/${refs[ref].id}/transitions/transmettre`, { identifiant: 'awa', corps: {} });
  const avancer = (duree) => { const x = t('POST', '/api/essai/horloge', { corps: { avancer: duree } }); assert.equal(x.status, 200, JSON.stringify(x.corps)); };
  return { moteur, t, refs, journal, lire, transmettre, avancer };
}
const simulation = (reponses) => ({ [REGISTRE]: { enregistrerDossier: reponses } });

describe('appels sortants : moteur de référence', () => {
  test("succès : requête construite depuis with, clé d'idempotence, résultat onSuccess rangé par callApi", () => {
    const { transmettre, journal, lire, refs } = monter();
    const r = transmettre();
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    const [tentative, ...autres] = journal('appels');
    assert.deepEqual(autres, []);
    const transmis = journal('evenements').find((e) => e.event === 'dossiers:DossierTransmis');
    assert.deepEqual(
      { service: tentative.service, operation: tentative.operation, attempt: tentative.attempt, method: tentative.method, path: tentative.path, body: tentative.body, key: tentative.key, status: tentative.status, timeout: tentative.timeout, outcome: tentative.outcome, subscription: tentative.subscription },
      { service: REGISTRE, operation: 'enregistrerDossier', attempt: 1, method: 'POST', path: '/dossiers', body: { reference: 'D1', echeance: '2027-01-10', statut: 'TRANSMIS' }, key: `${transmis.id}:dossiers:enregistrer-au-registre`, status: 201, timeout: false, outcome: 'succeeded', subscription: 'dossiers:enregistrer-au-registre' },
    );
    const enregistre = journal('evenements').find((e) => e.event === 'dossiers:DossierEnregistre');
    assert.deepEqual([enregistre.record, enregistre.payload], [refs.d.id, { referenceExterne: 'REG-2027-0001' }]);
    assert.equal(lire('d').referenceExterne, 'REG-2027-0001');
    assert.deepEqual(journal('echecs'), []);
  });

  test('erreur transitoire : reprise après le délai de la table, même clé, puis succès', () => {
    const { transmettre, journal, lire, avancer } = monter({ services: simulation([{ status: 503 }, { status: 201, body: { numero: 'REG-2' } }]) });
    transmettre();
    assert.deepEqual(journal('appels').map((x) => [x.attempt, x.status, x.outcome]), [[1, 503, 'retrying']]);
    assert.equal(lire('d').referenceExterne ?? null, null);
    avancer('PT59S');
    assert.equal(journal('appels').length, 1);
    avancer('PT1S');
    const tentatives = journal('appels');
    assert.deepEqual(tentatives.map((x) => [x.attempt, x.status, x.outcome]), [[1, 503, 'retrying'], [2, 201, 'succeeded']]);
    assert.equal(tentatives[0].key, tentatives[1].key);
    assert.equal(lire('d').referenceExterne, 'REG-2');
  });

  test('reprises épuisées : six tentatives aux délais 1 min, 5 min, 15 min, 1 h, 4 h, puis failed et onFailure', () => {
    const { transmettre, journal, avancer, moteur } = monter({ services: simulation({ status: 503 }) });
    transmettre();
    // Une seconde avant chaque délai, rien ; à l'échéance, la tentative suivante.
    for (const [avant, reste, faites] of [['PT59S', 'PT1S', 1], ['PT4M59S', 'PT1S', 2], ['PT14M59S', 'PT1S', 3], ['PT59M59S', 'PT1S', 4], ['PT3H59M59S', 'PT1S', 5]]) {
      avancer(avant);
      assert.equal(journal('appels').length, faites, `aucune tentative ${avant} après la tentative ${faites}`);
      avancer(reste);
      assert.equal(journal('appels').length, faites + 1, `tentative ${faites + 1}`);
    }
    assert.deepEqual(journal('appels').map((x) => x.outcome), ['retrying', 'retrying', 'retrying', 'retrying', 'retrying', 'failed']);
    assert.equal(moteur.magasin.tous('_calls')[0].state, 'failed');
    assert.deepEqual(journal('notifications').map((n) => [n.to, n.template]), [['A001', 'dossiers:echec-enregistrement']]);
  });

  test("échec définitif (422) : une seule tentative, onFailure reprend les valeurs de with de même nom, notification", () => {
    const { transmettre, journal, refs } = monter({ services: simulation({ status: 422 }) });
    transmettre();
    assert.deepEqual(journal('appels').map((x) => [x.attempt, x.status, x.outcome]), [[1, 422, 'failed']]);
    const echoue = journal('evenements').find((e) => e.event === 'dossiers:EnregistrementEchoue');
    assert.deepEqual([echoue.record, echoue.payload], [refs.d.id, { reference: 'D1' }]);
    const [n] = journal('notifications');
    assert.deepEqual([n.to, n.template], ['A001', 'dossiers:echec-enregistrement']);
    assert.match(n.body, /D1/);
  });

  test('réinitialisation : une simulation mal formée est refusée (400), avant toute écriture', () => {
    const moteur = creerMoteur(structuredClone(MODELE), { essai: ESSAI });
    const api = creerApi(moteur);
    const reinitialiser = (sim) => api.traiter({ methode: 'POST', chemin: '/api/essai/reinitialiser', corps: { given: unDossier, services: { [REGISTRE]: { enregistrerDossier: sim } } } });
    for (const sim of [[], { status: '201' }, {}, { timeout: false }, 'x', null, { status: 99 }, [{ status: 201 }, { status: 700 }]]) {
      const r = reinitialiser(sim);
      assert.equal(r.status, 400, `${JSON.stringify(sim)} : ${JSON.stringify(r.corps)}`);
      assert.equal(r.corps.code, 'bad-request');
      assert.match(r.corps.detail, /enregistrerDossier/);
    }
    for (const sim of [{ status: 201 }, { status: 201, body: null }, { timeout: true }, [{ status: 503 }, { timeout: true }, { status: 201, body: { numero: 'N' } }]]) {
      assert.equal(reinitialiser(sim).status, 200, JSON.stringify(sim));
    }
  });

  test('délai dépassé simulé : transitoire', () => {
    const { transmettre, journal } = monter({ services: simulation([{ timeout: true }, { status: 201 }]) });
    transmettre();
    assert.deepEqual(journal('appels').map((x) => [x.status, x.timeout, x.outcome]), [[null, true, 'retrying']]);
  });

  test('valeur non conforme au contrat : la réaction échoue (parametre-invalide), aucun appel', () => {
    const { transmettre, journal } = monter({
      muter: (m) => { m.subscriptions.find((a) => a.id === 'dossiers:enregistrer-au-registre').reaction.callService.with.reference = { var: 'agent' }; },
    });
    assert.equal(transmettre().status, 200);
    assert.deepEqual(journal('appels'), []);
    assert.deepEqual(journal('echecs').map((e) => [e.subscription, e.code]), [['dossiers:enregistrer-au-registre', 'parametre-invalide']]);
  });

  test("champ facultatif vide vers une propriété facultative non nullable : propriété omise, l'appel part", () => {
    const { transmettre, journal } = monter({
      muter: (m) => {
        m.services[REGISTRE].operations.enregistrerDossier.body.properties.agent = { type: 'string' };
        m.subscriptions.find((a) => a.id === 'dossiers:enregistrer-au-registre').reaction.callService.with.agent = { var: 'agent' };
      },
    });
    assert.equal(transmettre().status, 200);
    assert.deepEqual(journal('echecs'), []);
    assert.deepEqual(journal('appels').map((x) => [x.body, x.outcome]), [[{ reference: 'D1', echeance: '2027-01-10', statut: 'TRANSMIS' }, 'succeeded']]);
  });

  test('validation à blanc, transition refusée, transition système demandée par un utilisateur : aucun appel', () => {
    const { t, refs, journal, transmettre } = monter();
    assert.deepEqual(t('POST', `${CHEMIN}/${refs.d.id}/transitions/transmettre/validate`, { identifiant: 'awa', corps: {} }).corps, { errors: [] });
    const classer = t('POST', `${CHEMIN}/${refs.d.id}/transitions/classer`, { identifiant: 'awa', corps: {} });
    assert.equal(classer.status, 403, JSON.stringify(classer.corps));
    assert.deepEqual(journal('appels'), []);
    assert.deepEqual(journal('evenements'), []);
    transmettre();
    assert.equal(transmettre().status >= 400, true);
    assert.equal(journal('appels').length, 1);
  });

  test("transition système : absente de _allowed, transitions comme unavailable", () => {
    const { t, refs } = monter();
    const vu = t('GET', `${CHEMIN}/${refs.d.id}`, { identifiant: 'awa' }).corps;
    assert.deepEqual(vu._allowed.transitions, ['transmettre']);
    assert.deepEqual(vu._allowed.unavailable, {});
  });

  test("réaction transition : franchie par le système sur l'enregistrement de l'événement", () => {
    const { t, refs, lire } = monter();
    const r = t('POST', '/api/essai/evenement', { corps: { event: 'dossiers:DossierPerime', payload: { echeance: '2027-01-10' }, record: refs.d.id } });
    assert.equal(r.status, 202, JSON.stringify(r.corps));
    assert.equal(lire('d').statut, 'CLASSE');
  });

  test('profondeur : au-delà de 32 réactions en chaîne, l\'événement n\'est pas livré (chaine-trop-longue)', () => {
    const { transmettre, journal } = monter({
      muter: (m) => {
        m.subscriptions.push({
          id: 'dossiers:boucle', module: 'dossiers', feature: 'dossiers:suivre-dossiers', event: 'dossiers:DossierEnregistre',
          reaction: { callService: { service: REGISTRE, operation: 'enregistrerDossier', with: { reference: { var: 'referenceExterne' }, echeance: '2027-01-10' }, onSuccess: { emit: 'dossiers:DossierEnregistre', payload: { referenceExterne: '/numero' } } } },
        });
      },
    });
    assert.equal(transmettre().status, 200);
    // DossierTransmis (0) → appel → DossierEnregistre (1) → appel → … → DossierEnregistre (33), non livré.
    assert.equal(journal('evenements').filter((e) => e.event === 'dossiers:DossierEnregistre').length, 33);
    assert.equal(journal('appels').length, 33);
    assert.deepEqual(journal('echecs').map((e) => [e.event, e.code, e.subscription]), [['dossiers:DossierEnregistre', 'chaine-trop-longue', null]]);
  });

  test('au plus 500 tentatives par requête : la 501e fait répondre 500, les appels restent dans la file', () => {
    const lignes = Array.from({ length: 501 }, (_, i) => ({ _ref: `p${i}`, reference: `P-${i}`, echeance: '2027-01-01' }));
    const { t, moteur } = monter({
      donnees: [{ entity: DOSSIER, rows: lignes }],
      muter: (m) => {
        m.subscriptions.push({
          id: 'dossiers:signaler-perime', module: 'dossiers', feature: 'dossiers:suivre-dossiers', event: 'dossiers:DossierPerime',
          reaction: { callService: { service: REGISTRE, operation: 'enregistrerDossier', with: { reference: 'PERIME', echeance: { var: 'echeance' } } } },
        });
      },
    });
    const r = t('POST', '/api/essai/horloge', { corps: { avancer: 'P1D' } });
    assert.equal(r.status, 500, JSON.stringify(r.corps));
    assert.equal(moteur.magasin.tous('_attempts').length, 500);
    assert.equal(moteur.magasin.tous('_calls').filter((c) => c.state === 'a_envoyer').length, 1);
  });

  test('passage périodique (--horloge-reelle) : au-delà de 500 tentatives dues, l\'erreur est consignée, le processus vit, le passage suivant reprend', () => {
    const lignes = Array.from({ length: 501 }, (_, i) => ({ _ref: `p${i}`, reference: `P-${i}`, echeance: '2027-01-01' }));
    const { moteur } = monter({
      donnees: [{ entity: DOSSIER, rows: lignes }],
      muter: (m) => {
        m.subscriptions.push({
          id: 'dossiers:signaler-perime', module: 'dossiers', feature: 'dossiers:suivre-dossiers', event: 'dossiers:DossierPerime',
          reaction: { callService: { service: REGISTRE, operation: 'enregistrerDossier', with: { reference: 'PERIME', echeance: { var: 'echeance' } } } },
        });
      },
    });
    const consignees = [];
    moteur.horlogeFigee += 86_400_000;
    assert.doesNotThrow(() => passagePeriodique(moteur, (e) => consignees.push(e.message)));
    assert.equal(consignees.length, 1);
    assert.match(consignees[0], /500 tentatives/);
    assert.equal(moteur.magasin.tous('_attempts').length, 500);
    assert.equal(moteur.magasin.tous('_calls').filter((c) => c.state === 'a_envoyer').length, 1);
    assert.equal(moteur.livraisonEnCours, false);
    assert.equal(passagePeriodique(moteur, (e) => consignees.push(e.message)), true);
    assert.equal(consignees.length, 1);
    assert.equal(moteur.magasin.tous('_attempts').length, 501);
  });

  test("hors de l'essai : l'appel est mis en file, jamais envoyé", () => {
    const moteur = creerMoteur(structuredClone(MODELE), { essai: null });
    moteur.installer();
    moteur.magasin.transaction(() => faits.emettre(moteur, 'dossiers:DossierTransmis', { reference: 'D9', echeance: '2027-01-10', statut: 'TRANSMIS' }, { record: null }));
    faits.livrer(moteur);
    assert.deepEqual(moteur.magasin.tous('_calls').map((c) => [c.state, c.attempt, c.depth]), [['a_envoyer', 0, 0]]);
    assert.deepEqual(moteur.magasin.tous('_attempts'), []);
  });

  test('chargement : capacité inconnue, rubrique inconnue ou format inconnu refusés', () => {
    const avec = (muter) => { const m = structuredClone(MODELE); muter(m); return m; };
    assert.throws(() => creerMoteur(avec((m) => { m.capabilities = [...m.capabilities, 'files/1']; }), { essai: ESSAI }), /files\/1/);
    assert.throws(() => controlerModele(avec((m) => { m.capabilities = [...m.capabilities, 'element:planification:job']; })), /element:planification:job/);
    assert.throws(() => controlerModele(avec((m) => { m.queues = {}; })), /queues/);
    assert.throws(() => controlerModele(avec((m) => { delete m.capabilities; })));
    assert.throws(() => controlerModele(avec((m) => { m.format = 'defar-modele/9'; })));
    assert.throws(() => controlerModele(avec((m) => { m.services[REGISTRE].operations.enregistrerDossier.body.properties.reference.pattern = '^(a+)+$'; })), /\(a\+\)\+/);
    assert.doesNotThrow(() => controlerModele(MODELE));
  });
});

describe('scénarios : constat called et simulations du scénario', () => {
  const base = { module: 'dossiers', given: unDossier };
  const transmettre = (expect) => [{ as: 'awa', transition: 'transmettre', on: 'd', expect }];
  const jouer = async (scenarios) => {
    const moteur = creerMoteur(structuredClone(MODELE), { essai: ESSAI });
    return jouerScenarios({ modele: MODELE, essai: ESSAI, transport: transportLocal(creerApi(moteur)), scenarios });
  };

  test('called : champs cités seulement, service court ou qualifié, corps par inclusion', async () => {
    const bilan = await jouer([
      { ...base, id: 'court', label: 'court', steps: transmettre({ called: [{ service: 'registre', operation: 'enregistrerDossier', status: 201, outcome: 'succeeded', body: { statut: 'TRANSMIS' } }] }) },
      { ...base, id: 'qualifie', label: 'qualifié', steps: transmettre({ called: [{ service: REGISTRE }] }) },
      { ...base, id: 'vide', label: 'rien attendu', steps: transmettre({ called: [] }) },
      { ...base, id: 'corps', label: 'corps faux', steps: transmettre({ called: [{ body: { statut: 'OUVERT' } }] }) },
    ]);
    assert.deepEqual(bilan.resultats.map((r) => [r.id, r.ok]), [['court', true], ['qualifie', true], ['vide', false], ['corps', false]]);
    assert.match(JSON.stringify(bilan.resultats[2]), /tentatives d'appel attendues : aucune/);
  });

  test('simulations du scénario ; une tentative failed fait échouer l\'étape sauf si called la cite', async () => {
    const services = simulation({ status: 422 });
    const bilan = await jouer([
      { ...base, id: 'sans', label: 'sans called', services, steps: transmettre({}) },
      { ...base, id: 'avec', label: 'avec called', services, steps: transmettre({ called: [{ status: 422, outcome: 'failed' }], notified: [{ to: 'awa', template: 'dossiers:echec-enregistrement' }] }) },
      { ...base, id: 'reprise', label: 'reprise', services: simulation([{ status: 503 }, { status: 201 }]), steps: [...transmettre({ called: [{ status: 503, outcome: 'retrying' }] }), { wait: 'PT1M', expect: { called: [{ status: 201, outcome: 'succeeded' }] } }] },
      { ...base, id: 'defaut', label: 'simulation du jeu d\'essai', steps: transmettre({ called: [{ status: 201 }] }) },
    ]);
    assert.deepEqual(bilan.resultats.map((r) => [r.id, r.ok]), [['sans', false], ['avec', true], ['reprise', true], ['defaut', true]], JSON.stringify(bilan.resultats.filter((r) => !r.ok), null, 1));
    assert.match(JSON.stringify(bilan.resultats[0]), /a échoué définitivement/);
  });
});
