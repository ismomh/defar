// Filtres du modèle qui sortent du sous-ensemble traduisible en requête (docs/expressions.md, « Sous-ensemble
// traduisible en requête » ; docs/conception-exclusion-approbateurs.md, partie B) : une base ne saurait pas les
// exécuter, et la référence, qui les évalue en mémoire, peut ne rien retenir sans le dire.
//
// Sont jugés les filtres des rôles et les règles d'usage filter, avec les règles qu'ils appellent, de proche en proche :
// une règle filter du modèle est jugée chez elle, les autres (condition…) au lieu de l'appel. Une condition employée
// ailleurs que dans un filtre garde toutes ses possibilités.
//
// Codes :
// - filtre-non-traduisible : opérateur, ou forme d'un opérateur, hors du sous-ensemble ; chemin qui traverse une
//   relation vers plusieurs enregistrements ; règle à implémenter qui n'est pas un filtre ; et, dans un filtre de rôle
//   ou celui d'un minuteur seulement, attribut calculé (une liste, elle, se filtre alors en mémoire :
//   docs/cibles/spring-react.md) ;
// - champ-sans-personne : la règle currentUser sur un champ qui ne mène pas à une personne (l'entité des utilisateurs).
import { pointeur } from './anomalies.js';
import { parcourirExpression } from './operateurs.js';
import { operateursNonTraduisibles } from './evaluation.js';
import { REGLES_PLATEFORME } from './regles.js';

const VERS_UN = new Set(['manyToOne', 'oneToOne']);

/** Entité désignée depuis le module m (« Salle », « rh-socle:Agent ») : { module, entite } ou null, sans rien signaler. */
function entiteDe(v, m, ref) {
  const [prefixe, nom] = ref.includes(':') ? ref.split(':') : [m.nom, ref];
  const module = prefixe === m.nom ? m : v.examinable(prefixe);
  const entite = module?.domain?.entities?.[nom];
  return entite ? { module, entite } : null;
}

/** L'entité désignée existe-t-elle, et est-elle exportée si elle vient d'un autre module ? */
function atteinte(v, m, ref) {
  const trouvee = entiteDe(v, m, ref);
  return Boolean(trouvee) && (trouvee.module === m || Object.hasOwn(trouvee.module.module.exports?.entities ?? {}, ref.split(':').at(-1)));
}

const messagePlusieurs = (membre) => `« ${membre} » désigne plusieurs enregistrements : un filtre ne suit que les relations vers un seul (pour un comité, donnez un rôle à ses membres)`;

/**
 * Ce qui empêche de traduire un chemin (« salle.capacite ») lu depuis une entité : { message, calcule } ou null. Un membre
 * inconnu est signalé ailleurs.
 */
function problemeDuChemin(v, depart, chemin) {
  let courant = depart;
  for (const segment of chemin.split('.')) {
    if (!courant) return null;
    const relation = courant.entite.relations?.[segment];
    if (relation && !VERS_UN.has(relation.kind)) return { message: messagePlusieurs(segment) };
    const attribut = courant.entite.attributes?.[segment];
    if (attribut?.computed !== undefined) return { calcule: true, message: `« ${segment} » est un attribut calculé : la base ne le connaît pas, et ce filtre doit s'exécuter en base` };
    const cible = relation?.target ?? (attribut?.type === 'reference' ? attribut.reference : null);
    courant = cible ? entiteDe(v, courant.module, cible) : null;
  }
  return null;
}

/** Règle appelée depuis le module m : { module, def, ref } ou null (inconnue, non exportée : signalé ailleurs). */
function regleDe(v, m, ref) {
  const [prefixe, nom] = ref.includes(':') ? ref.split(':') : [m.nom, ref];
  const module = prefixe === m.nom ? m : v.examinable(prefixe);
  const def = module ? v.regles(module)?.get(nom)?.def : null;
  if (def) return { module, def, ref: `${module.nom}:${nom}` };
  return null;
}

/**
 * Problème d'une règle appelée par un filtre, ou null. Une règle filter est jugée chez elle : seuls ses attributs
 * calculés comptent ici, et seulement si le filtre doit s'exécuter en base (enBase).
 */
function problemeDeLaRegle(v, m, ref, enBase, vues = new Set()) {
  const regle = regleDe(v, m, ref);
  if (!regle || vues.has(regle.ref)) return null;
  const { module, def } = regle;
  const filtre = def.usage === 'filter';
  if (filtre && !enBase) return null;
  const suite = new Set([...vues, regle.ref]);
  let trouve = null;
  if (def.toImplement) trouve = filtre ? null : { message: 'elle est à implémenter et n\'est pas un filtre' };
  else if (def.expr !== undefined) {
    trouve = problemesDeLExpression(v, module, def.entity, def.expr, Object.keys(def.params ?? {}), enBase, suite).find((p) => !filtre || p.calcule);
  } else if (def.rule) trouve = problemeDeLaRegle(v, module, def.rule, enBase, suite);
  return trouve ? { calcule: trouve.calcule, message: `la règle « ${ref} » ne peut pas servir dans ce filtre : ${trouve.message}` } : null;
}

/** Problèmes d'une expression employée comme filtre : [{ chemin, message, calcule }]. */
function problemesDeLExpression(v, m, nomEntite, expr, params, enBase, vues = new Set()) {
  const depart = nomEntite ? entiteDe(v, m, nomEntite) : null;
  const problemes = operateursNonTraduisibles(expr).map(({ op, chemin }) => ({ chemin, message: `l'opérateur « ${op} », ou la forme sous laquelle il est écrit, ne peut pas servir dans un filtre : la base ne saurait pas l'exécuter (docs/expressions.md)` }));
  parcourirExpression(expr, (type, chemin, details) => {
    let probleme = null;
    if (type === 'variable' && depart && !params.includes(details.nom.split('.')[0])) probleme = problemeDuChemin(v, depart, details.nom);
    if (type === 'regle') probleme = problemeDeLaRegle(v, m, details.ref, enBase, vues);
    if (probleme && (enBase || !probleme.calcule)) problemes.push({ chemin, ...probleme });
  });
  return problemes;
}

/** Problème d'une règle filter qui s'exécute toujours en base (forEach d'un minuteur) : le message, ou null. */
export function problemeEnBase(v, m, ref) {
  return problemeDeLaRegle(v, m, ref, true)?.message ?? null;
}

/**
 * Juge une expression employée comme filtre, et signale chaque forme que la base ne saurait pas exécuter. params : noms
 * lus par var sans être des champs ; enBase : le filtre s'exécute toujours en base.
 */
export function jugerLeFiltre(v, m, { entite, expr, params = [], enBase, fichier, base }) {
  // Un seul signalement par branche : some sur une liste de membres est à la fois un opérateur et un chemin refusés.
  const problemes = problemesDeLExpression(v, m, entite, expr, params, enBase);
  const retenus = problemes.filter((p) => !problemes.some((q) => q !== p && q.chemin.length < p.chemin.length && q.chemin.every((s, i) => s === p.chemin[i])));
  for (const { chemin, message } of retenus) signalerLeFiltre(v, fichier, [...base, ...chemin], message);
}

/** Une même expression ne porte pas deux anomalies au même endroit (opérateur inconnu, mauvaise arité…). */
function signalerLeFiltre(v, fichier, base, message) {
  const chemin = pointeur(...base);
  if (v.anomalies.some((a) => a.gravite === 'erreur' && a.fichier === fichier && a.chemin === chemin)) return;
  v.erreur('filtre-non-traduisible', fichier, chemin, message);
}

/** Filtres d'un module : règles d'usage filter et filtres des rôles. Appelé après les règles, les rôles et les paramètres. */
export function verifierFiltres(v, m) {
  const signaler = (fichier, base, message) => signalerLeFiltre(v, fichier, base, message);
  const jugerExpression = (entite, expr, params, fichier, base, enBase) => jugerLeFiltre(v, m, { entite, expr, params, enBase, fichier, base });

  for (const [nom, { def, fichier }] of v.regles(m) ?? []) {
    if (def.usage !== 'filter') continue;
    const base = ['rules', nom];
    if (def.expr !== undefined) jugerExpression(def.entity, def.expr, Object.keys(def.params ?? {}), fichier, [...base, 'expr'], false);
    if (def.rule) {
      const probleme = problemeDeLaRegle(v, m, def.rule, false);
      if (probleme) signaler(fichier, [...base, 'rule'], probleme.message);
    }
  }

  for (const [nomRole, role] of Object.entries(m.roles?.roles ?? {})) {
    for (const [nomEntite, droits] of Object.entries(role.entities ?? {})) {
      const filtre = droits?.filter;
      if (!filtre) continue;
      const base = ['roles', nomRole, 'entities', nomEntite, 'filter'];
      // Déjà refusé dans son ensemble (parametre-applicatif-dans-les-droits) : une seule anomalie.
      if (v.anomalies.some((a) => a.fichier === m.fichiers.roles && a.chemin === pointeur(...base))) continue;
      if (filtre.expr !== undefined) jugerExpression(nomEntite, filtre.expr, [], m.fichiers.roles, [...base, 'expr'], true);
      else if (filtre.rule && filtre.rule !== 'toImplement') {
        const probleme = problemeDeLaRegle(v, m, filtre.rule, true);
        if (probleme) signaler(m.fichiers.roles, [...base, 'rule'], probleme.message);
      }
    }
  }
}

/**
 * Champ donné à la règle currentUser de la plateforme, où qu'elle soit appelée : il mène à une seule personne.
 * Rend { code, message } ou null ; un champ inconnu est signalé par l'appelant.
 */
export function problemeDuChampUtilisateur(v, m, nomEntite, champ) {
  const utilisateurs = v.app.auth?.user?.entity;
  const depart = nomEntite ? entiteDe(v, m, nomEntite) : null;
  if (!utilisateurs || !depart) return null;
  const relation = depart.entite.relations?.[champ];
  const attribut = depart.entite.attributes?.[champ];
  if (!relation && !attribut) return null;
  const cible = relation?.target ?? (attribut.type === 'reference' ? attribut.reference : null);
  const qualifiee = cible && (cible.includes(':') ? cible : `${depart.module.nom}:${cible}`);
  // Entité des utilisateurs ou cible introuvable, ou cible hors d'atteinte : signalé ailleurs, on ne conclut pas ici.
  if (!entiteDe(v, m, utilisateurs) || (cible && !atteinte(v, depart.module, cible))) return null;
  if (qualifiee !== utilisateurs) {
    return { code: 'champ-sans-personne', message: `« ${champ} » ne mène pas à une personne (${utilisateurs}) : la règle « currentUser » ne retiendrait aucun enregistrement` };
  }
  return relation && !VERS_UN.has(relation.kind) ? { code: 'filtre-non-traduisible', message: messagePlusieurs(champ) } : null;
}

/** La règle appelée est-elle currentUser de la plateforme ? */
export const estUtilisateurCourant = (def) => def === REGLES_PLATEFORME.currentUser;

/** Pourquoi un membre ne désigne pas une seule personne, à lire sur l'enregistrement (excludeApprovers d'un circuit), ou null. */
export function problemeDePersonne(v, m, nomEntite, nom) {
  const relation = m.domain.entities[nomEntite]?.relations?.[nom];
  if (!v.app.auth?.user?.entity) return 'le manifeste ne dit pas quelle entité représente les utilisateurs (auth.user)';
  if (!relation) return `« ${nom} » n'est pas une relation vers une personne`;
  if (!VERS_UN.has(relation.kind)) return `« ${nom} » désigne plusieurs enregistrements`;
  return problemeDuChampUtilisateur(v, m, nomEntite, nom) ? `« ${nom} » ne mène pas à une personne (${v.app.auth.user.entity})` : null;
}
