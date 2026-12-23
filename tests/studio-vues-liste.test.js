// Vues d'une liste et ouverture proposée, saisies dans le plan d'un écran du studio (docs/conception-vues-et-ouverture.md) :
// ce que la fiche sait d'une liste, puis, dans Chromium, ajouter, renommer, restreindre, trier, déplacer, retirer une vue,
// en créer une avec sa règle, choisir l'ouverture ; le projet reste valide et passe par l'éditeur de wf sans changer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exporterEcrans, importerEcrans } from '../src/ecrans-wf.js';
import { ouvrirEspace } from '../src/espace.js';
import { composantsDeLEcran } from '../src/studio/fiches-saisie.js';
import { demarrerStudio } from '../src/studio/serveur.js';
import { validerProjet } from '../src/validateur.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const PROJET = join(racine, 'examples/suivi-achats');
const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const raison = (playwright && existsSync(join(WF, 'lib', 'wf.js'))) || obligatoire ? false : `wf (${WF}) ou Playwright absent`;
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));
const LISTE = 'modules/achats/features/demander-achat/screens/demande-list.json';
const REGLES = 'modules/achats/features/demander-achat/rules.json';

test('la fiche dit quelles listes prennent des vues, et lesquelles ouvrent une fiche', () => {
  const espace = ouvrirEspace(PROJET, { catalogue: CATALOGUE });
  const listes = (document) => composantsDeLEcran(espace, 'achats', document).filter((c) => c.attendu.table).map((c) => c.liste ?? null);
  const doc = lireJson(join(PROJET, LISTE));
  assert.deepEqual(listes(doc), [{ entite: 'DemandeAchat', ouvre: true }]);
  const avec = (plus) => { const d = structuredClone(doc); Object.assign(d.content.find((n) => n.table).table, plus); return listes(d); };
  assert.deepEqual(avec({ screen: 'demande-assistant' }), [{ entite: 'DemandeAchat' }], 'un assistant n\'est pas une fiche');
  assert.deepEqual(avec({ relation: 'lignes' }), [null]);
  assert.deepEqual(avec({ selectable: true }), [null]);
  assert.deepEqual(avec({ measure: 'count' }), [null]);
});

test('navigateur : des vues sur la liste des demandes, puis son ouverture', { skip: raison, timeout: 240000 }, async (t) => {
  const dossier = mkdtempSync(join(tmpdir(), 'defar-vues-'));
  cpSync(PROJET, dossier, { recursive: true, filter: (s) => !s.includes('.defar') });
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF });
  let nav = null;
  try {
    try { nav = await playwright.chromium.launch(); } catch (e) { if (obligatoire) throw e; t.skip(`chromium indisponible : ${e.message}`); return; }
    const page = await nav.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(8000);
    const problemes = [];
    page.on('pageerror', (e) => problemes.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
    const lire = (f) => { const b = join(dossier, '.defar/brouillon/projet', f); return lireJson(existsSync(b) ? b : join(dossier, f)); };
    const table = () => lire(LISTE).content.find((n) => n.table).table;
    const pret = async () => { await page.waitForFunction(() => document.querySelector('[data-modele-apercu] [data-noeud]')); await page.waitForTimeout(150); };
    const saisie = async (f, n = 1) => {
      const statuts = [];
      const noter = (r) => { if (r.url().endsWith('/api/saisies') && r.request().method() === 'POST') statuts.push(r.status()); };
      page.on('response', noter);
      await f();
      for (let i = 0; i < 100 && statuts.length < n; i += 1) await page.waitForTimeout(50);
      page.off('response', noter);
      await page.waitForTimeout(250);
      await pret();
      assert.deepEqual(statuts, Array(n).fill(200));
    };
    const vue = (nom) => page.locator(`[data-plan-vue="${nom}"]`);
    const deplier = async (nom) => { if (!await vue(nom).locator('details').evaluate((d) => d.open)) await vue(nom).locator('summary').click(); };
    const reglage = (nom, quoi) => page.locator(`[data-cle-champ$=":vue:${nom}:${quoi}"]`);

    await page.goto(`${studio.adresse}#/modele/ecrans/achats/demander-achat/demande-list`);
    await pret();
    await page.locator('[data-plan-lignes] .est-tableau button').click();
    await page.locator('[data-plan-vues]').waitFor();

    // La première vue vient avec « Toutes ».
    const formulaire = page.locator('[data-formulaire^="vues:"]');
    const ajouter = async (nom, regle) => {
      await page.locator('[data-plan-vues] wf-button[data-action="panneau-ouvrir"]').click();
      await formulaire.locator('[data-nom="label"] input').fill(nom);
      await formulaire.locator('[data-nom="filtre"] select').selectOption({ label: regle });
      await saisie(() => formulaire.locator('wf-button[data-action="formulaire-enregistrer"]').click());
    };
    const libelles = Object.fromEntries(Object.entries({ ...lire(REGLES).rules, ...lire('modules/achats/features/traiter-commandes/rules.json').rules }).map(([n, r]) => [n, `Règle : ${r.label}`]));
    await ajouter('En retard', libelles.enRetard);
    assert.deepEqual(table().views, [{ name: 'toutes', label: 'Toutes' }, { name: 'en-retard', label: 'En retard', filter: 'enRetard' }]);
    await ajouter('À commander', libelles.aCommander);
    assert.equal(table().views[2].name, 'a-commander');
    // L'aperçu montre les onglets.
    await page.locator('[data-modele-apercu] wf-tabs').getByText('À commander').waitFor();

    // Renommer l'onglet ne change pas son nom dans l'adresse ; restreindre, trier, avancer.
    await deplier('en-retard');
    await reglage('en-retard', 'libelle').locator('input').fill('Livraisons en retard');
    await saisie(() => page.keyboard.press('Tab'));
    await deplier('en-retard');
    await saisie(() => reglage('en-retard', 'tri').locator('select').selectOption({ label: 'Date du besoin, décroissant' }));
    await deplier('en-retard');
    await saisie(() => vue('en-retard').getByText('Avancer').click());
    assert.deepEqual(table().views.map((v) => v.name), ['en-retard', 'toutes', 'a-commander']);
    assert.deepEqual(table().views[0], { name: 'en-retard', label: 'Livraisons en retard', filter: 'enRetard', sort: ['-dateBesoin'] });

    // Une règle créée d'ici donne la vue, à son nom.
    await page.locator('[data-plan-vues] wf-button[data-action="regle-ouvrir"]').click();
    const regle = page.locator('[data-plan-vues] [data-formulaire^="regle:"]');
    await regle.locator('[data-nom="label"] input').fill('Demandes urgentes');
    await regle.locator('[data-nom="membre"] select').selectOption({ label: 'Urgence' });
    await regle.locator('[data-nom="valeur"] select').selectOption({ label: 'Urgente' });
    await saisie(() => regle.locator('wf-button[data-action="formulaire-enregistrer"]').click(), 2);
    const v = table().views[3];
    assert.deepEqual([v.name, v.label, lire(REGLES).rules[v.filter].usage], ['demandes-urgentes', 'Demandes urgentes', 'filter']);

    // L'ouverture proposée, puis retirée.
    const ouverture = page.locator('[data-cle-champ$=":ouverture"] select');
    await saisie(() => ouverture.selectOption({ label: 'En vue partagée' }));
    assert.equal(table().open, 'split');
    if (process.env.CAPTURE) { await deplier('en-retard'); await page.locator('[data-plan-vues]').scrollIntoViewIfNeeded(); await page.screenshot({ path: process.env.CAPTURE }); }

    // Ce que le studio a écrit est valide et passe par l'éditeur de wf sans changer.
    assert.deepEqual((await validerProjet(join(dossier, '.defar/brouillon/projet'), { catalogue: CATALOGUE })).anomalies.filter((a) => a.gravite === 'erreur'), []);
    for (const { application } of (await exporterEcrans({ dossier, catalogue: CATALOGUE })).applications) {
      assert.deepEqual((await importerEcrans({ dossier, catalogue: CATALOGUE, application, ecrire: false })).operations ?? [], []);
    }

    // Retirer jusqu'à deux vues, puis l'avant-dernière : les onglets disparaissent, et c'est dit avant.
    const retirer = async (nom) => {
      await deplier(nom);
      await vue(nom).locator('wf-button[data-action="saisie-geste"]').click();
      const texte = await page.locator('[data-confirmation] h4').textContent();
      await saisie(() => page.locator('[data-confirmation] wf-button[data-action="confirmation-valider"]').click());
      return texte;
    };
    assert.doesNotMatch(await retirer('demandes-urgentes'), /disparaissent/);
    await retirer('a-commander');
    assert.match(await retirer('en-retard'), /les onglets disparaissent/);
    assert.equal(table().views, undefined);

    for (const [largeur, schema] of [[1024, 'dark'], [390, 'light']]) {
      await page.emulateMedia({ colorScheme: schema });
      await page.setViewportSize({ width: largeur, height: 844 });
      await page.waitForTimeout(150);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `aucun débordement à ${largeur} px`);
    }
    assert.deepEqual(problemes, []);
  } finally { await nav?.close(); await studio.fermer(); rmSync(dossier, { recursive: true, force: true }); }
});

test('navigateur : l\'en-tête d\'une fiche et l\'apparence de l\'application', { skip: raison, timeout: 240000 }, async (t) => {
  const FICHE = 'modules/achats/features/demander-achat/screens/demande-detail.json';
  const dossier = mkdtempSync(join(tmpdir(), 'defar-en-tete-'));
  cpSync(PROJET, dossier, { recursive: true, filter: (s) => !s.includes('.defar') });
  process.env.DEFAR_THEMES = join(racine, 'deploiement/themes/themes.json');
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF });
  let nav = null;
  try {
    try { nav = await playwright.chromium.launch(); } catch (e) { if (obligatoire) throw e; t.skip(`chromium indisponible : ${e.message}`); return; }
    const page = await nav.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(8000);
    const problemes = [];
    page.on('pageerror', (e) => problemes.push(e.message));
    const lire = (f) => { const b = join(dossier, '.defar/brouillon/projet', f); return lireJson(existsSync(b) ? b : join(dossier, f)); };
    const saisie = async (f) => {
      const reponse = page.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.request().method() === 'POST');
      await f();
      assert.equal((await reponse).status(), 200, await (await reponse).text());
      await page.waitForTimeout(300);
    };
    await page.goto(`${studio.adresse}#/modele/ecrans/achats/demander-achat/demande-detail`);
    const proprietes = page.locator('[data-proprietes-ecran]');
    await proprietes.waitFor();
    const deplier = async () => { if (!await proprietes.evaluate((d) => d.open)) await proprietes.locator('summary').first().click(); };
    const place = (partie, rang) => page.locator(`[data-cle-champ$=":entete:${partie}:${rang}"] select`);
    await deplier();
    // Un fichier et un texte long ne se proposent pas ; l'objet n'a aucun « oui ou non » : pas de marque.
    const proposes = await place('values', 3).locator('option').allTextContents();
    assert.ok(proposes.includes('Objet') && !proposes.includes('Devis') && !proposes.includes('Justification'), proposes.join());
    await saisie(() => place('values', 3).selectOption({ label: 'Date de soumission' }));
    assert.deepEqual(lire(FICHE).header.values, ['total', 'dateBesoin', 'fournisseur', 'dateSoumission']);
    await deplier();
    if (process.env.CAPTURE_EN_TETE) await page.screenshot({ path: process.env.CAPTURE_EN_TETE });
    await saisie(() => place('subtitle', 1).selectOption({ label: 'Retirer' }));
    assert.deepEqual(lire(FICHE).header.subtitle, ['demandeur', 'categorie']);
    await deplier();
    await saisie(() => place('reference', 0).selectOption({ label: 'N° du bon de commande' }));
    assert.equal(lire(FICHE).header.reference, 'referenceCommande');
    // Une liste n'a pas d'en-tête de fiche.
    await page.goto(`${studio.adresse}#/modele/ecrans/achats/demander-achat/demande-list`);
    await page.getByRole('heading', { name: 'Écran « Mes demandes d\'achat »' }).waitFor();
    assert.equal(await page.locator('[data-en-tete-ecran]').count(), 0);

    await page.goto(`${studio.adresse}#/modele/application`);
    const theme = page.locator('[data-cle-champ="apparence:theme"] select');
    await theme.waitFor();
    assert.match((await theme.locator('option').allTextContents()).join('|'), /Celui par défaut : BCEAO.*institutionnel \(absent de l'installation\).*BCEAO/);
    await saisie(() => theme.selectOption({ label: 'BCEAO (palette de travail, non officielle)' }));
    assert.equal(lire('app.json').designSystem.theme, 'bceao');
    if (process.env.CAPTURE_APPARENCE) { await page.locator('[data-section-application="apparence"]').scrollIntoViewIfNeeded(); await page.screenshot({ path: process.env.CAPTURE_APPARENCE }); }
    assert.deepEqual((await validerProjet(join(dossier, '.defar/brouillon/projet'), { catalogue: CATALOGUE })).anomalies.filter((a) => a.gravite === 'erreur'), []);
    assert.deepEqual(problemes, []);
  } finally { delete process.env.DEFAR_THEMES; await nav?.close(); await studio.fermer(); rmSync(dossier, { recursive: true, force: true }); }
});
