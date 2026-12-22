// Espace de travail : les fichiers de métadonnées d'un projet, tenus en mémoire pour être modifiés,
// comparés et validés sans toucher au disque, puis écrits d'un bloc. C'est le support des
// opérations d'édition (edition.js) et de la comparaison (comparaison.js).
import * as disque from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { transaction } from './ecriture.js';
import { chargerProjet } from './projet.js';
import { cheminDeRessourceValide, entreeDeRessource, sousRacineDeRessources } from './ressources.js';
import { verifierProjet } from './validateur.js';

/** Archive des versions livrées, à la racine du projet (src/mise-a-jour/versions.js) : elle ne fait pas partie du modèle. */
export const DOSSIER_VERSIONS = 'releases';

/**
 * Espace = { dossier (absolu), catalogue (absolu ou null), fichiers: Map<chemin relatif, document>,
 * ressources: Map<chemin relatif, { octets, empreinte, type, format, taille }> }.
 * Les fichiers JSON du projet sont chargés dans `fichiers` ; tout fichier sous une racine de ressources (templates/,
 * assets/, data/files/, imports/ : src/ressources.js, docs/conception-documents.md, section 9) l'est en octets dans
 * `ressources`, JSON compris. Les autres fichiers (parties à implémenter, README…) restent sur le disque, comme le
 * catalogue.
 *
 * Un fichier JSON illisible fait échouer l'ouverture, sauf avec `tolerant` (le studio, qui doit dire ce qui ne va
 * pas plutôt que tomber) : il est alors gardé à part, dans `illisibles` (Map<chemin relatif, { texte, message }>),
 * hors de `fichiers`. Le chargeur le voit tel quel (systemeDeFichiers), si bien que le validateur le signale par
 * l'anomalie json-illisible ; ecrireEspace relit le disque sans tolérance et refuse d'écrire tant qu'il le reste.
 */
export function ouvrirEspace(dossier, { catalogue, tolerant = false } = {}) {
  const racine = resolve(dossier);
  const fichiers = new Map();
  const illisibles = new Map();
  const ressources = new Map();
  const lireJson = (chemin) => {
    const rel = relative(racine, chemin).split(sep).join('/');
    const texte = disque.readFileSync(chemin, 'utf8');
    try { fichiers.set(rel, JSON.parse(texte)); } catch (e) {
      if (!tolerant) throw e;
      illisibles.set(rel, { texte, message: messageJsonIllisible(e) });
    }
  };
  const parcourir = (rep) => {
    for (const nom of disque.readdirSync(rep).sort()) {
      // Les dossiers et fichiers cachés (.defar/ : propositions du studio et de l'assistant, .git…)
      // ne sont pas des métadonnées du projet.
      if (nom.startsWith('.')) continue;
      const chemin = join(rep, nom);
      const info = disque.lstatSync(chemin);
      const rel = relative(racine, chemin).split(sep).join('/');
      if (rel === DOSSIER_VERSIONS) continue;
      if (sousRacineDeRessources(rel)) {
        // Ressource (octets), ou dossier sous une racine de ressources ; un lien symbolique n'est jamais suivi.
        if (info.isDirectory()) parcourir(chemin);
        else if (info.isFile()) ressources.set(rel, entreeDeRessource(disque.readFileSync(chemin)));
        continue;
      }
      if (disque.statSync(chemin).isDirectory()) parcourir(chemin);
      else if (nom.endsWith('.json')) lireJson(chemin);
    }
  };
  parcourir(racine);
  return { dossier: racine, catalogue: catalogue ? resolve(catalogue) : null, fichiers, ressources, ...(tolerant ? { illisibles } : {}) };
}

/** Message en français d'une erreur de JSON.parse : « JSON illisible (ligne 10, colonne 10) ». */
export function messageJsonIllisible(erreur) {
  const m = /line (\d+) column (\d+)/.exec(String(erreur?.message ?? ''));
  return `JSON illisible${m ? ` (ligne ${m[1]}, colonne ${m[2]})` : ''} : le fichier est peut-être en cours d'écriture, ou abîmé`;
}

/**
 * Vrai si un chemin relatif désigne un fichier de métadonnées à l'intérieur du projet : segments non
 * vides, ni « . » ni « .. » ni caché, pas de chemin absolu ni de barre oblique inverse, extension .json.
 * C'est la garde qui empêche une opération (venue de l'assistant ou du studio) d'écrire hors du projet.
 */
export function cheminDeProjetValide(rel) {
  if (typeof rel !== 'string' || !rel.endsWith('.json') || /[\\:\0]/.test(rel)) return false;
  // Sous une racine de ressources, un fichier JSON est une ressource (opaque), jamais une métadonnée.
  if (sousRacineDeRessources(rel) || rel.startsWith(`${DOSSIER_VERSIONS}/`)) return false;
  return rel.split('/').every((s) => s !== '' && !s.startsWith('.'));
}

export { cheminDeRessourceValide };

/** Table des ressources d'un espace (vide pour un espace construit sans elle). */
export const ressourcesDe = (espace) => espace?.ressources ?? new Map();

/**
 * Copie indépendante d'un espace. Les ressources sont des entrées figées dont les octets ne sont jamais modifiés
 * en place : la copie partage leurs tampons (remplacer une ressource, c'est poser une autre entrée).
 */
export function clonerEspace(espace) {
  return { ...espace, fichiers: new Map([...espace.fichiers].map(([k, v]) => [k, structuredClone(v)])), ressources: new Map(ressourcesDe(espace)) };
}

/**
 * Système de fichiers vu par le chargeur : les fichiers du projet viennent de l'espace, tout le reste
 * (catalogue, schémas et validateurs des types d'éléments) du disque.
 */
export function systemeDeFichiers(espace) {
  const racine = espace.dossier;
  const dansProjet = (p) => {
    const absolu = resolve(p);
    return absolu === racine || absolu.startsWith(racine + sep) ? relative(racine, absolu).split(sep).join('/') : null;
  };
  // Fichiers illisibles d'un espace ouvert avec `tolerant` : le chargeur les voit tels quels (texte brut).
  const illisibles = espace.illisibles ?? new Map();
  const ressources = ressourcesDe(espace);
  const present = (rel) => espace.fichiers.has(rel) || illisibles.has(rel) || ressources.has(rel);
  const sousDossier = (rel) => [...espace.fichiers.keys(), ...illisibles.keys(), ...ressources.keys()].filter((f) => rel === '' || f.startsWith(`${rel}/`));
  return {
    // Table des ressources de l'espace, déjà lues et hachées : le chargeur la reprend telle quelle (lireRessources).
    ressourcesDeLEspace: ressources,
    existsSync: (p) => {
      const rel = dansProjet(p);
      if (rel === null) return disque.existsSync(p);
      return present(rel) || sousDossier(rel).length > 0;
    },
    readFileSync: (p, encodage) => {
      const rel = dansProjet(p);
      if (rel === null) return disque.readFileSync(p, encodage);
      if (illisibles.has(rel)) return illisibles.get(rel).texte;
      // Une ressource se lit en octets (sans encodage), ou en texte si on le demande.
      if (ressources.has(rel)) return encodage ? ressources.get(rel).octets.toString(encodage) : ressources.get(rel).octets;
      if (!espace.fichiers.has(rel)) throw new Error(`ENOENT: fichier absent de l'espace, '${rel}'`);
      return JSON.stringify(espace.fichiers.get(rel));
    },
    readdirSync: (p) => {
      const rel = dansProjet(p);
      if (rel === null) return disque.readdirSync(p);
      const debut = rel === '' ? 0 : rel.length + 1;
      return [...new Set(sousDossier(rel).map((f) => f.slice(debut).split('/')[0]))].sort();
    },
    statSync: (p) => {
      const rel = dansProjet(p);
      if (rel === null) return disque.statSync(p);
      const dossier = !present(rel) && sousDossier(rel).length > 0;
      return { isDirectory: () => dossier, isFile: () => !dossier };
    },
    lstatSync: (p) => {
      const rel = dansProjet(p);
      if (rel === null) return disque.lstatSync(p);
      const dossier = !present(rel) && sousDossier(rel).length > 0;
      return { isDirectory: () => dossier, isFile: () => !dossier, isSymbolicLink: () => false };
    },
  };
}

/** Valide l'espace tel qu'il est en mémoire. Renvoie { valide, anomalies, releve } (voir verifierProjet). */
export async function validerEspace(espace) {
  const projet = await chargerProjet(espace.dossier, { catalogue: espace.catalogue ?? undefined, fs: systemeDeFichiers(espace) });
  return verifierProjet(projet);
}

/** Vrai si un chemin relatif est sous un dossier implementations/ (parties à implémenter et leur provenance). */
export const estImplementation = (rel) => /(^|\/)implementations\//.test(rel);

/**
 * Écrit sur le disque les fichiers et les ressources ajoutés ou modifiés de l'espace, et supprime ceux de `supprimer` (chemins
 * relatifs) : un fichier absent de l'espace mais que l'écriture ne nomme pas n'est jamais supprimé (un autre
 * écrivain a pu le créer). L'écriture passe par la transaction commune du projet (src/ecriture.js : verrou,
 * temporaires, intention, renommages) ; dans une transaction ouverte, elle s'y ajoute. `exclure(rel)` écarte des
 * fichiers de l'écriture et des suppressions (publication : implementations/).
 * Les fichiers réécrits prennent la mise en forme standard (indentation de 2 espaces).
 * Renvoie la liste des fichiers écrits et supprimés.
 */
export function ecrireEspace(espace, { supprimer = [], exclure = () => false, ecrivain } = {}) {
  const ressources = ressourcesDe(espace);
  const estRessource = (rel) => sousRacineDeRessources(rel);
  const horsProjet = [...espace.fichiers.keys(), ...supprimer.filter((rel) => !estRessource(rel))].filter((rel) => !cheminDeProjetValide(rel));
  if (horsProjet.length) throw new Error(`écriture refusée hors du projet : ${horsProjet.join(', ')}`);
  return transaction(espace.dossier, (tx) => {
    const ecrits = [];
    const supprimes = [];
    const lu = ouvrirEspace(espace.dossier);
    const surDisque = lu.fichiers;
    for (const [rel, document] of espace.fichiers) {
      if (exclure(rel)) continue;
      if (surDisque.has(rel) && JSON.stringify(surDisque.get(rel)) === JSON.stringify(document)) continue;
      tx.ecrireJson(join(espace.dossier, rel), document);
      ecrits.push(rel);
    }
    // Ressources (octets) : écrites si leur empreinte diffère de celle du disque, à un emplacement admis seulement.
    const ressourcesHorsEmplacement = [...ressources.keys()].filter((rel) => !exclure(rel) && lu.ressources.get(rel)?.empreinte !== ressources.get(rel).empreinte && !cheminDeRessourceValide(rel));
    if (ressourcesHorsEmplacement.length) throw new Error(`écriture refusée : emplacement de ressource non admis : ${ressourcesHorsEmplacement.join(', ')}`);
    for (const [rel, r] of ressources) {
      if (exclure(rel) || lu.ressources.get(rel)?.empreinte === r.empreinte) continue;
      tx.ecrire(join(espace.dossier, rel), r.octets);
      ecrits.push(rel);
    }
    for (const rel of [...new Set(supprimer)]) {
      if (exclure(rel)) continue;
      if (estRessource(rel)) {
        if (ressources.has(rel) || !lu.ressources.has(rel)) continue;
      } else if (espace.fichiers.has(rel) || !surDisque.has(rel)) continue;
      tx.supprimer(join(espace.dossier, rel));
      supprimes.push(rel);
    }
    return { ecrits, supprimes };
  }, { ecrivain });
}

/** Fichiers (et ressources) présents dans `avant` et absents de `apres` : ceux que des opérations ont retirés. */
export const fichiersRetires = (avant, apres) => [
  ...[...avant.fichiers.keys()].filter((rel) => !apres.fichiers.has(rel)),
  ...[...ressourcesDe(avant).keys()].filter((rel) => !ressourcesDe(apres).has(rel)),
];
