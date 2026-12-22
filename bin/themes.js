#!/usr/bin/env node
// Vérifier les thèmes d'une organisation avant de les livrer : npm run themes -- <themes.json>
// Forme du fichier, puis contrastes WCAG 2.2 AA de chaque thème en clair et en sombre. Code de sortie 1 à la première faute.
import { readFileSync } from 'node:fs';
import { fautesDeContraste, lireThemes } from '../src/themes.js';

const [fichier, ...reste] = process.argv.slice(2);
if (!fichier || reste.length) {
  console.error('Usage : npm run themes -- <themes.json>');
  process.exit(2);
}
let texte;
try { texte = readFileSync(fichier, 'utf8'); } catch (e) {
  console.error(`Fichier illisible : ${e.message}`);
  process.exit(2);
}
const { color } = JSON.parse(readFileSync(new URL('../docs/design/systeme-applications/tokens.json', import.meta.url), 'utf8'));
const { themes, defaut, fautes } = lireThemes(texte);
for (const f of fautes) console.error(`ERREUR  ${f}`);
let nombre = fautes.length;
for (const [nom, theme] of Object.entries(themes)) {
  const contrastes = fautesDeContraste(theme, color);
  nombre += contrastes.length;
  console.log(`${nom}${nom === defaut ? ' (par défaut)' : ''} : ${contrastes.length ? `${contrastes.length} contraste(s) insuffisant(s)` : 'contrastes conformes, en clair et en sombre'}`);
  for (const c of contrastes) console.error(`ERREUR  ${c}`);
}
process.exit(nombre ? 1 : 0);
