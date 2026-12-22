// Types d'éléments fournis par les modules (section 5 de la spec, docs/types-elements.md) : un module
// déclare dans elementTypes, pour chaque type, son JSON Schema, sa version et éventuellement du code
// exécuté par l'outillage : un validateur (vérification des références), un traducteur (resolver :
// primitives d'exécution, docs/conception-primitives.md, section 6), des opérations typées et des
// migrations. Les schémas sont ajoutés à l'instance Ajv partagée ; le code est importé une fois et
// gardé en cache, hors du projet chargé (qui doit rester clonable par structuredClone).
//
// Confiance (section 6.4) : seuls les modules du catalogue fournissent du code (code-hors-catalogue
// pour un module local, le code n'est alors pas chargé) ; chaque chemin est confiné au dossier du
// module après realpath. Le code n'est jamais lu que sur le disque (le catalogue n'est pas dans
// l'espace de travail du studio).
import * as disque from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ajvPartage } from './schemas.js';
import { pointeur } from './anomalies.js';
import { canonique } from './primitives.js';

const codes = new Map(); // chemin absolu → fonction par défaut (validateur ou traducteur)
const schemasAjoutes = new Map(); // $id → JSON canonique du schéma ajouté à l'instance Ajv partagée (tout le processus)

/** Champs d'un type d'élément qui désignent du code exécuté par l'outillage. */
export const CHAMPS_DE_CODE = ['validator', 'resolver', 'operations', 'migrations'];

/** Fonction déjà chargée pour ce chemin (validateur ou traducteur), ou undefined. */
export function validateurCharge(chemin) {
  return codes.get(chemin);
}
export const traducteurCharge = validateurCharge;

/** Chemin réel d'un fichier du module, ou null s'il sort du dossier du module (lien, « .. »). */
export function confiner(dossier, relatif) {
  let racine;
  let reel;
  try {
    racine = disque.realpathSync(dossier);
    reel = disque.realpathSync(join(dossier, relatif));
  } catch {
    return { introuvable: true };
  }
  return reel.startsWith(racine + sep) ? { chemin: reel } : { hors: true };
}

/**
 * Charge les types d'éléments de chaque module dont les métadonnées sont disponibles.
 * Renseigne charge.types[type] = { schemaId, version, validateur, traducteur } (validateur et traducteur :
 * chemins absolus du code chargé, ou null) ; signale les fichiers manquants ou invalides
 * (type-element-invalide) et le code déclaré par un module local (code-hors-catalogue).
 */
export async function chargerTypesFournis(projet, fs = disque) {
  const { readFileSync } = fs;
  const ajv = ajvPartage();
  // Unicité des $id dans ce chargement (section 15 : deux versions d'un type de même $id se masqueraient).
  // D'un chargement à l'autre (studio, serveur MCP, tests), le schéma d'un type local peut changer sans
  // changer de version : il remplace alors l'ancien dans l'instance Ajv partagée.
  const schemasCharges = new Map(); // $id → JSON canonique, pour ce chargement
  for (const charge of projet.modules.values()) {
    if (!charge.valide || !charge.dossier) continue;
    charge.types = {};
    for (const [type, def] of Object.entries(charge.module.elementTypes ?? {})) {
      const signaler = (cle, message, code = 'type-element-invalide', gravite = 'erreur') => projet.anomalies.push({
        gravite, code, fichier: charge.fichiers.module, chemin: pointeur('elementTypes', type, ...[cle].flat()), message,
      });
      const version = def.version ?? 1;

      const cheminSchema = join(charge.dossier, def.schema);
      if (relative(charge.dossier, cheminSchema).split(sep)[0] === '..') {
        signaler('schema', `${def.schema} sort du dossier du module « ${charge.nom} »`);
        continue;
      }
      let schema;
      try {
        schema = JSON.parse(readFileSync(cheminSchema, 'utf8'));
      } catch (e) {
        signaler('schema', `schéma du type « ${type} » illisible (${def.schema}) : ${e.message}`);
        continue;
      }
      if (schema.$id !== undefined && !String(schema.$id).endsWith(`/v${version}.json`)) {
        signaler('schema', `le $id du schéma du type « ${type} » (${schema.$id}) doit se terminer par « /v${version}.json », la version du type`);
        continue;
      }
      const schemaId = schema.$id ?? `https://fabrique.local/types/${charge.nom}/${type}/v${version}.json`;
      const contenu = canonique({ ...schema, $id: schemaId });
      if (schemasCharges.has(schemaId) && schemasCharges.get(schemaId) !== contenu) {
        signaler('schema', `un autre schéma porte déjà le $id ${schemaId} : une nouvelle version du type change de $id (…/v<version>.json)`);
        continue;
      }
      if (schemasAjoutes.has(schemaId) && schemasAjoutes.get(schemaId) !== contenu) {
        ajv.removeSchema(schemaId); // nouveau contenu, même version : il remplace l'ancien
        schemasAjoutes.delete(schemaId);
      }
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
      schemasAjoutes.set(schemaId, contenu);
      schemasCharges.set(schemaId, contenu);

      // Code : refusé pour un module local, confiné au dossier du module sinon.
      const declares = CHAMPS_DE_CODE.filter((c) => def[c] !== undefined);
      if (charge.origine !== 'catalogue') {
        for (const champ of declares) {
          signaler(champ, `« ${champ} » désigne du code exécuté par l'outillage : seul un module du catalogue peut en fournir (le module local « ${charge.nom} » ne le peut pas)`, 'code-hors-catalogue');
        }
        charge.types[type] = { schemaId, version, validateur: null, traducteur: null };
        continue;
      }
      let defectueux = false;
      const chemins = {};
      for (const champ of declares) {
        const entrees = champ === 'migrations' ? Object.entries(def.migrations).map(([v, c]) => [[champ, v], c]) : [[champ, def[champ]]];
        for (const [cle, relatif] of entrees) {
          const { chemin, introuvable, hors } = confiner(charge.dossier, relatif);
          if (introuvable) signaler(cle, `${champ === 'resolver' ? 'traducteur' : champ === 'validator' ? 'validateur' : champ} du type « ${type} » introuvable : ${relatif}`);
          else if (hors) signaler(cle, `${relatif} sort du dossier du module « ${charge.nom} »`);
          else { chemins[champ] = chemin; continue; }
          defectueux = true;
        }
      }
      if (defectueux) continue;
      const importer = async (champ, nom) => {
        const chemin = chemins[champ];
        if (!chemin) return null;
        if (!codes.has(chemin)) {
          try {
            const mod = await import(pathToFileURL(chemin).href);
            if (typeof mod.default !== 'function') throw new Error('le module doit exporter une fonction par défaut');
            codes.set(chemin, mod.default);
          } catch (e) {
            signaler(champ, `${nom} du type « ${type} » inutilisable : ${e.message}`);
            return undefined;
          }
        }
        return chemin;
      };
      const validateur = await importer('validator', 'validateur');
      const traducteur = await importer('resolver', 'traducteur');
      if (validateur === undefined || traducteur === undefined) continue;
      // Les opérations (étape 8) et les migrations ne sont pas encore importées : leur chemin est seulement contrôlé.
      charge.types[type] = { schemaId, version, validateur, traducteur };
    }
  }
}
