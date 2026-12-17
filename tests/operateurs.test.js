import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { OPERATEURS_PLATEFORME as op, parcourirExpression } from '../src/operateurs.js';

describe('implémentations de référence des opérateurs de la plateforme', () => {
  test('hoursBetween', () => {
    assert.equal(op.hoursBetween.implementation('2026-12-01T08:00', '2026-12-01T10:30'), 2.5);
    assert.equal(op.hoursBetween.implementation('2026-12-01T10:00', '2026-12-01T08:00'), -2);
  });
  test('daysBetween ignore les heures', () => {
    assert.equal(op.daysBetween.implementation('2026-12-01', '2026-12-31'), 30);
    assert.equal(op.daysBetween.implementation('2026-12-01T23:00', '2026-12-02T01:00'), 1);
    assert.equal(op.daysBetween.implementation('2026-03-01', '2026-02-01'), -28);
  });
  test('today et now', () => {
    const instant = new Date(2026, 11, 1, 9, 5, 0);
    assert.equal(op.today.implementation(instant), '2026-12-01');
    assert.equal(op.now.implementation(instant), instant.toISOString());
  });
  test('chaque opérateur est documenté', () => {
    for (const [nom, d] of Object.entries(op)) {
      assert.ok(d.description && Number.isInteger(d.arite) && typeof d.implementation === 'function', nom);
    }
  });
});

describe('parcours des expressions', () => {
  const signalements = (expr) => {
    const liste = [];
    parcourirExpression(expr, (type, chemin, details) => liste.push({ type, chemin, ...details }));
    return liste;
  };

  test('opérateurs standard et variables', () => {
    assert.deepEqual(signalements({ '>': [{ var: 'participants' }, 50] }), [
      { type: 'variable', chemin: ['>', 0, 'var'], nom: 'participants' },
    ]);
  });
  test('opérateur inconnu', () => {
    assert.deepEqual(signalements({ and: [true, { heuresEntre: [1, 2] }] }), [
      { type: 'operateur-inconnu', chemin: ['and', 1], op: 'heuresEntre' },
    ]);
  });
  test('arité des opérateurs de la plateforme', () => {
    assert.deepEqual(signalements({ today: [] }), []);
    assert.deepEqual(signalements({ now: null }), []);
    assert.deepEqual(signalements({ hoursBetween: [1] }).map((s) => s.type), ['arite']);
  });
  test('les variables des opérateurs de liste désignent les éléments', () => {
    const expr = { some: [{ var: 'lignes' }, { '>': [{ var: 'quantite' }, 0] }] };
    assert.deepEqual(signalements(expr).map((s) => s.nom), ['lignes']);
  });
  test('var avec valeur par défaut et var vide', () => {
    assert.deepEqual(signalements({ var: ['debut', null] }).map((s) => s.nom), ['debut']);
    assert.deepEqual(signalements({ var: '' }), []);
  });
  test('appel d\'une règle nommée', () => {
    assert.deepEqual(signalements({ and: [{ rule: 'capaciteMax' }, { rule: ['rh-socle:estChef', { agent: { var: 'demandeur' } }] }] }), [
      { type: 'regle', chemin: ['and', 0], ref: 'capaciteMax', params: {} },
      { type: 'regle', chemin: ['and', 1], ref: 'rh-socle:estChef', params: { agent: { var: 'demandeur' } } },
      { type: 'variable', chemin: ['and', 1, 'rule', 1, 'agent', 'var'], nom: 'demandeur' },
    ]);
    assert.deepEqual(signalements({ rule: [42] }).map((s) => s.type), ['arite']);
  });

  test('un objet à plusieurs clés est une donnée, pas une opération', () => {
    assert.deepEqual(signalements({ a: 1, b: { inconnu: 2 } }), []);
  });
});
