// Assistant multi-étapes (modèle d'écran wizard, docs/conception-calendrier-assistant.md) : la demande
// d'achat de suivi-achats, saisie étape par étape. « Suivant » fait valider l'étape par le serveur ; l'étape
// Devis n'apparaît qu'à partir de 1 000 000 F CFA ; le récapitulatif relit les saisies ; « Soumettre » crée
// la demande et la soumet en une seule écriture, ou rien n'est créé.
import type { Locator, Page } from '@playwright/test';
import { champ, choisirLien, connecter, expect, menu, message, test } from './outils';

const assistant = (page: Page): Locator => page.locator('.df-assistant');
const titreDEtape = (page: Page): Locator => assistant(page).locator('h2.df-assistant-titre');
const etapes = (page: Page): Locator => assistant(page).getByRole('navigation', { name: 'Étapes' }).locator('li');
const suivant = (page: Page): Locator => assistant(page).getByRole('button', { name: 'Suivant' });

async function saisirDate(page: Page, bind: string, valeur: string): Promise<void> {
  const saisie = champ(page, bind).locator('input');
  await saisie.click();
  await saisie.fill(valeur);
  await saisie.press('Enter');
  await expect(saisie).toHaveValue(valeur);
}

async function ouvrirLAssistant(page: Page): Promise<void> {
  await connecter(page, 'awa');
  // À 390 px, le menu est replié : la liste s'ouvre par son adresse.
  if ((page.viewportSize()?.width ?? 1280) < 576) await page.goto('/e/achats/demande-list');
  else await menu(page, 'Mes demandes').click();
  await page.getByRole('button', { name: 'Nouvelle demande' }).click();
  await expect(page).toHaveURL(/\/e\/achats\/demande-assistant\/nouveau/);
  await expect(titreDEtape(page)).toHaveText('Étape 1 sur 4 : Besoin');
}

async function remplirLeBesoin(page: Page, objet: string, dateBesoin: string): Promise<void> {
  await champ(page, 'objet').locator('input').fill(objet);
  await choisirLien(page, 'categorie', 'Mob', 'Mobilier de bureau');
  await saisirDate(page, 'dateBesoin', dateBesoin);
}

async function ajouterUneLigne(page: Page, designation: string, quantite: string, prix: string): Promise<void> {
  const tableau = page.locator('.df-composition');
  await tableau.getByRole('button', { name: 'Ajouter une ligne' }).click();
  const n = await tableau.locator('tbody tr.ant-table-row').count();
  await tableau.getByRole('textbox', { name: `Désignation, ligne ${n}` }).fill(designation);
  await tableau.getByRole('spinbutton', { name: `Quantité, ligne ${n}` }).fill(quantite);
  await tableau.getByRole('spinbutton', { name: `Prix unitaire, ligne ${n}` }).fill(prix);
}

test('l\'assistant vérifie chaque étape, saute l\'étape inutile, relit les saisies et soumet d\'un seul geste', async ({ page }) => {
  await ouvrirLAssistant(page);
  await expect(page).toHaveTitle(/^Étape 1 sur 4 — Besoin — Nouvelle demande d'achat — /);
  await expect(etapes(page)).toHaveText(['1Besoin', '2Lignes', '3Devis (non nécessaire)', '4Récapitulatif']);
  await expect(etapes(page).first().locator('button')).toHaveAttribute('aria-current', 'step');
  // Les boutons qui écrivent n'apparaissent qu'à la dernière étape.
  await expect(assistant(page).getByRole('button', { name: 'Soumettre la demande' })).toHaveCount(0);
  await expect(assistant(page).getByRole('button', { name: 'Abandonner' })).toBeVisible();

  // Étape refusée : l'erreur est sur son champ, qui prend le focus ; on reste à l'étape 1.
  const verification = page.waitForResponse((r) => r.url().includes('/api/screens/achats/demande-assistant/validate?step=1'));
  await suivant(page).click();
  expect((await verification).status()).toBe(200);
  await expect(champ(page, 'objet')).toContainText('« Objet » est obligatoire');
  await expect(champ(page, 'objet').locator('input')).toBeFocused();
  await expect(assistant(page)).toHaveAttribute('data-etape', '1');

  await remplirLeBesoin(page, 'Fauteuils ergonomiques', '01/02/2027');
  await suivant(page).click();
  await expect(titreDEtape(page)).toHaveText('Étape 2 sur 4 : Lignes');
  await expect(titreDEtape(page)).toBeFocused();
  await expect(page).toHaveURL(/etape=2/);

  // 5 × 250 000 = 1 250 000 F CFA : l'étape Devis devient nécessaire.
  await ajouterUneLigne(page, 'Fauteuil', '5', '250000');
  await expect(etapes(page).nth(2)).toHaveText('3Devis');
  await suivant(page).click();
  await expect(titreDEtape(page)).toHaveText('Étape 3 sur 4 : Devis');

  // Retour aux lignes : 2 fauteuils, l'étape Devis redevient inutile et est sautée.
  await assistant(page).getByRole('button', { name: 'Précédent' }).click();
  await expect(titreDEtape(page)).toHaveText('Étape 2 sur 4 : Lignes');
  await page.locator('.df-composition').getByRole('spinbutton', { name: 'Quantité, ligne 1' }).fill('2');
  await expect(etapes(page).nth(2)).toHaveText('3Devis (non nécessaire)');
  await suivant(page).click();
  await expect(titreDEtape(page)).toHaveText('Étape 4 sur 4 : Récapitulatif');

  // Récapitulatif : les saisies relues, chacune avec un lien vers son étape.
  await expect(champ(page, 'objet')).toContainText('Fauteuils ergonomiques');
  await expect(champ(page, 'categorie')).toContainText('Mobilier de bureau');
  // Un attribut calculé n'a pas de lien « Modifier » : il ne se saisit à aucune étape.
  await expect(champ(page, 'total').getByRole('button', { name: /^Modifier/ })).toHaveCount(0);
  await champ(page, 'objet').getByRole('button', { name: 'Modifier objet (étape 1)' }).click();
  await expect(titreDEtape(page)).toHaveText('Étape 1 sur 4 : Besoin');
  await expect(champ(page, 'objet').locator('input')).toHaveValue('Fauteuils ergonomiques');
  // Le bouton Précédent du navigateur revient à l'étape d'avant.
  await page.goBack();
  await expect(titreDEtape(page)).toHaveText('Étape 4 sur 4 : Récapitulatif');

  const creation = page.waitForResponse((r) => r.request().method() === 'POST' && /\/api\/data\/achats\/DemandeAchat\?transition=soumettre$/.test(r.url()));
  await assistant(page).getByRole('button', { name: 'Soumettre la demande' }).click();
  expect((await creation).status()).toBe(201);
  await expect(message(page, /c'est fait\. Décision attendue de/)).toBeVisible();
  await expect(page).toHaveURL(/\/e\/achats\/demande-[a-z-]+\/[0-9a-f-]{36}$/);
  await expect(page.locator('.df-champ-titre .df-etat')).toHaveText('Soumise');
});

test('une demande qui n\'est pas soumissible est refusée à la fin : rien n\'est créé', async ({ page, console: messages }) => {
  await ouvrirLAssistant(page);
  // Trois jours ouvrés avant le besoin, sans urgence : la garde de la soumission refuse.
  await remplirLeBesoin(page, 'Imprimante de secours', '07/01/2027');
  await suivant(page).click();
  await ajouterUneLigne(page, 'Imprimante', '1', '250000');
  await suivant(page).click();
  await expect(titreDEtape(page)).toHaveText('Étape 4 sur 4 : Récapitulatif');
  let cree = false;
  page.on('response', (r) => { if (r.request().method() === 'POST' && /\/api\/data\/achats\/DemandeAchat(\?|$)/.test(r.url()) && r.status() === 201) cree = true; });
  await assistant(page).getByRole('button', { name: 'Soumettre la demande' }).click();
  await expect(page.locator('.ant-alert-error').filter({ hasText: /jours ouvrés|soumi/i }).first()).toBeVisible();
  await expect(page).toHaveURL(/\/demande-assistant\/nouveau/);
  expect(cree).toBe(false);
  // Le navigateur consigne lui-même le refus de la garde (409) : c'est la seule ligne admise.
  expect(messages.filter((m) => !m.includes('status of 409'))).toEqual([]);
  messages.length = 0;
});

test('à 390 px, l\'assistant tient dans l\'écran : en-tête compact, pied de page pleine largeur', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ouvrirLAssistant(page);
  await expect(assistant(page).locator('.df-assistant-compact')).toBeVisible();
  await expect(assistant(page).locator('.df-assistant-compact')).toContainText('Étape 1 sur 4 : Besoin');
  await expect(suivant(page)).toBeVisible();
  const defilement = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(defilement).toBeLessThanOrEqual(0);
});
