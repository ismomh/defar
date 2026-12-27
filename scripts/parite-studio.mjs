#!/usr/bin/env node
// Écrit la page docs/design/refonte-studio/parite.md depuis parite.json (docs/refonte-studio-defar.md, lot S0).
//   node scripts/parite-studio.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DOSSIER = new URL('../docs/design/refonte-studio/', import.meta.url);
export const lireParite = () => JSON.parse(readFileSync(new URL('parite.json', DOSSIER), 'utf8'));

/** Table de parité, une section par lot et par page. */
export function tableDeParite(lignes) {
  const nom = (t) => (t ? `\`${t.split('/').pop()}\`` : 'aucun');
  const faits = lignes.filter((l) => l.apres).length;
  const morceaux = [`# Parité du studio : avant et après la refonte

Page générée depuis \`parite.json\` par \`node scripts/parite-studio.mjs\` ; ne pas la modifier à la main.

Chaque geste du client d'avant la refonte a sa ligne. \`tests/refonte-parite.test.js\` lit ce client et échoue s'il y manque une opération, une route, un bouton, une page ou une adresse. « Avant » : le test qui nomme aujourd'hui ce geste ; « opération » veut dire que ce test ne passe pas par un navigateur, ce qui n'exclut pas qu'un parcours remplisse le formulaire sans le nommer. « Après » : le test du nouveau client. L'ancien client ne part que lorsque toutes les lignes ont le leur.

**${faits} lignes sur ${lignes.length} refaites.**
`];
  let titre = null;
  for (const l of lignes) {
    const t = `## ${l.lot} : ${l.page}`;
    if (t !== titre) { morceaux.push(`\n${t}\n\n| Geste | Avant | Après |\n|---|---|---|\n`); titre = t; }
    morceaux.push(`| ${l.geste} | ${nom(l.avant)}${l.niveau === 'opération' ? ' (opération)' : ''} | ${l.apres ? nom(l.apres) : ''} |\n`);
  }
  return morceaux.join('');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(fileURLToPath(new URL('parite.md', DOSSIER)), tableDeParite(lireParite().lignes));
}
