// Studio servi par le CDN : lancé sans copie locale de wf (ni --wf ni DEFAR_WF), la page charge wf.js et
// wf.css de jsdelivr à la version du registre (src/wf-registre.json). Ignoré sauf si DEFAR_CDN=obligatoire :
// le CDN n'est pas joignable partout (proxy, poste hors ligne) ; l'intégration continue l'exige (job « studio »).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CDN_WF } from '../src/maquettes/index.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const obligatoire = process.env.DEFAR_CDN === 'obligatoire';
const VERSION = JSON.parse(readFileSync(join(racine, 'src/wf-registre.json'), 'utf8')).version;
// Composants dessinés par la page à son ouverture (tableau de bord), dont wf-segmented (wf 0.11).
const COMPOSANTS = ['wf-layout', 'wf-sidebar', 'wf-heading', 'wf-card', 'wf-button', 'wf-badge', 'wf-segmented', 'wf-table', 'wf-alert'];

/** Lance `npm run studio` (bin/studio.js) sans --wf ni DEFAR_WF, sur un port libre ; rend { adresse, arreter }. */
function lancerStudio(projet) {
  const env = { ...process.env };
  delete env.DEFAR_WF;
  const processus = spawn(process.execPath, [join(racine, 'bin/studio.js'), projet, '--catalogue', join(racine, 'examples/catalogue'), '--port', '0', '--moteur', 'simule'], { cwd: racine, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let sortie = '';
  const arreter = () => new Promise((ok) => {
    if (processus.exitCode !== null || processus.signalCode !== null) return ok();
    processus.once('exit', () => ok());
    processus.kill('SIGTERM');
  });
  const adresse = new Promise((ok, ko) => {
    const delai = setTimeout(() => ko(new Error(`le studio n'a pas donné son adresse en 30 s :\n${sortie}`)), 30_000);
    const lire = (morceau) => {
      sortie += morceau;
      const m = /Ouvrez : (http:\/\/127\.0\.0\.1:\d+\/\?jeton=\S+)/.exec(sortie);
      if (m) { clearTimeout(delai); ok(m[1]); }
    };
    processus.stdout.on('data', lire);
    processus.stderr.on('data', lire);
    processus.once('exit', (code) => { clearTimeout(delai); ko(new Error(`le studio s'est arrêté (code ${code}) :\n${sortie}`)); });
  });
  return { adresse, arreter };
}

test('page du studio sans copie locale : wf.js et wf.css chargés du CDN à la version du registre', { skip: obligatoire ? false : 'DEFAR_CDN=obligatoire non demandé (le CDN jsdelivr est vérifié en intégration continue)' }, async () => {
  let playwright;
  try { playwright = createRequire(import.meta.url)('playwright'); } catch { throw new Error('Playwright introuvable alors que DEFAR_CDN=obligatoire'); }
  const temporaire = mkdtempSync(join(tmpdir(), 'defar-test-cdn-'));
  const projet = join(temporaire, 'gestion-salles');
  cpSync(join(racine, 'examples/gestion-salles'), projet, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  const studio = lancerStudio(projet);
  let navigateur;
  try {
    const adresse = await studio.adresse;
    const origine = new URL(adresse).origin;
    navigateur = await playwright.chromium.launch();
    const page = await navigateur.newPage({ viewport: { width: 1280, height: 900 } });
    const reponses = new Map();
    const echecs = [];
    const problemes = [];
    const externes = new Set();
    page.on('response', (r) => { if (r.url().startsWith(CDN_WF)) reponses.set(r.url(), r.status()); });
    page.on('requestfailed', (r) => echecs.push(`${r.url()} : ${r.failure()?.errorText ?? 'échec'}`));
    page.on('request', (r) => { const u = new URL(r.url()); if (u.origin !== origine && !r.url().startsWith(CDN_WF)) externes.add(r.url()); });
    page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
    page.on('pageerror', (e) => problemes.push(e.message));

    await page.goto(adresse, { waitUntil: 'load' });
    // La page pointe sur le CDN, pas sur une copie servie par le studio.
    assert.deepEqual(await page.evaluate(() => [document.querySelector('link[rel="stylesheet"]').href, document.querySelector('script[src]').src]), [`${CDN_WF}wf.css`, `${CDN_WF}wf.js`]);
    await page.getByRole('heading', { name: 'À traiter' }).waitFor({ timeout: 30_000 });

    assert.deepEqual(echecs, [], 'aucune requête en échec');
    assert.equal(reponses.get(`${CDN_WF}wf.js`), 200, `wf.js servi par ${CDN_WF}`);
    assert.equal(reponses.get(`${CDN_WF}wf.css`), 200, `wf.css servi par ${CDN_WF}`);
    assert.deepEqual([...externes], [], 'aucune autre adresse externe que le CDN de wf');
    // wf.js exécuté, à la version du registre, et ses composants définis.
    assert.equal(await page.evaluate(() => window.WF?.version), VERSION, 'wf.js du CDN à la version du registre');
    const indefinis = await page.evaluate((noms) => noms.filter((n) => !customElements.get(n)), COMPOSANTS);
    assert.deepEqual(indefinis, [], 'composants wf définis');
    // wf.css appliquée : le squelette de wf.js (classe wf-layout) reçoit la grille de wf.css.
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.wf-layout')).display), 'grid', 'wf.css appliquée');
    assert.equal(await page.locator('.wf-broken').count(), 0);
    assert.deepEqual(problemes, [], 'aucune erreur dans la console');
  } finally {
    await navigateur?.close();
    await studio.arreter();
    rmSync(temporaire, { recursive: true, force: true });
  }
});
