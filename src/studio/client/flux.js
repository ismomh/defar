// Studio, client : flux poussé (GET /api/flux, Server-Sent Events). La page échange son jeton contre un ticket à usage
// unique (EventSource n'envoie pas d'en-tête), ouvre le flux et se met à jour sur événement. Si le flux tombe, elle se
// reconnecte d'elle-même (attente croissante, un nouveau ticket à chaque fois) et, en attendant, interroge lentement
// le serveur (repli). Aucun redessin sous une saisie en cours.
import { adresseApi, appeler, ecrituresEnVol, seance } from './api.js';
import { charger, contenuPerime, dessiner } from './dessin.js';
import { lireContexte, surMain } from './contexte.js';
import { etat, racine } from './etat.js';
import { surContexte } from './publication.js';
import { zoneConversation } from './vue-assistant.js';

// ---- Flux poussé (GET /api/flux, Server-Sent Events) -------------------------------------------
// La page échange son jeton contre un ticket à usage unique (EventSource n'envoie pas d'en-tête), ouvre le
// flux et se met à jour sur événement. Si le flux tombe, elle se reconnecte d'elle-même (attente croissante,
// un nouveau ticket à chaque fois) et, en attendant, interroge lentement le serveur (repli).
export const REPLI = 5000; // ms entre deux interrogations de repli
export const liaison = { etat: 'fermé', source: null, essais: 0, reconnexion: null, repli: null, silence: null, battement: 15000, ouvertUneFois: false, planifie: null, horloge: null };
const marquerFlux = (e) => {
  const badge = (x) => x === 'repli'; // seul l'état « repli » se voit (badge dans l'en-tête)
  const change = badge(liaison.etat) !== badge(e);
  liaison.etat = e;
  document.documentElement.dataset.flux = e;
  if (change && etat.projet) { if (saisieEnCours()) etat.aRedessiner = true; else dessiner(); }
};

/** Une saisie est en cours dans la page (champ de texte qui a le focus) : on ne redessine pas sous elle. */
export function saisieEnCours() {
  const a = document.activeElement;
  return Boolean(a && racine.contains(a) && a.matches('textarea, select, input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"])'));
}
document.addEventListener('focusout', () => {
  // Un peu plus tard : un clic sur un bouton (qui retire le focus du champ) doit d'abord aboutir.
  setTimeout(() => { if (etat.aRedessiner && !saisieEnCours() && !etat.occupe) dessiner(); }, 400);
});

/** Recharge l'état (regroupe les événements rapprochés) ; redessine seulement ce qui a changé. */
function actualiser(delai = 150) {
  if (liaison.planifie) return;
  liaison.planifie = setTimeout(async () => {
    liaison.planifie = null;
    if (etat.occupe) { actualiser(300); return; } // l'action en cours recharge déjà la page
    try { await charger({ garderMessage: true, siChange: true }); } catch { /* la prochaine actualisation réessaie */ }
  }, delai);
}

/** Met à jour la seule zone de la conversation (sans redessiner la page : la saisie est gardée). */
export function majConversation() {
  const zone = document.querySelector('[data-zone-conversation]');
  if (zone) { zone.innerHTML = zoneConversation(); contenuPerime(); }
  demarrerHorloge();
}

/** Pendant une conversation, le temps écoulé avance chaque seconde, sans appel au serveur. */
export function demarrerHorloge() {
  if (etat.conversation?.statut === 'en cours' && !liaison.horloge) {
    liaison.horloge = setInterval(() => {
      if (etat.conversation?.statut !== 'en cours') { clearInterval(liaison.horloge); liaison.horloge = null; return; }
      const z = document.querySelector('[data-zone-conversation]');
      if (z) { z.innerHTML = zoneConversation(); contenuPerime(); }
    }, 1000);
  }
}

function surConversation(d) {
  const c = etat.conversation;
  if (d.type === 'debut' || d.type === 'fin') {
    etat.conversation = d.conversation;
    actualiser(0); // badge « Assistant au travail », boutons désactivés pendant la conversation, propositions
    return;
  }
  if (!c || c.id !== d.id) { actualiser(0); return; }
  if (d.type === 'progression') {
    // Un événement manqué (rang inattendu) : on relit la conversation entière.
    if (liaison.rang !== undefined && liaison.rangDe === d.id && d.rang !== liaison.rang + 1) {
      liaison.rang = d.rang;
      appeler('GET', '/api/conversation').then((x) => { etat.conversation = x.conversation; majConversation(); }).catch(() => {});
      return;
    }
    liaison.rang = d.rang;
    liaison.rangDe = d.id;
    c.evenements = [...(c.evenements ?? []), d.evenement].slice(-400);
    if (d.cout !== null && d.cout !== undefined) c.cout = d.cout;
  } else if (d.type === 'questions') c.questions = [...(c.questions ?? []), ...d.questions];
  else if (d.type === 'propositions') { c.propositions = d.propositions; actualiser(); }
  majConversation();
}

function surveillerSilence() {
  clearTimeout(liaison.silence);
  // Plus rien (pas même le battement) pendant trois battements : la liaison est morte sans l'avoir dit.
  liaison.silence = setTimeout(() => { liaison.source?.close(); fluxTombe(); }, liaison.battement * 3);
}

function demarrerRepli() {
  if (liaison.repli) return;
  liaison.repli = setInterval(() => { if (seance.enCours || etat.projetWeb?.retire) return; charger({ garderMessage: true, siChange: true }).catch(() => {}); }, REPLI);
}
function arreterRepli() { clearInterval(liaison.repli); liaison.repli = null; }

export async function ouvrirFlux() {
  clearTimeout(liaison.reconnexion);
  liaison.reconnexion = null;
  if (typeof EventSource !== 'function') { marquerFlux('repli'); demarrerRepli(); return; }
  let ticket;
  try { ({ ticket } = await appeler('POST', '/api/flux/ticket', {})); } catch (e) { fluxTombe(e.status === 401); return; }
  const source = new EventSource(adresseApi(`/api/flux?ticket=${encodeURIComponent(ticket)}`));
  liaison.source = source;
  const ecouter = (type, f) => source.addEventListener(type, (m) => {
    surveillerSilence();
    let d = {};
    try { d = JSON.parse(m.data); } catch { return; }
    f(d);
  });
  ecouter('bonjour', async (d) => {
    liaison.ouvertUneFois = true;
    liaison.essais = 0;
    if (d.battement) liaison.battement = d.battement;
    arreterRepli();
    surveillerSilence();
    if (etat.projetWeb) lireContexte().catch(() => {});
    // Rattrape ce qui a changé avant l'abonnement : pendant une coupure, mais aussi entre le premier
    // chargement de la page et ce « bonjour » (un changement fait là n'est poussé à personne). Le flux n'est
    // dit ouvert qu'ensuite : tout changement postérieur arrive par lui.
    if (etat.occupe) actualiser(0);
    else { try { await charger({ garderMessage: true, siChange: true }); } catch { actualiser(); } }
    if (liaison.source === source) marquerFlux('ouvert');
  });
  ecouter('main', surMain);
  ecouter('contexte', () => surContexte().catch(() => {}));
  ecouter('battement', () => {});
  ecouter('conversation', surConversation);
  ecouter('propositions', () => actualiser());
  // Une écriture faite par cette page (saisie, annulation, reprise) : la page s'est mise à jour depuis la réponse.
  const propre = (d) => {
    const ids = d.ecritures ?? (d.ecriture ? [d.ecriture] : []);
    return ids.length > 0 && ids.every((id) => etat.ecritures.has(id));
  };
  // Un événement arrivé avant la réponse de l'écriture de cette page (son identifiant n'est pas encore connu) attend
  // cette réponse : il est alors ignoré s'il la porte.
  const enSuspens = [];
  ecrituresEnVol.apres = () => { const vus = enSuspens.splice(0); if (vus.some((d) => !propre(d))) actualiser(); };
  const surEcriture = (d) => {
    if (propre(d)) return;
    if (ecrituresEnVol.n > 0 && (d.ecritures?.length || d.ecriture)) { enSuspens.push(d); return; }
    actualiser();
  };
  ecouter('brouillon', surEcriture);
  ecouter('projet', surEcriture);
  ecouter('bon', () => actualiser(0));
  ecouter('fin', () => { source.close(); fluxTombe(); });
  source.onerror = () => {
    // Le ticket ne vaut qu'une fois : la reconnexion automatique d'EventSource échouerait. On la fait nous-mêmes.
    if (liaison.source !== source) return;
    source.close();
    fluxTombe();
  };
}

/** Le flux est tombé : repli par interrogation lente, et reconnexion après une attente croissante. */
function fluxTombe(definitif = false) {
  clearTimeout(liaison.silence);
  liaison.source = null;
  if (etat.projetWeb?.retire) { arreterRepli(); marquerFlux('fermé'); return; }
  if (definitif) {
    // Le jeton n'est plus reconnu : le studio a été relancé (nouveau jeton). Inutile d'insister.
    arreterRepli();
    marquerFlux('fermé');
    etat.message = { variant: 'error', titre: 'Studio relancé ou adresse périmée', texte: 'Ouvrez la nouvelle adresse affichée au lancement du studio.' };
    if (etat.projet) dessiner();
    return;
  }
  marquerFlux('repli');
  demarrerRepli();
  if (liaison.reconnexion) return;
  const attente = Math.min(30000, 1000 * 2 ** liaison.essais);
  liaison.essais += 1;
  liaison.reconnexion = setTimeout(ouvrirFlux, attente);
}
