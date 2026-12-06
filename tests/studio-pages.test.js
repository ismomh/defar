// Studio dans un navigateur (Playwright et un clone de wf, sinon ignoré) : conversation avec le moteur
// simulé, vues métier de la proposition, acceptation dans un brouillon, publication ; page « Besoin »
// (scénarios joués, hypothèse confirmée).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { DEMANDE, SCRIPT_ASSISTANT } from './studio-exemple.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const avecNavigateur = playwright && existsSync(join(WF, 'lib', 'wf.js'));
const raison = avecNavigateur ? false : `wf (${WF}) ou Playwright absent`;

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-pages-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = (exemple) => {
  const d = join(temporaire, exemple);
  cpSync(join(racine, 'examples', exemple), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};

async function navigateur(t) {
  try { return await playwright.chromium.launch(); } catch (e) { t.skip(`chromium indisponible : ${e.message}`); return null; }
}
function surveiller(page) {
  const problemes = [];
  page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
  page.on('pageerror', (e) => problemes.push(e.message));
  return problemes;
}

test('conversation, vues métier, brouillon et publication', { skip: raison }, async (t) => {
  const dossier = copie('gestion-salles');
  // Une courte attente au début : la page montre la conversation « en cours » et la suit.
  const script = [{ attente: 700 }, ...SCRIPT_ASSISTANT];
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule', optionsMoteur: { script: () => script } });
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = surveiller(page);
    await page.goto(`${studio.adresse}#/assistant`);
    await page.getByText('Votre demande').first().waitFor();
    await page.locator('wf-input[data-conv="demande"] textarea').fill(DEMANDE);
    await page.locator('wf-button[data-action="conv-envoyer"]').click();
    await page.getByText('Conversation c1').waitFor();
    await page.locator('wf-button[data-action="conv-arreter"]').waitFor();
    await page.getByText('Réponse de l\'assistant').waitFor({ timeout: 10000 });
    assert.equal(await page.getByText('Prépare une proposition', { exact: false }).count() > 0, true);
    assert.equal(await page.getByText('L\'assistant vous pose 1 question').count(), 1);
    assert.equal(await page.locator('.wf-broken').count(), 0);

    await page.locator('wf-list').getByText('Proposition p1').click();
    await page.locator('[data-vues-metier]').waitFor();
    assert.equal(await page.locator('[data-vues-metier] wf-flow').count(), 2, 'diagramme avant et après');
    assert.ok(await page.locator('[data-vues-metier] wf-badge', { hasText: 'Ajouté' }).count() >= 1);
    await page.locator('wf-checkbox[data-indice="4"] input').check();
    await page.locator('[data-actions-revue] wf-button[data-action="accepter-brouillon"]').first().click();
    await page.getByText('5 lignes écrites dans le brouillon b1').waitFor();
    assert.ok(!readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8').includes('MotifRejet'), 'rien dans le projet');

    await page.goto(`${studio.adresse}#/brouillon`);
    await page.getByText('Brouillon b1').first().waitFor();
    await page.getByText('Le brouillon est valide').waitFor();
    await page.locator('wf-button[data-action="brouillon-publier"]').click();
    await page.getByText('Brouillon b1 publié dans le projet').waitFor();
    assert.ok(readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8').includes('MotifRejet'));
    assert.equal(await page.getByText('Aucun brouillon ouvert').count(), 1);
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});

test('page « Besoin » : scénarios joués, hypothèse confirmée', { skip: raison }, async (t) => {
  const dossier = copie('conges');
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule' });
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = surveiller(page);
    await page.goto(`${studio.adresse}#/besoin`);
    await page.getByText('Énoncé du besoin').waitFor();
    await page.locator('wf-button[data-action="scenarios-jouer"]').click();
    await page.getByText('Scénarios joués le').waitFor({ timeout: 20000 });
    assert.ok(await page.getByText('24 verts, 0 rouges').count() === 1);
    await page.locator('wf-tab[label^="Hypothèses"]').evaluate((e) => e.closest('wf-tabs').querySelector(`wf-tab[label^="Hypothèses"]`));
    await page.locator('wf-button[data-action="hypothese-confirmer"][data-hypothese="H1"]').evaluate((b) => b.click());
    await page.getByText('Hypothèse H1 confirmée').waitFor();
    assert.match(readFileSync(join(dossier, 'requirements.json'), 'utf8'), /"id": "H1",[^}]*"status": "confirmed"/s);
    assert.equal(await page.locator('.wf-broken').count(), 0);
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});
