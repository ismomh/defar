// Parcours 3 mesuré avant la refonte (docs/design/refonte-studio/mesures-depart.md) : expliquer un droit, 5 clics au plus.
import { expect, test } from './outils';

test.use({ projet: 'epreuve-cloisonnement', aPart: 'parcours-3' });

for (const largeur of [1360, 390]) test(`parcours 3 : expliquer un droit (${largeur} px)`, async ({ page, studio }) => {
  await page.setViewportSize({ width: largeur, height: 860 });
  let clics = 0;
  const clic = async (l: any) => { await l.click(); clics += 1; };
  await studio.ouvrir(page, '#/modele/objets');
  if (largeur < 720) await clic(page.getByRole('button', { name: /menu/i }).first());
  await clic(page.getByRole('link', { name: 'Droits', exact: true }));
  await clic(page.getByRole('link', { name: 'Expliquer un droit' }));
  // Un choix dans une liste compte pour un, comme avant : la liste du système s'ouvrait et se choisissait d'un geste.
  for (const [label, rang] of [[/Personne du jeu d'essai$/, 2], [/Objet$/, 1], [/Enregistrement$/, 1]] as const) {
    await clic(page.getByRole('button', { name: label }));
    const option = page.getByRole('option').nth(rang);
    const nom = (await option.locator('span').first().textContent())!;
    await option.click();
    await expect(page.getByRole('button', { name: label })).toContainText(nom);
  }
  await expect(page.locator('[data-reponse]')).toBeVisible();
  console.log(`parcours 3, ${largeur} px : ${clics} clics`);
  expect(clics).toBeLessThanOrEqual(largeur < 720 ? 6 : 5);
});
