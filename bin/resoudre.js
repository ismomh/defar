#!/usr/bin/env node
// Écrit le modèle résolu d'un projet : npm run resoudre -- <dossier> [--catalogue <dossier>]
//   [--sortie <dossier>] [--sans-essai]
// Le modèle résolu (format « defar-modele/1 », docs/modele-resolu.md) est ce qu'une cible exécute :
// toutes les références y sont qualifiées, les modules du catalogue y sont fondus. Sans --sortie, le
// modèle est écrit sur la sortie standard ; avec, les fichiers modele.json et essai.json (jeu d'essai :
// personas, horloge, données, scénarios) sont écrits dans le dossier, et les ressources qu'ils citent (fichiers non
// JSON, par l'empreinte de leur contenu) dans son sous-dossier ressources/<empreinte>.<extension>.
import { parseArgs } from 'node:util';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { resoudreProjet } from '../src/resolution.js';
import { ecrireRessourcesDuTransport } from '../src/ressources.js';
import { formaterAnomalies } from '../src/anomalies.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    catalogue: { type: 'string', short: 'c' },
    sortie: { type: 'string', short: 'o' },
    'sans-essai': { type: 'boolean' },
  },
});
if (positionals.length !== 1) {
  console.error('Usage : npm run resoudre -- <dossier-du-projet> [--catalogue <dossier>] [--sortie <dossier>] [--sans-essai]');
  process.exit(2);
}
const projet = await chargerProjet(positionals[0], { catalogue: values.catalogue });
const { valide, anomalies } = verifierProjet(projet);
if (!valide) {
  console.error(formaterAnomalies(anomalies));
  console.error('\nLe projet est invalide : le modèle résolu n\'est pas écrit.');
  process.exit(1);
}
const { modele, essai, ressources } = resoudreProjet(projet);
const ecrire = (v) => `${JSON.stringify(v, null, 2)}\n`;
if (!values.sortie) process.stdout.write(ecrire(modele));
else {
  mkdirSync(values.sortie, { recursive: true });
  writeFileSync(join(values.sortie, 'modele.json'), ecrire(modele));
  if (!values['sans-essai']) writeFileSync(join(values.sortie, 'essai.json'), ecrire(essai));
  const transportees = ecrireRessourcesDuTransport(join(values.sortie, 'ressources'), ressources, { avecEssai: !values['sans-essai'] });
  console.log(`Modèle résolu écrit dans ${values.sortie} (${Object.keys(modele.entities).length} entités, ${Object.keys(modele.screens).length} écrans${values['sans-essai'] ? '' : `, ${essai.scenarios.length} scénarios`}${transportees.length ? `, ${transportees.length} ressource(s)` : ''})`);
}
