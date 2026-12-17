// Écarts entre la référence et le contrat d'API, tranchés (docs/execution.md, docs/contrat-api.md) :
// document OpenAPI, ordre des contrôles en écriture, erreurs d'une composition, droit sur l'entité
// avant l'existence, forme des tâches et de /api/meta/public, precision, refus 409 sans nommer l'état,
// rôles de module sans fonctionnalité masquée.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import ajvFormats from 'ajv-formats';
import { demarrer } from '../src/execution/demarrage.js';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';

const SALLES = fileURLToPath(new URL('../examples/gestion-salles', import.meta.url));
const ACHATS = fileURLToPath(new URL('../examples/suivi-achats', import.meta.url));
const CATALOGUE = fileURLToPath(new URL('../examples/catalogue', import.meta.url));
// Ajv ne résout pas $dynamicRef comme le veut la spécification (les mots-clés du schéma visé restent
// « non évalués ») : sans surcharge dynamique, « #meta » désigne $defs/schema, qu'on cite directement.
const OAS = JSON.parse(readFileSync(new URL('./externes/openapi-3.1.schema.json', import.meta.url), 'utf8')
  .replaceAll('"$dynamicRef": "#meta"', '"$ref": "#/$defs/schema"'));

const salles = await demarrer(SALLES, { catalogue: CATALOGUE });
const achats = await demarrer(ACHATS, { catalogue: CATALOGUE });
const appeler = (api) => (methode, chemin, identifiant = null, corps = null, requete = {}) => api.traiter({ methode, chemin, identifiant, corps, requete });
const appel = appeler(salles.api);
const appelAchats = appeler(achats.api);
const RESERVATIONS = '/api/data/reservations/Reservation';
const DEMANDES = '/api/data/achats/DemandeAchat';
const INCONNU = '00000000-0000-4000-8000-00000000ffff';
const cle = (entity, key) => appelAchats('POST', '/api/essai/resoudre', null, { entity, key }).corps.id;
const salle = (nom) => appel('GET', '/api/data/reservations/Salle', 'awa', null, { size: '200' }).corps.items.find((s) => s.nom === nom).id;

beforeEach(() => {
  assert.equal(appel('POST', '/api/essai/reinitialiser', null, {}).status, 200);
  assert.equal(appelAchats('POST', '/api/essai/reinitialiser', null, {}).status, 200);
});

/** Contrôles de forme d'un document OpenAPI 3.1 : schéma officiel, références, paramètres de chemin, schémas compilables. */
function verifierOpenApi(doc) {
  const ajv = new Ajv2020({ strict: false, allErrors: true, logger: false });
  ajvFormats(ajv);
  const valide = ajv.compile(OAS);
  assert.ok(valide(doc), JSON.stringify(valide.errors?.slice(0, 5), null, 1));

  const refs = [];
  const parcourir = (v) => {
    if (Array.isArray(v)) v.forEach(parcourir);
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) (k === '$ref' ? refs.push(x) : parcourir(x));
  };
  parcourir(doc);
  for (const ref of refs) {
    const cible = ref.replace(/^#\//, '').split('/').reduce((o, k) => o?.[k], doc);
    assert.ok(ref.startsWith('#/') && cible !== undefined, `référence sans cible : ${ref}`);
  }

  const ids = new Set();
  const param = (p) => (p.$ref ? doc.components.parameters[p.$ref.split('/').pop()] : p);
  for (const [chemin, item] of Object.entries(doc.paths)) {
    const attendus = [...chemin.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]).sort();
    for (const [methode, op] of Object.entries(item)) {
      if (methode === 'parameters') continue;
      assert.ok(!ids.has(op.operationId), `operationId en double : ${op.operationId}`);
      ids.add(op.operationId);
      const declares = [...(item.parameters ?? []), ...(op.parameters ?? [])].map(param).filter((p) => p.in === 'path').map((p) => p.name).sort();
      assert.deepEqual(declares, attendus, `${methode.toUpperCase()} ${chemin} : paramètres de chemin`);
    }
  }

  // Chaque schéma des composants se compile (JSON Schema 2020-12) avec les autres.
  const avecSchemas = new Ajv2020({ strict: false, logger: false });
  ajvFormats(avecSchemas);
  avecSchemas.addSchema({ $id: 'openapi', components: doc.components });
  for (const nom of Object.keys(doc.components.schemas)) avecSchemas.getSchema(`openapi#/components/schemas/${nom}`);
  return avecSchemas;
}

describe('document OpenAPI (GET /api/openapi.json)', () => {
  test('OpenAPI 3.1 valide, déduit du modèle vu par l\'utilisateur ; une lecture réelle respecte le schéma de son entité', () => {
    assert.equal(appel('GET', '/api/openapi.json').status, 401);
    const r = appel('GET', '/api/openapi.json', 'fatou');
    assert.equal(r.status, 200);
    const doc = r.corps;
    const ajv = verifierOpenApi(doc);
    assert.equal(doc.openapi, '3.1.0');
    assert.equal(doc.info.title, 'Gestion des salles');
    assert.deepEqual(Object.keys(doc.components.securitySchemes), ['essai']);
    assert.deepEqual(doc.paths['/api/meta/public'].get.security, []);
    assert.ok(doc.paths[`${RESERVATIONS}/{id}/transitions/valider`].post);
    assert.ok(doc.paths['/api/data/rh-socle/Agent']);
    // Une réservation lue respecte le schéma de lecture ; sa saisie, celui d'écriture.
    const lue = appel('GET', RESERVATIONS, 'fatou').corps.items[0];
    const valider = ajv.getSchema('openapi#/components/schemas/reservations.Reservation');
    assert.ok(valider(lue), JSON.stringify(valider.errors));
    const saisie = ajv.getSchema('openapi#/components/schemas/reservations.Reservation.ecriture');
    assert.ok(saisie({ objet: 'Réunion', salle: salle('Baobab'), debut: '2027-01-11T09:00:00Z', participants: 3, _version: 1 }));
    assert.ok(!saisie({ statut: 'VALIDEE' }), "l'attribut d'état ne s'écrit pas");
  });

  test("chacun n'y voit que ce que lui sert /api/meta/app : entités, opérations, attributs", () => {
    const doc = appel('GET', '/api/openapi.json', 'awa').corps;
    verifierOpenApi(doc);
    assert.equal(doc.paths['/api/data/rh-socle/Agent'], undefined);
    assert.equal(doc.components.schemas['rh-socle.Agent'], undefined);
    assert.equal(doc.paths['/api/data/reservations/Salle'].post, undefined, 'awa ne crée pas de salle');
    assert.equal(doc.paths['/api/data/reservations/Salle/{id}'].patch, undefined);
    const fatou = appel('GET', '/api/openapi.json', 'fatou').corps;
    assert.equal(fatou.components.schemas['rh-socle.Agent'].properties.email, undefined, 'email illisible pour le rôle lecteur');
  });

  test('suivi-achats : compositions, API déclarées, documents valides pour chaque persona', () => {
    for (const persona of Object.keys(appelAchats('GET', '/api/essai/personas').corps.personas)) {
      const doc = appelAchats('GET', '/api/openapi.json', persona).corps;
      verifierOpenApi(doc);
    }
    const doc = appelAchats('GET', '/api/openapi.json', 'awa').corps;
    const ajv = verifierOpenApi(doc);
    const lignes = doc.components.schemas['achats.DemandeAchat'].properties.lignes;
    assert.equal(lignes.type, 'array');
    // Un fichier se lit en entier, mais s'écrit par son identifiant (ou { id }), comme le serveur l'accepte.
    const ecriture = ajv.getSchema('openapi#/components/schemas/achats.DemandeAchat.ecriture');
    for (const devis of ['f1', { id: 'f1' }, null]) assert.ok(ecriture({ devis }), JSON.stringify(ecriture.errors));
    const lecture = ajv.getSchema('openapi#/components/schemas/achats.DemandeAchat');
    assert.ok(!lecture({ id: 'x', _display: 'x', devis: 'f1' }));
    assert.ok(Object.keys(doc.paths).some((c) => c.startsWith('/api/services/') || c.startsWith('/api/external/')));
  });
});

describe('document OpenAPI : API déclarées', () => {
  test("x-defar-fields ne cite que les attributs que l'utilisateur voit", () => {
    const fields = (api) => api.traiter({ methode: 'GET', chemin: '/api/openapi.json', identifiant: 'awa' }).corps
      .paths['/api/services/achats/creer-demande'].post['x-defar-fields'];
    assert.ok(fields(achats.api).includes('justification'));
    const modele = structuredClone(achats.modele);
    modele.moduleRoles['achats:demandeur'].entities['achats:DemandeAchat'].attributes.justification = 'none';
    const moteur = creerMoteur(modele, { essai: achats.essai, implementations: achats.moteur.implementations });
    moteur.reinitialiser();
    assert.ok(!fields(creerApi(moteur)).includes('justification'));
  });
});

describe('ordre des contrôles en écriture', () => {
  test('un attribut non modifiable est refusé (403) avant la validation de sa valeur, même mal formée', () => {
    const r = appel('POST', RESERVATIONS, 'awa', { objet: 'X', statut: 42 });
    assert.equal(r.status, 403);
    assert.equal(r.corps.code, 'attribute-not-writable');
    const cree = appel('POST', RESERVATIONS, 'awa', { objet: 'Réunion', salle: salle('Baobab'), debut: '2027-01-11T09:00', fin: '2027-01-11T10:00', participants: 3 }).corps;
    const m = appel('PATCH', `${RESERVATIONS}/${cree.id}`, 'awa', { statut: 42 });
    assert.equal(m.status, 403);
    assert.equal(m.corps.code, 'attribute-not-writable');
  });

  test('attribut inconnu : 400 avant tout autre contrôle du corps', () => {
    const r = appel('POST', RESERVATIONS, 'awa', { inconnu: 1, statut: 42 });
    assert.equal(r.status, 400);
  });

  test('valeurs mal formées et autres erreurs de validation : toutes ensemble (422)', () => {
    const r = appel('POST', RESERVATIONS, 'awa', { participants: 'beaucoup', debut: '2027-01-11T09:00', fin: '2027-01-11T08:00' });
    assert.equal(r.status, 422);
    const erreurs = r.corps.errors.map((e) => [e.path, e.code]);
    assert.deepEqual(erreurs[0], ['participants', 'format']);
    assert.ok(erreurs.some(([p, c]) => p === 'objet' && c === 'required'), JSON.stringify(erreurs));
    assert.ok(erreurs.some(([p, c]) => p === 'fin' && c === 'after'), JSON.stringify(erreurs));
    // Pas d'erreur « obligatoire » sur un membre dont la valeur est mal formée.
    assert.equal(erreurs.filter(([p]) => p === 'participants').length, 1);
    // Même chose à la validation à blanc et en modification.
    assert.deepEqual(appel('POST', `${RESERVATIONS}/validate`, 'awa', { participants: 'beaucoup', debut: '2027-01-11T09:00', fin: '2027-01-11T08:00' }).corps.errors, r.corps.errors);
    const cree = appel('POST', RESERVATIONS, 'awa', { objet: 'Réunion', salle: salle('Baobab'), debut: '2027-01-11T09:00', fin: '2027-01-11T10:00', participants: 3 }).corps;
    const m = appel('PATCH', `${RESERVATIONS}/${cree.id}`, 'awa', { participants: 'beaucoup', objet: '' });
    assert.deepEqual(m.corps.errors.map((e) => [e.path, e.code]), [['participants', 'format'], ['objet', 'required']]);
  });
});

describe('erreurs des enfants d\'une composition', () => {
  test('rendues avec celles du parent', () => {
    const r = appelAchats('POST', DEMANDES, 'awa', { categorie: cle('achats:CategorieAchat', 'INFO'), dateBesoin: '2027-02-01', lignes: [{ designation: 'a', quantite: 1, prixUnitaire: 1 }, { designation: 'b', quantite: -1, prixUnitaire: 'cher' }] });
    assert.equal(r.status, 422);
    const erreurs = r.corps.errors.map((e) => [e.path, e.code]);
    assert.deepEqual(erreurs.filter(([p]) => p.startsWith('lignes.')), [['lignes.1.prixUnitaire', 'format'], ['lignes.1.quantite', 'greaterThan']]);
    assert.ok(erreurs.some(([p, c]) => p === 'objet' && c === 'required'), JSON.stringify(erreurs));
    assert.equal(appelAchats('GET', DEMANDES, 'awa').corps.total, 0);
  });
});

describe("droit sur l'entité avant l'existence de l'enregistrement", () => {
  test('sans aucun droit : 403 en lecture, modification et suppression, que l\'identifiant existe ou non', () => {
    const agent = appel('GET', '/api/data/rh-socle/Agent', 'fatou').corps.items[0].id;
    for (const id of [agent, INCONNU]) {
      assert.equal(appel('GET', `/api/data/rh-socle/Agent/${id}`, 'awa').status, 403);
      assert.equal(appel('PATCH', `/api/data/rh-socle/Agent/${id}`, 'awa', {}).status, 403);
      assert.equal(appel('DELETE', `/api/data/rh-socle/Agent/${id}`, 'awa').status, 403);
    }
    // Avec un droit sur l'entité : 404 pour un identifiant inconnu.
    assert.equal(appel('PATCH', `${RESERVATIONS}/${INCONNU}`, 'awa', {}).status, 404);
    assert.equal(appel('DELETE', `${RESERVATIONS}/${INCONNU}`, 'awa').status, 404);
  });
});

describe('forme des réponses', () => {
  test('/api/tasks : reject et late toujours présents (null, false)', () => {
    const toutes = [];
    for (const [api, personas] of [[appel, ['awa', 'moussa', 'fatou', 'ibrahima']], [appelAchats, Object.keys(appelAchats('GET', '/api/essai/personas').corps.personas)]]) {
      for (const p of personas) toutes.push(...api('GET', '/api/tasks', p).corps.items);
    }
    assert.ok(toutes.length > 0);
    for (const t of toutes) {
      assert.ok('reject' in t && (t.reject === null || typeof t.reject === 'string'), JSON.stringify(t));
      assert.equal(typeof t.late, 'boolean', JSON.stringify(t));
    }
    // Une tâche dont l'étape n'a pas de délai : late vaut false.
    assert.equal(appel('GET', '/api/tasks', 'moussa').corps.items[0].late, false);
  });

  test('/api/tasks : reject vaut null pour un circuit sans transition de rejet', () => {
    const modele = structuredClone(salles.modele);
    for (const w of modele.workflows) for (const c of Object.values(w.approvals ?? {})) delete c.onReject;
    const moteur = creerMoteur(modele, { essai: salles.essai, implementations: salles.moteur.implementations });
    moteur.reinitialiser();
    const t = creerApi(moteur).traiter({ methode: 'GET', chemin: '/api/tasks', identifiant: 'moussa' }).corps.items[0];
    assert.equal(t.reject, null);
  });

  test('/api/meta/public : trial vaut false hors mode essai', async () => {
    assert.equal(appel('GET', '/api/meta/public').corps.trial, true);
    const production = await demarrer(SALLES, { catalogue: CATALOGUE, essai: false });
    const publique = production.api.traiter({ methode: 'GET', chemin: '/api/meta/public' }).corps;
    assert.equal(publique.trial, false);
    assert.equal(publique.auth.mode, 'oidc');
  });
});

describe('precision des nombres', () => {
  test('au plus precision chiffres, dont scale décimales', () => {
    const ligne = (quantite) => ({ objet: 'X', categorie: cle('achats:CategorieAchat', 'INFO'), dateBesoin: '2027-02-01', lignes: [{ designation: 'a', quantite, prixUnitaire: 0 }] });
    const r = appelAchats('POST', `${DEMANDES}/validate`, 'awa', ligne(1234567890.5));
    assert.deepEqual(r.corps.errors.map((e) => [e.path, e.code, e.message]), [['lignes.0.quantite', 'format', '« Quantité » admet au plus 12 chiffre(s) dont 3 décimale(s)']]);
    assert.deepEqual(appelAchats('POST', `${DEMANDES}/validate`, 'awa', ligne(123456789.5)).corps.errors, []);
  });
});

describe("refus 409 d'une transition hors de son état de départ", () => {
  test("ne nomme pas l'état pour qui ne lit pas l'attribut d'état", async () => {
    const lu = (persona, objet) => appel('GET', RESERVATIONS, persona, null, { size: '200' }).corps.items.find((x) => x.objet === objet);
    const x = lu('awa', 'Point projet SI');
    const nomme = appel('POST', `${RESERVATIONS}/${x.id}/transitions/soumettre`, 'awa', {});
    assert.equal(nomme.status, 409);
    assert.match(nomme.corps.detail, /dans l'état « Soumise »/);

    const modele = structuredClone(salles.modele);
    modele.moduleRoles['reservations:demandeur'].entities['reservations:Reservation'].attributes = { statut: 'none' };
    const moteur = creerMoteur(modele, { essai: salles.essai, implementations: salles.moteur.implementations });
    moteur.reinitialiser();
    const api = creerApi(moteur);
    const r = api.traiter({ methode: 'POST', chemin: `${RESERVATIONS}/${x.id}/transitions/soumettre`, identifiant: 'awa', corps: {} });
    assert.equal(r.status, 409);
    assert.equal(r.corps.detail, "« Soumettre » n'est pas possible dans l'état actuel");
    const motif = api.traiter({ methode: 'GET', chemin: `${RESERVATIONS}/${x.id}`, identifiant: 'awa' }).corps._allowed.unavailable.soumettre;
    assert.deepEqual(motif, { code: 'state', message: "Impossible dans l'état actuel" });
  });
});

describe('modèle résolu : rôles de module et fonctionnalités masquées', () => {
  test('une fonctionnalité masquée par le manifeste disparaît des rôles qui la citaient', async () => {
    const projet = await chargerProjet(SALLES, { catalogue: CATALOGUE });
    assert.ok(resoudreProjet(projet).modele.moduleRoles['rh-socle:lecteur'].features.includes('rh-socle:structures'));
    projet.app.customizations['rh-socle'].hide.push('features.structures');
    const { modele } = resoudreProjet(projet);
    assert.equal(modele.features['rh-socle:structures'], undefined);
    assert.deepEqual(modele.moduleRoles['rh-socle:lecteur'].features, ['rh-socle:consulter-agents']);
    assert.ok(!modele.moduleRoles['rh-socle:administrateur'].features.includes('rh-socle:structures'));
    for (const role of Object.values(modele.moduleRoles)) for (const f of role.features ?? []) assert.ok(modele.features[f], `${role.name} cite ${f}`);
  });
});

describe('relecture de la cible dotnet-react (fin de l\'étape 2)', () => {
  test('fields : un chemin vers plusieurs enregistrements est omis (et la réponse s\'écrit en JSON)', () => {
    const r = appel('GET', RESERVATIONS, 'awa', null, { fields: 'objet,salle.reservations,salle.type' });
    assert.equal(r.status, 200);
    assert.ok(r.corps.items.length > 0);
    for (const item of r.corps.items) {
      assert.ok(!('reservations' in item.salle), JSON.stringify(item.salle));
      assert.ok('type' in item.salle);
    }
    assert.doesNotThrow(() => JSON.stringify(r.corps));
  });

  test('pagination : une valeur non finie est illisible', () => {
    for (const [requete, page, size] of [[{ page: 'Infinity' }, 1, 20], [{ page: '1e400' }, 1, 20], [{ size: 'Infinity' }, 1, 20], [{ size: '-1e400' }, 1, 20], [{ size: '1e2' }, 1, 100]]) {
      const r = appel('GET', '/api/data/reservations/Salle', 'awa', null, requete);
      assert.equal(r.status, 200);
      assert.deepEqual([r.corps.page, r.corps.size], [page, size], JSON.stringify(requete));
    }
  });
});

describe('relecture de la cible dotnet-react : relation à plusieurs-plusieurs', () => {
  test('un identifiant répété ne compte qu\'une fois (une table de liaison a pour clé source et cible)', () => {
    const categories = appelAchats('GET', '/api/data/achats/CategorieAchat', 'ibrahima').corps.items;
    const [a, b] = categories.map((c) => c.id);
    const r = appelAchats('POST', '/api/data/achats/Fournisseur', 'ibrahima', { code: 'F990', raisonSociale: 'Doublons', categories: [a, { id: b }, a, b] });
    assert.equal(r.status, 201, JSON.stringify(r.corps));
    assert.deepEqual(r.corps.categories.map((c) => c.id), [a, b]);
  });
});

describe('relecture de la cible dotnet-react (fin de l\'étape 3)', () => {
  test('horloge d\'essai : une durée qui la porterait au-delà de l\'an 9999 est refusée (400), l\'horloge ne bouge pas', () => {
    const avant = appel('GET', '/api/essai/horloge').corps.instant;
    for (const avancer of ['PT99999999999999999999H', 'PT9223372036854775807S', 'P999999999999D', 'P3000000D']) {
      const r = appel('POST', '/api/essai/horloge', null, { avancer });
      assert.equal(r.status, 400, `${avancer} : ${JSON.stringify(r.corps)}`);
    }
    assert.equal(appel('GET', '/api/essai/horloge').corps.instant, avant);
    assert.equal(appel('POST', '/api/essai/horloge', null, { avancer: 'P1D' }).status, 200);
  });
});

describe('relecture de la cible dotnet-react (étape 5, rattrapage du contrat)', () => {
  test('modification : une composition reçue qui n\'est pas une liste est une erreur de format (422), comme à la création', () => {
    const demande = appelAchats('GET', DEMANDES, 'fatou', null, { size: '200' }).corps.items.find((d) => d.objet === 'Ramettes de papier');
    assert.ok(demande, 'demande « Ramettes de papier » attendue dans le jeu d\'essai');
    const r = appelAchats('PATCH', `${DEMANDES}/${demande.id}`, 'fatou', { lignes: 'pas-une-liste' });
    assert.equal(r.status, 422, JSON.stringify(r.corps));
    assert.ok(r.corps.errors.some((x) => x.path === 'lignes' && x.code === 'format'), JSON.stringify(r.corps));
  });
});
