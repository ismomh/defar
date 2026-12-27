// Un studio local sur une copie jetable d'un projet d'exemple, un par fichier de parcours.
import { test as base, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
// Module JavaScript du studio, sans types.
import * as serveur from '../../../src/studio/serveur.js';

const demarrerStudio = serveur.demarrerStudio as any;
const RACINE = fileURLToPath(new URL('../../../', import.meta.url));
export interface Studio { dossier: string; ouvrir: (page: Page, adresse?: string) => Promise<void>; api: (chemin: string, corps?: unknown) => Promise<any> }

export const test = base.extend<object, { projet: string; studio: Studio }>({
  projet: ['gestion-salles', { option: true, scope: 'worker' }],
  studio: [async ({ projet }, use) => {
    const dossier = mkdtempSync(join(tmpdir(), 'defar-e2e-'));
    cpSync(join(RACINE, 'examples', projet), dossier, { recursive: true });
    const studio = await demarrerStudio(dossier, { catalogue: join(RACINE, 'examples/catalogue'), port: 0, moteur: 'simule', wf: process.env.DEFAR_WF ?? null });
    const url = new URL(studio.adresse);
    const jeton = url.searchParams.get('jeton')!;
    await use({
      dossier,
      ouvrir: async (page, adresse = '#/') => { await page.goto(`${url.origin}/nouveau/?jeton=${jeton}${adresse}`); },
      api: async (chemin, corps) => (await fetch(`${url.origin}${chemin}`, { method: corps ? 'POST' : 'GET', headers: { 'x-defar-jeton': jeton, ...(corps ? { 'content-type': 'application/json' } : {}) }, body: corps ? JSON.stringify(corps) : undefined })).json(),
    });
    await studio.fermer();
    rmSync(dossier, { recursive: true, force: true });
  }, { scope: 'worker' }],
});
export { expect };

/** Aucune erreur d'accessibilité grave ou critique (les annonces de React Aria, vidées après lecture, sont à part), et rien qui déborde en largeur. */
export async function verifier(page: Page, nom: string) {
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
  const { violations } = await new AxeBuilder({ page }).exclude('[data-live-announcer]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect.soft(violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? '')).map((v) => `${nom} : ${v.id} : ${v.nodes.slice(0, 3).map((n) => `${n.target} ${n.failureSummary?.split('\n')[1] ?? ''}`).join(' | ')}`)).toEqual([]);
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${nom} : largeur`).toBeLessThanOrEqual(0);
}
