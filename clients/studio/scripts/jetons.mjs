// Écrit src/atelier/jetons.css depuis docs/design/systeme-atelier/tokens.json, seule source des jetons
// (docs/refonte-studio-defar.md, section 7.1) : un nom de variable par jeton, thème sombre selon la préférence du système.
//   npm run jetons
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SOURCE = new URL('../../../docs/design/systeme-atelier/tokens.json', import.meta.url);
export const SORTIE = new URL('../src/atelier/jetons.css', import.meta.url);

/** Feuille des jetons, telle qu'elle doit être écrite. */
export function feuilleDesJetons(jetons = JSON.parse(readFileSync(fileURLToPath(SOURCE.href), 'utf8'))) {
  const clair = [];
  const sombre = [];
  const poser = (nom, valeur) => {
    if (typeof valeur === 'string') { clair.push(`--${nom}: ${valeur};`); return; }
    clair.push(`--${nom}: ${valeur.light};`);
    sombre.push(`--${nom}: ${valeur.dark};`);
  };
  for (const bloc of ['color', 'spacing', 'radius', 'shadow', 'size']) for (const t of jetons[bloc].tokens) poser(t.name, t.value);
  for (const [nom, famille] of Object.entries(jetons.type.families)) poser(`font-${nom}`, famille);
  for (const g of jetons.type.groups) {
    for (const s of g.styles) {
      poser(`type-${s.name}`, `${s.fontWeight} ${s.fontSize}/${s.lineHeight} var(--font-${g.family})`);
      if (s.letterSpacing) poser(`tracking-${s.name}`, s.letterSpacing);
    }
  }
  const bloc = (lignes, retrait) => lignes.map((l) => `${retrait}${l}`).join('\n');
  return `/* Jetons du système de design defar Atelier. Fichier généré par « npm run jetons » depuis
   docs/design/systeme-atelier/tokens.json : ne pas le modifier à la main. */
:root {
  color-scheme: light;
${bloc(clair, '  ')}
}
@media (prefers-color-scheme: dark) {
  :root {
    color-scheme: dark;
${bloc(sombre, '    ')}
  }
}
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writeFileSync(fileURLToPath(SORTIE), feuilleDesJetons());
