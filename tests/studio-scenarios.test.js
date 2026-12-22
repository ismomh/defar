// Vue « Scénarios » du studio (docs/conception-ecrans-scenarios.md, sections 6 et 7, étape 7), dans Chromium : lire,
// jouer, vert, rouge, « à jouer de nouveau », panne, long scénario replié, modèle en erreur, jeu d'essai sans personne,
// page Besoin sans l'onglet ; et par l'API : un scénario tenu à l'écart reste inconnu de l'assistant.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirSession } from '../src/assistant/outils.js';
import { creerOutils, executerOutil } from '../src/assistant/outils-mcp.js';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const raison = (playwright && existsSync(join(WF, 'lib', 'wf.js'))) || obligatoire ? false : `wf (${WF}) ou Playwright absent`;
const SCENARIOS = 'modules/reservations/features/reserver-salle/scenarios.json';
const DOMAINE = 'modules/reservations/domain.json';

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-scenarios-')); });
after(() => rmSync(temporaire, { recursive: true, force: true }));
const copie = (exemple, nom) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples', exemple), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const reecrire = (dossier, fichier, f) => {
  const doc = JSON.parse(readFileSync(join(dossier, fichier), 'utf8'));
  f(doc);
  writeFileSync(join(dossier, fichier), `${JSON.stringify(doc, null, 2)}\n`);
};

test('un scénario tenu à l\'écart est inconnu de l\'assistant, exactement comme un nom qui n\'existe pas', async () => {
  const session = ouvrirSession(copie('gestion-salles', 'assistant'), { catalogue: CATALOGUE, enregistrer: true });
  const outils = creerOutils(session, { decision: false });
  const lire = (nom) => executerOutil(outils, 'element_lire', { sorte: 'scenario', module: 'reservations', fonctionnalite: 'reserver-salle', nom });
  assert.equal((await lire('reservation-nominale')).erreur, false);
  const [cache, absent] = [await lire('creneaux-qui-se-suivent'), await lire('nom-invente')];
  assert.equal(cache.erreur, true);
  assert.equal(cache.texte.replaceAll('creneaux-qui-se-suivent', 'X'), absent.texte.replaceAll('nom-invente', 'X'));
});

describe('dans le navigateur', { skip: raison }, () => {
  let nav;
  before(async () => { nav = await playwright.chromium.launch(); });
  after(() => nav?.close());

  const ouvrir = async (dossier, adresse, options = {}) => {
    const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF });
    const page = await nav.newPage({ viewport: { width: 1440, height: 950 }, ...options });
    page.setDefaultTimeout(8000);
    const problemes = [];
    page.on('pageerror', (e) => problemes.push(e.message));
    await page.goto(`${studio.adresse}${adresse}`);
    await page.locator('.studio-fiche').first().waitFor();
    return { studio, page, problemes, fermer: async () => { await page.close(); await studio.fermer(); } };
  };
  const etat = (page) => page.locator('.studio-scenario-tete .studio-scenario-etat').textContent();
  const jouer = async (page) => {
    await page.locator('.studio-scenario [data-action="scenario-jouer"]').click();
    await page.locator('.studio-scenario [data-action="scenario-jouer"]', { hasText: 'Rejouer' }).waitFor();
  };

  test('lire, jouer, vert, à jouer de nouveau, puis rouge avec ce qui a été obtenu', { timeout: 120000 }, async () => {
    const dossier = copie('gestion-salles', 'jouer');
    const { page, problemes, fermer } = await ouvrir(dossier, '#/modele/scenarios');
    try {
      assert.equal(await page.locator('[data-compte-scenarios="non-joue"] .studio-nombre').textContent(), '23');
      await page.locator('[data-etat-scenario]', { hasText: 'Une réservation soumise est validée' }).click();
      await page.locator('.studio-scenario').waitFor();
      assert.equal(await etat(page), 'Non joué');
      assert.equal(await page.locator('[data-etape-scenario]').count(), 4);
      assert.doesNotMatch(await page.locator('.studio-scenario').textContent(), /[{}]|undefined/);
      await jouer(page);
      assert.equal(await etat(page), 'Vert');
      assert.equal(await page.locator('.studio-scenario-mot:not(.est-vert)').count(), 0);
      assert.equal(await page.locator('[data-etat-scenario="vert"]').count(), 1);

      // Le scénario change sur le disque : l'ancien résultat n'est plus montré comme vrai.
      reecrire(dossier, SCENARIOS, (d) => { d.scenarios[0].steps[1].expect.values.statut = 'VALIDEE'; });
      await page.reload();
      await page.locator('[data-passage-perime]').waitFor();
      assert.match(await page.locator('[data-passage-perime]').textContent(), /Dernier passage : vert/);
      assert.equal(await page.locator('[data-etape-scenario].est-vert').count(), 0);

      await jouer(page);
      assert.equal(await etat(page), 'Rouge à l\'étape 2');
      const rouge = page.locator('[data-etape-scenario="2"].est-rouge');
      assert.match(await rouge.textContent(), /Statut : Validée obtenu : Soumise/);
      await rouge.locator('[data-echec-etape] a, [data-echec-etape] button').first().click();
      await page.waitForFunction(() => location.hash.startsWith('#/modele/cycles/'));
      await page.goBack();

      // Le modèle devient faux : rien ne se joue, et la page dit où regarder.
      reecrire(dossier, DOMAINE, (d) => { d.entities.Reservation.relations.salle.target = 'Inconnue'; });
      await page.reload();
      await page.locator('[data-scenario-bloque]').waitFor();
      assert.equal(await page.locator('.studio-scenario [data-action="scenario-jouer"] button, .studio-scenario button[data-action="scenario-jouer"]').first().isDisabled(), true);
      assert.deepEqual(problemes, []);
    } finally { await fermer(); }
  });

  test('un passage qui s\'arrête n\'est pas un résultat ; le précédent reste', { timeout: 60000 }, async () => {
    const { page, fermer } = await ouvrir(copie('gestion-salles', 'panne'), '#/modele/scenarios/reservations/reserver-salle/reservation-nominale');
    try {
      await jouer(page);
      await page.route('**/api/scenarios/jouer', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Erreur interne du studio"}' }));
      await page.locator('.studio-scenario [data-action="scenario-jouer"]').click();
      await page.locator('[data-passage-arrete]').waitFor();
      assert.match(await page.locator('[data-passage-arrete]').textContent(), /Vos étapes sont enregistrées, et aucun résultat n'a été gardé/);
      assert.equal(await etat(page), 'Vert');
    } finally { await fermer(); }
  });

  test('vingt-quatre étapes : repliées une à une, dépliées d\'un geste ; rien ne déborde sur un téléphone', { timeout: 60000 }, async () => {
    const { page, problemes, fermer } = await ouvrir(copie('suivi-achats', 'long'), '#/modele/scenarios/budget/suivre-budget/gestion-du-budget', { viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
    try {
      await jouer(page);
      assert.equal(await page.locator('[data-etape-scenario].est-vert').count(), 24);
      assert.equal(await page.locator('[data-etapes-scenario] details[open]').count(), 0);
      await page.locator('[data-action="scenario-deplier"]').click();
      assert.equal(await page.locator('[data-etapes-scenario] details:not([open])').count(), 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.deepEqual(problemes, []);
    } finally { await fermer(); }
  });

  test('tout jouer depuis le bilan ; tenu à l\'écart ; page Besoin sans onglet « Scénarios »', { timeout: 90000 }, async () => {
    const { page, problemes, fermer } = await ouvrir(copie('gestion-salles', 'bilan'), '#/modele/scenarios');
    try {
      await page.locator('[data-action="scenarios-jouer"]').click();
      await page.locator('[data-action="scenarios-jouer"]', { hasText: 'Tout rejouer' }).waitFor();
      assert.equal(await page.locator('[data-compte-scenarios="vert"] .studio-nombre').textContent(), '23');
      await page.locator('[data-etat-scenario]', { hasText: 'Deux créneaux qui se suivent' }).click();
      await page.locator('[data-scenario-tenu]').waitFor();
      assert.equal(await page.locator('.studio-scenario [data-action="proposer-changement"]').count(), 0);
      await page.goto(`${page.url().split('#')[0]}#/besoin`);
      await page.locator('[data-vers-scenarios] , a[href="#/modele/scenarios"][data-vers-scenarios]').first().waitFor();
      assert.equal(await page.locator('wf-tab[label^="Scénarios"]').count(), 0);
      assert.deepEqual(problemes, []);
    } finally { await fermer(); }
  });
});
