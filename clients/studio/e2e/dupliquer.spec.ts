import { expect, test, verifier } from './outils';

test.use({ projet: 'gestion-salles', aPart: 'dupliquer' });

test('dupliquer une fonctionnalité : nommer, lire ce qui est repris, relire la proposition', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/regles/reservations/valider-reservation');
  const ouvrir = async () => { await page.getByRole('button', { name: /^Actions/ }).first().click(); await page.getByRole('menuitem', { name: 'Dupliquer…' }).click(); };
  await ouvrir();
  const d = page.getByRole('dialog', { name: 'Dupliquer une fonctionnalité' });
  // Le cycle de vie est ailleurs : la fenêtre mène à la fonctionnalité qui le porte.
  await d.getByRole('button', { name: 'Dupliquer « Réserver une salle »' }).click();
  await d.getByRole('button', { name: 'Voir ce qui sera repris' }).click();
  await expect(d.getByRole('status')).toContainText('Corrigez les champs signalés');
  await d.getByRole('textbox', { name: /^Nom de la nouvelle/ }).fill('Réserver un véhicule');
  await d.getByRole('textbox', { name: /^Ce qu'on y gère/ }).fill('Réservation de véhicule');
  await expect(d.getByRole('checkbox', { name: /^Valider/ })).toBeChecked();
  await verifier(page, 'dupliquer : noms');
  await d.getByRole('button', { name: 'Voir ce qui sera repris' }).click();
  await expect(d.getByText('« Réserver un véhicule » reprendra')).toBeVisible({ timeout: 20_000 });
  await expect(d.locator('.copie-repris')).toContainText('Réservation de véhicule');
  await expect(d.getByText(/écrits par un développeur/)).toBeVisible();
  await verifier(page, 'dupliquer : résumé');
  if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/dupliquer.png` });
  await d.getByRole('button', { name: 'Revenir aux noms' }).click();
  await expect(d.getByRole('textbox', { name: /^Nom de la nouvelle/ })).toHaveValue('Réserver un véhicule');
  await d.getByRole('button', { name: 'Voir ce qui sera repris' }).click();
  await d.getByRole('button', { name: 'Préparer la proposition' }).click();
  await expect(page).toHaveURL(/#\/propositions\/p\d+/, { timeout: 20_000 });
  await expect(page.getByText('Dupliquer « Réserver une salle » en « Réserver un véhicule »').first()).toBeVisible();
  const id = /propositions\/(p\d+)/.exec(page.url())![1];
  expect((await studio.api(`/api/propositions/${id}`)).statut).toBe('en attente');
  await verifier(page, 'dupliquer : proposition');
  if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/dupliquer-proposition.png`, fullPage: true });
});
