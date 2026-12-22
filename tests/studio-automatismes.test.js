// Vue « Automatismes » du studio (maquette UX-L5, docs/design/maquettes/UX-A-B-C-L5 ; docs/studio.md, « Automatismes ») :
// fiches d'un traitement, d'un service, d'un numéro et d'une réaction, essai à une date, choix de création ; dans
// Chromium (job « Studio dans un navigateur »), régler, créer, essayer et supprimer sans l'assistant, à 1 440 et 390 px.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { adresseDe, elementDeLAdresse } from '../src/studio/adresses.js';
import { exemplesDuFormat } from '../src/studio/fiche-automatisme.js';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const M = 'fournitures';

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-studio-automatismes-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = (projet, nom) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples', projet), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const avecStudio = async (dossier, f) => {
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule' });
  try {
    await f(async (chemin) => {
      const r = await fetch(`${studio.base}${chemin}`, { headers: { 'x-defar-jeton': studio.jeton } });
      return { status: r.status, corps: await r.json() };
    });
  } finally { await studio.fermer(); }
};
const element = (e) => `/api/modele/element?${new URLSearchParams(e)}`;

test('adresses : numéro, réaction et page d\'ajout, dans les deux sens', () => {
  for (const e of [
    { sorte: 'numero', module: M, entite: 'Demande', nom: 'numero' },
    { sorte: 'reaction', module: M, fonctionnalite: 'commander', nom: 'prevenir' },
    { sorte: 'nouvelAutomatisme', module: M },
    { sorte: 'nouvelAutomatisme' },
  ]) assert.deepEqual({ ...elementDeLAdresse(adresseDe(e)) }, e, adresseDe(e));
});

test('un modèle de numéro : ce qu\'il donne, ou ce qui ne va pas, sans vocabulaire technique', () => {
  assert.deepEqual(exemplesDuFormat('DF-{year}-{month}-{n:4}').exemples.map((x) => x.numero), ['DF-2027-01-0001', 'DF-2027-01-0002', 'DF-2027-02-0001', 'DF-2028-01-0001']);
  for (const [format, attendu] of [['DF', /manque le compteur/], ['{month}-{n}', /Le mois demande l'année/], ['{jour}-{n}', /« \{jour\} » n'est pas reconnu/], ['{n}-{n}', /plusieurs fois/], ['{n:40}', /1 à 12 chiffres/], ['', /Écrivez/]]) {
    assert.match(exemplesDuFormat(format).probleme, attendu, format);
  }
});

test('fiches et essai des projets d\'épreuve', async () => {
  await avecStudio(copie('epreuve-primitives', 'lecture'), async (lire) => {
    const { corps: rappel } = await lire(element({ sorte: 'automatisme', module: M, fonctionnalite: 'commander-fournitures', nom: 'rappel' }));
    assert.deepEqual(rappel.traitement.horaire, { weekly: { day: 'monday', at: '08:00' } });
    assert.deepEqual(rappel.traitement.reactions.map((r) => r.id), ['rappeler-acheteur']);
    assert.deepEqual(rappel.traitement.messages, ['rappel-hebdomadaire']);
    const { corps: service } = await lire(element({ sorte: 'automatisme', module: M, fonctionnalite: 'commander-fournitures', nom: 'fournisseur' }));
    assert.equal(service.service.appels.length, 1);
    assert.deepEqual(service.service.appels[0].echec.map((r) => r.sorte), ['message', 'transition']);
    const { corps: reaction } = await lire(element({ sorte: 'reaction', module: M, fonctionnalite: 'commander-fournitures', nom: 'rappeler-acheteur' }));
    assert.equal(reaction.message.nom, 'rappel-hebdomadaire');
    assert.match(reaction.declencheurs[0].label, /traitement/);
    // L'essai à une date : le brouillon dont la date de besoin est passée ce jour-là, puis aucun avant elle.
    const essai = async (fonctionnalite, nom, date) => (await lire(`/api/automatismes/essai?${new URLSearchParams({ module: M, fonctionnalite, nom, ...(date ? { date } : {}) })}`)).corps;
    const tard = await essai('demander-fournitures', 'classement', '2030-01-01');
    assert.ok(tard.retenus.total > 0);
    assert.equal(tard.passages.length, 3);
    assert.equal((await essai('demander-fournitures', 'classement', '2020-01-01')).retenus.total, 0);
    const lundi = await essai('commander-fournitures', 'rappel', '2027-03-02');
    assert.match(lundi.passage, /^lundi 8 mars 2027, 8 h$/);
    assert.equal(lundi.retenus, null);
    assert.equal((await lire(`/api/automatismes/essai?module=${M}&fonctionnalite=commander-fournitures&nom=rappel&date=demain`)).status, 400);
    assert.equal((await lire(`/api/automatismes/essai?module=${M}&nom=inconnu`)).status, 404);
  });
  await avecStudio(copie('epreuve-documents', 'numeros'), async (lire) => {
    const { corps: index } = await lire('/api/modele/index');
    const m = index.modules.find((x) => x.numeros);
    assert.deepEqual(m.numeros.map((n) => n.nom), ['inventaire', 'numero']);
    const { corps: fiche } = await lire(element({ sorte: 'numero', module: m.nom, entite: 'DemandeSortie', nom: 'numero' }));
    assert.deepEqual(fiche.attributions.map((t) => t.id), ['soumettre']);
    assert.match(fiche.phrase, /à la fin de « Soumettre »/);
    assert.equal((await lire(element({ sorte: 'numero', module: m.nom, entite: 'DemandeSortie', nom: 'objet' }))).status, 404);
  });
});

// ---- Navigateur ---------------------------------------------------------------------------------------------------

const EXIGE = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* pas de navigateur */ }
const cheminWf = [process.env.DEFAR_WF, join(racine, '..', 'wf')].find((c) => c && existsSync(join(c, 'lib/wf.js')));
const raison = !playwright ? 'Playwright absent' : !cheminWf ? 'clone de wf absent' : null;
if (raison && EXIGE) test('navigateur obligatoire', () => assert.fail(raison));
const options = { skip: EXIGE ? false : raison ?? false, timeout: 180_000 };

async function avecPage(dossier, f) {
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule', wf: cheminWf });
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(15_000);
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    // Une suppression refusée est d'abord jouée à blanc : le serveur répond 400, et la confirmation dit pourquoi.
    page.on('console', (m) => { if (m.type() === 'error' && !/status of 400/.test(m.text())) erreurs.push(m.text()); });
    const champ = (nom) => page.locator(`[data-nom="${nom}"] :is(input, select, textarea)`);
    const choisir = async (nom, texte) => champ(nom).selectOption({ label: texte });
    const bouton = (texte) => page.locator('main, .wf-layout-main').first().getByRole('button', { name: texte, exact: true });
    const enregistre = (texte) => page.locator('[data-statut-saisie]', { hasText: texte }).first().waitFor();
    const debordement = async (ou) => {
      for (const largeur of [390, 1440]) {
        await page.setViewportSize({ width: largeur, height: 1000 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${ou} : débordement à ${largeur} px`);
      }
    };
    const aller = async (e) => { await page.goto(`${studio.adresse}${adresseDe(e)}`); };
    await f({ page, champ, choisir, bouton, enregistre, debordement, aller, adresse: studio.adresse });
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); await studio.fermer(); }
}
const lireBrouillon = (dossier, fichier) => JSON.parse(readFileSync(join(dossier, '.defar/brouillon/projet', fichier), 'utf8'));

test('navigateur : régler, essayer et supprimer un traitement, un service et une réaction', options, async () => {
  const dossier = copie('epreuve-primitives', 'regler');
  await avecPage(dossier, async ({ page, champ, choisir, bouton, enregistre, debordement, aller }) => {
    await aller({ sorte: 'automatisme', module: M, fonctionnalite: 'demander-fournitures', nom: 'classement' });
    await page.locator('.studio-passages li').nth(2).waitFor();
    assert.deepEqual(await page.locator('[data-colonne="automatismes"] [data-groupe]').evaluateAll((gs) => gs.map((g) => g.dataset.groupe)), ['job', 'service']);
    await page.locator('[data-date-essai] input').fill('2020-01-01');
    await page.locator('[data-resultat-essai]', { hasText: 'aucun enregistrement concerné' }).waitFor();
    await debordement('traitement');
    await choisir('frequence', 'Chaque mois');
    await choisir('jourDuMois', 'Dernier jour du mois');
    await champ('heure').fill('25 h');
    await bouton('Enregistrer l\'horaire').click();
    await page.locator('[data-statut-formulaire]', { hasText: 'Écrivez l\'heure' }).waitFor();
    await champ('heure').fill('6 h 30');
    await bouton('Enregistrer l\'horaire').click();
    await page.locator('[data-phrase]', { hasText: 'Le dernier jour de chaque mois à 06:30' }).waitFor();
    await enregistre('Enregistré dans le brouillon');

    await aller({ sorte: 'automatisme', module: M, fonctionnalite: 'commander-fournitures', nom: 'fournisseur' });
    await page.locator('[data-frise-essais] li').nth(6).waitFor();
    await choisir('tentatives', '2 fois');
    await page.waitForFunction(() => document.querySelectorAll('[data-frise-essais] li').length === 4);
    await page.locator('[data-formulaire] wf-button[primary] button').click();
    await enregistre('Enregistré dans le brouillon');
    await page.locator('[data-reponse-service]').getByText('Demande refusée').click();
    await page.locator('[data-suites]', { hasText: 'le service a répondu non' }).waitFor();
    await bouton('Supprimer').click();
    await page.locator('[data-confirmation] wf-alert', { hasText: 'Passer la commande au fournisseur' }).waitFor();
    assert.equal(await page.locator('[data-confirmation] [data-action="confirmation-valider"]').count(), 0);
    await debordement('service');

    await aller({ sorte: 'reaction', module: M, fonctionnalite: 'commander-fournitures', nom: 'rappeler-acheteur' });
    await champ('objet').fill('Demandes en attente');
    await bouton('Enregistrer le message').click();
    await enregistre('Enregistré dans le brouillon');
    await debordement('réaction');

    await aller({ sorte: 'automatisme', module: M, fonctionnalite: 'commander-fournitures', nom: 'rappel' });
    await bouton('Supprimer').click();
    await page.locator('[data-confirmation-note]', { hasText: 'Rappeler à l\'acheteur' }).waitFor();
    await page.locator('[data-confirmation] [data-action="confirmation-valider"] button').click();
    await page.locator('[data-resume-module]').waitFor();
    await enregistre('Enregistré dans le brouillon');
  });
  const classement = lireBrouillon(dossier, `modules/${M}/features/demander-fournitures/classement.json`);
  assert.deepEqual(classement.schedule, { monthly: { day: 'last', at: '06:30' } });
  assert.equal(classement.forEach.filter, 'brouillonsPerimes');
  assert.equal(lireBrouillon(dossier, `modules/${M}/features/commander-fournitures/fournisseur.json`).retries, 2);
  assert.equal(existsSync(join(dossier, '.defar/brouillon/projet', `modules/${M}/features/commander-fournitures/rappel.json`)), false);
  assert.equal(lireBrouillon(dossier, `modules/${M}/events.json`).events.RappelHebdomadaire, undefined);
  assert.equal(lireBrouillon(dossier, `modules/${M}/notifications.json`).notifications['rappel-hebdomadaire'], undefined);
});

test('navigateur : d\'un projet sans automatisme à un traitement et un numéro, sans l\'assistant', options, async () => {
  const dossier = copie('gestion-salles', 'creer');
  await avecPage(dossier, async ({ page, champ, choisir, bouton, enregistre, debordement, adresse }) => {
    await page.goto(`${adresse}#/modele/automatismes`);
    await page.locator('[data-aucun-automatisme] [data-ajouter-automatisme]').click();
    // La planification n'est pas au projet : l'activer est un geste à part.
    await page.locator('[data-capacite-absente] button', { hasText: 'Activer dans le brouillon' }).click();
    await champ('nom').fill('Rappeler les réservations');
    await debordement('ajout');
    await champ('objetMessage').fill('Des réservations vous attendent');
    await champ('role').selectOption({ index: 1 });
    await bouton('Créer et régler').click();
    await page.locator('[data-modele-automatisme="reservations:reserver-salle:rappeler-les-reservations"]').waitFor();
    await enregistre('Enregistré dans le brouillon');
    await page.locator('.studio-passages li').nth(2).waitFor();
    assert.match(await page.locator('.studio-passages li').first().innerText(), /, 8 h$/);

    await page.locator('[data-ajouter-automatisme]').first().click();
    await page.locator('[data-action="automatisme-sorte"][data-sorte="numero"]').click();
    await champ('nom').fill('Numéro de réservation');
    await choisir('objet', 'Réservation');
    await champ('format').fill('R-{month}-');
    await page.locator('[data-format-refuse]').waitFor();
    await champ('format').fill('R-');
    for (const morceau of ['L\'année', 'Le compteur, 4 chiffres']) await bouton(morceau).click();
    await page.locator('[data-apercu-numero]', { hasText: 'R-20270001' }).waitFor();
    await bouton('Créer et régler').click();
    await page.locator('[data-modele-numero="reservations:Reservation:numeroDeReservation"]').waitFor();
    await enregistre('Enregistré dans le brouillon');
    const moments = await champ('moment').locator('option').allInnerTexts();
    assert.equal(moments[0], 'Dès la création');
    await champ('moment').selectOption({ index: 1 });
    await bouton('Enregistrer').click();
    await page.locator('[data-phrase]', { hasText: 'à la fin de' }).waitFor();
    await bouton('Retirer').click();
    await page.locator('[data-confirmation] wf-alert', { hasText: 'Dès la création' }).waitFor();
    await debordement('numéro');
  });
  const m = 'modules/reservations';
  assert.equal(lireBrouillon(dossier, `${m}/domain.json`).entities.Reservation.attributes.numeroDeReservation.sequence.format, 'R-{year}{n:4}');
  assert.deepEqual(lireBrouillon(dossier, `${m}/features/reserver-salle/rappeler-les-reservations.json`).schedule, { daily: '08:00' });
});
