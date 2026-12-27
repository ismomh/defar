import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { feuilleDesJetons } from '../../scripts/jetons.mjs';

it('la feuille des jetons est celle de docs/design/systeme-atelier/tokens.json (npm run jetons)', () => {
  expect(readFileSync('src/atelier/jetons.css', 'utf8')).toBe(feuilleDesJetons(JSON.parse(readFileSync('../../docs/design/systeme-atelier/tokens.json', 'utf8'))));
});
it('seule la feuille des jetons porte des couleurs', () => {
  for (const f of ['atelier/atelier.css', 'cadre/cadre.css', 'gabarits/gabarits.css', 'schema/schema.css']) {
    const css = readFileSync(`src/${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css.match(/#[0-9a-f]{3,8}\b(?![^{]*\{)/gi)?.filter((c) => c !== '#fff') ?? [], f).toEqual([]);
  }
});
