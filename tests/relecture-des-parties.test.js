// Réserve du bon pour une partie écrite à la main que le socle ne borne pas et que personne n'a relue
// (docs/code-specifique.md, « Qui relit quoi »).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fabriquer } from '../src/fabrication/chaine.js';
import { reserveDeRelecture } from '../src/fabrication/relecture-des-parties.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const FICHIERS = [{ fichier: 'x.js', empreinte: 'aaa' }];
const par = { par: 'Awa Diop', date: '2027-01-05' };

test('une api, une réaction et un filtre de rôle se relisent ; les autres parties non', () => {
  for (const kind of ['api', 'reaction', 'roleFilter']) {
    const partie = { element: `m:${kind}.x`, kind };
    assert.match(reserveDeRelecture(partie, null, FICHIERS), /à relire avant la mise en production.*Aucune relecture/, kind);
    assert.ok(reserveDeRelecture(partie, { empreinte: 'aaa', relecture: null }, FICHIERS), kind);
    assert.equal(reserveDeRelecture(partie, { empreinte: 'aaa', relecture: par }, FICHIERS), null, kind);
    assert.equal(reserveDeRelecture(partie, null, []), null, 'une partie absente a déjà fait échouer le rang 5');
  }
  for (const kind of ['rule', 'computed']) assert.equal(reserveDeRelecture({ element: 'm:rules.x', kind }, null, FICHIERS), null, kind);
});

test('une relecture ne vaut que pour la version relue', () => {
  const partie = { element: 'm:api.x', kind: 'api' };
  assert.match(reserveDeRelecture(partie, { empreinte: 'bbb', relecture: par }, FICHIERS), /Awa Diop porte sur une autre version/);
  assert.match(reserveDeRelecture(partie, { empreinte: 'aaa', relecture: { ...par, empreinte: 'bbb' } }, FICHIERS), /autre version/);
  assert.equal(reserveDeRelecture(partie, { empreinte: 'bbb', relecture: { ...par, empreinte: 'aaa' } }, FICHIERS), null);
  assert.match(reserveDeRelecture(partie, { relecture: par }, FICHIERS), /ne dit pas quelle version/);
});

test('le bon porte la réserve de la réaction de gestion-salles, puis la perd une fois relue', async () => {
  const dossier = mkdtempSync(join(tmpdir(), 'defar-relecture-'));
  try {
    const projet = join(dossier, 'gestion-salles');
    cpSync(join(racine, 'examples/gestion-salles'), projet, { recursive: true });
    const element = 'reservations:subscriptions.liberer-salles-agent-parti';
    const lire = async () => (await fabriquer({ dossierProjet: projet, catalogue: join(racine, 'examples/catalogue') })).reserves.filter((r) => r.startsWith('Code écrit à la main'));
    const avant = await lire();
    assert.equal(avant.length, 1, avant.join('\n'));
    assert.ok(avant[0].includes(element));

    // Écrite à la main, sans provenance : la relecture cite elle-même la version relue.
    const implementations = join(projet, 'modules/reservations/implementations/reference');
    const fichier = readFileSync(join(implementations, 'subscriptions.liberer-salles-agent-parti.js'));
    const empreinte = createHash('sha256').update(fichier).digest('hex');
    writeFileSync(join(implementations, 'provenance.json'), JSON.stringify({ [element]: { auteur: 'Moussa Fall', relecture: { ...par, empreinte } } }));
    assert.deepEqual(await lire(), []);
  } finally { rmSync(dossier, { recursive: true, force: true }); }
});
