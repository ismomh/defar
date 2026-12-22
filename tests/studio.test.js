// Studio de l'analyste : API (lister, lire, accepter un sous-ensemble, refuser, refus d'une proposition
// invalide, écriture limitée au projet), registre partagé avec l'assistant, et page dans un navigateur
// (Playwright et copie locale de wf, ignoré s'ils manquent).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { get } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { ouvrirSession } from '../src/assistant/outils.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-studio-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = (nom) => {
  const d = join(temporaire, nom, 'projet');
  cpSync(join(racine, 'examples/gestion-salles'), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));

import { DEMANDE, PERIMETRE, OPERATIONS } from './studio-exemple.js';

/** Studio démarré sur une copie ; appeler(methode, chemin, corps, { jeton }) rend { status, corps }. */
async function ouvrir(nom) {
  const dossier = copie(nom);
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE });
  const appeler = async (methode, chemin, corps, { jeton = studio.jeton, type = 'application/json' } = {}) => {
    const r = await fetch(studio.base + chemin, { method: methode, headers: { ...(jeton ? { 'x-defar-jeton': jeton } : {}), ...(corps !== undefined ? { 'content-type': type } : {}) }, body: corps !== undefined ? JSON.stringify(corps) : undefined });
    return { status: r.status, corps: await r.json().catch(() => null) };
  };
  return { dossier, studio, appeler };
}

describe('API du studio', () => {
  test('page et résumé du projet ; l\'API exige le jeton du lancement', async () => {
    const { studio, appeler } = await ouvrir('resume');
    try {
      const page = await fetch(studio.base);
      assert.equal(page.status, 200);
      assert.match(await page.text(), /wf\.js/);
      assert.equal((await appeler('GET', '/api/projet', undefined, { jeton: null })).status, 401);
      assert.equal((await appeler('GET', '/api/projet', undefined, { jeton: 'mauvais' })).status, 401);
      const { status, corps } = await appeler('GET', '/api/projet');
      assert.equal(status, 200);
      assert.equal(corps.app.label, 'Gestion des salles');
      // GET /api/projet est réduit aux compteurs (chantier 14, décision 5) ; les éléments sont dans l'index.
      assert.equal(corps.modules, undefined);
      assert.deepEqual(corps.compteurs, [{ module: 'reservations', entites: 3, fonctionnalites: 3, cycles: 1, ecrans: 7, roles: 3, automatismes: 0, parametres: 0 }]);
      const m = (await appeler('GET', '/api/modele/index')).corps.modules[0];
      assert.equal(m.nom, 'reservations');
      assert.deepEqual(m.entites.map((e) => e.nom), ['TypeSalle', 'Salle', 'Reservation']);
      assert.deepEqual(m.fonctionnalites.map((f) => f.nom).sort(), ['gerer-salles', 'reserver-salle', 'valider-reservation']);
      assert.equal(corps.validation.valide, true);
      assert.equal(corps.validation.erreurs, 0);
      // Le jeton passe aussi dans l'adresse ; un autre hôte que la machine locale est refusé.
      assert.equal((await fetch(`${studio.base}/api/projet?jeton=${studio.jeton}`)).status, 200);
      const autreHote = await new Promise((ok, ko) => get({ host: '127.0.0.1', port: studio.port, path: `/api/projet?jeton=${studio.jeton}`, headers: { host: 'exemple.com' } }, (r) => { r.resume(); ok(r.statusCode); }).on('error', ko));
      assert.equal(autreHote, 403);
    } finally { await studio.fermer(); }
  });

  test('créer, lister, lire une proposition, puis n\'en accepter qu\'une partie : écriture et revalidation', async () => {
    const { dossier, studio, appeler } = await ouvrir('accepter');
    try {
      const cree = await appeler('POST', '/api/propositions', { demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS });
      assert.equal(cree.status, 201, JSON.stringify(cree.corps));
      const id = cree.corps.id;
      assert.equal(id, 'p1');
      assert.equal(cree.corps.statut, 'en attente');
      assert.equal(cree.corps.valide, true, JSON.stringify(cree.corps.introduites));
      assert.deepEqual(cree.corps.lignes.map((l) => l.signalements), [[], [], [], [], ['ajouté par hypothèse'], ['hors périmètre', 'sensible']]);
      assert.ok(cree.corps.lignes.every((l) => l.changements.length && l.pourquoi));
      assert.ok(existsSync(join(dossier, '.defar/propositions/p1.json')), 'la proposition est enregistrée dans le projet');
      assert.ok(!readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8').includes('MotifRejet'), 'rien n\'est écrit avant acceptation');

      const liste = await appeler('GET', '/api/propositions');
      assert.deepEqual(liste.corps.map((p) => [p.id, p.statut, p.lignes, p.horsPerimetre, p.hypotheses]), [['p1', 'en attente', 6, 1, 1]]);
      const lue = await appeler('GET', `/api/propositions/${id}`);
      assert.equal(lue.corps.demande, DEMANDE);
      assert.equal(lue.corps.empreinte, undefined);

      const r = await appeler('POST', `/api/propositions/${id}/accepter`, { indices: [0, 1, 2, 3, 4] });
      assert.equal(r.status, 200, JSON.stringify(r.corps));
      assert.equal(r.corps.acceptees, 5);
      assert.equal(r.corps.rejetees, 1);
      assert.equal(r.corps.valide, true);
      assert.equal(r.corps.proposition.statut, 'acceptée');
      assert.deepEqual(r.corps.proposition.decision.indices, [0, 1, 2, 3, 4]);
      const domaine = lireJson(join(dossier, 'modules/reservations/domain.json'));
      assert.ok(domaine.entities.MotifRejet && domaine.entities.Reservation.relations.motifRejet);
      assert.ok(lireJson(join(dossier, 'modules/reservations/features/reserver-salle/workflow.json')).transitions[2].requires.includes('motifRejet'));
      assert.ok(!lireJson(join(dossier, 'modules/reservations/roles.json')).roles.demandeur.features.includes('gerer-salles'), 'la ligne non choisie n\'est pas écrite');
      assert.equal((await appeler('GET', '/api/projet')).corps.validation.valide, true);
      // Une décision ne se prend qu'une fois.
      const encore = await appeler('POST', `/api/propositions/${id}/accepter`, {});
      assert.equal(encore.status, 400);
      assert.match(encore.corps.erreur, /déjà acceptée/);
    } finally { await studio.fermer(); }
  });

  test('refuser : rien n\'est écrit ; une proposition dont un fichier écrit a changé est périmée, rejouée à l\'acceptation, acceptée au second clic', async () => {
    const { dossier, studio, appeler } = await ouvrir('refuser');
    try {
      const avant = readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8');
      const p1 = (await appeler('POST', '/api/propositions', { demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS.slice(0, 2) })).corps.id;
      const p2 = (await appeler('POST', '/api/propositions', { demande: 'Une note', perimetre: PERIMETRE, operations: [OPERATIONS[4]] })).corps.id;
      assert.deepEqual([p1, p2], ['p1', 'p2']);
      const refus = await appeler('POST', `/api/propositions/${p1}/refuser`, {});
      assert.equal(refus.status, 200);
      assert.equal(readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8'), avant);
      assert.equal((await appeler('GET', `/api/propositions/${p1}`)).corps.statut, 'refusée');
      assert.equal((await appeler('POST', `/api/propositions/${p1}/accepter`, {})).status, 400);
      // p3 accepté : p2, préparée avant et qui écrit le même domain.json, est périmée dans la liste (statut calculé).
      const p3 = (await appeler('POST', '/api/propositions', { demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS.slice(0, 2) })).corps.id;
      assert.equal((await appeler('POST', `/api/propositions/${p3}/accepter`, {})).status, 200);
      assert.equal((await appeler('GET', '/api/propositions')).corps.find((p) => p.id === p2).statut, 'périmée');
      // Son acceptation sans corps (version relue : sa base) n'écrit rien : elle est rejouée sur l'état actuel.
      const apresP3 = readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8');
      const rejouee = await appeler('POST', `/api/propositions/${p2}/accepter`, {});
      assert.equal(rejouee.status, 400);
      assert.match(rejouee.corps.erreur, /rejouée sur l'état actuel.*Relisez-la/);
      assert.equal(rejouee.corps.code, 'proposition-rejouee');
      assert.equal(readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8'), apresP3, 'rien n\'est écrit');
      // Mêmes résumés : p2 repasse « en attente », et la seconde acceptation est écrite.
      assert.equal((await appeler('GET', '/api/propositions')).corps.find((p) => p.id === p2).statut, 'en attente');
      assert.equal(lireJson(join(dossier, '.defar/propositions/p2.json')).statut, 'en attente', '« périmée » n\'est jamais écrit au registre');
      const seconde = await appeler('POST', `/api/propositions/${p2}/accepter`, {});
      assert.equal(seconde.status, 200, JSON.stringify(seconde.corps));
      assert.equal(lireJson(join(dossier, 'modules/reservations/domain.json')).entities.Reservation.attributes.commentaire.help, OPERATIONS[4].changements.help);
    } finally { await studio.fermer(); }
  });

  test('deux acceptations simultanées : la seconde est rejouée sans rien écrire, puis acceptée à l\'appel suivant ; rien n\'est écrasé', async () => {
    const { dossier, studio, appeler } = await ouvrir('simultanees');
    try {
      const p1 = (await appeler('POST', '/api/propositions', { demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS.slice(0, 2) })).corps.id;
      const p2 = (await appeler('POST', '/api/propositions', { demande: 'Une note', perimetre: PERIMETRE, operations: [OPERATIONS[4]] })).corps.id;
      const [r1, r2] = await Promise.all([appeler('POST', `/api/propositions/${p1}/accepter`, {}), appeler('POST', `/api/propositions/${p2}/accepter`, {})]);
      assert.deepEqual([r1.status, r2.status], [200, 400]);
      assert.match(r2.corps.erreur, /rejouée sur l'état actuel.*Relisez-la/);
      assert.ok(lireJson(join(dossier, 'modules/reservations/domain.json')).entities.MotifRejet, 'les écritures de la première acceptation restent');
      const r3 = await appeler('POST', `/api/propositions/${p2}/accepter`, {});
      assert.equal(r3.status, 200, JSON.stringify(r3.corps));
      const domaine = lireJson(join(dossier, 'modules/reservations/domain.json'));
      assert.ok(domaine.entities.MotifRejet && domaine.entities.Reservation.relations.motifRejet, 'la première acceptation n\'est pas écrasée');
      assert.equal(domaine.entities.Reservation.attributes.commentaire.help, OPERATIONS[4].changements.help, 'la seconde, rejouée, est écrite');
      const [d1, d2] = await Promise.all([appeler('POST', `/api/propositions/${p1}/accepter`, {}), appeler('POST', `/api/propositions/${p1}/refuser`, {})]);
      assert.deepEqual([d1.status, d2.status], [400, 400]);
    } finally { await studio.fermer(); }
  });

  test('une proposition invalide est refusée avec un message, sans rien enregistrer', async () => {
    const { dossier, studio, appeler } = await ouvrir('invalide');
    try {
      const sansPourquoi = await appeler('POST', '/api/propositions', { demande: 'x', operations: [{ op: 'ajouterAttribut', module: 'reservations', entite: 'Salle', attribut: 'a', definition: { type: 'text' } }] });
      assert.equal(sansPourquoi.status, 400);
      assert.match(sansPourquoi.corps.erreur, /pourquoi/);
      const inconnue = await appeler('POST', '/api/propositions', { demande: 'x', operations: [{ op: 'inventer', pourquoi: 'x' }] });
      assert.match(inconnue.corps.erreur, /opération inconnue/);
      const impossible = await appeler('POST', '/api/propositions', { demande: 'x', operations: [OPERATIONS[0], { op: 'supprimerAttribut', module: 'reservations', entite: 'Salle', attribut: 'inexistant', pourquoi: 'x' }] });
      assert.equal(impossible.status, 400);
      assert.equal(impossible.corps.indice, 1);
      assert.equal((await appeler('POST', '/api/propositions', { demande: 'x', operations: [] })).status, 400);
      assert.equal((await appeler('POST', '/api/propositions', { demande: 'x', operations: OPERATIONS }, { type: 'text/plain' })).status, 415);
      // Indices hors de la proposition.
      const p = (await appeler('POST', '/api/propositions', { demande: 'x', perimetre: PERIMETRE, operations: OPERATIONS.slice(0, 1) })).corps.id;
      assert.equal((await appeler('POST', `/api/propositions/${p}/accepter`, { indices: [3] })).status, 400);
      assert.equal((await appeler('POST', `/api/propositions/${p}/accepter`, { indices: [] })).status, 400);
      assert.deepEqual(readdirSync(join(dossier, '.defar/propositions')), ['p1.json'], 'seule la proposition bien formée est enregistrée');
      assert.equal((await appeler('GET', '/api/propositions/p99')).status, 400);
    } finally { await studio.fermer(); }
  });

  test('écriture limitée au projet : un fichier hors du projet ou caché est refusé', async () => {
    const { dossier, studio, appeler } = await ouvrir('limites');
    try {
      for (const fichier of ['../evasion.json', '/tmp/evasion.json', 'modules/../../evasion.json', '.defar/propositions/p9.json', 'modules/reservations/x.js']) {
        const r = await appeler('POST', '/api/propositions', { demande: 'x', operations: [{ op: 'ajouter', fichier, chemin: '', valeur: { pirate: true }, pourquoi: 'x' }] });
        assert.equal(r.status, 400, fichier);
        assert.match(r.corps.erreur, /n'est pas un fichier de métadonnées du projet/);
      }
      assert.ok(!existsSync(join(dossier, '..', 'evasion.json')));
      // Les fichiers servis restent ceux du studio : pas de remontée dans l'arborescence.
      assert.equal((await fetch(`${studio.base}/wf/..%2F..%2Fpackage.json`)).status, 404);
      assert.equal((await fetch(`${studio.base}/m/${studio.jeton}/..%2F..%2Fapp.json`)).status, 404);
    } finally { await studio.fermer(); }
  });

  test('registre partagé : une proposition de l\'assistant (session MCP) se décide dans le studio', async () => {
    const { dossier, studio, appeler } = await ouvrir('partage');
    try {
      const assistant = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
      const p = await assistant.proposer({ demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS.slice(0, 2) });
      const liste = (await appeler('GET', '/api/propositions')).corps;
      assert.deepEqual(liste.map((x) => [x.id, x.source]), [[p.id, 'assistant']]);
      assert.equal((await appeler('POST', `/api/propositions/${p.id}/accepter`, { indices: [0] })).corps.acceptees, 1);
      // L'assistant voit le projet modifié par le studio, et la décision.
      assert.ok(assistant.resumer().modules.reservations.entites.MotifRejet);
      await assert.rejects(() => assistant.accepter(p.id), /déjà acceptée/);
    } finally { await studio.fermer(); }
  });
});

// ---- Dans un navigateur (Playwright et copie locale de wf ; ignoré s'ils manquent) --------------------

let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const avecNavigateur = playwright && existsSync(join(WF, 'lib', 'wf.js'));
// DEFAR_NAVIGATEUR=obligatoire (intégration continue) : pas d'abandon silencieux, un manque fait échouer.
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';

test('dans un navigateur : revue d\'une proposition et acceptation d\'une sélection', { skip: avecNavigateur || obligatoire ? false : `wf (${WF}) ou Playwright absent` }, async (t) => {
  if (!avecNavigateur) throw new Error(`Playwright ou wf (${WF}) absent alors que DEFAR_NAVIGATEUR=obligatoire`);
  const dossier = copie('navigateur');
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF });
  let navigateur;
  try {
    navigateur = await playwright.chromium.launch();
  } catch (e) {
    await studio.fermer();
    if (obligatoire) throw e;
    t.skip(`chromium indisponible : ${e.message}`);
    return;
  }
  const problemes = [];
  try {
    const assistant = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
    const { id } = await assistant.proposer({ demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS });
    const page = await navigateur.newPage({ viewport: { width: 1280, height: 900 } });
    page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
    page.on('pageerror', (e) => problemes.push(e.message));
    await page.goto(studio.adresse);
    await page.getByRole('heading', { name: 'À traiter' }).waitFor();
    assert.equal(await page.locator('.wf-broken').count(), 0);
    await page.goto(`${studio.adresse}#/propositions/${id}`);
    await page.locator('[data-ligne]').first().waitFor();
    assert.equal(await page.locator('[data-ligne]').count(), 6);
    assert.equal(await page.locator('[data-point]').count(), 2, 'deux lignes à trancher : l\'hypothèse et le droit hors de la demande');
    assert.equal(await page.getByText('Hors de la demande', { exact: true }).count(), 1);
    assert.equal(await page.getByText('Hypothèse de l\'assistant', { exact: true }).count(), 1);
    // Résumés en termes du modèle ; les pointeurs JSON ne sont que dans le détail technique, replié.
    // (la vue « écran » le reprend dans sa liste des changements : on compte dans les lignes)
    assert.equal(await page.locator('[data-ligne]').getByText('Champ « Motif de rejet » ajouté dans la carte « Détail » de l\'écran « Réservations à valider ».', { exact: true }).count(), 1);
    // L'onglet « Modèle » se dessine quand on l'ouvre (docs/conception-studio-echelle.md, section 4).
    assert.equal(await page.locator('[data-vue-ecran]').count(), 0, 'onglet « Modèle » pas encore dessiné');
    await page.locator('wf-tabs[data-onglets="revue"] .wf-tab-btn', { hasText: 'Modèle' }).click();
    await page.locator('[data-vue-ecran] wf-specs').first().waitFor();
    assert.equal(await page.locator('[data-vue-ecran] wf-specs').getByText('Champ « Motif de rejet » ajouté', { exact: false }).count(), 1);
    assert.equal(await page.locator('[data-ligne]').getByText('La transition « Rejeter » exige désormais « Motif de rejet ».', { exact: true }).count(), 1);
    assert.equal(await page.locator('[data-ligne] details.studio-technique > summary', { hasText: 'Détail technique' }).count(), 6);
    assert.equal(await page.locator('details.studio-technique[open]').count(), 0);
    assert.equal(await page.getByText('/transitions/2/requires/1', { exact: false }).first().isVisible(), false);
    // Aucun choix d'office ; « Écrire dans le projet » reste inactif tant qu'il en manque un ; « Tout garder » laisse les points.
    const accepter = page.locator('[data-actions-revue] wf-button[data-action="accepter"] button');
    const compte = page.locator('[data-compte-revue]');
    assert.equal(await page.locator('wf-segmented[data-decision]').count(), 6, 'un choix par ligne');
    assert.equal(await page.locator('[data-point] [aria-checked="true"], [data-point] [aria-pressed="true"]').count(), 0, 'aucune décision prise d\'office');
    assert.equal(await accepter.isDisabled(), true);
    assert.equal((await compte.textContent()).trim(), 'Il reste 6 choix à faire');
    await page.locator('wf-button[data-action="revue-tout-garder"]').click();
    assert.equal((await compte.textContent()).trim(), 'Il reste 2 choix à faire');
    await page.locator('[data-point="4"] button', { hasText: 'Garder' }).click();
    assert.equal(await accepter.isDisabled(), true, 'un point attend encore');
    assert.equal((await compte.textContent()).trim(), 'Il reste 1 choix à faire');
    await page.locator('[data-point="5"] button', { hasText: 'Écarter' }).click();
    assert.equal(await accepter.isDisabled(), false);
    assert.match((await compte.textContent()).trim(), /^5 lignes gardées sur 6/);
    // L'API reçoit la liste des lignes retenues, les lignes gardées.
    const envoyes = [];
    page.on('request', (r) => { if (r.method() === 'POST' && /\/accepter$/.test(r.url())) envoyes.push(JSON.parse(r.postData())); });
    await page.locator('[data-actions-revue] wf-button[data-action="accepter"]').first().click();
    await page.getByText('5 lignes écrites dans le projet').waitFor();
    assert.deepEqual(envoyes.map((c) => c.indices), [[0, 1, 2, 3, 4]]);
    assert.equal(await page.locator('wf-badge', { hasText: 'Non retenue' }).count(), 1, 'la ligne hors périmètre est marquée non retenue');
    assert.equal(await page.locator('.wf-broken').count(), 0);
    const domaine = lireJson(join(dossier, 'modules/reservations/domain.json'));
    assert.equal(domaine.entities.Reservation.attributes.commentaire.help, 'Obligatoire si le motif est « autre »');
    assert.ok(!lireJson(join(dossier, 'modules/reservations/roles.json')).roles.demandeur.features.includes('gerer-salles'));
    assert.deepEqual(problemes, []);
  } finally {
    await navigateur.close();
    await studio.fermer();
  }
});
