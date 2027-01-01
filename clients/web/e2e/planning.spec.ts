// Calendrier (modèle d'écran calendar, docs/conception-calendrier-assistant.md) : le planning des salles
// de gestion-salles, lu par la liste filtrée sur la semaine affichée. Lignes, éléments, navigation au
// clavier, vue Liste, droits ; à 390 px, la vue Liste sans débordement. Et la transition dès la création
// d'un formulaire (« Soumettre » sur une réservation neuve).
import type { Locator, Page } from '@playwright/test';
import { champ, choisirLien, connecter, expect, menu, message, saisirDateHeure, test } from './outils';

const calendrier = (page: Page): Locator => page.locator('.df-calendrier');
const lignesDuPlanning = (page: Page): Locator => calendrier(page).locator('tbody th[scope="row"]');
const elements = (page: Page): Locator => calendrier(page).locator('.df-cal-element');

async function ouvrirLePlanning(page: Page, persona: string): Promise<void> {
  await connecter(page, persona);
  await menu(page, 'Planning des salles').click();
  await expect(page.getByRole('heading', { name: 'Planning des salles', level: 1 })).toBeVisible();
  await expect(calendrier(page)).toHaveAttribute('data-total', /\d+/);
}

test('le planning montre la semaine de l\'horloge, salle par salle, et s\'ouvre sur la fiche au clavier', async ({ page }) => {
  await ouvrirLePlanning(page, 'fatou');
  // Vue déclarée : la semaine qui contient l'horloge de l'essai (lundi 4 janvier 2027).
  await expect(calendrier(page).getByRole('heading', { level: 2 })).toHaveText('Semaine du 4 au 10 janvier 2027');
  await expect(calendrier(page)).toHaveAttribute('data-periode', '2027-01-04/2027-01-10');
  await expect(lignesDuPlanning(page)).toHaveText(['Baobab', 'Teranga']);
  await expect(elements(page)).toHaveCount(2);
  // Nom complet de chaque élément : texte, ligne, jour et heures, statut.
  await expect(elements(page).first()).toHaveAccessibleName('Point projet SI, Baobab, mardi 5 janvier 2027, 10:00 à 11:00, Soumise');
  await expect(calendrier(page).getByRole('link', { name: /^Comité de direction, Teranga, mercredi 6 janvier 2027, 09:00 à 12:00, Validée$/ })).toBeVisible();
  await expect(calendrier(page).locator('th[aria-current="date"]')).toContainText('lun.');
  await expect(calendrier(page).locator('.df-cal-legende li')).toHaveText(['Soumise', 'Validée']);

  // Semaine suivante : aucune réservation, le message du modèle ; l'adresse garde la période.
  await calendrier(page).getByRole('button', { name: 'Semaine suivante' }).click();
  await expect(calendrier(page).getByRole('heading', { level: 2 })).toHaveText('Semaine du 11 au 17 janvier 2027');
  await expect(calendrier(page).getByText('Aucune réservation sur la période')).toBeVisible();
  await expect(page).toHaveURL(/vue=semaine&date=2027-01-11/);
  await calendrier(page).getByRole('button', { name: 'Aujourd\'hui' }).click();
  await expect(elements(page)).toHaveCount(2);

  // Vue Liste : les jours non vides, la salle en préfixe.
  await calendrier(page).getByText('Liste', { exact: true }).click();
  await expect(calendrier(page).locator('.df-cal-liste h3')).toHaveText(['mardi 5 janvier', 'mercredi 6 janvier']);
  await expect(calendrier(page).locator('.df-cal-liste .df-cal-element').first()).toContainText('10:00 Baobab · Point projet SI');

  // Au clavier : l'élément est un lien, Entrée ouvre la fiche de la réservation.
  await calendrier(page).getByText('Semaine', { exact: true }).click();
  // Le clic rend la main avant le changement de vue : sans cette attente, le lien visé peut être celui
  // de la vue Liste, retiré du document avant la touche Entrée.
  await expect(calendrier(page)).toHaveClass(/df-cal-vue-week/);
  const comite = calendrier(page).getByRole('link', { name: /^Comité de direction/ });
  await comite.focus();
  await expect(comite).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/e\/reservations\/reservation-detail\/[0-9a-f-]{36}$/);
  await expect(champ(page, 'objet')).toContainText('Comité de direction');
});

test('le mois et les filtres proposés : la liste est relue avec le filtre choisi', async ({ page }) => {
  await ouvrirLePlanning(page, 'ibrahima');
  await calendrier(page).getByText('Mois', { exact: true }).click();
  await expect(calendrier(page).getByRole('heading', { level: 2 })).toHaveText('Janvier 2027');
  await expect(calendrier(page).locator('thead th:not(.df-cal-coin)')).toHaveCount(31);
  await expect(lignesDuPlanning(page)).toHaveText(['Baobab', 'Teranga']);
  const reponse = page.waitForResponse((r) => r.url().includes('/api/data/reservations/Reservation') && decodeURIComponent(r.url()).includes('"VALIDEE"'));
  await calendrier(page).getByRole('combobox', { name: 'Filtrer par statut' }).click();
  await page.locator('.ant-select-dropdown:visible').getByText('Validée', { exact: true }).click();
  await reponse;
  await expect(lignesDuPlanning(page)).toHaveText(['Teranga']);
  await expect(elements(page)).toHaveCount(1);
});

test('un agent n\'a pas le planning : ni au menu, ni par son adresse', async ({ page }) => {
  await connecter(page, 'awa');
  await expect(menu(page, 'Planning des salles')).toHaveCount(0);
  await page.goto('/e/reservations/planning-salles');
  await expect(page.locator('.df-erreur-de-page')).toBeVisible();
});

test('à 390 px, le planning passe en vue Liste et la page ne déborde pas', async ({ page }) => {
  await ouvrirLePlanning(page, 'fatou');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(calendrier(page).locator('.df-cal-liste')).toBeVisible();
  await expect(calendrier(page).locator('.df-cal-liste .df-cal-element')).toHaveCount(2);
  // La période reste la semaine ; le choix de la vue est replié.
  await expect(calendrier(page).getByRole('heading', { level: 2 })).toHaveText('Semaine du 4 au 10 janvier 2027');
  await expect(calendrier(page).locator('.df-cal-vues')).toHaveCount(0);
  const defilement = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(defilement).toBeLessThanOrEqual(0);
  const droite = await calendrier(page).evaluate((e) => e.getBoundingClientRect().right);
  expect(droite).toBeLessThanOrEqual(390);
});

test('une réservation neuve se soumet dès sa création, en un seul geste', async ({ page }) => {
  await connecter(page, 'awa');
  await page.getByRole('button', { name: 'Nouvelle réservation' }).click();
  await expect(page).toHaveURL(/\/reservation-detail\/nouveau$/);
  // GET …/defaults sert _allowed : la transition qui part de l'état initial s'affiche dès la création.
  const soumettre = page.locator('[data-transition="soumettre"]');
  await expect(soumettre).toBeVisible();
  await champ(page, 'objet').locator('input').fill('Revue de sprint');
  await choisirLien(page, 'salle', 'Baob', 'Baobab');
  await saisirDateHeure(page, 'debut', '12/01/2027 14:00');
  await saisirDateHeure(page, 'fin', '12/01/2027 15:00');
  await page.getByRole('tab', { name: 'Participants' }).click();
  await champ(page, 'participants').locator('input').fill('6');
  const creation = page.waitForResponse((r) => r.request().method() === 'POST' && /\/api\/data\/reservations\/Reservation\?transition=soumettre$/.test(r.url()));
  await soumettre.click();
  expect((await creation).status()).toBe(201);
  await expect(message(page, /c'est fait\. Décision attendue de/)).toBeVisible();
  await expect(page).toHaveURL(/\/reservation-detail\/[0-9a-f-]{36}$/);
  await expect(page.locator('.df-champ-titre .df-etat')).toHaveText('Soumise');
});
