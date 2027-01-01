import { expect, test, verifier } from './outils';

test.use({ projet: 'suivi-achats', aPart: 'droits' });

const role = (nom: string, module = 'achats') => `/api/modele/element?sorte=role&module=${module}&nom=${nom}`;
const choisir = async (page: any, zone: any, label: RegExp, option: string | RegExp) => { await zone.getByRole('button', { name: label }).first().click(); await page.getByRole('option', { name: option }).first().click(); };

test('la matrice de l\'application : une case explique sa réponse et permet de la changer', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/droits');
  await expect(page.getByRole('heading', { name: 'Qui fait quoi' })).toBeVisible();
  await page.getByRole('button', { name: /^Magasinier, Suivre le budget : non/ }).click();
  await expect(page.getByText('Aucun rôle de module réuni par « Magasinier »')).toBeVisible();
  await verifier(page, 'ouverture');
  await page.getByRole('button', { name: 'Réunir' }).first().click();
  await expect(page.getByText('« Magasinier » ouvre cette fonctionnalité')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Magasinier, Suivre le budget : oui, par/ })).toBeVisible();
  // Retirer le rôle qui l'ouvre, après confirmation.
  await page.getByRole('button', { name: /^Retirer « / }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Retirer' }).click();
  await expect(page.getByRole('button', { name: /^Magasinier, Suivre le budget : non/ })).toBeVisible();
});

test('la matrice d\'un module : fonctionnalités cochées, accès réglés dans le panneau', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/droits/achats');
  const c = page.getByRole('checkbox', { name: 'Demandeur : Traiter les commandes' });
  await expect(c).not.toBeChecked();
  await page.locator('label.case', { has: c }).click();
  await expect.poll(async () => (await studio.api(role('demandeur'))).definition.features).toContain('traiter-commandes');
  await page.locator('label.case', { has: c }).click();
  await expect.poll(async () => (await studio.api(role('demandeur'))).definition.features).not.toContain('traiter-commandes');
  // L'accès d'un rôle à un objet.
  await page.getByRole('button', { name: /^Demandeur, Unité de mesure : Consulte/ }).click();
  await expect(page).toHaveURL(/panneau=/);
  const p = page.locator('.panneau');
  await choisir(page, p, /Accès$/, 'Modifier');
  await expect(p.getByText('Par ce rôle, on peut consulter et modifier les fiches')).toBeVisible();
  await p.getByRole('switch', { name: 'Supprimer' }).locator('xpath=ancestor-or-self::label').click();
  await expect.poll(async () => (await studio.api(role('demandeur'))).definition.entities.UniteMesure).toMatchObject({ access: 'write', delete: false });
  await p.getByText('Exceptions par champ').click();
  await choisir(page, p, /Libellé$/, /Masqué/);
  await expect.poll(async () => Object.keys((await studio.api(role('demandeur'))).definition.entities.UniteMesure.attributes ?? {})).toHaveLength(1);
  await verifier(page, 'accès');
  await p.getByRole('button', { name: /^Actions sur/ }).click();
  await page.getByRole('menuitem', { name: 'Retirer cet accès…' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Retirer' }).click();
  await expect.poll(async () => (await studio.api(role('demandeur'))).definition.entities.UniteMesure).toBeUndefined();
  await expect(page.getByRole('button', { name: /^Demandeur, Unité de mesure : aucun accès/ })).toBeVisible();
});

test('un rôle : créé, ouvert à des fonctionnalités et à un objet, renommé, supprimé', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/droits/achats');
  await page.getByRole('button', { name: 'Créer un rôle', exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Créer un rôle' });
  await d.getByRole('button', { name: 'Créer le rôle' }).click();
  await expect(d.getByText('Ce champ est obligatoire.')).toBeVisible();
  await d.getByRole('textbox', { name: /Nom/ }).fill('Auditeur interne');
  await d.getByText('Le donner aux personnes sous le même nom').click();
  await expect(d.getByText('Personne n\'aura ces droits')).toBeVisible();
  await d.getByRole('button', { name: 'Créer le rôle' }).click();
  await expect(page).toHaveURL(/#\/modele\/droits\/achats\/auditeur-interne$/);
  await expect(page.getByText('Aucun rôle de l\'application ne le réunit')).toBeVisible();
  await page.getByRole('combobox', { name: /^Ouvrir : Fonctionnalités/ }).click();
  await page.getByRole('option', { name: 'Demander un achat' }).click();
  await expect.poll(async () => (await studio.api(role('auditeur-interne'))).definition.features).toEqual(['demander-achat']);
  await page.getByRole('button', { name: 'Donner accès à un objet' }).click();
  const a = page.getByRole('dialog', { name: 'Donner accès à un objet' });
  await choisir(page, a, /Objet$/, 'Fournisseur');
  await a.getByRole('button', { name: 'Donner l\'accès' }).click();
  await expect(page.locator('.panneau').getByText('Par ce rôle, on peut consulter les fiches')).toBeVisible();
  // Une règle choisie limite les fiches visibles.
  await expect(page.locator('.panneau').getByRole('button', { name: /Fiches visibles$/ })).toBeVisible();
  await page.locator('.panneau').getByRole('button', { name: 'Fermer' }).click();
  await expect(page.getByRole('region', { name: /Objets auxquels accède/ }).or(page.locator('table')).getByText('Fournisseur').first()).toBeVisible();
  await verifier(page, 'rôle');
  // Un nom technique change partout, après confirmation.
  await page.getByRole('button', { name: /^Actions sur « Auditeur interne »/ }).click();
  await page.getByRole('menuitem', { name: /nom technique/ }).click();
  await page.getByRole('dialog').getByRole('textbox', { name: /Nom technique/ }).fill('Auditeur');
  await page.getByRole('button', { name: 'Voir ce qui change' }).click();
  await expect(page.getByText(/s'écrit en minuscules/)).toBeVisible();
  await page.getByRole('dialog').getByRole('textbox', { name: /Nom technique/ }).fill('auditeur');
  await page.getByRole('button', { name: 'Voir ce qui change' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Renommer' }).click();
  await expect(page).toHaveURL(/achats\/auditeur$/);
  await page.getByRole('button', { name: /^Actions sur « Auditeur interne »/ }).click();
  await page.getByRole('menuitem', { name: 'Supprimer…' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect(page).toHaveURL(/#\/modele\/droits\/achats$/);
  await expect(page.locator('.liste').getByText('Auditeur interne')).toHaveCount(0);
});

test('un rôle de l\'application : créé avec un rôle de module, complété, supprimé', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/droits');
  await page.getByRole('button', { name: /^Actions sur/ }).click();
  await page.getByRole('menuitem', { name: 'Créer un rôle de l\'application' }).click();
  const d = page.getByRole('dialog', { name: 'Créer un rôle de l\'application' });
  await d.getByRole('textbox', { name: /Nom/ }).fill('Observateur');
  await choisir(page, d, /Premier rôle de module réuni/, /^Lecteur du budget/);
  await d.getByRole('button', { name: 'Créer le rôle' }).click();
  await expect(page).toHaveURL(/@application\/observateur$/);
  await expect(page.getByRole('link', { name: 'Suivre le budget' })).toBeVisible();
  await page.getByRole('combobox', { name: /^Réunir un rôle : Rôles de module/ }).click();
  await page.getByRole('option', { name: /^Réceptionnaire/ }).click();
  await expect(page.getByRole('link', { name: 'Réceptionner les livraisons' })).toBeVisible();
  await page.getByRole('button', { name: /^Retirer Réceptionnaire/ }).click();
  await expect(page.getByRole('link', { name: 'Réceptionner les livraisons' })).toHaveCount(0);
  await verifier(page, 'rôle de l\'application');
  await page.getByRole('button', { name: /^Actions sur/ }).click();
  await page.getByRole('menuitem', { name: 'Supprimer…' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect(page).toHaveURL(/#\/modele\/droits$/);
});

test('une fenêtre attend la fiche à jour : le rôle créé à l\'instant y est, même si la lecture tarde', async ({ page, studio }) => {
  // La matrice de l'application a été lue avant la création du rôle.
  await studio.ouvrir(page, '#/modele/droits');
  await expect(page.getByRole('heading', { name: 'Qui fait quoi' })).toBeVisible();
  await page.goto(page.url().replace(/#.*/, '#/modele/droits/achats'));
  await page.route(/\/api\/modele\/element\?sorte=droitsApplication/, async (r) => { await new Promise((ok) => { setTimeout(ok, 1500); }); await r.continue(); });
  await page.getByRole('button', { name: 'Créer un rôle', exact: true }).click();
  await page.getByRole('dialog').getByRole('textbox', { name: /Nom/ }).fill('Témoin');
  await page.getByRole('dialog').getByText('Le donner aux personnes sous le même nom').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Créer le rôle' }).click();
  await expect(page).toHaveURL(/achats\/temoin$/);
  await page.getByRole('button', { name: 'Créer un rôle de l\'application' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Créer le rôle' }).click();
  await expect(page).toHaveURL(/@application\/temoin$/);
});

test('copier un rôle : mêmes droits, et le rôle de l\'application qui le donne aux personnes', async ({ page, studio }) => {
  const source = (await studio.api(role('demandeur'))).definition;
  await studio.ouvrir(page, '#/modele/droits/achats/demandeur');
  await page.getByRole('button', { name: 'Actions', exact: false }).filter({ hasText: 'Actions' }).first().click();
  await page.getByRole('menuitem', { name: 'Copier ce rôle…' }).click();
  const d = page.getByRole('dialog', { name: 'Créer un rôle' });
  await expect(d.getByRole('button', { name: /Mêmes droits que$/ })).toContainText('Demandeur');
  await d.getByRole('textbox', { name: /^Nom/ }).fill('Demandeur de la paie');
  await verifier(page, 'copier un rôle');
  if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/copier-role.png` });
  await d.getByRole('button', { name: 'Créer le rôle' }).click();
  await expect(page).toHaveURL(/achats\/demandeur-de-la-paie$/);
  const f = await studio.api(role('demandeur-de-la-paie'));
  expect([f.definition.features, f.definition.entities]).toEqual([source.features, source.entities]);
  const a = await studio.api('/api/modele/element?sorte=roleApplicatif&nom=demandeur-de-la-paie');
  expect(a.definition.includes[0]).toBe('achats:demandeur-de-la-paie');
  expect((await studio.api('/api/anomalies')).anomalies.filter((x: any) => x.gravite === 'erreur')).toEqual([]);
});
