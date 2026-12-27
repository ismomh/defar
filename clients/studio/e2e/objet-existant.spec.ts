// Créer un objet depuis un tableau collé, un fichier, ou un formulaire PDF à champs, jusqu'à la proposition acceptée.
import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { creerGabaritFictif } from '../../../src/pdf/pont.js';
import { ecrireXlsx } from '../../../src/tableur/ecrire-xlsx.js';
import { expect, test, verifier } from './outils';

test.use({ aPart: 'objet-existant' });
test.describe.configure({ mode: 'serial' });

const TABLEAU = ['N° inventaire\tDésignation\tCatégorie\tSalle\tAcheté le\tValeur (FCFA)\tEn panne\tObs.',
  ...Array.from({ length: 14 }, (_, i) => [`EQ-${1000 + i}`, `Appareil ${i}`, ['Vidéo', 'Son', 'Mobilier'][i % 3], i % 5 ? 'Baobab' : '', `${String(10 + i).padStart(2, '0')}/03/2025`, `${450 + i} 000`, i % 4 ? 'non' : 'oui', i ? '' : 'Le récepteur s\'éteint. '.repeat(8)].join('\t'))].join('\n');
/** La page dans les deux thèmes et trois largeurs : accessible, sans débordement. */
async function voir(page: Page, nom: string) {
  for (const [largeur, theme] of [[1360, 'light'], [1024, 'dark'], [390, 'light']] as const) {
    await page.setViewportSize({ width: largeur, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await verifier(page, `${nom} ${largeur} ${theme}`);
    if (process.env.DEFAR_CAPTURES) { mkdirSync(process.env.DEFAR_CAPTURES, { recursive: true }); await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/${nom}-${largeur}.png` }); }
  }
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.emulateMedia({ colorScheme: 'light' });
}

test('un tableau collé devient un objet, avec ses écrans', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/objets/reservations');
  await page.getByRole('button', { name: 'Actions sur « Objets gérés »' }).first().click();
  await page.getByRole('menuitem', { name: 'Créer un objet depuis un tableau' }).click();
  await page.getByLabel('Cellules collées').fill(TABLEAU);
  await voir(page, 'existant-coller');
  await page.getByRole('button', { name: 'Lire le tableau' }).click();
  await expect(page.getByRole('heading', { name: 'Vérifier les colonnes' })).toBeVisible();
  await expect(page.getByText('8 colonnes et 14 lignes lues.')).toBeVisible();
  const effet = page.getByRole('region', { name: 'Ce que la proposition contiendra' });
  await expect(effet).toContainText('3 hypothèses');
  // Sans nom d'objet, rien ne part.
  await page.getByRole('button', { name: 'Préparer la proposition' }).click();
  await expect(page.getByLabel('Une ligne décrit')).toBeFocused();
  await page.getByLabel('Une ligne décrit').fill('Équipement');
  // Une devinette corrigée n'en est plus une ; une colonne écartée non plus.
  await page.getByRole('button', { name: /Sorte de « Observations »/ }).click();
  await page.getByRole('option', { name: 'Texte', exact: true }).click();
  await expect(effet).toContainText('2 hypothèses');
  await page.getByRole('row', { name: /En panne/ }).getByText('En panne', { exact: true }).first().click();
  await expect(page.getByText('7 colonnes sur 8. Rien n\'est encore écrit.')).toBeVisible();
  await page.getByLabel('Choix, un par ligne').fill('Vidéo\nSon\nMobilier\nInformatique');
  await voir(page, 'existant-tableau');
  await page.getByRole('button', { name: 'Préparer la proposition' }).click();
  await expect(page).toHaveURL(/#\/propositions\/p\d+$/);
  await expect(page.getByText('Créer « Équipement » depuis un tableau').first()).toBeVisible();
  await page.getByRole('button', { name: 'Tout garder' }).click();
  await page.getByRole('button', { name: 'Ajouter au brouillon' }).click();
  await expect.poll(async () => { try { return Object.keys((await studio.api('/api/modele/element?sorte=entite&module=reservations&nom=Equipement')).definition.attributes); } catch { return null; } }).toEqual(['numeroDInventaire', 'designation', 'categorie', 'acheteLe', 'valeur', 'observations']);
});

test('un classeur à deux feuilles : on choisit la feuille', async ({ page, studio }) => {
  const classeur = ecrireXlsx({ columns: [{ key: 'n', label: 'Nom', type: 'text' }, { key: 'd', label: 'Date de sortie', type: 'date' }], rows: [['Perceuse', '2025-03-12']] }, [['Écran', 'Essai']]);
  await studio.ouvrir(page, '#/modele/objets/reservations?depuis=tableau');
  await page.getByLabel('Ou un fichier').setInputFiles({ name: 'outils-pretes.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from(classeur) });
  await expect(page.getByText('Choisi : outils-pretes.xlsx.')).toBeVisible();
  await page.getByRole('button', { name: 'Lire le tableau' }).click();
  await expect(page.getByLabel('Une ligne décrit')).toHaveValue('Outils pretes');
  await expect(page.locator('.bloc-lu li', { hasText: 'Date de sortie' })).toContainText(/date$/);
  await page.getByRole('button', { name: /Feuille/ }).click();
  await page.getByRole('option', { name: 'À propos' }).click();
  await expect(page.getByLabel('Nom à l\'écran de « Écran »')).toHaveValue('Écran');
  // Revenir garde le fichier ; quitter la page demande avant de perdre la lecture.
  await page.getByRole('link', { name: 'Accueil' }).click();
  await expect(page.getByRole('alertdialog').or(page.getByRole('dialog'))).toContainText('Objet lu dans le tableau');
});

test('un formulaire PDF devient un objet et un document à remplir', async ({ page, studio }) => {
  const pdf = creerGabaritFictif({ titre: 'Demande de travaux', pages: [{ lignes: [
    { libelle: 'Référence', champ: { name: 'ref_demande', type: 'text' } }, { libelle: 'Demandeur', champ: { name: 'nom_demandeur', type: 'text' } },
    { libelle: 'Date', champ: { name: 'date_besoin', type: 'text' } }, { libelle: 'Travaux', champ: { name: 'type_travaux', type: 'dropdown', options: ['Électricité', 'Peinture'] } },
    { libelle: 'Motif', champ: { name: 'motif', type: 'text', multiline: true } }, { libelle: 'Urgent', champ: { name: 'urgent', type: 'checkbox' } },
    { libelle: 'Visa', champ: { name: 'visa_chef', type: 'button' } },
  ] }] });
  const deposer = (name: string, buffer: Uint8Array) => page.getByLabel(/^Formulaire/).setInputFiles({ name, mimeType: 'application/pdf', buffer: Buffer.from(buffer) });
  await studio.ouvrir(page, '#/modele/objets/reservations?depuis=formulaire');
  await deposer('rien.pdf', creerGabaritFictif({ titre: 'Rien', pages: [{ lignes: [] }] }));
  await expect(page.getByText('Fichier contrôlé.')).toBeVisible();
  await page.getByRole('button', { name: 'Lire le formulaire' }).click();
  await expect(page.getByText('Ce PDF n\'a aucun champ à remplir')).toBeVisible();
  await voir(page, 'existant-sans-champ');
  await deposer('demande-de-travaux.pdf', pdf);
  await expect(page.getByText('Fichier contrôlé.')).toBeVisible();
  await page.getByRole('button', { name: 'Lire le formulaire' }).click();
  await expect(page.getByRole('heading', { name: 'Vérifier les champs du formulaire' })).toBeVisible();
  await expect(page.getByLabel('Ce formulaire décrit')).toHaveValue('Demande de travaux');
  await expect(page.getByRole('img', { name: /Plan de la page 1 : 7 champs/ })).toBeVisible();
  await voir(page, 'existant-formulaire');
  await page.getByRole('button', { name: 'Préparer la proposition' }).click();
  await expect(page).toHaveURL(/#\/propositions\/p\d+$/);
  await expect(page.getByText('Créer « Demande de travaux » depuis un formulaire PDF').first()).toBeVisible();
  await voir(page, 'existant-proposition');
});
