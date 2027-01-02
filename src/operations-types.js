// Opérations typées apportées par les types d'éléments (docs/conception-primitives.md, sections 14.3 et 15 ;
// docs/types-elements.md, « Opérations et migrations ») : un module du catalogue déclare, pour un type, un
// module JavaScript d'opérations (`elementTypes.<type>.operations`) et des migrations
// (`elementTypes.<type>.migrations`). L'outillage les charge ici, comme le validateur et le traducteur
// (src/types.js : code des seuls modules du catalogue, chemins confinés au dossier du module), puis :
//  - les expose à l'assistant sous le nom `<type>.<opération>` (src/assistant/outils.js) ;
//  - les applique dans une proposition (src/edition.js) : élément chargé, `appliquer` (pure) appelée sur des
//    copies gelées, résultat contrôlé par le schéma du type, écrit avec les seuls fichiers qu'il cite ;
//  - applique les migrations d'un type par l'opération tracée `migrerElements` ;
//  - prête le résumé en phrase du type (`resumer`) à la comparaison et au studio.
//
// Table des opérations et capacités (docs/conception-capacites.md, décision 6). La table est celle des types
// **disponibles** : tous les modules du dossier du catalogue, déclarés ou non par le projet. Le schéma des
// opérations offert à l'assistant n'est donc pas filtré par ce que le projet déclare ; c'est l'application d'une
// opération qui échoue (module-du-type-non-declare) si le module fournisseur n'est pas déclaré dans l'état
// cumulé de la proposition (manifeste et dépendances du module), en nommant l'opération qui le déclare
// (remedeDeclaration) : activerCapacite pour une capacité que le manifeste ne déclare pas, ajouterDependance
// pour un module déclaré mais absent des dépendances du module, ou pour un module de contenu. Une proposition
// peut ainsi activer la capacité puis utiliser l'opération de son type, ligne après ligne.
//
// Noms stables (relecture de l'étape 8) : une opération s'appelle toujours « type.operation », quel que soit le
// contenu du catalogue ; ajouter au catalogue un module que le projet n'utilise pas ne renomme rien. Le nom court
// est résolu à l'application par la dépendance déclarée du module visé (comme typeVuDuModule) ; « module:type.op »
// est accepté en plus pour lever une ambiguïté, qui n'est un refus (operation-ambigue) que si le module visé
// déclare lui-même deux fournisseurs du type.
//
// Chargement asynchrone (import du code), usage synchrone : `chargerTableDesTypes(catalogue)` charge la table du
// dossier, et la recharge quand le catalogue a changé (signature des module.json et des fichiers de code et de
// schéma qu'ils désignent, relue à chaque appel) ; `tableDesTypes(catalogue)` rend sans attendre la dernière
// table chargée (table vide si aucune ne l'a été : seules les opérations du noyau sont alors connues).
import * as disque from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ajvPartage } from './schemas.js';
import { confiner } from './types.js';
import { copieGelee, empreinte, geler, messageDe, versionDeLElement } from './primitives.js';
import { lireDocument } from './yaml.js';

/** Erreur d'une opération de type ou d'une migration ; `code` est repris par l'ErreurEdition. */
export class ErreurOperation extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ErreurOperation';
    this.code = code;
  }
}
const echec = (code, message) => { throw new ErreurOperation(code, message); };
/** Copie JSON d'une valeur rendue par le code d'un type (ordre des clés gardé, fonctions et undefined retirés). */
const jsonPur = (valeur) => JSON.parse(JSON.stringify(valeur ?? null));

const KEBAB = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const NOM_OPERATION = /^[a-z][A-Za-z0-9]*$/;
/** Fichiers d'une fonctionnalité qui ne sont jamais un élément typé créé par une opération de type. */
export const NOMS_RESERVES = new Set(['feature', 'rules', 'actions', 'scenarios', 'subscriptions', 'workflow']);
/** Paramètres posés par le noyau autour de ceux d'une opération de type : un type ne les redéfinit pas. */
const PARAMETRES_DU_NOYAU = ['op', 'module', 'element', 'fonctionnalite', 'pourquoi', 'hypothese'];
const TABLE_VIDE = Object.freeze({ catalogue: null, types: new Map(), operations: new Map(), parNom: new Map(), modules: new Map(), anomalies: [] });

const tables = new Map(); // dossier réel du catalogue → { signature, promesse }
const pretes = new Map(); // dossier réel du catalogue → dernière table chargée
const schemasDeLaTable = new Map(); // $id → JSON du schéma ajouté par la table à l'instance Ajv partagée

const reel = (dossier) => {
  try { return disque.realpathSync(dossier); } catch { return null; }
};

/** Table déjà chargée pour ce dossier de catalogue (sinon une table vide). */
export function tableDesTypes(catalogue) {
  if (!catalogue) return TABLE_VIDE;
  return pretes.get(reel(catalogue)) ?? TABLE_VIDE;
}

/**
 * Charge les opérations et migrations des types de tous les modules du dossier du catalogue, et les recharge
 * quand le catalogue a changé depuis le dernier chargement. Rend la table { catalogue, types, operations,
 * parNom, anomalies } :
 *  - types : Map « module:type » → { module, type, label, version, schemaId, operations, resumer, migrations } ;
 *  - operations : Map « module:type.operation » → { nom (« job.planifier »), qualifie, module, type, cle, label,
 *    description, cree, parametres, obligatoires, appliquer } ;
 *  - parNom : Map « type.operation » → définitions de ce nom (plusieurs si des modules fournissent un type homonyme) ;
 *  - modules : Map nom → { version, label, activation (bloc activation ou null) } de chaque module du dossier ;
 *  - anomalies : [{ module, type, message }] (code illisible, opération ou paramètres mal formés), sans effet sur le reste.
 */
export function chargerTableDesTypes(catalogue) {
  if (!catalogue) return Promise.resolve(TABLE_VIDE);
  const cle = reel(catalogue);
  if (!cle) return Promise.resolve(TABLE_VIDE);
  const signature = signatureDuCatalogue(cle);
  const connue = tables.get(cle);
  if (connue?.signature === signature) return connue.promesse;
  const promesse = construireTable(cle).then((t) => {
    if (tables.get(cle)?.promesse === promesse) pretes.set(cle, t);
    return t;
  });
  tables.set(cle, { signature, promesse });
  return promesse;
}

/** Empreinte de ce que lit la table : chaque module.json, et taille et date des fichiers qu'il désigne. */
function signatureDuCatalogue(catalogue) {
  const parties = [];
  let dossiers = [];
  try { dossiers = disque.readdirSync(catalogue).sort(); } catch { return ''; }
  for (const nomDossier of dossiers) {
    const dossier = join(catalogue, nomDossier);
    let texte;
    try { texte = disque.readFileSync(join(dossier, 'module.json'), 'utf8'); } catch { continue; }
    parties.push(nomDossier, texte);
    let module;
    try { module = JSON.parse(texte); } catch { continue; }
    for (const def of Object.values(module?.elementTypes ?? {})) {
      for (const relatif of [def?.schema, def?.operations, ...Object.values(def?.migrations ?? {})]) {
        if (typeof relatif !== 'string') continue;
        try {
          const st = disque.statSync(join(dossier, relatif));
          parties.push(`${relatif}:${st.size}:${st.mtimeMs}`);
        } catch { parties.push(`${relatif}:absent`); }
      }
    }
  }
  return empreinte(parties.join('\n'));
}

async function importer(chemin) {
  // Le cache des modules ECMAScript est par adresse : la date et la taille du fichier en font partie, pour
  // qu'un code modifié dans le catalogue soit relu au rechargement de la table.
  const st = disque.statSync(chemin);
  const mod = await import(`${pathToFileURL(chemin).href}?v=${st.size}-${st.mtimeMs}`);
  return mod.default;
}

/** Message d'erreur des paramètres d'une opération de type, ou null s'ils sont bien formés. */
function defautDesParametres(def, nom) {
  if (!def.parametres || typeof def.parametres !== 'object' || Array.isArray(def.parametres)) return 'paramètres invalides : « parametres » doit être un objet { nom: schéma JSON }';
  const redefinis = Object.keys(def.parametres).filter((p) => PARAMETRES_DU_NOYAU.includes(p));
  if (redefinis.length) return `paramètres invalides : ${redefinis.map((p) => `« ${p} »`).join(', ')} est posé par le noyau`;
  if (!Array.isArray(def.obligatoires) || def.obligatoires.some((o) => typeof o !== 'string')) return 'paramètres invalides : « obligatoires » doit être une liste de noms';
  try {
    const Ajv = ajvPartage().constructor;
    new Ajv({ strict: false, allErrors: true }).compile(schemaDeLOperation({ ...def, nom }));
  } catch (e) {
    return `paramètres invalides (schéma JSON) : ${messageDe(e)}`;
  }
  return null;
}

async function construireTable(catalogue) {
  const table = { catalogue, types: new Map(), operations: new Map(), parNom: new Map(), modules: new Map(), anomalies: [] };
  const ajv = ajvPartage();
  for (const nomDossier of disque.readdirSync(catalogue).sort()) {
    const dossier = join(catalogue, nomDossier);
    let module;
    try {
      module = JSON.parse(disque.readFileSync(join(dossier, 'module.json'), 'utf8'));
    } catch {
      continue;
    }
    const nomModule = module.name ?? nomDossier;
    // Descripteur du module, pour nommer l'opération qui le déclare (activerCapacite pour une capacité).
    table.modules.set(nomModule, { version: typeof module.version === 'string' ? module.version : null, label: module.label ?? null, activation: module.activation ?? null });
    for (const [type, def] of Object.entries(module.elementTypes ?? {})) {
      const signaler = (message) => table.anomalies.push({ module: nomModule, type, message });
      const version = def.version ?? 1;
      let schema;
      try {
        schema = JSON.parse(disque.readFileSync(join(dossier, def.schema), 'utf8'));
      } catch (e) {
        signaler(`schéma illisible : ${messageDe(e)}`);
        continue;
      }
      const schemaId = schema.$id ?? `https://fabrique.local/types/${nomModule}/${type}/v${version}.json`;
      const contenu = JSON.stringify({ ...schema, $id: schemaId });
      if (schemasDeLaTable.has(schemaId) && schemasDeLaTable.get(schemaId) !== contenu) ajv.removeSchema(schemaId); // schéma changé dans le catalogue
      schemasDeLaTable.set(schemaId, contenu);
      if (!ajv.getSchema(schemaId)) {
        try { ajv.addSchema({ ...schema, $id: schemaId }); ajv.getSchema(schemaId); } catch (e) { ajv.removeSchema(schemaId); signaler(`schéma invalide : ${messageDe(e)}`); continue; }
      }
      const entree = { module: nomModule, type, label: def.label ?? type, version, schemaId, operations: {}, resumer: null, migrations: {} };
      if (def.operations !== undefined) {
        const { chemin } = confiner(dossier, def.operations);
        if (!chemin) signaler(`opérations introuvables ou hors du module : ${def.operations}`);
        else {
          try {
            const ops = await importer(chemin);
            if (!ops || typeof ops !== 'object') throw new Error('le module doit exporter par défaut un objet { <opération>: { label, parametres, appliquer }, resumer? }');
            if (ops.resumer !== undefined && typeof ops.resumer !== 'function') throw new Error('resumer doit être une fonction');
            entree.resumer = ops.resumer ?? null;
            for (const [nom, op] of Object.entries(ops)) {
              if (nom === 'resumer') continue;
              if (!NOM_OPERATION.test(nom) || !op || typeof op.appliquer !== 'function' || typeof op.label !== 'string') {
                signaler(`opération « ${nom} » mal formée (nom en camelCase, label, appliquer)`);
                continue;
              }
              const def = {
                label: op.label, description: op.description ?? null, cree: op.cree === true,
                parametres: op.parametres ?? {}, obligatoires: op.obligatoires ?? [], appliquer: op.appliquer,
              };
              // Paramètres compilables (le schéma part tel quel vers l'API et le serveur MCP) et qui ne
              // redéfinissent pas ceux du noyau ; sinon l'opération est écartée, comme une opération mal formée.
              const defaut = defautDesParametres(def, `${type}.${nom}`);
              if (defaut) { signaler(`opération « ${nom} » écartée, ${defaut}`); continue; }
              entree.operations[nom] = def;
            }
          } catch (e) {
            signaler(`opérations inutilisables : ${messageDe(e)}`);
          }
        }
      }
      for (const [v, relatif] of Object.entries(def.migrations ?? {})) {
        const { chemin } = confiner(dossier, relatif);
        if (!chemin) { signaler(`migration ${v} introuvable ou hors du module : ${relatif}`); continue; }
        try {
          const f = await importer(chemin);
          if (typeof f !== 'function') throw new Error('le module doit exporter une fonction par défaut');
          entree.migrations[v] = f;
        } catch (e) {
          signaler(`migration ${v} inutilisable : ${messageDe(e)}`);
        }
      }
      table.types.set(`${nomModule}:${type}`, entree);
    }
  }
  // Noms des opérations : « type.operation » toujours ; « module:type.operation » pour lever une ambiguïté.
  for (const t of table.types.values()) {
    for (const [op, def] of Object.entries(t.operations)) {
      const nom = `${t.type}.${op}`;
      const qualifie = `${t.module}:${nom}`;
      const entree = { nom, qualifie, module: t.module, type: t.type, cle: `${t.module}:${t.type}`, operation: op, ...def };
      table.operations.set(qualifie, entree);
      table.parNom.set(nom, [...(table.parNom.get(nom) ?? []), entree]);
    }
  }
  return table;
}

// ------------------------------------------------------------------ lecture de l'espace

const fichiersDuModule = (espace, module) => {
  const prefixe = `modules/${module}/features/`;
  return [...espace.fichiers].filter(([f]) => f.startsWith(prefixe) && /^[^/]+\/[^/]+\.json$/.test(f.slice(prefixe.length)));
};

/** Le module fournisseur est-il déclaré par le module consommateur (manifeste et dépendance) ? */
export function moduleDeclare(espace, consommateur, fournisseur) {
  const app = espace.fichiers.get('app.json');
  const desc = espace.fichiers.get(`modules/${consommateur}/module.json`);
  return (app?.modules?.catalog ?? []).some((c) => c?.name === fournisseur) && (desc?.dependsOn ?? []).some((d) => d?.module === fournisseur);
}

/**
 * Type d'un élément vu depuis un module consommateur : parmi les types disponibles de ce nom, celui d'un module
 * dont il dépend, sinon le seul disponible ; null s'il n'y en a pas (ou plusieurs, sans dépendance).
 */
export function typeVuDuModule(table, espace, module, type) {
  const candidats = [...table.types.values()].filter((t) => t.type === type);
  const declares = candidats.filter((t) => moduleDeclare(espace, module, t.module));
  if (declares.length === 1) return declares[0];
  return candidats.length === 1 ? candidats[0] : null;
}

/** Définitions d'opération de type qu'un nom désigne : « module:type.op » (une) ou « type.op » (toutes). */
export function definitionsDeLOperation(table, nom) {
  if (typeof nom !== 'string' || !nom.includes('.')) return [];
  if (nom.includes(':')) return table.operations.has(nom) ? [table.operations.get(nom)] : [];
  return table.parNom.get(nom) ?? [];
}

/**
 * Définition de l'opération de type à appliquer, résolue dans l'état courant de l'espace : le nom qualifié
 * désigne la sienne ; un nom court, la seule qui porte ce nom, sinon celle du module fournisseur que le module
 * visé déclare. Rend null pour un nom inconnu ; refuse (operation-ambigue) si le module visé déclare deux
 * fournisseurs, (module-du-type-non-declare) s'il n'en déclare aucun parmi plusieurs.
 */
export function operationDeType(table, espace, operation) {
  const defs = definitionsDeLOperation(table, operation?.op);
  if (defs.length <= 1) return defs[0] ?? null;
  const declares = defs.filter((d) => moduleDeclare(espace, operation.module, d.module));
  if (declares.length === 1) return declares[0];
  const noms = defs.map((d) => `« ${d.qualifie} »`).join(', ');
  if (declares.length > 1) echec('operation-ambigue', `le module « ${operation.module} » déclare plusieurs modules qui fournissent le type « ${defs[0].type} » : précisez l'opération par son nom qualifié (${noms})`);
  echec('module-du-type-non-declare', `le type « ${defs[0].type} » est fourni par les modules du catalogue ${defs.map((d) => `« ${d.module} »`).join(', ')}, que le module « ${operation.module} » ne déclare pas : déclarez-en un d'abord, dans la même proposition (${defs.map((d) => remedeDeclaration(table, espace, operation.module, d.module, d.type)).join(' ; ou ')})`);
  return null;
}

/**
 * L'opération qui déclare le module fournisseur d'un type pour un module consommateur (décision 6 de
 * docs/conception-capacites.md) : activerCapacite si le fournisseur est une capacité (bloc activation) que le
 * manifeste ne déclare pas ; ajouterDependance s'il est déclaré mais absent des dépendances du module, ou si
 * c'est un module de contenu. Les paramètres sont donnés, version proposée comprise (« ^majeure.mineure »).
 */
export function remedeDeclaration(table, espace, consommateur, fournisseur, type) {
  const app = espace.fichiers.get('app.json');
  const declare = (app?.modules?.catalog ?? []).some((c) => c?.name === fournisseur);
  const m = table.modules?.get(fournisseur);
  const contrainte = m?.version ? `^${m.version.split('.').slice(0, 2).join('.')}` : null;
  const version = contrainte ? `, version « ${contrainte} »` : '';
  if (!declare && m?.activation) return `activerCapacite, capacité « ${fournisseur} » (${m.activation.label}), module « ${consommateur} »${version}`;
  if (declare) return `ajouterDependance, module « ${consommateur} », dependance « ${fournisseur} », utilise ["elementTypes.${type}"]`;
  return `ajouterDependance, module « ${consommateur} », dependance « ${fournisseur} »${version}, utilise ["elementTypes.${type}"]`;
}

const regleDuModule = (espace, module) => Object.assign({}, ...fichiersDuModule(espace, module)
  .filter(([f]) => f.endsWith('/rules.json')).map(([, d]) => d?.rules ?? {}));

/** Contexte prêté au code d'un type (opération, résumé) : lectures du module consommateur, gelées. */
export function contexteDuType(espace, module, extra = {}) {
  const app = espace.fichiers.get('app.json');
  return {
    module,
    domaine: copieGelee(espace.fichiers.get(`modules/${module}/domain.json`) ?? { entities: {} }),
    evenements: copieGelee(espace.fichiers.get(`modules/${module}/events.json`)?.events ?? {}),
    regles: copieGelee(regleDuModule(espace, module)),
    fuseau: app?.locale?.timezone ?? null,
    /** Texte d'un fichier annexe du module (contrat d'un service), chemin relatif au dossier du module. */
    lireFichier(chemin) {
      const rel = String(chemin).replaceAll('\\', '/').replace(/^\.\//, '');
      const doc = espace.fichiers.get(`modules/${module}/${rel}`);
      if (doc === undefined) throw new Error(`fichier « ${rel} » absent du module « ${module} »`);
      return JSON.stringify(doc);
    },
    /** Lit un texte JSON ou YAML (lecteur de l'outillage, src/yaml.js). */
    lireDocument,
    /** Empreinte « sha256:… » d'un texte (tel quel) ou d'une valeur JSON (canonique). */
    empreinte,
    erreur: echec,
    ...extra,
  };
}

// ------------------------------------------------------------------ application d'une opération de type

/** Schéma JSON des paramètres d'une opération de type (paramètres communs du noyau compris). */
export function schemaDeLOperation(def) {
  const proprietes = {
    module: { type: 'string', description: 'Module local qui porte l\'élément' },
    element: { type: 'string', description: 'Nom de l\'élément : nom de son fichier sans .json, en kebab-case (ex. classement, sirh)' },
    ...(def.cree ? { fonctionnalite: { type: 'string', description: 'Fonctionnalité du module où ranger l\'élément' } } : {}),
    ...def.parametres,
  };
  return { type: 'object', properties: proprietes, required: ['module', 'element', ...(def.cree ? ['fonctionnalite'] : []), ...def.obligatoires] };
}

const validateursParametres = new WeakMap();
function verifierParametres(def, operation) {
  if (!validateursParametres.has(def)) {
    const Ajv = ajvPartage().constructor;
    validateursParametres.set(def, new Ajv({ strict: false, allErrors: true }).compile(schemaDeLOperation(def)));
  }
  const valider = validateursParametres.get(def);
  const { op, pourquoi, hypothese, ...params } = operation;
  if (!valider(params)) {
    const messages = [...new Set(valider.errors.map((e) => (e.keyword === 'required' ? `paramètre manquant : « ${e.params.missingProperty} »` : `${e.instancePath ? `« ${e.instancePath.slice(1)} »` : 'opération'} : ${e.message}`)))];
    echec('parametres-invalides', `opération ${def.nom} mal formée : ${messages.join(' ; ')}`);
  }
  return params;
}

const messagesAjv = (erreurs) => [...new Set((erreurs ?? []).map((e) => `${e.instancePath || '/'} ${e.parentSchema?.message ?? e.message}`))].join(' ; ');

/** Fichiers de métadonnées d'un module qu'une opération de type n'écrit jamais. */
const RESERVES = /^(module|domain|roles|events|notifications)\.json$|^(features|data|implementations)\//;

/** Une chaîne de l'élément vaut-elle ce chemin (le fichier est « cité » par l'élément) ? */
function cite(valeur, chemin) {
  if (typeof valeur === 'string') return valeur === chemin;
  if (valeur && typeof valeur === 'object') return Object.values(valeur).some((v) => cite(v, chemin));
  return false;
}

/** Élément typé d'un module, cherché par son nom dans toutes ses fonctionnalités : [chemin, fonctionnalité, document] ou null. */
export function elementDuModule(espace, module, nom) {
  const trouve = fichiersDuModule(espace, module).find(([f]) => f.endsWith(`/${nom}.json`) && !/\/(feature|rules|actions|scenarios|subscriptions)\.json$/.test(f));
  return trouve ? [trouve[0], trouve[0].split('/')[3], trouve[1]] : null;
}

/**
 * Applique une opération de type en place sur l'espace (copie de travail d'appliquerOperations). Rend ce que
 * le journal garde : { type, element (chemin), fichiers, compteRendu }.
 */
export function appliquerOperationDeType(espace, def, operation, table) {
  const params = verifierParametres(def, operation);
  const { module, element: nom } = params;
  const desc = espace.fichiers.get(`modules/${module}/module.json`);
  if (!desc) echec('module-inconnu', `le module « ${module} » n'est pas un module local du projet`);
  if (!KEBAB.test(nom)) echec('nom-invalide', `le nom de l'élément « ${nom} » doit être en minuscules, chiffres et tirets (ex. classement) : c'est le nom de son fichier`);
  if (NOMS_RESERVES.has(nom)) echec('nom-reserve', `« ${nom} » est le nom d'un fichier réservé d'une fonctionnalité (${[...NOMS_RESERVES].map((n) => `${n}.json`).join(', ')}) : choisissez un autre nom pour l'élément`);
  const type = table.types.get(def.cle);
  if (!moduleDeclare(espace, module, def.module)) {
    echec('module-du-type-non-declare', `le type « ${def.type} » vient du module du catalogue « ${def.module} », que le module « ${module} » ne déclare pas : déclarez-le d'abord, dans la même proposition (${remedeDeclaration(table, espace, module, def.module, def.type)})`);
  }
  const existant = elementDuModule(espace, module, nom);
  let fonctionnalite;
  let avant = null;
  if (def.cree) {
    if (existant) echec('element-existant', `le module « ${module} » a déjà un élément « ${nom} » (fonctionnalité « ${existant[1]} ») : choisissez un autre nom, ou modifiez-le`);
    fonctionnalite = params.fonctionnalite;
    if (!(desc.features ?? []).includes(fonctionnalite)) echec('fonctionnalite-inconnue', `la fonctionnalité « ${fonctionnalite} » n'existe pas dans le module « ${module} »`);
    if (espace.fichiers.has(`modules/${module}/features/${fonctionnalite}/${nom}.json`)) echec('element-existant', `la fonctionnalité « ${fonctionnalite} » a déjà un fichier « ${nom}.json » : choisissez un autre nom`);
  } else {
    if (!existant) echec('element-inexistant', `le module « ${module} » n'a pas d'élément « ${nom} » de type « ${def.type} »`);
    [, fonctionnalite, avant] = existant;
    if (avant?.type !== def.type) echec('element-d-un-autre-type', `l'élément « ${nom} » du module « ${module} » est de type « ${avant?.type} », pas « ${def.type} »`);
    const v = versionDeLElement(avant, type);
    if (v.code) echec('element-perime', `« ${nom} » : ${v.message}`);
  }
  const ctx = contexteDuType(espace, module, { fonctionnalite, element: nom, type: def.type, version: type.version, schema: type.schemaId });
  let resultat;
  try {
    resultat = def.appliquer(avant === null ? null : copieGelee(avant), copieGelee(params), geler(ctx));
  } catch (e) {
    const code = typeof e?.code === 'string' && /^[a-z][a-z0-9-]*$/.test(e.code) ? e.code : 'operation-de-type-en-echec';
    echec(code, code === 'operation-de-type-en-echec' ? `l'opération ${def.nom} a échoué : ${messageDe(e)}` : messageDe(e));
  }
  if (resultat && typeof resultat.then === 'function') echec('operation-de-type-en-echec', `l'opération ${def.nom} doit être synchrone`);
  const enveloppe = resultat && typeof resultat === 'object' && Object.hasOwn(resultat, 'element') ? resultat : { element: resultat };
  let doc;
  try {
    doc = jsonPur(enveloppe.element ?? null);
  } catch (e) {
    echec('resultat-de-type-invalide', `l'opération ${def.nom} rend un élément qui n'est pas du JSON : ${messageDe(e)}`);
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) echec('resultat-de-type-invalide', `l'opération ${def.nom} doit rendre un élément (objet)`);
  // Ordre des clés : celui que rend l'opération ($schema en tête, posé par le noyau s'il manque).
  doc = { $schema: type.schemaId, ...doc };
  if (doc.type !== def.type) echec('resultat-de-type-invalide', `l'opération ${def.nom} doit rendre un élément de type « ${def.type} »`);
  const valider = ajvPartage().getSchema(type.schemaId);
  if (!valider(doc)) echec('resultat-de-type-invalide', `l'élément rendu par ${def.nom} n'est pas conforme au type « ${def.type} » : ${messagesAjv(valider.errors)}`);
  const fichiers = enveloppe.fichiers ?? {};
  if (!fichiers || typeof fichiers !== 'object' || Array.isArray(fichiers)) echec('resultat-de-type-invalide', `les fichiers rendus par ${def.nom} doivent être un objet { chemin: document }`);
  const chemin = `modules/${module}/features/${fonctionnalite}/${nom}.json`;
  for (const [rel, contenu] of Object.entries(fichiers)) {
    const sur = typeof rel === 'string' && rel.endsWith('.json') && !/[\\:\0]/.test(rel) && rel.split('/').every((s) => s && !s.startsWith('.')) && !RESERVES.test(rel);
    if (!sur || !cite(doc, rel)) echec('fichier-hors-element', `l'opération ${def.nom} ne peut écrire que les fichiers annexes du module que l'élément cite (« ${rel} » ne l'est pas)`);
    if (!contenu || typeof contenu !== 'object') echec('resultat-de-type-invalide', `le fichier « ${rel} » rendu par ${def.nom} doit être un document JSON`);
    // Le fichier d'un autre élément n'est jamais réécrit : ni cité par un autre fichier du module, ni présent
    // sans être cité par la version précédente de l'élément traité (relecture de l'étape 8).
    const autre = fichiersDuModule(espace, module).find(([f, d]) => f !== chemin && cite(d, rel));
    if (autre) echec('fichier-d-un-autre-element', `le fichier « ${rel} » est cité par « ${autre[0].slice(`modules/${module}/`.length)} » : l'opération ${def.nom} ne peut pas le réécrire pour l'élément « ${nom} »`);
    if (espace.fichiers.has(`modules/${module}/${rel}`) && !(avant && cite(avant, rel))) {
      echec('fichier-d-un-autre-element', `le fichier « ${rel} » existe déjà dans le module « ${module} » sans appartenir à l'élément « ${nom} » : l'opération ${def.nom} ne peut pas le remplacer`);
    }
  }
  espace.fichiers.set(chemin, doc);
  for (const [rel, contenu] of Object.entries(fichiers)) espace.fichiers.set(`modules/${module}/${rel}`, jsonPur(contenu));
  return {
    typeElement: def.cle, element: chemin, fichiers: Object.keys(fichiers).map((r) => `modules/${module}/${r}`),
    ...(Array.isArray(enveloppe.compteRendu) && enveloppe.compteRendu.length ? { compteRendu: enveloppe.compteRendu.map(String) } : {}),
  };
}

// ------------------------------------------------------------------ migrations (section 15)

/**
 * Migre les éléments d'un type, dans un module local, jusqu'à la version courante du type : chaque élément
 * d'une version antérieure passe par les migrations successives (pures, appelées sur des copies gelées), puis
 * prend le $schema de la version courante et doit lui être conforme. Rend ce que garde le journal :
 * { typeElement, migrations: [{ fichier, de, vers }] }.
 */
export function migrerElementsDuType(espace, table, { module, type: nomType }) {
  const desc = espace.fichiers.get(`modules/${module}/module.json`);
  if (!desc) echec('module-inconnu', `le module « ${module} » n'est pas un module local du projet`);
  const candidats = [...table.types.values()].filter((t) => t.type === nomType);
  if (!candidats.length) echec('type-inconnu', `aucun module du catalogue ne fournit le type « ${nomType} »`);
  const type = typeVuDuModule(table, espace, module, nomType);
  if (!type || !moduleDeclare(espace, module, type.module)) {
    const fournisseur = (type ?? candidats[0]).module;
    echec('module-du-type-non-declare', `le type « ${nomType} » vient du module du catalogue « ${fournisseur} », que le module « ${module} » ne déclare pas : déclarez-le d'abord (${remedeDeclaration(table, espace, module, fournisseur, nomType)})`);
  }
  const migrations = [];
  for (const [fichier, doc] of fichiersDuModule(espace, module)) {
    if (doc?.type !== nomType) continue;
    const v = versionDeLElement(doc, type);
    if (v.code !== 'type-element-perime') continue;
    const de = doc.$schema === undefined ? 1 : Number(/\/v(\d+)\.json$/.exec(doc.$schema)[1]);
    let courant = doc;
    for (let cible = de + 1; cible <= type.version; cible += 1) {
      const migrer = type.migrations[String(cible)];
      if (!migrer) echec('migration-manquante', `le type « ${nomType} » (module « ${type.module} ») n'a pas de migration vers sa version ${cible} : « ${fichier} » reste en version ${cible - 1}`);
      try {
        courant = jsonPur(migrer(copieGelee(courant)));
      } catch (e) {
        echec('migration-en-echec', `la migration de « ${fichier} » vers la version ${cible} du type « ${nomType} » a échoué : ${messageDe(e)}`);
      }
      if (!courant || typeof courant !== 'object' || Array.isArray(courant)) echec('migration-en-echec', `la migration vers la version ${cible} du type « ${nomType} » doit rendre un élément (objet)`);
    }
    const { $schema, ...reste } = courant;
    const migre = { $schema: type.schemaId, ...reste };
    const valider = ajvPartage().getSchema(type.schemaId);
    if (!valider(migre)) echec('migration-en-echec', `« ${fichier} » migré n'est pas conforme à la version ${type.version} du type « ${nomType} » : ${messagesAjv(valider.errors)}`);
    espace.fichiers.set(fichier, migre);
    migrations.push({ fichier, de, vers: type.version });
  }
  if (!migrations.length) echec('aucun-element-a-migrer', `aucun élément de type « ${nomType} » du module « ${module} » n'est d'une version antérieure à la version ${type.version}`);
  return { typeElement: `${type.module}:${nomType}`, migrations };
}
