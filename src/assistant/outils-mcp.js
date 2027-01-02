// Outils de l'assistant exposés à un modèle d'IA (docs/assistant.md) : partagés par le serveur MCP
// (bin/assistant-mcp.js) et par les moteurs du studio qui appellent les outils dans le processus (moteurs
// « api » et « simulé », src/assistant/moteurs/). Les scénarios tenus à l'écart restent cachés à l'IA.
import { DESCRIPTION_OPERATIONS, capacitesAbregees, filtrerResume, lireReference, schemaOperations } from './outils.js';
import { lecteurDElements } from './elements.js';
import { SORTES_FICHE } from '../studio/fiches.js';
import { tableDesTypes } from '../operations-types.js';
import { appliquerOperations, ErreurEdition } from '../edition.js';
import { questionsLues } from './questions.js';
import { masquerAnomalies, masquerProposition, masquerTenusAEcart, sansCellesDeLAnalyste, verifierPourAssistant } from './scenarios.js';

/** Consigne générale donnée au client à l'initialisation du serveur MCP. */
export const INSTRUCTIONS = 'Outils pour faire évoluer une application defar décrite par un modèle. Lisez le projet (projet_resume, avec « module » quand la demande vise un module, puis element_lire pour un élément, avant projet_lire pour un fichier entier), proposez des changements par opérations typées (proposer), jouez les scénarios (scenarios_jouer, au besoin sur la proposition avant acceptation), présentez à l\'analyste les résumés calculés et les signalements, puis appliquez seulement ce qu\'il accepte (accepter). Une capacité non activée (projet_resume, « capacites ») s\'active par une ligne activerCapacite placée avant les lignes qui s\'en servent, dans la même proposition ; une capacité « onDemand » ne s\'active qu\'en citant dans le pourquoi le besoin qui l\'exige. Pour lever une ambiguïté, posez-lui une question par un cas concret (questions_poser).';

/** Consigne du serveur lancé en mode Discuter (--mode discuter) : lecture seule. */
export const INSTRUCTIONS_DISCUTER = 'Outils pour lire une application defar décrite par un modèle, en mode Discuter : répondez aux questions de l\'analyste d\'après le projet (projet_resume, element_lire, projet_lire, projet_valider, scenarios_jouer, catalogue_resume, reference_lire). Aucun outil ne propose ni ne modifie : pour une évolution, l\'analyste passe en mode Proposer. Pour lever une ambiguïté, posez-lui une question par un cas concret (questions_poser).';

const PERIMETRE = {
  type: 'array',
  description: 'Ce que la demande de l\'analyste touche. Chaque élément : { module } (tout le module), { module, entite | fonctionnalite | role | regle | enumeration }, ou { application: true } pour le manifeste (app.json : application, modules, rôles applicatifs, menu). Tout changement hors de ce périmètre sera signalé à l\'analyste.',
  items: { type: 'object', properties: { application: { type: 'boolean' }, module: { type: 'string' }, entite: { type: 'string' }, fonctionnalite: { type: 'string' }, role: { type: 'string' }, regle: { type: 'string' }, enumeration: { type: 'string' } } },
};

/** Ce que l'IA peut dire de sa proposition pour la rendre facile à décider ; rien n'y est obligatoire. */
const PRESENTATION = {
  resume: { type: 'string', description: 'Ce que cela change pour les gens, en une phrase.' },
  blocs: { type: 'array', description: 'Opérations liées ; lignes : rangs depuis 0.', items: { type: 'object', properties: { titre: { type: 'string' }, effet: { type: 'string' }, lignes: { type: 'array', items: { type: 'integer' } } }, required: ['titre', 'lignes'] } },
  remplace: { type: 'string', description: 'Retouche : la proposition (p3) que celle-ci remplace en entier.' },
};

/**
 * Modes d'une conversation (docs/assistant.md, « Modes Discuter et Proposer ») : en mode « discuter »,
 * l'IA répond aux questions de l'analyste sans rien modifier ; en mode « proposer », elle prépare des
 * propositions. Le mode est imposé par les outils servis, pas seulement par la consigne.
 */
export const MODES = ['discuter', 'proposer'];
export const MODE_PAR_DEFAUT = 'proposer';
export const LIBELLES_MODES = { discuter: 'Discuter', proposer: 'Proposer' };
/** Ce que fait chaque mode, tel que le studio l'écrit au-dessus de la demande (composant Saisie). */
export const AIDES_MODES = {
  discuter: 'Discuter : questions et explications, aucune modification',
  proposer: 'Proposer : l\'assistant prépare des changements que vous relirez',
};
/** Outils qui écrivent dans le registre des propositions ou dans le projet : jamais servis en mode Discuter. */
export const OUTILS_QUI_ECRIVENT = ['proposer', 'refuser', 'accepter', 'annuler'];

/** Ajouté à la description de proposer quand la personne a autorisé l'application d'office (conception-application-d-office.md). */
const AVEC_OFFICE = ' La personne a autorisé l\'application d\'office : si rien n\'y demande une relecture, la proposition est appliquée aussitôt au brouillon, jamais publiée. La réponse le dit sous « application » : appliquee, ou les raisons pour lesquelles elle attend. Une variante à comparer, ou un point dont vous doutez, se propose avec aRelire: true. annuler retire du brouillon une de vos propositions appliquées.';

/** Mode vérifié (absent : « proposer ») ; TypeError pour une valeur inconnue. */
export function verifierMode(mode) {
  if (mode === undefined || mode === null) return MODE_PAR_DEFAUT;
  if (!MODES.includes(mode)) throw new TypeError(`mode inconnu : « ${mode} » (${MODES.join(' ou ')})`);
  return mode;
}

/** Message rendu à l'IA qui appelle un outil d'écriture en mode Discuter. */
export const refusModeDiscuter = (nom) => `outil « ${nom} » refusé : la conversation est en mode Discuter (questions et explications, aucune modification). L'analyste peut passer en mode Proposer.`;

/**
 * Outils d'une session (ouvrirSession) : [{ name, description, inputSchema, executer }]. Avec
 * `decision: false` (moteurs du studio : c'est l'analyste qui décide dans le studio), l'outil accepter
 * n'est pas proposé. Avec `mode: 'discuter'`, aucun outil qui écrit (OUTILS_QUI_ECRIVENT) n'est servi :
 * la liste rendue porte son mode (propriété `mode`), et executerOutil refuse ces outils. `office` : la personne a autorisé
 * l'application d'office de ce qui est proposé ({ empeche } : pas en ce moment, pour cette raison) ; annuler est alors servi.
 */
export function creerOutils(session, { decision = true, mode = MODE_PAR_DEFAUT, journal = true, office = null } = {}) {
  verifierMode(mode);
  const lireElement = lecteurDElements();
  // Journal des saisies directes (décision 13 et section 13 de conception-edition-directe.md) : les réponses à proposer
  // et accepter portent, sous « saisies », les saisies de l'analyste faites depuis l'appel précédent (depuis la
  // création des outils pour le premier) ; la session retient le rang du journal déjà transmis (saisies faites,
  // annulées, refaites ou défaites par un retour : saisies.js, saisiesDepuis). Les moteurs du studio le reçoivent dans
  // le message de l'analyste (journal: false).
  const avecJournal = journal && typeof session.saisiesDepuis === 'function';
  let repere = null;
  if (avecJournal) { const s = session.saisiesDepuis(null); repere = { brouillon: s.brouillon, rang: s.rang }; }
  const joindreSaisies = (reponse) => {
    if (!avecJournal) return reponse;
    const s = session.saisiesDepuis(repere);
    repere = { brouillon: s.brouillon, rang: s.rang };
    return s.lignes.length ? { ...reponse, saisies: { lignes: s.lignes, ...(s.autres ? { autres: s.autres } : {}) } } : reponse;
  };
  // Décision 13 : la version (empreinte de l'état) sur laquelle les résumés d'une proposition ont été montrés à ce
  // client, par proposer puis par chaque réponse « ecrit: false » d'accepter. accepter n'écrit que sur elle : une
  // proposition rejouée ailleurs depuis (le studio rejoue à l'ouverture d'une revue) est d'abord remontrée.
  const montrees = new Map();
  const outils = [
    {
      name: 'projet_resume',
      description: 'Résumé du projet : modules, entités avec leurs attributs et relations, énumérations, rôles et leurs fonctionnalités, fichiers des fonctionnalités ; paramètres applicatifs de chaque module (libellé, type, défaut, bornes) et ceux que chaque rôle peut modifier ; capacités (chacune disponible, activée ou non, avec son niveau « default » ou « onDemand » et ses usages) et notions acceptées sans effet. À appeler en premier. Avec « module » (un nom ou une liste), seulement ce ou ces modules (les autres sont nommés dans autresModules) et les capacités en abrégé : à préférer dès que la demande vise un module.',
      inputSchema: { type: 'object', properties: { module: { description: 'Module (ou liste de modules) à résumer seul', anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' }, minItems: 1 }] } } },
      // Capacités : seulement quand la session sait les dire (une session de test peut n'avoir que resumer).
      executer: async ({ module } = {}) => {
        const resume = session.resumer();
        if (module === undefined || module === null) return { ...resume, ...(session.capacites ? await session.capacites() : {}) };
        const filtre = filtrerResume(resume, module);
        if (!session.capacites) return filtre;
        const { capacites, differees } = await session.capacites();
        return { ...filtre, capacites: capacitesAbregees(capacites), ...(differees?.length ? { differees } : {}) };
      },
    },
    {
      name: 'projet_fichiers',
      description: 'Fichiers du projet : « fichiers », les fichiers de métadonnées (chemins relatifs, à lire par projet_lire) ; « ressources », les fichiers non JSON (gabarits PDF sous templates/, logo et polices sous assets/, fichiers d\'essai sous data/files/), décrits par leur extraction, jamais par leurs octets : format, taille, dimensions d\'une image, famille d\'une police et, pour un gabarit, l\'inventaire de ses champs (nom, type, options), à relier aux sources d\'un document (lierChampDeDocument). Une ressource se dépose par l\'analyste seul ; vous pouvez citer celles qui sont là.',
      inputSchema: { type: 'object', properties: {} },
      executer: () => ({ fichiers: session.fichiers(), ressources: session.ressources() }),
    },
    {
      name: 'projet_lire',
      description: 'Contenu d\'un fichier de métadonnées du projet (JSON), par exemple modules/reservations/domain.json.',
      inputSchema: { type: 'object', properties: { fichier: { type: 'string' } }, required: ['fichier'] },
      // Les scénarios tenus à l'écart (holdout) ne sont pas montrés à l'IA.
      executer: ({ fichier }) => { const doc = session.lire(fichier); return masquerTenusAEcart(fichier, doc, session.espace); },
    },
    {
      name: 'element_lire',
      description: 'Fiche d\'un seul élément du modèle, la même que le studio montre (en données, sans rendu) : pour une entité, ses attributs, relations, règles qui la valident, relations entrantes, cycles, accès des rôles, cloisonnement et « utilisePar » (écrans, règles, rôles qui s\'en servent) ; de même pour un cycle, une transition, un écran, un rôle, un rôle applicatif, les droits d\'un module, un automatisme, un paramètre, une règle, une fonctionnalité ou un module. À lire avant le fichier entier (projet_lire), utile pour le contenu d\'un écran. Désignez l\'élément par « adresse » (adresse du studio, #/modele/…) ou par sorte, module et nom (plus fonctionnalite pour un cycle, une transition, un écran ou un automatisme, et cycle pour une transition).',
      inputSchema: {
        type: 'object',
        properties: {
          sorte: { type: 'string', enum: SORTES_FICHE },
          module: { type: 'string' },
          nom: { type: 'string' },
          fonctionnalite: { type: 'string' },
          cycle: { type: 'string' },
          adresse: { type: 'string' },
        },
      },
      executer: (entree) => lireElement(session.actualiser(), entree),
    },
    {
      name: 'catalogue_resume',
      description: 'Modules du catalogue réutilisables par une dépendance : version, éléments exportés (entités, rôles, règles, événements), types d\'éléments fournis (ex. workflow) et leurs opérations, points d\'extension et fichiers. Un module qui porte « activation » est une capacité : il se déclare par activerCapacite (niveau, capacités d\'exécution, exigences d\'exploitation, contrainte de version proposée), jamais par ajouter.',
      inputSchema: { type: 'object', properties: {} },
      executer: () => session.catalogue(),
    },
    {
      name: 'catalogue_lire',
      description: 'Contenu d\'un fichier du catalogue (chemin relatif au catalogue, ex. rh-socle/domain.json ou business-lifecycle/schemas/workflow.schema.json).',
      inputSchema: { type: 'object', properties: { fichier: { type: 'string' } }, required: ['fichier'] },
      executer: ({ fichier }) => session.lireCatalogue(fichier),
    },
    {
      name: 'reference_lire',
      description: 'Documentation de la plateforme : sans argument, la liste des fichiers ; avec « fichier », son contenu. Métamodèle (docs/metamodele.md), scénarios (docs/scenarios.md), schémas JSON (schemas/*.schema.json) et applications d\'exemple à imiter (examples/gestion-salles, examples/suivi-achats).',
      inputSchema: { type: 'object', properties: { fichier: { type: 'string' } } },
      // Les exemples de référence ont aussi des scénarios tenus à l'écart : masqués de même.
      executer: ({ fichier }) => masquerTenusAEcart(fichier, lireReference(fichier)),
    },
    {
      name: 'projet_valider',
      description: 'Anomalies du projet tel qu\'il est (erreurs et points d\'attention du validateur).',
      inputSchema: { type: 'object', properties: {} },
      // Les anomalies d'un scénario tenu à l'écart sont masquées (une mention générique).
      executer: async () => {
        const v = await session.valider();
        return { ...v, anomalies: masquerAnomalies(v.anomalies, session.espace) };
      },
    },
    {
      name: 'scenarios_jouer',
      description: 'Joue les scénarios sur le moteur de référence (rien n\'est écrit) : tous, ceux d\'une fonctionnalité, ou un seul. Rend les scénarios réussis et, pour chaque échec, l\'étape et les écarts constatés, ainsi que les parties à implémenter encore absentes (leur comportement par défaut a servi). Avec « proposition », joue sur le projet tel que cette proposition en attente le laisserait, scénarios ajoutés compris.',
      inputSchema: {
        type: 'object',
        properties: {
          fonctionnalite: { type: 'string', description: 'Ex. saisir-demandes ou conges:saisir-demandes' },
          scenario: { type: 'string', description: 'Un seul scénario (ex. demande-nominale)' },
          proposition: { type: 'string', description: 'Identifiant d\'une proposition en attente' },
        },
      },
      executer: (entree) => session.jouerScenarios(entree),
    },
    {
      name: 'proposer',
      description: 'Propose des changements, sous forme d\'opérations typées, pour répondre à une demande de l\'analyste. Rien n\'est écrit : la plateforme applique les opérations sur une copie, calcule un résumé par changement, signale ce qui sort du périmètre déclaré, ce qui est supposé et ce qui supprime, et valide le résultat. Si des anomalies sont introduites, corrigez-les par une nouvelle proposition complète. Quand un point est ambigu, demandez un exemple concret à l\'analyste plutôt que de supposer.' + (office ? AVEC_OFFICE : ''),
      // Les opérations des types du catalogue (« job.planifier ») s'ajoutent à celles du noyau dès que la table
      // des types est chargée (session.types(), attendue au démarrage des serveurs et des moteurs).
      get inputSchema() {
        return {
          type: 'object',
          properties: {
            demande: { type: 'string', description: 'La demande de l\'analyste, telle qu\'il l\'a formulée.' },
            perimetre: PERIMETRE,
            ...PRESENTATION,
            operations: { type: 'array', description: DESCRIPTION_OPERATIONS, items: sansRedites(sansCellesDeLAnalyste(schemaOperations(tableDesTypes(session.espace?.catalogue)))), minItems: 1 },
            ...(office ? { aRelire: { type: 'boolean', description: 'Vrai : ne pas appliquer d\'office, laisser la personne décider.' } } : {}),
          },
          required: ['demande', 'perimetre', 'operations'],
        };
      },
      // La réponse ne répète pas les opérations (l'assistant vient de les écrire) : une grosse proposition
      // resterait sinon illisible pour le client, qui n'y verrait plus la validité ni les anomalies.
      executer: async ({ aRelire, ...entree }) => {
        await session.types?.();
        verifierPourAssistant(entree, session.actualiser());
        const { version, ...proposee } = await session.proposer(entree);
        montrees.set(proposee.id, version);
        // Un renommage met à jour les scénarios tenus à l'écart : ces changements et leurs anomalies sont masqués.
        const avant = session.espace;
        const { espace: apres } = appliquerOperations(avant, entree.operations.map(({ pourquoi, hypothese, ...op }) => op));
        const { lignes, ...p } = masquerProposition(proposee, avant, apres);
        const application = !office ? null : aRelire === true ? { appliquee: false, raisons: ['vous avez demandé qu\'elle soit relue'] } : office.empeche ? { appliquee: false, raisons: [office.empeche] } : await appliquerDOffice(session, proposee.id);
        return joindreSaisies({ ...p, ...(application ? { application } : {}), lignes: lignes.map(abregerLigne) });
      },
    },
    {
      name: 'accepter',
      description: 'Écrit dans le projet une proposition acceptée par l\'analyste, en entier ou seulement certaines de ses lignes (indices). À n\'appeler que sur décision explicite de l\'analyste ; il peut aussi décider dans le studio (npm run studio), où chaque proposition est visible. N\'écrit que sur l\'état où ses résumés vous ont été rendus (par proposer, ou par la réponse précédente d\'accepter) : si le projet a changé depuis (une saisie de l\'analyste, une autre acceptation, une revue rouverte dans le studio), ou si vous n\'avez pas reçu cette proposition, rien n\'est écrit (ecrit: false) et la réponse porte ses résumés sur l\'état actuel, avec ce qui a changé (marques) ; montrez-les à l\'analyste, puis rappelez accepter s\'il confirme. Une proposition périmée (statut « périmée ») ne s\'accepte plus : proposez-en une nouvelle. Comme celle de proposer, la réponse porte « saisies » quand l\'analyste a modifié directement le brouillon depuis votre appel précédent : tenez-en compte.',
      inputSchema: { type: 'object', properties: { id: { type: 'string' }, indices: { type: 'array', items: { type: 'integer' } } }, required: ['id'] },
      executer: async ({ id, indices }) => joindreSaisies(await (async () => {
        // Décision 13 (conception-edition-directe.md) : la version relue est celle que ce client a reçue (proposer, ou
        // la réponse « ecrit: false » précédente) ; une proposition qu'il n'a jamais reçue est d'abord rejouée sur
        // l'état actuel et montrée, sans rien écrire. Si l'état a changé depuis, rien n'est écrit et l'assistant reçoit
        // les nouveaux résumés (marques comprises), qu'un second appel accepte.
        if (!montrees.has(id)) {
          await session.rejouer(id);
          return { ecrit: false, ...propositionRejouee(session, id, `la proposition ${id} n'a pas encore été montrée dans cette session : voici ses résumés sur l'état actuel ; rien n'est écrit. Montrez-les à l'analyste, puis rappelez accepter s'il confirme`, montrees) };
        }
        try {
          const r = await session.accepter(id, indices ?? null, { version: montrees.get(id) });
          montrees.delete(id);
          return { ...r, erreurs: masquerAnomalies(r.erreurs, session.espace) };
        } catch (e) {
          if (!(e instanceof ErreurEdition) || !['proposition-rejouee', 'proposition-perimee'].includes(e.code)) throw e;
          return { ecrit: false, ...propositionRejouee(session, id, e.message, montrees) };
        }
      })()),
    },
    {
      name: 'refuser',
      description: 'Refuse une proposition en attente (rien n\'est écrit) : par exemple celle qu\'une nouvelle proposition complète remplace après des anomalies. Elle reste visible, refusée, dans le studio.',
      inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
      executer: ({ id }) => session.refuser(id),
    },
    {
      name: 'annuler',
      description: 'Retire du brouillon une de vos propositions appliquées, sans toucher aux changements faits depuis. Refusé, sans rien écrire, si d\'autres changements s\'appuient dessus, ou si elle est publiée. À n\'appeler que si la personne le demande, ou pour corriger votre propre erreur.',
      inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
      executer: async ({ id }) => {
        if (office.empeche) throw new ErreurEdition(office.empeche);
        if (session.proposition(id).source !== 'assistant' && !office.agent) throw new ErreurEdition(`la proposition ${id} n'est pas de vous : elle s'annule dans le studio`);
        // Ce qu'une personne a accepté elle-même (un droit retiré, par exemple) ne se défait pas sans elle.
        if (session.proposition(id).statut === 'acceptée' && !session.proposition(id).decision?.office) throw new ErreurEdition(`une personne a accepté ${id} elle-même : elle s'annule dans le studio`);
        const { changements: _tenus, ...r } = await session.annuler(id);
        return { ...r, statut: 'en attente', message: 'Retirée du brouillon. Elle reste visible dans le studio, à garder ou à écarter.' };
      },
    },
    {
      name: 'questions_poser',
      description: 'Pose une ou plusieurs questions à l\'analyste quand un point de la demande est ambigu. Demandez un cas concret (« Donnez un exemple de… ») plutôt qu\'une confirmation fermée. Réponses possibles connues : 2 à 4 « choix », retenus d\'un clic. Entre deux écrans : une proposition par variante, citée dans son choix ; le studio les montre côte à côte. La réponse viendra dans une prochaine demande. Ne bloque pas : continuez avec l\'hypothèse la plus prudente, marquée hypothese: true.',
      inputSchema: {
        type: 'object',
        properties: { questions: { type: 'array', minItems: 1, items: { type: 'object', properties: { question: { type: 'string' }, exemple: { type: 'string' }, choix: { type: 'array', maxItems: 4, items: { type: 'object', properties: { libelle: { type: 'string' }, proposition: { type: 'string' } }, required: ['libelle'] } } }, required: ['question'] } } },
        required: ['questions'],
      },
      executer: ({ questions }) => {
        // Une variante citée doit exister : sinon l'analyste choisirait entre des écrans qu'on ne peut pas lui montrer.
        for (const { proposition } of questionsLues(questions).flatMap((q) => q.choix ?? [])) if (proposition) session.proposition(proposition);
        return { enregistrees: (questions ?? []).length, message: 'Questions transmises à l\'analyste.' };
      },
    },
  ];
  const servis = outils.filter((o) => (decision || o.name !== 'accepter') && (office || o.name !== 'annuler') && (mode !== 'discuter' || !OUTILS_QUI_ECRIVENT.includes(o.name)));
  Object.defineProperty(servis, 'mode', { value: mode });
  return servis;
}

/** Ce que l'IA apprend de l'application d'office de sa proposition. */
async function appliquerDOffice(session, id) {
  const { appliquee, raisons, etape, hypotheses } = await session.appliquer(id);
  return { appliquee, ...(appliquee ? { etape, ...(hypotheses ? { hypotheses } : {}) } : { raisons }) };
}

const enMot = (t) => (typeof t === 'string' ? t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() : null);
/**
 * Schéma sans les descriptions qui ne font que répéter le nom de leur propriété (« entite » : « Entité ») : elles
 * n'apprennent rien au modèle d'IA et se paient à chaque conversation.
 */
export function sansRedites(schema) {
  if (Array.isArray(schema)) return schema.map(sansRedites);
  if (!schema || typeof schema !== 'object') return schema;
  return Object.fromEntries(Object.entries(schema).map(([cle, v]) => {
    if (cle !== 'properties') return [cle, sansRedites(v)];
    return [cle, Object.fromEntries(Object.entries(v).map(([nom, p]) => {
      const { description, ...reste } = p;
      return [nom, sansRedites(description !== undefined && [enMot(nom), nom === 'label' ? 'libelle' : null].includes(enMot(description)) ? reste : p)];
    }))];
  }));
}

/** Ligne rendue à l'assistant : l'opération par son nom, et les changements sensibles par leur seule étiquette. */
const abregerLigne = ({ operation, sensibles, ...l }) => ({ ...l, op: operation.op, ...(sensibles?.length ? { sensibles: [...new Set(sensibles.map((x) => x.etiquette))] } : {}) });

/**
 * Réponse d'accepter quand rien n'est écrit parce que l'état a changé (décision 13) : statut calculé, message, et les
 * lignes rejouées (résumés et signalements, opérations en abrégé) avec les anomalies introduites, scénarios tenus à
 * l'écart masqués. Pour une proposition périmée, la raison et les numéros des lignes en cause, sans leurs résumés.
 */
function propositionRejouee(session, id, message, montrees) {
  const p = session.proposition(id);
  // La version rendue est celle que le prochain appel d'accepter attendra (décision 13).
  if (p.statut === 'en attente') montrees.set(id, p.version);
  else montrees.delete(id);
  if (p.statut !== 'en attente') {
    return { id, statut: p.statut, message, peremption: p.peremption?.texte ?? null, lignesEnCause: (p.peremption?.lignes ?? []).map((l) => l.indice).concat(Number.isInteger(p.peremption?.echec?.indice) ? [p.peremption.echec.indice] : []) };
  }
  const avant = session.espace;
  const { espace: apres } = appliquerOperations(avant, p.operations.map(({ pourquoi, hypothese, ...op }) => op));
  const { lignes, introduites, corrigees, valide } = masquerProposition(p, avant, apres);
  return {
    id, statut: p.statut, message, valide, introduites, corrigees,
    lignes: lignes.map(({ pourquoi, ...l }) => abregerLigne(l)),
    ...(p.rejeu?.marques ? { marques: p.rejeu.marques } : {}),
  };
}

/** Fautes de forme écrites au plus dans un refus. */
const FAUTES_MAX = 20;

/**
 * Texte d'un refus pour l'IA : une ligne par faute de forme, ou l'échec d'une opération, avec le nombre de celles qui la
 * suivent et n'ont pas été contrôlées.
 */
function texteDuRefus(e) {
  if (!(e instanceof ErreurEdition)) return e.message;
  const ligne = ({ message, indice }) => `${message}${indice !== undefined ? ` (opération ${indice})` : ''}`;
  if (e.erreurs?.length > 1) {
    const reste = e.erreurs.length - FAUTES_MAX;
    return [...e.erreurs.slice(0, FAUTES_MAX).map(ligne), ...(reste > 0 ? [`et ${reste} autre${reste > 1 ? 's' : ''} opération${reste > 1 ? 's' : ''} à corriger`] : [])].join('\n');
  }
  const n = e.nonControlees;
  return `${ligne(e)}${n ? ` ; ${n > 1 ? `les ${n} opérations suivantes n'ont pas été contrôlées` : 'l\'opération suivante n\'a pas été contrôlée'}` : ''}`;
}

/** Exécute un outil ; rend { texte, erreur } (texte JSON compact du résultat, ou message d'erreur). */
export async function executerOutil(outils, nom, entree = {}) {
  const outil = outils.find((o) => o.name === nom);
  if (!outil && outils.mode === 'discuter' && OUTILS_QUI_ECRIVENT.includes(nom)) return { texte: refusModeDiscuter(nom), erreur: true, refuse: true };
  if (!outil) return { texte: `outil inconnu : ${nom}`, erreur: true };
  try {
    const resultat = await outil.executer(entree ?? {});
    // JSON compact (décision 13) : l'indentation coûtait jusqu'aux deux tiers d'un résultat, pour une IA qui n'en a
    // pas besoin.
    return { texte: JSON.stringify(resultat), erreur: false, resultat };
  } catch (e) {
    return { texte: texteDuRefus(e), erreur: true };
  }
}
