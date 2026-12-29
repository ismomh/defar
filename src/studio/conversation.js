// Conversation de l'analyste avec l'assistant, dans le studio (docs/studio.md, « Panneau de l'assistant ») :
// la demande est transmise au moteur configuré (src/assistant/moteurs/), qui travaille par les outils de
// l'assistant et enregistre ses propositions dans le registre du projet. Le studio suit l'avancement
// (outils appelés, textes, questions, coût), applique les limites (durée, coût maximal, une conversation
// à la fois) et permet l'arrêt.
//
// Chaque conversation est tracée dans <projet>/.defar/conversations/<id>.json (format defar-conversation/1).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { verifierMode } from '../assistant/outils-mcp.js';
import { ajouterQuestions, questionsLues } from '../assistant/questions.js';
import { texteDesSaisies } from '../assistant/saisies.js';

export const FORMAT_CONVERSATION = 'defar-conversation/1';
const EVENEMENTS_MAX = 400;

export class ConversationEnCours extends Error {
  constructor() { super('une conversation est déjà en cours : attendez sa fin ou arrêtez-la'); this.name = 'ConversationEnCours'; }
}

/**
 * Gestionnaire des conversations d'un studio. `session` : session de l'assistant (ouvrirSession) du studio ;
 * `moteur` : un moteur (creerMoteurIA) ; `limites` : { dureeMax (s), coutMax (USD) } ; `signaler(type, donnees)` :
 * appelé à chaque changement de la conversation en cours, pour le flux poussé du studio :
 *   debut / fin   { conversation }                  (la fiche, telle que GET /api/conversation la rend)
 *   progression   { id, rang, evenement, cout }     (rang : numéro de l'événement depuis le début, à partir de 1)
 *   propositions  { id, propositions }              (identifiants des propositions de la conversation)
 *   questions     { id, questions }                 (questions nouvellement posées)
 */
export function creerConversations({ session, catalogue, moteur, limites = {}, signaler = () => {} }) {
  const dossier = join(session.dossier, '.defar', 'conversations');
  const bornes = { dureeMax: limites.dureeMax ?? 900, coutMax: limites.coutMax ?? 3 };
  let courante = null; // { fiche, controleur, promesse }
  // Démarrage en cours (le moteur vérifie sa disponibilité) : la place est déjà prise, pour qu'une seconde
  // demande, ou un retour en arrière dans le brouillon, ne passe pas pendant cette attente.
  let demarrage = null; // { annule }
  let disponibilite = null;
  // Le flux poussé ne doit jamais gêner la conversation.
  const pousser = (type, donnees) => { try { signaler(type, donnees); } catch { /* sans effet sur la conversation */ } };

  const chemin = (id) => join(dossier, `${id}.json`);
  const ids = () => (existsSync(dossier) ? readdirSync(dossier).filter((f) => /^c\d+\.json$/.test(f)).map((f) => f.slice(0, -5)) : []);
  const numero = (id) => Number(id.slice(1));
  const lire = (id) => (existsSync(chemin(id)) ? JSON.parse(readFileSync(chemin(id), 'utf8')) : null);
  const ecrire = (fiche) => { mkdirSync(dossier, { recursive: true }); writeFileSync(chemin(fiche.id), `${JSON.stringify(fiche, null, 2)}\n`); };
  const derniere = () => {
    const tous = ids().sort((a, b) => numero(b) - numero(a));
    return tous.length ? lire(tous[0]) : null;
  };

  return {
    moteur: { nom: moteur.nom, libelle: moteur.libelle },
    limites: bornes,
    /** Disponibilité du moteur (mise en cache ; `rafraichir` pour la recalculer). */
    async disponibilite({ rafraichir = false } = {}) {
      if (!disponibilite || rafraichir) disponibilite = await moteur.disponibilite();
      return disponibilite;
    },
    /** Une conversation est-elle en cours (ou en train de démarrer) ? */
    enCours: () => Boolean(courante || demarrage),
    /** Mode de la conversation en cours ou en train de démarrer (« proposer », « discuter »), sinon null. */
    modeEnCours: () => courante?.fiche.mode ?? demarrage?.mode ?? null,
    /** Conversation en cours, sinon la dernière tracée, ou null. */
    courante: () => (courante ? courante.fiche : derniere()),
    /** Conversations tracées, la plus récente d'abord, sans leurs événements. */
    lister: () => ids().sort((a, b) => numero(b) - numero(a)).map(lire).map(({ evenements, ...f }) => ({ ...f, evenements: evenements.length })),
    lire,
    /** Promesse de la conversation en cours (pour attendre sa fin), ou une promesse résolue. */
    attendre: () => (courante ? courante.promesse : Promise.resolve(derniere())),
    /**
     * Démarre une conversation ; rend sa fiche aussitôt (le moteur travaille en arrière-plan). Avec
     * `suite`, la conversation précédente (demande, réponse, questions) est rappelée au moteur : c'est ainsi
     * que l'analyste répond aux questions de l'IA. Avec `element` (élément du modèle visé par « Proposer un
     * changement », déjà retrouvé dans le modèle par decrireElement de src/studio/modele.js), la fiche garde
     * l'élément et son texte est joint à la demande transmise au moteur. `mode` : « proposer » (défaut) ou
     * « discuter » (questions et explications : le moteur ne reçoit aucun outil qui écrit) ; il est gardé
     * dans la fiche, et une suite peut changer de mode (passer de Discuter à Proposer est permis). `office` : l'analyste
     * autorise, pour cette conversation, l'application d'office de ce qui ne demande pas de relecture.
     */
    async demarrer({ demande, suite = false, element = null, mode = 'proposer', office = false }) {
      if (courante || demarrage) throw new ConversationEnCours();
      if (typeof demande !== 'string' || !demande.trim()) throw new TypeError('la demande est vide');
      const modeVerifie = verifierMode(mode);
      const dOffice = office === true && modeVerifie === 'proposer';
      const reservation = { annule: false, mode: modeVerifie };
      demarrage = reservation;
      let dispo;
      // Rien n'attend entre la fin de cette réservation et l'enregistrement de la conversation (courante) :
      // aucune autre requête ne peut s'intercaler.
      try { dispo = await this.disponibilite({ rafraichir: true }); } finally { demarrage = null; }
      if (reservation.annule) throw new Error('conversation arrêtée avant son démarrage');
      if (!dispo.disponible) throw new Error(`moteur « ${moteur.nom} » indisponible : ${dispo.raison}`);
      const derniereTracee = derniere();
      const precedente = suite ? derniereTracee : null;
      const brouillon = session.brouillon();
      // Journal des saisies directes (décision 9, section 13) : ce qui a changé depuis la conversation précédente (le
      // rang du journal qu'elle a reçu : saisies faites, refaites, ou annulées après lui avoir été dites ; pour une
      // conversation d'avant le journal, depuis son début), sinon depuis l'ouverture du brouillon ; joint au message
      // de l'analyste, le rang transmis noté dans la fiche.
      const transmis = derniereTracee?.saisies;
      const repere = transmis?.brouillon ? { brouillon: transmis.brouillon, ...(Number.isInteger(transmis.rang) ? { rang: transmis.rang } : { jusqua: transmis.jusqua }) }
        : derniereTracee?.brouillon ? { brouillon: derniereTracee.brouillon, depuis: derniereTracee.debut } : null;
      const saisies = typeof session.saisiesDepuis === 'function' ? session.saisiesDepuis(repere) : null;
      const id = `c${Math.max(0, ...ids().map(numero)) + 1}`;
      const debut = Date.now();
      const fiche = {
        format: FORMAT_CONVERSATION, id, moteur: moteur.nom, mode: modeVerifie, ...(dOffice ? { office: true } : {}), demande: demande.trim(), suite: precedente?.id ?? null,
        statut: 'en cours', debut: new Date(debut).toISOString(), fin: null, duree: null,
        cible: brouillon ? 'brouillon' : 'projet', ...(brouillon ? { brouillon: brouillon.id } : {}), ...(element ? { element } : {}),
        ...(saisies?.brouillon ? { saisies: { brouillon: saisies.brouillon, rang: saisies.rang, transmises: saisies.lignes.length + saisies.autres } } : {}),
        limites: bornes, evenements: [], reponse: null, questions: [], cout: null, tours: null, propositions: [], erreur: null,
      };
      const controleur = new AbortController();
      let raisonArret = null;
      const arreterPour = (raison) => { if (!controleur.signal.aborted) { raisonArret = raison; controleur.abort(new Error(raison)); } };
      // Propositions de cette conversation : celles qui portent son identifiant (noté par la session du moteur),
      // jamais ce qu'un autre processus (serveur MCP lancé à part, plugin) écrit dans le registre au même
      // moment. En mode Discuter, aucune : le mode n'en fait pas.
      const nouvelles = () => (modeVerifie === 'discuter' ? [] : session.propositions().filter((p) => p.conversation === id && p.source === 'assistant').map((p) => p.id).reverse());
      let rang = 0;
      const evenement = (e) => {
        const trace = { t: Date.now() - debut, ...e };
        const connues = fiche.propositions.join();
        rang += 1;
        fiche.evenements.push(trace);
        if (fiche.evenements.length > EVENEMENTS_MAX) fiche.evenements.splice(0, fiche.evenements.length - EVENEMENTS_MAX);
        if (e.type === 'questions') fiche.questions = ajouterQuestions(fiche.questions, e.questions);
        if (e.type === 'cout' && typeof e.cout === 'number') {
          fiche.cout = e.cout;
          if (bornes.coutMax && e.cout > bornes.coutMax) arreterPour(`coût maximal atteint (${e.cout.toFixed(2)} USD sur ${bornes.coutMax})`);
        }
        if (e.type === 'resultat' && e.outil === 'proposer') fiche.propositions = nouvelles();
        ecrire(fiche);
        pousser('progression', { id, rang, evenement: trace, cout: fiche.cout, statut: fiche.statut });
        if (e.type === 'questions' && e.questions?.length) pousser('questions', { id, questions: questionsLues(e.questions) });
        if (fiche.propositions.join() !== connues) pousser('propositions', { id, propositions: fiche.propositions });
      };
      const minuterie = setTimeout(() => arreterPour(`durée maximale atteinte (${bornes.dureeMax} s)`), bornes.dureeMax * 1000);
      ecrire(fiche);
      pousser('debut', { conversation: fiche });
      const promesse = (async () => {
        try {
          const r = await moteur.lancer({
            demande: fiche.demande, suite: precedente ? { ...precedente, mode: precedente.mode ?? 'proposer' } : null, brouillon, element, mode: modeVerifie, conversation: id, office: dOffice, dossier: session.dossier, catalogue,
            saisies: saisies ? texteDesSaisies(saisies) : null,
            signal: controleur.signal, evenement, limites: bornes,
          });
          Object.assign(fiche, { statut: 'terminée', reponse: r.reponse ?? '', cout: r.cout ?? fiche.cout, tours: r.tours ?? null, ...(r.avertissement ? { avertissement: r.avertissement } : {}) });
        } catch (e) {
          const arretee = controleur.signal.aborted;
          Object.assign(fiche, { statut: arretee ? 'arrêtée' : 'échouée', erreur: arretee ? raisonArret : e.message, cout: e.cout ?? fiche.cout });
        } finally {
          clearTimeout(minuterie);
          fiche.fin = new Date().toISOString();
          fiche.duree = Math.round((Date.now() - debut) / 100) / 10;
          fiche.propositions = nouvelles();
          ecrire(fiche);
          courante = null;
          pousser('fin', { conversation: fiche });
        }
        return fiche;
      })();
      courante = { fiche, controleur, promesse, arreter: arreterPour };
      return fiche;
    },
    /** Arrête la conversation en cours (rien n'est écrit dans le projet : les propositions déjà faites restent en attente). */
    arreter() {
      if (demarrage) demarrage.annule = true;
      if (!courante) return null;
      courante.arreter('arrêtée par l\'analyste');
      return courante.fiche;
    },
  };
}
