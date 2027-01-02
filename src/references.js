// Références entre éléments, décrites de façon déclarative, et renommage d'un élément dans tout
// l'espace de travail (voir docs/edition.md).
//
// Une référence est décrite par un motif (pointeur JSON avec jokers) et un genre :
//   motif : segments séparés par « / » ; « * » = un segment quelconque, « ** » = zéro ou plusieurs
//           segments, « {x} » = un segment quelconque, mémorisé sous le nom x ;
//   genre : ce que contient la valeur trouvée (ou la clé, pour les genres « cle-… ») ;
//   entite : pour les membres, chemins et expressions, l'entité de référence :
//           « {x} » (segment mémorisé), « @/pointeur/{x}/… » (valeur ailleurs dans le document),
//           « ^cle » (valeur d'une clé sœur du nœud trouvé) ou « ~composant » (écrans : entité du
//           composant qui porte l'attribut — son entity, la cible de sa relation, sinon celle de l'écran) ;
//   module : pour les chemins d'éléments, le module visé (« ^module ») ; par défaut celui du fichier.
//
// Genres : entite, cle-entite, membre, cle-membre, chemin (attribut ou chemin à travers des
// relations, ex. salle.nom), expression (JSON Logic : variables et appels de règles),
// expression-regles (appels de règles seulement), role, cle-role, role-qualifie (module:rôle),
// regle, cle-regle, element (ex. entities.Salle.attributes), cle-element, tri (chemins précédés ou
// non de « - », et colonnes d'agrégat), colonne (colonne d'agrégat : « sum:joursOuvres », « month:dateDebut »,
// chemin récrit après la fonction), modele (texte à {{chemins}}), scenario (valeurs et attentes des étapes d'un scénario,
// rattachées à l'entité de l'instance que l'étape désigne), appel-regle (objet { rule, …paramètres })
// et parametres-regle (objet des paramètres d'un appel, la règle appelée étant donnée par « regle ») :
// les paramètres déclarés « field » par la règle appelée nomment un membre de l'entité ; valeurs
// (valeurs d'une instance : clés des membres, et lignes des compositions rattachées à leur entité) ;
// cle-element-qualifie (clé « module:chemin d'élément », comme dans provenance.json) et
// element-qualifie (valeur « module:chemin d'élément », comme dans requirements.json) ; parametre (paramètre
// applicatif, « nom » ou « module:nom », docs/conception-parametres.md) et cle-parametre (sa clé : définition dans
// settings.json, droit write dans roles.json, valeur posée par un scénario). Dans les expressions, un paramètre lu
// ({ "setting": … }) et un rôle écrit en clair dans hasRole suivent aussi le renommage. Trois genres ne servent
// qu'à l'index « où est utilisé » (src/utilisations.js), le renommage les traverse sans rien écrire : transition
// (identifiant d'une transition du cycle de vie de la fonctionnalité de l'écran), ecran (identifiant d'un écran du
// module) et fonctionnalite (nom d'une fonctionnalité du module), plus etape (« circuit.nom » d'une étape nommée,
// docs/conception-documents.md, décision 3). Documents (docs/conception-documents.md, section 9) : document (nom
// d'un document du module, ou « module:nom ») et cle-document (sa clé dans documents.json, ou « module:nom » dans signoffs.json) ; membre-qualifie
// (« Entité.membre » du module du fichier : registre des spécimens d'un document). Reprises de données
// (docs/conception-reprise.md, section 13) : reprise (nom d'une reprise du module) et cle-reprise (sa clé dans imports.json).
// Actions en phrases : action (nom d'une action du module) et cle-action (sa clé dans actions.json).
//
// Les chemins à travers les relations suivent aussi les attributs de type reference (categorie.code).
import * as disque from 'node:fs';
import { join } from 'node:path';
import { lire, renommerCle } from './pointeurs.js';
import { parcourirExpression } from './operateurs.js';
import { REGLES_PLATEFORME } from './regles.js';

const ref = (motif, genre, options = {}) => ({ motif, genre, ...options });

/** Références des fichiers du noyau, par sorte de fichier. */
export const REFERENCES_NOYAU = {
  app: [
    ref('/roles/*/includes/*', 'role-qualifie'),
    ref('/auth/user/entity', 'entite'),
    ref('/auth/user/login', 'membre', { entite: '@/auth/user/entity' }),
    ref('/auth/user/email', 'membre', { entite: '@/auth/user/entity' }),
  ],
  module: [
    ref('/exports/entities/*', 'cle-entite'),
    ref('/exports/roles/*', 'role'),
    ref('/exports/rules/*', 'regle'),
    ref('/exports/settings/*', 'parametre'),
    ref('/extensionPoints/*', 'cle-element'),
    ref('/dependsOn/{d}/uses/*', 'element', { module: '@/dependsOn/{d}/module' }),
    // Bloc organization (module du catalogue seulement : un module local ne peut pas le porter, mais la règle
    // vaut pour toute référence entre fichiers ; docs/conception-cloisonnement.md, décision 4).
    ref('/organization/entity', 'entite'),
    ref('/organization/parent', 'membre', { entite: '@/organization/entity' }),
    ref('/organization/level', 'membre', { entite: '@/organization/entity' }),
    ref('/organization/members/entity', 'entite'),
    ref('/organization/members/structure', 'membre', { entite: '@/organization/members/entity' }),
  ],
  domain: [
    ref('/entities/*', 'cle-entite'),
    ref('/entities/*/relations/*/target', 'entite'),
    ref('/entities/*/attributes/*/reference', 'entite'),
    ref('/entities/{e}/attributes/*', 'cle-membre', { entite: '{e}' }),
    ref('/entities/{e}/relations/*', 'cle-membre', { entite: '{e}' }),
    ref('/entities/{e}/display', 'membre', { entite: '{e}' }),
    ref('/entities/{e}/constraints/*/field', 'membre', { entite: '{e}' }),
    ref('/entities/{e}/constraints/*/than', 'membre', { entite: '{e}' }),
    // Cloisonnement : relation vers l'organisation ou chemin de relations vers-un (docs/conception-cloisonnement.md, section 9).
    ref('/entities/{e}/behaviors/dataScope', 'chemin', { entite: '{e}' }),
    ref('/entities/*/relations/*/inverse', 'membre', { entite: '^target' }),
    ref('/entities/{e}/constraints/*/expr', 'expression', { entite: '{e}' }),
    ref('/entities/{e}/constraints/*/when', 'expression', { entite: '{e}' }),
    ref('/entities/{e}/attributes/*/computed/expr', 'expression', { entite: '{e}' }),
    ref('/entities/{e}/key', 'membre', { entite: '{e}' }),
    ref('/entities/{e}/constraints/*/fields/*', 'membre', { entite: '{e}' }),
    ref('/entities/*/attributes/*/default/expr', 'expression-regles'),
    ref('/entities/*/relations/*/default/expr', 'expression-regles'),
    // Titulaire d'un spécimen de signature (docs/conception-documents.md, décision 8).
    ref('/entities/{e}/attributes/*/renderOnly/holder', 'membre', { entite: '{e}' }),
  ],
  roles: [
    ref('/roles/*', 'cle-role'),
    ref('/roles/*/entities/*', 'cle-entite'),
    ref('/roles/*/entities/{e}/attributes/*', 'cle-membre', { entite: '{e}' }),
    ref('/roles/*/entities/{e}/filter/expr', 'expression', { entite: '{e}' }),
    ref('/roles/*/entities/{e}/filter', 'appel-regle', { entite: '{e}' }),
    ref('/roles/*/entities/*/filter/rule', 'regle'),
    ref('/roles/*/settings/*', 'cle-parametre'),
    // Documents que le rôle obtient à la demande (docs/conception-documents.md, décision 7).
    ref('/roles/*/documents/*', 'document'),
    // Reprises que le rôle peut contrôler et appliquer (docs/conception-reprise.md, décision 8).
    ref('/roles/*/imports/*', 'reprise'),
    // Fonctionnalités accordées au rôle (index « où est utilisé », docs/conception-studio-echelle.md, section 8) :
    // lues par l'index, ignorées par le renommage (une fonctionnalité ne se renomme pas encore).
    ref('/roles/*/features/*', 'fonctionnalite'),
  ],
  settings: [
    ref('/settings/*', 'cle-parametre'),
  ],
  // Documents d'un enregistrement (docs/conception-documents.md, section 9). Le gabarit (template) est une
  // ressource, qui ne se renomme pas ; les noms des champs du gabarit ne sont pas des noms du modèle.
  // Reprises de données (docs/conception-reprise.md, section 13). Les en-têtes des colonnes sont des données de
  // l'ancien outil, jamais renommées ; l'entité visée peut être celle d'une dépendance (« rh-socle:Agent »).
  imports: [
    ref('/imports/*', 'cle-reprise'),
    ref('/imports/*/entity', 'entite'),
    ref('/imports/{r}/match/*', 'membre', { entite: '@/imports/{r}/entity' }),
    ref('/imports/{r}/columns/*/member', 'membre', { entite: '@/imports/{r}/entity' }),
    ref('/imports/{r}/constants/*', 'cle-membre', { entite: '@/imports/{r}/entity' }),
    ref('/imports/{r}/states/*', 'cle-membre', { entite: '@/imports/{r}/entity' }),
    ref('/imports/{r}/openCircuits/author', 'membre', { entite: '@/imports/{r}/entity' }),
    ref('/imports/{r}/exempt/notInPast/*', 'membre', { entite: '@/imports/{r}/entity' }),
    ref('/imports/*/exempt/rules/*', 'regle'),
  ],
  documents: [
    ref('/documents/*', 'cle-document'),
    ref('/documents/*/entity', 'entite'),
    ref('/documents/{d}/fields/*/value', 'chemin', { entite: '@/documents/{d}/entity' }),
    // Lignes répétées (docs/conception-rapports.md, décision R7) : la composition, puis des chemins depuis la ligne. Le
    // préfixe et les colonnes sont des noms de champs du gabarit, jamais renommés.
    ref('/documents/{d}/rows/*/relation', 'membre', { entite: '@/documents/{d}/entity' }),
    ref('/documents/{d}/rows/{r}/fields/*/value', 'chemin', { entite: '~ligne' }),
    ref('/documents/*/specimens', 'membre-qualifie'),
    ref('/documents/{d}/fields/*/step', 'etape', { entite: '@/documents/{d}/entity' }),
    ref('/documents/{d}/fields/*/transition', 'transition', { entite: '@/documents/{d}/entity' }),
  ],
  events: [
    ref('/events/*/entity', 'entite'),
    ref('/events/{v}/payload/*/from', 'chemin', { entite: '@/events/{v}/entity' }),
    ref('/events/{v}/lifecycle/fields/*', 'membre', { entite: '@/events/{v}/entity' }),
  ],
  feature: [
    // Entrée de menu de la fonctionnalité, qui ouvre un écran : lue par l'index « où est utilisé », ignorée par le
    // renommage (les écrans ne se renomment pas encore).
    ref('/menu/*/screen', 'ecran'),
    ref('/api/*/entity', 'entite'),
    ref('/api/{i}/fields/*', 'membre', { entite: '@/api/{i}/entity' }),
    ref('/api/*/filter', 'regle'),
    ref('/api/{i}/sort', 'tri', { entite: '@/api/{i}/entity' }),
  ],
  // Actions en phrases (docs/conception-actions-metier.md). « ~etape » : l'objet de l'étape, celui que lit « var » et dont
  // les champs sont écrits ; une fiche visée par « on » a l'objet de la fiche de départ ou de la recherche qui l'a trouvée.
  actions: [
    ref('/actions/*', 'cle-action'),
    ref('/actions/*/entity', 'entite'),
    ref('/actions/*/steps/*/check/exists', 'entite'),
    ref('/actions/*/steps/*/*/entity', 'entite'),
    ref('/actions/*/steps/*/*/where', 'expression', { entite: '~etape' }),
    ref('/actions/*/steps/*/check/if', 'expression', { entite: '~etape' }),
    ref('/actions/*/steps/*/*/set/*', 'cle-membre', { entite: '~etape' }),
    ref('/actions/*/steps/*/*/set/*', 'expression', { entite: '~etape' }),
    ref('/actions/*/steps/*/find/upward/field', 'membre', { entite: '~etape' }),
    ref('/actions/{a}/steps/*/find/upward/from', 'chemin', { entite: '@/actions/{a}/entity' }),
    ref('/actions/*/steps/*/advance/transition', 'transition', { entite: '~etape' }),
  ],
  screen: [
    ref('/entity', 'entite'),
    ref('/header/reference', 'chemin', { entite: '@/entity' }),
    ref('/header/subtitle', 'chemin', { entite: '@/entity' }),
    ref('/header/values', 'chemin', { entite: '@/entity' }),
    ref('/header/marks', 'chemin', { entite: '@/entity' }),
    ref('/content/**/bind', 'chemin', { entite: '~composant' }),
    ref('/content/**/roles/*', 'role'),
    ref('/content/**/entity', 'entite'),
    ref('/content/**/relation', 'membre', { entite: '@/entity' }),
    ref('/content/**/filter', 'regle'),
    ref('/content/**/when', 'regle'),
    ref('/content/**/sort', 'tri', { entite: '~composant' }),
    ref('/content/**/search', 'chemin', { entite: '~composant' }),
    ref('/content/**/filters', 'chemin', { entite: '~composant' }),
    ref('/content/**/group', 'colonne', { entite: '~composant' }),
    ref('/content/**/measure', 'colonne', { entite: '~composant' }),
    ref('/content/**/from', 'chemin', { entite: '~composant' }),
    ref('/content/**/to', 'chemin', { entite: '~composant' }),
    ref('/content/**/lane', 'chemin', { entite: '~composant' }),
    ref('/content/**/color', 'chemin', { entite: '~composant' }),
    // Bouton qui déclenche une transition du cycle de vie de la fonctionnalité de l'écran, et bouton, lien ou ligne
    // de tableau qui ouvre un écran du module (index « où est utilisé », docs/conception-studio-echelle.md,
    // section 8) : lus par l'index, ignorés par le renommage (transitions et écrans ne se renomment pas encore).
    ref('/content/**/transition', 'transition'),
    ref('/content/**/screen', 'ecran'),
  ],
  rules: [
    ref('/rules/*', 'cle-regle'),
    ref('/rules/*/entity', 'entite'),
    ref('/rules/*/rule', 'regle'),
    ref('/rules/{r}/expr', 'expression', { entite: '@/rules/{r}/entity' }),
    ref('/rules/{r}/with/*', 'expression', { entite: '@/rules/{r}/entity' }),
    ref('/rules/*/with/role', 'role'),
    ref('/rules/{r}/with', 'parametres-regle', { entite: '@/rules/{r}/entity', regle: '@/rules/{r}/rule' }),
  ],
  subscriptions: [
    ref('/subscriptions/*/reaction/create/entity', 'entite'),
    ref('/subscriptions/{i}/reaction/create/set/*', 'cle-membre', { entite: '@/subscriptions/{i}/reaction/create/entity' }),
    ref('/subscriptions/*/reaction/run', 'action'),
    ref('/subscriptions/*/reaction/notify/to/role', 'role'),
    ref('/subscriptions/*/when', 'expression-regles'),
    ref('/subscriptions/*/reaction/notify/to', 'expression-regles'),
    ref('/subscriptions/*/reaction/create/set/*', 'expression-regles'),
    ref('/subscriptions/*/reaction/callService/with/*', 'expression-regles'),
  ],
  notifications: [
    ref('/notifications/*/entity', 'entite'),
    ref('/notifications/{n}/subject', 'modele', { entite: '@/notifications/{n}/entity' }),
    ref('/notifications/{n}/body', 'modele', { entite: '@/notifications/{n}/entity' }),
  ],
  data: [
    ref('/entity', 'entite'),
    ref('/rows/*', 'valeurs', { entite: '@/entity' }),
  ],
  scenarios: [
    ref('/scenarios/*/given/*/entity', 'entite'),
    ref('/scenarios/{s}/given/{g}/rows/*', 'valeurs', { entite: '@/scenarios/{s}/given/{g}/entity' }),
    ref('/scenarios/*/steps/*/create', 'entite'),
    ref('/scenarios/*/steps/*/list', 'entite'),
    ref('/scenarios/*/steps/*/update/entity', 'entite'),
    ref('/scenarios/*/steps/*/delete/entity', 'entite'),
    ref('/scenarios/*/steps/*/read/entity', 'entite'),
    ref('/scenarios/*/steps/*/on/entity', 'entite'),
    ref('/scenarios/*/steps/*/expect/contains/*/entity', 'entite'),
    ref('/scenarios/*/steps/*/expect/excludes/*/entity', 'entite'),
    ref('/scenarios/*/steps/*/filter', 'regle'),
    ref('/scenarios/*/steps/*/aggregate/entity', 'entite'),
    ref('/scenarios/*/steps/*/aggregate/filter', 'regle'),
    ref('/scenarios/*/steps/*/export/filter', 'regle'),
    ref('/scenarios/*/steps/*/expect/errors/*/rule', 'regle'),
    ref('/scenarios/{s}/steps/{e}/aggregate/group', 'colonne', { entite: '@/scenarios/{s}/steps/{e}/aggregate/entity' }),
    ref('/scenarios/{s}/steps/{e}/aggregate/measure', 'colonne', { entite: '@/scenarios/{s}/steps/{e}/aggregate/entity' }),
    ref('/scenarios/{s}/steps/{e}/aggregate/sort', 'tri', { entite: '@/scenarios/{s}/steps/{e}/aggregate/entity' }),
    ref('/scenarios/*/covers/*', 'element'),
    ref('/scenarios/*/settings/*', 'cle-parametre'),
    ref('/scenarios/*/steps/*/setting', 'parametre'),
    ref('/scenarios/*/steps/*/expect/document/name', 'document'),
    ref('/scenarios/*/steps/*/import', 'reprise'),
    ref('/scenarios/*/steps/*/expect/history/*/roles/*', 'role-qualifie'),
    ref('/scenarios/*/steps/*/expect/history/last/*/roles/*', 'role-qualifie'),
    ref('/scenarios/*/steps/*/expect/changes/*/roles/*', 'role-qualifie'),
    ref('/scenarios/*/steps/*/expect/changes/last/*/roles/*', 'role-qualifie'),
    ref('/scenarios/*/steps/*/expect/changes/*/entity', 'entite'),
    ref('/scenarios/*/steps/*/expect/changes/last/*/entity', 'entite'),
    ref('/scenarios/*', 'scenario'),
  ],
  trial: [
    ref('/data/*/entity', 'entite'),
    ref('/data/{j}/rows/*', 'valeurs', { entite: '@/data/{j}/entity' }),
  ],
  // Approbations des documents (docs/conception-documents.md, décision 9) : la clé est « module:nom ».
  signoffs: [
    ref('/documents/*', 'cle-document'),
  ],
  requirements: [
    ref('/requirements/*/realizedBy/*', 'element-qualifie'),
    ref('/assumptions/*/realizedBy/*', 'element-qualifie'),
  ],
  provenance: [
    ref('/*', 'cle-element-qualifie'),
  ],
};

/** Sorte d'un fichier d'après son chemin dans le projet, et module auquel il appartient. */
export function sorteDeFichier(chemin) {
  if (chemin === 'app.json') return { sorte: 'app', module: null };
  if (chemin === 'trial.json') return { sorte: 'trial', module: null };
  if (chemin === 'requirements.json') return { sorte: 'requirements', module: null };
  if (chemin === 'signoffs.json') return { sorte: 'signoffs', module: null };
  if (chemin === 'icons.json') return { sorte: 'icons', module: null };
  if (chemin === 'renames.json') return { sorte: 'renames', module: null };
  if (chemin === 'lifecycle-templates.json') return { sorte: 'modelesDeCycle', module: null };
  const m = /^modules\/([^/]+)\/(.+)$/.exec(chemin);
  if (!m) return { sorte: null, module: null };
  const [, module, reste] = m;
  const directs = { 'module.json': 'module', 'domain.json': 'domain', 'roles.json': 'roles', 'events.json': 'events', 'notifications.json': 'notifications', 'settings.json': 'settings', 'documents.json': 'documents', 'imports.json': 'imports' };
  if (directs[reste]) return { sorte: directs[reste], module };
  if (/^data\/[^/]+\.json$/.test(reste)) return { sorte: 'data', module };
  if (/^implementations\/[^/]+\/provenance\.json$/.test(reste)) return { sorte: 'provenance', module };
  const f = /^features\/[^/]+\/(.+)$/.exec(reste);
  if (!f) return { sorte: null, module };
  if (f[1] === 'feature.json') return { sorte: 'feature', module };
  if (f[1] === 'rules.json') return { sorte: 'rules', module };
  if (f[1] === 'actions.json') return { sorte: 'actions', module };
  if (f[1] === 'subscriptions.json') return { sorte: 'subscriptions', module };
  if (f[1] === 'scenarios.json') return { sorte: 'scenarios', module };
  if (/^screens\/[^/]+\.json$/.test(f[1])) return { sorte: 'screen', module };
  if (/^[^/]+\.json$/.test(f[1])) return { sorte: 'element', module };
  return { sorte: null, module };
}

/** Parcourt les nœuds d'un document qui correspondent à un motif. */
export function correspondances(document, motif) {
  const morceaux = motif.split('/').slice(1);
  const resultats = [];
  const visiter = (noeud, i, chemin, captures) => {
    if (i === morceaux.length) {
      resultats.push({ chemin, valeur: noeud, captures });
      return;
    }
    const m = morceaux[i];
    if (m === '**') {
      visiter(noeud, i + 1, chemin, captures);
      if (noeud !== null && typeof noeud === 'object') {
        for (const [k, v] of Object.entries(noeud)) visiter(v, i, [...chemin, k], captures);
      }
      return;
    }
    if (noeud === null || typeof noeud !== 'object') return;
    if (m === '*' || /^\{\w+\}$/.test(m)) {
      for (const [k, v] of Object.entries(noeud)) {
        visiter(v, i + 1, [...chemin, k], m === '*' ? captures : { ...captures, [m.slice(1, -1)]: k });
      }
    } else if (Object.hasOwn(noeud, m)) {
      visiter(noeud[m], i + 1, [...chemin, m], captures);
    }
  };
  visiter(document, 0, [], {});
  // « ** » peut atteindre le même nœud par plusieurs chemins : on dédoublonne.
  const vus = new Set();
  return resultats.filter((r) => {
    const cle = r.chemin.join('\u0000');
    if (vus.has(cle)) return false;
    vus.add(cle);
    return true;
  });
}

/** Résout une indication de contexte (« {x} », « @/… », « ^cle ») pour une correspondance. */
export function contexte(spec, document, correspondance) {
  if (!spec) return undefined;
  if (/^\{\w+\}$/.test(spec)) return correspondance.captures[spec.slice(1, -1)];
  if (spec.startsWith('@')) {
    const pointeur = spec.slice(1).replace(/\{(\w+)\}/g, (_, x) => correspondance.captures[x]);
    return lire(document, pointeur.split('/').slice(1));
  }
  if (spec.startsWith('^')) return lire(document, [...correspondance.chemin.slice(0, -1), spec.slice(1)]);
  return undefined;
}

/**
 * Références des types d'éléments : déclarées par le module fournisseur dans
 * elementTypes.<type>.references (même format que REFERENCES_NOYAU).
 */
export function referencesDuType(espace, moduleDuFichier, type) {
  // Même règle que le validateur et la résolution (fournisseur résolu parmi les dépendances déclarées) :
  // un type fourni par plusieurs dépendances est ambigu, ses références ne sont pas suivies.
  const descripteur = espace.fichiers.get(`modules/${moduleDuFichier}/module.json`);
  const definitions = [];
  for (const dep of descripteur?.dependsOn ?? []) {
    let fournisseur = espace.fichiers.get(`modules/${dep.module}/module.json`);
    if (!fournisseur && espace.catalogue) {
      const chemin = join(espace.catalogue, dep.module, 'module.json');
      if (disque.existsSync(chemin)) fournisseur = JSON.parse(disque.readFileSync(chemin, 'utf8'));
    }
    const def = fournisseur?.elementTypes?.[type];
    if (def) definitions.push(def);
  }
  return definitions.length === 1 ? definitions[0].references ?? [] : [];
}

/** Domaine d'un module : depuis l'espace pour un module local, depuis le catalogue sinon. */
function lecteurDeDomaines(espace) {
  const cache = new Map();
  return (module) => {
    if (cache.has(module)) return cache.get(module);
    let domaine = espace.fichiers.get(`modules/${module}/domain.json`);
    if (!domaine && espace.catalogue) {
      const chemin = join(espace.catalogue, module, 'domain.json');
      if (disque.existsSync(chemin)) domaine = JSON.parse(disque.readFileSync(chemin, 'utf8'));
    }
    cache.set(module, domaine ?? null);
    return domaine ?? null;
  };
}

/**
 * Paramètres « field » d'une règle (leur valeur nomme un membre de l'entité de l'appelant) :
 * règle de la plateforme, du module du fichier ou d'une dépendance (espace, puis catalogue).
 */
function lecteurDeChamps(espace) {
  const cache = new Map();
  const reglesDuModule = (module) => {
    if (cache.has(module)) return cache.get(module);
    const regles = {};
    const prefixe = `modules/${module}/features/`;
    let local = false;
    for (const [fichier, document] of espace.fichiers) {
      if (fichier.startsWith(`modules/${module}/`)) local = true;
      if (fichier.startsWith(prefixe) && fichier.endsWith('/rules.json')) Object.assign(regles, document?.rules ?? {});
    }
    if (!local && espace.catalogue) {
      const dossier = join(espace.catalogue, module, 'features');
      if (disque.existsSync(dossier)) {
        for (const f of disque.readdirSync(dossier)) {
          const chemin = join(dossier, f, 'rules.json');
          if (disque.existsSync(chemin)) Object.assign(regles, JSON.parse(disque.readFileSync(chemin, 'utf8')).rules ?? {});
        }
      }
    }
    cache.set(module, regles);
    return regles;
  };
  return (refRegle, moduleFichier) => {
    if (typeof refRegle !== 'string') return [];
    const { module, nom } = resoudre(refRegle, moduleFichier);
    const def = !refRegle.includes(':') && Object.hasOwn(REGLES_PLATEFORME, nom) ? REGLES_PLATEFORME[nom] : reglesDuModule(module)[nom];
    return Object.entries(def?.params ?? {}).filter(([, p]) => p?.field).map(([n]) => n);
  };
}

/** Noms (_ref) donnés aux lignes des jeux de données de l'espace : nom → { module, nom de l'entité }. */
export function nomsDesDonnees(espace) {
  const noms = new Map();
  for (const [fichier, document] of espace.fichiers) {
    const { sorte, module } = sorteDeFichier(fichier);
    if (sorte === 'trial') {
      // Données propres du jeu d'essai : entité qualifiée (« module:Entité »).
      for (const jeu of document?.data ?? []) {
        if (typeof jeu?.entity !== 'string') continue;
        const { module: m, nom } = resoudre(jeu.entity, null);
        for (const ligne of jeu.rows ?? []) if (ligne?._ref) noms.set(ligne._ref, { module: m, nom });
      }
      continue;
    }
    if (sorte !== 'data' || typeof document?.entity !== 'string') continue;
    for (const ligne of document.rows ?? []) if (ligne?._ref) noms.set(ligne._ref, { module, nom: document.entity });
  }
  return noms;
}

/** Entité dont parle chaque étape d'un scénario du module (null : aucune, ou non déduite), dans l'ordre des étapes. */
export function entitesDesEtapes(espace, scenario, module) {
  const noms = new Map(nomsDesDonnees(espace));
  for (const jeu of scenario.given ?? []) for (const l of jeu.rows ?? []) if (l?._ref) noms.set(l._ref, resoudre(jeu.entity, module));
  const entiteDe = (d) => (typeof d === 'string' ? noms.get(d) ?? null : d?.entity ? resoudre(d.entity, module) : null);
  const ecran = (id) => [...espace.fichiers].find(([f, d]) => sorteDeFichier(f).sorte === 'screen' && sorteDeFichier(f).module === module && d?.id === id)?.[1];
  return (scenario.steps ?? []).map((etape) => {
    if (etape.setting || etape.aggregate || etape.emit !== undefined) return null;
    if (etape.validate && etape.on === undefined) { const doc = ecran(etape.validate.screen); return doc?.entity ? resoudre(doc.entity, module) : null; }
    if (etape.create ?? etape.list) {
      const e = resoudre(etape.create ?? etape.list, module);
      if (etape.create && etape.name) noms.set(etape.name, e);
      return e;
    }
    return entiteDe(etape.update ?? etape.delete ?? etape.read ?? etape.on);
  });
}

/**
 * Chemin d'élément (entities.Salle, entities.Salle.attributes, entities.Salle.attributes.nom,
 * rules.capaciteMax, roles.gestionnaire, roles.responsable.DemandeAchat…) après renommage de la
 * cible, ou null s'il ne la cite pas.
 */
export function reecrireElement(texte, cible) {
  const parties = texte.split('.');
  const [categorie] = parties;
  let i = -1;
  if (cible.genre === 'entite' && categorie === 'entities' && parties[1] === cible.ancien) i = 1;
  // roles.<rôle>.<Entité> : filtre d'un rôle sur une entité (partie à implémenter).
  if (cible.genre === 'entite' && categorie === 'roles' && parties.length === 3 && parties[2] === cible.ancien) i = 2;
  if (cible.genre === 'membre' && categorie === 'entities' && parties[1] === cible.entite) {
    // entities.<Entité>.attributes.<membre> (ou relations), et la forme courte entities.<Entité>.<membre>.
    if (['attributes', 'relations'].includes(parties[2]) && parties.length >= 4) i = parties[3] === cible.ancien ? 3 : -1;
    else if (parties[2] === cible.ancien) i = 2;
  }
  if (cible.genre === 'regle' && categorie === 'rules' && parties[1] === cible.ancien) i = 1;
  if (cible.genre === 'fonctionnalite' && categorie === 'features' && parties[1] === cible.ancien) i = 1;
  if (cible.genre === 'role' && categorie === 'roles' && parties[1] === cible.ancien) i = 1;
  if (cible.genre === 'parametre' && categorie === 'settings' && parties[1] === cible.ancien) i = 1;
  if (cible.genre === 'document' && categorie === 'documents' && parties[1] === cible.ancien) i = 1;
  if (cible.genre === 'reprise' && categorie === 'imports' && parties[1] === cible.ancien) i = 1;
  if (cible.genre === 'action' && categorie === 'actions' && parties[1] === cible.ancien) i = 1;
  if (i < 0) return null;
  parties[i] = cible.nouveau;
  return parties.join('.');
}

export const resoudre = (valeur, moduleParDefaut) => {
  const i = valeur.indexOf(':');
  return i < 0 ? { module: moduleParDefaut, nom: valeur } : { module: valeur.slice(0, i), nom: valeur.slice(i + 1) };
};

/** Descripteurs de références d'un fichier : ceux du noyau pour sa sorte, ceux de son type pour un élément typé. */
export function descripteursDuFichier(espace, sorte, moduleFichier, document) {
  if (sorte !== 'element') return REFERENCES_NOYAU[sorte] ?? [];
  return typeof document?.type === 'string' ? referencesDuType(espace, moduleFichier, document.type) : [];
}

/**
 * Lectures d'un paramètre applicatif ({ "setting": "nom" } ou « module:nom ») dans les expressions de tout
 * l'espace, types d'éléments compris : [{ fichier, chemin }], chemin = pointeur (liste de segments) de l'objet
 * { setting: … }. Sert à refuser la suppression d'un paramètre encore lu (supprimerParametre, docs/edition.md).
 */
export function lecturesDuParametre(espace, module, nom) {
  const lectures = [];
  for (const [fichier, document] of espace.fichiers) {
    const { sorte, module: moduleFichier } = sorteDeFichier(fichier);
    if (!sorte) continue;
    for (const d of descripteursDuFichier(espace, sorte, moduleFichier, document)) {
      if (d.genre !== 'expression' && d.genre !== 'expression-regles') continue;
      for (const c of correspondances(document, d.motif)) {
        parcourirExpression(c.valeur, (type, chemin, details) => {
          if (type !== 'parametre') return;
          const r = resoudre(details.ref, moduleFichier);
          if (r.module === module && r.nom === nom) lectures.push({ fichier, chemin: [...c.chemin, ...chemin.map(String)] });
        }, [], false, null, sorte === 'actions');
      }
    }
  }
  return lectures;
}

/**
 * Lecteurs partagés par le renommage et l'index « où est utilisé » (src/utilisations.js), pour qu'ils lisent les
 * références de la même façon : domaines (espace, puis catalogue), paramètres « field » des règles, entité atteinte
 * par un membre, entité du composant d'écran qui porte un attribut.
 */
export function outilsDesReferences(espace) {
  const domaine = lecteurDeDomaines(espace);
  const champsDe = lecteurDeChamps(espace);
  /** Entité atteinte depuis une entité par un membre : relation, ou attribut de type reference ; sinon null. */
  const cibleDe = (depart, membre) => {
    const entite = domaine(depart.module)?.entities?.[depart.nom];
    const relation = entite?.relations?.[membre];
    // Une cible illisible (projet invalide, que le validateur signale) ne mène nulle part.
    if (relation) return typeof relation.target === 'string' ? resoudre(relation.target, depart.module) : null;
    const attribut = entite?.attributes?.[membre];
    return attribut?.type === 'reference' && typeof attribut.reference === 'string' ? resoudre(attribut.reference, depart.module) : null;
  };
  /** Entité du composant d'écran qui porte l'attribut trouvé : son entity, la cible de sa relation, sinon celle de l'écran. */
  const entiteDuComposant = (document, correspondance, moduleFichier) => {
    // Le tri d'une vue (views/<n>/sort) parle de l'entité du composant qui porte les vues.
    const { chemin } = correspondance;
    const corps = lire(document, chemin.slice(0, chemin.at(-3) === 'views' ? -3 : -1));
    if (typeof corps?.entity === 'string') return resoudre(corps.entity, moduleFichier);
    const ecran = typeof document.entity === 'string' ? resoudre(document.entity, moduleFichier) : null;
    if (typeof corps?.relation === 'string') return ecran ? cibleDe(ecran, corps.relation) : null;
    return ecran;
  };
  /** Entité des lignes d'une composition montrée par des lignes répétées (documents/<d>/rows/<r>/…) d'un document. */
  const entiteDeLaLigne = (document, { chemin }, moduleFichier) => {
    const d = lire(document, chemin.slice(0, 2));
    const relation = lire(document, [...chemin.slice(0, 4), 'relation']);
    return typeof d?.entity === 'string' && typeof relation === 'string' ? cibleDe(resoudre(d.entity, moduleFichier), relation) : null;
  };
  /** Entité dont parle une référence, d'après le contexte de son descripteur ; null si elle ne se déduit pas. */
  const entiteDe = (descripteur, document, correspondance, moduleFichier) => {
    const { entite } = descripteur;
    if (entite === '~composant') return entiteDuComposant(document, correspondance, moduleFichier);
    if (entite === '~ligne') return entiteDeLaLigne(document, correspondance, moduleFichier);
    if (entite === '~etape') return fichesDeLEtape(document, correspondance, moduleFichier).etape;
    const ctx = contexte(entite, document, correspondance);
    return typeof ctx === 'string' ? resoudre(ctx, moduleFichier) : ctx ?? null;
  };
  /**
   * Lecture d'une expression du fichier : paramètres de parcourirExpression, et lire(type, details), qui rend
   * { entite, nom } pour une variable. Dans une action, « self » lit la fiche de départ, « found » une fiche trouvée.
   */
  const lecteurDExpression = (sorte, descripteur, document, correspondance, moduleFichier, entite) => {
    const fiches = sorte === 'actions' ? fichesDeLEtape(document, correspondance, moduleFichier) : null;
    return {
      suite: [[], false, null, Boolean(fiches)],
      lire: (type, details) => {
        if (type === 'variable') return { entite: descripteur.genre === 'expression' ? entite : null, nom: details.nom, prefixe: '' };
        if (type === 'variable-mesuree') return { entite: resoudre(details.entite, moduleFichier), nom: details.nom, prefixe: '' };
        if (type === 'variable-de-depart') return { entite: fiches.depart, nom: details.nom, prefixe: '' };
        if (type !== 'variable-trouvee' || !details.nom.includes('.')) return null;
        const i = details.nom.indexOf('.');
        return { entite: fiches.trouvees.get(details.nom.slice(0, i)) ?? null, nom: details.nom.slice(i + 1), prefixe: details.nom.slice(0, i + 1) };
      },
    };
  };
  return { domaine, champsDe, cibleDe, entiteDuComposant, entiteDeLaLigne, entiteDe, lecteurDExpression };
}

/**
 * Fiches connues à une étape d'une action (actions/<a>/steps/<n>/…) : { depart, trouvees (nom → entité), etape : l'objet
 * que « var » y lit, celui de la condition ou de la fiche visée }.
 */
export function fichesDeLEtape(document, { chemin }, moduleFichier) {
  const action = lire(document, chemin.slice(0, 2));
  const entite = (ref) => (typeof ref === 'string' ? resoudre(ref, moduleFichier) : null);
  const depart = entite(action?.entity);
  const trouvees = new Map();
  const rang = Number(chemin[3]);
  for (const { find } of (action?.steps ?? []).slice(0, rang)) if (find) trouvees.set(find.as, entite(find.entity));
  const corps = Object.values(action?.steps?.[rang] ?? {})[0] ?? {};
  const etape = corps.on === undefined ? entite(corps.entity ?? corps.exists) : corps.on === 'self' ? depart : trouvees.get(corps.on) ?? null;
  return { depart, trouvees, etape };
}

/**
 * Renomme un élément d'un module local dans tout l'espace (définition et références).
 * cible = { genre: 'entite' | 'membre' | 'role' | 'regle' | 'parametre' | 'document' | 'reprise' | 'action' | 'fonctionnalite', module, ancien,
 * nouveau, entite? (pour un membre) }.
 * Modifie l'espace en place et renvoie la liste des modifications [{ fichier, chemin, avant, apres }]. Une fonctionnalité
 * change aussi de dossier : ses fichiers sont déplacés, et les modifications les citent sous leur nouveau chemin.
 * Les structures (relations entre entités) sont lues avant toute modification.
 */
export function renommerDansEspace(espace, cible) {
  const { domaine, champsDe, cibleDe, entiteDe: entiteDeLaReference, lecteurDExpression } = outilsDesReferences(espace);
  const estCible = (r) => r.module === cible.module && r.nom === cible.ancien;
  const entiteCible = (r) => cible.genre === 'membre' && r && r.module === cible.module && r.nom === cible.entite;
  const nouvelleRef = (valeur) => (valeur.includes(':') ? `${valeur.slice(0, valeur.indexOf(':'))}:${cible.nouveau}` : cible.nouveau);

  /** Réécrit un chemin « relation.….attribut » partant d'une entité. */
  const reecrireChemin = (chemin, depart) => {
    const morceaux = chemin.split('.');
    let courante = depart;
    let change = false;
    for (let i = 0; i < morceaux.length && courante; i++) {
      const original = morceaux[i];
      if (entiteCible(courante) && original === cible.ancien) { morceaux[i] = cible.nouveau; change = true; }
      courante = cibleDe(courante, original);
    }
    return change ? morceaux.join('.') : null;
  };

  /**
   * Valeurs d'une instance (ligne d'un jeu de données, given, with d'une étape) : clés à renommer,
   * chemins à travers les relations si `chemins`, et lignes des compositions, rattachées à leur
   * entité cible (une composition se renseigne par la liste de ses lignes).
   */
  const reecrireValeurs = (fichier, valeurs, depart, chemin, { chemins = false } = {}) => {
    if (!depart || valeurs === null || typeof valeurs !== 'object' || Array.isArray(valeurs)) return;
    for (const [nom, valeur] of Object.entries(valeurs)) {
      if (nom === '_ref') continue;
      if (nom.includes('.')) {
        const nouveau = chemins ? reecrireChemin(nom, depart) : null;
        if (nouveau) noter(fichier, [...chemin, nom], nom, nouveau, true);
        continue;
      }
      if (entiteCible(depart) && nom === cible.ancien) noter(fichier, [...chemin, nom], nom, cible.nouveau, true);
      const relation = domaine(depart.module)?.entities?.[depart.nom]?.relations?.[nom];
      if (!relation?.composition) continue;
      const composee = resoudre(relation.target, depart.module);
      const liste = Array.isArray(valeur) ? valeur : [valeur];
      liste.forEach((ligne, i) => {
        if (ligne && typeof ligne === 'object' && !Object.hasOwn(ligne, 'ref')) {
          reecrireValeurs(fichier, ligne, composee, Array.isArray(valeur) ? [...chemin, nom, String(i)] : [...chemin, nom]);
        }
      });
    }
  };

  /**
   * Colonne d'agrégat ou de tri (« -sum:joursOuvres », « month:dateDebut », « agent.structure ») : le
   * chemin après le signe et la fonction est récrit, préfixes conservés ; null si rien ne change.
   */
  const reecrireColonne = (texte, depart) => {
    if (typeof texte !== 'string') return null;
    const m = /^(-?)((?:countDistinct|sum|avg|min|max|day|month|year):)?(.*)$/.exec(texte);
    if (!m[2] && m[3] === 'count') return null;
    const nouveau = reecrireChemin(m[3], depart);
    return nouveau ? `${m[1]}${m[2] ?? ''}${nouveau}` : null;
  };

  /** Entité d'un écran du module désigné par son id (étape validate d'un scénario), ou null. */
  const entiteDeLEcran = (moduleFichier, screen) => {
    for (const [f, doc] of espace.fichiers) {
      const { sorte, module: mod } = sorteDeFichier(f);
      if (sorte === 'screen' && mod === moduleFichier && doc?.id === screen) return typeof doc.entity === 'string' ? resoudre(doc.entity, moduleFichier) : null;
    }
    return null;
  };

  /** Chemin d'une erreur de validation (« lignes.2.quantite ») : les rangs de ligne gardent l'entité de la composition. */
  const reecrireCheminDErreur = (chemin, depart) => {
    const morceaux = chemin.split('.');
    let courante = depart;
    let change = false;
    for (let i = 0; i < morceaux.length && courante; i++) {
      if (/^[0-9]+$/.test(morceaux[i])) continue;
      if (entiteCible(courante) && morceaux[i] === cible.ancien) { morceaux[i] = cible.nouveau; change = true; }
      courante = cibleDe(courante, morceaux[i]);
    }
    return change ? morceaux.join('.') : null;
  };

  /** Entité d'un composant agrégé désigné par un scénario ({ screen, component }) : écran du module, composant d'id donné. */
  const entiteDuComposantCite = (moduleFichier, { screen, component }) => {
    if (typeof screen !== 'string' || typeof component !== 'string') return null;
    for (const [f, doc] of espace.fichiers) {
      const { sorte, module: mod } = sorteDeFichier(f);
      if (sorte !== 'screen' || mod !== moduleFichier || doc?.id !== screen) continue;
      let trouve = null;
      const visiter = (n) => {
        if (trouve || n === null || typeof n !== 'object') return;
        if (Array.isArray(n)) { n.forEach(visiter); return; }
        const corps = Object.values(n)[0];
        if (Array.isArray(corps)) { visiter(corps); return; }
        if (corps === null || typeof corps !== 'object') return;
        if (corps.id === component) { trouve = corps; return; }
        visiter(corps.content);
        Object.values(corps.slots ?? {}).forEach(visiter);
      };
      visiter(doc.content);
      const nom = trouve?.entity ?? doc.entity;
      return typeof nom === 'string' ? resoudre(nom, moduleFichier) : null;
    }
    return null;
  };

  const modifications = []; // { fichier, chemin, avant, apres, cle? }
  const noter = (fichier, chemin, avant, apres, cle = false) => modifications.push({ fichier, chemin, avant, apres, cle });

  // Une fonctionnalité est définie à deux endroits : la liste de son module et son propre fichier.
  if (cible.genre === 'fonctionnalite') {
    const [duModule, sien] = [`modules/${cible.module}/module.json`, `modules/${cible.module}/features/${cible.ancien}/feature.json`];
    (espace.fichiers.get(duModule)?.features ?? []).forEach((f, i) => { if (f === cible.ancien) noter(duModule, ['features', String(i)], f, cible.nouveau); });
    if (espace.fichiers.get(sien)?.name === cible.ancien) noter(sien, ['name'], cible.ancien, cible.nouveau);
  }

  for (const [fichier, document] of espace.fichiers) {
    const { sorte, module: moduleFichier } = sorteDeFichier(fichier);
    if (!sorte) continue;
    const descripteurs = descripteursDuFichier(espace, sorte, moduleFichier, document);

    for (const d of descripteurs) {
      for (const c of correspondances(document, d.motif)) {
        const entite = entiteDeLaReference(d, document, c, moduleFichier);
        const cle = c.chemin.at(-1);
        const v = c.valeur;
        switch (d.genre) {
          case 'entite':
            if (cible.genre === 'entite' && typeof v === 'string' && estCible(resoudre(v, moduleFichier))) noter(fichier, c.chemin, v, nouvelleRef(v));
            break;
          case 'cle-entite':
            if (cible.genre === 'entite' && moduleFichier === cible.module && cle === cible.ancien) noter(fichier, c.chemin, cle, cible.nouveau, true);
            break;
          case 'membre':
            if (entiteCible(entite) && v === cible.ancien) noter(fichier, c.chemin, v, cible.nouveau);
            break;
          case 'cle-membre':
            if (entiteCible(entite) && cle === cible.ancien) noter(fichier, c.chemin, cle, cible.nouveau, true);
            break;
          case 'chemin': {
            if (cible.genre !== 'membre' || !entite) break;
            const liste = Array.isArray(v) ? v : [v];
            liste.forEach((p, i) => {
              const nouveau = typeof p === 'string' ? reecrireChemin(p, entite) : null;
              if (nouveau) noter(fichier, Array.isArray(v) ? [...c.chemin, String(i)] : c.chemin, p, nouveau);
            });
            break;
          }
          case 'expression':
          case 'expression-regles': {
            const lecteur = lecteurDExpression(sorte, d, document, c, moduleFichier, entite);
            parcourirExpression(v, (type, chemin, details) => {
              // Condition d'une mesure (« measure ») : ses variables et ses règles parlent de l'objet mesuré.
              const lieu = details.mesuree ? resoudre(details.mesuree, moduleFichier) : d.genre === 'expression' ? entite : null;
              const lue = cible.genre === 'membre' ? lecteur.lire(type, details) : null;
              if (type === 'mesure') {
                const mesuree = resoudre(details.entite, moduleFichier);
                const ici = [...c.chemin, ...chemin.map(String), 'measure'];
                if (cible.genre === 'entite' && estCible(mesuree)) noter(fichier, [...ici, '1'], details.entite, nouvelleRef(details.entite));
                const nouveau = cible.genre === 'membre' && details.champ ? reecrireChemin(details.champ, mesuree) : null;
                if (nouveau) noter(fichier, [...ici, '0'], `${details.fonction}:${details.champ}`, `${details.fonction}:${nouveau}`);
              } else if (lue) {
                const reecrit = lue.entite ? reecrireChemin(lue.nom, lue.entite) : null;
                if (!reecrit) return;
                const nouveau = lue.prefixe + reecrit;
                const argument = lire(v, chemin);
                if (Array.isArray(argument)) noter(fichier, [...c.chemin, ...chemin.map(String), '0'], argument[0], nouveau);
                else noter(fichier, [...c.chemin, ...chemin.map(String)], argument, nouveau);
              } else if (type === 'regle' && cible.genre === 'membre' && lieu && entiteCible(lieu)) {
                for (const nom of champsDe(details.ref, moduleFichier)) {
                  if (details.params[nom] === cible.ancien) noter(fichier, [...c.chemin, ...chemin.map(String), 'rule', '1', nom], cible.ancien, cible.nouveau);
                }
              } else if (type === 'regle' && cible.genre === 'regle' && estCible(resoudre(details.ref, moduleFichier))) {
                const appel = lire(v, chemin);
                if (Array.isArray(appel.rule)) noter(fichier, [...c.chemin, ...chemin.map(String), 'rule', '0'], details.ref, nouvelleRef(details.ref));
                else noter(fichier, [...c.chemin, ...chemin.map(String), 'rule'], details.ref, nouvelleRef(details.ref));
              } else if (type === 'parametre' && cible.genre === 'parametre' && estCible(resoudre(details.ref, moduleFichier))) {
                // { "setting": "nom" } ou { "setting": ["nom"] } : le nom écrit en clair, préfixe gardé.
                const lu = lire(v, chemin);
                const suite = Array.isArray(lu.setting) ? ['setting', '0'] : ['setting'];
                noter(fichier, [...c.chemin, ...chemin.map(String), ...suite], details.ref, nouvelleRef(details.ref));
              } else if (type === 'role' && cible.genre === 'role' && moduleFichier === cible.module && details.ref === cible.ancien) {
                // { "hasRole": "rôle" } : un rôle du module du fichier (trou voisin de conception-parametres.md, section 2).
                const lu = lire(v, chemin);
                const suite = Array.isArray(lu.hasRole) ? ['hasRole', '0'] : ['hasRole'];
                noter(fichier, [...c.chemin, ...chemin.map(String), ...suite], details.ref, cible.nouveau);
              }
            }, ...lecteur.suite);
            break;
          }
          case 'appel-regle':
          case 'parametres-regle': {
            if (!entiteCible(entite) || v === null || typeof v !== 'object') break;
            const appelee = d.genre === 'appel-regle' ? v.rule : contexte(d.regle, document, c);
            for (const nom of champsDe(appelee, moduleFichier)) {
              if (v[nom] === cible.ancien) noter(fichier, [...c.chemin, nom], cible.ancien, cible.nouveau);
            }
            break;
          }
          case 'valeurs':
            if (cible.genre === 'membre') reecrireValeurs(fichier, v, entite, c.chemin);
            break;
          case 'tri': {
            if (cible.genre !== 'membre' || !entite || !Array.isArray(v)) break;
            v.forEach((p, i) => {
              const nouveau = reecrireColonne(p, entite);
              if (nouveau) noter(fichier, [...c.chemin, String(i)], p, nouveau);
            });
            break;
          }
          case 'colonne': {
            if (cible.genre !== 'membre' || !entite) break;
            const liste = Array.isArray(v) ? v : [v];
            liste.forEach((p, i) => {
              const nouveau = reecrireColonne(p, entite);
              if (nouveau) noter(fichier, Array.isArray(v) ? [...c.chemin, String(i)] : c.chemin, p, nouveau);
            });
            break;
          }
          case 'modele': {
            if (cible.genre !== 'membre' || !entite || typeof v !== 'string') break;
            const nouveau = v.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (tout, p) => {
              const reecrit = reecrireChemin(p, entite);
              return reecrit ? `{{${reecrit}}}` : tout;
            });
            if (nouveau !== v) noter(fichier, c.chemin, v, nouveau);
            break;
          }
          case 'scenario': {
            if (cible.genre !== 'membre') break;
            // Entité de chaque instance nommée : jeu d'essai, given, puis étapes create.
            const noms = new Map(nomsDesDonnees(espace));
            for (const jeu of v.given ?? []) for (const ligne of jeu.rows ?? []) if (ligne?._ref) noms.set(ligne._ref, resoudre(jeu.entity, moduleFichier));
            const entiteDe = (designation) => {
              if (typeof designation === 'string') return noms.get(designation) ?? null;
              return designation?.entity ? resoudre(designation.entity, moduleFichier) : null;
            };
            (v.steps ?? []).forEach((etape, i) => {
              const base = [...c.chemin, 'steps', String(i)];
              let visee = null;
              if (etape.aggregate) {
                // Constats d'un agrégat : les clés des rangées sont les colonnes (forme libre : entité de l'étape ;
                // forme écran : entité du composant d'id donné).
                const entiteAgregat = etape.aggregate.entity ? resoudre(etape.aggregate.entity, moduleFichier) : entiteDuComposantCite(moduleFichier, etape.aggregate);
                if (!entiteAgregat) return;
                (etape.expect?.rows ?? []).forEach((rangee, j) => {
                  for (const colonne of Object.keys(rangee ?? {})) {
                    const nouveau = reecrireColonne(colonne, entiteAgregat);
                    if (nouveau) noter(fichier, [...base, 'expect', 'rows', String(j), colonne], colonne, nouveau, true);
                  }
                });
                return;
              }
              if (etape.create ?? etape.list) visee = resoudre(etape.create ?? etape.list, moduleFichier);
              else if (etape.validate) visee = etape.on !== undefined ? entiteDe(etape.on) : entiteDeLEcran(moduleFichier, etape.validate.screen);
              else visee = entiteDe(etape.update ?? etape.delete ?? etape.read ?? etape.on);
              // Erreurs attendues d'une validation d'étape : leur chemin part de l'entité de l'écran.
              if (etape.validate && visee) {
                (etape.expect?.errors ?? []).forEach((erreur, j) => {
                  const nouveau = typeof erreur?.path === 'string' && erreur.path ? reecrireCheminDErreur(erreur.path, visee) : null;
                  if (nouveau) noter(fichier, [...base, 'expect', 'errors', String(j), 'path'], erreur.path, nouveau);
                });
              }
              if (etape.create && etape.name) noms.set(etape.name, visee);
              if (!visee || etape.emit !== undefined) return;
              reecrireValeurs(fichier, etape.with, visee, [...base, 'with']);
              reecrireValeurs(fichier, etape.expect?.values, visee, [...base, 'expect', 'values'], { chemins: true });
              // Constat history : les valeurs gelées de chaque entrée attendue sont des membres de l'entité observée.
              const historique = etape.expect?.history;
              const entrees = Array.isArray(historique) ? historique : historique?.last;
              const baseHistorique = Array.isArray(historique) ? [...base, 'expect', 'history'] : [...base, 'expect', 'history', 'last'];
              (Array.isArray(entrees) ? entrees : []).forEach((entree, j) => {
                reecrireValeurs(fichier, entree?.values, visee, [...baseHistorique, String(j), 'values'], { chemins: true });
              });
              // Constat changes : de même, sur l'entité de l'entrée quand elle porte sur un enregistrement contenu.
              const modifications = etape.expect?.changes;
              const lues = Array.isArray(modifications) ? modifications : modifications?.last;
              const baseModifications = [...base, 'expect', 'changes', ...(Array.isArray(modifications) ? [] : ['last'])];
              (Array.isArray(lues) ? lues : []).forEach((entree, j) => {
                reecrireValeurs(fichier, entree?.values, entree?.entity ? resoudre(entree.entity, moduleFichier) : visee, [...baseModifications, String(j), 'values']);
              });
              (etape.expect?.hidden ?? []).forEach((nom, j) => {
                if (entiteCible(visee) && nom === cible.ancien) noter(fichier, [...base, 'expect', 'hidden', String(j)], nom, cible.nouveau);
              });
            });
            break;
          }
          case 'role':
            if (cible.genre === 'role' && moduleFichier === cible.module && v === cible.ancien) noter(fichier, c.chemin, v, cible.nouveau);
            break;
          case 'cle-role':
            if (cible.genre === 'role' && moduleFichier === cible.module && cle === cible.ancien) noter(fichier, c.chemin, cle, cible.nouveau, true);
            break;
          case 'role-qualifie':
            if (cible.genre === 'role' && v === `${cible.module}:${cible.ancien}`) noter(fichier, c.chemin, v, `${cible.module}:${cible.nouveau}`);
            break;
          case 'regle':
            if (cible.genre === 'regle' && typeof v === 'string' && v !== 'expr' && v !== 'toImplement' && estCible(resoudre(v, moduleFichier))) noter(fichier, c.chemin, v, nouvelleRef(v));
            break;
          case 'cle-regle':
            if (cible.genre === 'regle' && moduleFichier === cible.module && cle === cible.ancien) noter(fichier, c.chemin, cle, cible.nouveau, true);
            break;
          case 'parametre':
            if (cible.genre === 'parametre' && typeof v === 'string' && estCible(resoudre(v, moduleFichier))) noter(fichier, c.chemin, v, nouvelleRef(v));
            break;
          case 'cle-parametre':
            if (cible.genre === 'parametre' && estCible(resoudre(cle, moduleFichier))) noter(fichier, c.chemin, cle, nouvelleRef(cle), true);
            break;
          case 'element':
          case 'cle-element':
          case 'cle-element-qualifie':
          case 'element-qualifie': {
            let texte = d.genre === 'element' || d.genre === 'element-qualifie' ? v : cle;
            let moduleVise = d.module ? contexte(d.module, document, c) : moduleFichier;
            let prefixe = '';
            if (d.genre === 'cle-element-qualifie' || d.genre === 'element-qualifie') {
              if (typeof texte !== 'string') break;
              const i = texte.indexOf(':');
              if (i < 0) break;
              prefixe = texte.slice(0, i + 1);
              moduleVise = texte.slice(0, i);
              texte = texte.slice(i + 1);
            }
            if (typeof texte !== 'string' || moduleVise !== cible.module) break;
            const nouveau = reecrireElement(texte, cible);
            if (nouveau) noter(fichier, c.chemin, prefixe + texte, prefixe + nouveau, d.genre.startsWith('cle-'));
            break;
          }
          case 'document':
            // Document du module du fichier (« nom »), ou « module:nom » (scénario d'un autre module, signoffs.json).
            if (cible.genre === 'document' && typeof v === 'string' && estCible(resoudre(v, moduleFichier))) noter(fichier, c.chemin, v, nouvelleRef(v));
            break;
          case 'cle-document': {
            // Clé de documents.json (« nom », module du fichier) ou de signoffs.json (« module:nom »).
            if (cible.genre !== 'document' || typeof cle !== 'string') break;
            const qualifiee = cle.includes(':');
            const [moduleCle, nomCle] = qualifiee ? cle.split(':') : [moduleFichier, cle];
            if (moduleCle === cible.module && nomCle === cible.ancien) noter(fichier, c.chemin, cle, qualifiee ? `${cible.module}:${cible.nouveau}` : cible.nouveau, true);
            break;
          }
          case 'reprise':
            // Reprise du module du fichier (« nom ») : rubrique imports d'un rôle, étape import d'un scénario.
            if (cible.genre === 'reprise' && typeof v === 'string' && estCible(resoudre(v, moduleFichier))) noter(fichier, c.chemin, v, nouvelleRef(v));
            break;
          case 'cle-reprise':
            if (cible.genre === 'reprise' && moduleFichier === cible.module && cle === cible.ancien) noter(fichier, c.chemin, cle, cible.nouveau, true);
            break;
          case 'action':
            if (cible.genre === 'action' && moduleFichier === cible.module && v === cible.ancien) noter(fichier, c.chemin, v, cible.nouveau);
            break;
          case 'cle-action':
            if (cible.genre === 'action' && moduleFichier === cible.module && cle === cible.ancien) noter(fichier, c.chemin, cle, cible.nouveau, true);
            break;
          case 'membre-qualifie': {
            // « Entité.membre » du module du fichier (registre des spécimens d'un document).
            if (typeof v !== 'string' || !v.includes('.')) break;
            const [nomEntite, nomMembre] = v.split('.');
            if (cible.genre === 'entite' && moduleFichier === cible.module && nomEntite === cible.ancien) noter(fichier, c.chemin, v, `${cible.nouveau}.${nomMembre}`);
            if (entiteCible({ module: moduleFichier, nom: nomEntite }) && nomMembre === cible.ancien) noter(fichier, c.chemin, v, `${nomEntite}.${cible.nouveau}`);
            break;
          }
          case 'fonctionnalite':
            if (cible.genre === 'fonctionnalite' && moduleFichier === cible.module && v === cible.ancien) noter(fichier, c.chemin, v, cible.nouveau);
            break;
          case 'transition':
          case 'ecran':
          case 'etape':
            // Lus par l'index « où est utilisé » seulement : un écran ne se renomme pas encore ; une transition et une
            // étape, uniques dans leur entité seulement, se renomment par cycles.js.
            break;
          default:
            throw new Error(`genre de référence inconnu : ${d.genre}`);
        }
      }
    }
  }

  // Valeurs d'abord (les chemins restent valables), puis les clés, des plus profondes aux moins profondes.
  for (const m of modifications.filter((x) => !x.cle)) {
    const parent = lire(espace.fichiers.get(m.fichier), m.chemin.slice(0, -1));
    const derniere = m.chemin.at(-1);
    parent[Array.isArray(parent) ? Number(derniere) : derniere] = m.apres;
  }
  for (const m of modifications.filter((x) => x.cle).sort((a, b) => b.chemin.length - a.chemin.length)) {
    renommerCle(lire(espace.fichiers.get(m.fichier), m.chemin.slice(0, -1)), m.avant, m.apres);
  }
  const deplacer = cible.genre === 'fonctionnalite' ? deplacerFonctionnalite(espace, cible) : (fichier) => fichier;
  return modifications.map(({ fichier, chemin, avant, apres }) => ({ fichier: deplacer(fichier), chemin, avant, apres }));
}

/** Déplace les fichiers d'une fonctionnalité dans le dossier de son nouveau nom ; rend la fonction ancien chemin → nouveau. */
function deplacerFonctionnalite(espace, { module, ancien, nouveau }) {
  const [de, vers] = [`modules/${module}/features/${ancien}/`, `modules/${module}/features/${nouveau}/`];
  const deplacer = (fichier) => (fichier.startsWith(de) ? `${vers}${fichier.slice(de.length)}` : fichier);
  for (const [fichier, document] of [...espace.fichiers]) {
    if (!fichier.startsWith(de)) continue;
    espace.fichiers.delete(fichier);
    espace.fichiers.set(deplacer(fichier), document);
  }
  return deplacer;
}
