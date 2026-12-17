// Clés métier (docs/metamodele.md, « Clé métier ») : types admis et forme canonique de comparaison.
// Une seule fonction sert partout où une clé est comparée ou sert à dériver un identifiant (chargement des
// données, essai/resoudre, relation d'une charge utile d'événement, validateur, exécuteur de scénarios) :
// la référence et les cibles trouvent ainsi la même ligne pour la même écriture (« 5 » et 5 pour un entier).

/** Types d'attribut admis pour une clé métier. */
export const TYPES_CLE = Object.freeze(['text', 'integer', 'date']);

/** Une chaîne AAAA-MM-JJ désigne-t-elle une date du calendrier (2027-02-30 non) ? */
export function estDateDuCalendrier(texte) {
  if (typeof texte !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texte);
  if (!m) return false;
  const [a, mo, j] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || j < 1) return false;
  const bissextile = (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;
  return j <= [31, bissextile ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
}

/**
 * Forme canonique d'une valeur de clé selon le type de l'attribut clé : text → la chaîne ; integer →
 * l'écriture décimale sans fraction (« 5 » pour 5, 5.0 ou « 5 ») ; date → AAAA-MM-JJ d'une date du
 * calendrier. null si la valeur ne peut pas être une clé de ce type.
 */
export function cleCanonique(type, valeur) {
  if (valeur === null || valeur === undefined) return null;
  if (type === 'integer') {
    const n = typeof valeur === 'number' ? valeur : typeof valeur === 'string' && /^\s*-?\d+(\.0*)?\s*$/.test(valeur) ? Number(valeur) : NaN;
    return Number.isSafeInteger(n) ? String(n) : null;
  }
  if (type === 'date') return estDateDuCalendrier(valeur) ? valeur : null;
  if (typeof valeur === 'string') return valeur;
  if (typeof valeur === 'number' || typeof valeur === 'boolean') return String(valeur);
  return null;
}
