// Fiabilité de l'assistant (docs/refonte-studio-defar.md, section 9) : reprise après une réponse tronquée (lot A) et
// toutes les fautes de forme d'une proposition dites d'un coup (lot B).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { moteurApi } from '../src/assistant/moteurs/api.js';
import { ouvrirSession, verifierEntree } from '../src/assistant/outils.js';
import { creerOutils, executerOutil } from '../src/assistant/outils-mcp.js';
import { creerConversations } from '../src/studio/conversation.js';
import { chargerTableDesTypes } from '../src/operations-types.js';
import { DEMANDE, OPERATIONS, PERIMETRE } from './studio-exemple.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
let temporaire;
let n = 0;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-fiabilite-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = () => {
  n += 1;
  const d = join(temporaire, `p${n}`);
  cpSync(join(racine, 'examples/gestion-salles'), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};

const ENTREE = { demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS };
const proposer = (id, input = ENTREE) => ({ type: 'tool_use', id, name: 'proposer', input });
const texte = (t) => ({ type: 'text', text: t });
const FIN = { stop_reason: 'end_turn', content: [texte('Fini.')] };
const tronquee = (...content) => ({ stop_reason: 'max_tokens', content });

/** Conversation du studio contre un faux service qui rend `reponses` dans l'ordre (la dernière se répète). */
async function converser(reponses, { limites = {}, mode = 'proposer', toursMax, surRequete = () => {} } = {}) {
  const requetes = [];
  let conversations;
  const service = createServer(async (req, res) => {
    let corps = '';
    for await (const m of req) corps += m;
    requetes.push(JSON.parse(corps));
    surRequete(requetes.length, conversations);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ model: 'claude-opus-5-5', usage: { input_tokens: 1000, output_tokens: 1000 }, ...reponses[Math.min(requetes.length, reponses.length) - 1] }));
  });
  await new Promise((ok) => { service.listen(0, '127.0.0.1', ok); });
  try {
    const session = ouvrirSession(copie(), { catalogue: CATALOGUE, enregistrer: true });
    const moteur = moteurApi({ cle: 'essai', base: `http://127.0.0.1:${service.address().port}`, modele: 'claude-opus-5-5', ...(toursMax ? { toursMax } : {}) });
    conversations = creerConversations({ session, catalogue: CATALOGUE, moteur, limites });
    await conversations.demarrer({ demande: DEMANDE, mode });
    return { fiche: await conversations.attendre(), requetes };
  } finally { service.closeAllConnections(); await new Promise((ok) => { service.close(ok); }); }
}
const COUT_APPEL = (1000 * 4 + 1000 * 20) / 1e6;
const proche = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} au lieu de ${b}`);

describe('lot A : réponse tronquée', () => {
  test('aucun appel n\'est exécuté, chacun reçoit une erreur, puis la conversation reprend', async () => {
    const coupee = tronquee(texte('Je prépare.'), proposer('t1'), proposer('t2', {}));
    const { fiche, requetes } = await converser([coupee, { stop_reason: 'tool_use', content: [proposer('t3')] }, FIN]);
    assert.equal(fiche.statut, 'terminée', fiche.erreur);
    assert.equal(fiche.reponse, 'Fini.');
    assert.deepEqual(fiche.propositions, ['p1'], 'la proposition complète mais coupée n\'est pas enregistrée');
    assert.equal(fiche.tours, 3);
    proche(fiche.cout, 3 * COUT_APPEL);
    assert.deepEqual(requetes[1].messages.at(-2), { role: 'assistant', content: coupee.content }, 'la réponse repart telle quelle');
    const retour = requetes[1].messages.at(-1);
    assert.equal(retour.role, 'user');
    assert.deepEqual(retour.content.map((b) => [b.type, b.tool_use_id, b.is_error]), [['tool_result', 't1', true], ['tool_result', 't2', true]]);
    assert.match(retour.content[0].content, /aucun de ses appels n'a été exécuté.*propositions plus petites.*chacune valide seule/);
    const infos = fiche.evenements.filter((e) => e.type === 'info');
    assert.deepEqual(infos.map((e) => [e.titre, e.texte]), [['Reprise', 'Réponse trop longue, l\'assistant découpe sa proposition']]);
    assert.equal(fiche.evenements.filter((e) => e.type === 'outil').length, 1);
  });

  test('deux reprises au plus, puis la conversation échoue avec son coût', async () => {
    const { fiche, requetes } = await converser([tronquee(proposer('t1'))]);
    assert.equal(requetes.length, 3);
    assert.equal(fiche.statut, 'échouée');
    assert.match(fiche.erreur, /trop longue après 2 reprises/);
    proche(fiche.cout, 3 * COUT_APPEL);
    assert.deepEqual(fiche.propositions, []);
  });

  test('un texte seul tronqué garde son avertissement ; une réponse sans texte ni appel échoue', async () => {
    const partiel = await converser([tronquee(texte('Un début'))]);
    assert.deepEqual([partiel.fiche.statut, partiel.fiche.reponse, partiel.fiche.avertissement], ['terminée', 'Un début', 'réponse tronquée (max_tokens)']);
    const coupee = await converser([tronquee({ type: 'thinking', thinking: '', signature: 'x' })]);
    assert.deepEqual([coupee.fiche.statut, coupee.requetes.length], ['échouée', 1]);
    assert.match(coupee.fiche.erreur, /coupée avant son premier mot/);
    const vide = await converser([{ stop_reason: 'end_turn', content: [] }]);
    assert.equal(vide.fiche.statut, 'échouée');
    assert.match(vide.fiche.erreur, /n'a rien répondu/);
    proche(vide.fiche.cout, COUT_APPEL);
  });

  test('appels d\'une réponse interrompue pour une autre raison : ni exécutés, ni passés sous silence', async () => {
    const { fiche } = await converser([{ stop_reason: 'model_context_window_exceeded', content: [texte('Je propose.'), proposer('t1')] }]);
    assert.equal(fiche.statut, 'échouée');
    assert.match(fiche.erreur, /interrompue \(model_context_window_exceeded\)/);
    assert.deepEqual(fiche.propositions, []);
  });

  test('coût, nombre de tours et arrêt valent pendant les reprises', async () => {
    const cher = await converser([tronquee(proposer('t1'))], { limites: { coutMax: COUT_APPEL * 1.5 } });
    assert.equal(cher.requetes.length, 2);
    assert.match(cher.fiche.erreur, /coût maximal atteint/);
    const tours = await converser([tronquee(proposer('t1'))], { toursMax: 2 });
    assert.equal(tours.requetes.length, 2);
    assert.match(tours.fiche.erreur, /nombre maximal de tours atteint \(2\)/);
    const arret = await converser([tronquee(proposer('t1'))], { surRequete: (i, c) => { if (i === 2) c.arreter(); } });
    assert.equal(arret.requetes.length, 2);
    assert.deepEqual([arret.fiche.statut, arret.fiche.erreur], ['arrêtée', 'arrêtée par l\'analyste']);
  });

  test('mode Discuter : la reprise ne parle pas de proposition', async () => {
    const { fiche, requetes } = await converser([tronquee({ type: 'tool_use', id: 't1', name: 'projet_lire', input: {} }), FIN], { mode: 'discuter' });
    assert.equal(fiche.statut, 'terminée', fiche.erreur);
    assert.equal(fiche.evenements.find((e) => e.type === 'info').texte, 'Réponse trop longue, l\'assistant la reprend en plus court');
    assert.doesNotMatch(requetes[1].messages.at(-1).content[0].content, /proposition/);
  });
});

describe('lot B : toutes les fautes de forme d\'un coup', () => {
  const BONNE = OPERATIONS[0];
  const SANS_POURQUOI = { op: 'ajouterEntite', module: 'reservations' };
  const INCONNUE = { op: 'ajouterAtribut', pourquoi: 'x' };
  const refus = (operations, table) => { try { verifierEntree({ operations }, table); } catch (e) { return e; } return assert.fail('refus attendu'); };
  const outils = () => creerOutils(ouvrirSession(copie(), { catalogue: CATALOGUE, enregistrer: true }), { decision: false });
  const essayer = (operations, o = outils()) => executerOutil(o, 'proposer', { ...ENTREE, operations });

  test('l\'erreur garde la première faute et les porte toutes', () => {
    const e = refus([BONNE, INCONNUE, SANS_POURQUOI, null]);
    assert.deepEqual([e.name, e.indice, e.code, e.operation], ['ErreurEdition', 1, 'operation-inconnue', INCONNUE]);
    assert.equal(e.message, e.erreurs[0].message);
    assert.deepEqual(e.erreurs.map((x) => [x.indice, x.op, x.code]), [[1, 'ajouterAtribut', 'operation-inconnue'], [2, 'ajouterEntite', undefined], [3, undefined, 'operation-inconnue']]);
    assert.match(e.erreurs[1].message, /opération ajouterEntite mal formée : .*« pourquoi »/);
  });

  test('un nom proche est suggéré, opérations des types comprises ; un nom lointain ne l\'est pas', async () => {
    const table = await chargerTableDesTypes(CATALOGUE);
    const message = (op) => refus([{ op, pourquoi: 'x' }], table).message;
    assert.equal(message('ajouterAtribut'), 'opération inconnue : « ajouterAtribut » (vouliez-vous dire « ajouterAttribut » ?)');
    assert.match(message('planifier'), /« job\.planifier »/);
    assert.equal(message('faireLeCafe'), 'opération inconnue : « faireLeCafe »');
  });

  test('l\'outil écrit une ligne par faute, vingt au plus ; une faute seule garde son texte', async () => {
    const deux = await essayer([INCONNUE, BONNE, SANS_POURQUOI]);
    assert.equal(deux.erreur, true);
    const lignes = deux.texte.split('\n');
    assert.equal(lignes.length, 2);
    assert.match(lignes[0], /\(opération 0\)$/);
    assert.match(lignes[1], /\(opération 2\)$/);
    const seule = await essayer([BONNE, SANS_POURQUOI]);
    assert.match(seule.texte, /^opération ajouterEntite mal formée : [^\n]* \(opération 1\)$/);
    const beaucoup = (await essayer(Array(23).fill(INCONNUE))).texte.split('\n');
    assert.equal(beaucoup.length, 21);
    assert.equal(beaucoup.at(-1), 'et 3 autres opérations à corriger');
  });

  test('un échec à l\'application s\'arrête à la première opération et dit combien n\'ont pas été contrôlées', async () => {
    const absente = { op: 'ajouterAttribut', module: 'reservations', entite: 'Absente', attribut: 'x', definition: { type: 'text', label: 'X' }, pourquoi: 'x' };
    assert.match((await essayer([absente, BONNE, BONNE])).texte, /\(opération 0\) ; les 2 opérations suivantes n'ont pas été contrôlées$/);
    assert.match((await essayer([absente, BONNE])).texte, /\(opération 0\) ; l'opération suivante n'a pas été contrôlée$/);
    assert.match((await essayer([absente])).texte, /\(opération 0\)$/);
  });

  test('un refus réservé à l\'analyste passe avant les fautes de forme et ne dit rien d\'elles', async () => {
    const r = await essayer([INCONNUE, { op: 'confirmerHypothese', identifiant: 'H1', pourquoi: 'x' }]);
    assert.match(r.texte, /^seul l'analyste confirme/);
    assert.doesNotMatch(r.texte, /ajouterAtribut/);
  });
});
