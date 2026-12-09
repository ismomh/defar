// Organisation dans le moteur de référence (docs/conception-cloisonnement.md, décisions 5 et 8 ;
// docs/execution.md, « Rôles réservés à une structure » et « Écriture de l'organisation ») :
// - for : un rôle de module réservé à une structure ne vaut que pour les personnes qui y sont rattachées (ou
//   en dessous, avec includeDescendants). Le filtre se recalcule à chaque requête, à la construction de la
//   session et dans membresDuRole : un rattachement changé, ou une structure déplacée, vaut dès la requête
//   suivante. Tous les usages des rôles de la session en héritent (fonctionnalités, API, hasRole, écrans,
//   moduleRoles, transitions, parties à implémenter, roleMembers, droit d'écriture des paramètres).
// - écriture de l'organisation : réservée aux rôles sans for et de portée all s'ils en ont une ;
//   personne ne modifie son propre rattachement ; une boucle dans parent est refusée.
// Rien de tout cela ne vaut sans la rubrique organization (capacité organization/1) : un modèle qui ne s'en
// sert pas s'exécute exactement comme avant.
import { indexerOrganisation, descendantsDe, ensembleDePortee, identifiant } from '../portee.js';
import { interdit } from './probleme.js';

const NIVEAUX = { none: 0, read: 1, write: 2 };

/** Rôles de module du modèle qui portent for : Set de références qualifiées. */
export function rolesReserves(modele) {
  return new Set(Object.entries(modele.moduleRoles ?? {}).filter(([, r]) => r.for).map(([ref]) => ref));
}

/** Index de l'arbre des structures vivantes, lu dans le magasin au moment de l'appel. */
export function indexDesStructures(moteur) {
  const o = moteur.modele.organization;
  const structures = moteur.magasin.tous(o.entity).filter((x) => !x._deleted);
  return indexerOrganisation(structures, { parent: o.parent, niveau: o.level ?? '' });
}

/** Identifiant de la structure de rattachement d'une personne (par son identifiant de connexion), ou null. */
export function rattachementDe(moteur, login) {
  const enr = moteur.enregistrementUtilisateur(login);
  return enr?.[moteur.modele.organization.members.structure] ?? null;
}

/**
 * Filtre des rôles réservés, calculé une fois pour l'appel (un index de l'arbre, les structures désignées) :
 * rend vaut(login, role), vrai pour un rôle sans for, et pour un rôle réservé si la personne est rattachée à
 * la structure désignée par sa clé (ou en dessous, avec includeDescendants). Une clé absente des données, une
 * personne sans fiche ou sans structure : le rôle ne vaut pas.
 */
export function filtreDesRoles(moteur) {
  const o = moteur.modele.organization;
  let index = null;
  const ensembles = new Map(); // rôle → Set des structures qui le font valoir (vide : la clé ne désigne rien)
  const ensembleDu = (role) => {
    if (ensembles.has(role)) return ensembles.get(role);
    const f = moteur.modele.moduleRoles[role].for;
    const cible = moteur.parCle(o.entity, f.structure);
    let ensemble = new Set();
    if (cible) {
      if (!f.includeDescendants) ensemble = new Set([cible.id]);
      else { index ??= indexDesStructures(moteur); ensemble = descendantsDe(index, cible.id); }
    }
    ensembles.set(role, ensemble);
    return ensemble;
  };
  const rattachements = new Map();
  return (login, role) => {
    if (!moteur.modele.moduleRoles[role]?.for) return true;
    if (!rattachements.has(login)) rattachements.set(login, rattachementDe(moteur, login));
    const r = rattachements.get(login);
    return r !== null && ensembleDu(role).has(r);
  };
}

/**
 * Rôles réservés dont la clé ne désigne aucune structure vivante des données chargées (décision 8 : la clé est
 * contrôlée contre le jeu d'essai, puis à chaque démarrage) : [{ role, structure }], dans l'ordre du modèle.
 * Un tel rôle ne vaut pour personne ; le démarrage le dit (avertissement « le rôle ne vaut pour personne »).
 */
export function rolesSansStructure(moteur) {
  const o = moteur.modele.organization;
  if (!o) return [];
  return [...rolesReserves(moteur.modele)]
    .map((role) => ({ role, structure: moteur.modele.moduleRoles[role].for.structure }))
    .filter(({ structure }) => !moteur.parCle(o.entity, structure));
}

/**
 * Le rôle de module compte-t-il pour écrire l'organisation (décision 5) ? Sans for, et de portée all s'il en a
 * une.
 */
const transverse = (moteur, role) => {
  const r = moteur.modele.moduleRoles[role];
  return !r?.for && (r?.scope === undefined || r.scope === 'all');
};

// ---------------------------------------------------------------- cloisonnement des données (dataScope, scope)
// (docs/conception-cloisonnement.md, décisions 1, 2, 6, 7 et 9 ; docs/execution.md, « Cloisonnement par
// structure ») : un rôle ne compte pour un enregistrement d'une entité cloisonnée que si la structure de
// l'enregistrement est dans la portée de ce rôle pour la personne, et que son filtre le montre.

/** Chemin de cloisonnement d'une entité du modèle résolu (tableau de segments, enfant de composition compris), ou null. */
export function cheminDe(modele, ref) {
  return modele.entities[ref]?.behaviors?.dataScope ?? null;
}

/**
 * Structure d'un enregistrement (identifiant, ou null si un maillon du chemin est vide), le long du chemin de
 * son entité. enr : un enregistrement du magasin, ou une vue (dont les relations sont des vues). Les maillons
 * intermédiaires se lisent dans le magasin, supprimés compris (comme une jointure).
 */
export function structureDeLEnregistrement(moteur, ref, enr) {
  const chemin = cheminDe(moteur.modele, ref);
  if (!chemin || !enr) return null;
  let entite = ref;
  let courant = enr;
  for (let i = 0; i < chemin.length; i++) {
    const m = moteur.modele.entities[entite]?.members[chemin[i]];
    const id = identifiant(courant?.[chemin[i]]);
    if (!m || id === null) return null;
    if (i === chemin.length - 1) return String(id);
    entite = m.target;
    courant = moteur.magasin.lire(entite, id);
    if (!courant) return null;
  }
  return null;
}

/**
 * Ensemble de la portée d'un rôle de module pour une personne (src/portee.js) : { tout } ou { structures }.
 * Un rôle sans scope (que le validateur refuse sur une entité cloisonnée : portee-non-declaree) ne voit rien :
 * la portée ne se présume pas. cache : Map de la requête (index de l'arbre, rattachements, ensembles).
 */
export function ensembleDuRole(moteur, role, login, cache = null) {
  const cle = `\u0000portee ${role} ${login}`;
  if (cache?.has(cle)) return cache.get(cle);
  const scope = moteur.modele.moduleRoles[role]?.scope;
  let ensemble;
  if (scope === 'all') ensemble = { tout: true };
  else if (scope === undefined || login === null || login === undefined) ensemble = { structures: new Set() };
  else {
    let index = cache?.get('\u0000index');
    if (!index) { index = indexDesStructures(moteur); cache?.set('\u0000index', index); }
    const r = rattachementDe(moteur, login);
    ensemble = ensembleDePortee(index, scope, r === null ? null : String(r));
  }
  cache?.set(cle, ensemble);
  return ensemble;
}

/** Entité racine d'une composition (le parent du parent…) ; l'entité elle-même si elle n'est l'enfant d'aucune composition. */
export function racineDeComposition(modele, ref, vues = new Set()) {
  for (const [parent, e] of Object.entries(modele.entities)) {
    if (vues.has(parent)) continue;
    for (const m of Object.values(e.members)) {
      if (m.kind === 'relation' && m.composition && m.target === ref) {
        vues.add(ref);
        return racineDeComposition(modele, parent, vues);
      }
    }
  }
  return ref;
}

/** Valeur comparable d'un champ (une relation par son identifiant), null si vide. */
const valeur = (v) => (v === undefined || v === null ? null : String(estObjetId(v) ? v.id : v));
const estObjetId = (v) => typeof v === 'object' && v !== null && !Array.isArray(v) && v.id !== undefined;
const change = (avant, apres, membre) => valeur(avant?.[membre]) !== valeur(apres?.[membre]);

/**
 * Rôles de module que porte la personne de la session, for non appliqué (ceux de ses rôles applicatifs) : un
 * rôle réservé qu'elle porte sans qu'il vaille encore pour elle compte, puisqu'écrire l'organisation pourrait
 * le lui faire valoir.
 */
function rolesPortes(moteur, session) {
  const roles = new Set(session.roles ?? []);
  for (const r of session.appRoles ?? []) for (const inclus of moteur.modele.roles?.[r]?.includes ?? []) roles.add(inclus);
  return roles;
}

/**
 * La structure (avant) touche-t-elle la portée de la session ? Elle contient son propre rattachement dans son
 * sous-arbre (elle-même comprise), ou sa clé, avant ou après l'écriture, est celle d'un for d'un rôle qu'elle porte.
 */
function structureDeLaSession(moteur, session, avant, apres) {
  const o = moteur.modele.organization;
  const r = rattachementDe(moteur, session.login);
  if (r !== null && descendantsDe(indexDesStructures(moteur), avant.id).has(String(r))) return true;
  const cle = moteur.modele.entities[o.entity].key;
  const cles = new Set([...rolesPortes(moteur, session)].map((role) => moteur.modele.moduleRoles[role]?.for?.structure).filter(Boolean));
  return [avant[cle], apres?.[cle]].some((v) => valeur(v) !== null && cles.has(valeur(v)));
}

/**
 * Garde de l'écriture de l'organisation (décision 5), pour une session qui n'est pas le système, avant
 * l'écriture. operation : create, update ou delete ; avant et apres : l'enregistrement avant et après (null
 * pour une création ou une suppression) ; roles : les rôles qui accordent l'opération ([{ role, droits }]).
 * - entité des structures : l'opération doit être accordée par un rôle transverse ; et personne ne change le
 *   parent, la clé ou le niveau d'une structure qui contient son propre rattachement (elle-même ou un ancêtre),
 *   ni d'une structure que désigne le for d'un rôle qu'il porte : ce serait modifier son propre rattachement
 *   par l'arbre, ou se faire valoir un rôle réservé ;
 * - entité des personnes : écrire le rattachement demande un rôle transverse qui écrit les membres changés, et
 *   personne ne touche au sien. Le rattachement d'une session se lit par son identifiant de connexion, sa fiche,
 *   puis la structure de la fiche : changer l'identifiant de connexion (auth.user.login) d'une fiche rattachée
 *   est un changement de rattachement, de la personne qui l'avait comme de celle qui le prend.
 */
export function garderEcriture(moteur, session, ref, operation, avant, apres, roles) {
  const o = moteur.modele.organization;
  if (!o || session.systeme) return;
  if (ref === o.entity) {
    if (!roles.some(({ role }) => transverse(moteur, role))) {
      interdit('l\'organisation ne s\'écrit que par un rôle transverse : un rôle réservé à une structure ne peut ni créer, ni modifier, ni supprimer une structure', 'forbidden');
    }
    const membres = [o.parent, moteur.modele.entities[o.entity].key, o.level].filter(Boolean);
    if (operation === 'update' && membres.some((m) => change(avant, apres, m)) && structureDeLaSession(moteur, session, avant, apres)) {
      interdit('personne ne déplace, ne renomme ni ne change de niveau une structure dont dépend son propre rattachement, ou que désigne un rôle réservé qu\'il porte', 'forbidden');
    }
    return;
  }
  if (ref !== o.members.entity) return;
  const s = o.members.structure;
  const login = moteur.modele.app.auth?.user?.login;
  const rattache = valeur(avant?.[s]) !== null || valeur(apres?.[s]) !== null;
  const membres = operation === 'delete' ? [s]
    : operation === 'create' ? (valeur(apres[s]) !== null ? [s] : [])
      : [s, login].filter((m) => m && change(avant, apres, m) && (m === s || rattache));
  if (!membres.length) return;
  const sienne = login && [avant, apres].some((x) => x && valeur(x[login]) !== null && valeur(x[login]) === session.login);
  if (sienne) interdit('personne ne modifie son propre rattachement à une structure', 'forbidden');
  const ecrit = ({ role, droits }) => transverse(moteur, role)
    && (operation === 'delete' || membres.every((m) => NIVEAUX[droits.attributes?.[m] ?? droits.access] === NIVEAUX.write));
  if (!roles.some(ecrit)) {
    interdit('le rattachement d\'une personne à une structure ne s\'écrit que par un rôle transverse', 'forbidden');
  }
}

/**
 * La structure apres, avec son parent, formerait-elle une boucle (elle-même parmi ses ancêtres) ? La
 * remontée suit le magasin et s'arrête sur une boucle préexistante qui ne la contient pas.
 */
export function formeUneBoucle(moteur, apres) {
  const o = moteur.modele.organization;
  const vus = new Set();
  let courant = apres[o.parent] ?? null;
  while (courant !== null && courant !== undefined && !vus.has(courant)) {
    if (courant === apres.id) return true;
    vus.add(courant);
    const parent = moteur.magasin.lire(o.entity, courant);
    courant = parent && !parent._deleted ? parent[o.parent] ?? null : null;
  }
  return false;
}
