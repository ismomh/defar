// Ce qui entoure chaque page : barre, menu, recherche, flux, saisie qui ne se perd pas, annulation, essai.
import type { Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { expect, test, verifier } from './outils';

test.use({ projet: 'suivi-achats', aPart: 'cadre' });

const photo = async (page: Page, nom: string) => { const d = process.env.DEFAR_CAPTURES; if (d) { mkdirSync(d, { recursive: true }); await page.screenshot({ path: `${d}/${nom}.png` }); } };
const FICHE = '#/modele/objets/achats/DemandeAchat';
const description = (page: Page) => page.getByRole('textbox', { name: /^Description/ }).first();
const enregistre = (page: Page) => page.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.ok());

test('chercher au clavier, voir toute une sorte, ouvrir', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press('/');
  const champ = page.getByRole('combobox', { name: /Chercher un élément/ });
  await expect(champ).toBeFocused();
  await champ.fill('demande');
  const boite = page.getByRole('dialog', { name: 'Chercher ou agir' });
  const reste = boite.getByRole('option', { name: /^Voir les \d+$/ }).first();
  const total = Number(/\d+/.exec((await reste.textContent())!)![0]);
  await verifier(page, 'recherche');
  await reste.click();
  await expect(champ).toBeFocused();
  await expect(boite.getByRole('group')).toHaveCount(1);
  await expect(boite.getByRole('option')).toHaveCount(total);
  await boite.getByRole('button', { name: /chercher partout/ }).click();
  await expect(boite.getByRole('group').nth(1)).toBeVisible();
  await champ.fill('demande d\'achat');
  const options = boite.getByRole('option');
  await expect(options.first()).toContainText('Demande d\'achat');
  await champ.press('ArrowDown');
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
  await champ.press('ArrowUp');
  await champ.press('Enter');
  await expect(page).toHaveURL(new RegExp(`${FICHE}$`));
  await page.keyboard.press('Control+k');
  await expect(champ).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(boite).toBeHidden();
});

test('replier le menu reste choisi ; sur téléphone il s\'ouvre par-dessus', async ({ page, studio }) => {
  await studio.ouvrir(page, FICHE);
  const menu = page.getByRole('navigation', { name: 'Studio' });
  const largeur = () => page.locator('.cadre-menu').evaluate((x) => x.getBoundingClientRect().width);
  await page.getByRole('button', { name: 'Replier le menu' }).click();
  expect(await largeur()).toBe(60);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Déplier le menu' })).toBeVisible();
  // Une colonne d'icônes : chacune garde son nom, montré au survol, et mène à sa page.
  expect(await largeur()).toBe(60);
  await expect(menu.getByRole('link', { name: 'Objets gérés' })).toHaveAttribute('aria-current', 'page');
  await page.mouse.click(700, 400);
  await menu.getByRole('link', { name: 'Écrans', exact: true }).hover();
  await expect(page.getByRole('tooltip', { name: 'Écrans' })).toBeVisible();
  await photo(page, 'menu-replie');
  await verifier(page, 'menu replié');
  await menu.getByRole('link', { name: 'Écrans', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Écrans' })).toBeVisible();
  await page.keyboard.press('Control+\\');
  expect(await largeur()).toBe(216);
  await page.keyboard.press('Control+\\');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: 'Déplier le menu' })).toBeHidden();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await menu.getByRole('link', { name: 'Écrans', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Écrans' })).toBeVisible();
  await expect(menu).toBeHidden();
  await verifier(page, 'menu replié, téléphone');
});

test('un changement venu d\'ailleurs se montre seul, sans toucher à ce qui s\'écrit', async ({ page, browser, studio }) => {
  await studio.ouvrir(page, FICHE);
  const autre = await (await browser.newContext()).newPage();
  await studio.ouvrir(autre, FICHE);
  await description(page).fill('En cours d\'écriture');
  await description(page).evaluate((x) => (x as HTMLTextAreaElement).setSelectionRange(3, 3));
  const zone = page.locator('.cadre-contenu');
  const defile = await zone.evaluate((x) => x.scrollTop);

  // Un autre champ du même objet change ailleurs : la page suit, le champ en cours reste tel quel.
  const nom = autre.getByRole('textbox', { name: 'Nom de l\'objet' });
  await nom.fill('Demande d\'achat suivie');
  await Promise.all([enregistre(autre), nom.press('Enter')]);
  await expect(page.getByRole('textbox', { name: 'Nom de l\'objet' })).toHaveValue('Demande d\'achat suivie');
  await expect(page.locator('.barre').getByText(/^Brouillon, 1 étape/)).toBeVisible();
  await expect(description(page)).toBeFocused();
  await expect(description(page)).toHaveValue('En cours d\'écriture');
  expect(await description(page).evaluate((x) => (x as HTMLTextAreaElement).selectionStart)).toBe(3);
  expect(await zone.evaluate((x) => x.scrollTop)).toBe(defile);

  // Changé ailleurs sans que cette page l'ait su : la saisie est gardée, et part à la validation suivante.
  const fiche = await studio.api('/api/modele/element?sorte=entite&module=achats&nom=DemandeAchat');
  await page.route('**/api/saisies', (r) => r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ erreur: 'cet élément a changé', code: 'element-change', fiche }) }), { times: 1 });
  await description(page).press('Control+Enter');
  await expect(page.getByText(/votre saisie est gardée/).first()).toBeVisible();
  await expect(description(page)).toHaveValue('En cours d\'écriture');
  await description(page).focus();
  await Promise.all([enregistre(page), description(page).press('Control+Enter')]);
  await expect(description(autre)).toHaveValue('En cours d\'écriture');
  await autre.context().close();
});

test('un clic fait pendant une saisie qui tarde n\'est pas perdu ; elle s\'annule et se refait', async ({ page, studio }) => {
  await studio.ouvrir(page, FICHE);
  const avant = await description(page).inputValue();
  await page.route('**/api/saisies', async (r) => { await new Promise((ok) => { setTimeout(ok, 900); }); await r.continue(); }, { times: 1 });
  await description(page).fill('Saisie lente');
  // Le clic quitte le champ, ce qui l'enregistre, et ouvre le formulaire sans attendre la réponse.
  const partie = enregistre(page);
  await page.getByRole('button', { name: 'Ajouter un attribut…' }).first().click();
  const nom = page.getByRole('textbox', { name: /Nom de l'attribut/ });
  await nom.fill('Référence interne', { timeout: 800 });
  await partie;
  await expect(nom).toHaveValue('Référence interne');
  await Promise.all([enregistre(page), nom.press('Enter')]);
  await expect(page.getByRole('button', { name: 'Référence interne', exact: true })).toBeVisible();

  await page.getByRole('heading', { level: 1 }).first().click();
  await page.keyboard.press('Control+z');
  await expect(page.getByRole('button', { name: 'Référence interne', exact: true })).toBeHidden();
  await page.keyboard.press('Control+z');
  await expect(description(page)).toHaveValue(avant);
  await page.keyboard.press('Control+Shift+Z');
  await expect(description(page)).toHaveValue('Saisie lente');
});

test('à distance, une page lue se rouvre aussitôt ; une page de décision attend le serveur', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/objets');
  const menu = page.getByRole('navigation', { name: 'Studio' });
  await expect(page.locator('.bloc-titre').first()).toBeVisible();
  await menu.getByRole('link', { name: 'Cycles de vie', exact: true }).click();
  await expect(page.locator('.bloc-titre').first()).toBeVisible();
  let laisser!: () => void;
  const tenue = new Promise<void>((ok) => { laisser = ok; });
  await page.route('**/api/**', async (r) => { await tenue; await r.continue(); });
  await menu.getByRole('link', { name: 'Objets gérés', exact: true }).click();
  await expect(page.locator('.bloc-titre', { hasText: 'Fournisseur' }).first()).toBeVisible({ timeout: 1500 });
  // Jamais lue : le menu et le titre suivent quand même tout de suite.
  await menu.getByRole('link', { name: 'Droits', exact: true }).click();
  await expect(menu.getByRole('link', { name: 'Droits', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page).toHaveTitle(/^Droits/);
  await page.evaluate(() => { location.hash = '#/brouillon'; });
  await expect(page.getByRole('button', { name: /^Publier/ })).toHaveCount(0);
  laisser();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('essayer ouvre l\'application sur le brouillon, dans un autre onglet', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/');
  const [essai] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'Essayer l\'application' }).click()]);
  await expect(page.getByText('L\'application est ouverte à l\'essai')).toBeVisible();
  await essai.waitForURL(/^http/);
  // L'application a sa propre adresse, à part du studio (son client n'est pas forcément construit ici).
  expect(new URL(essai.url()).origin).not.toBe(new URL(page.url()).origin);
  await expect(essai.locator('body')).not.toBeEmpty();
});
