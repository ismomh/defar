# Bibliothèque d'édition et de comparaison

Premier jalon du studio (voir [`studio.md`](studio.md), « Ordre de réalisation »). Elle applique des opérations typées aux métadonnées d'un projet, renomme un élément partout où il est cité, compare deux états et résume les changements en français, puis valide le résultat. Elle n'a pas d'interface : les vues du studio, les correctifs rapides et l'assistant IA s'en serviront de la même façon.

| Fichier | Rôle |
|---|---|
| `src/espace.js` | Espace de travail : les fichiers du projet en mémoire, validation sans toucher au disque, écriture |
| `src/edition.js` | Opérations typées, application tout ou rien, propositions |
| `src/references.js` | Table des références entre éléments et renommage |
| `src/comparaison.js` | Comparaison sémantique et résumés |
| `src/pointeurs.js` | Pointeurs JSON (lecture, ajout, remplacement, suppression) |

## Espace de travail

```js
import { ouvrirEspace, validerEspace, ecrireEspace, fichiersRetires } from './src/espace.js';
const avant = ouvrirEspace('examples/gestion-salles', { catalogue: 'examples/catalogue' });
const { espace: apres } = appliquerOperations(avant, operations);  // src/edition.js, ci-dessous
await validerEspace(apres);   // { valide, anomalies, releve } — même validateur que npm run valider
ecrireEspace(apres, { supprimer: fichiersRetires(avant, apres) });  // écrit les fichiers modifiés, supprime ceux qu'on nomme
```

L'espace contient les fichiers JSON du projet (`fichiers` : chemin relatif → document) et ses ressources (`ressources` : chemin relatif → `{ octets, empreinte, type, taille }`, section « Ressources » ci-dessous). Le catalogue reste lu sur le disque. La validation passe par le chargeur habituel, auquel l'espace fournit un système de fichiers en mémoire. Un fichier réécrit prend la mise en forme standard (indentation de 2 espaces) : la mise en forme manuelle d'un fichier modifié est perdue.

`ecrireEspace` passe par l'écriture commune du projet (`src/ecriture.js`, [`conception-edition-directe.md`](conception-edition-directe.md), section 11, depuis l'étape 2 du chantier 13) : verrou entre processus `.defar/ecriture.verrou`, fichiers écrits en temporaires cachés, journal d'intention `.defar/ecriture.intention`, puis renommages ; un écrivain tué en cours de route est terminé par le suivant. Il ne supprime plus ce qu'il ne connaît pas : seuls les fichiers de `supprimer` (ceux que les opérations retirent, `fichiersRetires`) le sont ; un fichier créé entre-temps par un autre écrivain est gardé.

## Opérations

Une opération est un objet JSON sérialisable : c'est la forme que prendront les appels d'outils de l'assistant IA, qui n'écrit jamais de JSON en texte libre. Elles ne s'appliquent qu'aux modules locaux.

| Opération | Paramètres |
|---|---|
| `ajouterEntite` | `module`, `entite`, `definition` |
| `supprimerEntite` | `module`, `entite` |
| `ajouterAttribut` | `module`, `entite`, `attribut`, `definition` |
| `modifierAttribut` | `module`, `entite`, `attribut`, `changements` (une valeur `null` retire la propriété) |
| `supprimerAttribut` | `module`, `entite`, `attribut` |
| `ajouterRelation` | `module`, `entite`, `relation`, `definition` |
| `supprimerRelation` | `module`, `entite`, `relation` |
| `ajouterEnumeration` | `module`, `enumeration`, `label`, `valeurs` (`[{ code, label }]`) |
| `ajouterValeurEnumeration` | `module`, `enumeration`, `code`, `label` |
| `accorderFonctionnalite`, `retirerFonctionnalite` | `module`, `role`, `fonctionnalite` |
| `renommer` | `module`, `genre` (`entite`, `membre`, `role`, `regle`, `parametre`, `action`), `ancien`, `nouveau`, `entite` (pour un membre) |
| `creerApplication` | `nom`, `label`, `description`, `version` (0.1.0), `cible` (spring-react), `langue` (fr), `fuseau`, `devise` — crée `app.json` dans un projet vide |
| `ajouterModule` | `module`, `label`, `description`, `version` — crée `module.json`, `domain.json`, `roles.json` et inscrit le module dans `app.json` (`modules.local`) |
| `ajouterDependance` | `module`, `dependance`, `version` (obligatoire pour un module du catalogue, à la première déclaration), `utilise` (éléments exportés) — complète une dépendance existante ; un module du catalogue est aussi déclaré dans `app.json` (`modules.catalog`) |
| `activerCapacite` | `capacite`, `module` et `version` (capacité du catalogue) — active une capacité (voir « Capacités ») : du noyau, retire le `false` d'`activations` (capacité par défaut) ou y écrit `true` (au besoin) ; du catalogue, déclare son module dans `modules.catalog` (`version` obligatoire) et, avec `module`, ajoute à ce module local la dépendance et les types fournis (`uses: ["elementTypes.<t>"…]`), par le code d'`ajouterDependance` |
| `desactiverCapacite` | `capacite` — du noyau, écrit `false` dans `activations` ; du catalogue, retire son module de `modules.catalog` et les dépendances des modules locaux qui le visent (le journal garde `dependancesRetirees`) ; ne cherche pas les usages, qui sortent en anomalies introduites |
| `ajouterFonctionnalite` | `module`, `fonctionnalite`, `label`, `description` — crée `features/<nom>/feature.json` et l'inscrit dans `module.json` |
| `ajouterRole` | `module`, `role`, `label`, `description`, `fonctionnalites`, `entites` (droits, forme de `roles.json`) |
| `exporter` | `module`, `genre` (`entite`, `role`, `regle`, `evenement`, `parametre`), `element`, `acces` (entité : `read` ou `write`), `refusable` (événement : un autre module peut refuser l'acte) |
| `ajouterParametre` | `module`, `parametre` (camelCase), `definition` (forme de `settings.json` : `label`, `type`, `default`, `min` et `max` pour un nombre, `enum`, `unit`, `description`) — crée `settings.json` au besoin (voir « Paramètres applicatifs ») |
| `modifierParametre` | `module`, `parametre`, `changements` (`null` retire) |
| `supprimerParametre` | `module`, `parametre` — refusée tant qu'une expression le lit ; retire aussi ses droits `write` et son export |
| `accorderParametre`, `retirerParametre` | `module`, `role`, `parametre` — droit `write` du rôle (rubrique `settings` de `roles.json`) |
| `cloisonnerEntite` | `module`, `entite`, `chemin` (relation vers-un vers la structure, ou chemin de telles relations : `demandeur.structure`) — écrit `behaviors.dataScope` ; demande la capacité `organization` (voir « Cloisonnement par structure ») |
| `decloisonnerEntite` | `module`, `entite` — retire `behaviors.dataScope` (et `behaviors` s'il devient vide) |
| `definirPortee` | `module`, `role`, `portee` (`structure`, `descendants`, `all`, `{ "level": "CODE" }` ; `null` retire) — `scope` du rôle |
| `conditionnerRole` | `module`, `role`, `structure` (clé de la structure ; `null` retire), `includeDescendants` (défaut `false`) — `for` du rôle, écrit toujours avec ses deux clés |
| `ajouterRoleApplication` | `role`, `label`, `description`, `inclut` (`module:rôle`) — rôle applicatif du manifeste |
| `modifierDroits` | `module`, `role` (existant), `entite`, `acces` (`read`, `write`, `none`), `attributs` (`{ membre: accès }`, `null` retire l'exception), `filtre` (`{ rule, … }`, `null` le retire), `modifications` (`true` : lit le journal des modifications, anciennes valeurs comprises ; `null` le retire, comme l'accès `none`), `creation`, `modification`, `suppression` (`false` retire ce droit à un accès `write`, `null` le rétablit) — droits d'un rôle existant ; forme courte (`"read"`) quand il ne reste que l'accès |
| `retirerDroits` | `module`, `role`, `entite` |
| `ajouterEcran` | `module`, `fonctionnalite`, `ecran` (identifiant, nom du fichier), `titre`, `gabarit` (`form`), `entite`, `description`, `contenu` (composants wf) |
| `modifierEcran` | `module`, `ecran`, `changements` (`title`, `description`, `template`, `entity`, `header` donné en entier, `null` pour le retirer) |
| `ajouterComposant` | `module`, `ecran`, `parent` (pointeur JSON du composant parent dans l'écran ; vide = racine), `slot` (emplacement nommé du parent), `position` (défaut : à la fin), `composant` (objet à une clé), `parentAttendu` |
| `retirerComposant` | `module`, `ecran`, `composant` (pointeur JSON, ex. `/content/1/card/content/0`), `attendu` |
| `deplacerComposant` | `module`, `ecran`, `composant`, `parent`, `slot`, `position` (rang dans la liste de destination, le composant une fois retiré), `attendu`, `parentAttendu` |
| `modifierComposant` | `module`, `ecran`, `composant`, `changements` (`null` retire un attribut ; les enfants se modifient un par un), `type` (nouveau type), `attendu` |
| `ajouterWorkflow` | `module`, `fonctionnalite`, `entite`, `attributEtat` (énumération), `initial`, `label`, `final`, `modifiables`, `fichier` (`workflow.json`) |
| `ajouterEtat` | `module`, `fonctionnalite`, `code`, `label`, `final`, `modifiable` — ajoute la valeur à l'énumération de l'attribut d'état |
| `ajouterTransition` | `module`, `fonctionnalite`, `transition` (forme du workflow), `position` — états connus exigés |
| `modifierTransition` | `module`, `fonctionnalite`, `transition` (identifiant), `changements` (`null` retire ; `bulk: true` permet l'action sur plusieurs enregistrements, `null` la retire) |
| `ajouterEtapeApprobation` | `module`, `fonctionnalite`, `circuit`, `etape` (`approver` exigé), `position`, `nouveauCircuit` (pour créer le circuit) |
| `ajouterRegle` | `module`, `fonctionnalite`, `regle`, `definition` (forme de `rules.json`) — crée `rules.json` au besoin ; nom unique dans le module |
| `modifierRegle` | `module`, `regle`, `changements` — la règle est cherchée dans toutes les fonctionnalités |
| `ajouterScenario` | `module`, `fonctionnalite`, `scenario` (au moins une étape), `position` — crée `scenarios.json` au besoin ; identifiant unique dans le module |
| `ajouterEtape` | `module`, `scenario`, `etape`, `position` |
| `modifierScenario` | `module`, `scenario`, `changements` (`label`, `description`, `covers`, `holdout` ; `null` retire) — jamais l'identifiant ni les étapes (`propriete-reservee`) |
| `supprimerScenario` | `module`, `scenario` — le dernier emporte `scenarios.json` ; les liens d'exigence se retirent par `delierExigence` |
| `modifierEtape` | `module`, `scenario`, `position` (0 pour la première), `attendue` (l'étape telle que lue), `etape` (l'étape entière) — un `name` changé est suivi par les étapes suivantes |
| `deplacerEtape` | même désignation, `nouvellePosition` — `etape-dependante` si une étape passait avant celle qui crée l'enregistrement qu'elle cite |
| `retirerEtape` | même désignation — `derniere-etape` pour la seule étape d'un scénario ; une étape suivante qui citait son enregistrement devient une anomalie |
| `ajouterEnregistrement` | `module`, `jeu` (fichier `data/<jeu>.json`), `entite` (pour créer le jeu), `sorte` (`sample` par défaut, ou `seed`), `valeurs` ; sans `module`, une ligne des données propres du jeu d'essai (`trial.json`, `data`), `entite` qualifiée (`rh-socle:Agent`) |
| `ajouterPersona`, `modifierPersona` | `persona`, `label`, `login`, `roles` (rôles applicatifs connus) ; `changements` pour la modification |
| `modifierEnregistrement` | l'enregistrement désigné par `module` et `jeu`, ou sans `module` par `entite` qualifiée (données de `trial.json`), `position` (0 pour le premier) et `attendu` (l'enregistrement tel que lu) ; `changements`, `null` retire une valeur |
| `supprimerEnregistrement` | même désignation ; un jeu vidé est retiré |
| `supprimerPersona` | `persona` ; le dernier emporte `trial.json` s'il ne porte rien d'autre |
| `definirHorloge` | `horloge` (`2027-01-04T08:00`) — horloge du jeu d'essai |
| `ajouterNotification` | `module`, `notification`, `definition` (forme de `notifications.json`) |
| `ajouterEntreeMenu` | `module`, `fonctionnalite`, `entree` (`id`, `label`, `icon`, `category`, `screen` existant), `position` |
| `modifierEntreeMenu` | `module`, `fonctionnalite`, `entree`, `changements` (`label`, `icon`, `category`, `screen`) |
| `supprimerEntreeMenu` | `module`, `fonctionnalite`, `entree` ; l'entrée quitte aussi les groupes du menu de l'application, un groupe vidé est retiré |
| `ajouterGroupeMenu` | `groupe`, `icone`, `depuis` (module) ou `entrees` (`module:entrée`), `position` — complète un groupe existant |
| `modifierGroupeMenu` | `groupe`, `changements` (`group`, `icon`, `items` si le groupe ne reprend pas un module) |
| `supprimerGroupeMenu` | `groupe` |
| `ajouterIcone` | `icone` (`projet-…`), `label`, `dessin` (`viewBox`, `attrs`, `shapes`), `couleursPropres` : icône du projet, écrite dans `icons.json` ([`icones.md`](icones.md)) ; réservée à l'analyste, comme les deux suivantes |
| `modifierIcone` | `icone`, `changements` (`label`, `dessin`, `couleursPropres`) ; son nom ne change jamais |
| `supprimerIcone` | `icone`, qui ne sert plus nulle part |
| `definirAuthentification` | `fournisseur`, `entite` (qualifiée), `login`, `email`, `parametres` — `auth` de `app.json` |
| `reglerCourriels` | `contenu` : `notice` (les courriels ne citent rien de la demande) ou `full` (défaut, `email` retiré d'`app.json`) |
| `ajouterEvenement` | `module`, `evenement` (PascalCase, au passé), `label`, `description`, `entite` (sans entité : événement d'un minuteur sans `pourChaque`), `charge` (`{ champ: { type, from?, required? } }`, `from` exige l'entité), `version` (1), `externe`, `livraison` — crée `events.json` au besoin |
| `ajouterAbonnement` | `module`, `fonctionnalite`, `abonnement` (identifiant kebab-case, unique dans le module), `label` (à l'infinitif : il compose les phrases du studio), `evenement` (`Nom` ou `module:Nom`), `quand`, `reaction` (une seule clé : `notify`, `create`, `callApi`, `transition`, `callService`, `run`, `toImplement`), `bloquant` (avec `run`), `position` — crée `subscriptions.json` au besoin ; le modèle de notification, l'API, le service et la transition (du workflow de l'entité de l'événement, `system: true`) doivent exister |
| `modifierEvenement`, `supprimerEvenement` | `module`, `evenement`, et `changements` (label, description, version, payload) : l'entité d'un événement ne change pas ; un événement émis, écouté, exporté ou cité par un message ne se supprime pas |
| `modifierAbonnement`, `supprimerAbonnement` | `module`, `fonctionnalite`, `abonnement`, et `changements` (label, event, when, reaction ; `when: null` retire la condition), contrôlés comme à l'ajout |
| `modifierNotification`, `supprimerNotification` | `module`, `notification`, et `changements` (label, description, channels, subject, body, screen) ; un message encore envoyé ne se supprime pas |
| `supprimerAutomatisme` | `module`, `fonctionnalite`, `element` : un traitement planifié ou un service externe, avec le contrat que lui seul cite et ses réponses simulées de `trial.json` ; un service encore appelé ne se supprime pas |
| `ajouterApi` | `module`, `fonctionnalite`, `api` (forme de `feature.json` : `id`, `label`, `operation`, `entity`, `fields`…), `position` — membres de `fields` vérifiés |
| `definirSimulation` | `module`, `service` (élément de type `service`), `operation` (operationId), `reponse` (`{ status, body? }`, `{ timeout: true }` ou une liste) — simulation par défaut du jeu d'essai (`trial.json`, `services`) |
| `migrerElements` | `module`, `type` — migre les éléments périmés d'un type vers sa version courante (voir « Opérations des types et migrations ») |
| `<type>.<opération>` | `module`, `element`, `fonctionnalite` (opération qui crée) et les paramètres de l'opération — opérations apportées par les types du catalogue (`job.planifier`, `job.modifierPlanification`, `service.declarerService`, `service.importerContrat`, `service.choisirOperations`) |
| `modifierEntite` | `module`, `entite`, `changements` : seules `label` (fusionné : `{ singular, plural }`), `description`, `display`, `referenceList` et `behaviors` (`audit`, `softDelete`, `optimisticLock`, `history` ; `null` rend le défaut) ; `null` retire. `key` se pose quand l'entité n'a pas encore de clé métier : l'attribut (texte court, entier ou date, saisi) devient obligatoire et unique (`cle-impossible` sinon) ; une clé posée ne se change ni ne se retire (`propriete-reservee`). Toute autre propriété est refusée (`propriete-reservee`) avec le geste qui convient : `behaviors.dataScope` par `cloisonnerEntite`, attributs, relations et contraintes par leurs opérations |
| `modifierRelation` | `module`, `entite`, `relation`, `changements` (fusion, `null` retire) |
| `ajouterContrainte` | `module`, `entite`, `contrainte` (forme de `constraints`, contrôlée par le schéma du domaine), `position` |
| `modifierContrainte` | `module`, `entite`, `position`, `attendue` (la contrainte lue à cette position), `changements` — la contrainte fusionnée est recontrôlée |
| `retirerContrainte` | `module`, `entite`, `position`, `attendue` — `constraints` vide disparaît |
| `modifierEnumeration` | `module`, `enumeration`, `changements` (`label`, `description`) — une liste en forme courte est réécrite en forme longue, chaque valeur prenant son code pour libellé |
| `modifierValeurEnumeration` | `module`, `enumeration`, `code`, `label` — le code ne change pas (chantier 8) |
| `supprimerEnumeration` | `module`, `enumeration` — refusée tant qu'un attribut (donc un cycle de vie) ou un paramètre s'en sert |
| `modifierCycle` | `module`, `fonctionnalite`, `changements` (`label`, `description`, `initial`, état connu) |
| `modifierEtat` | `module`, `fonctionnalite`, `code`, `changements` (`label` : libellé de la valeur de la liste d'état ; `final`, `modifiable` : présence dans `final` et `editableStates` ; sans `editableStates`, seul l'état de départ est modifiable, et ce défaut s'écrit dès qu'un autre état s'y ajoute ; `[]` : aucun) |
| `supprimerEtat` | `module`, `fonctionnalite`, `code` — retire l'état de la liste de valeurs, de `final` et de `editableStates` ; retire les transitions qui y arrivent ou ne partent que de lui, les autres cessent d'en partir ; ce qui cite encore l'état devient une anomalie introduite |
| `supprimerCycle` | `module`, `fonctionnalite` — retire le cycle, ses transitions et ses circuits ; l'attribut d'état et ses valeurs restent |
| `supprimerTransition` | `module`, `fonctionnalite`, `transition` — les boutons et scénarios qui la citent deviennent des anomalies introduites |
| `modifierCircuit` | `module`, `fonctionnalite`, `circuit`, `changements` (`label`, `mode`, `quorum`, `onReject`, `onNoApprover`, `delegation` : `true` ou `{ role }`, `allowSelfApproval`, `excludeApprovers` : relations vers les personnes à écarter) |
| `modifierEtapeApprobation` | `module`, `fonctionnalite`, `circuit`, `position`, `libelle` (libellé attendu de l'étape à cette position), `changements` (`label`, `approver`, `when`, `timeout`, `onTimeout`, `escalateTo`) |
| `retirerEtapeApprobation` | `module`, `fonctionnalite`, `circuit`, `position`, `libelle` — refusée pour la dernière étape |
| `deplacerEtapeApprobation` | `module`, `fonctionnalite`, `circuit`, `position`, `libelle`, `nouvellePosition` |
| `supprimerCircuit` | `module`, `fonctionnalite`, `circuit` — refusée tant qu'une transition le cite (`approval`) ; `approvals` vide disparaît |
| `modifierRole` | `module`, `role`, `changements` (`label`, `description`) — accès, droits, paramètres, portée et condition ont leurs opérations |
| `supprimerRole` | `module`, `role` — les références deviennent des anomalies introduites |
| `confierRemplacements`, `retirerRemplacements` | `module`, `role` — le rôle nomme, ou ne nomme plus, un remplaçant pour un approbateur absent du module (rubrique `replacements`, [`conception-remplacements.md`](conception-remplacements.md), D5) |
| `modifierRoleApplication` | `role`, `changements` (`label`, `description`), `inclure` et `retirer` (`module:rôle`) |
| `supprimerRoleApplication` | `role` — les personas qui le portent deviennent des erreurs `role-applicatif-inconnu` |
| `modifierFonctionnalite` | `module`, `fonctionnalite`, `changements` (`label`, `description`) |
| `supprimerEcran` | `module`, `ecran` — retire le fichier ; liens, entrées de menu et boutons qui le citent deviennent des anomalies introduites |
| `supprimerRegle` | `module`, `regle` — un `rules.json` vide est retiré |
| `modifierVersionCatalogue` | `dependance` (module du catalogue déclaré), `version` — écrite dans `modules.catalog` d'`app.json` et dans le `dependsOn` de chaque module local qui porte une version pour ce module (le journal garde `modules`) |
| `ajouterExigence` | `identifiant` (`E12`), `texte`, `note`, `position` — crée `requirements.json` au besoin |
| `modifierExigence` | `identifiant`, `changements` (`text`, `note`) |
| `supprimerExigence` | `identifiant` — ce qui la réalise et ses scénarios restent ; les hypothèses qui la précisaient ne la citent plus (le journal garde `hypotheses`) |
| `deplacerExigence` | `identifiant`, `position` — l'ordre du besoin ; le numéro ne change pas |
| `modifierEnonce` | `texte`, ou `null` pour le retirer — le texte du besoin (`statement`) |
| `lierExigence`, `delierExigence` | `identifiant` (exigence ou hypothèse), `element` (`module:sorte.nom`, `realizedBy`) ou `scenario` (`module:id`, `verifiedBy`) |
| `ajouterHypothese` | `identifiant` (`H4`), `texte`, `origine` (`analyst` par défaut, `assistant`) — toujours « à confirmer » |
| `modifierHypothese` | `identifiant`, `changements` (`text`, `requirements`) — le texte d'une hypothèse tranchée ne change plus (`hypothese-tranchee`) : une décision porte sur les mots qu'on a lus |
| `supprimerHypothese` | `identifiant` — à confirmer seulement ; une hypothèse tranchée reste, pour mémoire |
| `confirmerHypothese` | `identifiant` (`H1`) — passe l'hypothèse de `requirements.json` à `confirmed` ; refusée si elle l'est déjà |
| `rejeterHypothese` | `identifiant`, `motif` (facultatif) — passe l'hypothèse au statut `rejected` et garde le motif dans `rejectionReason` (l'hypothèse reste dans le besoin, pour mémoire) ; refusée pour une hypothèse confirmée ou déjà rejetée. `confirmerHypothese` accepte une hypothèse rejetée (l'analyste revient sur sa décision). Ces deux opérations sont réservées à l'analyste (page « Besoin » du studio) : l'assistant ne peut pas les proposer |
| `ajouter`, `remplacer`, `supprimer` | `fichier`, `chemin` (pointeur JSON ; `-` = fin d'une liste), `valeur` — pour les rares cas sans opération typée. L'assistant ne peut pas s'en servir sur un fichier de scénarios (il ne voit pas les scénarios tenus à l'écart). `ajouter` et `remplacer` n'écrivent pas `elementTypes` d'un `module.json` (chemin sous `/elementTypes`, ou fichier entier dont les types changent) : ils désignent du code exécuté par l'outillage, réservé aux modules du catalogue. Les trois n'écrivent pas `activations` d'`app.json` et n'ajoutent pas à `modules.catalog` un module porteur d'un bloc `activation` (voir « Capacités ») |

Les 29 opérations de `modifierEntite` à `ajouterHypothese` forment la liste fermée de l'édition directe ([`conception-edition-directe.md`](conception-edition-directe.md), section 8, depuis l'étape 4 du chantier 13) : une par saisie du studio, et offertes aussi à l'assistant. Une opération `modifier…` à liste fermée refuse toute autre propriété (`propriete-reservee`, avec le geste qui convient) et un `changements` vide (`parametres-invalides`).

**Désignation gardée** (décision 14) : un élément désigné par sa position porte aussi ce qu'on s'attend à y trouver, la contrainte (`attendue`), le libellé de l'étape (`libelle`) ou le composant (`attendu`, `parentAttendu` pour le conteneur). Si l'élément n'y est plus ou a changé depuis la lecture, l'opération est refusée (`position-perimee`) au lieu de viser à côté. Un composant se compare par son type et ses propriétés propres, ses enfants exceptés : un champ ajouté dans une carte ne périme pas la carte. Le composant attendu est facultatif pour l'assistant ; une surface du studio l'envoie toujours.

Une opération générique ne vise qu'un fichier `.json` du projet : chemin relatif, sans `..` ni dossier caché (`cheminDeProjetValide`, `src/espace.js`, vérifié aussi par `ecrireEspace`). L'espace ignore les dossiers cachés (`.defar/`, `.git`).

```js
import { appliquerOperations, proposer } from './src/edition.js';
const { espace: nouvel, journal } = appliquerOperations(espace, operations); // tout ou rien
const p = await proposer(espace, operations);
// p.changements : résumés ; p.valide, p.anomalies ; p.introduites, p.corrigees ; p.espace : à garder si l'analyste accepte
```

`appliquerOperations` travaille sur une copie. À la première opération impossible (entité absente, nom déjà pris…), elle lève une `ErreurEdition` avec un message pour l'analyste et l'indice de l'opération, et rien n'est gardé. `proposer` ajoute la validation avant et après, les anomalies introduites ou corrigées par les opérations, et les changements résumés.

L'`ErreurEdition` porte aussi un `code` quand l'opération en donne un (toutes celles des primitives, et `module-inconnu`, `fonctionnalite-inconnue`, `operation-inconnue`, `position-invalide` — une `position` hors de la liste, pour toute opération qui insère — pour tout le monde) ; il est repris par la proposition refusée de l'assistant. Codes des opérations du noyau ajoutées pour les primitives :

| Opération | Codes |
|---|---|
| `ajouterEvenement` | `nom-invalide`, `evenement-existant`, `entite-inconnue`, `charge-invalide` |
| `ajouterAbonnement` | `nom-invalide`, `abonnement-existant`, `evenement-inconnu`, `reaction-invalide` (forme, modèle de notification absent, transition sur un événement sans entité), `service-inconnu`, `transition-inconnue` (absente ou non réservée au système), `api-inconnue`, `position-invalide` |
| `modifierEvenement`, `supprimerEvenement` | `evenement-inconnu`, `charge-invalide`, `evenement-utilise` |
| `modifierAbonnement`, `supprimerAbonnement` | `abonnement-inconnu`, et les refus d'`ajouterAbonnement` |
| `modifierNotification`, `supprimerNotification` | `notification-inconnue`, `notification-utilisee` |
| `supprimerAutomatisme` | `element-inconnu`, `service-utilise` |
| `ajouterApi` | `api-invalide` (l'API n'est pas un objet), `nom-invalide`, `api-existante`, `entite-inconnue`, `membre-inconnu`, `position-invalide` |
| `definirSimulation` | `service-inconnu`, `simulation-invalide` (réponse mal formée, `operation` qui n'est pas un operationId ou qui vaut `__proto__`, `constructor`, `prototype`) |
| `activerCapacite` | `capacite-inconnue` (ni du noyau ni présente au catalogue avec un bloc `activation` : nom inconnu, module de contenu, catalogue non fourni), `capacite-du-coeur`, `capacite-deja-active`, `capacite-requise-non-active`, `parametres-invalides` (`module` ou `version` pour une capacité du noyau), `version-obligatoire`, `version-non-satisfaite`, `module-homonyme`, `module-inconnu` |
| `desactiverCapacite` | `capacite-inconnue`, `capacite-du-coeur`, `capacite-deja-inactive` |
| `ajouterParametre` | `parametres-invalides` (nom qui n'est pas en camelCase, définition qui n'est pas un objet), `parametre-existant`, `module-inconnu` |
| `modifierParametre`, `accorderParametre`, `exporter` (genre `parametre`), `renommer` (genre `parametre`) | `parametre-inconnu` (paramètre ou `settings.json` absent) ; `renommer` aussi `parametres-invalides` (nouveau nom mal formé) |
| `supprimerParametre` | `parametre-inconnu`, `parametre-encore-lu` (le message nomme chaque lieu de lecture) |
| `cloisonnerEntite` | `parametres-invalides` (chemin mal formé), `entite-inconnue`, `cloisonnement-chemin-invalide` (premier segment qui n'est pas une relation de l'entité, ou relation vers plusieurs), `capacite-non-activee` |
| `definirPortee`, `conditionnerRole` | `parametres-invalides` (portée hors des quatre formes, code de niveau qui n'est pas en majuscules, clé de structure vide, `includeDescendants` non booléen), `capacite-non-activee` |
| `modifierEntite` | `entite-inconnue`, `propriete-reservee`, `parametres-invalides`, `cle-impossible` |
| `modifierRelation` | `relation-inconnue` |
| `ajouterContrainte`, `modifierContrainte`, `retirerContrainte` | `contrainte-invalide`, `position-perimee`, `parametres-invalides` (position qui n'est pas un entier positif) |
| `modifierEnumeration`, `modifierValeurEnumeration`, `supprimerEnumeration` | `enumeration-inconnue`, `valeur-inconnue`, `enumeration-utilisee` (le message nomme chaque attribut et paramètre), `propriete-reservee` |
| `supprimerEtat`, `supprimerCycle` | `cycle-inconnu`, `etat-inconnu`, `etat-de-depart` (choisir d'abord un autre départ) |
| `modifierCycle`, `modifierEtat`, `supprimerTransition` | `cycle-inconnu`, `etat-inconnu`, `transition-inconnue`, `propriete-reservee`, `parametres-invalides` |
| `modifierCircuit`, `supprimerCircuit` | `circuit-inconnu`, `circuit-utilise`, `propriete-reservee` |
| `modifierEtapeApprobation`, `retirerEtapeApprobation`, `deplacerEtapeApprobation` | `circuit-inconnu`, `position-perimee`, `derniere-etape` (« retirez le circuit de la transition qui le cite (…), puis supprimez le circuit »), `position-invalide` |
| `modifierRole`, `supprimerRole` | `role-inconnu`, `propriete-reservee` |
| `confierRemplacements`, `retirerRemplacements` | `role-inconnu`, `role-restreint` (rôle réservé à une structure, ou de portée autre que `all`), `deja-autorise`, `autorisation-inconnue` |
| `modifierRoleApplication`, `supprimerRoleApplication` | `role-applicatif-inconnu`, `role-inconnu` (rôle de module à inclure), `role-non-inclus` |
| `modifierFonctionnalite`, `supprimerEcran`, `supprimerRegle` | `fonctionnalite-inconnue`, `ecran-inconnu`, `regle-inconnue`, `propriete-reservee` |
| `modifierVersionCatalogue` | `module-inconnu` (absent de `modules.catalog`), `version-obligatoire`, `version-non-satisfaite`, `parametres-invalides` (version inchangée) |
| `ajouterExigence`, `modifierExigence`, `supprimerExigence`, `deplacerExigence`, `modifierEnonce`, `lierExigence`, `delierExigence`, `ajouterHypothese`, `modifierHypothese`, `supprimerHypothese` | `position-invalide`, `hypothese-tranchee`, `identifiant-pris`, `exigence-inconnue`, `reference-inconnue`, `deja-lie`, `lien-inconnu`, `parametres-invalides` |
| `ajouterComposant`, `retirerComposant`, `deplacerComposant`, `modifierComposant` | `ecran-inconnu`, `position-perimee` (composant ou conteneur attendu) |
| `modifierEnregistrement`, `supprimerEnregistrement`, `supprimerPersona` | `jeu-inconnu`, `position-perimee`, `parametres-invalides` (plus aucune valeur), `persona-inconnu`, `dernier-persona` (le jeu d'essai porte encore des données) |
| `modifierEntreeMenu`, `supprimerEntreeMenu`, `modifierGroupeMenu`, `supprimerGroupeMenu` | `entree-menu-inconnue`, `ecran-inconnu`, `groupe-inconnu`, `groupe-existant`, `parametres-invalides` |
| `ajouterIcone`, `modifierIcone`, `supprimerIcone` | `icone-existante`, `icone-inconnue`, `icone-invalide` (forme refusée par le schéma, trop lourde), `icone-utilisee` (elle sert encore) ; `icones-reservees` pour une opération générique sur `icons.json` |
| `ajouter`, `remplacer`, `supprimer` | `activation-reservee` (garde des capacités, sur `app.json`) |

## Capacités

Opérations des capacités activables ([`conception-capacites.md`](conception-capacites.md), section 9 ; capacités du noyau et du catalogue : [`metamodele.md`](metamodele.md), « Capacités activables ») :

```js
appliquerOperations(espace, [
  { op: 'activerCapacite', capacite: 'planification', module: 'reservations', version: '^1.1' },
  { op: 'ajouterEvenement', module: 'reservations', evenement: 'PurgeDemandee', label: 'Purge demandée' },
  { op: 'job.planifier', module: 'reservations', fonctionnalite: 'reserver-salle', element: 'purge', label: 'Purger',
    periodicite: { daily: '03:00' }, evenement: 'PurgeDemandee' },
]);
```

- **Disponible.** Une capacité du noyau (`notifications`, `aggregates`, `files`, `externalApi`, `settings`), ou un module du dossier du catalogue qui porte un bloc `activation` : les descripteurs sont relus sur le disque (`lireCatalogueDisponible`, `src/projet.js`), sans code. Une notion du cœur (`events`, `roles`, `screens`…, `NOTIONS_DU_COEUR` de `src/capacites.js`) est refusée en le disant (`capacite-du-coeur`), un module de contenu (`rh-socle`) aussi (`capacite-inconnue`, qui renvoie à `ajouterDependance`).
- **`activerCapacite`** échoue si la capacité est déjà active (pour une capacité du catalogue déjà déclarée, le message nomme `ajouterDependance` quand le module visé ne s'en sert pas encore) ou si l'une de ses exigences (`requires`) ne l'est pas : le message nomme la capacité à activer d'abord, dans la même proposition ; il n'y a pas de cascade. La version proposée dans les messages est `^majeure.mineure` de la version disponible ; une contrainte qui ne l'admet pas est refusée.
- **`desactiverCapacite`** ne cherche pas les usages : une opération est synchrone, charger un projet ne l'est pas. Les usages qui restent sortent dans les `introduites` de `proposer` : `capacite-non-activee` pour une capacité du noyau, les erreurs de type ou de dépendance pour une capacité du catalogue, `dependance-de-capacite` si une capacité active la requiert. Désactiver est un interdit de conception : l'application fabriquée garde ses routes (décision 9), sauf `settings`, dont les routes et la page n'existent que si le modèle déclare un paramètre, ce que la désactivation interdit.
- **Garde des opérations génériques.** `ajouter`, `remplacer` et `supprimer` refusent (`activation-reservee`) d'écrire `activations` d'`app.json` (chemin sous `/activations`, ou fichier entier dont les activations changent, ou supprimé) et d'ajouter à `modules.catalog` un module du catalogue qui porte un bloc `activation`, y compris en écrivant `app.json` entier. Écrire `app.json` entier reste permis quand ces deux parties ne changent pas ; changer la contrainte de version d'une capacité déclarée aussi. L'activation est toujours une ligne typée, que l'analyste accepte (décision 6). `ajouterDependance` reste une déclaration permise d'un module du catalogue, capacité comprise ; quand elle déclare une capacité que le manifeste ne déclare pas encore, elle l'active et passe par les mêmes refus qu'`activerCapacite` (`capacite-requise-non-active`, `version-obligatoire`, `version-non-satisfaite`, `module-homonyme`). Sans catalogue, on ne sait pas si un module est une capacité : tout ajout à `modules.catalog` par une opération générique est alors refusé (`activation-reservee`, qui nomme `activerCapacite` et `ajouterDependance`).
- **Opérations des types.** Une opération de type dont le module fournisseur n'est pas déclaré échoue (`module-du-type-non-declare`) en nommant l'opération qui le déclare (`remedeDeclaration`, `src/operations-types.js`) : `activerCapacite` (avec le module visé et la version proposée) pour une capacité que le manifeste ne déclare pas, `ajouterDependance` pour un module déclaré mais absent des dépendances du module visé, ou pour un module de contenu. Même remède pour `migrerElements`.
- **Comparaison.** Tirée de la différence d'état du manifeste, quelle que soit l'opération (`ajouterDependance` compris) : « Modification du manifeste du projet : capacité « Traitements planifiés » activée. », « … : capacité « Notifications » désactivée. ». Les détails donnent la description de la capacité, ses capacités d'exécution, ses phrases d'exploitation et ce que dira le bon (section « Capacités du projet » ; pour une capacité du noyau désactivée, les routes gardées et la ligne « Hors du champ »). Une activation écrite sans changer l'état est dite telle quelle (« activation de la capacité « Agrégats » écrite (true), sans changement : activée »). « modules modifiés » ne se dit que s'il reste autre chose que la déclaration des capacités (`capacitesDuManifeste`, `src/comparaison.js`). `decrireLieu('app.json', '/activations/files')` rend « Manifeste du projet, capacité « Fichiers » ».

## Paramètres applicatifs

Opérations des paramètres applicatifs ([`conception-parametres.md`](conception-parametres.md), section 10 ; forme source : [`metamodele.md`](metamodele.md), « Paramètres applicatifs ») :

```js
appliquerOperations(espace, [
  { op: 'ajouterParametre', module: 'conges', parametre: 'seuilValidationDrh',
    definition: { label: 'Jours ouvrés au-delà desquels la DRH valide', type: 'integer', default: 10, min: 1, max: 60, unit: 'jours ouvrés' } },
  { op: 'accorderParametre', module: 'conges', role: 'drh', parametre: 'seuilValidationDrh' },
]);
// Puis une expression le lit : dans conges, le when de l'étape « DRH » du circuit de validation,
// { "rule": ["plusDeJoursQue", { "seuil": { "setting": "seuilValidationDrh" } }] }.
```

- **Lecture** : il n'y a pas d'opération propre ; une expression lit le paramètre par `{ "setting": "nom" }` (ou `module:nom` depuis un autre module, avec `exporter` genre `parametre` et `ajouterDependance … utilise: ["settings.nom"]`).
- **`supprimerParametre`** cherche les lectures dans toutes les expressions de l'espace, éléments typés compris (`lecturesDuParametre`, `src/references.js`) et refuse (`parametre-encore-lu`) en nommant leurs lieux. Sans lecture, il retire la définition (et `settings.json` s'il devient vide), les droits `write` du module et l'export ; le journal garde `droitsRetires` et `exportRetire`. Une valeur posée par un scénario ou un élément du besoin qui le cite restent : ils sortent en anomalies introduites.
- **Renommage** (`renommer`, genre `parametre`) : définition, droits `write` (`/roles/*/settings/*`), export (`/exports/settings/*`), `uses` des autres modules (`settings.<nom>`), lectures `{ setting }` de toutes les expressions, valeurs d'un scénario (`/scenarios/*/settings/*`, clé `nom` ou `module:nom`), étapes `setting`, `covers` et `realizedBy` du besoin. La proposition acceptée entre dans la trace des renommages (genre `parametre`, `src/fabrication/renommages.js`) : la migration de `spring-react` garde la valeur en service sous le nouveau nom (`Correspondance`, [`cibles/spring-react.md`](cibles/spring-react.md)) ; sans trace, la valeur revient au défaut.
- **Comparaison** : « Ajout du paramètre applicatif « Jours ouvrés au-delà desquels la DRH valide » (nombre entier, défaut 10 jours ouvrés, de 1 à 60 jours ouvrés). », « Modification du paramètre applicatif « … » : défaut passé de 10 jours ouvrés à 12 jours ouvrés ; maximum passé de 60 à 30 jours ouvrés. » (avec, si la définition se resserre — minimum relevé, maximum abaissé, type ou liste changés —, le détail « Une valeur changée en service qui sort de la nouvelle définition revient au défaut à la mise à jour, journalisée « Système ». »), « Le rôle « DRH » peut désormais modifier le paramètre « … ». », « … ne peut plus modifier le paramètre « … ». », « Suppression du paramètre applicatif « … » (sa valeur en service est oubliée). ». Bloc `parametres`. `decrireLieu` rend « Paramètre applicatif « … » » et « Rôle « DRH », droit de modifier le paramètre « … » ».
- **Vérification** (`tests/edition-parametres.test.js`) : renommer le seuil de `conges` met à jour ses onze références (workflow, droit, deux scénarios, besoin) sans anomalie ; dans `suivi-achats`, un paramètre d'`achats` lu par `budget` sous `achats:nom` suit, avec son `uses` et son export, sans toucher un homonyme de `budget` ; la suppression d'un paramètre lu est refusée, celle d'un paramètre non lu revient à l'état de départ ; la proposition acceptée entre dans la trace des renommages.

## Cloisonnement par structure

Opérations du cloisonnement par structure ([`conception-cloisonnement.md`](conception-cloisonnement.md), sections 9 et 10 ; forme source : [`metamodele.md`](metamodele.md), « Cloisonnement par structure ») :

```js
appliquerOperations(espace, [
  { op: 'activerCapacite', capacite: 'organization' },
  { op: 'cloisonnerEntite', module: 'acces', entite: 'DemandeMateriel', chemin: 'demandeur.structure' },
  { op: 'definirPortee', module: 'acces', role: 'gestionnaire-materiel', portee: { level: 'SITE' } },
  { op: 'definirPortee', module: 'acces', role: 'responsable-materiel', portee: 'descendants' },
  { op: 'conditionnerRole', module: 'acces', role: 'chef-securite-nord', structure: 'SITE-NORD', includeDescendants: true },
]);
```

- **Activation.** `cloisonnerEntite`, `definirPortee` (avec une portée) et `conditionnerRole` (avec une structure) refusent sans la capacité `organization` (`capacite-non-activee`), en nommant `activerCapacite` à placer d'abord dans la même proposition. Le retrait (`decloisonnerEntite`, `portee: null`, `structure: null`) passe sans elle, pour qu'on puisse défaire les usages d'une capacité désactivée. Le bloc `organization` lui-même vient d'une version de `rh-socle` qui le déclare (`ajouterDependance`), jamais d'une opération du noyau.
- **Ce que l'opération ne vérifie pas.** `cloisonnerEntite` ne contrôle que le premier segment (relation vers-un de l'entité) ; la suite du chemin, son arrivée sur l'entité des structures et les rôles sans portée sortent en anomalies introduites (`cloisonnement-chemin-invalide`, `portee-non-declaree`, `organisation-ecrite-par-role-restreint`…, [`validateur.md`](validateur.md), « Organisation »). `conditionnerRole` n'interroge pas le jeu d'essai : une clé inconnue sort en `structure-inconnue`.
- **Ordre des clés.** `for` et `scope` sont écrits juste après `label` et `description` du rôle, avant ses droits.
- **Renommage.** `behaviors.dataScope` est de genre `chemin` : renommer une relation de l'entité, ou une relation d'une entité traversée (`Agent.structure`, `rh-socle` compris quand il est local), réécrit le segment concerné (`demandeur.structure` → `beneficiaire.structure`). Les membres que nomme le bloc `organization` (entité des structures, parent, niveau, personne et rattachement) sont des références de `REFERENCES_NOYAU`. La proposition acceptée entre dans la trace des renommages ; la migration de `spring-react` y reconnaît le chemin renommé (`cheminRenomme`) et ne signale pas de changement de cloisonnement.
- **La clé de structure de `for` est une donnée.** Elle nomme une ligne du jeu d'essai, puis de la base en service, pas un élément du modèle : aucun renommage ne la suit. Changer la clé d'une structure dans le jeu d'essai fait sortir `structure-inconnue` sur chaque rôle qui la cite (à corriger par `conditionnerRole`) ; en service, le démarrage avertit d'une clé absente de la base. Les codes de niveau (`{ "level": "SITE" }`) sont des codes de l'énumération du catalogue `rh-socle:NiveauStructure` : l'outillage ne renomme pas les codes d'énumération (chantier 8).
- **Comparaison** (`src/phrases-cloisonnement.js`) : « Les enregistrements de « Demande de matériel » sont désormais cloisonnés par structure, suivant « Demandeur › Structure ». » (détail : chaque rôle qui y touche doit déclarer sa portée), « … ne sont plus cloisonnés par structure : chaque rôle les voit selon ses seuls droits et filtres. », « … sont désormais cloisonnés suivant « … » (au lieu de « … »). », « Le rôle « Gestionnaire des moyens du site » voit désormais les enregistrements cloisonnés de tout son niveau « Site ». » (détail : ce que veut dire le niveau), « … de sa structure de rattachement et des structures qui en dépendent. », « Le rôle « Chef sécurité du site Nord » est désormais réservé aux personnes rattachées à la structure « SITE-NORD » ou à une structure qui en dépend : pour les autres, il n'existe pas. » (détail : la clé est une donnée), « … n'est plus réservé à une structure : il vaut pour toute personne qui le porte. », « … n'a plus de portée : il ne voit plus aucun enregistrement cloisonné. ». Un rôle ou une entité ajoutés disent leur portée, leur condition ou leur cloisonnement dans leur résumé. Le bloc `organization` d'un module : « organisation déclarée : structures « Structure » reliées par « parent », niveau « niveau », personnes « Agent » rattachées par « structure » », « organisation retirée … », « … modifiée … (au lieu de …) ». L'activation de la capacité est dite par le manifeste (« Capacités »).
- **Vérification** (`tests/edition-cloisonnement.test.js`, 26 tests) : renommer `demandeur` de `DemandeMateriel` ou `structure` d'`Equipement` dans `epreuve-cloisonnement` réécrit `dataScope` sans anomalie ; renommer un rôle porteur de `scope` ou de `for`, ou un membre nommé par le bloc `organization`, laisse le projet valide ; changer une clé du jeu d'essai fait sortir `structure-inconnue` sur les trois rôles réservés ; chaque opération, ses refus et sa garde d'activation ; activation et opérations acceptées ensemble ; phrases de la comparaison ; liens d'activation de l'assistant ; matrice des droits du studio.

## Opérations des types et migrations

Une opération inconnue du noyau est cherchée dans la table des opérations des types (`tableDesTypes(espace.catalogue)`, `src/operations-types.js`), chargée au préalable par `chargerTableDesTypes(catalogue)` (l'assistant et le studio l'attendent avant de proposer et d'accepter ; elle est rechargée si le catalogue a changé) ; sinon `operation-inconnue`. Son nom court (`job.planifier`) est résolu dans l'état cumulé de la proposition par la dépendance déclarée du module visé ; `module:type.op` est accepté pour lever une ambiguïté (`operation-ambigue` si le module déclare deux fournisseurs du type). Le contrat d'une opération de type (paramètres, `appliquer` pure, fichiers cités, contexte) et ses codes sont dans [`types-elements.md`](types-elements.md), « Opérations et migrations ». Le noyau charge l'élément (nommé par son fichier, cherché dans toutes les fonctionnalités du module), appelle l'opération sur des copies gelées, contrôle le résultat par le schéma du type et écrit l'élément et les fichiers annexes qu'il cite (contrat réduit d'un service). Le journal garde `{ op, typeElement, element, fichiers, compteRendu? }`.

```js
await chargerTableDesTypes('examples/catalogue');
appliquerOperations(espace, [
  { op: 'ajouterDependance', module: 'conges', dependance: 'planification', version: '^1.0', utilise: ['elementTypes.job'] },
  { op: 'ajouterEvenement', module: 'conges', evenement: 'DemandePerimee', label: 'Demande périmée', entite: 'DemandeConge' },
  { op: 'job.planifier', module: 'conges', fonctionnalite: 'saisir-demandes', element: 'classement', label: 'Classer les brouillons périmés',
    periodicite: { daily: '02:00' }, evenement: 'DemandePerimee', pourChaque: { entite: 'DemandeConge', filtre: 'brouillonsPerimes' } },
]);
```

Un module fournisseur non déclaré n'empêche pas l'opération d'être offerte, mais fait échouer son application (`module-du-type-non-declare`, avec l'opération qui le déclare : `activerCapacite` pour une capacité, voir « Capacités ») ; la déclaration et l'usage peuvent tenir dans la même proposition, dans cet ordre.

`migrerElements { module, type }` fait passer tous les éléments périmés de ce type du module à la version courante du type, par les migrations du module fournisseur (`type-inconnu`, `module-du-type-non-declare`, `migration-manquante`, `migration-en-echec`, `aucun-element-a-migrer`). C'est une opération tracée, comme un renommage : le journal garde `{ typeElement, migrations: [{ fichier, de, vers }] }`, et la comparaison la rejoue sur l'état d'origine pour en faire **un seul changement** (« Migration de 1 élément de type « Traitement planifié » du module « conges » vers la version 2 du type (depuis la version 1). »). Démonstration éprouvée par les tests (`tests/primitives-outillage.test.js`) : un catalogue de test `planification` 2.0.0 dont le type `job` passe en version 2 (`daily: "02:00"` devient `daily: { at: "02:00" }`) ; `conges` passe sa dépendance à `^2.0` (`remplacer`, faute d'opération typée pour changer une version) puis `migrerElements { module: "conges", type: "job" }`, par une proposition acceptée et consignée dans le registre ; les minuteurs résolus ne changent que par `origin.version` et l'empreinte.

## Renommage

`renommer` met à jour, en une étape, la définition et toutes les références, y compris dans les autres modules du projet, le manifeste et les éléments typés. Le journal garde la liste des modifications (fichier, pointeur, avant, après). Ce sera la trace rejouée à l'intégration d'un autre brouillon et suivie par les commentaires et les tickets.

**Codes et états** (`renommer`, genre `code`, avec `enumeration` ; `src/codes.js`, [`conception-mise-a-jour.md`](conception-mise-a-jour.md), M5). Un code est une valeur : « VALIDEE » peut exister dans plusieurs listes. Il est donc suivi par le type de ce qui le porte, pas par son texte : membre d'une valeur (jeux de données, scénarios, reprises), champ auquel une expression le compare, attribut d'état d'un cycle de vie, paramètre, options d'un document, niveau d'une portée.

**Fonctionnalités** (`renommer`, genre `fonctionnalite` ; M5). Le nom d'une fonctionnalité est aussi celui de son dossier : tous ses fichiers sont déplacés. La liste de `module.json`, `name` de `feature.json`, les droits des rôles, `covers` des scénarios et `realizedBy` du besoin suivent. Le libellé ne change pas.

**Transitions, circuits et étapes** (`renommer`, genres `transition`, `circuit` et `etape`, avec `entite`, et `circuit` pour une étape ; `src/cycles.js`, M5). Ces noms ne sont uniques que dans leur entité : « valider » existe dans presque tous les cycles de vie. Chaque citation est donc rapportée à l'entité dont elle parle : boutons des écrans, opérations d'API, réactions, champs d'un document, étapes, `can`, `cannot` et historique des scénarios. Une citation dont l'entité ne se déduit pas fait refuser l'opération (`reference-incertaine`), rien n'est réécrit. Une transition ne prend pas le nom d'une action ordinaire (`create`, `update`, `delete`). Les parties à implémenter ne sont pas réécrites ; le résumé nomme celles qui citent l'ancien nom.

- Un code comparé à quelque chose dont la liste ne se déduit pas fait refuser le renommage, avec les lieux (`code-incertain`). Rien n'est réécrit au jugé.
- Une partie à implémenter qui écrit le code n'est pas réécrite : la revue la nomme (« À reprendre à la main »).
- Un code qui part vers un service en suit le contrat, que l'outil ne change pas : le validateur signale l'écart (`parametre-incompatible`).
- Vérification (`tests/renommage-codes.test.js`) : chaque code des exemples (sauf `guichet-epreuve`) renommé seul laisse le projet sans anomalie ; tous renommés ensemble, tous les scénarios passent encore.

**Trace versionnée.** Renommer une entité, un membre, un paramètre applicatif, un document ou un code ajoute une ligne à `renames.json`, à la racine du projet ([`conception-mise-a-jour.md`](conception-mise-a-jour.md), M2). C'est l'opération qui l'écrit : la ligne suit le modèle dans le brouillon, à sa publication et dans Git, et disparaît avec un brouillon abandonné ou une saisie annulée. Les opérations génériques y sont refusées (`renommages-reserves`). La comparaison ne redit pas une ligne ajoutée par un renommage, mais signale une trace réécrite ou retirée. L'archive des versions livrées (`releases/`, [`fabrication.md`](fabrication.md), « Versions livrées ») n'est pas chargée dans l'espace. Lecture : `renommagesDuProjet` (`src/fabrication/renommages.js`), qui lit d'abord les propositions acceptées avant ce fichier, et finit par le `renames.json` de chaque module du catalogue utilisé, écrit par l'auteur du module. Tests : `tests/renommages-fabrication.test.js`.

Les références sont décrites de façon déclarative dans `REFERENCES_NOYAU` (`src/references.js`), par sorte de fichier :

```js
ref('/entities/{e}/constraints/*/expr', 'expression', { entite: '{e}' })
ref('/content/**/bind', 'chemin', { entite: '@/entity' })
ref('/entities/*/relations/*/inverse', 'membre', { entite: '^target' })
```

- **Motif** : pointeur JSON avec jokers. `*` désigne un segment quelconque, `**` zéro ou plusieurs segments, et `{x}` un segment quelconque mémorisé sous le nom `x`.
- **Genre** : ce que contient la valeur, ou la clé pour les genres `cle-…`.

| Genre | Contenu |
|---|---|
| `entite`, `cle-entite` | Entité (`Salle`, ou `module:Entite`) |
| `membre`, `cle-membre` | Attribut ou relation de l'entité de référence |
| `chemin` | Attribut ou chemin à travers des relations (`salle.nom`), depuis l'entité de référence |
| `expression` | JSON Logic : variables (chemins depuis l'entité de référence), appels de règles, paramètres lus (`{ "setting": … }`) et rôles écrits en clair dans `hasRole` |
| `expression-regles` | JSON Logic dont on ne suit que les appels de règles, les paramètres lus et les rôles de `hasRole` |
| `role`, `cle-role`, `role-qualifie` | Rôle du module, ou `module:rôle` |
| `regle`, `cle-regle` | Règle du module, ou `module:règle` |
| `parametre`, `cle-parametre` | Paramètre applicatif du module, ou `module:nom` (export, étape `setting`, définition, droit `write`, valeur d'un scénario) |
| `element`, `cle-element` | Chemin d'élément (`entities.Salle.attributes`, `entities.Salle.attributes.nom`, `rules.capaciteMax`, `roles.responsable.DemandeAchat`) |
| `cle-element-qualifie` | Clé `module:chemin d'élément` (`reservations:rules.pasDeChevauchement`, dans `provenance.json`) |
| `element-qualifie` | Valeur `module:chemin d'élément` (`conges:rules.soldeSuffisant`, dans `realizedBy` de `requirements.json`) |
| `tri` | Chemins précédés ou non de `-` |
| `modele` | Texte à `{{chemins}}` (objet et corps d'une notification) |
| `appel-regle`, `parametres-regle` | Appel `{ rule, …paramètres }` : les paramètres déclarés `field` par la règle nomment un membre |
| `valeurs` | Valeurs d'une instance (ligne d'un jeu de données, `given`) : clés des membres, et lignes des compositions rattachées à leur entité cible |
| `scenario` | Étapes d'un scénario : `with`, `expect.values` (chemins permis) et `expect.hidden`, rattachés à l'entité de l'instance que l'étape désigne (`create`, `list`, nom donné par le jeu d'essai, `given` ou une étape précédente, ou `{ entity, key }`) |
| `transition` | Identifiant d'une transition (bouton `transition` d'un écran ; source `transition` d'un champ de document, rattachée à l'entité du document), rattachée au cycle de vie du module qui la porte : celui de la fonctionnalité de l'écran, sinon celui de l'entité de l'écran, sinon le seul candidat. **Lu par l'index « où est utilisé » seulement** |
| `ecran` | Identifiant d'un écran du module (`screen` d'un bouton, d'un lien ou d'une ligne de tableau). **Index seulement** |
| `fonctionnalite` | Nom d'une fonctionnalité du module (`features` d'un rôle dans `roles.json`) |
| `etape` | `<circuit>.<nom>` d'une étape nommée, rattachée à l'entité de référence (source `step` d'un champ de document). **Index seulement** : une étape se renomme par `src/cycles.js` |
| `document`, `cle-document` | Document du module, ou `module:nom` (clé de `documents.json`, rubrique `documents` d'un rôle, action `produce` d'un workflow, constat `document` d'un scénario, clé de `signoffs.json`) ; renommé par `renommer` (sorte `document`, étape 7 du chantier des documents) |
| `reprise`, `cle-reprise` | Reprise de données du module, ou `module:nom` (clé de `imports.json`, rubrique `imports` d'un rôle, étape `import` d'un scénario) ; suivie par le renommage des références, et par l'opération `renommer` de sorte `reprise` (étape 5 du chantier de la reprise, « Reprises de données » ci-dessous) ([`conception-reprise.md`](conception-reprise.md), section 13). Dans `imports.json`, `entity` est de genre `entite`, `match`, `columns/*/member`, les clés de `constants` et de `states`, `openCircuits.author` et `exempt.notInPast` de genre `membre` de l'entité visée, `exempt.rules` de genre `regle` ; les en-têtes de colonnes et les codes de `values` sont des données de l'ancien outil, jamais renommées |
| `membre-qualifie` | `Entité.membre` du module du fichier (`specimens` d'un document) : suit le renommage de l'entité et du membre |

- **Entité de référence** (option `entite`) : `{x}` (segment mémorisé), `@/pointeur/{x}` (valeur ailleurs dans le document), `^cle` (clé sœur du nœud trouvé) ou `~composant` (écrans : entité du composant qui porte l'attribut, c'est-à-dire son `entity`, la cible de sa `relation`, sinon l'entité de l'écran).
- **Module visé** (option `module`) : pour un chemin d'élément, `^cle` ou `@/pointeur/{x}` (`uses` d'une dépendance : `@/dependsOn/{d}/module`).

Les chemins sont suivis relation par relation, et à travers les attributs de type `reference`. Renommer `capacite` dans `Salle` met aussi à jour `{ "var": "salle.capacite" }` dans une règle sur `Reservation` ; renommer `plafond` dans `CategorieAchat` met à jour `categorie.plafond` dans une règle sur `DemandeAchat`, où `categorie` est un attribut `reference`.

**Blocs de l'exécution.** Les références des jeux de données (entité, membres des lignes, lignes des compositions), des modèles de notification (entité, `{{chemins}}`), des scénarios (entités de `given` et des étapes, membres de `given`, `with`, `expect.values` et `expect.hidden`, règle `filter`, `covers`) des registres `provenance.json` (`<module>/implementations/<cible>/provenance.json`) et du besoin (`requirements.json` : `realizedBy` des exigences et des hypothèses) sont dans `REFERENCES_NOYAU`. Les scénarios cités par `verifiedBy` ne se renomment pas (aucune opération ne renomme un scénario). Dans `trial.json`, les entités et les membres des lignes de `data` sont des références ; les rôles applicatifs et les logins des personas ne sont touchés par aucun renommage.

**Opérateurs qui nomment un élément.** `parcourirExpression` (`src/operateurs.js`) signale `{ "setting": "nom" }` (type `parametre`) et le rôle écrit en clair de `{ "hasRole": "rôle" }` (type `role`) : renommer un paramètre ou un rôle les réécrit dans toutes les expressions, celles des types d'éléments comprises. Le second comble un trou relevé par [`conception-parametres.md`](conception-parametres.md) (section 2, « Trou voisin ») : avant le 8 décembre 2026, renommer un rôle laissait `{ "hasRole": "ancien" }`, que le validateur signalait ensuite (`reference-inconnue`).

**Types d'éléments.** Un module qui fournit un type déclare ses références dans `elementTypes.<type>.references`, dans le même format : `business-lifecycle` le fait pour `workflow` (rôles des transitions, variables des conditions, règles d'approbateur…). Le noyau renomme ainsi dans un workflow sans en connaître la structure.

Les trois derniers genres (chantier 14, [`conception-studio-echelle.md`](conception-studio-echelle.md), décision 9) ne servent qu'à l'index « où est utilisé » : le renommage les traverse sans rien écrire, puisque transitions, écrans et fonctionnalités ne se renomment pas encore. Un test renomme les mêmes éléments avec et sans ces trois descripteurs sur les six projets d'exemple et obtient les mêmes fichiers.

**Vérification.** Les tests renomment douze éléments de `gestion-salles` (entités, attributs, relations, rôles, règles) et vérifient à chaque fois que le projet reste valide, sans aucune anomalie. Sur `suivi-achats`, un test par sorte de référence de l'exécution (dépendances, attributs `reference`, `covers`, compositions des jeux de données et des scénarios, tableaux d'écran sur une relation ou une entité propre, `provenance.json`). Renommer tour à tour chacun des 115 éléments renommables de `suivi-achats` (entités, membres, rôles, règles) laisse le projet sans anomalie.

Corrigé le 5 décembre 2026 : les `uses` d'une dépendance (`dependsOn`) cherchaient le module visé au mauvais endroit et n'étaient jamais renommés ; les `covers` de la forme `entities.<Entité>.attributes.<membre>` n'étaient pas renommés ; les chemins ne traversaient pas les attributs `reference` ; les lignes des compositions (jeux de données, `given`, `with`) et les `bind`, `sort`, `search` et `filters` d'un tableau qui affiche une relation ou déclare sa propre entité étaient rattachés à la mauvaise entité.

## Où est utilisé

`indexDesUtilisations(espace)` (`src/utilisations.js`, chantier 14, [`conception-studio-echelle.md`](conception-studio-echelle.md), décision 9 et section 8) rend, pour chaque élément du modèle, les éléments qui le citent : `pour(element)` → `[{ source, causes, via? }]`. Il se calcule sur les fichiers, sans exécuter le modèle, en **inversant les descripteurs du renommage** (`REFERENCES_NOYAU` et `references` des types d'éléments), lus avec les mêmes lecteurs (`outilsDesReferences` de `src/references.js`, partagés avec le renommage) : l'index ne peut donc pas diverger de ce que le renommage sait suivre. Un nouveau descripteur d'un **genre déjà connu** (`entite`, `membre`, `role`, `regle`, `ecran`…) ajouté à `REFERENCES_NOYAU` paraît de lui-même dans « Utilisé par » ; un **genre nouveau** demande son cas dans `src/utilisations.js` (le `switch` sur `d.genre` de `indexDesUtilisations`), comme il demande le sien dans `src/references.js` pour le renommage, sans quoi l'index l'ignore. Les genres `ecran`, `transition` et `fonctionnalite` sont lus par l'index et laissés de côté par le renommage (un écran, une transition, une fonctionnalité ne se renomment pas encore).

- **Éléments cités** : entités, membres (et leur entité), rôles, règles, paramètres, écrans (y compris par les entrées de menu d'une fonctionnalité, `menu/*/screen` de `feature.json` : l'écran d'entrée est « utilisé par » sa fonctionnalité, cause « entrée de menu » dans le studio), transitions, fonctionnalités, entités du catalogue que vise une relation du projet.
- **Éléments qui citent** (`elementDuLieu(espace, fichier, chemin)`, aussi utilisé pour mener d'une anomalie à son élément) : entité, rôle, rôle applicatif, paramètre, écran, règle, cycle de vie, automatisme, abonnement, scénario, jeu d'essai, besoin, dépendances de `module.json`. Le menu de `app.json` n'est pas indexé.
- **Second saut** : un écran qui cite une règle (`when` d'un composant, `filter` d'un tableau) est rapporté aussi aux membres, rôles, paramètres et entité que cite l'expression de la règle, avec la règle passée (`via`).
- **Tenus à l'écart** : un scénario `holdout` n'est jamais lu, pour qu'il ne fuie ni vers le studio ni vers l'IA.
- **Mise à jour après une écriture** (chantier 13, décision 16) : `indexDesUtilisations(espace, { precedent, changes })` reprend telles quelles les utilisations des fichiers que l'écriture n'a pas touchés, si le contexte qu'elles lisent hors de leur fichier n'a pas changé (ce qui mène d'une entité à une autre : cibles des relations et attributs de type `reference` ; paramètres des règles ; règles locales ; écrans par identifiant ; cycles de vie, leur entité et leurs transitions ; noms des lignes de données) et qu'aucun descripteur de module ni `app.json` n'est écrit ; sinon tout est relu. Le studio s'en sert après chaque saisie (l'index de l'état d'avant et les fichiers écrits) : de 80 à 110 ms (calcul entier) à une dizaine de millisecondes pour un libellé sur `guichet-epreuve`. Le résultat est celui d'un calcul entier (`tests/utilisations-mise-a-jour.test.js`).
- **Usages** : « Utilisé par » de la fiche d'un élément dans le studio et dans l'outil `element_lire` de l'assistant ; écrans touchés indirectement d'une proposition ou d'un brouillon, groupés par cause (`ecransTouchesParCause`, `src/studio/touches.js`) ; le chantier 13 s'en servira pour confirmer une suppression ou un renommage.

Sur `guichet-epreuve`, `rh-socle:Agent` est cité par 33 écrans, 210 boutons de transition et 157 liens vers un écran sont rattachés, plus les 36 entrées de menu des fonctionnalités. Tests : `tests/studio-fiches.test.js` (un cas par genre, les trois genres de l'index, le second saut, les boutons rattachés des six projets, les scénarios tenus à l'écart jamais lus).

**Empreintes** (`src/empreintes.js`) : `empreintesFichiers(espace)` et `fichiersChanges(avant, apres)` par fichier, `empreinteElement(espace, element)` sur le seul contenu d'un élément (inchangée quand un autre fichier change), `empreinteDossier` et `empreinteImplementations` pour le catalogue et les parties à implémenter. Le studio les sert ; la péremption d'une proposition se juge par les fichiers qu'elle écrit, depuis l'étape 3 du chantier 13 ([`conception-edition-directe.md`](conception-edition-directe.md), section 12) : empreintes enregistrées à la préparation, comparées à l'état présent ; `empreinteEspace` ne sert plus qu'à vérifier qu'une proposition rejouée donne le même résultat.

## Ressources

Les fichiers non JSON d'un projet (gabarits, logo, polices, fichiers d'essai, fichiers d'import ; [`metamodele.md`](metamodele.md), « Ressources ») vivent dans l'espace à côté des fichiers JSON ([`conception-documents.md`](conception-documents.md), section 9) :

- **Espace** (`src/espace.js`) : `ouvrirEspace` lit les ressources des emplacements fermés dans la table `ressources` (`ressourcesDe(espace)`) ; `cheminDeRessourceValide` (`src/ressources.js`) leur est propre, et `cheminDeProjetValide` refuse désormais un chemin sous un emplacement de ressource : une opération générique n'écrit pas d'octets. `clonerEspace` partage les tampons ; `ecrireEspace` écrit une ressource ajoutée ou remplacée et supprime celle qu'on lui nomme ; `fichiersRetires` compte les ressources retirées.
- **Empreintes** (`src/empreintes.js`) : `empreintesFichiers` compte chaque ressource sous `ressource:<sha256>` ; la péremption par fichiers des propositions, la base du brouillon, l'écart hors étapes et les caches de l'aperçu et de la vérification suivent d'eux-mêmes, comme l'empreinte de l'espace d'une proposition (`src/assistant/propositions.js`).
- **Transaction** (`src/ecriture.js`) : `tx.lireOctets(chemin)` lit des octets sous le verrou commun (`lireOctets` hors transaction).
- **Dépôts** (`src/depots.js`) : `deposer(dossier, octets, { sorte, nom, module, ecrivain })` contrôle les octets pour leur sorte (`controlerPourSorte` : format reconnu aux octets de tête, extension, taille, PDF sans JavaScript ni actions, gabarit ni chiffré ni XFA) puis écrit `.defar/depots/<empreinte>` sous le verrou, une seule fois ; il rend `{ depot, sorte, chemin, extraction }`, `chemin` étant l'emplacement que la ressource prendra. `placerDepot(espace, { depot, chemin, dossierProjet })` la met à sa place dans un espace (en remplaçant celle qui y était) ; `dossierProjet`, la racine du projet où vivent les dépôts, est obligatoire, car l'espace est d'ordinaire ouvert sur la copie de travail du brouillon ; c'est ce que font les opérations typées qui citent `{ depot: <empreinte> }` (`deposerGabarit` et les autres, voir « Documents, ressources, jetons et approbation »). Refus : `ErreurDepot` (code `depot-refuse`, `emplacement-non-admis` ou `depot-introuvable`) ; la route du studio ajoute `module-inconnu`.
- **Route et commande** : `POST /api/ressources` du studio (multipart : `fichier`, `sorte`, `nom` facultatif, `module` pour une sorte rangée par module ; corps borné à 5 Mio plus 64 Kio d'enveloppe, la plus grande taille des sortes, 413 au-delà ; la taille propre à la sorte est contrôlée ensuite, 422 `depot-refuse` ; 415 sans multipart ; 422 sur un refus, avec son code et son message), et `npm run deposer -- <projet> <fichier> --comme <sorte> [<nom>] [--module <m>]` hors du studio. Les deux ne font que déposer : la ressource n'entre dans le projet que par une opération acceptée.
- **Publication du brouillon** (`src/assistant/brouillon.js`) : les ressources ajoutées ou remplacées dans la copie de travail sont recopiées dans le projet, celles qu'elle a retirées supprimées ; les dépôts que ne cite plus aucune proposition en attente sont retirés (`retirerDepotsNonCites`).
- **Comparaison** : `comparerRessources(avant, apres)` (appelé par `comparer`) donne un changement de bloc `ressources` par ressource ajoutée, retirée ou remplacée ; le résumé parle depuis l'extraction (« Dépôt du fichier d'essai « baobab.png » du module « reservations » (PNG, 4 × 2, 120 o). », « Remplacement du logo « logo.png » : PNG, 240 × 80, 3 Kio → PNG, 320 × 100, 4 Kio. », « …, contenu différent » quand l'extraction ne change pas), jamais des octets ; les empreintes avant et après vont dans `details`. L'inventaire des champs d'un gabarit (« 2 champs ajoutés, 1 retiré ») vient avec les documents (étape 4).
- **Renommage** : une ressource ne se renomme pas, on la remplace.

## Documents, ressources, jetons et approbation

Vingt opérations typées de l'étape 7 du chantier des documents ([`conception-documents.md`](conception-documents.md), sections 11 et 12 ; forme source : [`metamodele.md`](metamodele.md), « Documents ») :

```js
appliquerOperations(espace, [
  { op: 'activerCapacite', capacite: 'documents' },
  { op: 'deposerGabarit', module: 'materiel', depot: '<empreinte rendue par le dépôt>', nom: 'bon-de-sortie.pdf' },
  { op: 'ajouterDocument', module: 'materiel', document: 'bon-de-sortie', label: 'Bon de sortie de matériel', entite: 'DemandeSortie', gabarit: 'templates/bon-de-sortie.pdf' },
  { op: 'lierChampDeDocument', module: 'materiel', document: 'bon-de-sortie', champ: 'visa_chef', source: { step: 'visas.chef', show: 'by' } },
  { op: 'laisserChampVide', module: 'materiel', document: 'bon-de-sortie', champ: 'observations' },
  { op: 'produireALaCloture', module: 'materiel', fonctionnalite: 'sorties', transition: 'valider', document: 'bon-de-sortie', attribut: 'bonSigne' },
  { op: 'autoriserDocument', module: 'materiel', role: 'demandeur', document: 'bon-de-sortie' },
]);
```

| Opération | Paramètres | Refus propres |
|---|---|---|
| `nommerEtape` | `module`, `fonctionnalite`, `circuit`, `position`, `libelle` (étape attendue), `nom` (`null` le retire) | `etape-en-double` ; `etape-nommee` si l'étape a déjà un nom et qu'on lui en donne un autre (les étapes ne se renomment pas avant le chantier 8 : l'historique garde le nom écrit au moment de chaque décision, et la source `step` d'un document le retrouve par égalité) ; `etape-citee` si on retire un nom cité par un document. Restent : nommer une étape sans nom, retirer un nom que rien ne cite |
| `ajouterDocument` | `module`, `document`, `label`, `description`, `entite`, `gabarit` (`templates/<nom>.pdf`, déjà posé), `specimens` (`Entité.attribut`) | `document-existant`, `gabarit-introuvable` |
| `modifierDocument` | `module`, `document`, `changements` (`label`, `description`, `template`, `specimens`) | `propriete-reservee` (entité, champs, lignes répétées) |
| `supprimerDocument` | `module`, `document` | `document-utilise` (production à la clôture, constat d'un scénario, besoin) ; emporte les autorisations des rôles et l'approbation |
| `lierChampDeDocument` | `module`, `document`, `champ` (nom lu par l'inventaire), `source` (forme fermée : `value` et `options`, `step` et `show`, `transition` et `show`, `status`, `verification`) | `parametres-invalides` (source hors de la liste fermée) |
| `delierChampDeDocument` | `module`, `document`, `champ` | `champ-non-lie` |
| `laisserChampVide` | `module`, `document`, `champ` | `deja-vide` ; `capacite-non-activee` (il écrit le document) |
| `repeterLignes` | `module`, `document`, `prefixe` (celui des champs numérotés du gabarit), `relation` (composition de l'entité), `rangees` | `relation-inconnue`, `relation-incompatible` (pas une composition), `capacite-non-activee`. Même composition : les colonnes liées restent ; une autre : elles sont vidées |
| `lierColonneDeLignes` | `module`, `document`, `prefixe`, `colonne`, `source` (`value` et `options`, lu depuis la ligne ; `null` délie) | `lignes-inconnues`, `champ-non-lie`, `parametres-invalides` (autre source) |
| `retirerLignesRepetees` | `module`, `document`, `prefixe` | `lignes-inconnues` |
| `produireALaCloture` | `module`, `fonctionnalite`, `transition`, `document`, `attribut` (fichier de l'entité) | `attribut-incompatible`, `deja-produit` |
| `retirerProductionALaCloture` | `module`, `fonctionnalite`, `transition`, `document` | `production-inconnue` |
| `autoriserDocument` | `module`, `role`, `document` | `deja-autorise` |
| `retirerAutorisationDeDocument` | `module`, `role`, `document` | `autorisation-inconnue` |
| `reserverAuRendu` | `module`, `entite`, `attribut` (image), `titulaire` (relation) | `attribut-incompatible`, `deja-reserve` |
| `leverReserveAuRendu` | `module`, `entite`, `attribut` | `reserve-inconnue`, `specimen-utilise` |
| `deposerGabarit` | `module`, `depot`, `nom` | refus du dépôt, même code (`depot-introuvable`, `depot-refuse`, `emplacement-non-admis`) |
| `deposerLogo`, `deposerPolice` | `depot`, `nom` ; écrivent aussi `designSystem.logo` ou `designSystem.font` | idem |
| `deposerFichierDEssai` | `module`, `depot`, `nom` | idem |
| `retirerRessource` | `chemin` | `ressource-inconnue`, `ressource-citee` (système de design, gabarit d'un document, ligne d'un jeu de données) |
| `modifierSystemeDeDesign` | `changements` (`theme`, nom d'un thème de l'organisation ; `primaryColor`, `secondaryColor`, `#RRGGBB` ; `null` retire ; `logo: null` retire le logo, `font: null` revient à la police par défaut, DejaVu Sans : seule la citation part, le fichier reste, signalé `ressource-orpheline` jusqu'à `retirerRessource`) | `propriete-reservee` (logo ou police non nuls : `deposerLogo`, `deposerPolice`) ; `parametres-invalides` (retirer un logo ou une police absents) |
| `approuverDocument` | `document` (`module:nom`), `scenario` (`module:id`), `enregistrement`, `persona`, `valeurs`, `empreintes`, `par`, `instant` | `scenario-tenu-a-l-ecart`, `scenario-inconnu` (même code que le validateur sur `signoffs.json`) |

- **Activation.** Écrire un document, un champ lié ou laissé vide, une production, une autorisation, un spécimen, un gabarit ou une approbation demande la capacité `documents` (`capacite-non-activee`, qui nomme `activerCapacite` à placer d'abord dans la même proposition). Le retrait (délier un champ, retirer une production ou une autorisation, lever une réserve, supprimer) passe sans elle, et n'est donc pas lié à la ligne d'activation. Les liens de capacité de l'assistant (`src/assistant/liens-capacites.js`) rattachent ces opérations à la ligne `activerCapacite` de `documents`.
- **Dépôts.** Les cinq opérations de ressources citent un dépôt par son empreinte (`depot`), fait d'abord par `POST /api/ressources` ou `npm run deposer` ; elles le mettent en place par `placerDepot`, le dossier du projet étant tiré de l'espace (la copie de travail du brouillon vit sous `.defar/brouillon/`). Elles sont réservées à l'analyste, comme `approuverDocument` : l'assistant reçoit le refus `reserve-a-l-analyste` ([`assistant.md`](assistant.md)).
- **`signoffs.json`** ne s'écrit que par `approuverDocument` : les opérations génériques (`ajouter`, `remplacer`, `supprimer`) y sont refusées (`approbation-reservee`), comme la saisie directe de l'approbation, qui passe par sa route du studio ([`studio.md`](studio.md), « Documents »). L'approbation garde `scenario`, `record`, `persona`, les empreintes du gabarit, de l'élément et de la police (`template`, `element`, `font`), les valeurs placées dans chaque champ (`values`), `by` et `at`.
- **Saisie d'une ressource.** Une saisie directe qui dépose ou retire une ressource l'écrit dans la copie de travail et dans l'état gardé de l'étape ; le journal des saisies note la ligne `{ fichier, ressource: true, avant, apres }` (empreintes des octets) et garde les octets d'avant et d'après sous `.defar/brouillon/saisies/<n>.ressources/`, qui servent à annuler et à refaire.
- **Renommage** (`renommer`, genre `document`, admis par le schéma d'outil de l'assistant, `verifierEntree` et la saisie) : clé de `documents.json`, rubrique `documents` des rôles, action `produce` des workflows, constat `document` des scénarios, clé `module:nom` de `signoffs.json` (genre `cle-document` qualifié), `realizedBy` du besoin. `src/utilisations.js` suit le même genre : « Utilisé par » d'un document liste ses rôles, ses productions, ses scénarios et son approbation (source `approbation`). Le renommage entre dans la trace des migrations (`src/fabrication/renommages.js`) : `spring-react` réécrit la marque des documents déjà figés (`defar_fichier.produit_document`), pour que leur code de vérification les retrouve ([`cibles/spring-react.md`](cibles/spring-react.md)). Résumé : « Renommage du document « Bon de sortie de matériel » (bon-de-sortie) en « bon-sortie » (22 références mises à jour). », bloc `documents`.
- **Comparaison** : la source d'un champ se dit par les mêmes phrases que la fiche du document (`src/phrases-documents.js`), libellés de l'étape et de son circuit, de la transition et du chemin de valeur ; le document par son libellé, l'attribut où le document figé est joint par le sien. Phrases produites (vérifiées mot pour mot par `tests/edition-documents.test.js`) :
  - « Ajout du document « Fiche de sortie » sur « Demande de sortie », gabarit « templates/bon-de-sortie.pdf », 1 champ lié, 1 champ laissé vide. » ;
  - « Document « Bon de sortie de matériel » : le champ « cadre_reserve_magasin » montre le nom de la personne qui a décidé l'étape « Visa du chef de service » (circuit « Visas de la sortie »). » ;
  - « Document « Bon de sortie de matériel » : le champ « motif » montre désormais la valeur « Équipement › Libellé » (au lieu de la valeur « Motif »). » ;
  - « Document « Bon de sortie de matériel » : le champ « code » est laissé vide. », « … le champ « code » n'est plus lié. » ;
  - « La transition « Valider » déclenche désormais la production figée du document « Bon de sortie de matériel », jointe à « Bon de sortie ». » ;
  - « Le rôle « Contrôleur » obtient désormais le document « Bon de sortie de matériel » à la demande. » ;
  - « Modification de l'attribut « Spécimen » de « Spécimen de signature » : devient un spécimen de signature, réservé au rendu des documents (titulaire : « titulaire »). » ;
  - « Approbation du rendu du document « Bon de sortie de matériel » par Analyste fictif, sur le rendu de « sortie » à la fin du scénario « materiel:apercu-du-brouillon », pour « awa ». » ;
  - au manifeste : « … logo du thème : « assets/logo.png » → « assets/logo-2.png ». », « … logo du thème retiré. », « … police du thème retirée. », et les couleurs ; aux ressources : « Dépôt du logo « logo-2.png » (PNG, 64 × 64, 268 o). », « Dépôt de la police « texte-2.ttf » (TrueType, police « DejaVu Serif », 372 Kio). », « Retrait du logo « logo.png » (PNG, 64 × 64, 268 o). ».

  Documents et approbations sont rangés dans le bloc `documents`.
- **Vérification** (`tests/edition-documents.test.js`, 42 tests) : chaque opération et ses refus, la garde d'activation et les liens de capacité, la cascade de `supprimerDocument` et ses trois refus (production, scénario, besoin), les dépôts placés depuis la copie de travail et leurs résumés, le retrait du logo et de la police, `signoffs.json` fermé aux opérations génériques et masqué à l'assistant pour un scénario tenu à l'écart, le renommage d'un document par `verifierEntree`, `proposer` (résumé, sans anomalie) et la trace des migrations, les phrases.

## Références séquentielles

Quatre opérations typées de l'étape 8 du chantier des documents ([`conception-documents.md`](conception-documents.md), sections 5 et 11 ; forme source : [`metamodele.md`](metamodele.md), « Références séquentielles ») :

```js
appliquerOperations(espace, [
  { op: 'definirReferenceSequentielle', module: 'materiel', entite: 'DemandeSortie', attribut: 'numero', format: 'DS-{year}-{n:4}' },
  { op: 'attribuerReference', module: 'materiel', fonctionnalite: 'demander-sortie', transition: 'soumettre', attribut: 'numero' },
]);
```

| Opération | Paramètres | Refus propres |
|---|---|---|
| `definirReferenceSequentielle` | `module`, `entite`, `attribut` (attribut `text` existant), `format` | `membre-inconnu` ; `attribut-incompatible` (pas un texte, clé métier, obligatoire, valeur par défaut, calculé, motif `pattern` ou longueur maximale `maxLength`, droit `write` d'un rôle : le message nomme le rôle et dit « accordez read » ; transition qui exige l'attribut (`requires`) ou l'écrit par une action `set` : le message cite « fonctionnalité / transition ») ; `format-invalide` (message de `analyserFormat`) ; `deja-defini` (même format). Sur un attribut déjà numéroté, un autre format **change le format** : seuls les numéros futurs le suivent |
| `retirerReferenceSequentielle` | `module`, `entite`, `attribut` | `reference-sequentielle-inconnue` ; `reference-attribuee` (une transition l'attribue encore : le message cite « fonctionnalité / transition » et nomme `retirerAttributionDeReference`) |
| `attribuerReference` | `module`, `fonctionnalite` (porte le cycle de vie), `transition`, `attribut` (numéroté, de l'entité du cycle de vie) | `attribut-incompatible` (attribut sans `sequence`) ; `deja-attribue`. L'action `{ assign }` se place **en tête** des actions `onComplete` : le numéro est ainsi attribué avant une production figée de la même transition, que le document porte (décision 7) |
| `retirerAttributionDeReference` | `module`, `fonctionnalite`, `transition`, `attribut` | `attribution-inconnue` |

- **Activation.** Définir une référence et l'attribuer demandent la capacité `sequences` (par défaut : refus `capacite-non-activee` seulement si le projet l'a désactivée, qui nomme `activerCapacite` à placer d'abord dans la même proposition, `src/assistant/liens-capacites.js`) ; les deux retraits passent sans elle et figurent parmi les suppressions de l'assistant (`SUPPRESSIONS` de `src/assistant/outils.js`).
- **Renommage** : l'attribut est un membre, renommé avec ses citations ; l'action `assign` est une référence de genre `membre` du type `workflow` (`business-lifecycle` 2.5.0), suivie par `renommer` et par « où est utilisé ».
- **Comparaison** (vérifiée mot pour mot par `tests/edition-numerotation.test.js`) :
  - « Modification de l'attribut « Numéro de sortie » de « Demande de sortie » : devient une référence séquentielle, numérotée par le moteur (format « DS-{year}-{n:4} »). » ;
  - « Modification de l'attribut « Numéro de sortie » de « Demande de sortie » : n'est plus une référence séquentielle. » ;
  - « Modification de l'attribut « Numéro de sortie » de « Demande de sortie » : format de la référence séquentielle : « DS-{year}-{n:4} » → « DS-{year}{month}-{n:3} » (les numéros déjà attribués restent tels quels). » ;
  - « La transition « Soumettre » déclenche désormais l'attribution d'un numéro à « Numéro de sortie » (s'il est vide). », « … ne déclenche plus … ».
- **Vérification** (`tests/edition-numerotation.test.js`, 10 tests) : chaque opération, son résumé et ses refus, l'aller-retour qui rend les fichiers d'origine, la garde d'activation et le lien à `activerCapacite`.

## Reprises de données

Dix-sept opérations typées de l'étape 5 du chantier de la reprise ([`conception-reprise.md`](conception-reprise.md), section 13 ; forme source : [`metamodele.md`](metamodele.md), « Reprise de données »). La liste de la conception en comptait dix-neuf : `lierLignesDeComposition` et `delierLignesDeComposition` attendent les compositions, différées avec le xlsx (section 0.8).

```js
appliquerOperations(espace, [
  { op: 'ajouterReprise', module: 'fournitures', reprise: 'demandes', label: 'Demandes de l\'ancien registre', entite: 'Demande', source: { encoding: 'utf-8', separator: ';' } },
  { op: 'lierColonne', module: 'fournitures', reprise: 'demandes', colonne: 'Date de la demande', membre: 'dateOrigine', formats: { dateFormat: 'DD/MM/YYYY' } },
  { op: 'definirCorrespondanceDeValeurs', module: 'fournitures', reprise: 'demandes', colonne: 'Statut', valeurs: { 'En attente': 'SOUMISE' } },
  { op: 'autoriserReprise', module: 'fournitures', role: 'repreneur', reprise: 'demandes' },
]);
```

| Opération | Paramètres | Refus propres |
|---|---|---|
| `ajouterReprise` | `module`, `reprise` (minuscules, tirets), `label`, `description`, `entite` (du module, ou `dependance:Entite`), `source` (`encoding`, `separator`, `headerRow` ; `format` vaut `csv`) | `reprise-existante` ; `format-non-pris-en-charge` (autre format que CSV) |
| `modifierReprise` | `module`, `reprise`, `changements` : `label`, `description`, `source` (fusionnée), `match`, `onExisting`, `unscoped`, `correctClosed` (`{ reason }`) ; `null` retire | `propriete-reservee` (`entity`, `columns`, `constants`, `states`, `openCircuits`, `exempt`, chacun nommant son opération) ; `membre-inconnu` (`match`) |
| `supprimerReprise` | `module`, `reprise` | Les autorisations des rôles du module partent avec elle (`autorisationsRetirees` au journal) ; les scénarios et le besoin qui la citent sortent en anomalies |
| `lierColonne` | `module`, `reprise`, `colonne` (en-tête exact), `membre`, `formats` (`dateFormat`, `decimal`, `thousands`, `true`, `false`, `split`) | `membre-inconnu` ; `parametres-invalides` (en-tête avec un blanc au bord, format inconnu, `values` qui passe par l'opération suivante). La table des valeurs reste si la colonne remplit toujours le même membre |
| `delierColonne` | `module`, `reprise`, `colonne` | `colonne-non-liee` |
| `definirCorrespondanceDeValeurs` | `module`, `reprise`, `colonne`, `valeurs` (texte → code ; `null` ou `{}` retire) | `colonne-non-liee` |
| `fixerValeur`, `retirerValeurFixe` | `module`, `reprise`, `membre`, `valeur` | `membre-deja-rempli` (une colonne le remplit), `valeur-fixe-inconnue` |
| `admettreEtat`, `retirerEtat` | `module`, `reprise`, `membre`, `etat` | `etat-deja-admis`, `etat-non-admis` |
| `ouvrirCircuitsALaReprise`, `nePasOuvrirCircuitsALaReprise` | `module`, `reprise`, `auteur` (relation vers l'utilisateur) | `circuits-non-ouverts` |
| `exempterDeControle`, `leverExemption` | `module`, `reprise`, `membre` (notInPast) ou `regle` | `exemption-hors-module` (entité d'une dépendance), `membre-non-repris`, `deja-exempte`, `exemption-inconnue` |
| `autoriserReprise`, `retirerAutorisationDeReprise` | `module`, `role`, `reprise` | `role-inconnu`, `deja-autorise`, `autorisation-inconnue` |
| `deposerFichierDImport` | `module`, `depot`, `nom` (sous `imports/`) | Réservée à l'analyste (`reserve-a-l-analyste` pour l'assistant) ; le retrait passe par `retirerRessource` |

- **Activation.** Toute opération qui écrit une reprise, une colonne, une valeur, un état, une exemption ou une autorisation demande la capacité `import` (refus `capacite-non-activee`, qui nomme `activerCapacite` à placer d'abord dans la même proposition) ; les retraits passent sans elle.
- **Ce que l'opération ne juge pas seule** (membre d'une entité d'une dépendance, identité unique, droits de la rubrique, ordre `after`) sort en anomalies `reprise-*` du validateur.
- **Renommage** : `renommer` de genre `reprise` met à jour la clé, la rubrique `imports` des rôles, les étapes `import` des scénarios et le besoin ; les en-têtes, la table `values` et les fichiers d'import d'essai ne se renomment pas.
- **Comparaison** : phrases de `src/phrases-reprises.js`, les mêmes que le bon et la fiche du studio (« La colonne « Date de la demande » remplit « Date de la demande d'origine » : au format jour/mois/année (17/02/2025). », « Le rôle « Reprise des données » peut désormais lancer la reprise « … ». »).
- **Vérification** : `tests/edition-reprises.test.js` (liste, aller-retour qui reconstruit la reprise `demandes` d'`epreuve-reprise` à l'identique, phrases, suppression, renommage, refus, activation, dépôt réservé à l'analyste).

## Actions en phrases

Deux opérations, et le renommage ([`conception-actions-metier.md`](conception-actions-metier.md), A14) :

| Opération | Paramètres | Refus |
|---|---|---|
| `enregistrerAction` | `module`, `action` (minuscules et tirets), `definition` (`{ label, entity, steps }`, l'action entière), `fonctionnalite` à la création | `nom-invalide`, `action-existante` (dans une autre fonctionnalité) |
| `supprimerAction` | `module`, `action` ; le fichier part avec la dernière | `action-inconnue`, `action-utilisee` (quelque chose la lance encore) |

- **Lancer** : `{ "run": "nom" }` dans `onComplete` d'une transition, ou réaction `run` d'`ajouterAbonnement` et `modifierAbonnement` ; `bloquant` (`blocking` en modification) pour agir avec l'acte. L'action doit exister : `action-inconnue` sinon.
- **Laisser un autre module refuser** : `exporter` de genre `evenement` avec `refusable: true` (`exports.blockingEvents`).
- **`renommer`** de genre `action` met à jour ce qui la lance. Les renommages d'un objet, d'un champ, d'une transition ou d'un code suivent dans ses étapes, chaque champ selon la fiche qu'il lit.
- **Comparaison et relecture** : chaque étape se dit en une phrase (`src/phrases-actions.js`), d'après les libellés (`src/lexique.js`). Une action nouvelle ou changée est un changement **sensible** (nature `action`, « Écriture automatique ») : la relecture pose la question, et rien ne s'applique d'office.

## Modèles de cycle de vie

Fichier `lifecycle-templates.json` à la racine du projet (DA-44). `modele` est son nom, en minuscules et tirets.

| Opération | Effet |
| --- | --- |
| `enregistrerModeleCycle { modele, definition }` | crée le modèle, ou le remplace en entier |
| `supprimerModeleCycle { modele }` | le retire ; les cycles déjà créés avec lui ne changent pas |

« Générer » n'a pas d'opération à elle : `genererDepuisObjet` (`src/generation-objet.js`) compose celles qui existent. Extraction d'un modèle depuis un cycle : `modeleDuCycle` (`src/modeles-cycle.js`).

## Comparaison et résumés

`comparer(avant, apres, { journal })` renvoie la liste des changements : `{ nature, bloc, fichier, chemin, resume, details?, technique? }`, avec `nature` parmi `ajout`, `suppression`, `modification`, `renommage`. Les résumés sont calculés à partir des métadonnées et de leurs libellés, de façon déterministe, jamais rédigés par l'IA. Ils parlent du modèle (libellés des entités, attributs, rôles, états, composants), jamais de pointeurs JSON, avec de vrais pluriels :

`marquesEcran(apres, fichier, docAvant, docApres)` rend, pour un écran modifié, les composants concernés par chaque changement (`{ nature: ajout | suppression | modification | deplacement, avant, apres, resume }`, `avant` et `apres` étant les nœuds eux-mêmes dans chaque version), avec le même appariement que les résumés : c'est ce qui place les pastilles de la vue « écran » du studio ([`studio.md`](studio.md)).

- « Ajout de l'entité « Motif de rejet », liste de référence, 2 attributs. »
- « Ajout de l'attribut « motif de rejet » à « Réservation » : liste de référence « Motif de rejet ». »
- « Modification de l'attribut « objet » de « Réservation » : longueur maximale : 200 → 250 ; devient unique. »
- « Modification de l'attribut « commentaire » de « Réservation » : aide « Obligatoire si le motif est « autre » » ajoutée. »
- « Le rôle « Directeur » a désormais accès à « Réserver une salle ». »
- « Droits du rôle « Gestionnaire des salles » sur « Réservation » : filtre ajouté. »
- « Modification de la règle « Capacité de la salle respectée » (condition) : message : « … » → « … ». »
- « Modification de l'événement « Réservation validée » : version : 1 → 2 ; champ « duree » ajouté à la charge utile. »
- Workflow : « La transition « Rejeter » exige désormais « Motif de rejet ». », « La transition « Annuler » mène désormais à « Rejetée » (au lieu de « Annulée »). », « Ajout de la transition « Archiver » au workflow « Cycle de vie d'une réservation » (de « Validée » vers « Annulée », permise au rôle « Gestionnaire des salles »). », « Étape « Chef de service » du circuit d'approbation « Validation d'une réservation » : délai retiré. »
- Écrans : « Champ « Motif de rejet » ajouté dans la carte « Détail » de l'écran « Réservations à valider ». », « Bouton « Rejeter » retiré de la carte « Détail » de l'écran « … ». », « Champ « commentaire » modifié dans la carte « Détail » de l'écran « … » (indication : « … » → « … »). »
- « Renommage de la relation « salle » de « Réservation » en « lieu » (9 références mises à jour). »

Champs :

- `resume` : la phrase pour l'analyste, complète ; `details` ne la répète jamais. Il ne sert qu'à ce qui la complète (lieux des références mises à jour par un renommage, dits comme dans les anomalies : « Écran « Réservations à valider », tableau »).
- `technique` : les différences brutes (« /transitions/2/requires/1 ajouté » ; pour un renommage, « fichier pointeur : avant → après »), affichées repliées dans le studio (« Détail technique »). Tout changement en a un (au moins le pointeur de l'élément et sa nature) ; `chemin` est le pointeur de l'élément concerné.

Un renommage du journal compte pour un seul changement : il est rejoué sur l'état d'origine avant la comparaison du reste.

Primitives d'exécution (`src/phrases-primitives.js`) :

- un abonnement ajouté ou modifié a pour détail sa phrase : « Quand « Demande validée » survient : déclarer l'absence au SIRH ; si l'appel réussit : ranger la référence du SIRH sur la demande ; si « SIRH de la direction » refuse ou reste indisponible environ cinq heures : prévenir la DRH d'une déclaration échouée. » (libellés des abonnements, réactions recomposées jusqu'à trois niveaux de `callService`) ;
- un élément typé est nommé par son libellé et son type (« Ajout de l'élément « Classer les brouillons périmés » (traitement planifié) … ») et a pour détail la phrase de son type (`resumer`, voir [`types-elements.md`](types-elements.md)) : « Chaque nuit à 02:00 (heure de Dakar), pour chaque demande de congé parmi les brouillons dont la date de début est passée : classer sans suite un brouillon périmé. » ;
- un fichier annexe écrit par une opération de type est un changement à part (« Ajout du fichier « contracts/sirh.openapi.json », cité par l'élément « SIRH de la direction ». »), avec le compte rendu de l'import en détail ;
- une simulation du jeu d'essai : « En essai, le service « conges:sirh » répond à « declarerAbsence » : statut 201. » ; un événement sans entité : « …, sans entité. » ;
- une migration tracée : un seul changement (ci-dessus), `technique` « fichier : $schema v1 → v2 ».

Comparaison dédiée : domaine (entités, attributs, relations, listes ; comportements un par un, « suppression logique : oui → non », « trace des modifications : non (par défaut) → oui » ; contraintes une par une, « contrainte « Fin » après « Début » ajoutée », « contrainte « Commentaire » obligatoire si « Statut » est « Rejetée » retirée » ; une liste en forme courte prend ses codes pour libellés), rôles (accès, droits : « lecture et écriture (création et modification, sans suppression), sauf Capacité : lecture »), jeux de données (« Ajout des données d'essai « soldes » sur « Solde de congé », 5 lignes. », une ligne ajoutée, retirée ou modifiée, données d'essai et de référence distinguées), jeu d'essai (horloge, personas, données propres par entité), règles, événements, abonnements, notifications, scénarios, fonctionnalités (menus, API), écrans (un changement par composant ajouté, retiré ou modifié, situé par le composant englobant qui porte un titre ; les listes sont alignées, de sorte qu'une insertion au milieu ne se lit pas comme une cascade de modifications ; un composant n'est apparié à sa nouvelle version que par son identité (attribut relié, transition, opération, libellé), jamais un champ avec un champ relié à un autre attribut ; un composant retiré ici et ajouté tel quel ailleurs est « déplacé » ; un composant retiré ou ajouté nomme son contenu ; un composant modifié est nommé par son ancien libellé), workflows (un changement par fait : champ exigé, rôle, état de départ ou d'arrivée, condition, circuit, actions de fin, ordre des transitions, étapes des circuits, renommage d'une étape). Une liste de valeurs simples (colonnes, rôles, états) se résume par ce qui entre et ce qui sort ; deux valeurs différentes au libellé identique ne s'affichent pas « X → X ». Deux écrans de même titre dans un module sont distingués par leur identifiant (« « Salles » (salle-archives) »). Un fichier créé vide (domaine et rôles d'un nouveau module) est une création (« fichier créé, encore vide »). Un fichier modifié dont aucun comparateur ne sait rien dire donne quand même un changement (« modification de forme (ordre ou écriture), voir le détail technique »). Les autres fichiers (manifeste, descripteur de module, éléments d'autres types, jeux de données) sont résumés propriété par propriété (« Modification du manifeste du projet : description « … » ajoutée. ») ; le manifeste dit à part ses rôles applicatifs (« rôle applicatif « Direction » modifié (libellé : « Directeur » → « Direction », inclut désormais « lecteur (rh-socle) ») ») et la version d'un module du catalogue (« version du module du catalogue « rh-socle » : « ^1.4 » → « ^1.5 » »), et un descripteur de module la version d'une dépendance (« version de la dépendance « rh-socle » : … »), « modules modifiés » et « dépendances modifiées » ne se disant que s'il reste autre chose. Le besoin nomme les éléments liés à une exigence ou déliés (« Exigence E1 modifiée (réalisée désormais par l'entité « Demande de congé » (conges)). ») ; les scénarios restent anonymes (« scénarios qui la vérifient »), un scénario tenu à l'écart ne devant pas se lire dans un résumé.

## Lieux lisibles

`src/lieux.js` traduit un fichier du projet et un pointeur JSON en lieu exprimé dans le modèle : `decrireLieu(fichier, chemin, lire)` rend « Entité « Réservation », attribut « Début » », « Écran « Réservations à valider », champ « Début » », « Cycle de vie « Cycle de vie d'une réservation », transition « Rejeter » », « Rôle « Directeur », droits sur « Salle » ». `lire(fichier)` rend le document d'un fichier (`lecteurEspace(espace)`, `lecteurDossier(dossier)`) ; sans document, les noms techniques remplacent les libellés. Le module fournit aussi les libellés partagés avec les résumés (`libelles`, noms et genres des composants wf).

Usages : `avecLieux` (`src/anomalies.js`) ajoute un champ `lieu` aux anomalies introduites et corrigées d'une proposition et à celles du tableau de bord du studio ; `formaterAnomalies(anomalies, { lire })` (console, `npm run valider`) affiche le lieu et le message, puis le fichier, le pointeur et le code.

## Saisies directes

Une saisie de l'analyste dans le studio (chantier 13, étape 5, [`conception-edition-directe.md`](conception-edition-directe.md), section 5) est une seule opération typée de cette bibliothèque, appliquée par `appliquerOperations` et validée comme une proposition, mais écrite sans proposition : `session.saisir` de `src/assistant/outils.js`, servie par `POST /api/saisies` (`docs/studio.md`). Les opérations génériques (`ajouter`, `remplacer`, `supprimer` par pointeur) et les décisions sur une hypothèse n'y sont pas admises (`operation-generique`, `decision-hypothese`). La saisie est gardée par l'empreinte de l'élément de sa fiche (`empreinteElement`, `src/empreintes.js`) : si l'élément a changé depuis, rien n'est écrit (`element-change`, `element-introuvable`). Pour un membre, la fiche et donc l'empreinte gardée et rendue sont celles de son entité (`elementDeLaFiche`). L'opération doit porter sur l'élément gardé (`operationDansElement`, tiré de `cibleDe`) : même module, puis même entité (une liste ou une règle créée depuis un champ s'y admettent), même énumération, même fonctionnalité (cycle, transition, automatisme, écran), même écran, rôle (la règle de filtre créée depuis son accès à un objet s'y admet, étape 8), paramètre ou règle ; le besoin n'admet que les exigences et hypothèses, un rôle applicatif que les opérations du manifeste sur lui, la fiche d'un module tout son module et la version d'un module du catalogue ; sinon refus `operation-hors-element` (une confirmation à blanc admet aussi l'élément visé `cible`). Une saisie ne porte aucune précision que le schéma de son opération ne connaît pas (`parametres-invalides`, avec `champ`). Un refus d'opération est dit dans ses mots, jamais dans ceux du schéma : une contrainte mal formée (`contrainte-invalide`) dit ce qu'il faut préciser (« la contrainte « après » n'est pas complète : précisez la valeur ou le champ de comparaison ») et nomme la précision en cause (`champ` de l'`ErreurEdition`, rendu par la route).

Elle s'écrit dans le brouillon, ouvert d'office et nommé d'après l'élément (« Modifications de « Salle » »), dans une étape « Saisies directes » de source `analyste` : la première saisie la crée, chaque saisie suivante la complète (ses `changements` sont alors ceux de l'étape entière), et toute autre écriture la clôt (acceptation d'une proposition, import de wf, demande de revue, retour à une étape, écriture d'un autre processus constatée par l'empreinte de la copie). Le journal des saisies (`src/assistant/saisies.js`) tient une ligne par saisie dans `.defar/brouillon/saisies.json` (`defar-saisies/1` : numéro, date, étape, élément, opération, résumés, empreintes d'avant et d'après de chaque fichier touché, statut, rangs du dernier changement et de la dernière activation, tirés du compteur `rang` du journal, qui servent au journal transmis à l'assistant : [`assistant.md`](assistant.md), « Saisies directes de l'analyste »), et les contenus d'avant et d'après dans `.defar/brouillon/saisies/<n>.json` ; il est archivé avec le brouillon (`.defar/brouillons/<id>.saisies.json`). Annuler et refaire (`defaireOuRefaire`) réécrivent ces contenus dans l'étape en cours, saisie par saisie, si c'est encore la saisie que montre le bouton (son `numero` ; refus `pile-changee` avec la pile à jour sinon) et si chaque fichier a encore l'empreinte attendue (refus `saisie-depassee` sinon, `saisie-absente` quand il n'y a rien à annuler ou à refaire) ; une nouvelle saisie vide la pile de refaire, et un retour à une étape marque « annulées » les saisies des étapes qu'il retire.

**Relecture de l'étape 9** (14 décembre 2026) :

- **Geste en deux opérations.** `POST /api/saisies` accepte une `suite`, seconde opération du même geste (la liste créée pour un attribut, puis l'attribut qui la prend ; le circuit créé, puis la transition qui le demande). Elle est contrôlée comme l'opération (typée, dans l'élément de la fiche), appliquée avec elle et écrite dans la **même ligne** du journal (`suite`) : annuler et refaire défont et refont le geste entier. La règle créée depuis la condition d'une transition ou le filtre d'un accès part ainsi avec ce qui la prend. Une suite construite sur la fiche (constructeurs du client : la règle créée depuis la condition d'un composant d'écran, ou l'approbateur ou la condition d'une étape d'un circuit, puis ce qui la prend) part encore après la première, en seconde ligne.
- **Annuler, refaire et revenir gardés par le brouillon montré.** Annuler et refaire portent l'identifiant du brouillon que la page montrait (`brouillon`, refusé sans lui en 400 `brouillon-attendu`) : un autre brouillon ouvert depuis donne `pile-changee`, rien n'est défait. « Revenir à cette étape » porte aussi la dernière étape et la longueur du journal que la page voyait : une étape acceptée ou une saisie faite, annulée ou refaite depuis donne 409 `etapes-changees` (`verifierEtapesVues` de `src/assistant/brouillon.js`), et rien n'est défait.
- **Modifications hors des étapes.** Une copie de travail changée hors du studio (à la main, par un autre outil) depuis la dernière étape ne se fond plus dans la saisie ou l'acceptation suivante : `poserEtapeHorsOutillage` (`src/assistant/saisies.js`) pose d'abord une étape de source `hors-outillage` (« Modifications hors des étapes »), avec ses changements, que la page Brouillon et la relecture montrent comme telle (« Modifié à la main, hors du studio »).
- **Publication et parties à implémenter.** Les fichiers de `implementations/` que les étapes ont changés (une provenance mise à jour par un renommage, `provenance.json`) sont publiés, fusionnés clé par clé sur la version du projet (`fusionnerImplementations`) ; un fichier changé des deux côtés sur une même clé arrête la publication (`implementation-changee`), rien n'est écrit.

**Surfaces du studio** (chantier 13, étapes 6 à 8, section 6 de la conception). Chaque fiche n'envoie que des opérations typées de cette bibliothèque, construites par la page sans JSON visible :

| Fiche | Opérations envoyées |
|---|---|
| Module | `ajouterEntite` sur sa fiche ; `ajouterFonctionnalite` et `ajouterParametre` depuis les vues du module (« Fonctionnalités », « Paramètres ») |
| Objet géré, attribut, relation, contrainte | `modifierEntite`, `ajouterAttribut`, `modifierAttribut`, `ajouterRelation`, `modifierRelation`, `ajouterContrainte`, `modifierContrainte`, `retirerContrainte`, `renommer`, `supprimerEntite`, `supprimerAttribut`, `supprimerRelation`, `ajouterEnumeration` (« Créer une liste pour cet attribut ») |
| Liste de valeurs | `modifierEnumeration`, `modifierValeurEnumeration`, `ajouterValeurEnumeration`, `supprimerEnumeration` |
| Application (studio sans l'assistant, décembre 2026) | `ajouterModule`, `ajouterDependance`, `modifierVersionCatalogue`, `activerCapacite`, `desactiverCapacite`, `definirAuthentification`, `ajouterGroupeMenu`, `modifierGroupeMenu`, `supprimerGroupeMenu` |
| Jeu d'essai, données d'un objet | `definirHorloge`, `ajouterPersona`, `modifierPersona`, `supprimerPersona` ; `ajouterEnregistrement`, `modifierEnregistrement`, `supprimerEnregistrement` |
| Fonctionnalité | `modifierFonctionnalite`, `ajouterWorkflow`, `ajouterRegle`, `ajouterEntreeMenu` (avec `ajouterGroupeMenu` pour la ranger), `modifierEntreeMenu`, `supprimerEntreeMenu` |
| Cycle de vie, transition | `modifierCycle`, `ajouterEtat`, `modifierEtat`, `supprimerEtat`, `supprimerCycle`, `ajouterTransition`, `modifierTransition`, `supprimerTransition` |
| Circuit d'approbation | `ajouterEtapeApprobation` (avec `nouveauCircuit` pour le créer), `modifierCircuit`, `modifierEtapeApprobation`, `deplacerEtapeApprobation`, `retirerEtapeApprobation`, `supprimerCircuit` |
| Droits d'un module, rôle | `ajouterRole` (matrice du module), `accorderFonctionnalite`, `retirerFonctionnalite`, `accorderParametre`, `retirerParametre`, `definirPortee`, `conditionnerRole`, `modifierDroits`, `retirerDroits`, `modifierRole`, `renommer`, `supprimerRole` |
| Rôle applicatif | `ajouterRoleApplication`, `modifierRoleApplication`, `supprimerRoleApplication` |
| Paramètre | `modifierParametre`, `supprimerParametre` |
| Règle | `ajouterRegle` (aussi depuis un champ de condition), `modifierRegle`, `supprimerRegle` |
| Écran | `modifierEcran`, `ajouterComposant`, `modifierComposant`, `deplacerComposant`, `retirerComposant` (avec le composant attendu), `supprimerEcran` |
| Besoin | `ajouterExigence`, `modifierExigence`, `supprimerExigence`, `deplacerExigence`, `modifierEnonce`, `lierExigence`, `delierExigence`, `ajouterHypothese`, `modifierHypothese`, `supprimerHypothese` (confirmer et rejeter gardent leurs routes) |
| Document (étape 7 du chantier des documents) | `modifierDocument`, `lierChampDeDocument`, `delierChampDeDocument`, `laisserChampVide`, `autoriserDocument`, `retirerAutorisationDeDocument`, `produireALaCloture`, `retirerProductionALaCloture`, `supprimerDocument` ; depuis la vue « Documents » d'un module, `deposerGabarit` et `ajouterDocument` (l'approbation garde sa route) |

Aucune surface n'envoie les opérations génériques, ni celles de la création du projet et des éléments exportés (`creerApplication`, `exporter`), du cloisonnement d'une entité (`cloisonnerEntite`, `decloisonnerEntite`), des écrans nouveaux (`ajouterEcran`, faits dans l'éditeur de wf), des scénarios, des événements, abonnements, notifications, API et simulations, ni les opérations des types d'éléments (`job.planifier`…, la fiche d'un automatisme garde « Proposer un changement ») : l'assistant les propose, et l'analyste en décide dans la revue.

## Limites et suites

- Renommage limité aux entités, membres, rôles, règles et paramètres applicatifs ; à venir : transitions, écrans, fonctionnalités, événements, énumérations, modèles de notification, personas, rôles applicatifs. L'index « où est utilisé » lit déjà les transitions, les écrans et les fonctionnalités, sans les renommer.
- Les fichiers des parties à implémenter (`<module>/implementations/<cible>/rules.capaciteMax.js`…) ne sont pas dans l'espace (seuls les fichiers JSON le sont) : un renommage met à jour leur clé dans `provenance.json`, mais ni le nom du fichier ni son contenu. Il faut les renommer à part.
- Opérations typées pour les écrans, workflows, règles, scénarios, données, personas, droits, notifications, menus, authentification, événements, abonnements, API d'une fonctionnalité, simulations et éléments des types qui apportent leurs opérations (`job`, `service`), paramètres applicatifs et cloisonnement (entité, portée et condition d'un rôle), et la liste fermée de l'édition directe (entités, relations, contraintes, listes, cycles, circuits, rôles, rôles applicatifs, fonctionnalités, suppression d'un écran ou d'une règle, version d'un module du catalogue, exigences et hypothèses). Restent génériques, ou passent par l'assistant ([`conception-edition-directe.md`](conception-edition-directe.md), section 8) :
  - domaine : retirer une valeur d'énumération ou un état de cycle de vie (les codes vont au chantier 8) ; changer la clé métier `key` ; réordonner les valeurs d'une énumération ;
  - cycles et circuits : supprimer un cycle de vie ; réordonner les transitions ;
  - fonctionnalités et menus : supprimer une fonctionnalité ; modifier, supprimer ou réordonner une entrée ou un groupe de menu ;
  - modules et projet : supprimer un module ; retirer une dépendance ou un export ; modifier le libellé d'un module ou de l'application ;
  - besoin : supprimer une exigence ; modifier l'énoncé `statement` ; modifier ou supprimer une hypothèse ; lier une hypothèse ;
  - éléments typés : supprimer un `job` ou un `service` ;
  - événements et intégration : modifier ou supprimer un événement, un abonnement, une notification, une API ou une simulation ;
  - jeu d'essai et scénarios : supprimer un persona ; modifier ou supprimer un scénario ou une ligne de données.

  Les types sans `resumer` sont résumés propriété par propriété.
- La clé de structure d'un `for` est une donnée et ne suit aucun renommage ; les codes de niveau d'une portée sont des codes d'énumération du catalogue, que l'outillage ne renomme pas (chantier 8).
- Pas de renommage des événements, des services ni des éléments typés (nom de fichier) : il touche l'état persistant d'un minuteur et les variables d'un service (section 14.2 de [`conception-primitives.md`](conception-primitives.md)).
- Les résumés eux-mêmes ne disent pas si un changement sort du périmètre d'une demande, s'il a été ajouté par hypothèse ou s'il supprime : c'est la proposition de l'assistant qui le signale, ligne à ligne (`preparerProposition`, signalements « hors périmètre », « ajouté par hypothèse » et « suppression », [`assistant.md`](assistant.md)).
- La validation des éléments d'un type fourni par un module local reste lue sur le disque pour son validateur JavaScript.
- La mise en forme manuelle des fichiers réécrits est perdue.
