import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import type { DessinDIcone } from '../api/types';
import { icone, iconeConnue, poserLesDessins } from './icones';

afterEach(() => poserLesDessins(undefined));
const trait: DessinDIcone = { viewBox: '0 0 24 24', attrs: { fill: 'none', stroke: 'currentColor', 'stroke-width': '2' }, shapes: [['g', { transform: 'translate(1 1)' }, [['path', { d: 'M1 1h2' }]]]] };

describe('icônes servies avec le modèle', () => {
  it('se dessinent ; un nom non servi garde celle d\'Ant Design, puis le repli', () => {
    const erreurs = vi.spyOn(console, 'error');
    poserLesDessins({ truck: trait });
    const { container } = render(<>{icone('truck')}{icone('home')}{icone('inconnue')}{icone('inconnue', false)}</>);
    expect(container.querySelector('svg[viewBox="0 0 24 24"] g[stroke-width="2"] > g[transform] > path')?.getAttribute('d')).toBe('M1 1h2');
    expect(container.querySelectorAll('svg')).toHaveLength(3);
    expect(container.querySelector('.df-icone-inconnue')).not.toBeNull();
    expect([iconeConnue('truck'), iconeConnue('inconnue'), iconeConnue('toString')]).toEqual([true, false, false]);
    expect(erreurs).not.toHaveBeenCalled();
  });
  it('un dessin troué passe par un masque, propre à chaque dessin', () => {
    poserLesDessins({ m: { ...trait, mask: true } });
    const { container } = render(<>{icone('m')}{icone('m')}</>);
    const ids = [...container.querySelectorAll('mask')].map((x) => x.id);
    expect(new Set(ids).size).toBe(2);
    expect(container.querySelector('rect')?.getAttribute('mask')).toBe(`url(#${ids[0]})`);
  });
  it('ne dessine que des formes, quoi qu\'on lui serve', () => {
    poserLesDessins({ x: { viewBox: '0 0 1 1', attrs: { onLoad: 'vol()' }, shapes: [['script', {}], ['path', { d: 'M0 0', onclick: 'vol()', 'xlink:href': 'x', style: 'x' }]] } });
    const { container } = render(<>{icone('x')}</>);
    expect(container.innerHTML).not.toMatch(/script|vol|href|style/);
  });
});
