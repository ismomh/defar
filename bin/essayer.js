#!/usr/bin/env node
// Essayer une application sans la fabriquer : npm run essayer -- <dossier> [--catalogue <dossier>]
//   [--themes <themes.json>] [--port 8080] [--hote 127.0.0.1] [--interface <dossier d'une interface construite>]
// Le modèle est exécuté tel quel par le moteur de référence, avec le jeu d'essai du projet ; l'API est
// celle de docs/contrat-api.md, en mode essai (les personas de trial.json servent d'utilisateurs).
import { parseArgs } from 'node:util';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { demarrer, lancerPassages, ProjetInvalide } from '../src/execution/demarrage.js';
import { creerServeur, ecouter } from '../src/execution/serveur.js';
import { formaterAnomalies } from '../src/anomalies.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    catalogue: { type: 'string', short: 'c' },
    port: { type: 'string', short: 'p', default: '8080' },
    hote: { type: 'string', default: '127.0.0.1' },
    interface: { type: 'string', short: 'i' },
    themes: { type: 'string' },
    'horloge-reelle': { type: 'boolean' },
  },
});
if (positionals.length !== 1) {
  console.error('Usage : npm run essayer -- <dossier-du-projet> [--catalogue <dossier>] [--port 8080] [--interface <dossier>] [--themes <themes.json>] [--horloge-reelle]');
  process.exit(2);
}
try {
  // Avec --horloge-reelle, l'horloge est libérée et les minuteurs initialisés à l'heure réelle.
  const { moteur, api, essai, absentes, modele, avertissements } = await demarrer(positionals[0], { catalogue: values.catalogue, horlogeReelle: Boolean(values['horloge-reelle']), environnement: values.themes ? { ...process.env, DEFAR_THEMES: values.themes } : process.env });
  const parDefaut = fileURLToPath(new URL('../clients/web/dist', import.meta.url));
  const statique = values.interface ?? (existsSync(parDefaut) ? parDefaut : null);
  const { adresse } = await ecouter(creerServeur(api, { statique }), { port: Number(values.port), hote: values.hote });
  // Quand l'horloge tourne, le passage (échéances d'approbation, minuteurs échus, livraison et tentatives
  // d'appel dues) est fait toutes les minutes, protégé : une erreur est consignée et le serveur continue ;
  // sans --horloge-reelle, aucun passage spontané.
  if (values['horloge-reelle']) lancerPassages(moteur);
  console.log(`${modele.app.label} — aperçu sur ${adresse}${statique ? '' : ' (API seule : aucune interface construite)'}`);
  console.log(`Horloge : ${values['horloge-reelle'] ? 'réelle' : `figée au ${moteur.instant()}`}`);
  console.log(`Personas : ${Object.entries(essai.personas).map(([id, p]) => `${id} (${p.roles.join(', ')})`).join(' ; ')}`);
  if (absentes.length) console.log(`Parties à implémenter sans implémentation (comportement par défaut) : ${absentes.join(', ')}`);
  for (const a of avertissements) console.log(`Avertissement : ${a}`);
} catch (e) {
  if (!(e instanceof ProjetInvalide)) throw e;
  console.error(formaterAnomalies(e.anomalies));
  console.error(`\n${e.message}`);
  process.exit(1);
}
