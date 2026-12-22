// Surfaces de saisie des écrans, des règles, des fonctionnalités et du besoin (étape 8 de
// docs/conception-edition-directe.md, sections 6, 7, 8 et 14) : choix portés par les fiches (composants avec leur
// pointeur et leur forme attendue, chemins liables à travers une relation, bibliothèque de règles, champs typés),
// saisies gardées par la fiche de leur sorte (écran, règle, fonctionnalité, module, besoin) ; dans Chromium, sur
// gestion-salles puis guichet-epreuve : menu d'actions d'un composant (libellé, rôles, condition, monter, retirer,
// ajouter un champ lié à travers une relation), règle créée depuis une fonctionnalité (phrase guidée), depuis la
// condition d'un composant, d'une transition et le filtre d'un accès, fiche d'une règle (libellé, paramètre, phrase,
// supprimer), fonctionnalité créée, page Besoin (exigence, liens, hypothèse), « Proposer un changement » sur les
// sortes nouvelles ; aucun défilement horizontal à 1 360 et 390 px.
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
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-surfaces-ecrans-')); });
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
const existe = (dossier, f) => existsSync(join(dossierBrouillon(dossier), f));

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
  const empreinte = async (element) => (element.sorte === 'besoin' ? (await appeler('GET', '/api/besoin')).corps.empreinteElement : (await fiche(element)).empreinteElement);
  const saisir = async (element, operation) => appeler('POST', '/api/saisies', { element, empreinteElement: await empreinte(element), operation });
  try { return await fn({ studio, appeler, fiche, saisir }); } finally { await studio.fermer(); }
}

const ECRAN = { sorte: 'ecran', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'reservation-detail' };
const FICHIER_ECRAN = 'modules/reservations/features/reserver-salle/screens/reservation-detail.json';
const REGLES = 'modules/reservations/features/reserver-salle/rules.json';

test('fiches : composants d\'un écran (pointeur, forme attendue), chemins à travers une relation, bibliothèque de règles, règle et ses paramètres', async () => {
  await avecStudio(copie('gestion-salles'), async ({ fiche }) => {
    const e = await fiche(ECRAN);
    assert.equal(e.titreEcrit, 'Réservation');
    assert.equal(e.entiteLocale, 'Reservation');
    const objet = e.composants.find((c) => c.attendu.field?.bind === 'objet');
    assert.deepEqual(objet, { pointeur: '/content/1/tabs/content/0/tab/content/0', freres: objet.freres, attendu: { field: { bind: 'objet' } }, cleLibelle: 'label', libelleDomaine: 'Objet' });
    assert.ok(e.composants.find((c) => c.pointeur === '/content/1/tabs/content/0').conteneur, 'un onglet reçoit des champs');
    assert.deepEqual(e.chemins.find((c) => c.chemin === 'salle.nom'), { chemin: 'salle.nom', label: 'Salle › Nom', via: 'Salle' }, 'un champ se lie à travers une relation');
    assert.deepEqual(e.reglesCondition.map((r) => r.nom), ['capaciteMax']);
    const f = await fiche({ sorte: 'fonctionnalite', module: 'reservations', nom: 'reserver-salle' });
    assert.deepEqual(f.bibliotheque.map((r) => r.ref), ['currentUser', 'roleMembers', 'rh-socle:managerOf', 'rh-socle:sameStructureAs', 'rh-socle:myStructure', 'business-lifecycle:awaitingDecision']);
    assert.deepEqual(f.bibliotheque[0].params, [{ nom: 'field', description: 'Attribut ou relation de l\'entité qui désigne un agent', requis: true, champ: true }]);
    const statut = f.entitesModule.find((x) => x.nom === 'Reservation').membres.find((m) => m.nom === 'statut');
    assert.equal(statut.type, 'enum');
    assert.ok(statut.valeurs.some((v) => v.code === 'VALIDEE'), 'les valeurs d\'une liste, pour la phrase guidée');
    const r = await fiche({ sorte: 'regle', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'chefDuDemandeur' });
    assert.deepEqual(r.definition.with, { of: { var: 'demandeur' } });
    assert.equal(r.appelee.ref, 'rh-socle:managerOf');
    assert.ok(r.membres.some((m) => m.nom === 'demandeur' && m.type === 'relation'));
  });
});

test('saisies gardées par la fiche de leur sorte : écran et composants, règle, fonctionnalité, module, besoin ; hors de l\'élément refusé', async () => {
  const dossier = copie('gestion-salles');
  await avecStudio(dossier, async ({ fiche, saisir, appeler }) => {
    const ok = async (element, operation) => {
      const r = await saisir(element, operation);
      assert.equal(r.status, 200, `${operation.op} : ${JSON.stringify(r.corps)}`);
      return r.corps;
    };
    const base = { module: 'reservations', ecran: 'reservation-detail' };
    let e = await fiche(ECRAN);
    const onglet = e.composants.find((c) => c.pointeur === '/content/1/tabs/content/0');
    const objet = e.composants.find((c) => c.attendu.field?.bind === 'objet');
    // Un champ lié à travers une relation, ajouté dans l'onglet (conteneur attendu).
    await ok(ECRAN, { op: 'ajouterComposant', ...base, parent: onglet.pointeur, parentAttendu: onglet.attendu, composant: { field: { bind: 'salle.nom' } } });
    assert.deepEqual(lire(dossier, FICHIER_ECRAN).content[1].tabs.content[0].tab.content.at(-1), { field: { bind: 'salle.nom' } });
    // Libellé, rôles et condition d'un composant ; puis le même geste avec l'ancienne forme est refusé.
    await ok(ECRAN, { op: 'modifierComposant', ...base, composant: objet.pointeur, attendu: objet.attendu, changements: { label: 'Objet de la réunion', roles: ['demandeur'], when: 'capaciteMax' } });
    assert.deepEqual(lire(dossier, FICHIER_ECRAN).content[1].tabs.content[0].tab.content[0], { field: { bind: 'objet', label: 'Objet de la réunion', roles: ['demandeur'], when: 'capaciteMax' } });
    const perime = await saisir(ECRAN, { op: 'retirerComposant', ...base, composant: objet.pointeur, attendu: objet.attendu });
    assert.equal(perime.status, 400);
    assert.equal(perime.corps.code, 'position-perimee');
    e = await fiche(ECRAN);
    const apres = e.composants.find((c) => c.pointeur === objet.pointeur);
    assert.deepEqual(apres.attendu.field.roles, ['demandeur']);
    await ok(ECRAN, { op: 'deplacerComposant', ...base, composant: apres.pointeur, attendu: apres.attendu, parent: onglet.pointeur, parentAttendu: onglet.attendu, position: 1 });
    assert.equal(lire(dossier, FICHIER_ECRAN).content[1].tabs.content[0].tab.content[1].field.bind, 'objet');
    await ok(ECRAN, { op: 'modifierEcran', ...base, changements: { title: 'Ma réservation', description: 'Fiche d\'une réservation.' } });
    assert.equal(lire(dossier, FICHIER_ECRAN).title, 'Ma réservation');
    // Une règle créée depuis la condition d'un composant : dans la fonctionnalité de l'écran seulement.
    const definition = { label: 'Réservation validée', usage: 'condition', entity: 'Reservation', expr: { '==': [{ var: 'statut' }, 'VALIDEE'] } };
    await ok(ECRAN, { op: 'ajouterRegle', module: 'reservations', fonctionnalite: 'reserver-salle', regle: 'reservationValidee', definition });
    const ailleurs = await saisir(ECRAN, { op: 'ajouterRegle', module: 'reservations', fonctionnalite: 'gerer-salles', regle: 'autre', definition });
    assert.deepEqual([ailleurs.status, ailleurs.corps.code], [400, 'operation-hors-element']);
    // Fiche d'une règle : libellé, phrase, paramètre ; une autre règle est hors de l'élément ; supprimer.
    const regle = { sorte: 'regle', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'reservationValidee' };
    await ok(regle, { op: 'modifierRegle', module: 'reservations', regle: 'reservationValidee', changements: { label: 'Validée', expr: { '!=': [{ var: 'statut' }, 'VALIDEE'] } } });
    assert.deepEqual(lire(dossier, REGLES).rules.reservationValidee.expr, { '!=': [{ var: 'statut' }, 'VALIDEE'] });
    const autre = await saisir(regle, { op: 'modifierRegle', module: 'reservations', regle: 'capaciteMax', changements: { label: 'x' } });
    assert.deepEqual([autre.status, autre.corps.code], [400, 'operation-hors-element']);
    const chef = { sorte: 'regle', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'chefDuDemandeur' };
    await ok(chef, { op: 'modifierRegle', module: 'reservations', regle: 'chefDuDemandeur', changements: { with: { of: { var: 'demandeur' } }, description: 'Le chef.' } });
    const sup = await ok(regle, { op: 'supprimerRegle', module: 'reservations', regle: 'reservationValidee' });
    assert.equal(sup.fiche, null);
    assert.equal(lire(dossier, REGLES).rules.reservationValidee, undefined);
    // Fonctionnalité créée depuis son module, puis son libellé.
    await ok({ sorte: 'module', module: 'reservations' }, { op: 'ajouterFonctionnalite', module: 'reservations', fonctionnalite: 'suivre-salles', label: 'Suivre les salles' });
    await ok({ sorte: 'fonctionnalite', module: 'reservations', nom: 'suivre-salles' }, { op: 'modifierFonctionnalite', module: 'reservations', fonctionnalite: 'suivre-salles', changements: { description: 'Suivi.' } });
    assert.ok(existe(dossier, 'modules/reservations/features/suivre-salles/feature.json'));
    // Besoin : gestion-salles n'en décrit pas ; la première exigence le crée. Liens vers un élément et un scénario tenu à
    // l'écart, hypothèse ; une saisie sur une empreinte périmée est refusée.
    const besoin = { sorte: 'besoin' };
    const avant = (await appeler('GET', '/api/besoin')).corps.empreinteElement;
    await ok(besoin, { op: 'ajouterExigence', identifiant: 'E1', texte: 'Un agent réserve une salle.' });
    await ok(besoin, { op: 'lierExigence', identifiant: 'E1', element: 'reservations:entities.Reservation' });
    await ok(besoin, { op: 'lierExigence', identifiant: 'E1', scenario: 'reservations:creneaux-qui-se-suivent' });
    await ok(besoin, { op: 'modifierExigence', identifiant: 'E1', changements: { note: 'Cadré avec le service.' } });
    await ok(besoin, { op: 'ajouterHypothese', identifiant: 'H1', texte: 'Une salle se réserve à l\'heure.' });
    await ok(besoin, { op: 'delierExigence', identifiant: 'E1', element: 'reservations:entities.Reservation' });
    assert.deepEqual(lire(dossier, 'requirements.json').requirements, [{ id: 'E1', text: 'Un agent réserve une salle.', verifiedBy: ['reservations:creneaux-qui-se-suivent'], note: 'Cadré avec le service.' }]);
    assert.equal(lire(dossier, 'requirements.json').assumptions[0].status, 'toConfirm');
    const b = (await appeler('GET', '/api/besoin')).corps;
    assert.equal(b.exigences[0].scenarios[0].holdout, true, 'un scénario tenu à l\'écart se lie');
    const vieille = await appeler('POST', '/api/saisies', { element: besoin, empreinteElement: avant, operation: { op: 'ajouterHypothese', identifiant: 'H2', texte: 'x' } });
    assert.deepEqual([vieille.status, vieille.corps.code], [409, 'element-change']);
    const horsBesoin = await saisir(besoin, { op: 'modifierRegle', module: 'reservations', regle: 'capaciteMax', changements: { label: 'x' } });
    assert.deepEqual([horsBesoin.status, horsBesoin.corps.code], [400, 'operation-hors-element']);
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
const nouvellePage = async (nav) => {
  const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
  const problemes = [];
  page.on('pageerror', (e) => problemes.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
  return { page, problemes };
};
const statut = async (page) => page.locator('[data-statut-saisie]').first().textContent();
async function saisie(page, geste) {
  const reponse = page.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.request().method() === 'POST');
  await geste();
  const r = await reponse;
  await calme(page);
  return r.status();
}
/** Les saisies d'un geste qui en envoie plusieurs (une règle, puis la condition qui la choisit) : leurs statuts. */
async function saisies(page, nombre, geste) {
  const statuts = [];
  const attendre = new Promise((ok) => {
    const f = (r) => {
      if (!r.url().endsWith('/api/saisies') || r.request().method() !== 'POST') return;
      statuts.push(r.status());
      if (statuts.length === nombre) { page.off('response', f); ok(); }
    };
    page.on('response', f);
  });
  await geste();
  await attendre;
  await calme(page);
  return statuts;
}
const sansSouris = async (page) => { await page.locator('[data-titre-fiche], h1').first().click(); await calme(page); };
const deuxLargeurs = async (page) => {
  assert.equal(await debordement(page), 0, 'aucun défilement horizontal à 1 360 px');
  await page.setViewportSize({ width: 390, height: 844 });
  await calme(page, 300);
  assert.equal(await debordement(page), 0, 'aucun défilement horizontal à 390 px');
  await page.setViewportSize({ width: 1360, height: 900 });
  await calme(page, 300);
};

test('navigateur : écran sur gestion-salles (composants, champ à travers une relation, condition créée, titre, supprimer) ; 1 360 et 390 px', { skip: raison }, async (t) => {
  const dossier = copie('gestion-salles');
  await avecStudio(dossier, async ({ studio }) => {
    const nav = await navigateur(t);
    if (!nav) return;
    try {
      const { page, problemes } = await nouvellePage(nav);
      const ecran = () => lire(dossier, FICHIER_ECRAN);
      const onglet = () => ecran().content[1].tabs.content[0].tab.content;
      await page.goto(`${studio.adresse}#/modele/ecrans/reservations/reserver-salle/reservation-detail`);
      await page.locator('[data-composants-ecran]').waitFor();
      await calme(page);
      // Chaque composant a son menu d'actions, nommé par lui.
      const ligne = (p) => page.locator(`[data-composant="${p}"]`);
      const objet = '/content/1/tabs/content/0/tab/content/0';
      const menu = (p) => ligne(p).locator(':scope > .studio-composant-tete [data-menu-actions] summary');
      assert.equal(await menu(objet).getAttribute('aria-label'), 'Actions sur « Champ « Objet » »');
      assert.equal(await ligne(objet).locator(':scope > .studio-composant-tete ul.studio-menu-liste').getAttribute('aria-label'), 'Actions sur « Champ « Objet » »');
      assert.match(await page.locator('[data-editeur-wf]').textContent(), /npm run ecrans-wf -- <projet> --catalogue … --sortie …[\s\S]*--importer <app\.json>/);

      // Libellé, à la sortie du champ du panneau.
      await menu(objet).click();
      await ligne(objet).locator('button[data-panneau$=":libelle"]').click();
      const libelle = page.locator(`[data-cle-champ="reservations:reservation-detail:${objet}:libelle"] input`);
      // Nommé sans la clé de wf, et le focus sur le champ à l'ouverture (relecture de l'étape 9, remarque 7).
      assert.equal(await page.locator(`[data-cle-champ="reservations:reservation-detail:${objet}:libelle"]`).getAttribute('label'), 'Libellé');
      assert.equal(await page.evaluate(() => document.activeElement?.closest('[data-cle-champ]')?.dataset.cleChamp), `reservations:reservation-detail:${objet}:libelle`);
      await libelle.fill('Objet de la réunion');
      assert.equal(await saisie(page, () => libelle.press('Tab')), 200);
      assert.equal(onglet()[0].field.label, 'Objet de la réunion');
      assert.match(await statut(page), /Enregistré dans le brouillon/);
      // Rôles qui le voient : une case.
      await menu(objet).click();
      await ligne(objet).locator('button[data-panneau$=":roles"]').click();
      assert.equal(await saisie(page, () => page.locator(`[data-cle-champ="reservations:reservation-detail:${objet}:role:gestionnaire"] input`).check()), 200);
      assert.deepEqual(onglet()[0].field.roles, ['gestionnaire']);
      assert.match(await ligne(objet).locator('.studio-marque-composant').first().textContent(), /Rôles : Gestionnaire des salles/);

      // Condition d'affichage : une règle créée sur place (phrase guidée), puis choisie pour le composant.
      await menu(objet).click();
      await ligne(objet).locator('button[data-panneau$=":when"]').click();
      await page.locator('[data-panneau-composant="when"] wf-button[data-action="regle-ouvrir"]').click();
      const id = `regle:composant:reservation-detail:${objet}`;
      const form = page.locator(`[data-formulaire="${id}"]`);
      await form.waitFor();
      await form.locator('[data-nom="label"] input').fill('Réservation à valider');
      await form.locator('[data-nom="sorteRegle"] select').selectOption({ index: 0 });
      await calme(page, 200);
      await form.locator('[data-nom="membre"] select').selectOption({ label: 'Statut' });
      await calme(page, 200);
      assert.equal(await form.locator('[data-nom="label"] input').inputValue(), 'Réservation à valider', 'les valeurs sont gardées quand le formulaire se redessine');
      await form.locator('[data-nom="valeur"] select').selectOption({ label: 'Soumise' });
      assert.deepEqual(await saisies(page, 2, () => form.locator('wf-button[data-action="formulaire-enregistrer"]').click()), [200, 200]);
      assert.deepEqual(lire(dossier, REGLES).rules.reservationAValider, { label: 'Réservation à valider', usage: 'condition', entity: 'Reservation', expr: { '==': [{ var: 'statut' }, 'SOUMISE'] } });
      assert.equal(onglet()[0].field.when, 'reservationAValider');
      assert.equal(await page.locator(`[data-formulaire="${id}"]`).count(), 0, 'le formulaire de la règle se referme');

      // Ajouter un champ dans l'onglet, lié à travers une relation ; le monter ; puis le retirer (confirmé).
      const tab = '/content/1/tabs/content/0';
      await menu(tab).click();
      await ligne(tab).locator('button[data-panneau$=":champ"]').click();
      const ajout = page.locator(`[data-formulaire="composant:${tab}:champ"]`);
      await ajout.locator('[data-nom="chemin"] select').selectOption({ label: 'Salle › Nom' });
      assert.equal(await saisie(page, () => ajout.locator('wf-button[data-action="formulaire-enregistrer"]').click()), 200);
      const n = onglet().length;
      assert.deepEqual(onglet().at(-1), { field: { bind: 'salle.nom' } });
      const dernier = `${tab}/tab/content/${n - 1}`;
      await ligne(dernier).waitFor();
      // Un panneau ouvert sur le composant qu'on monte se referme : il ne passe pas au composant voisin.
      await menu(dernier).click();
      await ligne(dernier).locator('button[data-panneau$=":libelle"]').click();
      await page.locator('[data-panneau-composant="libelle"]').waitFor();
      await menu(dernier).click();
      assert.equal(await saisie(page, () => ligne(dernier).locator('button[data-action="saisie-envoyer"][data-sens="monter"]').click()), 200);
      assert.deepEqual(onglet()[n - 2], { field: { bind: 'salle.nom' } });
      await calme(page);
      assert.equal(await page.locator('[data-panneau-composant]').count(), 0, 'le panneau du composant déplacé se referme');
      const avantDernier = `${tab}/tab/content/${n - 2}`;
      await menu(avantDernier).click();
      await ligne(avantDernier).locator('button[data-action="saisie-geste"]').click();
      await page.locator('[data-confirmation]').waitFor();
      assert.match(await page.locator('[data-confirmation] h4').textContent(), /^Retirer Champ « Salle › Nom » de l'écran \?$/);
      await page.locator('wf-button[data-action="confirmation-valider"]').click();
      await page.waitForFunction((k) => !document.querySelector(`[data-composant="${k}"]`)?.textContent.includes('Salle › Nom'), avantDernier);
      await calme(page);
      assert.equal(onglet().some((c) => c.field?.bind === 'salle.nom'), false);

      // Titre de l'écran.
      await page.locator('[data-proprietes-ecran] > summary').click();
      const titre = page.locator('[data-cle-champ="ecran:reservations:reservation-detail:title"] input');
      await titre.fill('Ma réservation');
      assert.equal(await saisie(page, () => titre.press('Tab')), 200);
      assert.equal(ecran().title, 'Ma réservation');
      await deuxLargeurs(page);

      // Supprimer un écran : confirmé, avec ce qui le cite ; le résumé du module s'ouvre.
      await page.goto(`${studio.adresse}#/modele/ecrans/reservations/gerer-salles/type-salle-list`);
      await page.locator('[data-composants-ecran]').waitFor();
      await calme(page);
      await sansSouris(page);
      await page.locator('[data-modele-ecran-fiche] .studio-actions-fiche [data-menu-actions] summary').click();
      await page.locator('[data-modele-ecran-fiche] .studio-actions-fiche button[data-action="saisie-geste"]').click();
      await page.locator('[data-confirmation]').waitFor();
      assert.match(await page.locator('[data-confirmation]').textContent(), /Supprimer l'écran « .+ » \?/);
      // Confirmation chiffrée : la fonctionnalité qui en fait son point d'entrée le cite.
      assert.match(await page.locator('[data-confirmation-utilise]').textContent(), /^Utilisé par \d+ /);
      await page.locator('wf-button[data-action="confirmation-valider"]').click();
      await page.waitForFunction(() => location.hash === '#/modele/ecrans/reservations');
      await calme(page);
      assert.equal(existsSync(join(dossierBrouillon(dossier), 'modules/reservations/features/gerer-salles/screens/type-salle-list.json')), false);
      assert.deepEqual(problemes, []);
    } finally { await nav.close(); }
  }, { wf: WF });
});

test('navigateur : règles et fonctionnalités sur gestion-salles (créer de la bibliothèque et à développer, paramètre, phrase, supprimer) ; « Proposer un changement » étendu', { skip: raison }, async (t) => {
  const dossier = copie('gestion-salles');
  await avecStudio(dossier, async ({ studio }) => {
    const nav = await navigateur(t);
    if (!nav) return;
    try {
      const { page, problemes } = await nouvellePage(nav);
      const regles = () => lire(dossier, REGLES).rules;
      await page.goto(`${studio.adresse}#/modele/regles/reservations/reserver-salle`);
      await page.locator('[data-proprietes-fonctionnalite]').waitFor();
      await calme(page);
      // Libellé de la fonctionnalité.
      const lf = page.locator('[data-cle-champ="fonctionnalite:reservations:reserver-salle:description"] textarea');
      await lf.fill('Réserver une salle de réunion.');
      assert.equal(await saisie(page, () => lf.press('Tab')), 200);
      assert.equal(lire(dossier, 'modules/reservations/features/reserver-salle/feature.json').description, 'Réserver une salle de réunion.');

      // Créer une règle de la bibliothèque, avec son paramètre en champ : sa fiche s'ouvre.
      const menu = page.locator('[data-modele-fonctionnalite] .studio-actions-fiche [data-menu-actions] summary');
      await sansSouris(page);
      await menu.click();
      await page.locator('button[data-panneau="regle-nouvelle:reserver-salle"]').click();
      const form = page.locator('[data-formulaire="regle-nouvelle:reserver-salle"]');
      await form.locator('[data-nom="usage"] select').selectOption({ label: 'Restreint les données visibles' });
      await calme(page, 200);
      await form.locator('[data-nom="entite"] select').selectOption({ label: 'Réservation' });
      await calme(page, 200);
      await form.locator('[data-nom="sorteRegle"] select').selectOption({ label: 'De la bibliothèque : L\'utilisateur connecté' });
      await calme(page, 200);
      await form.locator('[data-nom="label"] input').fill('Réservations que je demande');
      await form.locator('[data-nom="p_field"] select').selectOption({ label: 'Demandeur' });
      await form.locator('wf-button[data-action="formulaire-enregistrer"]').click();
      await page.waitForFunction(() => location.hash.endsWith('/reserver-salle/reservationsQueJeDemande'));
      await page.locator('[data-proprietes-regle]').waitFor();
      await calme(page);
      assert.deepEqual(regles().reservationsQueJeDemande, { label: 'Réservations que je demande', usage: 'filter', entity: 'Reservation', rule: 'currentUser', with: { field: 'demandeur' } });
      // Fiche de la règle : son paramètre, puis la supprimer (confirmée) : la fiche de la fonctionnalité s'ouvre.
      assert.equal(await saisie(page, () => page.locator('[data-cle-champ="regle:reservations:reservationsQueJeDemande:p:field"] select').selectOption({ label: 'Salle' })), 200);
      assert.deepEqual(regles().reservationsQueJeDemande.with, { field: 'salle' });
      await sansSouris(page);
      await page.locator('[data-modele-regle] .studio-actions-fiche [data-menu-actions] summary').click();
      await page.locator('[data-modele-regle] button[data-action="saisie-geste"]').click();
      await page.locator('[data-confirmation]').waitFor();
      await page.locator('wf-button[data-action="confirmation-valider"]').click();
      await page.waitForFunction(() => location.hash.endsWith('/regles/reservations/reserver-salle'));
      await calme(page);
      assert.equal(regles().reservationsQueJeDemande, undefined);

      // Une règle « à développer » : un texte, un message pour une validation.
      await sansSouris(page);
      await menu.click();
      await page.locator('button[data-panneau="regle-nouvelle:reserver-salle"]').click();
      await form.locator('[data-nom="usage"] select').selectOption({ label: 'Contrôle d\'une saisie, avec un message' });
      await calme(page, 200);
      await form.locator('[data-nom="sorteRegle"] select').selectOption({ label: 'À développer : décrite en langage naturel, écrite par un développeur' });
      await calme(page, 200);
      await form.locator('[data-nom="label"] input').fill('Délai de prévenance');
      await form.locator('[data-nom="nomRegle"] input').fill('delaiPrevenance');
      await form.locator('[data-nom="texte"] textarea').fill('Une réservation se fait au moins deux jours ouvrés avant son début.');
      await form.locator('[data-nom="message"] input').fill('Réservez au moins deux jours à l\'avance');
      await form.locator('wf-button[data-action="formulaire-enregistrer"]').click();
      await page.waitForFunction(() => location.hash.endsWith('/reserver-salle/delaiPrevenance'));
      await calme(page);
      assert.deepEqual(regles().delaiPrevenance, { label: 'Délai de prévenance', usage: 'validation', toImplement: true, description: 'Une réservation se fait au moins deux jours ouvrés avant son début.', message: 'Réservez au moins deux jours à l\'avance' });

      // Phrase guidée d'une règle existante (« statut est VALIDEE ») : changer la valeur.
      await page.goto(`${studio.adresse}#/modele/regles/reservations/valider-reservation/validees`);
      await page.locator('[data-phrase-guidee]').waitFor();
      await calme(page);
      assert.equal(await saisie(page, () => page.locator('[data-cle-champ="regle:reservations:validees:comparaison"] select').selectOption({ label: 'n\'est pas' })), 200);
      assert.deepEqual(lire(dossier, 'modules/reservations/features/valider-reservation/rules.json').rules.validees.expr, { '!=': [{ var: 'statut' }, 'VALIDEE'] });
      // Une expression qui n'est pas une phrase simple reste en lecture.
      await page.goto(`${studio.adresse}#/modele/regles/reservations/reserver-salle/capaciteMax`);
      await page.locator('[data-expression-lecture]').waitFor();

      // Créer une fonctionnalité depuis le résumé du module.
      await page.goto(`${studio.adresse}#/modele/regles/reservations`);
      await page.locator('[data-surface-fonctionnalites]').waitFor();
      await calme(page);
      await page.locator('[data-surface-fonctionnalites] wf-button[data-panneau="fonctionnalite-nouvelle"]').click();
      await page.locator('[data-cle-champ="fonctionnalite-nouvelle:nom"] input').fill('suivre-salles');
      await page.locator('[data-cle-champ="fonctionnalite-nouvelle:label"] input').fill('Suivre les salles');
      await page.locator('[data-formulaire="fonctionnalite-nouvelle"] wf-button[data-action="formulaire-enregistrer"]').click();
      await page.waitForFunction(() => location.hash.endsWith('/regles/reservations/suivre-salles'));
      await calme(page);
      assert.deepEqual(lire(dossier, 'modules/reservations/features/suivre-salles/feature.json').label, 'Suivre les salles');
      assert.ok(lire(dossier, 'modules/reservations/module.json').features.includes('suivre-salles'));
      await deuxLargeurs(page);

      // « Proposer un changement » : fonctionnalité, entité du catalogue ; l'assistant s'ouvre avec l'élément pour cible.
      const proposer = page.locator('[data-modele-fonctionnalite] button[data-action="proposer"]');
      assert.equal(await proposer.getAttribute('aria-label'), 'Proposer un changement : Fonctionnalité Suivre les salles');
      await page.goto(`${studio.adresse}#/modele/objets/rh-socle/Agent`);
      await page.locator('[data-modele-entite="rh-socle:Agent"] button[data-action="proposer"]').click();
      await page.waitForFunction(() => location.hash === '#/assistant');
      await calme(page);
      assert.match(await page.locator('main').textContent(), /Agent/);
      assert.deepEqual(problemes, []);
    } finally { await nav.close(); }
  }, { wf: WF });
});

test('navigateur : page Besoin sur gestion-salles (exigence, liens par la recherche et vers un scénario tenu à l\'écart, délier, hypothèse) ; 1 360 et 390 px', { skip: raison }, async (t) => {
  const dossier = copie('gestion-salles');
  await avecStudio(dossier, async ({ studio }) => {
    const nav = await navigateur(t);
    if (!nav) return;
    try {
      const { page, problemes } = await nouvellePage(nav);
      const besoin = () => lire(dossier, 'requirements.json');
      await page.goto(`${studio.adresse}#/besoin`);
      await page.locator('[data-ajout-exigence]').waitFor();
      await calme(page);
      // Sans besoin décrit : la première exigence le crée.
      await page.locator('[data-ajout-exigence] wf-button').click();
      await page.locator('[data-cle-champ="exigence-nouvelle:texte"] textarea').fill('Un agent réserve une salle de réunion.');
      assert.equal(await saisie(page, () => page.locator('[data-formulaire="exigence-nouvelle"] wf-button[data-action="formulaire-enregistrer"]').click()), 200);
      assert.deepEqual(besoin().requirements, [{ id: 'E1', text: 'Un agent réserve une salle de réunion.' }]);
      await page.locator('[data-exigence="E1"]').waitFor();
      const menu = page.locator('[data-exigence="E1"] [data-menu-actions] summary');
      assert.equal(await menu.getAttribute('aria-label'), 'Actions sur « Exigence E1 »');
      // Lier un élément trouvé par la recherche.
      await menu.click();
      await page.locator('[data-exigence="E1"] button[data-panneau="exigence:E1:element"]').click();
      await page.locator('[data-lier-recherche="E1"] input').fill('Réservation');
      await page.locator('[data-resultats-lier] wf-button').first().waitFor();
      assert.equal(await saisie(page, () => page.locator('[data-resultats-lier] wf-button').first().click()), 200);
      assert.equal(besoin().requirements[0].realizedBy.length, 1);
      // Lier un scénario tenu à l'écart.
      await menu.click();
      await page.locator('[data-exigence="E1"] button[data-panneau="exigence:E1:scenario"]').click();
      const choix = page.locator('[data-formulaire="exigence:E1:scenario"] [data-nom="scenario"] select');
      const libelle = (await choix.locator('option').allTextContents()).find((x) => /tenu à l'écart/.test(x));
      await choix.selectOption({ label: libelle });
      assert.equal(await saisie(page, () => page.locator('[data-formulaire="exigence:E1:scenario"] wf-button[data-action="formulaire-enregistrer"]').click()), 200);
      assert.equal(besoin().requirements[0].verifiedBy.length, 1);
      // Texte et note, puis délier l'élément.
      await menu.click();
      await page.locator('[data-exigence="E1"] button[data-panneau="exigence:E1:texte"]').click();
      const note = page.locator('[data-cle-champ="besoin:E1:note"] input');
      await note.fill('Vu avec le service');
      assert.equal(await saisie(page, () => note.press('Tab')), 200);
      assert.equal(besoin().requirements[0].note, 'Vu avec le service');
      await menu.click();
      await page.locator('[data-exigence="E1"] button[data-panneau="exigence:E1:liens"]').click();
      assert.equal(await saisie(page, () => page.locator('[data-liens-exigence] wf-button[data-action="saisie-envoyer"]').first().click()), 200);
      assert.equal(besoin().requirements[0].realizedBy, undefined);
      // Hypothèse : toujours à confirmer ; confirmer garde sa route.
      await page.locator('wf-tabs[data-onglets="besoin"] [role="tab"]').nth(1).click();
      await page.locator('[data-ajout-hypothese] wf-button').click();
      await page.locator('[data-cle-champ="hypothese-nouvelle:texte"] textarea').fill('Une salle se réserve à l\'heure.');
      assert.equal(await saisie(page, () => page.locator('[data-formulaire="hypothese-nouvelle"] wf-button[data-action="formulaire-enregistrer"]').click()), 200);
      assert.deepEqual(besoin().assumptions, [{ id: 'H1', text: 'Une salle se réserve à l\'heure.', origin: 'analyst', status: 'toConfirm' }]);
      await deuxLargeurs(page);
      assert.deepEqual(problemes, []);
    } finally { await nav.close(); }
  }, { wf: WF });
});

test('navigateur : règle créée depuis la condition d\'une transition et depuis le filtre d\'un accès, sur guichet-epreuve ; « Proposer » sur la matrice transverse', { skip: raison }, async (t) => {
  const dossier = copie('guichet-epreuve');
  await avecStudio(dossier, async ({ studio }) => {
    const nav = await navigateur(t);
    if (!nav) return;
    try {
      const { page, problemes } = await nouvellePage(nav);
      const W = () => lire(dossier, 'modules/acces/features/badge-visiteur/workflow.json');
      const regles = () => lire(dossier, 'modules/acces/features/badge-visiteur/rules.json').rules;
      await page.goto(`${studio.adresse}#/modele/cycles/acces/badge-visiteur/workflow/valider`);
      await page.locator('[data-surface-transition="valider"]').waitFor();
      await calme(page);
      await page.locator('[data-surface-transition] wf-button[data-action="regle-ouvrir"]').click();
      const form = page.locator('[data-formulaire="regle:transition:badge-visiteur:valider"]');
      await form.waitFor();
      await form.locator('[data-nom="label"] input').fill('Demande complète');
      await form.locator('[data-nom="sorteRegle"] select').selectOption({ label: 'À développer : décrite en langage naturel, écrite par un développeur' });
      await calme(page, 200);
      await form.locator('[data-nom="texte"] textarea').fill('Toutes les pièces sont jointes.');
      // Une seule saisie : la règle et la transition qui la prend font une ligne du journal (relecture de l'étape 9).
      assert.deepEqual(await saisies(page, 1, () => form.locator('wf-button[data-action="formulaire-enregistrer"]').click()), [200]);
      assert.equal(regles().demandeComplete.toImplement, true);
      assert.deepEqual(W().transitions.find((x) => x.id === 'valider').when, { rule: 'demandeComplete' });
      assert.equal(new URL(page.url()).hash, '#/modele/cycles/acces/badge-visiteur/workflow/valider', 'la page reste sur la transition');

      // Filtre d'un accès, depuis la matrice du module : la règle se range dans une fonctionnalité choisie.
      await page.goto(`${studio.adresse}#/modele/droits/acces`);
      await page.locator('[data-matrice-modele]').waitFor();
      await calme(page);
      await page.locator('[data-modele-droits-entite] wf-button[data-panneau^="acces:lecteur:"]').first().click();
      const surface = page.locator('[data-surface-acces]');
      await surface.waitFor();
      const [, entite] = (await surface.getAttribute('data-surface-acces')).split(':');
      await surface.locator('wf-button[data-action="regle-ouvrir"]').click();
      const filtre = page.locator(`[data-formulaire="regle:acces:lecteur:${entite}"]`);
      await filtre.waitFor();
      await calme(page);
      await filtre.locator('[data-nom="label"] input').fill('Mes fiches');
      await filtre.locator('[data-nom="sorteRegle"] select').selectOption({ label: 'À développer : décrite en langage naturel, écrite par un développeur' });
      await calme(page, 200);
      await filtre.locator('[data-nom="texte"] textarea').fill('Les fiches dont l\'agent connecté est le demandeur.');
      const fct = await filtre.locator('[data-nom="fonctionnalite"] select').inputValue();
      assert.ok(fct !== undefined);
      assert.deepEqual(await saisies(page, 1, () => filtre.locator('wf-button[data-action="formulaire-enregistrer"]').click()), [200]);
      assert.deepEqual(lire(dossier, 'modules/acces/roles.json').roles.lecteur.entities[entite].filter, { rule: 'mesFiches' });
      assert.ok(await page.locator('[data-surface-acces]').count(), 'la surface de l\'accès reste ouverte');

      // L'écran le plus fourni (46 composants) : un menu d'actions par composant, un panneau ouvert sans débordement.
      await page.goto(`${studio.adresse}#/modele/ecrans/moyens/vol-hotel/vol-hotel-detail`);
      await page.locator('[data-composants-ecran]').waitFor();
      await calme(page);
      const lignes = page.locator('[data-composants-ecran] [data-composant]');
      assert.equal(await lignes.count(), 46);
      assert.equal(await page.locator('[data-composants-ecran] [data-menu-actions] summary[aria-label^="Actions sur « "]').count(), 46);
      const profond = lignes.last();
      await profond.locator(':scope > .studio-composant-tete [data-menu-actions] summary').click();
      await profond.locator('button[data-panneau$=":when"]').click();
      await page.locator('[data-panneau-composant="when"]').waitFor();
      await deuxLargeurs(page);

      // Matrice transverse : un bouton « Proposer un changement » par rôle applicatif.
      await page.goto(`${studio.adresse}#/modele/droits`);
      await page.locator('[data-proposer-roles]').waitFor();
      await calme(page);
      const app = lireJson(join(racine, 'examples/guichet-epreuve/app.json'));
      assert.equal(await page.locator('[data-proposer-roles] button[data-action="proposer"]').count(), Object.keys(app.roles).length);
      await deuxLargeurs(page);
      assert.deepEqual(problemes, []);
    } finally { await nav.close(); }
  }, { wf: WF });
});
