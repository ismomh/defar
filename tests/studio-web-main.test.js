// Studio Web : barre de contexte et prise en main (docs/design/maquettes/UX-E/). Événements de la main côté serveur.
// Personnes et projets fictifs. Le parcours à deux : clients/studio/e2e/cadre-web.spec.ts et
// tests/studio-nouveau-web.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creerMains } from '../src/studio-web/main.js';

const awa = { id: 'a', nom: 'Awa' };
const moussa = { id: 'b', nom: 'Moussa' };

test('chaque changement de main est annoncé, avec sa cause et la personne qui l\'avait', () => {
  const vus = [];
  const mains = creerMains({ limites: { mainInactive: 60000 }, surChangement: (projet, e) => vus.push([projet, e.cause, e.main?.id ?? null, e.de?.id ?? null]) });
  mains.prendre('p', awa);
  mains.prendre('p', awa); // une écriture de plus : rien de neuf
  assert.equal(mains.reprendre('p', moussa), 'a');
  mains.rendre('p', 'a'); // elle ne l'a plus
  mains.rendre('p', 'b');
  mains.fermer();
  assert.deepEqual(vus, [['p', 'prise', 'a', null], ['p', 'reprise', 'b', 'a'], ['p', 'rendue', null, 'b']]);
});

test('sans écriture, la main se libère à l\'heure dite, sans attendre une lecture', async () => {
  const mains = await new Promise((ok) => {
    const m = creerMains({ limites: { mainInactive: 30 }, surChangement: (_, e) => { if (e.cause === 'liberee') ok(m); } });
    m.prendre('p', awa);
    setTimeout(() => {}, 200); // la minuterie ne retient pas le processus
  });
  assert.equal(mains.lire('p'), null);
});

