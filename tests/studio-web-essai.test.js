// Studio Web : l'essai d'un projet dans un navigateur (docs/design/maquettes/UX-E/, « Essayer »). Chacun le sien, la
// personne choisie dans l'en-tête, les données remises au départ, le retour à la page d'où l'on venait ; un projet sans
// écran. Demande wf, Playwright et l'interface construite (clients/web/dist). Personnes et projets fictifs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { creerComptes } from '../src/studio-web/comptes.js';
import { ouvrirBanc } from './studio-web/banc.js';

const wf = process.env.DEFAR_WF;
let chromium = null;
try { ({ chromium } = (await import('playwright')).default ?? await import('playwright')); } catch { /* absent : test sauté */ }
const construite = existsSync(new URL('../clients/web/dist/index.html', import.meta.url));
const exige = process.env.DEFAR_NAVIGATEUR === 'obligatoire';

test('essayer : chacun ses données, choisir la personne, remettre au départ, quitter ; projet sans écran', { skip: !exige && (!wf || !chromium || !construite) && 'wf, Playwright ou clients/web/dist absent' }, async () => {
  assert.ok(wf && chromium && construite, 'wf, Playwright et clients/web/dist sont exigés');
  const banc = await ouvrirBanc({ wf, comptes: true });
  const navigateur = await chromium.launch();
  const erreurs = [];
  try {
    for (const n of ['awa', 'moussa']) banc.admettre(n);
    const id = await banc.installer('gestion-salles', { awa: 'concepteur', moussa: 'responsable' }, 'Réservation de salles');
    const { adresse } = banc.config;
    const fiche = `${adresse}/p/${id}/#/modele/objets/reservations/Salle`;
    const entrer = async (n) => {
      const page = await (await navigateur.newContext({ locale: 'fr-FR' })).newPage();
      page.setDefaultTimeout(15000);
      page.on('pageerror', (e) => erreurs.push(e.message));
      page.on('console', (m) => { if (/Content Security Policy|X-Frame-Options/.test(m.text())) erreurs.push(m.text()); });
      await page.goto(`${adresse}/invitation?jeton=${creerComptes(banc.config).inviter(banc.idDe(n)).secret}`);
      for (const libelle of ['Mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(libelle, { exact: true }).fill('trois baobabs au bord');
      await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Enregistrer et entrer' }).click()]);
      return page;
    };
    const essayer = async (page) => { await page.getByRole('button', { name: 'Essayer', exact: true }).click(); await page.waitForURL(/\/__essai/); };
    const app = (page) => page.frameLocator('.essai-cadre');
    const horloge = (page) => app(page).locator('.df-essai-horloge').getAttribute('data-instant');
    const [a, m] = await Promise.all(['awa', 'moussa'].map(entrer));

    // Une saisie encore en cours part avant l'essai, qui la montre.
    await a.goto(fiche);
    await a.waitForFunction(() => document.documentElement.dataset.flux === 'ouvert');
    await a.locator('[data-modele-detail] textarea').first().fill('Salle de réunion du siège.');
    await essayer(a);
    await a.getByRole('heading', { name: 'Essai de Réservation de salles' }).waitFor();
    await a.getByText('Premier brouillon · données fictives').waitFor();
    await app(a).locator('[data-instant]:not([data-instant=""])').waitFor();
    assert.equal(await app(a).getByLabel('Persona courant').count(), 0, 'la personne se choisit dans l\'en-tête seulement');

    await m.goto(`${adresse}/p/${id}/`);
    await essayer(m);
    await app(m).locator('[data-instant]:not([data-instant=""])').waitFor();
    const depart = await horloge(m);
    assert.equal(await horloge(a), depart);
    await app(a).getByRole('button', { name: '+ 1 jour' }).click();
    await app(a).locator(`[data-instant]:not([data-instant="${depart}"])`).waitFor();
    await m.reload();
    await app(m).locator(`[data-instant="${depart}"]`).waitFor();

    await a.getByRole('button', { name: 'Remettre au départ' }).click();
    await a.getByText('Les données d\'essai sont revenues au départ.').waitFor();
    await app(a).locator(`[data-instant="${depart}"]`).waitFor();

    const choix = a.getByLabel('Essayer comme');
    const [premier, second] = await choix.locator('option:not([disabled])').evaluateAll((o) => o.map((x) => ({ id: x.value, nom: x.text })));
    assert.equal(await choix.inputValue(), premier.id);
    await choix.selectOption(second.id);
    await app(a).getByText(second.nom.split(',')[0]).first().waitFor();
    await a.reload();
    await app(a).locator('[data-instant]:not([data-instant=""])').waitFor();
    assert.equal(await choix.inputValue(), second.id, 'gardée le temps de l\'onglet');

    await a.getByRole('button', { name: 'Quitter l\'essai' }).click();
    await a.waitForURL(fiche);
    await a.locator('[data-titre-fiche]').filter({ hasText: 'Salle' }).waitFor();
    await a.goBack();
    await a.getByText('Relancez l\'essai depuis le studio.').waitFor();
    await m.reload();
    await app(m).locator(`[data-instant="${depart}"]`).waitFor();

    // Projet neuf : rien à montrer, et aucun contrôle qui ne servirait à rien.
    await a.goto(`${adresse}/nouveau`);
    await a.getByLabel('Nom du projet').fill('Registre du courrier');
    await a.getByRole('button', { name: 'Créer le projet' }).click();
    await a.getByRole('heading', { name: 'Par où commencer' }).waitFor();
    await essayer(a);
    await a.getByRole('heading', { name: 'Rien à essayer pour l\'instant' }).waitFor();
    assert.deepEqual([await a.locator('.essai-cadre').count(), await a.getByLabel('Essayer comme').count()], [0, 0]);
    await a.getByRole('button', { name: 'Quitter l\'essai' }).click();
    await a.getByRole('heading', { name: 'Par où commencer' }).waitFor();
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); await banc.fermer(); }
});
