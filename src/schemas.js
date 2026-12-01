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
};

/** Crée une instance Ajv contenant tous les schémas de schemas/. */
export function creerAjv() {
  const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false, allowUnionTypes: true });
  addFormats(ajv);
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
  const erreurs = validate.errors ? structuredClone(validate.errors) : [];
  localize.fr(erreurs);
  for (const e of erreurs) {
    // ajv-i18n ne traduit pas encore ce mot-clé de la draft 2020-12.
    if (e.keyword === 'unevaluatedProperties') {
      e.message = `propriété non prévue : ${e.params.unevaluatedProperty}`;
    } else if (e.keyword === 'additionalProperties') {
      e.message = `propriété non prévue : ${e.params.additionalProperty}`;
    }
  }
  return { valide, erreurs };
}

/** Valide un fichier de métadonnées d'après son nom (app.json, module.json, domain.json). */
export function validerFichier(ajv, chemin) {
  const schema = SCHEMA_PAR_FICHIER[basename(chemin)];
  if (!schema) throw new Error(`Aucun schéma associé au fichier ${basename(chemin)}`);
  return valider(ajv, schema, JSON.parse(readFileSync(chemin, 'utf8')));
}

/** Met en forme les erreurs pour un affichage lisible. */
export function formaterErreurs(erreurs) {
  return erreurs.map((e) => `  ${e.instancePath || '/'} : ${e.message}`).join('\n');
}
