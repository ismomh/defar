// Mise en route du moteur de référence sur un dossier de projet : chargement, validation, résolution,
// implémentations, moteur et API. Partagé par les commandes (essayer, scenarios) et par les tests.
import { readFileSync } from 'node:fs';
import { chargerProjet } from '../projet.js';
import { verifierProjet } from '../validateur.js';
import { resoudreProjet } from '../resolution.js';
import { creerMoteur } from './moteur.js';
import { creerApi } from './api.js';
import { chargerImplementations } from './implementations.js';
import { choisirTheme, lireThemes } from '../themes.js';
import { rolesSansStructure } from './organisation.js';

export class ProjetInvalide extends Error {
  constructor(anomalies) {
    super(`le projet est invalide : ${anomalies.filter((a) => a.gravite === 'erreur').length} erreur(s)`);
    this.name = 'ProjetInvalide';
    this.anomalies = anomalies;
  }
}

/**
 * Prépare un projet pour l'exécution.
 * @param {string} dossier dossier du projet
 * @param {{ catalogue?: string, essai?: boolean, horlogeReelle?: boolean }} options essai : mode essai
 *   (personas, horloge figée, données d'essai) — vrai par défaut ; faux : mode production (données de
 *   référence seules). horlogeReelle : à l'essai, l'horloge est libérée et les minuteurs initialisés à
 *   l'heure réelle (essayer --horloge-reelle). environnement : configuration lue (process.env par défaut) ;
 *   à l'essai, l'adresse d'un service y est refusée (refuserAdressesDeServices).
 * avertissements : ce que le démarrage constate sur les données chargées, sans le refuser (un rôle réservé à
 * une structure que les données ne contiennent pas : « le rôle ne vaut pour personne »).
 * @returns {Promise<{ projet, modele, essai, moteur, api, absentes: string[], anomalies: object[], avertissements: string[] }>}
 */
export async function demarrer(dossier, { catalogue, essai: modeEssai = true, horlogeReelle = false, environnement = process.env } = {}) {
  const projet = await chargerProjet(dossier, { catalogue });
  const { valide, anomalies } = verifierProjet(projet);
  if (!valide) throw new ProjetInvalide(anomalies);
  const { modele, essai, ressources } = resoudreProjet(projet);
  if (modeEssai) {
    refuserAdressesDeServices(modele, environnement);
    refuserServeurDeCourriel(environnement);
  }
  const { implementations, absentes } = await chargerImplementations(projet, modele);
  const moteur = creerMoteur(modele, { implementations, essai: modeEssai ? essai : null, ressources });
  if (modeEssai) {
    moteur.reinitialiser();
    if (horlogeReelle) moteur.libererHorloge();
  } else moteur.installer();
  const avertissements = rolesSansStructure(moteur).map(({ role, structure }) => `le rôle ${role} est réservé à la structure « ${structure} », absente des données : le rôle ne vaut pour personne`);
  const { theme, remarque } = themeDeLOrganisation(modele, environnement);
  moteur.theme = theme;
  if (remarque) avertissements.push(remarque);
  return { projet, modele, essai, ressources, moteur, api: creerApi(moteur), absentes, anomalies, avertissements };
}

/** Thème de l'organisation (DEFAR_THEMES : chemin d'un fichier defar-themes/1), lu au démarrage ; jamais un échec. */
export function themeDeLOrganisation(modele, environnement = process.env) {
  const chemin = environnement?.DEFAR_THEMES ?? '';
  const demande = modele.app.designSystem?.theme;
  if (chemin === '') return choisirTheme(null, demande);
  let themes;
  try { themes = lireThemes(readFileSync(chemin, 'utf8')); } catch { themes = { defaut: null, themes: {}, fautes: ['fichier illisible (DEFAR_THEMES)'] }; }
  return choisirTheme(themes, demande);
}

/**
 * En mode essai, aucun appel sortant ne part : l'expéditeur ne connaît que le simulateur
 * (docs/execution.md, « Simulateur » ; conception-primitives.md, section 8.7). Le démarrage est refusé si
 * la configuration (ici, l'environnement du processus) donne l'adresse d'un service du modèle : la
 * garantie est structurelle, le refus en est le témoin, et le rang 2 de la fabrication le vérifie.
 */
export function refuserAdressesDeServices(modele, environnement = process.env) {
  const donnees = Object.values(modele.services ?? {}).map((s) => `${s.config}__URL`).filter((v) => (environnement?.[v] ?? '') !== '');
  if (donnees.length) {
    throw new Error(`mode essai : l'adresse d'un service ne doit pas être configurée, aucun appel sortant ne part à l'essai (${donnees.join(', ')})`);
  }
}

/** À l'essai, aucun courriel ne part : le démarrage est refusé si un serveur est configuré (conception-courriels.md, C9). */
export function refuserServeurDeCourriel(environnement = process.env) {
  if ((environnement?.DEFAR_COURRIEL_SERVEUR ?? '') !== '') {
    throw new Error("mode essai : le serveur de courriel ne doit pas être configuré, aucun courriel ne part à l'essai (DEFAR_COURRIEL_SERVEUR)");
  }
}

/**
 * Passage périodique, quand l'horloge tourne (essayer --horloge-reelle) : le passage du moteur, protégé.
 * Une erreur (plus de 500 tentatives d'appel dues, erreur inattendue) est consignée et le processus
 * continue : les appels restent dans la file, le passage suivant reprend. Rend vrai si le passage a abouti.
 */
export function passagePeriodique(moteur, consigner = (e) => console.error(`Passage périodique interrompu : ${e?.message ?? e}`)) {
  try {
    moteur.passage();
    return true;
  } catch (e) {
    consigner(e);
    return false;
  }
}

/** Lance le passage périodique toutes les `intervalle` millisecondes (une minute par défaut), sans retenir le processus. */
export function lancerPassages(moteur, { intervalle = 60_000, consigner } = {}) {
  return setInterval(() => passagePeriodique(moteur, consigner), intervalle).unref();
}
