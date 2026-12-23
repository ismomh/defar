// Liste groupée (docs/conception-listes-avancees.md) : comptes et totaux du serveur, groupes repliables, clavier, vue enregistrée.
import { connecter, expect, filtrer, lignes, panneau, test, verifierAccessibilite } from './outils';

test('grouper par état : comptes, repli, ouverture d\'une ligne, recherche, adresse', async ({ page }) => {
  await connecter(page, 'fatou', '/e/achats/commande-list');
  await expect(lignes(page).first()).toBeVisible();
  const deDonnees = page.locator('.df-tableau tbody tr.ant-table-row:not(.df-ligne-de-groupe)');
  const toutes = await deDonnees.count();
  await page.getByRole('button', { name: 'Affichage' }).click();
  await page.getByLabel('Regrouper par').click();
  await page.locator('.ant-select-dropdown:visible').getByText('Statut', { exact: true }).click();
  await page.getByRole('button', { name: 'Affichage · groupé' }).click();
  await expect(page.getByRole('dialog', { name: 'Affichage de la liste' })).toBeHidden();
  const groupes = page.locator('.df-groupe-bascule');
  await expect(groupes).toHaveCount(2);
  await expect(deDonnees).toHaveCount(toutes);
  const comptes = await page.locator('.df-groupe-bascule .df-vue-compte').allTextContents();
  expect(comptes.reduce((n, c) => n + Number(c), 0)).toBe(toutes);
  await expect(page.locator('.df-groupe-somme').first()).toContainText(/^Total .*CFA/);
  await verifierAccessibilite(page);
  if (process.env.CAPTURE_GROUPES) await page.screenshot({ path: process.env.CAPTURE_GROUPES });

  // Replier retire les lignes du groupe, pas son compte.
  await groupes.first().click();
  await expect(groupes.first()).toHaveAttribute('aria-expanded', 'false');
  await expect(deDonnees).toHaveCount(toutes - Number(comptes[0]));
  await groupes.first().click();
  await expect(deDonnees).toHaveCount(toutes);

  // Le regroupement est dans l'adresse ; il cède à une recherche, et revient.
  await expect(page).toHaveURL(/groupe=statut/);
  await page.reload();
  await expect(groupes).toHaveCount(2);
  await page.getByLabel('Rechercher dans la liste').fill('fauteuils');
  await expect(page.getByText('Le regroupement reprendra à la fin de la recherche.')).toBeVisible();
  await expect(groupes).toHaveCount(0);
  await expect(lignes(page)).toHaveCount(1);
  await page.getByLabel('Rechercher dans la liste').fill('');
  await expect(groupes).toHaveCount(2);

  // Ouvrir une ligne, passer à la suivante d'un groupe à l'autre.
  await deDonnees.first().getByRole('link').click();
  await expect(panneau(page)).toBeVisible();
  await expect(groupes).toHaveCount(2);
  await panneau(page).getByRole('button', { name: 'Élément suivant' }).click();
  await expect(page.locator('.df-serrees > .df-ligne-choisie')).toHaveCount(1);
  await expect(page.locator('.df-groupe-serre').nth(1).locator('.df-ligne-choisie')).toHaveCount(1);
  await page.keyboard.press('Escape');

  // Un filtre restreint les groupes ; la vue enregistrée garde le regroupement.
  await filtrer(page, 'Statut', 'Commandée');
  await expect(groupes).toHaveCount(1);
  await page.getByRole('button', { name: 'Enregistrer la vue…' }).click();
  await page.getByRole('dialog', { name: 'Enregistrer comme vue personnelle' }).getByLabel('Nom de la vue').fill('Par état');
  await page.keyboard.press('Enter');
  await page.getByRole('group', { name: 'Vues de la liste' }).getByRole('button', { name: /^Tout le suivi/ }).click();
  await expect(groupes).toHaveCount(0);
  await page.getByRole('group', { name: 'Vues de la liste' }).getByRole('button', { name: /Par état/ }).click();
  await expect(groupes).toHaveCount(1);
});
