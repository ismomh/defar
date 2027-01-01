// Ce qui gênait l'analyste sans fausser le modèle (essai du 1er janvier 2027) : un message posé sur un bouton, une page
// qui défile deux fois, une page utile absente du menu.
import { expect, test, verifier } from './outils';

test.use({ projet: 'gestion-salles', aPart: 'confort' });

const OBJET = '#/modele/objets/reservations/Salle';

for (const [nom, width, height] of [['ordinateur', 1100, 720], ['téléphone', 390, 780]] as const) {
  test(`le message d'enregistrement ne recouvre aucun bouton du formulaire (${nom})`, async ({ page, studio }) => {
    await page.setViewportSize({ width, height });
    await studio.ouvrir(page, OBJET);
    await page.getByRole('button', { name: /^Ajouter un attribut/ }).first().click();
    const f = page.getByRole('form', { name: /attribut/i });
    await f.getByRole('textbox', { name: /Nom de l'attribut/ }).fill(`Repère ${nom}`);
    await f.getByRole('button', { name: 'Ajouter et continuer' }).click();
    const message = page.locator('.etat-saisie');
    await expect(message).toContainText('Enregistré dans le brouillon');
    const m = (await message.boundingBox())!;
    for (const b of await f.getByRole('button').all()) {
      await b.scrollIntoViewIfNeeded();
      const r = (await b.boundingBox())!;
      expect(r.y >= m.y + m.height || r.y + r.height <= m.y || r.x >= m.x + m.width || r.x + r.width <= m.x).toBe(true);
    }
    await verifier(page, `message, ${nom}`);
    await message.getByRole('button', { name: 'Annuler' }).click();
    await expect(message).toContainText('Annulé');
  });
}

test('une page en deux colonnes ne défile qu\'une fois', async ({ page, studio }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  const enTrop = () => page.locator('#contenu').evaluate((e) => e.scrollHeight - e.clientHeight);
  await studio.ouvrir(page, OBJET);
  await expect(page.getByRole('heading', { name: 'Salle' }).first()).toBeVisible();
  expect(await enTrop()).toBeLessThanOrEqual(0);
  await studio.ouvrir(page, '#/bon');
  await page.getByRole('button', { name: 'Vérifier l\'application' }).click();
  await expect(page.getByRole('button', { name: 'Signer…' })).toBeVisible({ timeout: 60_000 });
  expect(await enTrop()).toBeLessThanOrEqual(0);
});

test('une page qui ne s\'affiche plus propose d\'annuler la saisie en cause', async ({ page, studio }) => {
  await studio.ouvrir(page, OBJET);
  const attributs = page.getByRole('table').first();
  await page.getByRole('button', { name: /^Ajouter un attribut/ }).first().click();
  const f = page.getByRole('form', { name: /attribut/i });
  await f.getByRole('textbox', { name: /Nom de l'attribut/ }).fill('De trop');
  await f.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(attributs).toContainText('De trop');
  // La fiche revient sans ce que la page attend, comme après une saisie que rien n'aurait arrêtée.
  let casse = true;
  await page.route('**/api/modele/element?*', async (r) => { const rep = await r.fetch(); const d = await rep.json(); await r.fulfill({ response: rep, json: casse && d.attributs ? { ...d, attributs: null } : d }); });
  await page.reload();
  await expect(page.getByText('Cette page n\'a pas pu s\'afficher')).toBeVisible();
  casse = false;
  await page.getByRole('button', { name: 'Annuler ma dernière saisie' }).click();
  await expect(page.getByRole('heading', { name: 'Salle' }).first()).toBeVisible();
  await expect(page.getByText('De trop')).toHaveCount(0);
});

test('« Application » et « Jeu d\'essai » sont au menu', async ({ page, studio }) => {
  await studio.ouvrir(page);
  const menu = page.getByRole('navigation', { name: 'Studio' });
  await menu.getByRole('link', { name: 'Application' }).click();
  await expect(page.getByRole('heading', { name: 'Application', level: 1 })).toBeVisible();
  await menu.getByRole('link', { name: 'Jeu d\'essai' }).click();
  await expect(menu.getByRole('link', { name: 'Jeu d\'essai' })).toHaveAttribute('aria-current', 'page');
});
