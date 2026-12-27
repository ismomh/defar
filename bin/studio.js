#!/usr/bin/env node
// Studio de l'analyste : npm run studio -- <projet> [--catalogue <dossier>] [--port 8765] [--wf <clone de wf>]
//   [--moteur claude-code|api|simule] [--modele <modèle>] [--duree-max <s>] [--cout-max <USD>]
// Serveur local (127.0.0.1) : résumé du projet, conversation avec l'assistant (moteur d'IA remplaçable),
// propositions, revue ligne par ligne et vues métier, brouillon, besoin et hypothèses.
// Documentation : docs/studio.md, « Ce qui est fait ».
import { parseArgs } from 'node:util';
import { preparerNouveau } from '../src/studio/nouveau.js';
import { demarrerStudio } from '../src/studio/serveur.js';

const USAGE = `Usage : npm run studio -- <dossier-du-projet> [--catalogue <dossier>] [--port 8765] [--wf <dossier d'un clone de wf>]
    [--moteur claude-code|api|simule] [--modele <modèle>] [--duree-max <secondes>] [--cout-max <USD>]
  Moteur de l'assistant : --moteur, sinon DEFAR_MOTEUR, sinon claude-code (la commande claude, ou DEFAR_CLAUDE).
  Le moteur « api » lit sa clé dans ANTHROPIC_API_KEY. Limites par conversation : 900 s et 3 USD par défaut.`;
let lus;
try {
  lus = parseArgs({
    allowPositionals: true,
    options: {
      catalogue: { type: 'string', short: 'c' },
      port: { type: 'string', short: 'p', default: '8765' },
      wf: { type: 'string' },
      moteur: { type: 'string', short: 'm' },
      modele: { type: 'string' },
      'duree-max': { type: 'string' },
      'cout-max': { type: 'string' },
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

const nombre = (v, nom) => {
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) { console.error(`--${nom} attend un nombre positif (reçu : ${v})`); process.exit(2); }
  return n;
};
const limites = { dureeMax: nombre(o['duree-max'], 'duree-max'), coutMax: nombre(o['cout-max'], 'cout-max') };
for (const k of Object.keys(limites)) if (limites[k] === undefined) delete limites[k];

try {
  const nouveau = preparerNouveau();
  // wf : --wf, sinon DEFAR_WF, sinon le CDN à la version du registre (src/wf-registre.json).
  const studio = await demarrerStudio(positionals[0], { catalogue: o.catalogue, port: Number(o.port), wf: o.wf ?? process.env.DEFAR_WF ?? null, moteur: o.moteur ?? null, optionsMoteur: o.modele ? { modele: o.modele } : {}, limites });
  const resume = studio.session.resumer();
  console.log(`Studio defar — ${resume.app ?? positionals[0]}`);
  console.log(`Ouvrez : ${studio.adresse}`);
  if (nouveau) console.log(nouveau);
  console.log('(adresse personnelle : le jeton change à chaque lancement ; le studio n\'écoute que sur cette machine)');
  const dispo = await studio.conversations.disponibilite();
  const { dureeMax, coutMax } = studio.conversations.limites;
  console.log(`Assistant : moteur « ${studio.conversations.moteur.nom} » ${dispo.disponible ? 'disponible' : `indisponible (${dispo.raison})`} ; limites ${dureeMax} s, ${coutMax} USD par conversation`);
  console.log(`Ou depuis un client MCP : npm run assistant -- ${positionals[0]}${o.catalogue ? ` --catalogue ${o.catalogue}` : ''} (elles apparaissent dans le studio)`);
  const arreter = () => { studio.fermer().finally(() => process.exit(0)); };
  process.on('SIGINT', arreter);
  process.on('SIGTERM', arreter);
} catch (e) {
  console.error(e.code === 'EADDRINUSE' ? `le port ${o.port} est déjà pris : essayez --port 0 (port libre)` : e.message);
  process.exit(1);
}
