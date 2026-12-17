#!/usr/bin/env node
// Banc du studio à l'échelle (chantier 14, docs/conception-studio-echelle.md, section 4), à la main :
//   node scripts/mesurer-studio.mjs [<exemple ou dossier>] [--catalogue examples/catalogue] [--wf <clone de wf>]
//     [--sortie mesures.json] [--sans-navigateur] [--sans-revue] [--sans-assistant] [--sans-edition]
// Le projet (guichet-epreuve par défaut) est copié dans un dossier temporaire, sans son .defar : le studio y
// écrit. Mesures : API (taille et temps de /api/projet, index et fiches, aperçus hors cache), parcours
// de l'assistant (s'il est décrit pour ce projet), et dans Chromium : chaque vue (nœuds, hauteur, temps
// d'entrée, défilement horizontal à 1360 et à 390 px), atteindre la 45e entité et le 68e écran, revue du
// renommage (dans le studio et exportée), revue exportée de deux lignes, redessin poussé ; puis celles de l'édition
// directe (chantier 13, tests/studio-echelle/edition.js, sur une copie neuve : saisies par le chemin d'aujourd'hui,
// première saisie à froid, écritures de deux processus, écrivain tué, page qui saisit, relecture d'un brouillon de
// 150 changements). Les chiffres sont comparés aux cibles de tests/studio-echelle/cibles.js (étape courante de
// chaque chantier).
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { demarrerStudio } from '../src/studio/serveur.js';
import { CATALOGUE, RACINE, copierProjet } from '../tests/studio-echelle/banc.js';
import { mesurerEpreuve } from '../tests/studio-echelle/mesures.js';
import { ETAPES, evaluerCibles, tableauCibles } from '../tests/studio-echelle/cibles.js';

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    catalogue: { type: 'string', default: CATALOGUE }, wf: { type: 'string' }, sortie: { type: 'string' },
    'sans-navigateur': { type: 'boolean', default: false }, 'sans-revue': { type: 'boolean', default: false }, 'sans-assistant': { type: 'boolean', default: false },
    'sans-edition': { type: 'boolean', default: false },
  },
});
const projet = positionals[0] ?? 'guichet-epreuve';
const wf = o.wf ?? process.env.DEFAR_WF ?? join(RACINE, '..', 'wf');
const temporaire = mkdtempSync(join(tmpdir(), 'defar-banc-studio-'));
try {
  const nom = projet.split(/[\\/]/).filter(Boolean).at(-1);
  const dossier = copierProjet(projet, join(temporaire, nom));
  let chromium = null;
  if (!o['sans-navigateur']) ({ chromium } = createRequire(import.meta.url)('playwright'));
  const mesures = await mesurerEpreuve({
    projet: nom, dossier, catalogue: resolve(o.catalogue), wf, demarrerStudio, chromium,
    revue: !o['sans-revue'], assistant: !o['sans-assistant'], edition: !o['sans-edition'],
    copier: (suffixe) => copierProjet(projet, join(temporaire, `${nom}-${suffixe}`)),
    journal: (x) => process.stderr.write(`${x}\n`),
  });
  const verdicts = evaluerCibles(mesures, ETAPES);
  process.stdout.write(`${tableauCibles(verdicts, ETAPES)}\n`);
  if (o.sortie) writeFileSync(resolve(o.sortie), `${JSON.stringify({ projet: nom, etape: ETAPES[14], etape13: ETAPES[13], date: new Date().toISOString(), mesures, verdicts }, null, 2)}\n`);
} finally {
  rmSync(temporaire, { recursive: true, force: true });
}
