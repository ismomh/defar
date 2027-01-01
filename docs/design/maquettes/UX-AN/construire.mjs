// Construit la maquette UX-AN : style et icônes du studio repris de UX-AP, corps d'ici.   node construire.mjs <sortie.html>
import { readFileSync as lire, writeFileSync as ecrire } from 'node:fs';
const ap = lire(new URL('../UX-AP/maquette-UX-AP.html', import.meta.url), 'utf8');
const tete = ap.split('</style>')[0].replace(/<title>.*?<\/title>/, '<title>Maquette UX-AN : aider l\'analyste</title>')
  .replace(/(<meta name="claude:search" content=").*?"/, '$1Maquette interactive du studio defar, en quatre idées : demander « Pourquoi ? » pendant un essai, voir la suite logique après chaque geste, garder l\'application visible à côté de ce qu\'on modifie, écrire toute condition comme une phrase. Une liste en haut montre chaque situation."');
ecrire(process.argv[2], tete + lire(new URL('corps.html', import.meta.url), 'utf8').replace('/*ICONES*/', () => /const T=\{.*?\};/s.exec(ap)[0]));
