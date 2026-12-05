// Seconde application d'exemple (suivi des achats) : le même client, sans une ligne qui lui soit propre.
// Composition, indicateurs, conditions d'affichage, composants de saisie wf liés, circuit à plusieurs étapes.
import { champ, connecter, expect, lignes, menu, message, test } from './outils';

test('tableau de bord : indicateurs comptés, liste liée, zone réservée', async ({ page }) => {
  await connecter(page, 'ibrahima');
  await menu(page, 'Pilotage des achats').click();
  await expect(page.getByRole('heading', { name: 'Pilotage des achats' })).toBeVisible();
  const indicateur = (libelle: string) => page.locator('.df-indicateur').filter({ hasText: libelle });
  await expect(indicateur('En cours d\'approbation')).toContainText('2');
  await expect(indicateur('Fournisseurs actifs')).toContainText('3');
  await expect(page.getByText('Aucune livraison en retard')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Montants approuvés par catégorie' })).toBeVisible();
  await expect(page.locator('.df-repli')).toHaveCount(0);

  await menu(page, 'Budget').click();
  await expect(lignes(page)).toHaveCount(7);
  await expect(lignes(page).filter({ hasText: '2027-ETU-INFO' })).toContainText(/2\s250\s000\sF\sCFA/);
});

test('demande en brouillon : étapes du workflow, radio liée, validation croisée, lignes et total', async ({ page }) => {
  await connecter(page, 'fatou');
  await lignes(page).filter({ hasText: 'Ramettes de papier' }).getByRole('link').first().click();
  await expect(page.getByRole('heading', { name: 'Demande d\'achat' })).toBeVisible();
  await expect(page.locator('.df-champ-titre .df-etat')).toHaveText('Brouillon');
  await expect(page.locator('.df-etapes .ant-steps-item-process')).toContainText('Brouillon');

  // Le composant radio de l'écran, lié à l'attribut « urgence », propose les valeurs de l'énumération.
  const urgence = champ(page, 'urgence');
  await expect(urgence.getByRole('radio')).toHaveCount(2);
  await expect(urgence.getByRole('radio').nth(0)).toBeChecked();
  await urgence.getByRole('radio').nth(1).check();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(champ(page, 'justification')).toContainText('Une demande urgente doit être justifiée');
  await champ(page, 'justification').locator('textarea').fill('Stock épuisé avant la clôture.');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(message(page, 'Modifications enregistrées')).toBeVisible();
  await page.reload();
  await expect(champ(page, 'urgence').getByRole('radio').nth(1)).toBeChecked();

  await page.getByRole('tab', { name: 'Lignes' }).click();
  const tableau = page.locator('.df-composition');
  await expect(tableau.locator('tbody tr.ant-table-row')).toHaveCount(2);
  await expect(tableau).toContainText('Ramette A4 80 g');
  await expect(champ(page, 'total')).toContainText(/229\s500\sF\sCFA/);
});

test('circuit à plusieurs étapes : la tâche du contrôle budgétaire, le visa, la suite du circuit', async ({ page }) => {
  await connecter(page, 'mariama', '/taches');
  const tache = lignes(page).filter({ hasText: 'Audit de sécurité' });
  await expect(tache).toContainText('Contrôle budgétaire');
  await tache.getByRole('button', { name: /Traiter/ }).click();
  const circuit = page.locator('.df-approbation');
  await expect(circuit).toContainText('Votre décision est attendue');
  await expect(circuit).toContainText('Contrôle budgétaire');
  await expect(circuit).toContainText('En attente de Mariama Ba');
  // La condition « devis manquant » est vraie pour cette demande : l'alerte de l'écran s'affiche.
  await expect(page.getByText('Devis à joindre')).toBeVisible();
  await expect(page.locator('.df-etapes .ant-steps-item-process')).toContainText('Soumise');

  await page.getByRole('button', { name: 'Viser' }).click();
  await expect(message(page, /Viser/)).toBeVisible();
  await expect(page.locator('.df-champ-titre .df-etat')).toHaveText('Visée');
  await expect(page.locator('.df-etapes .ant-steps-item-process')).toContainText('Visée');
  await page.getByRole('button', { name: /Mes tâches/ }).click();
  await expect(page.getByRole('heading', { name: 'Mes tâches' })).toBeVisible();
  await expect(lignes(page).filter({ hasText: 'Audit de sécurité' })).toHaveCount(0);
});
