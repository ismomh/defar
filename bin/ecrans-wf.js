#!/usr/bin/env node
// Aller-retour des écrans du modèle avec l'éditeur de wf (docs/ecrans-wf.md).
//   Export : node bin/ecrans-wf.js <projet> [--catalogue <dossier>] [--sortie <dossier>] [--module <nom>]…
//   Import : node bin/ecrans-wf.js <projet> [--catalogue <dossier>] --importer <app.json> [--module <nom>] [--essai]
// L'export lit le brouillon ouvert s'il y en a un ; l'import écrit dans le brouillon, ouvert d'office (décision 5 de
// docs/conception-edition-directe.md), sous le verrou d'écriture du projet.
import { parseArgs } from 'node:util';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { exporterEcrans, importerEcrans, noterExport, ErreurEcransWf } from '../src/ecrans-wf.js';
import { formaterAnomalies } from '../src/anomalies.js';

const USAGE = `Usage :
  node bin/ecrans-wf.js <projet> [--catalogue <dossier>] [--sortie <dossier>] [--module <nom>]…
  node bin/ecrans-wf.js <projet> [--catalogue <dossier>] --importer <app.json> [--module <nom>] [--essai]`;

let arguments_;
try {
  arguments_ = parseArgs({
    allowPositionals: true,
    options: {
      catalogue: { type: 'string', short: 'c' },
      sortie: { type: 'string', short: 'o', default: 'ecrans-wf' },
      module: { type: 'string', multiple: true, short: 'm' },
      importer: { type: 'string', short: 'i' },
      essai: { type: 'boolean' },
      aide: { type: 'boolean', short: 'h' },
    },
  });
} catch (e) {
  console.error(`${e.message}\n${USAGE}`);
  process.exit(2);
}
const { values: o, positionals } = arguments_;
if (o.aide) { console.log(USAGE); process.exit(0); }
if (positionals.length !== 1) { console.error(USAGE); process.exit(2); }
const [projet] = positionals;

try {
  if (o.importer) {
    if ((o.module ?? []).length > 1) { console.error('--importer : un seul --module'); process.exit(2); }
    let application;
    try { application = JSON.parse(await readFile(o.importer, 'utf8')); } catch (e) { throw new ErreurEcransWf(`${o.importer} : ${e.message}`); }
    const r = await importerEcrans({ dossier: projet, catalogue: o.catalogue, application, module: o.module?.[0] ?? null, ecrire: !o.essai });
    for (const a of r.avertissements) console.log(`! ${a}`);
    if (!r.operations.length) {
      console.log(`Module ${r.module} : aucun écran modifié, aucun fichier écrit.`);
      process.exit(0);
    }
    for (const c of r.changements) console.log(`- ${c.resume}`);
    if (r.introduites.length) console.log(formaterAnomalies(r.introduites));
    console.log(o.essai
      ? `Module ${r.module} : ${r.operations.length} opération(s) valides, rien n'est écrit (--essai).`
      : `Module ${r.module} : ${r.ecrits.length} fichier(s) écrit(s) dans le brouillon ${r.brouillon} (étape ${r.etape}, éditeur de wireframes)${r.ecrits.length ? ` : ${r.ecrits.join(', ')}` : ''}. Relisez et publiez le brouillon dans le studio.`);
    process.exit(0);
  }

  const { fichiers, applications, traces } = await exporterEcrans({ dossier: projet, catalogue: o.catalogue, modules: o.module ?? [] });
  // La trace de l'export (.defar/ecrans-wf/) : l'import refusera un écran retouché depuis dans le studio.
  noterExport(projet, traces);
  const sortie = resolve(o.sortie);
  let ecrits = 0;
  for (const f of fichiers) {
    const chemin = join(sortie, f.chemin);
    if (existsSync(chemin) && (await readFile(chemin, 'utf8')) === f.contenu) continue;
    await mkdir(dirname(chemin), { recursive: true });
    await writeFile(chemin, f.contenu);
    ecrits += 1;
  }
  for (const { module, application } of applications) console.log(`${module} : ${application.screens.length} écran(s) → ${join(sortie, module, 'app.json')}`);
  console.log(`${fichiers.length} fichier(s) dans ${sortie}, ${ecrits} écrit(s). Édition : wf edit (dans le dossier du module) ; retour : --importer <app.json>`);
  process.exit(0);
} catch (e) {
  if (e instanceof ErreurEcransWf) {
    if (e.anomalies.length) console.error(formaterAnomalies(e.anomalies));
    console.error(e.message);
    process.exit(1);
  }
  throw e;
}
