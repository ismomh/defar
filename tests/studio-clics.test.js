// Clics faits pendant qu'une action recharge la page (src/studio/client/clics.js), avec le délai réseau d'un studio à
// distance : aucun ne se perd en silence, et une décision n'est jamais rejouée. Job « Studio dans un navigateur ».
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const WF = process.env.DEFAR_WF;
let playwright = null;
try { playwright = (await import('playwright')).default ?? await import('playwright'); } catch { /* absent : tests sautés */ }
const raison = process.env.DEFAR_NAVIGATEUR !== 'obligatoire' && (!WF || !playwright) && 'wf ou Playwright absent';
const DELAI = 250; // ms ajoutées à chaque appel : un serveur lointain

let dossier;
before(() => { dossier = mkdtempSync(join(tmpdir(), 'defar-test-clics-')); });
after(() => { rmSync(dossier, { recursive: true, force: true }); });

test('à distance, un clic fait pendant une action est gardé, signalé ou expliqué', { skip: raison, timeout: 120000 }, async () => {
  assert.ok(WF && playwright, 'wf et Playwright sont exigés');
  const projet = join(dossier, 'gestion-salles');
  cpSync(join(racine, 'examples/gestion-salles'), projet, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  const studio = await demarrerStudio(projet, { catalogue: join(racine, 'examples/catalogue'), wf: WF, moteur: 'simule' });
  const nav = await playwright.chromium.launch();
  try {
    const page = await nav.newPage({ viewport: { width: 1440, height: 950 } });
    page.setDefaultTimeout(10000);
    const problemes = [];
    page.on('pageerror', (e) => problemes.push(e.message));
    const publications = [];
    page.on('request', (r) => { if (r.url().endsWith('/api/brouillon/publier')) publications.push(r.url()); });
    // `retenue` : l'action en cours attend que le test la laisse finir, une fois le second clic fait et l'avis lu.
    let retenue = null;
    let laisser = () => {};
    const retenir = () => { retenue = new Promise((ok) => { laisser = () => { retenue = null; ok(); }; }); };
    await page.route('**/api/**', async (r) => {
      if (!r.request().url().includes('/api/flux?')) await new Promise((ok) => { setTimeout(ok, DELAI); });
      if (r.request().method() === 'POST') await retenue;
      await r.continue().catch(() => {});
    });
    const avis = page.locator('[data-avis-clic]');

    // Un geste sans conséquence : gardé, annoncé, puis fait quand les maquettes sont prêtes.
    await page.goto(`${studio.adresse}#/modele/objets/reservations/Salle`);
    const maquettes = page.locator('wf-button[data-action="maquettes"]').first();
    const attribut = page.locator('[data-action="panneau-ouvrir"][data-panneau="attribut:Salle"]').first();
    // Le bouton est dans le menu « Actions » de la fiche, ouvert par le navigateur seul.
    const choisirAttribut = async () => {
      await page.locator('details[data-menu-actions]', { has: attribut }).locator('summary').click();
      await attribut.click();
    };
    const formulaire = page.locator('[data-formulaire="attribut:Salle"]');
    retenir();
    await maquettes.click();
    await choisirAttribut();
    await avis.getByText('est gardé : il se fera à la fin de l\'action en cours').waitFor();
    laisser();
    await formulaire.waitFor();
    assert.equal(await avis.textContent(), '');
    await formulaire.locator('[data-action="panneau-fermer"]').click();
    await formulaire.waitFor({ state: 'detached' });

    // La personne est partie sur une autre page : le geste n'a plus de sens, et l'avis le dit.
    retenir();
    await maquettes.click();
    await choisirAttribut();
    await page.evaluate(() => { location.hash = '#/modele/scenarios/reservations/reserver-salle/reservation-nominale'; });
    laisser();
    await avis.getByText('n\'a pas été fait : la page a changé entre-temps').waitFor();
    assert.equal(await formulaire.count(), 0);

    // Un bouton qui vise une ligne par son rang n'est pas gardé : après l'action, ce rang peut être celui d'une autre.
    retenir();
    await page.locator('.studio-scenario [data-action="scenario-jouer"]').click();
    await page.locator('.studio-scenario [data-panneau^="etape-apres:"]', { hasText: 'Ajouter une étape' }).last().click();
    await avis.getByText('Cliquez de nouveau sur « Ajouter une étape »').waitFor();
    laisser();
    await page.locator('.studio-scenario [data-action="scenario-jouer"]', { hasText: 'Rejouer' }).waitFor();
    await page.waitForTimeout(2 * DELAI);
    assert.equal(await page.locator('.studio-scenario .est-formulaire').count(), 0);

    // Déplacer un champ d'un écran, puis « Retirer… » avant la réponse : le rang du champ est déjà celui du suivant.
    await page.goto(`${studio.adresse}#/modele/ecrans/reservations/reserver-salle/reservation-detail`);
    const lignes = page.locator('[data-plan-lignes] [data-composant] button');
    await lignes.filter({ hasText: 'Objet' }).first().click();
    const descendre = page.locator('wf-button[data-action="plan-deplacer"][data-sens="descendre"]');
    const retirer = page.locator('wf-button[data-action="saisie-geste"]', { hasText: 'Retirer…' });
    const confirmation = page.locator('[data-confirmation]');
    const deplacee = page.waitForResponse((r) => r.url().endsWith('/api/saisies'));
    retenir();
    await descendre.click();
    await descendre.click();
    await avis.getByText('« Descendre » est déjà en cours').waitFor();
    await retirer.click();
    await avis.getByText(/Cliquez de nouveau sur « Retirer…/).waitFor();
    laisser();
    await deplacee;
    await page.waitForTimeout(4 * DELAI);
    assert.equal(await confirmation.count(), 0);
    await retirer.click();
    await confirmation.getByText('Objet').first().waitFor();
    const retiree = page.waitForResponse((r) => r.url().endsWith('/api/saisies'));
    await confirmation.locator('wf-button[data-action="confirmation-valider"]').click();
    await retiree;
    const ecran = readFileSync(join(projet, '.defar/brouillon/projet/modules/reservations/features/reserver-salle/screens/reservation-detail.json'), 'utf8');
    assert.doesNotMatch(ecran, /"bind": "objet"/);
    assert.match(ecran, /"bind": "salle"/);

    // Une décision n'est pas rejouée sur une page qui vient de changer.
    await page.goto(`${studio.adresse}#/modele/objets/reservations/Salle`);
    const champ = page.locator('[data-modele-detail] textarea').first();
    for (const texte of ['Salle du siège.', 'Salle du siège, avec écran.']) {
      const ecrite = page.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.request().method() === 'POST');
      await champ.fill(texte);
      await champ.blur();
      await ecrite;
      await page.waitForTimeout(3 * DELAI);
    }
    await page.goto(`${studio.adresse}#/brouillon`);
    const annuler = page.locator('wf-button[data-action="annuler-saisie"]');
    const publier = page.locator('wf-button[data-action="brouillon-publier"]').first();
    retenir();
    await annuler.click();
    await publier.click();
    await avis.getByText('Cliquez de nouveau sur « Publier').waitFor();
    laisser();
    await page.locator('wf-button[data-action="refaire-saisie"]').waitFor();
    await page.waitForTimeout(4 * DELAI);
    assert.equal(publications.length, 0);
    await publier.click();
    await page.waitForFunction(() => !document.querySelector('wf-button[data-action="brouillon-publier"]'));
    assert.equal(publications.length, 1);
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});
