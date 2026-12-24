// Surfaces de saisie des cycles de vie, circuits, droits et paramètres (étape 7 de docs/conception-edition-directe.md,
// section 6) : choix portés par les fiches (définition, membres, rôles, règles, organisation, rôles réunissables),
// saisies gardées par la fiche de leur sorte ; dans Chromium, une saisie de chaque sorte sur guichet-epreuve,
// créations comprises (état, transition, circuit, étape, cycle de vie, rôle, accès, rôle applicatif, paramètre),
// confirmations, portée et condition de rattachement sur epreuve-cloisonnement, sans défilement horizontal à 1 360 et
// 390 px.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { dossierBrouillon } from '../src/assistant/brouillon.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-surfaces-droits-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
let n = 0;
const copie = (exemple) => {
  n += 1;
  const d = join(temporaire, `${exemple}-${n}`);
  cpSync(join(racine, 'examples', exemple), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));
/** Un fichier du projet tel que le brouillon le tient (le projet tant que le brouillon n'est pas ouvert). */
const lire = (dossier, f) => lireJson(existsSync(join(dossierBrouillon(dossier), f)) ? join(dossierBrouillon(dossier), f) : join(dossier, f));

async function avecStudio(dossier, fn, options = {}) {
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule', ...options });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(`${studio.base}${chemin}`, { method: methode, headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: corps === undefined ? undefined : JSON.stringify(corps) });
    const texte = await r.text();
    let json = null;
    try { json = JSON.parse(texte); } catch { /* page */ }
    return { status: r.status, corps: json };
  };
  const fiche = async (e) => {
    const q = new URLSearchParams(Object.entries(e).filter(([, v]) => v !== undefined));
    const f = await appeler('GET', `/api/modele/element?${q}`);
    assert.equal(f.status, 200, JSON.stringify(f.corps));
    return f.corps;
  };
  // Une saisie gardée par la fiche de `element` (son empreinte relue d'abord).
  const saisir = async (element, operation) => appeler('POST', '/api/saisies', { element, empreinteElement: (await fiche(element)).empreinteElement, operation });
  try { return await fn({ studio, appeler, fiche, saisir }); } finally { await studio.fermer(); }
}

const CYCLE_GS = { sorte: 'cycle', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'workflow' };

test('fiches : choix des surfaces d\'un cycle, d\'une fonctionnalité, d\'un rôle, de la matrice, d\'un rôle applicatif et d\'un paramètre', async () => {
  await avecStudio(copie('gestion-salles'), async ({ fiche }) => {
    const w = await fiche(CYCLE_GS);
    assert.equal(w.definition.type, 'workflow');
    assert.ok(w.membres.some((m) => m.nom === 'statut'), 'les champs de l\'objet (champs exigés)');
    assert.ok(w.rolesModule.length >= 2);
    assert.deepEqual(new Set(w.reglesModule.map((r) => r.usage)), new Set(['condition', 'approver']), 'règles de condition et d\'approbateur seulement');
    const avec = await fiche({ sorte: 'fonctionnalite', module: 'reservations', nom: 'reserver-salle' });
    assert.deepEqual(avec.cycle, { nom: 'workflow', label: w.label });
    const sans = await fiche({ sorte: 'fonctionnalite', module: 'reservations', nom: 'gerer-salles' });
    assert.equal(sans.cycle, undefined);
    assert.ok(sans.attributsEtat.some((a) => a.entite === 'Reservation' && a.attribut === 'statut' && a.etats.includes('BROUILLON')), JSON.stringify(sans.attributsEtat));
  });
  await avecStudio(copie('epreuve-cloisonnement'), async ({ fiche }) => {
    const r = await fiche({ sorte: 'role', module: 'acces', nom: 'demandeur-nord' });
    assert.equal(r.definition.for.structure, 'SITE-NORD');
    assert.equal(r.organisation.active, true);
    assert.ok(r.organisation.niveaux.length >= 2 && r.organisation.structures.some((s) => s.cle === 'SITE-NORD'));
    assert.ok(r.fonctionnalitesModule.length >= 4 && r.entitesModule.every((e) => Array.isArray(e.membres)));
    const d = await fiche({ sorte: 'droits', module: 'acces' });
    // La matrice ne porte que ce que ses cases montrent (cible de 22 Ko) : l'accès à un objet se lit sur la fiche du rôle.
    assert.equal(d.saisissable, true);
    assert.equal(d.definition, undefined);
    assert.equal(d.entitesModule, undefined);
    // « Lit les modifications » : seulement pour un objet suivi ; les suppressions, à qui voit tout l'objet.
    const lit = (e, r) => d.entites.find((x) => x.entite === e).lignes.find((l) => l.role === r).apres.modifications;
    assert.equal(lit('Equipement', 'controleur-materiel'), 'Oui, avec les suppressions et les exports');
    assert.equal(lit('Equipement', 'gestionnaire-materiel'), 'Oui, pour ce qu\'il voit');
    assert.equal(d.entites.find((x) => x.entite === 'DemandeAcces').suivie, undefined);
    assert.ok(d.fonctionnalites.lignes.some((l) => l.reglages?.includes('delaiPrevenance')), 'paramètres de chaque rôle sur sa ligne');
    assert.ok(d.fonctionnalites.lignes.some((l) => l.scope !== undefined), 'portée écrite sur sa ligne');
    assert.ok(d.parametresModule.some((p) => p.nom === 'delaiPrevenance'));
    assert.equal(d.organisation.active, true);
    const p = await fiche({ sorte: 'parametre', module: 'acces', nom: 'delaiPrevenance' });
    assert.equal(p.definition.type, 'integer');
    assert.ok(p.rolesModule.length >= 5);
    const app = await fiche({ sorte: 'droitsApplication' });
    assert.ok(app.rolesDisponibles.every((x) => x.cle === `${x.module}:${x.nom}`));
    const [nom] = Object.keys(lireJson(join(racine, 'examples/epreuve-cloisonnement/app.json')).roles);
    const ra = await fiche({ sorte: 'roleApplicatif', nom });
    assert.ok(Array.isArray(ra.definition.includes) && ra.rolesDisponibles.length >= app.rolesDisponibles.length);
  });
});

test('saisies gardées par la fiche de leur sorte : cycle, matrice, rôle, rôle applicatif, paramètre ; une opération sur un autre rôle est refusée', async () => {
  await avecStudio(copie('epreuve-cloisonnement'), async ({ saisir }) => {
    const cycle = { sorte: 'cycle', module: 'acces', fonctionnalite: 'demander-acces', nom: 'workflow' };
    const ok = async (element, operation) => {
      const r = await saisir(element, operation);
      assert.equal(r.status, 200, `${operation.op} : ${JSON.stringify(r.corps)}`);
      return r.corps;
    };
    await ok(cycle, { op: 'modifierTransition', module: 'acces', fonctionnalite: 'demander-acces', transition: 'valider', changements: { roles: ['superviseur'] } });
    await ok(cycle, { op: 'ajouterEtat', module: 'acces', fonctionnalite: 'demander-acces', code: 'EN_ATTENTE', label: 'En attente' });
    const etape = await ok(cycle, { op: 'ajouterEtapeApprobation', module: 'acces', fonctionnalite: 'demander-acces', circuit: 'validation', etape: { label: 'Superviseur', approver: { role: 'superviseur' } } });
    assert.equal(etape.fiche.definition.approvals.validation.steps.length, 2, 'la fiche du cycle rendue porte la définition à jour');
    await ok({ sorte: 'droits', module: 'acces' }, { op: 'accorderFonctionnalite', module: 'acces', role: 'superviseur', fonctionnalite: 'demander-materiel' });
    const role = { sorte: 'role', module: 'acces', nom: 'demandeur-nord' };
    await ok(role, { op: 'conditionnerRole', module: 'acces', role: 'demandeur-nord', structure: 'SITE-NORD', includeDescendants: false });
    const autre = await saisir(role, { op: 'accorderFonctionnalite', module: 'acces', role: 'superviseur', fonctionnalite: 'gerer-equipements' });
    assert.deepEqual([autre.status, autre.corps.code], [400, 'operation-hors-element']);
    await ok({ sorte: 'parametre', module: 'acces', nom: 'delaiPrevenance' }, { op: 'accorderParametre', module: 'acces', role: 'superviseur', parametre: 'delaiPrevenance' });
    await ok({ sorte: 'droitsApplication' }, { op: 'ajouterRoleApplication', role: 'auditeur', label: 'Auditeur', inclut: ['acces:superviseur'] });
    await ok({ sorte: 'roleApplicatif', nom: 'auditeur' }, { op: 'modifierRoleApplication', role: 'auditeur', changements: { description: 'Lit tout.' } });
    await ok({ sorte: 'fonctionnalite', module: 'acces', nom: 'suivre-escalades' }, { op: 'modifierFonctionnalite', module: 'acces', fonctionnalite: 'suivre-escalades', changements: { description: 'Suivi.' } });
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

/** Attend que la page soit calme (aucune mutation depuis `ms`). */
async function calme(page, ms = 500) {
  await page.evaluate((ms) => new Promise((ok) => {
    let t = setTimeout(fin, ms);
    const obs = new MutationObserver(() => { clearTimeout(t); t = setTimeout(fin, ms); });
    function fin() { obs.disconnect(); ok(); }
    obs.observe(document.body, { subtree: true, childList: true, attributes: true });
  }), ms);
}
const debordement = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const nouvellePage = async (nav) => {
  const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
  const problemes = [];
  page.on('pageerror', (e) => problemes.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
  return { page, problemes };
};
const statut = async (page) => page.locator('[data-statut-saisie]').first().textContent();
/** Fait un geste qui envoie une saisie, attend sa réponse puis la page calme ; rend le statut HTTP de la saisie. */
async function saisie(page, geste) {
  const reponse = page.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.request().method() === 'POST');
  await geste();
  const r = await reponse;
  await calme(page);
  return r.status();
}
const sansSouris = async (page) => { await page.locator('[data-titre-fiche], h1').first().click(); await calme(page); };

test('navigateur : cycle de vie sur guichet-epreuve (transition, état, circuit, étapes), créé depuis sa fonctionnalité sur gestion-salles ; 1 360 et 390 px', { skip: raison }, async (t) => {
  const dossier = copie('guichet-epreuve');
  await avecStudio(dossier, async ({ studio }) => {
    const nav = await navigateur(t);
    if (!nav) return;
    try {
      const { page, problemes } = await nouvellePage(nav);
      const W = () => lire(dossier, 'modules/acces/features/badge-visiteur/workflow.json');
      const domaine = () => lire(dossier, 'modules/acces/domain.json');
      const k = 'transition:acces:badge-visiteur:valider';
      await page.goto(`${studio.adresse}#/modele/cycles/acces/badge-visiteur/workflow/valider`);
      await page.locator('[data-surface-transition="valider"]').waitFor();
      await calme(page);
      // La table des transitions mène à chacune (sa surface).
      assert.ok(await page.locator('[data-transitions] a[href$="/badge-visiteur/workflow/soumettre"]').count() >= 1);

      // Rôles de la transition : une case, la liste entière envoyée ; puis une seconde case sur la fiche rendue.
      const avant = [].concat(W().transitions.find((x) => x.id === 'valider').roles ?? []);
      const ajout = (await page.locator('[data-transition-roles] wf-checkbox:not([checked])').first().getAttribute('data-cle-champ')).split(':').at(-1);
      assert.equal(await saisie(page, () => page.locator(`[data-cle-champ="${k}:roles:${ajout}"] input`).check()), 200);
      assert.deepEqual(W().transitions.find((x) => x.id === 'valider').roles, [...avant, ajout]);
      assert.match(await statut(page), /Enregistré dans le brouillon/);

      // Champ exigé, puis condition par une règle nommée (ou aucune) : un choix dans une liste.
      const membre = (await page.locator('[data-transition-requires] wf-checkbox').first().getAttribute('data-cle-champ')).split(':').at(-1);
      assert.equal(await saisie(page, () => page.locator(`[data-cle-champ="${k}:requires:${membre}"] input`).check()), 200);
      assert.ok(W().transitions.find((x) => x.id === 'valider').requires.includes(membre));
      // Action sur plusieurs dossiers : l'aide prévient dès qu'une décision d'approbation est permise en nombre ; décochée, la propriété disparaît.
      const groupee = page.locator(`[data-cle-champ="${k}:bulk"]`);
      assert.doesNotMatch(await groupee.innerText(), /sans ouvrir chaque dossier/);
      assert.equal(await saisie(page, () => groupee.locator('input').check()), 200);
      assert.equal(W().transitions.find((x) => x.id === 'valider').bulk, true);
      await groupee.getByText('sans ouvrir chaque dossier').waitFor();
      assert.equal(await saisie(page, () => groupee.locator('input').uncheck()), 200);
      assert.equal('bulk' in W().transitions.find((x) => x.id === 'valider'), false);
      const conditions = await page.locator(`[data-cle-champ="${k}:when"] option`).allTextContents();
      assert.equal(conditions[0], 'Toujours possible');
      assert.ok(conditions.slice(1).every((x) => /^Règle : |^Condition écrite par l'assistant/.test(x)), conditions.join(' | '));

      // Libellé d'un état, à la sortie du champ ; la liste de valeurs de l'attribut d'état change.
      const code = W().initial;
      const etat = page.locator(`[data-cle-champ="cycle:acces:badge-visiteur:etat:${code}:label"] input`);
      await etat.fill('Brouillon en cours');
      assert.equal(await saisie(page, () => etat.press('Tab')), 200);
      const liste = Object.values(domaine().enums).find((e) => Array.isArray(e.values) && e.values.some((v) => v.code === code && v.label === 'Brouillon en cours'));
      assert.ok(liste, 'le libellé de l\'état est écrit dans la liste de valeurs');

      // Ajouter un état (code tiré du libellé), puis une transition vers lui : la transition créée s'ouvre.
      await sansSouris(page);
      const menu = page.locator('[data-modele-cycle] .studio-actions-fiche [data-menu-actions] summary');
      assert.match(await menu.getAttribute('aria-label'), /^Actions sur « .+ »$/);
      await menu.click();
      await page.locator('button[data-panneau="etat-nouveau"]').click();
      await page.locator('[data-cle-champ="etat-nouveau:label"] input').fill('En attente de pièces');
      assert.equal(await saisie(page, () => page.locator('[data-formulaire="etat-nouveau"] wf-button[data-action="formulaire-enregistrer"]').click()), 200);
      assert.ok(liste && Object.values(domaine().enums).some((e) => e.values?.some((v) => v.code === 'EN_ATTENTE_DE_PIECES')));
      await menu.click();
      await page.locator('button[data-panneau="transition-nouvelle"]').click();
      await page.locator('[data-cle-champ="transition-nouvelle:id"] input').fill('Mettre en attente');
      await page.locator('[data-cle-champ="transition-nouvelle:label"] input').fill('Mettre en attente');
      const enregistrer = page.locator('[data-formulaire="transition-nouvelle"] wf-button[data-action="formulaire-enregistrer"]');
      await enregistrer.click();
      await page.locator('[data-cle-champ="transition-nouvelle:id"][error]').waitFor();
      await page.locator('[data-cle-champ="transition-nouvelle:id"] input').fill('mettre-en-attente');
      await page.locator('[data-cle-champ="transition-nouvelle:de"] select').selectOption({ index: 2 });
      await page.locator('[data-cle-champ="transition-nouvelle:vers"] select').selectOption({ label: 'En attente de pièces' });
      await enregistrer.click();
      await page.waitForFunction(() => location.hash.endsWith('/badge-visiteur/workflow/mettre-en-attente'));
      await page.locator('[data-surface-transition="mettre-en-attente"]').waitFor();
      await calme(page);
      assert.deepEqual(W().transitions.at(-1), { id: 'mettre-en-attente', label: 'Mettre en attente', from: W().transitions.at(-1).from, to: 'EN_ATTENTE_DE_PIECES' });
      // « De » : décocher le seul état de départ est refusé sur place, rien n'est envoyé.
      const depart = [].concat(W().transitions.at(-1).from)[0];
      await page.locator(`[data-cle-champ="transition:acces:badge-visiteur:mettre-en-attente:from:${depart}"] input`).click();
      await page.locator('[data-statut-saisie].est-erreur').waitFor();
      assert.match(await statut(page), /au moins un état/);

      // Circuit d'approbation créé par sa première étape, et demandé par la nouvelle transition.
      await sansSouris(page);
      await menu.click();
      await page.locator('button[data-panneau="circuit-nouveau"]').click();
      await page.locator('[data-cle-champ="circuit-nouveau:id"] input').fill('controle');
      await page.locator('[data-cle-champ="circuit-nouveau:label"] input').fill('Contrôle des pièces');
      await page.locator('[data-cle-champ="circuit-nouveau:etape"] input').fill('Contrôleur');
      await page.locator('[data-cle-champ="circuit-nouveau:approbateur"] select').selectOption({ index: 1 });
      await page.locator('[data-cle-champ="circuit-nouveau:transition"] select').selectOption({ label: 'Mettre en attente' });
      await page.locator('[data-formulaire="circuit-nouveau"] wf-button[data-action="formulaire-enregistrer"]').click();
      await page.locator('[data-circuit="controle"]').waitFor();
      await calme(page);
      assert.equal(W().approvals.controle.steps[0].label, 'Contrôleur');
      assert.equal(W().transitions.at(-1).approval, 'controle');
      // Cité par une transition : pas de « Supprimer le circuit » dans son menu.
      assert.equal(await page.locator('[data-circuit="controle"] button[data-action="saisie-geste"]').count(), 0);

      // Étapes : en ajouter une, la monter, lui donner un délai, la retirer (confirmée).
      await page.locator('[data-circuit="controle"] [data-menu-actions] summary').click();
      await page.locator('button[data-panneau="etape-nouvelle:controle"]').click();
      await page.locator('[data-cle-champ="circuit:acces:badge-visiteur:controle:nouvelle:label"] input').fill('Chef de service');
      await page.locator('[data-cle-champ="circuit:acces:badge-visiteur:controle:nouvelle:approver"] select').selectOption({ index: 2 });
      await page.locator('[data-formulaire="etape-nouvelle:controle"] wf-button[data-action="formulaire-enregistrer"]').click();
      await page.waitForFunction(() => document.querySelectorAll('[data-circuit="controle"] [data-etape-circuit]').length === 2);
      await calme(page);
      const monter = page.locator('[data-circuit="controle"] [data-etape-circuit="1"] wf-button[data-action="saisie-envoyer"]');
      assert.match(await monter.textContent(), /Monter l'étape « Chef de service »/);
      assert.equal(await saisie(page, () => monter.click()), 200);
      assert.deepEqual(W().approvals.controle.steps.map((e) => e.label), ['Chef de service', 'Contrôleur']);
      const delai = page.locator('[data-cle-champ="etape:acces:badge-visiteur:controle:0:timeout"] input');
      await delai.fill('3');
      assert.equal(await saisie(page, () => delai.press('Tab')), 200);
      assert.equal(W().approvals.controle.steps[0].timeout, 'P3D');
      await page.locator('[data-circuit="controle"] [data-etape-circuit="0"] wf-button[data-action="saisie-geste"]').click();
      await page.locator('[data-confirmation]').waitFor();
      assert.equal(await page.locator('[data-confirmation]').getAttribute('role'), 'alertdialog');
      await page.locator('wf-button[data-action="confirmation-valider"]').click();
      await page.waitForFunction(() => document.querySelectorAll('[data-circuit="controle"] [data-etape-circuit]').length === 1);
      await calme(page);
      assert.deepEqual(W().approvals.controle.steps.map((e) => e.label), ['Contrôleur']);
      // Personnes écartées des approbateurs : seules les relations vers une personne sont proposées.
      const ecartes = page.locator('[data-circuit="controle"] [data-circuit-ecartes] wf-checkbox');
      const cles = (await ecartes.evaluateAll((l) => l.map((x) => x.getAttribute('data-cle-champ').split(':').at(-1))));
      const relations = domaine().entities[W().entity].relations;
      assert.deepEqual(cles, Object.keys(relations).filter((r) => relations[r].target === 'rh-socle:Agent' && ['manyToOne', 'oneToOne'].includes(relations[r].kind)));
      assert.equal(await saisie(page, () => ecartes.first().locator('input').check()), 200);
      assert.deepEqual(W().approvals.controle.excludeApprovers, [cles[0]]);
      assert.equal(await saisie(page, () => ecartes.first().locator('input').uncheck()), 200);
      assert.equal(W().approvals.controle.excludeApprovers, undefined);
      // Réglage du circuit : en même temps.
      assert.equal(await saisie(page, () => page.locator('[data-cle-champ="circuit:acces:badge-visiteur:controle:mode"] select').selectOption({ label: 'En même temps' })), 200);
      assert.equal(W().approvals.controle.mode, 'parallel');

      // Supprimer la transition (confirmée) : la fiche du cycle s'ouvre, sans relire la transition disparue.
      await page.locator('[data-surface-transition] [data-menu-actions] summary').click();
      await page.locator('[data-surface-transition] button[data-action="saisie-geste"]').click();
      await page.locator('[data-confirmation]').waitFor();
      await page.locator('wf-button[data-action="confirmation-valider"]').click();
      await page.waitForFunction(() => location.hash.endsWith('/badge-visiteur/workflow'));
      await calme(page);
      assert.equal(W().transitions.some((x) => x.id === 'mettre-en-attente'), false);

      assert.equal(await debordement(page), 0);
      await page.setViewportSize({ width: 390, height: 844 });
      await calme(page, 300);
      assert.equal(await debordement(page), 0);
      assert.deepEqual(problemes, []);
    } finally { await nav.close(); }
  }, { wf: WF });

  // Créer un cycle de vie depuis une fonctionnalité qui n'en a pas, sur un attribut de type liste.
  const gs = copie('gestion-salles');
  await avecStudio(gs, async ({ studio }) => {
    const nav = await navigateur(t);
    if (!nav) return;
    try {
      const { page, problemes } = await nouvellePage(nav);
      await page.goto(`${studio.adresse}#/modele/regles/reservations/gerer-salles`);
      await page.locator('wf-button[data-panneau="cycle-nouveau:gerer-salles"]').waitFor();
      await calme(page);
      await page.locator('wf-button[data-panneau="cycle-nouveau:gerer-salles"]').click();
      await page.locator('[data-cle-champ="cycle-nouveau:gerer-salles:etat"] select').selectOption({ index: 1 });
      await page.locator('[data-cle-champ="cycle-nouveau:gerer-salles:label"] input').fill('Cycle de vie d\'une salle');
      await page.locator('[data-formulaire="cycle-nouveau:gerer-salles"] wf-button[data-action="formulaire-enregistrer"]').click();
      await page.waitForFunction(() => location.hash.endsWith('/cycles/reservations/gerer-salles/workflow'));
      await page.locator('[data-modele-cycle]').waitFor();
      await calme(page);
      const w = lireJson(join(dossierBrouillon(gs), 'modules/reservations/features/gerer-salles/workflow.json'));
      assert.equal(w.label, 'Cycle de vie d\'une salle');
      assert.deepEqual(w.transitions, []);
      assert.deepEqual(problemes, []);
    } finally { await nav.close(); }
  }, { wf: WF });
});

test('navigateur : droits sur guichet-epreuve (matrice, rôle, accès à un objet, rôle applicatif) et paramètre créé ; 1 360 et 390 px', { skip: raison }, async (t) => {
  const dossier = copie('guichet-epreuve');
  await avecStudio(dossier, async ({ studio }) => {
    const nav = await navigateur(t);
    if (!nav) return;
    try {
      const { page, problemes } = await nouvellePage(nav);
      const roles = () => lire(dossier, 'modules/acces/roles.json').roles;
      const app = () => lire(dossier, 'app.json');
      await page.goto(`${studio.adresse}#/modele/droits/acces`);
      await page.locator('[data-matrice-modele]').waitFor();
      await calme(page);

      // Une case de la matrice : accorder, puis retirer ; la case est nommée « rôle : fonctionnalité ».
      const k = 'matrice:acces:demandeur-nord:badge-visiteur';
      assert.match(await page.locator(`[data-cle-champ="${k}"] .wf-sr`).textContent(), /^Demandeur du Site Nord : /);
      assert.equal(await saisie(page, () => page.locator(`[data-cle-champ="${k}"] input`).check()), 200);
      assert.ok(roles()['demandeur-nord'].features.includes('badge-visiteur'));
      assert.equal(await saisie(page, () => page.locator(`[data-cle-champ="${k}"] input`).uncheck()), 200);
      assert.equal(roles()['demandeur-nord'].features.includes('badge-visiteur'), false);

      // Accès d'un rôle à un objet, depuis sa ligne dans la table de l'objet : accès, opération, exception par champ.
      await page.locator('[data-modele-droits-entite] wf-button[data-panneau^="acces:lecteur:"]').first().click();
      const surface = page.locator('[data-surface-acces]');
      await surface.waitFor();
      const [, entite] = (await surface.getAttribute('data-surface-acces')).split(':');
      assert.equal(await saisie(page, () => surface.locator('[data-cle-champ$=":access"] select').selectOption({ label: 'Consultation et modification' })), 200);
      assert.equal(await saisie(page, () => page.locator('[data-surface-acces] [data-cle-champ$=":delete"] input').uncheck()), 200);
      assert.deepEqual(roles().lecteur.entities[entite], { access: 'write', delete: false });
      await page.locator('[data-surface-acces] [data-exceptions-acces] > summary').click();
      assert.equal(await saisie(page, () => page.locator('[data-surface-acces] [data-cle-champ*=":attr:"] select').first().selectOption({ label: 'Masqué' })), 200);
      assert.equal(Object.values(roles().lecteur.entities[entite].attributes)[0], 'none');

      // Ajouter un rôle depuis la matrice : sa fiche s'ouvre ; fonctionnalité, libellé, accès, renommer, supprimer.
      await page.locator('[data-modele-droits] [data-menu-actions] summary').click();
      await page.locator('button[data-panneau="role-nouveau:acces"]').click();
      await page.locator('[data-cle-champ="role-nouveau:acces:nom"] input').fill('auditeur');
      await page.locator('[data-cle-champ="role-nouveau:acces:label"] input').fill('Auditeur');
      await page.locator('[data-formulaire="role-nouveau:acces"] wf-button[data-action="formulaire-enregistrer"]').click();
      await page.waitForFunction(() => location.hash.endsWith('/droits/acces/auditeur'));
      await page.locator('[data-proprietes-role]').waitFor();
      await calme(page);
      assert.deepEqual(roles().auditeur, { label: 'Auditeur', features: [] });
      assert.equal(await saisie(page, () => page.locator('[data-cle-champ="role:acces:auditeur:fct:badge-visiteur"] input').check()), 200);
      assert.deepEqual(roles().auditeur.features, ['badge-visiteur']);
      const libelle = page.locator('[data-cle-champ="role:acces:auditeur:label"] input');
      await libelle.fill('Auditeur interne');
      assert.equal(await saisie(page, () => libelle.press('Tab')), 200);
      assert.equal(roles().auditeur.label, 'Auditeur interne');
      // Sans la capacité organization, portée et condition ne se saisissent pas : la fiche le dit.
      assert.match(await page.locator('[data-rattachement-role]').textContent(), /pas activé/);
      await sansSouris(page);
      const menu = page.locator('[data-modele-role] .studio-actions-fiche [data-menu-actions] summary');
      await menu.click();
      await page.locator('button[data-panneau="acces-nouveau"]').click();
      await page.locator('[data-cle-champ="acces-nouveau:entite"] select').selectOption({ index: 1 });
      assert.equal(await saisie(page, () => page.locator('[data-formulaire="acces-nouveau"] wf-button[data-action="formulaire-enregistrer"]').click()), 200);
      assert.deepEqual(Object.values(roles().auditeur.entities), ['read']);
      await menu.click();
      await page.locator('button[data-panneau="renommer-role:auditeur"]').click();
      await page.locator('[data-cle-champ="renommer-role:auditeur:nouveau"] input').fill('auditeur-interne');
      await page.locator('[data-formulaire="renommer-role:auditeur"] wf-button[data-action="formulaire-enregistrer"]').click();
      await page.locator('[data-confirmation]').waitFor();
      await page.locator('wf-button[data-action="confirmation-valider"]').click();
      await page.waitForFunction(() => location.hash.endsWith('/droits/acces/auditeur-interne'));
      await calme(page);
      assert.ok(roles()['auditeur-interne'] && !roles().auditeur);
      await page.locator('[data-modele-role] .studio-actions-fiche [data-menu-actions] summary').click();
      await page.locator('[data-modele-role] button[data-action="saisie-geste"]').click();
      await page.locator('[data-confirmation]').waitFor();
      assert.match(await page.locator('[data-confirmation]').textContent(), /Supprimer le rôle « Auditeur interne » \?/);
      await page.locator('wf-button[data-action="confirmation-valider"]').click();
      await page.waitForFunction(() => location.hash.endsWith('/droits/acces'));
      await calme(page);
      assert.equal(roles()['auditeur-interne'], undefined);

      // Rôle applicatif : créé depuis la matrice transverse, un rôle de module de plus, supprimé (confirmé).
      await page.goto(`${studio.adresse}#/modele/droits`);
      await page.locator('wf-button[data-panneau="role-applicatif-nouveau"]').waitFor();
      await calme(page);
      await page.locator('wf-button[data-panneau="role-applicatif-nouveau"]').click();
      await page.locator('[data-cle-champ="role-applicatif-nouveau:nom"] input').fill('auditeur-guichet');
      await page.locator('[data-cle-champ="role-applicatif-nouveau:label"] input').fill('Auditeur du guichet');
      const premier = page.locator('[data-cle-champ="role-applicatif-nouveau:premier"]');
      assert.ok(await premier.locator('option').count() > 20, 'plus de vingt rôles de module');
      await page.locator('[data-chercher-choix="role-applicatif-nouveau:premier"] input').fill('lecteur');
      const option = await premier.locator('option:not([hidden])', { hasText: /Lecteur/ }).first().textContent();
      await premier.locator('select').selectOption({ label: option });
      await page.locator('[data-formulaire="role-applicatif-nouveau"] wf-button[data-action="formulaire-enregistrer"]').click();
      await page.waitForFunction(() => location.hash.endsWith('/@application/auditeur-guichet'));
      await page.locator('[data-proprietes-role-applicatif]').waitFor();
      await calme(page);
      assert.equal(app().roles['auditeur-guichet'].includes.length, 1);
      await page.locator('[data-modele-role-applicatif] [data-menu-actions] summary').click();
      await page.locator('button[data-panneau="inclure:auditeur-guichet"]').click();
      // Une case désignée par sa clé : le locator ne glisse pas vers la case suivante quand la fiche se redessine.
      const inclure = await page.locator('[data-inclure-roles] wf-checkbox:not([checked])').first().getAttribute('data-cle-champ');
      assert.equal(await saisie(page, () => page.locator(`[data-cle-champ="${inclure}"] input`).check()), 200);
      assert.equal(app().roles['auditeur-guichet'].includes.length, 2);
      await page.locator('[data-modele-role-applicatif] [data-menu-actions] summary').click();
      await page.locator('[data-modele-role-applicatif] button[data-action="saisie-geste"]').click();
      await page.locator('[data-confirmation]').waitFor();
      await page.locator('wf-button[data-action="confirmation-valider"]').click();
      await page.waitForFunction(() => location.hash === '#/modele/droits');
      await calme(page);
      assert.equal(app().roles['auditeur-guichet'], undefined);

      // Paramètre : créé depuis le module (guichet-epreuve n'en a aucun), borné, accordé à un rôle, supprimé.
      await page.goto(`${studio.adresse}#/modele/parametres/acces`);
      await page.locator('wf-button[data-panneau="parametre-nouveau:acces"]').waitFor();
      await calme(page);
      await page.locator('wf-button[data-panneau="parametre-nouveau:acces"]').click();
      await page.locator('[data-cle-champ="parametre-nouveau:acces:nom"] input').fill('plafondBadges');
      await page.locator('[data-cle-champ="parametre-nouveau:acces:label"] input').fill('Plafond de badges');
      await page.locator('[data-cle-champ="parametre-nouveau:acces:defaut"] input').fill('10');
      // Un nombre entier demande ses bornes dès la création (relecture de l'étape 9, remarque 4) : sans elles, rien ne
      // part ; un type sans bornes (oui ou non) les retire, et les champs remplis sont gardés.
      await page.locator('[data-formulaire="parametre-nouveau:acces"] wf-button[data-action="formulaire-enregistrer"]').click();
      await page.locator('[data-cle-champ="parametre-nouveau:acces:min"][error]').waitFor();
      await page.locator('[data-cle-champ="parametre-nouveau:acces:type"] select').selectOption({ label: 'Oui ou non' });
      await page.waitForFunction(() => !document.querySelector('[data-cle-champ="parametre-nouveau:acces:min"]'));
      assert.equal(await page.locator('[data-cle-champ="parametre-nouveau:acces:label"] input').inputValue(), 'Plafond de badges');
      await page.locator('[data-cle-champ="parametre-nouveau:acces:type"] select').selectOption({ label: 'Nombre entier' });
      await page.locator('[data-cle-champ="parametre-nouveau:acces:min"] input').fill('1');
      await page.locator('[data-cle-champ="parametre-nouveau:acces:max"] input').fill('50');
      await page.locator('[data-formulaire="parametre-nouveau:acces"] wf-button[data-action="formulaire-enregistrer"]').click();
      await page.waitForFunction(() => location.hash.endsWith('/parametres/acces/plafondBadges'));
      await page.locator('[data-proprietes-parametre]').waitFor();
      await calme(page);
      const parametres = () => lireJson(join(dossierBrouillon(dossier), 'modules/acces/settings.json')).settings;
      assert.deepEqual(parametres().plafondBadges, { label: 'Plafond de badges', type: 'integer', min: 1, max: 50, default: 10 });
      // La ligne d'état suit la page vers la fiche créée, sans erreur ; le type est dit en français.
      assert.match(await page.locator('[data-statut-saisie]').first().textContent(), /^Enregistré dans le brouillon : /);
      assert.equal(await page.locator('[data-statut-saisie].est-avertissement').count(), 0);
      assert.match(await page.locator('[data-modele-parametre] .studio-definitions').textContent(), /TypeNombre entier/);
      const max = page.locator('[data-cle-champ="parametre:acces:plafondBadges:max"] input');
      await max.fill('60');
      assert.equal(await saisie(page, () => max.press('Tab')), 200);
      assert.equal(parametres().plafondBadges.max, 60);
      assert.equal(await saisie(page, () => page.locator('[data-cle-champ="parametre:acces:plafondBadges:role:valideur"] input').check()), 200);
      assert.equal(roles().valideur.settings.plafondBadges, 'write');
      await page.locator('[data-modele-parametre] [data-menu-actions] summary').click();
      await page.locator('[data-modele-parametre] button[data-action="saisie-geste"]').click();
      await page.locator('[data-confirmation]').waitFor();
      await page.locator('wf-button[data-action="confirmation-valider"]').click();
      await page.waitForFunction(() => location.hash.endsWith('/parametres/acces'));
      await calme(page);
      assert.equal(existsSync(join(dossierBrouillon(dossier), 'modules/acces/settings.json')), false);
      assert.equal(roles().valideur.settings, undefined, 'le droit d\'écriture part avec le paramètre');

      await page.goto(`${studio.adresse}#/modele/droits/acces`);
      await page.locator('[data-matrice-modele]').waitFor();
      await calme(page);
      assert.equal(await debordement(page), 0);
      await page.setViewportSize({ width: 390, height: 844 });
      await calme(page, 300);
      assert.equal(await debordement(page), 0);
      assert.deepEqual(problemes, []);
    } finally { await nav.close(); }
  }, { wf: WF });
});

test('navigateur : suivre un objet, taire un champ, donner la lecture des modifications (maquette UX-J)', { skip: raison }, async (t) => {
  const dossier = copie('epreuve-cloisonnement');
  await avecStudio(dossier, async ({ studio }) => {
    const nav = await navigateur(t);
    if (!nav) return;
    try {
      const { page, problemes } = await nouvellePage(nav);
      const entites = () => lire(dossier, 'modules/acces/domain.json').entities;
      const roles = () => lire(dossier, 'modules/acces/roles.json').roles;
      await page.goto(`${studio.adresse}#/modele/objets/acces/DemandeMateriel`);
      const trace = page.locator('[data-cle-champ="entite:acces:DemandeMateriel:history"] input');
      await trace.waitFor({ state: 'attached' });
      await calme(page);
      assert.equal(await trace.isChecked(), true);
      // Les lignes suivent l'objet qui les contient, et n'ont pas leur propre réglage au journal.
      const journal = (m) => page.locator(`[data-cle-champ="journal:acces:DemandeMateriel:${m}"] select`);
      assert.equal(await journal('lignes').count(), 0);
      assert.equal(await saisie(page, () => journal('objet').selectOption({ label: 'Dire seulement qu\'il a changé' })), 200);
      assert.equal(entites().DemandeMateriel.attributes.objet.historyValues, false);
      assert.equal(await saisie(page, () => journal('objet').selectOption({ label: 'Avant et après' })), 200);
      assert.equal(entites().DemandeMateriel.attributes.objet.historyValues, undefined);
      assert.equal(await saisie(page, () => journal('demandeur').selectOption({ label: 'Dire seulement qu\'il a changé' })), 200);
      assert.equal(entites().DemandeMateriel.relations.demandeur.historyValues, false);
      if (process.env.DEFAR_CAPTURES_SUIVI) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES_SUIVI}/objet.png`, fullPage: true });
      // Ne plus suivre : les colonnes partent, et la page dit ce que perdent les rôles.
      const details = page.locator('details:has([data-trace-entite])');
      if (await details.count() && !(await details.first().evaluate((x) => x.open))) await details.first().locator('> summary').click();
      assert.equal(await saisie(page, () => trace.uncheck()), 200);
      assert.equal(entites().DemandeMateriel.behaviors.history, undefined);
      assert.match(await page.locator('[data-trace-perdue]').textContent(), /ne se lisent plus\. Un rôle perd cette lecture/);
      assert.equal(await journal('objet').count(), 0);
      assert.equal(await saisie(page, () => trace.check()), 200);
      await page.goto(`${studio.adresse}#/modele/objets/acces/LigneMateriel`);
      await page.locator('[data-trace-parent]').waitFor({ state: 'attached' });

      // Droits : la case dans la table d'accès de l'objet, avec ce que le rôle en lit.
      await page.goto(`${studio.adresse}#/modele/droits/acces`);
      await page.locator('[data-matrice-modele]').waitFor();
      await calme(page);
      const table = page.locator('[data-modele-droits-entite="acces:Equipement"]');
      assert.match(await table.textContent(), /Lit les modifications/);
      assert.match(await table.textContent(), /Oui, avec les suppressions et les exports/);
      const lit = page.locator('[data-cle-champ="matrice:acces:responsable-materiel:journal:Equipement"] input');
      assert.equal(await lit.isChecked(), false);
      assert.equal(await saisie(page, () => lit.check()), 200);
      assert.equal(roles()['responsable-materiel'].entities.Equipement.history, true);
      if (process.env.DEFAR_CAPTURES_SUIVI) await table.screenshot({ path: `${process.env.DEFAR_CAPTURES_SUIVI}/droits.png` });
      assert.equal(await saisie(page, () => lit.uncheck()), 200);
      assert.equal(roles()['responsable-materiel'].entities.Equipement, 'read');
      assert.doesNotMatch(await page.locator('[data-modele-droits-entite="acces:DemandeAcces"]').textContent(), /Lit les modifications/);
      await page.setViewportSize({ width: 390, height: 844 });
      await calme(page, 300);
      assert.equal(await debordement(page), 0);
      assert.deepEqual(problemes, []);
    } finally { await nav.close(); }
  }, { wf: WF });
});

test('navigateur : portée et condition de rattachement sur epreuve-cloisonnement (matrice et fiche du rôle)', { skip: raison }, async (t) => {
  const dossier = copie('epreuve-cloisonnement');
  await avecStudio(dossier, async ({ studio }) => {
    const nav = await navigateur(t);
    if (!nav) return;
    try {
      const { page, problemes } = await nouvellePage(nav);
      const roles = () => lire(dossier, 'modules/acces/roles.json').roles;
      await page.goto(`${studio.adresse}#/modele/droits/acces`);
      await page.locator('[data-matrice-modele]').waitFor();
      await calme(page);
      // Portée dans la matrice : une liste par rôle, son libellé gardé pour le lecteur d'écran.
      const portee = page.locator('[data-cle-champ="matrice:acces:demandeur-materiel:portee"]');
      assert.match(await portee.getAttribute('class'), /studio-champ-cache/);
      assert.equal(await saisie(page, () => portee.locator('select').selectOption({ label: 'Sa structure et en dessous' })), 200);
      assert.equal(roles()['demandeur-materiel'].scope, 'descendants');
      // Droit sur un paramètre, dans sa table.
      assert.equal(await saisie(page, () => page.locator('[data-cle-champ="matrice:acces:superviseur:parametre:delaiPrevenance"] input').check()), 200);
      assert.equal(roles().superviseur.settings.delaiPrevenance, 'write');

      // Condition de rattachement sur la fiche du rôle : la structure, puis « ou en dessous ».
      await page.goto(`${studio.adresse}#/modele/droits/acces/superviseur`);
      await page.locator('[data-rattachement-role]').waitFor();
      await calme(page);
      assert.equal(await saisie(page, () => page.locator('[data-cle-champ="role:acces:superviseur:for"] select').selectOption({ label: 'Site Sud (SITE-SUD)' })), 200);
      assert.deepEqual(roles().superviseur.for, { structure: 'SITE-SUD', includeDescendants: false });
      assert.equal(await saisie(page, () => page.locator('[data-cle-champ="role:acces:superviseur:includeDescendants"] input').check()), 200);
      assert.deepEqual(roles().superviseur.for, { structure: 'SITE-SUD', includeDescendants: true });
      assert.equal(await saisie(page, () => page.locator('[data-cle-champ="role:acces:superviseur:portee"] select').selectOption({ index: 3 })), 200);
      assert.equal(typeof roles().superviseur.scope.level, 'string');
      assert.equal(await saisie(page, () => page.locator('[data-cle-champ="role:acces:superviseur:for"] select').selectOption({ label: 'Aucune condition' })), 200);
      assert.equal(roles().superviseur.for, undefined);
      // Remplacements : la colonne de la matrice ; le superviseur, à la portée restreinte, ne peut pas les gérer.
      assert.match(await page.locator('[data-remplacements-role]').textContent(), /ne peut pas nommer un remplaçant/);
      await page.goto(`${studio.adresse}#/modele/droits/acces/controleur-materiel`);
      const gere = page.locator('[data-cle-champ="role:acces:controleur-materiel:replacements"] input');
      await gere.waitFor();
      await calme(page);
      assert.equal(await gere.isChecked(), true);
      assert.equal(await saisie(page, () => gere.uncheck()), 200);
      assert.equal(roles()['controleur-materiel'].replacements, undefined);
      assert.equal(await saisie(page, () => gere.check()), 200);
      assert.equal(roles()['controleur-materiel'].replacements, 'write');
      await page.goto(`${studio.adresse}#/modele/droits/acces`);
      await page.locator('[data-matrice-modele]').waitFor();
      assert.match(await page.locator('[data-matrice-modele]').textContent(), /Remplacements/);
      // Circuit : qui peut remplacer une personne absente (non, tout utilisateur, un rôle).
      const accord = () => lire(dossier, 'modules/acces/features/demander-materiel/workflow.json').approvals.accord;
      await page.goto(`${studio.adresse}#/modele/cycles/acces/demander-materiel/workflow`);
      const remplacant = page.locator('[data-cle-champ$=":delegation"] select');
      await remplacant.waitFor();
      await calme(page);
      assert.equal(await remplacant.locator('option:checked').textContent(), 'Oui, par un porteur du rôle « Responsable des moyens d\'une structure »');
      assert.equal(await saisie(page, () => remplacant.selectOption({ label: 'Oui, par tout utilisateur' })), 200);
      assert.equal(accord().delegation, true);
      assert.equal(await saisie(page, () => remplacant.selectOption({ label: 'Non' })), 200);
      assert.equal(accord().delegation, undefined);
      await page.setViewportSize({ width: 390, height: 844 });
      await calme(page, 300);
      assert.equal(await debordement(page), 0);
      assert.deepEqual(problemes, []);
    } finally { await nav.close(); }
  }, { wf: WF });
});
