# Modèle résolu (`defar-modele/1`, `defar-modele/2`)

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
- Avec `--sortie`, les **ressources** citées (section suivante) sont écrites dans `ressources/`, à côté de `modele.json` ; avec `--sans-essai`, celles que seul le jeu d'essai cite sont laissées de côté.
- Un module du catalogue cité par `app.json` doit être disponible (`--catalogue`), sinon la résolution échoue (`ErreurResolution`).

En programme : `resoudreProjet(projet)` rend `{ modele, essai, ressources }`. Le jeu d'essai **ne fait pas partie** de l'application livrée ; sa forme est décrite dans [`scenarios.md`](scenarios.md). Quand `trial.json` déclare des réponses simulées de services (`services`), elles sont recopiées dans `essai.services` ; les `services` d'un scénario et le `service` de ses constats `called` sont qualifiés par son module.

## Ressources

Les ressources d'un projet (fichiers non JSON : gabarits, logo, polices, fichiers d'essai ; [`metamodele.md`](metamodele.md), « Ressources ») ne sont pas recopiées dans le JSON : elles **voyagent à côté du modèle**, dans un dossier `ressources/`, chacune sous `<empreinte>.<extension>`, où l'empreinte est le SHA-256 de ses octets en hexadécimal minuscule et l'extension celle de son format (`pdf`, `png`, `jpg`, `ttf`, `otf`, `csv`, `xlsx`). Le modèle et le jeu d'essai les citent par cette empreinte.

- `resoudreProjet` rend `ressources` : `Map` empreinte → `{ octets, mediaType, extension, essaiSeulement }` ; `essaiSeulement` vaut vrai pour une ressource que seul le jeu d'essai cite (un fichier d'essai), qui ne va jamais dans une application livrée sans lui.
- Écriture et relecture : `ecrireRessourcesDuTransport(dossier, ressources, { avecEssai })` (le dossier est vidé puis réécrit) et `lireRessourcesDuTransport(dossier)` (`src/ressources.js`), qui refuse un fichier mal nommé ou dont le contenu n'a plus l'empreinte de son nom.
- **Moteur de référence** : `creerMoteur(modele, { essai, ressources })` reçoit la même `Map` ; un fichier d'essai absent ou altéré fait échouer le chargement du jeu d'essai.
- **`spring-react`** : la cible copie le dossier sous `src/main/resources/defar/ressources/` (à côté de `modele.json`, les fichiers d'essai seulement avec `--essai`) ; le socle vérifie chaque nom et chaque empreinte au démarrage (`defar.socle.modele.Ressources`) et **refuse de démarrer** sur un fichier mal nommé ou altéré, comme sur un jeu d'essai qui cite un fichier d'essai absent.

Les fichiers d'essai et les fichiers d'import d'essai sont cités par `essai.json` (un fichier d'import par le `file` d'une étape `import`, résolu en `{ resource, name, mediaType }` ; l'exécuteur de scénarios en envoie les octets), les gabarits par la rubrique `documents` (`template.resource`, étape 4 du chantier des documents), le logo et la police par `app.designSystem` (« `app` » ci-dessous). Un gabarit, un logo et une police voyagent dans toute application livrée (`essaiSeulement` faux).

**Fichier d'essai dans `essai.json`.** Une ligne de données qui cite un fichier d'essai (`{ "resource": "data/files/baobab.png" }` dans le projet) le cite, une fois résolue, par son empreinte, son nom et son type :

```json
{ "nom": "Baobab", "photo": { "resource": "9f2c…e41a", "name": "baobab.png", "mediaType": "image/png" } }
```

Au chargement du jeu d'essai, le moteur dépose le fichier (table des fichiers, déposant vide, instant de l'horloge) sous un identifiant déduit du texte `fichier-d-essai:<empreinte>:<nom>` (`identifiantDe` du moteur de référence, `Identifiants.deTexte` de `spring-react`) : le même sur toutes les cibles, et un seul dépôt pour un fichier cité plusieurs fois sous le même nom. L'attribut prend cet identifiant pour valeur, comme après un dépôt par l'API.

## Format minimal et capacités requises

La résolution écrit `"format": "defar-modele/1"` quand le modèle n'utilise aucune capacité au-delà de celles de `/1` : le document est alors **inchangé**, octet pour octet, par rapport à la résolution d'avant les primitives d'exécution ([`conception-primitives.md`](conception-primitives.md), section 5). Sinon elle écrit `"format": "defar-modele/2"`, une liste triée `capabilities` juste après `format`, et les rubriques `timers` et `services` juste après `subscriptions` (présentes même vides), suivies de `settings` si le projet déclare des paramètres applicatifs (absente sinon) :

```json
{ "format": "defar-modele/2", "capabilities": ["services/1", "systemTransitions/1", "timers/1"], "app": { … }, …,
  "subscriptions": [ … ], "timers": [ … ], "services": { … }, "notifications": { … }, … }
```

| Capacité | Requise quand |
|---|---|
| `timers/1` | `timers` n'est pas vide |
| `services/1` | `services` n'est pas vide, ou une réaction `callService` existe |
| `systemTransitions/1` | une transition porte `system: true` ou une réaction `transition` existe |
| `settings/1` | `settings` n'est pas vide (au moins un paramètre applicatif déclaré) |
| `element:<module fournisseur>:<type>/<version>` | un élément typé non traduit figure dans `elements` |
| `organization/1` | un rôle de module porte `for`, ou `dataScope/1` est requise ; ajoute la rubrique `organization` (moteur de référence depuis l'étape 2 du cloisonnement, `spring-react` depuis son étape 3) |
| `dataScope/1` | une entité porte `behaviors.dataScope`, ou un rôle `scope` ; requiert `organization/1`, ajoutée avec elle (moteur de référence depuis l'étape 4 du cloisonnement, `spring-react` depuis son étape 5) |
| `documents/1` | `documents` n'est pas vide, un attribut porte `renderOnly` ou une transition l'action `produce` ; ajoute la rubrique `documents` (moteur de référence depuis l'étape 4 du chantier des documents, `spring-react` depuis son étape 5) |
| `sequences/1` | un attribut porte `sequence` (une action `assign` n'existe pas sans lui) ; pas de rubrique nouvelle (moteur de référence et `spring-react` depuis l'étape 8 du chantier des documents) |
| `excludedApprovers/1` | un circuit d'approbation porte `excludeApprovers` ; pas de rubrique nouvelle ([`conception-exclusion-approbateurs.md`](conception-exclusion-approbateurs.md), décision 11) |
| `delegation/1` | un circuit d'approbation porte `delegation` ; pas de rubrique nouvelle, mais deux modèles de notification intégrés de plus ([`conception-remplacements.md`](conception-remplacements.md), D14 ; moteur de référence et `spring-react`) ; aussi quand seul un circuit gardé (`formerCircuits`) le porte |
| `formerCircuits/1` | le modèle est livré par une mise à jour qui laisse finir des demandes en cours ; ajoute la rubrique `formerCircuits` (`spring-react` ; jamais demandée par un projet, ni connue du moteur de référence, qui n'a pas de version précédente) |
| `import/1` | `imports` n'est pas vide (au moins une reprise de données déclarée) ; ajoute la rubrique `imports` (moteur de référence depuis l'étape 2 du chantier de la reprise ; pas encore `spring-react`, étape 3) |
| `exports/1` | un bouton `"operation": "export"` désigne son tableau par `target` ; pas de rubrique nouvelle. Un bouton sans `target` ne la demande pas : le modèle reste identique à l'octet ([`conception-rapports.md`](conception-rapports.md), « Modèle, capacité, versions ») |
| `maxItems/1` | une composition porte `maxItems` ; pas de rubrique nouvelle. Un socle qui l'ignorerait laisserait passer une liste trop longue |
| `documentRows/1` | un document a des lignes répétées (`rows`) ; pas de rubrique nouvelle, `documents/1` est toujours requise avec elle |
| `changes/1` | une entité est suivie (`behaviors.history`) ; pas de rubrique nouvelle. La résolution étend `history` aux entités contenues, garde `historyValues: false` sur les membres et `history: true` sur les droits d'un rôle ([`conception-journal-probant.md`](conception-journal-probant.md)) |
| `stepDurations/1` | un composant agrégé d'un écran compte les étapes décidées (`source: "steps"`) ; pas de rubrique nouvelle. Un socle qui ignorerait l'attribut compterait des enregistrements à la place ([`conception-rapports.md`](conception-rapports.md), R6) |
| `expressions/2` | une expression emploie `measure`, `self`, `workingDays`, `startOf`, `endOf`, `datePart`, `unique` ou `normalize` ; pas de rubrique nouvelle, l'objet mesuré est écrit `module:Entité` ([`expressions.md`](expressions.md)) |
| `actions/1` | une action en phrases est déclarée, ou lancée (`run`), ou un abonnement porte `blocking` ; ajoute la rubrique `actions`. `self` n'y compte pas comme un mot d'`expressions/2`. Une recherche `upward` requiert aussi `organization/1` (moteur de référence ; pas encore `spring-react`) |

Un socle qui lit `/2` connaît une liste de capacités et **refuse de démarrer** si le modèle en requiert une autre, en la nommant ; il refuse aussi une rubrique de premier niveau inconnue. Les socles qui ne lisent que `/1` refusent déjà tout autre format. Les rubriques des primitives d'un modèle `/2` sont décrites par `schemas/primitives.schema.json` (`$defs/resolved`). Code : `capacitesRequises` (`src/primitives.js`).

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
- `{ "setting": "seuilValidationDrh" }` : le paramètre applicatif est qualifié (`conges:seuilValidationDrh`).

Le même traitement s'applique aux paramètres `with` d'une règle d'appel, d'un filtre de rôle et d'un approbateur par règle. **Conséquence pour une cible** : une valeur de paramètre qui est une chaîne se transmet telle quelle ; toute autre valeur s'évalue sur l'enregistrement courant avant l'appel.

## Rubriques

| Rubrique | Forme | Contenu |
|---|---|---|
| `format` | chaîne | `"defar-modele/1"`, ou `"defar-modele/2"` si une capacité est requise |
| `capabilities` | tableau trié | `/2` seulement : capacités requises (voir « Format minimal ») |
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
| `subscriptions` | tableau | abonnements et leurs réactions (écrits par l'analyste ou produits par un traducteur) |
| `timers` | tableau | `/2` seulement : minuteurs (type `job` de `planification`) |
| `services` | `{ "module:nom": … }` | `/2` seulement : services externes appelés (type `service` de `integrations`) |
| `settings` | `{ "module:nom": … }` | `/2` seulement, et seulement si le projet en déclare : paramètres applicatifs |
| `actions` | `{ "module:nom": … }` | `/2` seulement, et seulement si le projet en déclare : actions en phrases |
| `documents` | `{ "module:nom": … }` | `/2` seulement, et seulement si le projet en déclare : documents d'un enregistrement, gabarit et inventaire compris |
| `notifications` | `{ réf: … }` | modèles de notification (intégrés et des modules) |
| `elements` | tableau | éléments typés sans traducteur, recopiés tels quels (chacun requiert sa capacité) |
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

- `email` : celui du manifeste (`{ "content": "full" | "notice" }`), écrit seulement s'il est déclaré.
- `locale` : celle du manifeste, complétée par `language: "fr"` et `timezone: "UTC"` si absents. Le fuseau est celui de toute l'application (dates du jour, dates-heures sans décalage, rendu des notifications).
- `designSystem` : `{}` par défaut ; recopié du manifeste, sauf `logo` et `font` ([`metamodele.md`](metamodele.md), « Système de design »), qui y deviennent des ressources citées par leur empreinte : `{ "resource": "<empreinte>", "mediaType": "image/png" }` pour un logo, `{ "resource": "<empreinte>", "mediaType": "font/ttf" }` (ou `font/otf`) pour une police. Le fichier voyage dans `ressources/` (« Ressources » ci-dessus). Les cibles servent ces deux ressources, et elles seules, par `GET /api/meta/assets/<empreinte>`, et la police est celle de leurs documents (DejaVu Sans, fournie avec chaque socle, sans `font`). Une cible qui ne trouve pas l'une d'elles parmi les ressources reçues refuse de démarrer, en la nommant (« la police du système de design (<empreinte>) manque aux ressources transportées » : `spring-react`, `Moteur.verifierRessourcesDuTheme` ; la référence, à la construction du moteur). Aucune capacité n'est requise : un modèle `/1` peut les porter.
- `icons`, rubrique de premier niveau : dessin de chaque icône que le menu ou un écran cite, par nom (`{ "viewBox", "attrs", "shapes", "mask"? }`), et d'elles seules ; absente si l'application n'en montre aucune ([`icones.md`](icones.md)).
- `auth.provider` et `auth.user` valent `null` s'ils ne sont pas déclarés ; `auth.rolesClaim` n'apparaît que s'il est déclaré. `auth.user.entity` est déjà qualifiée dans le manifeste ; `auth.user.login` est l'attribut qui porte l'identifiant de connexion. `auth.user` est recopié tel quel du manifeste : il peut porter `claim`, la revendication du jeton qui porte l'identifiant de connexion en production (`preferred_username` à défaut, [`contrat-api.md`](contrat-api.md), « Authentification »).
- Les rubriques `modules`, `customizations`, `roles`, `menu` et `delivery` du manifeste ne sont **pas** recopiées dans `app` : elles sont consommées par la résolution (rubriques `modules`, `roles`, `menu`, masquage). `activations` (capacités activées par le projet) n'est recopiée nulle part : c'est un choix du projet, contrôlé par le validateur ; la rubrique `capabilities` d'un modèle `/2` dit, elle, ce que le modèle exige de la cible ([`conception-capacites.md`](conception-capacites.md), décision 1). De même, le bloc `activation` d'un module du catalogue n'entre pas dans le modèle résolu ; seule la version du module y figure.

### `modules`

```json
{
  "reservations": { "name": "reservations", "label": "Réservations", "version": "0.1.0", "origin": "local" },
  "rh-socle": { "name": "rh-socle", "label": "Socle RH", "description": "Module du catalogue : …", "version": "1.5.0", "origin": "catalog" }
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
- `behaviors` : `audit`, `softDelete`, `optimisticLock` **vrais par défaut**, `history` faux par défaut ; ce que déclare l'entité l'emporte. `dataScope` (seulement si l'entité est cloisonnée) : le chemin vers l'entité des structures, **en tableau de segments** (`"demandeur.structure"` → `["demandeur", "structure"]`) ; l'enfant d'une composition d'une entité cloisonnée le reçoit **d'office** (ajout de la résolution), `[<inverse>, ...chemin du parent]` (`["demande", "demandeur", "structure"]`), s'il n'en déclare pas, de proche en proche. Il requiert `dataScope/1` ; un chargeur refuse une entité qui le porte sans cette capacité, y compris dans un modèle `/1`.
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
- `renderOnly` : `{ "holder": "<relation>" }` recopié tel quel sur un attribut `image` qui forme un registre de spécimens ; requiert `documents/1`. La cible ne sert jamais sa valeur (ni en lecture, ni dans `_files`), seul le rendu d'un document la lit ([`execution.md`](execution.md), « Documents »).
- `sequence` : `{ "format": "DS-{year}-{n:4}" }` recopié tel quel sur un attribut `text` numéroté par le moteur ; la résolution y pose `readOnly: true` et `unique: true` (implicites dans le domaine) ; requiert `sequences/1`. La cible attribue le numéro à la création, ou par l'action `assign` d'une transition qui cite l'attribut, sans jamais le réattribuer ; le chargement des données (`seed`, `given`) porte les compteurs ([`execution.md`](execution.md), « Références séquentielles »).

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
- `settings` (seulement si le rôle en a) : droits sur les paramètres applicatifs du module, `{ "module:nom": "write" }`.
- `for` (seulement si le rôle en porte une) : condition de rattachement, `{ "structure": "<clé>", "includeDescendants": false }`, `includeDescendants` toujours écrit (`false` par défaut) ; elle requiert la capacité `organization/1` et la rubrique `organization`. Un chargeur refuse un rôle qui porte `for` sans cette capacité, y compris dans un modèle `/1`. Sémantique : [`execution.md`](execution.md), « Rôles réservés à une structure ».
- `documents` (seulement si le rôle en cite) : documents obtenus à la demande, qualifiés (`["materiel:bon-de-sortie"]`) ; requiert `documents/1`.
- `scope` (seulement si le rôle en porte une, après `for`) : portée du rôle, `"structure"`, `"descendants"`, `"all"` ou `{ "level": "<code>" }` ; elle requiert `dataScope/1`, et un chargeur refuse un rôle qui la porte sans cette capacité, y compris dans un modèle `/1`. Sémantique : [`execution.md`](execution.md), « Cloisonnement par structure ».

### `organization`

Spécifiée le 9 décembre 2026 ([`conception-cloisonnement.md`](conception-cloisonnement.md), section 8), émise depuis l'étape 2 du chantier ; **émise seulement quand la capacité `organization/1` est requise**, c'est-à-dire quand un rôle de module porte `for` ou `scope`, ou qu'une entité porte `dataScope` : pour tout projet qui ne s'en sert pas, la rubrique est absente et le modèle résolu inchangé, même si un module du catalogue déclare une organisation (`rh-socle` 1.5.0). Elle se place juste après `moduleRoles`, parmi les rubriques d'un modèle `/2`. Un modèle qui requiert `organization/1` sans la porter est refusé au chargement.

```json
"organization": {
  "module": "rh-socle", "entity": "rh-socle:Structure", "parent": "parent", "level": "niveau",
  "members": { "entity": "rh-socle:Agent", "structure": "structure" }
}
```

Recopie du bloc `organization` du module qui le porte, entités qualifiées ; `level` absent si le bloc n'en a pas. La structure se désigne par la clé de son entité (`entities["rh-socle:Structure"].key`). Le calcul de la portée est dans [`execution.md`](execution.md), « Portée d'un rôle ».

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

Le contenu garde le format wf (nœud = objet à une clé), descendu par `content` et `slots`. Seules sont réécrites, dans le corps d'un nœud, les clés `screen` et `entity` (qualifiées par le module), `roles` (rôles de module qualifiés) et `filter`, `when` (règles qualifiées), y compris le `filter` de chaque vue de `views` ; `open` et le reste d'une vue sont recopiés. `bind`, `transition`, `operation`, `sort`, `search`, les colonnes d'agrégat `group` et `measure` (`agent.structure`, `sum:joursOuvres`) et `limit`, ainsi que les chemins d'un calendrier `from`, `to`, `lane`, `color` et sa vue `view`, restent tels qu'écrits, relatifs à l'entité de l'écran (ou du nœud). L'`id` d'un composant est recopié : c'est par lui qu'une étape `aggregate` ou `calendar` de scénario le désigne. Les nœuds `wizard` et `step` sont recopiés comme les autres (le `when` d'un `step` est qualifié, son `title` reste tel quel) ; les étapes se comptent dans l'ordre des enfants `step` du `wizard`, masquées comprises.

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
| transition `bulk` | absent ; `true` si l'action peut se faire sur plusieurs enregistrements (`business-lifecycle` 2.8.0, pour l'écran seulement : aucune capacité requise) |
| transition `approval` | `null` |
| transition `onComplete` | `[]` ; actions `{ notify: { to, template } }`, `{ set: { field, value } }`, `{ emit }`, `{ produce: { document: "module:nom", attachTo } }` (`business-lifecycle` 2.4.0, requiert `documents/1`), `{ assign: "<attribut>" }` (`business-lifecycle` 2.5.0, nom d'un attribut numéroté de l'entité, recopié tel quel) |
| circuit `label` | l'`id` |
| circuit `mode` | `sequential` (ou `parallel`) |
| circuit `quorum` | `all` (ou `any`, en parallèle) |
| circuit `onReject` | `null` |
| circuit `onNoApprover` | `block` (ou `skip`) |
| circuit `allowSelfApproval` | `false` |
| circuit `excludeApprovers` | absent s'il n'est pas déclaré ; relations de l'entité vers une personne (`business-lifecycle` 2.6.0, requiert `excludedApprovers/1`) |
| circuit `delegation` | absent si le circuit n'admet pas de remplaçant ; `{}` : tout utilisateur ; `{ "role": "module:role" }` : un porteur de ce rôle (`business-lifecycle` 2.7.0, requiert `delegation/1`) |
| étape `name` | absent s'il n'est pas déclaré (`business-lifecycle` 2.3.0) |

- Approbateur d'une étape (et `escalateTo`) : `{ "role": "module:rôle" }`, `{ "user": "login" }` ou `{ "rule": réf, "with": { … } }`.
- Destinataire d'un `notify` : `{ "role": "module:rôle" }` ou une expression (qui désigne un ou plusieurs utilisateurs).
- L'attribut d'état reçoit `state: true` dans son entité, et le workflow est cité par `entity.workflows`.
- Transition réservée au système : `"system": true`, présent seulement s'il est vrai (avec `roles: []`). Elle est refusée à tout utilisateur, absente de `_allowed`, franchie seulement par une réaction `transition` ; elle requiert `systemTransitions/1`.

### Éléments typés : aiguillage par le fournisseur

Chaque élément d'une fonctionnalité est aiguillé par le **module qui fournit son type** (seule dépendance du module qui le déclare) :

- le `workflow` de `business-lifecycle` va dans `workflows` (ci-dessus) ;
- un type qui a un traducteur (`elementTypes.<type>.resolver`) est **traduit** en primitives : minuteurs (`timers`), services (`services`) et abonnements (`subscriptions`). Le traducteur est appelé deux fois sur des copies gelées et sa sortie vérifiée, comme à la validation ; la résolution ajoute à chaque primitive `origin` (`{ type: "<module fournisseur>:<type>", version, element }`, `element` étant l'identifiant de l'élément : `<fonctionnalité qualifiée>/<fichier sans .json>`), à chaque minuteur `fingerprint`, à chaque service `config` et l'empreinte de son contrat ;
- tout autre élément est recopié **sans réécriture** dans `elements` : `{ module, feature, file, type, provider, version, document }`, où `provider` est le module fournisseur et `version` la version de l'élément. Il requiert la capacité `element:<provider>:<type>/<version>` : une cible qui l'exécute le fait par une extension de socle et le déclare dans ses capacités ; une cible qui ne le connaît pas refuse de démarrer.

### `timers`

```json
[
  { "id": "dossiers:suivre-dossiers/classement", "module": "dossiers", "feature": "dossiers:suivre-dossiers",
    "label": "Classer les dossiers périmés", "description": "…",
    "schedule": { "frequency": "daily", "at": "02:00" },
    "emit": "dossiers:DossierPerime", "forEach": { "entity": "dossiers:Dossier", "filter": "dossiers:dossiersPerimes" },
    "fingerprint": "sha256:03a0…",
    "origin": { "type": "planification:job", "version": 1, "element": "dossiers:suivre-dossiers/classement" } }
]
```

(extrait du projet de test `tests/projets/primitives`)

- `schedule.frequency` : `daily` (avec `at`, `HH:MM`), `weekly` (`day` de 1 = lundi à 7, `at`), `monthly` (`day` de 1 à 28, ou −1 pour le dernier jour, `at`) ou `interval` (`every` parmi `PT5M`, `PT10M`, `PT15M`, `PT20M`, `PT30M`, `PT1H`, `PT2H`, `PT3H`, `PT4H`, `PT6H`, `PT8H`, `PT12H`). Heures locales, dans `app.locale.timezone`.
- `emit` : événement du module émis à chaque échéance ; sans `forEach`, une fois (événement sans entité, charge utile vide) ; avec `forEach`, une fois par enregistrement vivant de `entity` retenu par la règle `filter`.
- `fingerprint` : `sha256:` de `{ schedule, emit, forEach, timezone }` en JSON canonique (clés triées, sans espace, clés absentes omises). `timezone` est `app.locale.timezone` pour une heure locale (`daily`, `weekly`, `monthly`) ; il est omis pour `interval`, compté en UTC. Une cible compare l'empreinte de la ligne d'état du minuteur à celle du modèle : changée (périodicité, événement, `forEach` ou fuseau d'une heure locale), l'état est réinitialisé sans exécution. Sans le fuseau, un `daily 02:00` passé de Paris à Dakar s'exécuterait deux fois la même nuit.
- L'identifiant `id` est la clé de l'état persistant du minuteur. La sémantique (échéances, une exécution par échéance, échecs) est décrite par [`conception-primitives.md`](conception-primitives.md), section 7, en attendant [`execution.md`](execution.md).

### `services`

```json
"dossiers:registre": {
  "id": "dossiers:registre", "module": "dossiers", "feature": "dossiers:suivre-dossiers", "label": "Registre des dossiers",
  "config": "DEFAR_SERVICE__DOSSIERS__REGISTRE",
  "auth": { "kind": "none" }, "timeout": "PT10S", "retries": 5,
  "operations": {
    "enregistrerDossier": {
      "method": "POST", "path": "/dossiers", "pathParams": [], "queryParams": [],
      "body": { "type": "object", "required": ["reference", "echeance"], "additionalProperties": false,
                "properties": { "reference": { "type": "string", "minLength": 1 }, "echeance": { "type": "string", "format": "date" }, … } },
      "response": { "status": 201, "schema": { "type": "object", "properties": { "numero": { "type": "string" } } } }
    }
  },
  "origin": { "type": "integrations:service", "version": 1, "element": "dossiers:suivre-dossiers/registre", "contract": "sha256:4e24…" }
}
```

- Clé et `id` : `module:<nom du fichier de l'élément>`. `operations` : contrat réduit normalisé (sans `$ref`, sous-ensemble de JSON Schema), réponse retenue = plus petit code `2xx` déclaré ; paramètres `{ name, required, schema }`.
- `auth.kind` : `none`, `bearer`, `basic`, `apiKey` (avec `header`), `oauth2ClientCredentials` (avec `tokenUrl` s'il est connu).
- `config` : préfixe des variables d'environnement qui donnent l'adresse et les secrets (jamais dans le modèle) : `DEFAR_SERVICE__` + module + `__` + service, en majuscules, `-` remplacé par `_` ; chaque variable ajoute `__` + sa clé (`__URL`, `__JETON`, `__CLE`, `__UTILISATEUR`, `__MOT_DE_PASSE`, `__CLIENT_ID`, `__CLIENT_SECRET`, `__JETON_URL`, `__PORTEE`, `__METHODE`, `__HTTP_ADMIS`). Les noms de modules et de services étant en kebab-case, un segment converti ne contient jamais `__` : le découpage sur `__` rend module, service et clé sans ambiguïté (`nomDeConfig`, `src/primitives.js`).
- `origin.contract` : `sha256:` du contrat lu par le traducteur, en JSON canonique (la même empreinte depuis le disque et depuis l'espace de travail du studio).
- Sémantique des appels : [`conception-primitives.md`](conception-primitives.md), section 8, en attendant [`execution.md`](execution.md).

### `settings`

Paramètres applicatifs ([`metamodele.md`](metamodele.md), « Paramètres applicatifs »), rubrique présente seulement si le projet en déclare au moins un (elle rend alors le modèle `/2`, capacité `settings/1`), placée après `services`.

```json
"settings": {
  "conges:seuilValidationDrh": {
    "module": "conges", "label": "Jours ouvrés au-delà desquels la DRH valide",
    "description": "Une demande plus longue passe par la DRH après le chef de service.",
    "type": "integer", "default": 10, "min": 1, "max": 60, "unit": "jours ouvrés"
  }
}
```

- Clés `module:nom`, dans l'ordre des modules puis de `settings.json`.
- `description`, `min`, `max`, `enum` et `unit` sont absents s'ils ne sont pas déclarés ; `enum` est qualifié (`conges:TypeConge`).
- Les droits d'écriture vivent dans `moduleRoles[…].settings` ; la lecture est ouverte à tout utilisateur connecté. Les valeurs courantes ne font pas partie du modèle : la cible les garde en base ([`execution.md`](execution.md), « Paramètres applicatifs »).

### `documents`

Documents d'un enregistrement ([`metamodele.md`](metamodele.md), « Documents d'un enregistrement »), rubrique présente seulement si le projet en déclare au moins un (capacité `documents/1`), placée après `settings` (ou après `services` sans paramètre).

```json
"documents": {
  "materiel:bon-de-sortie": {
    "module": "materiel", "name": "bon-de-sortie", "label": "Bon de sortie de matériel", "description": "…",
    "entity": "materiel:DemandeSortie",
    "template": {
      "resource": "9c28d779…653f", "name": "bon-de-sortie.pdf",
      "inventory": { "pages": 2, "fields": [
        { "name": "reference", "type": "text", "page": 1, "rect": [209.5, 741.5, 301, 19], "maxLength": 20 },
        { "name": "priorite", "type": "radio", "page": 1, "rect": [209.5, 573.5, 15, 15], "options": ["Haute", "Normale", "Basse"] },
        …
      ] }
    },
    "specimens": { "entity": "materiel:Specimen", "attribute": "image" },
    "fields": { "reference": { "value": "reference" }, "visa_chef": { "step": "visas.chef", "show": "by" }, … },
    "blank": ["cadre_reserve_magasin"]
  }
}
```

- Clés `module:nom`, dans l'ordre des modules puis de `documents.json`.
- `template.resource` : empreinte du gabarit, qui voyage dans `ressources/` (« Ressources » ci-dessus) ; `template.name` : son nom de fichier ; `template.inventory` : l'inventaire lu à la résolution (pages, et pour chaque champ son nom complet, sa sorte `text`, `checkbox`, `radio`, `dropdown`, `list` ou `button`, sa page, son rectangle `[x, y, largeur, hauteur]`, et selon le cas `maxLength`, `multiline`, `options`). Une cible n'a pas à relire le PDF pour savoir quoi remplir.
- `specimens` : `{ entity, attribute }` qualifié, absent sans registre. `fields` et `blank` sont recopiés tels quels (les chemins `value`, les étapes `<circuit>.<nom>` et les transitions restent relatifs à l'entité du document) ; `description` est absente si elle n'est pas déclarée.
- **Lignes répétées** : `rows` garde `{ "<préfixe>": { "relation", "count" } }`, et chaque champ numéroté est écrit dans `fields`, comme les autres, avec sa rangée : `"complements.2.quantite": { "row": { "relation": "complements", "index": 2 }, "value": "quantite" }`. Le chemin se lit alors depuis la ligne de rang `index` (à partir de 1). Une cible n'a donc aucun nom de champ à composer.
- Les droits à la demande vivent dans `moduleRoles[…].documents` ; l'action `produce` dans `onComplete` de sa transition.

### `formerCircuits`

Ajoutée à la livraison d'une mise à jour, jamais par `npm run resoudre` ([`conception-mise-a-jour.md`](conception-mise-a-jour.md), M7). Une liste : les circuits d'une version précédente que des demandes en cours suivent encore, sous les noms d'aujourd'hui.

| Clé | Contenu |
|---|---|
| `version` | version dont le circuit garde la définition, celle que retient chaque circuit ouvert |
| `workflow` | identifiant du cycle de vie |
| `transition`, `reject` | l'action que le circuit franchit et son action de refus (`null` sans refus), comme dans `workflows` |
| `approval` | le circuit, comme dans `approvals` |

### `imports`

Reprises de données ([`metamodele.md`](metamodele.md), « Reprise de données »), rubrique présente seulement si le projet en déclare au moins une (capacité `import/1`), placée après `documents` (ou à sa place sans document). Les valeurs par défaut sont écrites, pour qu'une cible n'ait rien à supposer :

```json
"imports": {
  "fournitures:demandes": {
    "module": "fournitures", "name": "demandes", "label": "Demandes de l'ancien registre",
    "entity": "fournitures:Demande",
    "source": { "format": "csv", "encoding": "utf-8", "separator": ";", "headerRow": 1 },
    "match": ["numeroAncien"], "onExisting": "update",
    "columns": { "N° registre": { "member": "numeroAncien" }, "Statut": { "member": "statut", "values": { "Validée": "VALIDEE" } }, … },
    "constants": { "origine": "ANCIEN_REGISTRE" },
    "states": { "statut": ["VALIDEE", "REFUSEE", "SOUMISE"] },
    "openCircuits": { "author": "demandeur" },
    "exempt": { "notInPast": ["dateBesoin"] }
  }
}
```

- Clés `module:nom`, dans l'ordre des modules puis de `imports.json` ; `entity` qualifiée ; `match` vaut la clé métier quand il n'est pas déclaré ; `onExisting` vaut `reject` par défaut ; `exempt.rules` sont qualifiées. `description`, `constants`, `states`, `openCircuits`, `exempt`, `unscoped` et `correctClosed` sont absents s'ils ne sont pas déclarés.
- Le droit de lancer une reprise vit dans `moduleRoles[…].imports` (liste de clés `module:nom`).
- `moduleRoles[…].replacements` (`"write"`) : le rôle gère les remplacements d'autrui ; présent seulement si un circuit de son module en admet.

### `actions`

`{ id, module, feature, label, description?, entity, steps }` par action (`module:nom`). Les étapes gardent leur forme, références et expressions qualifiées ; une étape qui vise une fiche connue (`on`) porte en plus son objet (`entity`), pour qu'un socle n'ait rien à déduire. Ce qui la lance est à sa place : `{ "run": "module:nom" }` dans `onComplete` d'une transition, ou dans `reaction` d'un abonnement, qui porte `"blocking": true` s'il se fait avec l'acte.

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
- `entity` : qualifiée par le module de l'événement, ou `null` (événement sans entité, émis par un minuteur sans `forEach`). `lifecycle` : `null`, ou `{ on: "created" | "updated" | "deleted", fields? }`.
- `exported` (**ajout**) : l'événement figure dans `exports.events` du module. `external` : booléen.
- `payload` est recopié (`{}` s'il n'est pas déclaré) ; `delivery` est recopié.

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

`reaction` prend l'une des formes : `{ notify: { to, template } }`, `{ create: { entity, set: { attribut: expression } } }`, `{ callApi: "module:id" }`, `{ toImplement: true, element, description }`, et, en `/2` :

- `{ transition: "<id>" }` : transition du workflow de l'entité de l'événement, franchie par le système sur l'enregistrement de l'événement (`record`), sans contrôle de rôle (capacité `systemTransitions/1`) ;
- `{ run: "module:nom" }` : action en phrases, lancée sur l'enregistrement de l'événement (capacité `actions/1`) ;
- `{ callService: { service: "module:nom", operation, with: { nom: expression }, onSuccess?: { emit: "module:Nom", payload?: { champ: "/pointeur" } }, onFailure?: { emit: "module:Nom" } } }` : appel sortant mis en file (capacité `services/1`) ; `with` vaut `{}` s'il n'est pas déclaré ; `onSuccess.payload` associe un champ de l'événement de résultat à un pointeur JSON dans le corps de la réponse.

`when` et les expressions de `set`, de `to` et de `with` portent sur la **charge utile** de l'événement. Un abonnement produit par un traducteur a pour `id` l'identifiant de son élément (`module:fonctionnalité/élément[/…]`) et porte `origin`.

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
- Si un circuit admet un remplaçant (`delegation/1`), deux de plus : `replacement-started` et `replacement-changed` (`NOTIFICATIONS_DES_REMPLACEMENTS` ; variables `{{_absent}}`, `{{_replacement}}`, `{{_from}}`, `{{_to}}`, `{{_pending}}`, `{{_change}}`, `{{_by}}`). La demande faite à un remplaçant a en plus `{{_onBehalfOf}}`.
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
