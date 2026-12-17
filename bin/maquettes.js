#!/usr/bin/env node
// Maquettes wf navigables d'une application : node bin/maquettes.js <projet> [--catalogue <dossier>]
//   --sortie <dossier> [--persona <nom>]… [--wf <dossier ou URL>] [--theme sketch|clean] [--scenario <id>[@n]]
// Déterministe : deux exécutions donnent les mêmes fichiers. Documentation : docs/maquettes.md.
import { parseArgs } from 'node:util';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { genererMaquettes } from '../src/maquettes/index.js';
import { ProjetInvalide } from '../src/execution/demarrage.js';
import { formaterAnomalies } from '../src/anomalies.js';

const USAGE = 'Usage : node bin/maquettes.js <projet> [--catalogue <dossier>] --sortie <dossier> [--persona <nom>]… [--wf <dossier ou URL>] [--theme sketch|clean] [--scenario <id>[@n]]';

let arguments_;
try {
  arguments_ = parseArgs({
    allowPositionals: true,
    options: {
      catalogue: { type: 'string', short: 'c' },
      sortie: { type: 'string', short: 'o' },
      persona: { type: 'string', multiple: true, short: 'p' },
      wf: { type: 'string' },
      theme: { type: 'string', default: 'sketch' },
      scenario: { type: 'string' },
      aide: { type: 'boolean', short: 'h' },
    },
  });
} catch (e) {
  console.error(`${e.message}\n${USAGE}`);
  process.exit(2);
}
const { values: o, positionals } = arguments_;
if (o.aide) { console.log(USAGE); process.exit(0); }
if (positionals.length !== 1 || !o.sortie) { console.error(USAGE); process.exit(2); }
if (!['sketch', 'clean'].includes(o.theme)) { console.error(`thème inconnu : ${o.theme} (sketch ou clean)`); process.exit(2); }

// wf : CDN (défaut), copie locale d'un dossier (pages consultables hors ligne) ou adresse.
let wf = { mode: 'cdn' };
let libLocale = null;
if (o.wf) {
  if (/^https?:\/\//.test(o.wf)) wf = { mode: 'url', base: o.wf };
  else {
    const dossier = resolve(o.wf);
    libLocale = [join(dossier, 'lib'), dossier].find((d) => existsSync(join(d, 'wf.js')) && existsSync(join(d, 'wf.css')));
    if (!libLocale) { console.error(`wf.js et wf.css introuvables dans ${dossier} (ni dans ${join(dossier, 'lib')})`); process.exit(2); }
    wf = { mode: 'local' };
  }
}

try {
  const { fichiers, avertissements, resume } = await genererMaquettes({
    dossier: positionals[0], catalogue: o.catalogue, personas: o.persona ?? [], wf, theme: o.theme, scenario: o.scenario ?? null,
  });
  const sortie = resolve(o.sortie);
  let ecrits = 0;
  for (const f of fichiers) {
    const chemin = join(sortie, f.chemin);
    if (existsSync(chemin) && (await readFile(chemin, 'utf8')) === f.contenu) continue;
    await mkdir(dirname(chemin), { recursive: true });
    await writeFile(chemin, f.contenu);
    ecrits += 1;
  }
  if (libLocale) {
    await mkdir(join(sortie, 'lib'), { recursive: true });
    for (const nom of ['wf.js', 'wf.css']) await copyFile(join(libLocale, nom), join(sortie, 'lib', nom));
  }
  console.log(`${resume.application} : ${resume.pages} pages, ${resume.processus} processus${resume.personas.length ? `, ${resume.personas.map((p) => `${p.id} ${p.pages}`).join(', ')}` : ''}`);
  if (resume.scenario) console.log(`Données après ${resume.scenario.etapes}/${resume.scenario.total} étape(s) du scénario ${resume.scenario.id}`);
  console.log(`${fichiers.length} fichier(s) dans ${sortie}, ${ecrits} écrit(s)${libLocale ? ', wf copié dans lib/' : ''}`);
  for (const a of avertissements) console.log(`! ${a}`);
  process.exit(avertissements.length ? 1 : 0);
} catch (e) {
  if (e instanceof ProjetInvalide) {
    console.error(formaterAnomalies(e.anomalies));
    console.error(`\n${e.message}`);
    process.exit(1);
  }
  console.error(e.message);
  process.exit(1);
}
