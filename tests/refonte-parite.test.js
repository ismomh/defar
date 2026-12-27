// Table de parité de la refonte du studio (docs/refonte-studio-defar.md, lots S0 et S10) : tout ce que sait faire le
// client d'avant la refonte y a sa ligne, et chaque test cité existe. La table disparaît avec ce client.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { inventaireDuClient } from '../src/studio/inventaire-client.js';
import { tableDeParite, lireParite } from '../scripts/parite-studio.mjs';

const RACINE = fileURLToPath(new URL('..', import.meta.url));
const { lignes } = lireParite();
const cites = new Set(lignes.flatMap((l) => l.couvre));

for (const [genre, noms] of Object.entries(inventaireDuClient())) {
  test(`parité : chaque ${genre} du client d'avant la refonte a sa ligne`, () => {
    assert.ok(noms.length > 20, `inventaire « ${genre} » lu dans le code`);
    assert.deepEqual(noms.filter((n) => !cites.has(`${genre}:${n}`)), []);
    const connus = new Set(noms.map((n) => `${genre}:${n}`));
    assert.deepEqual([...cites].filter((c) => c.startsWith(`${genre}:`) && !connus.has(c)), [], 'une ligne cite ce que le client ne fait pas');
  });
}

test('parité : une ligne par geste, chaque test cité existe, la page générée est à jour', () => {
  assert.equal(new Set(lignes.map((l) => `${l.page} ${l.geste}`)).size, lignes.length);
  for (const l of lignes) {
    for (const t of [l.avant, l.apres].filter(Boolean)) assert.ok(existsSync(`${RACINE}${t}`), `${l.geste} : ${t} n'existe pas`);
  }
  assert.equal(readFileSync(`${RACINE}docs/design/refonte-studio/parite.md`, 'utf8'), tableDeParite(lignes), 'node scripts/parite-studio.mjs');
});
