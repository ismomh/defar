#!/usr/bin/env node
// Valide un dossier de projet : npm run valider -- <dossier> [--catalogue <dossier>]
import { parseArgs } from 'node:util';
import { validerProjet } from '../src/validateur.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { lecteurDossier } from '../src/lieux.js';
import { formaterReleve } from '../src/capacites.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { catalogue: { type: 'string', short: 'c' } },
});
if (positionals.length !== 1) {
  console.error('Usage : npm run valider -- <dossier-du-projet> [--catalogue <dossier-du-catalogue>]');
  process.exit(2);
}
const { valide, anomalies, releve } = await validerProjet(positionals[0], { catalogue: values.catalogue });
if (anomalies.length) console.log(formaterAnomalies(anomalies, { lire: lecteurDossier(positionals[0]) }));
// Relevé des capacités (docs/conception-capacites.md, décision 4) : information, pas une anomalie.
const informations = formaterReleve(releve);
if (informations) console.log(`${anomalies.length ? '\n' : ''}${informations}`);
const nb = (g) => anomalies.filter((a) => a.gravite === g).length;
console.log(`\n${valide ? 'Projet valide' : 'Projet invalide'} : ${nb('erreur')} erreur(s), ${nb('avertissement')} avertissement(s).`);
process.exit(valide ? 0 : 1);
