// Studio dans un navigateur (Playwright et un clone de wf, sinon ignoré) : conversation avec le moteur
// simulé, vues métier de la proposition, acceptation dans un brouillon, publication ; étapes du brouillon
// et retour en arrière ; vues « écran » et « droits » d'une proposition ; page « Besoin » (scénarios joués,
// hypothèse confirmée) ; flux poussé ; parcours complet sur conges, sans rechargement et sans texte interprété.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { ouvrirSession } from '../src/assistant/outils.js';
import { DEMANDE, DEMANDE_ECRAN_DROITS, OPERATIONS, OPERATIONS_ECRAN_DROITS, PERIMETRE, SCRIPT_ASSISTANT } from './studio-exemple.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const avecNavigateur = playwright && existsSync(join(WF, 'lib', 'wf.js'));
const raison = avecNavigateur ? false : `wf (${WF}) ou Playwright absent`;

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-pages-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = (exemple, nom = exemple) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples', exemple), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};

async function navigateur(t) {
  try { return await playwright.chromium.launch(); } catch (e) { t.skip(`chromium indisponible : ${e.message}`); return null; }
}
function surveiller(page) {
  const problemes = [];
  page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
  page.on('pageerror', (e) => problemes.push(e.message));
  return problemes;
}

test('conversation, vues métier, brouillon et publication', { skip: raison }, async (t) => {
  const dossier = copie('gestion-salles');
  // Une courte attente au début : la page montre la conversation « en cours » et la suit.
  const script = [{ attente: 700 }, ...SCRIPT_ASSISTANT];
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule', optionsMoteur: { script: () => script } });
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = surveiller(page);
    await page.goto(`${studio.adresse}#/assistant`);
    await page.getByText('Votre demande').first().waitFor();
    await page.locator('wf-input[data-conv="demande"] textarea').fill(DEMANDE);
    await page.locator('wf-button[data-action="conv-envoyer"]').click();
    await page.getByText('Conversation c1').waitFor();
    await page.locator('wf-button[data-action="conv-arreter"]').waitFor();
    await page.getByText('Réponse de l\'assistant').waitFor({ timeout: 10000 });
    assert.equal(await page.getByText('Prépare une proposition', { exact: false }).count() > 0, true);
    assert.equal(await page.getByText('L\'assistant vous pose 1 question').count(), 1);
    assert.equal(await page.locator('.wf-broken').count(), 0);

    await page.locator('wf-list').getByText('Proposition p1').click();
    await page.locator('[data-vues-metier]').waitFor();
    assert.equal(await page.locator('[data-vues-metier] wf-flow').count(), 2, 'diagramme avant et après');
    assert.ok(await page.locator('[data-vues-metier] wf-badge', { hasText: 'Ajouté' }).count() >= 1);
    await page.locator('wf-checkbox[data-indice="4"] input').check();
    await page.locator('[data-actions-revue] wf-button[data-action="accepter-brouillon"]').first().click();
    await page.getByText('5 lignes écrites dans le brouillon b1').waitFor();
    assert.ok(!readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8').includes('MotifRejet'), 'rien dans le projet');

    await page.goto(`${studio.adresse}#/brouillon`);
    await page.getByText('Brouillon b1').first().waitFor();
    await page.getByText('Le brouillon est valide').waitFor();
    await page.locator('wf-button[data-action="brouillon-publier"]').click();
    await page.getByText('Brouillon b1 publié dans le projet').waitFor();
    assert.ok(readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8').includes('MotifRejet'));
    assert.equal(await page.getByText('Aucun brouillon ouvert').count(), 1);
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});

test('brouillon : étapes et retour en arrière', { skip: raison }, async (t) => {
  const dossier = copie('gestion-salles', 'gestion-salles-etapes');
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule' });
  const appeler = async (chemin, corps) => (await fetch(studio.base + chemin, { method: 'POST', headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: JSON.stringify(corps) })).json();
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    // Deux étapes : la liste des motifs, puis l'aide du commentaire.
    const p1 = await appeler('/api/propositions', { demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS.slice(0, 2) });
    await appeler(`/api/propositions/${p1.id}/accepter`, { brouillon: true });
    const p2 = await appeler('/api/propositions', { demande: 'Préciser le commentaire', perimetre: [{ module: 'reservations', entite: 'Reservation' }], operations: [OPERATIONS[4]] });
    await appeler(`/api/propositions/${p2.id}/accepter`, {});
    const domaine = join(dossier, '.defar/brouillon/projet/modules/reservations/domain.json');
    assert.match(readFileSync(domaine, 'utf8'), /Obligatoire si le motif/);

    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = surveiller(page);
    await page.goto(`${studio.adresse}#/brouillon`);
    const etapes = page.locator('[data-etapes]');
    await etapes.waitFor();
    assert.match(await etapes.getAttribute('title'), /2 actives/);
    await etapes.locator('wf-timeline').getByText('Étape 2 · proposition').waitFor();
    assert.equal(await etapes.getByText('Préciser le commentaire', { exact: false }).count(), 1);
    assert.equal(await etapes.locator('li.is-current').getByText('Étape 2').count(), 1, 'l\'étape 2 est l\'état actuel');
    await etapes.locator('wf-button[data-action="brouillon-revenir"][data-etape="1"]').click();
    await page.getByText('Brouillon b1 revenu à l\'étape 1').waitFor();
    await page.getByText(`${p2.id} (en attente)`, { exact: false }).first().waitFor();
    assert.doesNotMatch(readFileSync(domaine, 'utf8'), /Obligatoire si le motif/, 'le brouillon a repris l\'état de l\'étape 1');
    assert.match(readFileSync(domaine, 'utf8'), /MotifRejet/);
    await page.locator('[data-etapes] wf-badge', { hasText: 'annulée le' }).waitFor();
    assert.equal(await page.locator('[data-etapes] li.is-current').getByText('Étape 1').count(), 1);
    assert.ok(await page.locator('[data-etapes]').getByText('Retour à l\'étape 1').count() >= 1);

    // La proposition annulée garde sa trace et peut être acceptée de nouveau.
    await page.goto(`${studio.adresse}#/propositions/${p2.id}`);
    await page.getByText('Acceptée puis annulée').waitFor();
    assert.equal(await page.locator('[data-actions-revue] wf-button[data-action="accepter"]').count() >= 1, true);
    assert.equal(await page.locator('.wf-broken').count(), 0);
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});

test('revue : vues « écran » et « droits »', { skip: raison }, async (t) => {
  const dossier = copie('gestion-salles', 'gestion-salles-vues');
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule' });
  const appeler = async (chemin, corps) => (await fetch(studio.base + chemin, { method: 'POST', headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: JSON.stringify(corps) })).json();
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    const p1 = await appeler('/api/propositions', { demande: DEMANDE_ECRAN_DROITS, perimetre: [{ module: 'reservations', fonctionnalite: 'valider-reservation' }], operations: OPERATIONS_ECRAN_DROITS });
    const p2 = await appeler('/api/propositions', { demande: 'Préciser le commentaire', perimetre: [{ module: 'reservations', entite: 'Reservation' }], operations: [OPERATIONS[4]] });
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = surveiller(page);
    await page.goto(`${studio.adresse}#/propositions/${p1.id}`);
    const ecran = page.locator('[data-vue-ecran="reservation-validation"]');
    await ecran.waitFor();
    // Version « après » affichée : le champ ajouté et le bouton renommé, dans un cadre wf-device.
    assert.equal(await ecran.locator('wf-device').count(), 2, 'avant et après');
    const apres = ecran.locator('wf-state[label="Après le changement"]');
    assert.ok(await apres.locator('wf-marker.studio-marque-ajout wf-select').isVisible());
    assert.ok(await apres.locator('wf-marker.studio-marque-modification wf-button', { hasText: 'Confirmer' }).isVisible());
    assert.equal(await ecran.locator('wf-specs li').count(), 3);
    // Version « avant » : le champ retiré, marqué.
    await ecran.locator('[data-versions-ecran] .wf-states-btns button', { hasText: 'Avant' }).click();
    const avant = ecran.locator('wf-state[label="Avant"]');
    assert.ok(await avant.locator('wf-marker.studio-marque-suppression', { hasText: 'Participants' }).isVisible());
    // Droits : la case accordée de la matrice, les cases changées des droits sur Réservation.
    const droits = page.locator('[data-vue-droits="reservations"]');
    assert.equal(await droits.locator('[data-matrice-fonctionnalites] .studio-case-changee').count(), 1);
    assert.equal(await droits.locator('[data-matrice-fonctionnalites] .studio-case-changee', { hasText: 'accordé' }).count(), 1);
    assert.equal(await droits.locator('[data-droits-entite="Reservation"] .studio-case-changee').count(), 2);
    assert.equal(await droits.getByText('avant : création, modification, suppression').count(), 1);
    assert.equal(await page.locator('.wf-broken').count(), 0);

    // Une proposition qui ne touche ni écran ni droit : aucune de ces vues.
    await page.goto(`${studio.adresse}#/propositions/${p2.id}`);
    await page.locator('[data-vue-ecran]').waitFor({ state: 'detached' });
    await page.locator('[data-vues-metier] wf-card', { hasText: 'Réservation' }).first().waitFor();
    assert.equal(await page.locator('[data-vue-ecran], [data-vue-droits]').count(), 0);
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});

test('page « Besoin » : scénarios joués, hypothèse confirmée', { skip: raison }, async (t) => {
  const dossier = copie('conges');
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule' });
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = surveiller(page);
    await page.goto(`${studio.adresse}#/besoin`);
    await page.getByText('Énoncé du besoin').waitFor();
    await page.locator('wf-button[data-action="scenarios-jouer"]').click();
    await page.getByText('Scénarios joués le').waitFor({ timeout: 20000 });
    assert.ok(await page.getByText('26 verts, 0 rouges').count() === 1);
    await page.locator('wf-tab[label^="Hypothèses"]').evaluate((e) => e.closest('wf-tabs').querySelector(`wf-tab[label^="Hypothèses"]`));
    await page.locator('wf-button[data-action="hypothese-confirmer"][data-hypothese="H1"]').evaluate((b) => b.click());
    await page.getByText('Hypothèse H1 confirmée').waitFor();
    assert.match(readFileSync(join(dossier, 'requirements.json'), 'utf8'), /"id": "H1",[^}]*"status": "confirmed"/s);
    assert.equal(await page.locator('.wf-broken').count(), 0);
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});

test('flux poussé : la page suit sans interroger, garde la saisie, se reconnecte', { skip: raison }, async (t) => {
  const dossier = copie('gestion-salles', 'gestion-salles-flux');
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule' });
  const assistant = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true }); // comme le serveur MCP, à part
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = surveiller(page);
    const appels = [];
    page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/')) appels.push(`${r.method()} ${u.pathname}`); });
    await page.goto(`${studio.adresse}#/propositions`);
    await page.locator('html[data-flux="ouvert"]').waitFor();
    assert.ok(appels.includes('POST /api/flux/ticket') && appels.includes('GET /api/flux'));
    assert.equal(await page.locator('html').evaluate(() => performance.getEntriesByType('resource').some((e) => /[?&]jeton=/.test(e.name) && e.name.includes('/api/flux'))), false, 'le jeton n\'est pas dans l\'adresse du flux');

    // Au repos, la page n'interroge plus le serveur.
    appels.length = 0;
    await page.waitForTimeout(2500);
    assert.deepEqual(appels, [], 'aucun appel au repos');

    // Une proposition préparée hors du studio apparaît d'elle-même.
    const p1 = await assistant.proposer({ demande: 'Proposition venue du serveur MCP', perimetre: PERIMETRE, operations: OPERATIONS.slice(0, 2) });
    await page.locator('wf-table').getByText('Proposition venue du serveur MCP').waitFor({ timeout: 5000 });
    assert.ok(await page.locator('wf-sidebar').getAttribute('items').then((x) => x.includes(`Proposition ${p1.id}`)));

    // Une saisie en cours n'est pas écrasée par un événement : le champ garde son texte et le focus.
    await page.goto(`${studio.adresse}#/nouvelle`);
    const champ = page.locator('wf-input[data-champ="demande"] input');
    await champ.click();
    await champ.pressSequentially('Je tape ma demande');
    await assistant.proposer({ demande: 'Autre proposition', perimetre: PERIMETRE, operations: [OPERATIONS[5]] });
    await page.waitForTimeout(800);
    assert.equal(await champ.inputValue(), 'Je tape ma demande');
    assert.equal(await champ.evaluate((e) => document.activeElement === e), true, 'le focus est resté dans le champ');
    await page.locator('wf-heading').first().click(); // le champ perd le focus : la page se met à jour
    await page.waitForFunction(() => document.querySelector('wf-sidebar')?.getAttribute('items')?.includes('Proposition p2'));
    assert.equal(await champ.inputValue(), 'Je tape ma demande', 'la saisie est gardée après la mise à jour');

    // La liaison tombe : repli par interrogation lente (badge), reconnexion, rattrapage de ce qui a changé.
    await page.goto(`${studio.adresse}#/propositions`);
    await page.locator('html[data-flux="ouvert"]').waitFor();
    studio.flux.deconnecter();
    await page.locator('html[data-flux="repli"]').waitFor();
    await page.locator('[data-flux-repli]').waitFor();
    await assistant.proposer({ demande: 'Pendant la coupure', perimetre: PERIMETRE, operations: [OPERATIONS[5]] });
    await page.locator('html[data-flux="ouvert"]').waitFor({ timeout: 5000 });
    await page.locator('wf-table').getByText('Pendant la coupure').waitFor({ timeout: 5000 });
    assert.equal(await page.locator('[data-flux-repli]').count(), 0);
    assert.equal(await page.locator('.wf-broken').count(), 0);
    // Le navigateur signale la connexion coupée : c'est la coupure provoquée plus haut.
    assert.deepEqual(problemes.filter((m) => !/ERR_INCOMPLETE_CHUNKED_ENCODING/.test(m)), []);

    // Arrêt du studio : la page l'apprend (« fin ») et passe en repli.
    await studio.fermer();
    await page.locator('html[data-flux="repli"]').waitFor();
  } finally {
    await nav.close();
    await studio.fermer();
  }
});

test('parcours complet sur conges : demande, deux étapes, retour, publication, sans rechargement', { skip: raison }, async (t) => {
  const dossier = copie('conges', 'conges-parcours');
  // Demandes piégées : tout texte de l'analyste ou de l'IA doit rester du texte dans la page.
  const piege = ' <img src=x onerror="window.__xss=1"> Lien@javascript:window.__xss=2 | **gras**';
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule' });
  const appeler = async (chemin, corps) => (await fetch(studio.base + chemin, { method: 'POST', headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: JSON.stringify(corps) })).json();
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = surveiller(page);
    const aller = (ancre) => page.evaluate((a) => { location.hash = a; }, ancre); // navigation par l'ancre, sans recharger
    await page.goto(`${studio.adresse}#/assistant`);
    await page.locator('html[data-flux="ouvert"]').waitFor();
    let chargements = 0;
    page.on('load', () => { chargements += 1; });
    await page.evaluate(() => { window.__sansRechargement = true; });

    // 1. Demande → proposition p1, suivie par le flux (aucune action de l'analyste après l'envoi).
    await page.locator('wf-input[data-conv="demande"] textarea').fill(`Noter des observations${piege}`);
    await page.locator('wf-button[data-action="conv-envoyer"]').click();
    await page.getByText('Réponse de l\'assistant').waitFor({ timeout: 10000 });
    await page.locator('[data-zone-conversation] wf-list').getByText('Proposition p1').waitFor();

    // 2. Acceptation dans un brouillon : étape 1.
    await page.locator('[data-zone-conversation] wf-list').getByText('Proposition p1').click();
    await page.locator('[data-actions-revue] wf-button[data-action="accepter-brouillon"]').first().click();
    await page.getByText('écrite dans le brouillon b1', { exact: false }).first().waitFor();

    // 3. Seconde demande, sur le brouillon → p2 ; acceptée depuis une autre session (API) pendant que la page
    //    montre le brouillon : la page affiche l'étape 2 d'elle-même.
    await aller('#/assistant');
    await page.locator('wf-input[data-conv="demande"] textarea').fill(`Encore des observations${piege}`);
    await page.locator('wf-button[data-action="conv-envoyer"]').click();
    await page.locator('[data-zone-conversation] wf-list').getByText('Proposition p2').waitFor({ timeout: 10000 });
    await page.getByText('Réponse de l\'assistant').waitFor();
    await aller('#/brouillon');
    const etapes = page.locator('[data-etapes]');
    await etapes.waitFor();
    assert.match(await etapes.getAttribute('title'), /1 active/);
    const acceptation = await appeler('/api/propositions/p2/accepter', {});
    assert.equal(acceptation.etape, 2);
    await page.waitForFunction(() => /2 actives/.test(document.querySelector('[data-etapes]')?.getAttribute('title') ?? ''), null, { timeout: 5000 });
    assert.equal(await etapes.locator('li.is-current').getByText('Étape 2').count(), 1);
    const domaineBrouillon = join(dossier, '.defar/brouillon/projet/modules/conges/domain.json');
    assert.match(readFileSync(domaineBrouillon, 'utf8'), /"observations2"/);

    // 4. Retour à l'étape 1 depuis la page.
    await etapes.locator('wf-button[data-action="brouillon-revenir"][data-etape="1"]').click();
    await page.getByText('Brouillon b1 revenu à l\'étape 1').waitFor();
    await page.locator('[data-etapes] wf-badge', { hasText: 'annulée le' }).waitFor();
    assert.equal(await page.locator('[data-etapes] li.is-current').getByText('Étape 1').count(), 1);
    assert.doesNotMatch(readFileSync(domaineBrouillon, 'utf8'), /"observations2"/);
    assert.match(readFileSync(domaineBrouillon, 'utf8'), /"observations"/);

    // 5. Publication : le projet reçoit l'étape 1 seulement ; p2 repasse en attente avec sa trace.
    await page.locator('wf-button[data-action="brouillon-publier"]').click();
    await page.getByText('Brouillon b1 publié dans le projet').waitFor();
    const domaine = readFileSync(join(dossier, 'modules/conges/domain.json'), 'utf8');
    assert.match(domaine, /"observations"/);
    assert.doesNotMatch(domaine, /"observations2"/);
    await aller('#/propositions/p2');
    await page.getByText('Acceptée puis annulée').waitFor();

    // Toute la suite s'est faite sans recharger la page ; aucun texte n'a été interprété comme du HTML ou un lien.
    assert.equal(chargements, 0);
    assert.equal(await page.evaluate(() => window.__sansRechargement), true);
    for (const ancre of ['#/', '#/propositions', '#/assistant', '#/brouillon', '#/propositions/p1', '#/propositions/p2']) {
      await aller(ancre);
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => window.__xss ?? null), null, `aucun script exécuté (${ancre})`);
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')).filter((h) => /^\s*javascript:/i.test(h))), [], `aucun lien javascript: (${ancre})`);
      assert.equal(await page.locator('.wf-broken').count(), 0);
    }
    assert.ok(await page.getByText('Lien@javascript:window.__xss=2', { exact: false }).count() >= 1, 'la demande piégée s\'affiche comme du texte');
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});
