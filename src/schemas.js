// Chargement des JSON Schema du métamodèle et validation des fichiers de métadonnées.
import { readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import localize from 'ajv-i18n';

const dossierSchemas = fileURLToPath(new URL('../schemas/', import.meta.url));

/** Correspondance nom de fichier de métadonnées → identifiant de schéma. */
export const SCHEMA_PAR_FICHIER = {
  'app.json': 'https://fabrique.local/schemas/app/v1.json',
  'module.json': 'https://fabrique.local/schemas/module/v1.json',
  'domain.json': 'https://fabrique.local/schemas/domain/v1.json',
  'roles.json': 'https://fabrique.local/schemas/roles/v1.json',
  'feature.json': 'https://fabrique.local/schemas/feature/v1.json',
  'rules.json': 'https://fabrique.local/schemas/rules/v1.json',
  'events.json': 'https://fabrique.local/schemas/events/v1.json',
  'subscriptions.json': 'https://fabrique.local/schemas/subscriptions/v1.json',
  'notifications.json': 'https://fabrique.local/schemas/notifications/v1.json',
  'scenarios.json': 'https://fabrique.local/schemas/scenarios/v1.json',
  'trial.json': 'https://fabrique.local/schemas/trial/v1.json',
  'requirements.json': 'https://fabrique.local/schemas/requirements/v1.json',
};

let partagee = null;

/** Instance Ajv partagée : schémas du noyau et schémas des types d'éléments fournis par les modules. */
export function ajvPartage() {
  partagee ??= creerAjv();
  return partagee;
}

/** Crée une instance Ajv contenant tous les schémas de schemas/. */
export function creerAjv() {
  const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false, allowUnionTypes: true, verbose: true });
  addFormats(ajv);
  // Annotation propre à defar : message métier affiché quand le sous-schéma qui la porte échoue.
  ajv.addKeyword({ keyword: 'message', schemaType: 'string' });
  for (const fichier of readdirSync(dossierSchemas).filter((f) => f.endsWith('.schema.json'))) {
    ajv.addSchema(JSON.parse(readFileSync(join(dossierSchemas, fichier), 'utf8')));
  }
  return ajv;
}

/**
 * Valide un document contre un schéma (identifiant ou nom court : app, module, domain).
 * Renvoie { valide, erreurs } ; les messages d'erreur sont en français.
 */
export function valider(ajv, schema, document) {
  const id = schema.startsWith('https://') ? schema : `https://fabrique.local/schemas/${schema}/v1.json`;
  const validate = ajv.getSchema(id);
  if (!validate) throw new Error(`Schéma inconnu : ${schema}`);
  const valide = validate(document);
  const erreursBrutes = validate.errors ? structuredClone(validate.errors) : [];
  const erreurs = simplifierErreurs(erreursBrutes);
  localize.fr(erreurs);
  for (const e of erreurs) {
    const messageMetier = e.parentSchema?.message;
    delete e.parentSchema;
    if (typeof messageMetier === 'string') {
      e.message = messageMetier;
      continue;
    }
    // ajv-i18n ne traduit pas encore ce mot-clé de la draft 2020-12.
    if (e.keyword === 'unevaluatedProperties') {
      e.message = `propriété non prévue : ${e.params.unevaluatedProperty}`;
    } else if (e.keyword === 'additionalProperties') {
      e.message = `propriété non prévue : ${e.params.additionalProperty}`;
    }
  }
  return { valide, erreurs, erreursBrutes };
}

const RESUMES = new Set(['anyOf', 'oneOf', 'if']);

/**
 * Réduit le bruit des unions (anyOf / oneOf) pour l'affichage :
 *  1. une erreur est écartée s'il en existe une plus profonde dans le document ;
 *  2. à un même endroit, les erreurs de type et les résumés (anyOf, oneOf, if) sont écartés
 *     dès qu'une erreur plus parlante existe (required, enum, pattern…) ;
 *  3. les erreurs de type restantes au même endroit sont fusionnées en une seule ;
 *  4. un oneOf satisfait par plusieurs branches est gardé seul (voir plus bas).
 */
export function simplifierErreurs(toutes) {
  // Un oneOf satisfait par plusieurs branches est l'erreur réelle : les échecs des autres branches
  // (ex. « requiert la propriété rule ») ne feraient qu'égarer.
  const ambigus = toutes.filter((e) => e.keyword === 'oneOf' && Array.isArray(e.params?.passingSchemas));
  const erreurs = toutes.filter((e) => !ambigus.some((o) => e !== o && e.schemaPath.startsWith(`${o.schemaPath}/`)));
  const plusProfonde = (e) => erreurs.some((f) => f.instancePath.startsWith(`${e.instancePath}/`));
  const restantes = erreurs.filter((e) => !plusProfonde(e));
  const parChemin = Map.groupBy(restantes, (e) => e.instancePath);
  const resultat = [];
  for (const groupe of parChemin.values()) {
    const parlantes = groupe.filter((e) => (e.keyword !== 'type' && !RESUMES.has(e.keyword)) || ambigus.includes(e));
    if (parlantes.length) {
      resultat.push(...parlantes);
      continue;
    }
    const types = groupe.filter((e) => e.keyword === 'type');
    if (types.length > 1) {
      const attendus = [...new Set(types.flatMap((e) => [e.params.type].flat()))];
      resultat.push({ ...types[0], params: { type: attendus.join(',') } });
    } else {
      resultat.push(...(types.length ? types : groupe));
    }
  }
  // Doublons exacts (même endroit, même mot-clé, mêmes paramètres).
  const vus = new Set();
  return resultat.map(({ schema, parentSchema, data, ...e }) => ({ ...e, parentSchema })).filter((e) => {
    const cle = `${e.instancePath}|${e.keyword}|${JSON.stringify(e.params)}`;
    if (vus.has(cle)) return false;
    vus.add(cle);
    return true;
  });
}

/** Schéma d'un fichier de métadonnées d'après son nom et son dossier (screens/, data/), ou undefined. */
export function schemaDuFichier(chemin) {
  if (/[\\/]screens[\\/][^\\/]+\.json$/.test(chemin)) return 'https://fabrique.local/schemas/screen/v1.json';
  if (/[\\/]data[\\/][^\\/]+\.json$/.test(chemin)) return 'https://fabrique.local/schemas/data/v1.json';
  return SCHEMA_PAR_FICHIER[basename(chemin)];
}

/** Valide un fichier de métadonnées d'après son nom (app.json, module.json…) ou son dossier (screens/). */
export function validerFichier(ajv, chemin) {
  const schema = schemaDuFichier(chemin);
  if (!schema) throw new Error(`Aucun schéma associé au fichier ${basename(chemin)}`);
  return valider(ajv, schema, JSON.parse(readFileSync(chemin, 'utf8')));
}

/** Met en forme les erreurs pour un affichage lisible. */
export function formaterErreurs(erreurs) {
  return erreurs.map((e) => `  ${e.instancePath || '/'} : ${e.message}`).join('\n');
}
