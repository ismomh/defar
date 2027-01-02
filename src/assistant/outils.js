// Outils de l'assistant de cadrage (docs/assistant.md) : les opérations d'édition (edition.js) exposées
// comme outils typés à un modèle d'IA, quel qu'il soit. L'assistant ne voit et ne produit que des
// opérations ; c'est la plateforme qui applique, valide, compare et résume, de façon déterministe.
//
// Une proposition déclare son périmètre (ce que la demande de l'analyste touche) ; chaque opération
// porte sa justification et dit si elle est faite par hypothèse. La plateforme calcule, opération par
// opération, les changements, et signale ce qui sort du périmètre, ce qui est supposé, ce qui supprime.
import { champActeur } from '../acteur.js';
import { annoter } from './annotations.js';
import { appliquerOperations, ErreurEdition, NOMS_OPERATIONS, proposer } from '../edition.js';
import { chargerTableDesTypes, definitionsDeLOperation, elementDuModule, schemaDeLOperation, tableDesTypes } from '../operations-types.js';
import { clonerEspace, ecrireEspace, fichiersRetires, ouvrirEspace, validerEspace } from '../espace.js';
import { sousVerrou, transaction } from '../ecriture.js';
import { comparer } from '../comparaison.js';
import { defaireChangement } from '../defaire.js';
import Ajv from 'ajv/dist/2020.js';
import { effetsDesLignes, empreinteEspace, empreintesEcrites, fichiersPerimes, lignesChangees, marquesDuRejeu, ouvrirRegistre, statutEnregistre } from './propositions.js';
import { empreinteElement as empreinteDElement, empreintesFichiers } from '../empreintes.js';
import { randomBytes } from 'node:crypto';
import { cloreSaisiesEnCours, defaireOuRefaire, enregistrerSaisie, etapeDeSaisiesOuverte, libelleElement, lireJournal, pileDesSaisies, saisiesDepuis } from './saisies.js';
import { attenteChangee } from '../etapes-scenario.js';
import { jouerScenariosEspace, OPERATIONS_SUR_UN_SCENARIO, ressourcesMasquees, resumesPourLAssistant } from './scenarios.js';
import { extraireRessource, sorteDeRessource } from '../ressources.js';
import { inventaireDe } from '../documents.js';
import { abandonnerBrouillon, brouillonOuvert, dossierBrouillon, enregistrerEtape, etapesActives, etatsDeLEtape, ouvrirBrouillon, publierBrouillon, revenirAEtape } from './brouillon.js';
import { avecLieux } from '../anomalies.js';
import { decrireLieu, lecteurEspace } from '../lieux.js';
import { releverSensibles } from '../sensibles.js';
import { etatDesCapacites } from '../capacites.js';
import { lireCatalogueDisponible } from '../projet.js';
import { controlerSelection, liensDActivation, refusApplication } from './liens-capacites.js';
import { hypothesesDe, raisonsDeRelire, scenariosPerdus } from './office.js';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const texte = (description) => ({ type: 'string', description });
const objet = (description) => ({ type: 'object', description });
// Le module d'une opération est un module local : dit une fois lui aussi, dans DESCRIPTION_OPERATIONS.
const MODULE = { type: 'string' };
// Nom d'un élément que sa clé dit déjà (document, reprise, prefixe) : une description ne ferait que la répéter.
const NOM = { type: 'string' };
// pourquoi et hypothese, communs à toutes les opérations : expliqués une seule fois, dans la description de la
// liste des opérations de l'outil proposer (DESCRIPTION_OPERATIONS), et non dans chacune (chantier 13, étape 4 :
// la liste fermée aurait porté le contexte d'une demande ciblée au-delà de sa cible).
const COMMUN = {
  pourquoi: { type: 'string' },
  hypothese: { type: 'boolean' },
};
export const DESCRIPTION_OPERATIONS = 'Chaque opération porte pourquoi : ce qui, dans la demande de l\'analyste, la justifie (une phrase) ; module, sans autre précision, est un module local ; '
  + 'et hypothese: true si la demande ne dit pas explicitement de faire cela (une supposition à faire confirmer).';

/** Paramètres propres de chaque opération (docs/edition.md). */
const PARAMETRES = {
  ajouterEntite: { module: MODULE, entite: texte('Nom de l\'entité (PascalCase)'), definition: objet('Définition de l\'entité, forme de domain.json (label, attributes, relations, key…)') },
  supprimerEntite: { module: MODULE, entite: texte('Entité') },
  ajouterAttribut: { module: MODULE, entite: texte('Entité'), attribut: texte('Nom de l\'attribut (camelCase)'), definition: objet('Définition, forme de domain.json (type, label, required…)') },
  modifierAttribut: { module: MODULE, entite: texte('Entité'), attribut: texte('Attribut'), changements: objet('Propriétés à changer ; une valeur null retire la propriété') },
  supprimerAttribut: { module: MODULE, entite: texte('Entité'), attribut: texte('Attribut') },
  ajouterRelation: { module: MODULE, entite: texte('Entité'), relation: texte('Nom de la relation'), definition: objet('Définition, forme de domain.json (kind, target, inverse…)') },
  supprimerRelation: { module: MODULE, entite: texte('Entité'), relation: texte('Relation') },
  ajouterEnumeration: { module: MODULE, enumeration: texte('Nom de l\'énumération (PascalCase)'), label: { type: 'string' }, valeurs: { type: 'array', minItems: 1, items: { type: 'object', properties: { code: texte('Code (MAJUSCULES)'), label: { type: 'string' } }, required: ['code', 'label'] } } },
  ajouterValeurEnumeration: { module: MODULE, enumeration: texte('Énumération'), code: texte('Code (MAJUSCULES)'), label: { type: 'string' } },
  accorderFonctionnalite: { module: MODULE, role: texte('Rôle du module'), fonctionnalite: texte('Fonctionnalité du module') },
  retirerFonctionnalite: { module: MODULE, role: texte('Rôle du module'), fonctionnalite: texte('Fonctionnalité du module') },
  renommer: { module: MODULE, genre: { type: 'string', enum: ['entite', 'membre', 'role', 'regle', 'parametre', 'document', 'reprise', 'action', 'code', 'transition', 'circuit', 'etape', 'fonctionnalite'], description: 'code : valeur d’une liste ou état d’un cycle de vie (avec enumeration). transition, circuit, etape : du cycle de vie de entite (etape : avec circuit). parametre : paramètre applicatif (settings.json) ; sa valeur en service est gardée. document : clé de documents.json ; les rôles, produce, signoffs.json, les constats des scénarios et le besoin suivent. reprise : clé de imports.json ; la rubrique imports des rôles, les étapes import des scénarios et le besoin suivent' }, ancien: texte('Nom actuel'), nouveau: texte('Nouveau nom'), entite: texte('Entité (membre, transition, circuit, etape)'), circuit: texte('Circuit (pour une etape)'), enumeration: texte('Liste (pour un code)') },
  creerApplication: { nom: texte('Nom technique de l\'application (kebab-case)'), label: { type: 'string' }, description: { type: 'string' }, version: texte('Version (défaut 0.1.0)'), cible: texte('Cible de fabrication (défaut spring-react)'), langue: texte('Langue (défaut fr)'), fuseau: texte('Fuseau horaire IANA (ex. Africa/Dakar)'), devise: texte('Devise (ex. XOF)') },
  ajouterModule: { module: texte('Nom du module local (kebab-case)'), label: { type: 'string' }, description: { type: 'string' }, version: texte('Version (défaut 0.1.0)') },
  ajouterDependance: { module: MODULE, dependance: texte('Module dont il dépend (local ou du catalogue)'), version: texte('Contrainte de version, obligatoire pour un module du catalogue (ex. ^1.4)'), utilise: { type: 'array', items: { type: 'string' }, description: 'Éléments exportés utilisés (ex. entities.Agent, rules.managerOf, elementTypes.workflow)' } },
  activerCapacite: { capacite: texte('Capacité à activer : du noyau (notifications, aggregates, files, externalApi, settings, actions, organization, documents, sequences, import, changes) ou module du catalogue qui porte un bloc activation (planification, integrations, business-lifecycle…)'), module: texte('Capacité du catalogue : module local qui s\'en sert (dépendance et types fournis ajoutés)'), version: texte('Capacité du catalogue : contrainte de version, obligatoire (ex. ^1.1)') },
  desactiverCapacite: { capacite: texte('Capacité à désactiver : du noyau (écrit false dans activations) ou module du catalogue (retiré du manifeste, avec les dépendances qui le visent)') },
  ajouterFonctionnalite: { module: MODULE, fonctionnalite: texte('Nom de la fonctionnalité (kebab-case)'), label: { type: 'string' }, description: { type: 'string' } },
  ajouterRole: { module: MODULE, role: texte('Nom du rôle du module'), label: { type: 'string' }, description: { type: 'string' }, fonctionnalites: { type: 'array', items: { type: 'string' }, description: 'Fonctionnalités du module accessibles' }, entites: objet('Droits sur les entités, forme de roles.json (entities)') },
  exporter: { module: MODULE, genre: { type: 'string', enum: ['entite', 'role', 'regle', 'evenement', 'parametre'] }, element: texte('Nom de l\'élément exporté'), acces: { type: 'string', enum: ['read', 'write'], description: 'Pour une entité : accès accordé aux autres modules (défaut read)' }, refusable: { type: 'boolean', description: 'Événement : un autre module peut le refuser' } },
  ajouterParametre: { module: MODULE, parametre: texte('Nom du paramètre applicatif (camelCase, ex. seuilValidationDrh)'), definition: objet('Forme de settings.json : label, description, type (integer, decimal, amount, boolean, date, enum), default, min et max (obligatoires pour un nombre), enum (énumération du module), unit') },
  modifierParametre: { module: MODULE, parametre: texte('Paramètre applicatif'), changements: objet('Propriétés à changer (label, description, default, min, max, unit…) ; null retire') },
  supprimerParametre: { module: MODULE, parametre: texte('Paramètre applicatif ; refusé tant qu\'une expression le lit. Ses droits write et son export sont retirés avec lui : déclarez au périmètre les rôles qui avaient ce droit') },
  accorderParametre: { module: MODULE, role: texte('Rôle du module'), parametre: texte('Paramètre applicatif du module que ce rôle pourra modifier en service (droit write ; la lecture est ouverte à tous)') },
  retirerParametre: { module: MODULE, role: texte('Rôle du module'), parametre: texte('Paramètre applicatif') },
  cloisonnerEntite: { module: MODULE, entite: texte('Entité dont les enregistrements sont cloisonnés par structure'), chemin: texte('Relation vers-un vers la structure (ex. structure : figée, prise par défaut à la création) ou chemin de relations vers-un qui y aboutit (ex. demandeur.structure : suit la personne réaffectée). Demande la capacité organization ; chaque rôle qui lit, écrit ou est désigné sur l\'entité doit ensuite recevoir sa portée (definirPortee)') },
  decloisonnerEntite: { module: MODULE, entite: texte('Entité qui cesse d\'être cloisonnée : chaque rôle la voit selon ses seuls droits et filtres') },
  definirPortee: { module: MODULE, role: texte('Rôle du module'), portee: { description: 'Portée du rôle sur les entités cloisonnées : « structure » (sa seule structure de rattachement), « descendants » (elle et celles qui en dépendent), { "level": "SITE" } (tout son niveau : la structure de ce niveau à laquelle la personne est rattachée, ou la première au-dessus), « all » (toutes, rôle transverse) ; null la retire. Demande la capacité organization' } },
  conditionnerRole: { module: MODULE, role: texte('Rôle du module'), structure: { type: ['string', 'null'], description: 'Clé de la structure (donnée du jeu d\'essai, ex. SITE-NORD) : le rôle ne vaut que pour les personnes qui y sont rattachées ; null retire la condition. Demande la capacité organization' }, includeDescendants: { type: 'boolean', description: 'true : les personnes rattachées aux structures qui en dépendent comptent aussi ; false (défaut, toujours écrit) : seulement celles rattachées à la structure même' } },
  ajouterRoleApplication: { role: texte('Nom du rôle applicatif (kebab-case)'), label: { type: 'string' }, description: { type: 'string' }, inclut: { type: 'array', minItems: 1, items: { type: 'string' }, description: 'Rôles de module inclus (module:rôle)' } },
  modifierDroits: { module: MODULE, role: texte('Rôle existant du module'), entite: texte('Entité du module'), acces: { type: 'string', enum: ['read', 'write', 'none'], description: 'Accès à l\'entité : read (consultation), write (consultation, création, modification, suppression), none' }, attributs: objet('Exceptions par attribut ou relation : { nom: read | write | none } ; null retire l\'exception'), filtre: { type: ['object', 'null'], description: 'Filtre des données visibles, forme de roles.json ({ rule, … }) ; null le retire' }, creation: { type: ['boolean', 'null'], description: 'Avec write : false retire le droit de créer ; null rétablit' }, modification: { type: ['boolean', 'null'], description: 'Avec write : false retire le droit de modifier ; null rétablit' }, suppression: { type: ['boolean', 'null'], description: 'Avec write : false retire le droit de supprimer ; null rétablit' }, modifications: { type: ['boolean', 'null'], description: 'true : lit le journal des modifications, anciennes valeurs comprises (objet suivi par behaviors.history) ; null retire' } },
  retirerDroits: { module: MODULE, role: texte('Rôle du module'), entite: texte('Entité') },
  ajouterEcran: { module: MODULE, fonctionnalite: texte('Fonctionnalité qui porte l\'écran'), ecran: texte('Identifiant de l\'écran (kebab-case, nom du fichier)'), titre: texte('Titre'), gabarit: texte('Gabarit wf (form, list, dashboard…), défaut form'), entite: texte('Entité affichée'), description: { type: 'string' }, contenu: { type: 'array', description: 'Composants, au format JSON de wf (nœud = objet à une clé), plus field, bind, transition, operation, roles' } },
  modifierEcran: { module: MODULE, ecran: texte('Identifiant de l\'écran'), changements: objet('title, description, template, entity ou header ; null retire') },
  ajouterComposant: { module: MODULE, ecran: texte('Identifiant de l\'écran'), parent: texte('Pointeur JSON du composant parent dans l\'écran (ex. /content/2/tabs/content/0) ; vide = racine de l\'écran'), slot: texte('Emplacement nommé du parent (ex. footer), sinon son contenu'), position: { type: 'integer', minimum: 0, description: 'Rang parmi les enfants (défaut : à la fin)' }, composant: { description: 'Le composant, objet à une clé : { "field": { "bind": "motif" } }' }, parentAttendu: { description: 'Facultatif : le composant parent tel qu\'il est au pointeur parent (ses enfants exceptés) ; s\'il a changé, refus position-perimee' } },
  retirerComposant: { module: MODULE, ecran: texte('Identifiant de l\'écran'), composant: texte('Pointeur JSON du composant (ex. /content/3)'), attendu: { description: 'Facultatif : le composant tel qu\'il y est, sans ses enfants (changé : refus position-perimee)' } },
  deplacerComposant: { module: MODULE, ecran: texte('Identifiant de l\'écran'), composant: texte('Pointeur JSON du composant à déplacer'), parent: texte('Pointeur JSON du nouveau parent ; vide = racine de l\'écran'), slot: texte('Emplacement nommé du parent'), position: { type: 'integer', minimum: 0, description: 'Rang dans la liste de destination, le composant une fois retiré (défaut : à la fin)' }, attendu: { description: 'Facultatif : le composant tel qu\'il y est, sans ses enfants (changé : refus position-perimee)' }, parentAttendu: { description: 'Facultatif : le nouveau parent tel qu\'il est (ses enfants exceptés)' } },
  modifierComposant: { module: MODULE, ecran: texte('Identifiant de l\'écran'), composant: texte('Pointeur JSON du composant'), changements: objet('Attributs à changer ; null retire l\'attribut'), type: texte('Nouveau type de composant (facultatif)'), attendu: { description: 'Facultatif : le composant tel qu\'il y est, sans ses enfants (changé : refus position-perimee)' } },
  ajouterWorkflow: { module: MODULE, fonctionnalite: texte('Fonctionnalité'), entite: texte('Entité du module'), attributEtat: texte('Attribut d\'état (énumération)'), initial: texte('État initial'), label: { type: 'string' }, final: { type: 'array', items: { type: 'string' }, description: 'États finaux' }, modifiables: { type: 'array', items: { type: 'string' }, description: 'États où l\'enregistrement reste modifiable' }, fichier: texte('Nom du fichier (défaut workflow.json)') },
  ajouterEtat: { module: MODULE, fonctionnalite: texte('Fonctionnalité du cycle'), code: texte('Code de l\'état (MAJUSCULES), ajouté à l\'énumération de l\'attribut d\'état'), label: { type: 'string' }, final: { type: 'boolean', description: 'État final' }, modifiable: { type: 'boolean', description: 'L\'enregistrement reste modifiable dans cet état' } },
  ajouterTransition: { module: MODULE, fonctionnalite: texte('Fonctionnalité du cycle'), transition: objet('Transition, forme du workflow (id, label, from, to, roles, when, requires, approval, onComplete…)'), position: { type: 'integer', minimum: 0 } },
  modifierTransition: { module: MODULE, fonctionnalite: texte('Fonctionnalité du cycle'), transition: texte('Identifiant de la transition'), changements: objet('Propriétés à changer (label, from, to, roles, when, requires, approval, onComplete, bulk…) ; null retire') },
  ajouterEtapeApprobation: { module: MODULE, fonctionnalite: texte('Fonctionnalité du cycle'), circuit: texte('Nom du circuit d\'approbation (approvals)'), etape: objet('Étape : label, approver ({ role } ou { rule }), when, timeout…'), position: { type: 'integer', minimum: 0 }, nouveauCircuit: objet('Pour créer le circuit : label, mode, onReject, onNoApprover…') },
  enregistrerAction: { module: MODULE, fonctionnalite: texte('Fonctionnalité, si elle est nouvelle'), action: texte('Nom (kebab-case)'), definition: objet('{ label, entity, steps }, forme de actions.json, entière ; lancée par onComplete: [{ run }] d\'une transition ou une réaction { run }') },
  supprimerAction: { module: MODULE, action: texte('Action que rien ne lance') },
  ajouterRegle: { module: MODULE, fonctionnalite: texte('Fonctionnalité'), regle: texte('Nom de la règle (camelCase)'), definition: objet('Définition, forme de rules.json (usage, entity, expr | toImplement, message, params…)') },
  modifierRegle: { module: MODULE, regle: texte('Nom de la règle'), changements: objet('Propriétés à changer ; null retire') },
  ajouterScenario: { module: MODULE, fonctionnalite: texte('Fonctionnalité'), scenario: objet('Scénario, forme de scenarios.json (id, label, covers, given, steps)'), position: { type: 'integer', minimum: 0 } },
  ajouterEtape: { module: MODULE, scenario: texte('Identifiant du scénario'), etape: objet('Étape, forme de scenarios.json (as, create | update | transition | read | list…, expect)'), position: { type: 'integer', minimum: 0 } },
  modifierScenario: { module: MODULE, scenario: texte('Identifiant du scénario'), changements: objet('label, description, covers (éléments couverts) ; null retire. L\'identifiant ne change pas') },
  supprimerScenario: { module: MODULE, scenario: texte('Identifiant du scénario ; retirez aussi les liens d\'exigence qui le citent (delierExigence)') },
  modifierEtape: { module: MODULE, scenario: texte('Identifiant du scénario'), position: { type: 'integer', minimum: 0, description: 'Rang de l\'étape (0 pour la première)' }, attendue: objet('L\'étape telle qu\'elle est à ce rang (si elle a changé : refus position-perimee)'), etape: objet('L\'étape entière qui la remplace ; un name changé est suivi par les étapes suivantes. Une attente (expect) changée ou retirée est signalée à l\'analyste') },
  deplacerEtape: { module: MODULE, scenario: texte('Identifiant du scénario'), position: { type: 'integer', minimum: 0, description: 'Rang de l\'étape (0 pour la première)' }, attendue: objet('L\'étape telle qu\'elle est à ce rang (si elle a changé : refus position-perimee)'), nouvellePosition: { type: 'integer', minimum: 0, description: 'Nouveau rang ; une étape reste après celle qui crée l\'enregistrement qu\'elle cite' } },
  retirerEtape: { module: MODULE, scenario: texte('Identifiant du scénario'), position: { type: 'integer', minimum: 0, description: 'Rang de l\'étape (0 pour la première)' }, attendue: objet('L\'étape telle qu\'elle est à ce rang (si elle a changé : refus position-perimee)') },
  ajouterEnregistrement: { module: texte('Module local du jeu de données ; absent : données propres du jeu d\'essai (trial.json)'), jeu: texte('Nom du jeu de données (fichier data/<jeu>.json)'), entite: texte('Entité (obligatoire pour créer le jeu ; qualifiée, ex. rh-socle:Agent, sans module)'), sorte: { type: 'string', enum: ['sample', 'seed'], description: 'sample : données d\'essai (défaut) ; seed : données de référence livrées' }, valeurs: objet('Valeurs de la ligne (relations par clé métier ou { ref }, _ref pour la nommer)') },
  ajouterPersona: { persona: texte('Identifiant du persona (kebab-case)'), label: texte('Qui est cette personne'), login: texte('Identifiant de connexion (clé de l\'entité des utilisateurs)'), roles: { type: 'array', items: { type: 'string' }, description: 'Rôles applicatifs' } },
  modifierPersona: { persona: texte('Identifiant du persona'), changements: objet('label, login ou roles') },
  supprimerPersona: { persona: texte('Persona') },
  modifierEnregistrement: { module: texte('Module du jeu ; absent : trial.json'), jeu: texte('Jeu de données du module'), entite: texte('Sans module : entité qualifiée'), position: { type: 'integer', minimum: 0 }, attendu: objet('Enregistrement lu à ce rang'), changements: objet('Valeurs ; null retire') },
  supprimerEnregistrement: { module: texte('Module du jeu ; absent : trial.json'), jeu: texte('Jeu de données du module'), entite: texte('Sans module : entité qualifiée'), position: { type: 'integer', minimum: 0 }, attendu: objet('Enregistrement lu à ce rang') },
  modifierEntreeMenu: { module: MODULE, fonctionnalite: texte('Fonctionnalité'), entree: texte('Entrée'), changements: objet('label, icon, category, screen') },
  supprimerEntreeMenu: { module: MODULE, fonctionnalite: texte('Fonctionnalité'), entree: texte('Entrée, retirée aussi des groupes') },
  modifierGroupeMenu: { groupe: texte('Groupe'), changements: objet('group, icon, items') },
  supprimerGroupeMenu: { groupe: texte('Groupe') },
  ajouterIcone: { icone: texte('projet-…'), label: texte('Nom'), dessin: objet('Formes'), couleursPropres: { type: 'boolean' } },
  modifierIcone: { icone: texte('projet-…'), changements: objet('label…') },
  supprimerIcone: { icone: texte('projet-…') },
  definirHorloge: { horloge: texte('Date et heure du jeu d\'essai (ex. 2027-01-04T08:00)') },
  ajouterNotification: { module: MODULE, notification: texte('Nom du modèle (kebab-case)'), definition: objet('Forme de notifications.json (label, entity, channels, subject, body, screen)') },
  ajouterEntreeMenu: { module: MODULE, fonctionnalite: texte('Fonctionnalité'), entree: objet('Entrée : id, label, icon, category, screen'), position: { type: 'integer', minimum: 0 } },
  ajouterGroupeMenu: { groupe: texte('Nom du groupe du menu de l\'application (ajoute des entrées s\'il existe)'), icone: texte('Icône Tabler (truck-delivery)'), depuis: texte('Module dont reprendre toutes les entrées'), entrees: { type: 'array', items: { type: 'string' }, description: 'Entrées choisies (module:entrée)' }, position: { type: 'integer', minimum: 0 } },
  definirAuthentification: { fournisseur: { type: 'string', enum: ['keycloak', 'oidc', 'ldap', 'database'] }, entite: texte('Entité des utilisateurs, qualifiée (ex. rh-socle:Agent)'), login: texte('Attribut de connexion'), email: texte('Attribut d\'adresse e-mail'), parametres: objet('Paramètres du fournisseur') },
  ajouterEvenement: { module: MODULE, evenement: texte('Nom de l\'événement, au passé (PascalCase, ex. DemandeValidee)'), label: { type: 'string' }, description: { type: 'string' }, entite: texte('Entité du module concernée ; sans entité pour un événement de minuteur sans pourChaque'), charge: objet('Charge utile : { champ: { type, from?, required?, description? } } ; from = attribut de l\'entité recopié'), version: { type: 'integer', minimum: 1, description: 'Version de la charge utile (défaut 1)' }, externe: { type: 'boolean', description: 'Publié hors de l\'application' }, livraison: objet('Options de livraison (delivery)') },
  ajouterAbonnement: { module: MODULE, fonctionnalite: texte('Fonctionnalité qui porte l\'abonnement (subscriptions.json)'), abonnement: texte('Identifiant (kebab-case, ex. declarer-absence-sirh)'), label: texte('Ce que fait l\'abonnement, à l\'infinitif (ex. Déclarer l\'absence au SIRH) : il compose la phrase lue par l\'analyste'), evenement: texte('Événement écouté : Nom, ou module:Nom pour celui d\'une dépendance'), quand: objet('Condition sur la charge utile (JSON Logic)'), reaction: objet('Une seule réaction : { notify: { to, template } }, { create: { entity, set } }, { run: "<action>" }, { callApi: "<api>" }, { transition: "<transition system>" }, { callService: { service, operation, with, onSuccess: { emit, payload }, onFailure: { emit } } } ou { toImplement: "…" }'), bloquant: { type: 'boolean', description: 'Avec run : en même temps, un refus arrête tout' }, position: { type: 'integer', minimum: 0 } },
  modifierEvenement: { module: MODULE, evenement: texte('Événement'), changements: objet('label, description, version, payload ; null retire') },
  supprimerEvenement: { module: MODULE, evenement: texte('Événement que rien n\'émet ni n\'écoute plus') },
  modifierAbonnement: { module: MODULE, fonctionnalite: texte('Fonctionnalité'), abonnement: texte('Abonnement'), changements: objet('label, event, when, reaction (entière), blocking ; null retire') },
  supprimerAbonnement: { module: MODULE, fonctionnalite: texte('Fonctionnalité'), abonnement: texte('Abonnement') },
  modifierNotification: { module: MODULE, notification: texte('Modèle de message'), changements: objet('label, description, channels, subject, body, screen ; null retire') },
  supprimerNotification: { module: MODULE, notification: texte('Modèle que rien n\'envoie plus') },
  supprimerAutomatisme: { module: MODULE, fonctionnalite: texte('Fonctionnalité'), element: texte('Traitement planifié, ou service qu\'aucun abonnement n\'appelle plus') },
  ajouterApi: { module: MODULE, fonctionnalite: texte('Fonctionnalité qui déclare l\'API (feature.json)'), api: objet('API, forme de feature.json (id, label, operation, entity, fields, transition…)'), position: { type: 'integer', minimum: 0 } },
  definirSimulation: { module: texte('Module local du service'), service: texte('Service (nom de l\'élément de type service)'), operation: texte('Opération du contrat (operationId)'), reponse: { description: 'Réponse simulée en essai : { status, body? }, { timeout: true } ou une liste de ces réponses (tentatives successives)' } },
  migrerElements: { module: MODULE, type: texte('Type d\'élément dont migrer les éléments vers la version courante (ex. job)') },
  confirmerHypothese: { identifiant: texte('Identifiant de l\'hypothèse du besoin (requirements.json, ex. H3)') },
  rejeterHypothese: { identifiant: texte('Identifiant de l\'hypothèse du besoin'), motif: texte('Pourquoi l\'analyste la rejette') },
  // Liste fermée de l'édition directe (docs/conception-edition-directe.md, section 8) : opérations aussi envoyées par
  // les surfaces de saisie du studio. Un élément désigné par sa position porte le contenu attendu (position-perimee).
  modifierEntite: { module: MODULE, entite: texte('Entité'), changements: objet('Seules label ({ singular, plural }, fusionné), description, display (attribut d\'affichage), referenceList, behaviors ({ audit, softDelete, optimisticLock, history } : true, false, ou null pour le défaut) ; key (clé métier, si aucune) ; null retire. Les attributs, relations, contraintes et le cloisonnement (behaviors.dataScope : cloisonnerEntite) ont leurs opérations') },
  modifierRelation: { module: MODULE, entite: texte('Entité'), relation: texte('Relation'), changements: objet('Propriétés à changer (label, required, composition, maxItems, readOnly…) ; null retire') },
  ajouterContrainte: { module: MODULE, entite: texte('Entité'), contrainte: objet('Contrainte, forme de domain.json : { rule: after | before | greaterThan | lessThan | between | requiredIf | unique | expr, field, than | value, min, max, when, fields, expr, message }'), position: { type: 'integer', minimum: 0, description: 'Rang parmi les contraintes (défaut : à la fin)' } },
  modifierContrainte: { module: MODULE, entite: texte('Entité'), position: { type: 'integer', minimum: 0, description: 'Rang de la contrainte (0 pour la première)' }, attendue: objet('La contrainte telle qu\'elle y est (changée : refus position-perimee)'), changements: objet('Propriétés à changer (message, field, than, value, min, max, when…) ; null retire') },
  retirerContrainte: { module: MODULE, entite: texte('Entité'), position: { type: 'integer', minimum: 0, description: 'Rang de la contrainte (0 pour la première)' }, attendue: objet('La contrainte telle qu\'elle y est (changée : refus position-perimee)') },
  modifierEnumeration: { module: MODULE, enumeration: texte('Liste (énumération)'), changements: objet('label ou description de la liste ; null retire') },
  modifierValeurEnumeration: { module: MODULE, enumeration: texte('Liste (énumération)'), code: texte('Code de la valeur (il ne change pas)'), label: texte('Nouveau libellé') },
  supprimerEnumeration: { module: MODULE, enumeration: texte('Liste ; refusée tant qu\'un attribut ou un paramètre s\'en sert (enumeration-utilisee)') },
  modifierCycle: { module: MODULE, fonctionnalite: texte('Fonctionnalité du cycle'), changements: objet('label, description, initial (code d\'un état)') },
  modifierEtat: { module: MODULE, fonctionnalite: texte('Fonctionnalité du cycle'), code: texte('Code de l\'état (il ne change pas)'), changements: objet('label, final (true ou false), modifiable (true ou false : l\'enregistrement reste modifiable dans cet état)') },
  supprimerEtat: { module: MODULE, fonctionnalite: texte('Fonctionnalité du cycle'), code: texte('État ; ses transitions partent avec lui') },
  supprimerCycle: { module: MODULE, fonctionnalite: texte('Fonctionnalité du cycle') },
  supprimerTransition: { module: MODULE, fonctionnalite: texte('Fonctionnalité du cycle'), transition: texte('Identifiant de la transition ; les boutons qui la citent deviennent des anomalies') },
  modifierCircuit: { module: MODULE, fonctionnalite: texte('Fonctionnalité du cycle'), circuit: texte('Nom du circuit d\'approbation'), changements: objet('label, mode (sequential, parallel), quorum (all, any), onReject (transition), onNoApprover (block, skip), delegation (true : un approbateur absent peut être remplacé par tout utilisateur ; { role } : par un porteur de ce rôle), allowSelfApproval, excludeApprovers (relations vers les personnes à écarter, ex. le bénéficiaire) ; null retire') },
  modifierEtapeApprobation: { module: MODULE, fonctionnalite: texte('Fonctionnalité du cycle'), circuit: texte('Circuit d\'approbation'), position: { type: 'integer', minimum: 0, description: 'Rang de l\'étape (0 pour la première)' }, libelle: texte('Libellé de l\'étape à cette position (s\'il a changé : refus position-perimee)'), changements: objet('label, approver ({ role } ou { rule }), when, timeout, onTimeout, escalateTo ; null retire') },
  retirerEtapeApprobation: { module: MODULE, fonctionnalite: texte('Fonctionnalité du cycle'), circuit: texte('Circuit d\'approbation'), position: { type: 'integer', minimum: 0, description: 'Rang de l\'étape' }, libelle: texte('Libellé de l\'étape à cette position ; la dernière étape ne se retire pas (supprimerCircuit)') },
  deplacerEtapeApprobation: { module: MODULE, fonctionnalite: texte('Fonctionnalité du cycle'), circuit: texte('Circuit d\'approbation'), position: { type: 'integer', minimum: 0, description: 'Rang actuel de l\'étape' }, libelle: texte('Libellé de l\'étape à cette position'), nouvellePosition: { type: 'integer', minimum: 0, description: 'Nouveau rang' } },
  supprimerCircuit: { module: MODULE, fonctionnalite: texte('Fonctionnalité du cycle'), circuit: texte('Circuit d\'approbation ; refusé tant qu\'une transition le cite (approval)') },
  modifierRole: { module: MODULE, role: texte('Rôle du module'), changements: objet('label, description ; null retire la description') },
  supprimerRole: { module: MODULE, role: texte('Rôle du module ; ses références (transitions, écrans, rôles applicatifs, approbateurs) deviennent des anomalies') },
  modifierRoleApplication: { role: texte('Rôle applicatif'), changements: objet('label, description'), inclure: { type: 'array', items: { type: 'string' }, description: 'Rôles de module à inclure (module:rôle)' }, retirer: { type: 'array', items: { type: 'string' }, description: 'Rôles de module à ne plus inclure (module:rôle)' } },
  supprimerRoleApplication: { role: texte('Rôle applicatif ; les personas du jeu d\'essai qui le portent deviennent des erreurs (role-applicatif-inconnu)') },
  modifierFonctionnalite: { module: MODULE, fonctionnalite: texte('Fonctionnalité'), changements: objet('label, description ; null retire la description') },
  supprimerEcran: { module: MODULE, ecran: texte('Identifiant de l\'écran (son fichier est retiré)') },
  supprimerRegle: { module: MODULE, regle: texte('Nom de la règle ; ses appels deviennent des anomalies') },
  modifierVersionCatalogue: { dependance: texte('Module du catalogue déclaré par le projet (ex. rh-socle)'), version: texte('Nouvelle contrainte de version (ex. ^1.5), écrite dans app.json et le dependsOn de chaque module local qui la porte') },
  ajouterExigence: { identifiant: texte('Numéro de l\'exigence (ex. E12), libre parmi les exigences et hypothèses'), texte: texte('La phrase du besoin'), note: texte('Précision de l\'analyste'), position: { type: 'integer', minimum: 0, description: 'Rang parmi les exigences (défaut : à la fin)' } },
  modifierExigence: { identifiant: texte('Numéro de l\'exigence'), changements: objet('text, note ; null retire la note') },
  supprimerExigence: { identifiant: NOM },
  deplacerExigence: { identifiant: NOM, position: { type: 'integer', minimum: 0 } },
  modifierEnonce: { texte: { type: ['string', 'null'], description: 'Le besoin, tel que le métier l\'a écrit' } },
  modifierHypothese: { identifiant: NOM, changements: objet('text (à confirmer seulement), requirements (exigences précisées)') },
  supprimerHypothese: { identifiant: texte('Hypothèse à confirmer') },
  lierExigence: { identifiant: texte('Numéro de l\'exigence ou de l\'hypothèse'), element: texte('Élément qui la réalise, « module:sorte.nom » (ex. conges:entities.DemandeConge, conges:rules.soldeSuffisant)'), scenario: texte('Ou scénario qui la vérifie, « module:identifiant »') },
  delierExigence: { identifiant: NOM, element: texte('Élément à délier'), scenario: texte('Ou scénario à délier') },
  ajouterHypothese: { identifiant: texte('Numéro de l\'hypothèse (ex. H4), libre parmi les exigences et hypothèses'), texte: texte('L\'hypothèse, en une phrase ; elle naît « à confirmer »'), origine: { type: 'string', enum: ['assistant', 'analyst'], description: 'Qui la prend : l\'assistant écrit toujours assistant' } },
  // Modèles de cycle de vie du projet (docs/conception-generer-depuis-un-objet.md).
  enregistrerModeleCycle: { modele: texte('Nom du modèle (minuscules, tirets) ; un modèle du projet de ce nom est remplacé'), definition: objet('Voir le schéma lifecycle-templates') },
  supprimerModeleCycle: { modele: NOM },
  // Documents, ressources, jetons et approbation (docs/conception-documents.md, section 11).
  nommerEtape: { module: MODULE, fonctionnalite: texte('Fonctionnalité du cycle'), circuit: texte('Circuit d\'approbation'), position: { type: 'integer', minimum: 0, description: 'Rang de l\'étape dans le circuit (0 = première)' }, libelle: texte('Libellé attendu de l\'étape à ce rang (désignation gardée)'), nom: { type: ['string', 'null'], description: 'Nom de l\'étape (minuscules, tirets), cité par un document « circuit.nom » ; null le retire' } },
  ajouterDocument: { module: MODULE, document: texte('Nom du document (minuscules, tirets)'), label: texte('Libellé du document'), description: { type: 'string' }, entite: texte('Entité dont un enregistrement remplit le document'), gabarit: texte('Gabarit PDF à champs du module, « templates/<nom>.pdf », déjà déposé par l\'analyste'), specimens: texte('Registre des spécimens de signature, « Entité.attribut » (attribut image réservé au rendu)') },
  modifierDocument: { module: MODULE, document: NOM, changements: objet('label, description, template (gabarit déposé) ou specimens ; null retire description ou specimens') },
  supprimerDocument: { module: MODULE, document: texte('Document ; ses autorisations et son approbation partent avec lui') },
  lierChampDeDocument: { module: MODULE, document: NOM, champ: texte('Nom du champ du gabarit, tel que l\'inventaire le lit (projet_fichiers)'), source: objet('Source du champ : { value: "chemin" } (et options), { step: "circuit.etape", show: by|onBehalfOf|at|outcome|signature }, { transition: "id", show: by|onBehalfOf|at|signature }, { status: true } ou { verification: true }') },
  delierChampDeDocument: { module: MODULE, document: NOM, champ: texte('Champ du gabarit') },
  repeterLignes: { module: MODULE, document: NOM, prefixe: texte('Préfixe des champs numérotés du gabarit (« lignes » pour lignes.1.quantite)'), relation: texte('Composition, bornée par maxItems'), rangees: { type: 'integer', description: 'Nombre de rangées du gabarit' } },
  lierColonneDeLignes: { module: MODULE, document: NOM, prefixe: NOM, colonne: texte('Colonne (« quantite » pour lignes.1.quantite)'), source: { type: ['object', 'null'], description: '{ value: "chemin depuis la ligne" } (et options) ; null délie' } },
  retirerLignesRepetees: { module: MODULE, document: NOM, prefixe: NOM },
  laisserChampVide: { module: MODULE, document: NOM, champ: texte('Champ du gabarit laissé vide, déclaré comme tel') },
  produireALaCloture: { module: MODULE, fonctionnalite: texte('Fonctionnalité du cycle'), transition: texte('Transition à la clôture de laquelle le document est produit, figé'), document: NOM, attribut: texte('Attribut fichier de l\'entité où le document figé est joint') },
  retirerProductionALaCloture: { module: MODULE, fonctionnalite: texte('Fonctionnalité'), transition: texte('Transition'), document: NOM },
  autoriserDocument: { module: MODULE, role: texte('Rôle du module qui obtient le document à la demande'), document: NOM },
  retirerAutorisationDeDocument: { module: MODULE, role: texte('Rôle'), document: NOM },
  reserverAuRendu: { module: MODULE, entite: texte('Entité du registre des spécimens'), attribut: texte('Attribut image réservé au rendu (spécimen de signature)'), titulaire: texte('Relation vers le titulaire du spécimen') },
  leverReserveAuRendu: { module: MODULE, entite: texte('Entité'), attribut: texte('Attribut image') },
  definirReferenceSequentielle: { module: MODULE, entite: texte('Entité'), attribut: texte('Attribut texte numéroté par le moteur (ni clé, ni obligatoire, ni défaut, ni calcul, écrit par aucun rôle)'), format: texte('Format : texte littéral, {year}, {month} (avec {year}) et une fois {n} ou {n:k} (k chiffres, 1 à 12) ; ex. « DS-{year}-{n:4} ». Le compteur repart à 1 à chaque période (année, mois, ou jamais)') },
  retirerReferenceSequentielle: { module: MODULE, entite: texte('Entité'), attribut: texte('Attribut numéroté, qu\'aucune transition n\'attribue plus') },
  attribuerReference: { module: MODULE, fonctionnalite: texte('Fonctionnalité du cycle'), transition: texte('Transition dont la clôture attribue le numéro (s\'il est vide) ; sans attribution, il est attribué à la création'), attribut: texte('Attribut numéroté de l\'entité du cycle de vie') },
  retirerAttributionDeReference: { module: MODULE, fonctionnalite: texte('Fonctionnalité'), transition: texte('Transition'), attribut: texte('Attribut numéroté') },
  // Reprise de données (docs/conception-reprise.md, section 13) : CSV seul en V1. L'en-tête d'une colonne et les textes de
  // la table des valeurs viennent de l'inventaire du fichier d'import d'essai (projet_fichiers), jamais d'un fichier réel.
  ajouterReprise: { module: MODULE, reprise: texte('Nom de la reprise (minuscules, tirets)'), label: texte('Libellé de la reprise'), description: { type: 'string' }, entite: texte('Entité que la reprise remplit : du module, ou « dependance:Entite » exportée en write'), source: objet('Forme du fichier CSV : encoding (utf-8 ou windows-1252), separator (« ; », « , » ou tabulation), headerRow (1 par défaut)') },
  modifierReprise: { module: MODULE, reprise: NOM, changements: objet('label, description, source, match (membres qui reconnaissent une ligne), onExisting (reject ou update), unscoped (« allow »), correctClosed ({ reason }) ; null retire') },
  supprimerReprise: { module: MODULE, reprise: texte('Reprise ; ses autorisations partent avec elle') },
  lierColonne: { module: MODULE, reprise: NOM, colonne: texte('En-tête exact de la colonne du fichier, tel que l\'inventaire le lit'), membre: texte('Attribut ou relation de l\'entité visée que la colonne remplit'), formats: objet('Conversion selon le type du membre : dateFormat (YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, MM/DD/YYYY), decimal (« . » ou « , »), thousands, true et false (textes du booléen), split (relation vers plusieurs)') },
  delierColonne: { module: MODULE, reprise: NOM, colonne: texte('En-tête de la colonne') },
  definirCorrespondanceDeValeurs: { module: MODULE, reprise: NOM, colonne: texte('En-tête d\'une colonne liée à une énumération ou à un membre d\'état'), valeurs: objet('Texte de l\'ancien outil → code ; null ou {} retire la table') },
  fixerValeur: { module: MODULE, reprise: NOM, membre: texte('Membre non repris en colonne'), valeur: { description: 'Valeur reçue par toutes les lignes (code d\'énumération, texte, nombre, booléen)' } },
  retirerValeurFixe: { module: MODULE, reprise: NOM, membre: texte('Membre') },
  admettreEtat: { module: MODULE, reprise: NOM, membre: texte('Membre d\'état repris'), etat: texte('Code de l\'état admis, écrit sans transition') },
  retirerEtat: { module: MODULE, reprise: NOM, membre: texte('Membre d\'état'), etat: texte('Code de l\'état') },
  ouvrirCircuitsALaReprise: { module: MODULE, reprise: NOM, auteur: texte('Relation reprise vers l\'utilisateur, auteur d\'origine déclaré, écarté des approbateurs') },
  nePasOuvrirCircuitsALaReprise: { module: MODULE, reprise: NOM },
  exempterDeControle: { module: MODULE, reprise: texte('Reprise sur une entité du module'), membre: texte('Membre repris exempté de notInPast'), regle: texte('Ou règle validation nommée de l\'entité, non appliquée pendant la reprise') },
  leverExemption: { module: MODULE, reprise: NOM, membre: texte('Membre exempté de notInPast'), regle: texte('Ou règle exemptée') },
  autoriserReprise: { module: MODULE, role: texte('Rôle du module (sans for, de portée all) qui lance la reprise'), reprise: NOM },
  retirerAutorisationDeReprise: { module: MODULE, role: texte('Rôle'), reprise: NOM },
  confierRemplacements: { module: MODULE, role: texte('Rôle du module (sans for, de portée all) qui nomme un remplaçant pour un approbateur absent') },
  retirerRemplacements: { module: MODULE, role: texte('Rôle') },
  deposerFichierDImport: { module: MODULE, depot: texte('Empreinte du dépôt'), nom: texte('Nom du fichier CSV fictif sous imports/') },
  deposerGabarit: { module: MODULE, depot: texte('Empreinte du dépôt (déposé par l\'analyste)'), nom: texte('Nom du fichier sous templates/') },
  deposerLogo: { depot: texte('Empreinte du dépôt'), nom: texte('Nom du fichier sous assets/') },
  deposerPolice: { depot: texte('Empreinte du dépôt'), nom: texte('Nom du fichier sous assets/polices/') },
  deposerFichierDEssai: { module: MODULE, depot: texte('Empreinte du dépôt'), nom: texte('Nom du fichier sous data/files/') },
  retirerRessource: { chemin: texte('Emplacement de la ressource (ex. modules/materiel/templates/ancien.pdf), qu\'aucun élément ne cite plus') },
  modifierSystemeDeDesign: { changements: objet('theme (nom d\'un thème de l\'organisation), primaryColor, secondaryColor (#RRGGBB) ; null retire. logo: null retire le logo, font: null revient à la police par défaut (le fichier reste, à retirer par retirerRessource) ; un logo ou une police se déposent par deposerLogo, deposerPolice') },
  reglerCourriels: { contenu: { enum: ['full', 'notice'], description: 'full : le courriel reprend le texte de la notification (défaut) ; notice : il ne cite rien de la demande' } },
  approuverDocument: { document: texte('Document « module:nom »'), scenario: texte('Scénario « module:id », non tenu à l\'écart'), enregistrement: texte('Enregistrement nommé par le scénario (name d\'une étape create)'), persona: texte('Persona pour qui le rendu est fait'), valeurs: objet('Valeurs canoniques du rendu'), empreintes: objet('Empreintes du gabarit, de l\'élément document et de la police'), par: texte('Analyste qui approuve'), instant: texte('Instant ISO 8601') },
  ajouter: { fichier: texte('Fichier du projet (chemin relatif)'), chemin: texte('Pointeur JSON ; « - » = fin d\'une liste ; vide = fichier entier'), valeur: { description: 'Valeur à ajouter' } },
  remplacer: { fichier: texte('Fichier du projet'), chemin: texte('Pointeur JSON'), valeur: { description: 'Nouvelle valeur' } },
  supprimer: { fichier: texte('Fichier du projet'), chemin: texte('Pointeur JSON ; vide = fichier entier') },
};
const OBLIGATOIRES = {
  ajouterEntite: ['module', 'entite', 'definition'], supprimerEntite: ['module', 'entite'],
  ajouterAttribut: ['module', 'entite', 'attribut', 'definition'], modifierAttribut: ['module', 'entite', 'attribut', 'changements'],
  supprimerAttribut: ['module', 'entite', 'attribut'], ajouterRelation: ['module', 'entite', 'relation', 'definition'],
  supprimerRelation: ['module', 'entite', 'relation'], ajouterEnumeration: ['module', 'enumeration', 'valeurs'], ajouterValeurEnumeration: ['module', 'enumeration', 'code'],
  accorderFonctionnalite: ['module', 'role', 'fonctionnalite'], retirerFonctionnalite: ['module', 'role', 'fonctionnalite'],
  renommer: ['module', 'genre', 'ancien', 'nouveau'],
  creerApplication: ['nom', 'label'], ajouterModule: ['module', 'label'], ajouterDependance: ['module', 'dependance'],
  activerCapacite: ['capacite'], desactiverCapacite: ['capacite'],
  ajouterFonctionnalite: ['module', 'fonctionnalite', 'label'], ajouterRole: ['module', 'role', 'label'], ajouterRoleApplication: ['role', 'label', 'inclut'], exporter: ['module', 'genre', 'element'],
  ajouterParametre: ['module', 'parametre', 'definition'], modifierParametre: ['module', 'parametre', 'changements'], supprimerParametre: ['module', 'parametre'],
  accorderParametre: ['module', 'role', 'parametre'], retirerParametre: ['module', 'role', 'parametre'],
  cloisonnerEntite: ['module', 'entite', 'chemin'], decloisonnerEntite: ['module', 'entite'], definirPortee: ['module', 'role', 'portee'], conditionnerRole: ['module', 'role', 'structure'],
  modifierDroits: ['module', 'role', 'entite'], retirerDroits: ['module', 'role', 'entite'],
  ajouterEcran: ['module', 'fonctionnalite', 'ecran', 'titre'], modifierEcran: ['module', 'ecran', 'changements'],
  ajouterComposant: ['module', 'ecran', 'composant'], retirerComposant: ['module', 'ecran', 'composant'],
  deplacerComposant: ['module', 'ecran', 'composant'], modifierComposant: ['module', 'ecran', 'composant'],
  ajouterWorkflow: ['module', 'fonctionnalite', 'entite', 'attributEtat', 'initial'], ajouterEtat: ['module', 'fonctionnalite', 'code'],
  ajouterTransition: ['module', 'fonctionnalite', 'transition'], modifierTransition: ['module', 'fonctionnalite', 'transition', 'changements'],
  ajouterEtapeApprobation: ['module', 'fonctionnalite', 'circuit', 'etape'],
  enregistrerAction: ['module', 'action', 'definition'], supprimerAction: ['module', 'action'],
  ajouterRegle: ['module', 'fonctionnalite', 'regle', 'definition'], modifierRegle: ['module', 'regle', 'changements'],
  ajouterScenario: ['module', 'fonctionnalite', 'scenario'], ajouterEtape: ['module', 'scenario', 'etape'],
  modifierEvenement: ['module', 'evenement', 'changements'], supprimerEvenement: ['module', 'evenement'],
  modifierNotification: ['module', 'notification', 'changements'], supprimerNotification: ['module', 'notification'],
  modifierAbonnement: ['module', 'fonctionnalite', 'abonnement', 'changements'], supprimerAbonnement: ['module', 'fonctionnalite', 'abonnement'], supprimerAutomatisme: ['module', 'fonctionnalite', 'element'],
  modifierScenario: ['module', 'scenario', 'changements'], supprimerScenario: ['module', 'scenario'], modifierEtape: ['module', 'scenario', 'position', 'attendue', 'etape'],
  deplacerEtape: ['module', 'scenario', 'position', 'attendue', 'nouvellePosition'], retirerEtape: ['module', 'scenario', 'position', 'attendue'],
  ajouterEnregistrement: ['valeurs'], ajouterPersona: ['persona', 'label', 'roles'], modifierPersona: ['persona', 'changements'], definirHorloge: ['horloge'],
  ajouterNotification: ['module', 'notification', 'definition'], ajouterEntreeMenu: ['module', 'fonctionnalite', 'entree'],
  supprimerPersona: ['persona'], modifierEnregistrement: ['position', 'attendu', 'changements'], supprimerEnregistrement: ['position', 'attendu'],
  modifierEntreeMenu: ['module', 'fonctionnalite', 'entree', 'changements'], supprimerEntreeMenu: ['module', 'fonctionnalite', 'entree'],
  modifierGroupeMenu: ['groupe', 'changements'], supprimerGroupeMenu: ['groupe'],
  ajouterIcone: ['icone', 'label', 'dessin'], modifierIcone: ['icone', 'changements'], supprimerIcone: ['icone'],
  ajouterGroupeMenu: ['groupe'], definirAuthentification: ['fournisseur'],
  ajouterEvenement: ['module', 'evenement', 'label'], ajouterAbonnement: ['module', 'fonctionnalite', 'abonnement', 'evenement', 'reaction'],
  ajouterApi: ['module', 'fonctionnalite', 'api'], definirSimulation: ['module', 'service', 'operation', 'reponse'], migrerElements: ['module', 'type'],
  enregistrerModeleCycle: ['modele', 'definition'], supprimerModeleCycle: ['modele'],
  confirmerHypothese: ['identifiant'], rejeterHypothese: ['identifiant'],
  modifierEntite: ['module', 'entite', 'changements'], modifierRelation: ['module', 'entite', 'relation', 'changements'],
  ajouterContrainte: ['module', 'entite', 'contrainte'], modifierContrainte: ['module', 'entite', 'position', 'attendue', 'changements'], retirerContrainte: ['module', 'entite', 'position', 'attendue'],
  modifierEnumeration: ['module', 'enumeration', 'changements'], modifierValeurEnumeration: ['module', 'enumeration', 'code', 'label'], supprimerEnumeration: ['module', 'enumeration'],
  modifierCycle: ['module', 'fonctionnalite', 'changements'], modifierEtat: ['module', 'fonctionnalite', 'code', 'changements'], supprimerEtat: ['module', 'fonctionnalite', 'code'], supprimerCycle: ['module', 'fonctionnalite'], supprimerTransition: ['module', 'fonctionnalite', 'transition'],
  modifierCircuit: ['module', 'fonctionnalite', 'circuit', 'changements'], modifierEtapeApprobation: ['module', 'fonctionnalite', 'circuit', 'position', 'libelle', 'changements'],
  retirerEtapeApprobation: ['module', 'fonctionnalite', 'circuit', 'position', 'libelle'], deplacerEtapeApprobation: ['module', 'fonctionnalite', 'circuit', 'position', 'libelle', 'nouvellePosition'],
  supprimerCircuit: ['module', 'fonctionnalite', 'circuit'],
  modifierRole: ['module', 'role', 'changements'], supprimerRole: ['module', 'role'], modifierRoleApplication: ['role'], supprimerRoleApplication: ['role'],
  modifierFonctionnalite: ['module', 'fonctionnalite', 'changements'], supprimerEcran: ['module', 'ecran'], supprimerRegle: ['module', 'regle'],
  modifierVersionCatalogue: ['dependance', 'version'],
  ajouterExigence: ['identifiant', 'texte'], modifierExigence: ['identifiant', 'changements'], lierExigence: ['identifiant'], delierExigence: ['identifiant'], ajouterHypothese: ['identifiant', 'texte'],
  supprimerExigence: ['identifiant'], deplacerExigence: ['identifiant', 'position'], modifierEnonce: ['texte'], modifierHypothese: ['identifiant', 'changements'], supprimerHypothese: ['identifiant'],
  nommerEtape: ['module', 'fonctionnalite', 'circuit', 'position', 'libelle', 'nom'],
  ajouterDocument: ['module', 'document', 'label', 'entite', 'gabarit'], modifierDocument: ['module', 'document', 'changements'], supprimerDocument: ['module', 'document'],
  lierChampDeDocument: ['module', 'document', 'champ', 'source'], delierChampDeDocument: ['module', 'document', 'champ'], laisserChampVide: ['module', 'document', 'champ'],
  repeterLignes: ['module', 'document', 'prefixe', 'relation', 'rangees'], lierColonneDeLignes: ['module', 'document', 'prefixe', 'colonne', 'source'], retirerLignesRepetees: ['module', 'document', 'prefixe'],
  produireALaCloture: ['module', 'fonctionnalite', 'transition', 'document', 'attribut'], retirerProductionALaCloture: ['module', 'fonctionnalite', 'transition', 'document'],
  autoriserDocument: ['module', 'role', 'document'], retirerAutorisationDeDocument: ['module', 'role', 'document'],
  reserverAuRendu: ['module', 'entite', 'attribut', 'titulaire'], leverReserveAuRendu: ['module', 'entite', 'attribut'],
  definirReferenceSequentielle: ['module', 'entite', 'attribut', 'format'], retirerReferenceSequentielle: ['module', 'entite', 'attribut'],
  attribuerReference: ['module', 'fonctionnalite', 'transition', 'attribut'], retirerAttributionDeReference: ['module', 'fonctionnalite', 'transition', 'attribut'],
  ajouterReprise: ['module', 'reprise', 'label', 'entite'], modifierReprise: ['module', 'reprise', 'changements'], supprimerReprise: ['module', 'reprise'],
  lierColonne: ['module', 'reprise', 'colonne', 'membre'], delierColonne: ['module', 'reprise', 'colonne'], definirCorrespondanceDeValeurs: ['module', 'reprise', 'colonne', 'valeurs'],
  fixerValeur: ['module', 'reprise', 'membre', 'valeur'], retirerValeurFixe: ['module', 'reprise', 'membre'],
  admettreEtat: ['module', 'reprise', 'membre', 'etat'], retirerEtat: ['module', 'reprise', 'membre', 'etat'],
  ouvrirCircuitsALaReprise: ['module', 'reprise', 'auteur'], nePasOuvrirCircuitsALaReprise: ['module', 'reprise'],
  exempterDeControle: ['module', 'reprise'], leverExemption: ['module', 'reprise'],
  autoriserReprise: ['module', 'role', 'reprise'], retirerAutorisationDeReprise: ['module', 'role', 'reprise'], confierRemplacements: ['module', 'role'], retirerRemplacements: ['module', 'role'], deposerFichierDImport: ['module', 'depot', 'nom'],
  deposerGabarit: ['module', 'depot', 'nom'], deposerLogo: ['depot', 'nom'], deposerPolice: ['depot', 'nom'], deposerFichierDEssai: ['module', 'depot', 'nom'], retirerRessource: ['chemin'],
  modifierSystemeDeDesign: ['changements'], reglerCourriels: ['contenu'],
  approuverDocument: ['document', 'scenario', 'enregistrement', 'persona', 'valeurs', 'empreintes', 'par', 'instant'],
  ajouter: ['fichier', 'chemin', 'valeur'], remplacer: ['fichier', 'chemin', 'valeur'], supprimer: ['fichier', 'chemin'],
};
for (const nom of NOMS_OPERATIONS) if (!PARAMETRES[nom]) throw new Error(`opération sans schéma d'outil : ${nom}`);

/** Schéma JSON d'une opération du noyau : c'est ce que l'assistant remplit, jamais du JSON libre. */
export const SCHEMA_OPERATION = {
  oneOf: NOMS_OPERATIONS.map((op) => ({
    type: 'object',
    properties: { op: { const: op }, ...PARAMETRES[op], ...COMMUN },
    required: ['op', ...OBLIGATOIRES[op], 'pourquoi'],
  })),
};

/** Schéma d'une opération apportée par un type (« job.planifier ») : paramètres du type et du noyau. */
function schemaOperationDeType(def, nom = def.nom) {
  const s = schemaDeLOperation(def);
  return {
    type: 'object',
    description: `${def.label} (élément de type « ${def.type} », module du catalogue « ${def.module} »)${def.description ? ` : ${def.description}` : ''}`,
    properties: { op: { const: nom }, ...s.properties, ...COMMUN },
    required: ['op', ...s.required, 'pourquoi'],
  };
}

/**
 * Schéma d'un nom court porté par plusieurs modules (types homonymes) : l'un des schémas de ces modules ;
 * l'opération appliquée est celle du module que le module visé déclare.
 */
function schemaNomPartage(nom, defs) {
  return {
    type: 'object',
    description: `${defs[0].label} : type « ${defs[0].type} » fourni par plusieurs modules du catalogue (${defs.map((d) => `« ${d.module} »`).join(', ')}) ; l'opération appliquée est celle du module que le module visé déclare, ou celle du nom qualifié (${defs.map((d) => d.qualifie).join(', ')})`,
    properties: { op: { const: nom } },
    required: ['op'],
    anyOf: defs.map((d) => schemaOperationDeType(d, nom)),
  };
}

/**
 * Schéma des opérations offertes à l'assistant : celles du noyau, puis celles des types de tous les modules
 * du catalogue disponibles (déclarés ou non par le projet : docs/conception-capacites.md, décision 6 ; une
 * opération d'un module non déclaré échoue à l'application, code module-du-type-non-declare). Chaque
 * opération de type sous son nom court, stable (« job.planifier ») ; pour un nom porté par plusieurs modules,
 * leurs noms qualifiés (« planification:job.planifier ») en plus.
 */
export function schemaOperations(table = null) {
  const deType = [];
  for (const [nom, defs] of table?.parNom ?? []) {
    if (defs.length === 1) deType.push(schemaOperationDeType(defs[0], nom));
    else deType.push(schemaNomPartage(nom, defs), ...defs.map((d) => schemaOperationDeType(d, d.qualifie)));
  }
  // Pourquoi et hypothese, communs à toutes les opérations, sont portés une seule fois par le schéma englobant, et non
  // par chacune des variantes (près de 11 Ko de moins dans le contexte de l'assistant ; cible « assistant.contexte » du
  // banc du studio à l'échelle). La validation d'une opération garde son schéma complet (SCHEMA_OPERATION). Celles des
  // icônes du projet, que l'assistant ne peut pas employer, ne lui sont pas servies.
  return { type: 'object', properties: { op: { type: 'string' }, ...COMMUN }, required: ['op', 'pourquoi'], oneOf: [...SCHEMA_OPERATION.oneOf.filter((v) => !OPERATIONS_ICONE.has(v.properties.op.const)), ...deType].map(alleger) };
}

/** Variante d'une opération sans ce que porte le schéma englobant (type, pourquoi, hypothese). */
function alleger(s) {
  const { type, properties = {}, required = [], anyOf, ...reste } = s;
  const proprietes = Object.fromEntries(Object.entries(properties).filter(([k]) => !Object.hasOwn(COMMUN, k)));
  return { ...reste, properties: proprietes, required: required.filter((k) => k !== 'pourquoi'), ...(anyOf ? { anyOf: anyOf.map(alleger) } : {}) };
}

const FICHIERS_APPLICATION = new Set(['app.json', 'trial.json', 'requirements.json', 'signoffs.json', 'icons.json', 'lifecycle-templates.json']);
const OPERATIONS_MODELES_DE_CYCLE = new Set(['enregistrerModeleCycle', 'supprimerModeleCycle']);
const OPERATIONS_BESOIN = new Set(['confirmerHypothese', 'rejeterHypothese', 'ajouterExigence', 'modifierExigence', 'lierExigence', 'delierExigence', 'ajouterHypothese', 'supprimerExigence', 'deplacerExigence', 'modifierEnonce', 'modifierHypothese', 'supprimerHypothese']);

const OPERATIONS_JEU_D_ESSAI = new Set(['ajouterPersona', 'modifierPersona', 'supprimerPersona', 'definirHorloge']);
const OPERATIONS_ENREGISTREMENT = new Set(['ajouterEnregistrement', 'modifierEnregistrement', 'supprimerEnregistrement']);
const OPERATIONS_MANIFESTE = new Set(['creerApplication', 'ajouterRoleApplication', 'modifierRoleApplication', 'supprimerRoleApplication', 'ajouterGroupeMenu', 'modifierGroupeMenu', 'supprimerGroupeMenu', 'definirAuthentification', 'modifierVersionCatalogue']);
const OPERATIONS_ICONE = new Set(['ajouterIcone', 'modifierIcone', 'supprimerIcone']);
const OPERATIONS_DOCUMENTS_FICHIER = new Set(['ajouterDocument', 'modifierDocument', 'supprimerDocument', 'lierChampDeDocument', 'delierChampDeDocument', 'laisserChampVide', 'repeterLignes', 'lierColonneDeLignes', 'retirerLignesRepetees']);
const OPERATIONS_REPRISE = new Set(['ajouterReprise', 'modifierReprise', 'supprimerReprise', 'lierColonne', 'delierColonne', 'definirCorrespondanceDeValeurs', 'fixerValeur', 'retirerValeurFixe', 'admettreEtat', 'retirerEtat', 'ouvrirCircuitsALaReprise', 'nePasOuvrirCircuitsALaReprise', 'exempterDeControle', 'leverExemption']);
const OPERATIONS_ECRAN = new Set(['modifierEcran', 'ajouterComposant', 'retirerComposant', 'deplacerComposant', 'modifierComposant', 'supprimerEcran']);

/** Fonctionnalité d'un module dont un fichier vérifie un prédicat (écran, règle, scénario), d'après l'espace. */
function fonctionnaliteOu(espace, module, predicat) {
  if (!espace) return undefined;
  const prefixe = `modules/${module}/features/`;
  for (const [f, doc] of espace.fichiers) {
    if (!f.startsWith(prefixe)) continue;
    const [fct, ...reste] = f.slice(prefixe.length).split('/');
    if (predicat(reste.join('/'), doc)) return fct;
  }
  return undefined;
}

/**
 * Ce que touche une opération : module et, selon le cas, entité, fonctionnalité, rôle ou règle. Avec
 * l'espace, une opération qui désigne un écran, une règle ou un scénario par son nom est rattachée à
 * sa fonctionnalité.
 */
export function cibleDe(op, espace = null) {
  if (OPERATIONS_JEU_D_ESSAI.has(op.op) || (OPERATIONS_ENREGISTREMENT.has(op.op) && !op.module)) return { module: null, fichier: 'trial.json' };
  if (OPERATIONS_MANIFESTE.has(op.op)) return { module: null, fichier: 'app.json' };
  // Une activation écrit toujours app.json (activations ou modules.catalog) : elle vaut pour tout le projet ;
  // avec un module, elle touche aussi son module.json (dansPerimetre exige alors les deux).
  if (op.op === 'activerCapacite' || op.op === 'desactiverCapacite') return { module: null, fichier: 'app.json' };
  if (OPERATIONS_BESOIN.has(op.op)) return { module: null, fichier: 'requirements.json' };
  if (OPERATIONS_MODELES_DE_CYCLE.has(op.op)) return { module: null, fichier: 'lifecycle-templates.json' };
  if (OPERATIONS_ECRAN.has(op.op)) return { module: op.module, fonctionnalite: fonctionnaliteOu(espace, op.module, (f) => f === `screens/${op.ecran}.json`) };
  if (op.op === 'modifierRegle' || op.op === 'supprimerRegle') return { module: op.module, regle: op.regle, fonctionnalite: fonctionnaliteOu(espace, op.module, (f, doc) => f === 'rules.json' && Object.hasOwn(doc?.rules ?? {}, op.regle)) };
  if (op.op === 'enregistrerAction' || op.op === 'supprimerAction') return { module: op.module, fonctionnalite: fonctionnaliteOu(espace, op.module, (f, doc) => f === 'actions.json' && Object.hasOwn(doc?.actions ?? {}, op.action)) ?? op.fonctionnalite };
  if (OPERATIONS_SCENARIO.has(op.op)) return { module: op.module, fonctionnalite: fonctionnaliteOu(espace, op.module, (f, doc) => f === 'scenarios.json' && (doc?.scenarios ?? []).some((x) => x.id === op.scenario)) };
  if (['ajouterNotification', 'modifierNotification', 'supprimerNotification'].includes(op.op)) return { module: op.module, fichier: 'notifications.json' };
  if (OPERATIONS_ENREGISTREMENT.has(op.op) && !op.entite) return { module: op.module, entite: espace?.fichiers.get(`modules/${op.module}/data/${op.jeu}.json`)?.entity };
  if (op.op === 'ajouterRegle') return { module: op.module, fonctionnalite: op.fonctionnalite, regle: op.regle };
  if (op.fichier) {
    const m = /^modules\/([^/]+)\/(.*)$/.exec(op.fichier);
    if (!m) return { module: null, fichier: op.fichier };
    const [, module, reste] = m;
    const f = /^features\/([^/]+)\//.exec(reste);
    if (f) return { module, fonctionnalite: f[1] };
    const seg = (op.chemin ?? '').split('/').filter(Boolean);
    if (reste === 'domain.json' && seg[0] === 'entities' && seg[1]) return { module, entite: seg[1] };
    if (reste === 'roles.json' && seg[0] === 'roles' && seg[1]) return { module, role: seg[1] };
    if (reste === 'domain.json' && seg[0] === 'enums' && seg[1]) return { module, enumeration: seg[1] };
    return { module, fichier: reste };
  }
  // Documents (fichier documents.json du module), ressources (leur emplacement) et jetons (app.json).
  if (OPERATIONS_DOCUMENTS_FICHIER.has(op.op)) return { module: op.module, fichier: 'documents.json' };
  // Reprises (imports.json du module) ; une autorisation touche roles.json ; le dépôt d'un fichier d'import, imports/.
  if (OPERATIONS_REPRISE.has(op.op)) return { module: op.module, fichier: 'imports.json' };
  if (['autoriserReprise', 'retirerAutorisationDeReprise', 'confierRemplacements', 'retirerRemplacements'].includes(op.op)) return { module: op.module, role: op.role };
  if (op.op === 'deposerFichierDImport') return { module: op.module, fichier: 'imports' };
  if (op.op === 'deposerGabarit' || op.op === 'deposerFichierDEssai') return { module: op.module, fichier: op.op === 'deposerGabarit' ? 'templates' : 'data/files' };
  if (['deposerLogo', 'deposerPolice', 'modifierSystemeDeDesign', 'reglerCourriels'].includes(op.op)) return { module: null, fichier: 'app.json' };
  if (op.op === 'retirerRessource') {
    const m = /^modules\/([^/]+)\//.exec(op.chemin ?? '');
    return m ? { module: m[1], fichier: 'ressources' } : { module: null, fichier: 'app.json' };
  }
  if (OPERATIONS_ICONE.has(op.op)) return { module: null, fichier: 'icons.json' };
  // L'approbation d'un document : signoffs.json, hors de tout périmètre (l'analyste seul, depuis le studio).
  if (op.op === 'approuverDocument') return { module: null, fichier: 'signoffs.json' };
  if (['ajouterEvenement', 'modifierEvenement', 'supprimerEvenement'].includes(op.op)) return { module: op.module, fichier: 'events.json' };
  // Paramètres applicatifs : leur fichier ; un droit write touche aussi le rôle (toucher aux droits est un changement à part).
  if (['ajouterParametre', 'modifierParametre', 'supprimerParametre'].includes(op.op)) return { module: op.module, fichier: 'settings.json' };
  if (op.op === 'accorderParametre' || op.op === 'retirerParametre') return { module: op.module, role: op.role };
  if (op.op === 'definirSimulation') return { module: null, fichier: 'trial.json' };
  if (typeof op.op === 'string' && op.op.includes('.')) {
    // Opération d'un type : la fonctionnalité donnée (création) ou celle qui porte l'élément.
    const trouve = espace && op.module && op.element ? elementDuModule(espace, op.module, op.element) : null;
    return { module: op.module, ...(op.fonctionnalite ?? trouve?.[1] ? { fonctionnalite: op.fonctionnalite ?? trouve[1] } : {}) };
  }
  const c = { module: op.module };
  if (op.op === 'ajouterFonctionnalite') return { module: op.module, fonctionnalite: op.fonctionnalite };
  if (op.op === 'exporter') return { module: op.module, ...({ entite: { entite: op.element }, role: { role: op.element }, regle: { regle: op.element } }[op.genre] ?? {}) };
  if (op.op === 'renommer') {
    if (op.genre === 'entite') c.entite = op.ancien;
    else if (['membre', 'transition', 'circuit', 'etape'].includes(op.genre)) c.entite = op.entite;
    else if (op.genre === 'role') c.role = op.ancien;
    else if (op.genre === 'parametre') c.fichier = 'settings.json';
    else if (op.genre === 'document') c.fichier = 'documents.json';
    else if (op.genre === 'reprise') c.fichier = 'imports.json';
    else if (op.genre === 'fonctionnalite') c.fonctionnalite = op.ancien;
    else if (op.genre === 'action') c.fonctionnalite = fonctionnaliteOu(espace, op.module, (f, doc) => f === 'actions.json' && Object.hasOwn(doc?.actions ?? {}, op.ancien));
    else if (op.genre !== 'code') c.regle = op.ancien;
  } else if (op.entite) c.entite = op.entite;
  if (op.role) c.role = op.role;
  if (op.fonctionnalite) c.fonctionnalite = op.fonctionnalite;
  if (op.enumeration) c.enumeration = op.enumeration;
  return c;
}

/**
 * Une opération est dans le périmètre si un élément déclaré la couvre : même module, et chaque
 * précision déclarée (entité, fonctionnalité, rôle…) égale à ce que l'opération touche. Un périmètre
 * { module } couvre tout le module. Accorder une fonctionnalité à un rôle n'est couvert que si le rôle
 * est déclaré : toucher aux droits est toujours un changement à part.
 */
export function dansPerimetre(op, perimetre, espace = null) {
  const c = cibleDe(op, espace);
  if (op.op === 'activerCapacite' && op.module !== undefined && !perimetre.some((p) => p.module === op.module)) return false;
  // Supprimer un paramètre retire avec lui le droit write des rôles qui l'avaient : chacun de ces rôles doit
  // être déclaré, comme pour accorderParametre ou retirerParametre (toucher aux droits est un changement à part).
  if (op.op === 'supprimerParametre' && espace) {
    const roles = Object.entries(espace.fichiers.get(`modules/${op.module}/roles.json`)?.roles ?? {})
      .filter(([, r]) => r?.settings && Object.hasOwn(r.settings, op.parametre)).map(([nom]) => nom);
    if (!roles.every((role) => perimetre.some((p) => p.module === op.module && p.role === role))) return false;
  }
  // Une entrée de menu citée par un groupe du manifeste se retire aussi de lui : l'application doit être déclarée.
  if (op.op === 'supprimerEntreeMenu' && (espace?.fichiers.get('app.json')?.menu ?? []).some((g) => g.items?.includes(`${op.module}:${op.entree}`)) && !perimetre.some((p) => p.application === true)) return false;
  // Les fichiers de la racine (manifeste app.json, jeu d'essai trial.json) n'appartiennent à aucun module :
  // ils sont couverts par { application: true }.
  if (c.module === null) return FICHIERS_APPLICATION.has(c.fichier) && perimetre.some((p) => p.application === true);
  return perimetre.some((p) => {
    if (p.module !== c.module) return false;
    if (c.role && !p.role) return false;
    // Pour l'analyste, une énumération et une liste de référence sont toutes deux « une liste » :
    // déclarer l'une couvre l'autre du même nom.
    const nomListe = (x) => x.enumeration ?? x.entite;
    if ((p.entite || p.enumeration) && nomListe(p) !== nomListe(c)) return false;
    return ['fonctionnalite', 'role', 'regle'].every((k) => p[k] === undefined || p[k] === c[k]);
  });
}

/** Opérations qui désignent un scénario existant par son identifiant. */
const OPERATIONS_SCENARIO = new Set(OPERATIONS_SUR_UN_SCENARIO);

const SUPPRESSIONS = new Set(['supprimerEntite', 'supprimerAttribut', 'supprimerRelation', 'retirerFonctionnalite', 'retirerDroits', 'retirerComposant', 'supprimer', 'rejeterHypothese', 'supprimerParametre', 'retirerParametre', 'decloisonnerEntite',
  // Liste fermée de l'édition directe (section 8) : les retraits.
  'retirerContrainte', 'supprimerEnumeration', 'supprimerEtat', 'supprimerCycle', 'supprimerTransition', 'retirerEtapeApprobation', 'supprimerCircuit', 'supprimerRole', 'supprimerRoleApplication', 'supprimerEcran', 'supprimerRegle', 'supprimerAction', 'delierExigence', 'supprimerExigence', 'supprimerHypothese',
  // Documents et ressources (docs/conception-documents.md, section 11).
  'supprimerDocument', 'delierChampDeDocument', 'retirerLignesRepetees', 'retirerProductionALaCloture', 'retirerAutorisationDeDocument', 'leverReserveAuRendu', 'retirerRessource',
  // Gestion des remplacements retirée à un rôle.
  'retirerRemplacements',
  // Références séquentielles (étape 8).
  'retirerReferenceSequentielle', 'retirerAttributionDeReference',
  // Menu et jeu d'essai.
  'supprimerEntreeMenu', 'supprimerGroupeMenu', 'supprimerIcone', 'supprimerPersona', 'supprimerEnregistrement',
  // Scénarios (docs/conception-ecrans-scenarios.md, section 3.2).
  'supprimerScenario', 'retirerEtape', 'supprimerEvenement', 'supprimerAbonnement', 'supprimerNotification', 'supprimerAutomatisme']);
/** Retraits écrits avec null par une opération qui sait aussi écrire (portée ou condition de rattachement retirée), et rôles de module retirés d'un rôle applicatif. */
const estSuppression = (op) => SUPPRESSIONS.has(op.op) || (op.op === 'definirPortee' && op.portee === null) || (op.op === 'conditionnerRole' && op.structure === null)
  // Un rôle de module que le rôle applicatif n'inclut plus : un retrait de droits.
  || (op.op === 'modifierRoleApplication' && Array.isArray(op.retirer) && op.retirer.length > 0);

/**
 * Prépare une proposition : opérations appliquées une à une sur une copie, changements calculés pour
 * chacune, signalements, validation de l'ensemble. Rien n'est écrit.
 */
export async function preparerProposition(espace, { demande, perimetre = [], operations }) {
  const etapes = [];
  let courant = espace;
  // État de départ où retrouver ce qui existait avant la proposition, sous son nom du moment (changements sensibles).
  let depart = espace;
  for (const [indice, operation] of operations.entries()) {
    let suivant;
    let journal;
    try {
      ({ espace: suivant, journal } = appliquerOperations(courant, [operation]));
    } catch (e) {
      if (e instanceof ErreurEdition) throw new ErreurEdition(e.message, { operation, indice, code: e.code, nonControlees: operations.length - indice - 1 });
      throw e;
    }
    if (/^(renommer|migrerElements)$/.test(operation.op)) {
      try { ({ espace: depart } = appliquerOperations(depart, [operation])); } catch { /* élément né de la proposition */ }
    }
    etapes.push({ indice, operation, avant: courant, apres: suivant, journal, depart });
    courant = suivant;
  }
  const bilan = await proposer(espace, operations.map(({ pourquoi, hypothese, ...op }) => op));
  // Opérations pures (sections 6.4 et 15) : appliquées ligne à ligne puis d'un coup, elles donnent le même état.
  const empreinteApres = empreinteEspace(bilan.espace);
  if (empreinteEspace(courant) !== empreinteApres) {
    throw new ErreurEdition('les opérations ne donnent pas deux fois le même résultat (une opération ou une migration d\'un type n\'est pas pure) : la proposition ne peut pas être relue telle qu\'elle serait écrite', { code: 'operation-non-deterministe' });
  }
  // Résumés ligne à ligne : avant et après chaque ligne ; les phrases des abonnements et des éléments typés
  // (chaîne événement → réactions, section 9.4) sont dites sur l'état final de la proposition, dont les lignes
  // suivantes peuvent ajouter un abonné.
  const lignes = etapes.map(({ indice, operation, avant, apres, journal, depart: origine }) => {
    const signalements = [];
    if (!dansPerimetre(operation, perimetre, avant)) signalements.push('hors périmètre');
    if (operation.hypothese) signalements.push('ajouté par hypothèse');
    if (estSuppression(operation)) signalements.push('suppression');
    // Un scénario passerait au vert en changeant ce qu'on en attendait : l'analyste tranche.
    if (operation.op === 'modifierEtape' && attenteChangee(operation.attendue, operation.etape)) signalements.push('attente modifiée');
    // Changement sensible (liste fermée de src/sensibles.js) ; un renommage ou une migration ne change le sens de rien.
    const sensibles = /^(renommer|migrerElements)$/.test(operation.op) ? [] : releverSensibles(avant, apres, { depart: origine });
    if (sensibles.length) signalements.push('sensible');
    return { indice, operation, pourquoi: operation.pourquoi ?? null, changements: comparer(avant, apres, { journal, phrasesSur: bilan.espace }), signalements, ...(sensibles.length ? { sensibles } : {}) };
  });
  // Lignes d'activation et lignes qui s'en servent (conception-capacites.md, section 9) : le studio les coche
  // ensemble, accepter refuse les secondes sans la première.
  const liens = await liensDActivation(espace, operations.map(({ pourquoi, hypothese, ...op }) => op), lignes);
  return {
    demande: demande ?? null,
    perimetre,
    lignes,
    liens,
    empreinteApres,
    // Empreinte, dans l'état de départ, de chaque fichier écrit (péremption par fichiers, conception-edition-directe.md,
    // section 12) : enregistrée au registre, jamais rendue à l'assistant ni à la page.
    empreintesEcrites: empreintesEcrites(espace, bilan.espace),
    // Effet de chaque ligne (empreinte de ses différences structurelles) : un rejeu aux mêmes résumés mais à l'effet
    // changé n'est pas identique. Enregistré au registre, jamais rendu.
    effets: effetsDesLignes(etapes),
    valide: bilan.valide,
    // Lieu lisible de chaque anomalie : dans le projet après la proposition (introduites) ou avant (corrigées).
    introduites: avecLieux(bilan.introduites, lecteurEspace(bilan.espace)),
    corrigees: avecLieux(bilan.corrigees, lecteurEspace(espace)),
  };
}

/**
 * Ressources du projet telles que l'assistant les lit (outil projet_fichiers ; docs/conception-documents.md, section 9) :
 * chemin, sorte et extraction (format, taille, empreinte abrégée, dimensions d'une image, famille d'une police, lignes
 * d'un CSV) et, pour un gabarit, l'inventaire de ses champs (nom, type, options) ; jamais les octets. Une ressource que
 * seuls des scénarios tenus à l'écart citent est masquée, comme eux.
 */
export function ressourcesPourAssistant(espace) {
  const masquees = ressourcesMasquees(espace);
  return [...(espace.ressources ?? new Map())].filter(([rel]) => !masquees.has(rel)).sort(([a], [b]) => a.localeCompare(b)).map(([chemin, r]) => {
    const { empreinte, mediaType: _m, ...x } = extraireRessource(r.octets);
    const sorte = sorteDeRessource(chemin);
    const entree = { chemin, sorte, ...x, empreinte: empreinte.slice(0, 12) };
    if (sorte === 'gabarit' && x.format === 'pdf') {
      try {
        const inventaire = inventaireDe(r.octets, r.empreinte);
        entree.pages = inventaire.pages;
        entree.champs = inventaire.champs.map((c) => ({ nom: c.name, type: c.type, ...(c.options ? { options: c.options } : {}), ...(c.multiline ? { multiligne: true } : {}) }));
      } catch {
        entree.champs = null; // gabarit illisible : le validateur le signale (ressource-*)
      }
    }
    return entree;
  });
}

/**
 * Résumé du projet pour l'assistant : modules, entités et leurs membres, rôles, fonctionnalités, et paramètres
 * applicatifs (type, défaut, bornes ; rôles qui les modifient, en parametres d'un rôle) quand le module en déclare ;
 * cloisonnement d'une entité (chemin vers la structure), portée (portee) et condition de rattachement (reserveA)
 * d'un rôle quand ils sont écrits.
 */
const estObjet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

export function resumerProjet(espace) {
  const modules = {};
  for (const [f, doc] of espace.fichiers) {
    const m = /^modules\/([^/]+)\/(.*)$/.exec(f);
    if (!m) continue;
    const mod = (modules[m[1]] ??= { entites: {}, roles: {}, fonctionnalites: {}, enumerations: [] });
    if (m[2] === 'domain.json') {
      // Une définition illisible (null, texte) n'est pas une entité : le validateur la signale, le résumé l'ignore.
      for (const [n, e] of Object.entries(doc?.entities ?? {})) {
        if (!estObjet(e)) continue;
        mod.entites[n] = {
          label: e.label?.singular ?? n, attributs: Object.fromEntries(Object.entries(e.attributes ?? {}).map(([a, d]) => [a, d?.type])), relations: Object.fromEntries(Object.entries(e.relations ?? {}).map(([r, d]) => [r, `${d?.kind ?? d?.type} → ${d?.target}`])),
          // Cloisonnement par structure (docs/conception-cloisonnement.md) : le chemin vers la structure.
          ...(typeof e.behaviors?.dataScope === 'string' ? { cloisonnement: e.behaviors.dataScope } : {}),
        };
      }
      mod.enumerations = Object.keys(doc?.enums ?? {});
    } else if (m[2] === 'roles.json') {
      for (const [n, r] of Object.entries(doc?.roles ?? {})) {
        if (!estObjet(r)) continue;
        mod.roles[n] = {
          label: r.label ?? n, fonctionnalites: r.features ?? [], ...(r.settings && Object.keys(r.settings).length ? { parametres: Object.keys(r.settings) } : {}),
          ...(r.scope !== undefined ? { portee: r.scope } : {}), ...(r.for !== undefined ? { reserveA: r.for } : {}),
        };
      }
    } else if (m[2] === 'settings.json') {
      mod.parametres = Object.fromEntries(Object.entries(doc?.settings ?? {}).filter(([, d]) => estObjet(d)).map(([n, d]) => [n, {
        label: d?.label ?? n, type: d?.type, defaut: d?.default,
        ...(d?.min !== undefined ? { min: d.min } : {}), ...(d?.max !== undefined ? { max: d.max } : {}),
        ...(d?.enum ? { enum: d.enum } : {}), ...(d?.unit ? { unite: d.unit } : {}),
      }]));
    } else {
      const fct = /^features\/([^/]+)\/(.*)$/.exec(m[2]);
      if (fct) (mod.fonctionnalites[fct[1]] ??= { fichiers: [] }).fichiers.push(fct[2]);
    }
  }
  return { app: espace.fichiers.get('app.json')?.name ?? null, modules };
}

/**
 * Résumé restreint à un ou plusieurs modules (projet_resume avec `module`, docs/conception-studio-echelle.md,
 * décision 13) : les modules demandés en entier, les autres seulement nommés (`autresModules`). Un module inconnu
 * est refusé, avec la liste des modules du projet.
 */
export function filtrerResume(resume, demande) {
  const voulus = [...new Set((Array.isArray(demande) ? demande : [demande]).map((m) => String(m ?? '')))];
  const connus = Object.keys(resume.modules ?? {});
  const inconnus = voulus.filter((m) => !connus.includes(m));
  if (!voulus.length || inconnus.length) throw new ErreurEdition(`module inconnu : ${inconnus.map((m) => `« ${m} »`).join(', ') || '(aucun)'} (modules du projet : ${connus.join(', ')})`);
  return {
    app: resume.app,
    modules: Object.fromEntries(voulus.map((m) => [m, resume.modules[m]])),
    autresModules: connus.filter((m) => !voulus.includes(m)),
  };
}

/**
 * Capacités en abrégé, pour un résumé filtré par module : nom, niveau, activée ou non, contrainte de version d'une
 * capacité du catalogue. La forme complète (description, usages, capacités d'exécution) reste dans le résumé du
 * projet entier, et le bloc activation dans catalogue_resume.
 */
export const capacitesAbregees = (capacites = []) => capacites.map((c) => ({
  capacite: c.capacite, level: c.level, activee: c.activee, ...(c.contrainte ? { contrainte: c.contrainte } : {}),
}));

function fichiersJson(dossier, base = dossier) {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((d) => {
    if (d.name.startsWith('.')) return [];
    const chemin = join(dossier, d.name);
    if (d.isDirectory()) return fichiersJson(chemin, base);
    return d.name.endsWith('.json') || d.name.endsWith('.js') ? [relative(base, chemin).split(sep).join('/')] : [];
  });
}

/** Résumé du catalogue pour l'assistant : ce qu'un module local peut réutiliser par une dépendance. */
export function resumerCatalogue(dossier) {
  if (!dossier || !existsSync(dossier)) return { modules: {} };
  const modules = {};
  for (const nom of readdirSync(dossier).sort()) {
    const chemin = join(dossier, nom, 'module.json');
    if (!existsSync(chemin)) continue;
    const m = JSON.parse(readFileSync(chemin, 'utf8'));
    modules[m.name ?? nom] = {
      label: m.label ?? null, version: m.version ?? null, description: m.description ?? null,
      exports: m.exports ?? {}, elementTypes: Object.keys(m.elementTypes ?? {}), extensionPoints: m.extensionPoints ?? {},
      fichiers: fichiersJson(join(dossier, nom)).map((f) => `${nom}/${f}`),
    };
    // Capacité (bloc activation, docs/conception-capacites.md) : ce que l'activer suppose, et la contrainte de
    // version que prendrait activerCapacite. Un module sans bloc est un module de contenu (ajouterDependance).
    if (m.activation) modules[m.name ?? nom].activation = { ...m.activation, contrainte: m.version ? `^${m.version.split('.').slice(0, 2).join('.')}` : null };
    // Organisation (bloc organization, docs/conception-cloisonnement.md, décision 4) : l'arbre des structures que le
    // noyau sait parcourir pour la portée des rôles et la condition de rattachement.
    if (m.organization) modules[m.name ?? nom].organisation = m.organization;
    // Opérations typées des types du module (table chargée) : ce que l'assistant peut proposer pour eux.
    const operations = [...tableDesTypes(dossier).operations.values()].filter((o) => o.module === (m.name ?? nom));
    if (operations.length) modules[m.name ?? nom].operations = Object.fromEntries(operations.map((o) => [o.nom, o.label]));
  }
  return { modules };
}

export function lireDansCatalogue(dossier, fichier) {
  if (!dossier) throw new ErreurEdition('aucun catalogue n\'est ouvert (option --catalogue)');
  const ok = typeof fichier === 'string' && /\.(json|js)$/.test(fichier) && fichier.split('/').every((s) => s && !s.startsWith('.'));
  const chemin = ok ? resolve(dossier, fichier) : null;
  if (!chemin || !chemin.startsWith(resolve(dossier) + sep) || !existsSync(chemin)) throw new ErreurEdition(`le fichier « ${fichier} » n'existe pas dans le catalogue`);
  const contenu = readFileSync(chemin, 'utf8');
  return fichier.endsWith('.json') ? JSON.parse(contenu) : contenu;
}

const RACINE_PLATEFORME = fileURLToPath(new URL('../..', import.meta.url));
const DOSSIERS_REFERENCE = ['docs', 'schemas', 'examples/gestion-salles', 'examples/suivi-achats', 'examples/epreuve-primitives', 'examples/epreuve-cloisonnement'];

/**
 * Documentation de référence de la plateforme, en lecture seule (spécification, schémas, exemples) :
 * sans fichier, la liste ; sinon le contenu (JSON analysé, texte sinon). Rien hors de ces dossiers.
 */
export function lireReference(fichier) {
  const liste = () => DOSSIERS_REFERENCE.flatMap((d) => {
    const abs = join(RACINE_PLATEFORME, d);
    if (!existsSync(abs)) return [];
    const tous = (rep) => readdirSync(rep, { withFileTypes: true }).flatMap((e) => {
      if (e.name.startsWith('.')) return [];
      const c = join(rep, e.name);
      return e.isDirectory() ? tous(c) : /\.(md|json|js|java)$/.test(e.name) ? [relative(RACINE_PLATEFORME, c).split(sep).join('/')] : [];
    });
    return tous(abs);
  });
  if (fichier === undefined || fichier === null || fichier === '') return liste();
  if (!liste().includes(fichier)) throw new ErreurEdition(`« ${fichier} » n'est pas un fichier de la documentation de référence (appelez reference_lire sans argument pour la liste)`);
  const contenu = readFileSync(join(RACINE_PLATEFORME, fichier), 'utf8');
  return fichier.endsWith('.json') ? JSON.parse(contenu) : contenu;
}

/** Un validateur par opération : un message précis plutôt que les erreurs d'un oneOf. */
// Compilés à la demande, une opération à la fois, par une seule instance d'Ajv (chantier 13, étape 5) : compiler les
// schémas des quatre-vingt-dix opérations du noyau d'un coup coûtait plusieurs centaines de millisecondes à la
// première saisie (ou à la première proposition) d'un processus.
let ajvDesOperations = null;
let schemasDuNoyau = null;
const validateurs = new Map();
const validateursDeType = new WeakMap();
const compiler = (schema) => (ajvDesOperations ??= new Ajv({ strict: false, allErrors: true })).compile(schema);
function validateurDe(op, table = null) {
  schemasDuNoyau ??= new Map(SCHEMA_OPERATION.oneOf.map((s) => [s.properties.op.const, s]));
  if (typeof op === 'string' && schemasDuNoyau.has(op)) {
    if (!validateurs.has(op)) validateurs.set(op, compiler(schemasDuNoyau.get(op)));
    return validateurs.get(op);
  }
  const defs = table ? definitionsDeLOperation(table, op) : [];
  if (!defs.length) return undefined;
  const parDef = defs.map((def) => {
    if (!validateursDeType.has(def)) validateursDeType.set(def, compiler(schemaOperationDeType(def)));
    return validateursDeType.get(def);
  });
  // Le schéma porte le nom court ; un nom qualifié (« planification:job.planifier ») est contrôlé comme lui.
  // Nom porté par plusieurs modules : il suffit que l'un des schémas l'accepte (le module visé tranchera).
  const valider = (operation) => {
    const resultats = parDef.map((v, i) => v({ ...operation, op: defs[i].nom }));
    valider.errors = resultats.some(Boolean) ? null : parDef[0].errors;
    return resultats.some(Boolean);
  };
  return valider;
}
/**
 * Paramètres d'une opération que son schéma ne connaît pas (pourquoi et hypothese exceptés) : les schémas des
 * opérations tolèrent une clé de plus pour l'assistant ; une saisie, construite par une surface, n'en porte jamais.
 */
export function parametresInconnus(operation, table = null) {
  schemasDuNoyau ??= new Map(SCHEMA_OPERATION.oneOf.map((x) => [x.properties.op.const, x]));
  const schemas = schemasDuNoyau.has(operation?.op) ? [schemasDuNoyau.get(operation.op)]
    : (table ? definitionsDeLOperation(table, operation?.op) : []).map((def) => schemaOperationDeType(def));
  if (!schemas.length) return [];
  const connus = new Set(['op', 'pourquoi', 'hypothese', ...schemas.flatMap((x) => Object.keys(x.properties ?? {}))]);
  return Object.keys(operation).filter((k) => !connus.has(k));
}

const messageAjv = (e) => {
  const ou = e.instancePath ? `« ${e.instancePath.slice(1).replaceAll('/', '.')} »` : 'l\'opération';
  if (e.keyword === 'required') return `paramètre manquant : « ${e.params.missingProperty} »`;
  if (e.keyword === 'type') return `${ou} doit être de type ${e.params.type}`;
  if (e.keyword === 'enum') return `${ou} doit valoir ${e.params.allowedValues.join(', ')}`;
  return `${ou} : ${e.message}`;
};

/** Distance d'édition entre deux textes (insertions, suppressions, remplacements). */
function distance(a, b) {
  let ligne = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const suivante = [i];
    for (let j = 1; j <= b.length; j += 1) suivante.push(Math.min(ligne[j] + 1, suivante[j - 1] + 1, ligne[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    ligne = suivante;
  }
  return ligne[b.length];
}

/** Noms d'opérations les plus proches d'un nom inconnu (trois au plus, à égalité), ou [] si aucun ne lui ressemble. */
function operationsProches(op, table = null) {
  if (typeof op !== 'string' || op.length < 4 || op.length > 80) return [];
  const cherche = op.toLowerCase();
  const seuil = Math.min(3, Math.floor(op.length / 4));
  const notes = schemaOperations(table).oneOf.map((s) => s.properties.op.const).map((nom) => {
    const n = nom.toLowerCase();
    // Une opération de type se cherche aussi sans son préfixe : « planifier » pour « job.planifier ».
    return { nom, ecart: Math.min(distance(cherche, n), n.includes('.') ? distance(cherche, n.slice(n.lastIndexOf('.') + 1)) : Infinity) };
  }).filter((x) => x.ecart <= seuil);
  const meilleur = Math.min(...notes.map((x) => x.ecart));
  return [...new Set(notes.filter((x) => x.ecart === meilleur).map((x) => x.nom))].slice(0, 3);
}

/**
 * Vérifie la forme d'une demande de proposition (celle de l'outil proposer) avant de l'appliquer :
 * opérations conformes à leur schéma, périmètre bien formé. Lève une ErreurEdition sinon : celle de la
 * première opération fausse, avec toutes les fautes sous `erreurs`.
 */
export function verifierEntree(entree, table = null) {
  if (!entree || typeof entree !== 'object') throw new ErreurEdition('proposition illisible : un objet { demande, perimetre, operations } est attendu');
  if (entree.demande !== undefined && entree.demande !== null && typeof entree.demande !== 'string') throw new ErreurEdition('la demande doit être un texte');
  if (entree.perimetre !== undefined && (!Array.isArray(entree.perimetre) || entree.perimetre.some((p) => !p || (typeof p.module !== 'string' && p.application !== true)))) {
    throw new ErreurEdition('le périmètre doit être une liste d\'éléments { module, … } ou { application: true }');
  }
  presentationLue(entree);
  if (!Array.isArray(entree.operations) || entree.operations.length === 0) throw new ErreurEdition('la proposition doit contenir au moins une opération');
  // Toutes les opérations sont contrôlées avant de refuser : chaque faute dite seule coûterait un aller-retour à l'IA.
  const erreurs = [];
  entree.operations.forEach((operation, indice) => {
    const op = operation?.op;
    const valider = validateurDe(op, table);
    if (!valider) {
      const proches = operationsProches(op, table);
      const suggestion = proches.length ? ` (vouliez-vous dire ${proches.map((n) => `« ${n} »`).join(' ou ')} ?)` : '';
      erreurs.push({ indice, op, code: 'operation-inconnue', message: `opération inconnue : « ${op} »${suggestion}` });
    } else if (!valider(operation)) {
      const messages = [...new Set(valider.errors.filter((e) => e.instancePath !== '/op').map(messageAjv))];
      erreurs.push({ indice, op, message: `opération ${op} mal formée : ${messages.join(' ; ')}` });
    }
  });
  if (erreurs.length) {
    const [{ message, indice, code }] = erreurs;
    throw new ErreurEdition(message, { operation: entree.operations[indice], indice, code, erreurs });
  }
}

/** Longueurs admises de ce que l'IA écrit pour présenter sa proposition, et nombre de blocs. */
const PRESENTATION = { resume: 400, titre: 100, effet: 300, blocs: 20 };
/**
 * Présentation facultative d'une proposition par l'IA : une phrase, et les blocs de lignes qui vont ensemble. Elle guide la
 * lecture, sans rien décider : le studio garde ses résumés calculés, et sort des blocs ce qui demande une réponse.
 */
export function presentationLue({ resume, blocs, operations = [] }) {
  const lire = (v, nom, max) => {
    if (typeof v !== 'string' || !v.trim()) throw new ErreurEdition(`${nom} : un texte est attendu`);
    if (v.trim().length > max) throw new ErreurEdition(`${nom} : ${max} caractères au plus`);
    return v.trim();
  };
  if (blocs !== undefined && (!Array.isArray(blocs) || blocs.length > PRESENTATION.blocs)) throw new ErreurEdition(`blocs : une liste de ${PRESENTATION.blocs} blocs au plus est attendue`);
  const vues = new Set();
  const lus = (blocs ?? []).map((b, i) => {
    const nom = `bloc ${i + 1}`;
    const lignes = b?.lignes;
    if (!Array.isArray(lignes) || !lignes.length || lignes.some((l) => !Number.isInteger(l) || l < 0 || l >= operations.length)) throw new ErreurEdition(`${nom} : lignes attend des rangs d'opérations, de 0 à ${operations.length - 1}`);
    for (const l of lignes) { if (vues.has(l)) throw new ErreurEdition(`${nom} : l'opération ${l} est déjà dans un bloc`); vues.add(l); }
    return { titre: lire(b.titre, `${nom}, titre`, PRESENTATION.titre), ...(b.effet ? { effet: lire(b.effet, `${nom}, effet`, PRESENTATION.effet) } : {}), lignes };
  });
  return { ...(resume ? { resume: lire(resume, 'resume', PRESENTATION.resume) } : {}), ...(lus.length ? { blocs: lus } : {}) };
}

/**
 * Version relue d'une proposition : l'état sur lequel elle a été calculée et, retouchée, le rang de sa retouche. Une
 * proposition remplacée sous les yeux de quelqu'un ne s'accepte donc jamais avec les choix faits sur la précédente.
 */
const versionDe = (p) => (p.empreinte ? `${p.empreinte}${p.revisions?.length ? `+${p.revisions.length}` : ''}` : null);

/** Retouches demandées sur une proposition, au plus. */
export const RETOUCHES_MAX = 20;
/** Demande de retouche : { texte, bloc?, lignes? } (`bloc` : son titre, tel que montré). */
function retoucheLue(p, { texte, bloc = null, lignes = [] } = {}) {
  if (typeof texte !== 'string' || !texte.trim()) throw new ErreurEdition('dites ce qu\'il faut changer');
  if (texte.trim().length > 1000) throw new ErreurEdition('la demande de retouche fait 1 000 caractères au plus');
  if (bloc !== null && typeof bloc !== 'string') throw new ErreurEdition('retouche : le titre du bloc doit être un texte');
  if (!Array.isArray(lignes) || lignes.some((i) => !Number.isInteger(i) || i < 0 || i >= p.operations.length)) throw new ErreurEdition('retouche : des numéros de ligne de la proposition sont attendus');
  return { texte: texte.trim(), ...(bloc ? { bloc: bloc.slice(0, 300) } : {}), lignes };
}

/** Abrégé d'une proposition pour une liste : compteurs, sans les lignes. */
function abreger(p) {
  const compter = (s) => p.lignes.filter((l) => l.signalements.includes(s)).length;
  return {
    id: p.id, date: p.date ?? null, statut: p.statut, source: p.source ?? null, ...(p.acteur ? { acteur: p.acteur } : {}), conversation: p.conversation ?? null, demande: p.demande, lignes: p.lignes.length,
    horsPerimetre: compter('hors périmètre'), hypotheses: compter('ajouté par hypothèse'), suppressions: compter('suppression'),
    aTrancher: p.lignes.filter((l) => l.signalements.length).length,
    valide: p.valide, introduites: p.introduites.length, corrigees: p.corrigees.length, decision: p.decision ?? null, preparee: p.preparee ?? null,
    annulations: p.annulations?.length ?? 0,
    // De quoi la reconnaître sans l'ouvrir : la phrase de l'IA, sinon ses premiers changements, et ce qu'elle fait en tout.
    ...(p.resume ? { resume: p.resume } : {}),
    premiers: p.lignes.slice(0, 2).map((l) => l.changements[0]?.resume).filter(Boolean),
    natures: p.lignes.reduce((n, l) => { const k = l.changements[0]?.nature; return k ? { ...n, [k]: (n[k] ?? 0) + 1 } : n; }, {}),
    ...(p.revisions?.length ? { revision: p.revisions.length + 1 } : {}),
    ...(p.statut === 'en attente' && p.retouches?.some((r) => !r.faite) ? { retouches: p.retouches.filter((r) => !r.faite).map(({ texte, bloc }) => ({ texte, ...(bloc ? { bloc } : {}) })) } : {}),
    // Autorisée d'office, mais laissée à la relecture de l'analyste : pourquoi.
    ...(p.statut === 'en attente' && p.retenue ? { retenue: p.retenue.raisons } : {}),
    // Péremption calculée (section 12) : la raison courte, et « à revoir » pour une proposition d'avant les empreintes
    // par fichier dont la base diffère de l'état courant ; recalculs faits sous le même identifiant.
    // `aVerifier` : seul un fichier a changé, rien ne dit encore que ses lignes ne valent plus ; la lire la rejoue.
    ...(p.peremption ? { peremption: p.peremption.texte, ...(p.peremption.echec || p.peremption.lignes ? {} : { aVerifier: true }) } : {}),
    ...(p.aRevoir ? { aRevoir: true } : {}),
    ...(p.recalculs?.length ? { recalculs: p.recalculs.length } : {}),
    // Demande de revue (studio, « Demander une revue ») : un attribut, pas un statut ; la proposition reste
    // acceptable ou refusable.
    ...(p.annotations?.length ? { annotations: p.annotations.map((a) => a.n).join(',') } : {}),
    revue: p.revue?.demandes?.length ? { demandee: p.revue.demandes.at(-1).date, demandes: p.revue.demandes.length, retours: p.revue.retours?.length ?? 0 } : null,
  };
}

/**
 * Nom court tiré d'une demande (nom d'un brouillon ouvert par une acceptation) : au plus `max` caractères ;
 * au-delà, coupé à la fin d'un mot, sans espace ni ponctuation finale, suivi de « … ».
 */
export function nomCourt(texte, max = 80) {
  const t = String(texte ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const coupe = t.slice(0, max - 1);
  const mot = coupe.lastIndexOf(' ') > max / 2 ? coupe.slice(0, coupe.lastIndexOf(' ')) : coupe;
  return `${mot.replace(/[\s,;:.!?«(\-–—]+$/u, '')}…`;
}

/**
 * Raison d'une péremption (section 12), complétée de sa phrase `texte` : fichiers écrits qui ont changé (par leur
 * lieu), ligne qui ne s'applique plus, lignes dont les résumés changent.
 */
const resumesDe = (l) => (l.changements ?? []).map((c) => c.resume);
const enListe = (v) => (v.length <= 1 ? v.join('') : `${v.slice(0, -1).join(', ')} et ${v.at(-1)}`);
function avecTexte(raisons) {
  const parties = [];
  if (raisons.fichiers?.length) parties.push(`${enListe(raisons.fichiers.map((f) => f.lieu))} ${raisons.fichiers.length > 1 ? 'ont' : 'a'} changé depuis sa préparation`);
  if (raisons.echec) parties.push(`${Number.isInteger(raisons.echec.indice) ? `la ligne ${raisons.echec.indice + 1}` : 'elle'} ne s'applique plus (${raisons.echec.message})`);
  if (raisons.lignes?.length) {
    const n = raisons.lignes.map((l) => l.indice + 1);
    // Mêmes résumés, effet changé : l'endroit ou le contenu modifié n'est plus celui de la relecture.
    const effet = raisons.lignes.every((l) => l.effet) ? ' (même résumé, mais l\'endroit ou le contenu qu\'elle modifie a changé)' : '';
    parties.push(n.length > 1 ? `les lignes ${enListe(n)} ne donnent plus les mêmes changements${effet.replace('elle modifie', 'elles modifient').replace('même résumé', 'mêmes résumés')}` : `la ligne ${n[0]} ne donne plus le même changement${effet}`);
  }
  return { ...raisons, texte: parties.join(' ; ') };
}

/** Nombre maximal de retours de relecteurs gardés pour une proposition (la page de revue les reprend tous). */
export const RETOURS_MAX = 50;

/** Pourquoi donné à l'opération d'une saisie, contrôlée par le même schéma que celles de l'assistant. */
const POURQUOI_SAISIE = 'saisie directe de l\'analyste';
/** Opérations génériques : jamais envoyées par une surface de saisie (décision 14). */
export const OPERATIONS_GENERIQUES = new Set(['ajouter', 'remplacer', 'supprimer', 'migrerElements']);
/** Opérations qui suivent la première dans une même saisie, au plus. */
const SUITE_MAX = 40;
const cleDAnomalie = (a) => `${a.gravite}|${a.code}|${a.fichier}|${a.chemin}|${a.message}`;

/**
 * Opération d'une saisie, contrôlée : un objet { op, … } typé, sans pourquoi ni hypothèse (une saisie de l'analyste
 * n'est jamais « ajoutée par hypothèse ») ; jamais une opération générique (code operation-generique) ni une
 * décision sur une hypothèse, qui garde sa règle (code decision-hypothese).
 */
export function operationDeSaisie(operation) {
  if (!operation || typeof operation !== 'object' || Array.isArray(operation) || typeof operation.op !== 'string') throw new ErreurEdition('saisie illisible : une opération { op, … } est attendue', { code: 'saisie-illisible' });
  if (OPERATIONS_GENERIQUES.has(operation.op)) throw new ErreurEdition(`une saisie n'envoie que des opérations typées, jamais « ${operation.op} »`, { code: 'operation-generique' });
  if (operation.op === 'confirmerHypothese' || operation.op === 'rejeterHypothese') throw new ErreurEdition('une décision sur une hypothèse se prend dans la page Besoin (elle garde sa règle) : ce n\'est pas une saisie', { code: 'decision-hypothese' });
  // L'approbation d'un rendu se fait par « Approuver ce rendu » de la fiche du document, qui calcule le rendu.
  if (operation.op === 'approuverDocument') throw new ErreurEdition('un rendu s\'approuve par « Approuver ce rendu » de la fiche du document : ce n\'est pas une saisie', { code: 'approbation-reservee' });
  const { pourquoi: _p, hypothese: _h, ...op } = operation;
  return op;
}

/**
 * Élément dont la fiche garde une saisie : celui de la saisie, sauf pour un membre, dont la fiche est celle de son
 * entité (section 6) ; l'empreinte gardée et rendue est donc celle de l'entité.
 */
export function elementDeLaFiche(element) {
  return element?.sorte === 'membre' ? { sorte: 'entite', module: element.module, nom: element.entite } : element;
}

const OPERATIONS_DE_L_APPLICATION = new Set(['ajouterModule', 'ajouterDependance', 'modifierVersionCatalogue', 'activerCapacite', 'desactiverCapacite', 'ajouterGroupeMenu', 'modifierGroupeMenu', 'supprimerGroupeMenu', 'definirAuthentification', 'modifierSystemeDeDesign', 'deposerLogo', 'deposerPolice', 'reglerCourriels', ...OPERATIONS_MODELES_DE_CYCLE]);
const OPERATIONS_REACTION = new Set(['ajouterEvenement', 'modifierEvenement', 'supprimerEvenement', 'ajouterAbonnement', 'modifierAbonnement', 'supprimerAbonnement', 'ajouterNotification', 'modifierNotification', 'supprimerNotification']);
const OPERATIONS_ROLES_APPLICATIFS = new Set(['ajouterRoleApplication', 'modifierRoleApplication', 'supprimerRoleApplication']);
/**
 * L'opération d'une saisie porte-t-elle sur l'élément gardé (section 5 : la garde If-Match ne vaut que pour lui) ?
 * Même module ; puis, selon la sorte : même entité (entité, membre ; une énumération ou une règle créée depuis un champ
 * s'y admettent), même énumération, même fonctionnalité (fonctionnalité, cycle, transition, automatisme, écran), même
 * écran, même rôle (une règle créée depuis son accès à un objet s'y admet), même paramètre, même règle ; le besoin n'admet que les exigences et hypothèses, les rôles
 * applicatifs que les opérations du manifeste sur eux ; l'application, le jeu d'essai et les données d'un objet, une liste
 * fermée chacun. La fiche d'un module admet tout ce qui est dans le module, et
 * la version d'un module du catalogue (section 6).
 */
export function operationDansElement(op, element, espace = null) {
  if (!element || !op) return false;
  const s = element.sorte;
  if (s === 'besoin') return OPERATIONS_BESOIN.has(op.op);
  // Un rôle applicatif réunit des rôles exportés : celui qui ne l'est pas encore l'est dans le même geste.
  if ((s === 'droitsApplication' || s === 'roleApplicatif') && op.op === 'exporter') return op.genre === 'role';
  if (s === 'droitsApplication') return OPERATIONS_ROLES_APPLICATIFS.has(op.op);
  if (s === 'roleApplicatif') return OPERATIONS_ROLES_APPLICATIFS.has(op.op) && (op.op === 'ajouterRoleApplication' || op.role === element.nom);
  if (s === 'module' && op.op === 'modifierVersionCatalogue') return true;
  // Page « Ajouter un automatisme » : la capacité qui manque s'active depuis le module qui va s'en servir.
  if (s === 'module' && op.op === 'activerCapacite') return op.module === undefined || op.module === element.module;
  // Page « Application » : ses modules, ses capacités, son menu et sa connexion (tout ce qui s'écrit dans app.json, avec
  // le module créé ou celui qui prend une dépendance). Jeu d'essai : les personas et l'horloge ; les données d'un objet,
  // ses seuls enregistrements.
  // Un logo ou une police retirés du thème le sont aussi du projet, dans le même geste.
  if (s === 'application' && op.op === 'retirerRessource') return String(op.chemin).startsWith('assets/');
  if (s === 'application') return OPERATIONS_DE_L_APPLICATION.has(op.op) || OPERATIONS_ICONE.has(op.op);
  if (s === 'jeuEssai') return OPERATIONS_JEU_D_ESSAI.has(op.op);
  if (s === 'donnees') {
    // Une première donnée de référence dit, dans le même geste, à quel champ l'objet se reconnaît.
    if (op.op === 'modifierEntite') return op.module === element.module && op.entite === element.nom && Object.keys(op.changements ?? {}).join() === 'key';
    if (!OPERATIONS_ENREGISTREMENT.has(op.op)) return false;
    if (!op.module) return op.entite === `${element.module}:${element.nom}`;
    // Un jeu existant dit son objet ; un jeu créé le reçoit de l'opération.
    const objetDuJeu = espace?.fichiers.get(`modules/${op.module}/data/${op.jeu}.json`)?.entity ?? op.entite;
    return op.module === element.module && objetDuJeu === element.nom;
  }
  // Un scénario écrit pour une exigence lui est relié dans le même geste.
  if (s === 'fonctionnalite' && op.op === 'lierExigence') return typeof op.scenario === 'string' && op.scenario.startsWith(`${element.module}:`);
  if (s === 'fonctionnalite' && op.op === 'ajouterGroupeMenu') {
    // L'entrée naît souvent du même geste (suite d'ajouterEntreeMenu) : elle n'est pas encore dans l'espace.
    return !op.depuis && Array.isArray(op.entrees) && op.entrees.length > 0 && op.entrees.every((e) => String(e).startsWith(`${element.module}:`));
  }
  // Fiche d'un scénario : lui-même et ses étapes, sa copie dans la même fonctionnalité, et ses liens avec le besoin.
  if (s === 'scenario') {
    if (['lierExigence', 'delierExigence'].includes(op.op)) return op.scenario === `${element.module}:${element.nom}`;
    if (op.op === 'ajouterScenario') return op.module === element.module && op.fonctionnalite === element.fonctionnalite;
    return OPERATIONS_SCENARIO.has(op.op) && op.module === element.module && op.scenario === element.nom;
  }
  const c = cibleDe(op, espace);
  if (!c || c.module !== element.module) return false;
  // Une règle se crée aussi depuis un champ de condition (section 6), sur toute fiche du module.
  const regleCreee = op.op === 'ajouterRegle';
  switch (s) {
    case 'module': case 'droits': return true;
    case 'entite': case 'membre': {
      const entite = s === 'entite' ? element.nom : element.entite;
      return c.entite === entite || (c.entite === undefined && (c.enumeration !== undefined || regleCreee));
    }
    case 'enumeration': return c.enumeration === element.nom;
    // La fonctionnalité range aussi ses propres entrées dans un groupe du menu de l'application (avant ce contrôle).
    case 'fonctionnalite': return c.fonctionnalite === element.nom || regleCreee;
    // Un automatisme se règle avec ce qu'il déclenche : son événement, ses réactions et leur message, où qu'ils soient dans le module.
    case 'automatisme': case 'reaction': return c.fonctionnalite === element.fonctionnalite || regleCreee || OPERATIONS_REACTION.has(op.op);
    case 'numero': return op.attribut === element.nom && (c.entite === undefined || c.entite === element.entite);
    case 'cycle': return c.fonctionnalite === element.fonctionnalite || regleCreee;
    case 'transition': return (c.fonctionnalite === element.fonctionnalite && (typeof op.transition !== 'string' || op.transition === element.nom)) || regleCreee;
    case 'ecran': return c.fonctionnalite === element.fonctionnalite && (!OPERATIONS_ECRAN.has(op.op) || op.ecran === element.nom);
    // Le filtre d'un accès se crée depuis la fiche du rôle (étape 8) : la règle, puis le droit qui l'appelle.
    case 'role': return c.role === element.nom || regleCreee;
    case 'parametre': return (op.op === 'renommer' ? op.ancien : op.parametre) === element.nom;
    case 'regle': return c.regle === element.nom;
    // Fiche d'un document : les opérations qui le désignent, et le dépôt d'un gabarit du module (remplacement).
    case 'document': return op.document === element.nom || op.op === 'deposerGabarit' || (op.op === 'renommer' && op.genre === 'document' && op.ancien === element.nom);
    // Fiche d'une reprise : les opérations qui la désignent, et le dépôt d'un fichier d'import d'essai du module.
    case 'reprise': return op.reprise === element.nom || op.op === 'deposerFichierDImport' || (op.op === 'renommer' && op.genre === 'reprise' && op.ancien === element.nom);
    default: return false;
  }
}

const OPERATIONS_DU_MENAGE = new Set(['retirerComposant', 'modifierComposant', 'retirerDroits', 'modifierEnregistrement', 'supprimerEntreeMenu', 'modifierGroupeMenu', 'supprimerGroupeMenu']);
/**
 * Ce qui suit la première opération d'une saisie peut aussi toucher ailleurs, dans cinq cas : le ménage
 * d'une suppression (menageDe de src/studio/corrections.js retire ce qui citait l'élément), le bouton d'une transition
 * ajoutée au cycle, posé sur un écran, le message que cette transition envoie, le rôle de l'application créé avec un rôle de module, et la lecture d'un objet
 * donnée à ceux qui voient déjà l'objet qu'on vient de lui relier. Un composant se garde lui-même, par le contenu attendu.
 */
export function suiteHorsDeLElement(o, premiere) {
  if (/^(supprimer|retirer)/.test(premiere?.op ?? '')) return OPERATIONS_DU_MENAGE.has(o?.op) && (!/Composant$/.test(o.op) || o.attendu !== undefined);
  if (premiere?.op === 'ajouterRole' && o?.op === 'ajouterRoleApplication') return (o.inclut ?? [])[0] === `${premiere.module}:${premiere.role}`;
  if (premiere?.op === 'ajouterRelation' && o?.op === 'modifierDroits') return o.module === premiere.module && o.entite === premiere.definition?.target && o.acces === 'read' && Object.keys(o).length === 5;
  // « Prévenir quelqu'un » sur une transition : son message s'écrit, se change ou se retire avec elle.
  if (premiere?.op === 'modifierTransition' && ['ajouterNotification', 'modifierNotification', 'supprimerNotification'].includes(o?.op)) return o.module === premiere.module;
  const bouton = o?.op === 'ajouterComposant' && o.module === premiere?.module ? o.composant?.button : null;
  return Boolean(bouton?.transition) && (o.parent ? o.parentAttendu !== undefined : true);
}

/** Saisie refusée : l'élément n'a plus l'empreinte de la fiche ouverte (409, la fiche à jour est renvoyée). */
export class SaisieDepassee extends Error {
  constructor(espace, element, empreinte) {
    super(empreinte === null
      ? 'cet élément n\'existe plus : votre saisie n\'est pas faite'
      : 'cet élément a changé depuis l\'ouverture de la fiche : votre saisie n\'est pas faite ; la fiche à jour est affichée, refaites-la si elle vaut encore');
    this.name = 'SaisieDepassee';
    this.code = empreinte === null ? 'element-introuvable' : 'element-change';
    this.espace = espace;
    this.element = element;
  }
}

/**
 * Session de travail sur un projet : l'espace en mémoire, les propositions en attente, et l'écriture
 * des seuls changements acceptés.
 *
 * Avec `enregistrer`, chaque proposition est enregistrée dans <projet>/.defar/propositions/ (registre
 * partagé entre le serveur MCP de l'assistant et le studio), et la session relit le projet sur le disque
 * avant chaque lecture ou décision : un autre processus a pu l'écrire. Une proposition n'est acceptée que sur
 * l'état où sa revue a été calculée (sa version) ; sinon elle est rejouée, et « périmée » si un fichier qu'elle
 * écrit a changé ou si son rejeu change ses lignes (statut calculé, jamais écrit ; conception-edition-directe.md,
 * section 12).
 *
 * Brouillon (session avec registre) : tant qu'un brouillon est ouvert (<projet>/.defar/brouillon/, voir
 * brouillon.js), l'espace courant est sa copie de travail : les propositions s'y préparent et s'y écrivent.
 * Accepter « dans un brouillon » en ouvre un s'il n'y en a pas ; publier écrit le brouillon dans le projet.
 *
 * Écriture commune (docs/conception-edition-directe.md, section 11) : chaque décision passe dans la file de la
 * session, puis sous le verrou d'écriture du projet (src/ecriture.js), partagé avec les autres processus (studio,
 * serveur MCP lancé à part, import de wf, atelier) ; on y relit l'état sur le disque, on contrôle l'état attendu,
 * puis les fichiers, l'étape du brouillon et le registre s'écrivent dans une seule intention. `ecrivain` est le nom
 * donné à qui attend le verrou (par défaut, d'après la source).
 */
const ECRIVAINS = { assistant: 'assistant lancé à part', studio: 'studio', 'ecrans-wf': 'import de wf' };
export function ouvrirSession(dossier, { catalogue, enregistrer = false, source = 'assistant', conversation = null, tolerant = false, ecrivain = ECRIVAINS[source] ?? source } = {}) {
  const racine = resolve(dossier);
  const registre = enregistrer ? ouvrirRegistre(racine, { ecrivain }) : null;
  const verrou = { ecrivain };
  /** Section d'écriture : dans la file de la session, puis sous le verrou du projet (session avec registre). */
  const enSection = (f) => enFile(() => (registre ? sousVerrou(racine, verrou, () => f()) : f()));
  const courant = () => (registre && brouillonOuvert(racine) ? dossierBrouillon(racine) : racine);
  let espace = ouvrirEspace(courant(), { catalogue, tolerant });
  const enMemoire = new Map();
  let compteur = 0;
  const actualiser = () => {
    if (registre) espace = ouvrirEspace(courant(), { catalogue, tolerant });
    return espace;
  };
  const cible = () => (registre && brouillonOuvert(racine) ? 'brouillon' : 'projet');
  // Une proposition lue au registre a son statut dans le format d'aujourd'hui (« périmée » écrit avant l'étape 3 : en attente).
  const trouver = (id) => {
    const p = (registre ? registre.lire(id) : enMemoire.get(id)) ?? null;
    return p && { ...p, statut: statutEnregistre(p) };
  };

  // ---- Péremption (docs/conception-edition-directe.md, décision 8 et section 12) : toujours calculée, jamais écrite.
  // Empreintes d'un espace (globale et par fichier), calculées une fois par espace lu.
  const caches = new WeakMap();
  const cacheDe = (e) => {
    let c = caches.get(e);
    if (!c) caches.set(e, (c = {}));
    return c;
  };
  // Le JSON de chaque fichier n'est calculé qu'une fois par espace, pour l'empreinte globale et celles des fichiers.
  const textesDe = (e) => (cacheDe(e).textes ??= new Map([...e.fichiers].map(([f, d]) => [f, JSON.stringify(d)])));
  const empreinteDe = (e) => (cacheDe(e).empreinte ??= empreinteEspace(e, textesDe(e)));
  const fichiersDe = (e) => (cacheDe(e).fichiers ??= empreintesFichiers(e, textesDe(e)));
  // Dernier rejeu qui a échoué ou changé des lignes : noté au registre avec la proposition (`rejeuEchoue` : base,
  // état rejoué, raisons ; jamais dans le statut), pour que toutes les sessions et tous les processus (veille du flux,
  // moteurs, serveur MCP lancé à part) calculent le même statut. Un rejeu identique ou un recalcul l'efface.
  const echecConnu = (p, sur) => (p.rejeuEchoue && p.rejeuEchoue.base === p.empreinte && p.rejeuEchoue.sur === sur ? p.rejeuEchoue : null);
  const lieuxDe = (fichiers, e) => fichiers.map((f) => ({ fichier: f, lieu: decrireLieu(f, '', lecteurEspace(e)) }));
  /**
   * Statut d'une proposition sur l'espace `e` : { statut, aRevoir?, peremption? }. Une proposition en attente est
   * périmée si un fichier qu'elle écrit n'a plus l'empreinte de sa préparation, ou si son dernier rejeu sur cet état a
   * échoué ou donné d'autres résumés. Une proposition sans empreintes par fichier (préparée avant l'étape 3) est « à
   * revoir » tant que sa base diffère de l'état courant : le rejeu à l'ouverture de sa revue la tranche.
   */
  function etatDe(p, e = espace) {
    const statut = statutEnregistre(p);
    if (statut !== 'en attente' || p.empreinte === empreinteDe(e)) return { statut };
    const r = echecConnu(p, empreinteDe(e));
    if (r) return { statut: 'périmée', peremption: r.raisons };
    if (!p.empreintesEcrites) return { statut, aRevoir: true };
    const changes = fichiersPerimes(p.empreintesEcrites, fichiersDe(e));
    return changes.length ? { statut: 'périmée', peremption: avecTexte({ fichiers: lieuxDe(changes, e) }) } : { statut };
  }
  /** Ce qu'une ligne garde d'une préparation à l'autre : changée par un recalcul, ou son rang avant une retouche. */
  const repris = (l) => ({ ...(l.changee ? { changee: l.changee } : {}), ...(l.avant !== undefined ? { avant: l.avant } : {}) });
  // Ce que la revue relue garde d'une préparation : lignes, liens, état d'après, fichiers écrits, validité, anomalies.
  const calcule = (q) => ({ lignes: q.lignes, liens: q.liens, empreinteApres: q.empreinteApres, empreintesEcrites: q.empreintesEcrites, effets: q.effets, valide: q.valide, introduites: q.introduites, corrigees: q.corrigees });
  const changeesEntre = (p, q) => lignesChangees(p.lignes, q.lignes, { effetsAvant: p.effets, effetsApres: q.effets });

  /**
   * Rejoue une proposition en attente sur l'état courant (section 12), dans une section d'écriture : ses opérations
   * sont préparées de nouveau (preparerProposition) et leurs résumés comparés ligne à ligne. Identiques : sa base, ses
   * empreintes par fichier et sa revue (signalements, anomalies) sont mises à jour au registre, avec la mention
   * `rejeu` (date, et ce qui a changé sans changer les résumés) ; sinon elle est périmée sur cet état, avec les lignes
   * en cause, noté au registre hors du statut (`rejeuEchoue`). Rend { identique, deja?, marques?, raisons?, preparation? }.
   */
  async function rejouerDedans(id) {
    const p = trouver(id);
    if (!p) throw new ErreurEdition(`proposition inconnue : ${id}`);
    if (p.statut !== 'en attente') return { identique: false, decidee: true };
    await chargerTableDesTypes(catalogue);
    actualiser();
    const sur = empreinteDe(espace);
    if (p.empreinte === sur) return { identique: true, deja: true };
    const connu = echecConnu(p, sur);
    if (connu) return { identique: false, raisons: connu.raisons };
    const noterEchec = (raisons) => marquer(id, { rejeuEchoue: { base: p.empreinte, sur, date: new Date().toISOString(), raisons } });
    const fichiers = p.empreintesEcrites ? fichiersPerimes(p.empreintesEcrites, fichiersDe(espace)) : [];
    const raisonsAvec = (r) => avecTexte(fichiers.length ? { fichiers: lieuxDe(fichiers, espace), ...r } : r);
    let q;
    try {
      q = await preparerProposition(espace, { demande: p.demande, perimetre: p.perimetre ?? [], operations: p.operations });
    } catch (e) {
      if (!(e instanceof ErreurEdition)) throw e;
      const raisons = raisonsAvec({ echec: { indice: e.indice ?? null, message: e.message } });
      noterEchec(raisons);
      return { identique: false, raisons };
    }
    const changees = changeesEntre(p, q);
    if (changees.length) {
      const raisons = raisonsAvec({ lignes: changees });
      noterEchec(raisons);
      return { identique: false, raisons, preparation: q };
    }
    const marques = marquesDuRejeu(p, q);
    // Les lignes marquées par un recalcul (« changée depuis votre relecture ») le restent.
    const lignes = q.lignes.map((l, i) => (p.lignes?.[i] ? { ...l, ...repris(p.lignes[i]) } : l));
    marquer(id, { ...calcule({ ...q, lignes }), empreinte: sur, rejeu: { date: new Date().toISOString(), ...(marques ? { marques } : {}) }, rejeuEchoue: undefined });
    return { identique: true, marques, preparation: q };
  }
  // Les décisions d'une même session passent une à une : deux acceptations simultanées (deux clics dans le
  // studio) partiraient sinon du même état, et la seconde écraserait les écritures de la première.
  let file = Promise.resolve();
  const enFile = (f) => {
    const suite = file.then(f, f);
    file = suite.catch(() => {});
    return suite;
  };
  const marquer = (id, changements) => {
    if (registre) registre.mettreAJour(id, changements);
    else if (enMemoire.has(id)) Object.assign(enMemoire.get(id), changements);
  };
  /** Complète la décision d'une proposition déjà décidée (publication ou abandon de son brouillon). */
  const completerDecision = (id, complement) => {
    const p = trouver(id);
    if (p?.decision) marquer(id, { decision: { ...p.decision, ...complement } });
  };
  // Opérations des types du catalogue : chargées dès l'ouverture (import du code), attendues avant tout usage.
  const types = chargerTableDesTypes(catalogue);

  /** Proposition qu'une retouche remplace : encore à décider (périmée comprise). */
  function aRemplacer(id) {
    const p = trouver(id);
    if (!p) throw new ErreurEdition(`proposition inconnue : ${id}`);
    if (p.statut !== 'en attente') throw new ErreurEdition(`la proposition ${id} est déjà ${p.statut} : elle ne se retouche plus, faites-en une nouvelle`);
    return p;
  }

  /**
   * Remplace le contenu d'une proposition par sa version retouchée, sous le même numéro et la même demande. Chaque ligne
   * dit d'où elle vient (`avant` : son rang dans la version précédente quand elle fait exactement la même chose, sinon
   * null) : la page garde les choix faits sur celles-là, et montre les autres.
   */
  function remplacer(id, contenu, p) {
    const poser = () => {
      const ancienne = aRemplacer(id);
      const libres = new Set(ancienne.lignes.keys());
      const cleDe = (l, effet) => JSON.stringify([resumesDe(l), effet ?? null, l.signalements, l.sensibles ?? null]);
      const cles = ancienne.lignes.map((l, i) => cleDe(l, ancienne.effets?.[i]));
      const lignes = p.lignes.map((l, i) => {
        const cle = cleDe(l, p.effets?.[i]);
        const j = [...libres].find((k) => cles[k] === cle);
        if (j !== undefined) libres.delete(j);
        return { ...l, avant: j ?? null };
      });
      const date = contenu.date;
      const revision = { date, retirees: [...libres].map((i) => resumesDe(ancienne.lignes[i])[0]).filter(Boolean) };
      const { statut: _s, date: _d, demande: _t, ...neuf } = contenu;
      marquer(id, {
        resume: undefined, blocs: undefined, liens: undefined, ...neuf, lignes, revisions: [...(ancienne.revisions ?? []), revision],
        retouches: (ancienne.retouches ?? []).map((r) => (r.faite ? r : { ...r, faite: date })),
        rejeu: undefined, rejeuEchoue: undefined, recalculs: undefined, retenue: undefined,
      });
      return trouver(id);
    };
    return (registre ? sousVerrou(racine, verrou, poser) : Promise.resolve(poser())).then((posee) => {
      const { empreinteApres: _a, empreintesEcrites: _b, effets: _c, ...rendu } = p;
      return { id, ...rendu, revision: posee.revisions.length + 1, version: versionDe(posee) };
    });
  }

  /**
   * Prépare et enregistre une proposition ; avec `remplace`, la version retouchée d'une proposition à décider. La préparation se fait hors du verrou (elle ne fait que lire) ; seul
   * l'enregistrement au registre le prend. `preparee` : une préparation déjà faite sur l'espace courant.
   */
  async function proposerDedans(entree, { source: origine = source, preparee = null } = {}) {
    verifierEntree(entree, await chargerTableDesTypes(catalogue));
    if (!preparee) actualiser();
    const remplacee = entree.remplace ? aRemplacer(entree.remplace) : null;
    const p = { ...(preparee ?? await preparerProposition(espace, entree)), ...presentationLue(entree) };
    const b = cible() === 'brouillon' ? brouillonOuvert(racine) : null;
    const contenu = { statut: 'en attente', date: new Date().toISOString(), source: origine, ...champActeur(), ...(conversation ? { conversation } : {}), ...p, operations: entree.operations, empreinte: empreinteEspace(espace), preparee: b ? { sur: 'brouillon', brouillon: b.id } : { sur: 'projet' } };
    let id;
    if (remplacee) return remplacer(remplacee.id, contenu, p);
    // Enregistrement sous le verrou, attendu sans bloquer (le studio sert d'autres requêtes pendant ce temps).
    if (registre) id = await sousVerrou(racine, verrou, () => registre.creer(contenu));
    else {
      compteur += 1;
      id = `p${compteur}`;
      enMemoire.set(id, { id, ...contenu });
    }
    const { empreinteApres, empreintesEcrites: _ecrites, effets: _effets, ...rendu } = p;
    // `version` : l'état sur lequel ces résumés ont été calculés, que le serveur MCP lancé à part retient pour n'accepter
    // que sur lui (décision 13).
    return { id, ...rendu, version: contenu.empreinte };
  }

  /**
   * Acceptation, dans une section d'écriture (verrou détenu) : l'état est relu sur le disque et contrôlé (empreinte de
   * la proposition), puis les fichiers, l'étape du brouillon et la décision au registre s'écrivent dans une seule
   * intention. Seuls les fichiers que les opérations retirent sont supprimés.
   */
  async function accepterDedans(id, indices = null, { brouillon: versBrouillon = false, version = null, office = false } = {}) {
    await chargerTableDesTypes(catalogue);
    const p = trouver(id);
    if (!p) throw new ErreurEdition(`proposition inconnue : ${id}`);
    if (p.statut !== 'en attente') throw new ErreurEdition(`la proposition ${id} est déjà ${p.statut}`);
    // Version relue (section 12) : l'empreinte de l'état sur lequel la revue montrée a été calculée. Une proposition
    // rejouée ou recalculée depuis (dans une autre page, par un autre processus) se relit avant d'être acceptée.
    if (version !== null && version !== undefined && version !== versionDe(p)) {
      if (Number(String(version).split('+')[1] ?? 0) !== (p.revisions?.length ?? 0)) throw new ErreurEdition(`la proposition ${id} a été retouchée depuis votre relecture : relisez la version ${(p.revisions?.length ?? 0) + 1}, puis acceptez de nouveau (rien n'est écrit)`, { code: 'proposition-retouchee' });
      throw new ErreurEdition(`la proposition ${id} a été rejouée ou recalculée depuis votre relecture : relisez-la, puis acceptez de nouveau (rien n'est écrit)`, { code: 'proposition-rejouee' });
    }
    if (indices !== null && (!Array.isArray(indices) || indices.some((i) => !Number.isInteger(i) || i < 0 || i >= p.operations.length))) {
      throw new ErreurEdition(`indices invalides : des numéros de ligne entre 0 et ${p.operations.length - 1} sont attendus`);
    }
    if (indices !== null && indices.length === 0) throw new ErreurEdition('aucune ligne choisie : refusez plutôt la proposition');
    if (versBrouillon && registre && !brouillonOuvert(racine)) {
      // Le brouillon est une copie du projet : la proposition, préparée sur le projet, y reste applicable.
      ouvrirBrouillon(racine, { nom: p.demande ? nomCourt(p.demande) : `Proposition ${id}`, catalogue, ecrivain });
    }
    actualiser();
    // L'acceptation n'écrit que sur l'état de la revue relue. Sinon rien n'est écrit : la proposition est rejouée ;
    // mêmes résumés, elle est mise à jour et attend un second clic ; sinon elle est périmée (statut calculé, jamais
    // écrit), avec les lignes en cause, à recalculer.
    if (p.empreinte !== empreinteDe(espace)) {
      const ou = cible() === 'brouillon' ? 'le brouillon' : 'le projet';
      const r = await rejouerDedans(id);
      if (r.identique) {
        throw new ErreurEdition(`${ou} a changé depuis votre relecture : la proposition ${id} a été rejouée sur l'état actuel, avec les mêmes lignes ; rien n'est écrit. Relisez-la, puis acceptez de nouveau`, { code: 'proposition-rejouee' });
      }
      throw new ErreurEdition(`${ou} a changé depuis cette proposition, qui est périmée : ${r.raisons.texte} ; rien n'est écrit. Recalculez-la sur l'état actuel, ou demandez-en une nouvelle`, { code: 'proposition-perimee' });
    }
    const choisis = p.operations.map((_, i) => i).filter((i) => indices === null || indices.includes(i));
    const gardees = choisis.map((i) => p.operations[i]).map(({ pourquoi, hypothese, ...op }) => op);
    let nouveau;
    try {
      ({ espace: nouveau } = appliquerOperations(espace, gardees));
    } catch (e) {
      // Une ligne retenue échoue faute de la ligne qui active sa capacité : le refus la nomme.
      throw refusApplication(p, choisis, e, espace.catalogue) ?? e;
    }
    // Ce qui est écrit est ce qui a été relu : même état que celui de la proposition (toutes ses lignes), ou,
    // pour une partie des lignes ou une proposition d'avant ce contrôle, le même état à deux applications.
    const attendu = choisis.length === p.operations.length && p.empreinteApres ? p.empreinteApres : empreinteEspace(appliquerOperations(espace, gardees).espace);
    if (empreinteEspace(nouveau) !== attendu) {
      throw new ErreurEdition(`la proposition ${id} ne donne plus l'état qui a été relu (une opération ou une migration d'un type n'est pas pure) : rien n'est écrit`, { code: 'operation-non-deterministe' });
    }
    const { valide, anomalies } = await validerEspace(nouveau);
    // Acceptation partielle : pas d'anomalie de capacité (noyau ou catalogue) que la proposition entière
    // n'a pas (section 9) ; le refus nomme la ligne d'activation écartée, rien n'est écrit.
    await controlerSelection(espace, p, choisis, anomalies, nouveau);
    const avant = espace;
    const ou = cible();
    const ecrire = () => {
      const ecrits = ecrireEspace(clonerEspace(nouveau), { supprimer: fichiersRetires(avant, nouveau), ecrivain });
      const etape = ou === 'brouillon' ? enregistrerEtape(racine, { proposition: id, demande: p.demande ?? null, source: p.source ?? null, indices: choisis, ...(office ? { office: { hypotheses: hypothesesDe(p) } } : {}), catalogue, apres: nouveau, avant, ecrivain }) : null;
      const resultat = { acceptees: gardees.length, rejetees: p.operations.length - gardees.length, valide, erreurs: anomalies.filter((a) => a.gravite === 'erreur'), ...ecrits, cible: ou, ...(etape ? { brouillon: etape.fiche.id, etape: etape.etape.numero } : {}) };
      if (registre) marquer(id, { statut: 'acceptée', decision: { date: new Date().toISOString(), ...champActeur(), ...(office ? { office: true } : {}), indices: choisis, renommagesConsignes: true, ...resultat }, retenue: undefined });
      return resultat;
    };
    // Fichiers, étape du brouillon et décision : une seule intention (sans registre, une écriture sous verrou).
    const resultat = transaction(racine, ecrire, verrou);
    espace = nouveau;
    if (!registre) enMemoire.clear();
    return resultat;
  }
  // ---- Application d'office et annulation (docs/conception-application-d-office.md)
  /**
   * Applique d'office une proposition en attente, en entier et dans le brouillon, sur autorisation d'une personne (O2) :
   * rejouée sur l'état actuel, puis acceptée si rien n'y demande une relecture (O3). Sinon elle attend, avec les raisons,
   * notées au registre. Rend { id, appliquee, raisons, ...résultat de l'acceptation }.
   */
  async function appliquer(id) {
    if (!registre) throw new ErreurEdition('appliquer d\'office demande une session avec registre');
    const attendre = (raisons) => enSection(() => {
      if (trouver(id)?.statut === 'en attente') marquer(id, { retenue: { date: new Date().toISOString(), raisons } });
      return { id, appliquee: false, raisons };
    });
    const rejouee = await enSection(() => rejouerDedans(id));
    const p = trouver(id);
    if (p.statut !== 'en attente') throw new ErreurEdition(`la proposition ${id} est déjà ${p.statut}`);
    if (!rejouee.identique) return attendre([`le modèle a changé depuis : ${rejouee.raisons.texte}`]);
    const raisons = raisonsDeRelire(p);
    if (raisons.length) return attendre(raisons);
    // Les scénarios se jouent hors du verrou : ils ne font que lire, et l'acceptation revoit que l'état n'a pas changé.
    const depart = espace;
    if (empreinteDe(depart) !== p.empreinte) return attendre(['le modèle a changé pendant la vérification']);
    const apres = appliquerOperations(depart, p.operations.map(({ pourquoi, hypothese, ...op }) => op)).espace;
    const perdus = await scenariosPerdus(depart, apres);
    if (perdus.length) return attendre(perdus);
    try {
      return { id, appliquee: true, raisons: [], hypotheses: hypothesesDe(p), ...await enSection(() => accepterDedans(id, null, { brouillon: true, version: versionDe(p), office: true })) };
    } catch (e) {
      if (!(e instanceof ErreurEdition)) throw e;
      return attendre([e.message]);
    }
  }

  /**
   * Annule une proposition acceptée dans le brouillon ouvert (O6) : ce qu'elle avait changé revient à l'état d'avant, dans
   * une étape de plus, et les changements faits depuis restent. Refusée, sans rien écrire, si l'un d'eux touche la même
   * chose ou s'appuie dessus. La proposition repasse « en attente », sa décision gardée dans `annulations`.
   */
  async function annulerDedans(id, { garde = null } = {}) {
    if (!registre) throw new ErreurEdition('annuler une proposition demande une session avec registre');
    garde?.();
    const p = trouver(id);
    if (!p) throw new ErreurEdition(`proposition inconnue : ${id}`);
    if (p.statut !== 'acceptée') throw new ErreurEdition(`la proposition ${id} est ${p.statut} : seule une proposition acceptée s'annule`);
    const refus = (message, code) => new ErreurEdition(`${message} : rien n'est annulé`, { code });
    const fiche = brouillonOuvert(racine);
    const etape = etapesActives(fiche).filter((e) => e.proposition === id && !e.defaite).at(-1);
    if (!etape) throw refus(p.decision?.publication?.statut === 'publié' ? `la proposition ${id} est déjà publiée ; repartez plutôt d'une version antérieure du projet` : `la proposition ${id} n'est pas dans le brouillon ouvert`, 'annulation-hors-brouillon');
    const etats = etatsDeLEtape(racine, etape, { catalogue });
    if (!etats) throw refus('l\'état du brouillon avant cette proposition n\'a pas été gardé', 'annulation-hors-brouillon');
    actualiser();
    const avant = espace;
    const retour = ` ; revenez plutôt à l'étape ${etape.precedente}, ce qui retire aussi la suite`;
    // Un élément renommé depuis ne se reconnaît plus sous son nom d'alors.
    const saisies = lireJournal(racine, fiche).lignes;
    const suivantes = etapesActives(fiche).filter((e) => e.numero > etape.numero && !e.defaite);
    const operations = suivantes.flatMap((e) => (e.saisies ? saisies.filter((l) => l.etape === e.numero && l.statut === 'active').flatMap((l) => [l.operation, ...(l.suite ?? [])])
      : e.proposition ? (trouver(e.proposition)?.operations ?? []).filter((_, i) => !e.indices || e.indices.includes(i)) : []));
    if (operations.some((o) => o?.op === 'renommer')) throw refus(`un élément a été renommé depuis cette proposition${retour}`, 'annulation-en-conflit');
    const { fichiers, ressources, conflits } = defaireChangement(etats.apres, avant, etats.avant);
    if (conflits.length) {
      const lire = lecteurEspace(avant);
      const lieux = [...new Set(conflits.map((c) => decrireLieu(c.fichier, c.chemin, lire)))];
      throw refus(`d'autres changements ont touché la même chose depuis (${lieux.slice(0, 3).join(' ; ')}${lieux.length > 3 ? ` ; et ${lieux.length - 3} de plus` : ''})${retour}`, 'annulation-en-conflit');
    }
    const apres = { ...avant, fichiers, ressources };
    const [va, vp] = await Promise.all([validerEspace(avant), validerEspace(apres)]);
    const connues = new Set(va.anomalies.map(cleDAnomalie));
    const cassees = vp.anomalies.filter((a) => a.gravite === 'erreur' && !connues.has(cleDAnomalie(a)));
    if (cassees.length) throw refus(`d'autres changements s'appuient dessus (${cassees.slice(0, 2).map((a) => a.message).join(' ; ')}${cassees.length > 2 ? ` ; et ${cassees.length - 2} de plus` : ''})${retour}`, 'annulation-en-conflit');
    const r = transaction(racine, () => {
      ecrireEspace(clonerEspace(apres), { supprimer: fichiersRetires(avant, apres), ecrivain });
      const e = enregistrerEtape(racine, { demande: `Annulation de « ${p.demande ? nomCourt(p.demande) : `Proposition ${id}`} »`, source: 'annulation', annule: etape.numero, catalogue, apres, avant, ecrivain });
      const annulation = { date: e.etape.date, brouillon: fiche.id, etape: etape.numero, defaite: e.etape.numero, ...champActeur(), decision: p.decision ?? null };
      marquer(id, { statut: 'en attente', decision: undefined, vues: undefined, annulations: [...(p.annulations ?? []), annulation] });
      return e;
    }, verrou);
    espace = apres;
    return { id, etape: r.etape.numero, defaite: etape.numero, changements: r.etape.changements, valide: vp.valide };
  }

  function noterDemandeDeRevue(id, { date = new Date().toISOString(), fichier }) {
    const p = trouver(id);
    if (!p) throw new ErreurEdition(`proposition inconnue : ${id}`);
    const { statut } = etatDe(p, actualiser());
    if (statut !== 'en attente') throw new ErreurEdition(`la proposition ${id} est ${statut} : seule une proposition en attente se met en revue`);
    const revue = { demandes: [...(p.revue?.demandes ?? []), { date, fichier }], retours: p.revue?.retours ?? [] };
    // Une demande de revue clôt l'étape « Saisies directes » en cours (décision 2), dans la même intention.
    if (registre) transaction(racine, (tx) => { cloreSaisiesEnCours(tx, racine, 'revue', date); marquer(id, { revue }); }, verrou);
    else marquer(id, { revue });
    return revue;
  }

  // ---- Saisies directes de l'analyste (docs/conception-edition-directe.md, décisions 1, 2, 7 et 16 ; sections 5 et
  // 10) : une opération typée, gardée par l'empreinte de l'élément de la fiche, écrite dans le brouillon (ouvert
  // d'office), dans l'étape « Saisies directes » et son journal (saisies.js).

  /**
   * Saisie directe, dans une section d'écriture : l'état est relu, l'élément doit avoir l'empreinte de la fiche
   * ouverte (sinon SaisieDepassee, rien n'est écrit), l'opération est contrôlée (même schéma que pour l'assistant) et
   * appliquée ; l'état d'après est validé une fois (`verifier`, l'état d'avant étant celui déjà vérifié). Sans
   * brouillon, il en est ouvert un, nommé d'après l'élément. Avec `aBlanc`, rien n'est écrit (confirmation d'une
   * suppression). Rend { ecrit, avant, apres, resumes, valide, anomalies, introduites, corrigees, brouillon, etape,
   * ligne, ecriture, pile }.
   */
  async function saisirDedans({ operation, suite = null, composer = null, element, empreinteElement: attendue = null, aBlanc = false, cible = null }, { garde = null, verifier = validerEspace } = {}) {
    const table = await chargerTableDesTypes(catalogue);
    if (!registre) throw new ErreurEdition('les saisies directes demandent une session avec registre');
    garde?.();
    // `composer` : un geste dont le serveur calcule lui-même les opérations sur l'état relu (« Générer… »), sans la limite ni
    // la garde de la fiche ouverte qui valent pour des opérations reçues de la page.
    if (composer) { actualiser(); [operation, ...suite] = await composer(espace); }
    const op = operationDeSaisie(operation);
    // `suite` : la ou les opérations qui suivent dans un même geste (ex. l'attribut qui prend la liste qu'on vient de
    // créer ; l'écran, son entrée de menu et ses accès après la fiche qu'il ouvre), écrites dans la même ligne du journal, si bien qu'annuler et refaire défont et refont le geste entier (relecture de
    // l'étape 9, remarque 12).
    const suites = suite == null ? [] : [suite].flat().map(operationDeSaisie);
    if (!composer && suites.length > SUITE_MAX) throw new ErreurEdition(`cette saisie porte trop d'opérations (${SUITE_MAX + 1} au plus) : elle n'est pas faite`, { code: 'parametres-invalides' });
    const ops = [op, ...suites];
    verifierEntree({ operations: ops.map((o) => ({ ...o, pourquoi: POURQUOI_SAISIE })) }, table);
    const inconnus = ops.flatMap((o) => parametresInconnus(o, table));
    if (inconnus.length) throw new ErreurEdition('cette saisie porte une précision que l\'opération ne connaît pas : elle n\'est pas faite', { code: 'parametres-invalides', champ: inconnus[0] });
    let fiche = brouillonOuvert(racine);
    actualiser();
    const avant = espace;
    // Garde de la fiche ouverte (celle de l'entité pour un membre), puis l'opération doit porter sur l'élément gardé.
    const courante = empreinteDElement(avant, elementDeLaFiche(element));
    if (courante !== attendue) throw new SaisieDepassee(avant, element, courante);
    if (!composer && suites.some((o) => !operationDansElement(o, element, avant) && !suiteHorsDeLElement(o, op))) {
      throw new ErreurEdition(`cette saisie porte sur un autre élément que « ${libelleElement(avant, element)} », celui de la fiche ouverte : elle n'est pas faite`, { code: 'operation-hors-element' });
    }
    if (!composer && !operationDansElement(op, element, avant) && !(aBlanc && cible && operationDansElement(op, cible, avant))) {
      throw new ErreurEdition(`cette saisie porte sur un autre élément que « ${libelleElement(avant, element)} », celui de la fiche ouverte : elle n'est pas faite`, { code: 'operation-hors-element' });
    }
    const { espace: modifie, journal } = appliquerOperations(avant, ops);
    const changements = comparer(avant, modifie, { journal });
    const resumes = changements.map((c) => c.resume);
    const libelle = libelleElement(avant, element);
    if (!resumes.length && !fichiersRetires(avant, modifie).length && empreinteDe(avant) === empreinteEspace(modifie)) {
      return { ecrit: false, sansEffet: true, avant, apres: avant, resumes: [], libelle };
    }
    // Décision 1 : la première saisie ouvre un brouillon (base calculée avant la copie), nommé d'après l'élément.
    let ouvert = false;
    if (!aBlanc && !fiche) {
      fiche = ouvrirBrouillon(racine, { nom: nomCourt(`Modifications de « ${libelle} »`), catalogue, ecrivain });
      ouvert = true;
    }
    const dossierApres = aBlanc ? avant.dossier : dossierBrouillon(racine);
    const avantDansLaCopie = avant.dossier === dossierApres ? avant : { ...avant, dossier: dossierApres };
    const apres = { ...modifie, dossier: dossierApres };
    const [va, vp] = await Promise.all([verifier(avant), verifier(apres)]);
    const clesAvant = new Set(va.anomalies.map(cleDAnomalie));
    const clesApres = new Set(vp.anomalies.map(cleDAnomalie));
    const bilan = {
      avant, apres, resumes, libelle, valide: vp.valide, anomalies: vp.anomalies,
      introduites: vp.anomalies.filter((a) => !clesAvant.has(cleDAnomalie(a))),
      corrigees: va.anomalies.filter((a) => !clesApres.has(cleDAnomalie(a))),
    };
    if (aBlanc) return { ecrit: false, aBlanc: true, ...bilan };
    const ecriture = `e${randomBytes(6).toString('hex')}`;
    const empreinteAvant = empreinteDe(avant);
    const r = transaction(racine, (tx) => enregistrerSaisie(tx, racine, {
      fiche, avant: avantDansLaCopie, apres, empreinteAvant, empreinteApres: empreinteEspace(apres),
      operation: op, ...(suites.length ? { suite: suites } : {}), element, libelle, resumes, resumesAssistant: resumesPourLAssistant(changements, avant, modifie), catalogue, ecriture,
    }), verrou);
    espace = apres;
    return {
      ecrit: true, ...bilan, ecriture, empreinte: r.etape.empreinte, empreinteAvant,
      brouillon: { id: r.fiche.id, nom: r.fiche.nom, nouveau: ouvert },
      etape: { numero: r.etape.numero, lignes: r.etape.lignes },
      ligne: { numero: r.ligne.numero, resumes: r.ligne.resumes },
      // Fichiers touchés (chemins relatifs) : la page qui saisit ne relit l'index que pour leurs modules (décision 16).
      fichiers: r.ligne.fichiers.map((f) => f.fichier),
      pile: pileDesSaisies(lireJournal(racine, r.fiche), r.etape),
    };
  }

  /** Annule ou refait (sens) une saisie de l'étape en cours, dans une section d'écriture (section 10). */
  async function defaireDedans(sens, { garde = null, verifier = validerEspace, numero = null, brouillon = null } = {}) {
    if (!registre) throw new ErreurEdition('les saisies directes demandent une session avec registre');
    garde?.();
    const fiche = brouillonOuvert(racine);
    if (!fiche) throw new ErreurEdition('aucun brouillon ouvert : aucune saisie à annuler ou à refaire', { code: 'saisie-absente' });
    actualiser();
    const avant = espace;
    const ecriture = `e${randomBytes(6).toString('hex')}`;
    const empreinteAvant = empreinteDe(avant);
    const r = transaction(racine, (tx) => defaireOuRefaire(tx, racine, { sens, numero, brouillon, fiche, copie: avant, empreinteCopie: empreinteAvant, empreinteDe: (e) => empreinteEspace(e), catalogue }), verrou);
    const [va, vp] = await Promise.all([verifier(avant), verifier(r.apres)]);
    const clesAvant = new Set(va.anomalies.map(cleDAnomalie));
    const clesApres = new Set(vp.anomalies.map(cleDAnomalie));
    espace = r.apres;
    return {
      ecrit: true, sens, ecriture, empreinte: r.etape.empreinte, empreinteAvant, avant, apres: r.apres, valide: vp.valide, anomalies: vp.anomalies,
      introduites: vp.anomalies.filter((a) => !clesAvant.has(cleDAnomalie(a))),
      corrigees: va.anomalies.filter((a) => !clesApres.has(cleDAnomalie(a))),
      brouillon: { id: r.fiche.id, nom: r.fiche.nom, nouveau: false },
      etape: { numero: r.etape.numero, lignes: r.etape.lignes },
      ligne: { numero: r.ligne.numero, resumes: r.ligne.resumes, element: r.ligne.element, statut: r.ligne.statut },
      fichiers: (r.ligne.fichiers ?? []).map((f) => f.fichier),
      pile: pileDesSaisies(lireJournal(racine, r.fiche), r.etape),
    };
  }

  /** Journal des saisies du brouillon ouvert, avec l'étape en cours et ce qu'annuler et refaire visent. */
  function journalDesSaisies({ empreinte = null } = {}) {
    const fiche = registre ? brouillonOuvert(racine) : null;
    if (!fiche) return { brouillon: null, lignes: [], etape: null, annuler: null, refaire: null };
    const journal = lireJournal(racine, fiche);
    // `empreinte` : celle de la copie que l'appelant vient de lire (sinon la copie est relue).
    const etape = etapeDeSaisiesOuverte(fiche, empreinte ?? empreinteDe(actualiser()));
    return { brouillon: fiche.id, lignes: journal.lignes.map(({ fichiers: _f, operation: _o, ecriture: _e, resumesAssistant: _r, ...l }) => l), etape: etape ? etape.numero : null, ...pileDesSaisies(journal, etape) };
  }
  const interne = { proposer: proposerDedans, accepter: accepterDedans };

  return {
    get espace() { return espace; },
    /** Table des types du catalogue (opérations typées, migrations, résumés), une fois chargée. */
    types: () => types,
    /** Dossier du projet (absolu), que l'espace courant soit le projet ou son brouillon. */
    dossier: racine,
    /** Relit le projet sur le disque (session avec registre) ; rend l'espace. */
    actualiser,
    /** Où s'écrivent les propositions acceptées : « brouillon » (un brouillon est ouvert) ou « projet ». */
    cible,
    /** Brouillon ouvert (sa fiche), ou null. */
    brouillon: () => (registre ? brouillonOuvert(racine) : null),
    /** Complète une proposition enregistrée (vues calculées à la décision…). */
    noter: (id, changements) => marquer(id, changements),
    /**
     * Section d'écriture : f(interne) passe dans la file des décisions, sous le verrou du projet ; `interne` donne
     * proposer et accepter sans repasser par la file (décision sur une hypothèse, import de wf : proposer puis
     * accepter dans une seule section).
     */
    section: (f) => enSection(() => f(interne)),
    ouvrirBrouillon: (nom) => enSection(() => {
      if (!registre) throw new ErreurEdition('les brouillons demandent une session avec registre');
      const fiche = ouvrirBrouillon(racine, { nom, catalogue, ecrivain });
      actualiser();
      return fiche;
    }),
    /** Publie le brouillon dans le projet (revalidé ; refusé s'il a des erreurs ou si le projet a changé). */
    publierBrouillon: () => enSection(async () => {
      // Les décisions des propositions du brouillon sont complétées dans la même intention que la publication.
      const r = await publierBrouillon(racine, {
        catalogue, ecrivain,
        apresEcriture: (_, fiche) => { for (const id of fiche.propositions) completerDecision(id, { publication: { brouillon: fiche.id, statut: 'publié', date: fiche.ferme } }); },
      });
      actualiser();
      return r;
    }),
    /**
     * Revient à l'étape `numero` du brouillon (0 : son ouverture) : la copie de travail reprend exactement
     * l'état après cette étape, les étapes suivantes sont annulées et leurs propositions repassent « en
     * attente » (« périmée » si elles ne s'appliquent plus à l'état rétabli) ; leur décision annulée est
     * gardée dans `annulations`. Le brouillon est revalidé. Rend { fiche, etape, annulees, validation }.
     * `garde()` est appelée à son tour dans la file des décisions, juste avant le retour : elle peut le
     * refuser (exception) au vu de l'état à ce moment-là (le studio : une conversation a démarré entre-temps).
     * `vu` : { brouillon, derniere, journal } que montrait la page ; refus etapes-changees s'ils ont changé.
     */
    revenirBrouillon: (numero, { garde = null, vu = null } = {}) => enSection(async () => {
      if (!registre) throw new ErreurEdition('les brouillons demandent une session avec registre');
      garde?.();
      // Copie de travail, fiche du brouillon et propositions remises en attente : une seule intention.
      const r = transaction(racine, () => {
        const retour = revenirAEtape(racine, numero, { catalogue, ecrivain, vu });
        for (const e of retour.annulees) {
          const p = trouver(e.proposition);
          if (!p || p.statut !== 'acceptée') continue;
          const annulation = { date: retour.date, brouillon: retour.fiche.id, etape: e.numero, retour: retour.etape, decision: p.decision ?? null };
          marquer(e.proposition, { statut: 'en attente', decision: undefined, vues: undefined, annulations: [...(p.annulations ?? []), annulation] });
        }
        // Une annulation défaite par ce retour : la proposition est de nouveau dans le brouillon, avec sa décision d'alors.
        for (const id of retour.retablies) {
          const p = trouver(id);
          const derniere = p?.annulations?.findLast((a) => a.defaite);
          if (derniere) marquer(id, { statut: 'acceptée', decision: derniere.decision, annulations: p.annulations.filter((a) => a !== derniere) });
        }
        return retour;
      }, verrou);
      actualiser();
      const { valide, anomalies } = await validerEspace(espace);
      return {
        fiche: r.fiche,
        etape: r.etape,
        annulees: r.annulees.map((e) => ({ numero: e.numero, proposition: e.proposition, statut: trouver(e.proposition) ? etatDe(trouver(e.proposition), espace).statut : null })),
        validation: { valide, erreurs: anomalies.filter((a) => a.gravite === 'erreur').length, avertissements: anomalies.filter((a) => a.gravite !== 'erreur').length },
      };
    }),
    /** Abandonne le brouillon : rien n'est écrit dans le projet. */
    abandonnerBrouillon: (motif) => enSection(() => {
      const fiche = abandonnerBrouillon(racine, {
        motif, catalogue, ecrivain,
        apresEcriture: (_, archivee) => { for (const id of archivee.propositions) completerDecision(id, { publication: { brouillon: archivee.id, statut: 'abandonné', date: archivee.ferme } }); },
      });
      actualiser();
      return fiche;
    }),
    resumer: () => resumerProjet(actualiser()),
    /**
     * Capacités du projet (étape 6 des capacités) : chaque capacité disponible, activée ou non, avec son niveau
     * et ses usages (etatDesCapacites), et les notions acceptées sans effet (relevé du validateur).
     */
    async capacites() {
      const { releve } = await validerEspace(actualiser());
      return { capacites: etatDesCapacites({ app: espace.fichiers.get('app.json'), releve, disponibles: lireCatalogueDisponible(espace.catalogue) }), differees: releve.differees };
    },
    lire: (fichier) => {
      actualiser();
      if (!espace.fichiers.has(fichier)) throw new ErreurEdition(`le fichier « ${fichier} » n'existe pas`);
      return espace.fichiers.get(fichier);
    },
    fichiers: () => [...actualiser().fichiers.keys()],
    /** Ressources du projet, décrites par leur extraction (jamais leurs octets), sans celles tenues à l'écart. */
    ressources: () => ressourcesPourAssistant(actualiser()),
    /** Modules du catalogue : nom, libellé, version, exports, types d'éléments et fichiers. */
    catalogue: () => resumerCatalogue(espace.catalogue),
    /** Contenu d'un fichier JSON du catalogue (chemin relatif au dossier du catalogue). */
    lireCatalogue: (fichier) => lireDansCatalogue(espace.catalogue, fichier),
    valider: () => validerEspace(actualiser()),
    /**
     * Joue les scénarios ordinaires sur le moteur de référence (voir scenarios.js) : tous, ceux d'une
     * fonctionnalité ou un seul ; avec `proposition`, sur le projet tel que cette proposition en attente
     * le laisserait, sans rien écrire.
     */
    async jouerScenarios({ fonctionnalite, scenario, proposition } = {}) {
      await chargerTableDesTypes(catalogue);
      actualiser();
      let cible = espace;
      if (proposition) {
        const p = trouver(proposition);
        if (!p) throw new ErreurEdition(`proposition inconnue : ${proposition}`);
        const { statut } = etatDe(p, espace);
        if (statut !== 'en attente') throw new ErreurEdition(`la proposition ${proposition} est ${statut} : seule une proposition en attente se joue avant acceptation`);
        ({ espace: cible } = appliquerOperations(espace, p.operations.map(({ pourquoi, hypothese, ...op }) => op)));
      }
      return { ...(proposition ? { proposition } : {}), ...(await jouerScenariosEspace(cible, { fonctionnalite, scenario })) };
    },
    proposer: (entree, options) => proposerDedans(entree, options),
    /**
     * Propositions (abrégées), la plus récente d'abord, avec leur statut calculé : une proposition en attente dont un
     * fichier écrit a changé, ou dont le dernier rejeu a échoué ou changé des lignes, est « périmée ».
     */
    propositions() {
      const e = actualiser();
      const toutes = registre ? registre.lister() : [...enMemoire.values()].reverse();
      return toutes.map((p) => abreger({ ...p, ...etatDe(p, e) }));
    },
    /**
     * Proposition complète, avec son statut calculé (et la raison d'une péremption) et sa version : l'empreinte de
     * l'état sur lequel sa revue a été calculée, que la page renvoie avec l'acceptation (section 12).
     */
    proposition(id) {
      const p = trouver(id);
      if (!p) throw new ErreurEdition(`proposition inconnue : ${id}`);
      const { empreinte: _empreinte, empreinteApres: _apres, empreintesEcrites: _ecrites, effets: _effets, rejeuEchoue: _echec, ...reste } = p;
      return { ...reste, ...etatDe(p, actualiser()), version: versionDe(p) };
    },
    /**
     * Rejoue une proposition en attente sur l'état courant (ouverture de sa revue dans le studio) : voir rejouerDedans.
     * Sans effet si sa base est l'état courant.
     */
    rejouer: (id) => {
      // Rien à rejouer (décidée, ou base qui est l'état courant) : ni file ni verrou.
      const p = trouver(id);
      if (!p || p.statut !== 'en attente' || p.empreinte === empreinteDe(actualiser())) return Promise.resolve({ identique: p?.statut === 'en attente', deja: true });
      return enSection(() => rejouerDedans(id));
    },
    /**
     * Recalcule une proposition en attente sur l'état courant, sous le même identifiant et sans IA (section 12) : ses
     * opérations sont préparées de nouveau, ses lignes et sa revue remplacées ; les lignes dont les résumés changent
     * sont marquées `changee` (résumés d'avant) et le recalcul est gardé dans `recalculs`. Une ligne qui ne s'applique
     * plus est nommée (code ligne-inapplicable) et rien n'est écrit.
     */
    recalculer: (id) => enSection(async () => {
      await chargerTableDesTypes(catalogue);
      const p = trouver(id);
      if (!p) throw new ErreurEdition(`proposition inconnue : ${id}`);
      if (p.statut !== 'en attente') throw new ErreurEdition(`la proposition ${id} est déjà ${p.statut} : seule une proposition en attente se recalcule`);
      actualiser();
      const sur = empreinteDe(espace);
      let q;
      try {
        q = await preparerProposition(espace, { demande: p.demande, perimetre: p.perimetre ?? [], operations: p.operations });
      } catch (e) {
        if (!(e instanceof ErreurEdition)) throw e;
        throw new ErreurEdition(`la ligne ${(e.indice ?? 0) + 1} ne s'applique plus à l'état actuel : ${e.message}`, { operation: e.operation, indice: e.indice, code: 'ligne-inapplicable' });
      }
      const changees = new Map(changeesEntre(p, q).map((c) => [c.indice, c]));
      const lignes = q.lignes.map((l) => ({ ...l, ...(p.lignes[l.indice]?.avant !== undefined ? { avant: p.lignes[l.indice].avant } : {}) })).map((l) => (changees.has(l.indice) ? { ...l, changee: { avant: changees.get(l.indice).avant, ...(changees.get(l.indice).effet ? { effet: true } : {}) } } : l));
      const recalcul = { date: new Date().toISOString(), lignes: [...changees.keys()] };
      marquer(id, { ...calcule({ ...q, lignes }), empreinte: sur, recalculs: [...(p.recalculs ?? []), recalcul], rejeu: undefined, rejeuEchoue: undefined });
      return recalcul;
    }),
    /**
     * Accepte une proposition, ou certaines de ses lignes (indices), et l'écrit sur le disque : dans le
     * brouillon ouvert, sinon dans le projet ; avec `brouillon: true`, un brouillon est ouvert au besoin.
     */
    accepter: (id, indices = null, options = {}) => enSection(() => accepterDedans(id, indices, options)),
    appliquer,
    /** Annule une proposition acceptée dans le brouillon ouvert, sans perdre la suite : voir annulerDedans. */
    annuler: (id, options = {}) => enSection(() => annulerDedans(id, options)),
    /**
     * Note une demande de revue d'une proposition en attente (page de revue exportée par le studio) : elle
     * est dite « en revue » (attribut `revue`, pas un statut : elle reste acceptable ou refusable).
     */
    demanderRevue: (id, demande) => enSection(() => noterDemandeDeRevue(id, demande)),
    /** Comme demanderRevue, sans passer par la file : dans une section d'écriture déjà ouverte (page de revue). */
    noterDemandeDeRevue: (id, demande) => noterDemandeDeRevue(id, demande),
    /**
     * Enregistre le retour d'un relecteur (texte libre, auteur) sur une proposition dont la revue a été demandée,
     * au plus RETOURS_MAX par proposition. Un retour arrivé après la décision s'enregistre encore : c'est une
     * trace, il ne change rien à la proposition.
     */
    noterRetour: (id, { auteur, texte, date = new Date().toISOString() }) => enSection(() => {
      const p = trouver(id);
      if (!p) throw new ErreurEdition(`proposition inconnue : ${id}`);
      if (!p.revue?.demandes?.length) throw new ErreurEdition(`la revue de la proposition ${id} n'a pas été demandée`);
      if ((p.revue.retours?.length ?? 0) >= RETOURS_MAX) throw new ErreurEdition(`la proposition ${id} a déjà ${RETOURS_MAX} retours au plus : regroupez les retours suivants dans un seul`);
      const revue = { ...p.revue, retours: [...(p.revue.retours ?? []), { date, auteur, texte, ...champActeur() }] };
      marquer(id, { revue });
      return revue;
    }),
    /** Demande une retouche sur une partie d'une proposition à décider : celui qui l'a préparée la lit et la remplace. */
    demanderRetouche: (id, demande) => enSection(() => {
      const p = aRemplacer(id);
      if ((p.retouches ?? []).filter((r) => !r.faite).length >= RETOUCHES_MAX) throw new ErreurEdition(`la proposition ${id} attend déjà ${RETOUCHES_MAX} retouches`);
      const retouches = [...(p.retouches ?? []), { date: new Date().toISOString(), ...retoucheLue(p, demande), ...champActeur() }];
      marquer(id, { retouches });
      return retouches;
    }),
    /** Ajoute ou retire une note sur un schéma de la relecture (annotations.js), tant que la proposition se décide. */
    annoter: (id, demande) => enSection(() => {
      const p = trouver(id);
      if (!p) throw new ErreurEdition(`proposition inconnue : ${id}`);
      if (p.decision) throw new ErreurEdition(`la proposition ${id} est décidée : elle ne s'annote plus`);
      const annotations = annoter(p.annotations, demande);
      marquer(id, { annotations });
      return annotations;
    }),
    /**
     * Saisie directe de l'analyste (studio, POST /api/saisies) : voir saisirDedans. `garde()` est appelée dans la file
     * des décisions (conversation en mode Proposer) ; `verifier(espace)` valide un état (le studio : la vérification
     * partagée, gardée par empreinte).
     */
    saisir: (demande, options = {}) => enSection(() => saisirDedans(demande, options)),
    /** Annule la dernière saisie de l'étape « Saisies directes » en cours (section 10). */
    annulerSaisie: (options = {}) => enSection(() => defaireDedans('annuler', options)),
    /** Refait la dernière saisie annulée de l'étape en cours. */
    refaireSaisie: (options = {}) => enSection(() => defaireDedans('refaire', options)),
    /** Journal des saisies du brouillon ouvert : lignes (sans contenus), étape en cours, annuler et refaire. */
    journalDesSaisies,
    /**
     * Ce qui a changé dans le journal des saisies après un repère ({ brouillon, rang }, ou { brouillon, depuis: date } ;
     * null : depuis l'ouverture du brouillon), pour l'assistant (section 13) : { brouillon, rang, lignes, autres }.
     */
    saisiesDepuis: (repere = null) => {
      const fiche = registre ? brouillonOuvert(racine) : null;
      if (!fiche) return { brouillon: null, rang: 0, lignes: [], autres: 0 };
      return saisiesDepuis(lireJournal(racine, fiche), repere, { espace: actualiser() });
    },
    /** Refuse une proposition en attente : rien n'est écrit dans le projet. */
    refuser: (id) => enSection(() => {
      const p = trouver(id);
      if (!p) throw new ErreurEdition(`proposition inconnue : ${id}`);
      if (p.statut !== 'en attente') throw new ErreurEdition(`la proposition ${id} est déjà ${p.statut}`);
      marquer(id, { statut: 'refusée', decision: { date: new Date().toISOString(), ...champActeur() } });
      return { id, statut: 'refusée' };
    }),
  };
}
