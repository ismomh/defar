// Portée d'un rôle sur l'arbre des structures (docs/conception-cloisonnement.md, décisions 2 et 10) :
// rejoue tests/vecteurs/portee.json avec l'évaluateur de référence (src/portee.js), et garde la forme du
// fichier (chaque forme de portée, rattachement absent, enregistrement sans structure, boucle, orpheline).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  appartient, ancetreDeNiveau, dansLaPortee, descendantsDe, ensembleDePortee, indexerOrganisation, structureDe,
} from '../src/portee.js';

const VECTEURS = JSON.parse(readFileSync(new URL('./vecteurs/portee.json', import.meta.url), 'utf8'));
const index = Object.fromEntries(Object.entries(VECTEURS.organisations).map(([nom, s]) => [nom, indexerOrganisation(s)]));
const forme = (p) => (typeof p === 'string' ? p : 'level');

describe('vecteurs portee.json : ensemble d\'une portée', () => {
  for (const v of VECTEURS.ensembles) {
    test(v.nom, () => {
      const ensemble = ensembleDePortee(index[v.organisation], v.portee, v.rattachement);
      if (v.attendu.tout) assert.deepEqual(ensemble, { tout: true });
      else assert.deepEqual([...ensemble.structures].sort(), [...v.attendu.structures].sort());
    });
  }
});

describe('vecteurs portee.json : appartenance d\'un enregistrement', () => {
  for (const v of VECTEURS.appartenances) {
    test(v.nom, () => {
      assert.equal(appartient(index[v.organisation], v.portee, v.rattachement, v.enregistrement, v.chemin ?? ['structure']), v.attendu);
    });
  }
});

describe('forme des vecteurs', () => {
  test('noms uniques, organisations connues, structures attendues dans l\'ordre de la déclaration', () => {
    const tous = [...VECTEURS.ensembles, ...VECTEURS.appartenances];
    assert.equal(new Set(tous.map((v) => v.nom)).size, tous.length);
    for (const v of tous) assert.ok(index[v.organisation], v.nom);
    for (const v of VECTEURS.ensembles.filter((e) => e.attendu.structures)) {
      const ordre = index[v.organisation].ordre;
      const rangs = v.attendu.structures.map((id) => ordre.indexOf(id));
      assert.ok(rangs.every((r, i) => r >= 0 && (i === 0 || r > rangs[i - 1])), v.nom);
    }
  });

  test('chaque forme de portée, avec et sans rattachement, et l\'enregistrement sans structure', () => {
    for (const f of ['structure', 'descendants', 'level', 'all']) {
      assert.ok(VECTEURS.ensembles.some((v) => forme(v.portee) === f && v.rattachement !== null), `ensemble ${f}`);
      assert.ok(VECTEURS.ensembles.some((v) => forme(v.portee) === f && v.rattachement === null), `ensemble ${f} sans rattachement`);
      assert.ok(VECTEURS.appartenances.some((v) => forme(v.portee) === f && v.attendu === true), `appartenance ${f}`);
      assert.ok(VECTEURS.appartenances.some((v) => forme(v.portee) === f && v.enregistrement.structure === null), `enregistrement sans structure, ${f}`);
    }
    assert.ok(VECTEURS.appartenances.some((v) => v.chemin), 'chemin');
    assert.ok(VECTEURS.ensembles.some((v) => v.organisation === 'boucle'), 'boucle');
    assert.ok(VECTEURS.ensembles.some((v) => v.rattachement === 'ORPHELINE'), 'orpheline');
  });
});

describe('évaluateur de référence', () => {
  const org = index.exemple;

  test('portée inconnue : refusée', () => {
    for (const p of ['site', { level: 'SITE', extra: 1 }, { niveau: 'SITE' }, null, ['all']]) {
      assert.throws(() => ensembleDePortee(org, p, 'ANT-SEC-N'), /portée inconnue/);
    }
  });

  test('rattachement et parent servis comme enregistrements liés', () => {
    const idx = indexerOrganisation([{ id: 'A', parent: null }, { id: 'B', parent: { id: 'A', _display: 'A' } }]);
    assert.deepEqual([...ensembleDePortee(idx, 'descendants', { id: 'A' }).structures], ['A', 'B']);
  });

  test('noms des champs réglés par le bloc organization', () => {
    const idx = indexerOrganisation([{ id: 'A', mere: null, rang: 'SITE' }, { id: 'B', mere: 'A', rang: null }], { parent: 'mere', niveau: 'rang' });
    assert.equal(ancetreDeNiveau(idx, 'B', 'SITE'), 'A');
    assert.deepEqual([...descendantsDe(idx, 'A')], ['A', 'B']);
  });

  test('chemin : un maillon intermédiaire servi par identifiant passe par resoudre', () => {
    const agents = { a1: { id: 'a1', structure: 'ANT-SEC-N' } };
    const vus = [];
    const resoudre = (id, segment) => { vus.push([id, segment]); return agents[id] ?? null; };
    assert.equal(structureDe({ id: 'r1', beneficiaire: 'a1' }, ['beneficiaire', 'structure'], resoudre), 'ANT-SEC-N');
    assert.deepEqual(vus, [['a1', 'beneficiaire']]);
    assert.equal(structureDe({ id: 'r1', beneficiaire: 'inconnu' }, ['beneficiaire', 'structure'], resoudre), null);
    assert.equal(structureDe({ id: 'r1', beneficiaire: 'a1' }, ['beneficiaire', 'structure']), null);
  });

  test('dansLaPortee : une structure vide n\'appartient qu\'à all', () => {
    assert.equal(dansLaPortee({ tout: true }, null), true);
    assert.equal(dansLaPortee({ structures: new Set(['A']) }, null), false);
    assert.equal(dansLaPortee({ structures: new Set(['A']) }, { id: 'A' }), true);
  });
});
