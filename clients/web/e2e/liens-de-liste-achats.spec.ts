// Une liste dont la première colonne est vide (docs/client-web.md, « Règles suivies ») : chaque ligne s'ouvre par un lien au
// nom de l'enregistrement. Le parcours met le bon de commande, vide tant que rien n'est commandé, en tête de l'écran servi.
import type { APIRequestContext } from '@playwright/test';
import { connecter, expect, test } from './outils';

async function demander(request: APIRequestContext, objet: string): Promise<void> {
  const cle = async (entity: string, key: string) => ((await (await request.post('/api/essai/resoudre', { data: { entity: `achats:${entity}`, key } })).json()) as { id: string }).id;
  const reponse = await request.post('/api/data/achats/DemandeAchat', {
    headers: { authorization: `Basic ${Buffer.from('awa:essai').toString('base64')}` },
    data: { objet, categorie: await cle('CategorieAchat', 'MOB'), dateBesoin: '2027-03-01', lignes: [{ designation: objet, quantite: 1, unite: await cle('UniteMesure', 'U'), prixUnitaire: 40000 }] },
  });
  expect(reponse.ok(), await reponse.text()).toBeTruthy();
}

test("une demande sans bon de commande s'ouvre par un lien qui porte son nom", async ({ page, request }) => {
  await demander(request, 'Chaises de la salle de réunion');
  await page.route('**/api/meta/app', async (route) => {
    const reponse = await route.fetch();
    const meta = await reponse.json() as { screens: Record<string, { content: Record<string, { bind?: string[] }>[] }> };
    const tableau = meta.screens['achats:demande-list']!.content.find((n) => n.table)!.table!;
    tableau.bind = ['referenceCommande', ...tableau.bind!];
    await route.fulfill({ response: reponse, json: meta });
  });
  await connecter(page, 'awa', '/e/achats/demande-list');
  const lien = page.locator('tbody').getByRole('link', { name: 'Chaises de la salle de réunion' });
  await expect(lien).toBeVisible();
  await expect(page.locator('tbody').getByRole('link', { name: '—' })).toHaveCount(0);
  if (process.env.DEFAR_CAPTURE) await page.screenshot({ path: `${process.env.DEFAR_CAPTURE}/limite-7-lien.png` });
  await lien.click();
  await expect(page.locator('[data-enregistrement]')).toBeVisible();
});
