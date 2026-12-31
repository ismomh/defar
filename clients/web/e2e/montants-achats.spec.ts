// Montants d'un tableau de bord (docs/client-web.md, « Nombres, montants, dates ») : écrits comme dans une liste. L'exemple
// n'a pas de total de montants : le parcours en ajoute un à l'écran servi, et le vrai serveur le calcule.
import { connecter, expect, menu, test } from './outils';

const carte = {
  card: {
    title: 'Plafonds des catégories', content: [
      { kpi: { label: 'Plafond moyen', entity: 'achats:CategorieAchat', measure: 'avg:plafond' } },
      { table: { id: 'plafonds', entity: 'achats:CategorieAchat', group: ['libelle'], measure: ['sum:plafond', 'avg:plafond'], columns: ['Catégorie', 'Plafond', 'Plafond moyen'] } },
    ],
  },
};

test('les montants du pilotage suivent la devise, sans décimales ajoutées', async ({ page }) => {
  await page.route('**/api/meta/app', async (route) => {
    const reponse = await route.fetch();
    const meta = await reponse.json() as { screens: Record<string, { content: unknown[] }> };
    meta.screens['achats:pilotage-achats']?.content.splice(1, 0, carte);
    await route.fulfill({ response: reponse, json: meta });
  });
  await connecter(page, 'ibrahima');
  await menu(page, 'Pilotage des achats').click();
  const lignes = page.locator('[data-id="plafonds"] tbody tr.ant-table-row');
  await expect(lignes.first()).toBeVisible();
  const textes = (await lignes.allTextContents()).join(' ').replace(/\s/g, ' ');
  expect(textes).toMatch(/\d{3} 000 F CFA/);
  expect(textes).not.toContain(',00');
  if (process.env.DEFAR_CAPTURE) await page.screenshot({ path: `${process.env.DEFAR_CAPTURE}/limite-7-montants.png` });
});
