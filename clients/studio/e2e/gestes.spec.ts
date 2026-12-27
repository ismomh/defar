// Gestes faits dans les schémas (docs/design/maquettes/UX-G).
import type { Page } from '@playwright/test';
import { expect, test, verifier } from './outils';

test.use({ projet: 'suivi-achats', aPart: 'gestes' });
const CYCLE = '#/modele/cycles/achats/demander-achat/workflow';
const OBJETS = '#/modele/objets/achats?vue=schema';
const cycle = async (studio: any) => (await studio.api('/api/modele/element?sorte=cycle&module=achats&fonctionnalite=demander-achat&nom=workflow')).definition;
const objet = async (studio: any, nom: string) => (await studio.api(`/api/modele/element?sorte=entite&module=achats&nom=${nom}`)).definition;
const bloc = (page: Page, t: string) => page.locator('.react-flow__node', { has: page.locator('.bloc-titre', { hasText: new RegExp(`^${t}$`) }) });
const barre = (page: Page, t: string) => page.getByRole('toolbar', { name: `Gestes sur « ${t} »` });
const panneauDe = (page: Page) => page.getByRole('complementary', { name: 'Détail' });
const calme = (page: Page) => page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
const photo = async (page: Page, nom: string) => { if (process.env.DEFAR_CAPTURES) { await calme(page); await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/${nom}.png` }); } };
const tirer = async (page: Page, de: { x: number; y: number }, vers: { x: number; y: number }) => { await page.mouse.move(de.x, de.y); await page.mouse.down(); await page.mouse.move((de.x + vers.x) / 2, (de.y + vers.y) / 2, { steps: 6 }); await page.mouse.move(vers.x, vers.y, { steps: 8 }); await page.mouse.up(); };
const milieu = async (l: any) => { const b = await l.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

test('cycle : renommer sur place, état suivant, insérer, rebrancher, supprimer, annuler', async ({ page, studio }) => {
  await studio.ouvrir(page, CYCLE);
  await expect(bloc(page, 'Soumise')).toBeVisible();
  await expect(page.locator('.bandeau-gestes')).toBeVisible();
  await photo(page, 'gestes-bandeau');
  await page.locator('.bandeau-gestes').getByRole('button', { name: 'Ne plus montrer ce rappel' }).click();
  await expect(page.locator('.bandeau-gestes')).toBeHidden();
  // Double-clic sur l'état : son nom s'écrit dans le bloc ; Échap le rend.
  await bloc(page, 'Soumise').dblclick();
  const champ = page.getByRole('textbox', { name: 'Nouveau nom de « Soumise »' });
  await champ.fill('Autre chose');
  await champ.press('Escape');
  await bloc(page, 'Soumise').dblclick();
  await photo(page, 'gestes-renommer');
  await champ.fill('Déposée');
  await champ.press('Enter');
  await expect(bloc(page, 'Déposée')).toBeVisible();
  // Clavier : A ouvre l'état suivant, près du bloc choisi.
  await bloc(page, 'Déposée').click();
  await expect(barre(page, 'Déposée')).toBeVisible();
  await expect(panneauDe(page).getByRole('heading', { name: 'Déposée' })).toBeVisible();
  await photo(page, 'gestes-barre');
  await verifier(page, 'barre');
  await page.keyboard.press('a');
  const suivant = page.getByRole('dialog', { name: 'Après « Déposée »' });
  await suivant.getByRole('textbox', { name: /Nom de l'état/ }).fill('En attente');
  await suivant.getByRole('textbox', { name: /Bouton qui y mène/ }).fill('Mettre en attente');
  await photo(page, 'gestes-suivant');
  await verifier(page, 'carte');
  await suivant.getByRole('button', { name: 'Ajouter et relier' }).click();
  await expect(panneauDe(page).getByRole('heading', { name: 'En attente' })).toBeVisible();
  expect((await cycle(studio)).transitions.find((t: any) => t.id === 'mettre-en-attente')).toMatchObject({ from: 'SOUMISE', to: 'EN_ATTENTE' });
  // Insérer un état dans le trait, par la barre du trait.
  await panneauDe(page).getByRole('link', { name: 'Mettre en attente' }).click();
  await barre(page, 'Mettre en attente').getByRole('button', { name: 'Insérer un état' }).click();
  const inserer = page.getByRole('dialog', { name: 'Insérer un état' });
  await inserer.getByRole('textbox', { name: /Nom de l'état/ }).fill('À trier');
  await inserer.getByRole('textbox', { name: /Bouton vers/ }).fill('Classer');
  await inserer.getByRole('button', { name: 'Insérer l\'état' }).click();
  await expect(bloc(page, 'À trier')).toBeVisible();
  const ts = (await cycle(studio)).transitions;
  expect([ts.find((t: any) => t.id === 'mettre-en-attente').to, ts.find((t: any) => t.id === 'classer')]).toEqual(['A_TRIER', expect.objectContaining({ from: 'A_TRIER', to: 'EN_ATTENTE' })]);
  // Tirer la pointe du trait choisi vers un autre état.
  await panneauDe(page).getByRole('link', { name: 'Classer' }).click();
  await page.waitForTimeout(400);
  await photo(page, 'gestes-trait');
  await tirer(page, await milieu(page.locator('.react-flow__edgeupdater-target')), await milieu(bloc(page, 'Annulée')));
  await expect.poll(async () => (await cycle(studio)).transitions.find((t: any) => t.id === 'classer').to).toBe('ANNULEE');
  // Clic droit : tous les gestes ; supprimer dit ce qui part avec l'état.
  await page.keyboard.press('Escape');
  await bloc(page, 'À trier').click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Arrêter le cycle ici' })).toBeVisible();
  await photo(page, 'gestes-menu');
  await page.getByRole('menuitem', { name: 'Supprimer…' }).click();
  const d = page.getByRole('alertdialog');
  await expect(d).toContainText('Partent avec lui : « Mettre en attente », « Classer »');
  await photo(page, 'gestes-supprimer');
  await verifier(page, 'supprimer');
  await d.getByRole('button', { name: 'Supprimer l\'état' }).click();
  await expect(bloc(page, 'À trier')).toHaveCount(0);
  expect((await cycle(studio)).transitions.map((t: any) => t.id)).not.toContain('classer');
  await page.keyboard.press('Control+z');
  await expect(bloc(page, 'À trier')).toBeVisible();
  // Un état que d'autres citent : la confirmation dit ce qui reste et ce qu'il faudra corriger. Sombre, au passage.
  await page.emulateMedia({ colorScheme: 'dark' });
  await bloc(page, 'Visée').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Supprimer…' }).click();
  await expect(d).toContainText('Restent, sans partir de lui : « Refuser », « Annuler la demande »');
  await expect(d).toContainText(/à corriger \(.*scénario/);
  await photo(page, 'gestes-supprimer-visee');
  await verifier(page, 'supprimer, sombre');
  await d.getByRole('button', { name: 'Annuler' }).click();
  // Le départ ne se supprime pas.
  await bloc(page, 'Brouillon').click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: /^Supprimer/ })).toBeDisabled();
});

test('cycle : créé dans le vide à sa place, puis le cycle entier supprimé', async ({ page, studio }) => {
  await studio.ouvrir(page, CYCLE);
  await expect(bloc(page, 'Brouillon')).toBeVisible();
  await calme(page);
  const toile = (await page.locator('.schema').boundingBox())!;
  await page.mouse.dblclick(toile.x + 60, toile.y + toile.height - 120);
  const d = page.getByRole('dialog', { name: 'Nouvel état' });
  await d.getByRole('textbox', { name: /Nom de l'état/ }).fill('Archivée');
  await d.getByRole('button', { name: 'Ajouter l\'état' }).click();
  await expect(bloc(page, 'Archivée')).toBeVisible();
  const places = await page.evaluate(() => JSON.parse(localStorage.getItem('defar-schema:cycle:achats/demander-achat/workflow') ?? '{}'));
  expect(JSON.stringify(places)).toContain('ARCHIVEE');
  await page.getByRole('button', { name: 'Gestes du schéma' }).click();
  await expect(page.getByRole('dialog', { name: 'Gestes du schéma' })).toContainText('Double-clic dans le vide');
  await verifier(page, 'rappel');
  await page.keyboard.press('Escape');
  await page.getByRole('main').getByRole('button', { name: 'Actions', exact: false }).filter({ hasText: 'Actions' }).click();
  await page.getByRole('menuitem', { name: 'Supprimer ce cycle…' }).click();
  await expect(page.getByRole('alertdialog')).toContainText('Restent : l\'objet, son attribut d\'état');
  await photo(page, 'gestes-supprimer-cycle');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer le cycle' }).click();
  await expect(page).not.toHaveURL(/demander-achat/);
  await expect(page.getByText(/Enregistré dans le brouillon/)).toBeVisible();
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(bloc(page, 'Brouillon')).toBeVisible();
});

test('objets : attribut dans le bloc, objet lié, renommer, rebrancher, supprimer', async ({ page, studio }) => {
  await studio.ouvrir(page, OBJETS);
  await bloc(page, 'Fournisseur').locator('.bloc-titre').click();
  await barre(page, 'Fournisseur').getByRole('button', { name: 'Attribut', exact: true }).click();
  const ligne = page.getByRole('form', { name: 'Ajouter un attribut' });
  await ligne.getByRole('textbox', { name: 'Nom' }).fill('Date d\'agrément');
  await ligne.getByRole('combobox', { name: 'Type' }).selectOption('Date');
  await photo(page, 'gestes-attribut');
  await verifier(page, 'attribut');
  await ligne.getByRole('textbox', { name: 'Nom' }).press('Enter');
  await expect.poll(async () => (await objet(studio, 'Fournisseur')).attributes.dateDAgrement).toMatchObject({ type: 'date', label: 'Date d\'agrément' });
  await expect(ligne.getByRole('textbox', { name: 'Nom' })).toHaveValue('');
  await ligne.getByRole('textbox', { name: 'Nom' }).press('Escape');
  // Objet lié par le « + ».
  await bloc(page, 'Fournisseur').hover();
  await bloc(page, 'Fournisseur').locator('.react-flow__handle.source').click();
  const lie = page.getByRole('dialog', { name: 'Lié à « Fournisseur »' });
  await lie.getByRole('textbox', { name: /Nom de l'objet/ }).fill('Contrat');
  await lie.getByRole('radio', { name: /contient/ }).click({ force: true });
  await photo(page, 'gestes-lie');
  await verifier(page, 'lie');
  await lie.getByRole('button', { name: 'Créer et relier' }).click();
  await expect(bloc(page, 'Contrat')).toBeVisible();
  expect((await objet(studio, 'Fournisseur')).relations.contrats).toMatchObject({ kind: 'oneToMany', composition: true, target: 'Contrat' });
  // Renommer par F2, le bloc étant choisi.
  await expect(panneauDe(page).getByRole('heading', { name: 'Contrat' })).toBeVisible();
  await page.keyboard.press('F2');
  const champ = page.getByRole('textbox', { name: 'Nouveau nom de « Contrat »' });
  await champ.fill('Convention');
  await champ.press('Enter');
  await expect(bloc(page, 'Convention')).toBeVisible();
  // Supprimer par la touche, après confirmation.
  await page.keyboard.press('Delete');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect(bloc(page, 'Convention')).toHaveCount(0);
});

test('objets : la pointe d\'une relation menée à un autre objet', async ({ page, studio }) => {
  const [nom] = Object.entries<any>((await objet(studio, 'DemandeAchat')).relations).find(([, r]) => r.target === 'Fournisseur')!;
  await studio.ouvrir(page, `${OBJETS}&panneau=objets%2Fachats%2FDemandeAchat%3Fmembre%3D${nom}`);
  await expect(page.locator('.react-flow__edgeupdater-target')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Autres modules' }).locator('xpath=ancestor::label').click();
  await page.waitForTimeout(600);
  await photo(page, 'gestes-relation');
  await tirer(page, await milieu(page.locator('.react-flow__edgeupdater-target')), await milieu(bloc(page, 'Catégorie d\'achat').locator('.bloc-titre')));
  await expect.poll(async () => (await objet(studio, 'DemandeAchat')).relations[nom].target).toBe('CategorieAchat');
});

test('téléphone : on choisit et on lit, sans gestes', async ({ page, studio }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await studio.ouvrir(page, `${CYCLE}?vue=schema`);
  await expect(bloc(page, 'Brouillon')).toBeVisible();
  await expect(page.locator('.bandeau-gestes, .poignee-plus, .barre-bloc')).toHaveCount(0);
  await photo(page, 'gestes-telephone');
  await verifier(page, 'telephone');
});
