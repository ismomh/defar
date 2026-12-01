// Outils communs pour décrire les anomalies trouvées par le validateur.
//
// Anomalie = {
//   gravite: 'erreur' | 'avertissement',
//   code: identifiant stable (ex. 'entite-non-exportee'),
//   fichier: chemin relatif au dossier du projet,
//   chemin: pointeur JSON dans le fichier (RFC 6901),
//   message: explication en français,
// }

/** Construit un pointeur JSON à partir de segments. */
export function pointeur(...segments) {
  return segments.map((s) => `/${String(s).replaceAll('~', '~0').replaceAll('/', '~1')}`).join('');
}

/** Met en forme une liste d'anomalies pour la console. */
export function formaterAnomalies(anomalies) {
  return anomalies
    .map((a) => `${a.gravite === 'erreur' ? 'ERREUR' : 'AVERTISSEMENT'}  ${a.fichier}${a.chemin ? ` ${a.chemin}` : ''}\n  ${a.message} [${a.code}]`)
    .join('\n');
}
