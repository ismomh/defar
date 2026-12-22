#!/usr/bin/env node
// Fabrique l'application d'un projet pour la cible spring-react : écrit le projet Maven dans le dossier
// de sortie (gabarit, modèle résolu, migrations Flyway, îlots Java, interface web), puis, sur demande,
// le construit et le démarre.
//
//   node cibles/spring-react/fabriquer.js <projet> [--catalogue <dossier>] [--sortie <dossier>] [--essai]
//        [--packaging jar|war] [--migrations <dossier>] [--renommages <fichier>] [--construire] [--image] [--image-base <image>]
//        [--image-nom <nom:étiquette>] [--strict] [--hors-ligne] [--demarrer] [--port <n>]
//
// --sortie : build/<nom de l'application> par défaut ; --essai : y joindre le jeu d'essai (profil « essai ») ;
// --migrations : dossier de l'historique des migrations (par défaut <sortie>/migrations) ;
// --renommages : trace de renommages (defar-renommages/1) à ajouter à celle du projet (propositions acceptées dans le
//   studio ou par l'assistant, <projet>/.defar/propositions) : une entité ou un attribut renommé y devient ALTER … RENAME ;
// --image : construit aussi l'image OCI de l'application, en archive (target/<application>-image.tar), par Jib,
//   sans démon Docker (conditionnement jar) ; --image-base : image de base (défaut eclipse-temurin:21-jre ; une
//   référence de registre, ou une archive locale tar:///chemin/base.tar) ; --image-nom : nom et étiquette de
//   l'image (défaut localhost/<application>:<version>) ;
// --strict : sortie 3, sans construire, s'il reste une décision « À DÉCIDER » dans l'historique des migrations (le
//   livrable refuserait de démarrer) ; à mettre dans toute chaîne de livraison ;
// --hors-ligne : Maven hors ligne (-o) pour la construction (dépendances déjà dans le dépôt local ; avec --image, une base
//   tar:// ou déjà dans le cache de Jib) ;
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
    renommages: { type: 'string' },
    construire: { type: 'boolean', default: false },
    image: { type: 'boolean', default: false },
    'image-base': { type: 'string' },
    'image-nom': { type: 'string' },
    strict: { type: 'boolean', default: false },
    'hors-ligne': { type: 'boolean', default: false },
    demarrer: { type: 'boolean', default: false },
    port: { type: 'string', default: '0' },
  },
});
if (positionals.length !== 1) {
  console.error('Usage : node cibles/spring-react/fabriquer.js <projet> [--catalogue <dossier>] [--sortie <dossier>] [--essai] '
    + '[--packaging jar|war] [--migrations <dossier>] [--renommages <fichier>] [--construire] [--image] [--image-base <image>] [--image-nom <nom:étiquette>] '
    + '[--strict] [--hors-ligne] [--demarrer] [--port <n>]');
  process.exit(2);
}
if ((values['image-base'] || values['image-nom']) && !values.image) {
  console.error('--image-base et --image-nom vont avec --image');
  process.exit(2);
}

const dossierProjet = positionals[0];
const nom = JSON.parse(readFileSync(join(dossierProjet, 'app.json'), 'utf8')).name;
const sortie = values.sortie ?? join('build', nom);
const secondes = (debut) => `${((performance.now() - debut) / 1000).toFixed(1)} s`;

try {
  let debut = performance.now();
  const { migration, ilots, interfaceWeb } = await cible.assembler({
    dossierProjet, catalogue: values.catalogue, sortie, essai: values.essai, packaging: values.packaging, migrations: values.migrations, renommages: values.renommages,
  });
  console.log(`✔ assemblé dans ${sortie} (${secondes(debut)}) : ${ilots.length} îlot(s), interface web ${interfaceWeb ? 'jointe' : 'absente (clients/web/dist)'}`
    + `${values.essai ? ', jeu d\'essai joint' : ''}`);
  if (migration.fichier) {
    console.log(`  migration écrite : ${relative(process.cwd(), migration.fichier)} (${migration.automatiques ? `${migration.automatiques} instruction(s) appliquée(s)` : `schéma inchangé${migration.aSavoir.length ? ', remarques « À SAVOIR » et leurs requêtes en commentaire' : ', version inscrite dans la base'}`})`);
  } else {
    console.log(`  migrations : schéma inchangé (${migration.versions.length} migration(s) dans l'historique)`);
  }
  for (const renommage of migration.renommages) console.log(`  renommage tracé : ${renommage}`);
  for (const remarque of migration.aSavoir) console.log(`  À SAVOIR : ${remarque}`);
  for (const decision of migration.aDecider) console.log(`  À DÉCIDER : ${decision}`);
  if (migration.aDecider.length) {
    const message = `${migration.aDecider.length} décision(s) « À DÉCIDER » en attente : l'application refusera de démarrer en production `
      + 'tant qu\'elles ne sont pas tranchées (remplacer la marque par « -- DÉCIDÉ », puis refabriquer)';
    if (values.strict) {
      console.error(`✘ ${message} ; rien n'est construit (--strict).`);
      process.exit(3);
    }
    console.warn(`  ⚠ ${message}.`);
  }

  if (values.construire || values.demarrer || values.image) {
    debut = performance.now();
    const image = values.image && { base: values['image-base'], nom: values['image-nom'] };
    const construit = await cible.construire({ dossier: sortie, image, horsLigne: values['hors-ligne'] });
    console.log(`✔ construit : ${relative(process.cwd(), construit.artefact)} (${secondes(debut)})`);
    if (construit.image) {
      console.log(`✔ image OCI ${construit.imageNom} (base ${construit.imageBase}) : ${relative(process.cwd(), construit.image)} ;`
        + ` à charger par « docker load -i » ou « podman load -i »`);
    }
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
