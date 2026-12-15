// Studio et reprise de données (docs/conception-reprise.md, section 13, « Studio », étape 5 de la section 15) :
// index, adresse et recherche d'une reprise, fiche (inventaire du fichier d'import d'essai, correspondance en phrases,
// colonnes sans correspondance, rôles), compte rendu du contrôle à blanc par la référence (GET /api/reprises/controle),
// rubrique « Reprises » de la matrice des droits, element_lire et ses fichiers tenus à l'écart, saisies par
// POST /api/saisies ; dans Chromium (job « Studio dans un navigateur »), la vue « Reprises » au menu, la fiche en
// trois colonnes, le compte rendu à droite, le changement de fichier, une colonne liée par sa liste, sans défilement
// horizontal à 1 360 et 390 px.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { ouvrirEspace } from '../src/espace.js';
import { ficheElement } from '../src/studio/fiches.js';
import { indexDesUtilisations } from '../src/utilisations.js';
import { indexDuModele, elementsDeLIndex, chercher, elementsDuModele } from '../src/studio/index-modele.js';
import { adresseDe, elementDeLAdresse } from '../src/studio/adresses.js';
import { vuesDroits } from '../src/studio/vues-droits.js';
import { lecteurDElements } from '../src/assistant/elements.js';
import { dossierBrouillon } from '../src/assistant/brouillon.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const EPREUVE = join(racine, 'examples/epreuve-reprise');
const REPRISE = { sorte: 'reprise', module: 'fournitures', nom: 'categories' };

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
const espaceDe = (d = EPREUVE) => ouvrirEspace(d, { catalogue: CATALOGUE });

async function avecStudio(dossier, fn) {
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule' });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(`${studio.base}${chemin}`, { method: methode, headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: corps === undefined ? undefined : JSON.stringify(corps) });
    const texte = await r.text();
    let json = null;
    try { json = JSON.parse(texte); } catch { /* page */ }
    return { status: r.status, corps: json };
  };
  try {
    return await fn(appeler, studio);
  } finally {
    await studio.fermer();
  }
}

test('index, adresse et recherche : la reprise a sa sorte, son adresse et son groupe de recherche', () => {
  const espace = espaceDe();
  const index = indexDuModele(espace);
  assert.deepEqual(index.modules.find((m) => m.nom === 'fournitures').reprises.map((d) => d.nom), ['categories', 'structures', 'agents', 'demandes']);
  assert.ok(elementsDeLIndex(index).some((e) => e.sorte === 'reprise' && e.nom === 'demandes'));
  assert.equal(adresseDe(REPRISE), '#/modele/reprises/fournitures/categories');
  assert.deepEqual(elementDeLAdresse('#/modele/reprises/fournitures/categories'), REPRISE);
  assert.deepEqual(elementDeLAdresse('#/modele/reprises/fournitures'), { sorte: 'module', module: 'fournitures', nom: 'fournitures', vue: 'reprises' });
  assert.ok(JSON.stringify(chercher(espace, elementsDuModele(espace), 'ancien registre', { sorte: 'reprise' })).includes('categories'));
  // Un projet sans reprise n'a pas de clé « reprises » dans son index (banc du studio à l'échelle inchangé).
  const salles = indexDuModele(espaceDe(join(racine, 'examples/gestion-salles')));
  assert.ok(salles.modules.every((m) => !('reprises' in m)));
});

test('fiche d\'une reprise : fichier joué choisi d\'office, inventaire, correspondance en phrases, colonnes libres, rôles', () => {
  const espace = espaceDe();
  const f = ficheElement(espace, REPRISE, { index: indexDesUtilisations(espace) });
  assert.equal(f.adresse, '#/modele/reprises/fournitures/categories');
  assert.deepEqual(f.entite, { module: 'fournitures', nom: 'CategorieFourniture', label: 'Catégorie de fourniture', dependance: false });
  assert.equal(f.source.phrase, 'CSV en windows-1252, séparateur « point-virgule »');
  assert.equal(f.fichier, 'categories.csv');
  assert.equal(f.fichiers.length, 6);
  assert.deepEqual(f.inventaire.feuilles[0].colonnes.map((c) => c.entete), ['Code', 'Libellé', 'Ancienne note']);
  assert.deepEqual(f.correspondance.map((c) => c.phrase), ['Colonne « Code » liée à « Code »', 'Colonne « Libellé » liée à « Libellé »']);
  assert.deepEqual(f.sansCorrespondance, [{ colonne: 'Ancienne note' }]);
  assert.deepEqual(f.roles.filter((r) => r.autorise).map((r) => r.nom), ['repreneur']);
  assert.ok(f.utilisePar.some((u) => u.sorte === 'role' && u.nom === 'repreneur'));
  assert.ok(f.empreinteElement && f.empreinte);
  // Jamais d'octets dans la fiche.
  assert.ok(!/octets|base64/.test(JSON.stringify(f)));
  // Un autre fichier demandé : son inventaire, et les colonnes de la reprise qu'il ne porte pas.
  const g = ficheElement(espace, { ...REPRISE, fichier: 'agents.xlsx' }, { index: indexDesUtilisations(espace) });
  assert.equal(g.fichier, 'agents.xlsx');
  assert.ok(g.correspondance.every((c) => c.absenteDuFichier));
  // Le module montre ses fichiers d'import et les objets qu'une reprise peut remplir (dépendances exportées en write).
  const m = ficheElement(espace, { sorte: 'module', module: 'fournitures' }, { index: indexDesUtilisations(espace) });
  assert.ok(m.fichiersDImport.find((x) => x.nom === 'categories.csv').reprises.includes('categories'));
  assert.ok(m.entitesPourReprise.some((e) => e.ref === 'rh-socle:Agent'));
});

test('matrice des droits : la rubrique imports d\'un rôle, à côté des rôles qui écrivent l\'objet', () => {
  const espace = espaceDe();
  const [v] = vuesDroits(espace, espace, { tout: true, filtre: (m) => m === 'fournitures' });
  const repreneur = v.fonctionnalites.lignes.find((l) => l.role === 'repreneur');
  assert.match(repreneur.reprises.apres, /« Organigramme de l'ancien registre » \(écriture de « Structure » : Administrateur RH\)/);
  assert.match(repreneur.reprises.apres, /« Catégories de l'ancien registre » \(écriture de « Catégorie de fourniture » : Reprise des données\)/);
  assert.equal(v.fonctionnalites.lignes.find((l) => l.role === 'demandeur').reprises.apres, null);
});

test('compte rendu du contrôle à blanc par la référence, pour le fichier choisi', async () => {
  await avecStudio(copie(), async (appeler) => {
    let r = await appeler('GET', '/api/reprises/controle?module=fournitures&nom=categories');
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    assert.equal(r.corps.fichier, 'categories.csv');
    assert.equal(r.corps.controle.ok, true);
    assert.equal(r.corps.controle.persona, 'zoe');
    assert.deepEqual(r.corps.controle.lot.ignoredColumns, ['Ancienne note']);
    assert.equal(r.corps.controle.lot.counts.created + r.corps.controle.lot.counts.unchanged, 3);
    r = await appeler('GET', '/api/reprises/controle?module=fournitures&nom=demandes&fichier=demandes-erreurs.xlsx');
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    assert.ok(r.corps.controle.lot.counts.rejected > 0);
    assert.ok(r.corps.controle.lignes.every((l) => l.errors.length));
    r = await appeler('GET', '/api/reprises/controle?module=fournitures&nom=inconnue');
    assert.ok(r.status >= 400);
    r = await appeler('GET', '/api/reprises/controle?module=fournitures&nom=categories&fichier=..%2Fdomain.json');
    assert.ok(r.status >= 400);
  });
});

test('element_lire : la même fiche, sans les fichiers d\'import que seuls des scénarios tenus à l\'écart jouent', async () => {
  const d = copie();
  // Un fichier d'import que seul le scénario tenu à l'écart joue.
  writeFileSync(join(d, 'modules/fournitures/imports/demandes-cache.xlsx'), readFileSync(join(d, 'modules/fournitures/imports/demandes-corrige.xlsx')));
  const f = join(d, 'modules/fournitures/features/reprendre/scenarios.json');
  const doc = lireJson(f);
  const tenu = doc.scenarios.find((s) => s.holdout);
  for (const e of tenu.steps) if (e.file === 'demandes-corrige.xlsx') e.file = 'demandes-cache.xlsx';
  writeFileSync(f, `${JSON.stringify(doc, null, 2)}\n`);
  const espace = espaceDe(d);
  const studio = ficheElement(espace, { sorte: 'reprise', module: 'fournitures', nom: 'demandes' }, { index: indexDesUtilisations(espace) });
  assert.ok(studio.fichiers.some((x) => x.nom === 'demandes-cache.xlsx'), 'l\'analyste le voit');
  const lire = lecteurDElements();
  const a = await lire(espace, { adresse: '#/modele/reprises/fournitures/demandes' });
  assert.equal(a.sorte, 'reprise');
  assert.ok(!a.fichiers.some((x) => x.nom === 'demandes-cache.xlsx'), 'l\'assistant ne le voit pas');
  assert.notEqual(a.fichier, 'demandes-cache.xlsx');
  assert.ok(!JSON.stringify(a).includes('demandes-cache'));
  // Demandé expressément, il n'est pas servi non plus.
  const b = await lire(espace, { sorte: 'reprise', module: 'fournitures', nom: 'demandes', fichier: 'demandes-cache.xlsx' });
  assert.ok(!JSON.stringify(b).includes('demandes-cache'));
  const m = await lire(espace, { sorte: 'module', module: 'fournitures' });
  assert.ok(!JSON.stringify(m).includes('demandes-cache'));
});

test('saisies de la fiche : une colonne déliée puis une autre liée, écrites dans le brouillon ; une fiche périmée est refusée', async () => {
  const d = copie();
  await avecStudio(d, async (appeler) => {
    const fiche = async () => (await appeler('GET', '/api/modele/element?sorte=reprise&module=fournitures&nom=categories')).corps;
    const avant = await fiche();
    let r = await appeler('POST', '/api/saisies', { element: REPRISE, empreinteElement: avant.empreinteElement, operation: { op: 'delierColonne', module: 'fournitures', reprise: 'categories', colonne: 'Libellé' } });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    const milieu = await fiche();
    assert.deepEqual(milieu.sansCorrespondance.map((x) => x.colonne).sort(), ['Ancienne note', 'Libellé']);
    r = await appeler('POST', '/api/saisies', { element: REPRISE, empreinteElement: milieu.empreinteElement, operation: { op: 'lierColonne', module: 'fournitures', reprise: 'categories', colonne: 'Ancienne note', membre: 'libelle' } });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    const ecrit = lireJson(join(dossierBrouillon(d), 'modules/fournitures/imports.json')).imports.categories.columns;
    assert.deepEqual(ecrit, { Code: { member: 'code' }, 'Ancienne note': { member: 'libelle' } });
    assert.deepEqual(Object.keys(lireJson(join(d, 'modules/fournitures/imports.json')).imports.categories.columns), ['Code', 'Libellé'], 'le projet n\'est pas touché');
    assert.match((await fiche()).correspondance.find((c) => c.colonne === 'Ancienne note').phrase, /liée à « Libellé »/);
    // Fiche lue avant ces saisies : refusée, avec la fiche à jour.
    r = await appeler('POST', '/api/saisies', { element: REPRISE, empreinteElement: avant.empreinteElement, operation: { op: 'delierColonne', module: 'fournitures', reprise: 'categories', colonne: 'Code' } });
    assert.equal(r.status, 409);
    assert.equal(r.corps.code, 'element-change');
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

test('navigateur : vue « Reprises », fiche en trois colonnes, compte rendu, autre fichier, colonne liée ; 1 360 et 390 px', { skip: raison }, async (t) => {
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
    await calme(page);
    // Entrée « Reprises » au menu, avec son compteur.
    assert.match(await page.locator('wf-sidebar').getAttribute('items'), /\[upload\]Reprises@#\/modele\/reprises\{4\}/);

    await page.goto(`${studio.adresse}#/modele/reprises/fournitures/categories`);
    await page.locator('[data-modele-reprise="fournitures:categories"]').waitFor();
    await page.locator('[data-comptes-reprise]').waitFor({ timeout: 20000 });
    await calme(page);
    // Trois colonnes côte à côte à 1 360 px : inventaire, correspondance, compte rendu.
    const boites = await Promise.all(['inventaire', 'correspondance', 'apercu'].map((c) => page.locator(`[data-colonne-${c}]`).boundingBox()));
    assert.ok(boites[0].x < boites[1].x && boites[1].x < boites[2].x, JSON.stringify(boites));
    assert.equal(await page.locator('[data-inventaire] li').count(), 3);
    assert.match(await page.locator('[data-correspondance="Code"]').textContent(), /Colonne « Code » liée à « Code »/);
    assert.equal(await page.locator('[data-colonne-libre="Ancienne note"]').count(), 1);
    assert.match(await page.locator('[data-colonnes-ignorees]').textContent(), /Ancienne note/);
    assert.equal(await page.locator('[data-statut-controle="ok"]').count(), 1);

    // Autre fichier : la reprise des demandes contrôlée sur le fichier à erreurs, lignes refusées à droite.
    await page.goto(`${studio.adresse}#/modele/reprises/fournitures/demandes`);
    await page.locator('[data-modele-reprise="fournitures:demandes"]').waitFor();
    await page.locator('[data-comptes-reprise]').waitFor({ timeout: 20000 });
    await calme(page);
    const choix = page.locator('wf-select[data-reprise-fichier] select');
    const controle = page.waitForResponse((r) => r.url().includes('/api/reprises/controle?') && r.url().includes('demandes-erreurs'));
    await choix.selectOption({ label: 'demandes-erreurs.xlsx (joué par un scénario)' });
    await controle;
    await page.locator('[data-statut-controle="refus"]').waitFor();
    await calme(page);
    assert.ok(await page.locator('[data-ligne-controle]').count() > 0);

    // Saisie : la colonne « Libellé » des catégories mise sans correspondance par sa liste ; écrite dans le brouillon ouvert d'office.
    await page.goto(`${studio.adresse}#/modele/reprises/fournitures/categories`);
    await page.locator('[data-correspondance="Libellé"]').waitFor();
    await calme(page);
    const saisie = page.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.request().method() === 'POST');
    await page.locator('[data-correspondance="Libellé"] [data-cle-champ="reprise:fournitures:categories:colonne:Libellé"] select').selectOption({ label: 'Sans correspondance' });
    assert.equal((await saisie).status(), 200);
    await page.locator('[data-colonne-libre="Libellé"]').waitFor();
    assert.deepEqual(Object.keys(lireJson(join(dossierBrouillon(dossier), 'modules/fournitures/imports.json')).imports.categories.columns), ['Code']);
    assert.match(await page.locator('[data-statut-saisie]').first().textContent(), /Enregistré dans le brouillon/);
    // Le libellé est obligatoire : le modèle a une erreur, le compte rendu dit pourquoi il n'est pas calculé.
    await page.locator('[data-controle-impossible]').waitFor({ timeout: 20000 });
    assert.match(await page.locator('[data-controle-impossible]').textContent(), /erreur/);
    // La colonne libre « Ancienne note » liée au libellé : le compte rendu revient, sans colonne ignorée de plus.
    const lier = page.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.request().method() === 'POST');
    await page.locator('[data-colonne-libre="Ancienne note"] [data-cle-champ="reprise:fournitures:categories:colonne:Ancienne note"] select').selectOption({ label: 'Libellé (texte)' });
    assert.equal((await lier).status(), 200);
    await page.locator('[data-correspondance="Ancienne note"]').waitFor();
    await page.locator('[data-comptes-reprise]').waitFor({ timeout: 20000 });
    await calme(page);
    assert.match(await page.locator('[data-colonnes-ignorees]').textContent(), /Libellé/);

    // Pas de défilement horizontal, en large comme en étroit (les colonnes s'empilent).
    assert.equal(await debordement(page), 0);
    await page.setViewportSize({ width: 390, height: 844 });
    await calme(page, 300);
    assert.equal(await debordement(page), 0);
    await page.setViewportSize({ width: 1360, height: 900 });

    // Résumé du module : fichiers d'import et formulaire « Ajouter une reprise ».
    await page.goto(`${studio.adresse}#/modele/reprises/fournitures`);
    await page.locator('[data-depot-import="fournitures"]').waitFor();
    assert.ok(await page.locator('[data-fichiers-import] li').count() >= 6);
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});
