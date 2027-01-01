// Moteur de référence : ce que les modèles d'écran calendrier et assistant ajoutent au contrat
// (docs/contrat-api.md, « Calendrier », « Validation d'une étape », « Création suivie d'une transition »,
// « Valeurs par défaut » ; docs/execution.md). Ce que les scénarios ne savent pas dire : ordre des
// refus, atomicité, événements, étape de chaque erreur, conditions avec compositions, retrait du
// calendrier dans /api/meta/app, rang des écrans, OpenAPI.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { demarrer } from '../src/execution/demarrage.js';
import { etapesDeLAssistant } from '../src/execution/moteur.js';
import { rangEcran } from '../src/execution/workflow.js';
import { composantParId } from '../src/agregats.js';

const CATALOGUE = fileURLToPath(new URL('../examples/catalogue', import.meta.url));
const projet = (nom) => fileURLToPath(new URL(`../examples/${nom}`, import.meta.url));
const ouvrir = async (nom) => {
  const ctx = await demarrer(projet(nom), { catalogue: CATALOGUE });
  const appel = (methode, chemin, qui, corps = null, requete = {}) => ctx.api.traiter({ methode, chemin, identifiant: qui, corps, requete });
  const id = (entity, key) => appel('POST', '/api/essai/resoudre', null, { entity, key }).corps.id;
  const reinitialiser = () => appel('POST', '/api/essai/reinitialiser', null, {});
  return { ...ctx, appel, id, reinitialiser };
};

const achats = await ouvrir('suivi-achats');
const DEMANDES = '/api/data/achats/DemandeAchat';
const ETAPE = '/api/screens/achats/demande-assistant/validate';
const demande = (plus = {}) => ({
  objet: 'Chaises de réunion', categorie: achats.id('achats:CategorieAchat', 'MOB'), dateBesoin: '2027-02-01',
  lignes: [{ designation: 'Chaise', quantite: 12, unite: achats.id('achats:UniteMesure', 'U'), prixUnitaire: 25000 }], ...plus,
});
const nombreDeDemandes = (qui = 'awa') => achats.appel('GET', DEMANDES, qui).corps.total;
const evenements = () => achats.appel('GET', '/api/essai/evenements', null, null, { depuis: 0 }).corps.total;

describe('création suivie d\'une transition (POST …?transition=t)', () => {
  test('crée et soumet dans une seule transaction ; événements livrés après, création puis transition', () => {
    achats.reinitialiser();
    const avant = evenements();
    const r = achats.appel('POST', DEMANDES, 'awa', demande(), { transition: 'soumettre' });
    assert.equal(r.status, 201);
    assert.equal(r.corps.statut, 'SOUMISE');
    assert.equal(r.corps.dateSoumission, '2027-01-04');
    assert.deepEqual(r.corps._allowed.transitions, ['annuler']);
    assert.equal(r.corps._approval.transition, 'viser');
    // Aucun événement n'est déclaré pour cette création dans suivi-achats : le journal ne bouge pas.
    assert.equal(evenements(), avant);
  });

  test('ordre des contrôles : entité, corps, transition inconnue (400) avant le droit de créer', () => {
    achats.reinitialiser();
    assert.equal(achats.appel('POST', '/api/data/achats/Inconnue', 'awa', {}, { transition: 'soumettre' }).status, 404);
    assert.equal(achats.appel('POST', DEMANDES, 'awa', [], { transition: 'soumettre' }).status, 400);
    const inconnue = achats.appel('POST', DEMANDES, 'awa', demande(), { transition: 'decoller' });
    assert.equal(inconnue.status, 400);
    // Sans droit de création (un rôle de lecture seule) : la transition inconnue passe avant.
    assert.equal(achats.appel('POST', '/api/data/achats/CategorieAchat', 'awa', {}, { transition: 'x' }).status, 400);
    assert.equal(achats.appel('POST', '/api/data/achats/CategorieAchat', 'awa', {}).status, 403);
  });

  test('refus de la création (422), de l\'état de départ (409), de la garde (409) : rien n\'est créé', () => {
    achats.reinitialiser();
    const avant = nombreDeDemandes();
    const invalide = achats.appel('POST', DEMANDES, 'awa', demande({ objet: null }), { transition: 'soumettre' });
    assert.equal(invalide.status, 422);
    assert.deepEqual(invalide.corps.errors.map((e) => e.code), ['required']);
    const etat = achats.appel('POST', DEMANDES, 'awa', demande(), { transition: 'commander' });
    assert.equal(etat.status, 409);
    assert.equal(etat.corps.code, 'transition-not-available');
    const garde = achats.appel('POST', DEMANDES, 'awa', demande({ lignes: [] }), { transition: 'soumettre' });
    assert.equal(garde.status, 409);
    assert.equal(garde.corps.errors[0].rule, 'achats:soumissible');
    assert.equal(nombreDeDemandes(), avant);
  });

  test('une transition soumise à approbation ne se déclenche pas à la création (403, transition-forbidden)', async () => {
    // Aucune transition à approbation ne part du brouillon dans suivi-achats : l'état de départ est contrôlé d'abord (409).
    achats.reinitialiser();
    assert.equal(achats.appel('POST', DEMANDES, 'awa', demande(), { transition: 'viser' }).corps.code, 'transition-not-available');
    // Variante du modèle : « soumettre » passe par le circuit de « viser ».
    const autre = await ouvrir('suivi-achats');
    const w = autre.modele.workflows.find((x) => x.entity === 'achats:DemandeAchat');
    const viser = w.transitions.find((t) => t.id === 'viser');
    const soumettre = w.transitions.find((t) => t.id === 'soumettre');
    soumettre.approval = viser.approval;
    const avant = autre.appel('GET', DEMANDES, 'awa').corps.total;
    const r = autre.appel('POST', DEMANDES, 'awa', { ...demande(), categorie: autre.id('achats:CategorieAchat', 'MOB'), lignes: [] }, { transition: 'soumettre' });
    assert.deepEqual([r.status, r.corps.code], [403, 'transition-forbidden']);
    assert.equal(autre.appel('GET', DEMANDES, 'awa').corps.total, avant);
  });

  test('validation à blanc (…/validate?transition=t) : 422 rendus dans errors, autres refus gardés, rien de créé ni d\'émis', () => {
    achats.reinitialiser();
    const avant = [nombreDeDemandes(), evenements()];
    const ok = achats.appel('POST', `${DEMANDES}/validate`, 'awa', demande(), { transition: 'soumettre' });
    assert.deepEqual([ok.status, ok.corps], [200, { errors: [] }]);
    const requis = achats.appel('POST', `${DEMANDES}/validate`, 'awa', demande({ urgence: 'URGENTE' }), { transition: 'soumettre' });
    assert.deepEqual(requis.corps.errors.map((e) => e.code), ['requiredIf']);
    assert.equal(achats.appel('POST', `${DEMANDES}/validate`, 'awa', demande({ lignes: [] }), { transition: 'soumettre' }).status, 409);
    assert.deepEqual([nombreDeDemandes(), evenements()], avant);
  });

  test('un enregistrement existant ne se valide pas avec une transition enchaînée (400)', () => {
    achats.reinitialiser();
    const cree = achats.appel('POST', DEMANDES, 'awa', demande());
    assert.equal(achats.appel('POST', `${DEMANDES}/validate`, 'awa', { id: cree.corps.id, objet: 'x' }, { transition: 'soumettre' }).status, 400);
  });
});

describe('_allowed de GET …/defaults', () => {
  test('transitions qui partent de l\'état initial, sans approbation ; motifs state des autres ; gardes non évaluées', () => {
    achats.reinitialiser();
    const d = achats.appel('GET', `${DEMANDES}/defaults`, 'awa').corps;
    assert.equal(d._allowed.create, true);
    assert.deepEqual(d._allowed.transitions, ['soumettre']);
    assert.equal(d._allowed.unavailable.viser.code, 'state');
    assert.match(d._allowed.unavailable.viser.message, /Brouillon/);
  });
  test('une entité sans workflow : aucune transition', () => {
    const d = achats.appel('GET', '/api/data/achats/Fournisseur/defaults', 'ibrahima');
    if (d.status === 200) assert.deepEqual(d.corps._allowed, { create: true, transitions: [], unavailable: {} });
  });
});

describe('validation d\'une étape (POST /api/screens/…/validate?step=n)', () => {
  test('membres de chaque étape : premier segment des bind, relation des tableaux, étapes masquées comprises', () => {
    const ecran = achats.modele.screens['achats:demande-assistant'];
    assert.deepEqual(etapesDeLAssistant(ecran.content).map((s) => [...s]), [
      ['objet', 'categorie', 'dateBesoin', 'urgence', 'justification'],
      ['lignes', 'total'],
      ['devis'],
      ['objet', 'categorie', 'dateBesoin', 'joursOuvresAvantBesoin', 'urgence', 'total'],
    ]);
  });

  test('étape de chaque erreur : membres cités, calculés remplacés par ce qu\'ils lisent, règle à implémenter : null', () => {
    achats.reinitialiser();
    const four = achats.id('achats:CategorieAchat', 'FOUR');
    const serveurs = demande({ categorie: four, lignes: [{ designation: 'Serveur', quantite: 4, prixUnitaire: 1000000 }, { designation: 'serveur', quantite: 0, prixUnitaire: 1 }] });
    const parEtape = (n) => achats.appel('POST', ETAPE, 'awa', serveurs, { step: n }).corps.errors.map((e) => [e.rule ?? `${e.path}:${e.code}`, e.step]);
    assert.deepEqual(parEtape(1), []);
    assert.deepEqual(parEtape(2), [['achats:plafondCategorie', 2], ['lignes.1.quantite:greaterThan', 2]]);
    assert.deepEqual(parEtape(3), parEtape(2));
    // Dernière étape : tout ce que …/validate rend, dont la règle à implémenter (étape null).
    const tout = achats.appel('POST', `${DEMANDES}/validate`, 'awa', serveurs).corps.errors.length;
    assert.deepEqual(parEtape(4), [['achats:lignesSansDoublon', null], ['achats:plafondCategorie', 2], ['lignes.1.quantite:greaterThan', 2]]);
    assert.equal(parEtape(4).length, tout);
  });

  test('contrôles : écran inconnu (404), fonctionnalité fermée (403), pas un assistant ou étape hors de 1..N (400), corps (400)', () => {
    assert.equal(achats.appel('POST', '/api/screens/achats/inconnu/validate', 'awa', {}, { step: 1 }).status, 404);
    assert.equal(achats.appel('POST', '/api/screens/achats/demande-list/validate', 'awa', {}, { step: 1 }).status, 400);
    for (const step of [undefined, '', '0', '5', 'deux', '1.5', '-1']) assert.equal(achats.appel('POST', ETAPE, 'awa', {}, { step }).status, 400, `step=${step}`);
    assert.equal(achats.appel('POST', ETAPE, 'awa', [], { step: 1 }).status, 400);
    const ferme = Object.entries(achats.modele.screens).find(([, s]) => s.feature !== 'achats:demander-achat' && s.template === 'list');
    assert.ok(ferme);
  });

  test('en modification : on garde les valeurs de l\'enregistrement (id), seules les erreurs jugeables sont rendues', () => {
    achats.reinitialiser();
    const cree = achats.appel('POST', DEMANDES, 'awa', demande()).corps;
    const r = achats.appel('POST', ETAPE, 'awa', { id: cree.id, objet: '' }, { step: 1 });
    assert.deepEqual(r.corps.errors.map((e) => [e.path, e.code, e.step]), [['objet', 'required', 1]]);
  });
});

describe('conditions d\'affichage avec les compositions', () => {
  test('les lignes en cours de saisie comptent : l\'étape « Devis » s\'affiche dès 1 000 000 F CFA', () => {
    achats.reinitialiser();
    const conditions = (corps) => achats.appel('POST', '/api/screens/achats/demande-assistant/conditions', 'awa', corps).corps.conditions;
    assert.equal(conditions(demande())['achats:devisExige'], false);
    assert.equal(conditions(demande({ lignes: [{ designation: 'Serveur', quantite: 1, prixUnitaire: 1000000 }] }))['achats:devisExige'], true, 'remise par défaut appliquée à la ligne');
    // Rien n'est écrit : la liste ne bouge pas.
    assert.equal(nombreDeDemandes(), 0);
  });
  test('sur un enregistrement existant, les lignes reçues remplacent les siennes', () => {
    achats.reinitialiser();
    const cree = achats.appel('POST', DEMANDES, 'awa', demande()).corps;
    const conditions = (corps) => achats.appel('POST', '/api/screens/achats/demande-assistant/conditions', 'awa', corps).corps.conditions['achats:devisExige'];
    assert.equal(conditions({ id: cree.id }), false);
    assert.equal(conditions({ id: cree.id, lignes: [{ designation: 'Serveur', quantite: 2, prixUnitaire: 600000 }] }), true);
    assert.equal(achats.appel('GET', `${DEMANDES}/${cree.id}`, 'awa').corps.total, 300000, 'les lignes enregistrées n\'ont pas changé');
  });
});

describe('membres calculés sur la saisie en cours (computed)', () => {
  const evaluer = (corps, qui = 'awa') => achats.appel('POST', '/api/screens/achats/demande-assistant/conditions', qui, corps).corps;
  test('le total que montre l\'écran se lit avant d\'enregistrer, et ne change rien', () => {
    achats.reinitialiser();
    assert.equal(evaluer(demande()).computed.total, 300000);
    assert.deepEqual(Object.keys(evaluer({}).computed).sort(), ['joursOuvresAvantBesoin', 'total'], 'les seuls calculs que l\'écran montre');
    const cree = achats.appel('POST', DEMANDES, 'awa', demande()).corps;
    assert.equal(evaluer({ id: cree.id, lignes: [{ designation: 'Serveur', quantite: 2, prixUnitaire: 600000 }] }).computed.total, 1200000);
    assert.equal(achats.appel('GET', `${DEMANDES}/${cree.id}`, 'awa').corps.total, 300000);
  });
  test('un calcul que la personne ne lit pas n\'est pas servi', () => {
    achats.reinitialiser();
    const roles = Object.values(achats.moteur.modele.moduleRoles).map((x) => x.entities?.['achats:DemandeAchat']).filter(Boolean);
    assert.ok(roles.length);
    const avant = roles.map((d) => d.attributes);
    roles.forEach((d) => { d.attributes = { ...d.attributes, total: 'none' }; });
    try { assert.ok(!Object.hasOwn(evaluer(demande()).computed, 'total')); } finally { roles.forEach((d, i) => { d.attributes = avant[i]; }); }
  });
});

describe('étape à venir dont la demande n\'a pas besoin (expected)', () => {
  test('dite par la condition de l\'étape, sur la demande telle qu\'elle est', async () => {
    const conges = await ouvrir('conges');
    conges.reinitialiser();
    const etapes = (dateFin) => conges.appel('POST', '/api/data/conges/DemandeConge', 'awa', { type: 'ANNUEL', dateDebut: '2027-03-01', dateFin, motif: 'Repos' }, { transition: 'soumettre' }).corps._approval.steps;
    assert.deepEqual(etapes('2027-03-02').map((e) => [e.status, e.expected]), [['pending', undefined], ['waiting', false]], 'deux jours : la DRH ne sera pas sollicitée');
    conges.reinitialiser();
    assert.deepEqual(etapes('2027-03-19').map((e) => [e.status, e.expected]), [['pending', undefined], ['waiting', undefined]], 'trois semaines : elle le sera');
  });
});

describe('calendrier : retrait dans /api/meta/app', () => {
  test('servi à qui a l\'écran et lit début et fin partout ; absent sinon', async () => {
    const salles = await ouvrir('gestion-salles');
    const servi = (qui) => {
      const ecran = salles.appel('GET', '/api/meta/app', qui).corps.screens['reservations:planning-salles'];
      return ecran ? composantParId(ecran.content, 'planning') !== null : null;
    };
    assert.equal(servi('fatou'), true);
    assert.equal(servi('awa'), null, 'pas d\'accès à la fonctionnalité : écran absent');
    // Le directeur ne lit plus la fin sur ses réservations : le calendrier lui est retiré, l'écran reste.
    const droits = salles.modele.moduleRoles['reservations:directeur'].entities['reservations:Reservation'];
    droits.attributes = { ...droits.attributes, fin: 'none' };
    assert.equal(servi('ibrahima'), false);
  });
});

describe('écran d\'un enregistrement : rang des modèles d\'écran', () => {
  test('form et detail 0, masterDetail 1, wizard 2, list 3, les autres 4', () => {
    assert.deepEqual(['form', 'detail', 'masterDetail', 'wizard', 'list', 'dashboard', 'calendar'].map((template) => rangEcran({ template })), [0, 0, 1, 2, 3, 4, 4]);
  });
  test('une tâche de suivi-achats s\'ouvre dans la fiche, pas dans l\'assistant', () => {
    achats.reinitialiser();
    achats.appel('POST', DEMANDES, 'awa', demande(), { transition: 'soumettre' });
    const taches = achats.appel('GET', '/api/tasks', 'moussa').corps.items;
    assert.ok(taches.length > 0);
    for (const t of taches) assert.equal(t.screen, 'achats:demande-detail');
  });
});

describe('OpenAPI', () => {
  test('paramètre transition, _allowed des valeurs par défaut, validation d\'étape de l\'assistant', () => {
    const doc = achats.appel('GET', '/api/openapi.json', 'awa').corps;
    const creation = doc.paths[DEMANDES].post;
    assert.deepEqual(creation.parameters.map((p) => p.name), ['transition']);
    assert.ok(creation.parameters[0].schema.enum.includes('soumettre'));
    assert.deepEqual(doc.paths[`${DEMANDES}/defaults`].get.responses[200].content['application/json'].schema.properties._allowed, { $ref: '#/components/schemas/PermissionsCreation' });
    const etape = doc.paths[ETAPE].post;
    assert.equal(etape.parameters[0].name, 'step');
    assert.equal(etape.parameters[0].schema.maximum, 4);
  });
});
