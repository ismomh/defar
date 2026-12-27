// Un studio local sur une copie jetable d'un projet d'exemple, un par programme de test.
import { test as base, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = fileURLToPath(new URL('../../../', import.meta.url));
export interface Studio { dossier: string; ouvrir: (page: Page, adresse?: string) => Promise<void>; api: (chemin: string, corps?: unknown) => Promise<any> }

/** Projet encore vide : ni module, ni rôle, ni menu, ni jeu d'essai. */
function vider(dossier: string) {
  rmSync(join(dossier, 'modules'), { recursive: true, force: true });
  for (const f of ['requirements.json', 'trial.json']) rmSync(join(dossier, f), { force: true });
  const { roles: _r, menu: _m, ...app } = JSON.parse(readFileSync(join(dossier, 'app.json'), 'utf8'));
  writeFileSync(join(dossier, 'app.json'), `${JSON.stringify({ ...app, modules: { local: [], catalog: [] } }, null, 2)}\n`);
}

export const test = base.extend<object, { projet: string; aPart: string; studio: Studio }>({
  projet: ['gestion-salles', { option: true, scope: 'worker' }],
  // Les tests d'un même programme partagent leur projet. Un parcours qui compte sur l'exemple intact se met à part.
  aPart: ['', { option: true, scope: 'worker' }],
  studio: [async ({ projet, aPart: _aPart }, use) => {
    const dossier = mkdtempSync(join(tmpdir(), 'defar-e2e-'));
    cpSync(projet === 'vide' ? join(RACINE, 'pilote/projet') : join(RACINE, 'examples', projet), dossier, { recursive: true });
    if (projet === 'vide') vider(dossier);
    // Le vrai programme, à part : dans celui de Playwright, les parties à implémenter d'un projet ne se chargent pas.
    const programme = spawn(process.execPath, [join(RACINE, 'bin/studio.js'), dossier, '--catalogue', join(RACINE, 'examples/catalogue'), '--port', '0', '--moteur', 'simule'], { stdio: ['ignore', 'pipe', 'inherit'] });
    const url = await new Promise<URL>((dire, rater) => {
      let lu = '';
      programme.stdout.on('data', (morceau) => { lu += morceau; const m = /Ouvrez : (\S+)/.exec(lu); if (m) dire(new URL(m[1]!)); });
      programme.once('exit', () => rater(new Error(`le studio ne démarre pas : ${lu}`)));
    });
    const jeton = url.searchParams.get('jeton')!;
    await use({
      dossier,
      ouvrir: async (page, adresse = '#/') => { await page.goto(`${url.origin}/nouveau/?jeton=${jeton}${adresse}`); },
      api: async (chemin, corps) => (await fetch(`${url.origin}${chemin}`, { method: corps ? 'POST' : 'GET', headers: { 'x-defar-jeton': jeton, ...(corps ? { 'content-type': 'application/json' } : {}) }, body: corps ? JSON.stringify(corps) : undefined })).json(),
    });
    const fini = new Promise((dire) => { programme.removeAllListeners('exit').once('exit', dire); });
    programme.kill('SIGTERM');
    await fini;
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
