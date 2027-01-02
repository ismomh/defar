// Primitives d'exécution produites par les traducteurs des types d'éléments (minuteurs, services,
// abonnements ; docs/conception-primitives.md, sections 5 et 6) : outils partagés par le validateur
// et la résolution — JSON canonique, empreintes, gel en profondeur, réécritures des références
// (qualification par le module), contexte et appel vérifié d'un traducteur, nom des variables de
// configuration d'un service, version d'un élément typé.
import { calculeDesDelais } from './delais.js';
import { CAPACITE_DES_MOTS, lireMesure, motsDuModele } from './operateurs.js';
import { designeUnTableauAExporter } from './tableaux-exportes.js';
import { createHash } from 'node:crypto';
import { ajvPartage, valider } from './schemas.js';
import { REGLES_PLATEFORME } from './regles.js';

const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Nom qualifié par son module (« DemandeConge » → « conges:DemandeConge ») ; un nom préfixé est rendu tel quel. */
export const qualifier = (module, nom) => (nom.includes(':') ? nom : `${module}:${nom}`);

/** JSON canonique : clés triées à tous les niveaux, sans espace (sémantique de JSON.stringify pour le reste). */
export function canonique(valeur) {
  const trier = (v) => {
    if (Array.isArray(v)) return v.map((x) => (x === undefined || typeof x === 'function' ? null : trier(x)));
    if (v && typeof v === 'object' && typeof v.toJSON !== 'function') {
      return Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined && typeof v[k] !== 'function').map((k) => [k, trier(v[k])]));
    }
    return v;
  };
  return JSON.stringify(trier(valeur));
}

/** Empreinte « sha256:<hex> » d'une valeur JSON, calculée sur son JSON canonique (texte : tel quel). */
export function empreinte(valeur) {
  const texte = typeof valeur === 'string' ? valeur : canonique(valeur);
  return `sha256:${createHash('sha256').update(texte, 'utf8').digest('hex')}`;
}

/** Message d'une valeur levée, qui n'est pas forcément une Error (throw null, throw 'texte'). */
export const messageDe = (e) => String(e?.message ?? e);

/** Gèle une valeur en profondeur (objets et tableaux) et la rend. */
export function geler(valeur) {
  if (valeur && typeof valeur === 'object' && !Object.isFrozen(valeur)) {
    Object.freeze(valeur);
    for (const v of Object.values(valeur)) geler(v);
  }
  return valeur;
}

/** Copie indépendante et gelée en profondeur. */
export const copieGelee = (valeur) => geler(structuredClone(valeur));

/**
 * Préfixe des variables d'environnement d'un service (section 8.4) : DEFAR_SERVICE__<MODULE>__<SERVICE>,
 * en majuscules, « - » remplacé par « _ ». Les noms étant en kebab-case, un segment converti ne
 * contient jamais « __ » : le découpage sur « __ » rend module, service et clé sans ambiguïté.
 */
export function nomDeConfig(module, service) {
  const segment = (s) => s.toUpperCase().replaceAll('-', '_');
  return `DEFAR_SERVICE__${segment(module)}__${segment(service)}`;
}

/**
 * Réécritures des références d'un projet chargé : qualification des noms, des règles (les règles de la
 * plateforme restent sans préfixe, sauf si le module en déclare une du même nom), des expressions
 * (appels de règles, rôles et paramètres applicatifs) et des paramètres d'un appel de règle. Mêmes fonctions pour la résolution
 * et pour le contexte des traducteurs.
 */
export function reecritures(projet) {
  const reglesLocales = new Map([...projet.modules.values()].map((m) => [m.nom, new Set(
    [...m.features.values()].flatMap((f) => Object.keys(f.rules?.document?.rules ?? {})),
  )]));
  const qualifierRegle = (module, ref) => {
    if (ref.includes(':')) return ref;
    if (!reglesLocales.get(module)?.has(ref) && Object.hasOwn(REGLES_PLATEFORME, ref)) return ref;
    return `${module}:${ref}`;
  };
  /** Qualifie les appels de règles et les rôles cités par une expression. */
  const expression = (module, expr) => {
    if (Array.isArray(expr)) return expr.map((e) => expression(module, e));
    if (!estObjet(expr)) return expr;
    const cles = Object.keys(expr);
    if (cles.length !== 1) return Object.fromEntries(cles.map((k) => [k, expression(module, expr[k])]));
    const [op] = cles;
    const args = expr[op];
    if (op === 'var') return expr;
    if (op === 'rule') {
      const [ref, params] = Array.isArray(args) ? args : [args];
      if (typeof ref !== 'string') return expr;
      const qualifiee = qualifierRegle(module, ref);
      return params === undefined ? { rule: qualifiee } : { rule: [qualifiee, parametres(module, ref, params)] };
    }
    if (op === 'hasRole') {
      const [role] = Array.isArray(args) ? args : [args];
      return { hasRole: typeof role === 'string' ? qualifier(module, role) : expression(module, role) };
    }
    if (op === 'setting') {
      // Paramètre applicatif : nom qualifié par le module qui l'écrit (docs/conception-parametres.md, section 6).
      const [nom] = Array.isArray(args) ? args : [args];
      return typeof nom === 'string' ? { setting: qualifier(module, nom) } : expr;
    }
    if (op === 'measure' && lireMesure(args)) {
      // Mesure : l'objet mesuré, qualifié par le module qui l'écrit ; la mesure elle-même est un texte écrit en clair.
      return { measure: [args[0], qualifier(module, args[1]), ...args.slice(2).map((e) => expression(module, e))] };
    }
    return { [op]: expression(module, args) };
  };
  /** Paramètres d'un appel de règle : expressions, sauf les paramètres « field » et « role » (noms). */
  const parametres = (module, ref, params) => Object.fromEntries(Object.entries(params ?? {}).map(([nom, valeur]) => {
    if (ref === 'roleMembers' && nom === 'role' && typeof valeur === 'string') return [nom, qualifier(module, valeur)];
    return [nom, typeof valeur === 'string' ? valeur : expression(module, valeur)];
  }));
  return { qualifier, qualifierRegle, expression, parametres };
}

// ------------------------------------------------------------------ version d'un élément typé

/**
 * Version d'un élément d'après son $schema, comparée à celle du type (section 15).
 * Rend { version } si l'élément est de la version courante, sinon { code, message } :
 * type-element-perime (version antérieure) ou type-element-version-inconnue (version supérieure,
 * ou $schema qui n'est pas celui du type). Sans $schema, l'élément est en version 1.
 */
export function versionDeLElement(element, { schemaId, version }) {
  const base = (id) => /^(.*\/)v(\d+)\.json$/.exec(id ?? '');
  let trouvee;
  if (element.$schema === undefined) trouvee = 1;
  else if (element.$schema === schemaId) trouvee = version;
  else {
    const attendu = base(schemaId);
    const lu = base(element.$schema);
    if (!attendu || !lu || lu[1] !== attendu[1]) {
      return { code: 'type-element-version-inconnue', message: `le $schema « ${element.$schema} » n'est pas celui du type (${schemaId})` };
    }
    trouvee = Number(lu[2]);
  }
  if (trouvee < version) {
    return { code: 'type-element-perime', message: `l'élément est en version ${trouvee} du type, qui est en version ${version} : le migrer (opération migrerElements)` };
  }
  if (trouvee > version) {
    return { code: 'type-element-version-inconnue', message: `l'élément est en version ${trouvee} du type, qui ne connaît que la version ${version} : mettre à jour le module fournisseur` };
  }
  return { version: trouvee };
}

// ------------------------------------------------------------------ traducteurs

/**
 * Lecteur des fichiers annexes d'un module chargé (charge.annexes, lus au chargement : le contrat d'un
 * service), chemin relatif au dossier du module. Les lectures sont notées dans `lus`.
 */
export function lecteurDAnnexes(charge, lus = new Map()) {
  return (chemin) => {
    const rel = String(chemin).replaceAll('\\', '/').replace(/^\.\//, '');
    if (rel.startsWith('/') || rel.split('/').some((s) => s === '..' || s === '')) throw new Error(`chemin « ${chemin} » hors du module`);
    if (!Object.hasOwn(charge.annexes ?? {}, rel)) throw new Error(`fichier « ${rel} » introuvable dans le module « ${charge.nom} »`);
    const texte = charge.annexes[rel];
    lus.set(rel, texte);
    return texte;
  };
}

/**
 * Contexte gelé offert à un traducteur (docs/types-elements.md, « Traducteur d'un type »).
 * charge : module consommateur chargé ; feature : nom de la fonctionnalité ; fichier : nom du fichier
 * de l'élément ; version : version du type ; ecritures : reecritures(projet) ; lus : lectures notées.
 */
export function contexteDeTraduction({ charge, feature, fichier, version, ecritures, lus = new Map() }) {
  const M = charge.nom;
  return Object.freeze({
    id: `${M}:${feature}/${fichier.replace(/\.json$/, '')}`,
    module: M,
    feature: `${M}:${feature}`,
    fichier,
    version,
    qualifier: (nom) => ecritures.qualifier(M, nom),
    qualifierRegle: (ref) => ecritures.qualifierRegle(M, ref),
    expression: (expr) => ecritures.expression(M, expr),
    domaine: copieGelee(charge.domain ?? { entities: {} }),
    lireFichier: lecteurDAnnexes(charge, lus),
  });
}

/**
 * Appelle un traducteur avec les vérifications du noyau (section 6.4) : deux appels sur des copies gelées
 * de l'élément, comparaison des sorties en JSON canonique, sortie validée par schemas/primitives.schema.json,
 * identifiants contrôlés (minuteur et abonnement : ctx.id ou ctx.id/… ; service : module:<fichier>).
 * creerContexte() rend un contexte neuf (voir contexteDeTraduction) ; il est appelé une fois par appel.
 * Rend { sortie, lus } (sortie : copie modifiable ; lus : fichiers lus par le premier appel) ou
 * { probleme: { code, message } } avec code traduction-en-echec, traduction-instable ou traduction-invalide.
 */
export function traduireElement(traducteur, element, creerContexte) {
  const lus1 = new Map();
  const ctx = creerContexte(lus1);
  let premiere;
  try {
    premiere = traducteur(copieGelee(element), ctx);
  } catch (e) {
    return { probleme: { code: 'traduction-en-echec', message: `le traducteur a échoué : ${messageDe(e)}` } };
  }
  let seconde;
  try {
    seconde = traducteur(copieGelee(element), creerContexte(new Map()));
  } catch (e) {
    return { probleme: { code: 'traduction-instable', message: `le traducteur a réussi puis échoué sur la même entrée : ${messageDe(e)}` } };
  }
  // Un traducteur est synchrone et rend un objet simple : une promesse (traducteur async), une instance
  // de Map ou de classe se réduiraient à {} en JSON et leurs primitives disparaîtraient sans bruit.
  const thenDe = (s) => {
    try {
      return s !== null && (typeof s === 'object' || typeof s === 'function') ? s.then : undefined;
    } catch {
      return undefined;
    }
  };
  for (const s of [premiere, seconde]) {
    const then = thenDe(s);
    if (typeof then === 'function') {
      try { then.call(s, undefined, () => {}); } catch { /* rejet ou thenable fautif : sans suite */ }
    }
  }
  for (const s of [premiere, seconde]) {
    if (typeof thenDe(s) === 'function') {
      return { probleme: { code: 'traduction-invalide', message: 'le traducteur rend une promesse : un traducteur doit être synchrone (pas de fonction async)' } };
    }
    if (s !== null && typeof s === 'object' && !Array.isArray(s) && Object.getPrototypeOf(s) !== Object.prototype) {
      return { probleme: { code: 'traduction-invalide', message: 'le traducteur doit rendre un objet simple ({ timers, services, subscriptions }), pas une instance de classe ou de Map' } };
    }
  }
  // Conversion en JSON pur de chaque sortie (accesseur qui lève, BigInt, référence circulaire…), puis
  // comparaison des deux copies en JSON canonique.
  const enJson = (s) => (s === undefined ? undefined : JSON.parse(JSON.stringify(s)));
  let sortie;
  let stable;
  try {
    sortie = enJson(premiere);
    stable = canonique(sortie) === canonique(enJson(seconde));
  } catch (e) {
    return { probleme: { code: 'traduction-invalide', message: `la sortie du traducteur n'est pas du JSON : ${messageDe(e)}` } };
  }
  if (!stable) {
    return { probleme: { code: 'traduction-instable', message: 'le traducteur rend deux sorties différentes pour la même entrée (date, hasard ou état gardé ?)' } };
  }
  const { valide, erreurs } = valider(ajvPartage(), 'primitives', sortie ?? null);
  if (!valide) {
    const details = erreurs.slice(0, 3).map((e) => `${e.instancePath || '/'} ${e.message}`).join(' ; ');
    return { probleme: { code: 'traduction-invalide', message: `la sortie du traducteur n'est pas conforme au schéma des primitives : ${details}` } };
  }
  const ids = new Set();
  const propre = (id) => id === ctx.id || id.startsWith(`${ctx.id}/`);
  for (const [rubrique, liste] of [['timers', sortie.timers ?? []], ['subscriptions', sortie.subscriptions ?? []]]) {
    for (const p of liste) {
      if (!propre(p.id)) return { probleme: { code: 'traduction-invalide', message: `${rubrique} : l'identifiant « ${p.id} » doit être « ${ctx.id} » ou commencer par « ${ctx.id}/ »` } };
      if (ids.has(p.id)) return { probleme: { code: 'traduction-invalide', message: `${rubrique} : l'identifiant « ${p.id} » est produit deux fois` } };
      ids.add(p.id);
      if (p.module !== ctx.module || p.feature !== ctx.feature) {
        return { probleme: { code: 'traduction-invalide', message: `${rubrique} : « ${p.id} » doit porter module « ${ctx.module} » et feature « ${ctx.feature} »` } };
      }
    }
  }
  const refuses = motifsRefuses(sortie.services);
  if (refuses.length) {
    return { probleme: { code: 'traduction-invalide', message: `services : motif hors du sous-ensemble sans retour arrière (${refuses.join(' ; ')})` } };
  }
  const attendu = `${ctx.module}:${ctx.fichier.replace(/\.json$/, '')}`;
  for (const [cle, s] of Object.entries(sortie.services ?? {})) {
    if (cle !== attendu || s.id !== cle) return { probleme: { code: 'traduction-invalide', message: `services : un service produit par cet élément s'appelle « ${attendu} » (obtenu « ${cle} »)` } };
    if (s.module !== ctx.module || s.feature !== ctx.feature) {
      return { probleme: { code: 'traduction-invalide', message: `services : « ${cle} » doit porter module « ${ctx.module} » et feature « ${ctx.feature} »` } };
    }
  }
  return { sortie: sortie ?? {}, lus: lus1 };
}

/** Empreinte des fichiers lus par un traducteur : celle du fichier s'il n'y en a qu'un (contenu JSON en forme canonique). */
export function empreinteDesLectures(lus) {
  const contenu = (texte) => {
    try {
      return canonique(JSON.parse(texte));
    } catch {
      return texte;
    }
  };
  if (!lus.size) return undefined;
  if (lus.size === 1) return empreinte(contenu([...lus.values()][0]));
  return empreinte(Object.fromEntries([...lus].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, contenu(v)])));
}

// ------------------------------------------------------------------ capacités

/** Capacités d'exécution connues d'un modèle defar-modele/2 (rubrique capabilities), hors capacités d'éléments non traduits ; à ne pas confondre avec les capacités que le projet active (docs/conception-capacites.md). */
export const CAPACITES_D_EXECUTION = ['actions/1', 'changes/1', 'dataScope/1', 'delegation/1', 'documentRows/1', 'documents/1', 'excludedApprovers/1', 'exports/1', 'expressions/2', 'import/1', 'maxItems/1', 'organization/1', 'sequences/1', 'services/1', 'settings/1', 'stepDurations/1', 'systemTransitions/1', 'timers/1'];

/**
 * Capacités requises par un modèle résolu (section 5.2), triées : timers/1, services/1,
 * systemTransitions/1, settings/1 (un paramètre applicatif déclaré, docs/conception-parametres.md), documents/1
 * (un document, un spécimen renderOnly ou une action produce, docs/conception-documents.md, décision 19), sequences/1
 * (une référence séquentielle : propriété sequence d'un attribut ou action assign, même décision),
 * excludedApprovers/1 (un circuit qui écarte des personnes, docs/conception-exclusion-approbateurs.md, décision 11),
 * delegation/1 (un circuit qui admet un remplaçant, docs/conception-remplacements.md, D14),
 * exports/1 (un bouton d'export qui désigne son tableau par target, docs/conception-rapports.md, décision R1),
 * maxItems/1 (une composition à nombre de lignes borné) et documentRows/1 (un document à lignes répétées), même document,
 * décision R7,
 * actions/1 (une action, ce qui la lance ou un abonnement blocking, docs/conception-actions-metier.md),
 * changes/1 (une entité suivie par behaviors.history, docs/conception-journal-probant.md, J2),
 * stepDurations/1 (un composant agrégé de source « steps », même document, décision R6),
 * expressions/2 (un des huit mots measure, self, workingDays, startOf, endOf, datePart, unique, normalize,
 * docs/conception-regles-avancees.md, section 6),
 * organization/1 (un rôle de module réservé à une structure par for, docs/conception-cloisonnement.md,
 * décision 11), dataScope/1 avec organization/1 (une entité cloisonnée par behaviors.dataScope, ou un rôle qui
 * porte scope), element:<module fournisseur>:<type>/<version>.
 */
export function capacitesRequises(modele) {
  const requises = new Set();
  if (Object.values(modele.moduleRoles ?? {}).some((r) => r.for)) requises.add('organization/1');
  // dataScope/1 requiert organization/1 (décision 11) : une entité cloisonnée ou un rôle qui porte une portée.
  if (Object.values(modele.entities ?? {}).some((e) => e.behaviors?.dataScope) || Object.values(modele.moduleRoles ?? {}).some((r) => r.scope !== undefined)) {
    requises.add('dataScope/1');
    requises.add('organization/1');
  }
  // changes/1 : un socle qui ignorerait history perdrait la trace en silence.
  if (Object.values(modele.entities ?? {}).some((e) => e.behaviors?.history)) requises.add('changes/1');
  if (modele.timers?.length) requises.add('timers/1');
  if (Object.keys(modele.settings ?? {}).length) requises.add('settings/1');
  // documents/1 (docs/conception-documents.md, décision 19) : un document, un spécimen renderOnly ou une action produce.
  if (Object.keys(modele.documents ?? {}).length
    || Object.values(modele.entities ?? {}).some((e) => Object.values(e.members ?? {}).some((m) => m.renderOnly))
    || (modele.workflows ?? []).some((w) => w.transitions.some((t) => (t.onComplete ?? []).some((a) => a.produce)))) requises.add('documents/1');
  // sequences/1 (docs/conception-documents.md, décision 19) : une propriété sequence ou une action assign.
  if (Object.values(modele.entities ?? {}).some((e) => Object.values(e.members ?? {}).some((m) => m.sequence))
    || (modele.workflows ?? []).some((w) => w.transitions.some((t) => (t.onComplete ?? []).some((a) => a.assign !== undefined)))) requises.add('sequences/1');
  // excludedApprovers/1 : un socle qui ignorerait l'option laisserait approuver une personne écartée.
  if ((modele.workflows ?? []).some((w) => Object.values(w.approvals ?? {}).some((c) => c.excludeApprovers))) requises.add('excludedApprovers/1');
  // delegation/1 : un socle qui ignorerait l'option n'ouvrirait la demande à aucun remplaçant.
  if ((modele.workflows ?? []).some((w) => Object.values(w.approvals ?? {}).some((c) => c.delegation))) requises.add('delegation/1');
  // exports/1 : un socle qui ignorerait target exporterait le tableau principal à la place du tableau désigné.
  if (Object.values(modele.screens ?? {}).some((s) => designeUnTableauAExporter(s.content))) requises.add('exports/1');
  // stepDurations/1 : un socle qui ignorerait source compterait les enregistrements à la place des étapes.
  if (Object.values(modele.screens ?? {}).some((s) => calculeDesDelais(s.content))) requises.add('stepDurations/1');
  // expressions/2 : un socle qui ignorerait ces mots ne saurait pas évaluer les règles qui les emploient.
  if (motsDuModele(modele).length) requises.add(CAPACITE_DES_MOTS);
  // maxItems/1 et documentRows/1 : un socle qui les ignorerait accepterait trop de lignes, ou n'en écrirait aucune.
  if (Object.values(modele.entities ?? {}).some((e) => Object.values(e.members ?? {}).some((m) => m.maxItems !== undefined))) requises.add('maxItems/1');
  if (Object.values(modele.documents ?? {}).some((d) => d.rows)) requises.add('documentRows/1');
  // actions/1 et, pour une recherche qui remonte l'organigramme, organization/1 (docs/conception-actions-metier.md, A6).
  const actions = Object.values(modele.actions ?? {});
  if (actions.length) requises.add('actions/1');
  if (actions.some((a) => a.steps.some((e) => e.find?.upward))) requises.add('organization/1');
  // import/1 (docs/conception-reprise.md, décision 19) : une reprise de données déclarée.
  if (Object.keys(modele.imports ?? {}).length) requises.add('import/1');
  const reactions = (modele.subscriptions ?? []).map((a) => a.reaction ?? {});
  if (Object.keys(modele.services ?? {}).length || reactions.some((r) => r.callService)) requises.add('services/1');
  if (reactions.some((r) => r.transition !== undefined) || (modele.workflows ?? []).some((w) => w.transitions.some((t) => t.system))) requises.add('systemTransitions/1');
  for (const e of modele.elements ?? []) if (e.provider && e.version) requises.add(`element:${e.provider}:${e.type}/${e.version}`);
  return [...requises].sort();
}

// ------------------------------------------------------------------ sous-ensemble de JSON Schema

const FORMATS = {
  date: /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/,
  'date-time': /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$/,
};

/** La date AAAA-MM-JJ existe-t-elle au calendrier (2027-02-30 n'existe pas) ? */
const dateCivile = (texte) => {
  const [a, m, j] = texte.split('-').map(Number);
  const d = new Date(0);
  d.setUTCFullYear(a, m - 1, j); // Date.UTC lirait l'an 99 comme 1999
  return d.getUTCFullYear() === a && d.getUTCMonth() === m - 1 && d.getUTCDate() === j;
};

/** Types JSON d'une valeur au sens du sous-ensemble (integer admet 1.0). */
function typesDeLaValeur(v) {
  if (v === null) return ['null'];
  if (Array.isArray(v)) return ['array'];
  if (typeof v === 'number') return Number.isInteger(v) ? ['integer', 'number'] : ['number'];
  return [typeof v];
}

/**
 * Contrôle d'une valeur contre un schéma du sous-ensemble normalisé des services (section 8.2, sans $ref) :
 * type, properties, required, additionalProperties, enum, items, format (date, date-time), minimum,
 * maximum, minLength et maxLength (en points de code), pattern (sémantique ECMAScript).
 * Rend la liste des problèmes, en français (vide si la valeur est conforme).
 */
export function conformeAuSchema(valeur, schema, lieu = '') {
  const problemes = [];
  if (!schema || typeof schema !== 'object') return problemes;
  const ici = lieu || 'valeur';
  if (schema.type !== undefined) {
    const admis = [schema.type].flat();
    if (!typesDeLaValeur(valeur).some((t) => admis.includes(t))) {
      problemes.push(`${ici} : type ${typesDeLaValeur(valeur)[0]}, attendu ${admis.join(' ou ')}`);
      return problemes;
    }
  }
  if (schema.enum && !schema.enum.some((e) => canonique(e) === canonique(valeur))) problemes.push(`${ici} : valeur hors de l'énumération (${schema.enum.join(', ')})`);
  if (typeof valeur === 'string') {
    const longueur = [...valeur].length;
    if (schema.minLength !== undefined && longueur < schema.minLength) problemes.push(`${ici} : au moins ${schema.minLength} caractère(s)`);
    if (schema.maxLength !== undefined && longueur > schema.maxLength) problemes.push(`${ici} : au plus ${schema.maxLength} caractère(s)`);
    if (schema.pattern !== undefined && !new RegExp(schema.pattern, 'u').test(valeur)) problemes.push(`${ici} : ne respecte pas le motif ${schema.pattern}`);
    if (FORMATS[schema.format] && !(FORMATS[schema.format].test(valeur) && dateCivile(valeur.slice(0, 10)))) problemes.push(`${ici} : format ${schema.format} attendu`);
  }
  if (typeof valeur === 'number') {
    if (schema.minimum !== undefined && valeur < schema.minimum) problemes.push(`${ici} : au moins ${schema.minimum}`);
    if (schema.maximum !== undefined && valeur > schema.maximum) problemes.push(`${ici} : au plus ${schema.maximum}`);
  }
  if (Array.isArray(valeur) && schema.items) valeur.forEach((v, i) => problemes.push(...conformeAuSchema(v, schema.items, `${lieu}/${i}`)));
  if (estObjet(valeur)) {
    for (const r of schema.required ?? []) if (!Object.hasOwn(valeur, r)) problemes.push(`${lieu}/${r} : obligatoire`);
    for (const [k, v] of Object.entries(valeur)) {
      if (schema.properties && Object.hasOwn(schema.properties, k)) problemes.push(...conformeAuSchema(v, schema.properties[k], `${lieu}/${k}`));
      else if (schema.additionalProperties === false) problemes.push(`${lieu}/${k} : propriété non prévue`);
      else if (estObjet(schema.additionalProperties)) problemes.push(...conformeAuSchema(v, schema.additionalProperties, `${lieu}/${k}`));
    }
  }
  return problemes;
}

// ------------------------------------------------------------------ motifs (pattern) des services

// Copie du contrôle du module integrations (examples/catalogue/integrations/lib/contrat.js, qui ne peut
// dépendre que de son module) : le noyau contrôle ainsi les motifs de tout service produit par un
// traducteur et le moteur ceux d'un modèle résolu (point douteux 18 de docs/conception-primitives.md).
// Les deux mises en œuvre rejouent les mêmes vecteurs (tests/vecteurs/services.json, « motifs »).
/**
 * Le motif appartient-il au sous-ensemble sans retour arrière ? Classes de caractères, ancres,
 * quantificateurs ?, *, +, {n}, {n,}, {n,m} sur un caractère ou une classe, alternance au
 * premier niveau ; pas de groupe, de référence arrière, d'assertion ni de quantificateur paresseux.
 * Au plus un quantificateur variable (?, *, +, {n,}, {n,m} avec m > n) par alternative, et une
 * alternative qui en a un commence par ^ : deux atomes variables qui se recouvrent (^\d*\d*$)
 * coûtent O(n^k) en retour arrière, et un atome variable sans ancre de début (\d+$) O(n²), le
 * moteur reprenant à chaque position. Ainsi borné, un motif s'évalue en temps linéaire.
 */
export function motifAdmis(motif) {
  if (typeof motif !== 'string') return false;
  try {
    new RegExp(motif, 'u'); // eslint-disable-line no-new
  } catch {
    return false;
  }
  const SYNTAXE = '^$\\.*+?()[]{}|/-';
  const CLASSES = 'dDwWsS';
  const CONTROLES = 'tnrfv';
  let i = 0;
  const n = motif.length;
  const echappement = (dansClasse) => {
    const c = motif[i + 1];
    if (c === undefined) return false;
    if (CLASSES.includes(c) || CONTROLES.includes(c) || SYNTAXE.includes(c)) { i += 2; return true; }
    // Un seul caractère désigné par son code, ou une propriété Unicode (\p{L}).
    const code = /^\\(u[0-9A-Fa-f]{4}|u\{[0-9A-Fa-f]{1,6}\}|x[0-9A-Fa-f]{2}|[pP]\{[A-Za-z_=]+\})/.exec(motif.slice(i));
    if (code) { i += code[0].length; return true; }
    return false; // références arrière, \b, \B…
  };
  const classe = () => {
    i += 1; // [
    if (motif[i] === '^') i += 1;
    let elements = 0;
    while (i < n && motif[i] !== ']') {
      if (motif[i] === '\\') { if (!echappement(true)) return false; } else if (motif[i] === '[') return false; else i += 1;
      elements += 1;
    }
    if (motif[i] !== ']' || elements === 0) return false;
    i += 1;
    return true;
  };
  let variables = 0; // quantificateurs variables de l'alternative en cours
  const quantificateur = () => {
    const c = motif[i];
    if (c === '?' || c === '*' || c === '+') { i += 1; variables += 1; }
    else if (c === '{') {
      const m = /^\{(\d+)(,(\d*))?\}/.exec(motif.slice(i));
      if (!m) return false;
      if (m[3] !== undefined && m[3] !== '' && Number(m[3]) < Number(m[1])) return false;
      if (m[2] !== undefined && (m[3] === '' || Number(m[3]) > Number(m[1]))) variables += 1;
      i += m[0].length;
    } else return true;
    // Pas de quantificateur paresseux ni de quantificateur empilé.
    return !['?', '*', '+', '{'].includes(motif[i]);
  };
  while (i <= n) {
    // Une alternative : ^? terme* $?
    const ancree = motif[i] === '^';
    if (ancree) i += 1;
    variables = 0;
    while (i < n && motif[i] !== '|' && !(motif[i] === '$' && (i + 1 === n || motif[i + 1] === '|'))) {
      const c = motif[i];
      if (c === '\\') { if (!echappement(false)) return false; }
      else if (c === '[') { if (!classe()) return false; }
      else if ('()]{}*+?^$|'.includes(c)) return false;
      else i += 1;
      if (!quantificateur()) return false;
    }
    if (variables > 1 || (variables === 1 && !ancree)) return false;
    if (motif[i] === '$') i += 1;
    if (i >= n) return true;
    if (motif[i] !== '|') return false;
    i += 1;
  }
  return true;
}

/** Motifs (pattern) d'un schéma normalisé du sous-ensemble, à toute profondeur. */
export function motifsDuSchema(schema, motifs = []) {
  if (!estObjet(schema)) return motifs;
  if (schema.pattern !== undefined) motifs.push(schema.pattern);
  for (const s of Object.values(schema.properties ?? {})) motifsDuSchema(s, motifs);
  motifsDuSchema(schema.items, motifs);
  motifsDuSchema(schema.additionalProperties, motifs);
  return motifs;
}

/** Motifs hors du sous-ensemble dans les opérations de services résolus ({ id: service }). */
export function motifsRefuses(services) {
  const refuses = [];
  for (const [id, service] of Object.entries(services ?? {})) {
    for (const [nom, op] of Object.entries(service.operations ?? {})) {
      const schemas = [op.body, op.response?.schema, ...(op.pathParams ?? []).map((p) => p.schema), ...(op.queryParams ?? []).map((p) => p.schema)];
      for (const motif of schemas.flatMap((x) => motifsDuSchema(x))) if (!motifAdmis(motif)) refuses.push(`${id} ${nom} : ${motif}`);
    }
  }
  return refuses;
}
