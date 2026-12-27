// Les pages du lot S5, à trois largeurs, dans les deux thèmes : rien qui déborde, aucune erreur d'accessibilité grave.
import { mkdirSync } from 'node:fs';
import { expect, test, verifier } from './outils';

test.use({ projet: 'epreuve-cloisonnement', aPart: 'droits-vues' });

const VUES = [['droits', '#/modele/droits'], ['droits-module', '#/modele/droits/acces'], ['explication', '#/modele/droits/@expliquer'], ['structures', '#/modele/structures?vue=schema'], ['parametres', '#/modele/parametres/acces'], ['application', '#/modele/application']];
for (const [largeur, theme] of [[1360, 'light'], [1024, 'dark'], [390, 'light'], [390, 'dark']] as const) {
  test(`droits et cadre du modèle, ${theme === 'dark' ? 'sombre' : 'clair'}, ${largeur} px`, async ({ page, studio }) => {
    await page.setViewportSize({ width: largeur, height: 860 });
    await page.emulateMedia({ colorScheme: theme });
    const dossier = process.env.DEFAR_CAPTURES;
    if (dossier) mkdirSync(dossier, { recursive: true });
    for (const [nom, adresse] of VUES) {
      await studio.ouvrir(page, adresse);
      await expect(page.locator('main :is(h1, h2):visible').first()).toBeVisible();
      await expect(page.locator('main .silhouette, main [aria-busy="true"]')).toHaveCount(0);
      await verifier(page, `${nom} ${largeur} ${theme}`);
      if (dossier) await page.screenshot({ path: `${dossier}/${nom}-${largeur}-${theme}.png` });
    }
  });
}
