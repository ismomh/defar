// Vue « Scénarios » du studio (docs/conception-ecrans-scenarios.md, sections 6 et 7, étape 7), dans Chromium : lire,
// jouer, vert, rouge, « à jouer de nouveau », panne, long scénario replié, modèle en erreur, jeu d'essai sans personne,
// page Besoin sans l'onglet ; et par l'API : un scénario tenu à l'écart reste inconnu de l'assistant.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirSession } from '../src/assistant/outils.js';
import { creerOutils, executerOutil } from '../src/assistant/outils-mcp.js';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const raison = (playwright && existsSync(join(WF, 'lib', 'wf.js'))) || obligatoire ? false : `wf (${WF}) ou Playwright absent`;
const SCENARIOS = 'modules/reservations/features/reserver-salle/scenarios.json';
const DOMAINE = 'modules/reservations/domain.json';

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-scenarios-')); });
after(() => rmSync(temporaire, { recursive: true, force: true }));
const copie = (exemple, nom) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples', exemple), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const reecrire = (dossier, fichier, f) => {
  const doc = JSON.parse(readFileSync(join(dossier, fichier), 'utf8'));
  f(doc);
  writeFileSync(join(dossier, fichier), `${JSON.stringify(doc, null, 2)}\n`);
};

test('un scénario tenu à l\'écart est inconnu de l\'assistant, exactement comme un nom qui n\'existe pas', async () => {
  const session = ouvrirSession(copie('gestion-salles', 'assistant'), { catalogue: CATALOGUE, enregistrer: true });
  const outils = creerOutils(session, { decision: false });
  const lire = (nom) => executerOutil(outils, 'element_lire', { sorte: 'scenario', module: 'reservations', fonctionnalite: 'reserver-salle', nom });
  assert.equal((await lire('reservation-nominale')).erreur, false);
  const [cache, absent] = [await lire('creneaux-qui-se-suivent'), await lire('nom-invente')];
  assert.equal(cache.erreur, true);
  assert.equal(cache.texte.replaceAll('creneaux-qui-se-suivent', 'X'), absent.texte.replaceAll('nom-invente', 'X'));
});

describe('dans le navigateur', { skip: raison }, () => {
  let nav;
  before(async () => { nav = await playwright.chromium.launch(); });
  after(() => nav?.close());

  const ouvrir = async (dossier, adresse, options = {}) => {
    const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF });
    const page = await nav.newPage({ viewport: { width: 1440, height: 950 }, ...options });
    page.setDefaultTimeout(8000);
    const problemes = [];
    page.on('pageerror', (e) => problemes.push(e.message));
    await page.goto(`${studio.adresse}${adresse}`);
    await page.locator('.studio-fiche').first().waitFor();
    return { studio, page, problemes, fermer: async () => { await page.close(); await studio.fermer(); } };
  };
  const etat = (page) => page.locator('.studio-scenario-tete .studio-scenario-etat').textContent();
  const jouer = async (page) => {
    await page.locator('.studio-scenario [data-action="scenario-jouer"]').click();
    await page.locator('.studio-scenario [data-action="scenario-jouer"]', { hasText: 'Rejouer' }).waitFor();
  };

  test('lire, jouer, vert, à jouer de nouveau, puis rouge avec ce qui a été obtenu', { timeout: 120000 }, async () => {
    const dossier = copie('gestion-salles', 'jouer');
    const { page, problemes, fermer } = await ouvrir(dossier, '#/modele/scenarios');
    try {
      assert.equal(await page.locator('[data-compte-scenarios="non-joue"] .studio-nombre').textContent(), '23');
      await page.locator('[data-etat-scenario]', { hasText: 'Une réservation soumise est validée' }).click();
      await page.locator('.studio-scenario').waitFor();
      assert.equal(await etat(page), 'Non joué');
      assert.equal(await page.locator('[data-etape-scenario]').count(), 4);
      assert.doesNotMatch(await page.locator('.studio-scenario').textContent(), /[{}]|undefined/);
      await jouer(page);
      assert.equal(await etat(page), 'Vert');
      assert.equal(await page.locator('.studio-scenario-mot:not(.est-vert)').count(), 0);
      assert.equal(await page.locator('[data-etat-scenario="vert"]').count(), 1);

      // Le scénario change sur le disque : l'ancien résultat n'est plus montré comme vrai.
      reecrire(dossier, SCENARIOS, (d) => { d.scenarios[0].steps[1].expect.values.statut = 'VALIDEE'; });
      await page.reload();
      await page.locator('[data-passage-perime]').waitFor();
      assert.match(await page.locator('[data-passage-perime]').textContent(), /Dernier passage : vert/);
      assert.equal(await page.locator('[data-etape-scenario].est-vert').count(), 0);

      await jouer(page);
      assert.equal(await etat(page), 'Rouge à l\'étape 2');
      const rouge = page.locator('[data-etape-scenario="2"].est-rouge');
      assert.match(await rouge.textContent(), /Statut : Validée obtenu : Soumise/);
      await rouge.locator('[data-echec-etape] a', { hasText: 'Ouvrir' }).click();
      await page.waitForFunction(() => location.hash.startsWith('#/modele/cycles/'));
      await page.goBack();

      // Le modèle devient faux : rien ne se joue, et la page dit où regarder.
      reecrire(dossier, DOMAINE, (d) => { d.entities.Reservation.relations.salle.target = 'Inconnue'; });
      await page.reload();
      await page.locator('[data-scenario-bloque]').waitFor();
      assert.equal(await page.locator('.studio-scenario [data-action="scenario-jouer"] button, .studio-scenario button[data-action="scenario-jouer"]').first().isDisabled(), true);
      assert.deepEqual(problemes, []);
    } finally { await fermer(); }
  });

  test('un passage qui s\'arrête n\'est pas un résultat ; le précédent reste', { timeout: 60000 }, async () => {
    const { page, fermer } = await ouvrir(copie('gestion-salles', 'panne'), '#/modele/scenarios/reservations/reserver-salle/reservation-nominale');
    try {
      await jouer(page);
      await page.route('**/api/scenarios/jouer', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Erreur interne du studio"}' }));
      await page.locator('.studio-scenario [data-action="scenario-jouer"]').click();
      await page.locator('[data-passage-arrete]').waitFor();
      assert.match(await page.locator('[data-passage-arrete]').textContent(), /Vos étapes sont enregistrées, et aucun résultat n'a été gardé/);
      assert.equal(await etat(page), 'Vert');
    } finally { await fermer(); }
  });

  test('vingt-quatre étapes : repliées une à une, dépliées d\'un geste ; rien ne déborde sur un téléphone', { timeout: 60000 }, async () => {
    const { page, problemes, fermer } = await ouvrir(copie('suivi-achats', 'long'), '#/modele/scenarios/budget/suivre-budget/gestion-du-budget', { viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
    try {
      await jouer(page);
      assert.equal(await page.locator('[data-etape-scenario].est-vert').count(), 24);
      assert.equal(await page.locator('[data-etapes-scenario] details[open]').count(), 0);
      await page.locator('[data-action="scenario-deplier"]').click();
      assert.equal(await page.locator('[data-etapes-scenario] details:not([data-menu-actions]):not([open])').count(), 0);
      // « Tout déplier » n'ouvre pas les menus d'actions des étapes, qui déborderaient de l'écran.
      assert.equal(await page.locator('[data-etapes-scenario] [data-menu-actions][open]').count(), 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.deepEqual(problemes, []);
    } finally { await fermer(); }
  });

  test('tout jouer depuis le bilan ; tenu à l\'écart ; page Besoin sans onglet « Scénarios »', { timeout: 90000 }, async () => {
    const { page, problemes, fermer } = await ouvrir(copie('gestion-salles', 'bilan'), '#/modele/scenarios');
    try {
      await page.locator('[data-action="scenarios-jouer"]').click();
      await page.locator('[data-action="scenarios-jouer"]', { hasText: 'Tout rejouer' }).waitFor();
      assert.equal(await page.locator('[data-compte-scenarios="vert"] .studio-nombre').textContent(), '23');
      await page.locator('[data-etat-scenario]', { hasText: 'Deux créneaux qui se suivent' }).click();
      await page.locator('[data-scenario-tenu]').waitFor();
      assert.equal(await page.locator('.studio-scenario [data-action="proposer-changement"]').count(), 0);
      await page.goto(`${page.url().split('#')[0]}#/besoin`);
      await page.locator('[data-vers-scenarios] , a[href="#/modele/scenarios"][data-vers-scenarios]').first().waitFor();
      assert.equal(await page.locator('wf-tab[label^="Scénarios"]').count(), 0);
      assert.deepEqual(problemes, []);
    } finally { await fermer(); }
  });

  // ---- Écrire (étape 8)

  const choisir = (page, form, nom, libelle) => page.locator(`[data-formulaire="${form}"] [data-nom="${nom}"] select`).selectOption({ label: libelle });
  const remplir = (page, form, nom, texte) => page.locator(`[data-formulaire="${form}"] [data-nom="${nom}"] :is(input, textarea)`).fill(texte);
  const deplier = (page, form, groupe) => page.locator(`[data-groupe-etape="${form}:${groupe}"]`).evaluate((d) => { d.open = true; });
  const enregistrer = async (page, form) => {
    const attente = page.waitForResponse((r) => r.url().endsWith('/api/saisies'));
    await page.locator(`[data-formulaire="${form}"] [data-action="formulaire-enregistrer"]`).click();
    assert.equal((await attente).status(), 200);
    await page.locator(`[data-formulaire="${form}"]`).waitFor({ state: 'detached' });
  };
  const menu = async (page, cle, libelle) => {
    await page.locator(`[data-menu-actions="${cle}"] > summary`).click();
    await page.locator(`[data-menu-actions="${cle}"] button`, { hasText: libelle }).click();
  };
  const lireScenarios = (dossier, module = 'reservations', f = 'reserver-salle') => JSON.parse(readFileSync(join(dossier, '.defar/brouillon/projet/modules', module, 'features', f, 'scenarios.json'), 'utf8')).scenarios;

  test('écrire un scénario sans JSON : première étape, suite, passage, constats, correction, copie, suppression', { timeout: 180000 }, async () => {
    const dossier = copie('gestion-salles', 'ecrire');
    const { page, problemes, fermer } = await ouvrir(dossier, '#/modele/scenarios?nouveau=reservations/reserver-salle');
    try {
      const n = 'scenario-nouveau';
      await page.locator(`[data-formulaire="${n}"]`).waitFor();
      // Sans titre, rien ne part.
      await page.locator(`[data-formulaire="${n}"] [data-action="formulaire-enregistrer"]`).click();
      assert.match(await page.locator('[data-statut-formulaire]').textContent(), /Corrigez/);
      await remplir(page, n, 'titre', 'Awa réserve la salle Baobab');
      await remplir(page, n, 'nom', 'Réunion Awa');
      await remplir(page, n, 'v_Reservation_objet', 'Point du lundi');
      await choisir(page, n, 'v_Reservation_salle', 'Baobab');
      await remplir(page, n, 'v_Reservation_debut', '2027-02-01T09:00');
      await remplir(page, n, 'v_Reservation_participants', '8');
      await page.locator(`[data-formulaire="${n}"] [data-action="formulaire-enregistrer"]`).click();
      await page.waitForFunction(() => location.hash === '#/modele/scenarios/reservations/reserver-salle/awa-reserve-la-salle-baobab');
      await page.locator('.studio-scenario').waitFor();
      const ecrit = () => lireScenarios(dossier).find((s) => s.id === 'awa-reserve-la-salle-baobab');
      assert.deepEqual(ecrit(), { id: 'awa-reserve-la-salle-baobab', label: 'Awa réserve la salle Baobab', steps: [{ as: 'awa', create: 'Reservation', name: 'reunion-awa', with: { objet: 'Point du lundi', debut: '2027-02-01T09:00', participants: 8, salle: 'Baobab' } }] });

      // La fin manque : l'application refuse, et l'étape se corrige sur place.
      await jouer(page);
      assert.equal(await etat(page), 'Rouge à l\'étape 1');
      assert.match(await page.locator('[data-echec-etape]').textContent(), /L'application a refusé/);
      await page.locator('[data-echec-etape] [data-panneau="etape:0"]').click();
      await remplir(page, 'etape:0', 'v_Reservation_fin', '2027-02-01T10:00');
      await enregistrer(page, 'etape:0');

      // Deuxième étape : l'action sur l'enregistrement créé, et qui doit décider.
      await page.locator('[data-panneau="etape-apres:0"]').last().click();
      const e = 'etape-apres:0';
      assert.equal(await page.locator(`[data-formulaire="${e}"] [data-nom="cible"] select option:checked`).textContent(), 'reunion awa (Réservation, étape 1)');
      await choisir(page, e, 'transition', 'Soumettre');
      await deplier(page, e, 'attendu-decision');
      await choisir(page, e, 'decideurs', 'Exactement ces personnes');
      await page.locator(`[data-formulaire="${e}"] fieldset`, { hasText: 'et personne d\'autre' }).getByLabel('Moussa Fall').check();
      assert.equal(await page.locator(`[data-formulaire="${e}"] [data-nom="transition"] select option:checked`).textContent(), 'Soumettre', 'le choix est gardé quand le formulaire se redessine');
      await enregistrer(page, e);
      assert.deepEqual(ecrit().steps[1], { as: 'awa', transition: 'soumettre', on: 'reunion-awa', expect: { awaiting: ['moussa'] } });

      // Vert ; un constat coché devient une attente, les autres non.
      await jouer(page);
      assert.equal(await etat(page), 'Vert');
      await page.locator('[data-panneau="constats:1"]').click();
      assert.equal(await page.locator('[data-formulaire="constats:1"] input:checked').count(), 0);
      await page.locator('[data-formulaire="constats:1"]').getByLabel('Statut : Soumise').check();
      await enregistrer(page, 'constats:1');
      assert.deepEqual(ecrit().steps[1].expect, { awaiting: ['moussa'], values: { statut: 'SOUMISE' } });

      // L'étape 2 se sert de l'étape 1 : elle ne passe pas avant elle, et la retirer se confirme.
      await menu(page, 'etape:1', 'Monter');
      await page.waitForFunction(() => /doit rester après/.test(document.querySelector('[data-statut-saisie]')?.textContent ?? ''));
      await menu(page, 'etape:1', 'Retirer');
      await page.locator('[data-confirmation="etape:1"]').waitFor();
      await page.locator('[data-action="confirmation-annuler"]').click();

      // Copie tenue à l'écart, puis supprimée.
      await menu(page, 'scenario:awa-reserve-la-salle-baobab', 'Dupliquer');
      await page.locator('[data-formulaire="scenario-copie"] [data-action="formulaire-enregistrer"]').click();
      await page.waitForFunction(() => location.hash.endsWith('/awa-reserve-la-salle-baobab-copie'));
      await menu(page, 'scenario:awa-reserve-la-salle-baobab-copie', 'Tenir à l\'écart');
      assert.match(await page.locator('[data-confirmation-note]').textContent(), /a pu lire ce scénario/);
      await page.locator('[data-action="confirmation-valider"]').click();
      await page.locator('[data-scenario-tenu]').waitFor();
      await menu(page, 'scenario:awa-reserve-la-salle-baobab-copie', 'Supprimer');
      await page.locator('[data-action="confirmation-valider"]').click();
      await page.waitForFunction(() => location.hash === '#/modele/scenarios');
      assert.ok(!lireScenarios(dossier).some((s) => s.id.endsWith('-copie')));
      assert.deepEqual(problemes, []);
    } finally { await fermer(); }
  });

  test('supprimer un scénario qui vérifie une exigence retire aussi le lien, en une seule saisie', { timeout: 60000 }, async () => {
    const dossier = copie('conges', 'supprimer');
    const besoin = JSON.parse(readFileSync(join(dossier, 'requirements.json'), 'utf8')).requirements.find((x) => x.verifiedBy?.length);
    const [module, id] = besoin.verifiedBy[0].split(':');
    const { page, fermer } = await ouvrir(dossier, `#/modele/scenarios/${module}/saisir-demandes/${id}`);
    try {
      await menu(page, `scenario:${id}`, 'Supprimer');
      assert.match(await page.locator('[data-confirmation-note]').textContent(), new RegExp(`Il vérifie .*${besoin.id}`));
      await page.locator('[data-action="confirmation-valider"]').click();
      await page.waitForFunction(() => location.hash === '#/modele/scenarios');
      const apres = JSON.parse(readFileSync(join(dossier, '.defar/brouillon/projet/requirements.json'), 'utf8'));
      assert.ok(!JSON.stringify(apres.requirements).includes(`"${besoin.verifiedBy[0]}"`));
    } finally { await fermer(); }
  });
});
