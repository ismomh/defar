// Export d'une liste par le serveur (docs/contrat-api.md, « Export d'un tableau ») : filtrer puis exporter
// en Excel, avec les seuls critères de l'utilisateur ; refus du serveur dit à l'utilisateur.
// @ts-expect-error module JavaScript de l'outillage, sans déclaration de types
import { lireXlsx } from '../../../src/tableur/xlsx.js';
import { connecter, expect, exporter, filtrer, lignes, menu, message, test } from './outils';

test('filtrer puis exporter en Excel : le fichier a les lignes de la liste', async ({ page }) => {
  await connecter(page, 'moussa');
  await menu(page, 'Mes demandes').click();
  await expect(lignes(page).first()).toBeVisible();
  const avant = await lignes(page).count();
  await filtrer(page, 'Statut', 'Refusée');
  await expect.poll(() => lignes(page).count()).toBeLessThan(avant);
  const affichees = await lignes(page).count();
  const { nom, octets, requete } = await exporter(page, 'Exporter', 'Excel (.xlsx)');
  expect(nom).toMatch(/\.xlsx$/);
  // La règle et le tri de la liste ne sont pas renvoyés : le serveur les applique lui-même.
  expect(requete.get('format')).toBe('xlsx');
  expect(requete.get('sort')).toBeNull();
  expect(requete.get('filter')).not.toContain('rule');
  const { entetes, lignes: rangees } = lireXlsx(octets, { sheet: 'Données' }) as { entetes: { nom: string }[]; lignes: unknown[] };
  expect(entetes.map((x) => x.nom)).toContain('Objet');
  expect(affichees).toBeGreaterThan(0);
  expect(rangees).toHaveLength(affichees);
});

test('un export refusé par le serveur dit pourquoi', async ({ page, console: messages }) => {
  await connecter(page, 'fatou');
  await menu(page, 'Mes demandes').click();
  await page.route('**/export?*', (r) => r.fulfill({ status: 422, contentType: 'application/problem+json', body: JSON.stringify({ code: 'export-too-large', title: 'Export trop volumineux', detail: '20 001 lignes à exporter, 20 000 au plus : affinez les filtres.' }) }));
  await page.getByRole('button', { name: 'Exporter' }).click();
  await page.getByRole('menuitem', { name: 'Excel (.xlsx)' }).click();
  await expect(message(page, '20 000 au plus')).toBeVisible();
  const reste = messages.filter((m) => !m.includes('status of 422'));
  messages.length = 0;
  messages.push(...reste);
});
