import { expect, test, verifier } from './outils';

test.use({ projet: 'gestion-salles' });
const lire = (studio: any, nom: string, sorte = 'entite') => studio.api(`/api/modele/element?sorte=${sorte}&module=reservations&nom=${nom}`);

test('régler un objet, un attribut, une relation et le message d\'une contrainte ; supprimer un attribut', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/objets/reservations/Reservation');
  const nom = page.getByRole('textbox', { name: 'Nom de l\'objet' });
  await nom.fill('Réservation de salle');
  await nom.press('Enter');
  await page.getByText('Comportements et noms').click();
  await page.getByRole('switch', { name: /Protéger contre deux modifications/ }).press('Space');
  await expect.poll(async () => { const d = (await lire(studio, 'Reservation')).definition; return [d.label.singular, d.behaviors?.optimisticLock]; }).toEqual(['Réservation de salle', false]);
  // Ce qui n'est pas réglé comme d'habitude se lit sur la ligne repliée.
  await expect(page.getByText(/modifications simultanées : non/)).toBeVisible();
  const message = page.getByRole('textbox', { name: /^Message de la contrainte/ }).first();
  await message.fill('La fin doit suivre le début.');
  await message.press('Enter');
  await expect.poll(async () => (await lire(studio, 'Reservation')).definition.constraints[0].message).toBe('La fin doit suivre le début.');

  // Une relation, puis un attribut, dans leur panneau.
  const panneau = page.getByRole('complementary', { name: 'Détail' });
  const relations = page.getByRole('table', { name: /^Relations de/ });
  await relations.getByRole('button').first().click();
  const libelle = panneau.getByRole('textbox', { name: 'Libellé' });
  await libelle.fill('Salle réservée');
  await libelle.press('Enter');
  await expect(relations.getByRole('button', { name: 'Salle réservée' })).toBeVisible();
  await panneau.getByRole('button', { name: 'Fermer le panneau' }).click();

  await page.getByRole('button', { name: 'Ajouter un attribut…' }).click();
  await page.getByRole('textbox', { name: /Nom de l'attribut/ }).fill('Remarque');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Remarque', exact: true }).click();
  await panneau.locator('.interrupteur').first().click();
  await panneau.getByText('Autres réglages').click();
  const longueur = panneau.getByRole('textbox', { name: 'Longueur maximale' });
  await longueur.fill('200');
  await longueur.press('Enter');
  await expect.poll(async () => (await lire(studio, 'Reservation')).definition.attributes.remarque).toMatchObject({ required: true, maxLength: 200 });
  await verifier(page, 'réglages');
  // Annuler hors d'un champ défait la dernière saisie.
  await panneau.getByRole('heading', { name: 'Remarque' }).focus();
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await lire(studio, 'Reservation')).definition.attributes.remarque.maxLength).toBeUndefined();
  await panneau.getByRole('button', { name: /^Actions/ }).click();
  await page.getByRole('menuitem', { name: 'Supprimer…' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect(page.getByRole('button', { name: 'Remarque', exact: true })).toBeHidden();
  await expect(panneau).toBeHidden();
});

test('une liste de valeurs seule, depuis la fiche du module : créée, renommée, supprimée', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/objets/reservations');
  await page.getByRole('radio', { name: 'Liste' }).click();
  await page.getByRole('button', { name: 'Créer une liste de valeurs' }).click();
  const f = page.getByRole('form', { name: 'Nouvelle liste de valeurs' });
  await f.getByRole('textbox', { name: /Nom de la liste/ }).fill('Étage');
  await f.getByRole('textbox', { name: /Valeurs/ }).fill('Rez-de-chaussée\nPremier');
  await f.getByRole('button', { name: 'Créer la liste' }).click();
  // Le champ du formulaire porte le même nom que le titre de la fiche : attendre qu'il ait laissé la place.
  await expect(f).toBeHidden();
  const nom = page.getByRole('textbox', { name: 'Nom de la liste' });
  await expect(nom).toHaveValue('Étage');
  await nom.fill('Niveau');
  await nom.press('Enter');
  await expect.poll(async () => (await lire(studio, 'Etage', 'enumeration')).label).toBe('Niveau');
  await page.getByRole('button', { name: /^Actions sur « Niveau »/ }).click();
  await page.getByRole('menuitem', { name: 'Supprimer…' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect(page).toHaveURL(/objets\/reservations$/);
});
