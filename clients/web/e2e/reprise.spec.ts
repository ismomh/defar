// Page « Reprise de données » (maquette UX-R1 ; docs/client-web.md, « Reprise de données » ; projet d'épreuve fictif
// examples/epreuve-reprise) : l'opératrice contrôle puis applique les catégories en redéposant le même fichier ;
// le fichier des demandes a une ligne refusée, filtrée par colonne ; un agent sans reprise n'a ni l'entrée ni la page.
import { fileURLToPath } from 'node:url';
import { connecter, expect, test } from './outils';

const imports = fileURLToPath(new URL('../../../examples/epreuve-reprise/modules/fournitures/imports/', import.meta.url));

test("l'opératrice contrôle puis applique les catégories, en redéposant le même fichier", async ({ page }) => {
  await connecter(page, 'mariama', '/reprise');
  await expect(page.getByRole('heading', { level: 1, name: 'Reprise de données' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Reprise de données' })).toBeVisible();
  const cartes = page.locator('.df-reprise-carte');
  await expect(cartes).toHaveCount(2);
  // Ordre conseillé : les catégories avant les demandes, qui les citent.
  await expect(cartes.first()).toContainText("Catégories de l'ancien registre");
  await expect(cartes.nth(1)).toContainText("À faire après : Catégories de l'ancien registre, pas encore faite");
  await cartes.first().getByRole('button', { name: 'Ouvrir' }).click();

  await expect(page.getByRole('heading', { level: 2, name: 'Format attendu' })).toBeVisible();
  await expect(page.locator('.df-reprise-format')).toContainText('Windows-1252');
  await page.locator('.df-reprise-depot input[type=file]').setInputFiles(`${imports}categories-essai.csv`);
  await expect(page.locator('.df-reprise-fichier')).toContainText('categories-essai.csv');
  await page.getByRole('button', { name: 'Contrôler sans écrire' }).click();

  await expect(page.locator('.df-reprise-lot')).toHaveAttribute('data-statut', 'checked');
  await expect(page.locator('[data-compte="created"] strong')).toHaveText('2');
  await expect(page.getByText('Aucune ligne refusée : ce fichier peut être appliqué.')).toBeVisible();
  await page.getByRole('button', { name: 'Appliquer…' }).click();
  const fenetre = page.locator('.df-reprise-confirmation');
  await expect(fenetre.getByRole('button', { name: /Appliquer et écrire/ })).toBeDisabled();
  // Un autre fichier n'est pas reconnu : l'empreinte est vérifiée dans le navigateur.
  await fenetre.locator('input[type=file]').setInputFiles(`${imports}demandes-essai.csv`);
  await expect(fenetre.locator('.df-reprise-non-reconnu')).toBeVisible();
  await fenetre.locator('input[type=file]').setInputFiles(`${imports}categories-essai.csv`);
  await expect(fenetre.locator('.df-reprise-reconnu')).toBeVisible();
  await fenetre.getByRole('button', { name: /Appliquer et écrire 2/ }).click();

  await expect(page.locator('.df-reprise-lot')).toHaveAttribute('data-statut', 'applied');
  await expect(page.locator('.df-reprise-succes')).toContainText('Fichier appliqué');
  await expect(page.locator('.df-reprise-journal')).toContainText('Appliqué');
  await page.getByRole('button', { name: 'Retour aux reprises' }).first().click();
  await expect(page.locator('.df-reprise-carte').first()).toContainText('Appliquée');
});

test('les demandes ont une ligne refusée : le compte rendu la montre, filtrée par colonne, sans valeur du fichier', async ({ page }) => {
  await connecter(page, 'mariama', '/reprise/fournitures/demandes');
  await page.locator('.df-reprise-depot input[type=file]').setInputFiles(`${imports}demandes-essai.csv`);
  await page.getByRole('button', { name: 'Contrôler sans écrire' }).click();
  await expect(page.locator('.df-reprise-lot')).toHaveAttribute('data-statut', 'checked');
  await expect(page.locator('[data-compte="rejected"] strong')).toHaveText('1');
  await expect(page.getByText(/Ce fichier ne peut pas être appliqué/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Appliquer', exact: true })).toBeDisabled();
  const tableau = page.locator('.df-reprise-lignes .df-tableau');
  await expect(tableau.locator('tbody tr.ant-table-row')).toHaveCount(1);
  await expect(tableau).toContainText('Catégorie');
  // Filtre par colonne : la colonne Catégorie compte la ligne refusée.
  await page.locator('.df-reprise-colonne .ant-select').click();
  await page.locator('.ant-select-dropdown:visible').getByText('Catégorie (1 ligne refusée)').click();
  await expect(tableau.locator('tbody tr.ant-table-row')).toHaveCount(1);
  await page.getByText('Toutes (', { exact: false }).click();
  await expect(tableau.locator('tbody tr.ant-table-row')).toHaveCount(4);
});

test("un agent sans reprise n'a ni l'entrée de menu ni la page", async ({ page }) => {
  await connecter(page, 'awa', '/reprise');
  await expect(page.getByRole('heading', { name: "Vous n'avez pas accès à la reprise de données" })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Reprise de données' })).toHaveCount(0);
});
