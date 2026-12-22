#!/usr/bin/env node
// Captures du Studio Web pour la documentation et la comparaison à la maquette UX-E, en thème clair et sombre :
//   node scripts/capturer-studio-web.mjs [--wf <clone de wf>] [--sortie docs/captures/studio-web]
// Passerelle d'essai sur des données temporaires (tests/studio-web/banc.js), personnes et projets fictifs. Demande
// Playwright. Étape 1 du travail P7 : connexion et mots de passe.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { creerComptes } from '../src/studio-web/comptes.js';
import { ouvrirBanc } from '../tests/studio-web/banc.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const { values: o } = parseArgs({ options: { wf: { type: 'string' }, sortie: { type: 'string', default: join(racine, 'docs/captures/studio-web') } } });
const wf = o.wf ?? process.env.DEFAR_WF ?? join(racine, '..', 'wf');
const sortie = resolve(o.sortie);
mkdirSync(sortie, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright');
const PHRASE = 'trois baobabs au bord';

const banc = await ouvrirBanc({ wf, comptes: true, organisation: false });
const navigateur = await chromium.launch();
try {
  banc.registre.admettre({ identifiant: 'awa@exemple.test', nom: 'Awa Exemple' });
  await banc.installer('conges', { awa: 'responsable' });
  const { adresse } = banc.config;
  const lien = () => `${adresse}/invitation?jeton=${creerComptes(banc.config).inviter(banc.idDe('awa')).secret}`;
  for (const [theme, colorScheme] of [['clair', 'light'], ['sombre', 'dark']]) {
    const contexte = await navigateur.newContext({ colorScheme, deviceScaleFactor: 2, viewport: { width: 1440, height: 820 }, locale: 'fr-FR' });
    const page = await contexte.newPage();
    const prendre = (nom) => page.screenshot({ path: join(sortie, `${nom}-${theme}.jpg`), type: 'jpeg', quality: 80 });
    const envoyer = (nom) => Promise.all([page.waitForNavigation(), page.getByRole('button', { name: nom }).click()]);

    await page.goto(`${adresse}/connexion`);
    await page.getByLabel('Identifiant').fill('awa@exemple.test');
    await page.getByLabel('Mot de passe').fill(PHRASE);
    await prendre('1-connexion');
    await page.getByLabel('Identifiant').fill(`inconnu-${theme}@exemple.test`);
    for (let i = 0; i < 5; i += 1) { await page.getByLabel('Mot de passe').fill('faux'); await envoyer('Se connecter'); }
    await prendre('2-trop-d-essais');

    await page.goto(lien());
    await prendre('3-invitation');
    for (const l of ['Mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(l, { exact: true }).fill(PHRASE);
    await envoyer('Enregistrer et entrer');
    await page.goto(`${adresse}/mot-de-passe`);
    await page.getByLabel('Mot de passe actuel').fill('faux');
    for (const l of ['Nouveau mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(l, { exact: true }).fill(PHRASE);
    await envoyer('Changer le mot de passe');
    await prendre('4-changer-mot-de-passe');

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${adresse}/p/conges/#/modele/objets/conges/DemandeConge`);
    await page.waitForFunction(() => document.documentElement.dataset.flux === 'ouvert');
    await contexte.clearCookies();
    const champ = page.locator('[data-modele-detail] textarea').first();
    await champ.fill('Absence demandée par un agent. Un justificatif est demandé au-delà de trois jours.');
    await champ.blur();
    await page.getByRole('heading', { name: 'Votre session a expiré' }).waitFor();
    await prendre('5-session-expiree-sur-place');
    await contexte.addCookies([{ name: 'defar-studio', value: 'perime', url: adresse }]);
    await page.setViewportSize({ width: 1440, height: 820 });
    await page.reload();
    await prendre('6-session-expiree');
    await page.setViewportSize({ width: 390, height: 844 });
    await prendre('7-telephone');
    await contexte.close();
  }
} finally { await navigateur.close(); await banc.fermer(); }
