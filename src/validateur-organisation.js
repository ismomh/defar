// Contrôles du bloc organization de module.json (docs/conception-cloisonnement.md, décision 4 et section 9 ;
// docs/validateur.md, « Organisation ») : le bloc est réservé à un module du catalogue, un projet en a un au
// plus, il ne nomme que des éléments du module, exportés (entité des structures, énumération des niveaux,
// entité des personnes), et sa forme est celle d'un arbre : relation parent facultative de l'entité vers
// elle-même, clé de texte, niveau d'énumération, rattachement des personnes vers l'entité des structures.
//
// Codes : organisation-incoherente ; existants : reference-inconnue, entite-non-exportee, element-non-exporte.
// Une seule anomalie par bloc, la première dans l'ordre reference-inconnue, exports, cohérence.
//
// Rôles réservés à une structure (for, décision 8 ; verifierRolesReserves, appelé après les capacités) :
// cloisonnement-sans-organisation, dependance-non-declaree (existant), organisation-incoherente (aucun
// auth.user), organisation-ecrite-par-role-restreint (décision 5), structure-inconnue (clé absente du jeu
// d'essai). capacite-non-activee (capacité organization) vient du contrôle des capacités. Sur un même lieu,
// seul le premier code de la cascade sort (section 9) : capacite-non-activee, cloisonnement-sans-organisation,
// dependance-non-declaree, puis les autres.
import { pointeur } from './anomalies.js';
import { cleCanonique } from './cles.js';
import { activeeDansLeNoyau } from './capacites.js';

const BASE = 'organization';

/** Nom local d'une cible de relation écrite dans le module m (« Structure » ou « rh-socle:Structure »). */
const cibleLocale = (m, cible) => (cible?.startsWith(`${m.nom}:`) ? cible.slice(m.nom.length + 1) : cible);

/** Relation vers-un de l'entité vers la cible donnée (nom local) ? */
const versUn = (m, relation, cible) => relation?.kind === 'manyToOne' && cibleLocale(m, relation.target) === cible;

/**
 * Vérifie le bloc organization des modules examinés. v : la vérification en cours (validateur.js), appelée
 * après les modules.
 */
export function verifierOrganisation(v) {
  const { app } = v;
  const porteurs = [];
  for (const m of v.modules.values()) {
    if (!v.examinable(m.nom) || m.module.organization === undefined) continue;
    if (m.origine === 'local') {
      v.erreur('organisation-incoherente', m.fichiers.module, pointeur(BASE),
        `le module local « ${m.nom} » déclare une organisation : seul un module du catalogue la déclare (ex. rh-socle), le projet la reçoit en le déclarant dans modules.catalog`);
      continue;
    }
    porteurs.push(m);
  }
  if (porteurs.length) verifierBloc(v, porteurs[0]);

  // Un projet a une organisation au plus : la seconde est signalée sur sa déclaration dans app.json (le
  // module du catalogue ne se modifie pas), sans examiner son bloc, qui n'aura pas d'effet.
  for (const m of porteurs.slice(1)) {
    const i = (app.modules.catalog ?? []).findIndex((c) => c.name === m.nom);
    v.erreur('organisation-incoherente', 'app.json', pointeur('modules', 'catalog', i),
      `le module du catalogue « ${m.nom} » déclare une organisation, comme « ${porteurs[0].nom} » : un projet n'en a qu'une ; retirez l'un des deux modules`);
  }
}

function verifierBloc(v, m) {
  const fichier = m.fichiers.module;
  const org = m.module.organization;
  const domaine = m.domain ?? { entities: {} };
  const exports = m.module.exports ?? {};
  const erreur = (code, chemin, message) => { v.erreur(code, fichier, pointeur(BASE, ...chemin), message); };

  // 1. Références : chaque nom désigne un élément du module.
  const entite = domaine.entities[org.entity];
  if (!entite) return erreur('reference-inconnue', ['entity'], `l'entité des structures « ${org.entity} » n'existe pas dans le domaine du module « ${m.nom} »`);
  const parent = entite.relations?.[org.parent];
  if (!parent) return erreur('reference-inconnue', ['parent'], `« ${org.parent} » n'est pas une relation de « ${org.entity} »`);
  const niveau = org.level === undefined ? null : entite.attributes?.[org.level];
  if (org.level !== undefined && !niveau) return erreur('reference-inconnue', ['level'], `« ${org.level} » n'est pas un attribut de « ${org.entity} »`);
  const personnes = domaine.entities[org.members.entity];
  if (!personnes) return erreur('reference-inconnue', ['members', 'entity'], `l'entité des personnes « ${org.members.entity} » n'existe pas dans le domaine du module « ${m.nom} »`);
  const rattachement = personnes.relations?.[org.members.structure];
  if (!rattachement) return erreur('reference-inconnue', ['members', 'structure'], `« ${org.members.structure} » n'est pas une relation de « ${org.members.entity} »`);

  // 2. Exports : le bloc ne nomme que des éléments exportés.
  if (!Object.hasOwn(exports.entities ?? {}, org.entity)) {
    return erreur('entite-non-exportee', ['entity'], `l'organisation porte sur « ${org.entity} », que le module « ${m.nom} » n'exporte pas (exports.entities)`);
  }
  if (!Object.hasOwn(exports.entities ?? {}, org.members.entity)) {
    return erreur('entite-non-exportee', ['members', 'entity'], `les personnes de l'organisation sont des « ${org.members.entity} », que le module « ${m.nom} » n'exporte pas (exports.entities)`);
  }
  if (niveau?.type === 'enum' && !(exports.enums ?? []).includes(niveau.enum)) {
    return erreur('element-non-exporte', ['level'], `les niveaux de l'organisation sont les codes de « ${niveau.enum} », que le module « ${m.nom} » n'exporte pas (exports.enums)`);
  }

  // 3. Forme d'un arbre.
  const clef = entite.key ? entite.attributes?.[entite.key] : null;
  if (!clef || clef.type !== 'text') {
    return erreur('organisation-incoherente', ['entity'], `« ${org.entity} » doit avoir une clé de texte (key) : c'est elle qui désigne une structure dans les données (rôle réservé à une structure, jeu d'essai)`);
  }
  if (!versUn(m, parent, org.entity)) {
    return erreur('organisation-incoherente', ['parent'], `la relation parent « ${org.parent} » doit être une relation vers-un (manyToOne) de « ${org.entity} » vers « ${org.entity} »`);
  }
  if (parent.required) {
    return erreur('organisation-incoherente', ['parent'], `la relation parent « ${org.parent} » est obligatoire : une structure racine n'aurait pas de parent ; elle doit être facultative`);
  }
  if (niveau && niveau.type !== 'enum') {
    return erreur('organisation-incoherente', ['level'], `le niveau « ${org.level} » doit être un attribut d'énumération (type enum), dont les codes sont les niveaux de l'organisation`);
  }
  if (!versUn(m, rattachement, org.entity)) {
    return erreur('organisation-incoherente', ['members', 'structure'], `le rattachement « ${org.members.structure} » doit être une relation vers-un (manyToOne) de « ${org.members.entity} » vers « ${org.entity} »`);
  }

  // 4. Les personnes de l'organisation sont les utilisateurs du projet (auth.user). Sans auth.user, rien ne
  // relie une session à une personne : la question se posera avec ce qui s'en sert (for, scope, dataScope).
  // Une entité d'auth.user inconnue est déjà signalée (reference-inconnue, module-inconnu) : rien de plus.
  const utilisateurs = v.app.auth?.user?.entity;
  const attendu = `${m.nom}:${org.members.entity}`;
  const [moduleUtilisateurs, entiteUtilisateurs] = String(utilisateurs).split(':');
  const connue = Boolean(v.examinable(moduleUtilisateurs)?.domain?.entities?.[entiteUtilisateurs]);
  if (utilisateurs !== undefined && connue && utilisateurs !== attendu) {
    v.erreur('organisation-incoherente', 'app.json', pointeur('auth', 'user', 'entity'),
      `les utilisateurs du projet sont des « ${utilisateurs} », mais l'organisation déclarée par « ${m.nom} » rattache des « ${attendu} » : auth.user.entity doit être « ${attendu} »`);
  }
}

// ---------------------------------------------------------------- rôles réservés à une structure (for)

const NIVEAU = { none: 0, read: 1, write: 2 };

/** Module du catalogue examiné qui déclare l'organisation du projet (le premier), ou null. */
export function porteurDeLOrganisation(v) {
  for (const m of v.modules.values()) {
    if (v.examinable(m.nom) && m.origine === 'catalogue' && m.module.organization !== undefined) return m;
  }
  return null;
}

/** Le rôle (de roles.json du module porteur) écrit-il l'organisation : structures, ou rattachement des personnes ? */
function ecritLOrganisation(role, org) {
  const droitsSur = (entite) => {
    const d = role.entities?.[entite];
    return d === undefined ? null : typeof d === 'string' ? { access: d } : d;
  };
  const structures = droitsSur(org.entity);
  if (structures?.access === 'write' && (structures.create !== false || structures.update !== false || structures.delete !== false)) return org.entity;
  const personnes = droitsSur(org.members.entity);
  if (personnes?.access === 'write') {
    const niveau = personnes.attributes?.[org.members.structure] ?? personnes.access;
    if ((NIVEAU[niveau] === NIVEAU.write && (personnes.create !== false || personnes.update !== false)) || personnes.delete !== false) return org.members.entity;
  }
  return null;
}

// Vérifications dont l'anomalie « projet sans auth.user » (organisation-incoherente) est déjà sortie : une cause,
// un code, pour tout le projet, que l'usage soit un for (verifierRolesReserves), un dataScope ou un scope
// (verifierCloisonnement).
const SANS_UTILISATEURS_SIGNALE = new WeakSet();

/** Sort, une seule fois par vérification, l'anomalie d'un projet sans auth.user ; ensuite, ne fait rien. */
function signalerSansUtilisateurs(v, fichier, chemin, message) {
  if (SANS_UTILISATEURS_SIGNALE.has(v)) return;
  SANS_UTILISATEURS_SIGNALE.add(v);
  v.erreur('organisation-incoherente', fichier, chemin, message);
}

/**
 * Vérifie les rôles qui portent for (roles.json de chaque module examiné). v : la vérification en cours
 * (validateur.js), appelée après le contrôle des capacités (cascade avec capacite-non-activee).
 */
export function verifierRolesReserves(v) {
  const porteur = porteurDeLOrganisation(v);
  const org = porteur?.module.organization ?? null;
  // Capacité organization non activée : capacite-non-activee, premier code de la cascade, est déjà sorti une fois
  // pour tout le projet (sur le premier usage, son message cite tous les autres) ; aucun rôle for n'est examiné
  // plus avant, sans quoi les suivants recevraient un second code pour la même cause.
  if (!activeeDansLeNoyau(v.app ?? {}, 'organization')) return;
  const dejaSignale = (fichier, chemin) => v.anomalies.some((a) => a.gravite === 'erreur' && a.fichier === fichier && a.chemin === chemin);
  for (const m of v.modules.values()) {
    if (!v.examinable(m.nom) || !m.roles) continue;
    for (const [nomRole, role] of Object.entries(m.roles.roles ?? {})) {
      if (role.for === undefined) continue;
      const fichier = m.fichiers.roles;
      const chemin = pointeur('roles', nomRole, 'for');
      if (dejaSignale(fichier, chemin)) continue; // capacite-non-activee : premier code de la cascade
      const cle = role.for.structure;
      if (!porteur) {
        v.erreur('cloisonnement-sans-organisation', fichier, chemin,
          `le rôle « ${nomRole} » est réservé à la structure « ${cle} », mais aucun module du projet ne déclare d'organisation (bloc organization) : déclarez un module du catalogue qui en porte une (rh-socle 1.5 ou plus)`);
        continue;
      }
      if (m.nom !== porteur.nom && !(m.module.dependsOn ?? []).some((d) => d.module === porteur.nom)) {
        v.erreur('dependance-non-declaree', fichier, chemin,
          `le rôle « ${nomRole} » est réservé à une structure de l'organisation de « ${porteur.nom} » : le module « ${m.nom} » ne déclare pas de dépendance vers « ${porteur.nom} » dans module.json`);
        continue;
      }
      const utilisateurs = v.app.auth?.user?.entity;
      if (utilisateurs === undefined) {
        signalerSansUtilisateurs(v, fichier, chemin,
          `le rôle « ${nomRole} » est réservé à une structure, mais le projet ne relie aucune session à une personne : déclarez auth.user dans app.json, avec l'entité « ${porteur.nom}:${org.members.entity} » de l'organisation`);
        continue;
      }
      const ecrite = m.nom === porteur.nom ? ecritLOrganisation(role, org) : null;
      if (ecrite) {
        v.erreur('organisation-ecrite-par-role-restreint', fichier, chemin,
          `le rôle « ${nomRole} » est réservé à une structure et écrit l'organisation (« ${ecrite} ») : l'organigramme et le rattachement des personnes ne s'écrivent que par un rôle transverse, sans for`);
        continue;
      }
      verifierCleDeStructure(v, porteur, org, role.for, fichier, pointeur('roles', nomRole, 'for'), nomRole);
    }
  }
}

/**
 * structure-inconnue : la clé de for doit désigner une structure du jeu d'essai (données du projet et trial.json).
 * condition-sans-descendants (avertissement) : la structure a des filles dans le jeu d'essai et includeDescendants
 * n'est pas écrit ; par défaut (false), le rôle ne vaut que pour les personnes rattachées à la structure même.
 */
function verifierCleDeStructure(v, porteur, org, condition, fichier, cheminFor, nomRole) {
  if (!v.projet.trial?.document || !v.donnees?.complet) return;
  const cle = condition.structure;
  const entite = porteur.domain.entities[org.entity];
  const ref = `${porteur.nom}:${org.entity}`;
  const canon = (valeur) => cleCanonique(entite?.attributes?.[entite?.key]?.type, valeur) ?? String(valeur);
  const canonique = canon(cle);
  if (!v.donnees.parCle.get(ref)?.has(canonique)) {
    v.erreur('structure-inconnue', fichier, `${cheminFor}/structure`,
      `le rôle « ${nomRole} » est réservé à la structure « ${cle} », qu'aucune ligne de « ${ref} » du jeu d'essai ne porte (clé « ${entite?.key} ») : le rôle ne vaudrait pour personne`);
    return;
  }
  if (condition.includeDescendants !== undefined) return;
  const lignes = v.donnees.lignes.get(ref) ?? [];
  const parNom = new Map(lignes.filter((l) => l._ref !== undefined && l[entite?.key] !== undefined).map((l) => [l._ref, canon(l[entite.key])]));
  const parentDe = (l) => {
    const p = l[org.parent];
    if (p === undefined || p === null) return null;
    if (typeof p === 'object') return typeof p.ref === 'string' ? parNom.get(p.ref) ?? null : null;
    return canon(p);
  };
  const filles = lignes.filter((l) => parentDe(l) === canonique && l[entite?.key] !== undefined).map((l) => String(l[entite.key]));
  if (!filles.length) return;
  v.avertissement('condition-sans-descendants', fichier, cheminFor,
    `le rôle « ${nomRole} » est réservé à la structure « ${cle} », qui a des structures filles dans le jeu d'essai (${filles.slice(0, 3).map((f) => `« ${f} »`).join(', ')}${filles.length > 3 ? '…' : ''}) : `
    + `sans includeDescendants, il ne vaut que pour les personnes rattachées à « ${cle} » même ; écrivez « includeDescendants »: true pour y inclure ses filles, ou false pour le confirmer`);
}

// ---------------------------------------------------------------- cloisonnement des données (dataScope, scope)
//
// verifierCloisonnement (docs/conception-cloisonnement.md, décisions 4, 5, 6, 7 et 9b ; section 9), appelé après
// verifierRolesReserves. Lieux et cascade (seul le premier code applicable sort, section 9) :
// - behaviors.dataScope d'une entité : reference-inconnue (segment inconnu, validateur.js), capacite-non-activee
//   (contrôle des capacités), cloisonnement-sans-organisation, dependance-non-declaree, organisation-incoherente
//   (aucun auth.user), cloisonnement-chemin-invalide ; puis composant-sans-inverse sur chaque composition de
//   l'entité dont l'enfant n'a pas de relation inverse ;
// - scope d'un rôle : capacite-non-activee, cloisonnement-sans-organisation, dependance-non-declaree,
//   organisation-incoherente, niveau-inconnu ({ level } hors de l'énumération des niveaux),
//   organisation-ecrite-par-role-restreint (rôle qui écrit l'organisation avec une portée autre que all) ;
// - rôle sans scope qui touche une entité cloisonnée (décision 7) : portee-non-declaree, sur le rôle ;
// - chemin search d'un écran qui traverse une relation vers une entité cloisonnée (9b) : chemin-traverse-cloisonnement.

const qualifie = (m, nom) => (String(nom).includes(':') ? nom : `${m.nom}:${nom}`);

/**
 * Entités cloisonnées du projet : Map « module:Entité » → { m, nom, chemin, parent } ; chemin : le dataScope
 * écrit (null pour un enfant de composition, cloisonné d'office par décision 6) ; parent : l'entité dont il est
 * l'enfant de composition (enfant seulement).
 */
export function entitesCloisonnees(v) {
  const cloisonnees = new Map();
  const modules = [...v.modules.values()].filter((m) => v.examinable(m.nom) && m.domain);
  for (const m of modules) {
    for (const [nom, e] of Object.entries(m.domain.entities ?? {})) {
      if (typeof e.behaviors?.dataScope === 'string') cloisonnees.set(`${m.nom}:${nom}`, { m, nom, chemin: e.behaviors.dataScope, parent: null });
    }
  }
  for (let change = true; change;) {
    change = false;
    for (const [ref, c] of [...cloisonnees]) {
      const e = c.m.domain.entities[c.nom];
      for (const r of Object.values(e.relations ?? {})) {
        if (r.kind !== 'oneToMany' || !r.composition) continue;
        const cible = qualifie(c.m, r.target);
        const [nomModule, nomEntite] = cible.split(':');
        const mc = v.examinable(nomModule);
        if (cloisonnees.has(cible) || !mc?.domain?.entities?.[nomEntite]) continue;
        cloisonnees.set(cible, { m: mc, nom: nomEntite, chemin: null, parent: ref });
        change = true;
      }
    }
  }
  return cloisonnees;
}

/** Entité désignée par une référence qualifiée (« module:Entité »), ou null. */
function entiteQualifiee(v, ref) {
  const [nomModule, nom] = String(ref).split(':');
  return v.examinable(nomModule)?.domain?.entities?.[nom] ?? null;
}

/** Règles d'un module, toutes fonctionnalités confondues : Map nom → définition. */
function reglesDuModule(m) {
  const regles = new Map();
  for (const f of m.features?.values() ?? []) for (const [nom, r] of Object.entries(f.rules?.document?.rules ?? {})) if (!regles.has(nom)) regles.set(nom, r);
  return regles;
}

/** Rôles (qualifiés) désignés par roleMembers dans une expression ou par une règle d'approbateurs, de proche en proche. */
function rolesDeRoleMembers(m, regles, valeur, vues = new Set()) {
  const roles = [];
  const regle = (nom, params) => {
    if (nom === 'roleMembers') { if (typeof params?.role === 'string') roles.push(qualifie(m, params.role)); return; }
    if (typeof nom !== 'string' || nom.includes(':') || vues.has(nom)) return;
    vues.add(nom);
    const r = regles.get(nom);
    if (!r) return;
    if (r.rule === 'roleMembers') { if (typeof r.with?.role === 'string') roles.push(qualifie(m, r.with.role)); return; }
    if (r.rule === 'expr') parcourir(r.expr);
    else if (r.rule && r.rule !== 'toImplement') regle(r.rule, r.with);
  };
  const parcourir = (x) => {
    if (Array.isArray(x)) { x.forEach(parcourir); return; }
    if (!x || typeof x !== 'object') return;
    for (const [op, args] of Object.entries(x)) {
      if (op === 'rule') {
        const [nom, params] = Array.isArray(args) ? args : [args, {}];
        regle(nom, params);
        if (params && typeof params === 'object') parcourir(Object.values(params));
      } else parcourir(args);
    }
  };
  parcourir(valeur);
  return roles;
}

/** Rôles désignés par un approbateur ({ role }, { rule }) ou un destinataire ({ role } ou expression). */
function rolesDesignes(m, regles, designation) {
  if (!designation || typeof designation !== 'object') return [];
  if (typeof designation.role === 'string' && Object.keys(designation).length === 1) return [qualifie(m, designation.role)];
  if (typeof designation.rule === 'string' && !Array.isArray(designation.rule) && designation.with === undefined && Object.keys(designation).length === 1) {
    return rolesDeRoleMembers(m, regles, { rule: designation.rule });
  }
  if (typeof designation.rule === 'string' && designation.with !== undefined) return rolesDeRoleMembers(m, regles, { rule: [designation.rule, designation.with] });
  return rolesDeRoleMembers(m, regles, designation);
}

/**
 * Rôles désignés dans un circuit ou une réaction qui touche une entité cloisonnée (décision 7) : Map rôle
 * qualifié → première raison (texte).
 */
function designationsCloisonnees(v, cloisonnees) {
  const designes = new Map();
  const noter = (roles, raison) => { for (const r of roles) if (!designes.has(r)) designes.set(r, raison); };
  for (const m of v.modules.values()) {
    if (!v.examinable(m.nom)) continue;
    const regles = reglesDuModule(m);
    for (const f of m.features?.values() ?? []) {
      for (const { document: w } of (f.elements ?? new Map()).values()) {
        if (!w || w.type !== 'workflow' || !cloisonnees.has(qualifie(m, w.entity))) continue;
        const ent = qualifie(m, w.entity);
        for (const [idCircuit, circuit] of Object.entries(w.approvals ?? {})) {
          for (const etape of circuit.steps ?? []) {
            noter(rolesDesignes(m, regles, etape.approver), `approbateur du circuit « ${idCircuit} » sur « ${ent} »`);
            noter(rolesDesignes(m, regles, etape.escalateTo), `escalade du circuit « ${idCircuit} » sur « ${ent} »`);
          }
        }
        for (const t of w.transitions ?? []) {
          for (const action of t.onComplete ?? []) if (action.notify) noter(rolesDesignes(m, regles, action.notify.to), `destinataire de la transition « ${t.id} » sur « ${ent} »`);
        }
      }
      for (const a of f.subscriptions?.document?.subscriptions ?? []) {
        if (!a.reaction?.notify || typeof a.event !== 'string') continue;
        const [prefixe, nomEv] = a.event.includes(':') ? a.event.split(':') : [m.nom, a.event];
        const ev = v.examinable(prefixe)?.events?.events?.[nomEv];
        if (!ev?.entity || !cloisonnees.has(`${prefixe}:${ev.entity}`)) continue;
        noter(rolesDesignes(m, regles, a.reaction.notify.to), `destinataire d'une réaction à « ${a.event} », sur « ${prefixe}:${ev.entity} »`);
      }
    }
  }
  return designes;
}

/** Raison pour laquelle un rôle sans scope touche une entité cloisonnée (lecture, écriture, relation écrite), ou null. */
function raisonDeToucher(v, m, role, cloisonnees) {
  for (const [nomEntite, d] of Object.entries(role.entities ?? {})) {
    const droits = typeof d === 'string' ? { access: d } : d;
    if (droits.access === 'none') continue;
    const ref = `${m.nom}:${nomEntite}`;
    if (cloisonnees.has(ref)) return `il ${droits.access === 'write' ? 'écrit' : 'lit'} « ${ref} », entité cloisonnée`;
    if (droits.access !== 'write' || (droits.create === false && droits.update === false)) continue;
    const entite = m.domain?.entities?.[nomEntite];
    for (const [nomRel, r] of Object.entries(entite?.relations ?? {})) {
      if (r.kind === 'oneToMany' || (droits.attributes?.[nomRel] ?? 'write') !== 'write') continue;
      const cible = qualifie(m, r.target);
      if (cloisonnees.has(cible)) return `il écrit la relation « ${nomEntite}.${nomRel} » vers « ${cible} », entité cloisonnée`;
    }
  }
  return null;
}

/** Composants qui portent search dans un contenu d'écran : [{ corps, chemin }]. */
function composantsAvecRecherche(contenu, chemin, trouves = []) {
  if (Array.isArray(contenu)) { contenu.forEach((n, i) => composantsAvecRecherche(n, [...chemin, i], trouves)); return trouves; }
  if (!contenu || typeof contenu !== 'object') return trouves;
  const [nom] = Object.keys(contenu);
  const corps = contenu[nom];
  if (Array.isArray(corps)) { composantsAvecRecherche(corps, [...chemin, nom], trouves); return trouves; }
  if (!corps || typeof corps !== 'object') return trouves;
  if (Array.isArray(corps.search)) trouves.push({ corps, chemin: [...chemin, nom] });
  if (corps.content !== undefined) composantsAvecRecherche(corps.content, [...chemin, nom, 'content'], trouves);
  for (const [slot, c] of Object.entries(corps.slots ?? {})) composantsAvecRecherche(c, [...chemin, nom, 'slots', slot], trouves);
  return trouves;
}

/** Entité cloisonnée traversée par un chemin (relation suivie d'un autre segment) depuis une entité qualifiée, ou null. */
function traverseCloisonnement(v, refDepart, chemin, cloisonnees) {
  let ref = refDepart;
  const segments = String(chemin).split('.');
  for (let i = 0; i < segments.length - 1; i++) {
    const r = entiteQualifiee(v, ref)?.relations?.[segments[i]];
    if (!r) return null;
    ref = qualifie({ nom: ref.split(':')[0] }, r.target);
    if (cloisonnees.has(ref)) return ref;
  }
  return null;
}

/** Vérifie dataScope, scope et les rôles qui touchent une entité cloisonnée. v : la vérification en cours. */
export function verifierCloisonnement(v) {
  const cloisonnees = entitesCloisonnees(v);
  const avecPortee = [...v.modules.values()].some((m) => v.examinable(m.nom) && Object.values(m.roles?.roles ?? {}).some((r) => r.scope !== undefined));
  if (!cloisonnees.size && !avecPortee) return;
  // Capacité organization non activée : capacite-non-activee est déjà sortie, une fois (cascade).
  if (!activeeDansLeNoyau(v.app ?? {}, 'organization')) return;
  const porteur = porteurDeLOrganisation(v);
  const org = porteur?.module.organization ?? null;
  const dejaSignale = (fichier, chemin) => v.anomalies.some((a) => a.gravite === 'erreur' && a.fichier === fichier && a.chemin === chemin);
  const refOrg = porteur ? `${porteur.nom}:${org.entity}` : null;

  /** Codes communs de la cascade ; rend vrai si une anomalie est sortie. */
  const prealables = (m, fichier, chemin, quoi) => {
    if (dejaSignale(fichier, chemin)) return true;
    if (!porteur) {
      v.erreur('cloisonnement-sans-organisation', fichier, chemin,
        `${quoi}, mais aucun module du projet ne déclare d'organisation (bloc organization) : déclarez un module du catalogue qui en porte une (rh-socle 1.5 ou plus)`);
      return true;
    }
    if (m.nom !== porteur.nom && !(m.module.dependsOn ?? []).some((d) => d.module === porteur.nom)) {
      v.erreur('dependance-non-declaree', fichier, chemin,
        `${quoi} : le cloisonnement s'appuie sur l'organisation de « ${porteur.nom} », mais le module « ${m.nom} » ne déclare pas de dépendance vers « ${porteur.nom} » dans module.json`);
      return true;
    }
    if (v.app.auth?.user?.entity === undefined) {
      signalerSansUtilisateurs(v, fichier, chemin,
        `${quoi}, mais le projet ne relie aucune session à une personne : déclarez auth.user dans app.json, avec l'entité « ${porteur.nom}:${org.members.entity} » de l'organisation`);
      return true;
    }
    return false;
  };

  // 1. Entités cloisonnées : chemin de relations vers-un jusqu'à l'entité des structures.
  for (const [ref, c] of cloisonnees) {
    if (c.chemin === null) continue;
    const fichier = c.m.fichiers.domain;
    const chemin = pointeur('entities', c.nom, 'behaviors', 'dataScope');
    if (prealables(c.m, fichier, chemin, `l'entité « ${c.nom} » est cloisonnée par « ${c.chemin} »`)) continue;
    let courant = ref;
    let invalide = null;
    for (const segment of c.chemin.split('.')) {
      const e = entiteQualifiee(v, courant);
      const r = e?.relations?.[segment];
      if (!r) { invalide = `« ${segment} » est un attribut de « ${courant} », pas une relation`; break; }
      if (r.kind !== 'manyToOne') { invalide = `« ${segment} » est une relation ${r.kind} de « ${courant} » : seules des relations vers-un (manyToOne) mènent à une structure`; break; }
      courant = qualifie({ nom: courant.split(':')[0] }, r.target);
    }
    if (!invalide && courant !== refOrg) invalide = `le chemin aboutit à « ${courant} », et non à l'entité des structures « ${refOrg} » de l'organisation`;
    if (invalide) {
      v.erreur('cloisonnement-chemin-invalide', fichier, chemin, `le cloisonnement de « ${c.nom} » par « ${c.chemin} » est invalide : ${invalide}`);
      continue;
    }
  }
  // Enfants de composition : cloisonnés d'office par leur relation inverse (décision 6).
  for (const [ref, c] of cloisonnees) {
    const e = c.m.domain.entities[c.nom];
    for (const [nomRel, r] of Object.entries(e.relations ?? {})) {
      if (r.kind !== 'oneToMany' || !r.composition || r.inverse) continue;
      const fichier = c.m.fichiers.domain;
      const chemin = pointeur('entities', c.nom, 'relations', nomRel);
      if (dejaSignale(fichier, chemin)) continue;
      v.erreur('composant-sans-inverse', fichier, chemin,
        `« ${ref} » est cloisonnée : ses « ${r.target} » de la composition « ${nomRel} » le sont d'office par leur relation vers le parent, qui doit être déclarée (inverse)`);
    }
  }

  // 2. Portée des rôles.
  const niveaux = (() => {
    if (!porteur || !org.level) return null;
    const attr = porteur.domain.entities[org.entity]?.attributes?.[org.level];
    const enumeration = attr?.type === 'enum' ? porteur.domain.enums?.[attr.enum] : null;
    return enumeration ? { nom: attr.enum, codes: new Set((enumeration.values ?? []).map((x) => (typeof x === 'string' ? x : x.code))) } : null;
  })();
  const designes = designationsCloisonnees(v, cloisonnees);
  const porteesSansEffet = [];
  for (const m of v.modules.values()) {
    if (!v.examinable(m.nom) || !m.roles) continue;
    const fichier = m.fichiers.roles;
    for (const [nomRole, role] of Object.entries(m.roles.roles ?? {})) {
      if (role.scope === undefined) {
        if (!porteur) continue; // l'entité cloisonnée en porte déjà l'anomalie
        const raison = raisonDeToucher(v, m, role, cloisonnees) ?? (designes.has(`${m.nom}:${nomRole}`) ? `il est désigné (${designes.get(`${m.nom}:${nomRole}`)})` : null);
        if (raison && !dejaSignale(fichier, pointeur('roles', nomRole))) {
          v.erreur('portee-non-declaree', fichier, pointeur('roles', nomRole),
            `le rôle « ${nomRole} » touche une entité cloisonnée (${raison}) sans déclarer sa portée : écrivez scope (structure, descendants, { level } ou all pour un rôle transverse)`);
        }
        continue;
      }
      const chemin = pointeur('roles', nomRole, 'scope');
      if (prealables(m, fichier, chemin, `le rôle « ${nomRole} » porte une portée`)) continue;
      if (typeof role.scope === 'object') {
        const code = role.scope.level;
        if (!niveaux || !niveaux.codes.has(code)) {
          v.erreur('niveau-inconnu', fichier, `${chemin}/level`, niveaux
            ? `le niveau « ${code} » n'est pas un code de « ${porteur.nom}:${niveaux.nom} » (${[...niveaux.codes].join(', ')})`
            : `le rôle « ${nomRole} » a pour portée le niveau « ${code} », mais l'organisation de « ${porteur.nom} » ne déclare pas de niveaux (level)`);
          continue;
        }
      }
      if (m.nom === porteur.nom && role.scope !== 'all') {
        const ecrite = ecritLOrganisation(role, org);
        if (ecrite) {
          v.erreur('organisation-ecrite-par-role-restreint', fichier, chemin,
            `le rôle « ${nomRole} » a une portée restreinte et écrit l'organisation (« ${ecrite} ») : l'organigramme et le rattachement ne s'écrivent que par un rôle transverse (portée all, sans for)`);
          continue;
        }
      }
      // Portée sans effet (section 9 ; conception-capacites.md, décision 4) : le rôle ne lit, n'écrit ni n'est
      // désigné sur aucune entité cloisonnée. Ce n'est pas une anomalie, mais une entrée du relevé.
      if (!raisonDeToucher(v, m, role, cloisonnees) && !designes.has(`${m.nom}:${nomRole}`)) {
        porteesSansEffet.push({ role: `${m.nom}:${nomRole}`, scope: role.scope, fichier, chemin });
      }
    }
  }
  if (porteesSansEffet.length && v.releve) v.releve.porteesSansEffet = porteesSansEffet;

  // 3. Chemins search des écrans qui traversent une relation vers une entité cloisonnée (9b).
  if (!cloisonnees.size) return;
  for (const m of v.modules.values()) {
    if (!v.examinable(m.nom)) continue;
    for (const f of m.features?.values() ?? []) {
      for (const { document: ecran, fichier } of (f.screens ?? new Map()).values()) {
        if (!ecran?.content) continue;
        for (const { corps, chemin } of composantsAvecRecherche(ecran.content, ['content'])) {
          let depart = corps.entity ? `${m.nom}:${corps.entity}` : ecran.entity ? `${m.nom}:${ecran.entity}` : null;
          if (corps.relation && !corps.entity && depart) {
            const r = entiteQualifiee(v, depart)?.relations?.[corps.relation];
            depart = r ? qualifie(m, r.target) : null;
          }
          if (!depart) continue;
          corps.search.forEach((c, i) => {
            const ptr = pointeur(...chemin, 'search', i);
            const traversee = traverseCloisonnement(v, depart, c, cloisonnees);
            if (!traversee || dejaSignale(fichier, ptr)) return;
            v.erreur('chemin-traverse-cloisonnement', fichier, ptr,
              `la recherche « ${c} » traverse une relation vers « ${traversee} », entité cloisonnée : elle chercherait dans des enregistrements hors de la portée de l'utilisateur ; cherchez sur un attribut de « ${depart} »`);
          });
        }
      }
    }
  }
}
