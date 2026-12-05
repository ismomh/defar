#!/usr/bin/env node
// Fabrique l'application d'un projet pour la cible spring-react : écrit le projet Maven dans le dossier
// de sortie (gabarit, modèle résolu, migrations Flyway, îlots Java, interface web), puis, sur demande,
// le construit et le démarre.
//
//   node cibles/spring-react/fabriquer.js <projet> [--catalogue <dossier>] [--sortie <dossier>] [--essai]
//        [--packaging jar|war] [--migrations <dossier>] [--construire] [--demarrer] [--port <n>]
//
// --sortie : build/<nom de l'application> par défaut ; --essai : y joindre le jeu d'essai (profil « essai ») ;
// --migrations : dossier de l'historique des migrations (par défaut <sortie>/migrations) ;
// --demarrer : démarre l'application construite (en profil essai avec --essai) jusqu'à Ctrl-C.
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import cible from './cible.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    catalogue: { type: 'string', short: 'c' },
    sortie: { type: 'string', short: 'o' },
    essai: { type: 'boolean', default: false },
    packaging: { type: 'string' },
    migrations: { type: 'string' },
    construire: { type: 'boolean', default: false },
    demarrer: { type: 'boolean', default: false },
    port: { type: 'string', default: '0' },
  },
});
if (positionals.length !== 1) {
  console.error('Usage : node cibles/spring-react/fabriquer.js <projet> [--catalogue <dossier>] [--sortie <dossier>] [--essai] '
    + '[--packaging jar|war] [--migrations <dossier>] [--construire] [--demarrer] [--port <n>]');
  process.exit(2);
}

const dossierProjet = positionals[0];
const nom = JSON.parse(readFileSync(join(dossierProjet, 'app.json'), 'utf8')).name;
const sortie = values.sortie ?? join('build', nom);
const secondes = (debut) => `${((performance.now() - debut) / 1000).toFixed(1)} s`;

try {
  let debut = performance.now();
  const { migration, ilots, interfaceWeb } = await cible.assembler({
    dossierProjet, catalogue: values.catalogue, sortie, essai: values.essai, packaging: values.packaging, migrations: values.migrations,
  });
  console.log(`✔ assemblé dans ${sortie} (${secondes(debut)}) : ${ilots.length} îlot(s), interface web ${interfaceWeb ? 'jointe' : 'absente (clients/web/dist)'}`
    + `${values.essai ? ', jeu d\'essai joint' : ''}`);
  if (migration.fichier) {
    console.log(`  migration écrite : ${relative(process.cwd(), migration.fichier)} (${migration.automatiques} instruction(s) appliquée(s))`);
  } else {
    console.log(`  migrations : schéma inchangé (${migration.versions.length} migration(s) dans l'historique)`);
  }
  for (const decision of migration.aDecider) console.log(`  À DÉCIDER : ${decision}`);

  if (values.construire || values.demarrer) {
    debut = performance.now();
    const { artefact } = await cible.construire({ dossier: sortie });
    console.log(`✔ construit : ${relative(process.cwd(), artefact)} (${secondes(debut)})`);
  }
  if (values.demarrer) {
    debut = performance.now();
    const application = await cible.demarrer({ dossier: sortie, port: Number(values.port), essai: values.essai });
    console.log(`✔ démarré${values.essai ? ' en mode essai' : ''} : ${application.url} (${secondes(debut)}) ; journal : ${relative(process.cwd(), application.journal)}`);
    const arreter = async () => {
      await application.arreter();
      process.exit(0);
    };
    process.on('SIGINT', arreter);
    process.on('SIGTERM', arreter);
  }
} catch (erreur) {
  console.error(`✘ ${erreur.message}`);
  process.exit(1);
}
