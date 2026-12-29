// Choisir et importer des icônes (maquette UX-IC, docs/icones.md) : au menu, dans un écran, à la souris, au clavier et
// au téléphone ; un SVG piégé n'apporte que ses formes.
import { expect, test, verifier } from './outils';

test.use({ projet: 'suivi-achats', aPart: 'icones' });
const app = '/api/modele/element?sorte=application';
const CAPTURES = process.env.DEFAR_CAPTURES;
const capture = async (page: any, nom: string) => { if (CAPTURES) await page.screenshot({ path: `${CAPTURES}/${nom}.png` }); };
const PIEGE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" onload="document.title='piégé'">
  <script>document.title='piégé'</script>
  <a href="https://exemple.test"><path d="M6 40V20l12-9 12 9v20z" fill="#14532D"/></a>
  <path d="M30 24h12v16H30z" fill="#E0A32E" onclick="voler()"/><rect x="14" y="26" width="8" height="14" fill="#fff"/></svg>`;
const fenetre = (page: any) => page.getByRole('dialog', { name: /^Icône de/ });

test('au menu : chercher en français, voir en place, choisir ; Annuler ne change rien', async ({ page, studio }) => {
  const groupe = async () => (await studio.api(app)).menu.find((g: any) => g.groupe === 'Pilotage').icone;
  await studio.ouvrir(page, '#/modele/application');
  await expect(page.locator('.groupe-menu .dessin svg').first()).toBeVisible();
  await verifier(page, 'menu');
  await capture(page, 'icones-menu');
  const avant = await groupe();
  await page.getByRole('button', { name: /^Icône de « Pilotage »/ }).click();
  const d = fenetre(page);
  await expect(d.getByRole('region', { name: /^D'après le nom/ }).getByRole('button').first()).toBeVisible();
  await verifier(page, 'choix');
  await capture(page, 'icones-choix');
  await d.getByRole('searchbox').fill('camion');
  await d.getByRole('button', { name: 'Livraison', exact: true }).click();
  await expect(d.getByRole('complementary', { name: 'Aperçu' }).getByRole('heading')).toHaveText('Livraison');
  await capture(page, 'icones-recherche');
  await d.getByRole('button', { name: 'Annuler' }).click();
  expect(await groupe()).toBe(avant);
  await page.getByRole('button', { name: /^Icône de « Pilotage »/ }).click();
  await d.getByRole('searchbox').fill('graphique');
  await d.getByRole('radio', { name: 'Pleines' }).click();
  await d.getByRole('button', { name: /version pleine$/ }).first().dblclick();
  await expect(d).toHaveCount(0);
  await expect.poll(groupe).toMatch(/-filled$/);
});

test('au clavier : du champ à la grille, puis choisir et retirer', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/application');
  const prise = page.getByRole('button', { name: /^Icône de « Fournisseurs »/ });
  await prise.press('Enter');
  const d = fenetre(page);
  await expect(d.getByRole('searchbox')).toBeFocused();
  await page.keyboard.type('camion');
  await expect(d.getByRole('button', { name: 'Camion', exact: true })).toBeVisible();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowRight');
  await expect(d.getByRole('button', { name: 'Livraison', exact: true })).toBeFocused();
  await page.keyboard.press('Space');
  await d.getByRole('button', { name: 'Choisir cette icône' }).press('Enter');
  await expect(prise).toHaveAccessibleName('Icône de « Fournisseurs » : Livraison');
  await prise.click();
  await d.getByRole('button', { name: 'Sans icône' }).click();
  await expect(prise).toHaveAccessibleName('Icône de « Fournisseurs » : Sans icône');
  await prise.click();
  await page.keyboard.press('Escape');
  await expect(d).toHaveCount(0);
});

test('importer : un SVG piégé perd son code, sert au menu, puis se gère dans « Apparence »', async ({ page, studio }) => {
  const exterieurs: string[] = [];
  page.on('request', (r) => { if (r.url().includes('exemple.test')) exterieurs.push(r.url()); });
  await studio.ouvrir(page, '#/modele/application');
  await page.getByRole('button', { name: /^Icône de « Fournisseurs »/ }).click();
  await fenetre(page).getByRole('button', { name: 'Importer un SVG…' }).first().click();
  const d = page.getByRole('dialog', { name: 'Importer une icône' });
  await d.getByRole('textbox', { name: 'Ou collez le code du dessin' }).fill('<svg xmlns="http://www.w3.org/2000/svg"><image href="data:image/png;base64,iVBORw0KGgo="/></svg>');
  await expect(d.getByRole('alert')).toContainText('photo');
  await capture(page, 'icones-refus');
  await d.locator('input[type=file]').setInputFiles({ name: 'embleme-magasin.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(PIEGE) });
  await expect(d.getByText('3 formes gardées')).toBeVisible();
  await expect(d.getByText('Retiré : 3 morceaux de code, 1 lien')).toBeVisible();
  await expect(d.getByRole('textbox', { name: /^Nom/ })).toHaveValue('Embleme magasin');
  await d.getByRole('textbox', { name: /^Nom/ }).fill('Emblème du magasin');
  await d.getByRole('radio', { name: /^Les siennes/ }).check();
  await verifier(page, 'import');
  await capture(page, 'icones-import');
  await d.getByRole('button', { name: 'Ajouter et choisir' }).click();
  await expect(page.getByRole('button', { name: 'Icône de « Fournisseurs » : Emblème du magasin' })).toBeVisible();
  // Le menu montre le choix aussitôt : l'écriture suit l'import, à son tour.
  await expect.poll(async () => (await studio.api(app)).icones.projet[0]?.usages.length).toBe(1);
  const { icones } = await studio.api(app);
  expect(icones.projet.map((i: any) => [i.nom, i.label, i.ownColors, i.shapes.length, i.usages.length])).toEqual([['projet-embleme-du-magasin', 'Emblème du magasin', true, 3, 1]]);
  expect(JSON.stringify(icones.projet)).not.toMatch(/script|onclick|onload|href|exemple\.test/);
  expect(await page.title()).not.toContain('piégé');
  expect(exterieurs).toEqual([]);

  await page.getByRole('navigation', { name: 'Application' }).getByRole('link', { name: 'Apparence' }).click();
  const z = page.getByRole('region', { name: 'Icônes du projet' });
  await expect(z.getByText('Sert ici : menu « Fournisseurs »')).toBeVisible();
  await verifier(page, 'icônes du projet');
  await z.scrollIntoViewIfNeeded();
  await capture(page, 'icones-projet');
  await z.getByRole('button', { name: /^Actions sur/ }).click();
  await expect(page.getByRole('menuitem', { name: /^Supprimer/ })).toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('menuitem', { name: 'Remplacer le dessin…' }).click();
  const r = page.getByRole('dialog', { name: 'Remplacer « Emblème du magasin »' });
  await r.getByRole('textbox', { name: 'Ou collez le code du dessin' }).fill('<svg viewBox="0 0 24 24"><path d="M4 4h16v16H4z"/></svg>');
  await r.getByRole('button', { name: 'Remplacer le dessin' }).click();
  await expect.poll(async () => (await studio.api(app)).icones.projet[0].shapes.length).toBe(1);
  await z.getByRole('button', { name: 'Importer un SVG…' }).click();
  const a = page.getByRole('dialog', { name: 'Importer une icône' });
  await a.getByRole('textbox', { name: 'Ou collez le code du dessin' }).fill('<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/></svg>');
  await a.getByRole('button', { name: 'Ajouter au projet' }).click();
  await expect(a.getByText('Donnez-lui un nom.')).toBeVisible();
  await a.getByRole('textbox', { name: /^Nom/ }).fill('Rond');
  await a.getByRole('button', { name: 'Ajouter au projet' }).click();
  await expect(z.getByText('Pas encore utilisée')).toBeVisible();
  await z.getByRole('button', { name: 'Actions sur « Rond »' }).click();
  await page.getByRole('menuitem', { name: /^Supprimer/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect.poll(async () => (await studio.api(app)).icones.projet.length).toBe(1);
});

test('dans un écran : l\'icône d\'un bouton se choisit et se voit dans le rendu', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/ecrans/achats/demander-achat/demande-list');
  const rendu = page.locator('iframe.rendu').first().contentFrame();
  await rendu.locator('[data-noeud]', { hasText: 'Nouvelle demande' }).last().first().click({ force: true });
  await page.getByRole('button', { name: /^Icône : .*Changer$/ }).click();
  await fenetre(page).getByRole('searchbox').fill('fusée');
  await expect(fenetre(page).getByRole('button', { name: 'Fusée', exact: true })).toBeVisible();
  await capture(page, 'icones-bouton');
  await fenetre(page).getByRole('button', { name: 'Fusée', exact: true }).dblclick();
  await expect(page.getByRole('button', { name: 'Icône : Fusée. Changer' })).toBeVisible();
  await expect(rendu.locator('.w-icone svg, svg.w-icone').first()).toBeVisible();
  await capture(page, 'icones-ecran');
});

test('au téléphone, et en sombre : la fenêtre tient dans l\'écran', async ({ page, studio }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await studio.ouvrir(page, '#/modele/application');
  await page.getByRole('button', { name: /^Icône de « Pilotage »/ }).click();
  const d = fenetre(page);
  await d.getByRole('combobox', { name: 'Catégorie' }).selectOption('Vehicles');
  await expect(d.getByRole('region', { name: 'Véhicules' }).getByRole('button').first()).toBeVisible();
  await d.getByRole('region', { name: 'Véhicules' }).getByRole('button').nth(3).click();
  await verifier(page, 'téléphone');
  await capture(page, 'icones-telephone');
});
