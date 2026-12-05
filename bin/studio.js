#!/usr/bin/env node
// Studio de l'analyste : npm run studio -- <projet> [--catalogue <dossier>] [--port 8765] [--wf <clone de wf>]
// Serveur local (127.0.0.1) : résumé du projet, propositions de l'assistant (serveur MCP) ou saisies ici,
// revue ligne par ligne et décision. Documentation : docs/studio.md, « Ce qui est fait ».
import { parseArgs } from 'node:util';
import { demarrerStudio } from '../src/studio/serveur.js';

const USAGE = 'Usage : npm run studio -- <dossier-du-projet> [--catalogue <dossier>] [--port 8765] [--wf <dossier d\'un clone de wf>]';
let lus;
try {
  lus = parseArgs({
    allowPositionals: true,
    options: {
      catalogue: { type: 'string', short: 'c' },
      port: { type: 'string', short: 'p', default: '8765' },
      wf: { type: 'string' },
      aide: { type: 'boolean', short: 'h' },
    },
  });
} catch (e) {
  console.error(`${e.message}\n${USAGE}`);
  process.exit(2);
}
const { values: o, positionals } = lus;
if (o.aide) { console.log(USAGE); process.exit(0); }
if (positionals.length !== 1) { console.error(USAGE); process.exit(2); }

try {
  // wf : --wf, sinon DEFAR_WF, sinon le CDN à la version du registre (src/wf-registre.json).
  const studio = await demarrerStudio(positionals[0], { catalogue: o.catalogue, port: Number(o.port), wf: o.wf ?? process.env.DEFAR_WF ?? null });
  const resume = studio.session.resumer();
  console.log(`Studio defar — ${resume.app ?? positionals[0]}`);
  console.log(`Ouvrez : ${studio.adresse}`);
  console.log('(adresse personnelle : le jeton change à chaque lancement ; le studio n\'écoute que sur cette machine)');
  console.log(`Propositions de l'assistant : npm run assistant -- ${positionals[0]}${o.catalogue ? ` --catalogue ${o.catalogue}` : ''} (elles apparaissent dans le studio)`);
  const arreter = () => { studio.fermer().finally(() => process.exit(0)); };
  process.on('SIGINT', arreter);
  process.on('SIGTERM', arreter);
} catch (e) {
  console.error(e.code === 'EADDRINUSE' ? `le port ${o.port} est déjà pris : essayez --port 0 (port libre)` : e.message);
  process.exit(1);
}
