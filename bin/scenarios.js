#!/usr/bin/env node
// Joue les scénarios d'un projet : npm run scenarios -- <dossier> [--catalogue <dossier>]
//   [--seulement <id>]… [--url <http://hôte:port> [--sans-historique] [--sans-courriels] | --cible <nom> [--ilot <fichier>]] [--json]
// Sans --url ni --cible : contre le moteur de référence, dans ce processus. Avec --url : contre une
// application fabriquée, en mode essai, par son API. Avec --cible : l'application de cette cible est
// assemblée, construite et démarrée (dans un dossier temporaire), puis jouée par son API ; avec en plus
// --ilot, seul ce fichier d'implémentation est construit (compilation), si la cible sait le faire.
// --sans-historique : avec --url, les constats history ne sont pas rejoués (application d'une cible qui ne
// sert pas encore GET …/_history) ; ils sont comptés dans le rapport. Avec --cible, la cible le déclare.
// --sans-courriels : de même pour les constats emailed.
import { parseArgs } from 'node:util';
import { demarrer, ProjetInvalide } from '../src/execution/demarrage.js';
import { jouerScenarios, rapportTexte, transportHttp, transportLocal } from '../src/execution/scenarios.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { chargerCible, cibleDeReference } from '../src/fabrication/cibles.js';
import { jouerSur } from '../src/fabrication/jouer.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    catalogue: { type: 'string', short: 'c' },
    seulement: { type: 'string', multiple: true, short: 's' },
    url: { type: 'string' },
    'sans-historique': { type: 'boolean' },
    'sans-courriels': { type: 'boolean' },
    cible: { type: 'string' },
    ilot: { type: 'string' },
    json: { type: 'boolean' },
  },
});
if (positionals.length !== 1) {
  console.error('Usage : npm run scenarios -- <dossier-du-projet> [--catalogue <dossier>] [--seulement <id>]… [--url <adresse> [--sans-historique] [--sans-courriels] | --cible <nom> [--ilot <fichier>]] [--json]');
  process.exit(2);
}
const voulus = values.seulement ?? [];
const garder = (s) => !voulus.length || voulus.includes(s.id) || voulus.includes(s.id.split(':').pop());
if (values.cible && values.cible !== cibleDeReference.nom) {
  const cible = await chargerCible(values.cible);
  if (values.ilot) {
    if (!cible.verifierIlot) {
      console.log(`La cible ${cible.nom} ne sait pas construire un îlot seul : jouez les scénarios (sans --ilot).`);
      process.exit(0);
    }
    const { ok, sortie } = await cible.verifierIlot({ fichier: values.ilot });
    if (sortie) console.log(sortie);
    console.log(ok ? `${values.ilot} se construit sur la cible ${cible.nom}.` : `${values.ilot} ne se construit pas sur la cible ${cible.nom}.`);
    process.exit(ok ? 0 : 1);
  }
  try {
    const bilan = await jouerSur({ cible, dossierProjet: positionals[0], catalogue: values.catalogue, garder });
    console.log(values.json ? JSON.stringify(bilan, null, 2) : rapportTexte(bilan));
    process.exit(bilan.ok ? 0 : 1);
  } catch (e) {
    console.error(`L'application de la cible ${cible.nom} n'a pas pu être construite ou démarrée : ${e.message}`);
    process.exit(1);
  }
}
try {
  const { modele, essai, ressources, api, absentes } = await demarrer(positionals[0], { catalogue: values.catalogue });
  const scenarios = essai.scenarios.filter(garder);
  const transport = values.url ? transportHttp(values.url) : transportLocal(api);
  const bilan = await jouerScenarios({ modele, essai, transport, scenarios, historique: !(values.url && values['sans-historique']), courriels: !(values.url && values['sans-courriels']), ressources });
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
