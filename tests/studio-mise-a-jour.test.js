// Studio et mise à jour d'une application en service (docs/conception-mise-a-jour.md, M12) : l'effet d'un brouillon sur
// les données, les réponses de l'analyste gardées avant toute préparation, la version préparée puis rouverte ; dans
// Chromium (job « Studio dans un navigateur »), l'onglet de la relecture et la page « Version ».
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dossierBrouillon } from '../src/assistant/brouillon.js';
import { declarerEnService, lireArchive, livraisonArchivee, planPrepare, preparerVersion, versionsArchivees } from '../src/mise-a-jour/versions.js';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const DOMAINE = 'modules/reservations/domain.json';
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));
const ecrireJson = (f, v) => writeFileSync(f, `${JSON.stringify(v, null, 2)}\n`);
let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-studio-maj-')); });
after(() => rmSync(temporaire, { recursive: true, force: true }));

/** Projet dont la 0.1.0 est en service, et son studio, avec un brouillon qui ajoute un champ obligatoire et en retire un autre. */
let n = 0;
async function avecStudio(fn, { plus = () => {}, options = {} } = {}) {
  n += 1;
  const dossier = join(temporaire, `salles-${n}`);
  cpSync(join(racine, 'examples/gestion-salles'), dossier, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  await preparerVersion(dossier, { catalogue: CATALOGUE });
  declarerEnService(dossier, '0.1.0');
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule', ...options });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(`${studio.base}${chemin}`, { method: methode, headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: corps && JSON.stringify(corps) });
    return { status: r.status, corps: await r.json() };
  };
  try {
    await appeler('POST', '/api/brouillon/ouvrir', { nom: 'Motif' });
    const f = join(dossierBrouillon(dossier), DOMAINE);
    const domaine = lireJson(f);
    Object.assign(domaine.entities.Salle.attributes, { etage: { type: 'integer', label: 'Étage', required: true } });
    domaine.entities.Reservation.attributes.commentaireInterne = { type: 'text', label: 'Commentaire interne' };
    ecrireJson(f, domaine);
    const salles = join(dossierBrouillon(dossier), 'modules/reservations/data/salles.json');
    ecrireJson(salles, { ...lireJson(salles), rows: lireJson(salles).rows.map((x) => ({ ...x, etage: 1 })) });
    plus(dossierBrouillon(dossier));
    await fn({ dossier, appeler, studio });
  } finally { await studio.fermer(); }
}
const question = (corps, texte) => corps.questions.find((q) => q.texte.includes(texte));

/** Compte rendu que l'exploitant rapporterait pour la 0.2.0 préparée : chaque question touche 14 enregistrements. */
function rapportDe(dossier, plus = {}) {
  const f = livraisonArchivee(dossier, lireArchive(dossier, '0.2.0').modele).feuille;
  return {
    format: 'defar-repetition/1', application: f.application, from: f.from, to: f.to, plan: f.plan, at: '2027-01-12T10:00:00Z', durations: { migration: 2000, start: 9000 },
    tables: [{ table: 'reservations_reservation', before: 214, after: 214 }], approvals: { before: 12, kept: 12, closed: 0, reopened: 0, moved: 0 },
    reading: { people: 3, unreadableTasks: 0, records: 12, unreadableRecords: 0 }, states: [], questions: f.questions.map((q) => ({ question: q.question, records: 14 })), problems: [], succeeded: true, ...plus,
  };
}

test('le brouillon dit son effet, la réponse survit à la publication, et la version se prépare', () => avecStudio(async ({ dossier, appeler }) => {
  const vu = (await appeler('GET', '/api/mise-a-jour?etat=brouillon')).corps;
  assert.deepEqual([vu.enService.version, vu.enAttente, vu.preparee, vu.brouillon], ['0.1.0', 1, null, true]);
  assert.ok(vu.automatiques.some((t) => t.includes('Commentaire interne')));
  const q = question(vu, 'Étage');
  assert.deepEqual(q.choix.map((c) => [c.choix, c.titre, c.propose, c.saisie?.champ ?? null]), [['leaveEmpty', 'Laisser vide', true, null], ['fixed', 'Donner la même valeur à tous', false, 'number']]);
  assert.equal((await appeler('GET', '/api/mise-a-jour')).corps.enAttente, 0, 'le projet publié, lui, n\'a pas changé');

  const decider = (plus) => appeler('POST', '/api/mise-a-jour/decider', { etat: 'brouillon', question: q.id, choix: 'fixed', valeur: 2, par: 'Awa Exemple', ...plus });
  assert.equal((await decider({ par: ' ' })).corps.code, 'auteur-manquant');
  assert.equal((await decider({ valeur: 'deux' })).corps.code, 'valeur-refusee');
  const apres = await decider();
  assert.equal(apres.status, 200);
  assert.deepEqual([apres.corps.enAttente, question(apres.corps, 'Étage').decision.texte], [0, 'Donner la même valeur à tous : 2']);

  assert.equal((await appeler('POST', '/api/mise-a-jour/preparer', { version: '0.2.0' })).corps.code, 'brouillon-ouvert');
  assert.equal((await appeler('POST', '/api/brouillon/publier', {})).status, 200);
  const publie = (await appeler('GET', '/api/mise-a-jour')).corps;
  assert.deepEqual([publie.enAttente, question(publie, 'Étage').decision.par], [0, 'Awa Exemple']);
  assert.equal((await appeler('POST', '/api/mise-a-jour/preparer', { version: '0.1.0' })).corps.code, 'version-non-augmentee');
  assert.equal((await appeler('POST', '/api/mise-a-jour/preparer', { version: '0.2' })).corps.code, 'version-invalide');
  const preparee = await appeler('POST', '/api/mise-a-jour/preparer', { version: '0.2.0' });
  assert.equal(preparee.status, 200, JSON.stringify(preparee.corps));
  assert.deepEqual([preparee.corps.preparee.version, preparee.corps.preparee.aJour], ['0.2.0', true]);
  assert.equal(lireJson(join(dossier, 'app.json')).version, '0.2.0');
  assert.equal(planPrepare(dossier).plan.pending, 0);
  assert.ok(!existsSync(join(dossier, 'releases/decisions.json')), 'les réponses sont dans la version');

  // Le compte rendu de la répétition : ses nombres, puis leur péremption.
  assert.deepEqual([preparee.corps.repetition, question(preparee.corps, 'Étage').touches], [null, null]);
  assert.equal((await appeler('POST', '/api/mise-a-jour/repetition', { rapport: { note: 'x' } })).corps.code, 'repetition-illisible');
  const depose = (await appeler('POST', '/api/mise-a-jour/repetition', { rapport: rapportDe(dossier) })).corps;
  assert.deepEqual([depose.repetition.etat, depose.repetition.lignes[0], question(depose, 'Étage').touches], ['conforme', { libelle: 'Enregistrements avant et après', valeur: '214 et 214' }, 14]);

  // Une réponse changée ensuite : la version préparée n'est plus à jour, et l'est de nouveau une fois refaite.
  const change = await appeler('POST', '/api/mise-a-jour/decider', { etat: 'projet', question: q.id, choix: 'leaveEmpty', par: 'Awa Exemple' });
  assert.deepEqual([change.corps.preparee.aJour, change.corps.repetition.etat, question(change.corps, 'Étage').touches], [false, 'perimee', 14]);
  assert.equal((await appeler('POST', '/api/mise-a-jour/preparer', { version: '0.2.0' })).corps.preparee.aJour, true);
  assert.equal(planPrepare(dossier).decisions[0].choice, 'leaveEmpty');
  const rouverte = (await appeler('POST', '/api/mise-a-jour/rouvrir', {})).corps;
  assert.deepEqual([rouverte.preparee, rouverte.enAttente], [null, 0]);
  assert.deepEqual(versionsArchivees(dossier).map((v) => v.version), ['0.1.0']);
}));

test('une version ne se prépare pas tant qu\'une question attend, et son numéro ne change pas pour autant', () => avecStudio(async ({ dossier, appeler }) => {
  await appeler('POST', '/api/brouillon/publier', {});
  const r = await appeler('POST', '/api/mise-a-jour/preparer', { version: '0.2.0' });
  assert.deepEqual([r.status, r.corps.code], [409, 'decisions-manquantes']);
  assert.equal(lireJson(join(dossier, 'app.json')).version, '0.1.0');
}));

// ---- Dans un navigateur ----
const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const raison = obligatoire || (playwright && existsSync(join(WF, 'lib', 'wf.js'))) ? false : `wf (${WF}) ou Playwright absent`;
const debordement = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** En plus du champ obligatoire : un visa ajouté au circuit, et la photo des salles retirée. */
function visaEtPhoto(dossier) {
  const domaine = lireJson(join(dossier, DOMAINE));
  delete domaine.entities.Salle.attributes.photo;
  ecrireJson(join(dossier, DOMAINE), domaine);
  const ecran = join(dossier, 'modules/reservations/features/gerer-salles/screens/salle-detail.json');
  const sansPhoto = (x) => (Array.isArray(x) ? x.filter((y) => y?.field?.bind !== 'photo').map(sansPhoto) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, sansPhoto(v)])) : x);
  ecrireJson(ecran, sansPhoto(lireJson(ecran)));
  const f = join(dossier, 'modules/reservations/features/reserver-salle/workflow.json');
  const cycle = lireJson(f);
  Object.values(cycle.approvals)[0].steps.splice(1, 0, { label: 'Sécurité', approver: { role: 'gestionnaire' } });
  ecrireJson(f, cycle);
}

test('navigateur : décider depuis la relecture, confirmer une perte, publier, préparer et rouvrir la version ; 1 360 et 390 px', { skip: raison }, async (t) => {
  let nav;
  try { nav = await playwright.chromium.launch(); } catch (e) { if (obligatoire) throw e; t.skip(`chromium indisponible : ${e.message}`); return; }
  try {
    await avecStudio(async ({ dossier, studio }) => {
      const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
      const problemes = [];
      page.on('pageerror', (e) => problemes.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
      const capture = async (nom) => { if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: join(process.env.DEFAR_CAPTURES, `${nom}.png`), fullPage: true }); };
      await page.goto(`${studio.adresse}#/brouillon/revue`);
      await page.getByRole('tab', { name: 'Effet sur les données (3)' }).click();
      const zone = page.locator('[data-effet-donnees]');
      await zone.waitFor();
      assert.match(await zone.locator('h2').textContent(), /^3 décisions à prendre, 1 changement automatique, aucune perte$/);
      assert.match(await page.locator('[data-maj-attente]').textContent(), /publier maintenant et décider plus tard/);
      const question = (texte) => zone.locator('[data-maj-question]').filter({ hasText: texte });
      await zone.locator('wf-input[data-document-par] input').fill('Awa Exemple');
      await capture('1-relecture');

      // Le circuit : les deux versions côte à côte, le visa ajouté marqué.
      const circuit = question('Le circuit');
      assert.deepEqual(await circuit.locator('.est-neuf').allTextContents(), ['+ Sécurité']);
      await circuit.getByRole('radio', { name: /Finir comme prévu/ }).check();
      await circuit.getByRole('button', { name: 'Confirmer ce choix' }).click();
      await circuit.getByText('Décidé par Awa Exemple').waitFor();

      // Une valeur est attendue avant de confirmer.
      const etage = question('Étage');
      await etage.getByRole('radio', { name: /Donner la même valeur/ }).check();
      assert.ok(await etage.getByRole('button', { name: 'Confirmer ce choix' }).isDisabled());
      await etage.getByLabel('Valeur donnée à tous').fill('2');
      await etage.getByRole('button', { name: 'Confirmer ce choix' }).click();
      await etage.getByText('Donner la même valeur à tous : 2').waitFor();

      // Une perte se confirme à part ; annuler ne décide rien.
      const photo = question('photo');
      await photo.getByRole('radio', { name: /Supprimer ses valeurs/ }).check();
      await photo.getByRole('button', { name: 'Supprimer ses valeurs…' }).click();
      const alerte = photo.locator('[data-maj-perte]');
      await alerte.waitFor();
      await capture('2-perte');
      assert.equal(await debordement(page), 0);
      await alerte.getByRole('button', { name: 'Annuler' }).click();
      assert.equal(await photo.locator('[data-maj-perte]').count(), 0);
      await photo.getByRole('button', { name: 'Supprimer ses valeurs…' }).click();
      await alerte.getByRole('button', { name: 'Supprimer ses valeurs' }).click();
      await photo.getByText('Décidé par Awa Exemple').waitFor();
      assert.match(await zone.locator('h2').textContent(), /^Tout est décidé, 1 changement automatique, 1 perte de données$/);

      await page.locator('wf-button[data-action="brouillon-publier"]').click();
      await page.waitForURL(/#\/brouillon$/);
      await page.goto(`${studio.adresse}#/livrees`);
      await page.getByRole('heading', { name: 'Version 0.2.0' }).waitFor();
      await capture('3-version');
      await page.getByRole('button', { name: 'Préparer la version' }).click();
      await page.getByText('Préparée, pas encore en service.').waitFor();
      assert.equal(planPrepare(dossier).plan.pending, 0);
      // L'exploitant rend son compte rendu : un écart d'abord, puis une répétition conforme.
      const choisir = (rapport) => page.getByLabel('Compte rendu de l\'exploitant').setInputFiles({ name: 'repetition.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(rapport)) });
      const deposer = async (rapport) => {
        await choisir(rapport);
        await page.getByRole('button', { name: /^Déposer le/ }).click();
      };
      await deposer(rapportDe(dossier, { problems: ['definition'], succeeded: false }));
      await page.getByText('1 écart à comprendre').waitFor();
      await capture('4-essai-ecart');
      // Une lecture de la page, partie avant le dépôt et finie après lui, n'efface ni le compte rendu ni sa réponse.
      let retenue;
      const lue = new Promise((r) => { retenue = r; });
      await page.route('**/api/projet', async (x) => { await lue; await x.continue(); });
      await page.evaluate(() => { location.hash = '#/besoin'; });
      await page.evaluate(() => { location.hash = '#/livrees'; });
      await deposer(rapportDe(dossier));
      await page.getByText('Tout est conforme').waitFor();
      const projetLu = page.waitForResponse('**/api/projet');
      retenue();
      await projetLu;
      await page.unroute('**/api/projet');
      await page.waitForTimeout(500);
      await page.getByText('Tout est conforme').waitFor({ timeout: 5000 });
      assert.match(await page.locator('[data-version]').textContent(), /Demandes en cours retrouvées\s*12 sur 12/);
      await capture('4-essai-conforme');
      await page.setViewportSize({ width: 390, height: 844 });
      assert.equal(await debordement(page), 0);
      await capture('4-version-etroite');
      await page.goto(`${studio.adresse}#/livrees/effet`);
      await zone.waitFor();
      assert.equal(await debordement(page), 0);
      assert.equal(await zone.getByText('14 enregistrements concernés').count(), 3);
      await capture('5-effet-etroit');
      await page.goto(`${studio.adresse}#/livrees`);
      await page.getByRole('button', { name: 'Rouvrir la préparation' }).click();
      await page.getByRole('button', { name: 'Préparer la version' }).waitFor();
      assert.equal(planPrepare(dossier), null);
      assert.deepEqual(problemes, []);
    }, { plus: visaEtPhoto, options: { wf: WF } });
  } finally { await nav.close(); }
});
