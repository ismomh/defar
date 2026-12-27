// Pages de revue exportées, ouvertes comme les reçoit un relecteur : dans un navigateur, sans script ni réseau, à
// 1 280 et 390 px. Leur contenu et leur sûreté : tests/studio-revue.test.js et tests/studio-revue-brouillon.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { DEMANDE, OPERATIONS, PERIMETRE } from './studio-exemple.js';
import { chromium, sauter } from './studio-web/navigateur.js';

const racine = fileURLToPath(new URL('..', import.meta.url));

test('revue d\'une proposition et d\'un brouillon : tout se lit, aucune requête, rien ne dépasse', { skip: sauter }, async () => {
  const dossier = join(mkdtempSync(join(tmpdir(), 'defar-test-exportees-')), 'gestion-salles');
  cpSync(join(racine, 'examples/gestion-salles'), dossier, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  const studio = await demarrerStudio(dossier, { catalogue: join(racine, 'examples/catalogue'), moteur: 'simule' });
  const navigateur = await chromium.launch();
  try {
    const { origin, searchParams } = new URL(studio.adresse);
    const poster = async (chemin, corps) => {
      const r = await fetch(origin + chemin, { method: 'POST', headers: { 'content-type': 'application/json', 'x-defar-jeton': searchParams.get('jeton') }, body: JSON.stringify(corps) });
      const lu = await r.json();
      assert.ok(r.ok, JSON.stringify(lu));
      return lu;
    };
    const p = await poster('/api/propositions', { demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS });
    const proposition = await poster(`/api/propositions/${p.id}/revue`, {});
    await poster(`/api/propositions/${p.id}/accepter`, { indices: p.lignes.map((_, i) => i), brouillon: true, version: p.version });
    const brouillon = await poster('/api/brouillon/revue', {});
    for (const [revue, titre] of [[proposition, DEMANDE], [brouillon, null]]) {
      for (const width of [1280, 390]) {
        const page = await navigateur.newPage({ viewport: { width, height: 900 }, javaScriptEnabled: false });
        const requetes = [];
        page.on('request', (q) => { if (!q.url().startsWith('file:')) requetes.push(q.url()); });
        await page.goto(pathToFileURL(join(dossier, '.defar/revues', revue.fichier)).href);
        const h1 = await page.locator('h1').textContent();
        if (titre) assert.equal(h1, titre);
        assert.equal(await page.locator('h3', { hasText: 'Écrans modifiés' }).count(), 1);
        assert.ok(await page.locator('.w-ecran .w-champ').count() > 5, 'écrans rendus');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `rien ne dépasse à ${width} px`);
        assert.deepEqual(requetes, []);
        await page.close();
      }
    }
  } finally {
    await navigateur.close();
    await studio.fermer();
    rmSync(join(dossier, '..'), { recursive: true, force: true });
  }
});
