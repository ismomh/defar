import { expect, it } from 'vitest';
import { disposer, fondDuRetour, tailleDe } from '../schema/disposition';
import { svgDuSchema } from '../schema/image';
import type { NoeudSchema } from '../schema/types';

const n = (id: string, plus: Partial<NoeudSchema> = {}): NoeudSchema => ({ id, titre: id, sorte: 'Objet', ...plus });
const noeuds = [n('a', { lignes: [{ id: 'x', texte: 'X' }] }), n('b'), n('c'), n('seul'), n('seul2')];
const liens = [{ id: '1', source: 'a', cible: 'b', phrase: 'a vers b' }, { id: '2', source: 'b', cible: 'c', phrase: 'b vers c' }, { id: '3', source: 'c', cible: 'c', phrase: 'c vers c' }];

it('même modèle, même dessin, sans bloc superposé', () => {
  const p = disposer(noeuds, liens);
  expect(disposer(structuredClone(noeuds), structuredClone(liens))).toEqual(p);
  expect(Object.keys(p).sort()).toEqual(['a', 'b', 'c', 'seul', 'seul2']);
  const boites = noeuds.map((x) => ({ ...p[x.id], ...tailleDe(x) }));
  for (const [i, a] of boites.entries()) for (const b of boites.slice(i + 1)) expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
});
it('l\'image échappe les textes du modèle et dit les marques en mots', () => {
  const { svg } = svgDuSchema('Schéma', [n('a', { titre: '<script>&', marque: 'ajoute' }), n('b')], liens.slice(0, 1), disposer(noeuds, liens));
  expect(svg).not.toContain('<script>');
  expect(svg).toContain('&lt;script&gt;&amp;');
  expect(svg).toContain('Ajouté');
});
it('un retour en arrière passe sous les blocs qu\'il longe, dans la page comme dans l\'image', () => {
  const retour = { id: '4', source: 'c', cible: 'a', phrase: 'c vers a' };
  const p = disposer(noeuds.slice(0, 3), [...liens.slice(0, 2), retour]);
  const fond = fondDuRetour(retour, noeuds.slice(0, 3), p)!;
  for (const x of noeuds.slice(0, 3)) expect(fond).toBeGreaterThan(p[x.id].y + tailleDe(x).height);
  expect(fondDuRetour(liens[0], noeuds.slice(0, 3), p)).toBeNull();
  expect(svgDuSchema('S', noeuds.slice(0, 3), [retour], p).svg).toContain(`L${p.a.x} ${fond}`);
});
