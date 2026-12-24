// Journal des modifications (maquette UX-J ; projet d'épreuve fictif examples/epreuve-cloisonnement) : Yann, gestionnaire
// des moyens du site Nord, lit les modifications de ses équipements ; Nora, qui voit toutes les structures, lit aussi les
// suppressions et les exports ; les autres ne voient ni l'onglet ni le menu.
import { changerDePersona, champ, connecter, expect, lignes, menu, test, verifierAccessibilite } from './outils';

const enTete = (persona: string) => ({ Authorization: `Basic ${Buffer.from(`${persona}:essai`).toString('base64')}` });

const saisir = async (page: import('@playwright/test').Page, libelle: string) => {
  await champ(page, 'libelle').locator('input').fill(libelle);
  await page.getByRole('button', { name: 'Enregistrer' }).click();
};

test('Yann corrige un libellé et lit la trace de sa correction', async ({ page }) => {
  await connecter(page, 'yann', '/e/acces/equipement-list');
  await expect(page.getByRole('button', { name: 'Autres actions sur la liste' })).toHaveCount(0);
  const ligne = page.locator('[data-ligne]').filter({ hasText: 'Perceuse' });
  await page.goto((await ligne.getAttribute('href'))!);
  const suivi = page.getByRole('region', { name: 'Historique et modifications' });
  await expect(suivi.getByRole('tab', { name: 'Historique' })).toHaveAttribute('aria-selected', 'true');
  await suivi.getByRole('tab', { name: 'Modifications' }).click();
  await expect(suivi).toContainText('Aucune modification consignée');
  await saisir(page, 'Perceuse à colonne');
  const entrees = suivi.locator('.df-modification');
  await expect(entrees).toHaveCount(1);
  await expect(entrees.first()).toContainText('Yann Carre a modifié 1 valeur');
  await expect(entrees.first()).toContainText('en qualité de Gestionnaire des moyens du site');
  await expect(entrees.first().locator('dd')).toHaveText('Avant : Perceuse → Après : Perceuse à colonne');
  await saisir(page, 'Perceuse');
  await expect(entrees).toHaveCount(2);
  await expect(entrees.first().locator('dd')).toHaveText('Avant : Perceuse à colonne → Après : Perceuse');
  await expect(suivi.getByText('2 entrées')).toBeVisible();
  const choisir = async (nom: string, valeur: string) => {
    await suivi.getByRole('combobox', { name: nom }).click();
    await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: valeur }).click();
  };
  await choisir('Ordre', "Plus anciennes d'abord");
  await expect(entrees.first().locator('dd')).toHaveText('Avant : Perceuse → Après : Perceuse à colonne');
  await choisir('Montrer', 'Les suppressions');
  await expect(suivi).toContainText('Aucune modification de cette sorte.');
  await choisir('Montrer', 'Tout');
  await expect(entrees).toHaveCount(2);
  await verifierAccessibilite(page);
});

test('sans le droit, la fiche garde le seul historique', async ({ page }) => {
  await connecter(page, 'ines', '/e/acces/equipement-list');
  await page.goto((await page.locator('[data-ligne]').first().getAttribute('href'))!);
  await expect(page.locator('.df-historique')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Modifications' })).toHaveCount(0);
});

test('Nora lit les suppressions et les exports depuis le menu de la liste', async ({ page, request }) => {
  // Un équipement que rien ne cite : les autres ne se suppriment pas.
  const cree = await request.post('/api/data/acces/Equipement', { headers: enTete('yann'), data: { libelle: 'Rouleau adhésif' } });
  expect(cree.status()).toBe(201);
  await connecter(page, 'yann', '/e/acces/equipement-list');
  await page.goto((await page.locator('[data-ligne]').filter({ hasText: 'Rouleau adhésif' }).getAttribute('href'))!);
  await page.getByRole('button', { name: 'Supprimer' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect(page.locator('[data-ligne]').filter({ hasText: 'Rouleau adhésif' })).toHaveCount(0);
  const export_ = await request.get('/api/screens/acces/equipement-list/export?format=csv&q=escabeau', { headers: enTete('nora') });
  expect(export_.status()).toBe(200);
  await changerDePersona(page, 'Nora Lambert');
  await page.goto('/e/acces/equipement-list');
  await page.getByRole('button', { name: 'Autres actions sur la liste' }).click();
  await page.getByRole('menuitem', { name: 'Suppressions et exports' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Équipements : suppressions et exports');
  await expect(menu(page, 'Équipements').locator('xpath=ancestor::li[1]')).toHaveClass(/ant-menu-item-selected/);
  const sorties = page.locator('[data-sortie]');
  await expect(sorties).toHaveCount(2);
  await expect(sorties.first()).toContainText('Export CSV');
  await expect(sorties.first()).toContainText('1 ligne, avec une recherche');
  await expect(sorties.last()).toContainText('Suppression');
  await expect(sorties.last()).toContainText('Rouleau adhésif');
  await expect(sorties.last()).toContainText('Yann Carre');
  await verifierAccessibilite(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(sorties).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('button', { name: 'Retour à la liste' }).click();
  await expect(lignes(page).first()).toBeVisible();
});

test('la page des suppressions et des exports est refusée à qui ne lit pas toute l\'entité', async ({ page }) => {
  await connecter(page, 'yann', '/sorties/acces/Equipement');
  await expect(page.getByText("Cette page n'existe pas, ou votre profil n'y donne pas accès.")).toBeVisible();
});
