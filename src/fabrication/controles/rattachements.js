// Rattachements du jeu d'essai, pour les contrôles dérivés (docs/conception-cloisonnement.md, décisions 8 et
// 12, section 10) : l'organigramme et la structure de chaque persona se lisent dans les données du jeu d'essai
// (données de référence du modèle, puis data de l'essai résolu), jamais en interrogeant un moteur ; la
// fermeture par parent est celle des vecteurs (src/portee.js, tests/vecteurs/portee.json).
//
// Une ligne désigne une autre ligne par sa clé métier ou par { ref } (nom _ref d'une ligne) : c'est ainsi que
// s'écrivent le parent d'une structure et la structure d'une personne.
import { indexerOrganisation, descendantsDe, ensembleDePortee, dansLaPortee } from '../../portee.js';

/**
 * Rôle de module que désigne un approbateur ou un destinataire : { role }, ou la règle roleMembers, directe ou par
 * une règle nommée ; null sinon.
 */
export function roleDesigne(modele, d) {
  if (d === null || typeof d !== 'object' || Array.isArray(d)) return null;
  if (typeof d.role === 'string') return d.role;
  if (typeof d.rule !== 'string') return null;
  const r = modele.rules?.[d.rule];
  if (d.rule === 'roleMembers' || r?.kind === 'platform') return d.rule === 'roleMembers' ? d.with?.role ?? null : null;
  return r?.kind === 'call' && r.rule === 'roleMembers' && typeof r.with?.role === 'string' ? r.with.role : null;
}

const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Lignes d'une entité dans les données de référence du modèle puis celles du jeu d'essai, dans l'ordre. */
export function lignesDe(modele, essai, ref) {
  return [...(modele.seed ?? []), ...(essai?.data ?? [])].filter((b) => b.entity === ref).flatMap((b) => b.rows ?? []);
}

/**
 * Organigramme du jeu d'essai, ou null si le modèle ne porte pas d'organisation (rubrique organization) :
 * { parCle: Set des clés des structures, index (src/portee.js, identifiants = clés), rattachement(login) → clé
 * de la structure de la personne ou null }.
 */
export function organigrammeDuJeu(modele, essai) {
  const o = modele.organization;
  if (!o) return null;
  const cleS = modele.entities[o.entity]?.key;
  const lignesS = lignesDe(modele, essai, o.entity);
  const parNom = new Map(lignesS.filter((l) => l._ref !== undefined).map((l) => [l._ref, String(l[cleS])]));
  const cleDe = (valeur) => {
    if (valeur === null || valeur === undefined) return null;
    if (estObjet(valeur)) return typeof valeur.ref === 'string' ? parNom.get(valeur.ref) ?? null : null;
    return String(valeur);
  };
  const structures = lignesS.map((l) => ({ id: String(l[cleS]), parent: cleDe(l[o.parent]), niveau: o.level ? l[o.level] ?? null : null }));
  const index = indexerOrganisation(structures);
  const login = modele.app.auth?.user?.login;
  const personnes = new Map();
  for (const l of lignesDe(modele, essai, o.members.entity)) {
    if (login && l[login] !== undefined && l[login] !== null) personnes.set(String(l[login]), cleDe(l[o.members.structure]));
  }
  return {
    parCle: new Set(structures.map((s) => s.id)),
    index,
    rattachement: (identifiant) => personnes.get(String(identifiant)) ?? null,
  };
}

/** Structures (clés) pour lesquelles vaut un rôle réservé (for) : la structure nommée, et ses descendants avec includeDescendants. */
export function structuresDuRole(organigramme, condition) {
  if (!organigramme.parCle.has(String(condition.structure))) return new Set();
  return condition.includeDescendants ? descendantsDe(organigramme.index, String(condition.structure)) : new Set([String(condition.structure)]);
}

/**
 * Le rôle de module vaut-il pour la personne de cet identifiant de connexion ? Toujours sans for ; avec for,
 * seulement si elle est rattachée à la structure nommée (ou en dessous, avec includeDescendants).
 */
export function roleVaut(modele, organigramme, role, login) {
  const condition = modele.moduleRoles[role]?.for;
  if (!condition) return true;
  if (!organigramme) return false;
  const r = organigramme.rattachement(login);
  return r !== null && structuresDuRole(organigramme, condition).has(r);
}

/** Rôles de module effectifs d'un persona : ceux de ses rôles applicatifs, filtrés par for sur le jeu d'essai. */
export function rolesEffectifs(modele, organigramme, roles, login) {
  return roles.filter((r) => roleVaut(modele, organigramme, r, login));
}

// ---------------------------------------------------------------- cloisonnement des données (dataScope, scope)
// (docs/conception-cloisonnement.md, décisions 2, 6 et 12, section 10, étape 6) : la structure d'une ligne du
// jeu d'essai se lit le long du chemin de cloisonnement de son entité (behaviors.dataScope du modèle résolu,
// segments) en suivant les relations du jeu d'essai (clé métier ou { ref }) ; la portée d'un rôle pour une
// personne est l'ensemble des vecteurs (ensembleDePortee de src/portee.js), sur l'organigramme du jeu d'essai.

/** Chemin de cloisonnement d'une entité du modèle résolu (segments), ou null. */
export const cheminDeCloisonnement = (modele, ref) => modele.entities[ref]?.behaviors?.dataScope ?? null;

/**
 * Lignes du jeu d'essai par entité, et la ligne que désigne une valeur de relation (clé métier de la cible, ou
 * { ref } : nom _ref d'une ligne) : { lignes(ref), ligneDe(ref, valeur) → ligne ou null }.
 */
export function lignesDuJeu(modele, essai) {
  const cache = new Map();
  const lignes = (ref) => {
    if (!cache.has(ref)) cache.set(ref, lignesDe(modele, essai, ref));
    return cache.get(ref);
  };
  const ligneDe = (ref, valeur) => {
    if (valeur === null || valeur === undefined) return null;
    if (estObjet(valeur)) return typeof valeur.ref === 'string' ? lignes(ref).find((l) => l._ref === valeur.ref) ?? null : null;
    const cle = modele.entities[ref]?.key;
    return cle ? lignes(ref).find((l) => l[cle] !== undefined && String(l[cle]) === String(valeur)) ?? null : null;
  };
  return { lignes, ligneDe };
}

/**
 * Structure (clé) d'une ligne du jeu d'essai d'une entité cloisonnée, le long de son chemin ; null si un maillon
 * est vide ou inconnu (la ligne n'appartient alors qu'à la portée « all »).
 */
export function structureDeLaLigne(modele, jeu, ref, ligne) {
  const chemin = cheminDeCloisonnement(modele, ref);
  const o = modele.organization;
  if (!chemin || !o || !ligne) return null;
  let entite = ref;
  let courant = ligne;
  for (let i = 0; i < chemin.length; i += 1) {
    const m = modele.entities[entite]?.members[chemin[i]];
    const valeur = courant?.[chemin[i]];
    if (!m || m.kind !== 'relation' || valeur === null || valeur === undefined) return null;
    courant = jeu.ligneDe(m.target, valeur);
    if (!courant) return null;
    entite = m.target;
  }
  const cle = modele.entities[o.entity]?.key;
  return entite === o.entity && courant[cle] !== undefined ? String(courant[cle]) : null;
}

/** Ensemble de la portée d'un rôle de module pour la personne de cet identifiant (scope ; sans scope : rien). */
export function porteeDuRole(modele, organigramme, role, login) {
  const scope = modele.moduleRoles[role]?.scope;
  if (scope === undefined || !organigramme) return { structures: new Set() };
  return ensembleDePortee(organigramme.index, scope, organigramme.rattachement(login));
}

/** La portée du rôle couvre-t-elle cette structure (clé ou null) ? */
export const couvre = (ensemble, structure) => dansLaPortee(ensemble, structure);

/**
 * Signature d'une ligne du jeu d'essai, comparable à celle d'un enregistrement servi (signatureServie) : sa clé
 * métier si l'entité en a une, sinon la valeur de son attribut d'affichage.
 */
export function signatureDeLigne(modele, ref, ligne) {
  const e = modele.entities[ref];
  return e.key ? `cle:${ligne[e.key]}` : `aff:${ligne[e.display] ?? ''}`;
}

/** Signature d'un enregistrement servi par l'API (voir signatureDeLigne). */
export function signatureServie(modele, ref, item) {
  const e = modele.entities[ref];
  return e.key ? `cle:${item[e.key]}` : `aff:${item._display ?? ''}`;
}
