// Bon de livraison dans le studio (maquette UX-A, docs/design/maquettes/UX-A-B-C-L5 ; docs/studio.md, « Bon de
// livraison ») : chaque réserve d'un bon a sa phrase simple, fabrication depuis le studio par l'exécution de
// référence, réserves marquées lues, signature refusée puis acceptée, péremption, archive d'un bon signé, échec d'un
// scénario tenu à l'écart absent de la page exportée ; dans Chromium (job « Studio dans un navigateur »), le parcours
// complet, de la vue d'ensemble à la signature, à 1 440 et 390 px.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { demarrerStudio } from '../src/studio/serveur.js';
import { decrireReserve, reservesParGroupe } from '../src/studio/reserves.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const SCENARIOS = 'modules/reservations/features/reserver-salle/scenarios.json';

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-studio-bon-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
let n = 0;
const copie = (projet) => {
  n += 1;
  const d = join(temporaire, `${projet}-${n}`);
  cpSync(join(racine, 'examples', projet), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));
const changer = (f, fn) => { const j = lireJson(f); fn(j); writeFileSync(f, `${JSON.stringify(j, null, 2)}\n`); };

async function avecStudio(dossier, fn) {
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule' });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(`${studio.base}${chemin}`, { method: methode, headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: corps === undefined ? undefined : JSON.stringify(corps) });
    const texte = await r.text();
    let json = null;
    try { json = JSON.parse(texte); } catch { /* page */ }
    return { status: r.status, corps: json, texte, entetes: r.headers };
  };
  try { return await fn(appeler, studio); } finally { await studio.fermer(); }
}
const reservesDe = (bon) => bon.groupes.flatMap((g) => g.reserves);

test('une réserve inconnue garde son texte, dans le groupe « autres »', () => {
  const espace = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
  const contexte = { lire: (f) => espace.lire?.(f), catalogue: new Map() };
  const r = decrireReserve('phrase que personne ne connaît', contexte);
  assert.equal(r.groupe, 'autres');
  assert.match(`${r.titre} ${r.texte}`, /phrase que personne ne connaît/i);
  assert.equal(reservesParGroupe(['phrase que personne ne connaît'], contexte).length, 1);
});

test('les réserves des courriels se disent en mots du métier', () => {
  const dites = [
    'Courriels : le manifeste ne dit pas où lire l\'adresse des personnes (auth.user.email) ; aucun courriel ne partira, les notifications restent dans l\'application.',
    'Courriels : l\'adresse « Courriel » (`rh-socle:Agent.email`) est facultative ; une personne sans adresse valable n\'est prévenue que dans l\'application.',
    'Courriels : message(s) dont aucun scénario ne constate l\'envoi (emailed) : « Réservation validée », « Rappel ».',
  ].map((t) => decrireReserve(t));
  assert.deepEqual(dites.map((r) => r.groupe), ['production', 'production', 'scenarios']);
  assert.match(dites[1].explication, /« Courriel »/);
  assert.equal(dites[2].explication, 'Messages concernés : « Réservation validée », « Rappel »');
});

test('fabriquer, lire, marquer, signer, périmer, archiver', async () => {
  const dossier = copie('epreuve-cloisonnement');
  await avecStudio(dossier, async (appeler, studio) => {
    assert.deepEqual((await appeler('GET', '/api/bon')).corps, { enCours: null, erreur: null, bon: null });
    assert.equal((await appeler('GET', '/api/projet')).corps.bon, undefined);
    assert.equal((await appeler('GET', '/api/bon/page')).status, 404);

    assert.equal((await appeler('POST', '/api/bon/fabriquer', {})).status, 202);
    assert.equal((await appeler('POST', '/api/bon/fabriquer', {})).status, 409, 'une seule fabrication à la fois');
    assert.ok((await appeler('GET', '/api/bon')).corps.enCours);
    await studio.bons.attendre();

    let { bon } = (await appeler('GET', '/api/bon')).corps;
    assert.equal(bon.verdict, 'conforme avec réserves');
    assert.deepEqual(bon.verifications.map((v) => v.etat), ['reussi', 'reussi', 'reussi', 'reussi', 'reussi', 'reserve']);
    assert.equal(bon.verifications[5].bilan, '1 vérifiée sur 4');
    assert.equal(bon.echecs, null);
    assert.equal(bon.structures.lignes.length, 8);
    // Aucune réserve de l'exemple ne tombe dans le groupe de repli, ni ne montre un nom technique en titre.
    assert.ok(bon.groupes.every((g) => g.cle !== 'autres'));
    const reserves = reservesDe(bon);
    assert.equal(reserves.length, bon.total);
    assert.equal(new Set(reserves.map((r) => r.id)).size, bon.total);

    const refus = await appeler('POST', '/api/bon/signer', { bon: bon.id, role: 'analyste', nom: 'Analyste fictif' });
    assert.equal(refus.status, 409);
    for (const r of reserves) assert.equal((await appeler('POST', '/api/bon/reserves', { bon: bon.id, reserve: r.id, lue: true })).status, 200);
    assert.equal((await appeler('POST', '/api/bon/reserves', { bon: 'un-autre', reserve: reserves[0].id, lue: true })).status, 409);
    assert.equal((await appeler('POST', '/api/bon/signer', { bon: bon.id, role: 'analyste', nom: '  ' })).status, 409);
    // L'aperçu ne va pas en production : seul l'analyste signe.
    assert.equal((await appeler('POST', '/api/bon/signer', { bon: bon.id, role: 'responsable', nom: 'Responsable fictif' })).status, 409);
    ({ bon } = (await appeler('POST', '/api/bon/signer', { bon: bon.id, role: 'analyste', nom: 'Analyste fictif' })).corps);
    assert.equal(bon.signatures[0].signe.nom, 'Analyste fictif');
    assert.equal(bon.signatures[1].signe, null);

    const page = await appeler('GET', '/api/bon/page');
    assert.match(page.entetes.get('content-disposition'), /bon-de-livraison-0\.1\.0\.html/);
    assert.match(page.texte, /Analyste fictif/);
    assert.match((await appeler('GET', '/api/bon/detail')).corps.markdown, /Bon de livraison/);

    // Le modèle change : le bon reste lisible, dit pourquoi il est périmé, et ne se signe plus.
    changer(join(dossier, 'app.json'), (j) => { j.label += ' bis'; });
    ({ bon } = (await appeler('GET', '/api/bon')).corps);
    assert.equal(bon.perime.total, 1);
    assert.match(bon.perime.textes[0], /bis/);
    assert.equal((await appeler('GET', '/api/projet')).corps.bon.perime, true);

    // Un bon signé que remplace une fabrication est archivé.
    await appeler('POST', '/api/bon/fabriquer', {});
    await studio.bons.attendre();
    assert.deepEqual(readdirSync(join(dossier, '.defar/bons')), [`${bon.id}.json`]);
    const nouveau = (await appeler('GET', '/api/bon')).corps.bon;
    assert.notEqual(nouveau.id, bon.id);
    assert.equal(nouveau.lues, 0);
    assert.equal(nouveau.perime, null);
  });
});

test('un échec : rien à signer ; un scénario tenu à l\'écart n\'entre pas dans la page exportée', async () => {
  const dossier = copie('gestion-salles');
  let libelle;
  changer(join(dossier, SCENARIOS), (j) => {
    const ecarte = j.scenarios.find((s) => s.holdout && s.steps.some((e) => e.expect?.values?.statut));
    libelle = ecarte.label;
    ecarte.steps.find((e) => e.expect?.values?.statut).expect.values.statut = 'ANNULEE';
    j.scenarios.find((s) => s.id === 'reservation-nominale').steps[0].expect.values.duree = 2;
  });
  await avecStudio(dossier, async (appeler, studio) => {
    await appeler('POST', '/api/bon/fabriquer', {});
    await studio.bons.attendre();
    const { bon } = (await appeler('GET', '/api/bon')).corps;
    assert.equal(bon.conforme, false);
    assert.equal(bon.echecs.rang, 1);
    assert.equal(bon.echecs.lignes.length, 2);
    assert.ok(bon.echecs.lignes.some((l) => l.tenuAEcart && l.titre === libelle));
    assert.match(bon.echecs.lignes.find((l) => !l.tenuAEcart).detail, /attendu 2, obtenu 1\.5/);
    assert.ok(bon.signatures.every((s) => s.motif));
    const page = (await appeler('GET', '/api/bon/page')).texte;
    assert.match(page, /attendu 2, obtenu 1\.5/);
    assert.ok(!page.includes(libelle), 'le libellé du scénario tenu à l\'écart reste dans le studio');
  });
});

// ---- Dans un navigateur ------------------------------------------------------------------------------------

const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* facultatif */ }
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const raison = (playwright && existsSync(join(WF, 'lib', 'wf.js'))) || obligatoire ? false : `wf (${WF}) ou Playwright absent`;

test('navigateur : de la vue d\'ensemble à la signature ; 1 440 et 390 px', { skip: raison }, async (t) => {
  const dossier = copie('epreuve-cloisonnement');
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule', wf: WF });
  let nav;
  try { nav = await playwright.chromium.launch(); } catch (e) { await studio.fermer(); if (obligatoire) throw e; t.skip(`chromium indisponible : ${e.message}`); return; }
  try {
    const page = await nav.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    const debordement = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

    await page.goto(`${studio.adresse}#/`);
    await page.locator('[data-carte-bon] wf-button[data-action="bon-fabriquer"]').click();
    await page.locator('[data-vue-bon] h1').waitFor();
    assert.match(page.url(), /#\/bon$/);
    // La fin de la fabrication arrive par le flux, sans recharger la page.
    await page.locator('[data-reserve]').first().waitFor({ timeout: 60000 });
    assert.equal(await page.locator('.studio-bon-verdict').innerText(), 'Conforme avec réserves');
    assert.match(await page.locator('wf-sidebar').getAttribute('items'), /Bon de livraison@#\/bon\{7\}/);
    assert.equal(await page.locator('wf-button[data-role="analyste"] button').isDisabled(), true);

    for (const id of await page.locator('[data-reserve]').evaluateAll((l) => l.map((e) => e.dataset.reserve))) {
      await page.locator(`[data-reserve="${id}"] input`).check();
      await page.locator(`[data-reserve="${id}"] wf-checkbox[checked]`).waitFor();
    }
    await page.locator('[data-section="signatures"]').click();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'studio-bon-signatures');
    assert.match(page.url(), /#\/bon$/);
    await page.locator('wf-input[data-signataire="analyste"] input').fill('Analyste fictif');
    await page.locator('wf-button[data-role="analyste"]').click();
    await page.getByText(/^Signé par Analyste fictif, le /).waitFor();
    assert.equal(await page.locator('wf-button[data-role="responsable"] button').isDisabled(), true);

    const [fichier] = await Promise.all([page.waitForEvent('download'), page.locator('wf-button[data-action="bon-exporter"]').click()]);
    assert.equal(fichier.suggestedFilename(), 'bon-de-livraison-0.1.0.html');

    assert.equal(await debordement(), 0);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await debordement(), 0);

    await page.goto(`${studio.adresse}#/`);
    await page.locator('[data-carte-bon]').getByText('Il est signé.', { exact: false }).waitFor();
    assert.equal(await debordement(), 0);
    assert.deepEqual(erreurs, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});
