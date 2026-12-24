// Remplacer un approbateur absent (maquette UX-I ; docs/client-web.md, « Remplacements » ; projet d'épreuve fictif
// examples/epreuve-documents, où tout utilisateur peut remplacer) : Moussa nomme Mariama, qui décide à sa place ; la
// trace porte les deux noms ; une seule décision par demande pour qui remplace.
import type { APIRequestContext, Page } from '@playwright/test';
import { changerDePersona, connecter, expect, message, test, verifierAccessibilite } from './outils';

const entetes = (persona: string) => ({ authorization: `Basic ${Buffer.from(`${persona}:essai`).toString('base64')}` });

async function demandeSoumise(request: APIRequestContext, reference: string): Promise<string> {
  const equipements = await (await request.get('/api/data/materiel/Equipement', { headers: entetes('awa') })).json();
  const reponse = await request.post('/api/data/materiel/DemandeSortie?transition=soumettre', {
    headers: entetes('awa'),
    data: { reference, equipement: equipements.items.find((e: { code: string }) => e.code === 'VID-01').id, quantite: 1, priorite: 'NORMALE', dateSortie: '2027-01-20', motif: 'Atelier fictif' },
  });
  expect(reponse.ok(), await reponse.text()).toBeTruthy();
  return (await reponse.json()).id;
}

const nommer = async (request: APIRequestContext, absent: string, replacement: string) => {
  expect((await request.post('/api/replacements', { headers: entetes(absent), data: { replacement, from: '2027-01-11', to: '2027-01-15' } })).status()).toBe(201);
};

async function ouvrirLaPage(page: Page, nom: string): Promise<void> {
  await page.getByRole('button', { name: `Compte de ${nom}` }).click();
  await page.getByRole('menuitem', { name: 'Remplacements' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Remplacements' })).toBeVisible();
}

test('Moussa nomme Mariama, qui valide à sa place : tâches, fiche, circuit et historique portent les deux noms', async ({ page, request }) => {
  const id = await demandeSoumise(request, 'DS-2027-0910');
  await connecter(page, 'moussa');
  await ouvrirLaPage(page, 'Moussa Fall');
  await expect(page.getByText("Vous n'avez nommé personne.")).toBeVisible();
  await page.getByRole('button', { name: 'Nommer un remplaçant' }).click();
  const carte = page.getByRole('region', { name: 'Nouveau remplacement' });
  await expect(carte.getByLabel('Du', { exact: true })).toHaveValue('11/01/2027');
  await carte.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(carte.getByText('Choisissez un remplaçant.')).toBeVisible();
  await expect(carte.getByText('Indiquez la date de fin.')).toBeVisible();
  await verifierAccessibilite(page);
  await carte.getByRole('combobox', { name: 'Remplaçant' }).fill('mari');
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: 'Mariama Ba' }).click();
  await carte.getByLabel('Au (inclus)').fill('15/01/2027');
  await carte.getByLabel('Au (inclus)').press('Enter');
  await carte.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(message(page, 'Remplacement enregistré.')).toBeVisible();
  const ligne = page.getByRole('region', { name: 'Mes remplaçants' }).locator('[data-remplacement]');
  await expect(ligne).toContainText('Mariama Ba');
  await expect(ligne).toContainText('du 11/01/2027 au 15/01/2027');
  await expect(ligne).toContainText('En cours');
  await expect(page.locator('.ant-message-notice')).toHaveCount(0);
  await verifierAccessibilite(page);

  // Côté demandeur : à qui s'adresser.
  await changerDePersona(page, 'Awa Diop');
  await page.goto(`/e/materiel/sortie-detail/${id}`);
  await expect(page.locator('.df-etape-remplacant')).toHaveText('Remplaçant : Mariama Ba');

  await changerDePersona(page, 'Mariama Ba');
  await page.goto('/taches');
  await expect(page.locator('.df-remplace')).toContainText("Vous remplacez Moussa Fall jusqu'au 15/01/2027.");
  await expect(page.getByRole('row', { name: /DS-2027-0910/ })).toContainText('En remplacement de Moussa Fall');
  await verifierAccessibilite(page);
  await page.getByRole('button', { name: /^Traiter/ }).first().click();
  // Son écran est celui du demandeur, sans bouton de décision : le bandeau les porte.
  await expect(page.locator('.df-decision').getByRole('button', { name: 'Refuser' })).toBeVisible();
  await expect(page.locator('.df-decision')).toContainText('en remplacement de Moussa Fall. La décision sera enregistrée à votre nom.');
  await expect(page.locator('.df-approbation')).toContainText('Étape qui vous attend, en remplacement de Moussa Fall');
  await verifierAccessibilite(page);
  await page.getByRole('button', { name: 'Valider', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Valider', exact: true }).click();
  await expect(page.locator('.df-approbation')).toContainText('Approuvée par Mariama Ba, en remplacement de Moussa Fall, le ');
  await expect(page.locator('.df-historique')).toContainText('Mariama Ba, en remplacement de Moussa Fall, en qualité de ');
});

test('qui a décidé en remplacement ne décide pas sa propre étape, et peut nommer quelqu\'un', async ({ page, request }) => {
  const id = await demandeSoumise(request, 'DS-2027-0911');
  await nommer(request, 'moussa', 'A003');
  expect((await request.post(`/api/data/materiel/DemandeSortie/${id}/transitions/valider`, { headers: entetes('fatou'), data: {} })).ok()).toBeTruthy();
  await connecter(page, 'fatou', `/e/materiel/sortie-a-viser/${id}`);
  await expect(page.locator('.df-decision.is-bloquee')).toContainText('Vous avez déjà décidé une étape de cette demande en remplacement de Moussa Fall.');
  await verifierAccessibilite(page);
  await page.getByRole('link', { name: 'Nommer un remplaçant' }).click();
  await expect(page.getByRole('region', { name: 'Nouveau remplacement' })).toBeVisible();
  await page.getByRole('button', { name: 'Annuler' }).click();
  await expect(page.getByRole('button', { name: 'Nommer un remplaçant' })).toBeFocused();
});

test('sur téléphone, le remplaçant arrête un remplacement qu\'il ne peut pas assurer', async ({ page, request }) => {
  await nommer(request, 'moussa', 'A005');
  await page.setViewportSize({ width: 390, height: 844 });
  await connecter(page, 'mariama', '/remplacements');
  const carte = page.getByRole('region', { name: 'Personnes que je remplace' }).locator('[data-remplacement]');
  await expect(carte).toContainText('Moussa Fall');
  await verifierAccessibilite(page);
  await carte.getByRole('button', { name: /^Arrêter/ }).click();
  await carte.getByRole('button', { name: 'Garder' }).click();
  await carte.getByRole('button', { name: /^Arrêter/ }).click();
  await carte.getByRole('button', { name: 'Arrêter', exact: true }).click();
  await expect(message(page, 'Remplacement arrêté.')).toBeVisible();
  await expect(carte).toContainText('Arrêté par Mariama Ba');
  await expect(carte.getByRole('button')).toHaveCount(0);
});
