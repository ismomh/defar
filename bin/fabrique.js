#!/usr/bin/env node
// Fabrique du Studio Web (docs/studio-web.md, « Fabriquer et télécharger une application ») : npm run fabrique
//   DEFAR_STUDIO_FABRIQUE : dossier partagé avec le studio. Demande Java 21, Maven, PostgreSQL 16, zip et l'interface web construite.
//   --etat   dit si une fabrique bat dans ce dossier (sortie 1 sinon)
import { join, resolve } from 'node:path';
import { creerFabrique } from '../src/studio-web/fabrique.js';
import { lireJson, SILENCE } from '../src/studio-web/file-fabrique.js';

const racine = process.env.DEFAR_STUDIO_FABRIQUE?.trim();
if (!racine) {
  console.error('réglage absent : DEFAR_STUDIO_FABRIQUE');
  process.exit(2);
}
if (process.argv[2] === '--etat') process.exit(Date.now() - Date.parse(lireJson(join(racine, 'battement.json'))?.le) < SILENCE ? 0 : 1);
const fabrique = creerFabrique({ racine: resolve(racine) });
console.log('Fabrique prête.');
let arret = false;
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { if (!arret) { arret = true; fabrique.fermer().finally(() => process.exit(0)); } });
