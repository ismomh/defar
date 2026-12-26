// Studio, client : état de la page (projet, propositions, vue ouverte, saisies en cours…), racine du dessin et route
// tirée de l'ancre (#/, #/anomalies[?gravite=&module=&fonctionnalite=], #/besoin, #/bon (bon de livraison), #/assistant, #/brouillon,
// #/brouillon/revue (relecture du brouillon entier), #/livrees, #/livrees/effet, #/propositions, #/propositions/p3, #/nouvelle, et le groupe « Modèle » : #/modele/<vue>[/<adresse d'un élément>]).
// L'adresse d'un élément du modèle se lit par ../adresses.js, partagé avec le serveur (décision 3).
import { elementDeLAdresse } from '../adresses.js';

export const racine = document.getElementById('studio');

export const etat = {
  projet: null,
  projetWeb: null, // Studio Web seulement (contexte.js) : { id, libelle, moi, droit, main, version, depart, assistant } ; null en local
  propositions: [],
  proposition: null, // proposition affichée (complète)
  // Version relue (conception-edition-directe.md, section 12) : celle de la revue réellement dessinée, { id, version }.
  // La proposition relue par le flux peut être rangée dans `proposition` avant d'être dessinée (redessin reporté sous
  // une saisie, vues en cours de lecture) : seule cette version est envoyée avec l'acceptation.
  versionMontree: null,
  decisions: {}, // ligne d'une proposition → 'garder' | 'ecarter' (aucun choix d'avance)
  entraines: [], // lignes écartées avec une autre, dont elles dépendent : { indice, par, message }
  rejeu: null, // scénarios rejoués sur les choix faits (GET /api/propositions/<id>/scenarios)
  rejeuCle: null,
  effets: null, // effet des lignes sensibles sur le jeu d'essai, par proposition : { cle, effets }
  message: null, // { variant, titre, texte, liens: [{ libelle, href }] }
  occupe: false,
  formulaire: { demande: '', perimetre: '', operations: '' },
  conversation: null, // conversation en cours ou dernière (GET /api/conversation)
  moteur: null, // moteur d'IA et sa disponibilité
  // element : élément du modèle visé (« Proposer un changement ») ; mode : « discuter » ou « proposer » choisi
  // depuis le dernier envoi (null : celui de la conversation affichée, mémorisé dans sa fiche).
  conv: { demande: '', suite: false, element: null, mode: null },
  recherche: '', // texte du champ de recherche de la barre du haut
  index: null, // index du modèle actuel (GET /api/modele/index) : listes de la vue d'ensemble, du menu et des colonnes
  fiches: new Map(), // fiches lues (GET /api/modele/element) : clé de l'élément → { empreinte de l'espace, fiche }
  filtres: {}, // texte du filtre de la colonne d'objet, par vue du groupe « Modèle »
  matriceDepliee: null, // module déplié dans la matrice des rôles applicatifs (vue « Droits »)
  structures: null, // arbre des structures du jeu d'essai (GET /api/modele/structures), vue « Structures »
  personneChoisie: null, // persona choisi dans la vue « Structures » (« voir en tant que »)
  groupesOuverts: {}, // groupes de la colonne d'objet ouverts par l'analyste, par vue : Set de modules
  anomalies: null, // GET /api/anomalies (filtres de la route)
  modeleApercu: null, // aperçu de l'écran choisi (GET /api/modele/apercu)
  modeleApercuCle: null,
  personaModele: null, // persona choisi pour l'aperçu d'un écran du modèle
  brouillon: null, // GET /api/brouillon
  relecture: null, // relecture du brouillon entier (GET /api/brouillon/relecture), vue « Relecture du brouillon »
  sujetRevue: null, // ce que relisent la revue et ses vues : l'identifiant de la proposition, ou « brouillon »
  scenarios: null, // GET /api/scenarios : liste et état du dernier passage de chacun, vue « Scénarios »
  passage: null, // dernier passage du scénario ouvert (GET /api/scenarios/passage)
  vocabulaire: null, // ce qu'une étape peut dire dans un module (GET /api/scenarios/vocabulaire), lu à l'ouverture d'un formulaire
  jeuEnCours: null, // scénario en train d'être joué (« module:id »), ou « * » pour tous
  passageArrete: null, // scénario dont le dernier passage s'est arrêté sur une panne : { id, message }
  besoin: null, // GET /api/besoin
  bon: null, // GET /api/bon : { enCours, erreur, bon }
  explication: null, // GET /api/modele/explication : réponse à la question de l'adresse (vue « Droits », « Expliquer un droit »)
  signataires: {}, // nom saisi par signataire du bon (analyste, responsable), tant qu'il n'a pas signé
  vues: null, // vues métier de la proposition affichée (lignes retenues)
  vuesCle: null,
  apercu: null, // « Ce que verra l'utilisateur » (GET /api/propositions/<id>/apercu)
  apercuCle: null,
  persona: null, // persona choisi pour l'aperçu
  indirectsOuverts: { groupes: [], ecrans: [] }, // revue : groupes et écrans touchés indirectement dépliés
  personasRevue: [], // personas ajoutés à la page de revue exportée (en plus de ceux qui montrent chaque écran une fois)
  onglets: {}, // onglet ouvert par groupe d'onglets (revue, besoin)
  motifs: {}, // motif saisi par hypothèse
  rejet: null, // hypothèse dont le motif de rejet est en cours de saisie
  retourDemande: null, // étape du brouillon visée, en attente de confirmation
  saisieRetour: false, // saisie du retour d'un relecteur ouverte (revue demandée)
  tracesDepliees: new Set(), // exigences dont le détail de traçabilité est ouvert (page Besoin)
  listesDepliees: new Set(), // listes tronquées montrées en entier (page Besoin : « exigences »)
  menuEtroitDeplie: false, // menu déplié sur un écran étroit (non mémorisé)
  // Écritures faites par cette page (identifiants rendus par les routes des saisies directes) : les événements du flux
  // qui les portent sont ignorés, la page s'étant déjà mise à jour depuis la réponse (décision 16 du chantier 13).
  ecritures: new Set(),
  // Saisie directe (chantier 13) : panneau ouvert par un menu d'actions, confirmation en cours, ligne d'état de la
  // fiche ; valeurs d'un formulaire redessiné quand un champ « recharger » change ({ id, valeurs }) ; formulaire de
  // création d'une règle ouvert près d'un champ de condition ({ id, module, fonctionnalite } : la fonctionnalité dont
  // la page lit la fiche pour ses choix), à part du panneau (étape 8).
  panneau: null,
  confirmation: null,
  statutSaisie: null,
  // Ligne d'état qu'une saisie porte vers la page qu'elle ouvre : { adresse, statut } (saisie.js, porterStatut).
  statutSuivant: null,
  valeursPanneau: null,
  panneauRegle: null,
  // Mise à jour de l'application en service (GET /api/mise-a-jour) : l'état lu, les réponses en cours par question
  // ({ choix, valeur, perte, ouverte }), le dernier refus, le numéro saisi pour la version.
  miseAJour: null,
  majSaisies: {},
  majErreur: null,
  majVersion: null,
  composantChoisi: null, // composant choisi dans le plan d'un écran : { ecran (clé de sa fiche), pointeur }
  creation: null, // écran en cours de création (vue-creation-ecran.js) : choix faits et dernière préparation du serveur
};

/** Studio Web : pourquoi le projet est en lecture (« retire » : la personne n'en est plus membre ; « archive » : le projet est archivé ; « lecteur » : son droit ; « main » : une autre personne le modifie), ou null. */
export const lectureWeb = () => {
  const w = etat.projetWeb;
  if (!w) return null;
  if (w.retire) return 'retire';
  if (w.archive) return 'archive';
  if (w.droit === 'lecteur') return 'lecteur';
  return w.main && w.main.id !== w.moi.id ? 'main' : null;
};
/** Studio Web : l'assistant n'est pas offert à cette personne sur ce projet. */
export const sansAssistant = () => Boolean(etat.projetWeb && !etat.projetWeb.assistant);

/**
 * Vues du groupe « Modèle » (#/modele/<vue>…). « parametres » et « structures » n'ont d'entrée au menu que si le
 * modèle s'en sert ; « application » (modules, capacités, menu, connexion) et « essai » (personas et données d'essai)
 * portent sur tout le projet ; « regles » (fonctionnalités et règles) n'en a pas : on y vient par les liens et la recherche.
 */
export const VUES_MODELE = ['objets', 'cycles', 'ecrans', 'droits', 'automatismes', 'parametres', 'documents', 'reprises', 'structures', 'regles', 'application', 'essai', 'scenarios'];
const PAGES_SIMPLES = { '/': 'accueil', '/propositions': 'propositions', '/nouvelle': 'nouvelle', '/assistant': 'assistant', '/brouillon': 'brouillon', '/brouillon/revue': 'relecture', '/livrees': 'livrees', '/livrees/effet': 'effet', '/besoin': 'besoin', '/bon': 'bon' };
/** Pages du Studio Web seulement (publication.js, membres.js) : dans le studio local, leur adresse ouvre la vue d'ensemble. */
const PAGES_WEB = { '/publier': 'publier', '/versions': 'versions', '/membres': 'membres' };

/**
 * Route de l'ancre : { vue, … }. Groupe « Modèle » : { vue, element } où element est l'élément de l'adresse (null
 * sans élément : la vue ouvre le résumé d'un module) ; une adresse qui ne désigne rien donne { vue, element: null,
 * adresseInvalide: true }. Anomalies : { vue: 'anomalies', filtres: { gravite, module, fonctionnalite } }.
 */
/** Ancre sans le persona choisi (?persona=…), qui ne change pas la vue : la route et le dessin l'ignorent. */
function sansPersona(h) {
  const i = h.indexOf('?');
  if (i < 0) return h;
  const q = new URLSearchParams(h.slice(i + 1));
  if (!q.has('persona')) return h;
  q.delete('persona');
  const reste = q.toString();
  return reste ? `${h.slice(0, i)}?${reste}` : h.slice(0, i);
}

/**
 * Persona écrit dans l'adresse (« ?persona=chef-logistique ») : aperçu d'une proposition, d'un brouillon ou d'un
 * écran du modèle. Un lien partagé, ou un rechargement, montre le même persona.
 */
export function personaDeLAdresse() {
  const h = location.hash;
  const i = h.indexOf('?');
  return i < 0 ? null : new URLSearchParams(h.slice(i + 1)).get('persona') || null;
}

/** Écrit le persona choisi dans l'adresse, sans naviguer (ni hashchange ni nouvelle entrée d'historique). */
export function ecrirePersonaDansLAdresse(id) {
  const h = location.hash || '#/';
  const i = h.indexOf('?');
  const base = i < 0 ? h : h.slice(0, i);
  const q = new URLSearchParams(i < 0 ? '' : h.slice(i + 1));
  if (id) q.set('persona', id); else q.delete('persona');
  const reste = q.toString();
  const nouvelle = reste ? `${base}?${reste}` : base;
  if (nouvelle !== location.hash) history.replaceState(history.state, '', nouvelle);
}

/** Route de l'adresse ouverte, ou d'une autre (celle d'un lien survolé). */
export const route = (ancre = location.hash) => {
  const h = sansPersona(ancre.replace(/^#/, '') || '/');
  const m = /^\/propositions\/(p\d+)$/.exec(h);
  if (m) return { vue: 'revue', id: m[1] };
  const a = /^\/anomalies(?:\?(.*))?$/.exec(h);
  if (a) {
    const q = new URLSearchParams(a[1] ?? '');
    const filtres = Object.fromEntries(['gravite', 'module', 'fonctionnalite'].map((k) => [k, q.get(k) || null]));
    if (!filtres.module) filtres.fonctionnalite = null;
    return { vue: 'anomalies', filtres };
  }
  const v = /^\/modele\/([a-z]+)(\/.*|\?.*)?$/.exec(h);
  if (v && VUES_MODELE.includes(v[1])) {
    // Pages « Créer un écran » et « Écrire un scénario » : la fonctionnalité qui le reçoit est dans l'adresse.
    const c = ['ecrans', 'scenarios'].includes(v[1]) ? /^\?nouveau=([^/&]+)\/([^/&]+)$/.exec(v[2] ?? '') : null;
    if (c) { try { return { vue: v[1], element: null, creation: { module: decodeURIComponent(c[1]), fonctionnalite: decodeURIComponent(c[2]) } }; } catch { /* adresse illisible */ } }
    if (!v[2] || v[2] === '/') return { vue: v[1], element: null };
    const element = elementDeLAdresse(`#${h}`);
    return element ? { vue: v[1], element } : { vue: v[1], element: null, adresseInvalide: true };
  }
  // « Saisir une proposition » demande du JSON : page de développement, absente du Studio Web.
  if (h === '/nouvelle' && etat.projetWeb) return { vue: 'accueil' };
  return { vue: PAGES_SIMPLES[h] ?? (etat.projetWeb ? PAGES_WEB[h] : null) ?? 'accueil' };
};
