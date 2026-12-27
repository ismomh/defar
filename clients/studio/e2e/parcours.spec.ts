// Les parcours mesurés avant la refonte (docs/design/refonte-studio/mesures-depart.md) : jamais plus de clics qu'avant.
import { mkdirSync } from 'node:fs';
import { expect, test } from './outils';

test.use({ aPart: 'parcours' });

const capture = async (page: any, nom: string) => { if (process.env.DEFAR_CAPTURES) { mkdirSync(process.env.DEFAR_CAPTURES, { recursive: true }); await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/${nom}.png` }); } };

for (const largeur of [1360, 390]) test(`parcours 2 : un champ obligatoire, montré sur la fiche (${largeur} px)`, async ({ page, studio }) => {
  await page.setViewportSize({ width: largeur, height: 860 });
  let clics = 0;
  const clic = async (l: any) => { await l.click(); clics += 1; };
  const nom = `Motif ${largeur}`;
  // L'accueil n'est pas encore refait (lot S9) : le parcours part d'une autre page du nouveau studio.
  await studio.ouvrir(page, '#/modele/regles');
  // La page demandée est là avant le clic suivant : deux schémas peuvent porter un bloc du même nom.
  const menu = async (libelle: string) => { if (largeur < 720) await clic(page.getByRole('button', { name: /menu/i }).first()); await clic(page.getByRole('link', { name: libelle, exact: true })); await expect(page.getByRole('heading', { level: 1, name: libelle, exact: true })).toBeVisible(); };
  await menu('Objets gérés');
  if (largeur < 720) await clic(page.getByRole('link', { name: /^Réservation/ }).last());
  else await clic(page.locator('.react-flow__node', { has: page.locator('.bloc-titre', { hasText: /^Réservation$/ }) }));
  await clic(page.getByRole('button', { name: 'Ajouter un attribut', exact: true }).first());
  await page.getByRole('textbox', { name: /Nom de l'attribut/ }).fill(nom);
  await clic(page.locator('label.case', { hasText: /^Obligatoire/ }).first());
  await clic(page.getByRole('button', { name: 'Ajouter', exact: true }));
  await expect(page.getByText(/Enregistré dans le brouillon/)).toBeVisible();
  await menu('Écrans');
  if (largeur < 720) await clic(page.getByRole('link', { name: /^Réservation Réserver/ }));
  else { await clic(page.locator('.react-flow__node', { has: page.locator('.bloc-titre', { hasText: /^Réservation$/ }) })); await clic(page.getByRole('button', { name: 'Modifier son contenu' })); }
  await clic(page.getByRole('region', { name: 'Plan de l\'écran' }).getByRole('button', { name: 'Ajouter…' }));
  const d = page.getByRole('dialog', { name: 'Ajouter à l\'écran' });
  // Le seul champ que l'écran ne montre pas encore est déjà choisi.
  await expect(d.getByRole('combobox', { name: /Champ de l'objet/ })).toHaveValue(nom);
  await clic(d.getByRole('button', { name: 'Ajouter', exact: true }));
  expect(Object.values((await studio.api('/api/modele/element?sorte=entite&module=reservations&nom=Reservation')).definition.attributes ?? {})).toContainEqual(expect.objectContaining({ label: nom, required: true }));
  await expect(page.locator('.plan [aria-current="true"]')).toContainText(nom);
  await expect(page.locator('.ecran-rendu').frameLocator('iframe.rendu').getByText(nom)).toBeVisible();
  await capture(page, `parcours-2-${largeur}`);
  console.log(`parcours 2, ${largeur} px : ${clics} clics`);
  expect(clics).toBeLessThanOrEqual(11);
});
