// Jouer les scénarios d'un projet sur une cible : en direct sur le moteur de référence, ou en
// assemblant, construisant et démarrant l'application de la cible. Partagé par l'atelier des parties à
// implémenter (implementer.js) et par la commande des scénarios (bin/scenarios.js --cible).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chargerProjet } from '../projet.js';
import { verifierProjet } from '../validateur.js';
import { resoudreProjet } from '../resolution.js';
import { creerMoteur } from '../execution/moteur.js';
import { creerApi } from '../execution/api.js';
import { chargerImplementations } from '../execution/implementations.js';
import { jouerScenarios, transportHttp, transportLocal } from '../execution/scenarios.js';
import { cibleDeReference } from './cibles.js';

/** Charge, valide et résout un projet. */
export async function preparer(dossierProjet, catalogue) {
  const projet = await chargerProjet(dossierProjet, { catalogue });
  const { valide, anomalies } = verifierProjet(projet);
  if (!valide) throw new Error(`le projet est invalide : ${anomalies.filter((a) => a.gravite === 'erreur').map((a) => a.message).slice(0, 3).join(' ; ')}`);
  return { projet, ...resoudreProjet(projet) };
}

/**
 * Joue des scénarios d'un projet sur une cible : en direct pour la référence, par l'application sinon.
 * @param {{ cible: object, dossierProjet: string, catalogue?: string, sortie?: string, garder?: (s) => boolean }} options
 *   sortie : dossier où assembler l'application (un dossier temporaire, supprimé ensuite, par défaut)
 */
export async function jouerSur({ cible, dossierProjet, catalogue, sortie = null, garder = () => true }) {
  const { projet, modele, essai, ressources } = await preparer(dossierProjet, catalogue);
  const scenarios = essai.scenarios.filter(garder);
  if (cible.nom === cibleDeReference.nom) {
    const { implementations } = await chargerImplementations(projet, modele);
    const moteur = creerMoteur(modele, { implementations, essai, ressources });
    moteur.reinitialiser();
    return jouerScenarios({ modele, essai, transport: transportLocal(creerApi(moteur)), scenarios, ressources });
  }
  const temporaire = sortie ? null : mkdtempSync(join(tmpdir(), 'defar-cible-'));
  try {
    const assemble = await cible.assembler({ dossierProjet, catalogue, sortie: sortie ?? temporaire, essai: true });
    await cible.construire({ dossier: assemble.dossier });
    const application = await cible.demarrer({ dossier: assemble.dossier, dossierProjet, catalogue, port: 0, essai: true });
    try {
      return await jouerScenarios({ modele, essai, transport: transportHttp(application.url), scenarios, historique: cible.historique === true, courriels: cible.courriels === true, ressources });
    } finally {
      await application.arreter();
    }
  } finally {
    if (temporaire) rmSync(temporaire, { recursive: true, force: true });
  }
}
