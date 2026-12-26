// Studio dans un navigateur (Playwright et un clone de wf, sinon ignoré) : conversation avec le moteur
// simulé, vues métier de la proposition, acceptation dans un brouillon, publication ; étapes du brouillon
// et retour en arrière confirmé ; vues « écran » et « droits » d'une proposition (onglet « Modèle ») ; page
// « Besoin » (scénarios joués, hypothèse confirmée, hypothèse rejetée avec son motif) ; flux poussé ; parcours
// complet sur conges, sans rechargement et sans texte interprété ; menu latéral repliable (mémorisé, replié
// d'office sur un téléphone) ; « Ce que verra l'utilisateur ».
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { ouvrirSession } from '../src/assistant/outils.js';
import { DEMANDE, DEMANDE_ECRAN_DROITS, OPERATIONS, OPERATIONS_ECRAN_DROITS, PERIMETRE, SCRIPT_ASSISTANT } from './studio-exemple.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const avecNavigateur = playwright && existsSync(join(WF, 'lib', 'wf.js'));
// DEFAR_NAVIGATEUR=obligatoire (intégration continue) : pas d'abandon silencieux, un manque fait échouer.
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const raison = avecNavigateur || obligatoire ? false : `wf (${WF}) ou Playwright absent`;
test('navigateur et wf présents quand ils sont exigés', { skip: obligatoire ? false : 'DEFAR_NAVIGATEUR=obligatoire non demandé' }, () => {
  assert.ok(playwright, 'Playwright introuvable');
  assert.ok(existsSync(join(WF, 'lib', 'wf.js')), `wf introuvable dans ${WF} (DEFAR_WF)`);
});

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-pages-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = (exemple, nom = exemple) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples', exemple), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};

async function navigateur(t) {
  if (obligatoire && !avecNavigateur) throw new Error(`Playwright ou wf (${WF}) absent alors que DEFAR_NAVIGATEUR=obligatoire`);
  try { return await playwright.chromium.launch(); } catch (e) { if (obligatoire) throw e; t.skip(`chromium indisponible : ${e.message}`); return null; }
}
function surveiller(page) {
  const problemes = [];
  page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
  page.on('pageerror', (e) => problemes.push(e.message));
  return problemes;
}
/** Décide la revue ouverte : lignes à regarder de près de `garder` gardées, les autres écartées ; puis « Tout garder ». */
async function trancher(page, garder = []) {
  const tout = page.locator('wf-button[data-action="revue-tout-garder"]');
  if (await tout.count()) await tout.click();
  for (const indice of await page.locator('[data-point]').evaluateAll((els) => els.map((e) => Number(e.dataset.point)))) {
    await page.locator(`[data-point="${indice}"] button`, { hasText: garder.includes(indice) ? 'Garder' : 'Écarter' }).click();
  }
}
/** Ouvre l'onglet « Ce que verra l'utilisateur » de la colonne de détail. */
const ongletApercu = (page) => page.locator('wf-tabs[data-onglets="revue"] .wf-tab-btn', { hasText: 'Ce que verra' }).click();
/** Ouvre l'onglet « Modèle » de la colonne de détail (vues métier). */
const ongletModele = (page) => page.locator('wf-tabs[data-onglets="revue"] .wf-tab-btn', { hasText: 'Modèle' }).click();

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
    await page.locator('wf-input[data-conv="demande"] textarea').waitFor();
    await page.locator('wf-input[data-conv="demande"] textarea').fill(DEMANDE);
    await page.locator('wf-button[data-action="conv-envoyer"]').click();
    await page.locator('[data-conversation="c1"]').waitFor();
    await page.locator('wf-button[data-action="conv-arreter"]').waitFor();
    await page.getByText('Réponse de l\'assistant').waitFor({ timeout: 10000 });
    assert.equal(await page.getByText('Prépare une proposition', { exact: false }).count() > 0, true);
    assert.equal(await page.getByText('L\'assistant vous pose 1 question').count(), 1);
    assert.equal(await page.locator('.wf-broken').count(), 0);

    // La carte de la proposition mène à sa revue.
    const carte = page.locator('[data-zone-conversation] a[data-carte-proposition="p1"]');
    assert.match(await carte.textContent(), /1 point à trancher/);
    await carte.click();
    await page.locator('[data-ligne]').first().waitFor();
    assert.equal(await page.evaluate(() => location.hash), '#/propositions/p1');
    await ongletModele(page);
    await page.locator('[data-vues-metier]').waitFor();
    assert.equal(await page.locator('[data-vues-metier] wf-flow').count(), 2, 'diagramme avant et après');
    assert.ok(await page.locator('[data-vues-metier] wf-badge', { hasText: 'Ajouté' }).count() >= 1);
    await trancher(page, [4]);
    await page.locator('[data-actions-revue] wf-button[data-action="accepter-brouillon"]').first().click();
    await page.getByText('5 lignes écrites dans le brouillon b1').waitFor();
    assert.ok(!readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8').includes('MotifRejet'), 'rien dans le projet');

    await page.goto(`${studio.adresse}#/brouillon`);
    await page.getByText('Brouillon b1').first().waitFor();
    await page.getByText('Le brouillon est valide').first().waitFor();
    await page.locator('wf-button[data-action="brouillon-publier"]').click();
    await page.getByText('Brouillon b1 publié dans le projet').waitFor();
    assert.ok(readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8').includes('MotifRejet'));
    assert.equal(await page.getByText('Aucun brouillon ouvert').count(), 1);
    // Les deux voies qui ouvrent un brouillon : une saisie sur une fiche, ou une proposition (relecture de l'étape 9).
    assert.match(await page.locator('wf-empty[title="Aucun brouillon ouvert"]').textContent(), /Modifiez une fiche du modèle, ou acceptez une proposition « dans un brouillon »/);
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});

test('brouillon : étapes et retour en arrière', { skip: raison }, async (t) => {
  const dossier = copie('gestion-salles', 'gestion-salles-etapes');
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule' });
  const appeler = async (chemin, corps) => (await fetch(studio.base + chemin, { method: 'POST', headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: JSON.stringify(corps) })).json();
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    // Deux étapes : la liste des motifs, puis l'aide du commentaire.
    const p1 = await appeler('/api/propositions', { demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS.slice(0, 2) });
    await appeler(`/api/propositions/${p1.id}/accepter`, { brouillon: true });
    const p2 = await appeler('/api/propositions', { demande: 'Préciser le commentaire', perimetre: [{ module: 'reservations', entite: 'Reservation' }], operations: [OPERATIONS[4]] });
    await appeler(`/api/propositions/${p2.id}/accepter`, {});
    const domaine = join(dossier, '.defar/brouillon/projet/modules/reservations/domain.json');
    assert.match(readFileSync(domaine, 'utf8'), /Obligatoire si le motif/);

    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = surveiller(page);
    await page.goto(`${studio.adresse}#/brouillon`);
    const etapes = page.locator('[data-etapes]');
    await etapes.waitFor();
    assert.equal((await etapes.locator('[data-compte-etapes]').textContent()).trim(), '2 actives');
    await etapes.locator('wf-timeline').getByText('Étape 2 · proposition').waitFor();
    assert.equal(await etapes.getByText('Préciser le commentaire', { exact: false }).count(), 1);
    assert.equal(await etapes.locator('li.is-current').getByText('Étape 2').count(), 1, 'l\'étape 2 est l\'état actuel');
    // Revenir demande une confirmation qui dit combien d'étapes seront retirées ; « Annuler » ne touche à rien.
    await etapes.locator('wf-button[data-action="brouillon-revenir"][data-etape="1"]').click();
    const confirmation = page.locator('[data-confirmation-retour]');
    await confirmation.waitFor();
    assert.equal(await confirmation.getAttribute('role'), 'alertdialog');
    assert.match(await confirmation.textContent(), new RegExp(`retire la dernière étape : étape 2 \\(proposition ${p2.id}\\)`));
    assert.equal(await page.evaluate(() => document.activeElement?.closest('wf-button')?.dataset.action), 'brouillon-revenir-confirmer', 'le focus va sur la confirmation');
    await confirmation.locator('wf-button[data-action="brouillon-revenir-annuler"]').click();
    await confirmation.waitFor({ state: 'detached' });
    assert.match(readFileSync(domaine, 'utf8'), /Obligatoire si le motif/, 'annuler ne revient pas en arrière');
    await etapes.locator('wf-button[data-action="brouillon-revenir"][data-etape="1"]').click();
    await confirmation.locator('wf-button[data-action="brouillon-revenir-confirmer"]', { hasText: 'Revenir et retirer 1 étape' }).click();
    await page.getByText('Brouillon b1 revenu à l\'étape 1').waitFor();
    await page.getByText(`${p2.id} (en attente)`, { exact: false }).first().waitFor();
    assert.doesNotMatch(readFileSync(domaine, 'utf8'), /Obligatoire si le motif/, 'le brouillon a repris l\'état de l\'étape 1');
    assert.match(readFileSync(domaine, 'utf8'), /MotifRejet/);
    await page.locator('[data-etapes] wf-badge', { hasText: 'annulée le' }).waitFor();
    assert.equal(await page.locator('[data-etapes] li.is-current').getByText('Étape 1').count(), 1);
    assert.ok(await page.locator('[data-etapes]').getByText('Retour à l\'étape 1').count() >= 1);

    // La proposition annulée garde sa trace et peut être acceptée de nouveau.
    await page.goto(`${studio.adresse}#/propositions/${p2.id}`);
    await page.getByText('Acceptée puis annulée').waitFor();
    assert.equal(await page.locator('[data-actions-revue] wf-button[data-action="accepter"]').count() >= 1, true);
    assert.equal(await page.locator('.wf-broken').count(), 0);
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});

test('revue : vues « écran » et « droits »', { skip: raison }, async (t) => {
  const dossier = copie('gestion-salles', 'gestion-salles-vues');
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule' });
  const appeler = async (chemin, corps) => (await fetch(studio.base + chemin, { method: 'POST', headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: JSON.stringify(corps) })).json();
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    const p1 = await appeler('/api/propositions', { demande: DEMANDE_ECRAN_DROITS, perimetre: [{ module: 'reservations', fonctionnalite: 'valider-reservation' }], operations: OPERATIONS_ECRAN_DROITS });
    const p2 = await appeler('/api/propositions', { demande: 'Préciser le commentaire', perimetre: [{ module: 'reservations', entite: 'Reservation' }], operations: [OPERATIONS[4]] });
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = surveiller(page);
    await page.goto(`${studio.adresse}#/propositions/${p1.id}`);
    await page.locator('[data-ligne]').first().waitFor();
    // Les vues montrent le modèle après les lignes retenues : les points à trancher sont gardés.
    await trancher(page, await page.locator('[data-point]').evaluateAll((els) => els.map((e) => Number(e.dataset.point))));
    await ongletModele(page);
    await page.locator('[data-vue-ecran="reservation-validation"] wf-specs li').nth(2).waitFor({ state: 'attached' });
    const ecran = page.locator('[data-vue-ecran="reservation-validation"]');
    await ecran.waitFor();
    // Version « après » affichée : le champ ajouté et le bouton renommé, dans un cadre wf-device.
    assert.equal(await ecran.locator('wf-device').count(), 2, 'avant et après');
    const apres = ecran.locator('wf-state[label="Après le changement"]');
    assert.ok(await apres.locator('wf-marker.studio-marque-ajout wf-select').isVisible());
    assert.ok(await apres.locator('wf-marker.studio-marque-modification wf-button', { hasText: 'Confirmer' }).isVisible());
    assert.equal(await ecran.locator('wf-specs li').count(), 3);
    // Version « avant » : le champ retiré, marqué.
    await ecran.locator('[data-versions-ecran] .wf-states-btns button', { hasText: 'Avant' }).click();
    const avant = ecran.locator('wf-state[label="Avant"]');
    assert.ok(await avant.locator('wf-marker.studio-marque-suppression', { hasText: 'Participants' }).isVisible());
    // Droits : la case accordée de la matrice, les cases changées des droits sur Réservation.
    const droits = page.locator('[data-vue-droits="reservations"]');
    assert.equal(await droits.locator('[data-matrice-fonctionnalites] .studio-case-changee').count(), 1);
    assert.equal(await droits.locator('[data-matrice-fonctionnalites] .studio-case-changee', { hasText: 'accordé' }).count(), 1);
    assert.equal(await droits.locator('[data-droits-entite="Reservation"] .studio-case-changee').count(), 2);
    assert.equal(await droits.getByText('avant : création, modification, suppression').count(), 1);
    assert.equal(await page.locator('.wf-broken').count(), 0);

    // Une proposition qui ne touche ni écran ni droit : aucune de ces vues.
    await page.goto(`${studio.adresse}#/propositions/${p2.id}`);
    await page.locator('[data-vue-ecran]').waitFor({ state: 'detached' });
    await page.locator('[data-ligne]').first().waitFor();
    await ongletModele(page);
    await trancher(page, [0]); // l'aide du commentaire est une hypothèse : gardée
    await page.locator('[data-vues-metier] wf-card', { hasText: 'Réservation' }).first().waitFor({ state: 'attached' });
    assert.equal(await page.locator('[data-vue-ecran], [data-vue-droits]').count(), 0);
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});

test('page « Besoin » : scénarios joués, hypothèse confirmée, hypothèse rejetée avec son motif', { skip: raison }, async (t) => {
  const dossier = copie('conges');
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule' });
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = surveiller(page);
    await page.goto(`${studio.adresse}#/besoin`);
    await page.getByRole('heading', { name: 'Besoin', exact: true }).waitFor();
    assert.match(await page.locator('wf-sidebar').getAttribute('items'), /\[edit\]Besoin@#\/besoin\{22 à confirmer\}/, 'compteur réel du menu');
    // Ligne de traçabilité (Besoin.dc.html) : des nombres seuls, aucun résultat inventé avant de jouer ; plus
    // de pastilles sous les exigences. Sept exigences montrées, « Voir les 12 autres » en pied de liste.
    const texteLigne = async (id) => (await page.locator(`[data-trace="${id}"]`).innerText()).replace(/\s+/g, ' ').trim();
    assert.equal(await texteLigne('E1'), 'Réalisée par 4 éléments · vérifiée par 1 scénario, 1 non joué · Détail');
    assert.equal(await page.locator('[data-exigence] wf-badge').count(), 0, 'les pastilles des exigences sont remplacées par la ligne');
    const exigencesVisibles = () => page.locator('[data-exigence]').evaluateAll((l) => l.filter((e) => e.offsetParent).map((e) => e.dataset.exigence));
    assert.deepEqual(await exigencesVisibles(), ['E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7']);
    const suite = page.locator('button[data-deplier="liste"][data-cle="exigences"]');
    assert.equal((await suite.innerText()).trim(), 'Voir les 12 autres');
    assert.equal(await suite.getAttribute('aria-label'), 'Voir les 12 autres exigences');
    assert.equal(await suite.getAttribute('aria-controls'), 'studio-exigences-suite');
    await suite.click();
    assert.equal((await exigencesVisibles()).length, 19);
    assert.equal(await suite.getAttribute('aria-expanded'), 'true');
    assert.equal((await suite.innerText()).trim(), 'Masquer');
    await page.locator('wf-button[data-action="scenarios-jouer"]').click();
    await page.getByText('Scénarios joués le').waitFor({ timeout: 20000 });
    assert.ok(await page.getByText('36 verts, 0 rouges').count() === 1);
    assert.equal((await exigencesVisibles()).length, 19, 'la liste reste entière après le redessin');
    // Après : les résultats comptés dans la ligne ; les noms sont dans le détail, un par entrée de liste,
    // ouvert sur place (pas de redessin, défilement gardé, focus sur le bouton) et gardé après des redessins.
    assert.equal(await texteLigne('E14'), 'Réalisée par 4 éléments · vérifiée par 6 scénarios, 6 verts · Détail');
    assert.equal(await texteLigne('E3'), 'Réalisée par 3 éléments · vérifiée par 2 scénarios, 2 verts · Détail');
    const voir = page.locator('button[data-deplier="trace"][data-cle="E14"]');
    assert.equal(await voir.getAttribute('aria-expanded'), 'false');
    assert.equal(await voir.getAttribute('aria-label'), 'Détail de E14 : 4 éléments et 6 scénarios', 'nom distinctif');
    assert.equal(await voir.getAttribute('aria-controls'), 'studio-trace-detail-E14');
    const noms = await page.locator('[data-deplier="trace"]').evaluateAll((l) => l.map((b) => b.getAttribute('aria-label')));
    assert.equal(new Set(noms).size, noms.length, 'aucun nom de bouton répété');
    assert.ok(!(await page.locator('#studio-trace-detail-E14').isVisible()));
    await voir.scrollIntoViewIfNeeded();
    const defilement = await page.evaluate(() => document.scrollingElement.scrollTop + (document.querySelector('.studio-contenu, main')?.scrollTop ?? 0));
    await page.evaluate(() => { window.__marque = document.querySelector('[data-trace="E14"]'); });
    await voir.click();
    assert.equal(await voir.getAttribute('aria-expanded'), 'true');
    assert.equal((await voir.innerText()).trim(), 'Masquer le détail');
    const detail = page.locator('#studio-trace-detail-E14');
    assert.ok(await detail.isVisible());
    const scenariosE14 = await detail.locator('ul').nth(1).locator('li').allInnerTexts();
    assert.equal(scenariosE14.length, 6);
    assert.equal(scenariosE14.filter((x) => /\((tenu à l'écart, )?vert\)$/.test(x)).length, 6, scenariosE14.join(' | '));
    assert.ok(scenariosE14.some((x) => /\(tenu à l'écart, vert\)$/.test(x)), 'l\'analyste voit les scénarios tenus à l\'écart');
    assert.equal(await page.locator('#studio-trace-detail-E3 ul').first().locator('li').count(), 3, 'un élément par entrée, même avec des virgules dans le nom');
    assert.ok(await page.evaluate(() => window.__marque === document.querySelector('[data-trace="E14"]')), 'pas de redessin');
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.cle), 'E14');
    assert.equal(await page.evaluate(() => document.scrollingElement.scrollTop + (document.querySelector('.studio-contenu, main')?.scrollTop ?? 0)), defilement, 'défilement gardé');
    await page.locator('wf-tab[label^="Hypothèses"]').evaluate((e) => e.closest('wf-tabs').querySelector(`wf-tab[label^="Hypothèses"]`));
    await page.locator('wf-button[data-action="hypothese-confirmer"][data-hypothese="H1"]').evaluate((b) => b.click());
    await page.getByText('Hypothèse H1 confirmée').waitFor();
    assert.match(readFileSync(join(dossier, 'requirements.json'), 'utf8'), /"id": "H1",[^}]*"status": "confirmed"/s);
    // Rejet : le motif se saisit dans la ligne même ; « Annuler » referme sans rien écrire.
    await page.locator('.wf-tab-btn', { hasText: 'Hypothèses' }).click();
    await page.locator('wf-button[data-action="hypothese-rejet-saisir"][data-hypothese="H2"]').click();
    const motif = page.locator('[data-rejet="H2"] wf-input[data-motif="H2"] input');
    await motif.waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.closest('wf-input')?.dataset.motif), 'H2', 'le focus va dans le champ du motif');
    await page.locator('wf-button[data-action="hypothese-rejet-annuler"]').click();
    await page.locator('[data-rejet="H2"]').waitFor({ state: 'detached' });
    await page.locator('wf-button[data-action="hypothese-rejet-saisir"][data-hypothese="H2"]').click();
    await motif.fill('Ce cas n\'existe pas dans le service');
    await page.locator('wf-button[data-action="hypothese-rejeter"][data-hypothese="H2"]').click();
    await page.getByText('Hypothèse H2 rejetée').waitFor();
    const h2 = JSON.parse(readFileSync(join(dossier, 'requirements.json'), 'utf8')).assumptions.find((h) => h.id === 'H2');
    assert.equal(h2.status, 'rejected');
    assert.equal(h2.rejectionReason, 'Ce cas n\'existe pas dans le service');
    await page.locator('[data-hypothese-ligne="H2"] wf-button[data-action="hypothese-confirmer"]', { hasText: 'Confirmer malgré tout' }).waitFor();
    assert.match(await page.locator('wf-sidebar').getAttribute('items'), /\{20 à confirmer\}/);
    await page.locator('.wf-tab-btn', { hasText: 'Exigences' }).click();
    assert.equal(await page.locator('button[data-deplier="trace"][data-cle="E14"]').getAttribute('aria-expanded'), 'true', 'toujours ouvert après les redessins');
    assert.ok(await page.locator('#studio-trace-detail-E14').isVisible());
    await page.locator('button[data-deplier="trace"][data-cle="E14"]').click();
    assert.ok(!(await page.locator('#studio-trace-detail-E14').isVisible()));
    assert.equal(await page.locator('.wf-broken').count(), 0);
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});

test('flux poussé : la page suit sans interroger, garde la saisie, se reconnecte', { skip: raison }, async (t) => {
  const dossier = copie('gestion-salles', 'gestion-salles-flux');
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule' });
  const assistant = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true }); // comme le serveur MCP, à part
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = surveiller(page);
    const appels = [];
    page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/')) appels.push(`${r.method()} ${u.pathname}`); });
    await page.goto(`${studio.adresse}#/propositions`);
    await page.locator('html[data-flux="ouvert"]').waitFor();
    assert.ok(appels.includes('POST /api/flux/ticket') && appels.includes('GET /api/flux'));
    assert.equal(await page.locator('html').evaluate(() => performance.getEntriesByType('resource').some((e) => /[?&]jeton=/.test(e.name) && e.name.includes('/api/flux'))), false, 'le jeton n\'est pas dans l\'adresse du flux');

    // Au repos, la page n'interroge plus le serveur.
    appels.length = 0;
    await page.waitForTimeout(2500);
    assert.deepEqual(appels, [], 'aucun appel au repos');

    // Une proposition préparée hors du studio apparaît d'elle-même.
    const p1 = await assistant.proposer({ demande: 'Proposition venue du serveur MCP', perimetre: PERIMETRE, operations: OPERATIONS.slice(0, 2) });
    await page.locator('wf-table').getByText('Proposition venue du serveur MCP').waitFor({ timeout: 5000 });
    assert.ok(p1.id);
    assert.match(await page.locator('wf-sidebar').getAttribute('items'), /Propositions@#\/propositions\{!1\}/, 'compteur des propositions en attente');

    // Une saisie en cours n'est pas écrasée par un événement : le champ garde son texte et le focus.
    await page.goto(`${studio.adresse}#/nouvelle`);
    const champ = page.locator('wf-input[data-champ="demande"] input');
    await champ.click();
    await champ.pressSequentially('Je tape ma demande');
    await assistant.proposer({ demande: 'Autre proposition', perimetre: PERIMETRE, operations: [OPERATIONS[5]] });
    await page.waitForTimeout(800);
    assert.equal(await champ.inputValue(), 'Je tape ma demande');
    assert.equal(await champ.evaluate((e) => document.activeElement === e), true, 'le focus est resté dans le champ');
    await page.locator('.studio-entete h1').first().click(); // le champ perd le focus : la page se met à jour
    await page.waitForFunction(() => document.querySelector('wf-sidebar')?.getAttribute('items')?.includes('Propositions@#/propositions{!2}'));
    assert.equal(await champ.inputValue(), 'Je tape ma demande', 'la saisie est gardée après la mise à jour');

    // La liaison tombe : repli par interrogation lente (badge), reconnexion, rattrapage de ce qui a changé.
    await page.goto(`${studio.adresse}#/propositions`);
    await page.locator('html[data-flux="ouvert"]').waitFor();
    studio.flux.deconnecter();
    await page.locator('html[data-flux="repli"]').waitFor();
    await page.locator('[data-flux-repli]').waitFor();
    await assistant.proposer({ demande: 'Pendant la coupure', perimetre: PERIMETRE, operations: [OPERATIONS[5]] });
    await page.locator('html[data-flux="ouvert"]').waitFor({ timeout: 5000 });
    await page.locator('wf-table').getByText('Pendant la coupure').waitFor({ timeout: 5000 });
    assert.equal(await page.locator('[data-flux-repli]').count(), 0);
    assert.equal(await page.locator('.wf-broken').count(), 0);
    // Le navigateur signale la connexion coupée : c'est la coupure provoquée plus haut.
    assert.deepEqual(problemes.filter((m) => !/ERR_INCOMPLETE_CHUNKED_ENCODING/.test(m)), []);

    // Arrêt du studio : la page l'apprend (« fin ») et passe en repli.
    await studio.fermer();
    await page.locator('html[data-flux="repli"]').waitFor();
  } finally {
    await nav.close();
    await studio.fermer();
  }
});

test('parcours complet sur conges : demande, deux étapes, retour, publication, sans rechargement', { skip: raison }, async (t) => {
  const dossier = copie('conges', 'conges-parcours');
  // Demandes piégées : tout texte de l'analyste ou de l'IA doit rester du texte dans la page.
  const piege = ' <img src=x onerror="window.__xss=1"> Lien@javascript:window.__xss=2 | **gras**';
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule' });
  const appeler = async (chemin, corps) => (await fetch(studio.base + chemin, { method: 'POST', headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: JSON.stringify(corps) })).json();
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = surveiller(page);
    const aller = (ancre) => page.evaluate((a) => { location.hash = a; }, ancre); // navigation par l'ancre, sans recharger
    await page.goto(`${studio.adresse}#/assistant`);
    await page.locator('html[data-flux="ouvert"]').waitFor();
    let chargements = 0;
    page.on('load', () => { chargements += 1; });
    await page.evaluate(() => { window.__sansRechargement = true; });

    // 1. Demande → proposition p1, suivie par le flux (aucune action de l'analyste après l'envoi).
    await page.locator('wf-input[data-conv="demande"] textarea').fill(`Noter des observations${piege}`);
    await page.locator('wf-button[data-action="conv-envoyer"]').click();
    await page.getByText('Réponse de l\'assistant').waitFor({ timeout: 10000 });
    await page.locator('[data-zone-conversation] a[data-carte-proposition="p1"]').waitFor();

    // 2. Acceptation dans un brouillon : étape 1.
    await page.locator('[data-zone-conversation] a[data-carte-proposition="p1"]').click();
    await page.locator('[data-ligne]').first().waitFor();
    await trancher(page, []); // les lignes signalées sont écartées, comme l'ancienne sélection d'office
    await page.locator('[data-actions-revue] wf-button[data-action="accepter-brouillon"]').first().click();
    await page.getByText('écrite dans le brouillon b1', { exact: false }).first().waitFor();

    // 3. Seconde demande, sur le brouillon → p2 ; acceptée depuis une autre session (API) pendant que la page
    //    montre le brouillon : la page affiche l'étape 2 d'elle-même.
    await aller('#/assistant');
    await page.locator('wf-input[data-conv="demande"] textarea').fill(`Encore des observations${piege}`);
    await page.locator('wf-button[data-action="conv-envoyer"]').click();
    await page.locator('[data-zone-conversation] a[data-carte-proposition="p2"]').waitFor({ timeout: 10000 });
    await page.getByText('Réponse de l\'assistant').waitFor();
    await aller('#/brouillon');
    const etapes = page.locator('[data-etapes]');
    await etapes.waitFor();
    assert.equal((await etapes.locator('[data-compte-etapes]').textContent()).trim(), '1 active');
    const acceptation = await appeler('/api/propositions/p2/accepter', {});
    assert.equal(acceptation.etape, 2);
    await page.waitForFunction(() => /2 actives/.test(document.querySelector('[data-compte-etapes]')?.textContent ?? ''), null, { timeout: 5000 });
    assert.equal(await etapes.locator('li.is-current').getByText('Étape 2').count(), 1);
    const domaineBrouillon = join(dossier, '.defar/brouillon/projet/modules/conges/domain.json');
    assert.match(readFileSync(domaineBrouillon, 'utf8'), /"observations2"/);

    // 4. Retour à l'étape 1 depuis la page.
    await etapes.locator('wf-button[data-action="brouillon-revenir"][data-etape="1"]').click();
    await page.locator('wf-button[data-action="brouillon-revenir-confirmer"]').click();
    await page.getByText('Brouillon b1 revenu à l\'étape 1').waitFor();
    await page.locator('[data-etapes] wf-badge', { hasText: 'annulée le' }).waitFor();
    assert.equal(await page.locator('[data-etapes] li.is-current').getByText('Étape 1').count(), 1);
    assert.doesNotMatch(readFileSync(domaineBrouillon, 'utf8'), /"observations2"/);
    assert.match(readFileSync(domaineBrouillon, 'utf8'), /"observations"/);

    // 5. Publication : le projet reçoit l'étape 1 seulement ; p2 repasse en attente avec sa trace.
    await page.locator('wf-button[data-action="brouillon-publier"]').click();
    await page.getByText('Brouillon b1 publié dans le projet').waitFor();
    const domaine = readFileSync(join(dossier, 'modules/conges/domain.json'), 'utf8');
    assert.match(domaine, /"observations"/);
    assert.doesNotMatch(domaine, /"observations2"/);
    await aller('#/propositions/p2');
    await page.getByText('Acceptée puis annulée').waitFor();

    // Toute la suite s'est faite sans recharger la page ; aucun texte n'a été interprété comme du HTML ou un lien.
    assert.equal(chargements, 0);
    assert.equal(await page.evaluate(() => window.__sansRechargement), true);
    for (const ancre of ['#/', '#/propositions', '#/assistant', '#/brouillon', '#/propositions/p1', '#/propositions/p2']) {
      await aller(ancre);
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => window.__xss ?? null), null, `aucun script exécuté (${ancre})`);
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')).filter((h) => /^\s*javascript:/i.test(h))), [], `aucun lien javascript: (${ancre})`);
      assert.equal(await page.locator('.wf-broken').count(), 0);
    }
    assert.ok(await page.getByText('Lien@javascript:window.__xss=2', { exact: false }).count() >= 1, 'la demande piégée s\'affiche comme du texte');
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});

test('menu latéral : icônes, compteurs, repli mémorisé, replié d\'office sur un téléphone', { skip: raison }, async (t) => {
  const dossier = copie('gestion-salles', 'gestion-salles-menu');
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule' });
  const assistant = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
  await assistant.proposer({ demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS });
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = surveiller(page);
    await page.goto(studio.adresse);
    await page.getByRole('heading', { name: 'À traiter' }).waitFor();
    const menu = page.locator('wf-sidebar');
    assert.equal(await menu.getAttribute('remember'), 'studio');
    assert.equal(await menu.getAttribute('collapsible'), '');
    // Groupes, icônes, compteurs réels (aucune anomalie, une proposition en attente).
    assert.deepEqual(await menu.locator('.wf-sidebar-group').allTextContents(), ['Projet', 'Modèle', 'Vérification', 'Changements', 'Livraison']);
    // Dix-huit entrées, dont « Fonctionnalités », « Mise en service », « Automatismes » (toujours là depuis la maquette UX-L5), « Bon de livraison », « Application », « Scénarios » et « Jeu d'essai » (studio sans l'assistant) : « Saisir une proposition » a quitté le menu au chantier 13 (décision 3),
    // « Paramètres » y est toujours depuis la relecture de l'étape 9 (remarque 5).
    assert.equal(await menu.locator('.wf-sidebar-link .wf-ico').count(), 18);
    assert.equal((await menu.locator('.wf-sidebar-link', { hasText: 'Propositions' }).locator('.wf-sidebar-badge.is-alert').textContent()).trim(), '1');
    assert.equal(await menu.locator('.wf-sidebar-link.is-active').getAttribute('aria-current'), 'page');
    assert.equal(await page.locator('nav[aria-label="Fil d\'Ariane"]').count(), 1);
    assert.equal(await page.locator('.wf-layout-sidebar nav[aria-label]').count(), 1, 'le menu est un repère nommé');

    // Replier : icônes seules, chaque lien garde son nom (aria-label), état mémorisé.
    const bascule = menu.locator('.wf-sidebar-toggle');
    assert.equal(await bascule.getAttribute('aria-expanded'), 'true');
    await bascule.click();
    await menu.locator('.wf-sidebar.is-collapsed').waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('wf-sidebar:studio')), '1');
    assert.equal(await menu.locator('.wf-sidebar-toggle').getAttribute('aria-label'), 'Déplier le panneau');
    const noms = await menu.locator('.wf-sidebar-link').evaluateAll((liens) => liens.map((a) => a.getAttribute('aria-label')));
    assert.equal(noms.length, 18);
    assert.ok(noms.every(Boolean), 'chaque icône a un nom accessible');
    assert.ok(noms.includes('Vue d\'ensemble'));
    assert.ok((await page.locator('.wf-layout-sidebar').boundingBox()).width <= 64, 'rail de 60 px');
    // Relecture : icônes centrées dans le rail (le texte caché des titres de groupe élargissait la liste).
    const rail = await page.locator('.wf-layout-sidebar').boundingBox();
    for (const b of [await menu.locator('.wf-sidebar-link').first().boundingBox(), await menu.locator('.wf-sidebar-toggle').boundingBox()]) {
      assert.ok(Math.abs((b.x + b.width / 2) - (rail.x + (rail.width - 1) / 2)) <= 1.5, `centré dans le rail (${b.x}, ${b.width})`);
    }
    // Le studio redessine la page à chaque vue : le repli tient, et après un rechargement aussi.
    await menu.locator('.wf-sidebar-link[href="#/besoin"]').click();
    await page.getByRole('heading', { name: 'Besoin', exact: true }).waitFor();
    assert.equal(await menu.locator('.wf-sidebar.is-collapsed').count(), 1);
    await page.reload();
    await page.getByRole('heading', { name: 'Besoin', exact: true }).waitFor();
    assert.equal(await menu.locator('.wf-sidebar.is-collapsed').count(), 1);
    // Au clavier : Ctrl+\ déplie.
    await page.keyboard.press('Control+Backslash');
    await page.waitForFunction(() => localStorage.getItem('wf-sidebar:studio') === '0');
    assert.equal(await menu.locator('.wf-sidebar.is-collapsed').count(), 0);

    // Téléphone : rail d'icônes replié d'office (sans toucher à l'état mémorisé), pas de défilement horizontal ;
    // déplié, le menu passe par-dessus le contenu, et se replie après avoir choisi une vue.
    const mobile = await nav.newPage({ viewport: { width: 390, height: 800 } });
    const problemesMobile = surveiller(mobile);
    for (const ancre of ['#/', '#/propositions/p1', '#/besoin', '#/assistant', '#/brouillon', '#/nouvelle']) {
      await mobile.goto(`${studio.adresse}${ancre}`);
      await mobile.locator('wf-sidebar .wf-sidebar.is-collapsed').waitFor();
      await mobile.waitForTimeout(200);
      assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= 390), `pas de défilement horizontal (${ancre})`);
    }
    await mobile.goto(studio.adresse);
    const menuMobile = mobile.locator('wf-sidebar');
    await menuMobile.locator('.wf-sidebar.is-collapsed').waitFor();
    assert.equal(await mobile.evaluate(() => localStorage.getItem('wf-sidebar:studio')), null);
    await menuMobile.locator('.wf-sidebar-toggle').click();
    await menuMobile.locator('.wf-sidebar:not(.is-collapsed)').waitFor();
    assert.equal(await mobile.locator('.wf-layout-sidebar').evaluate((e) => getComputedStyle(e).position), 'fixed');
    await menuMobile.locator('.wf-sidebar-link[href="#/assistant"]').click();
    await mobile.locator('wf-input[data-conv="demande"]').waitFor();
    await menuMobile.locator('.wf-sidebar.is-collapsed').waitFor();

    // Tablette (système de design : « sous 900 px, le menu se replie de lui-même ») : replié d'office, sans
    // toucher à l'état mémorisé ; déplié, il pousse le contenu (pas de voile), et un clic dans la page agit.
    const tablette = await nav.newPage({ viewport: { width: 860, height: 900 } });
    const problemesTablette = surveiller(tablette);
    await tablette.goto(studio.adresse);
    const menuTablette = tablette.locator('wf-sidebar');
    await menuTablette.locator('.wf-sidebar.is-collapsed').waitFor();
    assert.equal(await tablette.evaluate(() => localStorage.getItem('wf-sidebar:studio')), null, 'rien écrit dans la mémoire du grand écran');
    await menuTablette.locator('.wf-sidebar-toggle').click();
    await menuTablette.locator('.wf-sidebar:not(.is-collapsed)').waitFor();
    assert.notEqual(await tablette.locator('.wf-layout-sidebar').evaluate((e) => getComputedStyle(e).position), 'fixed');
    await tablette.locator('.studio-lien-ligne').first().click();
    await tablette.locator('[data-ligne]').first().waitFor();
    assert.equal(await tablette.evaluate(() => localStorage.getItem('wf-sidebar:studio')), null);
    assert.deepEqual([...problemes, ...problemesMobile, ...problemesTablette], []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});

test('revue : « Ce que verra l\'utilisateur », par persona, avec le jeu d\'essai', { skip: raison }, async (t) => {
  const dossier = copie('gestion-salles', 'gestion-salles-apercu');
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule' });
  const assistant = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
  const { id } = await assistant.proposer({ demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS });
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = surveiller(page);
    await page.goto(`${studio.adresse}#/propositions/${id}`);
    const zone = page.locator('[data-apercu]');
    await page.locator('[data-ligne]').first().waitFor();
    await ongletApercu(page);
    await zone.locator('[data-apercu-ecran]').first().waitFor({ timeout: 15000 });
    assert.ok(await zone.isVisible());
    const refs = await zone.locator('[data-apercu-ecran]').evaluateAll((s) => s.map((x) => x.dataset.apercuEcran));
    assert.equal(refs[0], 'reservations:reservation-validation', 'écran modifié directement, en premier');
    assert.ok(!refs.includes('reservations:reservation-detail'), 'écran touché indirectement : replié, pas rendu d\'office');
    // Écrans touchés indirectement, repliés par cause ; un écran se rend quand on le déplie.
    const groupe = zone.locator('[data-groupe-indirect]').first();
    assert.match(await groupe.locator('summary').first().textContent(), /^\d+ écrans? /);
    await groupe.locator(':scope > summary').click();
    await zone.locator('[data-ecran-indirect="reservations:reservation-detail"] > summary').click();
    await zone.locator('[data-apercu-ecran="reservations:reservation-detail"]').waitFor({ timeout: 5000 });
    assert.equal(await zone.locator('.studio-fenetre a[href]').count(), 0, 'liens désactivés');
    // Aperçu inerte : aucun contrôle atteignable au clavier ni annoncé comme utilisable ; une phrase le dit.
    const atteignables = await page.evaluate((sel) => [...document.querySelectorAll(`${sel} :is(input, select, textarea, button, a[href], [tabindex])`)]
      .filter((e) => !e.closest('[inert]') && !e.hasAttribute('data-defilable')).map((e) => e.outerHTML.slice(0, 80)), '[data-apercu] [data-apercu-ecran]');
    assert.deepEqual(atteignables, [], 'contrôles de l\'aperçu hors d\'une zone inerte');
    assert.ok(await page.locator('[data-apercu] [data-apercu-ecran] .studio-fenetre > [inert]').count() >= 1);
    assert.match(await page.locator('[data-apercu] [data-apercu-ecran] .wf-sr').first().textContent(), /^Aperçu figé de l'écran « .+ » : ses champs et ses boutons ne sont pas utilisables ici\.$/);
    const instantane = await page.locator('[data-apercu] [data-apercu-ecran]').first().ariaSnapshot();
    assert.doesNotMatch(instantane, /spinbutton|textbox|combobox|checkbox|button "Supprimer"|button "Enregistrer"/, instantane);

    assert.equal(await zone.locator('.studio-fenetre wf-marker, .studio-fenetre wf-note, .studio-fenetre wf-specs').count(), 0, 'sans annotations de maquette');
    // Données du jeu d'essai : la réservation « Atelier budget » s'affiche dans sa fiche.
    assert.equal(await zone.locator('[data-apercu-ecran="reservations:reservation-detail"] input').first().inputValue(), 'Atelier budget');
    // L'hypothèse gardée change l'aide du commentaire ; écartée, elle disparaît de l'aperçu.
    const aide = () => zone.getByText('Obligatoire si le motif est « autre »').count();
    await page.locator('[data-point="4"] button', { hasText: 'Garder' }).click();
    await page.waitForFunction(() => document.querySelector('[data-apercu]')?.textContent.includes('Obligatoire si le motif est « autre »'), null, { timeout: 15000 });
    await page.locator('[data-point="4"] button', { hasText: 'Écarter' }).click();
    await page.waitForFunction(() => !document.querySelector('[data-apercu]')?.textContent.includes('Obligatoire si le motif est « autre »') && document.querySelector('[data-apercu-ecran]'), null, { timeout: 15000 });
    assert.equal(await aide(), 0);
    // Autre persona : l'aperçu est refait pour lui.
    const options = await zone.locator('wf-select[data-persona] select option').allTextContents();
    assert.ok(options.length >= 3, 'un choix par persona du jeu d\'essai');
    const autre = options.find((o) => !/Fatou/.test(o) && !/ne voit aucun/.test(o));
    await zone.locator('wf-select[data-persona] select').selectOption({ label: autre });
    const nom = autre.replace(/ \(.*$/, '');
    await page.waitForFunction((n) => document.querySelector('[data-apercu]')?.textContent.includes(`tel que le voit ${n}`), nom, { timeout: 15000 });
    assert.equal(await page.locator('.wf-broken').count(), 0);
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});

// ---- Relecture adverse de la direction « Atelier » --------------------------------------------------

/** Contraste WCAG entre la couleur du texte d'un élément et le premier fond opaque de ses ancêtres. */
const contrasteDe = (locator) => locator.evaluate((e) => {
  const rgb = (s) => (s.match(/[\d.]+/g) ?? []).map(Number);
  const lum = ([r, g, b]) => [r, g, b].map((c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  let fond = [255, 255, 255];
  for (let x = e; x; x = x.parentElement) { const c = rgb(getComputedStyle(x).backgroundColor); if (c.length >= 3 && (c[3] ?? 1) > 0.5) { fond = c; break; } }
  const [a, b] = [lum(rgb(getComputedStyle(e).color)), lum(fond)].sort((m, n) => n - m);
  return (a + 0.05) / (b + 0.05);
});

test('relecture : une proposition qui repasse « en attente » sous les yeux de l\'analyste se rouvre sans aucun choix fait', { skip: raison }, async (t) => {
  const dossier = copie('gestion-salles', 'gestion-salles-repasse');
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule' });
  const poster = async (chemin, corps) => (await fetch(studio.base + chemin, { method: 'POST', headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: JSON.stringify(corps) })).json();
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    const p = await poster('/api/propositions', { demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS });
    await poster('/api/brouillon/ouvrir', { nom: 'essai' });
    await poster(`/api/propositions/${p.id}/accepter`, { indices: [0, 1, 2, 3, 4] });
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = surveiller(page);
    // La revue est ouverte sur la proposition acceptée ; un retour en arrière fait ailleurs la remet en attente.
    await page.goto(`${studio.adresse}#/propositions/${p.id}`);
    await page.getByText('Lignes de la proposition').waitFor();
    await poster('/api/brouillon/revenir', { etape: 0 });
    await page.locator('wf-segmented[data-decision]').first().waitFor({ timeout: 10000 });
    assert.equal(await page.locator('wf-segmented[data-decision]').count(), 6);
    assert.equal(await page.locator('[data-compte-revue]').textContent(), 'Il reste 6 choix à faire');
    assert.equal(await page.locator('[data-actions-revue] wf-button[data-action="accepter"]').getAttribute('disabled'), '');
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});

test('relecture : menu (contrastes, erreurs, téléphone) et mise en page des maquettes', { skip: raison }, async (t) => {
  const dossier = copie('gestion-salles', 'gestion-salles-relecture');
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule', optionsMoteur: { script: () => SCRIPT_ASSISTANT } });
  const assistant = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
  const { id } = await assistant.proposer({ demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS });
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    const page = await nav.newPage({ viewport: { width: 1440, height: 900 } });
    const problemes = surveiller(page);
    await page.goto(`${studio.adresse}#/anomalies`);
    await page.getByRole('heading', { name: 'Anomalies' }).waitFor();
    // Compteur discret de l'entrée active, et au survol : au moins 4,5:1.
    const actif = page.locator('.wf-sidebar-link.is-active .wf-sidebar-badge');
    assert.ok(await contrasteDe(actif) >= 4.5, `compteur de l'entrée active : ${(await contrasteDe(actif)).toFixed(2)}:1`);
    const besoin = page.locator('.wf-sidebar-link[href="#/brouillon"]');
    await besoin.hover();
    await page.waitForTimeout(250); // transition de fond
    assert.ok(await contrasteDe(page.locator('.wf-sidebar-link[href="#/anomalies"] .wf-sidebar-badge')) >= 4.5);
    await page.locator('.wf-sidebar-link[href="#/anomalies"]').hover();
    await page.waitForTimeout(250);
    const auSurvol = await contrasteDe(page.locator('.wf-sidebar-link[href="#/anomalies"] .wf-sidebar-badge'));
    assert.ok(auSurvol >= 4.5, `compteur au survol : ${auSurvol.toFixed(2)}:1`);

    // Mise en page des maquettes (Ensemble.dc.html) : titre de 26 px à 36 px du haut, titres de section en secondaire.
    await page.goto(studio.adresse);
    await page.getByRole('heading', { name: 'À traiter' }).waitFor();
    const h1 = page.locator('.studio-page h1');
    assert.equal(await h1.evaluate((e) => getComputedStyle(e).fontSize), '26px');
    const ecart = await h1.evaluate((e) => e.getBoundingClientRect().top - e.closest('.studio-page').getBoundingClientRect().top);
    assert.equal(Math.round(ecart), 36, 'pas de marge fantôme au-dessus du titre (zone de messages vide)');
    assert.equal(await page.locator('#studio-a-traiter').evaluate((e) => getComputedStyle(e).color), 'rgb(110, 110, 115)');

    // Revue (Revue.dc.html) : « Après acceptation… » sur la ligne des onglets ; « Vu par » sur la ligne du choix.
    await page.goto(`${studio.adresse}#/propositions/${id}`);
    await page.locator('[data-ligne]').first().waitFor();
    await ongletApercu(page);
    await page.locator('[data-apercu-ecran]').first().waitFor({ timeout: 15000 });
    const onglets = await page.locator('wf-tabs[data-onglets="revue"] > .wf-tabs-head').boundingBox();
    const apres = await page.locator('.studio-detail-tete .studio-petit').boundingBox();
    assert.ok(Math.abs((apres.y + apres.height / 2) - (onglets.y + onglets.height / 2)) <= 4, 'même ligne que les onglets');
    const libelle = await page.locator('.studio-vu-par label').boundingBox();
    const choix = await page.locator('.studio-vu-par select').boundingBox();
    const horloge = await page.locator('.studio-vu-par > .studio-petit').boundingBox();
    assert.ok(libelle.x + libelle.width <= choix.x, '« Vu par » à gauche du choix');
    for (const b of [libelle, horloge]) assert.ok(Math.abs((b.y + b.height / 2) - (choix.y + choix.height / 2)) <= 4, 'alignés sur le choix');

    // Assistant : bulle de l'analyste sur surface-control (jeton le plus proche du #E9E9EE de la maquette).
    await page.goto(`${studio.adresse}#/assistant`);
    await page.locator('wf-input[data-conv="demande"] textarea').fill(DEMANDE);
    await page.locator('wf-button[data-action="conv-envoyer"]').click();
    await page.locator('.studio-bulle-analyste').waitFor();
    // La zone de la conversation peut être redessinée (flux poussé) : la couleur est lue dans la page, sur la bulle présente.
    await page.waitForFunction(() => { const b = document.querySelector('.studio-bulle-analyste'); return b && getComputedStyle(b).backgroundColor !== ''; });
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.studio-bulle-analyste')).backgroundColor), 'rgb(235, 235, 239)');

    // Erreurs du modèle : pastille dans la couleur d'erreur, pas dans celle de l'action principale.
    const roles = join(dossier, 'modules/reservations/roles.json');
    writeFileSync(roles, readFileSync(roles, 'utf8').replace('"gerer-salles"', '"inexistante"'));
    await page.goto(`${studio.adresse}#/anomalies`);
    await page.getByText('1 erreur', { exact: false }).first().waitFor();
    const pastille = page.locator('.wf-sidebar-link[href="#/anomalies"] .wf-sidebar-badge.is-alert');
    assert.equal(await pastille.evaluate((e) => getComputedStyle(e).backgroundColor), 'rgb(179, 38, 30)');
    assert.ok(await contrasteDe(pastille) >= 4.5);

    // Téléphone : le menu déplié par-dessus le contenu se ferme par Échap (focus rendu au bouton) ou par un toucher à côté.
    const mobile = await nav.newPage({ viewport: { width: 390, height: 800 } });
    const problemesMobile = surveiller(mobile);
    await mobile.goto(studio.adresse);
    const menu = mobile.locator('wf-sidebar');
    await menu.locator('.wf-sidebar.is-collapsed').waitFor();
    await menu.locator('.wf-sidebar-toggle').click();
    await menu.locator('.wf-sidebar:not(.is-collapsed)').waitFor();
    await mobile.keyboard.press('Escape');
    await menu.locator('.wf-sidebar.is-collapsed').waitFor({ timeout: 3000 });
    assert.equal(await mobile.evaluate(() => document.activeElement?.classList.contains('wf-sidebar-toggle')), true);
    await menu.locator('.wf-sidebar-toggle').click();
    await menu.locator('.wf-sidebar:not(.is-collapsed)').waitFor();
    await mobile.mouse.click(360, 400);
    await menu.locator('.wf-sidebar.is-collapsed').waitFor({ timeout: 3000 });
    assert.equal(await mobile.evaluate(() => localStorage.getItem('wf-sidebar:studio')), null, 'l\'état du grand écran n\'est pas touché');
    assert.deepEqual([...problemes, ...problemesMobile], []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});

test('relecture : page « Besoin » sans mur de boutons principaux (Besoin.dc.html)', { skip: raison }, async (t) => {
  const studio = await demarrerStudio(copie('conges', 'conges-relecture'), { catalogue: CATALOGUE, wf: WF, moteur: 'simule' });
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    const page = await nav.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${studio.adresse}#/besoin`);
    await page.locator('wf-tabs[data-onglets="besoin"] .wf-tab-btn').nth(1).click();
    const confirmer = page.locator('wf-button[data-action="hypothese-confirmer"]');
    await confirmer.first().waitFor();
    assert.ok(await confirmer.count() > 1);
    assert.equal(await confirmer.evaluateAll((l) => l.filter((b) => b.hasAttribute('primary')).length), 0, 'Confirmer : bouton secondaire, comme dans la maquette');
    // Rejeter… ouvre la saisie du motif ; la confirmation est le bouton noir (jeton primary), pas un bouton rouge.
    await page.locator('wf-button[data-action="hypothese-rejet-saisir"]').first().click();
    const rejeter = page.locator('wf-button[data-action="hypothese-rejeter"] .wf-btn');
    await rejeter.waitFor();
    assert.equal(await rejeter.evaluate((e) => getComputedStyle(e).backgroundColor), 'rgb(29, 29, 31)');
    assert.equal(await rejeter.evaluate((e) => getComputedStyle(e).color), 'rgb(255, 255, 255)');
  } finally {
    await nav.close();
    await studio.fermer();
  }
});

test('assistant : modes Discuter et Proposer (contrôle segmenté, ce que fait le mode, mode gardé par conversation)', { skip: raison }, async (t) => {
  const dossier = copie('gestion-salles', 'modes');
  // Le script tente de proposer quel que soit le mode : en Discuter, le serveur le refuse.
  const recus = [];
  const script = (demande, contexte) => { recus.push(contexte.mode); return [{ attente: 300 }, ...SCRIPT_ASSISTANT.map((e) => (e.outil === 'scenarios_jouer' ? { outil: 'scenarios_jouer', entree: (r) => (r.proposer ? { proposition: r.proposer.id } : {}) } : e))]; };
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule', optionsMoteur: { script } });
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = surveiller(page);
    await page.goto(`${studio.adresse}#/assistant`);
    const champ = page.locator('wf-input[data-conv="demande"] textarea');
    await champ.waitFor();
    const modes = page.locator('wf-segmented[data-conv-mode-ia]');
    const libelle = page.locator('wf-input[data-conv="demande"] label');
    // Le contrôle est au-dessus du champ ; Proposer d'office (comportement d'avant les modes).
    assert.equal(await modes.locator('[role="radiogroup"]').getAttribute('aria-label'), 'Mode de l\'assistant');
    assert.deepEqual(await modes.locator('button').allTextContents(), ['Discuter', 'Proposer']);
    assert.equal(await modes.locator('button[aria-checked="true"]').textContent(), 'Proposer');
    assert.equal(await libelle.textContent(), 'Proposer : l\'assistant prépare des changements que vous relirez');
    const yModes = (await modes.boundingBox()).y;
    assert.ok(yModes < (await champ.boundingBox()).y, 'le contrôle segmenté est au-dessus du champ');
    assert.ok(yModes < (await libelle.boundingBox()).y, 'puis la ligne qui dit ce que fait le mode');

    const aide = page.locator('.studio-compositeur [data-aide-mode]');
    const vide = page.locator('wf-empty[data-vide-mode] .wf-empty-text');
    assert.match(await aide.textContent(), /^Les propositions se préparent sur le projet/);
    assert.match(await vide.textContent(), /prépare une ou plusieurs propositions/);
    // Discuter : le libellé, l'indication, l'aide et l'état vide changent sur place, la saisie et le focus restent.
    await champ.fill('Qui peut rejeter une réservation ?');
    await modes.locator('button', { hasText: 'Discuter' }).click();
    assert.equal(await aide.textContent(), 'L\'assistant lit le projet et répond ; il ne prépare aucune proposition et ne modifie rien.');
    assert.equal(await vide.textContent(), 'Posez une question : l\'assistant lit le projet et répond ; il ne prépare aucune proposition. Rien n\'est modifié.');
    assert.doesNotMatch(await page.locator('.studio-compositeur').textContent(), /propositions se préparent/);
    assert.equal(await libelle.textContent(), 'Discuter : questions et explications, aucune modification');
    assert.equal(await champ.getAttribute('placeholder'), 'Posez une question sur le modèle…');
    assert.equal(await champ.inputValue(), 'Qui peut rejeter une réservation ?');
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Discuter', 'le focus reste sur le contrôle');
    assert.equal(await page.locator('.studio-compositeur').getAttribute('data-mode'), 'discuter');
    await page.locator('wf-button[data-action="conv-envoyer"]').click();
    await page.locator('[data-conversation="c1"]').waitFor();
    await page.getByText('Réponse de l\'assistant').waitFor({ timeout: 10000 });
    // Le fil dit le mode, et qu'il n'y a rien à relire ; la tentative de proposer apparaît refusée.
    assert.equal(await page.locator('[data-mode-envoye]').textContent(), 'Mode Discuter');
    assert.match(await page.locator('.studio-reponse-assistant .studio-actions').textContent(), /Conversation du .+ · mode Discuter · assistant : /);
    assert.equal(await page.locator('[data-sans-modification]').textContent(), 'Mode Discuter : aucune proposition, rien n\'a été modifié.');
    assert.equal(await page.locator('[data-carte-proposition]').count(), 0);
    await page.locator('details.studio-activite summary').click();
    assert.ok((await page.locator('details.studio-activite').textContent()).includes('Prépare une proposition (refusé)'));
    assert.equal(ouvrirSession(dossier, { enregistrer: true }).propositions().length, 0, 'rien n\'est enregistré');
    // Le mode est mémorisé par conversation : le compositeur reste en Discuter, avec son aide.
    assert.equal(await modes.locator('button[aria-checked="true"]').textContent(), 'Discuter');
    assert.match(await aide.textContent(), /il ne prépare aucune proposition/);
    assert.equal(await libelle.textContent(), 'Discuter : questions et explications, aucune modification');

    // Passer à Proposer pour la suite de cette conversation : permis.
    await page.locator('wf-segmented[data-conv-mode] button', { hasText: 'Suite de la conversation' }).click();
    await modes.locator('button', { hasText: 'Proposer' }).click();
    await champ.fill('Préparez-le');
    await page.locator('wf-button[data-action="conv-envoyer"]').click();
    await page.locator('[data-conversation="c2"]').waitFor();
    await page.locator('[data-carte-proposition="p1"]').waitFor({ timeout: 10000 });
    assert.equal(await page.locator('[data-mode-envoye]').textContent(), 'Mode Proposer');
    assert.match(await page.locator('.studio-reponse-assistant .studio-actions').textContent(), /mode Proposer.*suite de la conversation précédente/);
    assert.equal(await modes.locator('button[aria-checked="true"]').textContent(), 'Proposer');
    assert.deepEqual(recus, ['discuter', 'proposer']);
    assert.deepEqual(studio.conversations.lister().map((c) => [c.id, c.mode, c.suite]), [['c2', 'proposer', 'c1'], ['c1', 'discuter', null]]);

    // « Proposer un changement » ramène en Proposer même après une conversation en Discuter.
    await modes.locator('button', { hasText: 'Discuter' }).click();
    await page.goto(`${studio.adresse}#/modele/objets/reservations/Reservation`);
    await page.locator('button[aria-label="Proposer un changement : Réservation"]').click();
    await page.locator('[data-cible]').waitFor();
    assert.equal(await modes.locator('button[aria-checked="true"]').textContent(), 'Proposer');
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});
