// Outils de l'assistant appelés dans le processus du studio (moteurs « api » et « simulé ») : une session
// propre au moteur, comme celle d'un serveur MCP lancé à part, qui enregistre ses propositions dans le
// registre du projet (source « assistant ») et suit le brouillon ouvert.
import { ouvrirSession } from '../outils.js';
import { creerOutils, executerOutil } from '../outils-mcp.js';
import { outilsALaDemande } from '../operations-a-la-demande.js';
import { abregerEntree, abregerResultat } from './consigne.js';

/**
 * Boîte à outils d'une conversation : { outils (sans « accepter »), appeler(nom, entree) }. appeler()
 * signale l'appel et son résultat à `evenement`, et relève les questions posées à l'analyste. En mode
 * « discuter », les outils qui écrivent ne sont ni servis ni exécutables : leur appel est refusé (résultat
 * en erreur). La session garde le registre : elle lit le brouillon ouvert et les propositions en attente
 * (scenarios_jouer sur une proposition), sans rien y écrire. `conversation` (identifiant de la conversation
 * du studio) est noté dans chaque proposition faite : le studio attribue ainsi les propositions à leur
 * conversation, et non à tout ce qui s'écrit dans le registre pendant qu'elle dure. `operations` : « completes » (le schéma
 * de toutes les opérations est servi d'office) ou « a-la-demande » (operations_lire), à l'essai au banc d'évaluation.
 * `office` : l'analyste a autorisé l'application d'office pour cette conversation.
 */
export function boiteAOutils({ dossier, catalogue, evenement = () => {}, mode = 'proposer', conversation = null, operations = 'completes', office = false }) {
  const session = ouvrirSession(dossier, { catalogue, enregistrer: true, source: 'assistant', conversation, ecrivain: 'assistant du studio' });
  const servis = creerOutils(session, { decision: false, mode, journal: false, office: office ? {} : null });
  // La table des types n'est complète qu'après types() : la liste se compose à sa première lecture.
  let outils = null;
  const lister = () => (outils ??= operations === 'a-la-demande' ? outilsALaDemande(servis, catalogue) : servis);
  return {
    get outils() { return lister(); },
    mode: servis.mode,
    /** Attend la table des types du catalogue (opérations typées dans le schéma de proposer). */
    types: () => session.types(),
    async appeler(nom, entree = {}) {
      evenement({ type: 'outil', outil: nom, entree: abregerEntree(nom, entree) });
      const r = await executerOutil(lister(), nom, entree);
      evenement({ type: 'resultat', outil: nom, erreur: r.erreur, resume: abregerResultat(nom, r.texte, r.erreur) });
      if (nom === 'questions_poser' && !r.erreur) evenement({ type: 'questions', questions: entree.questions ?? [] });
      return r;
    },
  };
}

/** Promesse qui attend `ms` millisecondes, interrompue par le signal. */
export function attendre(ms, signal) {
  return new Promise((ok, ko) => {
    if (signal?.aborted) { ko(signal.reason ?? new Error('arrêté')); return; }
    const t = setTimeout(ok, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); ko(signal.reason ?? new Error('arrêté')); }, { once: true });
  });
}
