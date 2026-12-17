#!/usr/bin/env node
// Dépose une ressource (fichier non JSON) hors du studio, comme la route POST /api/ressources :
//   npm run deposer -- <projet> <fichier> --comme <sorte> [<nom>] [--module <module>]
// sorte : gabarit, logo, police, fichier-d-essai, fichier-d-import (docs/conception-documents.md, section 9).
// Les octets sont contrôlés (format reconnu aux octets de tête, taille, extension, PDF sans JavaScript ni action)
// puis gardés sous <projet>/.defar/depots/<empreinte>, sous le verrou d'écriture du projet (src/ecriture.js). Rien
// n'entre dans le modèle : une opération typée citera le dépôt par son empreinte ({ "depot": "<empreinte>" }) ; un
// dépôt que rien ne cite est retiré à la publication du brouillon suivant.
import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { ErreurDepot, deposer } from '../src/depots.js';
import { SORTES_DE_RESSOURCES, decrireExtraction } from '../src/ressources.js';

const USAGE = `Usage : npm run deposer -- <projet> <fichier> --comme <sorte> [<nom>] [--module <module>]
  sorte : ${Object.keys(SORTES_DE_RESSOURCES).join(', ')}
  nom : nom du fichier dans le projet (par défaut, celui du fichier déposé)
  --module : module du projet, pour un gabarit, un fichier d'essai ou un fichier d'import d'essai`;

let lu;
try {
  lu = parseArgs({ allowPositionals: true, options: { comme: { type: 'string' }, module: { type: 'string', short: 'm' }, aide: { type: 'boolean', short: 'h' } } });
} catch (e) {
  console.error(`${e.message}\n${USAGE}`);
  process.exit(2);
}
const { values: o, positionals } = lu;
if (o.aide) { console.log(USAGE); process.exit(0); }
if (positionals.length < 2 || positionals.length > 3 || !o.comme) { console.error(USAGE); process.exit(2); }
const [projet, fichier, nomDonne] = positionals;
const sorte = SORTES_DE_RESSOURCES[o.comme];
if (!sorte) { console.error(`sorte inconnue : « ${o.comme} »\n${USAGE}`); process.exit(2); }
if (sorte.parModule && !o.module) { console.error(`un ${sorte.libelle} se dépose dans un module : --module <module>\n${USAGE}`); process.exit(2); }

let octets;
try { octets = readFileSync(fichier); } catch (e) { console.error(`${fichier} : ${e.message}`); process.exit(1); }
try {
  const r = deposer(projet, octets, { sorte: o.comme, nom: nomDonne ?? basename(fichier), module: sorte.parModule ? o.module : null, ecrivain: 'deposer' });
  console.log(`Dépôt ${r.depot} : ${sorte.libelle} « ${r.chemin} » (${decrireExtraction(r.extraction)}).`);
  console.log('Le fichier est gardé sous .defar/depots/ ; il entrera dans le modèle par une opération typée qui cite ce dépôt.');
} catch (e) {
  if (e instanceof ErreurDepot) { console.error(e.message); process.exit(1); }
  throw e;
}
