// Portée d'un rôle sur l'arbre des structures : évaluateur de référence (docs/conception-cloisonnement.md,
// décisions 2 et 10, section 7 ; docs/execution.md, « Droits et cloisonnement » ; vecteurs
// tests/vecteurs/portee.json, que toute cible rejoue).
//
// Formes d'une portée (celles de scope dans roles.json) :
//   "structure"           la structure de rattachement de la personne ;
//   "descendants"         elle et tout ce qui en dépend (fermeture par parent) ;
//   { "level": "<code>" } le sous-arbre de la structure de rattachement si elle est de ce niveau, sinon celui
//                         de son premier ancêtre de ce niveau ; rien s'il n'y en a pas ;
//   "all"                 tout, y compris les enregistrements sans structure.
// Une personne sans rattachement n'a rien dans une portée restreinte. Un enregistrement sans structure
// (ou dont un maillon du chemin est vide) n'appartient qu'à la portée « all ». Les parcours s'arrêtent sur
// une boucle (des données chargées en base peuvent en contenir malgré la garde de l'écriture) et sur un
// parent inconnu (structure orpheline). Rien ici ne dépend du moteur : des données en entrée, un ensemble
// en sortie.

/** Identifiant d'une valeur de relation : un identifiant, ou un enregistrement qui porte son id ; null sinon. */
export function identifiant(valeur) {
  if (valeur === null || valeur === undefined) return null;
  if (typeof valeur === 'object') return valeur.id ?? null;
  return valeur;
}

/**
 * Index d'une organisation. structures : [{ id, parent, niveau }], où parent est un identifiant, un
 * enregistrement { id, … } ou vide, et niveau un code d'énumération ou vide. Les noms des champs se
 * règlent par { parent, niveau } (ceux du bloc organization : relation parent, attribut de niveau).
 * @returns {{ parents: Map, niveaux: Map, enfants: Map, ordre: string[] }}
 */
export function indexerOrganisation(structures, { parent = 'parent', niveau = 'niveau' } = {}) {
  const parents = new Map();
  const niveaux = new Map();
  const enfants = new Map();
  const ordre = [];
  for (const s of structures) {
    const id = identifiant(s);
    const p = identifiant(s[parent]);
    parents.set(id, p);
    niveaux.set(id, s[niveau] ?? null);
    ordre.push(id);
    if (p !== null) {
      if (!enfants.has(p)) enfants.set(p, []);
      enfants.get(p).push(id);
    }
  }
  return { parents, niveaux, enfants, ordre };
}

/** La structure et tout ce qui en dépend, par parent ; s'arrête sur une boucle. */
export function descendantsDe(index, racine) {
  const vus = new Set([racine]);
  const file = [racine];
  while (file.length) {
    for (const enfant of index.enfants.get(file.shift()) ?? []) {
      if (vus.has(enfant)) continue;
      vus.add(enfant);
      file.push(enfant);
    }
  }
  return vus;
}

/**
 * La structure si elle est du niveau donné, sinon son premier ancêtre de ce niveau, sinon null. La remontée
 * s'arrête à une racine, à un parent inconnu de l'index (orpheline) ou sur une boucle.
 */
export function ancetreDeNiveau(index, depart, niveau) {
  const vus = new Set();
  let courant = depart;
  while (courant !== null && !vus.has(courant)) {
    if (index.niveaux.get(courant) === niveau) return courant;
    vus.add(courant);
    courant = index.parents.has(courant) ? index.parents.get(courant) : null;
  }
  return null;
}

const estNiveau = (portee) => portee !== null && typeof portee === 'object' && !Array.isArray(portee)
  && Object.keys(portee).length === 1 && typeof portee.level === 'string';

/**
 * Ensemble d'une portée pour une personne rattachée à `rattachement` (identifiant de sa structure, ou vide
 * si elle n'a pas de fiche ou pas de structure).
 * @returns {{ tout: true } | { structures: Set<string> }}
 */
export function ensembleDePortee(index, portee, rattachement) {
  if (portee === 'all') return { tout: true };
  if (portee !== 'structure' && portee !== 'descendants' && !estNiveau(portee)) {
    throw new Error(`portée inconnue : ${JSON.stringify(portee)} (structure, descendants, { level } ou all)`);
  }
  const depart = identifiant(rattachement);
  if (depart === null) return { structures: new Set() };
  if (portee === 'structure') return { structures: new Set([depart]) };
  if (portee === 'descendants') return { structures: descendantsDe(index, depart) };
  const ancetre = ancetreDeNiveau(index, depart, portee.level);
  return { structures: ancetre === null ? new Set() : descendantsDe(index, ancetre) };
}

/** La structure d'un enregistrement (identifiant ou vide) appartient-elle à l'ensemble d'une portée ? */
export function dansLaPortee(ensemble, structure) {
  if (ensemble.tout) return true;
  const id = identifiant(structure);
  return id !== null && ensemble.structures.has(id);
}

/**
 * Structure d'un enregistrement le long d'un chemin de relations vers-un (["structure"],
 * ["beneficiaire", "structure"]) : vide dès qu'un maillon est vide. Un maillon intermédiaire est un
 * enregistrement imbriqué, ou un identifiant que `resoudre(id, segment)` transforme en enregistrement (ou en
 * vide). Le dernier maillon est un identifiant ou un enregistrement.
 */
export function structureDe(enregistrement, chemin, resoudre = () => null) {
  let courant = enregistrement;
  for (let i = 0; i < chemin.length; i += 1) {
    if (courant === null || courant === undefined) return null;
    if (typeof courant !== 'object') courant = resoudre(courant, chemin[i - 1]);
    if (courant === null || courant === undefined) return null;
    courant = courant[chemin[i]];
  }
  return identifiant(courant);
}

/** Appartenance d'un enregistrement à la portée d'un rôle pour une personne (raccourci des trois appels). */
export function appartient(index, portee, rattachement, enregistrement, chemin = ['structure'], resoudre) {
  return dansLaPortee(ensembleDePortee(index, portee, rattachement), structureDe(enregistrement, chemin, resoudre));
}
