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
  await expect(page.locator('.df-serrees > li')).toHaveCount(4);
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

test('la fiche passe à côté, au centre et en pleine page avec sa saisie, et le choix est gardé', async ({ page }) => {
  await connecter(page, 'fatou', SALLES);
  await page.getByRole('link', { name: 'Baobab', exact: true }).click();
  await champ(panneau(page), 'capacite').locator('input').fill('33');
  await panneau(page).getByRole('button', { name: 'Au centre' }).click();
  const centre = page.getByRole('dialog', { name: 'Fiche Baobab' });
  await expect(champ(centre, 'capacite').locator('input')).toHaveValue('33');
  await centre.getByRole('link', { name: 'Ouvrir en pleine page' }).click();
  await expect(page).toHaveURL(/\/salle-detail\/[0-9a-f-]{36}$/);
  await expect(champ(page, 'capacite').locator('input')).toHaveValue('33');
  await page.goBack();
  await expect(champ(centre, 'capacite').locator('input')).toHaveValue('33');
  await centre.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(message(page, 'Modifications enregistrées')).toBeVisible();
  // Une autre ligne, une autre visite : toujours au centre ; Échap rend le focus à la ligne.
  await page.keyboard.press('Escape');
  await expect(centre).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Baobab', exact: true })).toBeFocused();
  await page.reload();
  await page.getByRole('link', { name: 'Teranga', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Fiche Teranga' })).toBeVisible();
  await verifierAccessibilite(page);
});

test('le panneau se tire, recouvre la liste sans la rétrécir, et garde sa largeur', async ({ page }) => {
  await connecter(page, 'fatou', SALLES);
  const tableau = page.locator('.df-tableau').first();
  const avant = (await tableau.boundingBox())!.width;
  await page.getByRole('link', { name: 'Baobab', exact: true }).click();
  await expect(panneau(page)).toBeVisible();
  expect((await tableau.boundingBox())!.width).toBe(avant);
  // L'en-tête collant du tableau passe dessous.
  const entete = (await page.locator('.ant-table-sticky-holder').boundingBox())!;
  const place = (await panneau(page).boundingBox())!;
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('.df-panneau') !== null, [place.x + 40, entete.y + entete.height / 2])).toBe(true);
  const bord = panneau(page).getByRole('separator', { name: 'Largeur de la fiche' });
  const { x, y, height } = (await bord.boundingBox())!;
  await page.mouse.move(x + 4, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x - 96, y + height / 2, { steps: 4 });
  await page.mouse.up();
  // Au pixel près : le navigateur rend parfois 637,9999 pour 638.
  const largeurDuPanneau = async () => Math.round((await panneau(page).boundingBox())?.width ?? 0);
  const largeur = await largeurDuPanneau();
  expect(largeur).toBeGreaterThan(600);
  await page.reload();
  await expect.poll(largeurDuPanneau).toBe(largeur);
  // Un bouton que le panneau recouvrait vient en vue quand il prend le focus.
  const actions = page.getByRole('button', { name: 'Actions sur Teranga' });
  await actions.focus();
  const b = (await actions.boundingBox())!;
  expect(b.x + b.width).toBeLessThanOrEqual((await panneau(page).boundingBox())!.x);
});

test('colonnes : masquées, déplacées et tirées, gardées au rechargement', async ({ page }) => {
  await connecter(page, 'fatou', SALLES);
  const titres = page.locator('.df-tableau thead th[aria-label]');
  await expect(titres.first()).toBeVisible();
  const depart = await titres.evaluateAll((l) => l.map((t) => t.getAttribute('aria-label')!));
  await page.getByRole('button', { name: 'Affichage' }).click();
  const menu = page.getByRole('group', { name: 'Colonnes' });
  await menu.getByRole('button', { name: `Reculer ${depart[1]}` }).click();
  await menu.getByRole('checkbox', { name: depart[2]! }).uncheck();
  await page.keyboard.press('Escape');
  await page.locator('h1').first().click();
  // La poignée suit la souris, dans le corps du tableau comme dans son en-tête collant.
  const bord = page.getByRole('separator', { name: `Largeur de la colonne ${depart[0]}` });
  const colonne = page.getByRole('columnheader', { name: depart[0], exact: true });
  const avant = (await colonne.boundingBox())!.width;
  const b = (await bord.boundingBox())!;
  await page.mouse.move(b.x + 4, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 64, b.y + b.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => Math.round((await colonne.boundingBox())!.width - avant)).toBeGreaterThan(50);
  await expect(page).not.toHaveURL(/tri=/);
  await page.reload();
  await expect(titres.first()).toBeVisible();
  const attendu = [depart[0], depart[1], ...depart.slice(3)];
  expect(await titres.evaluateAll((l) => l.map((t) => t.getAttribute('aria-label')!))).toEqual(attendu);
  expect(Math.round((await colonne.boundingBox())!.width - avant)).toBeGreaterThan(50);
  if (process.env.CAPTURE) {
    await page.getByRole('button', { name: 'Affichage' }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: process.env.CAPTURE });
  }
});

test('vue partagée : la liste se rétrécit, reste utilisable, et chaque côté défile pour lui', async ({ page }) => {
  await connecter(page, 'fatou', SALLES);
  const tableau = page.locator('.df-tableau').first();
  const avant = (await tableau.boundingBox())!.width;
  await page.getByRole('button', { name: 'Actions sur Baobab' }).click();
  await page.getByRole('menuitem', { name: 'Ouvrir en vue partagée' }).click();
  await expect(panneau(page)).toBeVisible();
  const [liste, fiche] = [(await tableau.boundingBox())!, (await panneau(page).boundingBox())!];
  expect(liste.width).toBeLessThan(avant);
  expect(liste.x + liste.width).toBeLessThanOrEqual(fiche.x);
  await page.getByRole('link', { name: 'Teranga', exact: true }).click();
  await expect(champ(panneau(page), 'nom').locator('input')).toHaveValue('Teranga');
  await verifierAccessibilite(page);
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
