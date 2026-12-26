// Échanges entre le Studio Web et sa fabrique (docs/conception-telechargement.md) : des fichiers dans un dossier que les
// deux partagent, et rien d'autre. La fabrique n'a ni réseau, ni secret, ni accès aux projets : elle reçoit la copie d'une
// version publiée et rend un fichier à télécharger, ou les raisons d'un échec.
//
//   battement.json                 écrit par la fabrique toutes les quelques secondes : { le }
//   demandes/<id>/demande.json     { version, application } ; projet/ : la copie à fabriquer ; migrations/ : l'historique de
//                                  la version en service, absent pour une première version
//   suivi/<id>.json                { debut, lignes } : où en est la vérification
//   resultats/<id>/resultat.json   { etat: 'prete', nom, taille, empreinte } ou { etat: 'echec', message } ;
//                                  <nom>.zip, bon.json, migrations/ (l'historique complété)
//   travail/                       à la fabrique seule, vidé à chaque fabrication
//
// Un dossier paraît d'un seul geste, par renommage. Retirer une demande arrête sa fabrication.
import { lstatSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const ID = /^\d{17}-[0-9a-f]{6}$/;
export const NOM_DU_FICHIER = /^[a-z0-9][a-z0-9-]{0,80}-\d+\.\d+\.\d+\.zip$/;
export const DOSSIERS = ['demandes', 'suivi', 'resultats'];
export const BATTEMENT = 3000;
/** Sans battement depuis ce temps, la fabrique est dite arrêtée. */
export const SILENCE = 30 * 1000;

/** Document JSON d'un fichier ordinaire, jamais à travers un lien ; null s'il manque ou ne se lit pas. */
export function lireJson(chemin) {
  try { return lstatSync(chemin).isFile() ? JSON.parse(readFileSync(chemin, 'utf8')) : null; } catch { return null; }
}

/** Écrit un document d'un seul geste. */
export function ecrireJson(chemin, valeur) {
  writeFileSync(`${chemin}.partiel`, JSON.stringify(valeur));
  renameSync(`${chemin}.partiel`, chemin);
}

export const dossierDe = (racine, sorte, id) => join(racine, sorte, id);
