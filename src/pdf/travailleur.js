// Travailleur du pont synchrone (src/pdf/pont.js) : exécute une opération asynchrone de src/pdf/pdf.js, poste son
// résultat sur le port reçu, puis réveille l'appelant qui attend sur le signal partagé.
import { workerData } from 'node:worker_threads';
import * as pdf from './pdf.js';

const { port } = workerData;
const OPERATIONS = new Set(['inventaire', 'remplir', 'valeursJointes', 'champsRemplis', 'creerGabarit', 'essaiDePolice', 'planDuFormulaire']);

port.on('message', async ({ operation, args, signal }) => {
  let reponse;
  try {
    if (!OPERATIONS.has(operation)) throw new Error(`opération PDF inconnue : ${operation}`);
    reponse = { resultat: await pdf[operation](...args) };
  } catch (e) {
    reponse = { erreur: { message: e?.message ?? String(e) } };
  }
  port.postMessage(reponse);
  Atomics.store(signal, 0, 1);
  Atomics.notify(signal, 0);
});
