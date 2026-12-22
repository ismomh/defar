// Fabrication d'un bon de livraison pour le studio, dans un processus à part (src/studio/bon.js) : une fabrication
// occupe le processeur plusieurs secondes et démarre une application à l'essai ; le studio reste disponible. Reçoit un
// seul message { dossierProjet, catalogue }, suit la chaîne sur l'exécution de référence, et rend { suivi } à chaque
// vérification, puis { bon } ou { erreur }.
import { fabriquer } from '../fabrication/chaine.js';

process.once('message', async ({ dossierProjet, catalogue }) => {
  let message;
  try {
    const bon = await fabriquer({ dossierProjet, catalogue: catalogue ?? undefined, suivre: ({ rang, statut, resume }) => process.send?.({ suivi: { rang, statut, resume: resume ?? null } }) });
    message = { bon };
  } catch (e) {
    message = { erreur: e.message };
  }
  if (process.connected) process.send(message, () => process.exit(0)); else process.exit(0);
});
// Le studio s'est arrêté : la fabrication n'a plus personne à qui rendre son bon.
process.once('disconnect', () => process.exit(0));
