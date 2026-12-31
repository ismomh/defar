// Ce que chacun lit après son action (docs/client-web.md, « Ce que dit le message ») : qui envoie sa demande apprend qu'elle
// attend un accord ; seule la personne qui décide lit que son accord, ou son refus, est enregistré.
import type { APIRequestContext, Page } from '@playwright/test';
import { changerDePersona, connecter, expect, message, test } from './outils';

const captures = process.env.CAPTURE_MESSAGES;
const capturer = async (page: Page, nom: string) => { if (captures) await page.screenshot({ path: `${captures}/${nom}.png`, animations: 'disabled' }); };
const entetes = { authorization: `Basic ${Buffer.from('awa:essai').toString('base64')}` };

async function brouillon(request: APIRequestContext, jour: string): Promise<string> {
  const salles = await (await request.get('/api/data/reservations/Salle', { headers: entetes })).json();
  const r = await request.post('/api/data/reservations/Reservation', { headers: entetes, data: { objet: `Atelier du ${jour}`, salle: salles.items[0].id, debut: `2027-01-${jour}T09:00`, fin: `2027-01-${jour}T10:00`, participants: 4 } });
  expect(r.ok(), await r.text()).toBeTruthy();
  return (await r.json()).id;
}

test('la demande est envoyée et en attente pour son auteur ; chaque accord est dit à qui le donne', async ({ page, request }) => {
  const fiche = `/e/reservations/reservation-detail/${await brouillon(request, '14')}`;
  await connecter(page, 'awa', fiche);
  await page.getByRole('button', { name: 'Soumettre' }).click();
  await expect(message(page, 'Soumettre')).toHaveText("Soumettre : action enregistrée, demande envoyée et en attente d'approbation");
  await capturer(page, 'auteur');

  await changerDePersona(page, 'Moussa Fall');
  await page.goto(fiche);
  await page.getByRole('button', { name: 'Valider' }).click();
  await expect(message(page, 'Valider')).toHaveText('Valider : votre accord est enregistré');
  await capturer(page, 'premier-accord');

  await changerDePersona(page, 'Fatou Ndiaye');
  await page.goto(fiche);
  await page.getByRole('button', { name: 'Valider' }).click();
  await expect(message(page, 'Valider')).toHaveText('Valider : action enregistrée, votre accord était le dernier attendu');
  await capturer(page, 'dernier-accord');
});
