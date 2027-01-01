// La fiche d'un écran, puis la suppression d'un écran : à part, parce qu'elle renomme et retire des écrans de l'exemple.
import { expect, test, verifier } from './outils';

test.use({ aPart: 'fiche-ecran' });

const FICHE = '#/modele/ecrans/reservations/reserver-salle/reservation-detail';
const api = (nom: string) => `/api/modele/element?sorte=ecran&module=reservations&fonctionnalite=reserver-salle&nom=${nom}`;
const rendu = (page: any) => page.locator('.ecran-rendu').frameLocator('iframe.rendu');
const choisir = async (page: any, zone: any, label: string, option: string | RegExp) => { await zone.getByRole('button', { name: new RegExp(`${label}( \\(obligatoire\\))?$`) }).first().click(); await page.getByRole('option', { name: option }).first().click(); };

test('titre, description, en-tête, personne, historique, puis suppression', async ({ page, studio }) => {
  await studio.ouvrir(page, `${FICHE}?persona=moussa`);
  await expect(page.locator('.ecran-rendu').getByRole('button', { name: /Vu par$/ })).toBeVisible();
  await choisir(page, page.locator('.ecran-rendu'), 'Vu par', /gestionnaire/i);
  await expect(page).toHaveURL(/persona=(?!moussa)/);
  await page.getByRole('textbox', { name: 'Titre de l\'écran' }).fill('Fiche de réservation');
  await page.getByRole('textbox', { name: 'Titre de l\'écran' }).press('Enter');
  await expect(page.getByRole('navigation').or(page.locator('.liste')).getByText('Fiche de réservation').first()).toBeVisible();
  await page.getByRole('textbox', { name: 'Description' }).fill('Demander une salle et suivre la demande.');
  await page.getByRole('textbox', { name: 'Description' }).blur();
  await expect.poll(async () => (await studio.api(api('reservation-detail'))).description).toBe('Demander une salle et suivre la demande.');
  await page.getByText('En-tête de la fiche').click();
  await page.locator('details', { hasText: 'En-tête de la fiche' }).locator('.choix > button, button[aria-haspopup="listbox"]').first().click();
  const relu = page.waitForResponse((r) => r.url().includes('/api/modele/apercu'));
  await page.getByRole('option').nth(1).click();
  await expect.poll(async () => (await studio.api(api('reservation-detail'))).enTete.actuel).toBeTruthy();
  // L'en-tête enregistré, l'aperçu se redessine et repousse ce qui le suit : le clic attend qu'il soit à jour.
  await relu;
  await expect(page.locator('.apercu[aria-busy]')).toHaveCount(0);
  await page.getByText('Historique d\'un enregistrement').click();
  await expect(page.locator('details[open]', { hasText: 'Historique d\'un enregistrement' })).toBeVisible();
  await expect(page.getByRole('button', { name: /À la fin du scénario$/ })).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.ecran-rendu ol li').first()).toBeVisible();
  await verifier(page, 'historique');
  // Supprimer dit d'abord ce qui s'en sert.
  await page.goto(page.url().replace(/#.*/, '#/modele/ecrans/reservations/gerer-salles/type-salle-list'));
  await page.getByRole('button', { name: /^Actions sur/ }).click();
  await page.getByRole('menuitem', { name: 'Supprimer…' }).click();
  const d = page.getByRole('alertdialog').or(page.getByRole('dialog'));
  // Ce qui s'en sert partirait avec lui ; on le garde, pour voir un modèle en défaut.
  await d.getByRole('checkbox', { name: /Retirer aussi ce qui s'en sert/ }).uncheck({ force: true });
  await d.getByRole('button', { name: /^Supprimer/ }).click();
  await expect(page).toHaveURL(/#\/modele\/ecrans(\/reservations)?$/);
  await expect(page.locator('.liste, .react-flow').getByText('Types de salle')).toHaveCount(0);
  // Le menu cite encore l'écran retiré : le modèle est en défaut, les autres écrans se montrent sans données.
  await page.goto(page.url().replace(/#.*/, FICHE));
  await expect(page.getByText('Pas d\'aperçu avec le jeu d\'essai')).toBeVisible();
  await expect(rendu(page).getByText('Objet').first()).toBeVisible();
});
