import { expect, test, verifier } from './outils';

test.use({ projet: 'vide', aPart: 'application-vide' });

test('projet vide : la page dit par où commencer, puis montre ses modules', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/application');
  const depart = page.getByRole('list', { name: 'Par où commencer' });
  await expect(depart.getByRole('listitem')).toHaveCount(4);
  await verifier(page, 'application-vide');
  await depart.getByRole('link', { name: 'Choisir' }).click();
  await expect(page.getByRole('heading', { name: 'Couleur principale' })).toBeVisible();
  await page.goBack();
  await depart.getByRole('button', { name: 'Créer un module' }).click();
  const d = page.getByRole('dialog', { name: 'Créer un module' });
  await d.getByRole('textbox', { name: /^Nom/ }).fill('Salles');
  await d.getByRole('button', { name: 'Créer le module' }).click();
  await expect(depart).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Objets de Salles' })).toBeVisible();
});
