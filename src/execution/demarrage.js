// Mise en route du moteur de référence sur un dossier de projet : chargement, validation, résolution,
// implémentations, moteur et API. Partagé par les commandes (essayer, scenarios) et par les tests.
import { chargerProjet } from '../projet.js';
import { verifierProjet } from '../validateur.js';
import { resoudreProjet } from '../resolution.js';
import { creerMoteur } from './moteur.js';
import { creerApi } from './api.js';
import { chargerImplementations } from './implementations.js';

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
 * @param {{ catalogue?: string, essai?: boolean }} options essai : mode essai (personas, horloge figée,
 *   données d'essai) — vrai par défaut ; faux : mode production (données de référence seules).
 * @returns {Promise<{ projet, modele, essai, moteur, api, absentes: string[], anomalies: object[] }>}
 */
export async function demarrer(dossier, { catalogue, essai: modeEssai = true } = {}) {
  const projet = await chargerProjet(dossier, { catalogue });
  const { valide, anomalies } = verifierProjet(projet);
  if (!valide) throw new ProjetInvalide(anomalies);
  const { modele, essai } = resoudreProjet(projet);
  const { implementations, absentes } = await chargerImplementations(projet, modele);
  const moteur = creerMoteur(modele, { implementations, essai: modeEssai ? essai : null });
  if (modeEssai) moteur.reinitialiser();
  else moteur.installer();
  return { projet, modele, essai, moteur, api: creerApi(moteur), absentes, anomalies };
}
