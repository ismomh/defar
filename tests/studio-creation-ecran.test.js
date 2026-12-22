// Page « Créer un écran » (docs/conception-ecrans-scenarios.md, étape 3) : la préparation par le serveur
// (POST /api/ecrans/preparer), la saisie qui crée tout en un geste, et le parcours dans le navigateur.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { DemandeInvalide, preparerEcran } from '../src/studio/creation-ecran.js';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const CATALOGUE = join(racine, 'examples', 'catalogue');
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));
const espaceDe = (projet) => ouvrirEspace(join(racine, 'examples', projet), { catalogue: CATALOGUE });
const LIEU = { module: 'reservations', fonctionnalite: 'reserver-salle' };
const preparer = (espace, plus = {}) => preparerEcran(espace, { ...LIEU, ...plus }, { catalogue: CATALOGUE });

function copie(projet = 'gestion-salles') {
  const dossier = mkdtempSync(join(tmpdir(), 'defar-creation-'));
  cpSync(join(racine, 'examples', projet), dossier, { recursive: true, filter: (s) => !s.includes('.defar') });
  return dossier;
}

test('préparer : des choix complets dès la première demande, l\'écran rendu pour une personne, rien d\'écrit', async () => {
  const espace = espaceDe('gestion-salles');
  const avant = JSON.stringify([...espace.fichiers]);
  const r = await preparer(espace);
  assert.equal(r.entite, 'Reservation', 'l\'objet du cycle de vie de la fonctionnalité');
  assert.equal(r.forme, 'list');
  assert.equal(r.titre, 'Réservations');
  assert.equal(r.refus, null);
  assert.deepEqual(r.menu, { groupe: 'Réservations' });
  assert.deepEqual(r.operations.map((o) => o.op), ['ajouterEcran', 'ajouterEntreeMenu', 'ajouterGroupeMenu']);
  assert.equal(r.apercu.persona, 'awa');
  assert.match(r.apercu.ecrans[0].html, /Atelier budget/);
  assert.equal(r.statique, null);
  assert.equal(JSON.stringify([...espace.fichiers]), avant);
});

test('préparer : la fiche créée avec la liste se rend aussi, et l\'entrée qui sert au rendu ne part pas avec les opérations', async () => {
  const r = await preparer(espaceDe('gestion-salles'), { entite: 'Reservation', forme: 'list', menu: null, montre: 'compagnon', choix: { colonnes: ['objet'], ouvre: { nouveau: true, titre: 'Demande de salle' } } });
  assert.deepEqual(r.ecrans.map((e) => [e.titre, e.forme]), [['Réservations', 'list'], ['Demande de salle', 'form']]);
  assert.equal(r.montre, 'demande-de-salle');
  assert.match(r.apercu.ecrans[0].html, /Enregistrer/);
  assert.doesNotMatch(JSON.stringify(r.operations), /apercu-de-creation|ajouterEntreeMenu/);
  assert.ok(r.remarques.some((x) => x.code === 'sans-chemin'), 'sans menu, personne n\'ouvre la liste');
});

test('préparer : un choix qui ne tient pas est un refus situé, les autres choix restent', async () => {
  const espace = espaceDe('gestion-salles');
  const sansColonne = await preparer(espace, { entite: 'Reservation', forme: 'list', choix: { colonnes: [] } });
  assert.deepEqual([sansColonne.refus.champ, sansColonne.operations], ['colonnes', null]);
  assert.ok(sansColonne.objet.champs.length);
  const pris = await preparer(espace, { entite: 'Reservation', forme: 'form', titre: 'Réservation' });
  assert.equal(pris.refus.champ, 'titre');
  // Une forme impossible pour cet objet : la liste, qui l'est toujours.
  const salle = await preparer(espace, { entite: 'Salle', forme: 'calendar' });
  assert.equal(salle.forme, 'list');
  assert.match(salle.objet.formes.find((f) => f.id === 'calendar').impossible, /pas de date/);
});

test('préparer : module sans objet, fonctionnalité inconnue, demande illisible', async () => {
  const espace = espaceDe('gestion-salles');
  const vide = { ...espace, fichiers: new Map([...espace.fichiers].filter(([f]) => f !== 'modules/reservations/domain.json')) };
  const r = await preparer(vide);
  assert.deepEqual([r.objets, r.objet], [[], null]);
  await assert.rejects(preparer(espace, { fonctionnalite: 'inconnue' }), (e) => e instanceof DemandeInvalide && e.status === 404);
  for (const mauvais of [{ module: '../x' }, { choix: 'x' }, { choix: { colonnes: 'x' } }, { choix: { sections: ['x'] } }, { roles: 'x' }, { titre: 3 }]) {
    await assert.rejects(preparer(espace, mauvais), (e) => e instanceof DemandeInvalide && e.status === 400, JSON.stringify(mauvais));
  }
});

test('préparer : personne n\'ouvre la fonctionnalité, l\'écran se rend sans données avec la raison, et le rôle s\'accorde', async () => {
  const espace = espaceDe('gestion-salles');
  const roles = structuredClone(espace.fichiers.get('modules/reservations/roles.json'));
  for (const r of Object.values(roles.roles)) r.features = r.features.filter((f) => f !== LIEU.fonctionnalite);
  const sans = { ...espace, fichiers: new Map([...espace.fichiers, ['modules/reservations/roles.json', roles]]) };
  const r = await preparer(sans);
  assert.match(r.statique.raison, /aucune personne du jeu d'essai n'ouvre encore/);
  assert.match(r.statique.html, /wf-/);
  assert.ok(r.remarques.some((x) => x.code === 'sans-acces'));
  const role = r.roles[0].nom;
  const avec = await preparer(sans, { roles: [role] });
  assert.ok(avec.operations.some((o) => o.op === 'accorderFonctionnalite' && o.role === role));
  assert.ok(!avec.remarques.some((x) => x.code === 'sans-acces'));
});

test('serveur : la création part en une saisie ; une annulation retire la liste, sa fiche et le menu ; une fonctionnalité changée est refusée', async () => {
  const dossier = copie();
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE });
  const poster = async (chemin, corps) => {
    const r = await fetch(`${studio.base}${chemin}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-defar-jeton': studio.jeton }, body: JSON.stringify(corps) });
    return { status: r.status, corps: await r.json() };
  };
  const brouillon = join(dossier, '.defar', 'brouillon', 'projet');
  const ecrans = () => readdirSync(join(brouillon, 'modules/reservations/features/reserver-salle/screens')).sort();
  try {
    assert.equal((await poster('/api/ecrans/preparer', { module: 'reservations', fonctionnalite: 'inconnue' })).status, 404);
    const p = (await poster('/api/ecrans/preparer', { ...LIEU, entite: 'Reservation', forme: 'list', choix: { colonnes: ['objet'], ouvre: { nouveau: true, titre: 'Demande de salle' } } })).corps;
    const [operation, ...suite] = p.operations;
    const element = { sorte: 'fonctionnalite', module: LIEU.module, nom: LIEU.fonctionnalite };
    const hors = await poster('/api/saisies', { element, empreinteElement: p.empreinteElement, operation, suite: [...suite, { op: 'modifierModule', module: 'reservations', changements: { label: 'X' } }] });
    assert.notEqual(hors.status, 200, 'une opération hors de la fonctionnalité fait refuser tout le geste');
    assert.ok(!existsSync(brouillon));
    const trop = await poster('/api/saisies', { element, empreinteElement: p.empreinteElement, operation, suite: Array(41).fill(suite[0]) });
    assert.notEqual(trop.status, 200);
    const r = await poster('/api/saisies', { element, empreinteElement: p.empreinteElement, operation, suite });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    assert.deepEqual(r.corps.introduites, []);
    assert.ok(ecrans().includes('reservations.json') && ecrans().includes('demande-de-salle.json'));
    assert.match(readFileSync(join(brouillon, 'app.json'), 'utf8'), /reservations:reservations"/);
    // La même préparation, renvoyée : la fonctionnalité a changé.
    assert.equal((await poster('/api/saisies', { element, empreinteElement: p.empreinteElement, operation, suite })).corps.code, 'element-change');
    const annulee = await poster('/api/saisies/annuler', { numero: r.corps.ligne.numero, brouillon: r.corps.brouillon.id });
    assert.equal(annulee.status, 200, JSON.stringify(annulee.corps));
    assert.ok(!ecrans().includes('reservations.json') && !ecrans().includes('demande-de-salle.json'));
    assert.deepEqual(lireJson(join(brouillon, 'app.json')), lireJson(join(dossier, 'app.json')));
  } finally { await studio.fermer(); rmSync(dossier, { recursive: true, force: true }); }
});

const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const raison = (playwright && existsSync(join(WF, 'lib', 'wf.js'))) || obligatoire ? false : `wf (${WF}) ou Playwright absent`;

test('navigateur : du bouton « Créer un écran » à l\'écran créé, au clavier et à la souris ; objet, forme et ordre changés ; 1 440, 1 024 et 390 px', { skip: raison, timeout: 240000 }, async (t) => {
  const dossier = copie();
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF });
  let nav = null;
  try {
    try { nav = await playwright.chromium.launch(); } catch (e) { if (obligatoire) throw e; t.skip(`chromium indisponible : ${e.message}`); return; }
    const page = await nav.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(8000);
    const problemes = [];
    page.on('pageerror', (e) => problemes.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') problemes.push(`${m.text()} ${m.location().url}`); });
    const champ = (k) => page.locator(`[data-cle-champ="creation:${k}"]`);
    /** Un geste, puis la préparation qu'il demande. */
    const geste = async (f) => {
      const attente = page.waitForResponse((r) => r.url().endsWith('/api/ecrans/preparer'));
      await f();
      const corps = await (await attente).json();
      await page.waitForFunction(() => !document.querySelector('[data-creation-ecran] [aria-busy]'));
      await page.waitForTimeout(80);
      return corps;
    };
    const rendu = page.locator('[data-creation-ecran-rendu]');

    // De la vue « Écrans » : le résumé du module offre la création pour chaque fonctionnalité.
    await page.goto(`${studio.adresse}#/modele/ecrans/reservations`);
    await geste(() => page.locator('[data-creer-ecran="reservations:reserver-salle"]').first().click());
    await rendu.getByText('Atelier budget').waitFor();
    assert.equal(await page.locator('[data-creation-forme]:checked').inputValue(), 'list');

    // Colonnes : une retirée, une montée au clavier (le bouton garde le focus), un filtre.
    await geste(() => champ('colonne:fin').locator('input').uncheck());
    assert.equal(await rendu.locator('th', { hasText: 'Fin' }).count(), 0);
    const monter = page.locator('[data-action="creation-ordre"][data-element="demandeur"][data-position="monter"]');
    await monter.focus();
    let r = await geste(() => page.keyboard.press('Enter'));
    const rang = r.choix.colonnes.indexOf('demandeur');
    assert.ok(await monter.evaluate((b) => b === document.activeElement), 'le focus reste sur le bouton');
    r = await geste(() => page.keyboard.press('Enter'));
    assert.equal(r.choix.colonnes.indexOf('demandeur'), rang - 1);
    r = await geste(() => champ('filtre:salle').locator('input').check());
    assert.deepEqual(r.choix.filtres, ['statut', 'salle']);

    // Titre : suivi à la frappe, le champ garde le curseur ; un titre pris se dit, et le bouton attend.
    const titre = champ('titre').locator('input');
    await titre.fill('');
    r = await geste(() => titre.pressSequentially('Réservation', { delay: 10 }));
    assert.equal(r.refus.champ, 'titre');
    assert.match(await page.locator('[data-creation-refus]').textContent(), /déjà/);
    assert.ok(await page.locator('wf-button[data-action="creation-creer"]').getAttribute('disabled') !== null);
    r = await geste(() => titre.pressSequentially('s à suivre', { delay: 10 }));
    assert.equal(await titre.inputValue(), 'Réservations à suivre');
    assert.ok(await titre.evaluate((x) => x === document.activeElement));
    assert.equal(r.refus, null);

    // Une fiche créée avec la liste, montrée à la place.
    r = await geste(() => champ('ouvre').locator('select').selectOption({ label: 'Un formulaire, créé avec' }));
    assert.equal(r.ecrans.length, 2);
    r = await geste(() => page.locator('wf-segmented[data-creation-montre]').getByText('Fiche', { exact: true }).click());
    assert.equal(r.montre, r.ecrans[1].id);
    await rendu.getByText('Enregistrer').waitFor();

    // Une autre personne.
    r = await geste(() => champ('persona').locator('select').selectOption({ index: 1 }));
    assert.notEqual(r.apercu.persona, 'awa');

    // Créer : la page ouvre la fiche de l'écran, l'état de la saisie avec elle.
    const saisie = page.waitForResponse((x) => x.url().endsWith('/api/saisies'));
    await page.locator('wf-button[data-action="creation-creer"]').click();
    assert.equal((await saisie).status(), 200);
    await page.locator('[data-modele-ecran-fiche="reservations:reserver-salle:reservations-a-suivre"]').waitFor();
    assert.match(await page.locator('[data-statut-saisie]').first().textContent(), /Enregistré dans le brouillon/);
    const ecrit = lireJson(join(dossier, '.defar/brouillon/projet/modules/reservations/features/reserver-salle/screens/reservations-a-suivre.json'));
    const table = ecrit.content.find((n) => n.table).table;
    assert.deepEqual(table.filters, ['statut', 'salle']);
    assert.ok(!table.bind.includes('fin'));
    assert.equal(table.screen, r.ecrans[1].id);

    // Chaque forme se choisit et se prépare ; l'assistant de saisie refuse une étape vide, sans perdre les choix.
    await page.goto(`${studio.adresse}#/modele/ecrans?nouveau=reservations/reserver-salle`);
    await rendu.waitFor();
    for (const forme of ['form', 'masterDetail', 'dashboard', 'calendar', 'wizard']) {
      r = await geste(() => page.locator(`[data-creation-forme][value="${forme}"]`).check());
      assert.deepEqual([r.forme, r.refus], [forme, null]);
      assert.ok(await rendu.locator('.studio-fenetre').count());
    }
    r = await geste(() => page.locator('[data-action="creation-rangement-ajouter"]').click());
    assert.match(r.refus.message, /est vide/);
    r = await geste(() => champ('rangement:commentaire').locator('select').selectOption({ label: 'Étape 3' }));
    assert.equal(r.refus, null);
    assert.deepEqual(r.choix.etapes[2].champs, ['commentaire']);

    // Formulaire : un obligatoire décoché se dit, et se remet en un geste.
    await geste(() => page.locator('[data-creation-forme][value="form"]').check());
    r = await geste(() => champ('champ:objet').locator('input').uncheck());
    assert.ok(r.remarques.some((x) => x.code === 'obligatoire-oublie'));
    r = await geste(() => page.locator('wf-button[data-action="creation-remettre"]').click());
    assert.ok(!r.remarques.some((x) => x.code === 'obligatoire-oublie'));

    // La fonctionnalité change ailleurs : la page prépare de nouveau, et ne crée pas sans qu'on relise.
    const feature = join(dossier, '.defar/brouillon/projet/modules/reservations/features/reserver-salle/feature.json');
    await geste(async () => { const f = lireJson(feature); f.description = 'Changée ailleurs'; writeFileSync(feature, `${JSON.stringify(f, null, 2)}\n`); });

    for (const [largeur, schema] of [[1024, 'dark'], [390, 'light']]) {
      await page.emulateMedia({ colorScheme: schema });
      await page.setViewportSize({ width: largeur, height: 844 });
      await page.waitForTimeout(150);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `aucun débordement à ${largeur} px`);
      assert.ok(await page.locator('wf-button[data-action="creation-creer"]').isVisible());
    }
    await page.locator('wf-button[data-action="creation-annuler"]').click();
    await page.locator('[data-colonne="ecrans"]').waitFor();
    assert.deepEqual(problemes, []);
  } finally { await nav?.close(); await studio.fermer(); rmSync(dossier, { recursive: true, force: true }); }
});
