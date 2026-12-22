// Vues personnelles d'une liste (docs/conception-listes-avancees.md) : enregistrer, retrouver, modifier, supprimer.
import { connecter, expect, filtrer, lignes, menu, message, test, verifierAccessibilite } from './outils';

const COMMANDES = '/e/achats/commande-list';

test('une vue personnelle garde filtre, tri, colonnes et vue de l\'écran, pour la seule personne qui l\'enregistre', async ({ page }) => {
  await connecter(page, 'fatou', COMMANDES);
  const vues = page.getByRole('group', { name: 'Vues de la liste' });
  const onglet = (nom: RegExp) => vues.getByRole('button', { name: nom });
  await expect(vues.getByRole('button', { pressed: true })).toContainText('Tout le suivi');
  await expect(page.getByText('Vue modifiée')).toHaveCount(0);
  const toutes = await lignes(page).count();
  await onglet(/^En livraison/).click();
  await filtrer(page, 'Statut', 'Commandée');
  await expect(page.getByText('Vue modifiée')).toBeVisible();
  const filtrees = await lignes(page).count();
  // Une colonne masquée part avec la vue, pas avec l'écran.
  await page.getByRole('button', { name: 'Enregistrer la vue…' }).click();
  const fenetre = page.getByRole('dialog', { name: 'Enregistrer comme vue personnelle' });
  await expect(fenetre).toContainText('à partir de la vue « En livraison »');
  await fenetre.getByLabel('Nom de la vue').fill('en livraison');
  await expect(fenetre).toContainText('Une vue porte déjà ce nom.');
  await expect(fenetre.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  await fenetre.getByLabel('Nom de la vue').fill('Mes commandes du matin');
  await verifierAccessibilite(page);
  await fenetre.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(message(page, /enregistrée. Elle n'est visible que par vous/)).toBeVisible();
  const mienne = onglet(/Mes commandes du matin/);
  await expect(mienne).toHaveAttribute('aria-pressed', 'true');
  await expect(mienne).toContainText(String(filtrees));
  await expect(page.getByText("d'après « En livraison »")).toBeVisible();
  await page.getByRole('button', { name: 'Affichage' }).click();
  await page.getByRole('checkbox', { name: 'Fournisseur' }).uncheck();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('columnheader', { name: 'Fournisseur' })).toHaveCount(0);
  if (process.env.CAPTURE_VUES) await page.screenshot({ path: process.env.CAPTURE_VUES });

  // Autre vue : rien ne suit ; retour par le menu et rechargement : la vue est là.
  await onglet(/^Tout le suivi/).click();
  await expect(lignes(page)).toHaveCount(toutes);
  await expect(page.getByRole('group', { name: 'Filtres posés' })).toHaveCount(0);
  await expect(page.getByRole('columnheader', { name: 'Fournisseur' })).toHaveCount(1);
  await page.goto(COMMANDES);
  await mienne.click();
  await expect(lignes(page)).toHaveCount(filtrees);
  await expect(page.getByRole('columnheader', { name: 'Fournisseur' })).toHaveCount(0);

  // Modifier, rétablir, puis mettre à jour.
  await page.getByRole('columnheader', { name: 'Objet' }).click();
  await expect(page.getByText('Vue modifiée')).toBeVisible();
  await page.getByRole('button', { name: 'Rétablir' }).click();
  await expect(page.getByText('Vue modifiée')).toHaveCount(0);
  await page.getByRole('columnheader', { name: 'Objet' }).click();
  await page.locator('.df-vue-etat').getByRole('button', { name: /^Enregistrer/ }).click();
  await page.getByRole('menuitem', { name: /^Mettre à jour/ }).click();
  await expect(page.getByText('Vue modifiée')).toHaveCount(0);
  await page.reload();
  await expect(mienne).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/tri=objet/);
  await expect(page.getByText('Vue modifiée')).toHaveCount(0);

  await page.getByRole('button', { name: 'Gérer la vue Mes commandes du matin' }).click();
  await page.getByRole('menuitem', { name: 'Renommer…' }).click();
  await page.getByRole('dialog', { name: 'Renommer la vue' }).getByLabel('Nom de la vue').fill('Matin');
  await page.getByRole('dialog', { name: 'Renommer la vue' }).getByRole('button', { name: 'Renommer' }).click();
  await expect(onglet(/Matin/)).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Gérer la vue Matin' }).click();
  await page.getByRole('menuitem', { name: 'Supprimer la vue' }).click();
  await page.getByRole('dialog', { name: /^Supprimer la vue/ }).getByRole('button', { name: 'Supprimer' }).click();
  await expect(onglet(/Matin/)).toHaveCount(0);
  await expect(onglet(/^En livraison/)).toHaveAttribute('aria-pressed', 'true');
  await expect(lignes(page).first()).toBeVisible();
  await expect(menu(page, 'Commandes')).toBeVisible();
});
