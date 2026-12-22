// Galerie des composants : chaque état d'une liste et de la fiche, dans les deux thèmes, sans erreur ni violation axe.
import { expect, test } from '@playwright/test';
import { verifierAccessibilite } from './outils';

for (const theme of ['light', 'dark'] as const) {
  test(`galerie, thème ${theme === 'light' ? 'clair' : 'sombre'} : tous les états, sans violation d'accessibilité`, async ({ page }) => {
    const messages: string[] = [];
    // Deux cas rendent exprès une erreur : ils sont simulés en mémoire, le navigateur n'a donc rien à en dire.
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') messages.push(m.text()); });
    page.on('pageerror', (e) => messages.push(e.message));
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/galerie.html');
    const cas = (nom: string) => page.getByRole('region', { name: nom, exact: true });
    await expect(cas('Liste et fiche à côté').getByRole('complementary')).toContainText('1 sur 24');
    await expect(cas('Liste vide')).toContainText('Aucune commande pour le moment');
    await expect(cas('Aucun résultat')).toContainText('Aucun résultat pour ces critères');
    await expect(cas('Première lecture').getByRole('status', { name: 'Chargement de la liste' })).toBeVisible();
    await expect(cas('Lecture en échec').getByRole('button', { name: 'Réessayer' })).toBeVisible();
    await expect(cas('Accès refusé')).toContainText('Votre profil ne donne pas accès');
    await expect(cas('Fiche en pleine page').getByRole('button', { name: 'Enregistrer' })).toBeVisible();
    await verifierAccessibilite(page);
    expect(messages).toEqual([]);
  });
}
