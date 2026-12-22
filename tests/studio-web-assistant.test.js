// Assistant partagé du Studio Web (docs/studio-web.md) : clé gardée par la passerelle, autorisation à part, plafonds.
// Le service d'IA est simulé : aucun appel ne sort. Personnes et projets fictifs.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creerRelais } from '../src/studio-web/relais-ia.js';
import { ouvrirBanc } from './studio-web/banc.js';

const CLE = 'cle-du-fournisseur-fictive';
const MODELE = 'claude-opus-5-5';
const USAGE = { input_tokens: 1000, output_tokens: 1000 }; // 0,024 USD au tarif du modèle

async function simuler() {
  const recus = [];
  const s = { recus, repondre: () => [200, { model: MODELE, content: [{ type: 'text', text: 'Bonjour.' }], stop_reason: 'end_turn', usage: USAGE }] };
  const serveur = createServer(async (req, res) => {
    let t = '';
    for await (const m of req) t += m;
    recus.push({ cle: req.headers['x-api-key'], corps: JSON.parse(t) });
    const [status, corps] = await s.repondre(recus.length);
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(corps));
  });
  await new Promise((ok) => { serveur.listen(0, '127.0.0.1', ok); });
  s.adresse = `http://127.0.0.1:${serveur.address().port}`;
  s.fermer = () => new Promise((ok) => { serveur.close(ok); serveur.closeAllConnections(); });
  return s;
}

describe('relais de l\'assistant', () => {
  let service;
  let donnees;
  let heure = new Date('2026-12-30T10:00:00Z');
  const relais = async (plafonds) => {
    const r = creerRelais({ donnees, ia: { cle: CLE, modele: MODELE, ...plafonds }, fournisseur: service.adresse }, { maintenant: () => heure });
    await r.demarrer();
    return r;
  };
  const appel = async ({ base, cle }, corps = {}) => {
    const r = await fetch(`${base}/v1/messages`, { method: 'POST', headers: { 'x-api-key': cle, 'content-type': 'application/json' }, body: JSON.stringify({ model: 'autre', max_tokens: 100, messages: [], ...corps }) });
    return { status: r.status, corps: await r.json() };
  };
  before(async () => { service = await simuler(); donnees = mkdtempSync(join(tmpdir(), 'defar-test-relais-')); mkdirSync(join(donnees, 'studio')); });
  after(async () => { await service.fermer(); rmSync(donnees, { recursive: true, force: true }); });

  test('la clé est posée par le relais, le modèle et les options sont les siens', async () => {
    const r = await relais({ plafondMois: 5, plafondProjet: 5 });
    try {
      const acces = r.ouvrir('p1', () => () => {});
      r.noterLanceur('p1', 'u1');
      assert.equal((await appel(acces, { service_tier: 'priority', max_tokens: 1e6 })).status, 200);
      const recu = service.recus.at(-1);
      assert.deepEqual([recu.cle, recu.corps.model, recu.corps.max_tokens, recu.corps.service_tier], [CLE, MODELE, 16000, undefined]);
      assert.equal((await appel(acces, { tools: [{ type: 'web_search_20250305', name: 'web_search' }] })).status, 400);
      assert.equal((await appel({ ...acces, cle: 'autre' })).status, 401);
      assert.equal(r.depense('p1').toFixed(3), '0.024');
      service.repondre = () => [401, { error: { message: `invalid x-api-key ${CLE}` } }];
      const refus = await appel(acces);
      assert.deepEqual([refus.status, refus.corps.error.message.includes(CLE)], [401, false]);
      assert.equal(r.depense('p1').toFixed(3), '0.024', 'un appel refusé ne coûte rien');
      r.fermerAcces(acces.cle);
      assert.equal((await appel(acces)).status, 401, 'le jeton d\'un processus arrêté ne vaut plus');
    } finally { await r.fermer(); }
  });

  test('plafonds par projet et par mois, tenus entre deux appels simultanés et après une relance', async () => {
    service.repondre = () => new Promise((ok) => { setTimeout(() => ok([200, { model: MODELE, content: [], usage: USAGE }]), 100); });
    // Majorant d'un appel de 1 000 jetons de sortie : un peu plus de 0,02 USD.
    let r = await relais({ plafondMois: 0.06, plafondProjet: 1 });
    const avant = service.recus.length;
    const statuts = (await Promise.all(['p2', 'p3', 'p4'].map((p) => appel(r.ouvrir(p, () => () => {}), { max_tokens: 1000 })))).map((x) => x.status).sort();
    assert.deepEqual(statuts, [200, 402, 402], '0,024 déjà dépensé : un seul des trois tient sous 0,06');
    assert.equal(service.recus.length, avant + 1, 'un appel refusé n\'est pas envoyé');
    await r.fermer();
    r = await relais({ plafondMois: 1, plafondProjet: 0.03 });
    assert.equal(r.depense().toFixed(3), '0.048', 'relue du fichier');
    const refus = await appel(r.ouvrir('p1', () => () => {}), { max_tokens: 1000 });
    assert.match(refus.corps.error.message, /atteint pour ce projet/);
    heure = new Date('2027-01-01T00:00:00Z');
    assert.equal(r.depense(), 0, 'un nouveau mois repart de zéro');
    assert.equal((await appel(r.ouvrir('p1', () => () => {}), { max_tokens: 1000 })).status, 200);
    await r.fermer();
  });

  test('sans réponse lisible, l\'appel est compté au plus haut', async () => {
    const r = await relais({ plafondMois: 5, plafondProjet: 5 });
    service.repondre = () => [200, {}];
    await appel(r.ouvrir('p5', () => () => {}), { max_tokens: 1000 });
    assert.ok(r.depense('p5') >= 0.02);
    await r.fermer();
  });
});

describe('Studio Web : assistant partagé', () => {
  const P = '/p/gestion-salles';
  let service;
  let banc;
  const qui = {};
  before(async () => {
    service = await simuler();
    banc = await ouvrirBanc({ ia: { cle: CLE, modele: MODELE, plafondMois: 5, plafondProjet: 4, fournisseur: service.adresse } });
    banc.admettre('awa', 'moussa', 'fatou');
    await banc.installer('gestion-salles', { moussa: 'responsable', awa: 'concepteur', fatou: 'lecteur' });
    for (const n of ['awa', 'moussa', 'fatou', 'oumar']) qui[n] = await banc.connecter(n);
  });
  after(async () => { await banc.fermer(); await service.fermer(); });
  const finie = async () => {
    for (let i = 0; i < 100; i += 1) {
      const { conversation: c } = (await qui.awa.appeler('GET', `${P}/api/conversation`)).corps;
      if (c?.statut && c.statut !== 'en cours') return c;
      await new Promise((ok) => { setTimeout(ok, 50); });
    }
    throw new Error('conversation sans fin');
  };

  test('fermé à tous au départ, même au responsable ; ouvert personne par personne', async () => {
    for (const n of ['awa', 'moussa', 'fatou']) {
      assert.equal((await qui[n].appeler('POST', `${P}/api/conversation`, { demande: 'Bonjour' })).corps.code, n === 'fatou' ? 'droit-insuffisant' : 'assistant-eteint', n);
      assert.equal((await qui[n].appeler('GET', `${P}/api/moteur`)).corps.disponible, false);
    }
    assert.equal(service.recus.length, 0);
    const donner = (n, droit) => qui.moussa.appeler('POST', '/studio/projets/gestion-salles/membres', { identifiant: `${n}@exemple.test`, droit, assistant: true });
    assert.equal((await qui.awa.appeler('POST', '/studio/projets/gestion-salles/membres', { identifiant: 'awa@exemple.test', droit: 'concepteur', assistant: true })).status, 403);
    assert.equal((await donner('awa', 'concepteur')).corps.membres.find((m) => m.nom.startsWith('Awa')).assistant, true);
    await donner('fatou', 'lecteur');
    assert.equal((await qui.fatou.appeler('POST', `${P}/api/conversation`, { demande: 'Bonjour' })).corps.code, 'droit-insuffisant', 'l\'autorisation ne donne pas le droit de modifier');
    assert.equal((await qui.awa.appeler('GET', `${P}/api/moteur`)).corps.disponible, true);
  });

  test('une conversation passe par le relais ; ce qu\'elle propose porte le nom de la personne', async () => {
    service.repondre = (n) => (n === 1
      ? [200, { model: MODELE, stop_reason: 'tool_use', usage: USAGE, content: [{ type: 'tool_use', id: 't1', name: 'proposer', input: { demande: 'Renommer', resume: 'Salle devient Salle de réunion', operations: [{ op: 'modifierEntite', module: 'reservations', entite: 'Salle', changements: { label: { singular: 'Salle de réunion', plural: 'Salles de réunion' } }, pourquoi: 'demandé' }] } }] }]
      : [200, { model: MODELE, stop_reason: 'end_turn', usage: USAGE, content: [{ type: 'text', text: 'C\'est proposé.' }] }]);
    const r = await qui.awa.appeler('POST', `${P}/api/conversation`, { demande: 'Renomme les salles', mode: 'proposer' });
    assert.ok(r.status < 300, r.texte);
    const c = await finie();
    assert.deepEqual([c.statut, c.reponse], ['terminée', 'C\'est proposé.'], JSON.stringify(c));
    const [resultat] = service.recus.at(-1).corps.messages.at(-1).content;
    assert.ok(!resultat.is_error, resultat.content);
    const dossier = join(banc.donnees, 'projets/gestion-salles/.defar/propositions');
    const propositions = readdirSync(dossier).filter((f) => /^p\d+\.json$/.test(f)).map((f) => JSON.parse(readFileSync(join(dossier, f), 'utf8')));
    assert.equal(propositions.length, 1);
    assert.equal(propositions[0].acteur?.nom, 'Awa Exemple');
    const vue = (await qui.oumar.appeler('GET', '/studio/assistant')).corps;
    assert.equal(vue.parProjet['gestion-salles'].toFixed(3), '0.048');
    assert.equal((await qui.awa.appeler('GET', '/studio/assistant')).status, 404);
    assert.equal((await qui.fatou.appeler('GET', '/studio/projets/gestion-salles/assistant')).corps.depenseMois.toFixed(3), '0.048');
    const [ligne] = readFileSync(join(banc.donnees, 'studio/depenses.ndjson'), 'utf8').trim().split('\n').map(JSON.parse);
    assert.equal(ligne.personne, banc.idDe('awa'));
  });

  test('la clé n\'est ni sur le disque, ni dans un processus de projet, ni dans une réponse', async () => {
    const parcourir = (d) => readdirSync(d, { recursive: true }).map((f) => join(d, f)).filter((f) => statSync(f).isFile());
    for (const f of parcourir(banc.donnees)) assert.ok(!readFileSync(f).includes(CLE), f);
    const { pid } = banc.passerelle.processus.ouvert('gestion-salles').enfant;
    if (process.platform === 'linux') assert.ok(!execFileSync('cat', [`/proc/${pid}/environ`, `/proc/${pid}/cmdline`]).includes(CLE));
    for (const chemin of [`${P}/api/moteur`, `${P}/api/conversation`, '/studio/projets/gestion-salles/assistant']) assert.ok(!(await qui.awa.appeler('GET', chemin)).texte.includes(CLE));
  });
});
