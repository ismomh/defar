// Barre du mode essai : changement de persona, horloge, réinitialisation ; pages d'erreur ; tablette ; clavier.
import { champ, changerDePersona, connecter, expect, lignes, menu, message, test, panneau } from './outils';

test('changement de persona : l\'utilisateur, le menu et les données suivent', async ({ page }) => {
  await connecter(page, 'awa');
  await expect(page.getByRole('region', { name: 'Mode essai' })).toBeVisible();
  await expect(lignes(page)).toHaveCount(2);
  await changerDePersona(page, 'Fatou Ndiaye');
  // Même adresse, autre utilisateur : ses réservations à elle (aucune), et le menu d'administration.
  await expect(page.getByText('Aucune réservation')).toBeVisible();
  await expect(menu(page, 'Salles')).toBeVisible();
  await expect(menu(page, 'Structures')).toBeVisible();
  // Le persona choisi tient au rechargement.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Compte de Fatou Ndiaye' })).toBeVisible();
  await changerDePersona(page, 'Mariama Ba');
  await expect(menu(page, 'Salles')).toHaveCount(0);
  await expect(lignes(page)).toHaveCount(1);
  await expect(lignes(page).nth(0)).toContainText('Formation sécurité incendie');
});

test('avance de l\'horloge de l\'essai', async ({ page }) => {
  // L'horloge se lit (GET /api/essai/horloge) : rien ne l'avance tant qu'on ne le demande pas.
  const avances: string[] = [];
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/essai/horloge')) avances.push(r.postData() ?? ''); });
  const lecture = page.waitForResponse((r) => r.request().method() === 'GET' && r.url().endsWith('/api/essai/horloge'));
  await connecter(page, 'awa');
  expect(await (await lecture).json()).toEqual({ instant: '2027-01-04T08:00:00Z', frozen: true });
  const horloge = page.locator('.df-essai-horloge');
  await expect(horloge).toHaveText('lundi 4 janvier 2027 à 08:00');
  expect(avances).toEqual([]);
  await page.getByRole('button', { name: '+ 1 heure' }).click();
  await expect(horloge).toHaveText('lundi 4 janvier 2027 à 09:00');
  await page.getByRole('button', { name: '+ 1 jour' }).click();
  await expect(horloge).toHaveText('mardi 5 janvier 2027 à 09:00');
  // L'application vit à l'heure de l'essai : une réservation dans le « passé » de l'essai est refusée.
  await page.getByRole('button', { name: 'Nouvelle réservation' }).click();
  await champ(page, 'objet').locator('input').fill('Trop tard');
  const debut = champ(page, 'debut').locator('input');
  await debut.click();
  await debut.fill('05/01/2027 08:30');
  await debut.press('Enter');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(champ(page, 'debut')).toContainText('ne peut pas être dans le passé');
});

test('réinitialisation des données de l\'essai', async ({ page }) => {
  await connecter(page, 'fatou');
  await menu(page, 'Types de salle').click();
  await page.getByRole('button', { name: 'Ajouter' }).click();
  await champ(page, 'code').locator('input').fill('TEMP');
  await champ(page, 'libelle').locator('input').fill('Type provisoire');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(lignes(page)).toHaveCount(4);
  await page.getByRole('button', { name: '+ 1 jour' }).click();
  await expect(page.locator('.df-essai-horloge')).toHaveText('mardi 5 janvier 2027 à 08:00');

  await page.getByRole('button', { name: 'Réinitialiser les données' }).click();
  const confirmation = page.getByRole('dialog').filter({ hasText: 'Réinitialiser les données ?' });
  await confirmation.getByRole('button', { name: 'Réinitialiser' }).click();
  await expect(message(page, 'rechargées')).toBeVisible();
  // Les données saisies ont disparu, l'horloge est revenue à son instant de départ.
  await expect(lignes(page)).toHaveCount(3);
  await expect(page.getByText('Type provisoire')).toHaveCount(0);
  await expect(page.locator('.df-essai-horloge')).toHaveText('lundi 4 janvier 2027 à 08:00');
});

test('pages d\'erreur : adresse inconnue, enregistrement introuvable', async ({ page, console: messages }) => {
  await connecter(page, 'awa', '/une/adresse/inconnue');
  await expect(page.getByText('Page introuvable')).toBeVisible();
  await page.goto('/e/reservations/reservation-detail/00000000-0000-0000-0000-000000000000');
  await expect(page.getByText('Page introuvable')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Revenir à l\'accueil' })).toBeVisible();
  // Le navigateur consigne lui-même la réponse 404 de l'API : c'est la seule ligne admise.
  expect(messages.filter((m) => !m.includes('404'))).toEqual([]);
  messages.length = 0;
});

test('sans paramètre applicatif : pas d\'entrée « Paramètres », la page est introuvable sans appel au serveur', async ({ page }) => {
  const appels: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/settings')) appels.push(r.url()); });
  await connecter(page, 'fatou');
  await expect(menu(page, 'Salles')).toBeVisible();
  await expect(menu(page, 'Paramètres')).toHaveCount(0);
  await page.goto('/parametres');
  await expect(page.getByText('Page introuvable')).toBeVisible();
  expect(appels).toEqual([]);
});

test('adresse partageable : la connexion ramène à la page demandée', async ({ page }) => {
  await connecter(page, 'fatou', '/e/reservations/salle-list');
  await expect(page.getByRole('heading', { name: 'Salles', level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\/e\/reservations\/salle-list$/);
  // Fil d'Ariane : groupe du menu, entrée, enregistrement.
  await lignes(page).filter({ hasText: 'Teranga' }).getByRole('link').click();
  await panneau(page).getByRole('link', { name: 'Ouvrir en pleine page' }).click();
  const fil = page.locator('.df-fil');
  await expect(fil).toContainText('Administration');
  await expect(fil).toContainText('Salles');
  await expect(fil).toContainText('Teranga');
  await fil.getByRole('link', { name: 'Salles' }).click();
  await expect(page).toHaveURL(/\/e\/reservations\/salle-list$/);
});

test('tablette : le menu se replie, les écrans restent lisibles sans défilement horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1100 });
  await connecter(page, 'fatou');
  const navigation = page.getByRole('navigation', { name: 'Menu principal' });
  await expect(navigation.getByRole('link', { name: 'Salles', exact: true })).not.toBeInViewport();
  await page.getByRole('button', { name: 'Afficher le menu' }).click();
  await navigation.getByRole('link', { name: 'Salles', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Salles', level: 1 })).toBeVisible();
  await lignes(page).filter({ hasText: 'Baobab' }).getByRole('link').click();
  await expect(champ(page, 'nom').locator('input')).toHaveValue('Baobab');
  const debordement = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(debordement).toBeLessThanOrEqual(0);
});

test('au clavier : connexion, lien d\'évitement, ouverture d\'une ligne, saisie et enregistrement', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-persona]')).toHaveCount(5);
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-persona="awa"]')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-persona="fatou"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('navigation', { name: 'Menu principal' })).toBeVisible();
  // Le lien d'évitement mène au contenu.
  await page.goto('/e/reservations/salle-list');
  await expect(lignes(page)).toHaveCount(4);
  const evitement = page.getByRole('link', { name: 'Aller au contenu' });
  await evitement.focus();
  await expect(evitement).toBeInViewport();
  // La première cellule de chaque ligne est un lien : Entrée ouvre la fiche à côté, une seconde fois y mène.
  const lien = lignes(page).filter({ hasText: 'Fromager' }).getByRole('link');
  await lien.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/salle-list\?ouvert=[0-9a-f-]{36}$/);
  await expect(panneau(page)).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(panneau(page)).toBeFocused();
  const capacite = champ(page, 'capacite').locator('input');
  await capacite.focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('9');
  const enregistrer = page.getByRole('button', { name: 'Enregistrer' });
  await enregistrer.focus();
  await page.keyboard.press('Enter');
  await expect(message(page, 'Modifications enregistrées')).toBeVisible();
});
