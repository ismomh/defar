// Étapes d'un scénario (docs/scenarios.md, « Désigner une instance ») : les enregistrements qu'une étape nomme et cite,
// et ce que change une étape remplacée. Fonctions pures, partagées par les opérations typées (src/edition.js), la
// comparaison et la revue des propositions (docs/conception-ecrans-scenarios.md, section 3.2).

const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const egal = (a, b) => {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => egal(x, b[i]));
  if (!estObjet(a) || !estObjet(b)) return false;
  const cles = Object.keys(a);
  return cles.length === Object.keys(b).length && cles.every((c) => Object.hasOwn(b, c) && egal(a[c], b[c]));
};

/** Propriétés d'une étape qui désignent un enregistrement par son nom. */
const CIBLES = ['update', 'delete', 'read', 'on'];
/** Attentes faites d'une liste d'enregistrements désignés. */
const LISTES_DE_CIBLES = ['contains', 'excludes'];

/** Nom que l'étape donne à l'enregistrement qu'elle crée, ou null. */
export const nomCree = (etape) => (etape?.create && typeof etape.name === 'string' ? etape.name : null);

/** Copie de l'étape où chaque nom cité est passé à `changer(nom)` : cible de l'action, liste attendue, `{ "ref": nom }`. */
function changerCitations(etape, changer) {
  const refs = (v) => {
    if (Array.isArray(v)) return v.map(refs);
    if (!estObjet(v)) return v;
    if (typeof v.ref === 'string' && Object.keys(v).length === 1) return { ref: changer(v.ref) };
    return Object.fromEntries(Object.entries(v).map(([c, x]) => [c, refs(x)]));
  };
  const cible = (v) => (typeof v === 'string' ? changer(v) : refs(v));
  return Object.fromEntries(Object.entries(etape ?? {}).map(([cle, v]) => {
    if (CIBLES.includes(cle)) return [cle, cible(v)];
    if (cle !== 'expect' || !estObjet(v)) return [cle, refs(v)];
    return [cle, Object.fromEntries(Object.entries(v).map(([a, x]) => [a, LISTES_DE_CIBLES.includes(a) && Array.isArray(x) ? x.map(cible) : refs(x)]))];
  }));
}

/** Noms d'enregistrements que l'étape cite. */
export function nomsCites(etape) {
  const noms = new Set();
  changerCitations(etape, (nom) => { noms.add(nom); return nom; });
  return noms;
}

/** Étape où `ancien` est devenu `nouveau`, partout où il est cité. */
export const renommerDansLEtape = (etape, ancien, nouveau) => changerCitations(etape, (nom) => (nom === ancien ? nouveau : nom));

/** Rang de l'étape qui crée l'enregistrement que chaque étape cite : la dernière avant elle, comme à l'exécution. */
function createurs(etapes, rang) {
  const r = new Map();
  for (const nom of nomsCites(etapes[rang])) {
    // Une étape peut citer dans son attente l'enregistrement qu'elle crée.
    for (let i = rang; i >= 0; i -= 1) if (nomCree(etapes[i]) === nom) { r.set(nom, etapes[i]); break; }
  }
  return r;
}

/**
 * Première dépendance rompue par un changement d'ordre : une étape qui citerait un enregistrement avant l'étape qui le
 * crée, ou qui en citerait un autre du même nom. `avant` et `apres` portent les mêmes objets, dans deux ordres.
 * @returns {{ etape: object, createur: object, nom: string } | null}
 */
export function dependanceRompue(avant, apres) {
  for (const [rang, etape] of avant.entries()) {
    const ensuite = createurs(apres, apres.indexOf(etape));
    for (const [nom, createur] of createurs(avant, rang)) if (ensuite.get(nom) !== createur) return { etape, createur, nom };
  }
  return null;
}

/** Listes attendues dont un élément de plus ne retire rien à ce qui était vérifié. */
const LISTES_OUVERTES = new Set(['can', 'cannot', 'hidden', 'contains', 'excludes']);

/**
 * Vrai si remplacer `avant` par `apres` change ou retire une attente : ce que l'étape vérifiait ne l'est plus à
 * l'identique. Une attente de plus n'en change aucune, sauf un refus : l'action devait réussir, elle doit échouer.
 */
export function attenteChangee(avant, apres) {
  const a = avant?.expect ?? {};
  const b = apres?.expect ?? {};
  if (!egal(a.refused ?? false, b.refused ?? false)) return true;
  return Object.entries(a).some(([cle, valeur]) => {
    if (cle === 'refused') return false;
    if (!Object.hasOwn(b, cle)) return true;
    if (cle === 'values' && estObjet(valeur) && estObjet(b.values)) return Object.entries(valeur).some(([c, v]) => !Object.hasOwn(b.values, c) || !egal(v, b.values[c]));
    if (LISTES_OUVERTES.has(cle) && Array.isArray(valeur) && Array.isArray(b[cle])) return valeur.some((v) => !b[cle].some((x) => egal(x, v)));
    return !egal(valeur, b[cle]);
  });
}
