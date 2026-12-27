import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, verifier } from './outils';

test.use({ projet: 'gestion-salles', aPart: 'anomalies' });

test('valide, puis une erreur : elle se filtre, garde son adresse et mène à l\'élément', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/anomalies');
  await expect(page.getByText('Aucune anomalie : le modèle est valide')).toBeVisible();
  const fichier = join(studio.dossier, 'modules/reservations/domain.json');
  const domaine = JSON.parse(readFileSync(fichier, 'utf8'));
  domaine.entities.Reservation.relations.salle.target = 'Inconnue';
  writeFileSync(fichier, `${JSON.stringify(domaine, null, 2)}\n`);
  await page.reload();
  await expect(page.getByText('Erreur', { exact: true }).first()).toBeVisible();
  await verifier(page, 'anomalies');
  await page.getByRole('button', { name: /Gravité$/ }).click();
  await page.getByRole('option', { name: 'Points d\'attention' }).click();
  await expect(page).toHaveURL(/gravite=avertissement/);
  await page.getByRole('link', { name: 'Retirer les filtres' }).click();
  await page.getByRole('button', { name: /Module$/ }).click();
  await page.getByRole('option').nth(1).click();
  await expect(page).toHaveURL(/module=/);
  await page.getByText('Détail technique').first().click();
  await expect(page.getByText(/^Code :/).first()).toBeVisible();
  await page.goto(page.url().replace(/#.*/, '#/modele/scenarios'));
  await expect(page.getByRole('link', { name: /^Voir (l'erreur|les \d+ erreurs)/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tout jouer' })).toBeDisabled();
  await page.getByRole('link', { name: /^Voir (l'erreur|les \d+ erreurs)/ }).click();
  await page.locator('.anomalies').getByRole('link').first().click();
  await expect(page).toHaveURL(/panneau=|modele\/objets/);
});
