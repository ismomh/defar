#!/usr/bin/env node
// Livre une version d'une application : la vérifie, construit son image de production et réunit dans un dossier tout ce qu'un
// serveur demande (docs/livraison.md).
//
//   npm run livrer -- <projet> [--catalogue <dossier>] [--migrations <dossier>] [--sortie <dossier>] [--image-base <image>] [--profil production|essai]
//
// --migrations : historique des migrations de l'application, à garder avec le projet (défaut <projet>/migrations) ;
// --sortie : défaut livraisons/ ; la livraison y est écrite dans <application>-<version>/ ;
// --image-base : image de base, de préférence avec son empreinte (eclipse-temurin:21-jre@sha256:…) ;
// --profil essai : sans bon de livraison ni contrôle de la fabrique, jamais installable par défaut.
// Demande Java, Maven et, pour la vérification, PostgreSQL (outils/postgres-local.sh demarrer). Sortie 1 : rien n'est livré.
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { livrer } from './livraison.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    catalogue: { type: 'string', short: 'c' },
    migrations: { type: 'string' },
    sortie: { type: 'string', short: 'o', default: 'livraisons' },
    'image-base': { type: 'string' },
    profil: { type: 'string', default: 'production' },
  },
});
if (positionals.length !== 1 || !['production', 'essai'].includes(values.profil)) {
  console.error('Usage : npm run livrer -- <projet> [--catalogue <dossier>] [--migrations <dossier>] [--sortie <dossier>] [--image-base <image>] [--profil production|essai]');
  process.exit(2);
}
try {
  const { dossier, manifeste, empreinte } = await livrer({
    dossierProjet: positionals[0], catalogue: values.catalogue, sortie: values.sortie, migrations: values.migrations ?? join(positionals[0], 'migrations'),
    profil: values.profil, imageBase: values['image-base'], dire: (texte) => console.log(`▸ ${texte}`),
  });
  console.log(`✔ ${dossier}`);
  console.log(`  application ${manifeste.application.nom} ${manifeste.application.version}, image ${manifeste.image.digest}`);
  console.log(`  bon de livraison : ${manifeste.bon ? `${manifeste.bon.verdict}, ${manifeste.bon.reserves} réserve(s) à lire` : 'aucun (profil essai)'}`);
  console.log(`  empreinte de la livraison, à reporter dans l'approbation : ${empreinte}`);
} catch (erreur) {
  console.error(`✘ ${erreur.message}`);
  process.exit(1);
}
