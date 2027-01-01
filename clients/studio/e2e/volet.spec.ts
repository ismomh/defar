// L'application à côté (docs/conception-aider-l-analyste.md, section 3) : elle suit chaque saisie, garde le dossier ouvert
// et ce qui y est tapé, entoure ce qui vient de changer, et garde sa dernière version quand le modèle a une erreur.
import { expect, test, verifier } from './outils';

test.use({ aPart: 'volet' });
const M = 'reservations';
const photo = async (page: any, nom: string) => { if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/${nom}.png` }); };

test('un champ renommé se voit à côté, sans perdre ce qu\'on tapait ; la personne se choisit', async ({ page, studio }) => {
  await studio.ouvrir(page, `#/modele/objets/${M}/Reservation`);
  await page.getByRole('button', { name: 'Voir l\'application' }).click();
  const volet = page.getByRole('complementary', { name: 'L\'application' });
  const app = volet.frameLocator('iframe');
  await expect(app.getByRole('navigation', { name: 'Menu principal' }).or(app.getByRole('button', { name: 'Afficher le menu' })).first()).toBeVisible();
  await volet.getByRole('button', { name: /Vu par$/ }).click();
  const personnes = page.getByRole('option');
  expect(await personnes.count()).toBeGreaterThan(1);
  const nom = (await personnes.nth(1).textContent())!;
  await personnes.nth(1).click();
  await expect(volet.getByRole('button', { name: /Vu par$/ })).toContainText(nom);
  await volet.getByRole('button', { name: /Vu par$/ }).click();
  await personnes.first().click();
  // Un dossier ouvert, une saisie commencée.
  await app.getByRole('button', { name: /^(Nouvelle|Créer|Ajouter|Réserver)/ }).first().click();
  const champ = app.locator('[data-champ="objet"]');
  await champ.getByRole('textbox').fill('Réunion de rentrée');
  await photo(page, 'volet');
  const attribut = (await studio.api(`/api/modele/element?sorte=entite&module=${M}&nom=Reservation`)).attributs.find((a: any) => a.nom === 'objet').label;
  await page.getByRole('main').getByRole('button', { name: attribut, exact: true }).first().click();
  const panneau = page.getByRole('complementary', { name: 'Détail' });
  await panneau.getByRole('textbox', { name: /^(Nom|Libellé)/ }).first().fill('Motif de la réunion');
  await panneau.getByRole('textbox', { name: /^(Nom|Libellé)/ }).first().press('Enter');
  await expect(champ).toContainText('Motif de la réunion');
  await expect(app.locator('.df-vient-de-changer')).toHaveCount(1);
  await photo(page, 'volet-change');
  await expect(champ.getByRole('textbox')).toHaveValue('Réunion de rentrée');
  await panneau.getByRole('button', { name: 'Fermer le panneau' }).click();
  await verifier(page, 'l\'application à côté');
  // Il revient avec la page, et se cache d'un clic.
  await page.reload();
  await expect(champ.or(app.getByRole('navigation', { name: 'Menu principal' })).or(app.getByRole('button', { name: 'Afficher le menu' })).first()).toBeVisible();
  await page.getByRole('banner').getByRole('button', { name: 'Cacher l\'application' }).click();
  await expect(volet).toHaveCount(0);
});

test('une erreur dans le modèle : l\'application reste, et le dit ; corrigée, elle suit de nouveau', async ({ page, studio }) => {
  await studio.ouvrir(page, `#/modele/objets/${M}/Salle`);
  await page.getByRole('button', { name: 'Voir l\'application' }).click();
  const volet = page.getByRole('complementary', { name: 'L\'application' });
  await expect(volet.locator('iframe')).toBeVisible();
  const ENTITE = { sorte: 'entite', module: M, nom: 'Salle' };
  const ecrire = async (operation: unknown) => { const { empreinteElement } = await studio.api(`/api/modele/element?sorte=entite&module=${M}&nom=Salle`); await studio.api('/api/saisies', { element: ENTITE, empreinteElement, operation }); };
  await ecrire({ op: 'ajouterAttribut', module: M, entite: 'Salle', attribut: 'double', definition: { type: 'integer', label: 'Double', computed: { description: 'Le double', expr: { '*': [{ var: 'inconnu' }, 2] } } } });
  await expect(volet.getByText('Le modèle a une erreur : l\'application montre l\'état d\'avant.')).toBeVisible();
  await verifier(page, 'volet, modèle en erreur');
  await ecrire({ op: 'supprimerAttribut', module: M, entite: 'Salle', attribut: 'double' });
  await expect(volet.getByText(/Le modèle a une erreur/)).toHaveCount(0);
});
