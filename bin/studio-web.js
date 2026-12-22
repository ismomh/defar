#!/usr/bin/env node
// Studio Web (docs/studio-web.md) : npm run studio-web
//   sans argument : lance le studio, réglé par l'environnement (DEFAR_STUDIO_…)
//   admettre <identifiant> [--administrateur]   admet une personne, sans passer par le navigateur
//   installer <dossier> <libellé> --responsable <identifiant>   installe un projet existant, copié
import { cpSync } from 'node:fs';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { lireConfiguration } from '../src/studio-web/configuration.js';
import { creerPasserelle } from '../src/studio-web/passerelle.js';
import { ouvrirRegistre } from '../src/studio-web/registre.js';

try {
  const { values: o, positionals: [commande, ...reste] } = parseArgs({ allowPositionals: true, options: { administrateur: { type: 'boolean' }, responsable: { type: 'string' } } });
  const config = lireConfiguration();
  if (commande === undefined) {
    const studio = creerPasserelle(config);
    await studio.demarrer();
    console.log(`Studio Web : ${config.adresse} ; essai : ${config.adresseEssai}`);
    let arret = false;
    const arreter = () => { if (!arret) { arret = true; studio.fermer().finally(() => process.exit(0)); } };
    process.on('SIGINT', arreter);
    process.on('SIGTERM', arreter);
  } else if (commande === 'admettre' && reste.length === 1) {
    ouvrirRegistre(config).admettre({ identifiant: reste[0], administrateur: o.administrateur === true });
    console.log('Personne admise.');
  } else if (commande === 'installer' && reste.length === 2 && o.responsable) {
    const registre = ouvrirRegistre(config);
    const personne = registre.personnes().find((p) => p.identifiant.toLowerCase() === o.responsable.toLowerCase());
    if (!personne) throw new Error('le responsable doit d\'abord être admis (commande admettre)');
    const [dossier, libelle] = reste;
    // Ni brouillon, ni historique, ni fichier caché du poste d'origine.
    const p = await registre.creerProjet({ libelle }, personne, (cible) => cpSync(dossier, cible, { recursive: true, filter: (f) => f === dossier || !basename(f).startsWith('.') }));
    console.log(`Projet installé : ${config.adresse}/p/${p.id}/`);
  } else {
    console.error('Usage : npm run studio-web [-- admettre <identifiant> [--administrateur] | installer <dossier> <libellé> --responsable <identifiant>]');
    process.exitCode = 2;
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
