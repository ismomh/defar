// Studio utilisable sans l'assistant, première moitié (pages « Application » et « Jeu d'essai », premier rôle, menu
// d'une fonctionnalité) : d'un projet vide à une application qu'une personne ouvre, par les seules saisies de la page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const CATALOGUE = join(racine, 'examples', 'catalogue');
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));

/** Copie du projet du pilote, sans son module : un manifeste et un catalogue, rien d'autre. */
function projetVide() {
  const dossier = mkdtempSync(join(tmpdir(), 'defar-application-'));
  cpSync(join(racine, 'pilote', 'projet'), dossier, { recursive: true, filter: (s) => !s.includes('.defar') });
  rmSync(join(dossier, 'modules'), { recursive: true, force: true });
  const app = lireJson(join(dossier, 'app.json'));
  app.modules = { local: [], catalog: [] };
  delete app.roles;
  delete app.menu;
  writeFileSync(join(dossier, 'app.json'), `${JSON.stringify(app, null, 2)}\n`);
  for (const f of ['requirements.json', 'trial.json']) rmSync(join(dossier, f), { force: true });
  return dossier;
}

const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const avecNavigateur = playwright && existsSync(join(WF, 'lib', 'wf.js'));
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const raison = avecNavigateur || obligatoire ? false : `wf (${WF}) ou Playwright absent`;

async function calme(page, ms = 300) {
  await page.evaluate((ms) => new Promise((ok) => {
    let t = setTimeout(fin, ms);
    const obs = new MutationObserver(() => { clearTimeout(t); t = setTimeout(fin, ms); });
    function fin() { obs.disconnect(); ok(); }
    obs.observe(document.body, { subtree: true, childList: true, attributes: true });
  }), ms);
}

/** Gestes communs aux deux parcours ; les fichiers se lisent dans le brouillon, ouvert d'office par la première saisie. */
function outils(page, studio, dossier) {
  const problemes = [];
  page.on('pageerror', (e) => problemes.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problemes.push(`${m.text()} ${m.location().url}`); });
  const fichier = (f) => { const b = join(dossier, '.defar', 'brouillon', 'projet', f); return existsSync(b) ? b : join(dossier, f); };
  const lire = (f) => lireJson(fichier(f));
  const aller = async (h) => { await page.goto(`${studio.adresse}#/modele/${h}`); await page.locator('wf-sidebar').waitFor(); await calme(page); };
  const saisie = async (geste) => {
    const attente = page.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.request().method() === 'POST');
    await geste();
    const r = await attente;
    assert.equal(r.status(), 200, await r.text());
    await calme(page);
  };
  const ouvrir = async (id) => { await page.locator(`[data-action="panneau-ouvrir"][data-panneau="${id}"]:visible`).first().click(); await page.locator(`[data-formulaire="${id}"]`).waitFor(); };
  const remplir = async (id, champs) => {
    for (const [cle, v] of Object.entries(champs)) {
      const hote = page.locator(`[data-cle-champ="${id}:${cle}"]`);
      if (v === true) await hote.locator('input').check();
      else if (typeof v === 'object') await hote.locator('select').selectOption(v);
      else await hote.locator('input, textarea').fill(v);
    }
  };
  const enregistrer = (id) => saisie(() => page.locator(`[data-formulaire="${id}"] wf-button[data-action="formulaire-enregistrer"]`).click());
  const formulaire = async (id, champs) => { await ouvrir(id); await remplir(id, champs); await enregistrer(id); };
  return { lire, aller, saisie, ouvrir, remplir, enregistrer, formulaire, problemes };
}

/** Remplit les champs obligatoires encore vides d'un formulaire d'enregistrement par une valeur de leur forme. */
async function completer(page, id) {
  for (const h of await page.locator(`[data-formulaire="${id}"] [data-requis]`).all()) {
    const type = await h.getAttribute('data-type-champ');
    if (type === 'choix') { if (await h.getAttribute('placeholder') && !(await h.locator('select').evaluate((s) => s.selectedIndex))) await h.locator('select').selectOption({ index: 1 }); continue; }
    if (await h.locator('input, textarea').inputValue()) continue;
    const motif = await h.getAttribute('data-motif');
    await h.locator('input, textarea').fill(type === 'nombre' ? '3' : motif?.includes('T') ? '2027-01-11T09:00' : motif?.includes('{4}') ? '2027-01-11' : 'Essai 1');
  }
}

test('navigateur : d\'un projet sans module à une application ouverte par une personne, sans assistant ; 1 360 et 390 px', { skip: raison, timeout: 240000 }, async (t) => {
  const dossier = projetVide();
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF });
  let nav = null;
  try {
    try { nav = await playwright.chromium.launch(); } catch (e) { if (obligatoire) throw e; t.skip(`chromium indisponible : ${e.message}`); return; }
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    page.setDefaultTimeout(6000);
    const { lire, aller, saisie, ouvrir, remplir, enregistrer, formulaire, problemes } = outils(page, studio, dossier);

    // Module : le nom technique vient du libellé.
    await aller('application');
    await formulaire('module-nouveau', { label: 'Congés & absences' });
    assert.deepEqual(lire('app.json').modules.local, ['conges-absences']);
    if (!page.url().includes('#/modele/application')) await aller('application');

    // Module du catalogue : ses personnes, puis qui se connecte.
    await ouvrir('module-catalogue');
    await enregistrer('module-catalogue');
    assert.ok(lire('modules/conges-absences/module.json').dependsOn.find((d) => d.module === 'rh-socle').uses.includes('entities.Agent'));
    await formulaire('connexion', {});
    assert.equal(lire('app.json').auth.provider, 'keycloak');

    // Capacités : une du noyau d'un clic, une du catalogue pour un module, puis désactivée après confirmation.
    await saisie(() => page.locator('wf-button[data-action="saisie-envoyer"]', { hasText: 'Documents' }).click());
    assert.equal(lire('app.json').activations.documents, true);
    await formulaire('capacite:planification', {});
    assert.ok(lire('app.json').modules.catalog.some((c) => c.name === 'planification'));
    await page.locator('wf-button[data-action="saisie-geste"]', { hasText: 'Documents' }).click();
    await page.locator('[data-confirmation="capacite:documents"]').waitFor();
    await saisie(() => page.locator('wf-button[data-action="confirmation-valider"]').click());
    assert.notEqual(lire('app.json').activations?.documents, true);

    // Menu : un groupe qui reprend le module.
    await formulaire('menu-nouveau', { groupe: 'Mes demandes' });
    assert.deepEqual(lire('app.json').menu.map((g) => g.group), ['Mes demandes']);

    // Premier rôle du module, puis premier rôle applicatif.
    await aller('droits');
    await page.locator('[data-action="panneau-ouvrir"]', { hasText: 'premier rôle' }).first().click();
    const id = await page.locator('[data-formulaire]').first().getAttribute('data-formulaire');
    for (const h of await page.locator(`[data-formulaire="${id}"] wf-input[data-nom]`).all()) {
      await h.locator('input, textarea').fill((await h.getAttribute('data-nom')) === 'label' ? 'Demandeur' : 'demandeur');
    }
    await enregistrer(id);
    assert.ok(Object.keys(lire('modules/conges-absences/roles.json').roles).includes('demandeur'));

    // Une personne : son enregistrement, puis le persona qui en part.
    await aller('essai/rh-socle/Agent');
    const nouvel = 'enregistrement-nouveau:rh-socle:Agent';
    await ouvrir(nouvel);
    await remplir(nouvel, { matricule: 'Z900', nomComplet: 'Khady Fictive', email: 'khady.fictive@exemple.org' });
    for (const h of await page.locator(`[data-formulaire="${nouvel}"] wf-select[data-requis]`).all()) {
      if (!(await h.locator('select').evaluate((s) => s.selectedIndex))) await h.locator('select').selectOption({ index: 1 });
    }
    await enregistrer(nouvel);
    const agent = () => lire('trial.json').data.find((d) => d.entity === 'rh-socle:Agent').rows[0];
    assert.equal(agent().nomComplet, 'Khady Fictive');
    await formulaire('enregistrement:essai:0', { nomComplet: 'Khady Exemple' });
    assert.equal(agent().nomComplet, 'Khady Exemple');

    await aller('essai');
    await ouvrir('persona-nouveau');
    await page.locator('[data-cle-champ="persona-nouveau:login"] select').selectOption({ label: 'Khady Exemple (Z900)' });
    await enregistrer('persona-nouveau');
    const personas = () => lire('trial.json').personas;
    assert.deepEqual(Object.entries(personas()).map(([nom, p]) => [nom, p.label, p.login]), [['khady-exemple', 'Khady Exemple', 'Z900']]);
    const horloge = page.locator('[data-cle-champ="essai:horloge"] input');
    await horloge.fill('2027-01-04T08:00');
    await saisie(() => horloge.blur()); // une date ne s'enregistre qu'à la sortie du champ
    assert.equal(lire('trial.json').clock, '2027-01-04T08:00');

    // Le dernier persona ne se supprime pas tant qu'il reste des données ; avec un second, il part après confirmation.
    const supprimer = async () => {
      await page.locator('[data-persona-essai="khady-exemple"] wf-button[data-action="saisie-geste"]').click();
      await page.locator('[data-confirmation="persona:khady-exemple"]').waitFor();
      await calme(page);
    };
    await supprimer();
    assert.equal(await page.locator('[data-confirmation] wf-button[data-action="confirmation-valider"]').count(), 0);
    await page.locator('wf-button[data-action="confirmation-annuler"]').click();
    await calme(page);
    await ouvrir('persona-nouveau');
    await page.locator('[data-cle-champ="persona-nouveau:login"] select').selectOption({ label: 'Awa Diop (A001)' });
    await remplir('persona-nouveau', { label: 'Awa Diop, demandeuse' });
    await enregistrer('persona-nouveau');
    assert.deepEqual(Object.keys(personas()), ['khady-exemple', 'awa-diop']);
    await supprimer();
    await saisie(() => page.locator('wf-button[data-action="confirmation-valider"]').click());
    assert.deepEqual(Object.keys(personas()), ['awa-diop']);

    // Rien de ce que la page a écrit ne laisse d'erreur.
    const anomalies = await page.evaluate(() => fetch('/api/anomalies', { headers: { 'x-defar-jeton': new URLSearchParams(location.search).get('jeton') } }).then((r) => r.json()));
    assert.equal(anomalies.erreurs, 0, JSON.stringify(anomalies.anomalies));

    // « Par où commencer » suit l'avancement : ce qui est fait, ce qui reste.
    await page.goto(`${studio.adresse}#/`);
    await page.locator('[data-arrivee]').waitFor();
    const depart = await page.locator('[data-depart][data-fait]').evaluateAll((l) => Object.fromEntries(l.map((e) => [e.dataset.depart, e.dataset.fait === 'true'])));
    assert.deepEqual([depart.module, depart.connexion, depart.personnes], [true, true, true], JSON.stringify(depart));
    assert.ok(Object.values(depart).includes(false), 'il reste une étape');
    assert.equal(await page.locator('[data-carte-bon]').count(), 0, 'le bon attend une application utilisable');

    // Téléphone : aucune des pages ne déborde.
    await page.setViewportSize({ width: 390, height: 844 });
    for (const h of ['application', 'essai', 'essai/rh-socle/Agent']) {
      await aller(h);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 0, `${h} déborde`);
    }
    // Le refus joué à blanc du dernier persona se lit en 400 dans la console : attendu.
    assert.deepEqual(problemes.filter((p) => !/ 400 .*\/api\/saisies$/.test(p)), []);
  } finally {
    await nav?.close();
    await studio.fermer();
    rmSync(dossier, { recursive: true, force: true });
  }
});

test('navigateur : menu d\'une fonctionnalité, groupes du menu, enregistrements avec relation et lignes (suivi-achats)', { skip: raison, timeout: 120000 }, async (t) => {
  const dossier = mkdtempSync(join(tmpdir(), 'defar-application-'));
  cpSync(join(racine, 'examples', 'suivi-achats'), dossier, { recursive: true, filter: (s) => !s.includes('.defar') });
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF });
  let nav = null;
  try {
    try { nav = await playwright.chromium.launch(); } catch (e) { if (obligatoire) throw e; t.skip(`chromium indisponible : ${e.message}`); return; }
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    page.setDefaultTimeout(6000);
    const { lire, aller, saisie, ouvrir, remplir, enregistrer, formulaire, problemes } = outils(page, studio, dossier);
    const entree = (id) => page.locator(`[data-entree-menu="${id}"]`);

    // Fonctionnalité : une entrée de plus, rangée dans un groupe par la même saisie ; renommée ; supprimée.
    await aller('regles/achats/receptionner');
    const id = 'entree-menu-nouvelle:receptionner';
    await formulaire(id, { label: 'Livraisons reçues', groupe: { label: 'Pilotage' } });
    assert.ok(lire('app.json').menu.find((g) => g.group === 'Pilotage').items.includes('achats:livraisons-recues'));
    await entree('livraisons-recues').waitFor();
    const libelle = page.locator('[data-cle-champ="entree-menu:achats:livraisons-recues:label"] input');
    await libelle.fill('Livraisons');
    await saisie(() => libelle.press('Tab'));
    assert.equal(lire('modules/achats/features/receptionner/feature.json').menu[1].label, 'Livraisons');
    await entree('livraisons-recues').locator('wf-button[data-action="saisie-geste"]').click();
    await saisie(() => page.locator('wf-button[data-action="confirmation-valider"]').click());
    assert.ok(!lire('app.json').menu.find((g) => g.group === 'Pilotage').items.includes('achats:livraisons-recues'));

    // Application : une entrée monte dans son groupe.
    await aller('application');
    const groupe = page.locator('[data-groupe-menu="Achats"]');
    await saisie(() => groupe.locator('wf-button', { hasText: 'Monter' }).first().click());
    assert.deepEqual(lire('app.json').menu[0].items.slice(0, 2), ['achats:demandes-a-approuver', 'achats:mes-demandes']);

    // Demande d'achat : relation par choix, puis une ligne ajoutée à la composition.
    await aller('essai/achats/DemandeAchat');
    const total = () => lire('modules/achats/data/demandes.json').rows.length;
    const avant = total();
    const nouvel = 'enregistrement-nouveau:achats:DemandeAchat';
    await ouvrir(nouvel);
    await completer(page, nouvel);
    await enregistrer(nouvel);
    assert.equal(total(), avant + 1);
    const jeu = page.locator('[data-table-enregistrements] wf-button[data-action="panneau-ouvrir"]').last();
    await jeu.click();
    const ajout = page.locator('[data-enregistrement] [data-action="panneau-ouvrir"][data-panneau^="ligne:"]').first();
    const idLigne = await ajout.getAttribute('data-panneau');
    await ajout.click();
    await completer(page, idLigne);
    await enregistrer(idLigne);
    assert.equal(lire('modules/achats/data/demandes.json').rows.at(-1).lignes.length, 1);
    assert.deepEqual(problemes, []);
  } finally {
    await nav?.close();
    await studio.fermer();
    rmSync(dossier, { recursive: true, force: true });
  }
});

test('navigateur : d\'un projet vide à un premier écran et un scénario vert, sans assistant ni JSON', { skip: raison, timeout: 240000 }, async (t) => {
  const dossier = projetVide();
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF });
  let nav = null;
  try {
    try { nav = await playwright.chromium.launch(); } catch (e) { if (obligatoire) throw e; t.skip(`chromium indisponible : ${e.message}`); return; }
    const page = await nav.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(8000);
    const { lire, aller, saisie, ouvrir, remplir, enregistrer, formulaire, problemes } = outils(page, studio, dossier);
    const cocher = (cle) => saisie(() => page.locator(`[data-cle-champ="${cle}"] input`).check());

    // Le module, son objet, sa fonctionnalité.
    await aller('application');
    await formulaire('module-nouveau', { label: 'Prêts' });
    await aller('objets/prets');
    await formulaire('creer-entite:prets', { singulier: 'Prêt', pluriel: 'Prêts', champLabel: 'Matériel' });
    await aller('regles/prets');
    await formulaire('fonctionnalite-nouvelle', { nom: 'suivre-prets', label: 'Suivre les prêts' });

    // Le rôle, sa fonctionnalité, son accès à l'objet, puis le rôle applicatif qui le réunit.
    await aller('droits');
    await formulaire('role-nouveau:prets', { nom: 'gestionnaire', label: 'Gestionnaire' });
    await aller('droits/prets/gestionnaire');
    await cocher('role:prets:gestionnaire:fct:suivre-prets');
    await page.locator('[data-modele-role] .studio-actions-fiche [data-menu-actions] summary').click();
    await formulaire('acces-nouveau', { entite: { label: 'Prêt' }, acces: { label: 'Consultation et modification' } });
    await aller('droits');
    await formulaire('role-applicatif-nouveau', { nom: 'gestionnaire', label: 'Gestionnaire des prêts', premier: { index: 1 } });

    // Qui se connecte : une personne de l'annuaire d'essai, et ses droits.
    await aller('application');
    await formulaire('module-catalogue', {});
    await formulaire('connexion', {});
    await aller('essai/rh-socle/Agent');
    const nouvel = 'enregistrement-nouveau:rh-socle:Agent';
    await ouvrir(nouvel);
    await remplir(nouvel, { matricule: 'Z900', nomComplet: 'Khady Fictive', email: 'khady.fictive@exemple.org' });
    await completer(page, nouvel);
    await enregistrer(nouvel);
    await aller('essai');
    await ouvrir('persona-nouveau');
    await page.locator('[data-cle-champ="persona-nouveau:login"] select').selectOption({ label: 'Khady Fictive (Z900)' });
    await page.locator('[data-formulaire="persona-nouveau"]').getByLabel('Gestionnaire des prêts').check();
    await enregistrer('persona-nouveau');

    // L'écran, tel qu'il est proposé ; il entre au menu avec sa fonctionnalité.
    await aller('ecrans?nouveau=prets/suivre-prets');
    await page.locator('[data-creation-ecran-rendu]').waitFor();
    await calme(page);
    await saisie(() => page.locator('wf-button[data-action="creation-creer"]').click());

    // Le scénario : une personne crée un prêt ; il se joue au vert.
    await aller('scenarios?nouveau=prets/suivre-prets');
    await remplir('scenario-nouveau', { titre: 'Enregistrer un prêt', v_Pret_materiel: 'Vidéoprojecteur' });
    await enregistrer('scenario-nouveau');
    await page.waitForFunction(() => location.hash.endsWith('/enregistrer-un-pret'));
    await page.locator('.studio-scenario [data-action="scenario-jouer"]').click();
    await page.locator('.studio-scenario [data-action="scenario-jouer"]', { hasText: 'Rejouer' }).waitFor();
    assert.match(await page.locator('.studio-scenario-tete .studio-scenario-etat').textContent(), /^Vert/);

    // Ce que la page a écrit : l'écran au menu, un rôle qui l'ouvre, un scénario ; et aucune erreur.
    assert.deepEqual(lire('app.json').menu, [{ group: 'Prêts', items: ['prets:prets'] }]);
    assert.deepEqual(lire('modules/prets/roles.json').roles.gestionnaire, { label: 'Gestionnaire', features: ['suivre-prets'], entities: { Pret: 'write' } });
    assert.deepEqual(lire('modules/prets/module.json').exports.roles, ['gestionnaire'], 'réunir un rôle l\'exporte dans la même saisie');
    assert.deepEqual(lire('modules/prets/features/suivre-prets/scenarios.json').scenarios.map((x) => x.steps), [[{ as: 'khady-fictive', create: 'Pret', name: 'pret', with: { materiel: 'Vidéoprojecteur' } }]]);
    const anomalies = await page.evaluate(() => fetch('/api/anomalies', { headers: { 'x-defar-jeton': new URLSearchParams(location.search).get('jeton') } }).then((r) => r.json()));
    assert.equal(anomalies.erreurs, 0, JSON.stringify(anomalies.anomalies));
    assert.deepEqual(problemes, []);
  } finally {
    await nav?.close();
    await studio.fermer();
    rmSync(dossier, { recursive: true, force: true });
  }
});
