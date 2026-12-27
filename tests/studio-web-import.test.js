// Studio Web : import d'un projet exporté (docs/design/maquettes/UX-E/), dans un navigateur : contrôle avant tout,
// projet neuf, puis brouillon en différences dans un projet présent. Personnes et projets fictifs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { archivesDEssai } from './studio-web/archives.js';
import { ouvrirBanc } from './studio-web/banc.js';
import { chromium, entrer, sauter } from './studio-web/navigateur.js';

test('importer un projet neuf, puis dans un projet présent : rien avant l\'accord', { skip: sauter }, async () => {
  const banc = await ouvrirBanc({ comptes: true, organisation: false, limites: { tailleProjet: 2 } });
  const navigateur = await chromium.launch();
  const erreurs = [];
  try {
    for (const nom of ['Awa Exemple', 'Moussa Exemple']) banc.registre.admettre({ identifiant: `${nom.split(' ')[0].toLowerCase()}@exemple.test`, nom });
    const id = await banc.installer('gestion-salles', { awa: 'responsable', moussa: 'concepteur' }, 'Réservation de salles');
    const { adresse } = banc.config;
    const fichiers = archivesDEssai();
    const [page, moussa] = await Promise.all(['awa', 'moussa'].map((nom) => entrer(navigateur, banc, nom, { contexte: { locale: 'fr-FR' }, erreurs })));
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
    await page.getByRole('button', { name: /^Actions/ }).click();
    await page.getByRole('menuitem', { name: 'Importer dans ce projet…' }).click();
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
    await moussa.getByRole('heading', { name: 'Versions publiées' }).waitFor();
    assert.equal(await moussa.getByRole('button', { name: /^Actions/ }).count(), 0, 'aucune action sur la page');
    assert.equal((await moussa.goto(`${adresse}/importer/${id}`)).status(), 403);
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); await banc.fermer(); }
});
