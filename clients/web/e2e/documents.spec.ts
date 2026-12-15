// Menu « Documents » de la page d'un enregistrement (docs/client-web.md, « Documents » ; projet d'épreuve fictif
// examples/epreuve-documents) : la demandeuse obtient l'aperçu du bon (PDF « Document non définitif »), le
// contrôleur, qui lit la demande sans que son rôle cite le document, n'a pas le menu.
import type { APIRequestContext } from '@playwright/test';
import { changerDePersona, connecter, expect, test } from './outils';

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
