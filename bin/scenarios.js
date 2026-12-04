#!/usr/bin/env node
// Joue les scénarios d'un projet : npm run scenarios -- <dossier> [--catalogue <dossier>]
//   [--seulement <id>]… [--url <http://hôte:port>] [--json]
// Sans --url : contre le moteur de référence, dans ce processus. Avec --url : contre une application
// fabriquée, en mode essai, par son API.
import { parseArgs } from 'node:util';
import { demarrer, ProjetInvalide } from '../src/execution/demarrage.js';
import { jouerScenarios, rapportTexte, transportHttp, transportLocal } from '../src/execution/scenarios.js';
import { formaterAnomalies } from '../src/anomalies.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    catalogue: { type: 'string', short: 'c' },
    seulement: { type: 'string', multiple: true, short: 's' },
    url: { type: 'string' },
    json: { type: 'boolean' },
  },
});
if (positionals.length !== 1) {
  console.error('Usage : npm run scenarios -- <dossier-du-projet> [--catalogue <dossier>] [--seulement <id>]… [--url <adresse>] [--json]');
  process.exit(2);
}
try {
  const { modele, essai, api, absentes } = await demarrer(positionals[0], { catalogue: values.catalogue });
  const voulus = values.seulement ?? [];
  const scenarios = essai.scenarios.filter((s) => !voulus.length || voulus.includes(s.id) || voulus.includes(s.id.split(':').pop()));
  const transport = values.url ? transportHttp(values.url) : transportLocal(api);
  const bilan = await jouerScenarios({ modele, essai, transport, scenarios });
  if (values.json) console.log(JSON.stringify({ ...bilan, absentes }, null, 2));
  else {
    console.log(rapportTexte(bilan));
    if (absentes.length && !values.url) console.log(`\nParties à implémenter sans implémentation : ${absentes.join(', ')}`);
  }
  process.exit(bilan.ok ? 0 : 1);
} catch (e) {
  if (!(e instanceof ProjetInvalide)) throw e;
  console.error(formaterAnomalies(e.anomalies));
  console.error(`\n${e.message}`);
  process.exit(1);
}
