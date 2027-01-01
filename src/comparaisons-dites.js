// Les mots d'une comparaison, selon ce que l'on compare : les mêmes dans les listes du composeur de règles
// (src/studio/composeur-regle.js) et dans toute phrase qui relit une expression (src/maquettes/lecture.js).
// Module pur, sans dépendance.

/** Famille d'un type : deux valeurs se comparent quand elles sont de la même. */
export const FAMILLES = { integer: 'nombre', decimal: 'nombre', amount: 'nombre', percent: 'nombre', date: 'date', datetime: 'instant', time: 'heure', boolean: 'oui', enum: 'liste', relation: 'objet', reference: 'objet', file: 'fichier', image: 'fichier' };
export const familleDe = (type) => (type ? FAMILLES[type] ?? 'texte' : null);

export const COMMUNS = { '==': 'est', '!=': 'n\'est pas' };
export const COMPARAISONS = {
  nombre: { '==': 'est égal à', '!=': 'est différent de', '<': 'est inférieur à', '<=': 'ne dépasse pas', '>': 'dépasse', '>=': 'est au moins' },
  date: { '==': 'est le même jour que', '!=': 'est un autre jour que', '<': 'est avant', '<=': 'est au plus tard', '>': 'est après', '>=': 'est au plus tôt' },
  instant: { '==': 'est au même instant que', '!=': 'est à un autre instant que', '<': 'est avant', '<=': 'est au plus tard', '>': 'est après', '>=': 'est au plus tôt' },
};
COMPARAISONS.heure = COMPARAISONS.instant;

/** Comparaison de deux valeurs d'une famille inconnue : des mots qui valent pour tout ce qui se range. */
const SANS_FAMILLE = { ...COMMUNS, '<': COMPARAISONS.nombre['<'], '<=': COMPARAISONS.nombre['<='], '>': COMPARAISONS.nombre['>'], '>=': COMPARAISONS.nombre['>='] };
/** « dépasse », « est au plus tôt »… : `op` d'une expression, dit pour une famille de valeurs. */
export const motDeComparaison = (op, famille) => { const o = op.replace(/^([!=])==$/, '$1='); return (COMPARAISONS[famille] ?? SANS_FAMILLE)[o] ?? SANS_FAMILLE[o] ?? op; };
