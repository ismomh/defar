// Régénère src/icones/tabler.json : la bibliothèque d'icônes Tabler (MIT, src/icones/LICENCE-tabler.txt) et son
// dictionnaire français (src/icones/mots.txt). Aucune dépendance d'exécution : le fichier est committé.
//   npm install --prefix <dossier vide> @tabler/icons@3.63.0
//   node scripts/importer-icones.mjs <dossier>/node_modules/@tabler/icons
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALIAS } from '../src/icones/dessin.js';

const source = process.argv[2];
if (!source) { console.error('usage : node scripts/importer-icones.mjs <paquet @tabler/icons>'); process.exit(2); }
const lire = (f) => JSON.parse(readFileSync(join(source, f), 'utf8'));
const ici = (f) => fileURLToPath(new URL(`../src/icones/${f}`, import.meta.url));
const [paquet, noms, trait, plein] = ['package.json', 'icons.json', 'tabler-nodes-outline.json', 'tabler-nodes-filled.json'].map(lire);

/** Un tracé : son « d » seul, ou [d, attributs] quand il a les siens. */
const traces = (noeuds) => noeuds.map(([balise, { d, ...reste }]) => {
  if (balise !== 'path' || !/^[a-zA-Z0-9\s.,+-]+$/.test(d)) throw new Error(`tracé inattendu : ${balise} ${d}`);
  for (const [k, v] of Object.entries(reste)) if (!['fill', 'stroke', 'opacity'].includes(k) || !/^(none|currentColor|[\d.]+)$/.test(v)) throw new Error(`attribut inattendu : ${k}="${v}"`);
  return Object.keys(reste).length ? [d, reste] : d;
});
const icones = {};
for (const { name, category, tags } of Object.values(noms).sort((a, b) => (a.name < b.name ? -1 : 1))) {
  // « -filled » désigne chez nous la version pleine ; un nom de la bibliothèque qui finit ainsi ferait double emploi.
  if (name.endsWith('-filled') || !trait[name]) { console.warn(`! ${name} : écartée`); continue; }
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) || name.startsWith('projet-')) throw new Error(`nom inattendu : ${name}`);
  icones[name] = [category || 'System', tags.map(String).join(' '), traces(trait[name]), ...(plein[name] ? [traces(plein[name])] : [])];
}
const mots = readFileSync(ici('mots.txt'), 'utf8').trim().split(/[|\n]+/).map((m) => { const [mot, liste] = m.split(':'); return [mot.trim(), liste.trim().split(',')]; });
const absents = [...new Set([...mots.flatMap(([, l]) => l), ...Object.values(ALIAS)])].filter((n) => !icones[n]);
if (absents.length) { console.error(`✗ icônes citées mais absentes de la bibliothèque : ${absents.join(', ')}`); process.exit(1); }
writeFileSync(ici('tabler.json'), `{"version":${JSON.stringify(paquet.version)},\n"mots":${JSON.stringify(mots)},\n"icones":{\n${Object.entries(icones).map(([n, x]) => `${JSON.stringify(n)}:${JSON.stringify(x)}`).join(',\n')}\n}}\n`);
copyFileSync(join(source, 'LICENSE'), ici('LICENCE-tabler.txt'));
console.log(`✓ ${Object.keys(icones).length} icônes (${Object.values(icones).filter((x) => x[3]).length} pleines), ${mots.length} mots`);
