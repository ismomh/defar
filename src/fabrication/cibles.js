// Cibles de fabrication (docs/fabrication.md). Une cible sait assembler l'application d'un projet, la
// construire et la démarrer en mode essai pour qu'on la vérifie par son API. La chaîne ne connaît
// d'une cible que ce contrat :
//
//   nom, description
//   ilots: { dossier, extensions }       où vivent les parties à implémenter : <module>/implementations/<dossier>/
//   contratIlot(usage) → texte           ce qu'une partie à implémenter de cet usage doit respecter (pour un agent)
//   fichierIlot({ element, usage }) → nom du fichier attendu (facultatif)
//   ilotsIntegres: [référence…]          parties fournies par le socle de la cible (facultatif)
//   verifierIlot({ fichier, element, usage }) → { ok, sortie }   construction rapide d'un îlot seul, une
//                                        compilation par exemple (facultatif) ; l'atelier la fait avant de
//                                        jouer les scénarios, et la donne à l'agent
//   capacites: [capacité…]               capacités du modèle résolu defar-modele/2 que la cible exécute
//                                        (timers/1, services/1, systemTransitions/1, element:…) ; absent :
//                                        aucune, la cible n'exécute que defar-modele/1. Le rang 2 refuse,
//                                        avant d'assembler, un modèle qui requiert une capacité absente.
//   historique: true                     la cible sert l'historique des actes du cycle de vie (GET …/{id}/_history,
//                                        history de POST /api/essai/observer) ; absent : ses constats history ne
//                                        sont pas rejoués au rang 3, et le bon le dit en réserve (chantier 18,
//                                        docs/conception-documents.md, section 12 : étape 1 la référence, étape 2
//                                        spring-react)
//   voiesDeConfiguration: [voie…]        voies par lesquelles l'application lit sa configuration, dont les
//                                        adresses des services (DEFAR_SERVICE__…__URL) ; « environnement » :
//                                        variables d'environnement. Obligatoire avec services/1 : le rang 2
//                                        démarre l'application en mode essai avec une adresse factice par
//                                        chaque voie, et exige qu'elle refuse de démarrer.
//   assembler({ dossierProjet, catalogue, sortie, essai }) → { dossier }
//   construire({ dossier }) → { artefact? }
//   essaiDeMiseAJour({ dossierProjet, catalogue, sortie, depart }) → { avant(), apres(instant) }   facultatif : la
//                                        version en service (depart : { modele, essai, ressources }) puis la nouvelle, en
//                                        mode essai sur une même base ; avant() la démarre sur une base neuve, apres()
//                                        migre cette base et démarre la nouvelle, horloge figée à cet instant ; chacune
//                                        rend { url, arreter() } et l'on arrête l'une avant de lancer l'autre. Sans elle,
//                                        les scénarios de mise à jour ne sont pas joués et le bon le dit en réserve
//   demarrer({ dossier, dossierProjet, catalogue, port, essai, configuration? }) → { url, arreter() }
//                                        configuration : { <voie>: { VARIABLE: valeur } } ; lève (rejette)
//                                        quand l'application refuse de démarrer
//
// « reference » est fournie ici : c'est le moteur de référence, sans rien à construire. Les autres
// vivent dans cibles/<nom>/cible.js.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chargerProjet } from '../projet.js';
import { verifierProjet } from '../validateur.js';
import { resoudreProjet } from '../resolution.js';
import { ecrireRessourcesDuTransport } from '../ressources.js';
import { demarrer as demarrerMoteur } from '../execution/demarrage.js';
import { creerServeur, ecouter } from '../execution/serveur.js';
import { ILOTS_INTEGRES } from '../execution/workflow.js';
import { CAPACITES_D_EXECUTION } from '../primitives.js';

const CONTRAT_DE_REFERENCE = {
  commun: `Le fichier exporte par défaut UNE fonction, qui reçoit un seul objet. Toujours présents : donnees (accès aux
données du module et des modules dont il dépend : lire(entité, id), chercher(entité, filtre JSON Logic, { tri, limite }),
compter(entité, filtre)), maintenant (instant ISO), aujourdhui (date AAAA-MM-JJ dans le fuseau de l'application),
utilisateur (enregistrement de l'utilisateur connecté, ou null) et roles (ses rôles de module). Un enregistrement est un
objet dont les propriétés sont les attributs et les relations du modèle (une relation vers un enregistrement donne cet
enregistrement). La fonction est pure : pas d'accès au réseau, au disque ni à l'horloge du système ; pas d'état gardé
entre deux appels ; aucune dépendance ni import, pas de hasard, rien au journal. Un fichier qui emploie l'un d'eux est
refusé avant d'être chargé (docs/code-specifique.md).`,
  validation: 'Reçoit aussi { enregistrement, params }. Rend true si l\'enregistrement respecte la règle, false sinon.',
  condition: 'Reçoit aussi { enregistrement, params }. Rend true ou false.',
  computation: 'Reçoit aussi { enregistrement, params }. Rend la valeur calculée (du type de l\'attribut), ou null.',
  approver: 'Reçoit aussi { enregistrement, params }. Rend l\'enregistrement (ou la liste des enregistrements) des utilisateurs qui approuvent, ou null s\'il n\'y en a pas.',
  filter: 'Reçoit aussi { params }. Rend une expression JSON Logic (sous-ensemble traduisible en requête, docs/expressions.md) évaluée sur chaque enregistrement, ou false pour ne rien montrer.',
  reaction: 'Reçoit aussi { charge, evenement } : la charge utile de l\'événement et son en-tête. Peut écrire : donnees.creer(entité, valeurs), donnees.modifier(entité, id, valeurs), donnees.supprimer(entité, id), donnees.transition(entité, id, transition, valeurs). Ne rend rien ; une exception annule la réaction seule.',
  api: 'Reçoit aussi { entree } : le corps de l\'appel. Peut écrire comme une réaction. Rend la réponse (objet JSON).',
};

export const cibleDeReference = {
  nom: 'reference',
  description: 'Exécution de référence (JavaScript, données en mémoire) : l\'aperçu, pas une application de production',
  ilots: { dossier: 'reference', extensions: ['js'] },
  contratIlot: (usage) => `${CONTRAT_DE_REFERENCE.commun}\n\n${CONTRAT_DE_REFERENCE[usage] ?? ''}`.trim(),
  // Ce que le moteur de référence exécute (minuteurs, appels sortants contre le simulateur, transitions
  // système) ; il ne lit sa configuration que dans l'environnement du processus.
  capacites: [...CAPACITES_D_EXECUTION],
  historique: true,
  courriels: true,
  voiesDeConfiguration: ['environnement'],

  /** Écrit le modèle résolu et le jeu d'essai : ce que le moteur exécute, gardé pour la traçabilité. */
  async assembler({ dossierProjet, catalogue, sortie, essai = true }) {
    const projet = await chargerProjet(dossierProjet, { catalogue });
    const { valide } = verifierProjet(projet);
    if (!valide) throw new Error('le projet est invalide : rien à assembler');
    const resolu = resoudreProjet(projet);
    mkdirSync(sortie, { recursive: true });
    writeFileSync(join(sortie, 'modele.json'), `${JSON.stringify(resolu.modele, null, 2)}\n`);
    if (essai) writeFileSync(join(sortie, 'essai.json'), `${JSON.stringify(resolu.essai, null, 2)}\n`);
    ecrireRessourcesDuTransport(join(sortie, 'ressources'), resolu.ressources, { avecEssai: essai });
    return { dossier: sortie };
  },

  async construire() {
    return {};
  },

  async demarrer({ dossierProjet, catalogue, port = 0, configuration = {} }) {
    const environnement = { ...process.env, ...(configuration.environnement ?? {}) };
    const { api } = await demarrerMoteur(dossierProjet, { catalogue, environnement });
    const { serveur, adresse } = await ecouter(creerServeur(api), { port });
    return { url: adresse, arreter: () => new Promise((fin) => { serveur.close(() => fin()); serveur.closeAllConnections?.(); }) };
  },
};

/**
 * Charge une cible par son nom (cibles/<nom>/cible.js), ou par le chemin de son module (un fichier .js
 * ou .mjs : cible en cours d'écriture, cible d'essai des tests). Une cible déjà chargée est rendue telle quelle.
 */
export async function chargerCible(nom) {
  if (nom && typeof nom === 'object') return nom;
  if (nom === cibleDeReference.nom) return cibleDeReference;
  const parChemin = /\.m?js$/.test(nom);
  if (!parChemin && !/^[a-z][a-z0-9-]*$/.test(nom)) throw new Error(`nom de cible invalide : ${nom}`);
  const fichier = parChemin ? resolve(nom) : fileURLToPath(new URL(`../../cibles/${nom}/cible.js`, import.meta.url));
  if (!existsSync(fichier)) throw new Error(`cible inconnue : ${nom} (${fichier} n'existe pas)`);
  const module = await import(pathToFileURL(fichier).href);
  const cible = module.default ?? module;
  for (const attendu of ['nom', 'assembler', 'construire', 'demarrer']) {
    if (cible[attendu] === undefined) throw new Error(`la cible ${nom} ne fournit pas « ${attendu} »`);
  }
  return cible;
}

/**
 * Fichiers qui implémentent une partie à implémenter pour une cible : ceux du dossier
 * <module>/implementations/<cible>/ dont le nom commence par « catégorie.nom. », ou qui citent la
 * référence de l'élément (cas des cibles dont le nom de fichier est libre, une classe Java par exemple).
 * @returns {{ integree: boolean, fichiers: string[] }}
 */
export function fichiersDeLIlot(projet, element, cible) {
  const integres = cible.nom === cibleDeReference.nom ? ILOTS_INTEGRES : new Set(cible.ilotsIntegres ?? []);
  if (integres.has(element)) return { integree: true, fichiers: [] };
  const [module, chemin] = element.split(':');
  const dossierModule = projet.modules.get(module)?.dossier;
  const dossier = dossierModule ? join(dossierModule, 'implementations', cible.ilots?.dossier ?? cible.nom) : null;
  if (!dossier || !existsSync(dossier)) return { integree: false, fichiers: [] };
  const fichiers = readdirSync(dossier, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => join(f.parentPath ?? f.path, f.name))
    .filter((f) => {
      const nom = f.slice(dossier.length + 1);
      if (nom.startsWith(`${chemin}.`)) return true;
      if (nom.endsWith('.json') || nom.endsWith('.md')) return false;
      return readFileSync(f, 'utf8').includes(`"${element}"`);
    })
    .sort();
  return { integree: false, fichiers };
}
