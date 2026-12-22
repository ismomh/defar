// Outils des parcours de bout en bout : données remises à zéro avant chaque parcours, console du
// navigateur surveillée (aucune erreur ni avertissement n'est toléré), gestes courants.
import { readFile } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test as base, type Locator, type Page } from '@playwright/test';

export { expect };

export const test = base.extend<{ console: string[] }>({
  console: [async ({ page, request }, use) => {
    const reponse = await request.post('/api/essai/reinitialiser', { data: {} });
    expect(reponse.ok()).toBeTruthy();
    const messages: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') messages.push(`[${m.type()}] ${m.text()} (${m.location().url})`);
    });
    page.on('pageerror', (e) => messages.push(`[exception] ${e.message}`));
    await use(messages);
    expect(messages, 'console du navigateur : aucune erreur ni avertissement').toEqual([]);
  }, { auto: true }],
});

/** Ouvre l'application et choisit un persona sur l'écran de connexion. */
export async function connecter(page: Page, persona: string, adresse = '/'): Promise<void> {
  await page.goto(adresse);
  await page.locator(`[data-persona="${persona}"]`).click();
  // Sur un écran étroit, le menu est replié : c'est son bouton qui paraît.
  await expect(page.getByRole('navigation', { name: 'Menu principal' }).or(page.getByRole('button', { name: 'Afficher le menu' }))).toBeVisible();
}

/** Change de persona par la barre du mode essai. */
export async function changerDePersona(page: Page, nom: string): Promise<void> {
  await page.getByRole('combobox', { name: 'Persona courant' }).click();
  await page.locator('.ant-select-dropdown:visible').getByText(nom, { exact: false }).click();
  await expect(page.getByRole('button', { name: `Compte de ${nom}` })).toBeVisible();
}

/** Bloc d'un champ (libellé, saisie, aide, erreur) d'après son bind. */
export const champ = (page: Page | Locator, bind: string): Locator => page.locator(`.df-champ[data-champ="${bind}"]`);

/** Saisit une date-heure (« 11/01/2027 09:00 ») dans le champ lié. */
export async function saisirDateHeure(page: Page, bind: string, valeur: string): Promise<void> {
  const saisie = champ(page, bind).locator('input');
  await saisie.click();
  await saisie.fill(valeur);
  await saisie.press('Enter');
  await expect(saisie).toHaveValue(valeur);
}

/** Choisit un enregistrement lié dans la liste à recherche distante du champ. */
export async function choisirLien(page: Page, bind: string, recherche: string, libelle: string): Promise<void> {
  const saisie = champ(page, bind).locator('input');
  await saisie.click();
  await saisie.fill(recherche);
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: libelle }).first().click();
  await expect(champ(page, bind)).toContainText(libelle);
}

/** Message passager (succès, erreur) affiché en haut de la page. */
export const message = (page: Page, texte: string | RegExp): Locator => page.locator('.ant-message-notice').filter({ hasText: texte }).last();

/** Lignes du tableau de données (sans la ligne de mesure d'Ant Design). */
export const lignes = (page: Page | Locator): Locator => page.locator('.df-tableau tbody tr.ant-table-row');

/** Entrée du menu principal. */
export const menu = (page: Page, libelle: string): Locator => page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: libelle, exact: true });

/** Fiche ouverte à côté de sa liste. */
export const panneau = (page: Page): Locator => page.getByRole('complementary', { name: /^Fiche/ });

/** Pose un filtre d'une liste : attribut, puis valeur dans l'éditeur de sa pastille (opérateur proposé d'office). */
export async function filtrer(page: Page, attribut: string, valeur: string, recherche?: string): Promise<void> {
  await page.getByRole('button', { name: /^Filtrer/ }).click();
  await page.getByRole('menuitem', { name: attribut, exact: true }).click();
  const saisie = page.getByRole('combobox', { name: `Valeur du filtre ${attribut}` });
  await saisie.click();
  if (recherche) await saisie.fill(recherche);
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: valeur }).click();
  await page.getByRole('dialog', { name: `Filtre ${attribut}` }).getByRole('button', { name: 'Fermer' }).click();
}

/** Exporte par le menu du bouton, et rend le fichier téléchargé avec son nom. */
export async function exporter(page: Page, bouton: string, format: 'Excel (.xlsx)' | 'CSV (.csv)'): Promise<{ nom: string; octets: Buffer; requete: URLSearchParams }> {
  await page.getByRole('button', { name: bouton }).click();
  const demande = page.waitForRequest((r) => /\/api\/screens\/[^/]+\/[^/]+\/export\?/.test(r.url()));
  const telechargement = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: format }).click();
  const fichier = await telechargement;
  return { nom: fichier.suggestedFilename(), octets: await readFile(await fichier.path()), requete: new URL((await demande).url()).searchParams };
}

/** Aucune violation WCAG 2.1 A ou AA relevée par axe sur la page, ou dans la seule partie donnée (sélecteur). */
export async function verifierAccessibilite(page: Page, dans?: string): Promise<void> {
  // Un fondu en cours n'a pas les couleurs qu'on lira : on attend sa fin (pas celle d'une animation sans fin).
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().endTime === Infinity));
  const axe = new AxeBuilder({ page });
  const { violations } = await (dans ? axe.include(dans) : axe).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id} : ${n.target.join(' ')} — ${n.failureSummary ?? v.help}`)), 'accessibilité (axe)').toEqual([]);
}
