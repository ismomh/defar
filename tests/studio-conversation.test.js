// Studio : conversation avec l'assistant par un moteur remplaçable (simulé, api sur un faux serveur,
// claude-code sur une fausse commande), de bout en bout jusqu'à la publication d'un brouillon ; limites
// (une conversation à la fois, durée, coût, arrêt).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { creerMoteurIA, MOTEURS } from '../src/assistant/moteurs/index.js';
import { moteurApi, coutUsage } from '../src/assistant/moteurs/api.js';
import { scriptParDefaut } from '../src/assistant/moteurs/simule.js';
import { argumentsClaude, lireLigneStream, moteurClaudeCode } from '../src/assistant/moteurs/claude-code.js';
import { CONSIGNE_DISCUTER, CONSIGNE_SYSTEME, consigneSysteme, messageAnalyste } from '../src/assistant/moteurs/consigne.js';
import { ouvrirSession } from '../src/assistant/outils.js';
import { creerOutils, executerOutil, OUTILS_QUI_ECRIVENT, refusModeDiscuter, verifierMode } from '../src/assistant/outils-mcp.js';
import { DEMANDE, PERIMETRE, OPERATIONS, SCRIPT_ASSISTANT } from './studio-exemple.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-conversation-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = (nom) => {
  const d = join(temporaire, nom, 'projet');
  cpSync(join(racine, 'examples/gestion-salles'), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));

async function ouvrir(nom, options = {}) {
  const dossier = copie(nom);
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, ...options });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(studio.base + chemin, { method: methode, headers: { 'x-defar-jeton': studio.jeton, ...(corps !== undefined ? { 'content-type': 'application/json' } : {}) }, body: corps !== undefined ? JSON.stringify(corps) : undefined });
    return { status: r.status, corps: await r.json().catch(() => null) };
  };
  return { dossier, studio, appeler };
}

const SCRIPT = SCRIPT_ASSISTANT;

describe('moteurs d\'IA', () => {
  test('choix du moteur par son nom, et disponibilité', async () => {
    assert.deepEqual(Object.keys(MOTEURS), ['claude-code', 'api', 'simule']);
    assert.equal(creerMoteurIA('simulé').nom, 'simule');
    assert.throws(() => creerMoteurIA('inconnu'), /moteur inconnu/);
    assert.deepEqual(await moteurApi({ cle: '' }).disponibilite(), { disponible: false, raison: 'aucune clé : définissez ANTHROPIC_API_KEY' });
    const absent = await moteurClaudeCode({ commande: join(temporaire, 'pas-de-claude') }).disponibilite();
    assert.equal(absent.disponible, false);
    assert.equal(coutUsage('claude-opus-5-5', { input_tokens: 1e6, output_tokens: 1e5, cache_read_input_tokens: 1e6 }), 4 + 2 + 0.4);
    assert.equal(coutUsage('modele-inconnu', { input_tokens: 10 }), null);
  });

  test('claude-code : arguments du pilote, lecture de la sortie stream-json', () => {
    const args = argumentsClaude({ message: 'm', configMcp: '/x/mcp.json', coutMax: 2, modele: 'sonnet' });
    for (const attendu of ['--strict-mcp-config', 'stream-json', '--verbose']) assert.ok(args.includes(attendu), attendu);
    assert.equal(args[args.indexOf('--allowedTools') + 1], 'mcp__defar__*');
    assert.equal(args[args.indexOf('--tools') + 1], '', 'aucun outil intégré');
    assert.equal(args[args.indexOf('--max-budget-usd') + 1], '2');
    const evenements = [];
    const etat = { appels: new Map() };
    const lignes = [
      { type: 'system', subtype: 'init', model: 'claude-x', tools: ['mcp__defar__proposer', 'Read'], mcp_servers: [{ name: 'defar', status: 'connected' }] },
      { type: 'assistant', message: { content: [{ type: 'text', text: 'Je lis.' }, { type: 'tool_use', id: 't1', name: 'mcp__defar__proposer', input: { operations: [{ op: 'ajouterAttribut' }] } }] } },
      { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: [{ type: 'text', text: JSON.stringify({ id: 'p1', lignes: [{}], valide: true, introduites: [] }) }] }] } },
      { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't2', name: 'mcp__defar__questions_poser', input: { questions: [{ question: 'Un exemple ?' }] } }] } },
      { type: 'result', subtype: 'success', result: 'Fini.', total_cost_usd: 0.42, num_turns: 3 },
    ];
    let fin = null;
    for (const l of lignes) fin = lireLigneStream(JSON.stringify(l), etat, (e) => evenements.push(e))?.fin ?? fin;
    assert.deepEqual(evenements.map((e) => e.type), ['info', 'texte', 'outil', 'resultat', 'outil', 'questions', 'cout']);
    assert.equal(evenements[2].outil, 'proposer');
    assert.equal(evenements[3].resume, 'proposition p1 : 1 ligne(s), valide');
    assert.deepEqual(fin, { reponse: 'Fini.', cout: 0.42, tours: 3, erreur: null, sousType: 'success', duree: null });
  });
});

describe('conversation dans le studio', () => {
  test('moteur simulé de bout en bout : demande → proposition → acceptation dans un brouillon → essai → publication', async () => {
    const { dossier, studio, appeler } = await ouvrir('bout-en-bout', { moteur: 'simule', optionsMoteur: { script: (demande) => (demande === DEMANDE ? SCRIPT : scriptParDefaut(demande)) } });
    try {
      const moteur = await appeler('GET', '/api/moteur');
      assert.equal(moteur.corps.nom, 'simule');
      assert.equal(moteur.corps.disponible, true);

      const lancee = await appeler('POST', '/api/conversation', { demande: DEMANDE });
      assert.equal(lancee.status, 202, JSON.stringify(lancee.corps));
      assert.equal(lancee.corps.conversation.statut, 'en cours');
      const fiche = await studio.conversations.attendre();
      assert.equal(fiche.statut, 'terminée', fiche.erreur);
      const c = (await appeler('GET', '/api/conversation')).corps.conversation;
      assert.equal(c.reponse, SCRIPT.at(-1).reponse);
      assert.deepEqual(c.propositions, ['p1']);
      assert.equal(c.questions[0].question, SCRIPT[5].questions[0].question);
      assert.equal(c.cout, 0.02);
      const outils = c.evenements.filter((e) => e.type === 'outil').map((e) => e.outil);
      assert.deepEqual(outils, ['projet_resume', 'proposer', 'scenarios_jouer', 'questions_poser']);
      assert.ok(c.evenements.some((e) => e.type === 'resultat' && /proposition p1 : 5 ligne\(s\), valide/.test(e.resume)));
      assert.ok(existsSync(join(dossier, '.defar/conversations/c1.json')), 'la conversation est tracée');

      // La proposition de l'IA, avec ses vues métier.
      const p = (await appeler('GET', '/api/propositions/p1')).corps;
      assert.equal(p.source, 'assistant');
      assert.deepEqual(p.preparee, { sur: 'projet' });
      const vues = (await appeler('GET', '/api/propositions/p1/vues')).corps;
      assert.deepEqual(vues.entites.map((e) => [e.entite, e.nature]), [['Reservation', 'modification'], ['MotifRejet', 'ajout']]);
      assert.equal(vues.entites[0].relations.find((r) => r.nom === 'motifRejet').marque, 'ajout');
      assert.equal(vues.workflows[0].transitions.find((t) => t.id === 'rejeter').marque, 'modification');
      assert.match(vues.workflows[0].apres, /\*Soumise => \*!Rejetée : Rejeter/);
      assert.deepEqual(vues.ecrans.map((e) => [e.ecran, e.composants.map((c) => c.nature)]), [['reservation-validation', ['ajout']]]);
      assert.match(vues.ecrans[0].apres, /<span class="w-libelle">Motif de rejet<\/span>/);
      assert.deepEqual(vues.droits, [], 'la proposition ne touche aucun droit');

      // Acceptation dans un brouillon : le projet n'est pas touché.
      const domaineAvant = readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8');
      const acc = await appeler('POST', '/api/propositions/p1/accepter', { indices: [0, 1, 2, 3], brouillon: true });
      assert.equal(acc.status, 200, JSON.stringify(acc.corps));
      assert.equal(acc.corps.cible, 'brouillon');
      assert.equal(acc.corps.brouillon, 'b1');
      assert.equal(readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8'), domaineAvant, 'le projet est intact');
      assert.ok(lireJson(join(dossier, '.defar/brouillon/projet/modules/reservations/domain.json')).entities.MotifRejet);
      assert.ok(acc.corps.proposition.vues.entites.length, 'les vues sont figées à la décision');
      const projet = (await appeler('GET', '/api/projet')).corps;
      assert.equal(projet.cible, 'brouillon');
      assert.deepEqual(projet.brouillon.propositions, ['p1']);
      assert.ok((await appeler('GET', '/api/modele/index')).corps.modules[0].entites.some((e) => e.nom === 'MotifRejet'), 'le studio montre le brouillon');

      // Le brouillon s'essaie : scénarios joués sur lui.
      const besoin = (await appeler('POST', '/api/scenarios/jouer', {})).corps;
      assert.equal(besoin.joue.valide, true);
      // Rendre le motif obligatoire au rejet casse les deux scénarios de rejet existants : c'est ce que
      // l'essai du brouillon doit montrer avant publication (les scénarios ne bloquent pas la publication).
      const rouges = besoin.scenarios.filter((s) => s.ok === false);
      assert.deepEqual(rouges.map((s) => s.id).sort(), ['reservations:refus-du-chef-de-service', 'reservations:rejet-par-le-gestionnaire']);
      assert.match(rouges[0].ecarts[0], /« Motif de rejet » est obligatoire pour « Rejeter »/);
      assert.ok(besoin.scenarios.filter((s) => s.ok === true).length >= 10);
      const b = (await appeler('GET', '/api/brouillon')).corps;
      assert.equal(b.ouvert.id, 'b1');
      assert.equal(b.validation.erreurs, 0);
      assert.ok(b.changements.some((x) => /Motif de rejet/.test(x.resume)));

      // Une nouvelle demande se prépare sur le brouillon.
      const suite = await appeler('POST', '/api/conversation', { demande: 'Ajoute aussi une note', suite: true });
      assert.equal(suite.status, 202);
      const f2 = await studio.conversations.attendre();
      assert.equal(f2.suite, 'c1');
      assert.equal(f2.cible, 'brouillon');
      assert.deepEqual(f2.propositions, ['p2']);
      assert.deepEqual((await appeler('GET', '/api/propositions/p2')).corps.preparee, { sur: 'brouillon', brouillon: 'b1' });
      await appeler('POST', '/api/propositions/p2/refuser', {});

      // Publication : écriture dans le projet, revalidée, tracée.
      const pub = await appeler('POST', '/api/brouillon/publier', {});
      assert.equal(pub.status, 200, JSON.stringify(pub.corps));
      assert.ok(pub.corps.ecrits.includes('modules/reservations/domain.json'));
      assert.ok(lireJson(join(dossier, 'modules/reservations/domain.json')).entities.MotifRejet, 'publié dans le projet');
      assert.ok(!existsSync(join(dossier, '.defar/brouillon')));
      assert.equal(lireJson(join(dossier, '.defar/brouillons/b1.json')).statut, 'publié');
      assert.equal((await appeler('GET', '/api/propositions/p1')).corps.decision.publication.statut, 'publié');
      assert.equal((await appeler('GET', '/api/projet')).corps.cible, 'projet');
      assert.equal((await appeler('GET', '/api/projet')).corps.validation.valide, true);
    } finally { await studio.fermer(); }
  });

  test('brouillon abandonné : rien n\'est écrit ; publication refusée si le projet a changé entre-temps', async () => {
    const { dossier, studio, appeler } = await ouvrir('abandon', { moteur: 'simule' });
    try {
      const domaineAvant = readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8');
      const p1 = (await appeler('POST', '/api/propositions', { demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS.slice(0, 2) })).corps.id;
      assert.equal((await appeler('POST', `/api/propositions/${p1}/accepter`, { brouillon: true })).status, 200);
      assert.equal((await appeler('POST', '/api/brouillon/ouvrir', {})).status, 400, 'un seul brouillon à la fois');
      const ab = await appeler('POST', '/api/brouillon/abandonner', { motif: 'pas maintenant' });
      assert.equal(ab.corps.statut, 'abandonné');
      assert.equal(readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8'), domaineAvant);
      assert.equal((await appeler('GET', `/api/propositions/${p1}`)).corps.decision.publication.statut, 'abandonné');
      assert.deepEqual((await appeler('GET', '/api/brouillon')).corps.historique.map((x) => [x.id, x.statut]), [['b1', 'abandonné']]);

      // Brouillon b2 ouvert, puis le projet est modifié à la main : publication refusée.
      assert.equal((await appeler('POST', '/api/brouillon/ouvrir', { nom: 'Essai' })).corps.id, 'b2');
      const app = lireJson(join(dossier, 'app.json'));
      writeFileSync(join(dossier, 'app.json'), JSON.stringify({ ...app, description: 'changée hors du brouillon' }));
      const refus = await appeler('POST', '/api/brouillon/publier', {});
      assert.equal(refus.status, 400);
      assert.match(refus.corps.erreur, /a changé depuis l'ouverture du brouillon/);
    } finally { await studio.fermer(); }
  });

  test('une conversation à la fois ; arrêt par l\'analyste ; durée et coût maximaux', async () => {
    const lent = [{ outil: 'projet_resume', entree: {} }, { attente: 5000 }, { reponse: 'jamais' }];
    const { studio, appeler } = await ouvrir('limites', { moteur: 'simule', optionsMoteur: { script: lent } });
    try {
      assert.equal((await appeler('POST', '/api/conversation', { demande: '' })).status, 400);
      assert.equal((await appeler('POST', '/api/conversation', { demande: 'lente' })).status, 202);
      const deuxieme = await appeler('POST', '/api/conversation', { demande: 'encore' });
      assert.equal(deuxieme.status, 409);
      assert.match(deuxieme.corps.erreur, /déjà en cours/);
      await appeler('POST', '/api/conversation/arreter', {});
      const f = await studio.conversations.attendre();
      assert.equal(f.statut, 'arrêtée');
      assert.equal(f.erreur, 'arrêtée par l\'analyste');
    } finally { await studio.fermer(); }

    const duree = await ouvrir('duree', { moteur: 'simule', optionsMoteur: { script: lent }, limites: { dureeMax: 0.2 } });
    try {
      await duree.appeler('POST', '/api/conversation', { demande: 'lente' });
      const f = await duree.studio.conversations.attendre();
      assert.equal(f.statut, 'arrêtée');
      assert.match(f.erreur, /durée maximale atteinte/);
    } finally { await duree.studio.fermer(); }

    const cher = [{ cout: 0.5 }, { cout: 1 }, { attente: 5000 }, { reponse: 'jamais' }];
    const cout = await ouvrir('cout', { moteur: 'simule', optionsMoteur: { script: cher }, limites: { coutMax: 1 } });
    try {
      await cout.appeler('POST', '/api/conversation', { demande: 'chère' });
      const f = await cout.studio.conversations.attendre();
      assert.equal(f.statut, 'arrêtée');
      assert.match(f.erreur, /coût maximal atteint \(1\.50 USD sur 1\)/);
    } finally { await cout.studio.fermer(); }
  });

  test('moteur indisponible : la conversation est refusée avec la raison', async () => {
    const { studio, appeler } = await ouvrir('indisponible', { moteur: 'api', optionsMoteur: { cle: '' } });
    try {
      const m = (await appeler('GET', '/api/moteur')).corps;
      assert.equal(m.disponible, false);
      const r = await appeler('POST', '/api/conversation', { demande: 'x' });
      assert.equal(r.status, 503);
      assert.match(r.corps.erreur, /ANTHROPIC_API_KEY/);
    } finally { await studio.fermer(); }
  });

  test('moteur api : boucle d\'outils contre un faux serveur de l\'API Messages, coût calculé', async () => {
    const requetes = [];
    const faux = createServer(async (req, res) => {
      let corps = '';
      for await (const m of req) corps += m;
      const r = JSON.parse(corps);
      requetes.push({ entetes: req.headers, corps: r });
      const premier = requetes.length === 1;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(premier
        ? { model: r.model, stop_reason: 'tool_use', usage: { input_tokens: 1000, output_tokens: 100 }, content: [{ type: 'text', text: 'Je lis le projet.' }, { type: 'tool_use', id: 'u1', name: 'projet_resume', input: {} }] }
        : { model: r.model, stop_reason: 'end_turn', usage: { input_tokens: 2000, output_tokens: 50 }, content: [{ type: 'text', text: 'Rien à proposer.' }] }));
    });
    await new Promise((ok) => faux.listen(0, '127.0.0.1', ok));
    const base = `http://127.0.0.1:${faux.address().port}`;
    const { studio, appeler } = await ouvrir('api', { moteur: 'api', optionsMoteur: { cle: 'cle-de-test', base, modele: 'claude-opus-5-5' } });
    try {
      assert.equal((await appeler('POST', '/api/conversation', { demande: 'Que contient le projet ?' })).status, 202);
      const f = await studio.conversations.attendre();
      assert.equal(f.statut, 'terminée', f.erreur);
      assert.equal(f.reponse, 'Rien à proposer.');
      assert.equal(f.tours, 2);
      assert.ok(Math.abs(f.cout - ((3000 * 4 + 150 * 20) / 1e6)) < 1e-12);
      assert.equal(requetes[0].entetes['x-api-key'], 'cle-de-test');
      assert.equal(requetes[0].corps.model, 'claude-opus-5-5');
      assert.ok(requetes[0].corps.tools.some((t) => t.name === 'proposer'));
      assert.ok(!requetes[0].corps.tools.some((t) => t.name === 'accepter'), 'le moteur n\'a pas l\'outil accepter');
      const retour = requetes[1].corps.messages.at(-1).content[0];
      assert.equal(retour.type, 'tool_result');
      assert.equal(retour.tool_use_id, 'u1');
      assert.ok(JSON.parse(retour.content).modules.reservations);
    } finally {
      await studio.fermer();
      await new Promise((ok) => faux.close(ok));
    }
  });

  test('moteur claude-code : une fausse commande « claude » qui écrit du stream-json', async () => {
    const faux = join(temporaire, 'faux-claude.mjs');
    writeFileSync(faux, `#!/usr/bin/env node
if (process.argv.includes('--version')) { console.log('0.0.0 (faux)'); process.exit(0); }
const a = process.argv;
const config = JSON.parse(require('node:fs').readFileSync(a[a.indexOf('--mcp-config') + 1], 'utf8'));
const ecrire = (o) => console.log(JSON.stringify(o));
ecrire({ type: 'system', subtype: 'init', model: 'faux', tools: ['mcp__defar__proposer'], mcp_servers: [{ name: 'defar', status: config.mcpServers.defar.args.includes('--sans-decision') ? 'connected' : 'mal configuré' }] });
ecrire({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'mcp__defar__projet_resume', input: {} }] } });
ecrire({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: '{}' }] } });
ecrire({ type: 'result', subtype: 'success', result: 'Réponse du faux Claude.', total_cost_usd: 0.07, num_turns: 2 });
`.replace("require('node:fs')", "(await import('node:fs'))"));
    chmodSync(faux, 0o755);
    const { studio, appeler } = await ouvrir('claude-code', { moteur: 'claude-code', optionsMoteur: { commande: faux } });
    try {
      assert.equal((await appeler('GET', '/api/moteur')).corps.disponible, true);
      assert.equal((await appeler('POST', '/api/conversation', { demande: 'Bonjour' })).status, 202);
      const f = await studio.conversations.attendre();
      assert.equal(f.statut, 'terminée', f.erreur);
      assert.equal(f.reponse, 'Réponse du faux Claude.');
      assert.equal(f.cout, 0.07);
      assert.match(f.evenements[0].texte, /defar \(connected\)/, 'le serveur MCP est lancé sans l\'outil accepter');
      assert.deepEqual(f.evenements.filter((e) => e.type === 'outil').map((e) => e.outil), ['projet_resume']);
    } finally { await studio.fermer(); }
  });
});


// Modes Discuter et Proposer (docs/assistant.md) : en mode Discuter, le serveur ne sert à l'IA aucun outil
// qui écrit et refuse leur appel, pour chaque moteur ; une suite peut passer de Discuter à Proposer.
describe('modes Discuter et Proposer', () => {
  const propositionsDe = (dossier) => (existsSync(join(dossier, '.defar/propositions')) ? readdirSync(join(dossier, '.defar/propositions')).filter((f) => f.endsWith('.json')) : []);

  test('outils : en mode Discuter, ni proposer, ni refuser, ni accepter ; leur appel est refusé', async () => {
    const dossier = copie('outils-discuter');
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
    const proposer = creerOutils(session, { decision: false });
    assert.equal(proposer.mode, 'proposer');
    assert.ok(proposer.some((o) => o.name === 'proposer') && proposer.some((o) => o.name === 'refuser'));
    const discuter = creerOutils(session, { decision: true, mode: 'discuter' });
    assert.equal(discuter.mode, 'discuter');
    assert.deepEqual(discuter.filter((o) => OUTILS_QUI_ECRIVENT.includes(o.name)), []);
    assert.deepEqual(discuter.map((o) => o.name), ['projet_resume', 'projet_fichiers', 'projet_lire', 'element_lire', 'catalogue_resume', 'catalogue_lire', 'reference_lire', 'projet_valider', 'scenarios_jouer', 'questions_poser']);
    const r = await executerOutil(discuter, 'proposer', { demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS.slice(0, 1) });
    assert.equal(r.erreur, true);
    assert.equal(r.refuse, true);
    assert.equal(r.texte, refusModeDiscuter('proposer'));
    assert.match((await executerOutil(discuter, 'inventé', {})).texte, /^outil inconnu/);
    assert.deepEqual(propositionsDe(dossier), []);
    assert.throws(() => creerOutils(session, { mode: 'ecrire' }), TypeError);
    assert.equal(verifierMode(undefined), 'proposer');
    assert.throws(() => verifierMode('tout'), /mode inconnu/);
  });

  test('consigne et message selon le mode', () => {
    assert.equal(consigneSysteme('discuter'), CONSIGNE_DISCUTER);
    assert.equal(consigneSysteme(), CONSIGNE_SYSTEME);
    assert.match(CONSIGNE_DISCUTER, /mode Discuter/);
    const m = messageAnalyste({ demande: 'Qui valide ?', mode: 'discuter', element: { texte: 'l\'entité « Réservation »' } });
    assert.match(m, /Mode Discuter : répondez sans rien proposer ni modifier\.\nQuestion de l'analyste : Qui valide \?\nÉlément visé par l'analyste : l'entité « Réservation »\. La question porte d'abord sur lui\.$/);
    const suite = messageAnalyste({ demande: 'Faites-le', suite: { demande: 'Qui valide ?', reponse: 'Le gestionnaire.', mode: 'discuter' } });
    assert.match(suite, /^Conversation précédente \(mode Discuter\) :/);
    assert.match(suite, /Mode Proposer : l'analyste vous demande maintenant de préparer les propositions\.\nDemande de l'analyste : Faites-le$/);
  });

  test('API : mode gardé dans la fiche, mode inconnu refusé, modes servis avec ce qu\'ils font', async () => {
    const { studio, appeler } = await ouvrir('api-modes', { moteur: 'simule' });
    try {
      const m = (await appeler('GET', '/api/moteur')).corps;
      assert.deepEqual(m.modes, [
        { mode: 'discuter', libelle: 'Discuter', aide: 'Discuter : questions et explications, aucune modification' },
        { mode: 'proposer', libelle: 'Proposer', aide: 'Proposer : l\'assistant prépare des changements que vous relirez' },
      ]);
      const refus = await appeler('POST', '/api/conversation', { demande: 'x', mode: 'ecrire' });
      assert.equal(refus.status, 400);
      assert.match(refus.corps.erreur, /mode inconnu/);
      assert.equal((await appeler('GET', '/api/conversation')).corps.conversation, null, 'rien n\'est lancé');
      const r = await appeler('POST', '/api/conversation', { demande: 'Que contient le projet ?', mode: 'discuter' });
      assert.equal(r.status, 202);
      assert.equal(r.corps.conversation.mode, 'discuter');
      const f = await studio.conversations.attendre();
      assert.equal(f.statut, 'terminée', f.erreur);
      assert.match(f.reponse, /mode Discuter : le projet compte 1 module\(s\) et 3 entité\(s\) \(Type de salle, Salle, Réservation\)\. Rien n'a été proposé ni modifié\./);
      // Sans mode : « proposer », comme avant.
      assert.equal((await appeler('POST', '/api/conversation', { demande: 'Ajoutez des observations' })).corps.conversation.mode, 'proposer');
      const g = await studio.conversations.attendre();
      assert.equal(g.propositions.length, 1);
      assert.deepEqual(studio.conversations.lister().map((c) => c.mode), ['proposer', 'discuter']);
    } finally { await studio.fermer(); }
  });

  test('moteur simulé : une proposition scriptée en mode Discuter est refusée ; la suite en mode Proposer l\'enregistre', async () => {
    const messages = [];
    // Le script de l'exemple, qui joue ensuite les scénarios sur la proposition s'il y en a une (sinon sur le projet).
    const etapes = SCRIPT.map((e) => (e.outil === 'scenarios_jouer' ? { outil: 'scenarios_jouer', entree: (r) => (r.proposer ? { proposition: r.proposer.id } : {}) } : e));
    const script = (demande, contexte) => { messages.push(contexte); return etapes; };
    const { dossier, studio, appeler } = await ouvrir('simule-discuter', { moteur: 'simule', optionsMoteur: { script } });
    const avant = readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8');
    try {
      assert.equal((await appeler('POST', '/api/conversation', { demande: 'Comment rejette-t-on une réservation ?', mode: 'discuter' })).status, 202);
      const f = await studio.conversations.attendre();
      assert.equal(f.statut, 'terminée', f.erreur);
      assert.equal(f.mode, 'discuter');
      assert.deepEqual(f.propositions, []);
      const refus = f.evenements.find((e) => e.type === 'resultat' && e.outil === 'proposer');
      assert.equal(refus.erreur, true);
      assert.match(refus.resume, /outil « proposer » refusé : la conversation est en mode Discuter/);
      assert.deepEqual(propositionsDe(dossier), []);
      assert.deepEqual((await appeler('GET', '/api/propositions')).corps, []);
      assert.equal(readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8'), avant);
      assert.equal(messages[0].mode, 'discuter');
      // Passer de Discuter à Proposer dans la conversation en cours : la suite change de mode.
      assert.equal((await appeler('POST', '/api/conversation', { demande: 'Préparez-le', suite: true, mode: 'proposer' })).status, 202);
      const g = await studio.conversations.attendre();
      assert.equal(g.statut, 'terminée', g.erreur);
      assert.equal(g.mode, 'proposer');
      assert.equal(g.suite, f.id);
      assert.deepEqual(g.propositions, ['p1']);
      assert.match(messages[1].message, /^Conversation précédente \(mode Discuter\) :\n- Demande de l'analyste : Comment rejette-t-on une réservation \?/);
      assert.equal(lireJson(join(dossier, '.defar/conversations/c1.json')).mode, 'discuter', 'le mode reste dans la fiche tracée');
    } finally { await studio.fermer(); }
  });

  test('une proposition faite à côté pendant la conversation (autre processus, même source) n\'entre pas dans sa fiche', async () => {
    // Discuter : le moteur attend ; pendant ce temps une autre session (serveur MCP lancé à part, plugin)
    // propose dans le même registre avec la source « assistant ».
    let etapes = [{ attente: 1500 }, { reponse: 'Seul le responsable des salles peut rejeter.' }];
    const { dossier, studio, appeler } = await ouvrir('discuter-a-cote', { moteur: 'simule', optionsMoteur: { script: () => etapes } });
    try {
      assert.equal((await appeler('POST', '/api/conversation', { demande: 'Qui peut rejeter une réservation ?', mode: 'discuter' })).status, 202);
      const aCote = await ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true }).proposer({ demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS });
      assert.equal(aCote.id, 'p1');
      const f = await studio.conversations.attendre();
      assert.equal(f.statut, 'terminée', f.erreur);
      assert.deepEqual(f.propositions, [], 'mode Discuter : aucune proposition dans la fiche');
      assert.deepEqual((await appeler('GET', '/api/conversation')).corps.conversation.propositions, []);
      assert.deepEqual(lireJson(join(dossier, '.defar/conversations/c1.json')).propositions, []);
      // Proposer : la fiche ne garde que la proposition de sa conversation, pas celle faite à côté.
      etapes = [{ attente: 1500 }, ...SCRIPT];
      assert.equal((await appeler('POST', '/api/conversation', { demande: DEMANDE, mode: 'proposer' })).status, 202);
      const autre = await ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true }).proposer({ demande: 'à côté', perimetre: PERIMETRE, operations: OPERATIONS });
      const g = await studio.conversations.attendre();
      assert.equal(g.statut, 'terminée', g.erreur);
      assert.equal(g.propositions.length, 1);
      assert.ok(!g.propositions.includes(autre.id), 'la proposition faite à côté n\'est pas attribuée');
      assert.equal(lireJson(join(dossier, `.defar/propositions/${g.propositions[0]}.json`)).conversation, g.id, 'la proposition garde sa conversation');
    } finally { await studio.fermer(); }
  });

  test('moteur api (faux client) : outils d\'écriture absents de la requête, appel de proposer refusé', async () => {
    const requetes = [];
    const faux = createServer(async (req, res) => {
      let corps = '';
      for await (const m of req) corps += m;
      const r = JSON.parse(corps);
      requetes.push(r);
      res.writeHead(200, { 'content-type': 'application/json' });
      // Le faux modèle tente quand même de proposer (et de refuser), comme s'il ignorait la consigne.
      res.end(JSON.stringify(requetes.length === 1
        ? { model: r.model, stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 10 }, content: [
          { type: 'tool_use', id: 'u1', name: 'proposer', input: { demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS.slice(0, 2) } },
          { type: 'tool_use', id: 'u2', name: 'refuser', input: { id: 'p1' } },
          { type: 'tool_use', id: 'u3', name: 'projet_resume', input: {} },
        ] }
        : { model: r.model, stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 }, content: [{ type: 'text', text: 'Le gestionnaire valide.' }] }));
    });
    await new Promise((ok) => faux.listen(0, '127.0.0.1', ok));
    const base = `http://127.0.0.1:${faux.address().port}`;
    const { dossier, studio, appeler } = await ouvrir('api-discuter', { moteur: 'api', optionsMoteur: { cle: 'cle-de-test', base } });
    try {
      assert.equal((await appeler('POST', '/api/conversation', { demande: 'Qui valide une réservation ?', mode: 'discuter' })).status, 202);
      const f = await studio.conversations.attendre();
      assert.equal(f.statut, 'terminée', f.erreur);
      assert.equal(f.reponse, 'Le gestionnaire valide.');
      const noms = requetes[0].tools.map((t) => t.name);
      for (const n of OUTILS_QUI_ECRIVENT) assert.ok(!noms.includes(n), `${n} n'est pas servi`);
      assert.ok(noms.includes('projet_resume') && noms.includes('questions_poser'));
      assert.equal(requetes[0].system[0].text, CONSIGNE_DISCUTER);
      assert.match(requetes[0].messages[0].content, /^Mode Discuter : répondez sans rien proposer ni modifier\.\nQuestion de l'analyste : Qui valide une réservation \?$/);
      const resultats = requetes[1].messages.at(-1).content;
      assert.deepEqual(resultats.map((x) => [x.tool_use_id, x.is_error ?? false]), [['u1', true], ['u2', true], ['u3', false]]);
      assert.equal(resultats[0].content, refusModeDiscuter('proposer'));
      assert.equal(resultats[1].content, refusModeDiscuter('refuser'));
      assert.deepEqual(f.propositions, []);
      assert.deepEqual(propositionsDe(dossier), []);
      // En mode Proposer, la même boucle sert proposer, avec la consigne habituelle.
      requetes.length = 0;
      assert.equal((await appeler('POST', '/api/conversation', { demande: 'Préparez un motif de rejet', suite: true, mode: 'proposer' })).status, 202);
      const g = await studio.conversations.attendre();
      assert.equal(g.statut, 'terminée', g.erreur);
      assert.ok(requetes[0].tools.some((t) => t.name === 'proposer'));
      assert.equal(requetes[0].system[0].text, CONSIGNE_SYSTEME);
      assert.equal(requetes[1].messages.at(-1).content[0].is_error, undefined, 'proposer est exécuté');
      assert.deepEqual(g.propositions, ['p1']);
    } finally {
      await studio.fermer();
      await new Promise((ok) => faux.close(ok));
    }
  });

  test('moteur claude-code : interdits passés à claude, serveur MCP en mode Discuter qui refuse proposer', async () => {
    const args = argumentsClaude({ message: 'm', configMcp: '/x/mcp.json', mode: 'discuter' });
    assert.equal(args[args.indexOf('--disallowedTools') + 1], 'mcp__defar__proposer,mcp__defar__refuser,mcp__defar__accepter,mcp__defar__annuler');
    assert.equal(args[args.indexOf('--append-system-prompt') + 1], CONSIGNE_DISCUTER);
    assert.equal(argumentsClaude({ message: 'm', configMcp: '/x/mcp.json' })[args.indexOf('--disallowedTools') + 1], 'mcp__defar__accepter');
    // Fausse commande « claude » qui lance le vrai serveur MCP de sa configuration et tente d'y proposer.
    const faux = join(temporaire, 'faux-claude-discuter.mjs');
    writeFileSync(faux, `#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
if (process.argv.includes('--version')) { console.log('0.0.0 (faux)'); process.exit(0); }
const a = process.argv;
const { command, args } = JSON.parse(readFileSync(a[a.indexOf('--mcp-config') + 1], 'utf8')).mcpServers.defar;
const serveur = spawn(command, args, { stdio: ['pipe', 'pipe', 'inherit'] });
let tampon = '';
const attentes = new Map();
serveur.stdout.on('data', (d) => { tampon += d; let i; while ((i = tampon.indexOf('\\n')) >= 0) { const m = JSON.parse(tampon.slice(0, i)); tampon = tampon.slice(i + 1); attentes.get(m.id)?.(m); } });
let id = 0;
const appeler = (method, params) => new Promise((ok) => { id += 1; attentes.set(id, ok); serveur.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\\n'); });
const ecrire = (o) => console.log(JSON.stringify(o));
await appeler('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'faux', version: '0' } });
const outils = (await appeler('tools/list', {})).result.tools.map((t) => 'mcp__defar__' + t.name);
ecrire({ type: 'system', subtype: 'init', model: 'faux', tools: outils, mcp_servers: [{ name: 'defar', status: args.join(' ') }] });
ecrire({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'mcp__defar__proposer', input: { demande: 'x', perimetre: [], operations: [{ op: 'ajouterAttribut' }] } }] } });
const r = await appeler('tools/call', { name: 'proposer', arguments: { demande: 'x', perimetre: [], operations: [{ op: 'ajouterAttribut', module: 'reservations', entite: 'Salle', attribut: 'note', definition: { type: 'text' }, pourquoi: 'x' }] } });
ecrire({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', is_error: Boolean(r.error || r.result?.isError), content: r.error ? r.error.message : r.result.content[0].text }] } });
serveur.stdin.end();
ecrire({ type: 'result', subtype: 'success', result: 'Outils servis : ' + outils.length + '. Disallowed : ' + a[a.indexOf('--disallowedTools') + 1], total_cost_usd: 0.01, num_turns: 2 });
`);
    chmodSync(faux, 0o755);
    const { dossier, studio, appeler } = await ouvrir('claude-code-discuter', { moteur: 'claude-code', optionsMoteur: { commande: faux } });
    try {
      assert.equal((await appeler('POST', '/api/conversation', { demande: 'Qui valide ?', mode: 'discuter' })).status, 202);
      const f = await studio.conversations.attendre();
      assert.equal(f.statut, 'terminée', f.erreur);
      assert.equal(f.mode, 'discuter');
      assert.match(f.evenements[0].texte, /--sans-decision --mode discuter\), 10 outil\(s\) defar\.$/, 'serveur MCP lancé en mode Discuter, dix outils servis (element_lire compris)');
      assert.match(f.evenements[0].texte, / --conversation c1 --sans-decision /, 'serveur MCP lancé avec l\'identifiant de la conversation');
      const refus = f.evenements.find((e) => e.type === 'resultat' && e.outil === 'proposer');
      assert.equal(refus.erreur, true);
      assert.match(refus.resume, /outil « proposer » refusé : la conversation est en mode Discuter/);
      assert.equal(f.reponse, 'Outils servis : 10. Disallowed : mcp__defar__proposer,mcp__defar__refuser,mcp__defar__accepter,mcp__defar__annuler');
      assert.deepEqual(f.propositions, []);
      assert.deepEqual(propositionsDe(dossier), []);
    } finally { await studio.fermer(); }
  });
});
