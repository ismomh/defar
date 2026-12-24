// Paramètres applicatifs dans le moteur de référence (docs/execution.md et docs/contrat-api.md,
// « Paramètres applicatifs » ; docs/conception-parametres.md, section 15) : gestion-salles chargée en
// mémoire, à laquelle on ajoute deux paramètres (seuil du directeur lu par le circuit, plafond de
// participants lu par une validation), accordés au gestionnaire des salles. Rien n'est écrit sur le disque.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { resoudreProjet } from '../src/resolution.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { jouerScenarios, transportLocal } from '../src/execution/scenarios.js';
import { demarrer } from '../src/execution/demarrage.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const salles = await chargerProjet(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });

const mod = (p) => p.modules.get('reservations');
const feature = (p) => mod(p).features.get('reserver-salle');

/** gestion-salles + seuilGrandeReunion (étape du directeur) et plafondParticipants (validation), écrits par le gestionnaire. */
function projetAvecParametres() {
  const p = structuredClone(salles);
  const m = mod(p);
  m.settings = {
    settings: {
      seuilGrandeReunion: { label: 'Participants au-delà desquels le directeur approuve', type: 'integer', default: 50, min: 1, max: 500, unit: 'participants' },
      plafondParticipants: { label: 'Participants au plus par réservation', type: 'integer', default: 200, min: 1, max: 1000 },
    },
  };
  m.parametresPresents = true;
  m.fichiers.settings = 'modules/reservations/settings.json';
  m.roles.roles.gestionnaire.settings = { seuilGrandeReunion: 'write', plafondParticipants: 'write' };
  feature(p).rules.document.rules.plafondRespecte = {
    label: 'Plafond de participants respecté', usage: 'validation', entity: 'Reservation', message: 'Trop de participants',
    expr: { '<=': [{ var: 'participants' }, { setting: 'plafondParticipants' }] },
  };
  const workflow = feature(p).elements.get('workflow.json').document;
  for (const a of Object.values(workflow.approvals)) {
    for (const e of a.steps) if (e.label === 'Directeur') e.when = { '>': [{ var: 'participants' }, { setting: 'seuilGrandeReunion' }] };
  }
  return p;
}

const projet = projetAvecParametres();
const verification = verifierProjet(projet);
const { modele, essai } = resoudreProjet(projet);
const { implementations } = await chargerImplementations(projet, modele);

/** Moteur neuf, en mode essai, réinitialisé ; rend { moteur, api, appeler }. */
function preparer() {
  const moteur = creerMoteur(modele, { implementations, essai });
  moteur.reinitialiser();
  const api = creerApi(moteur);
  const appeler = (identifiant, methode, chemin, corps = null, requete = {}) => api.traiter({ methode, chemin, corps, requete, identifiant });
  return { moteur, api, appeler };
}

test('le projet muté est valide, en defar-modele/2 avec settings/1', () => {
  assert.deepEqual(verification.anomalies, [], formaterAnomalies(verification.anomalies));
  assert.equal(modele.format, 'defar-modele/2');
  assert.deepEqual(modele.capabilities, ['changes/1', 'settings/1']);
});

describe('API des paramètres', () => {
  test('GET /api/settings : tout utilisateur connecté lit les valeurs, editable selon le droit write', () => {
    const { appeler } = preparer();
    const awa = appeler('awa', 'GET', '/api/settings');
    assert.equal(awa.status, 200);
    assert.deepEqual(awa.corps.items.map((x) => [x.id, x.value, x.isDefault, x.editable, x._version]), [
      ['reservations:seuilGrandeReunion', 50, true, false, 0], ['reservations:plafondParticipants', 200, true, false, 0],
    ]);
    assert.deepEqual(awa.corps.items[0], {
      id: 'reservations:seuilGrandeReunion', module: 'reservations', name: 'seuilGrandeReunion', label: 'Participants au-delà desquels le directeur approuve',
      type: 'integer', default: 50, min: 1, max: 500, unit: 'participants', value: 50, isDefault: true, editable: false, _version: 0,
    });
    assert.equal(appeler('fatou', 'GET', '/api/settings').corps.items.every((x) => x.editable), true);
    assert.equal(appeler(null, 'GET', '/api/settings').status, 401);
  });

  test('meta/app : settings liste les paramètres modifiables ; OpenAPI : chemins des paramètres', () => {
    const { appeler } = preparer();
    assert.deepEqual(appeler('fatou', 'GET', '/api/meta/app').corps.settings, ['reservations:seuilGrandeReunion', 'reservations:plafondParticipants']);
    assert.deepEqual(appeler('awa', 'GET', '/api/meta/app').corps.settings, []);
    const openapi = appeler('awa', 'GET', '/api/openapi.json').corps;
    assert.ok(openapi.paths['/api/settings'].get);
    assert.ok(openapi.paths['/api/settings/{module}/{name}'].put && openapi.paths['/api/settings/{module}/{name}'].delete);
    assert.ok(openapi.paths['/api/settings/{module}/{name}/history'].get);
    assert.ok(openapi.components.schemas.Parametre);
  });

  test('meta/app : enums sert aussi les énumérations des paramètres, même qu\'aucun membre servi ne cite (après les autres)', async () => {
    const p = projetAvecParametres();
    const m = mod(p);
    m.domain.enums.NiveauDAlerte = { label: 'Niveau d\'alerte', values: [{ code: 'BAS', label: 'Bas' }, { code: 'HAUT', label: 'Haut' }] };
    m.settings.settings.niveauDAlerte = { label: 'Niveau d\'alerte', type: 'enum', enum: 'NiveauDAlerte', default: 'BAS' };
    m.settings.settings.statutSuivi = { label: 'Statut suivi', type: 'enum', enum: 'StatutReservation', default: 'SOUMISE' };
    assert.deepEqual(formaterAnomalies(verifierProjet(p).anomalies.filter((a) => a.gravite === 'erreur')), '');
    const resolu = resoudreProjet(p);
    const moteur = creerMoteur(resolu.modele, { implementations, essai: resolu.essai });
    moteur.reinitialiser();
    const api = creerApi(moteur);
    for (const persona of ['awa', 'fatou']) {
      const meta = api.traiter({ methode: 'GET', chemin: '/api/meta/app', identifiant: persona }).corps;
      const enums = Object.keys(meta.enums);
      assert.equal(enums.at(-1), 'reservations:NiveauDAlerte', persona);
      assert.deepEqual(meta.enums['reservations:NiveauDAlerte'].values.map((v) => v.label), ['Bas', 'Haut']);
      assert.equal(enums.filter((e) => e === 'reservations:StatutReservation').length, 1);
    }
    // Sans paramètre d'énumération, enums ne change pas.
    const { appeler } = preparer();
    assert.deepEqual(Object.keys(appeler('awa', 'GET', '/api/meta/app').corps.enums), ['reservations:StatutReservation']);
  });

  test('PUT : droit write requis (403), paramètre inconnu (404), corps non objet (400)', () => {
    const { appeler } = preparer();
    const refus = appeler('awa', 'PUT', '/api/settings/reservations/seuilGrandeReunion', { value: 20, _version: 0 });
    assert.equal(refus.status, 403);
    assert.equal(refus.corps.code, 'forbidden');
    assert.equal(appeler('fatou', 'PUT', '/api/settings/reservations/absent', { value: 1 }).status, 404);
    assert.equal(appeler('fatou', 'PUT', '/api/settings/reservations/seuilGrandeReunion', [20]).status, 400);
    // Ordre des contrôles : le droit passe avant la version et la valeur.
    assert.equal(appeler('awa', 'PUT', '/api/settings/reservations/seuilGrandeReunion', { value: 9999, _version: 7 }).status, 403);
  });

  test('PUT : 422 aux bornes et sur un mauvais type, borne comprise acceptée', () => {
    const { appeler } = preparer();
    for (const [valeur, code] of [[0, 'range'], [501, 'range'], [12.5, 'format'], ['20', 'format'], [null, 'format']]) {
      const r = appeler('fatou', 'PUT', '/api/settings/reservations/seuilGrandeReunion', { value: valeur, _version: 0 });
      assert.equal(r.status, 422, JSON.stringify(valeur));
      assert.equal(r.corps.code, 'validation');
      assert.deepEqual(r.corps.errors.map((e) => [e.path, e.code]), [['value', code]], JSON.stringify(valeur));
    }
    const borne = appeler('fatou', 'PUT', '/api/settings/reservations/seuilGrandeReunion', { value: 500, _version: 0 });
    assert.equal(borne.status, 200);
    assert.deepEqual([borne.corps.value, borne.corps.isDefault, borne.corps._version], [500, false, 1]);
  });

  test('409 sur une _version périmée, y compris pour DELETE ; valeur inchangée : 200 sans écriture', () => {
    const { appeler } = preparer();
    assert.equal(appeler('fatou', 'PUT', '/api/settings/reservations/seuilGrandeReunion', { value: 20, _version: 0 }).corps._version, 1);
    const conflit = appeler('fatou', 'PUT', '/api/settings/reservations/seuilGrandeReunion', { value: 30, _version: 0 });
    assert.equal(conflit.status, 409);
    assert.equal(conflit.corps.code, 'conflict');
    assert.equal(appeler('fatou', 'DELETE', '/api/settings/reservations/seuilGrandeReunion', { _version: 0 }).status, 409);
    const meme = appeler('fatou', 'PUT', '/api/settings/reservations/seuilGrandeReunion', { value: 20, _version: 1 });
    assert.deepEqual([meme.status, meme.corps._version], [200, 1]);
    assert.equal(appeler('fatou', 'GET', '/api/settings/reservations/seuilGrandeReunion/history').corps.total, 1);
  });

  test('journal et retour au défaut : le plus récent d\'abord, auteurs { login, label } ; journal réservé au droit write', () => {
    const { appeler } = preparer();
    appeler('fatou', 'PUT', '/api/settings/reservations/seuilGrandeReunion', { value: 20, _version: 0 });
    appeler('fatou', 'PUT', '/api/settings/reservations/seuilGrandeReunion', { value: 30, _version: 1 });
    const defaut = appeler('fatou', 'DELETE', '/api/settings/reservations/seuilGrandeReunion', { _version: 2 });
    assert.deepEqual([defaut.status, defaut.corps.value, defaut.corps.isDefault, defaut.corps._version], [200, 50, true, 3]);
    // Déjà au défaut : rien n'est écrit.
    assert.equal(appeler('fatou', 'DELETE', '/api/settings/reservations/seuilGrandeReunion', {}).corps._version, 3);
    const journal = appeler('fatou', 'GET', '/api/settings/reservations/seuilGrandeReunion/history');
    assert.equal(journal.status, 200);
    assert.deepEqual(journal.corps.items.map(({ by, before, after, reset }) => [by.login, before, after, reset]), [
      ['A003', 30, 50, true], ['A003', 20, 30, false], ['A003', 50, 20, false],
    ]);
    assert.equal(journal.corps.items[0].by.label, 'Fatou Ndiaye');
    assert.match(journal.corps.items[0].at, /^\d{4}-\d{2}-\d{2}T/);
    assert.deepEqual([journal.corps.total, journal.corps.page, journal.corps.size], [3, 1, 20]);
    assert.equal(appeler('fatou', 'GET', '/api/settings/reservations/seuilGrandeReunion/history', null, { size: 1, page: 2 }).corps.items[0].after, 30);
    assert.equal(appeler('awa', 'GET', '/api/settings/reservations/seuilGrandeReunion/history').status, 403);
  });

  test('fixer au défaut un paramètre jamais changé : changement effectif, lu au journal (before = after, reset faux)', () => {
    // isDefault passe à faux (conception, section 8) : le paramètre ne suit plus un défaut changé par une
    // version suivante du modèle. Le journal le dit par la seule forme possible d'une entrée où before et after
    // sont égaux (contrat-api.md, « Paramètres applicatifs ») ; renvoyée ensuite, la même valeur n'écrit rien.
    const { appeler } = preparer();
    const fixe = appeler('fatou', 'PUT', '/api/settings/reservations/plafondParticipants', { value: 200, _version: 0 });
    assert.deepEqual([fixe.status, fixe.corps.value, fixe.corps.isDefault, fixe.corps._version], [200, 200, false, 1]);
    const journal = appeler('fatou', 'GET', '/api/settings/reservations/plafondParticipants/history').corps.items;
    assert.deepEqual(journal.map(({ before, after, reset }) => ({ before, after, reset })), [{ before: 200, after: 200, reset: false }]);
    assert.equal(appeler('fatou', 'PUT', '/api/settings/reservations/plafondParticipants', { value: 200 }).corps._version, 1);
    // Puis : aucune autre entrée où before = after n'apparaît, puisqu'une valeur posée et inchangée n'écrit rien.
    appeler('fatou', 'PUT', '/api/settings/reservations/plafondParticipants', { value: 300 });
    appeler('fatou', 'DELETE', '/api/settings/reservations/plafondParticipants', {});
    const suite = appeler('fatou', 'GET', '/api/settings/reservations/plafondParticipants/history').corps.items;
    assert.deepEqual(suite.filter(({ before, after, reset }) => before === after && !reset).length, 1);
  });

  test('une transaction refusée n\'écrit rien (valeur et journal)', () => {
    const { appeler, moteur } = preparer();
    appeler('fatou', 'PUT', '/api/settings/reservations/seuilGrandeReunion', { value: 9999, _version: 0 });
    assert.deepEqual(moteur.magasin.tous('_settings'), []);
    assert.deepEqual(moteur.magasin.tous('_settings_journal'), []);
  });
});

describe('effet immédiat sur l\'exécution', () => {
  /** Scénario résolu (noms qualifiés), joué par l'exécuteur. */
  async function jouer(scenario, contexte = preparer()) {
    const bilan = await jouerScenarios({ modele, essai, transport: transportLocal(contexte.api), scenarios: [{ module: 'reservations', feature: 'reservations:reserver-salle', ...scenario }] });
    const [r] = bilan.resultats;
    const echec = r.etapes.find((e) => !e.ok);
    return { ok: r.ok, message: r.erreur ?? `étape ${echec?.index} : ${echec?.erreurs.join(' | ')}` };
  }
  const reservation = (participants) => ({ objet: 'Séminaire', salle: 'Teranga', debut: '2027-01-12T09:00', fin: '2027-01-12T12:00', participants });
  const circuit = (seuil) => [
    ...(seuil === undefined ? [] : [{ as: 'fatou', setting: 'reservations:seuilGrandeReunion', value: seuil }]),
    { as: 'awa', create: 'reservations:Reservation', name: 'seminaire', with: reservation(30) },
    { as: 'awa', transition: 'soumettre', on: 'seminaire', expect: { awaiting: ['moussa'] } },
    { as: 'moussa', transition: 'valider', on: 'seminaire', expect: { awaiting: ['fatou'] } },
  ];

  test('étape du directeur : non ouverte au seuil par défaut, ouverte après que le gestionnaire l\'a abaissé', async () => {
    const sansChangement = await jouer({ id: 'p1', label: 'p1', steps: [...circuit(), { as: 'fatou', transition: 'valider', on: 'seminaire', expect: { awaiting: [], values: { statut: 'VALIDEE' } } }] });
    assert.ok(sansChangement.ok, sansChangement.message);
    const abaisse = await jouer({ id: 'p2', label: 'p2', steps: [...circuit(20), { as: 'fatou', transition: 'valider', on: 'seminaire', expect: { awaiting: ['ibrahima'], values: { statut: 'SOUMISE' } } }] });
    assert.ok(abaisse.ok, abaisse.message);
  });

  test('étape setting : refus forbidden, range, conflict (version de l\'étape)', async () => {
    const r = await jouer({ id: 'p3', label: 'p3', steps: [
      { as: 'awa', setting: 'reservations:seuilGrandeReunion', value: 20, expect: { refused: 'forbidden' } },
      { as: 'fatou', setting: 'reservations:seuilGrandeReunion', value: 501, expect: { refused: 'range' } },
      { as: 'fatou', setting: 'reservations:seuilGrandeReunion', value: 'vingt', expect: { refused: 'format' } },
      { as: 'fatou', setting: 'reservations:seuilGrandeReunion', value: 20 },
      { as: 'fatou', setting: 'reservations:seuilGrandeReunion', value: 25, version: 0, expect: { refused: 'conflict' } },
    ] });
    assert.ok(r.ok, r.message);
    const faux = await jouer({ id: 'p4', label: 'p4', steps: [{ as: 'awa', setting: 'reservations:seuilGrandeReunion', value: 20 }] });
    assert.equal(faux.ok, false);
    assert.match(faux.message, /refusée : forbidden/);
  });

  test('plafond abaissé : modifier un membre cité est refusé (422), un membre non cité passe', () => {
    const { appeler } = preparer();
    const creee = appeler('awa', 'POST', '/api/data/reservations/Reservation', { objet: 'Séminaire', salle: (appeler('awa', 'GET', '/api/data/reservations/Salle', null, { q: 'Teranga' }).corps.items[0].id), debut: '2027-01-12T09:00', fin: '2027-01-12T12:00', participants: 30 });
    assert.equal(creee.status, 201, JSON.stringify(creee.corps));
    assert.equal(appeler('fatou', 'PUT', '/api/settings/reservations/plafondParticipants', { value: 20 }).status, 200);
    const objet = appeler('awa', 'PATCH', `/api/data/reservations/Reservation/${creee.corps.id}`, { objet: 'Séminaire annuel', _version: creee.corps._version });
    assert.equal(objet.status, 200, JSON.stringify(objet.corps));
    const participants = appeler('awa', 'PATCH', `/api/data/reservations/Reservation/${creee.corps.id}`, { participants: 25, _version: objet.corps._version });
    assert.equal(participants.status, 422);
    assert.deepEqual(participants.corps.errors.map((e) => e.rule), ['reservations:plafondRespecte']);
  });

  test('réinitialisation : settings du scénario posés (version 1, sans journal), le reste au défaut ; 400 sur une valeur invalide, rien changé', () => {
    const { appeler, moteur } = preparer();
    appeler('fatou', 'PUT', '/api/settings/reservations/plafondParticipants', { value: 20 });
    const r = appeler(null, 'POST', '/api/essai/reinitialiser', { settings: { 'reservations:seuilGrandeReunion': 10 } });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    const items = appeler('fatou', 'GET', '/api/settings').corps.items;
    assert.deepEqual(items.map((x) => [x.value, x.isDefault, x._version]), [[10, false, 1], [200, true, 0]]);
    assert.equal(appeler('fatou', 'GET', '/api/settings/reservations/seuilGrandeReunion/history').corps.total, 0);
    for (const settings of [{ 'reservations:seuilGrandeReunion': 0 }, { 'reservations:absent': 1 }, [1]]) {
      const refus = appeler(null, 'POST', '/api/essai/reinitialiser', { settings });
      assert.equal(refus.status, 400, JSON.stringify(settings));
    }
    assert.equal(moteur.magasin.lire('_settings', 'reservations:seuilGrandeReunion').valeur, 10);
  });

  test('scénario avec settings : la valeur vaut dès la réinitialisation', async () => {
    const r = await jouer({ id: 'p5', label: 'p5', settings: { 'reservations:seuilGrandeReunion': 20 }, steps: [...circuit(), { as: 'fatou', transition: 'valider', on: 'seminaire', expect: { awaiting: ['ibrahima'] } }] });
    assert.ok(r.ok, r.message);
  });
});

describe('sans paramètre : rien ne change', () => {
  test('gestion-salles : routes inconnues (404), pas de clé settings dans meta, pas de chemin dans l\'OpenAPI, contexte sans parametresApplicatifs', async () => {
    const { api, moteur } = await demarrer(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
    const r = api.traiter({ methode: 'GET', chemin: '/api/settings', identifiant: 'awa' });
    assert.equal(r.status, 404);
    assert.equal(r.corps.code, 'not-found');
    assert.equal(Object.hasOwn(api.traiter({ methode: 'GET', chemin: '/api/meta/app', identifiant: 'awa' }).corps, 'settings'), false);
    const openapi = api.traiter({ methode: 'GET', chemin: '/api/openapi.json', identifiant: 'awa' }).corps;
    assert.equal(Object.keys(openapi.paths).some((c) => c.startsWith('/api/settings')), false);
    assert.equal(Object.hasOwn(openapi.components.schemas, 'Parametre'), false);
    assert.equal(Object.hasOwn(moteur.contexte(moteur.session('awa')), 'parametresApplicatifs'), false);
  });
});
