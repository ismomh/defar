// Assistant de cadrage : outils typés, périmètre, hypothèses, acceptation partielle, serveur MCP.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv/dist/2020.js';
import { ouvrirSession, dansPerimetre, cibleDe, SCHEMA_OPERATION } from '../src/assistant/outils.js';
import { appliquerOperations, NOMS_OPERATIONS } from '../src/edition.js';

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
    assert.deepEqual(p.lignes.map((l) => l.signalements), [[], [], ['ajouté par hypothèse'], ['hors périmètre', 'sensible']]);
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
    const serveur = spawn(process.execPath, [join(racine, 'bin/assistant-mcp.js'), dossier, '--catalogue', CATALOGUE, '--avec-decision'], { stdio: ['pipe', 'pipe', 'inherit'] });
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
      assert.deepEqual(liste.result.tools.map((t) => t.name), ['projet_resume', 'projet_fichiers', 'projet_lire', 'element_lire', 'catalogue_resume', 'catalogue_lire', 'reference_lire', 'projet_valider', 'scenarios_jouer', 'proposer', 'accepter', 'refuser', 'questions_poser']);
      const resume = JSON.parse((await appeler('tools/call', { name: 'projet_resume', arguments: {} })).result.content[0].text);
      assert.deepEqual(Object.keys(resume.modules.reservations.entites), ['TypeSalle', 'Salle', 'Reservation']);
      const p = JSON.parse((await appeler('tools/call', { name: 'proposer', arguments: { demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS.slice(0, 2) } })).result.content[0].text);
      assert.equal(p.id, 'p1');
      assert.equal(p.lignes[0].op, 'ajouterEntite');
      assert.equal(p.lignes[0].operation, undefined, 'la réponse ne répète pas les opérations');
      const a = JSON.parse((await appeler('tools/call', { name: 'accepter', arguments: { id: 'p1' } })).result.content[0].text);
      assert.equal(a.acceptees, 2);
      const jeu = JSON.parse((await appeler('tools/call', { name: 'scenarios_jouer', arguments: { fonctionnalite: 'reserver-salle' } })).result.content[0].text);
      assert.equal(jeu.valide, true);
      assert.deepEqual(jeu.echecs, []);
      assert.equal(jeu.tenusAEcart, undefined, 'le nombre de scénarios tenus à l\'écart n\'est pas donné');
      assert.equal(jeu.joues, 8);
      const lus = JSON.parse((await appeler('tools/call', { name: 'projet_lire', arguments: { fichier: 'modules/reservations/features/reserver-salle/scenarios.json' } })).result.content[0].text);
      assert.ok(lus.scenarios.every((x) => !x.holdout), 'les scénarios tenus à l\'écart ne sont pas montrés');
      const generique = await appeler('tools/call', { name: 'proposer', arguments: { demande: 'x', perimetre: [], operations: [{ op: 'remplacer', fichier: 'modules/reservations/features/reserver-salle/scenarios.json', chemin: '/scenarios', valeur: [], pourquoi: 'x' }] } });
      assert.equal(generique.result.isError, true);
      const erreur = await appeler('tools/call', { name: 'projet_lire', arguments: { fichier: 'absent.json' } });
      assert.equal(erreur.result.isError, true);
      assert.equal((await appeler('inconnue', {})).error.code, -32601);
      const p2 = JSON.parse((await appeler('tools/call', { name: 'proposer', arguments: { demande: 'x', perimetre: [], operations: [OPERATIONS[3]] } })).result.content[0].text);
      assert.deepEqual(JSON.parse((await appeler('tools/call', { name: 'refuser', arguments: { id: p2.id } })).result.content[0].text), { id: p2.id, statut: 'refusée' });
      assert.equal((await appeler('tools/call', { name: 'refuser', arguments: { id: p2.id } })).result.isError, true);
      const cat = JSON.parse((await appeler('tools/call', { name: 'catalogue_resume', arguments: {} })).result.content[0].text);
      assert.deepEqual(cat.modules['rh-socle'].exports.rules, ['managerOf', 'sameStructureAs', 'myStructure']);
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

  test('mode Discuter (--mode discuter) : aucun outil qui écrit n\'est servi, leur appel est refusé, rien n\'est enregistré', async () => {
    const dossier = copie('mcp-discuter');
    const avant = readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8');
    const serveur = spawn(process.execPath, [join(racine, 'bin/assistant-mcp.js'), dossier, '--catalogue', CATALOGUE, '--sans-decision', '--mode', 'discuter'], { stdio: ['pipe', 'pipe', 'inherit'] });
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
      assert.match(init.result.instructions, /mode Discuter/);
      const liste = await appeler('tools/list', {});
      assert.deepEqual(liste.result.tools.map((t) => t.name), ['projet_resume', 'projet_fichiers', 'projet_lire', 'element_lire', 'catalogue_resume', 'catalogue_lire', 'reference_lire', 'projet_valider', 'scenarios_jouer', 'questions_poser']);
      for (const nom of ['proposer', 'refuser', 'accepter']) {
        const r = await appeler('tools/call', { name: nom, arguments: nom === 'proposer' ? { demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS.slice(0, 2) } : { id: 'p1' } });
        assert.equal(r.error?.code, -32602, nom);
        assert.match(r.error.message, new RegExp(`outil « ${nom} » refusé : la conversation est en mode Discuter`));
      }
      const jeu = JSON.parse((await appeler('tools/call', { name: 'scenarios_jouer', arguments: { fonctionnalite: 'reserver-salle' } })).result.content[0].text);
      assert.equal(jeu.joues, 8, 'la lecture et les scénarios restent permis');
      assert.equal(existsSync(join(dossier, '.defar/propositions')) ? readdirSync(join(dossier, '.defar/propositions')).length : 0, 0, 'aucune proposition enregistrée');
      assert.equal(readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8'), avant);
    } finally {
      serveur.stdin.end();
    }
  });

  test('mode inconnu : le serveur refuse de démarrer', () => {
    const r = spawnSync(process.execPath, [join(racine, 'bin/assistant-mcp.js'), copie('mcp-mode-inconnu'), '--mode', 'ecrire'], { encoding: 'utf8' });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /--mode discuter\|proposer/);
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

// Scénarios joués par l'assistant (outil scenarios_jouer) : moteur de référence, scénarios tenus à
// l'écart cachés, état proposé joué avant acceptation.
describe('scénarios joués par l\'assistant', () => {
  const copieConges = (nom) => { const d = join(temporaire, nom); cpSync(join(racine, 'examples/conges'), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) }); return d; };

  test('tous les scénarios ordinaires, ceux d\'une fonctionnalité ou un seul ; les tenus à l\'écart ne sont ni joués ni nommés', async () => {
    const session = ouvrirSession(copieConges('jouer'), { catalogue: CATALOGUE });
    const tous = await session.jouerScenarios();
    assert.equal(tous.valide, true);
    assert.equal(tous.joues, 30);
    assert.equal(tous.tenusAEcart, undefined);
    assert.deepEqual(tous.echecs, []);
    assert.match(tous.bilan, /30 scénario\(s\) joué\(s\) sur le moteur de référence : 30 réussi\(s\), 0 en échec/);
    const holdouts = (await import('../src/execution/demarrage.js')).demarrer;
    const { essai } = await holdouts(join(racine, 'examples/conges'), { catalogue: CATALOGUE });
    for (const s of essai.scenarios.filter((x) => x.holdout)) {
      assert.ok(!tous.reussis.includes(s.id), `${s.id} ne doit pas être joué`);
      await assert.rejects(session.jouerScenarios({ scenario: s.id }), /scénario inconnu/);
    }
    assert.deepEqual((await session.jouerScenarios({ fonctionnalite: 'gerer-soldes' })).reussis, ['conges:tenir-les-soldes', 'conges:jours-feries']);
    assert.deepEqual((await session.jouerScenarios({ scenario: 'demande-nominale' })).reussis, ['conges:demande-nominale']);
    await assert.rejects(session.jouerScenarios({ fonctionnalite: 'inconnue' }), /aucun scénario/);
  });

  test('un échec donne le scénario, l\'étape et l\'écart ; une proposition en attente se joue avant acceptation', async () => {
    const session = ouvrirSession(copieConges('jouer-proposition'), { catalogue: CATALOGUE });
    const p = await session.proposer({
      demande: 'Vérifier qu\'un agent ne voit pas les soldes des autres', perimetre: [{ module: 'conges', fonctionnalite: 'gerer-soldes' }],
      operations: [{ op: 'ajouterScenario', module: 'conges', fonctionnalite: 'gerer-soldes', pourquoi: 'sonde',
        scenario: { id: 'sonde-solde', label: 'Awa modifie les droits de son solde', steps: [{ as: 'awa', update: 'solde-awa', with: { droits: 99 }, expect: { values: { droits: 99 } } }] } }],
    });
    assert.deepEqual(p.lignes[0].signalements, []);
    const bilan = await session.jouerScenarios({ proposition: p.id, scenario: 'sonde-solde' });
    assert.equal(bilan.proposition, p.id);
    assert.equal(bilan.joues, 1);
    assert.equal(bilan.echecs.length, 1);
    const [echec] = bilan.echecs;
    assert.equal(echec.scenario, 'conges:sonde-solde');
    assert.ok(echec.erreur || echec.etape, JSON.stringify(echec));
    assert.match(bilan.bilan, /✘ conges:sonde-solde/);
    // Rien n'a été écrit : le scénario n'existe pas dans le projet.
    await assert.rejects(session.jouerScenarios({ scenario: 'sonde-solde' }), /scénario inconnu/);
    await session.refuser(p.id);
    await assert.rejects(session.jouerScenarios({ proposition: p.id }), /est refusée/);
  });

  test('projet invalide : pas de jeu, les erreurs sont rendues', async () => {
    const session = ouvrirSession(copieConges('jouer-invalide'), { catalogue: CATALOGUE });
    const p = await session.proposer({ demande: 'x', perimetre: [{ module: 'conges' }], operations: [{ op: 'modifierAttribut', module: 'conges', entite: 'DemandeConge', attribut: 'statut', changements: { enum: 'Inconnue' }, pourquoi: 'x' }] });
    const bilan = await session.jouerScenarios({ proposition: p.id });
    assert.equal(bilan.valide, false);
    assert.ok(bilan.erreurs.length > 0 && bilan.erreurs[0].lieu);
  });

  test('le besoin lu par l\'IA ne nomme pas les tenus à l\'écart, et ses écritures génériques ne décident pas à la place de l\'analyste', async () => {
    const { creerOutils, executerOutil } = await import('../src/assistant/outils-mcp.js');
    const session = ouvrirSession(copieConges('besoin-assistant'), { catalogue: CATALOGUE });
    const outils = creerOutils(session, { decision: false });
    const lu = await executerOutil(outils, 'projet_lire', { fichier: 'requirements.json' });
    assert.doesNotMatch(lu.texte, /solde-cas-limites|jours-ouvres-cas-limites/, 'aucun nom de scénario tenu à l\'écart');
    assert.match(lu.resultat._tenusAEcart, /masquées/);
    const proposer = (operations) => executerOutil(outils, 'proposer', { demande: 'x', perimetre: [{ application: true }], operations: operations.map((o) => ({ ...o, pourquoi: 'x' })) });
    let r = await proposer([{ op: 'remplacer', fichier: 'requirements.json', chemin: '/assumptions/0/status', valeur: 'confirmed' }]);
    assert.ok(r.erreur && /seul l'analyste confirme/.test(r.texte), r.texte);
    r = await proposer([{ op: 'remplacer', fichier: 'requirements.json', chemin: '/requirements/1', valeur: lu.resultat.requirements[1] }]);
    assert.ok(r.erreur && /références masquées/.test(r.texte), r.texte);
    r = await proposer([{ op: 'ajouter', fichier: 'requirements.json', chemin: '/assumptions/-', valeur: { id: 'H99', text: 'Une hypothèse de plus.', origin: 'assistant', status: 'toConfirm' } }]);
    assert.equal(r.erreur, false, r.texte);
  });

  test('masquage des tenus à l\'écart et refus des opérations génériques sur les scénarios', async () => {
    const { masquerTenusAEcart, verifierPourAssistant } = await import('../src/assistant/scenarios.js');
    const fichier = 'modules/conges/features/saisir-demandes/scenarios.json';
    const contenu = JSON.parse(readFileSync(join(racine, 'examples/conges', fichier), 'utf8'));
    const vu = masquerTenusAEcart(fichier, contenu);
    assert.ok(vu.scenarios.every((s) => !s.holdout));
    assert.ok(vu.scenarios.length < contenu.scenarios.length);
    assert.match(vu._tenusAEcart, /masqués/);
    assert.doesNotMatch(vu._tenusAEcart, /\d/, 'pas de nombre');
    assert.equal(masquerTenusAEcart('modules/conges/domain.json', contenu), contenu);
    assert.throws(() => verifierPourAssistant({ operations: [{ op: 'remplacer', fichier, chemin: '', valeur: {} }] }), /ajouterScenario/);
    verifierPourAssistant({ operations: [{ op: 'ajouter', fichier: 'modules/conges/notifications.json', chemin: '/notifications/x', valeur: {} }] });
  });
});

describe('rien ne fuit des scénarios tenus à l\'écart', () => {
  // gestion-salles : creneaux-qui-se-suivent et reservations-closes-ne-bloquent-pas (reserver-salle) sont tenus à l'écart.
  const TENU = 'creneaux-qui-se-suivent';
  const LIBELLE = /Deux créneaux qui se suivent|libère son créneau/;

  test('une étape ne s\'ajoute pas à un scénario tenu à l\'écart : refus identique à un scénario inconnu', async () => {
    const { verifierPourAssistant } = await import('../src/assistant/scenarios.js');
    const { espace } = ouvrirSession(copie('fuite-etape'), { catalogue: CATALOGUE });
    const etape = (scenario) => ({ operations: [{ op: 'ajouterEtape', module: 'reservations', scenario, etape: { as: 'awa', list: 'Reservation' } }] });
    const message = (scenario) => { try { verifierPourAssistant(etape(scenario), espace); return null; } catch (e) { return e.message.replace(scenario, 'X'); } };
    assert.ok(message(TENU));
    let inconnu;
    try { appliquerOperations(espace, etape('inexistant').operations); } catch (e) { inconnu = e.message.replace('inexistant', 'X'); }
    assert.equal(message(TENU), inconnu);
    verifierPourAssistant(etape('reservation-nominale'), espace);
    assert.throws(() => verifierPourAssistant({ operations: [{ op: 'ajouterScenario', module: 'reservations', fonctionnalite: 'reserver-salle', scenario: { id: 'x', holdout: true, steps: [{}] } }] }, espace), /tenu à l'écart/);
  });

  test('un renommage ou une suppression qui touche un scénario tenu à l\'écart ne le montre pas', async () => {
    const { masquerProposition, masquerAnomalies } = await import('../src/assistant/scenarios.js');
    const session = ouvrirSession(copie('fuite-renommage'), { catalogue: CATALOGUE });
    const renommage = { op: 'renommer', module: 'reservations', genre: 'membre', entite: 'Reservation', ancien: 'objet', nouveau: 'intitule' };
    const p = await session.proposer({ demande: 'x', perimetre: [{ module: 'reservations' }], operations: [{ ...renommage, pourquoi: 'x' }] });
    assert.match(JSON.stringify(p), LIBELLE, 'la proposition brute (studio) montre tout');
    const { espace: apres } = appliquerOperations(session.espace, [renommage]);
    const vue = masquerProposition(p, session.espace, apres);
    const texte = JSON.stringify(vue);
    assert.doesNotMatch(texte, LIBELLE);
    assert.doesNotMatch(texte, /reserver-salle\/scenarios\.json \/scenarios\/[45]\//);
    assert.match(vue.lignes[0].changements[0].resume, /et des scénarios tenus à l'écart/);
    const suppression = { op: 'supprimerAttribut', module: 'reservations', entite: 'Reservation', attribut: 'objet' };
    const q = await session.proposer({ demande: 'x', perimetre: [{ module: 'reservations' }], operations: [{ ...suppression, pourquoi: 'x' }] });
    const { espace: sans } = appliquerOperations(session.espace, [suppression]);
    const vueQ = masquerProposition(q, session.espace, sans);
    assert.doesNotMatch(JSON.stringify(vueQ), LIBELLE);
    assert.equal(vueQ.introduites.filter((a) => a.code === 'scenario-tenu-a-ecart').length, 1, 'une seule mention, sans nombre');
    const { anomalies } = await (await import('../src/espace.js')).validerEspace(sans);
    assert.doesNotMatch(JSON.stringify(masquerAnomalies(anomalies, sans)), /scenarios\/[45]\//);
  });
});

describe('périmètre des nouvelles opérations', () => {
  const espace = (() => { const d = copie('perimetre'); return ouvrirSession(d, { catalogue: CATALOGUE }).espace; })();
  test('un écran, une règle ou un scénario désigné par son nom est rattaché à sa fonctionnalité', () => {
    assert.deepEqual(cibleDe({ op: 'ajouterComposant', module: 'reservations', ecran: 'salle-list' }, espace), { module: 'reservations', fonctionnalite: 'gerer-salles' });
    assert.deepEqual(cibleDe({ op: 'modifierRegle', module: 'reservations', regle: 'capaciteMax' }, espace), { module: 'reservations', regle: 'capaciteMax', fonctionnalite: 'reserver-salle' });
    assert.deepEqual(cibleDe({ op: 'ajouterPersona', persona: 'x' }), { module: null, fichier: 'trial.json' });
    assert.deepEqual(cibleDe({ op: 'ajouterGroupeMenu', groupe: 'x' }), { module: null, fichier: 'app.json' });
    assert.deepEqual(cibleDe({ op: 'modifierDroits', module: 'reservations', role: 'directeur', entite: 'Salle' }), { module: 'reservations', entite: 'Salle', role: 'directeur' });
    assert.ok(dansPerimetre({ op: 'retirerComposant', module: 'reservations', ecran: 'salle-list', composant: '/content/0' }, [{ module: 'reservations', fonctionnalite: 'gerer-salles' }], espace));
    assert.ok(!dansPerimetre({ op: 'retirerComposant', module: 'reservations', ecran: 'salle-list', composant: '/content/0' }, [{ module: 'reservations', fonctionnalite: 'reserver-salle' }], espace));
    assert.ok(!dansPerimetre({ op: 'modifierDroits', module: 'reservations', role: 'directeur', entite: 'Salle' }, [{ module: 'reservations', entite: 'Salle' }]), 'les droits demandent le rôle dans le périmètre');
  });
});
