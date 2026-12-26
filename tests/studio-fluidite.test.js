// Studio, passage d'une page à l'autre avec un serveur lent (docs/studio.md, « Passer d'une page à l'autre ») : le menu
// suit le clic aussitôt, une page déjà lue s'affiche sans attendre, une page neuve montre sa silhouette, et une réponse
// en retard n'écrase jamais la page ouverte depuis.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const avecNavigateur = playwright && existsSync(join(WF, 'lib', 'wf.js'));
const raison = avecNavigateur || process.env.DEFAR_NAVIGATEUR === 'obligatoire' ? false : `wf (${WF}) ou Playwright absent`;

const ATTENTE = 700; // ms ajoutées à chaque réponse de l'API, une fois la page ouverte
let temporaire; let studio; let navigateur; let page; let delai = 0; let dossier;
const erreurs = [];
const demandes = [];
before(async () => {
  if (raison) return;
  temporaire = mkdtempSync(join(tmpdir(), 'defar-test-fluidite-'));
  dossier = join(temporaire, 'projet');
  cpSync(join(racine, 'examples/suivi-achats'), dossier, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  studio = await demarrerStudio(dossier, { catalogue: join(racine, 'examples/catalogue'), wf: WF, moteur: 'simule' });
  navigateur = await playwright.chromium.launch();
  page = await navigateur.newPage({ viewport: { width: 1360, height: 900 } });
  page.on('pageerror', (e) => erreurs.push(e.message));
  await page.route('**/api/**', async (r) => {
    const adresse = new URL(r.request().url());
    demandes.push(`${adresse.pathname}${adresse.search}`);
    if (delai && adresse.pathname !== '/api/flux') await new Promise((ok) => { setTimeout(ok, delai); });
    await r.continue().catch(() => {});
  });
  await page.goto(`${studio.base}/?jeton=${studio.jeton}`);
  await page.waitForSelector('html[data-flux="ouvert"] wf-sidebar a');
});
after(async () => {
  await navigateur?.close();
  await studio?.fermer();
  if (temporaire) rmSync(temporaire, { recursive: true, force: true });
});

const contenu = () => page.evaluate(() => {
  const m = document.querySelector('main.wf-layout-main');
  return { titre: m.querySelector('h1')?.textContent, enAttente: m.hasAttribute('data-en-attente'), silhouette: Boolean(m.querySelector('.studio-silhouette')), menu: document.querySelector('wf-sidebar a[aria-current], wf-sidebar .is-active')?.textContent.trim() };
});
/** Ouvre une adresse et rend ce que montre la page `ms` plus tard. */
const ouvrir = async (adresse, ms) => {
  await page.evaluate((a) => { location.hash = a; }, adresse);
  await page.waitForTimeout(ms);
  return contenu();
};
const posee = () => page.waitForFunction(() => !document.querySelector('main.wf-layout-main').hasAttribute('data-en-attente'));

test('page jamais lue : le menu suit aussitôt, la silhouette vient, puis la page', { skip: raison }, async () => {
  delai = ATTENTE;
  const debut = await ouvrir('#/besoin', 0);
  assert.match(debut.menu, /Besoin/);
  await page.waitForTimeout(300);
  const attente = await contenu();
  assert.deepEqual([attente.titre, attente.enAttente, attente.silhouette], ['Besoin', true, true]);
  await posee();
  assert.equal((await contenu()).silhouette, false);
});

test('page déjà lue : elle s\'affiche sans attendre le serveur', { skip: raison }, async () => {
  delai = 0;
  for (const a of ['#/modele/objets', '#/modele/application', '#/modele/essai', '#/modele/scenarios', '#/anomalies', '#/bon']) { await ouvrir(a, 150); await posee(); }
  await page.waitForTimeout(300);
  delai = ATTENTE;
  for (const [a, titre] of [['#/besoin', 'Besoin'], ['#/modele/objets', 'Objets gérés'], ['#/modele/application', 'Application'], ['#/modele/essai', 'Jeu d\'essai'], ['#/modele/scenarios', 'Scénarios'], ['#/anomalies', 'Anomalies'], ['#/', 'Suivi des achats']]) {
    const p = await ouvrir(a, 300);
    assert.deepEqual([p.titre, p.enAttente, p.silhouette], [titre, false, false], a);
  }
});

test('page neuve : ses lectures partent ensemble, en un aller-retour', { skip: raison }, async () => {
  await ouvrir('#/', ATTENTE * 2);
  const debut = Date.now();
  await ouvrir('#/brouillon', 0);
  await page.waitForFunction(() => !document.querySelector('main [data-page-en-attente]') && document.querySelector('main h1')?.textContent !== 'Suivi des achats' && !document.querySelector('main.wf-layout-main').hasAttribute('data-en-attente'));
  assert.ok(Date.now() - debut < ATTENTE * 1.8, 'une seule attente, pas deux à la suite');
});

test('une réponse en retard n\'écrase pas la page ouverte depuis', { skip: raison }, async () => {
  await ouvrir('#/propositions', ATTENTE * 2);
  await ouvrir('#/anomalies?gravite=erreur', 100);
  await ouvrir('#/livrees', 100);
  await ouvrir('#/propositions', 100);
  await page.waitForTimeout(ATTENTE * 3);
  const p = await contenu();
  assert.deepEqual([p.titre, p.enAttente], ['Propositions', false]);
  assert.match(p.menu, /Propositions/);
});

test('un lien survolé lit sa fiche d\'avance : l\'ouvrir est immédiat, sans la redemander', { skip: raison }, async () => {
  await ouvrir('#/modele/objets', ATTENTE * 2);
  const lien = page.locator('a[data-ligne-objet]:visible').nth(1);
  demandes.length = 0;
  await lien.hover();
  await page.waitForTimeout(ATTENTE + 400);
  const fiches = () => demandes.filter((d) => d.startsWith('/api/modele/element')).length;
  assert.equal(fiches(), 1);
  await lien.click();
  await page.waitForTimeout(300);
  assert.equal((await contenu()).enAttente, false);
  assert.ok(await page.locator('[data-modele-detail] [data-titre-fiche]').count());
  await page.waitForTimeout(ATTENTE * 1.5);
  assert.equal(fiches(), 1);
});

test('page montrée d\'avance, modèle changé entre-temps : la relecture la met à jour', { skip: raison }, async () => {
  delai = 0;
  await ouvrir('#/modele/application', 300);
  await ouvrir('#/', 300);
  const f = join(dossier, 'app.json');
  const app = JSON.parse(readFileSync(f, 'utf8'));
  writeFileSync(f, JSON.stringify({ ...app, label: 'Achats renommés' }, null, 2));
  await page.evaluate(() => { location.hash = '#/modele/application'; });
  await page.waitForFunction(() => /Achats renommés/.test(document.querySelector('main')?.textContent ?? ''));
});

test('chaque page se dessine sans erreur avant l\'arrivée de ses lectures', { skip: raison }, async () => {
  for (const vue of ['modele/objets', 'modele/cycles', 'modele/ecrans', 'modele/droits', 'modele/automatismes', 'modele/automatismes/@nouveau', 'modele/parametres', 'modele/documents', 'modele/reprises', 'modele/structures', 'modele/regles', 'modele/application', 'modele/essai', 'modele/scenarios', 'propositions/p1', 'assistant', 'brouillon', 'brouillon/revue', 'livrees', 'livrees/effet', 'besoin', 'bon', 'anomalies', 'nouvelle']) {
    // Page rechargée sur l'accueil, puis serveur lent : rien de la page visée n'est connu du navigateur.
    delai = 0;
    await page.goto(`${studio.base}/?jeton=${studio.jeton}&vue=${encodeURIComponent(vue)}#/`);
    await page.waitForSelector('html[data-flux="ouvert"] wf-sidebar a');
    delai = 400;
    const p = await ouvrir(`#/${vue}`, 220);
    assert.ok(p.titre, vue);
    assert.equal(await page.locator('[data-studio-indisponible]').count(), 0, vue);
    await posee();
  }
  assert.deepEqual(erreurs, []);
});
