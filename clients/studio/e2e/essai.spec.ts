import { expect, test, verifier } from './outils';

test.use({ projet: 'epreuve-documents', aPart: 'essai' });
test.describe.configure({ mode: 'serial' });

const personnes = async (studio: any) => (await studio.api('/api/modele/element?sorte=jeuEssai')).personas;

test('les personnes et la date se règlent dans leur tableau', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/essai');
  await verifier(page, 'personnes du jeu d\'essai');
  await page.getByRole('textbox', { name: 'Date et heure du jeu d\'essai' }).fill('2027-02-03T09:30');
  await page.getByRole('textbox', { name: 'Date et heure du jeu d\'essai' }).blur();
  await expect.poll(async () => (await studio.api('/api/modele/element?sorte=jeuEssai')).horloge).toBe('2027-02-03T09:30');
  const avant = await personnes(studio);
  await page.getByRole('button', { name: 'Ajouter une personne…' }).click();
  const f = page.getByRole('dialog', { name: 'Ajouter une personne' });
  await f.getByRole('button', { name: 'Ajouter la personne' }).click();
  await expect(f.getByText('Ce champ est obligatoire.')).toBeVisible();
  await f.getByRole('button', { name: /Personne qui se connecte/ }).click();
  await page.getByRole('option').first().click();
  await verifier(page, 'ajouter une personne');
  await f.getByRole('button', { name: 'Ajouter la personne' }).click();
  await expect.poll(async () => (await personnes(studio)).length).toBe(avant.length + 1);
  const neuve = (await personnes(studio)).find((p: any) => !avant.some((a: any) => a.nom === p.nom));
  const ligne = page.getByRole('row').filter({ has: page.getByRole('button', { name: `Actions sur « ${neuve.label} »` }) }).last();
  await ligne.getByRole('combobox', { name: /^Ajouter/ }).click();
  await page.getByRole('option').first().click();
  await expect.poll(async () => (await personnes(studio)).find((p: any) => p.nom === neuve.nom).roles.length).toBe(1);
  await ligne.getByRole('textbox', { name: 'Qui est-ce' }).fill('Personne de passage');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await personnes(studio)).find((p: any) => p.nom === neuve.nom).label).toBe('Personne de passage');
  await page.getByRole('button', { name: 'Actions sur « Personne de passage »' }).click();
  await page.getByRole('menuitem', { name: 'Supprimer…' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect.poll(async () => (await personnes(studio)).length).toBe(avant.length);
});

test('les enregistrements d\'un objet s\'ajoutent, se modifient et se suppriment, avec leurs lignes', async ({ page, studio }) => {
  const lire = async () => (await studio.api('/api/modele/element?sorte=donnees&module=materiel&nom=DemandeSortie')).enregistrements;
  const agir = async (geste: string) => { await page.getByRole('button', { name: /^Actions sur/ }).first().click(); await page.getByRole('menuitem', { name: geste }).click(); };
  await studio.ouvrir(page, '#/modele/essai/materiel/DemandeSortie');
  await expect(page.getByText('Aucun encore.')).toBeVisible();
  await page.getByRole('button', { name: 'Ajouter un enregistrement' }).click();
  const f = page.getByRole('dialog', { name: 'Ajouter : Demande de sortie' });
  await f.getByRole('button', { name: 'Ajouter l\'enregistrement' }).click();
  await expect(f.getByText('Ce champ est obligatoire.').first()).toBeVisible();
  await f.getByRole('textbox', { name: /^Référence/ }).fill('BS-ESSAI');
  await f.getByRole('textbox', { name: /^Date de sortie/ }).fill('2027-02-10');
  await f.getByRole('textbox', { name: /^Motif \(/ }).fill('Essai de saisie');
  await f.getByRole('button', { name: /Équipement \(obligatoire\)$/ }).click();
  await page.getByRole('option').first().click();
  await f.getByRole('button', { name: 'Ajouter une ligne' }).click();
  await f.getByRole('group', { name: /ligne 1$/ }).getByRole('button', { name: /Équipement \(obligatoire\)$/ }).click();
  await page.getByRole('option').nth(1).click();
  await verifier(page, 'ajouter un enregistrement');
  await f.getByRole('button', { name: 'Ajouter l\'enregistrement' }).click();
  await expect.poll(async () => (await lire()).length).toBe(1);
  expect(Object.values((await lire())[0].valeurs).some((v) => Array.isArray(v) && v.length === 1)).toBe(true);
  await agir('Modifier');
  const m = page.getByRole('dialog', { name: 'BS-ESSAI' });
  await m.getByRole('textbox', { name: /^Motif \(/ }).fill('Essai corrigé');
  await m.getByRole('button', { name: 'Enregistrer' }).click();
  await expect.poll(async () => Object.values((await lire())[0].valeurs)).toContain('Essai corrigé');
  await verifier(page, 'données d\'un objet');
  await agir('Supprimer…');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect.poll(async () => (await lire()).length).toBe(0);
});

test('ce que livre le catalogue se lit seulement ; sur téléphone, les objets suivent les personnes', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/essai/rh-socle/Agent');
  await expect(page.getByText(/ce qu'il livre se lit seulement/)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await studio.ouvrir(page, '#/modele/essai');
  await verifier(page, 'jeu d\'essai sur téléphone');
  await page.locator('.liste').getByRole('link').last().click();
  await expect(page.getByRole('region', { name: /^Enregistrements/ })).toBeVisible();
});
