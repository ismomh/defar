#!/usr/bin/env node
// Studio Web (docs/studio-web.md) : npm run studio-web
//   sans argument : lance le studio, réglé par l'environnement (DEFAR_STUDIO_…)
//   admettre <identifiant> [--administrateur]   admet une personne et donne son lien pour choisir un mot de passe
//   inviter <identifiant>   nouveau lien : premier accès de l'administrateur, mot de passe oublié
//   installer <dossier> <libellé> --responsable <identifiant>   installe un projet existant, copié
import { cpSync } from 'node:fs';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { creerComptes } from '../src/studio-web/comptes.js';
import { lireConfiguration } from '../src/studio-web/configuration.js';
import { creerPasserelle } from '../src/studio-web/passerelle.js';
import { ouvrirRegistre } from '../src/studio-web/registre.js';

try {
  const { values: o, positionals: [commande, ...reste] } = parseArgs({ allowPositionals: true, options: { administrateur: { type: 'boolean' }, responsable: { type: 'string' } } });
  const config = lireConfiguration();
  const montrerLeLien = (personne) => {
    const { secret, jusqua } = creerComptes(config).inviter(personne.id);
    console.log(`À transmettre à ${personne.identifiant}, valable une fois jusqu'au ${jusqua.slice(0, 10)} :\n${config.adresse}/invitation?jeton=${secret}`);
  };
  if (commande === undefined) {
    const studio = creerPasserelle(config);
    await studio.demarrer();
    console.log(`Studio Web : ${config.adresse} ; essai : ${config.adresseEssai}`);
    const sansAcces = config.comptes && config.administrateur && studio.registre.parIdentifiant(config.administrateur);
    if (sansAcces && !creerComptes(config).aUnMotDePasse(sansAcces.id) && !config.oidc) console.log(`Premier accès : npm run studio-web -- inviter ${config.administrateur}`);
    let arret = false;
    const arreter = () => { if (!arret) { arret = true; studio.fermer().finally(() => process.exit(0)); } };
    process.on('SIGINT', arreter);
    process.on('SIGTERM', arreter);
  } else if (commande === 'admettre' && reste.length === 1) {
    const personne = ouvrirRegistre(config).admettre({ identifiant: reste[0], administrateur: o.administrateur === true });
    console.log('Personne admise.');
    if (config.comptes) { creerComptes(config).retirer(personne.id); montrerLeLien(personne); }
  } else if (commande === 'inviter' && reste.length === 1 && config.comptes) {
    const registre = ouvrirRegistre(config);
    // Avant le premier lancement, l'administrateur nommé par les réglages n'est pas encore au registre.
    if (!registre.personnes().length && config.administrateur === reste[0]) registre.admettre({ identifiant: reste[0], administrateur: true });
    const personne = registre.parIdentifiant(reste[0]);
    if (!personne) throw new Error('personne non admise (commande admettre)');
    registre.journaliser('invitation', { personne: personne.id });
    montrerLeLien(personne);
  } else if (commande === 'installer' && reste.length === 2 && o.responsable) {
    const registre = ouvrirRegistre(config);
    const personne = registre.personnes().find((p) => p.identifiant.toLowerCase() === o.responsable.toLowerCase());
    if (!personne) throw new Error('le responsable doit d\'abord être admis (commande admettre)');
    const [dossier, libelle] = reste;
    // Ni brouillon, ni historique, ni fichier caché du poste d'origine.
    const p = await registre.creerProjet({ libelle }, personne, (cible) => cpSync(dossier, cible, { recursive: true, filter: (f) => f === dossier || !basename(f).startsWith('.') }));
    console.log(`Projet installé : ${config.adresse}/p/${p.id}/`);
  } else {
    console.error('Usage : npm run studio-web [-- admettre <identifiant> [--administrateur] | inviter <identifiant> | installer <dossier> <libellé> --responsable <identifiant>]');
    process.exitCode = 2;
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
