// Vue du gestionnaire des remplacements (maquette UX-I ; projet d'épreuve fictif examples/epreuve-cloisonnement) : Nora
// nomme Inès à la place de Yann ; le remplaçant doit porter le rôle exigé.
import { connecter, expect, message, test, verifierAccessibilite } from './outils';

test('Nora nomme Inès à la place de Yann, puis arrête le remplacement', async ({ page }) => {
  await connecter(page, 'nora', '/remplacements');
  await expect(page.getByText(/^Vous gérez les remplacements du module /)).toBeVisible();
  await expect(page.getByText('Aucun remplacement déclaré dans ces modules.')).toBeVisible();
  await page.getByRole('button', { name: 'Remplacer une personne absente' }).click();
  const carte = page.getByRole('region', { name: 'Nouveau remplacement' });
  const choisir = async (champ: string, texte: string, nom: string) => {
    await carte.getByRole('combobox', { name: champ }).fill(texte);
    await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: nom }).click();
  };
  await choisir('Personne absente', 'yann', 'Yann Carre');
  // Zoé n'a pas le rôle exigé : la recherche ne la propose pas.
  await carte.getByRole('combobox', { name: 'Remplaçant' }).fill('zoe');
  await expect(page.locator('.ant-select-dropdown:visible').last()).toContainText('Personne de ce nom ne peut décider à cette place.');
  await choisir('Remplaçant', 'ines', 'Inès Robert');
  await carte.getByLabel('Au (inclus)').fill('08/01/2027');
  await carte.getByLabel('Au (inclus)').press('Enter');
  await expect(page.locator('.ant-picker-dropdown:visible')).toHaveCount(0);
  await verifierAccessibilite(page);
  await carte.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(message(page, 'Remplacement enregistré.')).toBeVisible();
  const ligne = page.locator('[data-remplacement]');
  await expect(ligne).toContainText('Yann Carre');
  await expect(ligne).toContainText('Inès Robert');
  await expect(ligne).toContainText('Déclaré par Nora Lambert');
  await expect(page.locator('.ant-message-notice')).toHaveCount(0);
  await verifierAccessibilite(page);
  await ligne.getByRole('button', { name: /^Arrêter/ }).click();
  await ligne.getByRole('button', { name: 'Arrêter', exact: true }).click();
  await expect(ligne).toHaveAttribute('data-statut', 'stopped');
  await page.getByText('Les miens', { exact: true }).click();
  await expect(page.getByText('Vous ne remplacez personne.')).toBeVisible();
});

test('qui ne gère rien ne voit que les siens', async ({ page }) => {
  await connecter(page, 'lea', '/remplacements');
  await expect(page.getByRole('heading', { level: 2, name: 'Mes remplaçants' })).toBeVisible();
  await expect(page.getByText('Ceux que je gère')).toHaveCount(0);
});
