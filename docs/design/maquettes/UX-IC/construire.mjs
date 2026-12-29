// Construit la maquette UX-IC : le style du studio repris de UX-AP, le corps d'ici, et les icônes de Tabler (MIT) à part.
//   node construire.mjs <dossier de @tabler/icons> <sortie>
import { readFileSync as lire, writeFileSync as ecrire, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const [source, sortie] = process.argv.slice(2);
const ici = (n) => new URL(n, import.meta.url);
const js = (n) => JSON.parse(lire(join(source, n), 'utf8'));
const infos = js('icons.json'), trait = js('tabler-nodes-outline.json'), plein = js('tabler-nodes-filled.json');
const chemin = (noeuds) => (noeuds ?? []).map(([, a]) => a.d.replace(/^m/, 'M')).join('|');
const lignes = Object.entries(infos).filter(([n]) => trait[n]).map(([n, x]) => {
  const mots = n.split('-');
  return JSON.stringify([n, x.category, [...new Set(x.tags.map((t) => String(t).toLowerCase()))].filter((t) => !mots.includes(t)).slice(0, 10).join(' '), chemin(trait[n]), chemin(plein[n])]);
});
const noms = new Set(Object.keys(infos));
const mots = lire(ici('mots.txt'), 'utf8').trim().split(/[|\n]/).map((x) => { const [f, e] = x.split(':'); return [f, e.split(',').filter((n) => { if (!noms.has(n)) console.warn('nom inconnu', f, n); return noms.has(n); })]; });
const tete = lire(ici('../UX-AP/maquette-UX-AP.html'), 'utf8').split('</style>')[0]
  .replace(/<title>.*?<\/title>/, '<title>Maquette UX-IC : choisir une icône</title>')
  .replace(/(<meta name="claude:search" content=").*?"/, '$1Maquette interactive du studio defar : une fenêtre pour choisir une icône parmi plus de cinq mille, chercher en français, voir le résultat dans le menu ou un bouton, et importer un fichier SVG nettoyé de son code. Une liste en haut montre chaque situation."');
const corps = lire(ici('corps.html'), 'utf8').replace('/*MOTS*/[]', JSON.stringify(mots));
mkdirSync(sortie, { recursive: true });
ecrire(join(sortie, 'index.html'), tete + corps);
ecrire(join(sortie, 'icones.json'), `[\n${lignes.join(',\n')}\n]\n`);
console.log(lignes.length, 'icônes');
