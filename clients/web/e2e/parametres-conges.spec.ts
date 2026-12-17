// Page « Paramètres » de conges (docs/conception-parametres.md, étape 5) : le seuil de validation par la
// DRH, réglable en service. La DRH le change (refus aux bornes affiché, journal, retour au défaut, conflit
// avec un changement fait entre-temps) ; un agent le lit sans pouvoir le changer ; à 390 px, sans débordement ;
// et le joueur de scénarios fait l'étape setting par cette page.
import type { Locator, Page } from '@playwright/test';
import { Joueur, type Scenario } from './joueur';
import { connecter, expect, menu, message, test } from './outils';
import { resoudre } from './scenarios/declarer';

const SEUIL = 'conges:seuilValidationDrh';
const carte = (page: Page): Locator => page.locator(`[data-parametre="${SEUIL}"]`);
const valeur = (page: Page): Locator => carte(page).locator('.df-parametre-valeur');
const basic = (persona: string) => `Basic ${Buffer.from(`${persona}:essai`).toString('base64')}`;

async function saisir(page: Page, texte: string): Promise<void> {
  const champ = carte(page).getByLabel('Nouvelle valeur');
  await champ.fill(texte);
  await champ.blur();
}

async function ouvrirLesParametres(page: Page, persona: string): Promise<void> {
  await connecter(page, persona);
  await menu(page, 'Paramètres').click();
  await expect(page.getByRole('heading', { name: 'Paramètres', level: 1 })).toBeVisible();
  await expect(carte(page)).toBeVisible();
}

test('la DRH change le seuil : refus aux bornes affiché, valeur enregistrée, journal, retour au défaut', async ({ page, console: messages }) => {
  await ouvrirLesParametres(page, 'khady');
  await expect(page.locator('.df-fil')).toHaveText('Paramètres');
  await expect(carte(page).getByRole('heading', { name: 'Jours ouvrés au-delà desquels la DRH valide' })).toBeVisible();
  await expect(valeur(page)).toHaveText('10 jours ouvrés');
  await expect(carte(page).getByText('Valeur par défaut')).toBeVisible();
  await expect(carte(page).getByText('De 1 à 60 jours ouvrés')).toBeVisible();
  await expect(carte(page).getByRole('button', { name: 'Revenir au défaut' })).toBeDisabled();

  // Hors des bornes : le serveur refuse (422), son message s'affiche sous le champ ; rien ne change.
  await saisir(page, '61');
  await carte(page).getByRole('button', { name: 'Enregistrer' }).click();
  await expect(carte(page).getByRole('alert')).toHaveText('« Jours ouvrés au-delà desquels la DRH valide » doit être au plus 60 jours ouvrés');
  await expect(valeur(page)).toHaveText('10 jours ouvrés');

  await saisir(page, '8');
  await expect(carte(page).getByRole('alert')).toHaveCount(0);
  await carte(page).getByRole('button', { name: 'Enregistrer' }).click();
  await expect(valeur(page)).toHaveText('8 jours ouvrés');
  await expect(carte(page).getByText('Modifiée')).toBeVisible();
  await expect(message(page, 'vaut désormais 8 jours ouvrés')).toBeVisible();

  // Journal, lu à l'ouverture : le changement, avec son auteur.
  await carte(page).getByText('Journal des changements').click();
  const journal = carte(page).locator('.df-parametre-journal tbody tr.ant-table-row');
  await expect(journal).toHaveCount(1);
  await expect(journal.first()).toContainText('10 jours ouvrés → 8 jours ouvrés');
  await expect(journal.first()).toContainText('Khady Sarr');

  // Retour au défaut, après confirmation : le journal le dit.
  await carte(page).getByRole('button', { name: 'Revenir au défaut' }).click();
  const confirmation = page.getByRole('tooltip').filter({ hasText: 'Revenir au défaut ?' });
  await expect(confirmation).toContainText('vaudra 10 jours ouvrés, le défaut livré');
  await confirmation.getByRole('button', { name: 'Revenir au défaut' }).click();
  await expect(valeur(page)).toHaveText('10 jours ouvrés');
  await expect(carte(page).getByText('Valeur par défaut')).toBeVisible();
  await expect(journal).toHaveCount(2);
  await expect(journal.first()).toContainText('Retour au défaut : 8 jours ouvrés → 10 jours ouvrés');

  // Seul le refus provoqué (422) est admis dans la console.
  expect(messages.filter((m) => !m.includes('status of 422'))).toEqual([]);
  messages.length = 0;
});

test('changé entre-temps (409) : la valeur est relue, la saisie gardée, puis enregistrée sur la nouvelle version', async ({ page, request, console: messages }) => {
  await ouvrirLesParametres(page, 'khady');
  await expect(valeur(page)).toHaveText('10 jours ouvrés');
  // Quelqu'un d'autre change le seuil pendant que la page est ouverte.
  const autre = await request.put('/api/settings/conges/seuilValidationDrh', { headers: { authorization: basic('khady') }, data: { value: 12, _version: 0 } });
  expect(autre.status()).toBe(200);

  await saisir(page, '8');
  await carte(page).getByRole('button', { name: 'Enregistrer' }).click();
  await expect(carte(page).getByText('Changé entre-temps')).toBeVisible();
  await expect(valeur(page)).toHaveText('12 jours ouvrés');
  await expect(carte(page).getByLabel('Nouvelle valeur')).toHaveValue('8');
  await carte(page).getByRole('button', { name: 'Enregistrer' }).click();
  await expect(valeur(page)).toHaveText('8 jours ouvrés');
  await expect(carte(page).getByText('Changé entre-temps')).toHaveCount(0);

  const lu = await request.get('/api/settings', { headers: { authorization: basic('khady') } });
  expect(((await lu.json()) as { items: { id: string; value: number; _version: number }[] }).items.find((p) => p.id === SEUIL)).toMatchObject({ value: 8, _version: 2 });
  expect(messages.filter((m) => !m.includes('status of 409'))).toEqual([]);
  messages.length = 0;
});

test('un agent lit le seuil sans pouvoir le changer : ni entrée de menu, ni saisie, ni journal', async ({ page }) => {
  const appels: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/settings')) appels.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  await connecter(page, 'awa');
  await expect(menu(page, 'Paramètres')).toHaveCount(0);
  await page.goto('/parametres');
  await expect(page.getByRole('heading', { name: 'Paramètres', level: 1 })).toBeVisible();
  await expect(page.getByText(/seuls les rôles habilités les changent/)).toBeVisible();
  await expect(valeur(page)).toHaveText('10 jours ouvrés');
  await expect(carte(page).getByLabel('Nouvelle valeur')).toHaveCount(0);
  await expect(carte(page).getByRole('button', { name: 'Enregistrer' })).toHaveCount(0);
  await expect(carte(page).getByText('Journal des changements')).toHaveCount(0);
  expect(appels).toEqual(['GET /api/settings']);
});

test('à 390 px, la page se lit sans débordement', async ({ page }) => {
  await ouvrirLesParametres(page, 'khady');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(valeur(page)).toHaveText('10 jours ouvrés');
  await carte(page).getByText('Journal des changements').click();
  await expect(carte(page).getByText(/Jamais changé/)).toBeVisible();
  const defilement = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(defilement).toBeLessThanOrEqual(0);
  for (const bouton of ['Enregistrer', 'Revenir au défaut']) {
    const boite = await carte(page).getByRole('button', { name: bouton }).boundingBox();
    expect(boite!.x + boite!.width).toBeLessThanOrEqual(390);
  }
});

test('le joueur de scénarios fait l\'étape setting par la page : refus range affiché, version imposée par l\'API', async ({ page, request, console: messages }) => {
  const { modele, essai } = resoudre('conges');
  const toleres: number[] = [];
  const joueur = new Joueur(page, request, modele, essai, (status) => { toleres.push(status); });
  const scenario: Scenario = {
    id: 'essai-du-joueur', label: 'Étape setting à l\'écran',
    steps: [
      { as: 'khady', setting: SEUIL, value: 61, expect: { refused: 'range' } },
      { as: 'khady', setting: SEUIL, value: 8, version: 3, expect: { refused: 'conflict' } },
      { as: 'khady', setting: SEUIL, value: 9 },
      { as: 'awa', setting: SEUIL, value: 8, expect: { refused: 'forbidden' } },
    ],
  };
  await joueur.preparer(scenario);
  for (const [i, etape] of scenario.steps.entries()) await joueur.jouer(etape, i + 1);
  expect(joueur.constats.filter((c) => c.quoi === 'action').map((c) => [c.etape, c.mode])).toEqual([[1, 'ecran'], [2, 'api'], [3, 'ecran'], [4, 'indirect']]);
  expect(joueur.constats[0]!.detail).toContain('doit être au plus 60 jours ouvrés');
  expect(toleres).toEqual([422]);
  expect(messages.filter((m) => !m.includes('status of 422'))).toEqual([]);
  messages.length = 0;
});
