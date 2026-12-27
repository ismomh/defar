// Maquettes servies par le studio et wf chargé du CDN : lancé sans copie locale de wf (ni --wf ni DEFAR_WF), les pages
// de maquettes chargent wf.js et wf.css de jsdelivr à la version du registre (src/wf-registre.json). Ignoré sauf si
// DEFAR_CDN=obligatoire : le CDN n'est pas joignable partout (proxy, poste hors ligne) ; l'intégration continue l'exige.
// Intégrité : wf.js et wf.css portent l'empreinte sha384 du registre (integrity, crossorigin) ; le test vérifie que les
// octets servis par le CDN y correspondent (le navigateur, lui, refuse un fichier qui n'y correspond pas). La page du
// studio, elle, ne charge jamais wf.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CDN_WF } from '../src/maquettes/index.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const obligatoire = process.env.DEFAR_CDN === 'obligatoire';
const { version: VERSION, integrite: INTEGRITE } = JSON.parse(readFileSync(join(racine, 'src/wf-registre.json'), 'utf8'));
// Composants employés par les maquettes, dont wf-segmented (wf 0.11).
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

/** Prépare les maquettes comme le fait « Maquettes à montrer », et rend l'adresse de la première. */
async function preparerMaquettes(adresse) {
  const { origin, searchParams } = new URL(adresse);
  const page = await (await fetch(adresse)).text();
  assert.ok(!/\bwf\.(js|css)/.test(page), 'la page du studio ne charge pas wf');
  const r = await fetch(`${origin}/api/maquettes`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-defar-jeton': searchParams.get('jeton') }, body: '{}' });
  assert.equal(r.status, 200);
  return origin + (await r.json()).url;
}

test('maquettes du studio sans copie locale : wf.js et wf.css chargés du CDN à la version du registre', { skip: obligatoire ? false : 'DEFAR_CDN=obligatoire non demandé (le CDN jsdelivr est vérifié en intégration continue)' }, async () => {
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
    const empreintes = new Map();
    const echecs = [];
    const problemes = [];
    const externes = new Set();
    page.on('response', async (r) => {
      if (!r.url().startsWith(CDN_WF)) return;
      reponses.set(r.url(), r.status());
      try { empreintes.set(r.url(), `sha384-${createHash('sha384').update(await r.body()).digest('base64')}`); } catch { /* corps indisponible */ }
    });
    page.on('requestfailed', (r) => echecs.push(`${r.url()} : ${r.failure()?.errorText ?? 'échec'}`));
    page.on('request', (r) => { const u = new URL(r.url()); if (u.origin !== origine && !r.url().startsWith(CDN_WF)) externes.add(r.url()); });
    page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
    page.on('pageerror', (e) => problemes.push(e.message));

    await page.goto(await preparerMaquettes(adresse), { waitUntil: 'load' });
    // La page pointe sur le CDN, pas sur une copie servie par le studio.
    assert.deepEqual(await page.evaluate(() => [document.querySelector('link[rel="stylesheet"]').href, document.querySelector('script[src]').src]), [`${CDN_WF}wf.css`, `${CDN_WF}wf.js`]);
    // Empreintes du registre dans la page, crossorigin anonyme.
    assert.deepEqual(await page.evaluate(() => [document.querySelector('link[rel="stylesheet"]'), document.querySelector('script[src]')].map((e) => [e.integrity, e.crossOrigin])), [[INTEGRITE['wf.css'], 'anonymous'], [INTEGRITE['wf.js'], 'anonymous']]);
    await page.locator('.wf-layout').first().waitFor({ timeout: 30_000 });

    assert.deepEqual(echecs, [], 'aucune requête en échec');
    assert.equal(reponses.get(`${CDN_WF}wf.js`), 200, `wf.js servi par ${CDN_WF}`);
    assert.equal(reponses.get(`${CDN_WF}wf.css`), 200, `wf.css servi par ${CDN_WF}`);
    assert.equal(empreintes.get(`${CDN_WF}wf.js`), INTEGRITE['wf.js'], 'octets de wf.js servis par le CDN conformes à l\'empreinte du registre');
    assert.equal(empreintes.get(`${CDN_WF}wf.css`), INTEGRITE['wf.css'], 'octets de wf.css servis par le CDN conformes à l\'empreinte du registre');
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

// Sans réseau : le CDN est simulé (page.route) avec les fichiers de l'étiquette v<version> du clone de wf ;
// la page se charge. Avec un wf.js modifié d'un seul octet, le navigateur le refuse (intégrité) : wf ne
// s'exécute pas, même si le fichier altéré imite WF.version.
const WF_CLONE = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
const fichierEtiquette = (f) => { try { return execFileSync('git', ['-C', WF_CLONE, 'show', `v${VERSION}:lib/${f}`], { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }); } catch { return null; } };
let playwrightLocal = null;
try { playwrightLocal = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
if (playwrightLocal && !existsSync(playwrightLocal.chromium.executablePath())) playwrightLocal = null; // sans son navigateur
const etiquette = fichierEtiquette('wf.js');
const raisonLocale = playwrightLocal && etiquette ? false : `Playwright absent ou clone de wf (${WF_CLONE}) sans l'étiquette v${VERSION}`;

test('CDN simulé : fichier conforme chargé, fichier altéré refusé par le navigateur (integrity)', { skip: raisonLocale }, async () => {
  const temporaire = mkdtempSync(join(tmpdir(), 'defar-test-cdn-simule-'));
  const projet = join(temporaire, 'gestion-salles');
  cpSync(join(racine, 'examples/gestion-salles'), projet, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  const studio = lancerStudio(projet);
  let navigateur;
  try {
    const maquettes = await preparerMaquettes(await studio.adresse);
    navigateur = await playwrightLocal.chromium.launch();
    const css = fichierEtiquette('wf.css');
    const ouvrir = async (js) => {
      const page = await navigateur.newPage({ viewport: { width: 1280, height: 900 } });
      const problemes = [];
      page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
      await page.route(`${CDN_WF}**`, (route) => {
        const f = route.request().url().slice(CDN_WF.length);
        const corps = f === 'wf.js' ? js : f === 'wf.css' ? css : null;
        if (!corps) return route.fulfill({ status: 404, body: '' });
        return route.fulfill({ status: 200, body: corps, headers: { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/css', 'access-control-allow-origin': '*' } });
      });
      await page.goto(maquettes, { waitUntil: 'load' });
      return { page, problemes };
    };
    const bon = await ouvrir(etiquette);
    await bon.page.locator('.wf-layout').first().waitFor({ timeout: 30_000 });
    assert.equal(await bon.page.evaluate(() => window.WF?.version), VERSION);
    assert.equal(await bon.page.evaluate(() => getComputedStyle(document.querySelector('.wf-layout')).display), 'grid', 'wf.css appliquée');
    assert.deepEqual(bon.problemes, []);
    // Altéré : même version annoncée, un commentaire de plus.
    const altere = Buffer.concat([etiquette, Buffer.from('\n/* modifié */\n')]);
    const mauvais = await ouvrir(altere);
    await mauvais.page.waitForTimeout(1500);
    assert.equal(await mauvais.page.evaluate(() => window.WF), undefined, 'wf.js altéré non exécuté');
    assert.ok(mauvais.problemes.some((m) => /integrity/i.test(m)), `refus d'intégrité signalé : ${mauvais.problemes.join(' | ')}`);
  } finally {
    await navigateur?.close();
    await studio.arreter();
    rmSync(temporaire, { recursive: true, force: true });
  }
});
