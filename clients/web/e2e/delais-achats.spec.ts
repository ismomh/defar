// Délais par étape d'un circuit (docs/client-web.md) : après trois décisions, le tableau de bord dit combien de temps prend
// chaque étape, en durées lisibles, et se filtre par période de décision ; l'export garde des heures.
import type { APIRequestContext } from '@playwright/test';
// @ts-expect-error module JavaScript de l'outillage, sans déclaration de types
import { lireXlsx } from '../../../src/tableur/xlsx.js';
import { connecter, expect, exporter, menu, test, verifierAccessibilite } from './outils';

const DEMANDE = '/api/data/achats/DemandeAchat';

/** Une demande visée par le chef de service au bout de 5 h 30, puis par la contrôleuse 3 j 4 h plus tard ; une autre en 45 min. */
async function jouerDesDemandes(request: APIRequestContext): Promise<void> {
  const poster = async (persona: string | null, chemin: string, data: unknown): Promise<Record<string, unknown>> => {
    const r = await request.post(chemin, { data, headers: persona ? { authorization: `Basic ${Buffer.from(`${persona}:essai`).toString('base64')}` } : {} });
    expect(r.ok(), await r.text()).toBeTruthy();
    return await r.json() as Record<string, unknown>;
  };
  const cle = async (entity: string, key: string) => (await poster(null, '/api/essai/resoudre', { entity: `achats:${entity}`, key })).id;
  const attendre = (avancer: string) => poster(null, '/api/essai/horloge', { avancer });
  const unite = await cle('UniteMesure', 'U');
  const demander = async (objet: string, categorie: string, prixUnitaire: number) => {
    const { id } = await poster('awa', DEMANDE, { objet, categorie: await cle('CategorieAchat', categorie), dateBesoin: '2027-03-01', lignes: [{ designation: objet, quantite: 1, unite, prixUnitaire }] });
    const agir = (persona: string, transition: string) => poster(persona, `${DEMANDE}/${String(id)}/transitions/${transition}`, { values: {} });
    await agir('awa', 'soumettre');
    return agir;
  };
  const imprimante = await demander('Imprimante', 'INFO', 750000);
  await attendre('PT5H30M');
  await imprimante('moussa', 'viser');
  await attendre('P2DT22H30M');
  await imprimante('mariama', 'viser');
  const papier = await demander('Papier', 'FOUR', 40000);
  await attendre('PT45M');
  await papier('moussa', 'viser');
}

test.setTimeout(30_000);

test('le pilotage montre le délai de chaque étape, par période', async ({ page, request }) => {
  await jouerDesDemandes(request);
  await connecter(page, 'ibrahima');
  await menu(page, 'Pilotage des achats').click();
  const delais = page.locator('[data-id="delais-d-approbation"]');
  const textes = () => delais.locator('tbody tr.ant-table-row').evaluateAll((l) => l.map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent ?? '').replace(/\s/g, ' ')).slice(-4)));
  await expect.poll(textes).toEqual([
    ['Chef de service', '2', '3 h 08', '5 h 30'],
    ['Contrôle budgétaire', '1', '3 j 4 h', '3 j 4 h'],
  ]);
  await verifierAccessibilite(page, '[data-id="delais-d-approbation"]');
  if (process.env.DEFAR_CAPTURE) await delais.locator('xpath=ancestor::*[contains(@class,"ant-card")][1]').screenshot({ path: process.env.DEFAR_CAPTURE });
  const { octets } = await exporter(page, 'Exporter les délais', 'Excel (.xlsx)');
  const { entetes, lignes: rangees } = lireXlsx(octets, { sheet: 'Données' }) as { entetes: { nom: string }[]; lignes: unknown[] };
  expect(entetes.map((x) => x.nom)).toEqual(['Circuit', 'Étape', 'Décisions', 'Délai moyen, en heures', 'Délai le plus long, en heures']);
  expect(rangees).toHaveLength(2);
  await delais.getByRole('combobox', { name: 'Filtrer par catégorie' }).click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: 'Fournitures de bureau' }).click();
  await expect.poll(textes).toEqual([['Chef de service', '1', '45 min', '45 min']]);
});
