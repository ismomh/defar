// Pont synchrone vers la bibliothèque PDF (docs/conception-documents.md, section 16). Le moteur de référence et le
// validateur sont synchrones (une transaction du magasin ne rend pas la main), la bibliothèque PDF est asynchrone :
// chaque appel est confié à un travailleur (src/pdf/travailleur.js), et l'appelant attend sa réponse sur un signal
// partagé (Atomics.wait), puis la lit sur le port sans repasser par la boucle d'événements (receiveMessageOnPort).
// Le travailleur n'est créé qu'au premier appel et ne retient pas le processus (unref).
import { Worker, MessageChannel, receiveMessageOnPort } from 'node:worker_threads';

const DELAI_MS = 60_000;
let pont = null;

function ouvrir() {
  if (pont) return pont;
  const { port1, port2 } = new MessageChannel();
  // Aucune option du processus n'est transmise : un travailleur en refuse certaines (node -e, node --test).
  const travailleur = new Worker(new URL('./travailleur.js', import.meta.url), { workerData: { port: port2 }, transferList: [port2], execArgv: [] });
  travailleur.unref();
  port1.unref();
  travailleur.on('error', () => { if (pont?.travailleur === travailleur) pont = null; });
  travailleur.on('exit', () => { if (pont?.travailleur === travailleur) pont = null; });
  pont = { travailleur, port: port1 };
  return pont;
}

/** Ferme le travailleur (fin des tests, arrêt d'un serveur). */
export function fermerLePont() {
  if (!pont) return;
  const { travailleur, port } = pont;
  pont = null;
  port.close();
  travailleur.terminate();
}

function appeler(operation, ...args) {
  const { port, travailleur } = ouvrir();
  const signal = new Int32Array(new SharedArrayBuffer(4));
  port.postMessage({ operation, args, signal });
  const etat = Atomics.wait(signal, 0, 0, DELAI_MS);
  const message = receiveMessageOnPort(port);
  if (etat === 'timed-out' || !message) {
    if (pont?.travailleur === travailleur) fermerLePont();
    throw new Error(`la bibliothèque PDF n'a pas répondu (${operation})`);
  }
  const { resultat, erreur } = message.message;
  if (erreur) throw new Error(erreur.message);
  return resultat;
}

const octets = (x) => (x instanceof Uint8Array ? Buffer.from(x.buffer, x.byteOffset, x.byteLength) : x);

/** Inventaire d'un gabarit (src/pdf/pdf.js, inventaire), synchrone. */
export const inventaireGabarit = (gabarit) => appeler('inventaire', new Uint8Array(gabarit));
/** Cadres des pages, intitulés et champs obligatoires d'un formulaire (src/pdf/pdf.js, planDuFormulaire), synchrone. */
export const planDUnFormulaire = (gabarit) => appeler('planDuFormulaire', new Uint8Array(gabarit));
/** Remplissage d'un gabarit (src/pdf/pdf.js, remplir), synchrone ; rend un Buffer. */
export const remplirGabarit = (spec) => octets(appeler('remplir', spec));
/** Valeurs canoniques jointes à un PDF (texte de valeurs.json ou null), synchrone. */
export const lireValeursJointes = (pdf) => appeler('valeursJointes', new Uint8Array(pdf));
/** Valeurs des champs d'un PDF rempli, synchrone. */
export const lireChampsRemplis = (pdf) => appeler('champsRemplis', new Uint8Array(pdf));
/** Gabarit fictif (src/pdf/pdf.js, creerGabarit), synchrone ; rend un Buffer. */
export const creerGabaritFictif = (description) => octets(appeler('creerGabarit', description));
/** Essai d'une police pour les documents (src/pdf/pdf.js, essaiDePolice), synchrone : { manquants }, ou une erreur. */
export const essayerUnePolice = (police, texte) => appeler('essaiDePolice', new Uint8Array(police), texte);
