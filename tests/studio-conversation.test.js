// Studio : conversation avec l'assistant par un moteur remplaçable (simulé, api sur un faux serveur,
// claude-code sur une fausse commande), de bout en bout jusqu'à la publication d'un brouillon ; limites
// (une conversation à la fois, durée, coût, arrêt).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { creerMoteurIA, MOTEURS } from '../src/assistant/moteurs/index.js';
import { moteurApi, coutUsage } from '../src/assistant/moteurs/api.js';
import { scriptParDefaut } from '../src/assistant/moteurs/simule.js';
import { argumentsClaude, lireLigneStream, moteurClaudeCode } from '../src/assistant/moteurs/claude-code.js';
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
      assert.match(vues.ecrans[0].apres, /<wf-select label="Motif de rejet"><\/wf-select>/);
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
      assert.ok(projet.modules[0].entites.some((e) => e.nom === 'MotifRejet'), 'le studio montre le brouillon');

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

