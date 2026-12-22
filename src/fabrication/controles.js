// Contrôles dérivés du modèle (docs/fabrication.md, rang 4) : des vérifications en boîte noire que
// toute application fabriquée doit passer, déduites du seul modèle résolu et jouées par l'API en mode
// essai. Elles ne remplacent pas les scénarios : elles ratissent ce qu'un analyste n'écrit pas — chaque
// case de la matrice des droits, refus compris, chaque contrainte d'attribut, chaque transition
// interdite, l'accès direct à ce qu'une liste ne montre pas.
//
// Ce qui est attendu se déduit du modèle par des règles simples, écrites une seconde fois, sans
// s'appuyer sur le moteur de référence. Un écart est donc soit un défaut de la cible, soit un défaut de
// ces règles ; dans les deux cas il mérite d'être regardé.
//
// Une seule famille fait exception, et le dit : « reference » (controles/reference.js) compare ce que
// sert l'application à ce que sert l'exécution de référence sur le même modèle et le même jeu d'essai.
// Elle ne se joue que si un oracle est fourni — donc pour une vraie cible.
//
// Chaque famille vit dans son module de controles/ et exporte une fonction async (contexte) => void ;
// le contexte commun (transports, notation, réinitialisation, personas) et les aides partagées sont dans
// controles/contexte.js. Ajouter une famille : un fichier, et une ligne à FAMILLES_JOUEES, à sa place
// dans l'ordre (l'ordre des lignes est celui du jeu et du compte rendu). Le nom de la famille n'est écrit
// que dans le registre : la famille note par noter(description, ok, detail), déjà lié à ce nom.
import { creerContexte } from './controles/contexte.js';
import { controlerAnonyme } from './controles/anonyme.js';
import { controlerDroits } from './controles/droits.js';
import { controlerCloisonnement } from './controles/cloisonnement.js';
import { controlerPortee } from './controles/portee.js';
import { controlerVoies } from './controles/voies.js';
import { controlerFichiers } from './controles/fichiers.js';
import { controlerPersonnel } from './controles/personnel.js';
import { controlerTransitions } from './controles/transitions.js';
import { controlerExclusions } from './controles/exclusions.js';
import { controlerRemplacements } from './controles/remplacements.js';
import { controlerHistorique } from './controles/historique.js';
import { controlerJournal } from './controles/journal.js';
import { controlerDelais } from './controles/delais.js';
import { controlerDocuments } from './controles/documents.js';
import { controlerNumerotation } from './controles/numerotation.js';
import { controlerCourriels } from './controles/courriels.js';
import { controlerReprise } from './controles/reprise.js';
import { controlerValidation } from './controles/validation.js';
import { controlerAgregats } from './controles/agregats.js';
import { controlerExports } from './controles/exports.js';
import { controlerCalendriers } from './controles/calendriers.js';
import { controlerAssistants } from './controles/assistants.js';
import { controlerMinuteurs } from './controles/minuteurs.js';
import { controlerAppels } from './controles/appels.js';
import { controlerParametres } from './controles/parametres.js';
import { controlerReference } from './controles/reference.js';

export { premierEcart, rolesDeModule, composantsAgreges } from './controles/contexte.js';

/** Registre ordonné des familles : nom, titre du compte rendu, fonction qui la joue. */
const FAMILLES_JOUEES = [
  { nom: 'anonyme', titre: 'Rien n\'est servi sans authentification', jouer: controlerAnonyme },
  { nom: 'droits', titre: 'Matrice des droits : chaque persona, chaque entité, chaque attribut, refus compris', jouer: controlerDroits },
  { nom: 'cloisonnement', titre: 'Accès direct refusé à ce qu\'une liste ne montre pas', jouer: controlerCloisonnement },
  { nom: 'portee', titre: 'Cloisonnement par structure : rôles réservés (for) valant pour les seules personnes rattachées, portée des rôles sur les entités cloisonnées (listes, fiche, agrégats, écritures, canaux 9a à 9d), écriture de l\'organisation par un rôle transverse', jouer: controlerPortee },
  { nom: 'voies', titre: 'Autres voies d\'accès : conditions d\'un écran fermé, API déclarées et leurs champs, OpenAPI de chacun', jouer: controlerVoies },
  { nom: 'fichiers', titre: 'Fichiers joints : lus par leur déposant et par qui lit l\'enregistrement, type et taille contrôlés au dépôt et au rattachement, jamais rattachés par qui ne les lit pas', jouer: controlerFichiers },
  { nom: 'personnel', titre: 'Tâches et notifications : servies aux seules personnes concernées, compteurs égaux aux listes, notification d\'autrui introuvable', jouer: controlerPersonnel },
  { nom: 'transitions', titre: 'Transitions interdites refusées, avec le motif annoncé ; l\'état ne change que par une transition, hors reprise de données', jouer: controlerTransitions },
  { nom: 'exclusions', titre: 'Personnes écartées des approbateurs (excludeApprovers) : ni attendues, ni tâche, accord refusé (403), étape jamais passée faute d\'un autre approbateur', jouer: controlerExclusions },
  { nom: 'remplacements', titre: 'Remplaçant d\'un approbateur absent (delegation) : attendu à sa place dès la demande déjà en attente et jusqu\'à l\'arrêt, décision aux deux noms, une seule par tour, pas de chaîne, personne écartée jamais remplaçante', jouer: controlerRemplacements },
  { nom: 'historique', titre: 'Historique des actes : une entrée au nom de qui agit, nom figé à l\'acte, motif copié, servi comme la fiche (refus et portée compris), valeurs filtrées et liens, lu par l\'ancien approbateur', jouer: controlerHistorique },
  { nom: 'journal', titre: 'Journal des modifications : une écriture acceptée laisse une entrée fidèle (personne, rôles, avant et après), une valeur tue n\'y figure pas, une écriture refusée n\'en laisse aucune, lecture au seul droit history, suppressions et exports aux rôles sans limite', jouer: controlerJournal },
  { nom: 'delais', titre: 'Délais par étape : nombre, moyenne et plus long délai égaux à ceux des décisions de l\'historique des enregistrements que la personne voit, étapes passées exclues, refus sans accès à l\'entité', jouer: controlerDelais },
  { nom: 'documents', titre: 'Documents d\'un enregistrement : rendu à la demande selon la rubrique documents, la lecture et la portée du rôle qui le cite (403, 404), mention « non définitif », valeurs canoniques égales à celles de la référence (à la demande et figées, PDF compris), document figé attaché et son code de vérification résolu, spécimens jamais servis', jouer: controlerDocuments },
  { nom: 'numerotation', titre: 'Références séquentielles : une ligne chargée numérotée avance le compteur, deux attributions donnent n et n + 1, une validation à blanc ne consomme rien, un numéro attribué par une transition est gardé à la nouvelle soumission, le compteur repart à chaque période', jouer: controlerNumerotation },
  { nom: 'courriels', titre: 'Courriels : un par notification au canal email, à l\'adresse de la fiche, avec le seul texte que le modèle admet (rien de la demande en « notice »), lien servi au seul destinataire', jouer: controlerCourriels },
  { nom: 'reprise', titre: 'Reprise de données : lancée selon la rubrique imports (403, liste, OpenAPI), fenêtre fermée (409), contrôle à blanc sans écriture, compte rendu égal à celui de la référence, application refusée sur un autre fichier, un autre plan, un autre opérateur ou un lot qui a des refus, application sans événement ni notification ni appel, marque et historique, valeurs égales à celles de la référence, second passage inchangé', jouer: controlerReprise },
  { nom: 'validation', titre: 'Contraintes des attributs et membres obligatoires', jouer: controlerValidation },
  { nom: 'agregats', titre: 'Agrégats : composants servis selon les droits, comptes cohérents avec les listes, cloisonnement', jouer: controlerAgregats },
  { nom: 'exports', titre: 'Export d\'un tableau d\'écran : exactement les lignes et les colonnes que la personne voit (portée et droits compris), classeur Excel relu, écran non servi refusé', jouer: controlerExports },
  { nom: 'calendriers', titre: 'Calendriers : servis selon les droits, la fenêtre d\'une période retient exactement les éléments qui la touchent', jouer: controlerCalendriers },
  { nom: 'assistants', titre: 'Assistants : validation par étape, erreurs rendues à leur étape, toutes à la dernière', jouer: controlerAssistants },
  { nom: 'minuteurs', titre: 'Minuteurs : rien à l\'initialisation, prochaine échéance calculée, une exécution par échéance, échéances manquées fusionnées', jouer: controlerMinuteurs },
  { nom: 'appels', titre: 'Appels sortants : envoi aussitôt, clé d\'idempotence stable, délais de reprise de la table, résultat émis une fois, aucun appel sans transition validée', jouer: controlerAppels },
  { nom: 'parametres-applicatifs', titre: 'Paramètres applicatifs : lus par tous, modifiés selon les droits, bornes et types refusés, journal, version et retour au défaut, effet d\'une valeur aux bornes comparé à la référence', jouer: controlerParametres },
  { nom: 'reference', titre: 'Mêmes métadonnées, mêmes listes, mêmes agrégats, mêmes tâches et mêmes tentatives d\'appel que l\'exécution de référence', jouer: controlerReference },
];

/** Titre de chaque famille, dans l'ordre du jeu. */
export const FAMILLES = Object.fromEntries(FAMILLES_JOUEES.map((f) => [f.nom, f.titre]));

/**
 * Joue les contrôles dérivés du modèle.
 * @param {{ modele: object, essai: object, transport: Function, oracle?: Function, familles?: string[], ressources?: Map }} options
 *   transport : celui de l'exécuteur de scénarios ((méthode, chemin, { requete, corps, persona }) → { status, corps }) ;
 *   oracle : le même transport vers l'exécution de référence du même modèle (famille « reference ») ;
 *   familles : les familles à jouer (toutes par défaut) ; ressources : celles de l'essai (fichiers d'import des étapes import).
 * @returns {Promise<{ ok: boolean, total: number, reussis: number, familles: object, controles: object[] }>}
 */
export async function jouerControles({ modele, essai, transport, oracle = null, familles = null, ressources = null }) {
  const { controles, noter, ...commun } = creerContexte({ modele, essai, transport, oracle, ressources });
  for (const famille of FAMILLES_JOUEES) {
    // Le nom de la famille ne s'écrit qu'ici : ses contrôles sont notés sous le nom de sa ligne du registre.
    const noterIci = (description, ok, detail) => noter(famille.nom, description, ok, detail);
    if (!familles || familles.includes(famille.nom)) await famille.jouer({ ...commun, noter: noterIci });
  }

  await commun.reinitialiser();
  const parFamille = {};
  for (const c of controles) {
    parFamille[c.famille] ??= { total: 0, reussis: 0 };
    parFamille[c.famille].total += 1;
    if (c.ok) parFamille[c.famille].reussis += 1;
  }
  const reussis = controles.filter((c) => c.ok).length;
  return { ok: reussis === controles.length, total: controles.length, reussis, familles: parFamille, controles };
}

/** Compte rendu lisible des contrôles : les échecs en détail, le reste en chiffres. */
export function rapportControles(bilan) {
  const lignes = [];
  for (const [famille, titre] of Object.entries(FAMILLES)) {
    const f = bilan.familles[famille];
    if (!f) continue;
    lignes.push(`${f.reussis === f.total ? '✔' : '✘'} ${titre} : ${f.reussis}/${f.total}`);
    for (const c of bilan.controles.filter((x) => x.famille === famille && !x.ok)) lignes.push(`    ${c.description}${c.detail ? ` — ${c.detail}` : ''}`);
  }
  lignes.push('');
  lignes.push(`${bilan.total} contrôle(s) dérivé(s) du modèle : ${bilan.reussis} réussi(s), ${bilan.total - bilan.reussis} en échec`);
  return lignes.join('\n');
}
