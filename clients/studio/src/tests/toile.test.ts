// Place visée par ce qu'on glisse sur l'écran.
import { expect, test } from 'vitest';
import type { Fiche } from '../api/types';
import { composantsDe } from '../metier/ecrans';
import { viser } from '../vues/ecrans/Toile';

const noeuds = [['/content/0', { card: { title: 'Détail' } }], ['/content/0/card/content/0', { field: { bind: 'objet' } }], ['/content/0/card/content/1', { field: { bind: 'date' } }]] as const;
const f = { module: 'm', nom: 'e', composants: noeuds.map(([pointeur, attendu]) => ({ pointeur, attendu, type: Object.keys(attendu)[0], rang: Number(pointeur.at(-1)), freres: pointeur === '/content/0' ? 1 : 2 })) } as unknown as Fiche;
const places: Record<string, [number, number, number, number]> = { '/content/0': [0, 0, 400, 200], '/content/0/card/content/0': [20, 40, 360, 50], '/content/0/card/content/1': [20, 110, 360, 50] };
const boites = composantsDe(f).map((c) => { const [x, y, l, h] = places[c.pointeur]!; return { c, b: { x, y, l, h } }; });
const piece = { noeud: { field: { bind: 'motif' } }, nom: 'Motif' };

test('un champ se pose au-dessus, au-dessous ou au bord d\'un autre', () => {
  expect(viser(f, piece, boites, 200, 45)).toEqual({ cible: '/content/0/card/content/0', cote: 'avant' });
  expect(viser(f, piece, boites, 200, 85)).toEqual({ cible: '/content/0/card/content/0', cote: 'apres' });
  expect(viser(f, piece, boites, 370, 60)).toEqual({ cible: '/content/0/card/content/0', cote: 'droite' });
  expect(viser(f, piece, boites, 25, 130)).toEqual({ cible: '/content/0/card/content/1', cote: 'gauche' });
});
test('un composant ne se vise pas lui-même ; un bloc se range autour des blocs', () => {
  const v = viser(f, { pointeur: '/content/0/card/content/0', nom: 'Objet' }, boites, 200, 60);
  expect(v?.cible).not.toBe('/content/0/card/content/0');
  expect(viser(f, { noeud: { card: { title: 'Autre' } }, nom: 'Section' }, boites, 200, 190)).toEqual({ cible: '/content/0', cote: 'apres' });
});
