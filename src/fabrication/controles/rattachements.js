// Rattachements du jeu d'essai, pour les contrôles dérivés (docs/conception-cloisonnement.md, décisions 8 et
// 12, section 10) : l'organigramme et la structure de chaque persona se lisent dans les données du jeu d'essai
// (données de référence du modèle, puis data de l'essai résolu), jamais en interrogeant un moteur ; la
// fermeture par parent est celle des vecteurs (src/portee.js, tests/vecteurs/portee.json).
//
// Une ligne désigne une autre ligne par sa clé métier ou par { ref } (nom _ref d'une ligne) : c'est ainsi que
// s'écrivent le parent d'une structure et la structure d'une personne.
import { indexerOrganisation, descendantsDe } from '../../portee.js';

const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Lignes d'une entité dans les données de référence du modèle puis celles du jeu d'essai, dans l'ordre. */
function lignesDe(modele, essai, ref) {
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
