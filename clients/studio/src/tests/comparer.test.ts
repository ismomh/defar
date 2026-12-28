import { expect, test } from 'vitest';
import { comparer, dossiersCommuns } from '../metier/comparer';

const champ = (n: string, valeur: string, lecture = false) => `<div data-noeud="${n}"><span class="w-libelle">Objet</span><div class="w-controle${lecture ? ' est-lecture' : ''}">${valeur}</div></div>`;

test('ce que voit une seule personne : le bloc entier, pas son contenu', () => {
  const a = `<section data-noeud="/0">${champ('/0/card/content/0', 'x')}</section>${champ('/1', 'y')}`;
  expect(comparer(a, champ('/1', 'y'))).toEqual([{ pointeur: '/0', sorte: 'seul', chez: 0 }]);
  expect(comparer(champ('/1', 'y'), a)).toEqual([{ pointeur: '/0', sorte: 'seul', chez: 1 }]);
});
test('saisi par l\'une, lu par l\'autre ; ou pas la même valeur', () => {
  expect(comparer(champ('/0', 'x'), champ('/0', 'x', true))).toEqual([{ pointeur: '/0', sorte: 'lecture', chez: 0 }]);
  expect(comparer(champ('/0', 'x', true), champ('/0', 'x'))).toEqual([{ pointeur: '/0', sorte: 'lecture', chez: 1 }]);
  expect(comparer(champ('/0', 'x'), champ('/0', 'z'))).toEqual([{ pointeur: '/0', sorte: 'contenu', chez: null }]);
  expect(comparer(champ('/0', 'x'), champ('/0', ' x '))).toEqual([]);
});
test('un bloc qui diffère par son contenu ne se dit pas deux fois', () => {
  const s = (v: string) => `<section data-noeud="/0">${champ('/0/card/content/0', v)}</section>`;
  expect(comparer(s('a'), s('b')).map((e) => e.pointeur)).toEqual(['/0/card/content/0']);
});
test('dossiers que les deux ouvrent', () => {
  expect(dossiersCommuns([{ page: 'a', label: 'A' }, { page: 'b', label: 'B' }], [{ page: 'b' }])).toEqual([{ page: 'b', label: 'B' }]);
});
test('un composant sous condition porte deux fois son repère', () => {
  expect(comparer('<div data-noeud="/0"></div>', '<div data-noeud="/0"><div data-noeud="/0/row/content/1"><span data-noeud="/0/row/content/1">Commander</span></div></div>')).toEqual([{ pointeur: '/0/row/content/1', sorte: 'seul', chez: 1 }]);
});
