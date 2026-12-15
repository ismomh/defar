// Références séquentielles dans le moteur de référence (docs/execution.md, « Références séquentielles » ;
// docs/conception-documents.md, section 5) : attribution d'un numéro à la création ou par l'action assign d'une
// transition, dans la transaction de l'acte, et compteurs portés par les lignes chargées.
//
// Les compteurs vivent dans le magasin (magasin.compteurs), changés sous son journal : une transaction annulée
// (refus 422, validation à blanc, création refusée) les restaure. La période est celle de l'instant de l'attribution
// (moteur.instant(), figé à l'essai) dans le fuseau de l'application.
import { cleDeCompteur, periodeDe, relireNumero, rendreNumero } from '../numerotation.js';
import { vide } from './commun.js';

/**
 * Attributs numérotés à la création, par entité : ceux qui portent sequence et qu'aucune action assign d'un
 * workflow de l'entité ne cite (docs/conception-documents.md, section 5, « Règles »).
 */
export function attributionsALaCreation(modele) {
  const parEntite = new Map();
  for (const [ref, e] of Object.entries(modele.entities ?? {})) {
    const cites = new Set((modele.workflows ?? []).filter((w) => w.entity === ref)
      .flatMap((w) => w.transitions.flatMap((t) => (t.onComplete ?? []).filter((a) => a.assign !== undefined).map((a) => a.assign))));
    const noms = Object.entries(e.members ?? {}).filter(([nom, m]) => m.kind === 'attribute' && m.sequence && !cites.has(nom)).map(([nom]) => nom);
    if (noms.length) parEntite.set(ref, noms);
  }
  return parEntite;
}

/**
 * Prochain numéro de l'attribut nom de l'entité ref, à l'instant présent : le compteur de la période avance dans la
 * transaction en cours. Rend le numéro rendu selon le format.
 */
export function prochainNumero(moteur, ref, nom) {
  const m = moteur.modele.entities[ref].members[nom];
  const periode = periodeDe(m.sequence.format, moteur.maintenant(), moteur.fuseau);
  const n = moteur.magasin.avancerCompteur(cleDeCompteur(ref, nom, periode));
  return rendreNumero(m.sequence.format, periode, n);
}

/** Valeur à écrire par une action assign : un numéro si l'attribut est vide, sinon rien (undefined). */
export function attribuer(moteur, ref, enr, nom) {
  if (!vide(enr[nom])) return undefined;
  return prochainNumero(moteur, ref, nom);
}

/**
 * Chargement de données (docs/conception-documents.md, section 5, « Chargement ») : chaque compteur est porté au plus
 * grand rang trouvé dans les enregistrements, période par période (valeur = max(valeur, n)). Une valeur qui ne suit
 * pas le format n'avance aucun compteur. Les numéros attribués par le moteur sont déjà sous leur compteur : relire tout
 * le magasin revient à relire les lignes chargées.
 */
export function porterCompteurs(moteur) {
  for (const [ref, e] of Object.entries(moteur.modele.entities ?? {})) {
    for (const [nom, m] of Object.entries(e.members ?? {})) {
      if (m.kind !== 'attribute' || !m.sequence) continue;
      for (const enr of moteur.magasin.tous(ref)) {
        const lu = relireNumero(m.sequence.format, enr[nom]);
        if (lu) moteur.magasin.porterCompteur(cleDeCompteur(ref, nom, lu.periode), lu.n);
      }
    }
  }
}
