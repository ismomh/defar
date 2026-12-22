// Seconde application d'exemple (suivi des achats) : le même client, sans une ligne qui lui soit propre.
// Composition, indicateurs, conditions d'affichage, composants de saisie wf liés, circuit à plusieurs étapes.
import { champ, connecter, expect, lignes, menu, message, test, verifierAccessibilite } from './outils';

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
  // La fiche porte le nom de la demande, sous sa nature et son état.
  await expect(page.getByRole('heading', { name: 'Ramettes de papier' })).toBeVisible();
  await expect(page.locator('.df-surtitre')).toContainText('Demande d\'achat');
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
  const rangees = tableau.locator('tbody tr.ant-table-row');
  await expect(rangees).toHaveCount(2);
  // Les lignes d'une composition se saisissent sur place (entité enfant servie avec son parent).
  await expect(tableau.getByRole('textbox', { name: 'Désignation, ligne 1' })).toHaveValue('Ramette A4 80 g');
  await expect(tableau.getByRole('spinbutton', { name: 'Quantité, ligne 1' })).toHaveValue('50');
  await expect(page.locator('[data-en-tete="total"]')).toContainText(/229\s500\sF\sCFA/);

  // Une ligne ajoutée, une quantité décimale ; une erreur portée par une ligne s'affiche sur sa cellule.
  await tableau.getByRole('button', { name: 'Ajouter une ligne' }).click();
  await expect(rangees).toHaveCount(3);
  await tableau.getByRole('textbox', { name: 'Désignation, ligne 3' }).fill('Agrafes');
  await tableau.getByRole('spinbutton', { name: 'Quantité, ligne 3' }).fill('0');
  await tableau.getByRole('spinbutton', { name: 'Prix unitaire, ligne 3' }).fill('1250');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(rangees.nth(2)).toContainText('La quantité doit être positive');
  await tableau.getByRole('spinbutton', { name: 'Quantité, ligne 3' }).fill('2,5');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(message(page, 'Modifications enregistrées')).toBeVisible();
  // Montant de la ligne et total recalculés par le serveur : 229 500 + 2,5 × 1 250 = 232 625.
  await expect(rangees.nth(2)).toContainText(/3\s125\sF\sCFA/);
  await expect(page.locator('[data-en-tete="total"]')).toContainText(/232\s625\sF\sCFA/);

  // Retrait d'une ligne.
  await tableau.getByRole('button', { name: 'Retirer la ligne 3' }).click();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(message(page, 'Modifications enregistrées')).toBeVisible();
  await expect(rangees).toHaveCount(2);
  await expect(page.locator('[data-en-tete="total"]')).toContainText(/229\s500\sF\sCFA/);
});

test('circuit à plusieurs étapes : la tâche du contrôle budgétaire, le visa, la suite du circuit', async ({ page }) => {
  await connecter(page, 'mariama', '/taches');
  const tache = lignes(page).filter({ hasText: 'Audit de sécurité' });
  await expect(tache).toContainText('Contrôle budgétaire');
  await tache.getByRole('button', { name: /Traiter/ }).click();
  const circuit = page.locator('.df-approbation');
  await expect(page.locator('.df-decision')).toContainText('Votre décision est attendue');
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

test('suppression d\'un brouillon depuis son formulaire : retour à la liste, sans relire l\'enregistrement disparu', async ({ page }) => {
  // Le formulaire a des conditions d'affichage et des lignes liées : rien ne doit repartir vers
  // l'enregistrement supprimé (la console, surveillée, n'admet aucun 404).
  await connecter(page, 'fatou');
  await lignes(page).filter({ hasText: 'Ramettes de papier' }).getByRole('link').first().click();
  await expect(page.locator('.df-champ-titre .df-etat')).toHaveText('Brouillon');
  await page.getByRole('button', { name: 'Supprimer' }).click();
  await page.locator('.ant-modal-confirm').getByRole('button', { name: 'Supprimer' }).click();
  await expect(message(page, 'suppression enregistrée')).toBeVisible();
  await expect(page).not.toHaveURL(/[0-9a-f-]{36}$/);
  await expect(lignes(page).filter({ hasText: 'Ramettes de papier' })).toHaveCount(0);
  await page.waitForTimeout(500);
});

test('maître-détail : liste et fiche côte à côte, circuit avec la fiche, largeur gardée', async ({ page }) => {
  await connecter(page, 'fatou', '/e/achats/demande-approbation');
  const fiche = page.locator('.df-partage-fiche');
  await expect(fiche.locator('.df-champ').first()).toBeVisible();
  await expect(fiche.getByText('Circuit d\'approbation')).toBeVisible();
  const bord = page.getByRole('separator', { name: 'Largeur de la fiche' });
  const avant = (await fiche.boundingBox())!.width;
  await bord.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await fiche.boundingBox())?.width).toBe(avant - 24);
  await page.reload();
  await expect.poll(async () => (await fiche.boundingBox())?.width).toBe(avant - 24);
  // Sous 1025 px, les deux colonnes se suivent.
  await page.setViewportSize({ width: 800, height: 900 });
  await expect(bord).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(800);
});

test('vue partagée : lignes serrées, et le dossier suivant s\'ouvre quand une action fait sortir la ligne', async ({ page }) => {
  await connecter(page, 'fatou', '/e/achats/commande-list');
  // L'écran propose la vue partagée (open) : un simple clic suffit.
  await page.getByRole('link', { name: /^Fauteuils/ }).click();
  const serrees = page.locator('.df-serrees > li');
  await expect(serrees).toHaveCount(2);
  const fiche = page.getByRole('complementary', { name: /^Fiche/ });
  await expect(fiche.getByRole('button', { name: 'Solder' })).toBeVisible();
  await verifierAccessibilite(page);
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE });
  await fiche.getByRole('button', { name: 'Solder' }).click();
  await page.locator('.ant-modal-confirm').getByRole('button', { name: 'Solder' }).click();
  await expect(message(page, 'Élément suivant ouvert')).toBeVisible();
  await expect(serrees).toHaveCount(1);
  await expect(page.getByRole('complementary', { name: /^Fiche Renouvellement/ })).toBeVisible();
  // La fenêtre de confirmation a fini de se fermer : le clavier est sur la ligne ouverte, pas perdu avec le bouton.
  await expect(page.locator('.ant-modal-confirm')).toHaveCount(0);
  await expect(serrees.getByRole('link')).toBeFocused();
  // La liste reprend sa forme de tableau quand la fiche se ferme.
  await page.keyboard.press('Escape');
  await expect(fiche).toHaveCount(0);
  await expect(page.locator('.df-serrees')).toHaveCount(0);
  await expect(page.locator('.df-tableau table').first()).toBeVisible();
});

test('vues des commandes : onglets comptés, adresse partageable, page lisible par tous', async ({ page }) => {
  await connecter(page, 'fatou', '/e/achats/commande-list');
  const vues = page.getByRole('group', { name: 'Vues de la liste' });
  await expect(vues.getByRole('button')).toHaveText(['Tout le suivi2', 'À commander1', 'En livraison1', 'En retard0']);
  await vues.getByRole('button', { name: /^À commander/ }).click();
  await expect(page).toHaveURL(/\?vue=a-commander$/);
  await expect(page.locator('.df-tableau').first().getByRole('link', { name: /^Renouvellement/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Fauteuils/ })).toHaveCount(0);
  await verifierAccessibilite(page);
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE });
  await vues.getByRole('button', { name: /^En retard/ }).click();
  await expect(page.getByText('Aucun élément dans « En retard »')).toBeVisible();
  await page.reload();
  await expect(vues.getByRole('button', { name: /^En retard/ })).toHaveAttribute('aria-pressed', 'true');
});

test('vue partagée : le dernier dossier traité ferme la fiche', async ({ page }) => {
  await connecter(page, 'fatou', '/e/achats/commande-list?f.statut=est:COMMANDEE');
  // L'écran propose la vue partagée (open) : un simple clic suffit.
  await page.getByRole('link', { name: /^Fauteuils/ }).click();
  await expect(page.locator('.df-serrees > li')).toHaveCount(1);
  const fiche = page.getByRole('complementary', { name: /^Fiche/ });
  await fiche.getByRole('button', { name: 'Solder' }).click();
  await page.locator('.ant-modal-confirm').getByRole('button', { name: 'Solder' }).click();
  await expect(message(page, 'Plus rien à traiter dans cette liste')).toBeVisible();
  await expect(fiche).toHaveCount(0);
});
