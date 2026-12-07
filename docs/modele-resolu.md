# Modèle résolu (`defar-modele/1`)

Le modèle résolu est un **document JSON unique**, déduit d'un projet valide, où tout est explicite : références qualifiées, valeurs par défaut posées, formes courtes développées, modules du catalogue fondus avec les modules locaux, règles et workflows rattachés à leurs entités. C'est lui, et lui seul, qu'exécutent le moteur de référence (`src/execution/`, voir [`execution.md`](execution.md)), le générateur de maquettes et les cibles : aucun d'eux ne relit les fichiers du projet.

Un développeur de cible (Java, mobile…) lit ce document pour savoir **quoi** exécuter ; le comportement attendu est décrit dans [`execution.md`](execution.md) et l'API dans [`contrat-api.md`](contrat-api.md).

Code : `src/resolution.js` (`resoudreProjet`). Les extraits ci-dessous sont tirés du projet `examples/gestion-salles` (sauf mention contraire) et sont reproductibles par :

```
npm run resoudre -- examples/gestion-salles --catalogue examples/catalogue --sortie /tmp/gs
```

## Production

```
npm run resoudre -- <projet> [--catalogue <dossier>] [--sortie <dossier>] [--sans-essai]
```

- Le projet est d'abord chargé et validé (`verifierProjet`) ; s'il est invalide, rien n'est écrit (code de sortie 1).
- Sans `--sortie`, le modèle est écrit sur la sortie standard. Avec `--sortie`, deux fichiers sont écrits : `modele.json` (l'application) et `essai.json` (le **jeu d'essai** : horloge, personas, données d'essai, scénarios), sauf `--sans-essai`.
- Un module du catalogue cité par `app.json` doit être disponible (`--catalogue`), sinon la résolution échoue (`ErreurResolution`).

En programme : `resoudreProjet(projet)` rend `{ modele, essai }`. Le jeu d'essai **ne fait pas partie** de l'application livrée ; sa forme est décrite dans [`scenarios.md`](scenarios.md).

Le modèle résolu décrit **un état**, pas un historique : il ne dit pas qu'une entité ou un attribut a été renommé. Une cible qui migre une base de production d'une version à la suivante lit cette information à côté, dans la **trace des renommages** (`defar-renommages/1`, `src/fabrication/renommages.js`) recueillie dans les propositions acceptées du projet ; `defar-modele/1` n'a pas changé pour cela (voir [`cibles/spring-react.md`](cibles/spring-react.md#renommages)).

## Principes communs

- **Références qualifiées.** Tout élément d'un module se désigne par `module:nom` (`reservations:Reservation`, `reservations:reservation-list`, `reservations:pasDeChevauchement`). Les exceptions sont listées ici, et nulle part ailleurs :
  - les règles de la plateforme (`currentUser`, `roleMembers`) restent **sans préfixe** ;
  - les modèles de notification intégrés (`approval-requested`, `approval-reminder`) restent sans préfixe ;
  - un workflow s'identifie par `<fonctionnalité qualifiée>/<nom du fichier sans .json>` (`reservations:reserver-salle/workflow`) ;
  - une transition, un circuit d'approbation, un attribut, un rôle applicatif ou un état se désignent par leur nom court, dans le contexte de leur entité, de leur workflow ou du manifeste ;
  - l'approbateur `{ "user": … }` d'un circuit est un identifiant de connexion, recopié tel quel.
- **Qualification des noms.** Un nom sans `:` écrit dans un module est préfixé par ce module. Pour une règle, un nom sans préfixe désigne d'abord une règle du module ; s'il n'y en a pas et que c'est une règle de la plateforme, il reste sans préfixe.
- **Absence = non déclaré.** Les propriétés non renseignées sont **absentes** (et non `null`), sauf là où ce document indique une valeur par défaut explicite (`null`, `[]`, `false`). `required` et `readOnly` n'apparaissent que s'ils sont vrais.
- **Libellés par défaut.** Un membre, une règle ou une transition sans libellé reçoit un libellé déduit de son nom : `nomComplet` → « Nom complet » (`libelleParDefaut`).
- L'ordre des clés n'est pas significatif ; l'ordre des tableaux l'est (transitions, étapes, contenu des écrans, actions).

### Expressions

Les expressions (JSON Logic + bibliothèque d'opérateurs, [`expressions.md`](expressions.md)) sont recopiées telles quelles, avec deux réécritures :

- `{ "rule": "nom" }` et `{ "rule": ["nom", { paramètres }] }` : la règle est qualifiée ; chaque paramètre est lui-même une expression **sauf s'il est une chaîne**, qui reste un nom (champ, rôle) : c'est le cas du paramètre `field` de `currentUser`. Le paramètre `role` de `roleMembers` est qualifié par le module (`"role": "reservations:gestionnaire"`).
- `{ "hasRole": "gestionnaire" }` : le rôle est qualifié (`reservations:gestionnaire`).

Le même traitement s'applique aux paramètres `with` d'une règle d'appel, d'un filtre de rôle et d'un approbateur par règle. **Conséquence pour une cible** : une valeur de paramètre qui est une chaîne se transmet telle quelle ; toute autre valeur s'évalue sur l'enregistrement courant avant l'appel.

## Rubriques

| Rubrique | Forme | Contenu |
|---|---|---|
| `format` | chaîne | `"defar-modele/1"` |
| `app` | objet | identité, langue, fuseau, authentification |
| `modules` | `{ nom: … }` | modules de l'application (locaux et du catalogue) |
| `roles` | `{ nom: … }` | rôles **applicatifs** (`app.json`) |
| `menu` | tableau | groupes du menu, entrées développées |
| `enums` | `{ "module:Nom": … }` | énumérations |
| `entities` | `{ "module:Nom": … }` | entités, leurs membres, contraintes, validations, workflows |
| `rules` | `{ réf: … }` | règles nommées (plateforme et modules) |
| `moduleRoles` | `{ "module:nom": … }` | rôles de module : fonctionnalités et droits sur les entités |
| `features` | `{ "module:nom": … }` | fonctionnalités : écrans, menu, API déclarées |
| `screens` | `{ "module:id": … }` | écrans, contenu wf conservé |
| `workflows` | tableau | workflows (type `workflow` de `business-lifecycle`), circuits d'approbation compris |
| `events` | `{ "module:Nom": … }` | événements |
| `subscriptions` | tableau | abonnements et leurs réactions |
| `notifications` | `{ réf: … }` | modèles de notification (intégrés et des modules) |
| `elements` | tableau | autres éléments typés, recopiés tels quels |
| `seed` | tableau | données de référence (`kind: "seed"`) |
| `toImplement` | tableau | parties « à implémenter » |

Il n'y a pas de rubrique `approvals` (les circuits vivent dans leur workflow) ni de rubrique `implementations` : les implémentations ne font pas partie du modèle, elles sont lues sur le disque par la cible (voir [`execution.md`](execution.md#parties-à-implémenter)) et reliées par l'`element` de chaque partie de `toImplement`.

### `app`

```json
{
  "name": "gestion-salles",
  "label": "Gestion des salles",
  "version": "0.1.0",
  "locale": { "language": "fr", "timezone": "Africa/Dakar", "currency": "XOF" },
  "designSystem": { "theme": "institutionnel", "primaryColor": "#0B3D6E" },
  "target": { "generator": "spring-react", "generatorVersion": "1.x", "options": { "basePackage": "org.exemple.salles", "packaging": "jar" } },
  "auth": { "provider": "keycloak", "user": { "entity": "rh-socle:Agent", "login": "matricule", "email": "email" } }
}
```

- `locale` : celle du manifeste, complétée par `language: "fr"` et `timezone: "UTC"` si absents. Le fuseau est celui de toute l'application (dates du jour, dates-heures sans décalage, rendu des notifications).
- `designSystem` : `{}` par défaut.
- `auth.provider` et `auth.user` valent `null` s'ils ne sont pas déclarés ; `auth.rolesClaim` n'apparaît que s'il est déclaré. `auth.user.entity` est déjà qualifiée dans le manifeste ; `auth.user.login` est l'attribut qui porte l'identifiant de connexion. `auth.user` est recopié tel quel du manifeste : il peut porter `claim`, la revendication du jeton qui porte l'identifiant de connexion en production (`preferred_username` à défaut, [`contrat-api.md`](contrat-api.md), « Authentification »).
- Les rubriques `modules`, `customizations`, `roles`, `menu` et `delivery` du manifeste ne sont **pas** recopiées dans `app` : elles sont consommées par la résolution (rubriques `modules`, `roles`, `menu`, masquage).

### `modules`

```json
{
  "reservations": { "name": "reservations", "label": "Réservations", "version": "0.1.0", "origin": "local" },
  "rh-socle": { "name": "rh-socle", "label": "Socle RH", "description": "Module du catalogue : …", "version": "1.4.2", "origin": "catalog" }
}
```

`origin` : `local` ou `catalog`. `label` vaut le nom du module à défaut.

### Masquage (`customizations.hide`)

Les éléments masqués par le manifeste (`"rh-socle": { "hide": ["screens.agent-carriere"] }`) **n'existent pas** dans le modèle résolu :

- `features.<nom>` : la fonctionnalité entière disparaît, avec ses règles, écrans, workflows, abonnements et API ;
- `screens.<id>` : l'écran disparaît, ainsi que les entrées de menu qui y mènent ; sa fonctionnalité reste (avec `screens: []` s'il était le seul).

Les listes `features` des rôles de module ne citent pas les fonctionnalités masquées : elles en sont retirées.

### `roles` (rôles applicatifs)

```json
{
  "agent": { "name": "agent", "label": "Agent", "includes": ["reservations:demandeur"] },
  "gestionnaire-salles": { "name": "gestionnaire-salles", "label": "Gestionnaire des salles", "includes": ["reservations:gestionnaire", "rh-socle:lecteur"] }
}
```

Ce sont les rôles portés par le jeton (ou par un persona). `includes` liste les rôles de module qu'ils donnent : les droits d'un utilisateur sont **l'union** de ces rôles de module.

### `menu`

```json
[
  { "group": "Réservations", "items": [
    { "id": "reservations:mes-reservations", "label": "Mes réservations", "icon": "calendar", "category": "Réservations",
      "screen": "reservations:reservation-list", "feature": "reservations:reserver-salle" }
  ] }
]
```

Chaque groupe du manifeste est développé : `items` (références d'entrées) ou `from` (toutes les entrées des fonctionnalités d'un module) devient la liste des entrées complètes, prises dans les `menu` des fonctionnalités. Une référence qui ne mène à rien (entrée masquée) est omise ; un groupe vide est omis.

### `enums`

```json
{ "reservations:StatutReservation": { "label": "Statut d'une réservation", "values": [ { "code": "BROUILLON", "label": "Brouillon" }, { "code": "SOUMISE", "label": "Soumise" } ] } }
```

Une énumération écrite en forme courte (tableau de codes) devient `{ label: libellé par défaut, values: [{ code, label: code }] }`.

### `entities`

```json
"reservations:Reservation": {
  "module": "reservations", "name": "Reservation",
  "label": { "singular": "Réservation", "plural": "Réservations" },
  "display": "objet", "key": null, "referenceList": false,
  "behaviors": { "audit": true, "softDelete": true, "optimisticLock": true, "history": false },
  "members": { … },
  "constraints": [
    { "rule": "after", "field": "fin", "than": "debut", "message": "La fin doit être après le début" },
    { "rule": "requiredIf", "field": "commentaire", "when": { "==": [{ "var": "statut" }, "REJETEE"] }, "message": "Un commentaire est obligatoire en cas de rejet" }
  ],
  "validations": ["reservations:pasDeChevauchement"],
  "workflows": ["reservations:reserver-salle/workflow"]
}
```

- `display` (attribut qui donne `_display`) et `key` (clé métier : attribut `text`, `integer` ou `date`, comparé sous sa forme canonique) valent `null` s'ils ne sont pas déclarés. `referenceList` est un booléen.
- `behaviors` : `audit`, `softDelete`, `optimisticLock` **vrais par défaut**, `history` faux par défaut ; ce que déclare l'entité l'emporte.
- `constraints` : recopiées, `expr` et `when` réécrites comme toute expression.
- `validations` (**ajout de la résolution**) : les règles de `usage: "validation"` dont l'`entity` est cette entité, quel que soit le module qui les déclare. Elles s'appliquent d'office à chaque écriture.
- `workflows` (**ajout**) : identifiants des workflows de l'entité.

#### `members`

Attributs et relations partagent un même espace de noms, `members` ; `kind` les distingue.

Attribut :

```json
"duree": {
  "kind": "attribute", "type": "decimal", "name": "duree", "label": "Durée (heures)",
  "computed": { "expr": { "hoursBetween": [{ "var": "debut" }, { "var": "fin" }] }, "description": "Durée en heures entre début et fin" }
},
"statut": {
  "kind": "attribute", "type": "enum", "name": "statut", "label": "Statut",
  "readOnly": true, "default": "BROUILLON", "enum": "reservations:StatutReservation", "state": true
}
```

- Toujours : `kind`, `type`, `name`, `label`. Selon le cas : `description`, `help`, `required: true`, `readOnly: true`, `default`, et les options du type **recopiées telles quelles** (`maxLength`, `min`, `max`, `pattern`, `notInPast`, `unique`, `scale`, `precision`, `currency`, `multiline`, `accept`, `maxSize`…).
- `enum` : qualifié.
- `default` : une valeur, ou `{ "expr": … }` pour une valeur par défaut calculée.
- `computed` : `{ expr, description? }`, ou `{ toImplement: true, element, description }` (la partie figure aussi dans `toImplement`).
- `state: true` (**ajout**) : l'attribut porte l'état d'un workflow (`stateField`).

Relation :

```json
"salle": { "kind": "relation", "relation": "manyToOne", "target": "reservations:Salle", "name": "salle", "label": "Salle", "required": true, "inverse": "reservations" },
"demandeur": { "kind": "relation", "relation": "manyToOne", "target": "rh-socle:Agent", "name": "demandeur", "label": "Demandeur",
               "required": true, "readOnly": true, "default": { "expr": { "currentUser": [] } } }
```

- `relation` : `manyToOne`, `oneToOne`, `oneToMany`, `manyToMany` ; `target` qualifiée ; selon le cas `composition: true`, `inverse`, `default: { expr }`.
- **Attribut `reference` → relation.** Un attribut de type `reference` devient une relation `manyToOne` marquée `reference: true` (même stockage, même forme d'API qu'une `manyToOne`) :

```json
"type": { "kind": "relation", "relation": "manyToOne", "target": "reservations:TypeSalle", "reference": true, "name": "type", "label": "Type", "required": true }
```

- **Lien caché.** Une relation `oneToMany` **sans inverse déclarée** reçoit un lien technique sur l'entité cible, nommé `_<Entité>_<relation>`, et la relation pointe vers lui par `inverse`. Exemple tiré de `examples/suivi-achats` (composition `lignes` de `DemandeAchat`) :

```json
"achats:DemandeAchat" … "lignes": { "kind": "relation", "relation": "oneToMany", "target": "achats:LigneDemande", "name": "lignes", "label": "Lignes", "composition": true, "inverse": "_DemandeAchat_lignes" }
"achats:LigneDemande" … "_DemandeAchat_lignes": { "kind": "relation", "relation": "manyToOne", "target": "achats:DemandeAchat", "name": "_DemandeAchat_lignes", "label": "Demande d'achat", "hidden": true, "inverse": "lignes" }
```

  Un membre `hidden` est stocké (c'est la clé étrangère vers le parent) mais n'est jamais servi par l'API, ni accepté en écriture, ni cité dans les métadonnées.

- **Côté porteur.** La résolution n'indique pas quel côté d'une relation porte les identifiants ; la règle est : `manyToOne` porte, `oneToMany` ne porte pas ; pour `oneToOne` et `manyToMany`, le côté sans `inverse` porte, et si les deux côtés sont déclarés, celui dont `"<entité>.<relation>"` est le plus petit dans l'ordre lexicographique (`porteLaRelation` dans `src/execution/moteur.js`). `<entité>` est la référence **qualifiée** de l'entité (`"achats:DemandeAchat.lignes"`), et l'ordre est celui des unités de code UTF-16, sans collation (`<` de JavaScript, `String.compareTo` de Java, `string.CompareOrdinal` de .NET).

### `rules`

Règles de la plateforme (toujours présentes, sans préfixe) :

```json
"currentUser": { "name": "currentUser", "platform": true, "usage": "filter", "description": "Le champ désigne l'utilisateur connecté.",
                 "params": { "field": { "required": true, "field": true, "description": "…" } }, "kind": "platform" },
"roleMembers": { "name": "roleMembers", "platform": true, "usage": "approver", "description": "Les utilisateurs qui ont un rôle du module.",
                 "params": { "role": { "required": true, "description": "Rôle du module" } }, "kind": "platform" }
```

Règles des modules : `module`, `name`, `feature`, `usage`, `entity` (qualifiée, ou `null`), `label`, et selon le cas `description`, `message`, `params`, `source`. `kind` dit comment l'évaluer :

```json
"reservations:capaciteMax": { …, "usage": "condition", "kind": "expr", "expr": { "<=": [{ "var": "participants" }, { "var": "salle.capacite" }] } },
"reservations:mesReservations": { …, "usage": "filter", "kind": "call", "rule": "currentUser", "with": { "field": "demandeur" } },
"reservations:chefDuDemandeur": { …, "usage": "approver", "kind": "call", "rule": "rh-socle:managerOf", "with": { "of": { "var": "demandeur" } } },
"reservations:pasDeChevauchement": { …, "usage": "validation", "kind": "toImplement", "element": "reservations:rules.pasDeChevauchement",
                                     "message": "La salle est déjà réservée sur ce créneau" }
```

| `kind` | Évaluation |
|---|---|
| `platform` | règle fournie par toute cible (`currentUser`, `roleMembers`) |
| `expr` | expression `expr` évaluée sur l'enregistrement, paramètres accessibles |
| `call` | appel de la règle `rule` avec les paramètres `with` (chaîne : nom ; sinon : expression) |
| `toImplement` | implémentation de la partie `element` |

`usage` : `validation`, `condition`, `filter`, `computation`, `approver` (voir [`execution.md`](execution.md#expressions-et-règles)).

### `moduleRoles`

```json
"reservations:demandeur": {
  "module": "reservations", "name": "demandeur", "label": "Demandeur", "description": "…",
  "features": ["reservations:reserver-salle"],
  "entities": {
    "reservations:Reservation": { "access": "write", "create": true, "update": true, "delete": true, "attributes": {}, "filter": { "rule": "currentUser", "with": { "field": "demandeur" } } },
    "reservations:Salle": { "access": "read", "create": false, "update": false, "delete": false, "attributes": {}, "filter": null }
  }
},
"rh-socle:lecteur": { …, "entities": { "rh-socle:Agent": { "access": "read", …, "attributes": { "email": "none" }, "filter": null } } }
```

- La forme courte `"Salle": "read"` est développée. `create`, `update`, `delete` sont **calculés** : vrais si `access` vaut `write` et que le rôle ne les a pas mis à `false`, toujours faux sinon.
- `attributes` : niveau propre à un membre (`none`, `read`, `write`), qui remplace `access` pour ce membre ; `{}` par défaut.
- `filter` : `null` (tout), `{ "expr": … }`, `{ "rule": réf, "with": { … } }`, ou `{ "toImplement": true, "element": "module:roles.<rôle>.<Entité>", "description" }`.

### `features`

```json
"reservations:reserver-salle": {
  "module": "reservations", "name": "reserver-salle", "label": "Réserver une salle", "description": "…",
  "screens": ["reservations:reservation-detail", "reservations:reservation-list"],
  "menu": [ { "id": "reservations:mes-reservations", "label": "Mes réservations", "icon": "calendar", "category": "Réservations",
              "screen": "reservations:reservation-list", "feature": "reservations:reserver-salle" } ],
  "api": [
    { "id": "reservations:creer-reservation", "label": "Créer une réservation", "operation": "create", "entity": "reservations:Reservation",
      "fields": ["objet", "salle", "debut", "fin", "participants"], "visibility": "internal" },
    { "id": "reservations:soumettre-reservation", "operation": "transition", "entity": "reservations:Reservation", "transition": "soumettre", "visibility": "internal" }
  ]
}
```

- `api` : chaque opération est recopiée, avec `id`, `entity` et `filter` qualifiés et `visibility` à `internal` par défaut. Une opération `custom` est une partie à implémenter (`module:api.<id>`).
- L'accès à une fonctionnalité ne figure pas ici : il se lit dans `moduleRoles.*.features`.

### `screens`

```json
"reservations:reservation-list": {
  "module": "reservations", "feature": "reservations:reserver-salle", "id": "reservation-list", "title": "Mes réservations",
  "template": "list", "entity": "reservations:Reservation",
  "content": [
    { "heading": { "title": "Mes réservations", "content": [ { "button": { "primary": true, "icon": "plus", "content": "Nouvelle réservation",
                   "operation": "create", "screen": "reservations:reservation-detail" } } ] } },
    { "table": { "bind": ["objet", "salle", "debut", "fin", "statut"], "filter": "reservations:mesReservations", "sort": ["-debut"],
                 "search": ["objet"], "filters": ["statut", "salle"], "screen": "reservations:reservation-detail", "paged": true, "empty": "Aucune réservation" } }
  ]
}
```

Le contenu garde le format wf (nœud = objet à une clé), descendu par `content` et `slots`. Seules sont réécrites, dans le corps d'un nœud, les clés `screen` et `entity` (qualifiées par le module), `roles` (rôles de module qualifiés) et `filter`, `when` (règles qualifiées). `bind`, `transition`, `operation`, `sort`, `search`, les colonnes d'agrégat `group` et `measure` (`agent.structure`, `sum:joursOuvres`) et `limit`, ainsi que les chemins d'un calendrier `from`, `to`, `lane`, `color` et sa vue `view`, restent tels qu'écrits, relatifs à l'entité de l'écran (ou du nœud). L'`id` d'un composant est recopié : c'est par lui qu'une étape `aggregate` ou `calendar` de scénario le désigne. Les nœuds `wizard` et `step` sont recopiés comme les autres (le `when` d'un `step` est qualifié, son `title` reste tel quel) ; les étapes se comptent dans l'ordre des enfants `step` du `wizard`, masquées comprises.

### `workflows`

```json
{
  "id": "reservations:reserver-salle/workflow", "module": "reservations", "feature": "reservations:reserver-salle",
  "label": "Cycle de vie d'une réservation", "entity": "reservations:Reservation", "stateField": "statut",
  "initial": "BROUILLON", "final": ["REJETEE", "ANNULEE"], "editableStates": ["BROUILLON"],
  "transitions": [
    { "id": "soumettre", "label": "Soumettre", "from": ["BROUILLON"], "to": "SOUMISE", "roles": ["reservations:demandeur"],
      "when": { "rule": "reservations:capaciteMax" }, "requires": [], "approval": null, "onComplete": [] },
    { "id": "valider", "label": "Valider", "from": ["SOUMISE"], "to": "VALIDEE", "roles": [], "requires": [], "approval": "circuit-validation",
      "onComplete": [ { "notify": { "to": { "var": "demandeur" }, "template": "reservations:reservation-validee" } }, { "emit": "reservations:ReservationValidee" } ] },
    { "id": "rejeter", "label": "Rejeter", "from": ["SOUMISE"], "to": "REJETEE", "roles": ["reservations:gestionnaire"], "requires": ["commentaire"],
      "approval": null, "onComplete": [ { "notify": { "to": { "var": "demandeur" }, "template": "reservations:reservation-rejetee" } } ] }
  ],
  "approvals": {
    "circuit-validation": {
      "id": "circuit-validation", "label": "Validation d'une réservation", "mode": "sequential", "quorum": "all",
      "onReject": "rejeter", "onNoApprover": "skip", "allowSelfApproval": false,
      "steps": [
        { "label": "Chef de service", "approver": { "rule": "reservations:chefDuDemandeur", "with": {} }, "timeout": "P2D", "onTimeout": "remind" },
        { "label": "Gestionnaire des salles", "approver": { "role": "reservations:gestionnaire" } },
        { "label": "Directeur", "approver": { "role": "reservations:directeur" }, "when": { ">": [{ "var": "participants" }, 50] } }
      ]
    }
  }
}
```

Valeurs posées par la résolution :

| Propriété | Défaut |
|---|---|
| `final` | `[]` |
| `editableStates` | `[initial]` |
| transition `label` | libellé déduit de l'`id` |
| transition `from` | toujours un tableau |
| transition `roles` | `[]` (rôles de module qualifiés) |
| transition `requires` | `[]` |
| transition `approval` | `null` |
| transition `onComplete` | `[]` ; actions `{ notify: { to, template } }`, `{ set: { field, value } }`, `{ emit }` |
| circuit `label` | l'`id` |
| circuit `mode` | `sequential` (ou `parallel`) |
| circuit `quorum` | `all` (ou `any`, en parallèle) |
| circuit `onReject` | `null` |
| circuit `onNoApprover` | `block` (ou `skip`) |
| circuit `allowSelfApproval` | `false` |

- Approbateur d'une étape (et `escalateTo`) : `{ "role": "module:rôle" }`, `{ "user": "login" }` ou `{ "rule": réf, "with": { … } }`.
- Destinataire d'un `notify` : `{ "role": "module:rôle" }` ou une expression (qui désigne un ou plusieurs utilisateurs).
- L'attribut d'état reçoit `state: true` dans son entité, et le workflow est cité par `entity.workflows`.

Les éléments typés autres que `workflow` sont recopiés **sans réécriture** dans `elements` (`{ module, feature, file, type, document }`) ; une cible qui ne connaît pas leur type les ignore.

### `events`

```json
"reservations:ReservationValidee": {
  "module": "reservations", "name": "ReservationValidee", "label": "Réservation validée", "description": "…", "version": 1,
  "entity": "reservations:Reservation",
  "payload": { "objet": { "type": "text", "from": "objet" }, "salle": { "type": "text", "from": "salle.nom" },
               "debut": { "type": "datetime", "from": "debut", "required": true }, "fin": { "type": "datetime", "from": "fin", "required": true },
               "participants": { "type": "integer", "from": "participants" } },
  "lifecycle": null, "exported": true, "external": false,
  "delivery": { "orderedByEntity": true, "retries": 5, "deadLetter": true }
},
"rh-socle:AgentParti": { …, "entity": "rh-socle:Agent", "payload": { "matricule": { "type": "text", "from": "matricule", "required": true }, … },
                         "lifecycle": { "on": "deleted" }, "exported": true, "external": false }
```

- `label` vaut le nom à défaut ; `version` est absente si elle n'est pas déclarée (une cible prend alors `1`).
- `entity` : qualifiée par le module de l'événement, ou `null`. `lifecycle` : `null`, ou `{ on: "created" | "updated" | "deleted", fields? }`.
- `exported` (**ajout**) : l'événement figure dans `exports.events` du module. `external` : booléen.
- `payload` et `delivery` sont recopiés.

### `subscriptions`

```json
[
  { "id": "reservations:liberer-salles-agent-parti", "module": "reservations", "feature": "reservations:reserver-salle",
    "label": "Libérer les salles d'un agent qui quitte l'organisation", "event": "rh-socle:AgentParti",
    "reaction": { "toImplement": true, "element": "reservations:subscriptions.liberer-salles-agent-parti", "description": "…" } },
  { "id": "reservations:preparer-salle", "module": "reservations", "feature": "reservations:gerer-salles",
    "label": "Prévenir les gestionnaires pour préparer la salle", "event": "reservations:ReservationValidee",
    "when": { ">": [{ "var": "participants" }, 20] },
    "reaction": { "notify": { "to": { "role": "reservations:gestionnaire" }, "template": "reservations:preparer-salle" } } }
]
```

`reaction` prend l'une des formes : `{ notify: { to, template } }`, `{ create: { entity, set: { attribut: expression } } }`, `{ callApi: "module:id" }`, `{ toImplement: true, element, description }`. `when` et les expressions de `set` et de `to` portent sur la **charge utile** de l'événement.

### `notifications`

```json
"approval-requested": { "id": "approval-requested", "builtin": true, "entity": null, "event": null, "screen": null,
                        "label": "Demande d'approbation", "channels": ["inApp", "email"],
                        "subject": "Votre décision est attendue : {{_display}}", "body": "Étape « {{_step}} » — {{_entity}} « {{_display}} »." },
"reservations:reservation-validee": { "module": "reservations", "id": "reservation-validee", "label": "Réservation validée",
                        "entity": "reservations:Reservation", "event": null, "channels": ["inApp", "email"],
                        "subject": "Votre réservation « {{objet}} » est validée",
                        "body": "La salle {{salle.nom}} vous est réservée du {{debut}} au {{fin}}.", "screen": "reservations:reservation-detail" }
```

- Deux modèles **intégrés**, fournis par le moteur de workflow et présents dans tout modèle : `approval-requested` et `approval-reminder` (`NOTIFICATIONS_INTEGREES`). Ils utilisent les variables propres au moteur `{{_step}}`, `{{_entity}}`, `{{_since}}`.
- Modèles des modules : la clé est qualifiée, `id` reste court. `channels` vaut `["inApp"]` par défaut, `body` `""` ; `entity`, `event` et `screen` sont qualifiés ou `null`.

### `seed`

```json
[ { "entity": "reservations:TypeSalle", "rows": [ { "code": "REUNION", "libelle": "Salle de réunion" }, … ] } ]
```

Les jeux de données `kind: "seed"` de tous les modules, entité qualifiée, lignes **recopiées** : une relation s'y désigne par la clé métier de la cible ou par `{ "ref": nom }`, une composition par la liste de ses lignes. C'est ce qu'une application charge à sa mise en service (voir [`execution.md`](execution.md#chargement-des-données)). Une base de production en service ne les recharge pas : `spring-react` installe une fois chaque ligne qu'elle n'a pas encore (même après une nouvelle version), sans rétablir une ligne modifiée ou supprimée depuis. Les jeux `kind: "sample"` vont dans le jeu d'essai.

### `toImplement`

```json
[
  { "element": "reservations:rules.pasDeChevauchement", "module": "reservations", "kind": "rule", "usage": "validation",
    "entity": "reservations:Reservation", "description": "Une salle ne peut pas être réservée deux fois …", "message": "La salle est déjà réservée sur ce créneau" },
  { "element": "reservations:subscriptions.liberer-salles-agent-parti", "module": "reservations", "kind": "reaction", "usage": "reaction",
    "event": "rh-socle:AgentParti", "description": "Annuler les réservations soumises ou validées …" },
  { "element": "rh-socle:rules.managerOf", "module": "rh-socle", "kind": "rule", "usage": "approver", "entity": null,
    "description": "…", "params": { "of": { "required": true, "description": "Agent dont on cherche le responsable" } }, "source": "sirh" }
]
```

La liste de toutes les parties « à implémenter » du modèle, c'est-à-dire du seul code propre à l'application :

| `kind` | `element` | `usage` | Autres propriétés |
|---|---|---|---|
| `rule` | `module:rules.<nom>` | usage de la règle | `entity`, `params`, `source`, `message` |
| `computed` | `module:entities.<Entité>.attributes.<attribut>` | `computation` | `entity` |
| `roleFilter` | `module:roles.<rôle>.<Entité>` | `filter` | `entity` |
| `reaction` | `module:subscriptions.<id>` | `reaction` | `event` |
| `api` | `module:api.<id>` | `api` | `inputs`, `outputs` |

L'`element` est la clé commune à la cible (fichier ou classe de l'implémentation), à `provenance.json`, aux `covers` des scénarios et au bon de livraison. La partie `business-lifecycle:rules.awaitingDecision` figure dans la liste mais est fournie par le moteur de workflow lui-même : toute cible doit la fournir (voir [`execution.md`](execution.md#parties-fournies-par-le-moteur)).
