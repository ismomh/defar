// « Pourquoi ? » depuis l'essai (docs/conception-aider-l-analyste.md, section 4) : un champ sans choix se corrige sans
// quitter l'application ni perdre la saisie ; un bouton absent, un refus et un lien vers le studio.
import { expect, test, verifier } from './outils';

test.use({ aPart: 'pourquoi' });
const M = 'reservations';
const photo = async (page: any, nom: string) => { if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/${nom}.png` }); };
const jouer = async (app: any, personne: RegExp) => { await app.getByRole('button', { name: personne }).click(); await expect(app.getByRole('navigation', { name: 'Menu principal' })).toBeVisible(); };

test('en grand : toucher un champ vide, corriger, garder sa saisie, annuler ; puis un refus', async ({ page, studio, context }) => {
  const role = `/api/modele/element?sorte=role&module=${M}&nom=demandeur`;
  const { empreinteElement } = await studio.api(role);
  await studio.api('/api/saisies', { element: { sorte: 'role', module: M, nom: 'demandeur' }, empreinteElement, operation: { op: 'retirerDroits', module: M, role: 'demandeur', entite: 'Salle' } });
  await studio.ouvrir(page, '#/');
  const [app] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Essayer l\'application' }).click()]);
  await app.setViewportSize({ width: 1360, height: 860 });
  await jouer(app, /Awa Diop/);
  await app.getByRole('button', { name: /^(Nouvelle|Créer|Ajouter|Réserver)/ }).first().click();
  await app.locator('[data-champ="objet"]').getByRole('textbox').fill('Réunion de rentrée');
  await app.getByRole('button', { name: 'Pourquoi ?', exact: true }).click();
  const panneau = app.getByRole('complementary', { name: 'Pourquoi ?' });
  await expect(panneau).toContainText('Touchez ce qui vous étonne');
  await photo(app, 'pourquoi-viser');
  await verifier(app, 'pourquoi, viser');
  await app.getByRole('button', { name: 'Pourquoi ? Salle', exact: true }).press('Enter');
  await expect(panneau.getByRole('heading', { name: 'Pourquoi « Salle » est-il vide ?' })).toBeFocused();
  await expect(panneau).toContainText('Awa Diop n\'a pas le droit de lire la liste « Salles »');
  await photo(app, 'pourquoi-champ');
  await verifier(app, 'pourquoi, un champ');
  await panneau.getByRole('button', { name: 'Laisser le rôle « Demandeur » lire « Salles »' }).click();
  await expect(panneau.getByRole('heading', { name: 'C\'est réglé' })).toBeVisible();
  await expect(app.locator('[data-champ="salle"]').getByRole('combobox')).toBeVisible();
  await expect(app.locator('[data-champ="objet"]').getByRole('textbox')).toHaveValue('Réunion de rentrée');
  await photo(app, 'pourquoi-regle');
  expect((await studio.api(role)).definition.entities.Salle).toBe('read');
  // Le lien ouvre la page dans l'onglet du studio, qui montre déjà le changement.
  await panneau.getByRole('button', { name: 'Voir le changement dans le brouillon' }).click();
  await expect(page).toHaveURL(/#\/brouillon/);
  await expect(page.getByRole('main')).toContainText('Salle');
  await panneau.getByRole('button', { name: 'Annuler ce changement' }).click();
  await expect(panneau).toContainText('Touchez ce qui vous étonne');
  expect((await studio.api(role)).definition.entities.Salle).toBeUndefined();
  // Un bouton que l'état ne permet pas encore est montré à sa place.
  await app.getByRole('button', { name: /^Pourquoi \? Valider/ }).click();
  await expect(panneau).toContainText('commence à l\'état « Brouillon »');
  await photo(app, 'pourquoi-bouton');
  await app.keyboard.press('Escape');
  await expect(panneau).toHaveCount(0);
  await expect(app.locator('.df-visee')).toHaveCount(0);
  // Un refus porte sa propre question.
  await app.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await app.getByRole('alert').getByRole('button', { name: /^Pourquoi \?.*Début/ }).click();
  await expect(panneau).toContainText('Il est obligatoire');
  await photo(app, 'pourquoi-refus');
  await panneau.getByRole('button', { name: /^Corriger/ }).click();
  await expect(app.locator('[data-champ="debut"]').getByRole('textbox')).toBeFocused();
});

test('à côté du modèle : la personne qui décide, et la page de l\'élément', async ({ page, studio }) => {
  await studio.ouvrir(page, `#/modele/objets/${M}/Reservation`);
  await page.getByRole('button', { name: 'Voir l\'application' }).click();
  const volet = page.getByRole('complementary', { name: 'L\'application' });
  const app = volet.frameLocator('iframe');
  const personne = volet.getByRole('button', { name: /Vu par$/ });
  await expect(personne).toContainText('Awa Diop');
  await app.getByRole('link', { name: 'Point projet SI' }).click();
  await app.getByRole('button', { name: 'Pourquoi ?', exact: true }).click();
  const panneau = app.getByRole('complementary', { name: 'Pourquoi ?' });
  await app.getByRole('button', { name: /^Pourquoi \? Valider/ }).click();
  await expect(panneau).toContainText('attend la décision de Moussa Fall');
  await photo(page, 'pourquoi-volet');
  await verifier(page, 'pourquoi, à côté');
  await panneau.getByRole('button', { name: 'Ouvrir le cycle de vie' }).click();
  await expect(page).toHaveURL(/#\/modele\/cycles\//);
  await panneau.getByRole('button', { name: 'Continuer comme Moussa Fall' }).click();
  await expect(personne).toContainText('Moussa Fall');
  await expect(panneau).toHaveCount(0);
});
