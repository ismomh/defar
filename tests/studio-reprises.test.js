// Studio et reprises de données (docs/conception-reprise.md, section 13, étape 5 ; maquette UX-R2) : index, adresse
// et fiche d'une reprise (correspondance en phrases, membres non couverts, états, exemptions, rôles), fichiers d'essai
// (un fichier cité par les seuls scénarios tenus à l'écart est marqué, et absent de la fiche du module que lit
// l'assistant), inventaire et compte rendu du contrôle à blanc par la référence, recalculé après une saisie ; mesure
// des saisies (cible de 300 ms, docs/conception-edition-directe.md, section 4) ; dans Chromium (job « Studio dans un
// navigateur »), la vue « Reprises » au menu, la fiche, le compte rendu filtré, une saisie, la création d'une reprise.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { ouvrirEspace } from '../src/espace.js';
import { ficheElement } from '../src/studio/fiches.js';
import { essaiDeLaReprise } from '../src/studio/fiche-reprise.js';
import { indexDesUtilisations } from '../src/utilisations.js';
import { indexDuModele, elementsDeLIndex, chercher, elementsDuModele } from '../src/studio/index-modele.js';
import { adresseDe, elementDeLAdresse } from '../src/studio/adresses.js';
import { operationDansElement } from '../src/assistant/outils.js';
import { dossierBrouillon } from '../src/assistant/brouillon.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const EPREUVE = join(racine, 'examples/epreuve-reprise');
const REP = { sorte: 'reprise', module: 'fournitures', nom: 'demandes' };

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-studio-reprises-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
let n = 0;
const copie = () => {
  n += 1;
  const d = join(temporaire, `epreuve-reprise-${n}`);
  cpSync(EPREUVE, d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));

async function avecStudio(dossier, fn, options = {}) {
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule', ...options });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(`${studio.base}${chemin}`, { method: methode, headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: corps === undefined ? undefined : JSON.stringify(corps) });
    return { status: r.status, corps: await r.json().catch(() => null) };
  };
  try { return await fn(appeler, studio); } finally { await studio.fermer(); }
}

test('index, adresse et recherche : la reprise a sa sorte, son adresse et son groupe de recherche', () => {
  const espace = ouvrirEspace(EPREUVE, { catalogue: CATALOGUE });
  const index = indexDuModele(espace);
  assert.deepEqual(index.modules.find((m) => m.nom === 'fournitures').reprises.map((d) => d.nom), ['structures', 'agents', 'categories', 'demandes']);
  assert.ok(elementsDeLIndex(index).some((e) => e.sorte === 'reprise' && e.nom === 'demandes'));
  assert.equal(adresseDe(REP), '#/modele/reprises/fournitures/demandes');
  assert.deepEqual(elementDeLAdresse('#/modele/reprises/fournitures/demandes'), REP);
  assert.deepEqual(elementDeLAdresse('#/modele/reprises/fournitures'), { sorte: 'module', module: 'fournitures', nom: 'fournitures', vue: 'reprises' });
  assert.ok(JSON.stringify(chercher(espace, elementsDuModele(espace), 'ancien registre', { sorte: 'reprise' })).includes('demandes'));
  const salles = indexDuModele(ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE }));
  assert.ok(salles.modules.every((m) => !('reprises' in m)));
});

test('fiche d\'une reprise : phrases, ordre conseillé, états, exemptions, rôles ; le module ne cite pas le fichier tenu à l\'écart', () => {
  const espace = ouvrirEspace(EPREUVE, { catalogue: CATALOGUE });
  const index = indexDesUtilisations(espace);
  const f = ficheElement(espace, REP, { index });
  assert.equal(f.label, 'Demandes de l\'ancien registre');
  assert.equal(f.source.phrase, 'fichier CSV séparé par des points-virgules, UTF-8');
  assert.deepEqual(f.apres.map((x) => x.nom), ['agents', 'categories']);
  assert.equal(f.colonnes.length, 11);
  assert.match(f.colonnes.find((c) => c.entete === 'Date du besoin').phrase, /jour\/mois\/année/);
  assert.deepEqual(f.nonCouverts, []);
  assert.deepEqual(f.etats[0].codes.map((c) => c.code), ['VALIDEE', 'REFUSEE', 'SOUMISE']);
  assert.match(f.circuits.phrase, /auteur d'origine déclaré par « Demandeur »/);
  assert.deepEqual(f.exemptions.notInPast.map((x) => x.membre), ['dateBesoin']);
  assert.ok(f.roles.find((r) => r.nom === 'repreneur').autorise);
  assert.ok(f.membres.find((m) => m.nom === 'statut').etat);
  assert.ok(f.utilisePar.some((u) => u.sorte === 'role' && u.nom === 'repreneur'));
  // La fiche ne lit aucun fichier d'essai : ni noms, ni valeurs.
  assert.ok(!JSON.stringify(f).includes('demandes-essai'));
  const m = ficheElement(espace, { sorte: 'module', module: 'fournitures', nom: 'fournitures' }, { index });
  assert.deepEqual(m.fichiersDImport.map((x) => x.nom), ['agents-essai-dates.csv', 'agents-essai.csv', 'categories-essai.csv', 'demandes-essai-corrige.csv', 'demandes-essai.csv', 'structures-essai-responsables.csv', 'structures-essai.csv']);
  // Matrice des droits du module : la colonne « Reprises » dit ce que chaque rôle peut lancer.
  const droits = ficheElement(espace, { sorte: 'droits', module: 'fournitures' }, { index });
  const matrice = JSON.stringify(droits);
  assert.ok(matrice.includes('"avecReprises":true'), 'colonne Reprises');
  assert.ok(matrice.includes('Catégories de l\'ancien registre, Demandes de l\'ancien registre'));
  // Opérations admises par la garde de la fiche.
  assert.ok(operationDansElement({ op: 'lierColonne', module: 'fournitures', reprise: 'demandes', colonne: 'X', membre: 'objet' }, REP, espace));
  assert.ok(!operationDansElement({ op: 'lierColonne', module: 'fournitures', reprise: 'categories', colonne: 'X', membre: 'code' }, REP, espace));
});

test('fichiers d\'essai : tenu à l\'écart marqué, inventaire par colonne, compte rendu de la référence', async () => {
  const espace = ouvrirEspace(EPREUVE, { catalogue: CATALOGUE });
  const e = await essaiDeLaReprise(espace, CATALOGUE, { module: 'fournitures', nom: 'demandes', fichier: 'demandes-essai.csv' });
  assert.ok(e.fichiers.find((x) => x.nom === 'demandes-motif-corrige.csv').tenu);
  assert.ok(!e.fichiers.find((x) => x.nom === 'demandes-essai.csv').tenu);
  assert.equal(e.inventaire.lignes, 4);
  const categorie = e.inventaire.colonnes.find((c) => c.entete === 'Catégorie');
  assert.equal(categorie.membre, 'categorie');
  assert.equal(e.compteRendu.personne.id, 'mariama');
  assert.deepEqual(e.compteRendu.counts, { created: 3, updated: 0, unchanged: 0, rejected: 1, warnings: 0 });
  assert.deepEqual(e.compteRendu.colonnes, { Catégorie: { errors: 1, warnings: 0 } });
  assert.equal(e.compteRendu.lignes.find((l) => l.outcome === 'rejected').line, 5);
  // Mauvais encodage déclaré : le fichier se lit autrement, jamais d'exception.
  const autre = await essaiDeLaReprise(espace, CATALOGUE, { module: 'fournitures', nom: 'categories' });
  assert.ok(autre.inventaire.lignes > 0);
});

test('saisies par POST /api/saisies : délier puis relier une colonne recalcule le compte rendu ; mesure des saisies', async () => {
  const d = copie();
  await avecStudio(d, async (appeler) => {
    assert.equal((await appeler('GET', '/api/projet')).corps.vues.reprises, true);
    const fiche = async () => (await appeler('GET', '/api/modele/element?sorte=reprise&module=fournitures&nom=demandes')).corps;
    const durees = [];
    const saisir = async (operation) => {
      const f = await fiche();
      const t = performance.now();
      const r = await appeler('POST', '/api/saisies', { element: REP, empreinteElement: f.empreinteElement, operation });
      durees.push(performance.now() - t);
      assert.equal(r.status, 200, JSON.stringify(r.corps));
      return r;
    };
    const essai = async () => (await appeler('GET', '/api/reprises/essai?module=fournitures&nom=demandes&fichier=demandes-essai.csv')).corps;
    assert.equal((await essai()).compteRendu.counts.rejected, 1);
    // La colonne « Catégorie » déliée : elle est ignorée, et la catégorie (obligatoire) n'est plus couverte.
    await saisir({ op: 'delierColonne', module: 'fournitures', reprise: 'demandes', colonne: 'Catégorie' });
    const f = await fiche();
    assert.ok(f.nonCouverts.some((m) => m.nom === 'categorie'));
    const e = await essai();
    assert.ok(e.inventaire.colonnes.find((c) => c.entete === 'Catégorie').ignoree);
    await saisir({ op: 'lierColonne', module: 'fournitures', reprise: 'demandes', colonne: 'Catégorie', membre: 'categorie' });
    assert.equal((await essai()).compteRendu.counts.rejected, 1);
    for (let i = 0; i < 4; i += 1) await saisir({ op: 'modifierReprise', module: 'fournitures', reprise: 'demandes', changements: { description: `Essai ${i}` } });
    await saisir({ op: 'admettreEtat', module: 'fournitures', reprise: 'demandes', membre: 'statut', etat: 'BROUILLON' });
    await saisir({ op: 'retirerEtat', module: 'fournitures', reprise: 'demandes', membre: 'statut', etat: 'BROUILLON' });
    const triees = [...durees].sort((a, b) => a - b);
    const mediane = triees[Math.floor(triees.length / 2)];
    console.log(`saisies d'une reprise : médiane ${Math.round(mediane)} ms, plus lente ${Math.round(triees.at(-1))} ms (${durees.length})`);
    if (process.env.DEFAR_MESURES) assert.ok(mediane < 300, `médiane ${mediane} ms`);
    assert.equal(lireJson(join(dossierBrouillon(d), 'modules/fournitures/imports.json')).imports.demandes.description, 'Essai 3');
    assert.equal((await appeler('GET', '/api/reprises/essai?module=fournitures&nom=inconnue')).status, 404);
  });
});

// ---- Navigateur ------------------------------------------------------------------------------------
const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const avecNavigateur = playwright && existsSync(join(WF, 'lib', 'wf.js'));
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const raison = avecNavigateur || obligatoire ? false : `wf (${WF}) ou Playwright absent`;

async function navigateur(t) {
  try { return await playwright.chromium.launch(); } catch (e) { if (obligatoire) throw e; t.skip(`chromium indisponible : ${e.message}`); return null; }
}
async function calme(page, ms = 500) {
  await page.evaluate((ms) => new Promise((ok) => {
    let t = setTimeout(fin, ms);
    const obs = new MutationObserver(() => { clearTimeout(t); t = setTimeout(fin, ms); });
    function fin() { obs.disconnect(); ok(); }
    obs.observe(document.body, { subtree: true, childList: true, attributes: true });
  }), ms);
}
const debordement = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('navigateur : vue « Reprises », fiche, compte rendu filtré, saisie, création d\'une reprise ; 1 360 et 390 px', { skip: raison }, async (t) => {
  const dossier = copie();
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule', wf: WF });
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = [];
    page.on('pageerror', (e) => problemes.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
    await page.goto(`${studio.adresse}#/`);
    await page.locator('wf-sidebar').waitFor();
    assert.match(await page.locator('wf-sidebar').getAttribute('items'), /\[download\]Reprises@#\/modele\/reprises\{4\}/);

    await page.goto(`${studio.adresse}#/modele/reprises/fournitures/demandes`);
    await page.locator('[data-modele-reprise]').waitFor();
    await page.locator('[data-compte-rendu-reprise]').waitFor({ timeout: 20000 });
    await calme(page);
    assert.equal(await page.locator('[data-correspondance-reprise]').count(), 11);
    // Le fichier tenu à l'écart est proposé à l'analyste, marqué.
    const options = await page.locator('wf-select[data-reprise-fichier] option').allTextContents();
    assert.ok(options.some((o) => /demandes-motif-corrige\.csv \(tenu à l'écart\)/.test(o)), options.join(' | '));
    // Fichier à une ligne refusée : l'onglet « Refusées » s'ouvre, la colonne en cause filtre.
    const recalcul = page.waitForResponse((r) => r.url().includes('/api/reprises/essai?'));
    await page.locator('wf-select[data-reprise-fichier] select').selectOption({ label: 'demandes-essai.csv' });
    await recalcul;
    await page.locator('[data-compte="rejected"]').waitFor();
    await calme(page);
    assert.equal((await page.locator('[data-compte="rejected"] .studio-nombre').textContent()).trim(), '1');
    assert.deepEqual(await page.locator('[data-ligne-compte-rendu]').evaluateAll((ls) => ls.map((l) => l.dataset.ligneCompteRendu)), ['5']);
    await page.locator('wf-segmented[data-reprise-onglet] button', { hasText: 'Toutes' }).click();
    await calme(page, 300);
    assert.equal(await page.locator('[data-ligne-compte-rendu]').count(), 4);
    await page.locator('wf-select[data-reprise-colonne] select').selectOption({ index: 1 });
    await calme(page, 300);
    assert.equal(await page.locator('[data-ligne-compte-rendu]').count(), 1);

    // Saisie : un rôle peut lancer la reprise (case cochée), écrite dans le brouillon.
    const saisie = page.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.request().method() === 'POST');
    await page.locator('[data-cle-champ="reprise:fournitures:demandes:role:valideur"] input').check();
    assert.equal((await saisie).status(), 200);
    await calme(page);
    assert.ok(lireJson(join(dossierBrouillon(dossier), 'modules/fournitures/roles.json')).roles.valideur.imports.includes('demandes'));
    assert.match(await page.locator('[data-statut-saisie]').first().textContent(), /Enregistré dans le brouillon/);

    assert.equal(await debordement(page), 0);
    await page.setViewportSize({ width: 390, height: 844 });
    await calme(page, 300);
    assert.equal(await debordement(page), 0);
    await page.setViewportSize({ width: 1360, height: 900 });

    // Résumé du module : « Ajouter une reprise », qui ouvre sa fiche.
    await page.goto(`${studio.adresse}#/modele/reprises/fournitures`);
    await page.locator('[data-surface-reprises="fournitures"]').waitFor();
    await calme(page);
    await page.locator('wf-button[data-panneau="reprise-nouvelle:fournitures"]').click();
    await page.locator('[data-cle-champ="reprise-nouvelle:fournitures:nom"] input').fill('categories-bis');
    await page.locator('[data-cle-champ="reprise-nouvelle:fournitures:label"] input').fill('Catégories, second fichier');
    await page.locator('[data-cle-champ="reprise-nouvelle:fournitures:entite"] select').selectOption({ index: 1 });
    await page.locator('[data-formulaire="reprise-nouvelle:fournitures"] wf-button[data-action="formulaire-enregistrer"]').click();
    await page.waitForFunction(() => location.hash.endsWith('/reprises/fournitures/categories-bis'));
    await page.locator('[data-modele-reprise="fournitures:categories-bis"]').waitFor();
    await calme(page);
    assert.equal(lireJson(join(dossierBrouillon(dossier), 'modules/fournitures/imports.json')).imports['categories-bis'].source.separator, ';');
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});
