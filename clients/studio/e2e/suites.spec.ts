// « Et maintenant ? » (docs/conception-aider-l-analyste.md, section 2) : un bouton et un objet créés disent ce qui leur
// manque, le font sur place, et l'accueil rappelle ce qu'on a laissé pour plus tard.
import { expect, test, verifier } from './outils';

test.use({ aPart: 'suites' });
const choisir = async (page: any, zone: any, label: string, option: string | RegExp) => { await zone.getByRole('button', { name: new RegExp(`${label}( \\(obligatoire\\))?$`) }).first().click(); await page.getByRole('option', { name: option }).first().click(); };
const M = 'reservations';
const CYCLE = `#/modele/cycles/${M}/reserver-salle/workflow`;
const suite = (page: any) => page.getByRole('region', { name: /^(Et maintenant \?|Tout est prêt)$/ });

test('un bouton : le montrer, dire qui s\'en sert, annuler, puis tout est prêt', async ({ page, studio }) => {
  await studio.ouvrir(page, CYCLE);
  await page.getByRole('radio', { name: 'Liste' }).click();
  await page.getByRole('button', { name: 'Ajouter une transition…' }).click();
  const d = page.getByRole('dialog');
  await d.getByRole('textbox', { name: /Nom du bouton/ }).fill('Suspendre');
  const etats = (await studio.api(`/api/modele/element?sorte=cycle&module=${M}&fonctionnalite=reserver-salle&nom=workflow`)).etats.map((e: any) => e.label);
  await choisir(page, d, 'De l\'état', etats[1]);
  await choisir(page, d, 'Vers l\'état', etats[0]);
  await d.locator('label', { hasText: /^Mettre son bouton/ }).click(); // l'analyste décoche : le bouton n'est sur aucun écran
  await d.getByRole('button', { name: 'Ajouter la transition' }).click();
  const s = suite(page);
  await expect(s.getByText('Le bouton « Suspendre » existe.')).toBeVisible();
  await s.scrollIntoViewIfNeeded();
  await verifier(page, 'et maintenant, un bouton');
  if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/suites-bouton.png` });
  // Laissé pour plus tard : l'accueil le rappelle, et y ramène avec ses suites.
  await s.getByRole('button', { name: 'Plus tard, le rappeler à l\'accueil' }).click();
  await expect(s).toHaveCount(0);
  await studio.ouvrir(page, '#/');
  const prochaine = page.getByRole('region', { name: 'Prochaine étape' });
  await expect(prochaine.getByRole('heading')).toHaveText('Finir « Suspendre »');
  await prochaine.getByRole('link', { name: 'Finir', exact: true }).click();
  await s.getByRole('button', { name: 'Le montrer' }).click();
  await expect(s.getByText(/^Montré sur « /)).toBeVisible();
  await s.getByRole('button', { name: 'Annuler' }).click();
  await expect(s.getByRole('button', { name: 'Le montrer' })).toBeVisible();
  await s.getByRole('button', { name: 'Le montrer' }).click();
  await choisir(page, s, 'Qui peut s\'en servir', /.+/);
  await expect(s.getByText(/^Réservé à « /)).toBeVisible();
  await expect(s.getByRole('heading', { name: 'Tout est prêt' })).toBeVisible();
  await expect(s.getByText('Il ne manque rien pour s\'en servir.')).toBeVisible();
  await expect(s.getByRole('button', { name: 'Essayer' })).toBeVisible();
  await s.getByRole('button', { name: 'Fermer' }).click();
  await expect(s).toHaveCount(0);
  expect((await studio.api('/api/suites')).restes).toEqual([]);
  expect((await studio.api('/api/anomalies')).anomalies?.length ?? 0).toBe(0);
});

test('un objet : ses suites le suivent d\'une page à l\'autre, et se cochent toutes seules', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/objets');
  await page.getByRole('radio', { name: 'Liste' }).click();
  await page.getByRole('button', { name: 'Créer un objet…' }).click();
  await page.getByRole('dialog').getByRole('textbox', { name: /^Nom/ }).fill('Matériel');
  await page.getByRole('dialog').getByRole('button', { name: 'Créer l\'objet' }).click();
  const s = suite(page);
  await expect(s.getByText('L\'objet « Matériel » existe.')).toBeVisible();
  await verifier(page, 'et maintenant, un objet');
  if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/suites-objet.png` });
  await s.getByRole('button', { name: 'Relier…' }).click();
  await expect(page.getByRole('dialog', { name: 'Relier deux objets' })).toBeVisible();
  await page.keyboard.press('Escape');
  await s.getByRole('link', { name: 'Créer ses écrans' }).click();
  await page.getByRole('main').getByRole('button', { name: /^(Créer|Générer)/ }).last().click();
  await expect.poll(async () => (await studio.api(`/api/suites?sorte=entite&module=${M}&nom=Materiel`)).suites.filter((x: any) => x.fait).map((x: any) => x.cle).slice(0, 2)).toEqual(['ecrans', 'droits']);
  await studio.ouvrir(page, `#/modele/objets/${M}/Materiel`);
  await expect(s.getByText('Il a ses écrans')).toBeVisible();
  await expect(s.getByText(/^Lu par « /)).toBeVisible();
});
