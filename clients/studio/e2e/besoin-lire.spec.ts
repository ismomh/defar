// Le texte en face des exigences, et la matrice (maquette UX-BE).
import { mkdirSync } from 'node:fs';
import { expect, test, verifier } from './outils';

test.use({ projet: 'conges', aPart: 'besoin-lire' });
test.describe.configure({ mode: 'serial' });

const besoin = (studio: any) => studio.api('/api/besoin');
const phrase = (page: any, t: RegExp) => page.locator('[data-phrase]').filter({ hasText: t });
const fiche = (page: any, id: string) => page.getByRole('region', { name: `Exigence ${id}`, exact: true });
const choix = (page: any) => page.locator('[data-choix]');
const capturer = async (page: any, nom: string) => { const d = process.env.DEFAR_CAPTURES; if (d) { mkdirSync(d, { recursive: true }); await page.screenshot({ path: `${d}/${nom}.png` }); } };

test('une phrase mène à ses exigences, une exigence à sa phrase', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/besoin');
  const { exigences } = await besoin(studio);
  await expect(choix(page)).toHaveCount(exigences.length);
  await phrase(page, /^la DRH voit tout/).click();
  await expect(choix(page)).toHaveCount(2);
  await expect(fiche(page, 'E12')).toBeVisible();
  await expect(fiche(page, 'E12').getByText('Dite dans le texte d\'origine')).toBeVisible();
  await verifier(page, 'texte du besoin');
  await page.getByRole('button', { name: 'Toutes les exigences' }).click();
  await page.locator('[data-choix="E8"]').click();
  await expect(fiche(page, 'E8')).toBeVisible();
  await expect(phrase(page, /^au-delà de 10 jours/)).toHaveClass(/est-visee/);
  // La dernière de la liste se lit sans remonter la page.
  await page.locator(`[data-choix="${exigences.at(-1).id}"]`).click();
  await expect(fiche(page, exigences.at(-1).id).getByRole('heading')).toBeInViewport();
  await capturer(page, 'besoin-texte');
});

test('une phrase oubliée, puis des mots sélectionnés, deviennent des exigences', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/besoin');
  const { enonce, exigences } = await besoin(studio);
  await page.getByRole('button', { name: 'Modifier le texte du besoin' }).click();
  const f = page.getByRole('dialog');
  await f.getByRole('textbox').fill(`${enonce} Un justificatif médical accompagne chaque arrêt.`);
  await f.getByRole('button', { name: 'Enregistrer' }).click();
  const oubliee = phrase(page, /^Un justificatif/);
  await expect(oubliee).toHaveAccessibleName(/aucune exigence ne la reprend/);
  await oubliee.focus();
  await page.keyboard.press('Enter');
  await expect(choix(page)).toHaveCount(0);
  await verifier(page, 'phrase oubliée');
  await page.getByRole('region', { name: 'De cette phrase' }).getByRole('button', { name: 'En faire une exigence' }).click();
  const lire = async () => (await besoin(studio)).exigences.slice(exigences.length);
  await expect.poll(async () => (await lire()).map((e: any) => e.texte)).toEqual(['Un justificatif médical accompagne chaque arrêt.']);
  await expect(fiche(page, (await lire())[0].id)).toBeVisible();
  await expect(oubliee).toHaveAccessibleName(/à revoir/);
  // Une sélection à la souris, à l'intérieur d'une phrase.
  const zone = await page.locator('[data-mots]').boundingBox();
  await page.mouse.move(zone!.x + 2, zone!.y + 40);
  await page.mouse.down();
  await page.mouse.move(zone!.x + 190, zone!.y + 40, { steps: 5 });
  await page.mouse.up();
  await page.locator('.lire-bulle').getByRole('button').click();
  await expect.poll(async () => (await lire()).length).toBe(2);
  await expect(page.locator('.lire-bulle')).toHaveCount(0);
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect.poll(async () => (await lire()).length).toBe(1);
});

test('la matrice dit ce qui est fait sans preuve, et mène à l\'exigence', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/besoin');
  await page.getByRole('radio', { name: 'Matrice' }).click();
  const m = page.getByRole('region', { name: 'Exigences et fonctionnalités' });
  await expect(m.getByRole('row')).toHaveCount((await besoin(studio)).exigences.length + 1);
  await expect(m.getByRole('button', { name: /^E10, .* : Fait, sans preuve$/ })).toBeVisible();
  await verifier(page, 'matrice du besoin');
  await capturer(page, 'besoin-matrice');
  await m.getByRole('button', { name: 'E5, Gérer les soldes : 1 scénario' }).click();
  await expect(fiche(page, 'E5')).toBeVisible();
  await expect(page).toHaveURL(/exigence=E5/);
});

test('sur téléphone, choisir une exigence mène à son détail', async ({ page, studio }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await studio.ouvrir(page, '#/besoin');
  await page.getByRole('radio', { name: 'Texte' }).click();
  await page.locator('[data-choix="E5"]').click();
  await expect(fiche(page, 'E5').getByRole('heading')).toBeInViewport();
  await verifier(page, 'texte sur téléphone');
  await page.getByRole('radio', { name: 'Matrice' }).click();
  await verifier(page, 'matrice sur téléphone');
});
