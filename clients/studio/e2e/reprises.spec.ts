import { expect, test, verifier } from './outils';

test.use({ projet: 'epreuve-reprise', aPart: 'reprises' });
test.describe.configure({ mode: 'serial' });

const ADRESSE = '#/modele/reprises/fournitures/demandes';
const fiche = (studio: any, nom = 'demandes') => studio.api(`/api/modele/element?sorte=reprise&module=fournitures&nom=${nom}`);
const choisir = async (page: any, zone: any, label: string, option: string | RegExp) => {
  await zone.getByRole('button', { name: new RegExp(`${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( \\(obligatoire\\))?$`) }).first().click();
  await page.getByRole('option', { name: option }).first().click();
};
const agir = async (page: any, geste: string) => { await page.getByRole('button', { name: /^Actions sur/ }).click(); await page.getByRole('menuitem', { name: geste }).click(); };

test('la fiche : une colonne par ligne, ses valeurs d\'essai, et le compte rendu du fichier', async ({ page, studio }) => {
  await studio.ouvrir(page, ADRESSE);
  const colonnes = page.getByRole('table', { name: 'Ce que remplit chaque colonne du fichier' });
  await expect(colonnes.getByRole('row', { name: /^N° registre/ })).toContainText('R-001');
  await expect(page.getByText('4 lignes : 4 à créer.')).toBeVisible();
  await expect(page.getByText('Fichiers fictifs seulement : le vrai fichier n\'entre jamais dans le studio.')).toBeVisible();
  await verifier(page, 'fiche d\'une reprise');
  await choisir(page, page, 'Fichier d\'essai', /^demandes-essai\.csv/);
  await expect(page.getByText('À corriger', { exact: true })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Lignes du fichier' }).getByRole('listitem').first()).toContainText('refusée');
  await verifier(page, 'compte rendu d\'une reprise');
  await choisir(page, page, 'Fichier d\'essai', /^demandes-motif-corrige\.csv/);
  await expect(page.getByText('l\'assistant ne le voit pas')).toBeVisible();
});

test('une colonne ignorée puis reliée, son format et la traduction de ses valeurs', async ({ page, studio }) => {
  await studio.ouvrir(page, ADRESSE);
  const colonnes = async () => (await fiche(studio)).definition.columns;
  await choisir(page, page, 'Ce que remplit « Objet »', 'Colonne ignorée');
  await expect(page.getByText('1 champ obligatoire que rien ne remplit')).toBeVisible();
  await expect(page.getByRole('table', { name: 'Ce que remplit chaque colonne du fichier' }).getByRole('row').nth(1)).toContainText('Objet');
  await choisir(page, page, 'Ce que remplit « Objet »', /^Objet/);
  await expect.poll(async () => (await colonnes()).Objet?.member).toBe('objet');
  const prix = page.getByRole('row', { name: /^Montant estimé/ });
  await prix.getByText(/^Décimales après une virgule/).click();
  await choisir(page, prix, 'Milliers séparés par', 'Rien');
  await expect.poll(async () => (await colonnes())['Montant estimé']).toEqual({ member: 'montant', decimal: ',' });
  const statut = page.getByRole('row', { name: /^Statut/ });
  await statut.getByText(/En attente → Soumise/).click();
  await choisir(page, statut, '« En attente » donne', 'Brouillon');
  await expect.poll(async () => (await colonnes()).Statut.values['En attente']).toBe('BROUILLON');
  await statut.getByRole('textbox', { name: 'Autre texte de l\'ancien outil' }).fill('Rejetée');
  await choisir(page, statut, 'Donne', 'Refusée');
  await expect.poll(async () => (await colonnes()).Statut.values['Rejetée']).toBe('REFUSEE');
});

test('valeur fixe, états, circuits, exceptions et rôles', async ({ page, studio }) => {
  await studio.ouvrir(page, ADRESSE);
  const def = async () => (await fiche(studio)).definition;
  await page.getByRole('button', { name: 'Retirer la valeur fixe de « Origine »' }).click();
  await expect.poll(async () => (await def()).constants?.origine ?? null).toBeNull();
  await page.getByRole('button', { name: 'Fixer une valeur' }).click();
  const f = page.getByRole('dialog', { name: 'Fixer une valeur' });
  await choisir(page, f, 'Champ', 'Origine');
  await choisir(page, f, 'Valeur', 'Ancien registre');
  await verifier(page, 'fixer une valeur');
  await f.getByRole('button', { name: 'Fixer', exact: true }).click();
  await expect.poll(async () => (await def()).constants?.origine).toBe('ANCIEN_REGISTRE');
  await page.getByRole('button', { name: /^Retirer Refusée/ }).click();
  await expect.poll(async () => (await def()).states.statut).not.toContain('REFUSEE');
  await choisir(page, page, 'Circuits d\'approbation en attente', 'Ne pas en ouvrir');
  await expect.poll(async () => (await def()).openCircuits ?? null).toBeNull();
  await choisir(page, page, 'Si l\'enregistrement existe déjà', /^Refuser/);
  await expect.poll(async () => (await def()).onExisting ?? 'reject').toBe('reject');
  await page.getByRole('button', { name: /^Retirer « Date du besoin »/ }).click();
  await expect.poll(async () => (await def()).exempt?.notInPast ?? []).toEqual([]);
  const motif = page.getByRole('textbox', { name: 'Corriger des enregistrements clos' });
  await motif.fill('Erreur de saisie de 2025');
  await motif.press('Control+Enter');
  await expect.poll(async () => (await def()).correctClosed?.reason).toBe('Erreur de saisie de 2025');
  await page.getByRole('combobox', { name: 'Ajouter : Rôles' }).click();
  await page.getByRole('option', { name: 'Administrateur' }).click();
  await expect.poll(async () => (await fiche(studio)).roles.find((r: any) => r.nom === 'administrateur').autorise).toBe(true);
});

test('ajouter une reprise, déposer un fichier fictif, la renommer, la supprimer', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/reprises/fournitures');
  await page.getByRole('button', { name: 'Déposer un fichier d\'essai fictif' }).click();
  const d = page.getByRole('dialog', { name: 'Déposer un fichier d\'essai fictif' });
  await d.getByLabel(/^Fichier d'essai/).setInputFiles({ name: 'categories-bis.csv', mimeType: 'text/csv', buffer: Buffer.from('Code;Nom\nPAP;Papeterie\n') });
  await expect(d.getByText('Fichier contrôlé.')).toBeVisible();
  await verifier(page, 'déposer un fichier d\'essai');
  await d.getByRole('button', { name: 'Déposer' }).click();
  await expect(page.getByText(/^categories-bis\.csv/)).toBeVisible();
  await page.getByRole('button', { name: 'Ajouter une reprise', exact: true }).first().click();
  const f = page.getByRole('dialog', { name: 'Ajouter une reprise' });
  await f.getByRole('textbox', { name: /^Nom/ }).fill('Catégories à jour');
  await choisir(page, f, 'Objet qu\'elle remplit', /^Catégorie/);
  await f.getByRole('button', { name: 'Ajouter la reprise' }).click();
  await expect(page).toHaveURL(/categories-a-jour$/);
  await choisir(page, page, 'Fichier d\'essai', /^categories-bis\.csv/);
  await choisir(page, page, 'Ce que remplit « Code »', /^Code/);
  await expect.poll(async () => (await fiche(studio, 'categories-a-jour')).definition.columns?.Code?.member).toBe('code');
  await agir(page, 'Changer le nom technique…');
  await page.getByRole('textbox', { name: /Nom technique/ }).fill('categories-bis');
  await page.getByRole('button', { name: 'Voir ce qui change' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Renommer' }).click();
  await expect(page).toHaveURL(/categories-bis$/);
  await agir(page, 'Supprimer…');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect(page).toHaveURL(/reprises\/fournitures$/);
});
