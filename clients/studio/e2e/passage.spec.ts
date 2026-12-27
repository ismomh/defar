import type { Page } from '@playwright/test';
import * as bancWeb from '../../../tests/studio-web/banc.js';
import * as comptes from '../../../src/studio-web/comptes.js';
import { expect, test, verifier } from './outils';

/** Du choix au retour : pages refaites dans le nouveau, les autres dans l'ancien, et la sortie en un clic, sur place. */
async function parcourir(page: Page, choisir: () => Promise<void>) {
  const dans = (dossier: string, ancre: string) => page.waitForURL((u) => u.pathname.endsWith('/nouveau/') === (dossier === 'nouveau') && u.hash === ancre);
  await choisir();
  await dans('nouveau', '#/modele/objets');
  await page.getByRole('navigation', { name: 'Studio' }).getByRole('link', { name: 'Droits' }).click();
  await dans('ancien', '#/modele/droits');
  await page.getByRole('link', { name: 'Cycles de vie' }).click();
  await dans('nouveau', '#/modele/cycles');
  // Une adresse gardée ou reçue s'ouvre au bon endroit.
  await page.goto(page.url().replace('nouveau/', '').replace('#/modele/cycles', '#/modele/objets/reservations/Salle'));
  await dans('nouveau', '#/modele/objets/reservations/Salle');
  await expect(page.getByRole('textbox', { name: 'Nom de l\'objet' })).toHaveValue('Salle');
  await page.getByRole('button', { name: 'Revenir à l\'ancien studio' }).click();
  await dans('ancien', '#/modele/objets/reservations/Salle');
  await expect(page.locator('[data-modele-detail] [data-titre-fiche]')).toHaveText('Salle');
  await page.getByRole('link', { name: 'Cycles de vie' }).click();
  await dans('ancien', '#/modele/cycles');
}

test('dans le studio local', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/droits');
  await parcourir(page, () => page.getByRole('button', { name: 'Essayer le nouveau studio' }).click());
  await page.getByRole('button', { name: 'Essayer le nouveau studio' }).click();
  await expect(page.getByRole('button', { name: 'Revenir à l\'ancien studio' })).toBeVisible();
  await verifier(page, 'menu');
});

test('dans le Studio Web, depuis le menu du compte', async ({ page }) => {
  const banc = await (bancWeb.ouvrirBanc as any)({ wf: process.env.DEFAR_WF ?? null, comptes: true });
  try {
    banc.registre.admettre({ identifiant: 'awa@exemple.test', nom: 'Awa Exemple' });
    await banc.installer('gestion-salles', { awa: 'responsable' });
    await page.goto(`${banc.config.adresse}/invitation?jeton=${(comptes.creerComptes as any)(banc.config).inviter(banc.idDe('awa')).secret}`);
    for (const libelle of ['Mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(libelle, { exact: true }).fill('trois baobabs au bord');
    await page.getByRole('button', { name: 'Enregistrer et entrer' }).click();
    await page.waitForURL(`${banc.config.adresse}/`);
    await page.goto(`${banc.config.adresse}/p/gestion-salles/#/modele/droits`);
    await parcourir(page, async () => {
      await page.getByRole('button', { name: 'Compte de Awa Exemple' }).click();
      await page.getByRole('button', { name: 'Essayer le nouveau studio' }).click();
    });
  } finally { await banc.fermer(); }
});
