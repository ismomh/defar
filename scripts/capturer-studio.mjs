#!/usr/bin/env node
// Captures du studio pour la documentation : node scripts/capturer-studio.mjs [--wf <clone de wf>] [--sortie docs/captures/studio]
// Sur une copie temporaire de examples/gestion-salles : la proposition d'exemple (tests/studio-exemple.js)
// est enregistrée comme le ferait l'assistant, puis le studio est photographié (deviceScaleFactor 2) :
// tableau de bord, revue de la proposition, après acceptation d'une sélection. Demande Playwright et wf.
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { demarrerStudio } from '../src/studio/serveur.js';
import { ouvrirSession } from '../src/assistant/outils.js';
import { DEMANDE, OPERATIONS, PERIMETRE } from '../tests/studio-exemple.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const { values: o } = parseArgs({ options: { wf: { type: 'string' }, sortie: { type: 'string', default: join(racine, 'docs/captures/studio') } } });
const wf = o.wf ?? process.env.DEFAR_WF ?? join(racine, '..', 'wf');
const sortie = resolve(o.sortie);
const { chromium } = createRequire(import.meta.url)('playwright');

const temporaire = mkdtempSync(join(tmpdir(), 'defar-capture-studio-'));
const dossier = join(temporaire, 'gestion-salles');
cpSync(join(racine, 'examples/gestion-salles'), dossier, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
const catalogue = join(racine, 'examples/catalogue');
const studio = await demarrerStudio(dossier, { catalogue, wf });
const navigateur = await chromium.launch();
try {
  const assistant = ouvrirSession(dossier, { catalogue, enregistrer: true });
  const { id } = await assistant.proposer({ demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS });
  mkdirSync(sortie, { recursive: true });
  const page = await navigateur.newPage({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 2 });
  const attendre = async () => { await page.evaluate(() => window.WF?.ready?.()); await page.waitForTimeout(150); };

  await page.goto(studio.adresse);
  await page.getByText('Propositions en attente').first().waitFor();
  await attendre();
  await page.screenshot({ path: join(sortie, '1-tableau-de-bord.png'), fullPage: true });

  await page.goto(`${studio.adresse}#/propositions/${id}`);
  await page.locator('[data-ligne]').first().waitFor();
  await page.locator('wf-checkbox[data-indice="4"] input').check(); // l'hypothèse est confirmée
  await attendre();
  await page.screenshot({ path: join(sortie, '2-revue-proposition.png'), fullPage: true });

  await page.locator('[data-actions-revue] wf-button[data-action="accepter"]').first().click();
  await page.getByText('changements écrits dans le projet').waitFor();
  await attendre();
  await page.screenshot({ path: join(sortie, '3-apres-acceptation.png') });
  console.log(`Captures écrites dans ${sortie}`);
} finally {
  await navigateur.close();
  await studio.fermer();
  rmSync(temporaire, { recursive: true, force: true });
}
