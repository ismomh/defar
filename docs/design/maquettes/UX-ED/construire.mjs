// Construit la maquette UX-ED : style et icônes du studio repris de UX-AP, composants de UX-AN, corps d'ici.   node construire.mjs <sortie.html>
import { readFileSync as lire, writeFileSync as ecrire } from 'node:fs';
const ici = (f) => lire(new URL(f, import.meta.url), 'utf8');
const ap = ici('../UX-AP/maquette-UX-AP.html'), an = ici('../UX-AN/corps.html').split('</style>')[0];
const tete = ap.split('</style>')[0].replace(/<title>.*?<\/title>/, '<title>Maquette UX-ED : espace développeur</title>')
  .replace(/(<meta name="claude:search" content=").*?"/, '$1Maquette interactive du studio defar : la liste des parties d\'une application à écrire en code, leur écriture et leur essai sur les scénarios, le travail avec un agent de code, puis la relecture par une autre personne. Une liste en haut montre chaque situation."');
// Un guillemet ne se sépare jamais de son mot en fin de ligne.
const lier = (t) => t.replace(/« /g, '«\u00a0').replace(/ »/g, '\u00a0»');
ecrire(process.argv[2], tete + an + lier(ici('corps.html')).replace('/*ICONES*/', () => /const T=\{.*?\};/s.exec(ap)[0]));
