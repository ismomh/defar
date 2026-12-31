// Qui décide à la place d'une personne absente lit pour qui son accord est enregistré (projet d'épreuve fictif des documents).
import { connecter, expect, message, test } from './outils';

const entetes = (persona: string) => ({ authorization: `Basic ${Buffer.from(`${persona}:essai`).toString('base64')}` });

test('Mariama valide en remplacement de Moussa : le message le dit', async ({ page, request }) => {
  const equipements = await (await request.get('/api/data/materiel/Equipement', { headers: entetes('awa') })).json();
  const demande = await request.post('/api/data/materiel/DemandeSortie?transition=soumettre', {
    headers: entetes('awa'),
    data: { reference: 'DS-2027-0950', equipement: equipements.items.find((e: { code: string }) => e.code === 'VID-01').id, quantite: 1, priorite: 'NORMALE', dateSortie: '2027-01-20', motif: 'Atelier fictif' },
  });
  expect(demande.ok(), await demande.text()).toBeTruthy();
  expect((await request.post('/api/replacements', { headers: entetes('moussa'), data: { replacement: 'A005', from: '2027-01-11', to: '2027-01-15' } })).status()).toBe(201);
  await connecter(page, 'mariama', `/e/materiel/sortie-detail/${(await demande.json()).id}`);
  await page.locator('.df-decision').getByRole('button', { name: 'Valider' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Valider', exact: true }).click();
  await expect(message(page, 'Valider')).toHaveText('Valider : votre accord est enregistré, en remplacement de Moussa Fall');
});
