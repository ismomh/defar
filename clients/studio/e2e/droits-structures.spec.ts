import { expect, test, verifier } from './outils';

test.use({ projet: 'epreuve-cloisonnement', aPart: 'structures' });

test('expliquer un droit : la question dans l\'adresse, le raisonnement, le remède et qui d\'autre peut', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/droits/@expliquer');
  await expect(page.getByText(/^Est-ce que .* peut lire/)).toBeVisible();
  await expect(page.getByRole('list', { name: 'Raisonnement' }).getByRole('listitem').first()).toBeVisible();
  await verifier(page, 'explication');
  await page.getByRole('button', { name: /Action$/ }).click();
  await page.getByRole('option', { name: 'Supprimer' }).click();
  await expect(page).toHaveURL(/action=supprimer/);
  await expect(page.locator('[data-reponse="non"]')).toBeVisible();
  await expect(page.getByText('Pour que la réponse change')).toBeVisible();
  // Un autre objet : son premier enregistrement, et l'arbre des structures s'il y en a un.
  await page.getByRole('button', { name: /Objet$/ }).click();
  await page.getByRole('option', { name: /matériel/i }).first().click();
  await expect(page.locator('.arbre li').first()).toBeVisible();
  // La même question pour une autre personne.
  await page.getByRole('button', { name: /Action$/ }).click();
  await page.getByRole('option', { name: 'Lire' }).click();
  const autre = page.getByRole('complementary', { name: /qui d'autre peut/ }).getByRole('link').first();
  await autre.click();
  await expect(page.locator('[data-reponse="oui"]')).toBeVisible();
  // Depuis un rôle : la première personne qui le porte.
  await studio.ouvrir(page, '#/modele/droits/acces');
  await page.getByRole('button', { name: /^Actions sur/ }).click();
  await page.getByRole('menuitem', { name: 'Expliquer un droit' }).click();
  await expect(page.getByRole('heading', { name: 'Expliquer un droit' })).toBeVisible();
});

test('structures : l\'arbre, l\'organigramme, une fiche et ce que voit une personne', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/structures');
  await expect(page.getByRole('heading', { name: '9 structures' })).toBeVisible();
  await page.locator('.liste').getByRole('link', { name: /^Antenne sécurité du site Nord/ }).click();
  await expect(page.getByRole('heading', { name: 'Rôles réservés' })).toBeVisible();
  await expect(page.getByText(/réservé à Site Nord et en dessous/).first()).toBeVisible();
  await page.getByRole('button', { name: /Voir en tant que$/ }).click();
  await page.getByRole('option').nth(1).click();
  await expect(page.getByText('Rattachement : Antenne sécurité du site Nord').first()).toBeVisible();
  await verifier(page, 'structure');
  await page.getByRole('radio', { name: 'Schéma' }).click();
  await page.locator('.react-flow__node', { hasText: 'Site Nord' }).first().click();
  await expect(page.locator('.panneau').getByRole('heading', { name: 'Site Nord', exact: true }).first()).toBeVisible();
  await expect(page.locator('.panneau').getByRole('link', { name: 'Antenne sécurité du site Nord' }).first()).toBeVisible();
  await verifier(page, 'organigramme');
  await page.getByRole('radio', { name: 'Liste' }).click();
  await expect(page).toHaveURL(/structures\/SITE-NORD$/);
});

test('un rôle par structure : sa portée, à qui il est réservé', async ({ page, studio }) => {
  const lire = async () => (await studio.api('/api/modele/element?sorte=droits&module=acces')).fonctionnalites.lignes.map((l: any) => l.role);
  const nom = (await lire())[0];
  const role = async () => (await studio.api(`/api/modele/element?sorte=role&module=acces&nom=${nom}`)).definition;
  await studio.ouvrir(page, `#/modele/droits/acces/${nom}`);
  await page.getByRole('button', { name: /Voit les fiches de$/ }).click();
  await page.getByRole('option').nth(2).click();
  await expect.poll(async () => (await role()).scope).toBeTruthy();
  await page.getByRole('button', { name: /Ne vaut que pour les personnes de$/ }).click();
  await page.getByRole('option', { name: /^Site Sud/ }).click();
  await expect.poll(async () => (await role()).for?.structure).toBe('SITE-SUD');
  const avant = Boolean((await role()).for.includeDescendants);
  await page.getByRole('switch', { name: /structures en dessous/ }).locator('xpath=ancestor-or-self::label').click();
  await expect.poll(async () => (await role()).for?.includeDescendants ?? false).toBe(!avant);
  await page.getByRole('button', { name: /Ne vaut que pour les personnes de$/ }).click();
  await page.getByRole('option', { name: 'Toutes les structures' }).click();
  await expect.poll(async () => (await role()).for).toBeUndefined();
  // Un rôle sans limite de structure peut nommer le remplaçant d'un approbateur absent ; un rôle réservé, jamais.
  const superviseur = async () => (await studio.api('/api/modele/element?sorte=role&module=acces&nom=superviseur')).definition;
  await studio.ouvrir(page, '#/modele/droits/acces/chef-securite-nord');
  await expect(page.getByText('Non : ce rôle ne vaut que pour une partie des structures.')).toBeVisible();
  await studio.ouvrir(page, '#/modele/droits/acces/superviseur');
  await page.getByRole('switch', { name: 'Nomme un remplaçant' }).locator('xpath=ancestor-or-self::label').click();
  await expect.poll(async () => Boolean((await superviseur()).replacements)).toBe(true);
  await page.getByRole('switch', { name: 'Nomme un remplaçant' }).locator('xpath=ancestor-or-self::label').click();
  await expect.poll(async () => Boolean((await superviseur()).replacements)).toBe(false);
});

test('paramètres : ajouté avec ses limites, réglé, confié à un rôle, supprimé', async ({ page, studio }) => {
  const lire = async () => (await studio.api('/api/modele/element?sorte=parametre&module=acces&nom=delaiDeReponse'));
  await studio.ouvrir(page, '#/modele/parametres/acces');
  await page.getByRole('button', { name: 'Ajouter un paramètre', exact: true }).first().click();
  const d = page.getByRole('dialog', { name: 'Ajouter un paramètre' });
  await d.getByRole('textbox', { name: /^Nom/ }).fill('Délai de réponse');
  await d.getByRole('textbox', { name: /^Valeur par défaut/ }).fill('40');
  await d.getByRole('textbox', { name: /^Minimum/ }).fill('1');
  await d.getByRole('textbox', { name: /^Maximum/ }).fill('30');
  await d.getByRole('button', { name: 'Ajouter le paramètre' }).click();
  await expect(d.getByText('La valeur par défaut est hors des limites.')).toBeVisible();
  await d.getByRole('textbox', { name: /^Valeur par défaut/ }).fill('5');
  await d.getByRole('button', { name: 'Ajouter le paramètre' }).click();
  await expect(page).toHaveURL(/acces\/delaiDeReponse$/);
  expect((await lire()).definition).toMatchObject({ type: 'integer', default: 5, min: 1, max: 30 });
  await page.getByRole('textbox', { name: 'Unité affichée' }).fill('jours');
  await page.getByRole('textbox', { name: 'Unité affichée' }).press('Enter');
  await expect.poll(async () => (await lire()).definition.unit).toBe('jours');
  await page.getByRole('combobox', { name: /^Ajouter : Rôles/ }).click();
  await page.getByRole('option').first().click();
  await expect.poll(async () => (await lire()).modifiablePar?.length).toBe(1);
  await verifier(page, 'paramètre');
  await page.getByRole('button', { name: /^Actions sur/ }).click();
  await page.getByRole('menuitem', { name: 'Supprimer…' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect(page).toHaveURL(/#\/modele\/parametres\/acces$/);
});
