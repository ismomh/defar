// Le dossier de l'application : ses parties, sa version, et la feuille telle qu'elle s'imprime.
import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, verifier } from './outils';

test.use({ projet: 'suivi-achats', aPart: 'dossier' });
test.describe.configure({ mode: 'serial' });

const capturer = async (page: Page, nom: string, fullPage = false) => { const d = process.env.DEFAR_CAPTURES; if (d) { mkdirSync(d, { recursive: true }); await page.screenshot({ path: `${d}/${nom}.png`, fullPage }); } };
const feuille = (page: Page) => page.getByRole('article', { name: 'Dossier de validation, Suivi des achats' });

test('le dossier se lit, et ses parties se choisissent', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/bon');
  await page.getByRole('navigation', { name: 'Dans cette partie' }).getByRole('link', { name: 'Dossier à imprimer' }).click();
  const papier = feuille(page);
  await expect(papier).toContainText('L\'application compte 10 objets, 2 circuits d\'approbation et 7 rôles.');
  await expect(papier).toContainText('un seul de ces accords suffit');
  await expect(papier.getByText('Nom et signature')).toBeAttached();
  for (const [largeur, theme] of [[1360, 'light'], [1024, 'dark'], [390, 'light']] as const) {
    await page.setViewportSize({ width: largeur, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await verifier(page, `dossier ${largeur} ${theme}`);
    await capturer(page, `dossier-${largeur}`);
  }
  await page.getByRole('checkbox', { name: 'Qui fait quoi' }).uncheck({ force: true });
  await expect(papier.getByRole('heading', { name: 'Qui fait quoi' })).toHaveCount(0);
  await expect(papier.getByRole('heading', { name: 'Règles et contrôles' })).toBeVisible();
});

test('à l\'impression, il ne reste que la feuille', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/dossier');
  await expect(feuille(page)).toBeVisible();
  await page.evaluate(() => { (window as any).imprime = 0; window.print = () => { (window as any).imprime += 1; }; });
  await page.getByRole('button', { name: 'Imprimer ou enregistrer en PDF' }).click();
  expect(await page.evaluate(() => (window as any).imprime)).toBe(1);
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('navigation', { name: 'Studio' })).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeHidden();
  await expect(page.getByRole('checkbox', { name: 'Qui fait quoi' })).toBeHidden();
  await expect(feuille(page)).toBeVisible();
  // La feuille coule d'une page à l'autre, au lieu d'être coupée à la hauteur de la fenêtre.
  const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true, ...(process.env.DEFAR_CAPTURES ? { path: `${process.env.DEFAR_CAPTURES}/dossier.pdf` } : {}) });
  expect((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length).toBeGreaterThan(3);
});

test('le travail en cours a son dossier', async ({ page, studio }) => {
  const { empreinteElement } = await studio.api('/api/modele/element?sorte=entite&module=achats&nom=Fournisseur');
  await studio.api('/api/saisies', { empreinteElement, operation: { op: 'modifierEntite', module: 'achats', entite: 'Fournisseur', changements: { label: { singular: 'Prestataire', plural: 'Prestataires' } } }, element: { sorte: 'entite', module: 'achats', nom: 'Fournisseur' } });
  await studio.ouvrir(page, '#/dossier');
  await expect(feuille(page)).toContainText('Version 0.');
  await expect(feuille(page)).not.toContainText('Prestataire');
  await page.getByRole('button', { name: /Version/ }).click();
  await page.getByRole('option', { name: 'Travail en cours, non publié' }).click();
  await expect(feuille(page)).toContainText('Travail en cours, non publié.');
  await expect(feuille(page)).toContainText('Prestataire');
});
