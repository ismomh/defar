// Modèles de cycle de vie de l'organisation, tenus depuis le studio (docs/conception-generer-depuis-un-objet.md, G4).
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, verifier } from './outils';

const fichier = join(mkdtempSync(join(tmpdir(), 'defar-modeles-')), 'modeles.json');
process.env.DEFAR_MODELES_DE_CYCLE = fichier;
test.use({ projet: 'gestion-salles', aPart: 'modeles-organisation' });

test('proposer un cycle à l\'organisation, ne plus proposer un modèle fourni, puis le rétablir', async ({ page, studio }) => {
  test.setTimeout(60_000);
  await studio.ouvrir(page, '#/modele/cycles?vue=schema');
  await page.getByRole('button', { name: /^Actions/ }).first().click();
  await page.getByRole('menuitem', { name: 'Garder ce cycle comme modèle…' }).click();
  const d = page.getByRole('dialog', { name: 'Garder ce cycle comme modèle' });
  await d.getByRole('textbox', { name: /^Nom du modèle/ }).fill('Réservation à valider');
  await d.getByRole('radio', { name: /^Dans tous les projets/ }).check();
  await verifier(page, 'garder pour l\'organisation');
  await d.getByRole('button', { name: 'Garder comme modèle' }).click();
  const organisation = page.getByRole('region', { name: 'Organisation' });
  await expect(organisation.getByRole('heading', { name: 'Réservation à valider' })).toBeVisible({ timeout: 20_000 });
  expect(JSON.parse(readFileSync(fichier, 'utf8')).templates).toHaveProperty('reservation-a-valider');
  // Rien au brouillon : ce modèle n'est pas du projet.
  await expect(page.getByRole('region', { name: 'Ce projet' }).getByRole('listitem')).toHaveCount(0);
  await organisation.getByRole('listitem').filter({ hasText: 'Publication' }).getByRole('button', { name: /Actions/ }).click();
  await page.getByRole('menuitem', { name: 'Ne plus proposer' }).click();
  await expect(organisation.getByRole('heading', { name: 'Publication' })).toHaveCount(0);
  await verifier(page, 'modèles de l\'organisation');
  if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/generer-organisation.png`, fullPage: true });
  await page.getByRole('button', { name: 'Proposer de nouveau' }).click();
  await expect(organisation.getByRole('heading', { name: 'Publication' })).toBeVisible();
  // Copié dans le projet, il entre au brouillon et passe devant.
  await organisation.getByRole('listitem').filter({ hasText: 'Publication' }).getByRole('button', { name: /Actions/ }).click();
  await page.getByRole('menuitem', { name: 'Copier dans ce projet' }).click();
  await expect(page.getByRole('region', { name: 'Ce projet' }).getByRole('heading', { name: 'Publication' })).toBeVisible({ timeout: 20_000 });
});
