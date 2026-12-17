// Parcours d'administration : salles (création, modification, photo), listes (tri, recherche,
// filtres, export), liste de référence sans écran de saisie.
import { readFile } from 'node:fs/promises';
import { champ, choisirLien, connecter, expect, lignes, menu, message, test } from './outils';

/** Image PNG d'un pixel. */
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test('fatou gère les salles : création, modification, dépôt d\'une photo', async ({ page }) => {
  await connecter(page, 'fatou');
  await expect(page.getByRole('navigation', { name: 'Menu principal' }).getByText('Administration')).toBeVisible();
  await menu(page, 'Salles').click();
  await expect(lignes(page)).toHaveCount(4);

  // Création : la valeur par défaut du modèle est posée (salle active).
  await page.getByRole('button', { name: 'Ajouter une salle' }).click();
  await expect(page).toHaveURL(/\/salle-detail\/nouveau$/);
  await expect(champ(page, 'active').getByRole('switch')).toBeChecked();
  await champ(page, 'nom').locator('input').fill('Acacia');
  await choisirLien(page, 'type', 'form', 'Salle de formation');
  await champ(page, 'capacite').locator('input').fill('16');
  await champ(page, 'localisation').locator('textarea').fill('Bâtiment C, 1er étage');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(message(page, 'création enregistrée')).toBeVisible();
  await expect(page).toHaveURL(/\/salle-detail\/[0-9a-f-]{36}$/);
  await expect(page).toHaveTitle(/^Acacia — Salle/);

  // Modification : seuls les attributs modifiés partent, avec la version.
  await champ(page, 'capacite').locator('input').fill('18');
  const modification = page.waitForRequest((r) => r.method() === 'PATCH');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  expect((await modification).postDataJSON()).toEqual({ capacite: 18, _version: 1 });
  await expect(message(page, 'Modifications enregistrées')).toBeVisible();

  // Photo : déposée par POST /api/files, puis enregistrée comme valeur de l'attribut.
  const depot = page.waitForResponse((r) => r.url().endsWith('/api/files') && r.request().method() === 'POST');
  await champ(page, 'photo').locator('input[type="file"]').setInputFiles({ name: 'acacia.png', mimeType: 'image/png', buffer: PIXEL });
  expect((await depot).status()).toBe(201);
  await expect(champ(page, 'photo')).toContainText('acacia.png');
  await expect(champ(page, 'photo').locator('img')).toBeVisible();
  const avecPhoto = page.waitForRequest((r) => r.method() === 'PATCH');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  const corps = (await avecPhoto).postDataJSON();
  expect(Object.keys(corps).sort()).toEqual(['_version', 'photo']);
  expect(corps.photo.name).toBe('acacia.png');
  await expect(message(page, 'Modifications enregistrées')).toBeVisible();
  await page.reload();
  await expect(champ(page, 'photo')).toContainText('acacia.png');
  await expect(champ(page, 'photo').locator('img')).toBeVisible();

  await menu(page, 'Salles').click();
  await expect(lignes(page)).toHaveCount(5);
  await expect(lignes(page).nth(0)).toContainText('Acacia');
  await expect(lignes(page).nth(0)).toContainText('18');
});

test('suppression avec confirmation ; refus du serveur affiché quand la salle est utilisée', async ({ page, console: messages }) => {
  await connecter(page, 'fatou');
  await menu(page, 'Salles').click();
  await lignes(page).filter({ hasText: 'Baobab' }).getByRole('link').click();
  await page.getByRole('button', { name: 'Supprimer' }).click();
  const confirmation = page.getByRole('dialog').filter({ hasText: 'Supprimer « Baobab » ?' });
  await confirmation.getByRole('button', { name: 'Supprimer' }).click();
  // La salle porte des réservations : le serveur refuse (409), le détail est affiché tel quel.
  await expect(page.locator('.ant-notification-notice')).toContainText('Suppression');
  await expect(page).toHaveURL(/\/salle-detail\/[0-9a-f-]{36}$/);
  // Le navigateur consigne lui-même la réponse 409 : c'est la seule ligne admise dans la console.
  expect(messages.filter((m) => !m.includes('409'))).toEqual([]);
  messages.length = 0;
});

test('tri, recherche et filtres d\'une liste', async ({ page }) => {
  await connecter(page, 'fatou');
  await menu(page, 'Salles').click();
  // Tri par défaut du modèle : par nom.
  await expect(lignes(page).locator('td:first-child')).toHaveText(['Baobab', 'Flamboyant', 'Fromager', 'Teranga']);

  // Tri : un clic sur l'en-tête trie par capacité croissante, un second par capacité décroissante.
  const capacite = page.getByRole('columnheader', { name: 'Capacité' });
  await capacite.click();
  await expect(lignes(page).locator('td:first-child')).toHaveText(['Fromager', 'Baobab', 'Flamboyant', 'Teranga']);
  await capacite.click();
  await expect(lignes(page).locator('td:first-child')).toHaveText(['Teranga', 'Flamboyant', 'Baobab', 'Fromager']);
  await capacite.click();
  await expect(lignes(page).locator('td:first-child')).toHaveText(['Baobab', 'Flamboyant', 'Fromager', 'Teranga']);

  // Recherche (q) : sur le nom et la localisation, comme le dit le modèle.
  const recherche = page.getByRole('searchbox', { name: 'Rechercher dans la liste' }).or(page.getByLabel('Rechercher dans la liste'));
  await recherche.fill('bâtiment b');
  await expect(lignes(page).locator('td:first-child')).toHaveText(['Flamboyant', 'Teranga']);
  await recherche.fill('zzz');
  await expect(page.getByText('Aucun résultat pour ces critères')).toBeVisible();
  await recherche.fill('');
  await expect(lignes(page)).toHaveCount(4);

  // Filtres proposés : une relation (type) et un booléen (active).
  const filtreType = page.getByRole('combobox', { name: 'Filtrer par type' });
  await filtreType.click();
  await filtreType.fill('réunion');
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: 'Salle de réunion' }).click();
  await expect(lignes(page).locator('td:first-child')).toHaveText(['Baobab', 'Fromager']);
  await page.getByRole('combobox', { name: 'Filtrer par active' }).click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: 'Active : non' }).click();
  await expect(page.getByText('Aucun résultat pour ces critères')).toBeVisible();
});

test('filtre sur une énumération et sur une relation dans « Mes réservations »', async ({ page }) => {
  await connecter(page, 'awa');
  await page.getByRole('combobox', { name: 'Filtrer par statut' }).click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: 'Soumise' }).click();
  await expect(lignes(page)).toHaveCount(1);
  await expect(lignes(page).nth(0)).toContainText('Point projet SI');
  const requete = page.waitForRequest((r) => r.url().includes('/api/data/reservations/Reservation?') && r.url().includes('Fromager') === false && new URL(r.url()).searchParams.get('filter')?.includes('"salle"') === true);
  const filtreSalle = page.getByRole('combobox', { name: 'Filtrer par salle' });
  await filtreSalle.click();
  await filtreSalle.fill('from');
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: 'Fromager' }).click();
  const parametres = new URL((await requete).url()).searchParams;
  // Le tableau principal renvoie à l'écran : le serveur applique lui-même filtre, tri et recherche du modèle.
  expect(parametres.get('screen')).toBe('reservations:reservation-list');
  expect(JSON.parse(parametres.get('filter')!)).toMatchObject({ and: [{ '==': [{ var: 'statut' }, 'SOUMISE'] }, { '==': [{ var: 'salle' }, expect.any(String)] }] });
  await expect(page.getByText('Aucun résultat pour ces critères')).toBeVisible();
});

test('export CSV de la liste affichée', async ({ page }) => {
  await connecter(page, 'fatou');
  await menu(page, 'Salles').click();
  // La page d'où l'on vient a aussi une recherche : on attend la liste des salles avant de saisir.
  await expect(lignes(page)).toHaveCount(4);
  await page.getByLabel('Rechercher dans la liste').fill('bâtiment a');
  await expect(lignes(page)).toHaveCount(2);
  const telechargement = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter' }).click();
  const fichier = await telechargement;
  expect(fichier.suggestedFilename()).toBe('Salles.csv');
  const contenu = await readFile(await fichier.path(), 'utf8');
  expect(contenu.replace(/^﻿/, '').trim().split('\r\n')).toEqual([
    'Nom;Type;Capacité;Active',
    'Baobab;Salle de réunion;12;Oui',
    'Fromager;Salle de réunion;8;Oui',
  ]);
});

test('liste de référence sans écran de saisie : formulaire généré depuis le modèle', async ({ page }) => {
  await connecter(page, 'fatou');
  await menu(page, 'Types de salle').click();
  await expect(lignes(page)).toHaveCount(3);
  await page.getByRole('button', { name: 'Ajouter' }).click();
  await expect(page).toHaveURL(/\/type-salle-list\/nouveau$/);
  await champ(page, 'code').locator('input').fill('VISIO');
  await champ(page, 'libelle').locator('input').fill('Salle de visioconférence');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page).toHaveURL(/\/type-salle-list$/);
  await expect(lignes(page)).toHaveCount(4);
  // Modification depuis la liste, puis retour à la liste.
  await lignes(page).filter({ hasText: 'VISIO' }).getByRole('link').click();
  await champ(page, 'libelle').locator('input').fill('Visioconférence');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(lignes(page).filter({ hasText: 'VISIO' })).toContainText('Visioconférence');
  // Unicité contrôlée par le serveur : l'erreur revient sur le champ.
  await page.getByRole('button', { name: 'Ajouter' }).click();
  await champ(page, 'code').locator('input').fill('VISIO');
  await champ(page, 'libelle').locator('input').fill('Doublon');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(champ(page, 'code')).toContainText('déjà utilisée');
});
