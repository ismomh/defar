import { expect, test, verifier } from './outils';

test.use({ projet: 'vide', aPart: 'gestes-vide' });

test('module vide : le premier objet se crée dans le schéma', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/application');
  await page.getByRole('button', { name: 'Créer un module', exact: true }).first().click();
  const d = page.getByRole('dialog', { name: 'Créer un module' });
  await d.getByRole('textbox', { name: /^Nom/ }).first().fill('Prêts');
  await d.getByRole('button', { name: 'Créer le module', exact: true }).click();
  await expect(d).toBeHidden();
  await studio.ouvrir(page, '#/modele/objets/prets?vue=schema');
  const f = page.getByRole('form', { name: 'Premier objet' });
  await f.getByRole('button', { name: 'Créer l\'objet' }).click();
  await expect(f).toContainText('Ce champ est obligatoire.');
  await f.getByRole('textbox', { name: /^Nom/ }).fill('Demande de prêt');
  await verifier(page, 'premier objet');
  if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/gestes-vide.png` });
  await f.getByRole('textbox', { name: /^Nom/ }).press('Enter');
  await expect(page.locator('.react-flow__node')).toHaveCount(1);
  await expect(page.getByRole('complementary', { name: 'Détail' }).getByRole('heading', { name: 'Demande de prêt' })).toBeVisible();
});
