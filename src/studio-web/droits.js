// Droits de conception du Studio Web (docs/conception-studio-web.md, W3 et section 4) : la table fermée des routes du
// studio d'un projet. Une route absente de la table est refusée ; tests/studio-web-droits.test.js échoue si
// src/studio/serveur.js sert une route que la table ne connaît pas. Aucun lien avec les rôles de l'application conçue.

/** Droits d'un membre, du plus faible au plus fort. */
export const DROITS = ['lecteur', 'concepteur', 'responsable'];
export const LIBELLES_DROITS = { lecteur: 'Lecteur', concepteur: 'Concepteur', responsable: 'Responsable' };

/** Droit exigé par chaque acte. L'assistant demande en plus une autorisation à part (section 7). */
const EXIGES = { lire: 'lecteur', modifier: 'concepteur', publier: 'responsable', importer: 'responsable', gerer: 'responsable', assistant: 'concepteur' };

export const permet = (droit, acte) => DROITS.indexOf(droit) >= 0 && acte in EXIGES && DROITS.indexOf(droit) >= DROITS.indexOf(EXIGES[acte]);

/** Versions du projet que fait la livraison, et non une publication. */
export const PHRASES_DE_LIVRAISON = { preparer: 'Version préparée', rouvrir: 'Préparation rouverte', repetition: 'Compte rendu de répétition déposé', service: 'Version mise en service' };

/**
 * Routes de l'API d'un projet : [méthode, chemin, acte, options]. « lire » n'écrit ni le modèle ni le brouillon, même
 * en POST (jouer les scénarios, essayer). `brouillon` : l'acte écrirait dans le projet publié s'il n'y avait pas de
 * brouillon ; la passerelle en ouvre donc un d'abord, et seule la publication change le projet. `version` : l'acte
 * écrit l'archive d'une version livrée, gardée comme une publication, sous cette phrase. `sansFabrique` : avec une
 * fabrique (fabrications.js), l'archive et le fichier à télécharger se font d'un même geste, et la route est fermée.
 */
export const ROUTES = [
  ['GET', /^\/api\/(projet|anomalies|propositions|conversation|conversations|saisies|besoin)$/, 'lire'],
  // Aides de la page « Besoin » ; un document Word y est lu en mémoire, rien d'écrit.
  ['GET', /^\/api\/besoin\/(suggestions|ecarts)$/, 'lire'],
  ['POST', /^\/api\/besoin\/lire$/, 'lire'],
  ['GET', /^\/api\/moteur$/, 'lire', { adapter: 'moteur' }],
  ['GET', /^\/api\/propositions\/p\d+(\/(vues|apercu|scenarios|effets))?$/, 'lire'],
  ['GET', /^\/api\/automatismes\/(creation|format|essai)$/, 'lire'],
  ['GET', /^\/api\/modele\/(index|element|recherche|structures|schema|apercu|explication)$/, 'lire'],
  ['GET', /^\/api\/suites$/, 'lire'],
  ['GET', /^\/api\/(documents\/apercu|apercu\/historique|reprises\/essai|fonctionnalites\/copie)$/, 'lire'],
  ['GET', /^\/api\/apparence\/(logo|police)$/, 'lire'],
  ['GET', /^\/api\/brouillon(\/(relecture|vues|apercu))?$/, 'lire'],
  ['GET', /^\/api\/bon(\/(page|detail))?$/, 'lire'],
  ['GET', /^\/api\/revues\/[^/]+$/, 'lire'],
  ['GET', /^\/api\/flux$/, 'lire', { flux: true }],
  ['POST', /^\/api\/flux\/ticket$/, 'lire'],
  ['GET', /^\/api\/scenarios(\/(essai|passage|vocabulaire))?$/, 'lire'],
  ['POST', /^\/api\/scenarios\/jouer$/, 'lire'],
  // « Créer un écran » : les choix appliqués en mémoire, rien d'écrit.
  ['POST', /^\/api\/ecrans\/preparer$/, 'lire'],
  ['GET', /^\/api\/ecrans\/(reglages|copie|galerie|vignette)$/, 'lire'],
  ['POST', /^\/api\/fonctionnalites\/preparer$/, 'lire'],
  // Une règle qu'on compose : ses mots, son essai sur le jeu d'essai, l'étape de scénario qui la refait ; rien d'écrit.
  ['GET', /^\/api\/regles\/vocabulaire$/, 'lire'],
  ['POST', /^\/api\/regles\/(essai|scenario)$/, 'lire'],
  // Un tableau ou un formulaire lu en mémoire, puis l'objet qu'il donnerait : rien d'écrit.
  ['POST', /^\/api\/objets\/(lire|lignes|preparer)$/, 'lire'],
  // « Générer… » : préparé en mémoire, puis écrit comme une saisie.
  ['POST', /^\/api\/objets\/generer\/preparer$/, 'lire'],
  ['POST', /^\/api\/objets\/generer$/, 'modifier'],
  // Modèles de cycle de vie ; ceux de l'organisation ne sont changés que par un administrateur du studio, quel que soit
  // son droit sur le projet : la passerelle les écrit elle-même (acte à part, qu'aucun droit de membre ne donne).
  ['GET', /^\/api\/modeles-de-cycle$/, 'lire', { adapter: 'modeles' }],
  ['GET', /^\/api\/modeles-de-cycle\/extrait$/, 'lire'],
  ['POST', /^\/api\/modeles-de-cycle\/organisation$/, 'organisation'],
  ['POST', /^\/api\/maquettes$/, 'lire', { adapter: 'maquettes' }],
  ['POST', /^\/api\/essayer$/, 'lire', { adapter: 'essai' }],
  ['POST', /^\/api\/saisies(\/(annuler|refaire))?$/, 'modifier'],
  ['POST', /^\/api\/essai\/(corriger|annuler)$/, 'modifier'],
  ['POST', /^\/api\/ressources$/, 'modifier'],
  ['POST', /^\/api\/propositions$/, 'modifier'],
  ['POST', /^\/api\/propositions\/p\d+\/(refuser|recalculer|revue|retours|retouches|annotations|annuler)$/, 'modifier'],
  // Application d'office, sur demande : elle ouvre elle-même le brouillon, au nom de la proposition.
  ['POST', /^\/api\/propositions\/appliquer$/, 'modifier'],
  ['POST', /^\/api\/propositions\/p\d+\/accepter$/, 'modifier', { brouillon: true }],
  ['POST', /^\/api\/hypotheses\/[A-Za-z][A-Za-z0-9-]*\/(confirmer|rejeter)$/, 'modifier', { brouillon: true }],
  ['POST', /^\/api\/documents\/approuver$/, 'modifier', { brouillon: true }],
  ['POST', /^\/api\/brouillon\/(ouvrir|revenir|revue|annotations|abandonner)$/, 'modifier'],
  ['POST', /^\/api\/bon\/(fabriquer|reserves|signer)$/, 'modifier'],
  ['POST', /^\/api\/brouillon\/publier$/, 'publier'],
  ['GET', /^\/api\/dossier$/, 'lire'],
  ['GET', /^\/api\/mise-a-jour$/, 'lire'],
  ['POST', /^\/api\/mise-a-jour\/decider$/, 'modifier'],
  ['POST', /^\/api\/mise-a-jour\/repetition$/, 'publier', { version: { repetition: PHRASES_DE_LIVRAISON.repetition } }],
  ['POST', /^\/api\/mise-a-jour\/(preparer|rouvrir)$/, 'publier', { sansFabrique: true, version: PHRASES_DE_LIVRAISON }],
  ['POST', /^\/api\/conversation$/, 'assistant'],
  ['POST', /^\/api\/conversation\/arreter$/, 'modifier'],
];

/** Règle d'une route, ou null : la passerelle répond alors « introuvable ». */
export function regleDeLaRoute(methode, chemin) {
  const r = ROUTES.find(([m, motif]) => m === methode && motif.test(chemin));
  return r ? { acte: r[2], ...(r[3] ?? {}) } : null;
}
