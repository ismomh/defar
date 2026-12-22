// Relecture des parties à implémenter que le socle ne borne pas (docs/code-specifique.md, « Qui relit quoi ») : la
// réponse d'une api, les écritures d'une api ou d'une réaction, et le filtre d'un rôle. Les scénarios prouvent qu'une
// partie fait ce qui est décrit, pas qu'elle ne fait rien d'autre : sans relecture par une personne, le bon le dit.

/** Sortes à relire toujours (kind d'une partie du modèle résolu) → ce que le socle n'y borne pas. */
const A_RELIRE = {
  api: 'l\'API {} : sa réponse et ses écritures ne passent pas par les droits de l\'utilisateur',
  reaction: 'la réaction {} : ses écritures se font au nom du système, sans les droits d\'un utilisateur',
  roleFilter: 'le filtre de rôle {} : il décide à lui seul de ce que voit le rôle sur une entité sans portée',
};

/**
 * Réserve du bon pour une partie écrite à la main et non relue, ou null. Une relecture vaut pour la version relue :
 * l'empreinte qu'elle cite (à défaut, celle de la provenance) doit être celle d'un fichier livré.
 *
 * @param {{ element: string, kind: string }} partie partie du modèle résolu
 * @param {object|null} provenance entrée de provenance.json
 * @param {{ fichier: string, empreinte: string }[]} fichiers fichiers livrés de la partie
 */
export function reserveDeRelecture(partie, provenance, fichiers) {
  const motif = Object.hasOwn(A_RELIRE, partie.kind) ? A_RELIRE[partie.kind] : null;
  if (!motif || !fichiers.length) return null;
  const debut = `Code écrit à la main, à relire avant la mise en production — ${motif.replace('{}', partie.element)}`;
  const relecture = provenance?.relecture;
  if (!relecture?.par) return `${debut}. Aucune relecture par une personne n'est consignée.`;
  const relue = relecture.empreinte ?? provenance.empreinte;
  if (fichiers.some((f) => f.empreinte === relue)) return null;
  return `${debut}. La relecture de ${relecture.par} ${relue ? 'porte sur une autre version du fichier' : 'ne dit pas quelle version du fichier a été relue'}.`;
}
