// Thème d'organisation : servi par /api/meta/public, appliqué à la coquille, sans violation axe en clair ni en sombre.
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { connecter, verifierAccessibilite } from './outils';

const { themes } = JSON.parse(readFileSync(new URL('../../../deploiement/themes/themes.json', import.meta.url), 'utf8'));

for (const mode of ['light', 'dark'] as const) {
  test(`le thème BCEAO s'applique et reste lisible, ${mode === 'light' ? 'clair' : 'sombre'}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: 'reduce' });
    // Le serveur des parcours tourne sans thème d'organisation : sa réponse est complétée comme le ferait DEFAR_THEMES.
    await page.route('**/api/meta/public', async (route) => {
      const reponse = await route.fetch();
      await route.fulfill({ response: reponse, json: { ...await reponse.json(), theme: { name: 'bceao', ...themes.bceao, label: undefined } } });
    });
    await connecter(page, 'fatou', '/e/reservations/salle-list');
    const variable = (nom: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), nom);
    expect(await variable('--df-accent')).toBe(themes.bceao[mode].accent);
    expect(await variable('--df-filet')).toBe('#E8AD19');
    await expect(page.locator('.df-entete')).toHaveCSS('box-shadow', /rgb\(232, 173, 25\).*inset/);
    await verifierAccessibilite(page);
    await page.getByRole('link', { name: 'Baobab', exact: true }).click();
    await expect(page.locator('.df-panneau')).toBeVisible();
    await verifierAccessibilite(page);
  });
}
