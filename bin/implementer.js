#!/usr/bin/env node
// Fait écrire les parties à implémenter par un agent de code : npm run implementer -- <dossier>
//   [--catalogue <dossier>] [--cible reference|<nom>|<chemin de cible.js>] [--element <module:catégorie.nom>]… --agent "<commande>"
//   [--essais 2] [--delai <secondes>] [--atelier <dossier>]
// La commande de l'agent (ou la variable DEFAR_AGENT) est lancée dans une copie de travail du projet,
// sans les scénarios tenus à l'écart, la consigne sur son entrée standard. Voir docs/fabrication.md.
import { parseArgs } from 'node:util';
import { implementer } from '../src/fabrication/implementer.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    catalogue: { type: 'string', short: 'c' },
    cible: { type: 'string', default: 'reference' },
    element: { type: 'string', multiple: true, short: 'e' },
    agent: { type: 'string', short: 'a' },
    essais: { type: 'string', default: '2' },
    delai: { type: 'string', default: '900' },
    atelier: { type: 'string' },
    json: { type: 'boolean' },
  },
});
const agent = values.agent ?? process.env.DEFAR_AGENT;
if (positionals.length !== 1 || !agent) {
  console.error('Usage : npm run implementer -- <dossier-du-projet> [--catalogue <dossier>] [--cible <nom>] [--element <référence>]… --agent "<commande>" [--essais 2] [--delai 900]');
  process.exit(2);
}
const marques = { écrite: '✔', 'à revoir': '⚠', abandonnée: '✘' };
const bilan = await implementer({
  dossierProjet: positionals[0],
  catalogue: values.catalogue ?? null,
  cible: values.cible,
  elements: values.element ?? null,
  agent,
  essais: Number(values.essais),
  delai: Number(values.delai) * 1000,
  atelier: values.atelier ?? null,
  suivre: (e) => {
    if (values.json) return;
    if (e.statut === 'en cours') process.stderr.write(`… ${e.element}\n`);
    else if (e.juge) {
      // Fin d'atelier : les scénarios tenus à l'écart, joués sur toutes les parties écrites à la fois.
      console.log(`${marques[e.statut]} ${e.element} — scénarios tenus à l'écart : ${e.scenariosEcartes.reussis}/${e.scenariosEcartes.total}${e.statut === 'à revoir' ? ` (à revoir)\n    ${e.motif}` : ''}`);
    } else {
      console.log(`${marques[e.statut]} ${e.element} — ${e.statut} en ${e.essais} essai(s)${e.fichier ? ` : ${e.fichier}` : ''}${e.motif ? `\n    ${e.motif}` : ''}`);
    }
  },
});
if (values.json) console.log(JSON.stringify(bilan, null, 2));
else if (!bilan.resultats.length) console.log('Aucune partie à implémenter ne manque pour cette cible.');
process.exit(bilan.ok ? 0 : 1);
