// Studio et documents (docs/conception-documents.md, section 11, « Studio », étape 7 de la section 12) : index,
// adresse et fiche d'un document (inventaire du gabarit, correspondance en phrases, rôles, productions, approbation
// écrite), aperçu rendu par la référence à la fin d'un scénario ordinaire pour un persona, « Approuver ce rendu »
// (signoffs.json écrit là où vit la version relue, le brouillon s'il est ouvert), saisies de la fiche par
// POST /api/saisies ; dans Chromium (job « Studio dans un navigateur »), la vue « Documents » au menu, la fiche en
// trois colonnes, l'aperçu changé de scénario et de persona, « Approuver ce rendu », une saisie de la fiche, le dépôt
// d'un gabarit et la création d'un document depuis le module, sans défilement horizontal à 1 360 et 390 px.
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
import { choixDeLApercu } from '../src/studio/fiche-document.js';
import { indexDesUtilisations } from '../src/utilisations.js';
import { indexDuModele, elementsDeLIndex, chercher, elementsDuModele } from '../src/studio/index-modele.js';
import { adresseDe, elementDeLAdresse } from '../src/studio/adresses.js';
import { lecteurDElements } from '../src/assistant/elements.js';
import { dossierBrouillon } from '../src/assistant/brouillon.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const EPREUVE = join(racine, 'examples/epreuve-documents');
const DOC = { sorte: 'document', module: 'materiel', nom: 'bon-de-sortie' };

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-studio-documents-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
let n = 0;
const copie = () => {
  n += 1;
  const d = join(temporaire, `epreuve-documents-${n}`);
  cpSync(EPREUVE, d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));

async function avecStudio(dossier, fn) {
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule' });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(`${studio.base}${chemin}`, { method: methode, headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: corps === undefined ? undefined : JSON.stringify(corps) });
    const type = r.headers.get('content-type') ?? '';
    if (type.startsWith('application/pdf')) return { status: r.status, pdf: Buffer.from(await r.arrayBuffer()), entetes: r.headers };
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

test('index, adresse et recherche : le document a sa sorte, son adresse et son groupe de recherche', () => {
  const espace = ouvrirEspace(EPREUVE, { catalogue: CATALOGUE });
  const index = indexDuModele(espace);
  assert.deepEqual(index.modules.find((m) => m.nom === 'materiel').documents.map((d) => d.nom), ['bon-de-sortie']);
  assert.ok(elementsDeLIndex(index).some((e) => e.sorte === 'document' && e.nom === 'bon-de-sortie'));
  assert.equal(adresseDe(DOC), '#/modele/documents/materiel/bon-de-sortie');
  assert.deepEqual(elementDeLAdresse('#/modele/documents/materiel/bon-de-sortie'), DOC);
  assert.deepEqual(elementDeLAdresse('#/modele/documents/materiel'), { sorte: 'module', module: 'materiel', nom: 'materiel', vue: 'documents' });
  const r = chercher(espace, elementsDuModele(espace), 'bon de sortie', { sorte: 'document' });
  assert.ok(JSON.stringify(r).includes('bon-de-sortie'));
  // Un projet sans document n'a pas de clé « documents » dans son index (banc du studio à l'échelle inchangé).
  const salles = indexDuModele(ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE }));
  assert.ok(salles.modules.every((m) => !('documents' in m)));
});

test('fiche d\'un document : inventaire, correspondance en phrases, rôles, production, spécimens, approbation', () => {
  const espace = ouvrirEspace(EPREUVE, { catalogue: CATALOGUE });
  const f = ficheElement(espace, DOC, { index: indexDesUtilisations(espace) });
  assert.equal(f.label, 'Bon de sortie de matériel');
  assert.equal(f.adresse, '#/modele/documents/materiel/bon-de-sortie');
  assert.deepEqual(f.entite, { module: 'materiel', nom: 'DemandeSortie', label: 'Demande de sortie' });
  assert.equal(f.gabarit.pages, 2);
  assert.equal(f.gabarit.chemin, 'modules/materiel/templates/bon-de-sortie.pdf');
  assert.equal(f.inventaire.filter((c) => !c.rangees).length, 22);
  // Lignes répétées : dix rangées de trois champs, dites une fois.
  assert.equal(f.inventaire.filter((c) => c.rangees === 'complements' && c.etat === 'lie').length, 30);
  const [r] = f.rangees;
  assert.deepEqual([f.rangees.length, r.prefixe, r.etat, r.nombre, r.relation, r.liste], [1, 'complements', 'lie', 10, 'complements', 'Équipements complémentaires']);
  assert.deepEqual(r.colonnes.map((c) => c.nom).sort(), ['equipement', 'fragile', 'quantite']);
  assert.ok(r.correspondance.every((c) => c.phrase.startsWith('valeur « ')));
  assert.ok(r.chemins.some((c) => c.chemin === 'quantite'));
  assert.deepEqual(f.choixSources.listes, [{ relation: 'complements', label: 'Équipements complémentaires', nombre: 10 }]);
  assert.equal(f.inventaire.find((c) => c.nom === 'cadre_reserve_magasin').etat, 'vide');
  assert.equal(f.inventaire.find((c) => c.nom === 'priorite').typeLabel, 'boutons radio');
  const phrase = (c) => f.correspondance.find((x) => x.champ === c).phrase;
  assert.equal(phrase('service'), 'valeur « Demandeur › Structure »');
  assert.equal(phrase('visa_chef'), 'nom de la personne qui a décidé l\'étape « Visa du chef de service » (circuit « Visas de la sortie »)');
  assert.equal(phrase('signature_demandeur'), 'signature (spécimen) de la personne qui a déclenché la transition « Soumettre »');
  assert.equal(phrase('statut_document'), 'mention « Document définitif » ou « Document non définitif »');
  assert.equal(phrase('priorite'), 'valeur « Priorité », mise en forme par sa table de valeurs');
  assert.deepEqual(f.roles.filter((r) => r.autorise).map((r) => r.nom), ['demandeur', 'chef', 'magasinier']);
  assert.deepEqual(f.productions, [{ fonctionnalite: 'demander-sortie', cycle: 'workflow', transition: 'valider', label: 'Valider', attribut: 'bonSigne' }]);
  assert.equal(f.specimens.attribut, 'image');
  assert.equal(f.approbation.scenario, 'materiel:bon-produit-a-la-validation');
  assert.equal(f.approbation.persona, 'awa');
  assert.ok(f.empreinteElement && f.empreinte);
  // Jamais d'octets dans la fiche, ni rien du jeu d'essai (personas, scénarios) : ils sont servis par l'aperçu.
  const texte = JSON.stringify(f);
  assert.ok(!/octets|base64|%PDF/.test(texte));
  assert.ok(!texte.includes('Awa Diop'));
  // « Utilisé par » : les rôles, le cycle qui le produit, l'approbation.
  assert.ok(f.utilisePar.some((u) => u.sorte === 'approbation'));
  assert.ok(f.utilisePar.some((u) => u.sorte === 'role' && u.nom === 'chef'));
});

test('element_lire sert la même fiche à l\'assistant, par son adresse', async () => {
  const espace = ouvrirEspace(EPREUVE, { catalogue: CATALOGUE });
  const lire = lecteurDElements();
  const f = await lire(espace, { adresse: '#/modele/documents/materiel/bon-de-sortie' });
  assert.equal(f.sorte, 'document');
  assert.equal(f.correspondance.length, 21);
});

test('choix de l\'aperçu : scénarios ordinaires qui créent l\'objet du document, personas, choix d\'office', () => {
  const d = copie();
  // Un scénario tenu à l'écart qui crée une demande n'est jamais proposé.
  const f = join(d, 'modules/materiel/features/demander-sortie/scenarios.json');
  const doc = lireJson(f);
  doc.scenarios.push({ ...structuredClone(doc.scenarios[0]), id: 'tenu-a-l-ecart-cree-une-demande', holdout: true });
  const espace = ouvrirEspace(d, { catalogue: CATALOGUE });
  espace.fichiers.set('modules/materiel/features/demander-sortie/scenarios.json', doc);
  const choix = choixDeLApercu(espace, 'materiel', 'bon-de-sortie');
  assert.ok(choix.scenarios.length >= 5);
  assert.ok(choix.scenarios.every((s) => !s.id.includes('tenu-a-l-ecart')));
  assert.deepEqual(choix.parDefaut, { scenario: 'materiel:bon-produit-a-la-validation', enregistrement: 'sortie', persona: 'awa' });
  assert.ok(choix.personas.some((p) => p.id === 'fatou'));
});

test('aperçu servi par le studio : valeurs canoniques et PDF du même rendu ; scénario non proposé refusé', async () => {
  await avecStudio(copie(), async (appeler) => {
    const r = await appeler('GET', '/api/documents/apercu?module=materiel&nom=bon-de-sortie');
    assert.equal(r.status, 200);
    assert.equal(r.corps.rendu.ok, true);
    assert.equal(r.corps.choisi.scenario, 'materiel:bon-produit-a-la-validation');
    // À la demande, même après la validation, le document rendu est « non définitif » (seul le produit est figé).
    assert.equal(r.corps.rendu.valeurs.visa_magasin, 'Fatou Ndiaye');
    assert.equal(r.corps.rendu.valeurs.statut_document, 'Document non définitif');
    assert.ok(!('pdf' in r.corps.rendu));
    const autre = await appeler('GET', '/api/documents/apercu?module=materiel&nom=bon-de-sortie&scenario=materiel:apercu-du-brouillon&persona=awa');
    assert.equal(autre.corps.rendu.valeurs.visa_magasin, null);
    const pdf = await appeler('GET', '/api/documents/apercu?module=materiel&nom=bon-de-sortie&scenario=materiel:apercu-du-brouillon&persona=awa&format=pdf');
    assert.equal(pdf.status, 200, JSON.stringify(pdf.corps));
    assert.equal(pdf.pdf.subarray(0, 5).toString(), '%PDF-');
    assert.match(pdf.entetes.get('content-disposition'), /^attachment;/);
    const inconnu = await appeler('GET', '/api/documents/apercu?module=materiel&nom=bon-de-sortie&scenario=materiel:inexistant');
    assert.equal(inconnu.status, 422);
    assert.equal(inconnu.corps.code, 'scenario-non-propose');
    const absent = await appeler('GET', '/api/documents/apercu?module=materiel&nom=absent');
    assert.equal(absent.status, 404);
    // Persona qui n'obtient pas le document à la demande : le rendu le dit, sans rien inventer.
    const ctrl = await appeler('GET', '/api/documents/apercu?module=materiel&nom=bon-de-sortie&scenario=materiel:apercu-du-brouillon&persona=ibrahima');
    assert.equal(ctrl.corps.rendu.ok, false);
    assert.match(ctrl.corps.rendu.raison, /n'est pas rendu pour « ibrahima »/);
  });
});

test('« Approuver ce rendu » : écrit signoffs.json dans le brouillon ouvert, sur le rendu vu, par l\'analyste', async () => {
  const d = copie();
  rmSync(join(d, 'signoffs.json'));
  await avecStudio(d, async (appeler) => {
    const vu = await appeler('GET', '/api/documents/apercu?module=materiel&nom=bon-de-sortie&scenario=materiel:apercu-du-brouillon&persona=awa');
    const demande = { module: 'materiel', nom: 'bon-de-sortie', scenario: 'materiel:apercu-du-brouillon', enregistrement: 'sortie', persona: 'awa', par: 'Analyste fictif', valeurs: vu.corps.rendu.valeurs };
    // Sans nom, refusé.
    assert.equal((await appeler('POST', '/api/documents/approuver', { ...demande, par: ' ' })).status, 400);
    // Un rendu qui n'est plus celui qu'on a vu est refusé, avec le nouveau rendu.
    const change = await appeler('POST', '/api/documents/approuver', { ...demande, valeurs: { ...demande.valeurs, motif: 'autre chose' } });
    assert.equal(change.status, 409);
    assert.equal(change.corps.code, 'rendu-change');
    assert.equal(change.corps.apercu.rendu.valeurs.motif, vu.corps.rendu.valeurs.motif);
    assert.ok(!existsSync(join(d, 'signoffs.json')));
    // Sans brouillon : l'approbation est écrite dans le projet, rien sous .defar/brouillon/.
    const vuValidation = await appeler('GET', '/api/documents/apercu?module=materiel&nom=bon-de-sortie&scenario=materiel:bon-produit-a-la-validation&persona=awa');
    const direct = await appeler('POST', '/api/documents/approuver', { ...demande, scenario: 'materiel:bon-produit-a-la-validation', valeurs: vuValidation.corps.rendu.valeurs });
    assert.equal(direct.status, 200, JSON.stringify(direct.corps));
    const dansLeProjet = lireJson(join(d, 'signoffs.json')).documents['materiel:bon-de-sortie'];
    assert.equal(dansLeProjet.scenario, 'materiel:bon-produit-a-la-validation');
    assert.equal(dansLeProjet.by, 'Analyste fictif');
    assert.deepEqual(dansLeProjet.values, vuValidation.corps.rendu.valeurs);
    assert.ok(!existsSync(join(dossierBrouillon(d), 'signoffs.json')), 'rien sous .defar/brouillon/');
    // Brouillon ouvert : l'approbation y est écrite, pas dans le projet.
    await appeler('POST', '/api/brouillon/ouvrir', { nom: 'approbation' });
    const ok = await appeler('POST', '/api/documents/approuver', demande);
    assert.equal(ok.status, 200, JSON.stringify(ok.corps));
    assert.equal(lireJson(join(d, 'signoffs.json')).documents['materiel:bon-de-sortie'].scenario, 'materiel:bon-produit-a-la-validation', 'le projet garde son approbation');
    const ecrit = lireJson(join(dossierBrouillon(d), 'signoffs.json')).documents['materiel:bon-de-sortie'];
    assert.equal(ecrit.scenario, 'materiel:apercu-du-brouillon');
    assert.equal(ecrit.by, 'Analyste fictif');
    assert.deepEqual(ecrit.values, vu.corps.rendu.valeurs);
    assert.match(ecrit.template, /^[0-9a-f]{64}$/);
    // La proposition est de source « analyste », acceptée.
    const p = (await appeler('GET', `/api/propositions/${ok.corps.proposition}`)).corps;
    assert.equal(p.proposition?.source ?? p.source, 'analyste');
    // La fiche lue ensuite montre l'approbation.
    const fiche = (await appeler('GET', '/api/modele/element?sorte=document&module=materiel&nom=bon-de-sortie')).corps;
    assert.equal(fiche.approbation.scenario, 'materiel:apercu-du-brouillon');
  });
});

test('saisies de la fiche : libellé, champ laissé vide puis lié, autorisation d\'un rôle, par POST /api/saisies', async () => {
  const d = copie();
  await avecStudio(d, async (appeler) => {
    const fiche = async () => (await appeler('GET', '/api/modele/element?sorte=document&module=materiel&nom=bon-de-sortie')).corps;
    const saisir = async (operation) => {
      const f = await fiche();
      return appeler('POST', '/api/saisies', { element: DOC, empreinteElement: f.empreinteElement, operation });
    };
    // L'approbation d'epreuve-documents vaut sur la version courante ; la fiche le dit sans rien rejouer.
    assert.equal((await fiche()).approbation.etat, 'approuve');
    let r = await saisir({ op: 'modifierDocument', module: 'materiel', document: 'bon-de-sortie', changements: { label: 'Bon de sortie (fictif)' } });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    assert.equal((await fiche()).label, 'Bon de sortie (fictif)');
    // Le libellé a changé : la fiche dit « non approuvé sur sa version courante », avec la raison (décision 9).
    const apres = (await fiche()).approbation;
    assert.equal(apres.etat, 'version-changee');
    assert.match(apres.raison, /la définition du document .* a changé depuis l'approbation/);
    r = await saisir({ op: 'delierChampDeDocument', module: 'materiel', document: 'bon-de-sortie', champ: 'motif' });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    assert.equal((await fiche()).inventaire.find((c) => c.nom === 'motif').etat, 'libre');
    r = await saisir({ op: 'lierChampDeDocument', module: 'materiel', document: 'bon-de-sortie', champ: 'motif', source: { value: 'motif' } });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    r = await saisir({ op: 'autoriserDocument', module: 'materiel', role: 'controleur', document: 'bon-de-sortie' });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    assert.ok((await fiche()).roles.find((x) => x.nom === 'controleur').autorise);
    // L'approbation n'est pas une saisie : refusée par la route des saisies.
    r = await saisir({ op: 'approuverDocument', document: 'materiel:bon-de-sortie', scenario: 'materiel:apercu-du-brouillon', enregistrement: 'sortie', persona: 'awa', valeurs: {}, empreintes: {}, par: 'x', instant: '2026-12-15T10:00:00Z' });
    assert.notEqual(r.status, 200);
    assert.equal(r.corps.code, 'approbation-reservee');
  });
});

test('dépôt d\'un gabarit par une saisie : la ressource entre dans la copie de travail, annuler et refaire la retirent et la remettent', async () => {
  const d = copie();
  await avecStudio(d, async (appeler, studio) => {
    const fd = new FormData();
    fd.append('fichier', new Blob([readFileSync(join(d, 'modules/materiel/templates/bon-de-sortie.pdf'))]), 'bon-copie.pdf');
    fd.append('sorte', 'gabarit');
    fd.append('module', 'materiel');
    const depot = await (await fetch(`${studio.base}/api/ressources`, { method: 'POST', headers: { 'x-defar-jeton': studio.jeton }, body: fd })).json();
    assert.equal(depot.chemin, 'modules/materiel/templates/bon-copie.pdf');
    const ficheModule = async () => (await appeler('GET', '/api/modele/element?sorte=module&module=materiel')).corps;
    const element = { sorte: 'module', module: 'materiel' };
    const r = await appeler('POST', '/api/saisies', { element, empreinteElement: (await ficheModule()).empreinteElement, operation: { op: 'deposerGabarit', module: 'materiel', depot: depot.depot, nom: 'bon-copie.pdf' } });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    const dansLaCopie = join(dossierBrouillon(d), 'modules/materiel/templates/bon-copie.pdf');
    assert.ok(existsSync(dansLaCopie), 'le gabarit est écrit dans la copie de travail');
    assert.deepEqual(readFileSync(dansLaCopie), readFileSync(join(d, 'modules/materiel/templates/bon-de-sortie.pdf')));
    assert.ok(!existsSync(join(d, 'modules/materiel/templates/bon-copie.pdf')), 'le projet n\'est pas touché');
    assert.deepEqual((await ficheModule()).gabarits.map((g) => g.nom), ['templates/bon-copie.pdf', 'templates/bon-de-sortie.pdf']);
    const garde = { numero: r.corps.ligne.numero, brouillon: r.corps.brouillon.id };
    let a = await appeler('POST', '/api/saisies/annuler', garde);
    assert.equal(a.status, 200, JSON.stringify(a.corps));
    assert.ok(!existsSync(dansLaCopie), 'annuler retire le gabarit déposé');
    assert.deepEqual((await ficheModule()).gabarits.map((g) => g.nom), ['templates/bon-de-sortie.pdf']);
    a = await appeler('POST', '/api/saisies/refaire', garde);
    assert.equal(a.status, 200, JSON.stringify(a.corps));
    assert.ok(existsSync(dansLaCopie), 'refaire remet le gabarit');
    assert.deepEqual((await ficheModule()).gabarits.map((g) => g.nom), ['templates/bon-copie.pdf', 'templates/bon-de-sortie.pdf']);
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

test('navigateur : vue « Documents », fiche en trois colonnes, aperçu, « Approuver ce rendu », saisies, dépôt ; 1 360 et 390 px', { skip: raison }, async (t) => {
  const dossier = copie();
  rmSync(join(dossier, 'signoffs.json'));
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
    // Entrée « Documents » au menu, avec son compteur.
    assert.match(await page.locator('wf-sidebar').getAttribute('items'), /\[file\]Documents@#\/modele\/documents\{1\}/);

    await page.goto(`${studio.adresse}#/modele/documents/materiel/bon-de-sortie`);
    await page.locator('[data-modele-document]').waitFor();
    await page.locator('[data-valeurs-document]').waitFor({ timeout: 20000 });
    await calme(page);
    // Trois colonnes côte à côte à 1 360 px : inventaire, correspondance, aperçu.
    const boites = await Promise.all(['inventaire', 'correspondance', 'apercu'].map((c) => page.locator(`[data-colonne-${c}]`).boundingBox()));
    assert.ok(boites[0].x < boites[1].x && boites[1].x < boites[2].x, JSON.stringify(boites));
    assert.equal(await page.locator('[data-inventaire] li').count(), 23);
    assert.match(await page.locator('[data-rangees="complements"]').textContent(), /complements\.1 à complements\.10 10 rangées · equipement, quantite, fragile\s+lié/);
    const lignes = page.locator('[data-lignes-repetees="complements"]');
    assert.match(await lignes.textContent(), /Une rangée du PDF par ligne de « Équipements complémentaires », 10 au plus\./);
    assert.match(await lignes.locator('[data-colonne-lignes="quantite"]').textContent(), /quantite : valeur « Quantité »/);
    assert.equal(await lignes.locator('details[open]').count(), 0);
    assert.match(await page.locator('[data-correspondance="visa_chef"]').textContent(), /nom de la personne qui a décidé l'étape « Visa du chef de service »/);
    assert.equal(await page.locator('[data-etat-approbation="non-approuve"]').count(), 1);
    // Aperçu d'office : le scénario de l'approbation absente, donc le premier ; on choisit celui de la validation.
    const scenario = page.locator('wf-select[data-document-choix="scenario"] select');
    const libelle = (await scenario.locator('option').allTextContents()).find((x) => /visa du magasin|validation|validée/i.test(x));
    assert.ok(libelle, 'un scénario qui mène à la validation est proposé');
    const reponse = page.waitForResponse((r) => r.url().includes('/api/documents/apercu?'));
    await scenario.selectOption({ label: libelle });
    await reponse;
    await page.locator('[data-valeurs-document]').waitFor();
    await calme(page);
    // Les noms longs des champs numérotés laissent leur place aux valeurs.
    const largeurs = await page.locator('[data-valeurs-document]').evaluate((dl) => [dl.clientWidth, dl.querySelector('dd').clientWidth]);
    assert.ok(largeurs[1] >= largeurs[0] * 0.35, JSON.stringify(largeurs));
    assert.match(await page.locator('[data-valeurs-document]').textContent(), /complements\.\d+ à 10rangées vides/);
    // Votre nom, puis « Approuver ce rendu » : signoffs.json est écrit (brouillon ouvert d'office ? non : à la racine du projet).
    await page.locator('wf-input[data-document-par] input').fill('Analyste fictif');
    const approbation = page.waitForResponse((r) => r.url().endsWith('/api/documents/approuver'));
    await page.locator('wf-button[data-action="approuver-rendu"]').click();
    assert.equal((await approbation).status(), 200);
    await page.locator('[data-etat-approbation="approuve"]').waitFor();
    await calme(page);
    const signoffs = lireJson(join(dossier, 'signoffs.json')).documents['materiel:bon-de-sortie'];
    assert.equal(signoffs.by, 'Analyste fictif');
    assert.equal(signoffs.persona, 'awa');
    const bords = await page.locator('[data-colonne-apercu]').evaluate((c) => [c.getBoundingClientRect().right, c.querySelector('[data-action="approuver-rendu"] .wf-btn').getBoundingClientRect().right]);
    assert.ok(bords[1] <= bords[0], `« Approuver de nouveau ce rendu » tient dans sa colonne : ${bords}`);

    // Saisie : un rôle obtient le document à la demande (case cochée) ; écrite dans le brouillon ouvert d'office.
    const saisie = page.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.request().method() === 'POST');
    await page.locator('[data-cle-champ="document:materiel:bon-de-sortie:role:controleur"] input').check();
    assert.equal((await saisie).status(), 200);
    await calme(page);
    assert.ok(lireJson(join(dossierBrouillon(dossier), 'modules/materiel/roles.json')).roles.controleur.documents.includes('bon-de-sortie'));
    assert.match(await page.locator('[data-statut-saisie]').first().textContent(), /Enregistré dans le brouillon/);

    // Pas de défilement horizontal, en large comme en étroit (les colonnes s'empilent).
    assert.equal(await debordement(page), 0);
    await page.setViewportSize({ width: 390, height: 844 });
    await calme(page, 300);
    assert.equal(await debordement(page), 0);
    await page.setViewportSize({ width: 1360, height: 900 });

    // Résumé du module : dépôt d'un gabarit (le même fichier sous un autre nom), puis « Ajouter un document ».
    await page.goto(`${studio.adresse}#/modele/documents/materiel`);
    await page.locator('[data-depot-gabarit="materiel"]').waitFor();
    await calme(page);
    const fichier = join(temporaire, 'bon-copie.pdf');
    writeFileSync(fichier, readFileSync(join(EPREUVE, 'modules/materiel/templates/bon-de-sortie.pdf')));
    await page.locator('[data-depot-gabarit="materiel"] input[type="file"]').setInputFiles(fichier);
    const depot = page.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.request().method() === 'POST');
    await page.locator('wf-button[data-action="deposer-gabarit"]').click();
    assert.equal((await depot).status(), 200);
    await page.locator('[data-gabarits-module] li', { hasText: 'templates/bon-copie.pdf' }).waitFor();
    assert.ok(existsSync(join(dossierBrouillon(dossier), 'modules/materiel/templates/bon-copie.pdf')));
    await page.locator('wf-button[data-panneau="document-nouveau:materiel"]').click();
    await page.locator('[data-cle-champ="document-nouveau:materiel:nom"] input').fill('bon-copie');
    await page.locator('[data-cle-champ="document-nouveau:materiel:label"] input').fill('Copie du bon');
    await page.locator('[data-cle-champ="document-nouveau:materiel:entite"] select').selectOption({ label: 'Demande de sortie' });
    await page.locator('[data-cle-champ="document-nouveau:materiel:gabarit"] select').selectOption({ label: 'templates/bon-copie.pdf' });
    await page.locator('[data-formulaire="document-nouveau:materiel"] wf-button[data-action="formulaire-enregistrer"]').click();
    await page.waitForFunction(() => location.hash.endsWith('/documents/materiel/bon-copie'));
    await page.locator('[data-modele-document="materiel:bon-copie"]').waitFor();
    await calme(page);
    const docs = lireJson(join(dossierBrouillon(dossier), 'modules/materiel/documents.json')).documents;
    assert.equal(docs['bon-copie'].template, 'templates/bon-copie.pdf');
    // Lier un champ depuis la fiche : la liste de la source du champ « reference ».
    const lier = page.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.request().method() === 'POST');
    await page.locator('[data-sources-document] summary').click();
    await page.locator('[data-cle-champ="document:materiel:bon-copie:champ:reference"] select').selectOption({ label: 'Valeur : Référence' });
    assert.equal((await lier).status(), 200);
    await calme(page);
    assert.deepEqual(lireJson(join(dossierBrouillon(dossier), 'modules/materiel/documents.json')).documents['bon-copie'].fields.reference, { value: 'reference' });

    // Lignes répétées : la liste choisie, puis chaque colonne ; « Non lié » les retire toutes.
    const enregistrer = async (geste) => {
      const r = page.waitForResponse((x) => x.url().endsWith('/api/saisies') && x.request().method() === 'POST');
      await geste();
      assert.equal((await r).status(), 200);
      await calme(page);
      return lireJson(join(dossierBrouillon(dossier), 'modules/materiel/documents.json')).documents['bon-copie'];
    };
    const cle = 'document:materiel:bon-copie:lignes:complements';
    const copieDesLignes = page.locator('[data-lignes-repetees="complements"]');
    assert.match(await page.locator('[data-rangees="complements"]').textContent(), /non lié/);
    assert.match(await copieDesLignes.textContent(), /Le gabarit prévoit 10 rangées de 3 champs : equipement, quantite, fragile\./);
    const listeMontree = { label: 'Équipements complémentaires (10 lignes au plus)' };
    let bon = await enregistrer(() => page.locator(`[data-cle-champ="${cle}:liste"] select`).selectOption(listeMontree));
    assert.deepEqual(bon.rows, { complements: { relation: 'complements', count: 10, fields: {} } });
    bon = await enregistrer(() => page.locator(`[data-cle-champ="${cle}:colonne:quantite"] select`).selectOption({ label: 'Valeur : Quantité' }));
    assert.deepEqual(bon.rows.complements.fields, { quantite: { value: 'quantite' } });
    assert.match(await page.locator('[data-rangees="complements"]').textContent(), /lié en partie/);
    assert.match(await copieDesLignes.locator('[data-colonne-lignes="fragile"]').textContent(), /non lié/);
    assert.equal(await debordement(page), 0);
    bon = await enregistrer(() => page.locator(`[data-cle-champ="${cle}:colonne:quantite"] select`).selectOption({ label: 'Non lié' }));
    assert.deepEqual(bon.rows.complements.fields, {});
    bon = await enregistrer(() => page.locator(`[data-cle-champ="${cle}:liste"] select`).selectOption({ label: 'Non lié' }));
    assert.equal(bon.rows, undefined);

    // Le nombre de lignes au plus se règle sur la fiche de la relation.
    await page.goto(`${studio.adresse}#/modele/objets/materiel/DemandeSortie?membre=complements`);
    const nombre = page.locator('[data-cle-champ="membre:materiel:DemandeSortie:complements:maxItems"] input');
    await nombre.waitFor();
    await calme(page);
    assert.equal(await nombre.inputValue(), '10');
    await enregistrer(async () => { await nombre.fill('8'); await nombre.press('Tab'); });
    assert.equal(lireJson(join(dossierBrouillon(dossier), 'modules/materiel/domain.json')).entities.DemandeSortie.relations.complements.maxItems, 8);
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});
