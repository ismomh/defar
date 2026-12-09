// Outils de l'assistant de cadrage (docs/assistant.md) : les opérations d'édition (edition.js) exposées
// comme outils typés à un modèle d'IA, quel qu'il soit. L'assistant ne voit et ne produit que des
// opérations ; c'est la plateforme qui applique, valide, compare et résume, de façon déterministe.
//
// Une proposition déclare son périmètre (ce que la demande de l'analyste touche) ; chaque opération
// porte sa justification et dit si elle est faite par hypothèse. La plateforme calcule, opération par
// opération, les changements, et signale ce qui sort du périmètre, ce qui est supposé, ce qui supprime.
import { appliquerOperations, ErreurEdition, NOMS_OPERATIONS, proposer } from '../edition.js';
import { chargerTableDesTypes, definitionsDeLOperation, elementDuModule, schemaDeLOperation, tableDesTypes } from '../operations-types.js';
import { clonerEspace, ecrireEspace, ouvrirEspace, validerEspace } from '../espace.js';
import { comparer } from '../comparaison.js';
import Ajv from 'ajv/dist/2020.js';
import { empreinteEspace, ouvrirRegistre } from './propositions.js';
import { jouerScenariosEspace } from './scenarios.js';
import { abandonnerBrouillon, brouillonOuvert, dossierBrouillon, enregistrerEtape, ouvrirBrouillon, publierBrouillon, revenirAEtape } from './brouillon.js';
import { avecLieux } from '../anomalies.js';
import { lecteurEspace } from '../lieux.js';
import { etatDesCapacites } from '../capacites.js';
import { lireCatalogueDisponible } from '../projet.js';
import { controlerSelection, liensDActivation, refusApplication } from './liens-capacites.js';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const texte = (description) => ({ type: 'string', description });
const objet = (description) => ({ type: 'object', description });
const COMMUN = {
  pourquoi: texte('Ce qui, dans la demande de l\'analyste, justifie cette opération (une phrase).'),
  hypothese: { type: 'boolean', description: 'Vrai si la demande ne dit pas explicitement de faire cela : l\'opération est une supposition à faire confirmer.' },
};

/** Paramètres propres de chaque opération (docs/edition.md). */
const PARAMETRES = {
  ajouterEntite: { module: texte('Module local'), entite: texte('Nom de l\'entité (PascalCase)'), definition: objet('Définition de l\'entité, forme de domain.json (label, attributes, relations, key…)') },
  supprimerEntite: { module: texte('Module local'), entite: texte('Entité') },
  ajouterAttribut: { module: texte('Module local'), entite: texte('Entité'), attribut: texte('Nom de l\'attribut (camelCase)'), definition: objet('Définition, forme de domain.json (type, label, required…)') },
  modifierAttribut: { module: texte('Module local'), entite: texte('Entité'), attribut: texte('Attribut'), changements: objet('Propriétés à changer ; une valeur null retire la propriété') },
  supprimerAttribut: { module: texte('Module local'), entite: texte('Entité'), attribut: texte('Attribut') },
  ajouterRelation: { module: texte('Module local'), entite: texte('Entité'), relation: texte('Nom de la relation'), definition: objet('Définition, forme de domain.json (kind, target, inverse…)') },
  supprimerRelation: { module: texte('Module local'), entite: texte('Entité'), relation: texte('Relation') },
  ajouterEnumeration: { module: texte('Module local'), enumeration: texte('Nom de l\'énumération (PascalCase)'), label: texte('Libellé'), valeurs: { type: 'array', minItems: 1, items: { type: 'object', properties: { code: texte('Code (MAJUSCULES)'), label: texte('Libellé') }, required: ['code', 'label'] } } },
  ajouterValeurEnumeration: { module: texte('Module local'), enumeration: texte('Énumération'), code: texte('Code (MAJUSCULES)'), label: texte('Libellé') },
  accorderFonctionnalite: { module: texte('Module local'), role: texte('Rôle du module'), fonctionnalite: texte('Fonctionnalité du module') },
  retirerFonctionnalite: { module: texte('Module local'), role: texte('Rôle du module'), fonctionnalite: texte('Fonctionnalité du module') },
  renommer: { module: texte('Module local'), genre: { type: 'string', enum: ['entite', 'membre', 'role', 'regle', 'parametre'], description: 'parametre : paramètre applicatif (settings.json) ; sa valeur en service est gardée' }, ancien: texte('Nom actuel'), nouveau: texte('Nouveau nom'), entite: texte('Entité (pour un membre)') },
  creerApplication: { nom: texte('Nom technique de l\'application (kebab-case)'), label: texte('Libellé'), description: texte('Description'), version: texte('Version (défaut 0.1.0)'), cible: texte('Cible de fabrication (défaut spring-react)'), langue: texte('Langue (défaut fr)'), fuseau: texte('Fuseau horaire IANA (ex. Africa/Dakar)'), devise: texte('Devise (ex. XOF)') },
  ajouterModule: { module: texte('Nom du module local (kebab-case)'), label: texte('Libellé'), description: texte('Description'), version: texte('Version (défaut 0.1.0)') },
  ajouterDependance: { module: texte('Module local'), dependance: texte('Module dont il dépend (local ou du catalogue)'), version: texte('Contrainte de version, obligatoire pour un module du catalogue (ex. ^1.4)'), utilise: { type: 'array', items: { type: 'string' }, description: 'Éléments exportés utilisés (ex. entities.Agent, rules.managerOf, elementTypes.workflow)' } },
  activerCapacite: { capacite: texte('Capacité à activer : du noyau (notifications, aggregates, files, externalApi, settings, organization) ou module du catalogue qui porte un bloc activation (planification, integrations, business-lifecycle…)'), module: texte('Capacité du catalogue : module local qui s\'en sert (dépendance et types fournis ajoutés)'), version: texte('Capacité du catalogue : contrainte de version, obligatoire (ex. ^1.1)') },
  desactiverCapacite: { capacite: texte('Capacité à désactiver : du noyau (écrit false dans activations) ou module du catalogue (retiré du manifeste, avec les dépendances qui le visent)') },
  ajouterFonctionnalite: { module: texte('Module local'), fonctionnalite: texte('Nom de la fonctionnalité (kebab-case)'), label: texte('Libellé'), description: texte('Description') },
  ajouterRole: { module: texte('Module local'), role: texte('Nom du rôle du module'), label: texte('Libellé'), description: texte('Description'), fonctionnalites: { type: 'array', items: { type: 'string' }, description: 'Fonctionnalités du module accessibles' }, entites: objet('Droits sur les entités, forme de roles.json (entities)') },
  exporter: { module: texte('Module local'), genre: { type: 'string', enum: ['entite', 'role', 'regle', 'evenement', 'parametre'] }, element: texte('Nom de l\'élément exporté'), acces: { type: 'string', enum: ['read', 'write'], description: 'Pour une entité : accès accordé aux autres modules (défaut read)' } },
  ajouterParametre: { module: texte('Module local'), parametre: texte('Nom du paramètre applicatif (camelCase, ex. seuilValidationDrh)'), definition: objet('Forme de settings.json : label, description, type (integer, decimal, amount, boolean, date, enum), default, min et max (obligatoires pour un nombre), enum (énumération du module), unit') },
  modifierParametre: { module: texte('Module local'), parametre: texte('Paramètre applicatif'), changements: objet('Propriétés à changer (label, description, default, min, max, unit…) ; null retire') },
  supprimerParametre: { module: texte('Module local'), parametre: texte('Paramètre applicatif ; refusé tant qu\'une expression le lit. Ses droits write et son export sont retirés avec lui : déclarez au périmètre les rôles qui avaient ce droit') },
  accorderParametre: { module: texte('Module local'), role: texte('Rôle du module'), parametre: texte('Paramètre applicatif du module que ce rôle pourra modifier en service (droit write ; la lecture est ouverte à tous)') },
  retirerParametre: { module: texte('Module local'), role: texte('Rôle du module'), parametre: texte('Paramètre applicatif') },
  cloisonnerEntite: { module: texte('Module local'), entite: texte('Entité dont les enregistrements sont cloisonnés par structure'), chemin: texte('Relation vers-un vers la structure (ex. structure : figée, prise par défaut à la création) ou chemin de relations vers-un qui y aboutit (ex. demandeur.structure : suit la personne réaffectée). Demande la capacité organization ; chaque rôle qui lit, écrit ou est désigné sur l\'entité doit ensuite recevoir sa portée (definirPortee)') },
  decloisonnerEntite: { module: texte('Module local'), entite: texte('Entité qui cesse d\'être cloisonnée : chaque rôle la voit selon ses seuls droits et filtres') },
  definirPortee: { module: texte('Module local'), role: texte('Rôle du module'), portee: { description: 'Portée du rôle sur les entités cloisonnées : « structure » (sa seule structure de rattachement), « descendants » (elle et celles qui en dépendent), { "level": "SITE" } (tout son niveau : la structure de ce niveau à laquelle la personne est rattachée, ou la première au-dessus), « all » (toutes, rôle transverse) ; null la retire. Demande la capacité organization' } },
  conditionnerRole: { module: texte('Module local'), role: texte('Rôle du module'), structure: { type: ['string', 'null'], description: 'Clé de la structure (donnée du jeu d\'essai, ex. SITE-NORD) : le rôle ne vaut que pour les personnes qui y sont rattachées ; null retire la condition. Demande la capacité organization' }, includeDescendants: { type: 'boolean', description: 'true : les personnes rattachées aux structures qui en dépendent comptent aussi ; false (défaut, toujours écrit) : seulement celles rattachées à la structure même' } },
  ajouterRoleApplication: { role: texte('Nom du rôle applicatif (kebab-case)'), label: texte('Libellé'), description: texte('Description'), inclut: { type: 'array', minItems: 1, items: { type: 'string' }, description: 'Rôles de module inclus (module:rôle)' } },
  modifierDroits: { module: texte('Module local'), role: texte('Rôle existant du module'), entite: texte('Entité du module'), acces: { type: 'string', enum: ['read', 'write', 'none'], description: 'Accès à l\'entité : read (consultation), write (consultation, création, modification, suppression), none' }, attributs: objet('Exceptions par attribut ou relation : { nom: read | write | none } ; null retire l\'exception'), filtre: { type: ['object', 'null'], description: 'Filtre des données visibles, forme de roles.json ({ rule, … }) ; null le retire' }, creation: { type: ['boolean', 'null'], description: 'Avec write : false retire le droit de créer ; null rétablit' }, modification: { type: ['boolean', 'null'], description: 'Avec write : false retire le droit de modifier ; null rétablit' }, suppression: { type: ['boolean', 'null'], description: 'Avec write : false retire le droit de supprimer ; null rétablit' } },
  retirerDroits: { module: texte('Module local'), role: texte('Rôle du module'), entite: texte('Entité') },
  ajouterEcran: { module: texte('Module local'), fonctionnalite: texte('Fonctionnalité qui porte l\'écran'), ecran: texte('Identifiant de l\'écran (kebab-case, nom du fichier)'), titre: texte('Titre'), gabarit: texte('Gabarit wf (form, list, dashboard…), défaut form'), entite: texte('Entité affichée'), description: texte('Description'), contenu: { type: 'array', description: 'Composants, au format JSON de wf (nœud = objet à une clé), plus field, bind, transition, operation, roles' } },
  modifierEcran: { module: texte('Module local'), ecran: texte('Identifiant de l\'écran'), changements: objet('title, description, template ou entity ; null retire') },
  ajouterComposant: { module: texte('Module local'), ecran: texte('Identifiant de l\'écran'), parent: texte('Pointeur JSON du composant parent dans l\'écran (ex. /content/2/tabs/content/0) ; vide = racine de l\'écran'), slot: texte('Emplacement nommé du parent (ex. footer), sinon son contenu'), position: { type: 'integer', minimum: 0, description: 'Rang parmi les enfants (défaut : à la fin)' }, composant: { description: 'Le composant, objet à une clé : { "field": { "bind": "motif" } }' } },
  retirerComposant: { module: texte('Module local'), ecran: texte('Identifiant de l\'écran'), composant: texte('Pointeur JSON du composant (ex. /content/3)') },
  deplacerComposant: { module: texte('Module local'), ecran: texte('Identifiant de l\'écran'), composant: texte('Pointeur JSON du composant à déplacer'), parent: texte('Pointeur JSON du nouveau parent ; vide = racine de l\'écran'), slot: texte('Emplacement nommé du parent'), position: { type: 'integer', minimum: 0, description: 'Rang dans la liste de destination, le composant une fois retiré (défaut : à la fin)' } },
  modifierComposant: { module: texte('Module local'), ecran: texte('Identifiant de l\'écran'), composant: texte('Pointeur JSON du composant'), changements: objet('Attributs à changer ; null retire l\'attribut'), type: texte('Nouveau type de composant (facultatif)') },
  ajouterWorkflow: { module: texte('Module local'), fonctionnalite: texte('Fonctionnalité'), entite: texte('Entité du module'), attributEtat: texte('Attribut d\'état (énumération)'), initial: texte('État initial'), label: texte('Libellé'), final: { type: 'array', items: { type: 'string' }, description: 'États finaux' }, modifiables: { type: 'array', items: { type: 'string' }, description: 'États où l\'enregistrement reste modifiable' }, fichier: texte('Nom du fichier (défaut workflow.json)') },
  ajouterEtat: { module: texte('Module local'), fonctionnalite: texte('Fonctionnalité qui porte le workflow'), code: texte('Code de l\'état (MAJUSCULES), ajouté à l\'énumération de l\'attribut d\'état'), label: texte('Libellé'), final: { type: 'boolean', description: 'État final' }, modifiable: { type: 'boolean', description: 'L\'enregistrement reste modifiable dans cet état' } },
  ajouterTransition: { module: texte('Module local'), fonctionnalite: texte('Fonctionnalité qui porte le workflow'), transition: objet('Transition, forme du workflow (id, label, from, to, roles, when, requires, approval, onComplete…)'), position: { type: 'integer', minimum: 0 } },
  modifierTransition: { module: texte('Module local'), fonctionnalite: texte('Fonctionnalité qui porte le workflow'), transition: texte('Identifiant de la transition'), changements: objet('Propriétés à changer (label, from, to, roles, when, requires, approval, onComplete…) ; null retire') },
  ajouterEtapeApprobation: { module: texte('Module local'), fonctionnalite: texte('Fonctionnalité qui porte le workflow'), circuit: texte('Nom du circuit d\'approbation (approvals)'), etape: objet('Étape : label, approver ({ role } ou { rule }), when, timeout…'), position: { type: 'integer', minimum: 0 }, nouveauCircuit: objet('Pour créer le circuit : label, mode, onReject, onNoApprover…') },
  ajouterRegle: { module: texte('Module local'), fonctionnalite: texte('Fonctionnalité'), regle: texte('Nom de la règle (camelCase)'), definition: objet('Définition, forme de rules.json (usage, entity, expr | toImplement, message, params…)') },
  modifierRegle: { module: texte('Module local'), regle: texte('Nom de la règle'), changements: objet('Propriétés à changer ; null retire') },
  ajouterScenario: { module: texte('Module local'), fonctionnalite: texte('Fonctionnalité'), scenario: objet('Scénario, forme de scenarios.json (id, label, covers, given, steps)'), position: { type: 'integer', minimum: 0 } },
  ajouterEtape: { module: texte('Module local'), scenario: texte('Identifiant du scénario'), etape: objet('Étape, forme de scenarios.json (as, create | update | transition | read | list…, expect)'), position: { type: 'integer', minimum: 0 } },
  ajouterEnregistrement: { module: texte('Module local du jeu de données ; absent : données propres du jeu d\'essai (trial.json)'), jeu: texte('Nom du jeu de données (fichier data/<jeu>.json)'), entite: texte('Entité (obligatoire pour créer le jeu ; qualifiée, ex. rh-socle:Agent, sans module)'), sorte: { type: 'string', enum: ['sample', 'seed'], description: 'sample : données d\'essai (défaut) ; seed : données de référence livrées' }, valeurs: objet('Valeurs de la ligne (relations par clé métier ou { ref }, _ref pour la nommer)') },
  ajouterPersona: { persona: texte('Identifiant du persona (kebab-case)'), label: texte('Qui est cette personne'), login: texte('Identifiant de connexion (clé de l\'entité des utilisateurs)'), roles: { type: 'array', items: { type: 'string' }, description: 'Rôles applicatifs' } },
  modifierPersona: { persona: texte('Identifiant du persona'), changements: objet('label, login ou roles') },
  definirHorloge: { horloge: texte('Date et heure du jeu d\'essai (ex. 2027-01-04T08:00)') },
  ajouterNotification: { module: texte('Module local'), notification: texte('Nom du modèle (kebab-case)'), definition: objet('Forme de notifications.json (label, entity, channels, subject, body, screen)') },
  ajouterEntreeMenu: { module: texte('Module local'), fonctionnalite: texte('Fonctionnalité'), entree: objet('Entrée : id, label, icon, category, screen'), position: { type: 'integer', minimum: 0 } },
  ajouterGroupeMenu: { groupe: texte('Nom du groupe du menu de l\'application (ajoute des entrées s\'il existe)'), icone: texte('Icône wf'), depuis: texte('Module dont reprendre toutes les entrées'), entrees: { type: 'array', items: { type: 'string' }, description: 'Entrées choisies (module:entrée)' }, position: { type: 'integer', minimum: 0 } },
  definirAuthentification: { fournisseur: { type: 'string', enum: ['keycloak', 'oidc', 'ldap', 'database'] }, entite: texte('Entité des utilisateurs, qualifiée (ex. rh-socle:Agent)'), login: texte('Attribut de connexion'), email: texte('Attribut d\'adresse e-mail'), parametres: objet('Paramètres du fournisseur') },
  ajouterEvenement: { module: texte('Module local'), evenement: texte('Nom de l\'événement, au passé (PascalCase, ex. DemandeValidee)'), label: texte('Libellé'), description: texte('Description'), entite: texte('Entité du module concernée ; sans entité pour un événement de minuteur sans pourChaque'), charge: objet('Charge utile : { champ: { type, from?, required?, description? } } ; from = attribut de l\'entité recopié'), version: { type: 'integer', minimum: 1, description: 'Version de la charge utile (défaut 1)' }, externe: { type: 'boolean', description: 'Publié hors de l\'application' }, livraison: objet('Options de livraison (delivery)') },
  ajouterAbonnement: { module: texte('Module local'), fonctionnalite: texte('Fonctionnalité qui porte l\'abonnement (subscriptions.json)'), abonnement: texte('Identifiant (kebab-case, ex. declarer-absence-sirh)'), label: texte('Ce que fait l\'abonnement, à l\'infinitif (ex. Déclarer l\'absence au SIRH) : il compose la phrase lue par l\'analyste'), evenement: texte('Événement écouté : Nom, ou module:Nom pour celui d\'une dépendance'), quand: objet('Condition sur la charge utile (JSON Logic)'), reaction: objet('Une seule réaction : { notify: { to, template } }, { create: { entity, set } }, { callApi: "<api>" }, { transition: "<transition system>" }, { callService: { service, operation, with, onSuccess: { emit, payload }, onFailure: { emit } } } ou { toImplement: "…" }'), position: { type: 'integer', minimum: 0 } },
  ajouterApi: { module: texte('Module local'), fonctionnalite: texte('Fonctionnalité qui déclare l\'API (feature.json)'), api: objet('API, forme de feature.json (id, label, operation, entity, fields, transition…)'), position: { type: 'integer', minimum: 0 } },
  definirSimulation: { module: texte('Module local du service'), service: texte('Service (nom de l\'élément de type service)'), operation: texte('Opération du contrat (operationId)'), reponse: { description: 'Réponse simulée en essai : { status, body? }, { timeout: true } ou une liste de ces réponses (tentatives successives)' } },
  migrerElements: { module: texte('Module local'), type: texte('Type d\'élément dont migrer les éléments vers la version courante (ex. job)') },
  confirmerHypothese: { identifiant: texte('Identifiant de l\'hypothèse du besoin (requirements.json, ex. H3)') },
  rejeterHypothese: { identifiant: texte('Identifiant de l\'hypothèse du besoin'), motif: texte('Pourquoi l\'analyste la rejette') },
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
  ajouterRegle: ['module', 'fonctionnalite', 'regle', 'definition'], modifierRegle: ['module', 'regle', 'changements'],
  ajouterScenario: ['module', 'fonctionnalite', 'scenario'], ajouterEtape: ['module', 'scenario', 'etape'],
  ajouterEnregistrement: ['valeurs'], ajouterPersona: ['persona', 'label', 'roles'], modifierPersona: ['persona', 'changements'], definirHorloge: ['horloge'],
  ajouterNotification: ['module', 'notification', 'definition'], ajouterEntreeMenu: ['module', 'fonctionnalite', 'entree'],
  ajouterGroupeMenu: ['groupe'], definirAuthentification: ['fournisseur'],
  ajouterEvenement: ['module', 'evenement', 'label'], ajouterAbonnement: ['module', 'fonctionnalite', 'abonnement', 'evenement', 'reaction'],
  ajouterApi: ['module', 'fonctionnalite', 'api'], definirSimulation: ['module', 'service', 'operation', 'reponse'], migrerElements: ['module', 'type'],
  confirmerHypothese: ['identifiant'], rejeterHypothese: ['identifiant'],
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
  return { oneOf: [...SCHEMA_OPERATION.oneOf, ...deType] };
}

const FICHIERS_APPLICATION = new Set(['app.json', 'trial.json', 'requirements.json']);
const OPERATIONS_BESOIN = new Set(['confirmerHypothese', 'rejeterHypothese']);

const OPERATIONS_JEU_D_ESSAI = new Set(['ajouterPersona', 'modifierPersona', 'definirHorloge']);
const OPERATIONS_MANIFESTE = new Set(['creerApplication', 'ajouterRoleApplication', 'ajouterGroupeMenu', 'definirAuthentification']);
const OPERATIONS_ECRAN = new Set(['modifierEcran', 'ajouterComposant', 'retirerComposant', 'deplacerComposant', 'modifierComposant']);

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
  if (OPERATIONS_JEU_D_ESSAI.has(op.op) || (op.op === 'ajouterEnregistrement' && !op.module)) return { module: null, fichier: 'trial.json' };
  if (OPERATIONS_MANIFESTE.has(op.op)) return { module: null, fichier: 'app.json' };
  // Une activation écrit toujours app.json (activations ou modules.catalog) : elle vaut pour tout le projet ;
  // avec un module, elle touche aussi son module.json (dansPerimetre exige alors les deux).
  if (op.op === 'activerCapacite' || op.op === 'desactiverCapacite') return { module: null, fichier: 'app.json' };
  if (OPERATIONS_BESOIN.has(op.op)) return { module: null, fichier: 'requirements.json' };
  if (OPERATIONS_ECRAN.has(op.op)) return { module: op.module, fonctionnalite: fonctionnaliteOu(espace, op.module, (f) => f === `screens/${op.ecran}.json`) };
  if (op.op === 'modifierRegle') return { module: op.module, regle: op.regle, fonctionnalite: fonctionnaliteOu(espace, op.module, (f, doc) => f === 'rules.json' && Object.hasOwn(doc?.rules ?? {}, op.regle)) };
  if (op.op === 'ajouterEtape') return { module: op.module, fonctionnalite: fonctionnaliteOu(espace, op.module, (f, doc) => f === 'scenarios.json' && (doc?.scenarios ?? []).some((x) => x.id === op.scenario)) };
  if (op.op === 'ajouterNotification') return { module: op.module, fichier: 'notifications.json' };
  if (op.op === 'ajouterEnregistrement' && !op.entite) return { module: op.module, entite: espace?.fichiers.get(`modules/${op.module}/data/${op.jeu}.json`)?.entity };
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
  if (op.op === 'ajouterEvenement') return { module: op.module, fichier: 'events.json' };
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
    else if (op.genre === 'membre') c.entite = op.entite;
    else if (op.genre === 'role') c.role = op.ancien;
    else if (op.genre === 'parametre') c.fichier = 'settings.json';
    else c.regle = op.ancien;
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

const SUPPRESSIONS = new Set(['supprimerEntite', 'supprimerAttribut', 'supprimerRelation', 'retirerFonctionnalite', 'retirerDroits', 'retirerComposant', 'supprimer', 'rejeterHypothese', 'supprimerParametre', 'retirerParametre', 'decloisonnerEntite']);
/** Retraits écrits avec null par une opération qui sait aussi écrire : portée ou condition de rattachement retirée. */
const estSuppression = (op) => SUPPRESSIONS.has(op.op) || (op.op === 'definirPortee' && op.portee === null) || (op.op === 'conditionnerRole' && op.structure === null);

/**
 * Prépare une proposition : opérations appliquées une à une sur une copie, changements calculés pour
 * chacune, signalements, validation de l'ensemble. Rien n'est écrit.
 */
export async function preparerProposition(espace, { demande, perimetre = [], operations }) {
  const etapes = [];
  let courant = espace;
  for (const [indice, operation] of operations.entries()) {
    let suivant;
    let journal;
    try {
      ({ espace: suivant, journal } = appliquerOperations(courant, [operation]));
    } catch (e) {
      if (e instanceof ErreurEdition) throw new ErreurEdition(e.message, { operation, indice, code: e.code });
      throw e;
    }
    etapes.push({ indice, operation, avant: courant, apres: suivant, journal });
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
  const lignes = etapes.map(({ indice, operation, avant, apres, journal }) => {
    const signalements = [];
    if (!dansPerimetre(operation, perimetre, avant)) signalements.push('hors périmètre');
    if (operation.hypothese) signalements.push('ajouté par hypothèse');
    if (estSuppression(operation)) signalements.push('suppression');
    return { indice, operation, pourquoi: operation.pourquoi ?? null, changements: comparer(avant, apres, { journal, phrasesSur: bilan.espace }), signalements };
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
    valide: bilan.valide,
    // Lieu lisible de chaque anomalie : dans le projet après la proposition (introduites) ou avant (corrigées).
    introduites: avecLieux(bilan.introduites, lecteurEspace(bilan.espace)),
    corrigees: avecLieux(bilan.corrigees, lecteurEspace(espace)),
  };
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
let validateurs = null;
const validateursDeType = new WeakMap();
function validateurDe(op, table = null) {
  validateurs ??= Object.fromEntries(SCHEMA_OPERATION.oneOf.map((s) => [s.properties.op.const, new Ajv({ strict: false, allErrors: true }).compile(s)]));
  if (Object.hasOwn(validateurs, op ?? '')) return validateurs[op];
  const defs = table ? definitionsDeLOperation(table, op) : [];
  if (!defs.length) return undefined;
  const parDef = defs.map((def) => {
    if (!validateursDeType.has(def)) validateursDeType.set(def, new Ajv({ strict: false, allErrors: true }).compile(schemaOperationDeType(def)));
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
const messageAjv = (e) => {
  const ou = e.instancePath ? `« ${e.instancePath.slice(1).replaceAll('/', '.')} »` : 'l\'opération';
  if (e.keyword === 'required') return `paramètre manquant : « ${e.params.missingProperty} »`;
  if (e.keyword === 'type') return `${ou} doit être de type ${e.params.type}`;
  if (e.keyword === 'enum') return `${ou} doit valoir ${e.params.allowedValues.join(', ')}`;
  return `${ou} : ${e.message}`;
};

/**
 * Vérifie la forme d'une demande de proposition (celle de l'outil proposer) avant de l'appliquer :
 * opérations conformes à leur schéma, périmètre bien formé. Lève une ErreurEdition sinon.
 */
export function verifierEntree(entree, table = null) {
  if (!entree || typeof entree !== 'object') throw new ErreurEdition('proposition illisible : un objet { demande, perimetre, operations } est attendu');
  if (entree.demande !== undefined && entree.demande !== null && typeof entree.demande !== 'string') throw new ErreurEdition('la demande doit être un texte');
  if (entree.perimetre !== undefined && (!Array.isArray(entree.perimetre) || entree.perimetre.some((p) => !p || (typeof p.module !== 'string' && p.application !== true)))) {
    throw new ErreurEdition('le périmètre doit être une liste d\'éléments { module, … } ou { application: true }');
  }
  if (!Array.isArray(entree.operations) || entree.operations.length === 0) throw new ErreurEdition('la proposition doit contenir au moins une opération');
  entree.operations.forEach((operation, indice) => {
    const valider = validateurDe(operation?.op, table);
    if (!valider) throw new ErreurEdition(`opération inconnue : « ${operation?.op} »`, { operation, indice, code: 'operation-inconnue' });
    if (!valider(operation)) {
      const messages = [...new Set(valider.errors.filter((e) => e.instancePath !== '/op').map(messageAjv))];
      throw new ErreurEdition(`opération ${operation.op} mal formée : ${messages.join(' ; ')}`, { operation, indice });
    }
  });
}

/** Abrégé d'une proposition pour une liste : compteurs, sans les lignes. */
function abreger(p) {
  const compter = (s) => p.lignes.filter((l) => l.signalements.includes(s)).length;
  return {
    id: p.id, date: p.date ?? null, statut: p.statut, source: p.source ?? null, conversation: p.conversation ?? null, demande: p.demande, lignes: p.lignes.length,
    horsPerimetre: compter('hors périmètre'), hypotheses: compter('ajouté par hypothèse'), suppressions: compter('suppression'),
    aTrancher: p.lignes.filter((l) => l.signalements.length).length,
    valide: p.valide, introduites: p.introduites.length, corrigees: p.corrigees.length, decision: p.decision ?? null, preparee: p.preparee ?? null,
    annulations: p.annulations?.length ?? 0,
    // Demande de revue (studio, « Demander une revue ») : un attribut, pas un statut ; la proposition reste
    // acceptable ou refusable.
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

/** Nombre maximal de retours de relecteurs gardés pour une proposition (la page de revue les reprend tous). */
export const RETOURS_MAX = 50;

/**
 * Session de travail sur un projet : l'espace en mémoire, les propositions en attente, et l'écriture
 * des seuls changements acceptés.
 *
 * Avec `enregistrer`, chaque proposition est enregistrée dans <projet>/.defar/propositions/ (registre
 * partagé entre le serveur MCP de l'assistant et le studio), et la session relit le projet sur le disque
 * avant chaque lecture ou décision : un autre processus a pu l'écrire. Une proposition préparée sur un
 * état du projet qui a changé depuis est périmée et ne peut plus être acceptée.
 *
 * Brouillon (session avec registre) : tant qu'un brouillon est ouvert (<projet>/.defar/brouillon/, voir
 * brouillon.js), l'espace courant est sa copie de travail : les propositions s'y préparent et s'y écrivent.
 * Accepter « dans un brouillon » en ouvre un s'il n'y en a pas ; publier écrit le brouillon dans le projet.
 */
export function ouvrirSession(dossier, { catalogue, enregistrer = false, source = 'assistant', conversation = null, tolerant = false } = {}) {
  const racine = resolve(dossier);
  const registre = enregistrer ? ouvrirRegistre(racine) : null;
  const courant = () => (registre && brouillonOuvert(racine) ? dossierBrouillon(racine) : racine);
  let espace = ouvrirEspace(courant(), { catalogue, tolerant });
  const enMemoire = new Map();
  let compteur = 0;
  const actualiser = () => {
    if (registre) espace = ouvrirEspace(courant(), { catalogue, tolerant });
    return espace;
  };
  const cible = () => (registre && brouillonOuvert(racine) ? 'brouillon' : 'projet');
  const trouver = (id) => (registre ? registre.lire(id) : enMemoire.get(id)) ?? null;
  const statutCourant = (p, empreinte) => (p.statut === 'en attente' && p.empreinte !== empreinte ? 'périmée' : p.statut);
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
    ouvrirBrouillon: (nom) => enFile(() => {
      if (!registre) throw new ErreurEdition('les brouillons demandent une session avec registre');
      const fiche = ouvrirBrouillon(racine, { nom, catalogue });
      actualiser();
      return fiche;
    }),
    /** Publie le brouillon dans le projet (revalidé ; refusé s'il a des erreurs ou si le projet a changé). */
    publierBrouillon: () => enFile(async () => {
      const r = await publierBrouillon(racine, { catalogue });
      for (const id of r.fiche.propositions) completerDecision(id, { publication: { brouillon: r.fiche.id, statut: 'publié', date: r.fiche.ferme } });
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
     */
    revenirBrouillon: (numero, { garde = null } = {}) => enFile(async () => {
      if (!registre) throw new ErreurEdition('les brouillons demandent une session avec registre');
      garde?.();
      const r = revenirAEtape(racine, numero, { catalogue });
      for (const e of r.annulees) {
        const p = trouver(e.proposition);
        if (!p || p.statut !== 'acceptée') continue;
        const annulation = { date: r.date, brouillon: r.fiche.id, etape: e.numero, retour: r.etape, decision: p.decision ?? null };
        marquer(e.proposition, { statut: 'en attente', decision: undefined, vues: undefined, annulations: [...(p.annulations ?? []), annulation] });
      }
      actualiser();
      const empreinte = empreinteEspace(espace);
      const { valide, anomalies } = await validerEspace(espace);
      return {
        fiche: r.fiche,
        etape: r.etape,
        annulees: r.annulees.map((e) => ({ numero: e.numero, proposition: e.proposition, statut: trouver(e.proposition) ? statutCourant(trouver(e.proposition), empreinte) : null })),
        validation: { valide, erreurs: anomalies.filter((a) => a.gravite === 'erreur').length, avertissements: anomalies.filter((a) => a.gravite !== 'erreur').length },
      };
    }),
    /** Abandonne le brouillon : rien n'est écrit dans le projet. */
    abandonnerBrouillon: (motif) => enFile(() => {
      const fiche = abandonnerBrouillon(racine, { motif, catalogue });
      for (const id of fiche.propositions) completerDecision(id, { publication: { brouillon: fiche.id, statut: 'abandonné', date: fiche.ferme } });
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
        const statut = statutCourant(p, empreinteEspace(espace));
        if (statut !== 'en attente') throw new ErreurEdition(`la proposition ${proposition} est ${statut} : seule une proposition en attente se joue avant acceptation`);
        ({ espace: cible } = appliquerOperations(espace, p.operations.map(({ pourquoi, hypothese, ...op }) => op)));
      }
      return { ...(proposition ? { proposition } : {}), ...(await jouerScenariosEspace(cible, { fonctionnalite, scenario })) };
    },
    async proposer(entree, { source: origine = source } = {}) {
      verifierEntree(entree, await chargerTableDesTypes(catalogue));
      actualiser();
      const p = await preparerProposition(espace, entree);
      const b = cible() === 'brouillon' ? brouillonOuvert(racine) : null;
      const contenu = { statut: 'en attente', date: new Date().toISOString(), source: origine, ...(conversation ? { conversation } : {}), ...p, operations: entree.operations, empreinte: empreinteEspace(espace), preparee: b ? { sur: 'brouillon', brouillon: b.id } : { sur: 'projet' } };
      let id;
      if (registre) id = registre.creer(contenu);
      else {
        compteur += 1;
        id = `p${compteur}`;
        enMemoire.set(id, { id, ...contenu });
      }
      const { empreinteApres, ...rendu } = p;
      return { id, ...rendu };
    },
    /** Propositions (abrégées), la plus récente d'abord ; une proposition en attente sur un état passé est « périmée ». */
    propositions() {
      const empreinte = empreinteEspace(actualiser());
      const toutes = registre ? registre.lister() : [...enMemoire.values()].reverse();
      return toutes.map((p) => abreger({ ...p, statut: statutCourant(p, empreinte) }));
    },
    /** Proposition complète. */
    proposition(id) {
      const p = trouver(id);
      if (!p) throw new ErreurEdition(`proposition inconnue : ${id}`);
      const { empreinte, empreinteApres, ...reste } = p;
      return { ...reste, statut: statutCourant(p, empreinteEspace(actualiser())) };
    },
    /**
     * Accepte une proposition, ou certaines de ses lignes (indices), et l'écrit sur le disque : dans le
     * brouillon ouvert, sinon dans le projet ; avec `brouillon: true`, un brouillon est ouvert au besoin.
     */
    accepter: (id, indices = null, { brouillon: versBrouillon = false } = {}) => enFile(async () => {
      await chargerTableDesTypes(catalogue);
      const p = trouver(id);
      if (!p) throw new ErreurEdition(`proposition inconnue : ${id}`);
      if (p.statut !== 'en attente') throw new ErreurEdition(`la proposition ${id} est déjà ${p.statut}`);
      if (indices !== null && (!Array.isArray(indices) || indices.some((i) => !Number.isInteger(i) || i < 0 || i >= p.operations.length))) {
        throw new ErreurEdition(`indices invalides : des numéros de ligne entre 0 et ${p.operations.length - 1} sont attendus`);
      }
      if (indices !== null && indices.length === 0) throw new ErreurEdition('aucune ligne choisie : refusez plutôt la proposition');
      if (versBrouillon && registre && !brouillonOuvert(racine)) {
        // Le brouillon est une copie du projet : la proposition, préparée sur le projet, y reste applicable.
        ouvrirBrouillon(racine, { nom: p.demande ? nomCourt(p.demande) : `Proposition ${id}`, catalogue });
      }
      actualiser();
      if (p.empreinte !== empreinteEspace(espace)) {
        marquer(id, { statut: 'périmée' });
        throw new ErreurEdition(`${cible() === 'brouillon' ? 'le brouillon' : 'le projet'} a changé depuis cette proposition : demandez-en une nouvelle`);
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
      espace = nouveau;
      const ecrits = ecrireEspace(clonerEspace(espace));
      const ou = cible();
      const etape = ou === 'brouillon' ? enregistrerEtape(racine, { proposition: id, demande: p.demande ?? null, source: p.source ?? null, indices: choisis, catalogue }) : null;
      const resultat = { acceptees: gardees.length, rejetees: p.operations.length - gardees.length, valide, erreurs: anomalies.filter((a) => a.gravite === 'erreur'), ...ecrits, cible: ou, ...(etape ? { brouillon: etape.fiche.id, etape: etape.etape.numero } : {}) };
      if (registre) marquer(id, { statut: 'acceptée', decision: { date: new Date().toISOString(), indices: choisis, ...resultat } });
      else enMemoire.clear();
      return resultat;
    }),
    /**
     * Note une demande de revue d'une proposition en attente (page de revue exportée par le studio) : elle
     * est dite « en revue » (attribut `revue`, pas un statut : elle reste acceptable ou refusable).
     */
    demanderRevue: (id, { date = new Date().toISOString(), fichier }) => enFile(() => {
      const p = trouver(id);
      if (!p) throw new ErreurEdition(`proposition inconnue : ${id}`);
      const statut = statutCourant(p, empreinteEspace(actualiser()));
      if (statut !== 'en attente') throw new ErreurEdition(`la proposition ${id} est ${statut} : seule une proposition en attente se met en revue`);
      const revue = { demandes: [...(p.revue?.demandes ?? []), { date, fichier }], retours: p.revue?.retours ?? [] };
      marquer(id, { revue });
      return revue;
    }),
    /**
     * Enregistre le retour d'un relecteur (texte libre, auteur) sur une proposition dont la revue a été demandée,
     * au plus RETOURS_MAX par proposition. Un retour arrivé après la décision s'enregistre encore : c'est une
     * trace, il ne change rien à la proposition.
     */
    noterRetour: (id, { auteur, texte, date = new Date().toISOString() }) => enFile(() => {
      const p = trouver(id);
      if (!p) throw new ErreurEdition(`proposition inconnue : ${id}`);
      if (!p.revue?.demandes?.length) throw new ErreurEdition(`la revue de la proposition ${id} n'a pas été demandée`);
      if ((p.revue.retours?.length ?? 0) >= RETOURS_MAX) throw new ErreurEdition(`la proposition ${id} a déjà ${RETOURS_MAX} retours au plus : regroupez les retours suivants dans un seul`);
      const revue = { ...p.revue, retours: [...(p.revue.retours ?? []), { date, auteur, texte }] };
      marquer(id, { revue });
      return revue;
    }),
    /** Refuse une proposition en attente : rien n'est écrit dans le projet. */
    refuser: (id) => enFile(() => {
      const p = trouver(id);
      if (!p) throw new ErreurEdition(`proposition inconnue : ${id}`);
      if (p.statut !== 'en attente') throw new ErreurEdition(`la proposition ${id} est déjà ${p.statut}`);
      marquer(id, { statut: 'refusée', decision: { date: new Date().toISOString() } });
      return { id, statut: 'refusée' };
    }),
  };
}
