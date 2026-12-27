import { expect, test, verifier } from './outils';

test.use({ projet: 'suivi-achats' });
const CYCLE = '#/modele/cycles/achats/demander-achat/workflow';
for (const theme of ['light', 'dark'] as const) for (const [largeur, hauteur] of [[1360, 860], [1024, 768], [390, 844]]) {
  test(`cycles : schéma, fiche, panneaux, ${theme === 'dark' ? 'sombre' : 'clair'}, ${largeur} px`, async ({ page, studio }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.setViewportSize({ width: largeur, height: hauteur });
    const vues = { schema: `${CYCLE}?vue=schema`, choisi: `${CYCLE}/refuser?vue=schema`, fiche: CYCLE, transition: `${CYCLE}/viser`, circuit: `${CYCLE}?circuit=visa`, etape: `${CYCLE}?circuit=visa&etape=1` };
    await studio.ouvrir(page, CYCLE);
    await page.evaluate(() => localStorage.setItem('defar-vue:cycles', 'liste'));
    for (const [nom, adresse] of Object.entries(vues)) {
      await studio.ouvrir(page, adresse);
      await page.reload();
      await expect(nom === 'schema' || nom === 'choisi' ? page.locator('.react-flow__node').first() : page.getByRole('heading', { level: 2 }).first()).toBeVisible();
      await expect(page.locator('.silhouette')).toHaveCount(0);
      await verifier(page, nom);
      if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/cycles-${nom}-${theme}-${largeur}.png` });
      if (process.env.DEFAR_CAPTURES && nom === 'fiche') { await page.locator('#partie-circuits').scrollIntoViewIfNeeded(); await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/cycles-circuits-${theme}-${largeur}.png` }); }
    }
  });
}
