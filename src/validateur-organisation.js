// Contrôles du bloc organization de module.json (docs/conception-cloisonnement.md, décision 4 et section 9 ;
// docs/validateur.md, « Organisation ») : le bloc est réservé à un module du catalogue, un projet en a un au
// plus, il ne nomme que des éléments du module, exportés (entité des structures, énumération des niveaux,
// entité des personnes), et sa forme est celle d'un arbre : relation parent facultative de l'entité vers
// elle-même, clé de texte, niveau d'énumération, rattachement des personnes vers l'entité des structures.
//
// Codes : organisation-incoherente ; existants : reference-inconnue, entite-non-exportee, element-non-exporte.
// Une seule anomalie par bloc, la première dans l'ordre reference-inconnue, exports, cohérence.
import { pointeur } from './anomalies.js';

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
