// Le brouillon : étapes, saisies annulées, retour en arrière, relecture entière, publication, abandon.
import { expect, test, verifier, type Studio } from './outils';

test.use({ aPart: 'brouillon' });
test.describe.configure({ mode: 'serial' });

const libelle = (attribut: string, label: string) => ({ op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut, changements: { label }, pourquoi: 'libellé' });
const garder = async (studio: Studio, demande: string, attribut: string, label: string) => {
  const { id } = await studio.api('/api/propositions', { demande, perimetre: [{ module: 'reservations' }], operations: [libelle(attribut, label)] });
  const p = await studio.api(`/api/propositions/${id}`);
  await studio.api(`/api/propositions/${id}/accepter`, { indices: [0], brouillon: true, version: p.version });
};
const libelleDe = async (studio: Studio, attribut: string) => (await studio.api('/api/modele/element?sorte=entite&module=reservations&nom=Salle')).definition.attributes[attribut].label;

test('sans brouillon : en ouvrir un, puis l\'abandonner avec un motif', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/brouillon');
  await expect(page.getByText('Aucun brouillon ouvert')).toBeVisible();
  await verifier(page, 'aucun brouillon');
  await page.getByRole('button', { name: 'Ouvrir un brouillon vide' }).click();
  await expect(page.getByText('Aucun changement par rapport au projet.')).toBeVisible();
  await page.getByRole('button', { name: /^Actions sur/ }).first().click();
  await page.getByRole('menuitem', { name: 'Abandonner le brouillon…' }).click();
  await page.getByLabel(/^Motif/).fill('Ouvert pour voir');
  await page.getByRole('button', { name: 'Abandonner le brouillon' }).click();
  await expect(page.getByText('Aucun brouillon ouvert')).toBeVisible();
  await page.getByRole('heading', { name: 'Brouillons précédents' }).click();
  await expect(page.getByText('Motif : Ouvert pour voir')).toBeVisible();
  // La relecture n'a rien à montrer, et le dit.
  await studio.ouvrir(page, '#/brouillon/revue');
  await expect(page.getByRole('link', { name: 'Voir la page Brouillon' })).toBeVisible();
});

test('annuler une saisie, revenir à une étape', async ({ page, studio }) => {
  await garder(studio, 'Lieu de la salle', 'localisation', 'Lieu');
  await garder(studio, 'Places', 'capacite', 'Places');
  await studio.ouvrir(page, '#/modele/objets/reservations/Salle');
  const titre = page.getByRole('textbox', { name: /Description/ }).first();
  await titre.fill('Salle du siège.');
  await titre.blur();
  await expect(page.getByText(/Enregistré dans le brouillon/)).toBeVisible();
  await studio.ouvrir(page, '#/brouillon');
  const saisies = page.getByRole('article', { name: 'Étape 3' });
  await expect(saisies).toContainText('Vos saisies');
  await saisies.getByRole('button', { name: 'Annuler la dernière saisie' }).click();
  await expect(saisies).toContainText('annulée');
  await saisies.getByRole('button', { name: 'Refaire' }).click();
  await expect(saisies.getByRole('button', { name: 'Refaire' })).toHaveCount(0);
  await verifier(page, 'brouillon');
  await page.getByRole('button', { name: 'Revenir à l\'étape 1' }).click();
  const d = page.getByRole('alertdialog');
  await expect(d).toContainText('étape 2 (proposition');
  await d.getByRole('button', { name: 'Annuler' }).click();
  expect(await libelleDe(studio, 'capacite')).toBe('Places');
  await page.getByRole('button', { name: 'Revenir à l\'étape 1' }).click();
  await d.getByRole('button', { name: 'Revenir et retirer 2 étapes' }).click();
  await expect(page.getByRole('article', { name: 'Étape 2' })).toContainText('Annulée');
  expect(await libelleDe(studio, 'capacite')).not.toBe('Places');
  expect(await libelleDe(studio, 'localisation')).toBe('Lieu');
  await page.setViewportSize({ width: 390, height: 860 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await verifier(page, 'brouillon, 390 px, sombre');
});

test('relire tout, demander une relecture, publier dans le projet', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/brouillon');
  await page.getByRole('link', { name: 'Relire tout' }).click();
  await expect(page.getByText('1 changement à publier')).toBeVisible();
  await expect(page.getByRole('article').filter({ hasText: 'Lieu' }).first()).toBeVisible();
  await page.getByRole('radio', { name: 'Schémas' }).click();
  await expect(page.locator('.react-flow__node', { hasText: 'Salle' }).first()).toBeVisible();
  await verifier(page, 'relecture');
  await page.setViewportSize({ width: 390, height: 860 });
  await verifier(page, 'relecture, 390 px');
  await page.setViewportSize({ width: 1360, height: 860 });
  await page.getByRole('button', { name: /^Actions sur/ }).first().click();
  await page.getByRole('menuitem', { name: 'Demander une relecture…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Préparer|Demander/ }).click();
  await expect(page.getByRole('region', { name: 'Relecture demandée' })).toBeVisible();
  await page.getByRole('button', { name: /^Publier dans le projet/ }).click();
  const d = page.getByRole('alertdialog');
  if (await d.isVisible().catch(() => false)) await d.getByRole('button', { name: /Publier/ }).click();
  await expect(page.getByText(/publié/i).first()).toBeVisible();
  expect((await studio.api('/api/brouillon')).ouvert).toBeNull();
  expect(await libelleDe(studio, 'localisation')).toBe('Lieu');
});
