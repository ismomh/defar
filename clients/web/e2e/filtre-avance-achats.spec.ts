// Filtre avancé d'une liste (docs/conception-listes-avancees.md) : ET et OU, phrase en clair, adresse, export.
// @ts-expect-error module JavaScript de l'outillage, sans déclaration de types
import { lireXlsx } from '../../../src/tableur/xlsx.js';
import type { Locator, Page } from '@playwright/test';
import { connecter, expect, exporter, lignes, menu, test, verifierAccessibilite } from './outils';

async function choisir(page: Page, ligne: Locator, nom: string, option: string) {
  await ligne.getByLabel(nom, { exact: true }).click();
  await page.locator('.ant-select-dropdown:visible').getByText(option, { exact: true }).click();
  // La liste déroulante finit de se fermer : la suivante ne se confond pas avec elle.
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
}

test('« refusée, ou urgente » : la liste, sa phrase, son adresse et son export disent la même chose', async ({ page }) => {
  await connecter(page, 'moussa');
  await menu(page, 'Mes demandes').click();
  await expect(lignes(page).first()).toBeVisible();
  const toutes = await lignes(page).count();
  const compter = async (texte: string | RegExp) => lignes(page).filter({ hasText: texte }).count();
  const refusees = await compter('Refusée');
  await page.getByRole('button', { name: /^Filtrer/ }).click();
  await page.getByRole('menuitem', { name: 'Filtre avancé (ET / OU)' }).click();
  const editeur = page.getByRole('dialog', { name: 'Filtre avancé' });
  const conditions = editeur.getByRole('group', { name: /^Condition sur/ });
  // Rien n'est appliqué tant que la condition proposée n'est pas remplie.
  await expect(editeur).toContainText('aucune condition remplie');
  await expect(lignes(page)).toHaveCount(toutes);
  await choisir(page, conditions.first(), 'Valeur de Statut', 'Refusée');
  await expect(lignes(page)).toHaveCount(refusees);
  await choisir(page, editeur, 'Lien des conditions', 'au moins une');
  await editeur.getByRole('button', { name: 'Ajouter une condition', exact: true }).click();
  await choisir(page, conditions.nth(1), 'Champ', 'Urgence');
  await expect(conditions).toHaveCount(2);
  await conditions.nth(1).getByLabel('Valeur de Urgence').click();
  const code = page.locator('.ant-select-dropdown:visible .ant-select-item-option').last();
  const urgence = (await code.textContent())!;
  await code.click();
  await expect(editeur).toContainText(`En clair : Statut est Refusée ou Urgence est ${urgence}`);
  if (process.env.CAPTURE_AVANCE) await page.screenshot({ path: process.env.CAPTURE_AVANCE });
  // La liste déroulante qui vient de servir finit de se fermer.
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
  await verifierAccessibilite(page);
  await editeur.getByRole('button', { name: 'Fermer' }).click();
  const phrase = page.locator('.df-filtre-phrase');
  await expect(phrase).toContainText(`où Statut est Refusée ou Urgence est ${urgence}`);
  const affichees = await lignes(page).count();
  expect(affichees).toBeGreaterThanOrEqual(refusees);
  expect(affichees).toBeLessThan(toutes);
  // L'adresse suffit à retrouver la liste, filtre compris.
  await page.reload();
  await expect(phrase).toContainText('où Statut est Refusée ou');
  await expect(lignes(page)).toHaveCount(affichees);
  const { octets } = await exporter(page, 'Exporter', 'Excel (.xlsx)');
  expect((lireXlsx(octets, { sheet: 'Données' }) as { lignes: unknown[] }).lignes).toHaveLength(affichees);
  await page.getByRole('button', { name: 'Retirer le filtre avancé' }).click();
  await expect(lignes(page)).toHaveCount(toutes);
  await expect(page).not.toHaveURL(/fa=/);
});
