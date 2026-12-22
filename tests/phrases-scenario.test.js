// Lecture d'un scénario en phrases (docs/conception-ecrans-scenarios.md, section 6, étape 7) : tous les scénarios des
// projets d'exemple se lisent sans JSON, et ceux tenus à l'écart restent inconnus de l'assistant.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { phrasesDuScenario } from '../src/studio/phrases-scenario.js';
import { ficheDuScenario } from '../src/studio/fiche-scenario.js';
import { scenariosDuModele } from '../src/studio/index-modele.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const EXEMPLES = readdirSync(join(racine, 'examples')).filter((p) => existsSync(join(racine, 'examples', p, 'app.json')));
const lire = (espace) => scenariosDuModele(espace).map((e) => ({ ...e, scenario: espace.fichiers.get(`modules/${e.module}/features/${e.fonctionnalite}/scenarios.json`).scenarios.find((s) => s.id === e.nom) }));

for (const projet of EXEMPLES) {
  test(`${projet} : chaque scénario se lit en phrases`, () => {
    const espace = ouvrirEspace(join(racine, 'examples', projet), { catalogue: CATALOGUE });
    for (const e of lire(espace)) {
      const s = phrasesDuScenario(espace, e.module, e.scenario);
      const textes = [...s.depart, ...s.etapes.flatMap((x) => [x.qui ?? 'x', x.texte, ...x.attentes.map((a) => a.phrase)])];
      assert.equal(s.etapes.length, e.scenario.steps.length);
      for (const t of textes) {
        assert.equal(typeof t, 'string', e.scenario.id);
        assert.doesNotMatch(t, /undefined|\[object|NaN|\{"|"[\w$]+":/, `${e.scenario.id} : ${t}`);
        assert.ok(t.trim(), e.scenario.id);
      }
      assert.ok(ficheDuScenario(espace, e.module, e.scenario).etapes.length);
    }
  });
}

test('les phrases disent les libellés, qui agit et ce qu\'on attend, ensemble exact compris', () => {
  const espace = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
  const { scenario } = lire(espace).find((e) => e.scenario.id === 'reservation-nominale');
  const [, soumettre, , valider] = phrasesDuScenario(espace, 'reservations', scenario).etapes;
  assert.equal(soumettre.qui, 'Awa Diop');
  assert.match(soumettre.texte, /^déclenche « Soumettre » sur/);
  assert.deepEqual([soumettre.vise.sorte, soumettre.vise.nom], ['transition', 'soumettre']);
  const phrases = soumettre.attentes.map((a) => a.phrase);
  assert.ok(phrases.includes('décision attendue de : Moussa Fall, et personne d\'autre'));
  assert.ok(valider.attentes.some((a) => a.phrase === 'décision attendue de : personne'));
});

test('un courriel attendu se lit comme un avis, avec son destinataire', () => {
  const espace = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
  const { scenario } = lire(espace).find((e) => e.scenario.steps.some((x) => x.expect?.notified?.length));
  const etape = scenario.steps.find((x) => x.expect?.notified?.length);
  const attentes = (expect) => phrasesDuScenario(espace, 'reservations', { ...scenario, steps: scenario.steps.map((x) => (x === etape ? { ...x, expect } : x)) }).etapes[scenario.steps.indexOf(etape)].attentes;
  const [avis] = attentes({ notified: etape.expect.notified });
  const [courriel] = attentes({ emailed: etape.expect.notified });
  assert.equal(courriel.phrase, avis.phrase.replace('avis envoyé', 'courriel envoyé'));
  assert.equal(courriel.lecture, true, 'le studio le lit et le garde, sans le modifier');
});
