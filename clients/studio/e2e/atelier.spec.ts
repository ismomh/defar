// L'atelier d'un écran, sa comparaison et la galerie (maquette UX-EC) : à la souris, au clavier, et au téléphone.
import { expect, test, verifier } from './outils';

test.use({ projet: 'suivi-achats', aPart: 'atelier' });
const ECRAN = '#/modele/ecrans/achats/demander-achat/demande-detail';
const CAPTURES = process.env.DEFAR_CAPTURES;
const capture = async (page: any, nom: string) => { if (CAPTURES) await page.screenshot({ path: `${CAPTURES}/${nom}.png` }); };
const surface = (page: any) => page.locator('.toile-surface');
const rendu = (page: any) => page.locator('.toile').frameLocator('iframe.rendu');
const champ = (page: any, texte: string) => rendu(page).locator('[data-noeud]').filter({ has: page.locator('.w-libelle', { hasText: new RegExp(`^${texte}`) }) }).last();
const gestes = (page: any) => page.getByRole('toolbar', { name: /^Gestes/ });
const milieu = async (l: any, fx = 0.5, fy = 0.5) => { const b = (await l.boundingBox())!; return [b.x + b.width * fx, b.y + b.height * fy] as const; };
/** `NaN` pendant que l'écran se redessine : aucune comparaison ne passe. */
const largeurDe = async (l: any) => (await l.boundingBox())?.width ?? NaN;
/** Les champs du rendu, dans l'ordre. */
const libelles = (page: any) => rendu(page).locator('.w-libelle').allTextContents();
async function glisser(page: any, de: readonly [number, number], vers: readonly [number, number], lacher = true) {
  await page.mouse.move(...de);
  await page.mouse.down();
  await page.mouse.move(de[0] + 10, de[1] + 4);
  await page.mouse.move(...vers, { steps: 6 });
  if (lacher) await page.mouse.up();
}

test('la galerie : filtrer, retrouver ses filtres, ouvrir un écran', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/ecrans');
  const cartes = page.locator('.carte-ecran');
  await expect(cartes).toHaveCount(15);
  await expect(page.locator('.vignette iframe').first()).toBeVisible();
  await verifier(page, 'galerie');
  await capture(page, 'galerie');
  await page.getByRole('group', { name: 'Type d\'écran' }).getByRole('button', { name: /^Formulaire/ }).click();
  await expect(cartes).toHaveCount(4);
  await page.getByRole('textbox', { name: 'Trouver un écran' }).fill('demande');
  await expect(cartes).toHaveCount(1);
  await cartes.getByRole('link', { name: 'Demande d\'achat', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Demande d\'achat' })).toBeVisible();
  await expect(page.locator('.cadre')).toHaveClass(/est-replie/);
  await page.getByRole('link', { name: 'Écrans', exact: true }).last().click();
  await expect(cartes).toHaveCount(1);
  await expect(page.locator('.cadre')).not.toHaveClass(/est-replie/);
});

test('choisir, glisser, élargir, renommer et retirer sur l\'écran lui-même', async ({ page, studio }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await studio.ouvrir(page, `${ECRAN}?vue=atelier`);
  await expect(champ(page, 'Objet')).toBeVisible();
  await verifier(page, 'atelier');
  await capture(page, 'atelier');
  // Un clic choisit : les réglages et la barre de gestes suivent.
  await page.mouse.click(...await milieu(champ(page, 'Catégorie')));
  await expect(page.locator('.reglages').getByRole('heading', { name: /Catégorie/ })).toBeVisible();
  await expect(gestes(page)).toBeVisible();
  await verifier(page, 'atelier, champ choisi');
  await page.emulateMedia({ colorScheme: 'dark' });
  await verifier(page, 'atelier en sombre');
  await capture(page, 'atelier-sombre');
  await page.emulateMedia({ colorScheme: 'light' });
  await capture(page, 'atelier-choisi');
  // Glisser « Catégorie » au bord droit d'« Objet » : côte à côte.
  const large = await largeurDe(champ(page, 'Objet'));
  await glisser(page, await milieu(champ(page, 'Catégorie')), await milieu(champ(page, 'Objet'), 0.95), false);
  await expect(page.locator('.toile-trait.est-droite')).toBeVisible();
  await capture(page, 'atelier-glisser');
  await page.mouse.up();
  await expect.poll(async () => await largeurDe(champ(page, 'Objet'))).toBeLessThan(large * 0.6);
  const [a, b] = [await champ(page, 'Objet').boundingBox(), await champ(page, 'Catégorie').boundingBox()];
  expect(Math.abs(a!.y - b!.y)).toBeLessThan(4);
  // Toute la largeur : il redescend sur sa propre ligne.
  await gestes(page).getByRole('button', { name: 'Toute la largeur' }).click();
  await expect.poll(async () => await largeurDe(champ(page, 'Catégorie'))).toBeGreaterThan(large * 0.9);
  // Un glissement annulé par Échap n'écrit rien.
  const avant = await libelles(page);
  await glisser(page, await milieu(champ(page, 'Catégorie')), await milieu(champ(page, 'Justification')), false);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await libelles(page)).toEqual(avant);
  // Double-clic : le texte se retape sur place.
  await page.mouse.dblclick(...await milieu(champ(page, 'Justification'), 0.08, 0.1));
  await page.getByRole('textbox', { name: /^Nouveau texte/ }).fill('Pourquoi cet achat');
  await page.keyboard.press('Enter');
  await expect(champ(page, 'Pourquoi cet achat')).toBeVisible();
  // Suppr retire ; le champ revient dans la palette, d'où on le glisse à nouveau.
  await page.mouse.click(...await milieu(champ(page, 'Devis')));
  await expect(page.locator('.reglages').getByRole('heading', { name: /Devis/ })).toBeVisible();
  await page.keyboard.press('Delete');
  await expect(champ(page, 'Devis')).toHaveCount(0);
  const piece = page.locator('.piece', { hasText: 'Devis' });
  await expect(piece).toBeVisible();
  await glisser(page, await milieu(piece), await milieu(champ(page, 'Objet'), 0.5, 0.1), false);
  await expect(page.locator('.toile-trait.est-avant')).toBeVisible();
  await page.mouse.up();
  await expect.poll(async () => (await libelles(page))[0]).toMatch(/^Devis/);
  await page.getByRole('button', { name: 'Annuler la dernière saisie' }).click();
  await expect(piece).toBeVisible();
});

test('au clavier : le plan, le même écran', async ({ page, studio }) => {
  await studio.ouvrir(page, `${ECRAN}?vue=atelier`);
  await expect(champ(page, 'Objet')).toBeVisible();
  await page.getByRole('radio', { name: 'Plan' }).click();
  await page.locator('.plan-ligne').getByRole('button', { name: /Catégorie/ }).focus();
  await page.keyboard.press('Enter');
  await expect(gestes(page)).toBeVisible();
  const avant = await libelles(page);
  await page.keyboard.press('Alt+ArrowDown');
  await expect.poll(() => libelles(page)).not.toEqual(avant);
  await page.getByRole('radio', { name: 'Téléphone' }).click();
  await expect.poll(async () => await largeurDe(page.locator('.toile'))).toBeLessThanOrEqual(391);
});

test('comparer deux personnes, puis au téléphone', async ({ page, studio }) => {
  await studio.ouvrir(page, `${ECRAN}?vue=comparer&persona=ibrahima`);
  await expect(page.locator('.comparer iframe')).toHaveCount(2);
  // Sans choix, la seconde personne est de celles qui ouvrent le même dossier.
  await expect(page.getByText(/voient le même écran|différence/).first()).toBeVisible();
  await studio.ouvrir(page, `${ECRAN}?vue=comparer&persona=ibrahima&avec=fatou`);
  await expect(page.locator('.ecarts > li').first()).toBeVisible();
  await verifier(page, 'comparaison');
  await capture(page, 'comparaison');
  await page.emulateMedia({ colorScheme: 'dark' });
  await verifier(page, 'comparaison en sombre');
  await page.setViewportSize({ width: 390, height: 844 });
  await verifier(page, 'comparaison au téléphone');
  await page.getByRole('link', { name: 'Composer' }).click();
  await expect(surface(page)).toBeVisible();
  await verifier(page, 'atelier au téléphone');
  await capture(page, 'atelier-telephone');
  await page.goto(page.url().replace(/#.*/, '#/modele/ecrans'));
  await expect(page.locator('.vignette iframe').first()).toBeVisible();
  await verifier(page, 'galerie au téléphone');
  await capture(page, 'galerie-telephone');
});
