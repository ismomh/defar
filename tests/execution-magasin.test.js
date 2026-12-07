// Magasin du moteur de référence : l'annulation d'une transaction ne change pas l'ordre des
// enregistrements (les lignes d'une composition restent dans l'ordre de leur création).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Magasin } from '../src/execution/magasin.js';

test('une transaction annulée qui retirait un enregistrement le remet à sa place', () => {
  const m = new Magasin();
  for (const id of ['a', 'b', 'c']) m.inserer('Ligne', { id });
  assert.throws(() => m.transaction(() => {
    m.retirer('Ligne', 'a');
    m.inserer('Ligne', { id: 'd' });
    throw new Error('refus');
  }), /refus/);
  assert.deepEqual(m.tous('Ligne').map((e) => e.id), ['a', 'b', 'c']);
});

test('un enregistrement remplacé garde son rang', () => {
  const m = new Magasin();
  for (const id of ['a', 'b']) m.inserer('Ligne', { id });
  m.remplacer('Ligne', { id: 'a', nom: 'modifié' });
  assert.deepEqual(m.tous('Ligne').map((e) => e.id), ['a', 'b']);
});
