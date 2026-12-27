// Parcours 5 mesuré avant la refonte (docs/design/refonte-studio/mesures-depart.md) : dans un grand projet, trouver un objet
// et les écrans qui le montrent, 4 clics au plus.
import { expect, test } from './outils';

test.use({ projet: 'guichet-epreuve', aPart: 'parcours-5' });

for (const largeur of [1360, 390]) test(`parcours 5 : un objet et ses écrans (${largeur} px)`, async ({ page, studio }) => {
  await page.setViewportSize({ width: largeur, height: 860 });
  await page.addInitScript(() => localStorage.setItem('defar-vue:objets', 'liste'));
  let clics = 0;
  const clic = async (l: any) => { await l.click(); clics += 1; };
  await studio.ouvrir(page, '#/modele/regles');
  if (largeur < 720) await clic(page.getByRole('button', { name: /menu/i }).first());
  await clic(page.getByRole('link', { name: 'Objets gérés', exact: true }));
  await clic(page.locator('.liste').getByRole('button', { name: /^Santé/ }));
  await clic(page.locator('.liste a[href="#/modele/objets/sante/VisiteAptitude"]'));
  await clic(page.locator('.fiche a[href^="#/modele/ecrans/sante/"]').first());
  await expect(page).toHaveURL(/ecran/);
  console.log(`parcours 5, ${largeur} px : ${clics} clics`);
  expect(clics).toBeLessThanOrEqual(largeur < 720 ? 5 : 4);
});
