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

test('un attribut supprimé : ce qui le citait se corrige d\'un clic, montré avant, et s\'annule', async ({ page, studio }) => {
  const fichier = join(studio.dossier, 'modules/reservations/domain.json');
  const domaine = JSON.parse(readFileSync(fichier, 'utf8'));
  domaine.entities.Reservation.relations.salle.target = 'Salle';
  delete domaine.entities.Salle.attributes.capacite;
  writeFileSync(fichier, `${JSON.stringify(domaine, null, 2)}\n`);
  await studio.ouvrir(page, '#/anomalies');
  const corriger = page.getByRole('button', { name: 'Corriger…' });
  await expect(corriger.first()).toBeVisible();
  const total = async () => (await studio.api('/api/anomalies')).total;
  const avant = await total();
  await verifier(page, 'anomalies : corriger');
  if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/corriger-liste.png` });
  await corriger.first().click();
  const d = page.getByRole('alertdialog', { name: 'Corriger cette anomalie' });
  await expect(d.getByText(/qui n'existe plus/).first()).toBeVisible();
  await expect(d.locator('.consequences')).toBeVisible();
  expect(await total(), 'rien n\'est écrit avant de confirmer').toBe(avant);
  await verifier(page, 'anomalies : confirmer');
  if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/corriger.png` });
  await d.getByRole('button', { name: 'Corriger', exact: true }).click();
  await expect(d).toBeHidden();
  await expect.poll(total).toBeLessThan(avant);
  await page.getByRole('button', { name: /^Annuler/ }).first().click();
  await expect.poll(total).toBe(avant);
});
