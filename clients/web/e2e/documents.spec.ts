// Menu « Documents » de la page d'un enregistrement (docs/client-web.md, « Documents » ; projet d'épreuve fictif
// examples/epreuve-documents) : la demandeuse obtient l'aperçu du bon (PDF « Document non définitif »), le
// contrôleur, qui lit la demande sans que son rôle cite le document, n'a pas le menu.
import type { APIRequestContext } from '@playwright/test';
import { champ, changerDePersona, choisirLien, connecter, expect, message, test } from './outils';

const basic = (persona: string) => `Basic ${Buffer.from(`${persona}:essai`).toString('base64')}`;

async function demandeDAwa(request: APIRequestContext): Promise<string> {
  const entetes = { authorization: basic('awa') };
  const equipements = await (await request.get('/api/data/materiel/Equipement', { headers: entetes })).json();
  const equipement = equipements.items.find((e: { code: string }) => e.code === 'VID-01').id;
  const reponse = await request.post('/api/data/materiel/DemandeSortie', {
    headers: entetes,
    data: { reference: 'DS-2027-0900', equipement, quantite: 1, priorite: 'NORMALE', dateSortie: '2027-01-15', motif: 'Parcours fictif' },
  });
  expect(reponse.ok()).toBeTruthy();
  return (await reponse.json()).id;
}

test('la demandeuse télécharge l\'aperçu du bon de sa demande ; le contrôleur n\'a pas le menu', async ({ page, request }) => {
  const id = await demandeDAwa(request);
  await connecter(page, 'awa', `/e/materiel/sortie-detail/${id}`);
  const bouton = page.locator('.df-documents').getByRole('button', { name: 'Documents' });
  await expect(bouton).toBeVisible();
  await bouton.click();
  const telechargement = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'Bon de sortie de matériel' }).click();
  const fichier = await telechargement;
  // Le nom proposé (« Bon de sortie de matériel - DS-2027-0900.pdf », documentsOfferts et nomDuDocument, vitest) n'est
  // pas comparé : le téléchargement part après la lecture du PDF, hors du geste de l'utilisateur, et Chrome piloté
  // l'ignore alors (« download »). Seul le contenu l'est.
  const chemin = await fichier.path();
  const { readFileSync } = await import('node:fs');
  expect(readFileSync(chemin).subarray(0, 5).toString('latin1')).toBe('%PDF-');

  await changerDePersona(page, 'Ibrahima Sow');
  await page.goto(`/e/materiel/sortie-a-viser/${id}`);
  await expect(page.locator('[data-enregistrement]')).toBeVisible();
  await expect(page.locator('.df-documents')).toHaveCount(0);
});

test('le logo et la police du projet sont appliqués : coquille, Ant Design et corps de page', async ({ page }) => {
  await connecter(page, 'awa', '/');
  const logo = page.locator('.df-marque img.df-logo');
  await expect(logo).toBeVisible();
  // Servi par le serveur de l'application, chargé (une image cassée a une largeur naturelle nulle).
  expect(await logo.getAttribute('src')).toMatch(/^\/api\/meta\/assets\/[0-9a-f]{64}$/);
  expect(await logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  // Police du thème : déclarée par @font-face, appliquée au corps et aux composants, et effectivement chargée.
  await expect.poll(() => page.evaluate(() => document.fonts.check("16px 'df-police-du-theme'") && [...document.fonts].some((f) => f.family.includes('df-police-du-theme') && f.status === 'loaded'))).toBe(true);
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(/^"?'?df-police-du-theme/);
  expect(await page.locator('.ant-menu').first().evaluate((e) => getComputedStyle(e).fontFamily)).toMatch(/df-police-du-theme/);
});

// Décision 8 amendée (docs/conception-documents.md, étape 7) : l'administrateur dépose un spécimen de signature par le
// formulaire du registre ; le champ est un dépôt seul, rien ne montre l'image, ni avant ni après l'enregistrement.
test('l\'administrateur dépose un spécimen par le formulaire du registre, sans jamais le voir', async ({ page }) => {
  const lectures: string[] = [];
  page.on('request', (r) => { if (/\/api\/files\/[^/]+$/.test(new URL(r.url()).pathname) && r.method() === 'GET') lectures.push(r.url()); });
  await connecter(page, 'ibrahima', '/e/materiel/specimen-list');
  await page.getByRole('button', { name: 'Nouveau spécimen' }).click();
  await expect(page).toHaveURL(/\/specimen-detail\/nouveau$/);
  await choisirLien(page, 'titulaire', 'Fatou', 'Fatou');
  const { readFileSync } = await import('node:fs');
  const { fileURLToPath } = await import('node:url');
  const image = readFileSync(fileURLToPath(new URL('../../../examples/epreuve-documents/modules/materiel/data/files/specimen-a001.png', import.meta.url)));
  await champ(page, 'image').locator('input[type=file]').setInputFiles({ name: 'specimen-fatou.png', mimeType: 'image/png', buffer: image });
  await expect(champ(page, 'image')).toContainText('specimen-fatou.png');
  await expect(champ(page, 'image')).toContainText('Jamais affichée');
  await expect(champ(page, 'image').locator('img')).toHaveCount(0);
  await expect(champ(page, 'image').getByRole('button', { name: /specimen-fatou/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(message(page, 'création enregistrée')).toBeVisible();
  await expect(page).toHaveURL(/\/specimen-detail\/[0-9a-f-]{36}$/);
  await expect(champ(page, 'image')).toContainText('specimen-fatou.png');
  await expect(champ(page, 'image').locator('img')).toHaveCount(0);
  const id = page.url().split('/').pop()!;
  const enregistre = await (await page.request.get(`/api/data/materiel/Specimen/${id}`, { headers: { authorization: basic('ibrahima') } })).json();
  expect(enregistre.image).toEqual({ name: 'specimen-fatou.png', size: image.length, contentType: 'image/png' });
  expect(lectures, 'aucune lecture du fichier déposé').toEqual([]);
});
