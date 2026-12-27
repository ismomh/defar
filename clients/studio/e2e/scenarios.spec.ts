import { expect, test, verifier } from './outils';

test.use({ projet: 'epreuve-reprise', aPart: 'scenarios' });
test.describe.configure({ mode: 'serial' });

const etapes = (page: any) => page.getByRole('list').filter({ has: page.getByRole('listitem', { name: /^Étape 1/ }) });
const choisir = async (page: any, zone: any, label: string, option: string | RegExp) => {
  await zone.getByRole('button', { name: new RegExp(`${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( \\(obligatoire\\))?$`) }).first().click();
  await page.getByRole('option', { name: option }).first().click();
};
const surEtape = async (page: any, n: number, geste: string) => { await page.getByRole('button', { name: `Actions sur « Étape ${n} »` }).click(); await page.getByRole('menuitem', { name: geste }).click(); };
const lire = async (studio: any) => (await studio.api('/api/scenarios')).scenarios.find((s: any) => s.label === 'Awa soumet, son chef valide');
const fiche = async (studio: any) => { const s = await lire(studio); return s && studio.api(`/api/modele/element?sorte=scenario&module=${s.module}&fonctionnalite=${s.fonctionnalite}&nom=${s.nom}`); };

test('sans scénario choisi : ce qu\'aucun ne vérifie, et les personnes', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/scenarios');
  const jamais = page.getByRole('region', { name: /^Ce qu'aucun scénario ne vérifie/ });
  await expect(jamais.getByRole('listitem')).toHaveCount(3);
  await expect(page.getByRole('region', { name: /^Personnes du jeu d'essai/ })).toContainText('Awa Diop');
  await verifier(page, 'bilan des scénarios');
});

test('une transition non vérifiée se voit sur le cycle et propose son scénario, déjà commencé', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/cycles');
  await expect(page.getByText('non vérifiée').first()).toBeVisible();
  await page.getByRole('button', { name: /^Valider/ }).click();
  await page.getByRole('link', { name: 'Écrire son scénario' }).click();
  const f = page.getByRole('form', { name: 'Nouveau scénario' });
  await expect(f.getByRole('heading', { name: /^Puis, jusqu'à « Valider »/ })).toBeVisible();
  await verifier(page, 'écrire un scénario');
  await f.getByRole('textbox', { name: /^Ce que montre le scénario/ }).fill('');
  await f.getByRole('button', { name: 'Créer le scénario' }).click();
  await expect(f.getByText('Ce champ est obligatoire.').first()).toBeVisible();
  await f.getByRole('textbox', { name: /^Ce que montre le scénario/ }).fill('Awa soumet, son chef valide');
  await choisir(page, f, 'Qui agit', /^Awa Diop/);
  await f.getByRole('textbox', { name: /^Objet/ }).fill('Ramettes de papier');
  await f.getByLabel(/^Date du besoin/).fill('2027-12-15');
  await f.getByRole('button', { name: /Catégorie$/ }).click();
  await page.getByRole('option').nth(1).click();
  for (const b of await f.getByRole('button', { name: /Qui fait « Valider »/ }).all()) { await b.click(); await page.getByRole('option', { name: /^Moussa Fall/ }).click(); }
  await f.getByRole('button', { name: 'Créer le scénario' }).click();
  await expect(page.getByRole('textbox', { name: 'Ce que montre le scénario' })).toHaveValue('Awa soumet, son chef valide');
  const s = await lire(studio);
  expect(s.franchit).toHaveLength(2);
  expect((await studio.api('/api/scenarios')).nonVerifiees.map((t: any) => t.nom)).toEqual(['refuser']);
});

test('jouer : une étape en échec se voit d\'abord, avec la raison, puis se corrige', async ({ page, studio }) => {
  const s = await lire(studio);
  await studio.ouvrir(page, `#/modele/scenarios/${s.module}/${s.fonctionnalite}/${s.nom}`);
  await page.getByRole('button', { name: 'Jouer', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Rejouer' })).toBeEnabled();
  await expect(page.getByRole('listitem', { name: /^Étape 3, verte/ })).toBeVisible();
  // Un constat devient une attente, si l'analyste le voulait.
  await page.getByRole('button', { name: /constats? de l'étape 1$/ }).click();
  const constats = page.getByRole('dialog', { name: 'Constaté à l\'étape 1' });
  await constats.getByText(/^Statut/).click();
  await constats.getByRole('button', { name: 'En faire des attentes' }).click();
  await expect.poll(async () => (await fiche(studio)).definition.steps[0].expect?.values?.statut).toBe('BROUILLON');
  // Une attente fausse : l'étape est rouge, et dit ce qui a été obtenu.
  await surEtape(page, 2, 'Modifier l\'étape');
  const f = page.getByRole('dialog', { name: /étape 2/i });
  await verifier(page, 'fenêtre d\'une étape');
  await f.getByText('Refus', { exact: true }).click();
  await f.getByRole('button', { name: /^Non, le geste doit réussir/ }).click();
  await page.getByRole('option').nth(1).click();
  await f.getByRole('button', { name: 'Enregistrer l\'étape' }).click();
  await expect(page.getByText('À jouer de nouveau').first()).toBeVisible();
  await page.getByRole('button', { name: 'Rejouer' }).click();
  const rouge = page.getByRole('listitem', { name: 'Étape 2, rouge' });
  await expect(rouge).toBeVisible();
  await expect(page.getByText('Rouge à l\'étape 2').first()).toBeVisible();
  await expect(page.locator('.trait-nom.est-alerte')).toBeVisible();
  await verifier(page, 'scénario rouge');
  await page.getByRole('link', { name: 'Tous les scénarios' }).or(page.getByRole('link', { name: 'Scénarios' })).first().click();
  await expect(page.getByRole('region', { name: /^À regarder/ })).toContainText('Rouge à l\'étape 2');
});

test('ajouter, déplacer, retirer une étape ; annuler la rend', async ({ page, studio }) => {
  const s = await lire(studio);
  await studio.ouvrir(page, `#/modele/scenarios/${s.module}/${s.fonctionnalite}/${s.nom}`);
  const n = (await fiche(studio)).etapes.length;
  await page.getByRole('button', { name: 'Ajouter une étape…' }).click();
  const f = page.getByRole('dialog', { name: /étape/i });
  await choisir(page, f, 'Geste', /^Laisser passer du temps/);
  await f.getByRole('textbox').first().fill('2');
  await f.getByRole('button', { name: 'Ajouter l\'étape' }).click();
  await expect(etapes(page).getByRole('listitem', { name: /^Étape/ })).toHaveCount(n + 1);
  await surEtape(page, n + 1, 'Monter');
  await expect.poll(async () => 'wait' in (await fiche(studio)).definition.steps[n - 1]).toBe(true);
  await surEtape(page, n, 'Retirer l\'étape…');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Retirer' }).click();
  await expect(etapes(page).getByRole('listitem', { name: /^Étape/ })).toHaveCount(n);
  // Un ordre impossible est refusé, avec sa raison.
  await surEtape(page, 1, 'Descendre');
  await expect(page.getByText(/doit rester après/).first()).toBeVisible();
  expect((await fiche(studio)).etapes).toHaveLength(n);
});

test('dupliquer, tenir à l\'écart, supprimer', async ({ page, studio }) => {
  const s = await lire(studio);
  await studio.ouvrir(page, `#/modele/scenarios/${s.module}/${s.fonctionnalite}/${s.nom}`);
  const agir = async (geste: string) => { await page.getByRole('button', { name: /^Actions sur « Awa/ }).click(); await page.getByRole('menuitem', { name: geste }).click(); };
  await agir('Dupliquer…');
  await page.getByRole('button', { name: 'Créer la copie' }).click();
  await expect(page.getByRole('textbox', { name: 'Ce que montre le scénario' })).toHaveValue('Awa soumet, son chef valide (copie)');
  await agir('Tenir à l\'écart de l\'assistant…');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Tenir à l\'écart' }).click();
  await expect(page.getByText('l\'assistant ne le voit jamais')).toBeVisible();
  await page.getByRole('button', { name: /^Actions sur « Awa/ }).click();
  await expect(page.getByRole('menuitem', { name: 'Demander à l\'assistant' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Supprimer…' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect.poll(async () => (await studio.api('/api/scenarios')).scenarios.filter((x: any) => x.label.endsWith('(copie)')).length).toBe(0);
  await expect(page.getByRole('heading', { name: 'Tous les scénarios' })).toBeVisible();
});

test('tout jouer ; le cycle ne dit plus « non vérifiée » que de ce qui l\'est', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/scenarios');
  await page.getByRole('button', { name: /^Tout (re)?jouer/ }).click();
  await expect(page.getByRole('button', { name: 'Tout rejouer' })).toBeEnabled({ timeout: 60_000 });
  await expect(page.locator('.compte-etats')).toContainText('verts');
  await page.goto(page.url().replace(/#.*/, '#/modele/cycles'));
  // « Soumettre » est maintenant attendue refusée : un refus attendu ne franchit rien.
  await expect(page.locator('.trait-nom', { has: page.locator('small') })).toHaveText(['Soumettrenon vérifiée', 'Refusernon vérifiée']);
});

test('une fonctionnalité neuve propose des amorces pour son premier scénario', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/regles');
  await page.getByRole('button', { name: 'Créer une fonctionnalité' }).first().click();
  const f = page.getByRole('dialog');
  await f.getByRole('textbox').first().fill('Rendre une fourniture');
  await f.getByRole('button', { name: /^Créer/ }).click();
  await page.getByRole('link', { name: 'Écrire un scénario' }).or(page.getByRole('button', { name: 'Écrire un scénario' })).first().click();
  await page.getByRole('group', { name: 'Pour commencer' }).getByRole('button').first().click();
  await expect(page.getByRole('textbox', { name: /^Ce que montre le scénario/ })).not.toHaveValue('');
});
