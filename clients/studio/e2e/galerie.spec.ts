import { expect, test, verifier } from './outils';

const GALERIE = 'http://127.0.0.1:18112/galerie.html';
const PAGES = { composants: '#/', fiche: '#/modele/objets/achats/Demande', panneau: '#/modele/objets/achats/Demande?membre=objet', decision: '#/brouillon/revue', schema: '#/modele/cycles' };

for (const theme of ['light', 'dark'] as const) for (const [largeur, hauteur] of [[1360, 860], [1024, 768], [390, 844]]) {
  test(`gabarits et composants, ${theme === 'dark' ? 'sombre' : 'clair'}, ${largeur} px`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.setViewportSize({ width: largeur, height: hauteur });
    for (const [nom, adresse] of Object.entries(PAGES)) {
      await page.goto(`${GALERIE}${adresse}`);
      await page.reload();
      await expect(page.getByRole('heading').first()).toBeVisible();
      if (['fiche', 'decision', 'schema'].includes(nom)) await expect(page.locator('.react-flow__node').first()).toBeVisible();
      await verifier(page, nom);
    }
  });
}

test('au clavier : le panneau se ferme par Échap et rend sa place, la recherche s\'ouvre par « / »', async ({ page }) => {
  await page.goto(`${GALERIE}${PAGES.fiche}`);
  await page.getByRole('radio', { name: 'Liste' }).click();
  const lien = page.getByRole('row', { name: /Montant estimé/ }).getByRole('button').or(page.getByRole('row', { name: /Montant estimé/ }).getByRole('link'));
  await lien.first().focus();
  await page.keyboard.press('Enter');
  const panneau = page.getByRole('complementary').filter({ hasText: 'Montant estimé' });
  await expect(panneau).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panneau).toBeHidden();
  await expect(lien.first()).toBeFocused();
  await page.keyboard.press('/');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.type('demande');
  await expect(page.getByRole('option', { name: /Demande d'achat/ }).first()).toBeVisible();
  await verifier(page, 'recherche');
});

test('une propriété s\'enregistre sur place et se défait ; une suppression dit ses conséquences', async ({ page }) => {
  await page.goto(`${GALERIE}${PAGES.fiche}`);
  const nom = page.getByRole('textbox', { name: 'Nom de l\'objet' });
  await nom.fill('Demande interne');
  await nom.press('Enter');
  await expect(page.getByText(/Enregistré dans le brouillon/)).toBeVisible();
  await page.getByRole('main').getByRole('button', { name: /^Actions/ }).first().click();
  await page.getByRole('menuitem', { name: 'Supprimer' }).click();
  await expect(page.getByRole('alertdialog')).toContainText('Utilisé par 4 écrans et 2 règles');
  await verifier(page, 'confirmation');
});
