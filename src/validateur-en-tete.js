// En-tête déclaré d'une fiche (attribut header d'un écran, docs/conception-en-tete-de-fiche.md). Codes :
// en-tete-sans-fiche (écran qui n'est pas un form), reference-inconnue (chemin), en-tete-incompatible (valeur qui ne
// se lit pas en une ligne, ou marque qui n'est pas un booléen).
import { pointeur } from './anomalies.js';
import { suivreChemin } from './validateur-documents.js';

/** Chemins d'un en-tête, dans l'ordre de lecture : [{ partie, chemin, rang }] ; rang null pour la référence. */
export function cheminsDEnTete(header) {
  if (!header) return [];
  return [
    ...(header.reference ? [{ partie: 'reference', chemin: header.reference, rang: null }] : []),
    ...['marks', 'subtitle', 'values'].flatMap((partie) => (header[partie] ?? []).map((chemin, rang) => ({ partie, chemin, rang }))),
  ];
}

const UN_SEUL = new Set(['manyToOne', 'oneToOne']);

/** Pourquoi le bout d'un chemin ne va pas dans cette partie de l'en-tête, ou null. */
function incompatibilite(partie, chemin, { def, relation }) {
  if (partie === 'marks') return !relation && def.type === 'boolean' ? null : `« ${chemin} » n'est pas un oui ou non : une marque affiche son libellé quand l'attribut est vrai`;
  if (relation) return UN_SEUL.has(def.kind) ? null : `« ${chemin} » mène à plusieurs enregistrements : l'en-tête montre une seule valeur`;
  if (def.type === 'file' || def.type === 'image') return `« ${chemin} » est un fichier : l'en-tête montre des valeurs qui se lisent en une ligne`;
  if (def.multiline) return `« ${chemin} » est un texte long : l'en-tête montre des valeurs qui se lisent en une ligne`;
  return null;
}

export function verifierEnTete(v, m, ecran, fichier) {
  if (!ecran.header) return;
  if (ecran.template !== 'form') {
    v.erreur('en-tete-sans-fiche', fichier, '/header', `un en-tête va sur la fiche d'un enregistrement (form), pas sur un écran « ${ecran.template} »`);
    return;
  }
  const entite = m.domain.entities[ecran.entity];
  if (!entite) return; // entité inconnue : déjà signalée
  for (const { partie, chemin, rang } of cheminsDEnTete(ecran.header)) {
    const ptr = rang === null ? pointeur('header', partie) : pointeur('header', partie, rang);
    const inconnu = v.problemeDeChemin(m, entite, ecran.entity, chemin);
    if (inconnu) { v.erreur('reference-inconnue', fichier, ptr, `${inconnu} (en-tête « ${chemin} »)`); continue; }
    const { membres } = suivreChemin(v, m, ecran.entity, chemin);
    // Chemin interrompu : entité d'un autre module introuvable, déjà signalée ; ou relation multiple en chemin.
    const bout = membres.at(-1);
    if (!bout) continue;
    const complet = membres.length === chemin.split('.').length;
    const probleme = complet ? incompatibilite(partie, chemin, bout) : bout.relation && !UN_SEUL.has(bout.def.kind) ? incompatibilite('values', chemin, bout) : null;
    if (probleme) v.erreur('en-tete-incompatible', fichier, ptr, probleme);
  }
}
