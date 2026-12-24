// Fenêtre « Rechercher ou aller à… » (maquette UX-K, docs/conception-listes-avancees.md).
import type { Page } from '@playwright/test';
import { champ, changerDePersona, connecter, expect, lignes, panneau, test, verifierAccessibilite } from './outils';

const COMMANDES = '/e/achats/commande-list';
const fenetre = (page: Page) => page.getByRole('dialog', { name: 'Aller à', exact: true });
const saisie = (page: Page) => fenetre(page).getByRole('combobox', { name: 'Aller à' });
const option = (page: Page, nom: string | RegExp) => fenetre(page).getByRole('option', { name: nom });
const choisie = (page: Page) => fenetre(page).getByRole('option', { selected: true });
const bouton = (page: Page) => page.getByRole('button', { name: 'Rechercher ou aller à…' });
const captures = process.env.CAPTURE_ALLER_A;
const capturer = async (page: Page, nom: string) => { if (captures) await page.screenshot({ path: `${captures}/${nom}.png` }); };

test('au clavier : écrans, vues, dossiers récents et recherche dans une liste', async ({ page }) => {
  await connecter(page, 'fatou', COMMANDES);
  await expect(lignes(page).first()).toBeVisible();
  // Un dossier ouvert à côté de sa liste, puis refermé.
  const lien = lignes(page).first().locator('.df-lien-de-ligne');
  const titre = (await lien.innerText()).trim();
  await lien.click();
  await expect(panneau(page)).toContainText(titre);
  await page.keyboard.press('Control+k');
  await expect(saisie(page)).toBeFocused();
  // Celui qu'on a sous les yeux n'est pas proposé ; Échap ferme la fenêtre, pas la fiche.
  await expect(fenetre(page).getByRole('group', { name: 'Ouverts récemment' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(fenetre(page)).toHaveCount(0);
  await expect(panneau(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panneau(page)).toHaveCount(0);

  await bouton(page).click();
  await expect(choisie(page)).toContainText(titre);
  await expect(choisie(page).locator('.df-etat')).toBeVisible();
  await expect(option(page, /^Mes tâches/)).toBeVisible();
  await verifierAccessibilite(page);
  await capturer(page, '01-ouverture');
  // Les flèches tournent ; le raccourci referme, et le focus revient au bouton.
  await page.keyboard.press('ArrowUp');
  await expect(fenetre(page).getByRole('option').last()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(choisie(page)).toContainText(titre);
  await page.keyboard.press('Control+k');
  await expect(fenetre(page)).toHaveCount(0);
  await expect(bouton(page)).toBeFocused();

  // Une vue, trouvée sans accent au début d'un mot.
  await page.keyboard.press('Control+k');
  await saisie(page).fill('com');
  await expect(choisie(page)).toContainText('Commandes');
  await expect(option(page, /^À commander/)).toContainText('Vue de Commandes');
  await capturer(page, '02-saisie');
  await saisie(page).fill('a com');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/vue=a-commander/);
  await expect(page.getByRole('group', { name: 'Vues de la liste' }).getByRole('button', { pressed: true })).toContainText('À commander');

  // Rien de ce nom : le texte se cherche dans la liste où l'on est, sans entrer dans l'adresse.
  await page.keyboard.press('Control+k');
  await saisie(page).fill('zzz');
  await expect(fenetre(page).getByRole('status')).toContainText("Aucun écran ni dossier récent ne s'appelle ainsi.");
  await expect(choisie(page)).toContainText('Chercher « zzz » dans Commandes');
  await verifierAccessibilite(page);
  await capturer(page, '03-rien');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Rechercher dans la liste')).toHaveValue('zzz');
  await expect(lignes(page)).toHaveCount(0);
  expect(page.url()).not.toContain('zzz');

  // Un dossier récent rouvre sa fiche à côté de la liste, même après un rechargement.
  await page.reload();
  await expect(bouton(page)).toBeVisible();
  await page.keyboard.press('Control+k');
  await option(page, new RegExp(titre.slice(0, 12).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).click();
  await expect(panneau(page)).toContainText(titre);

  // Une autre personne n'en voit rien, et rien ne revient.
  await changerDePersona(page, 'Moussa');
  await page.keyboard.press('Control+k');
  await expect(saisie(page)).toBeVisible();
  await expect(fenetre(page).getByRole('group', { name: 'Ouverts récemment' })).toHaveCount(0);
});

test('une saisie non enregistrée demande confirmation', async ({ page }) => {
  await connecter(page, 'ibrahima', '/e/achats/fournisseur-detail/nouveau');
  const nom = champ(page, 'raisonSociale').locator('input');
  await nom.fill('Bureau Sahel');
  await page.keyboard.press('Control+k');
  await saisie(page).fill('mes taches');
  await page.keyboard.press('Enter');
  const confirmation = page.getByRole('dialog', { name: 'Quitter sans enregistrer ?' });
  await expect(confirmation).toBeVisible();
  // La question attend sa réponse : la fenêtre ne s'ouvre pas par-dessus.
  await page.keyboard.press('Control+k');
  await expect(fenetre(page)).toHaveCount(0);
  await confirmation.getByRole('button', { name: 'Rester sur la page' }).click();
  await expect(nom).toHaveValue('Bureau Sahel');
  await expect(confirmation).toBeHidden();
  await page.keyboard.press('Control+k');
  await option(page, /^Mes tâches/).click();
  await confirmation.getByRole('button', { name: 'Quitter sans enregistrer' }).click();
  await expect(page).toHaveURL(/\/taches$/);
});

test('sur téléphone : en pleine page, sans pied', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await connecter(page, 'fatou', COMMANDES);
  await bouton(page).click();
  await expect(saisie(page)).toBeFocused();
  expect(await fenetre(page).boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  await expect(fenetre(page).locator('.df-aller-a-pied')).toBeHidden();
  expect((await fenetre(page).getByRole('option').first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await verifierAccessibilite(page);
  await capturer(page, '05-telephone');
  await fenetre(page).getByRole('button', { name: 'Fermer' }).click();
  await expect(fenetre(page)).toHaveCount(0);
});

test('en thème sombre, et un clic hors de la fenêtre la ferme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await connecter(page, 'fatou', COMMANDES);
  await page.getByRole('button', { name: /^Compte de/ }).click();
  await page.getByText('Sombre', { exact: true }).click();
  await page.keyboard.press('Escape');
  await bouton(page).click();
  await saisie(page).fill('com');
  await verifierAccessibilite(page);
  await capturer(page, '04-sombre');
  await page.mouse.click(20, 700);
  await expect(fenetre(page)).toHaveCount(0);
});
