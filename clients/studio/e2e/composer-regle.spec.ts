// Composer une règle avancée sans code (maquette UX-RG, docs/conception-regles-avancees.md) : les lignes, l'essai, le
// tableau de décision, et ce qui s'écrit dans le modèle.
import { join } from 'node:path';
import { expect, test, verifier } from './outils';

test.use({ projet: 'suivi-achats', aPart: 'composer' });
test.describe.configure({ mode: 'serial' });
const capture = async (page: any, nom: string) => { if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: join(process.env.DEFAR_CAPTURES, `composer-${nom}.png`) }); };
const regle = async (studio: any, nom: string, f = 'demander-achat') => (await studio.api(`/api/modele/element?sorte=regle&module=achats&fonctionnalite=${f}&nom=${nom}`)).definition;
const choisir = async (page: any, texte: string | RegExp) => { const d = page.getByRole('dialog').last(); await d.getByRole('button', { name: texte }).first().click(); await expect(d).toBeHidden(); };
const essai = (page: any) => page.getByRole('complementary', { name: 'Essai' });

test('créer une règle composée, lui donner des lignes, l\'essayer et l\'enregistrer', async ({ page, studio }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await studio.ouvrir(page, '#/modele/regles/achats/demander-achat');
  await page.getByRole('button', { name: /Créer une règle/ }).first().click();
  const d = page.getByRole('dialog', { name: 'Créer une règle' });
  await d.getByRole('textbox', { name: /^Nom de la règle/ }).fill('Demande à surveiller');
  await d.getByRole('button', { name: /Objet sur lequel elle porte/ }).click();
  await page.getByRole('option', { name: 'Demande d\'achat', exact: true }).click();
  await d.getByRole('button', { name: /Ce qu'elle dit/ }).click();
  await page.getByRole('option', { name: /Plusieurs lignes/ }).click();
  await d.getByRole('button', { name: 'Créer et composer' }).click();
  await expect(page).toHaveURL(/vue=composer/);
  await expect(page.getByRole('heading', { name: 'Demande à surveiller' })).toBeVisible();
  await expect(page.getByText('Quand cette règle est-elle vraie ?')).toBeVisible();

  // Une ligne à la souris : le champ choisi règle la comparaison et la valeur attendue.
  await page.getByRole('button', { name: 'Une ligne', exact: true }).click();
  await choisir(page, /^Total/);
  await page.getByRole('combobox', { name: 'Comparaison' }).selectOption('>');
  await expect(page.getByRole('button', { name: 'Enregistrer' })).toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('button', { name: /^Valeur comparée/ }).click();
  await verifier(page, 'choisir une valeur');
  await choisir(page, 'Une valeur fixe');
  await page.getByRole('spinbutton', { name: 'Valeur comparée' }).fill('1000000');
  await expect(essai(page).getByRole('button', { name: /Renouvellement de cinq ordinateurs/ })).toContainText('Vraie');
  await expect(essai(page).getByRole('button', { name: /Ramettes de papier/ })).toContainText('Fausse');

  // Une ligne au clavier.
  await page.getByRole('button', { name: 'Écrire', exact: true }).click();
  await page.getByRole('textbox', { name: 'Écrire une ligne' }).fill('urgence est jaune');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('textbox', { name: 'Écrire une ligne' }).fill('urgence est urgente');
  await page.keyboard.press('Enter');
  await page.getByRole('combobox', { name: 'Combien de lignes doivent être vraies' }).selectOption('une');
  await expect(page.getByRole('img', { name: 'vraie pour cet essai' })).toHaveCount(1);
  await expect(page.getByRole('img', { name: 'fausse pour cet essai' })).toHaveCount(1);
  await verifier(page, 'composer');
  await capture(page, 'lignes');

  // Et si… : la réponse suit une valeur changée, sans rien écrire.
  await essai(page).getByRole('button', { name: /Ramettes de papier/ }).click();
  await essai(page).getByRole('combobox', { name: /^Urgence/ }).selectOption({ label: 'Urgente' });
  await expect(essai(page).getByRole('button', { name: /Ramettes de papier/ })).toContainText('Vraie');
  await essai(page).getByRole('button', { name: 'Reprendre les vraies valeurs' }).click();
  await expect(essai(page).getByRole('button', { name: /Ramettes de papier/ })).toContainText('Fausse');

  // Quitter sans enregistrer se demande ; annuler et refaire portent sur les gestes de la page.
  await page.getByRole('link', { name: 'La règle' }).click();
  await expect(page.getByRole('alertdialog').or(page.getByRole('dialog'))).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Annuler le dernier geste' }).click();
  await expect(page.getByRole('combobox', { name: 'Combien de lignes doivent être vraies' })).toHaveValue('toutes');
  await page.getByRole('button', { name: 'Refaire' }).click();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect.poll(async () => (await studio.api('/api/modele/element?sorte=fonctionnalite&module=achats&nom=demander-achat')).regles.map((r: any) => r.label)).toContain('Demande à surveiller');
  await expect.poll(async () => (await regle(studio, 'demandeASurveiller')).expr).toEqual({ or: [{ '>': [{ var: 'total' }, 1000000] }, { '==': [{ var: 'urgence' }, 'URGENTE'] }] });
  await page.getByRole('link', { name: 'La règle' }).click();
  await expect(page.getByRole('link', { name: 'Composer et essayer' })).toBeVisible();
});

test('une règle qui attendait un développeur se compose, et son essai devient un scénario', async ({ page, studio }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await studio.ouvrir(page, '#/modele/regles/achats/demander-achat/plafondCategorie?vue=composer');
  await expect(page.getByText(/est renseigné, alors/)).toBeVisible();
  await capture(page, 'controle');
  await essai(page).getByRole('button', { name: 'En faire un scénario' }).click();
  const d = page.getByRole('dialog', { name: 'En faire un scénario' });
  await expect(d.getByText(/crée cet enregistrement/)).toBeVisible();
  await d.getByRole('textbox').fill('Le plafond laisse passer la demande');
  await d.getByRole('button', { name: 'Créer le scénario' }).click();
  await expect(page).toHaveURL(/scenarios\/achats\/demander-achat\/le-plafond-laisse-passer/);

  await studio.ouvrir(page, '#/modele/regles/achats/demander-achat/lignesSansDoublon');
  await page.getByRole('link', { name: 'Composer sans code' }).click();
  await expect(page.getByText('Ce qu\'elle doit dire')).toBeVisible();
  await page.getByRole('button', { name: 'Les lignes de « Lignes »' }).click();
  await page.getByRole('combobox', { name: 'Combien de lignes', exact: true }).selectOption('all');
  await page.getByRole('button', { name: 'Une ligne', exact: true }).first().click();
  await choisir(page, /^Quantité/);
  await page.getByRole('combobox', { name: 'Comparaison' }).selectOption('>');
  await page.getByRole('button', { name: /^Valeur comparée/ }).click();
  await choisir(page, 'Une valeur fixe');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect.poll(async () => { const r = await regle(studio, 'lignesSansDoublon'); return [r.toImplement, r.expr]; }).toEqual([undefined, { all: [{ var: 'lignes' }, { '>': [{ var: 'quantite' }, 0] }] }]);
});

test('un tableau de décision remplit un attribut : cas oubliés, lignes inutiles, ligne qui répond', async ({ page, studio }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await studio.api('/api/saisies', undefined);
  await studio.ouvrir(page, '#/modele/objets/achats/DemandeAchat?vue=composer&calcul=justification');
  await page.getByRole('button', { name: /^Valeur : Choisir/ }).click();
  await choisir(page, /tableau de décision/);
  await page.getByRole('button', { name: 'Une colonne' }).click();
  await choisir(page, /^Urgence/);
  await page.getByRole('button', { name: 'Une colonne' }).click();
  await choisir(page, /^Total/);
  await page.getByRole('combobox', { name: 'Urgence, cas 1' }).selectOption({ label: 'Urgente' });
  await page.getByRole('button', { name: /^Résultat, cas 1/ }).click();
  await choisir(page, /texte fixe/);
  await page.getByRole('textbox', { name: 'Résultat, cas 1' }).fill('À traiter ce jour');
  await expect(page.getByRole('list', { name: 'Relecture du tableau' })).toContainText('Aucun cas ne répond pour');
  await page.getByRole('button', { name: 'Ajouter ce cas' }).first().click();
  await page.getByRole('button', { name: 'Un cas', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Relecture du tableau' })).toContainText('ne sert jamais');
  await page.getByRole('button', { name: 'Retirer le cas 3' }).click();
  await expect(page.locator('tr.est-gagnante')).toHaveCount(1);
  await expect(page.getByText('Tous les cas ont une réponse')).toBeVisible();
  await verifier(page, 'tableau de décision');
  await capture(page, 'tableau');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect.poll(async () => Object.keys((await studio.api('/api/modele/element?sorte=entite&module=achats&nom=DemandeAchat')).definition.attributes.justification.computed?.expr ?? {})).toEqual(['if']);
});

test('une contrainte se compose sur la fiche de son objet, et la page tient sur un téléphone', async ({ page, studio }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await studio.ouvrir(page, '#/modele/objets/achats/DemandeAchat');
  await page.getByRole('button', { name: 'Ajouter une contrainte' }).first().click();
  await page.getByRole('link', { name: 'Composer la contrainte' }).click();
  await page.getByRole('textbox', { name: /^Message quand la saisie est refusée/ }).fill('Le besoin est déjà passé.');
  await page.getByRole('button', { name: 'Écrire', exact: true }).click();
  await page.getByRole('textbox', { name: 'Écrire une ligne' }).fill('date du besoin est après aujourd\'hui');
  await page.getByRole('button', { name: 'Ajouter la ligne' }).click();
  await expect(essai(page).getByText('Accepté').first()).toBeVisible();
  await verifier(page, 'composer, téléphone');
  await capture(page, 'telephone');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page).toHaveURL(/#\/modele\/objets\/achats\/DemandeAchat$/);
  expect((await studio.api('/api/modele/element?sorte=entite&module=achats&nom=DemandeAchat')).definition.constraints.at(-1)).toMatchObject({ rule: 'expr', message: 'Le besoin est déjà passé.' });
});
