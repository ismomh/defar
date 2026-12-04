#!/usr/bin/env node
// Fabrique et vérifie une application : npm run fabriquer -- <dossier> [--catalogue <dossier>]
//   [--cible reference|spring-react|…] [--sortie <dossier>] [--jusqu-a <rang>] [--json]
// La chaîne est décrite dans docs/fabrication.md. Sans --cible, c'est l'exécution de référence qui est
// vérifiée (rien n'est construit). Le bon de livraison est écrit dans le dossier de sortie.
import { parseArgs } from 'node:util';
import { fabriquer } from '../src/fabrication/chaine.js';
import { bonEnMarkdown } from '../src/fabrication/bon.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    catalogue: { type: 'string', short: 'c' },
    cible: { type: 'string', default: 'reference' },
    sortie: { type: 'string', short: 'o' },
    'jusqu-a': { type: 'string', default: '5' },
    json: { type: 'boolean' },
  },
});
if (positionals.length !== 1) {
  console.error('Usage : npm run fabriquer -- <dossier-du-projet> [--catalogue <dossier>] [--cible <nom>] [--sortie <dossier>] [--jusqu-a <rang>] [--json]');
  process.exit(2);
}
const marques = { réussi: '✔', échoué: '✘' };
const bon = await fabriquer({
  dossierProjet: positionals[0],
  catalogue: values.catalogue,
  cible: values.cible,
  sortie: values.sortie ?? null,
  jusquA: Number(values['jusqu-a']),
  suivre: (e) => {
    if (values.json) return;
    if (e.statut === 'en cours') process.stderr.write(`… rang ${e.rang} — ${e.titre}\n`);
    else {
      console.log(`${marques[e.statut] ?? '—'} rang ${e.rang} — ${e.titre} : ${e.resume}`);
      for (const echec of (e.echecs ?? []).slice(0, 20)) console.log(`    ${echec}`);
      if ((e.echecs ?? []).length > 20) console.log(`    … et ${e.echecs.length - 20} autre(s)`);
    }
  },
});
if (values.json) console.log(JSON.stringify(bon, null, 2));
else {
  console.log(`\nVerdict : ${bon.verdict}${bon.reserves.length ? ` (${bon.reserves.length} réserve(s))` : ''}`);
  if (values.sortie) console.log(`Bon de livraison : ${values.sortie}/bon-de-livraison.md`);
  else console.log(`\n${bonEnMarkdown(bon)}`);
}
process.exit(bon.verdict === 'non conforme' ? 1 : 0);
