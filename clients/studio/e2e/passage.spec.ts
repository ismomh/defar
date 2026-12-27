// L'ancien studio à un clic, et le retour, toujours sur la même page (src/studio/refonte.js). Part avec l'ancien client.
import type { Page } from '@playwright/test';
import * as bancWeb from '../../../tests/studio-web/banc.js';
import * as comptes from '../../../src/studio-web/comptes.js';
import { expect, test, verifier } from './outils';

const dans = (page: Page, quel: 'ancien' | 'nouveau', ancre: string) => page.waitForURL((u) => u.searchParams.has('ancien') === (quel === 'ancien') && u.hash === ancre);

test('dans le studio local', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/objets/reservations/Salle');
  await expect(page.getByRole('textbox', { name: 'Nom de l\'objet' })).toHaveValue('Salle');
  await verifier(page, 'menu');
  await page.getByRole('button', { name: 'Ouvrir l\'ancien studio' }).click();
  await dans(page, 'ancien', '#/modele/objets/reservations/Salle');
  await expect(page.locator('[data-modele-detail] [data-titre-fiche]')).toHaveText('Salle');
  await page.getByRole('link', { name: 'Cycles de vie' }).click();
  await dans(page, 'ancien', '#/modele/cycles');
  await page.getByRole('button', { name: 'Revenir au nouveau studio' }).click();
  await dans(page, 'nouveau', '#/modele/cycles');
  await expect(page.getByRole('link', { name: 'Cycles de vie', exact: true })).toHaveAttribute('aria-current', 'page');
  // Un lien gardé pendant la refonte mène à la même page.
  await page.goto(page.url().replace('/?', '/nouveau/?'));
  await expect(page).toHaveURL((u) => u.pathname === '/' && u.hash === '#/modele/cycles');
  await expect(page.getByRole('link', { name: 'Cycles de vie', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('dans le Studio Web', async ({ page }) => {
  const banc = await (bancWeb.ouvrirBanc as any)({ wf: process.env.DEFAR_WF ?? null, comptes: true });
  try {
    banc.registre.admettre({ identifiant: 'awa@exemple.test', nom: 'Awa Exemple' });
    await banc.installer('gestion-salles', { awa: 'responsable' });
    await page.goto(`${banc.config.adresse}/invitation?jeton=${(comptes.creerComptes as any)(banc.config).inviter(banc.idDe('awa')).secret}`);
    for (const libelle of ['Mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(libelle, { exact: true }).fill('trois baobabs au bord');
    await page.getByRole('button', { name: 'Enregistrer et entrer' }).click();
    await page.waitForURL(`${banc.config.adresse}/`);
    await page.goto(`${banc.config.adresse}/p/gestion-salles/#/bon`);
    await expect(page.getByRole('heading', { level: 1, name: 'Bon de livraison' })).toBeVisible();
    await page.getByRole('button', { name: 'Ouvrir l\'ancien studio' }).click();
    await dans(page, 'ancien', '#/bon');
    await page.getByRole('button', { name: 'Compte de Awa Exemple' }).click();
    await page.getByRole('button', { name: 'Revenir au nouveau studio' }).click();
    await dans(page, 'nouveau', '#/bon');
    await expect(page.getByRole('heading', { level: 1, name: 'Bon de livraison' })).toBeVisible();
  } finally { await banc.fermer(); }
});
