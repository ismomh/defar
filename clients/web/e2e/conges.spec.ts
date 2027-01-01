// Tableau de bord agrégé de conges (docs/conception-agregats.md, 4.4) : indicateurs, tableaux et
// graphiques calculés par GET …/aggregate, pour la DRH (tous les services) et pour un chef de service
// (le sien), en grand écran et à 390 px ; filtre choisi au-dessus d'un tableau agrégé.
import type { Locator, Page } from '@playwright/test';
import { champ, changerDePersona, connecter, expect, exporter, menu, message, test } from './outils';

const composant = (page: Page, id: string): Locator => page.locator(`[data-id="${id}"]`);
const cellules = async (bloc: Locator): Promise<string[][]> => bloc.locator('tbody tr.ant-table-row').evaluateAll((rangees) =>
  rangees.map((r) => [...r.querySelectorAll('td')].map((td) => (td.textContent ?? '').replace(/[\s  ]+/g, ' ').trim())));
const indicateur = async (page: Page, id: string): Promise<string> => ((await composant(page, id).locator('.ant-statistic-content').innerText()) ?? '').replace(/[\s  ]+/g, ' ').trim();

/** La dernière colonne d'un tableau agrégé tient dans sa carte : pas de mesure cachée derrière un défilement. */
async function laDerniereColonneEstVisible(bloc: Locator): Promise<void> {
  const [carte, colonne] = await Promise.all([bloc.boundingBox(), bloc.locator('thead th').last().boundingBox()]);
  expect(colonne!.x + colonne!.width).toBeLessThanOrEqual(carte!.x + carte!.width + 1);
}

async function ouvrirLeTableauDeBord(page: Page, persona: string): Promise<void> {
  await connecter(page, persona);
  await menu(page, 'Absences du mois').click();
  await expect(page.getByRole('heading', { name: 'Absences du mois', level: 1 })).toBeVisible();
  await expect(composant(page, 'absences-par-service').locator('tbody tr.ant-table-row').first()).toBeVisible();
}

test('la DRH voit les absences du mois de tous les services', async ({ page }) => {
  await ouvrirLeTableauDeBord(page, 'khady');
  await expect.poll(() => indicateur(page, 'agents-absents')).toBe('3');
  await expect.poll(() => indicateur(page, 'jours-du-mois')).toBe('11');
  expect(await cellules(composant(page, 'absences-par-service'))).toEqual([
    ['Service des études', '1', '1', '2'],
    ['Service logistique', '2', '2', '9'],
  ]);
  await expect(composant(page, 'absences-par-service').locator('thead th')).toHaveText(['Service', 'Demandes', 'Agents absents', 'Jours ouvrés']);
  await laDerniereColonneEstVisible(composant(page, 'absences-par-service'));

  // Graphiques : une barre par groupe, l'infobulle porte le libellé et la valeur.
  const jours = composant(page, 'jours-par-service');
  await expect(jours.locator('.df-graphique-marque')).toHaveCount(2);
  await expect(jours.locator('.df-graphique-marque title')).toHaveText(['Service des études : 2', 'Service logistique : 9']);
  await expect(jours.getByRole('img', { name: /^Jours ouvrés d'absence par service — Service des études : 2 ; Service logistique : 9$/ })).toBeVisible();
  const etats = composant(page, 'demandes-par-etat');
  await expect(etats.locator('.df-graphique-marque title')).toHaveText(['Brouillon : 1', 'Soumise : 1', 'Validée : 4', 'Refusée : 1']);
  await expect(etats.locator('.df-graphique-valeur')).toHaveText(['1', '1', '4', '1']);

  // Deux regroupements : l'année est fusionnée sur ses rangées, les types suivent l'ordre de l'énumération.
  const parType = composant(page, 'jours-par-type');
  expect(await cellules(parType)).toEqual([
    ['2027', 'Congé annuel', '5'],
    ['Maladie', '3'],
    ['Congé exceptionnel', '2'],
    ['2026', 'Congé annuel', '6'],
  ]);
  await expect(parType.locator('td[rowspan="3"]')).toHaveText('2027');

  // Filtre proposé au-dessus du tableau agrégé : le calcul est refait par le serveur.
  const filtre = composant(page, 'absences-par-service').getByRole('combobox', { name: 'Filtrer par type de congé' });
  const reponse = page.waitForResponse((r) => r.url().includes('/aggregate') && decodeURIComponent(r.url()).includes('"ANNUEL"'));
  await filtre.click();
  await page.locator('.ant-select-dropdown:visible').getByText('Congé annuel', { exact: true }).click();
  await reponse;
  await expect.poll(() => cellules(composant(page, 'absences-par-service'))).toEqual([['Service logistique', '1', '1', '6']]);
});

test('un chef de service ne voit que les absences de son service', async ({ page }) => {
  await ouvrirLeTableauDeBord(page, 'moussa');
  await expect.poll(() => indicateur(page, 'agents-absents')).toBe('1');
  expect(await cellules(composant(page, 'absences-par-service'))).toEqual([['Service des études', '1', '1', '2']]);
  await expect(composant(page, 'demandes-par-etat').locator('.df-graphique-marque title')).toHaveText(['Soumise : 1', 'Validée : 2', 'Refusée : 1']);
  expect(await cellules(composant(page, 'jours-par-type'))).toEqual([['2027', 'Congé annuel', '5'], ['Congé exceptionnel', '2']]);
});

test('à 390 px, le tableau de bord se lit sans débordement ni libellé tronqué', async ({ page }) => {
  // Le menu se replie à cette largeur : on ouvre le tableau de bord puis on rétrécit la fenêtre (le dessin suit sa largeur).
  await ouvrirLeTableauDeBord(page, 'khady');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(composant(page, 'absences-par-service').locator('tbody tr.ant-table-row').first()).toBeVisible();
  const jours = composant(page, 'jours-par-service');
  await expect(jours.locator('.df-graphique-marque')).toHaveCount(2);
  // Les libellés tiennent en entier (sinon les barres passeraient à l'horizontale), sans être tronqués.
  await expect(jours.locator('.df-graphique-categorie')).toHaveText(['Service des études', 'Service logistique']);
  // Aucun graphique ne dépasse la largeur de la page.
  const largeurs = await page.locator('.df-graphique').evaluateAll((figures) => figures.map((f) => f.getBoundingClientRect().right));
  for (const droite of largeurs) expect(droite).toBeLessThanOrEqual(390);
  await laDerniereColonneEstVisible(composant(page, 'absences-par-service'));
  const defilement = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(defilement).toBeLessThanOrEqual(0);
});

// Calendrier des absences (modèle d'écran calendar) : planning du mois, une ligne par agent, lu par la liste
// filtrée sur la fenêtre ; chacun ne voit que ce que ses droits lui ouvrent.
const calendrier = (page: Page): Locator => page.locator('.df-calendrier');

test('le calendrier des absences : la DRH voit toute la direction, un chef de service le sien', async ({ page }) => {
  await connecter(page, 'khady');
  await menu(page, 'Calendrier des absences').click();
  await expect(page.getByRole('heading', { name: 'Calendrier des absences', level: 1 })).toBeVisible();
  await expect(calendrier(page).getByRole('heading', { level: 2 })).toHaveText('Janvier 2027');
  await expect(calendrier(page)).toHaveAttribute('data-total', '4');
  await expect(calendrier(page).locator('tbody th[scope="row"]')).toHaveText(['Awa Diop', 'Fatou Ndiaye', 'Mariama Ba', 'Moussa Fall']);
  // Une absence qui déborde sur février se prolonge : la barre est marquée « continue ».
  await expect(calendrier(page).locator('.df-cal-element')).toHaveCount(4);
  await expect(calendrier(page).locator('.df-cal-element').first()).toHaveAttribute('aria-label', /^.+, (Awa Diop|Fatou Ndiaye|Mariama Ba|Moussa Fall), /);

  // Février : le congé de Moussa continue, un autre commence.
  await calendrier(page).getByRole('button', { name: 'Mois suivant' }).click();
  await expect(calendrier(page).getByRole('heading', { level: 2 })).toHaveText('Février 2027');
  await expect(calendrier(page)).toHaveAttribute('data-total', '2');

  await changerDePersona(page, 'Moussa Fall');
  await menu(page, 'Calendrier des absences').click();
  await expect(calendrier(page)).toHaveAttribute('data-total', '2');
  await expect(calendrier(page).locator('tbody th[scope="row"]')).toHaveCount(2);
});

test('à 390 px, le calendrier des absences se lit en liste, sans débordement', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await connecter(page, 'khady');
  await page.goto('/e/conges/calendrier-absences');
  await expect(calendrier(page).locator('.df-cal-liste')).toBeVisible();
  await expect(calendrier(page).getByRole('heading', { level: 2 })).toHaveText('Janvier 2027');
  const defilement = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(defilement).toBeLessThanOrEqual(0);
});

test('la synthèse par service s\'exporte avec le filtre choisi au-dessus d\'elle', async ({ page }) => {
  await ouvrirLeTableauDeBord(page, 'khady');
  const bloc = composant(page, 'absences-par-service');
  await bloc.getByRole('combobox', { name: 'Filtrer par type de congé' }).click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').first().click();
  const { octets, requete } = await exporter(page, 'Exporter la synthèse', 'CSV (.csv)');
  expect(requete.get('table')).toBe('absences-par-service');
  expect(requete.get('filter')).toContain('"type"');
  expect(requete.get('filter')).not.toContain('rule');
  const [titres, ...rangees] = octets.toString('utf8').replace(/^\ufeff/, '').trim().split('\r\n').map((l) => l.split(';'));
  expect(titres).toEqual(['Service', 'Demandes', 'Agents absents', 'Jours ouvrés']);
  await expect.poll(() => cellules(bloc)).toEqual(rangees);
});

test('le titre de « Mes demandes de congé » compte les demandes, pas les soldes montrés dessous', async ({ page }) => {
  await connecter(page, 'awa');
  await page.goto('/e/conges/demande-list');
  const demandes = page.locator('.ant-table-wrapper').first().locator('tbody tr.ant-table-row');
  await expect(page.getByText('Mon solde de congé annuel')).toBeVisible();
  await expect(page.locator('.ant-table-wrapper').nth(1).locator('tbody tr.ant-table-row').first()).toBeVisible();
  await expect(demandes.nth(1)).toBeVisible();
  const n = await demandes.count();
  await expect(page.locator('.df-compte')).toHaveText(`${n} demandes de congé`);
});

test('le nombre de jours se lit pendant la saisie, et le circuit dit qui décidera vraiment', async ({ page }) => {
  await connecter(page, 'awa', '/e/conges/demande-detail/nouveau');
  await expect(champ(page, 'joursOuvres')).toContainText('—');
  for (const [bind, jour] of [['dateDebut', '01/03/2027'], ['dateFin', '02/03/2027']] as const) {
    await champ(page, bind).locator('input').fill(jour);
    await champ(page, bind).locator('input').press('Enter');
  }
  await expect(champ(page, 'joursOuvres')).toContainText('2');
  await page.getByRole('button', { name: 'Soumettre' }).click();
  // Déposer n'est pas donner son accord : la personne apprend qui doit décider.
  await expect(message(page, 'Décision attendue de')).toBeVisible();
  const etapes = page.locator('.df-approbation .ant-steps-item');
  await expect(etapes.nth(1)).toContainText('Pas nécessaire ici');
  // Dans une fiche étroite, les étapes se lisent l'une sous l'autre, sans mot coupé.
  await page.setViewportSize({ width: 420, height: 900 });
  await expect(page.locator('.df-approbation .ant-steps-vertical')).toBeVisible();
});
