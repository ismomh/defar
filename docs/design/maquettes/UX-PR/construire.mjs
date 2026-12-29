// Construit la maquette UX-PR : style et icônes du studio repris de UX-AP, corps d'ici.   node construire.mjs <sortie.html>
import { readFileSync as lire, writeFileSync as ecrire } from 'node:fs';
const ap = lire(new URL('../UX-AP/maquette-UX-AP.html', import.meta.url), 'utf8');
const tete = ap.split('</style>')[0].replace(/<title>.*?<\/title>/, '<title>Maquette UX-PR : décider des changements</title>')
  .replace(/(<meta name="claude:search" content=").*?"/, '$1Maquette interactive du studio defar : une seule page Changements, de la proposition au brouillon puis à la publication, et une relecture par questions claires avec l\'écran avant et après. Une liste en haut montre chaque situation."');
ecrire(process.argv[2], tete + lire(new URL('corps.html', import.meta.url), 'utf8').replace('/*ICONES*/', /const T=\{.*?\};/s.exec(ap)[0]));
