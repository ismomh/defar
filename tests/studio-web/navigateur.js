// Navigateur des tests du Studio Web : Playwright de la racine, ou celui du client du studio. Un test est sauté sans lui,
// sans son navigateur, ou sans le client construit (clients/studio/dist), sauf si DEFAR_NAVIGATEUR=obligatoire (intégration continue).
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { creerComptes } from '../../src/studio-web/comptes.js';

const CLIENT = new URL('../../clients/studio/', import.meta.url);
function trouver() {
  for (const [nom, depuis] of [['playwright', import.meta.url], ['@playwright/test', new URL('package.json', CLIENT)]]) {
    try { return createRequire(depuis)(nom).chromium; } catch { /* absent ici */ }
  }
  return null;
}
export const chromium = trouver();
const manque = !chromium ? 'Playwright absent' : !existsSync(chromium.executablePath()) ? 'navigateur de Playwright non installé' : !existsSync(new URL('dist/index.html', CLIENT)) && 'clients/studio/dist non construit';
export const exige = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
if (exige && manque) throw new Error(manque);
export const sauter = manque;
export const PHRASE = 'trois baobabs au bord';

/** Première venue d'une personne par son lien d'invitation : la page rendue montre ses projets. */
export async function entrer(navigateur, banc, nom, { contexte = {}, erreurs = [] } = {}) {
  const page = await (await navigateur.newContext(contexte)).newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => erreurs.push(e.message));
  page.on('console', (m) => { if (/Content Security Policy|X-Frame-Options/.test(m.text())) erreurs.push(m.text()); });
  await page.goto(`${banc.config.adresse}/invitation?jeton=${creerComptes(banc.config).inviter(banc.idDe(nom)).secret}`);
  for (const libelle of ['Mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(libelle, { exact: true }).fill(PHRASE);
  await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Enregistrer et entrer' }).click()]);
  return page;
}
/** Le studio est dessiné, et son flux n'a rien à signaler. */
export async function pret(page) {
  await page.getByRole('heading', { level: 1 }).first().waitFor();
  await page.locator('.barre-etat').waitFor({ state: 'detached' });
}
/** Description de la fiche ouverte. */
export const description = (page) => page.getByRole('textbox', { name: /^Description/ }).first();
/** Une saisie acceptée par le studio. */
export const enregistre = (page) => page.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.ok());
