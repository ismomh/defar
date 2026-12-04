// Types d'éléments fournis par les modules (section 5 de la spec) : un module déclare dans
// elementTypes, pour chaque type, son JSON Schema et éventuellement un module JS de vérification
// des références (« validateur »). Les schémas sont ajoutés à l'instance Ajv partagée ; les
// validateurs sont importés une fois et gardés en cache, hors du projet chargé (qui doit rester
// clonable par structuredClone).
import * as disque from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ajvPartage } from './schemas.js';
import { pointeur } from './anomalies.js';

const validateurs = new Map(); // chemin absolu → fonction verifier(element, ctx)

/** Fonction de vérification déjà chargée pour ce chemin, ou undefined. */
export function validateurCharge(chemin) {
  return validateurs.get(chemin);
}

/**
 * Charge les types d'éléments de chaque module dont les métadonnées sont disponibles.
 * Renseigne charge.types[type] = { schemaId, validateur } ; signale les fichiers manquants ou invalides.
 */
export async function chargerTypesFournis(projet, fs = disque) {
  const { existsSync, readFileSync } = fs;
  const ajv = ajvPartage();
  for (const charge of projet.modules.values()) {
    if (!charge.valide || !charge.dossier) continue;
    charge.types = {};
    for (const [type, def] of Object.entries(charge.module.elementTypes ?? {})) {
      const signaler = (cle, message) => projet.anomalies.push({
        gravite: 'erreur', code: 'type-element-invalide', fichier: charge.fichiers.module,
        chemin: pointeur('elementTypes', type, cle), message,
      });

      const cheminSchema = join(charge.dossier, def.schema);
      let schema;
      try {
        schema = JSON.parse(readFileSync(cheminSchema, 'utf8'));
      } catch (e) {
        signaler('schema', `schéma du type « ${type} » illisible (${def.schema}) : ${e.message}`);
        continue;
      }
      const schemaId = schema.$id ?? `https://fabrique.local/types/${charge.nom}/${type}.json`;
      if (!ajv.getSchema(schemaId)) {
        try {
          ajv.addSchema({ ...schema, $id: schemaId });
          ajv.getSchema(schemaId); // compile maintenant pour signaler les erreurs ici
        } catch (e) {
          ajv.removeSchema(schemaId);
          signaler('schema', `schéma du type « ${type} » invalide : ${e.message}`);
          continue;
        }
      }

      let validateur = null;
      if (def.validator) {
        validateur = join(charge.dossier, def.validator);
        if (!validateurs.has(validateur)) {
          if (!existsSync(validateur)) {
            signaler('validator', `validateur du type « ${type} » introuvable : ${def.validator}`);
            continue;
          }
          try {
            const mod = await import(pathToFileURL(validateur).href);
            if (typeof mod.default !== 'function') throw new Error('le module doit exporter une fonction par défaut');
            validateurs.set(validateur, mod.default);
          } catch (e) {
            signaler('validator', `validateur du type « ${type} » inutilisable : ${e.message}`);
            continue;
          }
        }
      }
      charge.types[type] = { schemaId, validateur };
    }
  }
}
