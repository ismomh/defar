// Studio Web : import d'un projet exporté (docs/design/maquettes/UX-E/), dans un navigateur : contrôle avant tout,
// projet neuf, puis brouillon en différences dans un projet présent. Personnes et projets fictifs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { creerComptes } from '../src/studio-web/comptes.js';
import { libWfLocale } from '../src/studio/serveur.js';
import { archivesDEssai } from './studio-web/archives.js';
import { ouvrirBanc } from './studio-web/banc.js';

const exige = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const wf = libWfLocale(process.env.DEFAR_WF) ? process.env.DEFAR_WF : null;
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* absent */ }

test('importer un projet neuf, puis dans un projet présent : rien avant l\'accord', { skip: !exige && (!wf || !chromium) && 'wf ou Playwright absent' }, async () => {
  assert.ok(wf && chromium, 'wf et Playwright sont exigés');
  const banc = await ouvrirBanc({ wf, comptes: true, organisation: false, limites: { tailleProjet: 2 } });
  const navigateur = await chromium.launch();
  const erreurs = [];
  try {
    for (const nom of ['Awa Exemple', 'Moussa Exemple']) banc.registre.admettre({ identifiant: `${nom.split(' ')[0].toLowerCase()}@exemple.test`, nom });
    const id = await banc.installer('gestion-salles', { awa: 'responsable', moussa: 'concepteur' }, 'Réservation de salles');
    const { adresse } = banc.config;
    const fichiers = archivesDEssai();
    const [page, moussa] = await Promise.all(['awa', 'moussa'].map(async (nom) => {
      const p = await (await navigateur.newContext({ locale: 'fr-FR' })).newPage();
      p.setDefaultTimeout(15000);
      p.on('pageerror', (e) => erreurs.push(e.message));
      p.on('console', (e) => { if (e.type() === 'error' && /Content Security/.test(e.text())) erreurs.push(e.text()); });
      await p.goto(`${adresse}/invitation?jeton=${creerComptes(banc.config).inviter(banc.idDe(nom)).secret}`);
      for (const libelle of ['Mot de passe', 'Le même, une deuxième fois']) await p.getByLabel(libelle, { exact: true }).fill('trois baobabs au bord');
      await Promise.all([p.waitForNavigation(), p.getByRole('button', { name: 'Enregistrer et entrer' }).click()]);
      return p;
    }));
    const deposer = (f) => page.locator('input[type="file"]').setInputFiles({ name: f.nom, mimeType: 'application/zip', buffer: f.octets });
    const titre = (nom) => page.getByRole('heading', { name: nom }).waitFor();
    const projets = () => readdirSync(join(banc.donnees, 'projets'));

    // Projet neuf : chaque refus dit quoi faire, et rien n'est créé.
    await page.goto(`${adresse}/nouveau`);
    const creer = page.getByRole('button', { name: 'Créer le projet' });
    assert.ok(await creer.isEnabled());
    await page.getByLabel('Importer un projet exporté').check();
    assert.ok(await creer.isDisabled());
    for (const [f, attendu, detail] of [
      [{ nom: 'photos.zip', octets: Buffer.alloc(3 * 1024 * 1024) }, 'Le fichier est trop gros', 'Il fait 3 Mo ; le studio accepte 2 Mo au plus.'],
      [{ nom: 'notes.zip', octets: Buffer.from('pas une archive') }, 'Ce n\'est pas un projet exporté', 'puis « Exporter »'],
      [fichiers.code, 'Le fichier contient du code', 'Durée d\'une visite'],
      [fichiers.module, 'Un module manque dans ce studio', 'controle-d-acces, version ^1.2'],
    ]) {
      await deposer(f);
      await titre(attendu);
      await page.getByText(detail).waitFor();
      await page.getByText('Rien n\'a été créé.').waitFor();
      assert.ok(await creer.isDisabled(), attendu);
      await page.getByRole('button', { name: 'Choisir un autre fichier' }).click();
      assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Choisir un fichier');
    }
    await deposer(fichiers.accepte);
    await page.getByRole('button', { name: 'Changer de fichier' }).click();
    assert.equal(await page.getByLabel('Nom du projet').inputValue(), '', 'le nom proposé part avec le fichier');
    await deposer(fichiers.accepte);
    await titre('Ce fichier peut être importé');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Ce fichier peut être importé', 'le résultat prend la main au clavier et au lecteur d\'écran');
    await page.getByText('du 19/12/2026, « Précise l\'étage des salles »').waitFor();
    assert.equal(await page.getByLabel('Nom du projet').inputValue(), 'Gestion des salles');
    assert.deepEqual(projets(), [id]);
    await page.getByLabel('Nom du projet').fill('Salles de l\'annexe');
    await creer.click();
    await titre('Par où commencer');
    assert.match(page.url(), /\/p\/salles-de-l-annexe\//);
    await page.getByText('Le contenu du fichier importé est copié dans votre brouillon.').waitFor();

    // Projet présent : depuis « Versions », ce qui changerait, puis un brouillon.
    await page.goto(`${adresse}/p/${id}/#/versions`);
    await page.getByRole('link', { name: 'Importer dans ce projet…' }).click();
    await titre('Importer dans Réservation de salles');
    await deposer(fichiers.code);
    await page.getByText('Votre projet n\'a pas changé.').waitFor();
    await page.getByRole('button', { name: 'Choisir un autre fichier' }).click();
    await deposer(fichiers.accepte);
    await titre('Ce qui changerait dans Réservation de salles');
    assert.ok(await page.locator('[data-differences] li').count());
    assert.ok(!existsSync(join(banc.donnees, 'projets', id, '.defar/brouillon')), 'aucun brouillon avant l\'accord');
    await page.getByRole('button', { name: 'Ouvrir un brouillon avec ce contenu' }).click();
    await page.waitForURL(`${adresse}/p/${id}/#/brouillon`);
    await page.goto(adresse);
    await page.goto(`${adresse}/importer/${id}`);
    await page.getByText('Un brouillon est en cours dans ce projet.').waitFor();
    assert.equal(await page.locator('input[type="file"]').count(), 0);

    // Un concepteur n'a ni le bouton, ni la page.
    await moussa.goto(`${adresse}/p/${id}/#/versions`);
    await moussa.getByRole('heading', { name: 'Versions' }).waitFor();
    assert.equal(await moussa.getByRole('link', { name: 'Importer dans ce projet…' }).count(), 0);
    assert.equal((await moussa.goto(`${adresse}/importer/${id}`)).status(), 403);
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); await banc.fermer(); }
});
