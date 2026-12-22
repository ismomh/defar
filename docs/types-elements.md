# Types d'éléments fournis par les modules

Section 5 de la spec : chaque élément d'une fonctionnalité a un type, défini par un JSON Schema et des outils fournis par un module. Le noyau de defar ne connaît que les projets, les modules, le domaine, les fonctionnalités, les rôles, les écrans, les événements et les **primitives d'exécution** (minuteurs, services, abonnements ; [`conception-primitives.md`](conception-primitives.md)) ; le reste (workflow, traitements planifiés, services externes aujourd'hui, rapports demain) est apporté par les modules du catalogue. Un type n'a pas de générateur : le socle d'une cible exécute le modèle résolu, et un type se traduit en primitives que tout socle sait exécuter.

## Déclarer un type (module fournisseur)

Dans `module.json`, rubrique `elementTypes` :

```json
"elementTypes": {
  "job": {
    "label": "Traitement planifié",
    "version": 1,
    "schema": "schemas/job.schema.json",
    "validator": "validators/job.js",
    "resolver": "resolvers/job.js",
    "operations": "operations/job.js",
    "migrations": { "2": "migrations/job-2.js" },
    "references": [
      { "motif": "/forEach/entity", "genre": "entite" },
      { "motif": "/forEach/filter", "genre": "regle", "entite": "@/forEach/entity" }
    ]
  }
}
```

- `schema` (obligatoire) : JSON Schema draft 2020-12 des éléments, relatif au dossier du module. Il peut référencer les définitions du noyau par leur `$id` (ex. `https://fabrique.local/schemas/domain/v1.json#/$defs/jsonLogic`) et utiliser le mot-clé d'annotation `message` pour un message métier. Son `$id` se termine par `v<version>.json`.
- `version` (facultatif, 1 par défaut) : version courante du type (voir « Version d'un type »).
- `validator` (facultatif) : module JavaScript qui vérifie les références des éléments vers le reste du module (voir plus bas).
- `resolver` (facultatif) : le **traducteur**, qui rend les primitives d'un élément (voir « Traducteur »). Sans traducteur, les éléments sont recopiés dans la rubrique `elements` du modèle résolu et requièrent une extension de socle.
- `operations` (facultatif) : opérations typées apportées à l'outillage (assistant, studio) et résumé en phrase des éléments (voir « Opérations et migrations »).
- `migrations` (facultatif) : `{ "<version atteinte>": "<module JS>" }`, à partir de 2.
- `references` (facultatif) : où les éléments font référence aux entités, membres, rôles et règles du module, pour que l'outillage puisse les renommer ; format décrit dans [`edition.md`](edition.md).
- `editor` : identifiant d'un éditeur graphique, sans effet aujourd'hui.
- `generators` : **obsolète** (décision du 8 décembre 2026). Toléré par le schéma, sans effet ; le validateur l'avertit (`generators-obsolete`) et il sera retiré.

`validator`, `resolver`, `operations` et `migrations` désignent du code exécuté par l'outillage : ils sont réservés aux modules du **catalogue** (`code-hors-catalogue` pour un module local) et leur chemin est relatif au dossier du module, sans `..` ni chemin absolu (le schéma le refuse ; le chargement le confine après `realpath`). Les opérations génériques de l'édition (`ajouter`, `remplacer`) n'écrivent pas `/elementTypes` d'un `module.json`. Un chemin qui sort du module (lien compris) ou un fichier introuvable donne `type-element-invalide` au chargement ; le code d'un module local n'est pas chargé. Le `$id` du schéma doit se terminer par `v<version>.json` (`type-element-invalide` sinon), et deux schémas différents ne peuvent pas porter le même `$id` dans un même chargement. D'un chargement à l'autre (studio, serveur MCP), le schéma d'un type local modifié sans changement de version remplace l'ancien dans l'instance Ajv partagée.

## Utiliser un type (module consommateur)

1. Déclarer la dépendance et l'usage du type dans `module.json` : `{ "module": "business-lifecycle", "uses": ["elementTypes.workflow"] }`.
2. Placer l'élément dans le dossier d'une fonctionnalité, sous un nom libre (`workflow.json` par convention), avec `"type": "workflow"`.

Le validateur considère comme élément typé tout fichier JSON d'une fonctionnalité autre que `feature.json` et les écrans. Le type est résolu parmi les dépendances du module : aucune → `type-element-inconnu`, plusieurs → `type-element-ambigu`. Il n'y a pas de champ `provider` : la dépendance déclarée suffit. Sans les métadonnées du catalogue, les éléments ne sont pas vérifiés.

## Contrat du validateur d'un type

Le module exporte par défaut une fonction `verifier(element, ctx)`, appelée après la validation de l'élément contre le schéma du type. Elle signale les problèmes par `ctx` et renvoie ce que l'élément déclare pour le reste du module.

Contexte `ctx` (les chemins sont des listes de segments dans l'élément, ex. `['transitions', 0, 'roles', 1]`) :

| Membre | Rôle |
|---|---|
| `fichier`, `module` | Fichier de l'élément, nom du module |
| `entite(nom)` | Définition d'une entité du module, ou `null` |
| `enumeration(nom)` | Codes d'une énumération du module, ou `null` |
| `verifierEntite(nom, chemin)` | Entité, ou `null` après avoir signalé `reference-inconnue` |
| `verifierMembre(entite, nom, chemin)` | Attribut ou relation existant ? (sinon `reference-inconnue`) |
| `verifierPersonne(entite, nom, chemin, { code, usage })` | Relation de l'entité (désignée par son nom) vers une seule personne, l'entité des utilisateurs (`auth.user`) ? `reference-inconnue` si le membre n'existe pas, `code` sinon, suivi de `usage` |
| `verifierRole(role, chemin)` | Rôle déclaré dans `roles.json` ? |
| `verifierExpression(entite, expr, chemin)` | Expression JSON Logic : opérateurs autorisés, variables existantes |
| `verifierRegle(ref, chemin, { usage, params, entity })` | Règle du module, de la plateforme ou exportée par une dépendance ; vérifie l'usage attendu, les noms de paramètres passés et, avec `entity`, que la règle porte sur cette entité (`entite-regle-incompatible`) |
| `verifierEvenement(nom, chemin, { entity })` | Événement du module émis par l'élément (déclaré dans events.json, de la même entité) ; consigne l'émission |
| `evenement(nom)` | Déclaration d'un événement du module (`events.json`), ou `null` |
| `lireFichier(chemin)` | Texte d'un fichier du module consommateur, chemin relatif à son dossier (le contrat d'un service) ; lève une exception si le fichier manque |
| `erreur(code, chemin, message)`, `avertissement(…)` | Anomalies propres au type |

`lireFichier` lit les **fichiers annexes** du module consommateur : les fichiers JSON du dossier du module hors des métadonnées (`module.json`, `domain.json`, `roles.json`, `events.json`, `notifications.json`, `features/`, `data/`, `implementations/`), lus une fois au chargement (`charge.annexes`). Les liens symboliques sont ignorés (un lien cassé, en boucle ou vers l'extérieur du module ne fait ni planter le chargement ni lire hors du module), ainsi que les dossiers et fichiers illisibles : un contrat qui y manquerait est signalé par le validateur du type (`contrat-illisible`). Les validateurs de `job` et `service` se passent de `evenement` et `lireFichier` s'ils manquent (contexte factice des tests).

Valeur de retour : `{ transitions?: [{ id, entity, chemin }], incomplet?: true }`. Les transitions déclarées servent au noyau pour vérifier les boutons des écrans (`transition`) et les API de type `transition` ; `incomplet` indique qu'elles n'ont pas pu être déterminées (le noyau s'abstient alors de conclure). Si la fonction lève une exception : `validateur-en-echec`.

Les validateurs sont du code exécuté par la plateforme : ils viennent du catalogue de l'organisation, versionné et relu comme le reste.

## Traducteur d'un type

Le traducteur fait d'un élément les **primitives** que les socles exécutent ; il ne s'exécute jamais dans une cible.

```js
// resolvers/job.js
export default function traduire(element, ctx) {
  return { timers: [{ id: ctx.id, module: ctx.module, feature: ctx.feature, label: element.label, schedule: …, emit: ctx.qualifier(element.emit) }] };
}
```

Contexte `ctx`, gelé :

| Membre | Rôle |
|---|---|
| `id` | Identifiant de l'élément : fonctionnalité qualifiée, puis nom du fichier sans `.json` (`conges:saisir-demandes/classement`), comme les workflows |
| `module`, `feature`, `fichier`, `version` | Module consommateur, fonctionnalité qualifiée (`conges:saisir-demandes`), fichier de l'élément, version du type |
| `qualifier(nom)` | Qualifie un nom du module consommateur (`DemandePerimee` → `conges:DemandePerimee`) ; un nom déjà préfixé est rendu tel quel |
| `qualifierRegle(ref)` | Idem pour une règle, en laissant sans préfixe les règles de la plateforme (`currentUser`, `roleMembers`) |
| `expression(expr)` | Qualifie les appels de règles et les rôles d'une expression JSON Logic |
| `domaine` | Domaine du module consommateur, gelé |
| `lireFichier(chemin)` | Texte d'un fichier du module consommateur (le contrat d'un service) : une convenance, pas une barrière |

Contrat : fonction **pure et synchrone** (même entrée, même sortie : ni `Date`, ni hasard, ni état gardé, ni réseau, ni disque hors de `lireFichier`) ; élément et contexte en lecture seule ; aucune dépendance hors du module fournisseur. Elle rend un objet dont les seules clés admises sont `timers`, `services` et `subscriptions`, conforme au document racine de [`schemas/primitives.schema.json`](../schemas/primitives.schema.json) : références déjà qualifiées ; un minuteur ou un abonnement a pour `id` `ctx.id` ou `ctx.id + "/…"`, un service `module:<fichier sans .json>`. Le traducteur ne produit ni `fingerprint` (minuteur), ni `config` (service), ni `origin` : la résolution les ajoute (`origin` : `{ type: "<module fournisseur>:<type>", version, element: ctx.id }`, plus `contract`, empreinte du fichier lu par `lireFichier`, pour un service). Il ne crée ni entité, ni attribut, ni droit, ni règle, ni écran, ni événement, ni notification, ni partie à implémenter : il cite ce que l'analyste a déclaré. Une exception levée fait échouer la traduction. **Synchrone** veut dire : pas de fonction `async`, aucune promesse rendue ; une promesse (ou tout objet doté d'une méthode `then`) est refusée par `traduction-invalide`, de même qu'une sortie qui n'est pas un objet simple (instance de `Map` ou de classe) ou pas du JSON (accesseur qui lève, `BigInt`, référence circulaire) : leur forme JSON serait `{}` ou une exception, et les primitives disparaîtraient sans bruit.

Vérifications du noyau, à la validation comme à la résolution (`traduireElement`, `src/primitives.js`) : le traducteur n'est appelé que sur un élément sans erreur ; appel sur une copie gelée en profondeur (`traduction-en-echec`), second appel avec un contexte neuf et comparaison en JSON canonique (`traduction-instable`), sortie validée par le schéma des primitives et identifiants contrôlés (`traduction-invalide`), références de la sortie contrôlées comme si l'analyste les avait écrites (les abonnements produits passent par les mêmes contrôles que ceux de `subscriptions.json`), anomalies rapportées sur le fichier de l'élément (voir [`validateur.md`](validateur.md), « Primitives d'exécution »). La résolution lève `ErreurResolution` sur le moindre de ces défauts.

## Version d'un type

- `version` est un entier ; il change quand un élément valide pour l'ancienne version ne l'est plus.
- L'élément porte sa version par son `$schema` (`…/job/v1.json`) ; sans `$schema`, version 1. Le `$id` du schéma du type se termine par `v<version>.json`.
- Un type n'a qu'une version courante : un élément d'une version antérieure est une erreur (`type-element-perime`), d'une version supérieure aussi (`type-element-version-inconnue`).
- `migrations` fait passer un élément de la version précédente à la version atteinte (fonction par défaut `migrer(element) → element`, pure) ; l'outillage les applique par une opération tracée (`migrerElements`), jamais à la résolution.
- Règle de publication du catalogue (non contrôlée) : une nouvelle version d'un type impose une version majeure du module.

## Opérations et migrations

Un type peut apporter à l'outillage ses **opérations typées** : l'analyste (ou l'assistant) crée et modifie ses éléments par elles, sans l'opération générique `ajouter`, et le studio les résume en une phrase. Chargement, contrôles et application : `src/operations-types.js` ; cas d'emploi : [`edition.md`](edition.md) et [`assistant.md`](assistant.md).

```js
// operations/job.js (planification)
export default {
  planifier: {
    label: 'Planifier un traitement',
    description: 'Crée un traitement planifié…',
    cree: true,                                   // l'opération crée l'élément (fonctionnalite exigée)
    parametres: { label: { type: 'string' }, periodicite: { … }, evenement: { type: 'string' }, pourChaque: { … } },
    obligatoires: ['label', 'periodicite', 'evenement'],
    appliquer(element, params, ctx) { return { type: 'job', label: params.label, … }; },
  },
  modifierPlanification: { … },
  resumer(job, ctx) { return 'Chaque nuit à 02:00 (heure de Dakar), pour chaque … : …'; },
};
```

- Export par défaut : un objet `{ <opération>: { label, description?, cree?, parametres, obligatoires?, appliquer }, resumer? }`. Nom d'opération en camelCase ; l'outillage la nomme **toujours** `<type>.<opération>` (`job.planifier`, `service.importerContrat`), quel que soit le contenu du catalogue : le nom court est résolu, à l'application, par la dépendance déclarée du module visé (dans l'état cumulé de la proposition), comme le type d'un élément. `<module>:<type>.<opération>` (`planification:job.planifier`) est accepté en plus, pour lever une ambiguïté ; quand deux modules du catalogue fournissent un type du même nom, l'assistant se voit offrir le nom court et les deux noms qualifiés. Refus : `operation-ambigue` si le module visé déclare lui-même les deux fournisseurs ; `module-du-type-non-declare` s'il n'en déclare aucun (ou si le nom qualifié désigne un module qu'il ne déclare pas). Ajouter au catalogue un module que le projet n'utilise pas ne renomme donc aucune opération (relecture de l'étape 8).
- Paramètres : JSON Schema des seuls paramètres propres à l'opération ; le noyau y ajoute `module` et `element` (nom du fichier sans `.json`, en kebab-case) et, si `cree`, `fonctionnalite`. Ils sont contrôlés avant l'appel (`parametres-invalides`). Au chargement de la table, le schéma des paramètres de chaque opération est compilé : une opération dont les paramètres ne sont pas du JSON Schema, ou redéfinissent `op`, `module`, `element`, `fonctionnalite`, `pourquoi` ou `hypothese`, est **écartée** avec une anomalie de la table (« paramètres invalides »), comme une opération mal formée ; le schéma de l'outil `proposer`, qui part tel quel vers l'API et le serveur MCP, reste ainsi compilable quel que soit le module du catalogue fautif.
- `appliquer(element, params, ctx)` : **pure et synchrone**, comme un traducteur ; `element` vaut `null` à la création, sinon l'élément actuel ; arguments et contexte gelés. Elle rend l'élément, ou `{ element, fichiers?, compteRendu? }` : `fichiers` (`{ "<chemin relatif au module>": document }`) ne peut contenir que des fichiers annexes du module **cités par l'élément** (le contrat d'un service ; `fichier-hors-element` sinon, et jamais `module.json`, `domain.json`, `roles.json`, `events.json`, `notifications.json`, ni `features/`, `data/`, `implementations/`) et jamais le fichier d'un autre élément : un fichier cité par un autre fichier des fonctionnalités du module, ou déjà présent sans être cité par la version précédente de l'élément traité (toujours, à la création), est refusé (`fichier-d-un-autre-element`) ; `compteRendu` est une liste de phrases pour l'analyste (ce que l'import a retiré ou converti). Un refus passe par `ctx.erreur(code, message)` : le code (kebab-case) est repris par l'`ErreurEdition` ; toute autre exception donne `operation-de-type-en-echec`.
- Contexte `ctx` : `module`, `fonctionnalite`, `element`, `type`, `version`, `schema` ; lectures gelées du module consommateur : `domaine`, `evenements` (`events.json`), `regles` (règles de toutes ses fonctionnalités), `fuseau` (`app.locale.timezone`) ; `lireFichier(chemin)` (fichier annexe du module, état courant de la proposition), `lireDocument(texte)` (JSON ou YAML, lecteur restreint de l'outillage, `src/yaml.js`), `empreinte(valeur)`, `erreur(code, message)`.
- Contrôles du noyau sur le résultat : objet JSON du bon `type`, `$schema` de la version courante posé s'il manque, conformité au **schéma du type** (`resultat-de-type-invalide`). Le validateur du type et le traducteur passent ensuite, avec tout le projet, par la validation globale de la proposition.
- Refus du noyau avant l'appel : `module-inconnu`, `nom-invalide`, `nom-reserve` (`feature`, `rules`, `scenarios`, `subscriptions`, `workflow` : fichiers réservés d'une fonctionnalité), `operation-ambigue`, `module-du-type-non-declare` (le module fournisseur n'est pas déclaré dans `app.json` et dans `dependsOn` du module, dans l'état cumulé de la proposition ; le message nomme l'opération qui le déclare : `activerCapacite` pour une capacité que le manifeste ne déclare pas, `ajouterDependance` sinon, voir [`edition.md`](edition.md), « Capacités »), `element-existant` (création : un élément de ce nom dans le module, ou tout fichier de ce nom dans la fonctionnalité), `fonctionnalite-inconnue`, `element-inexistant`, `element-d-un-autre-type`, `element-perime` (élément d'une version antérieure : le migrer d'abord).
- `resumer(element, ctx)` (facultatif) : la phrase du studio et des résumés de changements. Même contexte (sans `fonctionnalite`), plus `reactions(evenement)` (les réactions des abonnements du module à cet événement, déjà en phrases à l'infinitif, chaînes `callService` comprises) et `dureeAvantEchec(tentatives)` (« environ cinq heures »). Une valeur qui n'est pas une chaîne non vide : pas de phrase ; une exception : « (résumé indisponible : <message>) » à la place de la phrase, le reste du résumé est gardé.

**Disponibles, pas déclarés.** La table des opérations est celle de tous les modules du dossier du catalogue, déclarés ou non par le projet ; elle est chargée (import du code), puis lue sans attente. Elle est **rechargée** quand le catalogue change : chaque chargement (les sessions de l'assistant et du studio l'attendent avant de proposer, d'accepter ou de jouer des scénarios) relit les `module.json` et la taille et la date des fichiers de schéma, d'opérations et de migrations qu'ils désignent, et reconstruit la table si cette signature a changé (le code modifié est réimporté) : une nouvelle version d'un type se migre sans redémarrer le studio ni le serveur MCP. Le schéma offert à l'assistant n'est donc pas filtré par le projet, et c'est l'application qui échoue sur un module non déclaré : une proposition peut déclarer la dépendance puis utiliser l'opération, ligne après ligne. Le chantier des capacités ([`conception-capacites.md`](conception-capacites.md), décision 6) ne changera que l'opération nommée par le refus.

**Pureté vérifiée.** Une proposition est appliquée ligne à ligne (résumés) puis d'un coup (validation) : si les deux états diffèrent, elle est refusée (`operation-non-deterministe`). Son empreinte après application est enregistrée ; à l'acceptation, l'état réappliqué doit lui être identique (pour une partie des lignes : identique à deux applications), sinon rien n'est écrit (`operation-non-deterministe`). Ce qui est écrit est ce que l'analyste a relu.

**Migrations.** `migrations: { "2": "migrations/job-2.js" }` : chaque module exporte par défaut `migrer(element) → element`, pure, qui fait passer un élément de la version précédente à la version atteinte. L'opération tracée `migrerElements { module, type }` les enchaîne pour tous les éléments périmés de ce type dans le module, pose le `$schema` de la version courante et contrôle le résultat par le schéma du type. Codes : `type-inconnu`, `module-du-type-non-declare`, `migration-manquante` (une version intermédiaire n'a pas de migration), `migration-en-echec` (exception, résultat qui n'est pas un objet, ou non conforme), `aucun-element-a-migrer`. La résolution n'applique jamais de migration : un élément périmé reste `type-element-perime` tant qu'il n'est pas migré.

Les opérations de `job` et de `service` sont décrites avec leur type ci-dessous.

## Le type `workflow` (business-lifecycle)

Exemple : `examples/catalogue/business-lifecycle/` (schéma et validateur) et `examples/gestion-salles/modules/reservations/features/reserver-salle/workflow.json`.

- Machine à états sur une entité : `stateField` (attribut `enum` dont les valeurs sont les états), `initial`, `final`.
- Transitions : `id`, `from` (un ou plusieurs états), `to`, `roles` (rôles du module), `when` (JSON Logic), `requires` (attributs à renseigner), `approval`, `onComplete` (`notify`, `set`, `emit`), `system` (transition réservée au système : refusée à tout utilisateur, franchie seulement par la réaction `transition` d'un abonnement ; exclut `roles` ; requiert la capacité `systemTransitions/1`).
- Version du type : 1 (`elementTypes.workflow.version`, `$id` en `v1.json`). Le workflow n'a pas encore de traducteur : sa résolution reste dans le noyau (rubrique `workflows`).
- Circuits d'approbation : `mode` (`sequential`, `parallel`), `quorum` (`all`, `any`), `delegation` (`true` ou `{ role }`), étapes avec approbateur (`role`, `user` ou `rule` de type `approver`), `when`, `timeout` ISO 8601, `onTimeout` (`remind`, `escalate` + `escalateTo`).

Vérifications du validateur du type :

| Code | Vérification |
|---|---|
| `reference-inconnue` | Entité, attribut d'état, rôles, attributs requis, circuit d'approbation, attributs mis à jour, variables des conditions |
| `champ-etat-invalide` | L'attribut d'état est de type `enum` |
| `etat-inconnu` | États initial, finaux, de départ et d'arrivée sont des valeurs de l'énumération |
| `transition-depuis-etat-final` | Aucune transition ne part d'un état final |
| `transition-en-double` | Identifiants de transition uniques (aussi entre workflows, vérifié par le noyau) |
| `regle-non-exportee`, `dependance-non-declaree` | Règle d'approbateur exportée par une dépendance déclarée |
| `etat-inatteignable` ⚠, `etat-sans-issue` ⚠ | Tous les états sont atteignables depuis l'état initial ; un état non final a une issue |
| `etat-initial-incoherent` ⚠ | L'état initial est la valeur par défaut de l'attribut d'état |
| `circuit-inutilise` ⚠ | Chaque circuit d'approbation sert à une transition |

Pas encore vérifié : les modèles de notification. Les `emit` sont vérifiés par le noyau (`verifierEvenement`).

## Le type `job` (planification)

Exemple : `examples/catalogue/planification/` (schéma, validateur, traducteur). Un traitement planifié émet un événement du module à chaque échéance, une fois, ou une fois par enregistrement retenu par une règle `filter` ; les abonnements font le reste ([`conception-primitives.md`](conception-primitives.md), section 7).

```json
{
  "$schema": "https://fabrique.local/catalogue/planification/schemas/job/v1.json",
  "type": "job",
  "label": "Classer les brouillons périmés",
  "schedule": { "daily": "02:00" },
  "emit": "DemandePerimee",
  "forEach": { "entity": "DemandeConge", "filter": "brouillonsPerimes" }
}
```

- `schedule` : une seule clé parmi `daily` (`"HH:MM"`), `weekly` (`{ "day": "monday"…"sunday", "at" }`), `monthly` (`{ "day": 1…28 | "last", "at" }`), `every` (`PT5M`, `PT10M`, `PT15M`, `PT20M`, `PT30M`, `PT1H`, `PT2H`, `PT3H`, `PT4H`, `PT6H`, `PT8H`, `PT12H`). Heures locales, dans `app.locale.timezone`. Le vocabulaire est fermé par le schéma : une périodicité hors liste est une anomalie `schema`.
- `label` obligatoire ; `emit` : événement du module, sans préfixe ; `forEach` facultatif : entité du module et règle `filter` de cette entité.
- Nom du fichier en kebab-case : il identifie le minuteur et la clé de son état persistant.
- Traduction : un minuteur (`timers`), périodicité résolue en `{ frequency: daily | weekly | monthly | interval, at?, day?, every? }` (jour de semaine 1 = lundi à 7, dernier jour du mois −1).

| Code | Vérification du validateur |
|---|---|
| `nom-d-element-invalide` | Nom du fichier en kebab-case |
| `evenement-inconnu` | Événement émis déclaré dans `events.json` (code du noyau, comme pour l'`emit` d'un workflow) |
| `evenement-de-minuteur-invalide` | Avec `forEach`, l'événement a l'entité de `forEach` ; sans `forEach`, il n'a pas d'entité |
| `reference-inconnue`, `usage-regle-incompatible`, `entite-regle-incompatible` | Entité de `forEach` ; règle `filter` de cette entité |

Opérations (`operations/job.js`) : `job.planifier` (crée ; `label`, `description`, `periodicite` au vocabulaire de `schedule`, `evenement`, `pourChaque { entite, filtre }`) et `job.modifierPlanification` (`changements` : les mêmes clés, `pourChaque: null` le retire). Refus : `evenement-inconnu` (à déclarer par `ajouterEvenement`), `entite-inconnue`, `regle-inconnue` (règle absente, pas `filter` ou d'une autre entité), `evenement-incoherent` (entité de l'événement contraire à `pourChaque`). Phrase (section 9.4 de la conception) : « Chaque nuit à 02:00 (heure de Dakar), pour chaque demande de congé parmi les brouillons périmés : classer la demande sans suite. » ; l'échéance est dite en clair (`phraseHoraire`, exportée), puis les réactions des abonnements à l'événement émis.

## Le type `service` (integrations)

Exemple : `examples/catalogue/integrations/` (schéma, validateur, traducteur, `lib/contrat.js` partagé). Un service externe est appelé par la réaction `callService` d'un abonnement ([`conception-primitives.md`](conception-primitives.md), section 8).

```json
{
  "$schema": "https://fabrique.local/catalogue/integrations/schemas/service/v1.json",
  "type": "service",
  "label": "SIRH de la direction",
  "contract": "contracts/sirh.openapi.json",
  "timeout": "PT10S",
  "retries": 5
}
```

- `contract` (obligatoire) : contrat OpenAPI 3.1 réduit, en JSON, relatif au dossier du module consommateur ; `auth` : surcharge de l'authentification tirée du contrat (`none`, `bearer`, `basic`, `oauth2ClientCredentials`, `{ "apiKey": "<en-tête>" }`, en-tête hors de la liste réservée) ; `timeout` de `PT1S` à `PT60S` (`PT10S` par défaut) ; `retries` de 0 à 20 (5 par défaut). Pas de `name` : le nom du service est celui du fichier, en kebab-case.
- Sous-ensemble du contrat : opérations `get`, `put`, `post`, `delete`, `patch` désignées par leur `operationId` ; paramètres de chemin et de requête décrits par `schema` (sérialisation par défaut) ; corps `application/json` de type `object` ; réponse retenue = plus petit code `2xx` déclaré, `application/json` ou sans corps. Schémas : `type`, `properties`, `required`, `additionalProperties`, `enum`, `items`, `format` (`date`, `date-time`), `minimum`, `maximum`, `minLength`, `maxLength`, `pattern` (sous-ensemble sans retour arrière : au plus un quantificateur variable par alternative, et une alternative qui en a un commence par `^`), `$ref` vers `#/components/schemas` (non cyclique ; forme normalisée bornée à 10 000 schémas et 32 niveaux d'imbrication), annotations ; les `$ref` vers `components/parameters`, `requestBodies` et `responses` sont suivis ; `x-…`, `example` et `$comment` sont écartés.
- Authentification tirée du contrat (`components.securitySchemes` et exigences `security` des opérations) : `http bearer`, `http basic`, `apiKey` en en-tête, `oauth2` `clientCredentials` (son `tokenUrl` sert de valeur par défaut) ; aucune exigence → `none`.
- Traduction : un service (`services`), opérations normalisées (`method`, `path`, `pathParams`, `queryParams`, `body`, `response`) sans `$ref`.

| Code | Vérification du validateur |
|---|---|
| `nom-d-element-invalide` | Nom du fichier en kebab-case |
| `contrat-illisible` | Contrat présent, JSON lisible, document OpenAPI (`openapi`, `paths`) |
| `contrat-hors-sous-ensemble` | Version 3.1 ; opérations, paramètres, corps, réponses et schémas dans le sous-ensemble ; au moins une opération utilisable |
| `operation-sans-identifiant` ⚠ | Chaque opération a un `operationId` (sinon elle est ignorée) |
| `authentification-indeterminee` | Sans `auth`, l'authentification se déduit du contrat (une seule exigence, schéma pris en charge) |
| `auth-incoherente` ⚠ | `auth` ne contredit pas le contrat |

Opérations (`operations/service.js`, import dans `lib/import.js`) :

- `service.declarerService` (crée ; `label`, `description`, `contrat`, `operations`, `delai`, `tentatives`, `auth`) : écrit l'élément et le contrat réduit `contracts/<élément>.openapi.json` ;
- `service.importerContrat` (`contrat`, `operations`) : remplace le contrat réduit d'un service existant, qui garde son nom et ses réglages ;
- `service.modifierService` (`changements` : label, description, delai, tentatives ; `null` revient au défaut) : change les réglages d'un service, sans toucher à son contrat ;
- `service.choisirOperations` (`operations`) : réduit le contrat actuel à certaines de ses opérations.

`contrat` est le texte publié par le fournisseur, tel quel : OpenAPI 3.0 ou 3.1, JSON ou YAML (lecteur restreint : un seul document, mappings et séquences en bloc ou en ligne, scalaires simples et blocs `|` `>`, sans ancres ni étiquettes). L'import garde les seules opérations choisies, retire `x-…`, `example(s)`, `tags`, `servers`, `externalDocs`, convertit `nullable` et les bornes exclusives de 3.0, aplatit `allOf`, élague les composants et schémas de sécurité inutilisés, passe en 3.1, met en `info.description` « Contrat réduit : seule l'opération utilisée par l'application est gardée. » et garde la trace du contrat d'origine dans `x-defar-original` (`empreinte` du texte reçu, version `openapi`). Le résultat est contrôlé par le même sous-ensemble que le validateur. Refus : `contrat-illisible`, `operation-inconnue` (operationId absent du contrat), `contrat-hors-sous-ensemble` (dont `oneOf`/`anyOf`, avec un message métier). Le compte rendu de l'import (ce qui a été retiré ou converti) accompagne le changement. Phrase : « Service externe « SIRH de la direction » : l'application lui demande de déclarer une absence ; un appel qui échoue est retenté 5 fois, environ cinq heures, avant l'échec définitif. »

`service-en-double` (même nom de fichier dans deux fonctionnalités du module) et la vérification des réactions `callService` contre les services traduits relèvent du noyau ([`validateur.md`](validateur.md), « Primitives d'exécution »).
