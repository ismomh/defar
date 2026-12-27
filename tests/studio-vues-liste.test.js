// Vues d'une liste et ouverture proposée, saisies dans le plan d'un écran du studio
// (docs/conception-vues-et-ouverture.md) : ce que la fiche sait d'une liste. Les parcours : clients/studio/e2e/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { composantsDeLEcran } from '../src/studio/fiches-saisie.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const PROJET = join(racine, 'examples/suivi-achats');
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));
const LISTE = 'modules/achats/features/demander-achat/screens/demande-list.json';

test('la fiche dit quelles listes prennent des vues, et lesquelles ouvrent une fiche', () => {
  const espace = ouvrirEspace(PROJET, { catalogue: CATALOGUE });
  const listes = (document) => composantsDeLEcran(espace, 'achats', document).filter((c) => c.attendu.table).map((c) => c.liste ?? null);
  const doc = lireJson(join(PROJET, LISTE));
  assert.deepEqual(listes(doc), [{ entite: 'DemandeAchat', ouvre: true }]);
  const avec = (plus) => { const d = structuredClone(doc); Object.assign(d.content.find((n) => n.table).table, plus); return listes(d); };
  assert.deepEqual(avec({ screen: 'demande-assistant' }), [{ entite: 'DemandeAchat' }], 'un assistant n\'est pas une fiche');
  assert.deepEqual(avec({ relation: 'lignes' }), [null]);
  assert.deepEqual(avec({ selectable: true }), [null]);
  assert.deepEqual(avec({ measure: 'count' }), [null]);
});

