// Parties à implémenter : chargement des implémentations d'une cible depuis les dossiers des modules.
// Une partie « module:rules.nom » se trouve dans <module>/implementations/<cible>/rules.nom.js et
// s'exporte par défaut, sous la forme d'une fonction (contrat : docs/execution.md, « Parties à
// implémenter »).
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { controlerIlot } from '../ilots-admis.js';
import { ILOTS_INTEGRES } from './workflow.js';

export const CIBLE_DE_REFERENCE = 'reference';

/** Fichier attendu pour une partie à implémenter, ou null si le dossier de son module n'est pas connu. */
export function fichierDe(projet, element, cible = CIBLE_DE_REFERENCE) {
  const [module, chemin] = element.split(':');
  const dossier = projet.modules.get(module)?.dossier;
  return dossier ? join(dossier, 'implementations', cible, `${chemin}.js`) : null;
}

/**
 * Charge les implémentations présentes sur le disque.
 * @returns {Promise<{ implementations: Map<string, Function>, absentes: string[] }>} absentes : parties
 *   sans implémentation (celles que le moteur fournit lui-même n'y figurent pas).
 */
export async function chargerImplementations(projet, modele, { cible = CIBLE_DE_REFERENCE } = {}) {
  const implementations = new Map();
  const absentes = [];
  for (const { element } of modele.toImplement) {
    const fichier = fichierDe(projet, element, cible);
    if (!fichier || !existsSync(fichier)) {
      if (!ILOTS_INTEGRES.has(element)) absentes.push(element);
      continue;
    }
    controlerIlot(fichier, readFileSync(fichier, 'utf8')); // avant l'import, qui exécute déjà le fichier
    // La date de modification dans l'adresse : une implémentation réécrite est relue sans relancer le processus.
    const charge = await import(`${pathToFileURL(fichier).href}?v=${statSync(fichier).mtimeMs}`);
    if (typeof charge.default !== 'function') throw new Error(`${fichier} : une implémentation s'exporte par défaut, sous la forme d'une fonction`);
    implementations.set(element, charge.default);
  }
  return { implementations, absentes };
}
