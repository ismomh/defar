import { join } from 'node:path';
import { expect, test, verifier } from './outils';

test.use({ projet: 'epreuve-documents', aPart: 'documents' });
test.describe.configure({ mode: 'serial' });

const ADRESSE = '#/modele/documents/materiel/bon-de-sortie';
const fiche = (studio: any, nom = 'bon-de-sortie') => studio.api(`/api/modele/element?sorte=document&module=materiel&nom=${nom}`);
/** Choix dans une liste, courte (bouton) ou longue (on y tape). */
const choisir = async (page: any, zone: any, label: string, option: string) => {
  const champ = zone.getByRole('combobox', { name: label });
  await expect(zone.getByLabel(label).first()).toBeAttached();
  if (await champ.count()) { await champ.click(); await champ.fill(option); } else await zone.getByRole('button', { name: new RegExp(`${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( \\(obligatoire\\))?$`) }).click();
  await page.getByRole('option', { name: option, exact: true }).first().click();
};

test('la fiche : un champ par ligne, ce qu\'il montre et ce que cela donne à l\'aperçu', async ({ page, studio }) => {
  await studio.ouvrir(page, ADRESSE);
  const champs = page.getByRole('table', { name: 'Ce que montre chaque champ du gabarit' });
  await expect(champs.getByRole('row')).toHaveCount(23);
  await expect(champs.getByRole('row', { name: /^demandeur/ })).toContainText('Awa Diop');
  await verifier(page, 'fiche d\'un document');
  // Un autre scénario : les valeurs suivent.
  await choisir(page, page, 'Aperçu à la fin du scénario', 'Une demande saisie avec ses valeurs par défaut : quantité 1, case « Urgent » décochée, priorité normale');
  await expect(champs.getByRole('row', { name: /^demandeur/ })).toContainText('Mariama');
  await expect(page.getByRole('link', { name: 'Télécharger le PDF de l\'aperçu' })).toHaveAttribute('href', /format=pdf/);
});

test('une liste ouverte tient quand la page bouge sous elle, et se ferme quand on le veut', async ({ page, studio }) => {
  await studio.ouvrir(page, ADRESSE);
  await expect(page.getByRole('link', { name: 'Télécharger le PDF de l\'aperçu' })).toBeVisible();
  const champ = page.getByRole('combobox', { name: 'Ce que montre « motif »' });
  const option = page.getByRole('option', { name: 'Laissé vide', exact: true });
  const defiler = () => champ.evaluate((x: HTMLElement) => { for (let p = x.parentElement; p; p = p.parentElement) if (p.scrollHeight > p.clientHeight + 40 && getComputedStyle(p).overflowY !== 'visible') { p.scrollTop += 30; return true; } return false; });
  await champ.click();
  await champ.fill('Laissé');
  await expect(option).toBeVisible();
  expect(await defiler()).toBe(true);
  await page.waitForTimeout(300);
  await expect(champ).toHaveValue('Laissé');
  await expect(option).toBeVisible();
  // Échap ferme pour de bon et rend la valeur d'avant.
  await champ.press('Escape');
  await page.waitForTimeout(300);
  await expect(option).toBeHidden();
  await expect(champ).toHaveValue('Motif');
  // Un clic ailleurs aussi.
  await champ.click();
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.mouse.click(5, 400);
  await page.waitForTimeout(300);
  await expect(page.getByRole('listbox')).toBeHidden();
});

test('un champ délié passe en tête, puis se laisse vide ou se lie', async ({ page, studio }) => {
  await studio.ouvrir(page, ADRESSE);
  // Les valeurs de l'aperçu arrivent après la fiche : une liste ouverte avant elles se refermerait en se décalant.
  await expect(page.getByRole('link', { name: 'Télécharger le PDF de l\'aperçu' })).toBeVisible();
  const montre = 'Ce que montre « motif »';
  const source = async () => { const d = await fiche(studio); return [d.inventaire.find((c: any) => c.nom === 'motif').etat, d.correspondance.find((c: any) => c.champ === 'motif')?.source ?? null]; };
  await choisir(page, page, montre, 'À lier');
  await expect(page.getByText('1 champ à lier')).toBeVisible();
  await expect(page.getByRole('table', { name: 'Ce que montre chaque champ du gabarit' }).getByRole('row').nth(1)).toContainText('motif');
  await verifier(page, 'champ à lier');
  await choisir(page, page, montre, 'Laissé vide');
  await expect.poll(source).toEqual(['vide', null]);
  // Le champ répondu reprend sa place dans le tableau : attendre la fiche redessinée.
  await expect(page.getByRole('combobox', { name: montre })).toHaveValue('Laissé vide');
  await expect(page.getByText('1 champ à lier')).toBeHidden();
  await choisir(page, page, montre, 'Issue de « Visa du magasin (Visas de la sortie) »');
  await expect.poll(source).toEqual(['lie', { step: 'visas.magasin', show: 'outcome' }]);
});

test('des lignes répétées : une colonne, puis la liste entière', async ({ page, studio }) => {
  await studio.ouvrir(page, ADRESSE);
  const rangees = async () => (await fiche(studio)).definition.rows?.complements ?? null;
  await choisir(page, page, 'Ce que montre la colonne « fragile »', 'À lier');
  await expect.poll(async () => Object.keys((await rangees()).fields)).toEqual(['equipement', 'quantite']);
  await expect(page.getByText('complements, fragile')).toBeVisible();
  await choisir(page, page, 'Montrent la liste', 'Aucune liste');
  await expect.poll(rangees).toBeNull();
  await choisir(page, page, 'Montrent la liste', 'Équipements complémentaires (10 lignes au plus)');
  await expect(page.getByText("L'approbation s'ouvre dès que l'aperçu se remplit.")).toBeVisible();
  for (const [colonne, source] of [['equipement', 'Équipement › Libellé'], ['quantite', 'Quantité'], ['fragile', 'Fragile']]) await choisir(page, page, `Ce que montre la colonne « ${colonne} »`, source!);
  await expect.poll(async () => (await rangees())?.fields).toEqual({ equipement: { value: 'equipement.libelle' }, quantite: { value: 'quantite' }, fragile: { value: 'fragile' } });
});

test('qui l\'obtient, quand il est produit, et ce qui l\'approuve', async ({ page, studio }) => {
  await studio.ouvrir(page, ADRESSE);
  await page.getByRole('button', { name: /^Retirer Demandeur/ }).click();
  await expect.poll(async () => (await fiche(studio)).roles.find((r: any) => r.nom === 'demandeur').autorise).toBe(false);
  // Awa, à qui l'aperçu se montre, n'y a plus droit : la page le dit.
  await expect(page.getByText("L'approbation s'ouvre dès que l'aperçu se remplit.")).toBeVisible();
  const roles = page.getByRole('combobox', { name: 'Ajouter : Rôles' });
  await roles.click();
  await page.getByRole('option', { name: 'Demandeur' }).click();
  await expect.poll(async () => (await fiche(studio)).roles.find((r: any) => r.nom === 'demandeur').autorise).toBe(true);
  await page.getByRole('button', { name: 'Ne plus produire à « Valider »' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Ne plus produire' }).click();
  await expect.poll(async () => (await fiche(studio)).productions.length).toBe(0);
  await page.getByRole('button', { name: 'Produire à une transition' }).click();
  const f = page.getByRole('dialog', { name: 'Produire le document à une transition' });
  await choisir(page, f, 'Quand cette transition est faite', 'Valider');
  await f.getByRole('button', { name: 'Produire à cette transition' }).click();
  await expect.poll(async () => (await fiche(studio)).productions.map((p: any) => [p.transition, p.attribut])).toEqual([['valider', 'bonSigne']]);
  // Sans nom, rien n'est approuvé.
  await expect(page.getByText('À approuver de nouveau')).toBeVisible();
  const approuver = page.getByRole('button', { name: 'Approuver de nouveau' });
  await approuver.click();
  await expect(page.getByText('Indiquez votre nom')).toBeVisible();
  await page.getByRole('textbox', { name: 'Votre nom' }).fill('Analyste fictive');
  await approuver.click();
  await expect(page.getByText('par Analyste fictive')).toBeVisible();
  expect((await fiche(studio)).approbation).toMatchObject({ etat: 'approuve', par: 'Analyste fictive' });
});

test('ajouter un document en déposant son gabarit, remplacer ce gabarit, supprimer', async ({ page, studio }) => {
  const pdf = join(studio.dossier, 'modules/materiel/templates/bon-de-sortie.pdf');
  await studio.ouvrir(page, '#/modele/documents/materiel');
  await page.getByRole('button', { name: 'Ajouter un document', exact: true }).first().click();
  const f = page.getByRole('dialog', { name: 'Ajouter un document' });
  await f.getByRole('textbox', { name: /^Nom/ }).fill('Attestation de prêt');
  await choisir(page, f, 'Rempli depuis l\'objet', 'Demande de sortie');
  await choisir(page, f, 'Gabarit', 'Déposer un nouveau gabarit');
  await f.getByLabel(/^Fichier/).setInputFiles({ name: 'faux.pdf', mimeType: 'application/pdf', buffer: Buffer.from('pas un pdf') });
  await expect(f.getByRole('alert')).toBeVisible();
  await verifier(page, 'ajouter un document');
  const { readFileSync } = await import('node:fs');
  await f.getByLabel(/^Fichier/).setInputFiles({ name: 'attestation.pdf', mimeType: 'application/pdf', buffer: readFileSync(pdf) });
  await expect(f.getByText('Fichier contrôlé.')).toBeVisible();
  await f.getByRole('button', { name: 'Ajouter le document' }).click();
  await expect(page).toHaveURL(/attestation-de-pret$/);
  await expect(page.getByText(/^\d+ champs à lier$/)).toBeVisible();
  expect((await fiche(studio, 'attestation-de-pret')).gabarit.nom).toBe('templates/attestation.pdf');
  await page.getByRole('textbox', { name: 'Nom du document' }).fill('Attestation');
  await page.getByRole('textbox', { name: 'Nom du document' }).press('Enter');
  await expect.poll(async () => (await fiche(studio, 'attestation-de-pret')).label).toBe('Attestation');
  await page.getByRole('button', { name: /^Actions sur/ }).click();
  await page.getByRole('menuitem', { name: 'Remplacer le gabarit…' }).click();
  const r = page.getByRole('dialog', { name: 'Remplacer le gabarit' });
  await r.getByLabel(/^Nouveau gabarit/).setInputFiles({ name: 'autre.pdf', mimeType: 'application/pdf', buffer: Buffer.concat([readFileSync(pdf), Buffer.from('\n')]) });
  await expect(r.getByText('Fichier contrôlé.')).toBeVisible();
  const avant = (await fiche(studio, 'attestation-de-pret')).gabarit.empreinte;
  await r.getByRole('button', { name: 'Remplacer' }).click();
  await expect(r).toBeHidden();
  const apres = (await fiche(studio, 'attestation-de-pret')).gabarit;
  expect(apres.nom).toBe('templates/attestation.pdf');
  expect(apres.empreinte).not.toBe(avant);
  await page.getByRole('button', { name: /^Actions sur/ }).click();
  await page.getByRole('menuitem', { name: 'Supprimer…' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect(page).toHaveURL(/documents\/materiel$/);
  await expect(page.getByRole('heading', { name: /Gabarits inutilisés/ })).toBeVisible();
});
