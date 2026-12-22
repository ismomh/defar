// Listes et fiche à côté (lot L5-1) : retour à l'endroit quitté, garde de saisie, clavier, thèmes, accessibilité.
import type { Page } from '@playwright/test';
import { champ, connecter, expect, filtrer, lignes, menu, message, panneau, test, verifierAccessibilite } from './outils';

const SALLES = '/e/reservations/salle-list';
const noms = (page: Page) => lignes(page).locator('td:first-child');

test('le filtre, le tri et la fiche ouverte vivent dans l\'adresse : rechargement, retour arrière, partage', async ({ page }) => {
  await connecter(page, 'fatou', SALLES);
  await filtrer(page, 'Type', 'Salle de réunion', 'réunion');
  await expect(noms(page)).toHaveText(['Baobab', 'Fromager']);
  await page.getByRole('columnheader', { name: 'Capacité' }).click();
  await expect(noms(page)).toHaveText(['Fromager', 'Baobab']);
  await page.getByRole('link', { name: 'Baobab', exact: true }).click();
  await expect(panneau(page)).toContainText('2 sur 2');
  await page.reload();
  // L'adresse ne porte que l'identifiant du type : son nom est relu.
  await expect(page.getByRole('group', { name: 'Filtres posés' })).toContainText('Salle de réunion');
  // L'éditeur le montre aussi, jamais l'identifiant.
  await page.getByRole('button', { name: /^Type est/ }).click();
  await expect(page.getByRole('dialog', { name: 'Filtre Type' }).locator('.ant-select').last()).toContainText('Salle de réunion');
  await page.getByRole('dialog', { name: 'Filtre Type' }).getByRole('button', { name: 'Fermer' }).click();
  await expect(noms(page)).toHaveText(['Fromager', 'Baobab']);
  await expect(champ(panneau(page), 'nom').locator('input')).toHaveValue('Baobab');
  // Pleine page, puis retour par le lien : la même liste, la ligne quittée a le focus.
  await panneau(page).getByRole('link', { name: 'Ouvrir en pleine page' }).click();
  await expect(page).toHaveURL(/\/salle-detail\/[0-9a-f-]{36}$/);
  await page.getByRole('link', { name: /retour à la liste/ }).click();
  await expect(noms(page)).toHaveText(['Fromager', 'Baobab']);
  await expect(page.getByRole('link', { name: 'Baobab', exact: true })).toBeFocused();
  await expect(panneau(page)).toHaveCount(0);
  // Le menu mène à la liste entière.
  await menu(page, 'Salles').click();
  await expect(lignes(page)).toHaveCount(4);
});

test('la recherche ne passe pas par l\'adresse, mais revient avec « Précédent »', async ({ page }) => {
  await connecter(page, 'fatou', SALLES);
  await page.getByLabel('Rechercher dans la liste').fill('bâtiment b');
  await expect(noms(page)).toHaveText(['Flamboyant', 'Teranga']);
  await expect(page).toHaveURL(new RegExp(`${SALLES}$`));
  await menu(page, 'Mes réservations').click();
  await expect(page.getByRole('heading', { name: 'Mes réservations', level: 1 })).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel('Rechercher dans la liste')).toHaveValue('bâtiment b');
  await expect(noms(page)).toHaveText(['Flamboyant', 'Teranga']);
});

test('une saisie en cours dans la fiche retient le changement de ligne et Échap', async ({ page }) => {
  await connecter(page, 'fatou', SALLES);
  await page.getByRole('link', { name: 'Baobab', exact: true }).click();
  const capacite = champ(panneau(page), 'capacite').locator('input');
  await capacite.fill('33');
  await page.getByRole('link', { name: 'Teranga', exact: true }).click();
  await page.getByRole('button', { name: 'Rester sur la fiche' }).click();
  await expect(capacite).toHaveValue('33');
  // La fenêtre finit de se fermer : tant qu'elle est là, Échap est pour elle.
  await expect(page.locator('.ant-modal-confirm')).toHaveCount(0);
  await capacite.focus();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Rester sur la fiche' }).click();
  await expect(page.locator('.ant-modal-confirm')).toHaveCount(0);
  await panneau(page).getByRole('button', { name: 'Enregistrer' }).click();
  await expect(message(page, 'Modifications enregistrées')).toBeVisible();
  // La liste a suivi ; plus rien ne retient la fermeture.
  await expect(lignes(page).filter({ hasText: 'Baobab' })).toContainText('33');
  await page.keyboard.press('Escape');
  await expect(panneau(page)).toHaveCount(0);
});

test('au clavier : flèches et J/K, menu de la ligne, fiche qui suit, Échap rend le focus à la ligne', async ({ page }) => {
  await connecter(page, 'fatou', SALLES);
  const ligne = (nom: string) => page.getByRole('link', { name: nom, exact: true });
  await ligne('Baobab').focus();
  await page.keyboard.press('ArrowDown');
  await expect(ligne('Flamboyant')).toBeFocused();
  await page.keyboard.press('j');
  await expect(ligne('Fromager')).toBeFocused();
  await page.keyboard.press('Shift+F10');
  await expect(page.getByRole('menuitem', { name: 'Ouvrir', exact: true })).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(ligne('Fromager')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(champ(panneau(page), 'nom').locator('input')).toHaveValue('Fromager');
  await page.keyboard.press('k');
  await expect(champ(panneau(page), 'nom').locator('input')).toHaveValue('Flamboyant');
  await page.keyboard.press('Escape');
  await expect(panneau(page)).toHaveCount(0);
  await expect(ligne('Flamboyant')).toBeFocused();
});

test('téléphone : la liste devient des cartes, la fiche prend la page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await connecter(page, 'fatou', SALLES);
  await expect(page.locator('.df-cartes > li')).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('link', { name: 'Teranga', exact: true }).click();
  await expect(page).toHaveURL(/\/salle-detail\/[0-9a-f-]{36}$/);
});

test('thème et densité : choisis dans le compte, gardés d\'une visite à l\'autre', async ({ page }) => {
  await connecter(page, 'fatou', SALLES);
  await page.getByRole('button', { name: /^Compte de/ }).click();
  await page.getByRole('radiogroup', { name: 'Thème' }).getByText('Sombre').click();
  await page.getByRole('radiogroup', { name: 'Densité' }).getByText('Confortable').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'sombre');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'sombre');
  await expect(page.locator('html')).toHaveAttribute('data-densite', 'confortable');
});

test('mouvement réduit : la fiche s\'ouvre sans animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await connecter(page, 'fatou', SALLES);
  await page.getByRole('link', { name: 'Baobab', exact: true }).click();
  expect(await panneau(page).evaluate((e) => getComputedStyle(e).animationDuration)).toBe('0s');
});

for (const theme of ['light', 'dark'] as const) {
  test(`accessibilité de trois écrans, thème ${theme === 'light' ? 'clair' : 'sombre'} (axe)`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await connecter(page, 'fatou', SALLES);
    await page.getByRole('link', { name: 'Baobab', exact: true }).click();
    await expect(champ(panneau(page), 'nom').locator('input')).toHaveValue('Baobab');
    await verifierAccessibilite(page);
    await page.goto('/e/reservations/reservation-list');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('.df-squelette')).toHaveCount(0);
    await verifierAccessibilite(page);
    await page.goto('/e/reservations/reservation-validation');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('.df-squelette')).toHaveCount(0);
    await verifierAccessibilite(page);
  });
}
