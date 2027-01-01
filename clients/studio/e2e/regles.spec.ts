import { expect, test, verifier } from './outils';

test.use({ projet: 'suivi-achats' });
test.describe.configure({ mode: 'serial' });
const choisir = async (page: any, zone: any, label: string, option: string | RegExp) => { await zone.getByRole('button', { name: new RegExp(`${label}( \\(obligatoire\\))?$`) }).first().click(); await page.getByRole('option', { name: option }).first().click(); };
const partie = (page: any, nom: string) => page.locator('section', { has: page.getByRole('heading', { name: nom }) }).last();

test('créer une fonctionnalité : la page dit ce qui lui manque', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/regles');
  await page.getByRole('button', { name: 'Créer une fonctionnalité', exact: true }).first().click();
  const d = page.getByRole('dialog', { name: 'Créer une fonctionnalité' });
  await d.getByRole('textbox', { name: /^Nom/ }).fill('Suivre les litiges');
  await verifier(page, 'créer une fonctionnalité');
  await d.getByRole('button', { name: 'Créer la fonctionnalité' }).click();
  await expect(page).toHaveURL(/#\/modele\/regles\/achats\/suivre-les-litiges/);
  await expect(page.getByText('Ce qui lui manque')).toBeVisible();
  await expect(page.getByText(/Aucun rôle n'y a droit/)).toBeVisible();
  await page.getByRole('textbox', { name: 'Description' }).fill('Garder la trace des désaccords avec un fournisseur.');
  await page.getByRole('textbox', { name: 'Description' }).blur();
  await page.getByRole('textbox', { name: 'Nom de la fonctionnalité' }).fill('Litiges');
  await page.getByRole('textbox', { name: 'Nom de la fonctionnalité' }).press('Enter');
  await expect.poll(async () => { const f = await studio.api('/api/modele/element?sorte=fonctionnalite&module=achats&nom=suivre-les-litiges'); return [f.label, f.description]; }).toEqual(['Litiges', 'Garder la trace des désaccords avec un fournisseur.']);
  await verifier(page, 'fonctionnalité');
});

test('le menu : ajouter une entrée, la changer, la retirer', async ({ page, studio }) => {
  const lire = async () => (await studio.api('/api/modele/element?sorte=fonctionnalite&module=achats&nom=demander-achat')).menu;
  await studio.ouvrir(page, '#/modele/regles/achats/demander-achat');
  const n = (await lire()).length;
  await page.getByRole('button', { name: 'Ajouter une entrée de menu' }).first().click();
  const d = page.getByRole('dialog', { name: 'Ajouter une entrée de menu' });
  await d.getByRole('textbox', { name: /^Libellé/ }).fill('Nouvelle demande');
  await d.getByRole('button', { name: 'Ajouter au menu' }).click();
  await expect.poll(async () => (await lire()).length).toBe(n + 1);
  await page.getByRole('textbox', { name: 'Libellé de l\'entrée « Nouvelle demande »' }).fill('Demander');
  await page.getByRole('textbox', { name: 'Libellé de l\'entrée « Nouvelle demande »' }).press('Enter');
  await expect.poll(async () => (await lire()).map((x: any) => x.label)).toContain('Demander');
  await page.getByRole('button', { name: 'Retirer « Demander » du menu' }).click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Retirer', exact: true }).click();
  await expect.poll(async () => (await lire()).length).toBe(n);
});

test('une règle par phrase guidée : créée, réglée, supprimée', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/regles/achats/demander-achat');
  await page.getByRole('button', { name: 'Créer une règle' }).first().click();
  const d = page.getByRole('dialog', { name: /règle/i });
  await d.getByRole('textbox', { name: /Nom de la règle/ }).fill('Achat urgent');
  await choisir(page, d, 'Objet sur lequel elle porte', /Demande/);
  const phrase = d.getByRole('group', { name: 'La condition, en phrase' });
  await expect(phrase).toBeVisible();
  await verifier(page, 'phrase guidée');
  await choisir(page, phrase, 'Le champ', /Objet/);
  await phrase.getByRole('textbox', { name: /Valeur/ }).fill('Urgent');
  await d.getByRole('button', { name: 'Créer la règle' }).click();
  await expect(page).toHaveURL(/#\/modele\/regles\/achats\/demander-achat\/\w+/);
  const nom = page.url().split('/').at(-1)!;
  const lire = () => studio.api(`/api/modele/element?sorte=regle&module=achats&fonctionnalite=demander-achat&nom=${nom}`);
  await page.getByRole('button', { name: /^Modifier la condition…/ }).click();
  const c = page.getByRole('dialog', { name: /Achat urgent/ });
  await c.getByRole('textbox', { name: /^Valeur/ }).fill('Très urgent');
  await c.getByRole('button', { name: 'Enregistrer' }).click();
  await expect.poll(async () => JSON.stringify((await lire()).definition.expr)).toContain('Très urgent');
  await page.getByRole('textbox', { name: 'Nom de la règle' }).fill('Achat très urgent');
  await page.getByRole('textbox', { name: 'Nom de la règle' }).press('Enter');
  await expect.poll(async () => (await lire()).label).toBe('Achat très urgent');
  await verifier(page, 'règle');
  await page.getByRole('button', { name: /^Actions sur/ }).click();
  await page.getByRole('menuitem', { name: 'Supprimer…' }).click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: /^Supprimer/ }).click();
  await expect(page).toHaveURL(/#\/modele\/regles\/achats\/demander-achat$/);
  await expect(page.getByRole('button', { name: 'Achat très urgent' })).toHaveCount(0);
});

test('une règle s\'ouvre à côté, et se crée près d\'une condition', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/regles/achats/demander-achat');
  await partie(page, 'Règles').getByRole('table').getByRole('button').first().click();
  const panneau = page.getByRole('complementary', { name: 'Détail' });
  await expect(panneau.getByRole('textbox', { name: 'Nom', exact: true })).toBeVisible();
  await verifier(page, 'panneau d\'une règle');
  await studio.ouvrir(page, '#/modele/ecrans?nouveau=x');
  const e = (await studio.api('/api/modele/schema?vue=ecrans&module=achats')).noeuds.find((n: any) => n.fonctionnalite === 'demander-achat' && n.modele === 'form') ?? (await studio.api('/api/modele/schema?vue=ecrans&module=achats')).noeuds.find((n: any) => n.fonctionnalite === 'demander-achat');
  await studio.ouvrir(page, `#/modele/ecrans/achats/demander-achat/${e.nom}`);
  await page.getByRole('region', { name: 'Plan de l\'écran' }).locator('.est-champ button').first().click();
  await page.locator('.reglages').getByRole('button', { name: /^Écrire la condition…/ }).last().click();
  const d = page.getByRole('dialog', { name: /^Montrer .* si$/ });
  await d.getByRole('button', { name: 'Garder sous un nom' }).click();
  await d.getByRole('textbox', { name: 'Nom de la condition' }).fill('À montrer');
  const v = d.getByRole('group', { name: 'La condition, en phrase' }).getByRole('textbox', { name: /Valeur/ });
  if (await v.count()) await v.fill(await v.getAttribute('inputmode') === 'decimal' ? '1' : 'x');
  await verifier(page, 'écrire une condition');
  await d.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(d).toHaveCount(0);
  await expect(page.locator('.reglages').getByRole('button', { name: /À montrer Affiché$/ })).toBeVisible();
});
