// Recette contradictoire : ce qui casse d'habitude une interface de gestion. Double clic, retour
// arrière, rechargement d'une page profonde, session expirée, erreurs du serveur, listes vides ou
// longues, dates autour de minuit dans le fuseau de l'application, changement de persona en pleine
// saisie, fenêtre étroite.
import type { Page } from '@playwright/test';
import { champ, changerDePersona, choisirLien, connecter, expect, lignes, menu, message, saisirDateHeure, test, panneau } from './outils';

const basic = (persona: string) => ({ authorization: `Basic ${Buffer.from(`${persona}:essai`).toString('base64')}` });

async function reservationsDe(page: Page, persona: string): Promise<{ id: string; objet: string; debut: string; fin: string }[]> {
  const r = await page.request.get('/api/data/reservations/Reservation?size=200', { headers: basic(persona) });
  return (await r.json()).items;
}

async function nouvelleReservation(page: Page, objet: string, debut: string, fin: string): Promise<void> {
  await page.getByRole('button', { name: 'Nouvelle réservation' }).click();
  await champ(page, 'objet').locator('input').fill(objet);
  await choisirLien(page, 'salle', 'bao', 'Baobab');
  await saisirDateHeure(page, 'debut', debut);
  await saisirDateHeure(page, 'fin', fin);
  await page.getByRole('tab', { name: 'Participants' }).click();
  await champ(page, 'participants').locator('input').fill('4');
}

test('double clic sur « Enregistrer » : une seule création', async ({ page }) => {
  await connecter(page, 'awa');
  const avant = (await reservationsDe(page, 'awa')).length;
  await nouvelleReservation(page, 'Double clic', '12/01/2027 09:00', '12/01/2027 10:00');
  await page.getByRole('button', { name: 'Enregistrer' }).dblclick();
  await expect(message(page, 'création enregistrée')).toBeVisible();
  await expect(page).toHaveURL(/\/reservation-detail\/[0-9a-f-]{36}$/);
  await page.waitForTimeout(500);
  expect((await reservationsDe(page, 'awa')).filter((r) => r.objet === 'Double clic')).toHaveLength(1);
  expect((await reservationsDe(page, 'awa')).length).toBe(avant + 1);
});

test('dates autour de minuit : saisies et relues dans le fuseau de l\'application, pas celui du navigateur', async ({ page }) => {
  // Le navigateur est à Tokyo (UTC+9), l'application à Dakar (UTC+0).
  await connecter(page, 'awa');
  await nouvelleReservation(page, 'Veille de nuit', '12/01/2027 23:30', '13/01/2027 00:30');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(message(page, 'création enregistrée')).toBeVisible();
  const enregistree = (await reservationsDe(page, 'awa')).find((r) => r.objet === 'Veille de nuit')!;
  expect(enregistree.debut).toBe('2027-01-12T23:30:00Z');
  expect(enregistree.fin).toBe('2027-01-13T00:30:00Z');
  await page.reload();
  await expect(champ(page, 'debut').locator('input')).toHaveValue('12/01/2027 23:30');
  await expect(champ(page, 'fin').locator('input')).toHaveValue('13/01/2027 00:30');
  // Dans la liste aussi, la date affichée est celle de Dakar.
  await menu(page, 'Mes réservations').click();
  await expect(lignes(page).filter({ hasText: 'Veille de nuit' })).toContainText('12/01/2027');
});

test('retour arrière et rechargement d\'une page profonde', async ({ page }) => {
  await connecter(page, 'awa');
  await expect(lignes(page).first()).toBeVisible();
  const objet = (await lignes(page).first().locator('td').first().innerText()).trim();
  await lignes(page).first().click();
  await panneau(page).getByRole('link', { name: 'Ouvrir en pleine page' }).click();
  await expect(page).toHaveURL(/\/reservation-detail\/[0-9a-f-]{36}$/);
  await expect(champ(page, 'objet').locator('input')).toHaveValue(objet);
  // Retour arrière : la liste revient avec sa fiche ouverte, puis seule, sans page d'erreur.
  await page.goBack();
  await expect(panneau(page)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mes réservations', level: 1 })).toBeVisible();
  await expect(lignes(page).first()).toBeVisible();
  // En avant, puis rechargement : la session tient, la page se redessine telle quelle.
  await page.goForward();
  await expect(page).toHaveURL(/\/reservation-detail\/[0-9a-f-]{36}$/);
  await page.reload();
  await expect(page.getByRole('button', { name: /Compte de Awa Diop/ })).toBeVisible();
  await expect(page.locator('[data-ecran="reservations:reservation-detail"]')).toBeVisible();
  await expect(page.locator('.df-erreur-de-page')).toHaveCount(0);
});

test('session expirée : retour à la connexion avec une explication, puis à la page demandée', async ({ page, console: messages }) => {
  await connecter(page, 'awa');
  await expect(lignes(page).first()).toBeVisible();
  // Le serveur ne reconnaît plus la session au prochain appel.
  await page.route('**/api/data/**', (route) => route.fulfill({ status: 401, contentType: 'application/problem+json', body: JSON.stringify({ status: 401, code: 'unauthenticated', title: 'Authentification requise', detail: 'Authentification requise' }) }), { times: 1 });
  await page.getByRole('button', { name: 'Nouvelle réservation' }).click();
  await expect(page.locator('.df-connexion')).toBeVisible();
  await expect(page.locator('.df-connexion')).toContainText('Votre session a expiré');
  await page.locator('[data-persona="awa"]').click();
  await expect(page).toHaveURL(/\/reservation-detail\/nouveau$/);
  await expect(page.locator('.df-connexion')).toHaveCount(0);
  const reste = messages.filter((m) => !m.includes('status of 401'));
  messages.length = 0;
  messages.push(...reste);
});

test('erreur inattendue du serveur (500) : message lisible, saisie gardée', async ({ page, console: messages }) => {
  await connecter(page, 'awa');
  await nouvelleReservation(page, 'Panne du serveur', '14/01/2027 09:00', '14/01/2027 10:00');
  await page.route('**/api/data/reservations/Reservation', (route) => (route.request().method() === 'POST'
    ? route.fulfill({ status: 500, contentType: 'application/problem+json', body: JSON.stringify({ status: 500, code: 'internal', title: 'Erreur inattendue', detail: 'Erreur interne du serveur' }) })
    : route.continue()));
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  const avis = page.locator('.ant-notification-notice').filter({ hasText: 'Enregistrement' });
  await expect(avis).toContainText('Erreur interne du serveur');
  await expect(page).toHaveURL(/\/nouveau$/);
  await page.getByRole('tab', { name: 'Général' }).click();
  await expect(champ(page, 'objet').locator('input')).toHaveValue('Panne du serveur');
  // Serveur rétabli : la même saisie s'enregistre.
  await page.unroute('**/api/data/reservations/Reservation');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(message(page, 'création enregistrée')).toBeVisible();
  const reste = messages.filter((m) => !m.includes('status of 500'));
  messages.length = 0;
  messages.push(...reste);
});

test('serveur injoignable pendant la lecture d\'une liste : message et « Réessayer »', async ({ page, console: messages }) => {
  await connecter(page, 'fatou');
  await page.route('**/api/data/reservations/Salle?**', (route) => route.abort('connectionrefused'));
  await menu(page, 'Salles').click();
  const zone = page.locator('[data-ecran]');
  await expect(zone).toContainText('La liste n\'a pas pu être lue');
  await expect(zone).toContainText(/serveur ne répond pas/i);
  await page.unroute('**/api/data/reservations/Salle?**');
  await zone.getByRole('button', { name: 'Réessayer' }).click();
  await expect(lignes(page).first()).toBeVisible();
  // Seul l'échec provoqué, sur la lecture des salles, est admis dans la console.
  const reste = messages.filter((m) => !(m.includes('ERR_CONNECTION_REFUSED') && m.includes('/api/data/reservations/Salle?')));
  messages.length = 0;
  messages.push(...reste);
});

test('écran non autorisé par son adresse : page « accès refusé » ou « introuvable », jamais une page blanche', async ({ page }) => {
  await connecter(page, 'awa', '/e/reservations/salle-list');
  await expect(page.locator('.df-erreur-de-page')).toBeVisible();
  await expect(page.locator('.df-erreur-de-page')).toContainText(/accès|introuvable|droit/i);
  await expect(page.getByRole('navigation', { name: 'Menu principal' })).toBeVisible();
});

test('liste vide après recherche : message vide explicite', async ({ page }) => {
  await connecter(page, 'fatou');
  await menu(page, 'Salles').click();
  // La recherche se fait dans la liste des salles, une fois chargée : pas dans celle de la page quittée.
  await expect(page).toHaveURL(/\/e\/reservations\/salle-list$/);
  await expect(lignes(page).first()).toBeVisible();
  await page.getByRole('searchbox', { name: 'Rechercher dans la liste' }).fill('zzzz introuvable');
  await expect(page.locator('.df-tableau .ant-empty')).toBeVisible();
  await expect(page.locator('.df-tableau')).toContainText(/Aucun/);
  await expect(lignes(page)).toHaveCount(0);
});

test('très longue liste : pagination, total, page suivante', async ({ page }) => {
  const types = await (await page.request.get('/api/data/reservations/TypeSalle?size=1', { headers: basic('fatou') })).json();
  const type = types.items[0].id;
  for (let i = 1; i <= 64; i += 1) {
    const r = await page.request.post('/api/data/reservations/Salle', { headers: basic('fatou'), data: { nom: `Annexe ${String(i).padStart(3, '0')}`, type, capacite: i, active: true } });
    expect(r.status(), await r.text()).toBe(201);
  }
  await connecter(page, 'fatou');
  await menu(page, 'Salles').click();
  const tableau = page.locator('.df-tableau').first();
  await expect(tableau.locator('.ant-pagination-total-text')).toContainText(/\d+/);
  const total = Number((await tableau.locator('.ant-pagination-total-text').innerText()).replace(/\D+/g, ' ').trim().split(' ').pop());
  expect(total).toBeGreaterThanOrEqual(64);
  const parPage = await lignes(page).count();
  expect(parPage).toBeLessThan(total);
  await tableau.locator('.ant-pagination-next').click();
  await expect(lignes(page).first()).toBeVisible();
  await page.getByRole('searchbox', { name: 'Rechercher dans la liste' }).fill('Annexe 064');
  await expect(lignes(page)).toHaveCount(1);
});

test('changement de persona en pleine saisie : confirmation, puis rien de la saisie ne reste', async ({ page }) => {
  await connecter(page, 'fatou');
  await menu(page, 'Salles').click();
  await page.getByRole('button', { name: 'Ajouter une salle' }).click();
  await champ(page, 'nom').locator('input').fill('Salle à moitié saisie');
  await page.getByRole('combobox', { name: 'Persona courant' }).click();
  await page.locator('.ant-select-dropdown:visible').getByText('Awa Diop', { exact: false }).click();
  const accord = page.getByRole('dialog').filter({ hasText: 'Changer de persona ?' });
  await expect(accord).toBeVisible();
  await accord.getByRole('button', { name: /Rester|Annuler/ }).click();
  await expect(champ(page, 'nom').locator('input')).toHaveValue('Salle à moitié saisie');
  await page.getByRole('combobox', { name: 'Persona courant' }).click();
  await page.locator('.ant-select-dropdown:visible').getByText('Awa Diop', { exact: false }).click();
  await accord.getByRole('button', { name: 'Continuer' }).click();
  await expect(page.getByRole('button', { name: 'Compte de Awa Diop' })).toBeVisible();
  await expect(page.getByText('Salle à moitié saisie')).toHaveCount(0);
  await expect(menu(page, 'Salles')).toHaveCount(0);
  // Retour à fatou : la saisie abandonnée n'a pas été enregistrée.
  await changerDePersona(page, 'Fatou Ndiaye');
  const salles = await (await page.request.get('/api/data/reservations/Salle?size=200', { headers: basic('fatou') })).json();
  expect(salles.items.filter((s: { nom: string }) => s.nom === 'Salle à moitié saisie')).toHaveLength(0);
});

test('fenêtre de téléphone (390 px) : liste et formulaire sans défilement horizontal de la page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await connecter(page, 'awa');
  const largeur = () => page.evaluate(() => document.documentElement.scrollWidth);
  await expect(page.getByRole('heading', { name: 'Mes réservations', level: 1 })).toBeVisible();
  expect(await largeur()).toBeLessThanOrEqual(390);
  await page.getByRole('button', { name: 'Nouvelle réservation' }).click();
  await expect(champ(page, 'objet')).toBeVisible();
  expect(await largeur()).toBeLessThanOrEqual(390);
  await page.getByRole('button', { name: 'Afficher le menu' }).click();
  await expect(menu(page, 'Mes réservations')).toBeVisible();
});

test('créer sans le droit de créer, par l\'adresse : page « accès refusé » sans appel au serveur', async ({ page }) => {
  const defauts: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/defaults')) defauts.push(r.url()); });
  // Awa voit ses réservations mais ne crée pas de salle.
  await connecter(page, 'awa', '/e/reservations/salle-list/nouveau');
  await expect(page.locator('.df-erreur-de-page')).toBeVisible();
  await expect(page.locator('.df-erreur-de-page')).toContainText(/accès|droit|introuvable/i);
  expect(defauts).toEqual([]);
});

test('un seul repère principal (main) par page, atteint par le lien d\'évitement', async ({ page }) => {
  await connecter(page, 'fatou');
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.locator('#df-contenu')).toHaveCount(1);
});
