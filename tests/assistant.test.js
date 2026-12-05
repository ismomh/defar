// Assistant de cadrage : outils typés, périmètre, hypothèses, acceptation partielle, serveur MCP.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv/dist/2020.js';
import { ouvrirSession, dansPerimetre, cibleDe, SCHEMA_OPERATION } from '../src/assistant/outils.js';
import { NOMS_OPERATIONS } from '../src/edition.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-assistant-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = (nom) => { const d = join(temporaire, nom); cpSync(join(racine, 'examples/gestion-salles'), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) }); return d; };

// La demande de l'exemple de docs/studio.md, parcours « Faire évoluer ».
const DEMANDE = 'Quand on rejette une réservation, on doit choisir un motif : salle indisponible, capacité insuffisante ou autre.';
const PERIMETRE = [{ module: 'reservations', entite: 'MotifRejet' }, { module: 'reservations', entite: 'Reservation' }];
const OPERATIONS = [
  { op: 'ajouterEntite', module: 'reservations', entite: 'MotifRejet', pourquoi: 'il faut une liste de motifs',
    definition: { label: { singular: 'Motif de rejet', plural: 'Motifs de rejet' }, display: 'libelle', key: 'code', referenceList: true,
      attributes: { code: { type: 'text', required: true, unique: true, maxLength: 20 }, libelle: { type: 'text', required: true, maxLength: 100 } } } },
  { op: 'ajouterRelation', module: 'reservations', entite: 'Reservation', relation: 'motifRejet', pourquoi: 'on choisit un motif au rejet',
    definition: { kind: 'manyToOne', target: 'MotifRejet', label: 'Motif de rejet' } },
  { op: 'modifierAttribut', module: 'reservations', entite: 'Reservation', attribut: 'commentaire', changements: { help: 'Obligatoire si le motif est « autre »' }, pourquoi: 'préciser un motif « autre »', hypothese: true },
  { op: 'accorderFonctionnalite', module: 'reservations', role: 'demandeur', fonctionnalite: 'gerer-salles', pourquoi: 'pour que le demandeur voie les motifs' },
];

describe('outils typés', () => {
  test('chaque opération d\'édition a un schéma d\'outil, et le schéma refuse une opération mal formée', () => {
    const valider = new Ajv({ strict: false }).compile(SCHEMA_OPERATION);
    assert.equal(SCHEMA_OPERATION.oneOf.length, NOMS_OPERATIONS.length);
    for (const op of OPERATIONS) assert.ok(valider(op), JSON.stringify(valider.errors));
    assert.equal(valider({ op: 'ajouterAttribut', module: 'reservations', entite: 'Salle', pourquoi: 'x' }), false, 'sans attribut ni définition');
    assert.equal(valider({ op: 'ajouterAttribut', module: 'reservations', entite: 'Salle', attribut: 'a', definition: {} }), false, 'sans justification');
    assert.equal(valider({ op: 'inventer', pourquoi: 'x' }), false);
  });

  test('ce que touche une opération, et le périmètre', () => {
    assert.deepEqual(cibleDe({ op: 'remplacer', fichier: 'modules/reservations/features/reserver-salle/screens/x.json', chemin: '/title' }), { module: 'reservations', fonctionnalite: 'reserver-salle' });
    assert.deepEqual(cibleDe({ op: 'supprimer', fichier: 'modules/reservations/domain.json', chemin: '/entities/Salle/attributes/etage' }), { module: 'reservations', entite: 'Salle' });
    assert.ok(dansPerimetre(OPERATIONS[1], PERIMETRE));
    assert.ok(!dansPerimetre(OPERATIONS[3], PERIMETRE), 'les droits ne sont couverts que si le rôle est déclaré');
    assert.ok(!dansPerimetre(OPERATIONS[3], [{ module: 'reservations' }]), 'même un module entier ne couvre pas un rôle non déclaré');
    assert.ok(dansPerimetre(OPERATIONS[3], [{ module: 'reservations', role: 'demandeur' }]));
    // Essai réel : une énumération écrite par pointeur, ou créée par l'opération typée, déclarée comme entité ou comme liste.
    const parPointeur = { op: 'ajouter', fichier: 'modules/reservations/domain.json', chemin: '/enums/MotifRejet', valeur: {} };
    const typee = { op: 'ajouterEnumeration', module: 'reservations', enumeration: 'MotifRejet', valeurs: [{ code: 'AUTRE', label: 'Autre' }] };
    for (const op of [parPointeur, typee]) {
      assert.deepEqual(cibleDe(op), { module: 'reservations', enumeration: 'MotifRejet' });
      assert.ok(dansPerimetre(op, [{ module: 'reservations', entite: 'MotifRejet' }]));
      assert.ok(dansPerimetre(op, [{ module: 'reservations', enumeration: 'MotifRejet' }]));
      assert.ok(!dansPerimetre(op, [{ module: 'reservations', entite: 'Reservation' }]));
    }
  });
});

describe('proposition et décision', () => {
  test('la proposition résume chaque changement et signale hypothèse et hors-périmètre, sans rien écrire', async () => {
    const dossier = copie('proposition');
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE });
    const p = await session.proposer({ demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS });
    assert.equal(p.valide, true, JSON.stringify(p.introduites));
    assert.deepEqual(p.lignes.map((l) => l.signalements), [[], [], ['ajouté par hypothèse'], ['hors périmètre']]);
    assert.match(p.lignes[0].changements[0].resume, /Motif de rejet/);
    assert.match(p.lignes[3].changements[0].resume, /Demandeur|demandeur/);
    assert.equal(p.lignes[2].pourquoi, 'préciser un motif « autre »');
    assert.ok(!readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8').includes('MotifRejet'), 'rien n\'est écrit avant acceptation');
  });

  test('l\'analyste n\'accepte que certaines lignes : seules celles-là sont écrites, et le projet reste valide', async () => {
    const dossier = copie('acceptation');
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE });
    const p = await session.proposer({ demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS });
    const r = await session.accepter(p.id, [0, 1, 2]);
    assert.equal(r.acceptees, 3);
    assert.equal(r.rejetees, 1);
    assert.equal(r.valide, true);
    assert.deepEqual(r.ecrits, ['modules/reservations/domain.json']);
    const domaine = JSON.parse(readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8'));
    assert.ok(domaine.entities.MotifRejet && domaine.entities.Reservation.relations.motifRejet);
    const roles = JSON.parse(readFileSync(join(dossier, 'modules/reservations/roles.json'), 'utf8'));
    assert.ok(!roles.roles.demandeur.features.includes('gerer-salles'), 'la ligne rejetée n\'est pas écrite');
    await assert.rejects(() => session.accepter(p.id), /proposition inconnue/);
  });

  test('une suppression est isolée, et une anomalie introduite est rendue à l\'assistant', async () => {
    const session = ouvrirSession(copie('suppression'), { catalogue: CATALOGUE });
    const p = await session.proposer({ demande: 'Les salles n\'ont plus de type', perimetre: [{ module: 'reservations', entite: 'TypeSalle' }], operations: [
      { op: 'supprimerEntite', module: 'reservations', entite: 'TypeSalle', pourquoi: 'plus de type de salle' },
    ] });
    assert.deepEqual(p.lignes[0].signalements, ['suppression']);
    assert.equal(p.valide, false, 'la relation Salle.type cite encore l\'entité supprimée');
    assert.ok(p.introduites.some((a) => a.gravite === 'erreur'));
    // Chaque anomalie dit où elle se trouve en termes du modèle ; fichier, pointeur et code restent là.
    const surSalle = p.introduites.find((a) => a.chemin === '/entities/Salle/attributes/type/reference');
    assert.equal(surSalle.lieu, 'Entité « Salle », attribut « type »');
    assert.equal(surSalle.code, 'reference-inconnue');
    assert.ok(p.introduites.some((a) => a.lieu === 'Écran « Types de salle »'));
  });

  test('une opération impossible est refusée avec son indice', async () => {
    const session = ouvrirSession(copie('impossible'), { catalogue: CATALOGUE });
    await assert.rejects(() => session.proposer({ demande: 'x', perimetre: [], operations: [OPERATIONS[0], { op: 'supprimerAttribut', module: 'reservations', entite: 'Salle', attribut: 'inexistant', pourquoi: 'x' }] }),
      (e) => e.indice === 1 && /n'a pas d'attribut « inexistant »/.test(e.message));
  });
});

describe('serveur MCP', () => {
  test('initialisation, liste des outils, proposition puis acceptation par le protocole', async () => {
    const dossier = copie('mcp');
    const serveur = spawn(process.execPath, [join(racine, 'bin/assistant-mcp.js'), dossier, '--catalogue', CATALOGUE], { stdio: ['pipe', 'pipe', 'inherit'] });
    let tampon = '';
    const attentes = new Map();
    serveur.stdout.on('data', (d) => {
      tampon += d;
      let i;
      while ((i = tampon.indexOf('\n')) >= 0) {
        const m = JSON.parse(tampon.slice(0, i)); tampon = tampon.slice(i + 1);
        attentes.get(m.id)?.(m); attentes.delete(m.id);
      }
    });
    let id = 0;
    const appeler = (method, params) => new Promise((ok) => { id += 1; attentes.set(id, ok); serveur.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); });
    try {
      const init = await appeler('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
      assert.equal(init.result.serverInfo.name, 'defar-assistant');
      serveur.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
      const liste = await appeler('tools/list', {});
      assert.deepEqual(liste.result.tools.map((t) => t.name), ['projet_resume', 'projet_fichiers', 'projet_lire', 'catalogue_resume', 'catalogue_lire', 'reference_lire', 'projet_valider', 'scenarios_jouer', 'proposer', 'accepter', 'refuser']);
      const resume = JSON.parse((await appeler('tools/call', { name: 'projet_resume', arguments: {} })).result.content[0].text);
      assert.deepEqual(Object.keys(resume.modules.reservations.entites), ['TypeSalle', 'Salle', 'Reservation']);
      const p = JSON.parse((await appeler('tools/call', { name: 'proposer', arguments: { demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS.slice(0, 2) } })).result.content[0].text);
      assert.equal(p.id, 'p1');
      assert.equal(p.lignes[0].op, 'ajouterEntite');
      assert.equal(p.lignes[0].operation, undefined, 'la réponse ne répète pas les opérations');
      const a = JSON.parse((await appeler('tools/call', { name: 'accepter', arguments: { id: 'p1' } })).result.content[0].text);
      assert.equal(a.acceptees, 2);
      const erreur = await appeler('tools/call', { name: 'projet_lire', arguments: { fichier: 'absent.json' } });
      assert.equal(erreur.result.isError, true);
      assert.equal((await appeler('inconnue', {})).error.code, -32601);
      const p2 = JSON.parse((await appeler('tools/call', { name: 'proposer', arguments: { demande: 'x', perimetre: [], operations: [OPERATIONS[3]] } })).result.content[0].text);
      assert.deepEqual(JSON.parse((await appeler('tools/call', { name: 'refuser', arguments: { id: p2.id } })).result.content[0].text), { id: p2.id, statut: 'refusée' });
      assert.equal((await appeler('tools/call', { name: 'refuser', arguments: { id: p2.id } })).result.isError, true);
      const cat = JSON.parse((await appeler('tools/call', { name: 'catalogue_resume', arguments: {} })).result.content[0].text);
      assert.deepEqual(cat.modules['rh-socle'].exports.rules, ['managerOf', 'sameStructureAs']);
      assert.deepEqual(cat.modules['business-lifecycle'].elementTypes, ['workflow']);
      const dom = JSON.parse((await appeler('tools/call', { name: 'catalogue_lire', arguments: { fichier: 'rh-socle/domain.json' } })).result.content[0].text);
      assert.ok(dom.entities.Agent);
      assert.equal((await appeler('tools/call', { name: 'catalogue_lire', arguments: { fichier: '../package.json' } })).result.isError, true, 'pas de lecture hors du catalogue');
      const docs = JSON.parse((await appeler('tools/call', { name: 'reference_lire', arguments: {} })).result.content[0].text);
      assert.ok(docs.includes('docs/metamodele.md') && docs.includes('schemas/domain.schema.json') && docs.includes('examples/suivi-achats/app.json'));
      assert.match(JSON.parse((await appeler('tools/call', { name: 'reference_lire', arguments: { fichier: 'docs/scenarios.md' } })).result.content[0].text), /holdout/);
      assert.equal((await appeler('tools/call', { name: 'reference_lire', arguments: { fichier: 'package.json' } })).result.isError, true, 'rien hors de la documentation de référence');
    } finally {
      serveur.stdin.end();
    }
  });
});

// Essai pilote (docs/pilote-conges.md) : l'assistant construit une application depuis un dossier vide,
// uniquement par ses opérations typées, proposées puis acceptées.
describe('création depuis rien', () => {
  const CREATION = [
    { op: 'creerApplication', nom: 'essai-vide', label: 'Essai', fuseau: 'Africa/Dakar', pourquoi: 'nouvelle application' },
    { op: 'ajouterModule', module: 'noyau', label: 'Noyau', pourquoi: 'un module local' },
    { op: 'ajouterDependance', module: 'noyau', dependance: 'rh-socle', version: '^1.4', utilise: ['entities.Agent'], pourquoi: 'les agents viennent du socle RH' },
    { op: 'ajouterFonctionnalite', module: 'noyau', fonctionnalite: 'consulter', label: 'Consulter', pourquoi: 'consulter' },
    { op: 'ajouterRole', module: 'noyau', role: 'lecteur', label: 'Lecteur', fonctionnalites: ['consulter'], pourquoi: 'qui consulte' },
    { op: 'exporter', module: 'noyau', genre: 'role', element: 'lecteur', pourquoi: 'rôle utilisable par l\'application' },
    { op: 'ajouterRoleApplication', role: 'agent', label: 'Agent', inclut: ['noyau:lecteur'], pourquoi: 'tout agent consulte' },
  ];

  test('le périmètre { application: true } couvre le manifeste, et lui seul', () => {
    assert.deepEqual(cibleDe(CREATION[0]), { module: null, fichier: 'app.json' });
    assert.ok(dansPerimetre(CREATION[0], [{ application: true }]));
    assert.ok(!dansPerimetre(CREATION[0], [{ module: 'noyau' }]));
    assert.ok(!dansPerimetre(CREATION[1], [{ application: true }]));
    const essai = { op: 'ajouter', fichier: 'trial.json', chemin: '', valeur: {} };
    assert.ok(dansPerimetre(essai, [{ application: true }]), 'le jeu d\'essai est un fichier de l\'application');
    assert.deepEqual(cibleDe(CREATION[3]), { module: 'noyau', fonctionnalite: 'consulter' });
    assert.deepEqual(cibleDe(CREATION[5]), { module: 'noyau', role: 'lecteur' });
  });

  test('un dossier vide devient un projet valide par une proposition acceptée', async () => {
    const dossier = join(temporaire, 'vide');
    mkdirSync(dossier);
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
    const p = await session.proposer({ demande: 'Créer l\'application', perimetre: [{ application: true }, { module: 'noyau' }, { module: 'noyau', role: 'lecteur' }], operations: CREATION });
    assert.equal(p.valide, true, JSON.stringify(p.introduites));
    assert.deepEqual(p.lignes.map((l) => l.signalements), CREATION.map(() => []));
    const r = await session.accepter(p.id);
    assert.equal(r.valide, true);
    assert.deepEqual(r.ecrits.sort(), ['app.json', 'modules/noyau/domain.json', 'modules/noyau/features/consulter/feature.json', 'modules/noyau/module.json', 'modules/noyau/roles.json']);
    const app = JSON.parse(readFileSync(join(dossier, 'app.json'), 'utf8'));
    assert.deepEqual(app.modules, { local: ['noyau'], catalog: [{ name: 'rh-socle', version: '^1.4' }] });
    assert.equal(session.propositions()[0].statut, 'acceptée');
  });
});
