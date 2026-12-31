// Chemin « attribut » ou « relation.….attribut » depuis une entité : une seule logique pour le validateur et pour les
// opérations d'édition, qui doivent admettre et refuser les mêmes (DA-51). Fonctions pures.

/** L'entité a-t-elle cet attribut ou cette relation ? */
export const estMembre = (entite, nom) => Object.hasOwn(entite?.attributes ?? {}, nom) || Object.hasOwn(entite?.relations ?? {}, nom);

/**
 * Ce qui empêche de suivre le chemin, en une phrase, ou null s'il est valide (ou invérifiable : cible d'une relation
 * introuvable). `domaineDe(module)` rend le domain.json d'un module, ou rien s'il n'est pas disponible.
 */
export function problemeDuChemin({ module, entite, nomEntite, chemin, domaineDe }) {
  const segments = String(chemin).split('.');
  let [courante, nom, nomModule] = [entite, nomEntite, module];
  for (const [i, segment] of segments.entries()) {
    if (!estMembre(courante, segment)) return `« ${segment} » n'est ni un attribut ni une relation de « ${nom} »`;
    if (i === segments.length - 1) return null;
    // Un attribut de type reference se traverse comme une relation vers un seul élément.
    const attribut = courante.attributes?.[segment];
    const cible = courante.relations?.[segment]?.target ?? (attribut?.type === 'reference' ? attribut.reference : null);
    if (!cible) return `« ${segment} » est un attribut de « ${nom} » : le chemin « ${chemin} » ne peut pas aller plus loin`;
    const [prefixe, nomCible] = cible.includes(':') ? cible.split(':') : [nomModule, cible];
    nomModule = prefixe;
    nom = cible;
    courante = domaineDe(prefixe)?.entities?.[nomCible];
    if (!courante) return null;
  }
  return null;
}
