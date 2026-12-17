// Dépôts de ressources (docs/conception-documents.md, décision 15 et section 9) : les octets choisis par l'analyste
// arrivent par une route du studio (POST /api/ressources) ou par la commande `npm run deposer`, et sont gardés,
// contrôlés, sous <projet>/.defar/depots/<empreinte>, sous le verrou commun (src/ecriture.js). Une opération typée
// les place ensuite dans le modèle en citant { depot: <empreinte> } (opérations deposerGabarit, deposerLogo,
// deposerPolice, deposerFichierDEssai : étape 7 de la conception) ; jamais d'octets en base64 dans une opération.
//
// `placerDepot` est la primitive de cette mise en place : elle copie un dépôt dans la table des ressources d'un
// espace, à l'emplacement de sa sorte, après les mêmes contrôles. Les dépôts que plus aucune proposition en attente
// ne cite sont retirés à la publication du brouillon (`retirerDepotsNonCites`).
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { lireOctets, transaction } from './ecriture.js';
import {
  SORTES_DE_RESSOURCES, cheminDeLaSorte, cheminDeRessourceValide, controlerPourSorte, controlerRessource, empreinteOctets, entreeDeRessource,
  extraireRessource, sorteDeRessource,
} from './ressources.js';

/** Refus d'un dépôt ou de sa mise en place (code depot-refuse, depot-introuvable ou emplacement-non-admis). */
export class ErreurDepot extends Error {
  constructor(message, { code = 'depot-refuse', problemes = [] } = {}) {
    super(message);
    this.name = 'ErreurDepot';
    this.code = code;
    this.problemes = problemes;
  }
}

const EMPREINTE = /^[0-9a-f]{64}$/;
/** Dossier des dépôts d'un projet. */
export const dossierDepots = (dossierProjet) => join(dossierProjet, '.defar', 'depots');
const cheminDepot = (dossierProjet, empreinte) => join(dossierDepots(dossierProjet), empreinte);

/**
 * Dépose des octets pour une sorte de ressource, sous un nom de fichier (et un module pour une sorte rangée par
 * module) : contrôle du format, de la taille et de l'extension (controlerPourSorte), puis écriture de
 * .defar/depots/<empreinte> sous le verrou commun, s'il n'y est pas déjà. Rend { depot, sorte, chemin, extraction },
 * où `chemin` est l'emplacement que la ressource prendra dans le projet. ErreurDepot si le dépôt est refusé.
 */
export function deposer(dossierProjet, octets, { sorte, nom, module = null, ecrivain } = {}) {
  const s = SORTES_DE_RESSOURCES[sorte];
  if (!s) throw new ErreurDepot(`sorte de ressource inconnue : « ${sorte} » (${Object.keys(SORTES_DE_RESSOURCES).join(', ')})`);
  const chemin = cheminDeLaSorte(sorte, nom, module);
  if (!chemin) {
    throw new ErreurDepot(s.parModule
      ? `emplacement non admis : un ${s.libelle} se dépose sous un nom de fichier visible, dans un module (nom en minuscules)`
      : `emplacement non admis : un ${s.libelle} se dépose sous un nom de fichier visible`, { code: 'emplacement-non-admis' });
  }
  const o = Buffer.isBuffer(octets) ? octets : Buffer.from(octets ?? []);
  const problemes = controlerPourSorte(sorte, nom, o);
  if (problemes.length) throw new ErreurDepot(`dépôt refusé : ${problemes.join(' ; ')}`, { problemes });
  const depot = empreinteOctets(o);
  transaction(dossierProjet, (tx) => {
    const cible = cheminDepot(dossierProjet, depot);
    if (!tx.existe(cible)) tx.ecrire(cible, o);
  }, { ecrivain });
  return { depot, sorte, chemin, extraction: extraireRessource(o) };
}

/** Octets d'un dépôt (vus par la transaction ouverte), vérifiés contre leur empreinte ; null s'il n'existe pas ou a changé. */
export function lireDepot(dossierProjet, empreinte) {
  if (!EMPREINTE.test(empreinte ?? '')) return null;
  const o = lireOctets(cheminDepot(dossierProjet, empreinte));
  return o && empreinteOctets(o) === empreinte ? o : null;
}

/**
 * Place un dépôt dans la table des ressources d'un espace, à `chemin` (emplacement admis d'une ressource), après les
 * contrôles de sa sorte ; remplace la ressource qui y était. Rend l'entrée posée. ErreurDepot si le dépôt manque
 * ou que la ressource serait refusée à cet emplacement.
 *
 * `dossierProjet` est obligatoire : les dépôts vivent sous <projet>/.defar/depots/, alors que l'espace est d'ordinaire
 * ouvert sur la copie de travail du brouillon (.defar/brouillon/…), où ils ne sont pas.
 */
export function placerDepot(espace, { depot, chemin, dossierProjet } = {}) {
  if (typeof dossierProjet !== 'string' || !dossierProjet) {
    throw new ErreurDepot('mise en place d\'un dépôt : le dossier du projet (dossierProjet), où vivent les dépôts, est obligatoire', { code: 'depot-introuvable' });
  }
  if (!cheminDeRessourceValide(chemin)) throw new ErreurDepot(`emplacement non admis pour une ressource : « ${chemin} »`, { code: 'emplacement-non-admis' });
  const o = lireDepot(dossierProjet, depot);
  if (!o) throw new ErreurDepot(`dépôt introuvable : « ${depot} » (déposez d'abord le fichier)`, { code: 'depot-introuvable' });
  const problemes = controlerRessource(chemin, o);
  if (problemes.length) throw new ErreurDepot(`ressource refusée (${SORTES_DE_RESSOURCES[sorteDeRessource(chemin)].libelle}) : ${problemes.join(' ; ')}`, { problemes });
  const entree = entreeDeRessource(o);
  if (!espace.ressources) espace.ressources = new Map();
  espace.ressources.set(chemin, entree);
  return entree;
}

/** Empreintes de dépôt citées (clé `depot`) n'importe où dans une valeur JSON. */
export function depotsCitesDans(valeur, sortie = new Set()) {
  if (Array.isArray(valeur)) for (const v of valeur) depotsCitesDans(v, sortie);
  else if (valeur && typeof valeur === 'object') {
    for (const [cle, v] of Object.entries(valeur)) {
      if (cle === 'depot' && typeof v === 'string' && EMPREINTE.test(v)) sortie.add(v);
      else depotsCitesDans(v, sortie);
    }
  }
  return sortie;
}

/**
 * Retire, dans la transaction ouverte, les dépôts que ne cite plus aucune proposition encore en attente (`propositions` :
 * celles du registre). Appelée à la publication du brouillon : un dépôt mis en place par une étape acceptée vit
 * désormais dans le projet. Rend les empreintes retirées.
 */
export function retirerDepotsNonCites(tx, dossierProjet, propositions = []) {
  const dossier = dossierDepots(dossierProjet);
  const presents = [...new Set([...(existsSync(dossier) ? readdirSync(dossier) : []), ...tx.nouveaux(dossier)])].filter((n) => EMPREINTE.test(n) && tx.existe(join(dossier, n)));
  const gardes = new Set();
  for (const p of propositions) if (p?.statut === 'en attente' || p?.statut === 'périmée') depotsCitesDans(p, gardes);
  const retires = presents.filter((n) => !gardes.has(n)).sort();
  for (const n of retires) tx.supprimer(join(dossier, n));
  return retires;
}
