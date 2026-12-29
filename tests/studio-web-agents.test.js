// Agents extérieurs du Studio Web par MCP (docs/conception-agents-mcp.md) : connexion OAuth, clé, droits de chaque appel,
// propositions relues dans le studio, retrait. L'agent et sa fiche sont fictifs.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { creerAgents } from '../src/studio-web/agents.js';
import { adressePublique, retourAdmis, retourDeclare } from '../src/studio-web/oauth.js';
import { ouvrirBanc } from './studio-web/banc.js';

const FICHE = 'https://agent.exemple/oauth/fiche.json';
const RETOUR = 'https://agent.exemple/retour';
const FICHES = { [FICHE]: { client_id: FICHE, client_name: 'Agent <b>Essai</b>', redirect_uris: [RETOUR, 'http://127.0.0.1/callback'] }, 'https://faux.exemple/fiche': { client_id: FICHE, client_name: 'Faux', redirect_uris: [RETOUR] } };
let banc; let awa; let moussa; let P; let autre;
const verificateur = randomBytes(32).toString('base64url');
const defi = createHash('sha256').update(verificateur).digest('base64url');

before(async () => {
  banc = await ouvrirBanc({ agents: { lireDocumentDAgent: async (id) => { if (!FICHES[id]) throw new Error('absente'); return FICHES[id]; }, appelsParMinute: 60 } });
  banc.admettre('awa', 'moussa', 'fatou');
  P = await banc.installer('gestion-salles', { awa: 'responsable', moussa: 'concepteur' }, 'Gestion des salles');
  autre = await banc.installer('conges', { awa: 'responsable', moussa: 'lecteur' }, 'Congés');
  [awa, moussa] = [await banc.connecter('awa'), await banc.connecter('moussa')];
});
after(() => banc.fermer());

const url = (chemin) => `${banc.config.adresse}${chemin}`;
const demande = (reste = {}) => new URLSearchParams({ response_type: 'code', client_id: FICHE, redirect_uri: RETOUR, state: 'etat 1', code_challenge: defi, code_challenge_method: 'S256', resource: url('/mcp'), scope: 'studio', ...reste });
const formulaire = async (chemin, champs) => { const r = await fetch(url(chemin), { method: 'POST', body: new URLSearchParams(champs) }); return { status: r.status, corps: await r.json() }; };
const retourDe = (page) => new URL(/<a class="bouton" href="([^"]+)"/.exec(page.texte)[1].replaceAll('&amp;', '&'));
async function appeler(jeton, message, entetes = {}) {
  const r = await fetch(url('/mcp'), { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...entetes }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...message }) });
  const texte = await r.text();
  return { status: r.status, entetes: r.headers, corps: texte ? JSON.parse(texte) : null };
}
/** Appel d'un outil : le résultat lu, ou le texte de l'erreur. */
async function outil(jeton, name, args = {}) {
  const { corps } = await appeler(jeton, { method: 'tools/call', params: { name, arguments: args } });
  const { text } = corps.result.content[0];
  if (corps.result.isError) return { erreur: text };
  try { return JSON.parse(text); } catch { return text; }
}
/** Connexion complète d'un agent par une personne : { access_token, refresh_token }. */
async function connecter(n, projets, { droit = 'proposer', ...reste } = {}) {
  const q = demande(reste);
  const page = await n.envoyer('/oauth/autoriser', [['demande', q.toString()], ['geste', 'autoriser'], ['droit', droit], ...projets.map((p) => ['projet', p])]);
  const retour = retourDe(page);
  const r = await formulaire('/oauth/jeton', { grant_type: 'authorization_code', code: retour.searchParams.get('code'), client_id: q.get('client_id'), redirect_uri: q.get('redirect_uri'), code_verifier: verificateur, resource: url('/mcp') });
  return { retour, ...r.corps };
}
const PROPOSITION = { demande: 'Ajouter une note à une salle', perimetre: [{ module: 'reservations', entite: 'Salle' }], operations: [{ op: 'ajouterAttribut', module: 'reservations', entite: 'Salle', attribut: 'note', definition: { type: 'text', label: 'Note', maxLength: 200 }, pourquoi: 'la demande veut une note' }] };

test('un agent sans accès apprend où se connecter', async () => {
  const r = await appeler(null, { method: 'tools/list' });
  assert.equal(r.status, 401);
  const adresse = /resource_metadata="([^"]+)"/.exec(r.entetes.get('www-authenticate'))[1];
  const ressource = await (await fetch(adresse)).json();
  assert.equal(ressource.resource, url('/mcp'));
  assert.deepEqual(ressource.authorization_servers, [banc.config.adresse]);
  const serveur = await (await fetch(url('/.well-known/oauth-authorization-server'))).json();
  assert.equal(serveur.issuer, banc.config.adresse);
  assert.deepEqual(serveur.code_challenge_methods_supported, ['S256']);
  assert.equal(serveur.client_id_metadata_document_supported, true);
  assert.equal((await fetch(url('/.well-known/openid-configuration'))).status, 404);
  assert.equal((await appeler('dfa_a0123456789abcdef.zzzzzzzz.' + 'a'.repeat(43), { method: 'tools/list' })).status, 401);
});

test('la page de consentement nomme l\'agent, vérifie son retour et ne coche rien d\'elle-même', async () => {
  const inconnu = await banc.navigateur().aller(`/oauth/autoriser?${demande()}`);
  assert.equal(inconnu.status, 302);
  const suite = new URL(inconnu.entetes.get('location'), banc.config.adresse).searchParams.get('suite');
  assert.equal(suite, `/oauth/autoriser?${demande()}`);

  const page = await awa.aller(`/oauth/autoriser?${demande()}`);
  assert.equal(page.status, 200);
  assert.match(page.texte, /Agent &lt;b&gt;Essai&lt;\/b&gt;/);
  assert.match(page.texte, /agent\.exemple/);
  assert.doesNotMatch(page.texte, /name="projet"[^>]*checked/);
  assert.match(page.entetes.get('content-security-policy'), /frame-ancestors 'none'/);

  for (const reste of [{ redirect_uri: 'https://voleur.exemple/' }, { client_id: 'https://faux.exemple/fiche' }, { client_id: 'https://absente.exemple/fiche' }, { client_id: 'dfc_abc.' + 'a'.repeat(43) }]) {
    const r = await awa.aller(`/oauth/autoriser?${demande(reste)}`, { entetes: { accept: 'text/html' } });
    assert.ok(r.status >= 400, JSON.stringify(reste));
    assert.doesNotMatch(r.texte, /voleur/);
  }
  assert.equal(retourDe(await awa.aller(`/oauth/autoriser?${demande({ code_challenge_method: 'plain' })}`)).searchParams.get('error'), 'invalid_request');
  assert.equal(retourDe(await awa.aller(`/oauth/autoriser?${demande({ resource: 'https://ailleurs.exemple/mcp' })}`)).searchParams.get('error'), 'invalid_target');

  const rien = await awa.envoyer('/oauth/autoriser', { demande: demande().toString(), geste: 'autoriser', droit: 'lire' });
  assert.equal(rien.status, 400);
  const refus = retourDe(await awa.envoyer('/oauth/autoriser', { demande: demande().toString(), geste: 'refuser' }));
  assert.equal(refus.searchParams.get('error'), 'access_denied');
  assert.equal(refus.searchParams.get('iss'), banc.config.adresse);
  const ailleurs = await awa.envoyer('/oauth/autoriser', { demande: demande().toString(), geste: 'autoriser', projet: P }, { origin: 'https://voleur.exemple' });
  assert.equal(ailleurs.status, 403);
});

test('connexion, lecture, proposition, puis décision dans le studio', async () => {
  const { access_token: jeton, retour } = await connecter(awa, [P]);
  assert.equal(retour.searchParams.get('state'), 'etat 1');
  assert.equal(retour.searchParams.get('iss'), banc.config.adresse);
  const init = await appeler(jeton, { method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'essai', version: '1' } } });
  assert.equal(init.corps.result.protocolVersion, '2025-06-18');
  assert.match(init.corps.result.instructions, /projets_lister/);
  const { tools } = (await appeler(jeton, { method: 'tools/list' })).corps.result;
  const noms = tools.map((t) => t.name);
  assert.ok(noms.includes('proposer') && noms.includes('operations_lire'));
  assert.ok(!noms.includes('accepter') && !noms.includes('questions_poser'));
  assert.ok(JSON.stringify(tools).length < 20000, 'les outils tiennent dans le contexte de n\'importe quel agent');

  assert.deepEqual((await outil(jeton, 'projets_lister')).projets.map((p) => p.projet), [P]);
  assert.match(await outil(jeton, 'mode_d_emploi'), /## Méthode/);
  assert.ok((await outil(jeton, 'projet_resume')).modules);
  assert.ok((await outil(jeton, 'reference_lire')).includes('docs/metamodele.md'));
  const formes = await outil(jeton, 'operations_lire', { noms: ['ajouterAttribut'] });
  assert.equal(formes.operations[0].properties.op.const, 'ajouterAttribut');
  assert.ok((await outil(jeton, 'operations_lire')).operations.some((o) => o.op === 'job.planifier'));

  const mal = await outil(jeton, 'proposer', { ...PROPOSITION, operations: [{ op: 'ajouterAttribut', pourquoi: 'x' }] });
  assert.match(mal.erreur, /mal formée/);
  const p = await outil(jeton, 'proposer', PROPOSITION);
  assert.equal(p.lien, url(`/p/${P}/#/propositions/${p.id}`));
  const vue = (await awa.appeler('GET', `/p/${P}/api/propositions/${p.id}`)).corps;
  assert.equal(vue.source, 'agent');
  assert.match(vue.acteur.nom, /^Awa Exemple \(avec Agent <b>Essai<\/b>\)$/);
  const resume = (await awa.appeler('GET', `/studio/projets/${P}`)).corps;
  assert.equal(resume.main, null, 'proposer ne prend pas la main');
  assert.equal((await outil(jeton, 'propositions_lister')).propositions[0].statut, 'en attente');
  assert.equal((await awa.appeler('POST', `/p/${P}/api/propositions/${p.id}/accepter`, { indices: [0], version: vue.version })).status, 200);
  assert.deepEqual((({ statut, gardees }) => ({ statut, gardees }))((await outil(jeton, 'propositions_lister')).propositions[0]), { statut: 'acceptée', gardees: 1 });
  assert.equal((await appeler(jeton, { method: 'tools/call', params: { name: 'accepter', arguments: { id: p.id } } })).corps.error.code, -32602, 'accepter n\'existe pas');
});

test('chacun ne donne que ce qu\'il a', async () => {
  // Moussa, concepteur sans autorisation d'IA : aucun projet à ouvrir, même en forçant le formulaire.
  const force = await moussa.envoyer('/oauth/autoriser', { demande: demande().toString(), geste: 'autoriser', droit: 'proposer', projet: P });
  assert.equal(force.status, 400);
  banc.registre.definirMembre(P, { personne: banc.idDe('moussa'), assistant: true });
  banc.registre.definirMembre(autre, { personne: banc.idDe('moussa'), assistant: true });
  const { access_token: jeton } = await connecter(moussa, [P, autre]);
  assert.match((await outil(jeton, 'projet_resume')).erreur, /plusieurs projets/);
  assert.match((await outil(jeton, 'proposer', { projet: autre, ...PROPOSITION })).erreur, /droit de lecture/);
  assert.match((await outil(jeton, 'projet_resume', { projet: 'inconnu' })).erreur, /inconnu ou fermé/);
  // La proposition d'une autre personne ne se retire pas d'ici.
  const { access_token: deAwa } = await connecter(awa, [P]);
  const p = await outil(deAwa, 'proposer', { ...PROPOSITION, operations: [{ ...PROPOSITION.operations[0], attribut: 'remarque' }] });
  assert.match((await outil(jeton, 'refuser', { projet: P, id: p.id })).erreur, /pas la vôtre/);
  assert.equal((await outil(deAwa, 'refuser', { id: p.id })).statut, 'refusée');
  // Droits relus à chaque appel.
  banc.registre.definirMembre(P, { personne: banc.idDe('moussa'), assistant: false });
  assert.deepEqual((await outil(jeton, 'projets_lister')).projets.map((x) => x.projet), [autre]);
  const { access_token: lecture } = await connecter(awa, [P], { droit: 'lire' });
  assert.match((await outil(lecture, 'proposer', PROPOSITION)).erreur, /permet de lire/);
  assert.ok(!(await appeler(lecture, { method: 'tools/list' })).corps.result.tools.some((t) => t.name === 'proposer'));
});

test('appliquer d\'office : au brouillon seulement, à son tour, et annulable', async () => {
  assert.doesNotMatch((await awa.aller(`/oauth/autoriser?${demande()}`)).texte, /value="appliquer" checked/, 'jamais choisi d\'avance');
  await awa.appeler('POST', `/studio/projets/${P}/main`, { action: 'rendre' });
  const { access_token: jeton } = await connecter(awa, [P], { droit: 'appliquer' });
  assert.equal((await outil(jeton, 'projets_lister')).projets[0].droit, 'lire, proposer et appliquer');
  const { tools } = (await appeler(jeton, { method: 'tools/list' })).corps.result;
  assert.ok(tools.some((t) => t.name === 'annuler') && !tools.some((t) => t.name === 'accepter'));
  const versions = async () => (await awa.appeler('GET', `/studio/projets/${P}`)).corps;
  const avant = (await versions()).version;
  const note = (attribut, reste = {}) => ({ ...PROPOSITION, operations: [{ ...PROPOSITION.operations[0], attribut }], ...reste });

  const p = await outil(jeton, 'proposer', note('consigne'));
  assert.equal(p.application?.appliquee, true, JSON.stringify(p));
  assert.match(p.aFaire, /pas publiée/);
  const vue = (await awa.appeler('GET', `/p/${P}/api/propositions/${p.id}`)).corps;
  assert.equal(vue.statut, 'acceptée');
  assert.equal((await versions()).main, null, 'la main est rendue');
  assert.deepEqual((await versions()).version, avant, 'rien n\'est publié');

  // Ce qui demande une relecture attend, et l'agent sait pourquoi.
  const droit = await outil(jeton, 'proposer', { ...PROPOSITION, perimetre: [{ module: 'reservations' }], operations: [{ op: 'accorderFonctionnalite', module: 'reservations', role: 'demandeur', fonctionnalite: 'gerer-salles', pourquoi: 'la demande' }] });
  assert.equal(droit.application.appliquee, false);
  assert.match(JSON.stringify(droit.application), /un droit/);

  // Une autre personne a la main : la proposition attend, et rien ne s'annule sous ses yeux.
  assert.equal((await moussa.appeler('POST', `/studio/projets/${P}/main`, { action: 'prendre' })).status, 200);
  const attend = await outil(jeton, 'proposer', note('remarqueInterne'));
  assert.equal(attend.application.appliquee, false);
  assert.match(JSON.stringify(attend.application), /Moussa/);
  assert.ok((await outil(jeton, 'annuler', { id: p.id })).erreur);
  assert.equal((await moussa.appeler('POST', `/studio/projets/${P}/main`, { action: 'rendre' })).status, 200);

  // L'annuler est réservé aux agents autorisés, et à ce que la personne a fait appliquer.
  const { access_token: simple } = await connecter(awa, [P]);
  assert.match((await outil(simple, 'annuler', { id: p.id })).erreur, /ne peut pas annuler/);
  assert.equal((await outil(simple, 'proposer', note('autreNote'))).application, undefined);
  // Ce que la personne a accepté elle-même ne se défait pas sans elle.
  const lu = (await awa.appeler('GET', `/p/${P}/api/propositions/${droit.id}`)).corps;
  assert.equal((await awa.appeler('POST', `/p/${P}/api/propositions/${droit.id}/accepter`, { indices: [0], brouillon: true, version: lu.version })).status, 200);
  assert.match((await outil(jeton, 'annuler', { id: droit.id })).erreur, /accepté p\d+ elle-même/);
  const annulee = await outil(jeton, 'annuler', { id: p.id });
  assert.ok(!annulee.erreur, annulee.erreur);
  assert.notEqual((await awa.appeler('GET', `/p/${P}/api/propositions/${p.id}`)).corps.statut, 'acceptée');
  const oumar = await banc.connecter('oumar');
  const journal = (await oumar.aller('/administration/journal')).texte;
  assert.match(journal, /A fait appliquer p\d+ au brouillon par Agent/);
  assert.match(journal, /A fait annuler p\d+ par Agent/);
});

test('un code et un jeton de renouvellement servent une fois', async () => {
  const q = demande();
  const page = await awa.envoyer('/oauth/autoriser', { demande: q.toString(), geste: 'autoriser', droit: 'lire', projet: P });
  const echange = { grant_type: 'authorization_code', code: retourDe(page).searchParams.get('code'), client_id: FICHE, redirect_uri: RETOUR, code_verifier: verificateur };
  assert.equal((await formulaire('/oauth/jeton', { ...echange, code_verifier: 'a'.repeat(43) })).corps.error, 'invalid_grant');
  const bon = await formulaire('/oauth/jeton', echange);
  assert.equal(bon.status, 200);
  assert.equal((await formulaire('/oauth/jeton', { grant_type: 'refresh_token', refresh_token: bon.corps.refresh_token, client_id: 'https://autre.exemple/fiche' })).corps.error, 'invalid_grant');
  const neuf = await formulaire('/oauth/jeton', { grant_type: 'refresh_token', refresh_token: bon.corps.refresh_token, client_id: FICHE });
  assert.equal(neuf.status, 200);
  assert.equal((await appeler(neuf.corps.access_token, { method: 'ping' })).status, 200);
  assert.equal((await formulaire('/oauth/jeton', echange)).corps.error, 'invalid_grant');
  assert.equal((await appeler(neuf.corps.access_token, { method: 'ping' })).status, 401, 'le code rejoué referme l\'accès');
  assert.equal((await formulaire('/oauth/revoquer', { token: 'inconnu' })).status, 200);
});

test('un ancien jeton de renouvellement copié retire l\'accès, passé la grâce', () => {
  let t = 1e12;
  const journal = [];
  const agents = creerAgents({ donnees: join(banc.donnees, 'horloge') }, { maintenant: () => t, journaliser: (...a) => journal.push(a) });
  const a = agents.connecter({ personne: 'u1', nom: 'Essai', client: 'c', hote: 'h', projets: ['p'], ecrire: true });
  const b = agents.renouveler(a.refresh_token, 'c');
  assert.ok(agents.renouveler(a.refresh_token, 'c'), 'deux renouvellements à la fois');
  t += 2 * 60 * 1000;
  assert.ok(agents.reconnaitre(b.access_token));
  assert.equal(agents.renouveler(a.refresh_token, 'c'), null);
  assert.equal(agents.reconnaitre(b.access_token), null);
  assert.equal(journal[0][0], 'agent-retire');
  const c = agents.connecter({ personne: 'u1', nom: 'Essai', client: 'c', hote: 'h', projets: ['p'], ecrire: true });
  t += 61 * 60 * 1000;
  assert.equal(agents.reconnaitre(c.access_token), null, 'un jeton d\'accès vaut une heure');
  t += 31 * 24 * 60 * 60 * 1000;
  assert.equal(agents.renouveler(c.refresh_token, 'c'), null);
  assert.equal(agents.lister('u1').length, 0);
});

test('un agent enregistré par lui-même, sur le poste, et version 2026-07-28 du protocole', async () => {
  const r = await fetch(url('/oauth/enregistrer'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Terminal', redirect_uris: ['http://localhost:1234/callback'] }) });
  assert.equal(r.status, 201);
  const { client_id: id } = await r.json();
  assert.equal((await fetch(url('/oauth/enregistrer'), { method: 'POST', body: JSON.stringify({ redirect_uris: ['javascript:alert(1)'] }) })).status, 400);
  const page = await awa.aller(`/oauth/autoriser?${demande({ client_id: id, redirect_uri: 'http://localhost:9999/callback' })}`);
  assert.match(page.texte, /vous venez de lancer cette connexion vous-même/);
  const { access_token: jeton } = await connecter(awa, [P], { client_id: id, redirect_uri: 'http://localhost:9999/callback' });
  const meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} };
  const moderne = (method, params = {}, entetes = {}) => appeler(jeton, { method, params: { ...params, _meta: meta } }, { 'mcp-protocol-version': '2026-07-28', 'mcp-method': method, ...entetes });
  const d = (await moderne('server/discover')).corps.result;
  assert.deepEqual([d.resultType, d.supportedVersions, d.capabilities], ['complete', ['2026-07-28'], { tools: {} }]);
  const l = (await moderne('tools/list')).corps.result;
  assert.equal(l.cacheScope, 'private');
  const a = await moderne('tools/call', { name: 'projets_lister', arguments: {} }, { 'mcp-name': 'projets_lister' });
  assert.equal(a.corps.result.resultType, 'complete');
  assert.equal((await moderne('tools/call', { name: 'projets_lister' }, { 'mcp-name': 'autre' })).corps.error.code, -32020);
  assert.equal((await moderne('inconnue')).status, 404);
  const vieille = await appeler(jeton, { method: 'tools/list', params: { _meta: { ...meta, 'io.modelcontextprotocol/protocolVersion': '2030-01-01' } } }, { 'mcp-protocol-version': '2030-01-01' });
  assert.deepEqual([vieille.status, vieille.corps.error.code, vieille.corps.error.data.supported], [400, -32022, ['2026-07-28']]);
  assert.equal((await fetch(url('/mcp'), { headers: { authorization: `Bearer ${jeton}` } })).status, 405);
  assert.equal((await formulaire('/oauth/revoquer', { token: jeton })).status, 200);
  assert.equal((await appeler(jeton, { method: 'ping' })).status, 401);
});

test('clé personnelle : montrée une fois, changée, retirée ; aucun secret sur le disque', async () => {
  assert.equal((await awa.envoyer('/agents', { geste: 'cle', nom: '', droit: 'lire', projet: P })).status, 400);
  // Le studio dit à chacun où en est son agent sur ce projet : à connecter, connecté pour proposer, ou non offert (lecteur, ou assistant non permis).
  const agentDe = async (n, projet) => (await n.appeler('GET', `/studio/projets/${projet}`)).corps.agent;
  assert.deepEqual([await agentDe(awa, autre), await agentDe(moussa, P), await agentDe(moussa, autre)], ['possible', null, null]);
  const page = await awa.envoyer('/agents', { geste: 'cle', nom: 'Agent maison', droit: 'lire', projet: P });
  const cle = /value="(dfk_[^"]+)"/.exec(page.texte)[1];
  assert.deepEqual((await outil(cle, 'projets_lister')).projets.map((p) => p.droit), ['lire seulement']);
  assert.doesNotMatch((await awa.aller('/agents')).texte, /dfk_/);
  assert.doesNotMatch(readFileSync(join(banc.donnees, 'studio/agents.json'), 'utf8'), new RegExp(cle.slice(-43)));
  const id = /dfk_(a[0-9a-f]{16})_/.exec(cle)[1];
  assert.equal((await moussa.envoyer('/agents', { geste: 'retirer', acces: id })).status, 404, 'l\'agent d\'une autre personne');
  await awa.envoyer('/agents', { geste: 'modifier', acces: id, droit: 'proposer', projet: autre });
  assert.deepEqual((await outil(cle, 'projets_lister')).projets.map((p) => [p.projet, p.droit]), [[autre, 'lire et proposer']]);
  assert.equal(await agentDe(awa, autre), 'connecte');
  await awa.envoyer('/agents', { geste: 'retirer', acces: id });
  assert.equal((await appeler(cle, { method: 'ping' })).status, 401);
});

test('créer un projet depuis l\'agent : seulement si la personne l\'a permis, puis y proposer', async () => {
  const fatou = await banc.connecter('fatou');
  // Aucun projet à ouvrir : seule la case des prochains projets est proposée, déjà cochée ; sans elle, rien à autoriser.
  assert.match((await fatou.aller(`/oauth/autoriser?${demande()}`)).texte, /name="suivants" value="1" checked/);
  assert.equal((await fatou.envoyer('/oauth/autoriser', { demande: demande().toString(), geste: 'autoriser', droit: 'proposer' })).status, 400);
  assert.doesNotMatch((await awa.aller(`/oauth/autoriser?${demande()}`)).texte, /name="suivants" value="1" checked/);

  const { access_token: ferme } = await connecter(awa, [P]);
  assert.match((await outil(ferme, 'projet_creer', { nom: 'Interdit' })).erreur, /Mes prochains projets/);
  const page = await fatou.envoyer('/agents', { geste: 'cle', nom: 'Agent maison', droit: 'proposer', suivants: '1' });
  const cle = /value="(dfk_[^"]+)"/.exec(page.texte)[1];
  const id = /dfk_(a[0-9a-f]{16})_/.exec(cle)[1];
  assert.match((await fatou.aller('/agents')).texte, /Vos prochains projets/);
  assert.match((await outil(cle, 'projet_creer', { nom: 'Prêts', modele: '../..' })).erreur, /modele inconnu/);
  assert.match((await outil(cle, 'projet_creer', { nom: '***' })).erreur, /une lettre/);

  const cree = await outil(cle, 'projet_creer', { nom: 'Prêt de matériel' });
  assert.equal(cree.adresse, url(`/p/${cree.projet}/`));
  assert.match((await outil(cle, 'projet_creer', { nom: ' prêt  de matériel ' })).erreur, new RegExp(`« ${cree.projet} »`));
  assert.deepEqual((await outil(cle, 'projets_lister')).projets.map((p) => [p.projet, p.droit]), [[cree.projet, 'lire et proposer']]);
  const [module] = Object.keys((await outil(cle, 'projet_resume')).modules);
  const p = await outil(cle, 'proposer', { demande: 'Suivre les prêts', perimetre: [{ module }], operations: [{ op: 'ajouterEntite', module, entite: 'Pret', definition: { label: 'Prêt', key: 'numero', attributes: { numero: { type: 'text', label: 'Numéro', required: true } } }, pourquoi: 'la demande' }] });
  assert.ok(p.id, JSON.stringify(p));
  const vue = (await fatou.appeler('GET', `/p/${cree.projet}/api/propositions/${p.id}`)).corps;
  const acceptee = await fatou.appeler('POST', `/p/${cree.projet}/api/propositions/${p.id}/accepter`, { indices: [0], brouillon: true, version: vue.version });
  assert.equal(acceptee.status, 200, JSON.stringify(acceptee.corps));
  assert.match((await awa.aller('/agents')).texte, /Gestion des salles/);
  assert.equal(banc.registre.droit(cree.projet, banc.idDe('awa')), null, 'le projet n\'est ouvert à personne d\'autre');

  // Un projet créé dans le studio s'ouvre aussi à l'agent, tant que la case est cochée.
  const { corps: suivant } = await fatou.appeler('POST', '/studio/projets', { libelle: 'Registre', depart: 'modele', modele: 'registre-a-tenir' });
  assert.ok((await outil(cle, 'projets_lister')).projets.some((x) => x.projet === suivant.id));
  await fatou.envoyer('/agents', [['geste', 'modifier'], ['acces', id], ['droit', 'proposer'], ['projet', suivant.id]]);
  await fatou.appeler('POST', '/studio/projets', { libelle: 'À part' });
  assert.deepEqual((await outil(cle, 'projets_lister')).projets.map((x) => x.projet), [suivant.id]);
  assert.match((await outil(cle, 'projet_creer', { nom: 'Encore' })).erreur, /Mes prochains projets/);
  const oumar = await banc.connecter('oumar');
  assert.match((await oumar.aller('/administration/journal')).texte, /A créé le projet avec Agent maison/);
});

test('trop d\'appels, studio coupé, personne écartée : l\'agent s\'arrête', async () => {
  const oumar = await banc.connecter('oumar');
  const { access_token: jeton } = await connecter(moussa, [autre]);
  let dernier;
  for (let i = 0; i < 61; i += 1) dernier = await appeler(jeton, { method: 'ping' });
  assert.equal(dernier.status, 429);
  assert.ok(Number(dernier.entetes.get('retry-after')) > 0);

  const { access_token: autreJeton } = await connecter(moussa, [autre]);
  assert.equal((await oumar.envoyer('/administration/assistant', { geste: 'agents' })).status, 303);
  assert.equal((await appeler(autreJeton, { method: 'ping' })).status, 403);
  assert.equal((await fetch(url('/.well-known/oauth-protected-resource/mcp'))).status, 404);
  await oumar.envoyer('/administration/assistant', { geste: 'agents', autorise: '1' });
  assert.equal((await appeler(autreJeton, { method: 'ping' })).status, 200);
  assert.match((await oumar.aller('/administration/assistant')).texte, /Moussa Exemple/);
  assert.match((await oumar.aller('/administration/journal')).texte, /A proposé p\d+ avec Agent/);

  assert.equal((await oumar.envoyer('/administration/personnes', { geste: 'retirer', personne: banc.idDe('moussa') })).status, 303);
  assert.equal((await appeler(autreJeton, { method: 'ping' })).status, 401);
});

test('adresses de retour et de fiche admises', () => {
  for (const v of ['https://claude.ai/api/mcp/auth_callback', 'http://localhost:3118/callback', 'http://127.0.0.1/x', 'cursor://anysphere.cursor-retrieval/oauth/callback']) assert.ok(retourAdmis(v), v);
  for (const v of ['http://exemple.org/x', 'javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'https://a:b@exemple.org/', 'https://exemple.org/#x', '', null]) assert.ok(!retourAdmis(v), String(v));
  assert.ok(retourDeclare('http://127.0.0.1:5000/callback', ['http://127.0.0.1/callback']));
  assert.ok(!retourDeclare('http://127.0.0.1:5000/autre', ['http://127.0.0.1/callback']));
  assert.ok(!retourDeclare('https://exemple.org:444/r', ['https://exemple.org/r']));
  for (const ip of ['8.8.8.8', '2606:4700::1111']) assert.ok(adressePublique(ip), ip);
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fe80::1', 'fd00::1', '::ffff:10.0.0.1', '64:ff9b::a00:1', '2002:a00:1::']) assert.ok(!adressePublique(ip), ip);
});
