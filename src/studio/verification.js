// Vérification partagée du studio (docs/conception-studio-echelle.md, décision 6 et section 6) : le projet chargé
// depuis l'espace et sa vérification, calculés une fois par état du modèle, pour l'analyse du serveur (GET
// /api/projet, anomalies, index) et pour l'aperçu partagé (apercu.js), qui les recalculaient chacun. Après une
// écriture, la page relit d'abord /api/projet : le premier aperçu qui suit trouve le projet déjà chargé et vérifié.
// Ni la vérification ni la résolution ne modifient le projet chargé (vérifié sur les six projets d'exemple à la
// relecture des étapes 2 et 3), si bien qu'un même projet peut servir aux deux.
import { resolve } from 'node:path';
import { chargerProjet } from '../projet.js';
import { verifierProjet } from '../validateur.js';
import { systemeDeFichiers } from '../espace.js';
import { empreinteEspace } from '../assistant/propositions.js';
import { empreinteDossier } from '../empreintes.js';

const VERIFICATIONS = new Map(); // clé → Promise<{ projet, valide, anomalies, releve }>
const MAX = 3;
let calculs = 0;

/**
 * Projet chargé et vérifié pour un espace : { projet, valide, anomalies, releve } (verifierProjet). La clé tient
 * l'empreinte de l'espace, son dossier, le catalogue et l'empreinte de son dossier (chemins, tailles, dates).
 */
export function verificationPartagee(espace, catalogueDemande = espace.catalogue ?? undefined) {
  const catalogue = catalogueDemande ? resolve(catalogueDemande) : undefined;
  const cle = JSON.stringify([empreinteEspace(espace), espace.dossier, catalogue ?? null, empreinteDossier(catalogue)]);
  if (VERIFICATIONS.has(cle)) {
    const v = VERIFICATIONS.get(cle);
    VERIFICATIONS.delete(cle);
    VERIFICATIONS.set(cle, v);
    return v;
  }
  calculs += 1;
  const promesse = (async () => {
    const projet = await chargerProjet(espace.dossier, { catalogue, fs: systemeDeFichiers(espace) });
    return { projet, ...verifierProjet(projet) };
  })();
  VERIFICATIONS.set(cle, promesse);
  promesse.catch(() => VERIFICATIONS.delete(cle));
  while (VERIFICATIONS.size > MAX) VERIFICATIONS.delete(VERIFICATIONS.keys().next().value);
  return promesse;
}

/** Nombre de vérifications calculées depuis le lancement (tests). */
export const verificationsCalculees = () => calculs;

/** Vide le cache (tests). */
export function viderVerifications() { VERIFICATIONS.clear(); }
