// Agir sur plusieurs dossiers (maquette UX-M, docs/conception-actions-groupees.md) : une requête par dossier, sous le nom
// de la personne, un refus du serveur en cours de route, « Mes tâches », puis thème sombre et téléphone.
import type { APIRequestContext, Page } from '@playwright/test';
import { connecter, expect, lignes, message, test, verifierAccessibilite } from './outils';

const DEMANDE = '/api/data/achats/DemandeAchat';
const APPROBATION = '/e/achats/demande-approbation';
const OBJETS = ['Imprimante du secrétariat', 'Armoires métalliques', 'Ramettes de papier A4', 'Disques de sauvegarde', "Cartouches d'encre noire", 'Tables de réunion'];
const captures = process.env.CAPTURE_GROUPEES;
const capturer = async (page: Page, nom: string) => { if (captures) await page.screenshot({ path: `${captures}/${nom}.png`, animations: 'disabled' }); };

async function poster(request: APIRequestContext, persona: string | null, chemin: string, data: unknown): Promise<Record<string, unknown>> {
  const r = await request.post(chemin, { data, headers: persona ? { authorization: `Basic ${Buffer.from(`${persona}:essai`).toString('base64')}` } : {} });
  expect(r.ok(), await r.text()).toBeTruthy();
  return await r.json() as Record<string, unknown>;
}

/** Demandes d'Awa, soumises : elles attendent toutes le visa de Moussa, son chef de service. */
async function preparer(request: APIRequestContext): Promise<string[]> {
  const cle = async (entity: string, key: string) => (await poster(request, null, '/api/essai/resoudre', { entity: `achats:${entity}`, key })).id;
  const [unite, categorie] = [await cle('UniteMesure', 'U'), await cle('CategorieAchat', 'FOUR')];
  const ids: string[] = [];
  for (const [i, objet] of OBJETS.entries()) {
    const { id } = await poster(request, 'awa', DEMANDE, { objet, categorie, dateBesoin: '2027-03-01', lignes: [{ designation: objet, quantite: 1, unite, prixUnitaire: 40000 * (i + 1) }] });
    await poster(request, 'awa', `${DEMANDE}/${String(id)}/transitions/soumettre`, { values: {} });
    ids.push(String(id));
  }
  return ids;
}

const barre = (page: Page) => page.getByRole('toolbar', { name: 'Actions sur la sélection' });
const fenetre = (page: Page) => page.locator('.df-fenetre-groupee');
const cocher = async (page: Page, ...rangs: number[]) => { for (const r of rangs) await page.getByRole('checkbox', { name: `Sélectionner ${OBJETS[r]}`, exact: true }).check(); };
const historique = async (request: APIRequestContext, id: string) => {
  const r = await request.get(`${DEMANDE}/${id}/_history`, { headers: { authorization: `Basic ${Buffer.from('moussa:essai').toString('base64')}` } });
  return ((await r.json()) as { items: { kind: string; transition?: string; by?: { login: string } }[] }).items;
};

test('viser plusieurs demandes : cases, confirmation, un refus en route, chaque acte au nom de la personne', async ({ page, request, console: journal }) => {
  const ids = await preparer(request);
  await connecter(page, 'moussa', APPROBATION);
  await expect(lignes(page)).toHaveCount(OBJETS.length);
  await cocher(page, 0, 1, 2, 3);
  await expect(barre(page).getByRole('status')).toHaveText('Sélection : 4');
  await verifierAccessibilite(page);
  await capturer(page, '01-selection');
  // Pendant ce temps, Awa annule l'une d'elles : la liste affichée ne le sait pas.
  await poster(request, 'awa', `${DEMANDE}/${ids[1]!}/transitions/annuler`, { values: {} });
  await barre(page).getByRole('button', { name: 'Viser' }).click();
  await expect(fenetre(page)).toContainText("Viser 4 demandes d'achat ?");
  await verifierAccessibilite(page);
  await capturer(page, '02-confirmation');

  // Une seule requête à la fois.
  let [enVol, auPlus] = [0, 0];
  await page.route('**/transitions/viser', async (route) => {
    enVol += 1; auPlus = Math.max(auPlus, enVol);
    await new Promise((ok) => { setTimeout(ok, 250); });
    const reponse = await route.fetch();
    enVol -= 1;
    await route.fulfill({ response: reponse });
  });
  await fenetre(page).getByRole('button', { name: 'Viser', exact: true }).click();
  await expect(barre(page).getByRole('button', { name: 'Arrêter' })).toBeVisible();
  await capturer(page, '04-en-cours');
  await expect(fenetre(page)).toContainText("Viser : enregistré pour 3 sur 4 demandes d'achat");
  await expect(fenetre(page).getByRole('listitem')).toHaveCount(1);
  await expect(fenetre(page).getByRole('listitem')).toContainText(OBJETS[1]!);
  expect(auPlus).toBe(1);
  await verifierAccessibilite(page);
  await capturer(page, '05-compte-rendu');
  await fenetre(page).getByRole('button', { name: 'Compris' }).click();
  await expect(fenetre(page)).toHaveCount(0);
  // Les demandes visées ne sont plus dans la liste ; l'annulée non plus, et ne reste donc pas cochée.
  await expect(lignes(page)).toHaveCount(2);
  await expect(barre(page)).toHaveCount(0);
  for (const rang of [0, 2, 3]) {
    const visas = (await historique(request, ids[rang]!)).filter((e) => e.by?.login === 'A002');
    expect(visas.length, OBJETS[rang]).toBeGreaterThan(0);
  }
  // Le refus du serveur, attendu ici, est la seule ligne que le navigateur a le droit d'écrire.
  expect(journal.splice(0)).toEqual([expect.stringMatching(/status of 4\d\d.*transitions\/viser/)]);
});

test('« Mes tâches » : refuser plusieurs demandes avec un même motif ; sombre et téléphone', async ({ page, request }) => {
  const ids = await preparer(request);
  await connecter(page, 'moussa', '/taches');
  await cocher(page, 0, 4);
  await expect(barre(page).getByRole('button', { name: "Viser · 2 demandes d'achat" })).toBeVisible();
  await verifierAccessibilite(page);
  await capturer(page, '07-mes-taches');
  await barre(page).getByRole('button', { name: "Refuser… · 2 demandes d'achat" }).click();
  await expect(fenetre(page)).toContainText("Refuser 2 demandes d'achat ?");
  // Le motif est exigé, et rien ne part sans lui.
  await fenetre(page).getByRole('button', { name: 'Refuser', exact: true }).click();
  await expect(fenetre(page)).toContainText('est obligatoire');
  await fenetre(page).getByRole('textbox').fill('Le marché de fournitures est en cours de renouvellement.');
  await verifierAccessibilite(page);
  await capturer(page, '03-motif-commun');
  await fenetre(page).getByRole('button', { name: 'Refuser', exact: true }).click();
  await expect(message(page, "Refuser : enregistré pour 2 demandes d'achat")).toBeVisible();
  await expect(barre(page)).toHaveCount(0);
  for (const rang of [0, 4]) {
    const r = await request.get(`${DEMANDE}/${ids[rang]!}`, { headers: { authorization: `Basic ${Buffer.from('awa:essai').toString('base64')}` } });
    expect(await r.json()).toMatchObject({ statut: 'REFUSEE', motifRefus: 'Le marché de fournitures est en cours de renouvellement.' });
  }

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(APPROBATION);
  await expect(lignes(page)).toHaveCount(4);
  await cocher(page, 1, 2);
  await verifierAccessibilite(page);
  await capturer(page, '09-sombre');

  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 390, height: 760 });
  for (const [adresse, nom] of [['/taches', '12-telephone-taches'], [APPROBATION, '10-telephone']] as const) {
    await page.goto(adresse);
    await expect(page.getByRole('checkbox')).toHaveCount(0);
    await page.getByRole('button', { name: 'Sélectionner' }).click();
    await cocher(page, 1, 2);
    const viser = barre(page).getByRole('button', { name: /^Viser/ });
    await expect(viser).toBeInViewport();
    expect((await viser.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await verifierAccessibilite(page);
    await capturer(page, nom);
  }
  await barre(page).getByRole('button', { name: 'Viser' }).click();
  await expect(fenetre(page)).toContainText("Viser 2 demandes d'achat ?");
  await verifierAccessibilite(page);
  await capturer(page, '11-telephone-confirmation');
  await fenetre(page).getByRole('button', { name: 'Ne rien faire' }).click();
  await page.getByRole('button', { name: 'Terminer' }).click();
  await expect(barre(page)).toHaveCount(0);
});
