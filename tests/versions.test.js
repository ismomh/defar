import { test } from 'node:test';
import assert from 'node:assert/strict';
import { respecte, compatibles, intervalle } from '../src/versions.js';

test('respect des contraintes de version', () => {
  const cas = [
    ['1.4.2', '^1.4', true], ['1.9.0', '^1.4', true], ['2.0.0', '^1.4', false], ['1.3.9', '^1.4', false],
    ['0.3.5', '^0.3', true], ['0.4.0', '^0.3', false], ['0.0.3', '^0.0.3', true], ['0.0.4', '^0.0.3', false],
    ['1.4.9', '~1.4.2', true], ['1.5.0', '~1.4.2', false], ['1.4.1', '~1.4.2', false],
    ['1.4.0', '1.4.0', true], ['1.4.1', '1.4.0', false], ['1.4.7', '1.4', true], ['1.5.0', '1.4', false],
    ['1.4.0', '[1.4,2.0)', true], ['2.0.0', '[1.4,2.0)', false], ['2.0.0', '[1.4,2.0]', true],
    ['1.4.0', '(1.4,2.0)', false], ['9.0.0', '[1.4,)', true], ['0.1.0', '(,1.0)', true],
    ['2.0.0-rc.1', '^1.4', false], ['2.0.0-rc.1', '[2.0.0,)', false], ['2.0.0-rc.2', '^2.0.0-rc.1', true],
  ];
  for (const [version, contrainte, attendu] of cas) {
    assert.equal(respecte(version, contrainte), attendu, `${version} / ${contrainte}`);
  }
});

test('compatibilité de deux contraintes', () => {
  const cas = [
    ['^1.4', '~1.4.2', true], ['^1.4', '^2.0', false], ['^1.4', '[1.9,3.0)', true],
    ['[1.0,2.0)', '[2.0,3.0)', false], ['[1.0,2.0]', '[2.0,3.0)', true], ['1.4.2', '^1.4', true],
    ['1.3.0', '^1.4', false], ['[1.4,)', '(,1.0)', false],
  ];
  for (const [a, b, attendu] of cas) {
    assert.equal(compatibles(a, b), attendu, `${a} / ${b}`);
    assert.equal(compatibles(b, a), attendu, `${b} / ${a}`);
  }
});

test('contrainte invalide', () => {
  assert.equal(intervalle('>=1.0'), null);
  assert.equal(respecte('1.0.0', 'abc'), false);
});
