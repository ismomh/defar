// Outils communs pour décrire les anomalies trouvées par le validateur.
//
// Anomalie = {
//   gravite: 'erreur' | 'avertissement',
//   code: identifiant stable (ex. 'entite-non-exportee'),
//   fichier: chemin relatif au dossier du projet,
//   chemin: pointeur JSON dans le fichier (RFC 6901),
//   message: explication en français,
// }
import { decrireLieu } from './lieux.js';

/** Construit un pointeur JSON à partir de segments. */
export function pointeur(...segments) {
  return segments.map((s) => `/${String(s).replaceAll('~', '~0').replaceAll('/', '~1')}`).join('');
}

/**
 * Lieu lisible d'une anomalie, en termes du modèle (« Entité « Réservation », attribut « motif » ») ;
 * lire(fichier) rend le document d'un fichier du projet, pour les libellés (voir src/lieux.js).
 */
export const lieuAnomalie = (a, lire) => decrireLieu(a.fichier, a.chemin, lire);

/** Ajoute à chaque anomalie son lieu lisible (champ lieu), sans toucher au reste. */
export const avecLieux = (anomalies, lire) => anomalies.map((a) => ({ ...a, lieu: lieuAnomalie(a, lire) }));

/**
 * Met en forme une liste d'anomalies pour la console : le lieu en termes du modèle et le message,
 * puis le fichier, le pointeur et le code pour qui corrige à la main.
 */
export function formaterAnomalies(anomalies, { lire } = {}) {
  return anomalies
    .map((a) => `${a.gravite === 'erreur' ? 'ERREUR' : 'AVERTISSEMENT'}  ${a.lieu ?? lieuAnomalie(a, lire)}\n  ${a.message}\n  ${a.fichier}${a.chemin ? ` ${a.chemin}` : ''} [${a.code}]`)
    .join('\n');
}
