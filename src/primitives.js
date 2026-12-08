// Primitives d'exécution produites par les traducteurs des types d'éléments (minuteurs, services,
// abonnements ; docs/conception-primitives.md, sections 5 et 6) : outils partagés par le validateur
// et la résolution — JSON canonique, empreintes, gel en profondeur, réécritures des références
// (qualification par le module), contexte et appel vérifié d'un traducteur, nom des variables de
// configuration d'un service, version d'un élément typé.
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
 * (appels de règles et rôles) et des paramètres d'un appel de règle. Mêmes fonctions pour la résolution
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
    return { probleme: { code: 'traduction-en-echec', message: `le traducteur a échoué : ${e.message}` } };
  }
  let seconde;
  try {
    seconde = traducteur(copieGelee(element), creerContexte(new Map()));
  } catch (e) {
    return { probleme: { code: 'traduction-instable', message: `le traducteur a réussi puis échoué sur la même entrée : ${e.message}` } };
  }
  if (canonique(premiere) !== canonique(seconde)) {
    return { probleme: { code: 'traduction-instable', message: 'le traducteur rend deux sorties différentes pour la même entrée (date, hasard ou état gardé ?)' } };
  }
  let sortie;
  try {
    sortie = premiere === undefined ? undefined : JSON.parse(JSON.stringify(premiere));
  } catch (e) {
    return { probleme: { code: 'traduction-invalide', message: `la sortie du traducteur n'est pas du JSON : ${e.message}` } };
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

/** Capacités connues d'un modèle defar-modele/2, hors capacités d'éléments non traduits. */
export const CAPACITES = ['services/1', 'systemTransitions/1', 'timers/1'];

/**
 * Capacités requises par un modèle résolu (section 5.2), triées : timers/1, services/1,
 * systemTransitions/1, element:<module fournisseur>:<type>/<version>.
 */
export function capacitesRequises(modele) {
  const requises = new Set();
  if (modele.timers?.length) requises.add('timers/1');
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
    if (FORMATS[schema.format] && !FORMATS[schema.format].test(valeur)) problemes.push(`${ici} : format ${schema.format} attendu`);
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
