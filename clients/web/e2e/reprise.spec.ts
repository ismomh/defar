// Page « Reprise de données » du client (docs/client-web.md, « Reprise de données » ; projet d'épreuve fictif
// examples/epreuve-reprise) : la chargée de reprise contrôle un fichier à blanc, lit les refus, applique un lot sans
// refus ; la demande reprise porte sa marque et l'entrée de reprise de son historique ; un agent n'a pas le menu.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { changerDePersona, connecter, expect, menu, message, test } from './outils';

const basic = (persona: string) => `Basic ${Buffer.from(`${persona}:essai`).toString('base64')}`;
const fichier = (nom: string) => readFileSync(fileURLToPath(new URL(`../../../examples/epreuve-reprise/modules/fournitures/imports/${nom}`, import.meta.url)));
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const carte = (page: Page, reprise: string) => page.locator(`[data-reprise="fournitures:${reprise}"]`);

async function controler(page: Page, reprise: string, nom: string, type = XLSX): Promise<void> {
  const c = carte(page, reprise);
  await c.getByLabel('Fichier à reprendre').setInputFiles({ name: nom, mimeType: type, buffer: fichier(nom) });
  await c.getByRole('button', { name: 'Contrôler' }).click();
  await expect(c.getByRole('region', { name: 'Compte rendu du lot' })).toBeVisible();
}

async function appliquer(page: Page, reprise: string): Promise<void> {
  const c = carte(page, reprise);
  await c.getByRole('button', { name: 'Appliquer' }).click();
  // La confirmation d'un lot précédent peut encore s'effacer : la dernière ouverte est la bonne.
  await page.locator('.ant-popover:visible').filter({ hasText: 'Appliquer le lot ?' }).last().getByRole('button', { name: 'Appliquer' }).click();
  await expect(c.getByRole('region', { name: 'Compte rendu du lot' })).toHaveAttribute('data-statut', 'applied');
}

test('un fichier en erreurs se contrôle sans rien écrire, ses refus par ligne, et ne s\'applique pas', async ({ page }) => {
  await connecter(page, 'zoe', '/reprise');
  await expect(menu(page, 'Reprise de données')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Reprise de données' })).toBeVisible();
  await expect(page.locator('.df-reprise-fenetre')).toHaveText('La reprise de données est ouverte.');
  await controler(page, 'demandes', 'demandes-erreurs.xlsx');
  const rendu = carte(page, 'demandes').getByRole('region', { name: 'Compte rendu du lot' });
  await expect(rendu).toContainText(/Contrôle à blanc, rien n'a été écrit : .*7 refusées/);
  await expect(rendu.locator('[data-issue="rejected"]').first()).toBeVisible();
  await expect(rendu).toContainText('Lignes, ligne 3');
  await expect(carte(page, 'demandes').getByRole('button', { name: 'Appliquer' })).toBeDisabled();
  // Rien n'a été écrit : aucune demande reprise.
  const demandes = await (await page.request.get('/api/data/fournitures/Demande', { headers: { authorization: basic('zoe') } })).json();
  expect(demandes.items.filter((d: { origine: string }) => d.origine === 'ANCIEN_REGISTRE')).toEqual([]);
});

test('catégories puis demandes appliquées ; la demande reprise porte sa marque et son entrée d\'historique', async ({ page }) => {
  await connecter(page, 'zoe', '/reprise');
  await controler(page, 'categories', 'categories.csv', 'text/csv');
  await expect(carte(page, 'categories')).toContainText('Le lot peut être appliqué, avec le même fichier.');
  await appliquer(page, 'categories');
  await expect(message(page, /^Lot appliqué/)).toBeVisible();

  await controler(page, 'demandes', 'demandes-essai.xlsx');
  const rendu = carte(page, 'demandes').getByRole('region', { name: 'Compte rendu du lot' });
  await expect(rendu).toContainText('4 créées');
  await expect(rendu).toContainText('Colonnes ignorées : Observations.');
  // Aucune ligne refusée : le compte rendu s'ouvre sur les avertissements (la demande en attente, sans référence).
  await expect(rendu.locator('[data-code="reference-absente"]')).toBeVisible();
  await appliquer(page, 'demandes');
  await expect(rendu).toContainText('Lot appliqué : 4 lignes lues, 4 créées');

  // Le journal des lots dit le lot appliqué.
  await carte(page, 'demandes').getByText('Journal des lots').click();
  await expect(carte(page, 'demandes').locator('.df-reprise-journal [data-statut="applied"]')).toHaveText('Appliqué');

  const demandes = await (await page.request.get('/api/data/fournitures/Demande?size=50', { headers: { authorization: basic('zoe') } })).json();
  const r101 = demandes.items.find((d: { numeroAncien: string }) => d.numeroAncien === 'R-101');
  await page.goto(`/e/fournitures/demande-detail/${r101.id}`);
  await expect(page.locator('.df-marque-reprise')).toContainText("Repris par la reprise « Demandes de l'ancien registre », par Zoé Exemple");
  await page.locator('.df-historique').getByText('Historique').click();
  await expect(page.locator('.df-historique-entree[data-source="import"]')).toContainText("Création par la reprise « Demandes de l'ancien registre », à l'état Validée");

  // Un agent n'a pas l'entrée de menu, et la page lui est introuvable.
  await changerDePersona(page, 'Léo Bernard');
  await expect(menu(page, 'Reprise de données')).toHaveCount(0);
  await page.goto('/reprise');
  await expect(page.getByText('Page introuvable')).toBeVisible();
});
