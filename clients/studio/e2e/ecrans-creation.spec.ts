import { expect, test, verifier } from './outils';

const ici = '#/modele/ecrans?nouveau=reservations/reserver-salle';
const choisir = async (page: any, zone: any, label: string, option: string | RegExp) => { await zone.getByRole('button', { name: new RegExp(`${label}( \\(obligatoire\\))?$`) }).first().click(); await page.getByRole('option', { name: option }).first().click(); };

test('créer une liste : préparée sans être écrite, réglée, puis créée', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/ecrans');
  await page.getByRole('button', { name: 'Créer un écran', exact: true }).click();
  await page.getByRole('dialog', { name: 'Créer un écran' }).getByRole('link', { name: 'Réserver une salle' }).click();
  await expect(page.getByRole('heading', { name: 'Créer un écran' })).toBeVisible();
  const rendu = page.locator('.creation-rendu').frameLocator('iframe.rendu');
  await expect(rendu.getByText('Atelier budget')).toBeVisible();
  await verifier(page, 'créer un écran');
  await page.getByRole('textbox', { name: /^Titre/ }).fill('Réservations de la semaine');
  await expect(rendu.getByText('Réservations de la semaine').first()).toBeVisible();
  const colonnes = page.getByRole('group', { name: /Colonnes/ });
  await colonnes.locator('li', { hasText: 'Fin' }).getByRole('checkbox', { name: 'Fin', exact: true }).click({ force: true });
  await expect(rendu.getByRole('columnheader', { name: 'Fin' })).toHaveCount(0);
  await colonnes.getByRole('button', { name: /(Monter|Avancer).*Salle/ }).click();
  await expect(rendu.locator('th')).toHaveText(['Objet', 'Salle', 'Début', 'Demandeur', 'Statut']);
  // Rien n'est écrit avant le bouton.
  expect((await studio.api('/api/modele/schema?vue=ecrans&module=reservations')).noeuds).toHaveLength(7);
  await page.getByRole('button', { name: 'Créer la liste' }).click();
  await expect(page).toHaveURL(/reserver-salle\/reservations-de-la-semaine/);
  await expect(page.getByRole('textbox', { name: 'Titre de l\'écran' })).toHaveValue('Réservations de la semaine');
});

test('un formulaire en sections, un tableau de bord et ses indicateurs', async ({ page, studio }) => {
  await studio.ouvrir(page, ici);
  await page.getByRole('radio', { name: /Formulaire/ }).check({ force: true });
  await expect(page.getByRole('button', { name: 'Créer le formulaire' })).toBeVisible();
  await page.getByRole('button', { name: /Ajouter une section/ }).click();
  await expect(page.locator('.creation-rangement')).not.toHaveCount(0);
  await verifier(page, 'formulaire en sections');
  await page.getByRole('radio', { name: /Tableau de bord/ }).check({ force: true });
  await expect(page.getByRole('region', { name: 'Indicateur 1' })).toBeVisible();
  const n = await page.locator('.creation-indicateur').count();
  await page.getByRole('button', { name: 'Ajouter un indicateur' }).click();
  await expect(page.locator('.creation-indicateur')).toHaveCount(n + 1);
  await choisir(page, page.getByRole('region', { name: `Indicateur ${n + 1}` }), 'Montré par', 'Un graphique');
  await verifier(page, 'tableau de bord');
  await page.getByRole('button', { name: `Retirer l'indicateur ${n + 1}` }).click();
  await expect(page.locator('.creation-indicateur')).toHaveCount(n);
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page).toHaveURL(/#\/modele\/ecrans$/);
});

test('un champ obligatoire oublié se remet d\'un geste', async ({ page, studio }) => {
  await studio.ouvrir(page, ici);
  await page.getByRole('radio', { name: /Formulaire/ }).check({ force: true });
  await page.getByRole('checkbox', { name: 'Objet (obligatoire)' }).click({ force: true });
  await expect(page.getByText('À savoir avant de créer')).toBeVisible();
  await page.getByRole('button', { name: 'Les ajouter' }).click();
  await expect(page.getByRole('checkbox', { name: 'Objet (obligatoire)' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Début (obligatoire)' })).toBeChecked();
});

for (const [largeur, theme] of [[390, 'light'], [1024, 'dark']] as const) test(`écrans à ${largeur} px, ${theme}`, async ({ page, studio }) => {
  await page.setViewportSize({ width: largeur, height: 844 });
  await page.emulateMedia({ colorScheme: theme });
  await studio.ouvrir(page, ici);
  await expect(page.getByRole('heading', { name: 'Créer un écran' })).toBeVisible();
  await expect(page.locator('iframe.rendu')).toBeVisible();
  await verifier(page, `création ${largeur}`);
  await studio.ouvrir(page, '#/modele/ecrans/reservations/reserver-salle/reservation-detail');
  await page.getByRole('region', { name: 'Plan de l\'écran' }).getByRole('button', { name: /Commentaire/ }).click();
  await expect(page.locator('.reglages')).toBeVisible();
  await verifier(page, `fiche ${largeur}`);
});
