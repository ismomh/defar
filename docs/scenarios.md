# Scénarios

Un scénario est un cas concret qui dit ce que l'application doit faire : il part du jeu d'essai, fait agir des personas étape par étape et vérifie ce qui en résulte. Les mêmes scénarios servent au cadrage (l'analyste les relit), à la vérification de l'application (rangs de [`fabrication.md`](fabrication.md)) et à celle des parties à implémenter. Ils ne parlent qu'au [contrat d'API](contrat-api.md) et à son **mode essai** : ils se jouent contre le moteur de référence ([`execution.md`](execution.md)) ou contre n'importe quelle cible, avec le même verdict.

| Fichier | Rôle |
|---|---|
| `features/<nom>/scenarios.json` | scénarios d'une fonctionnalité (schéma `schemas/scenarios.schema.json`) |
| `trial.json` (racine du projet) | jeu d'essai : horloge, personas et données propres au projet (schéma `schemas/trial.schema.json`) |
| `data/*.json` | données de référence (`kind: "seed"`, livrées) et d'essai (`kind: "sample"`, essai seulement) |
| `src/execution/scenarios.js` | exécuteur (`jouerScenarios`, transports local et HTTP, compte rendu) |
| `bin/scenarios.js` | commande `npm run scenarios` |

## Le jeu d'essai

`trial.json` :

```json
{
  "clock": "2027-01-04T08:00",
  "personas": {
    "awa": { "label": "Awa Diop, agent du service des études", "login": "A001", "roles": ["agent"] },
    "fatou": { "label": "Fatou Ndiaye, gestionnaire des salles", "login": "A003", "roles": ["agent", "gestionnaire-salles"] }
  }
}
```

- `clock` : l'instant auquel le jeu d'essai est cohérent (fuseau de l'application sans décalage). Chaque scénario démarre à cet instant, sauf son propre `at`. Sans `clock`, l'horloge n'est pas figée.
- `personas` : utilisateurs fictifs, désignés dans les scénarios par leur identifiant (`awa`). `login` est leur identifiant de connexion, c'est-à-dire la valeur de l'attribut `auth.user.login` de leur enregistrement (`rh-socle:Agent.matricule = "A001"`) ; il vaut l'identifiant du persona s'il n'est pas donné. `roles` : rôles **applicatifs** du manifeste.

- `data` (facultatif) : **annuaire et données propres au projet**, pour toute entité d'un module du projet, catalogue compris, désignée par son nom qualifié. C'est là qu'un projet déclare une persona que le jeu d'essai du catalogue ne connaît pas, par exemple la DRH de `examples/conges` et son service :

```json
"personas": { "khady": { "label": "Khady Sarr, DRH", "login": "A010", "roles": ["drh"] } },
"data": [
  { "entity": "rh-socle:Structure", "rows": [{ "code": "RH", "libelle": "Service des ressources humaines", "parent": "DG", "responsable": "A010" }] },
  { "entity": "rh-socle:Agent", "rows": [{ "matricule": "A010", "nomComplet": "Khady Sarr", "structure": "RH" }] }
]
```

  Ces lignes sont des données d'essai : chargées après celles des modules (elles peuvent les citer, et les modules peuvent les citer aussi), vérifiées comme une ligne de `data/*.json` (entité connue, membres obligatoires, clés uniques avec celles du catalogue), jamais livrées en production. La persona y trouve son enregistrement d'utilisateur ; les règles qui lisent l'annuaire (`roleMembers`, `rh-socle:managerOf`…) la voient comme les autres, sur les deux cibles (la résolution les ajoute à `data` de `essai.json`).

- `services` (facultatif) : le **simulateur** des appels sortants ([`execution.md`](execution.md), « Simulateur »), par service qualifié puis par opération. Il n'existe qu'en mode essai : aucune cible n'appelle un vrai service à l'essai.

```json
"services": { "dossiers:registre": { "enregistrerDossier": { "status": 201, "body": { "numero": "REG-2027-0001" } } } }
```

  | Simulation | Effet |
  |---|---|
  | `{ "status", "body"? }` | chaque tentative reçoit cette réponse |
  | `[ r1, r2, … ]` | la tentative n **de chaque appel** reçoit `rn`, la dernière se répète (pas de compteur par opération : deux appels d'un même `forEach` reçoivent la même suite) |
  | `{ "timeout": true }` | délai dépassé, sans attente réelle |

  Une opération non simulée répond `200` sans corps (le validateur avertit : `appel-non-simule`). Le simulateur contrôle d'abord le corps de la requête contre le schéma de l'opération et répond `400` s'il n'est pas conforme. Réponses statiques : rien de la requête n'y est repris.

Les données d'essai (`kind: "sample"`) suivent la forme des jeux de données : une ligne par enregistrement, `_ref` pour la nommer, une relation par la clé métier de la cible ou par `{ "ref": nom }` :

```json
{ "_ref": "point-projet", "objet": "Point projet SI", "salle": "Baobab", "demandeur": "A001",
  "debut": "2027-01-05T10:00", "fin": "2027-01-05T11:00", "participants": 6, "statut": "SOUMISE" }
```

**Fichiers d'essai.** Un attribut `file` ou `image` d'une ligne d'essai cite un fichier rangé sous `data/files/` de son module ([`metamodele.md`](metamodele.md), « Ressources ») : `{ "resource": "data/files/baobab.png" }` dans `data/*.json` (chemin relatif au module), `{ "resource": "modules/reservations/data/files/baobab.png" }` dans les `data` de `trial.json` (chemin depuis la racine du projet). PNG, JPEG ou PDF, 1 Mio au plus, et les règles de l'attribut (`accept`, `maxSize`, pas de PDF pour une `image`) : sinon `valeur-invalide` ; absent, `ressource-introuvable`. Le fichier est chargé avec le jeu d'essai comme s'il avait été déposé (nom : celui du fichier ; déposant vide ; identifiant déduit de son empreinte et de son nom, le même sur toutes les cibles : [`modele-resolu.md`](modele-resolu.md), « Ressources »). Un scénario le lit donc comme tout fichier déposé ; la situation de départ d'un scénario (`given`) et les données de référence (`seed`) ne citent pas de fichier d'essai.

```json
{ "nom": "Baobab", "type": "REUNION", "capacite": 12, "photo": { "resource": "data/files/baobab.png" } }
```

Le jeu d'essai résolu (`essai.json`, produit par `npm run resoudre -- … --sortie`) contient `clock`, `personas`, `data` (jeux d'essai des modules puis données propres de `trial.json`, entités qualifiées ; un fichier d'essai y est cité par `{ "resource": <empreinte>, "name", "mediaType" }`, ses octets à côté, dans `ressources/`) et `scenarios` (voir « Résolution »).

## Format d'un scénario

```json
{
  "id": "reservation-nominale",
  "label": "Une réservation soumise est validée par le chef de service, puis par le gestionnaire des salles",
  "steps": [
    {
      "label": "Awa prépare sa réservation : elle en est le demandeur, et la durée se calcule",
      "as": "awa", "create": "Reservation", "name": "reunion",
      "with": { "objet": "Réunion d'équipe", "salle": "Baobab", "debut": "2027-01-11T09:00", "fin": "2027-01-11T10:30", "participants": 8 },
      "expect": {
        "values": { "statut": "BROUILLON", "demandeur": "A001", "duree": 1.5, "salle.capacite": 12 },
        "can": ["update", "delete", "soumettre"],
        "cannot": ["valider", "rejeter", "annuler"]
      }
    },
    {
      "as": "awa", "transition": "soumettre", "on": "reunion",
      "expect": { "values": { "statut": "SOUMISE" }, "awaiting": ["moussa"], "notified": [{ "to": "moussa", "template": "approval-requested" }] }
    }
  ]
}
```

| Propriété | Rôle |
|---|---|
| `id` | identifiant unique dans le module (kebab-case) |
| `label` | ce que le scénario démontre, en une phrase |
| `description` | facultatif |
| `at` | instant de départ, à la place de l'horloge du jeu d'essai |
| `given` | données ajoutées au jeu d'essai avant la première étape : `[{ "entity", "rows" }]`, lignes comme dans un jeu de données (`_ref` compris) |
| `covers` | éléments du module que le scénario vérifie : `rules.<nom>`, `subscriptions.<id>`, `roles.<nom>`, `screens.<id>`, `features.<nom>`, `api.<id>`, `events.<Nom>`, `settings.<nom>`, `entities.<Entité>.attributes.<attribut>` |
| `settings` | valeurs des paramètres applicatifs au départ du scénario : `{ nom ou module:nom : valeur }`, posées à la réinitialisation (les autres gardent leur défaut ; le jeu d'essai part des défauts) |
| `importClosed` | `true` : la fenêtre de reprise de données est fermée pendant le scénario (`importClosed` de `POST /api/essai/reinitialiser`) ; une étape `import` est refusée par `import-closed` |
| `holdout` | scénario **tenu à l'écart** : jamais montré à qui écrit une partie à implémenter, joué ensuite pour la vérifier |
| `steps` | étapes, dans l'ordre |

`covers` relie un scénario aux parties à implémenter qu'il exerce (par l'`element` de [`modele-resolu.md`](modele-resolu.md#toimplement)) : c'est ce que lit le rang 5 de la chaîne et ce que donne l'atelier à l'agent. `holdout` n'a aucun effet sur l'exécution elle-même : l'exécuteur joue tous les scénarios et marque `[tenu à l'écart]` dans son compte rendu ; c'est l'atelier (`npm run implementer`) qui retire ces scénarios de la copie de travail ([`fabrication.md`](fabrication.md#implémenter--latelier-des-parties-à-implémenter)).

### Désigner une instance

- par un **nom** : `_ref` d'une ligne du jeu d'essai ou de `given`, ou `name` donné par une étape `create` précédente (`"on": "reunion"`) ;
- par son **entité et sa clé métier** : `{ "entity": "Salle", "key": "Baobab" }` (entité du module, ou `module:Entité`) ; une clé de type date s'écrit `AAAA-MM-JJ` (`{ "entity": "JourFerie", "key": "2027-04-04" }`), une clé entière en nombre ou en chaîne (forme canonique, `src/cles.js`).

### Valeurs (`with`, `expect.values`)

Comme dans un jeu de données : un attribut par sa valeur JSON ; une relation par la **clé métier** de la cible ou `{ "ref": nom }` ; une relation vers plusieurs par une liste ; une composition par la liste de ses lignes. Dans `expect.values`, les clés peuvent être des chemins à travers les relations (`"salle.capacite"`).

## Étapes

Une étape contient **une seule action**, éventuellement `as` (le persona qui agit), `label`, et `expect` (ce qu'on attend). **Sans `expect`, l'action doit réussir.**

| Action | Propriétés | Appel du contrat | Instance observée |
|---|---|---|---|
| `create: <Entité>` | `with`, `name`, `transition` | `POST /api/data/{module}/{Entité}` (avec `transition` : `?transition=t`, création suivie de la transition dans une seule transaction) | l'instance créée (et nommée par `name`) |
| `update: <instance>` | `with` | `PATCH /api/data/…/{id}` | l'instance |
| `delete: <instance>` | — | `DELETE /api/data/…/{id}` | l'instance |
| `transition: <id>` | `on`, `with` (attributs exigés) | `POST /api/data/…/{id}/transitions/{id}` corps `{ "values": with }` | l'instance de `on` |
| `read: <instance>` | — | `GET /api/data/…/{id}` | l'instance |
| `list: <Entité>` | `screen`, `view` (vue d'une liste de cet écran), `filter` (règle `filter`), `search` | `GET /api/data/{module}/{Entité}` avec `size=200`, `screen`, `q`, `filter={"rule":…}` ; la règle de la vue et celle de l'étape se composent par « et », le tri de la vue passe dans `sort` | aucune |
| `aggregate: { screen, component }` ou `aggregate: { entity, group, measure, filter, sort, limit }` | — | `GET /api/data/{module}/{Entité}/aggregate` (voir ci-dessous) | aucune |
| `calendar: { screen, component, period }` | — | `GET /api/meta/app` puis `GET /api/data/{module}/{Entité}` (voir ci-dessous) | aucune |
| `export: { screen, table, filter, search }` | — | `GET /api/screens/{module}/{écran}/export?format=values` avec `table`, `q`, `filter={"rule":…}` | aucune |
| `validate: { screen, step }` | `with`, `on` (enregistrement en modification) | `POST /api/screens/{module}/{écran}/validate?step=n` corps `with` (plus `id` de `on`) | l'instance de `on` |
| `setting: <paramètre>` | `value`, `version` | `GET /api/settings` (pour lire la `_version` courante, sauf si l'étape donne `version`) puis `PUT /api/settings/{module}/{nom}` `{ "value", "_version" }` | aucune |
| `import: <reprise>` | `file`, `apply` | `POST /api/imports/{module}/{nom}/check` (multipart, champ `file`) ; avec `apply: true`, puis `POST …/runs/{id}/apply` (même fichier, `plan` rendu par le contrôle) | aucune (le lot) |
| `replace: { by, for?, from, to, modules? }` | — | `POST /api/replacements` ; les personas deviennent des logins | aucune |
| `replace: { by, for?, stop: true }` | — | `GET /api/replacements` (puis `scope=managed` avec `for`) pour trouver la ligne en cours ou à venir, puis `POST …/{id}/stop` | aucune |
| `wait: <durée>` | — | `POST /api/essai/horloge` `{ "avancer": durée }` (anonyme) | aucune |
| `emit: <Événement>` | `with` (charge utile), `on` | `POST /api/essai/evenement` `{ event, payload: with, record }` (anonyme) | aucune |

- `as` : les appels sont faits au nom de ce persona (en HTTP : authentification Basic `persona:persona`). Sans `as`, l'appel est anonyme (à réserver à `wait` et `emit`).
- Les valeurs de `with` sont traduites pour l'API : chaque relation désignée par clé métier ou `{ ref }` devient l'identifiant de l'enregistrement (`POST /api/essai/resoudre` pour une clé métier). La charge utile d'un `emit` est transmise **telle quelle** (un enregistrement y figure par sa clé métier, comme dans un vrai événement). Un événement qui lance une action en phrases doit dire à propos de quelle fiche il arrive (`on`) : sans elle, l'action n'a pas de fiche de départ (`lancement-d-action-invalide`).
- `aggregate`, **forme écran** : l'exécuteur lit `/api/meta/app` au nom du persona, y cherche l'écran puis le composant d'`id` donné ; s'il est absent (pas d'accès à la fonctionnalité, composant retiré par `roles` ou parce qu'il n'est pas calculable pour ce persona), l'action est refusée avec le code `forbidden`. Sinon la requête reprend le composant servi (`entity`, `source`, règle `filter`, `group`, `measure`, `sort`, `limit`) : c'est ce que voit l'utilisateur. **Forme libre** : les mêmes propriétés écrites dans l'étape (`filter` est un nom de règle, comme pour `list`).

  ```json
  { "as": "khady", "aggregate": { "screen": "tableau-absences", "component": "absences-par-service" },
    "expect": { "rows": [ { "agent.structure": "ETU", "count": 1, "sum:joursOuvres": 2 },
                          { "agent.structure": "LOG", "count": 2, "sum:joursOuvres": 9 } ], "total": 2 } }
  ```

- `calendar` : comme l'`aggregate` en forme écran, l'exécuteur lit `/api/meta/app` au nom du persona et y cherche le composant `calendar` d'`id` donné dans l'écran (du module du scénario) ; absent (fonctionnalité inaccessible, composant à `roles`, ou retiré parce que `from`, `to` ou `lane` n'est pas lisible), l'action est refusée avec le code `forbidden`. Sinon il lit la liste que lit le calendrier pour la fenêtre `period` (`AAAA-MM-JJ/AAAA-MM-JJ`, premier et dernier jour compris) : `size=200`, `sort=<from>`, `fields`, `filter` = règle `filter` du composant et filtre de fenêtre (`requeteCalendrier` de `src/calendrier.js`, [contrat](contrat-api.md#calendrier)). `contains`, `excludes`, `count` et `lanes` portent sur cette liste.

  ```json
  { "as": "fatou", "calendar": { "screen": "planning-salles", "component": "planning", "period": "2027-01-04/2027-01-10" },
    "expect": { "count": 2, "contains": ["point-projet", "comite-direction"], "lanes": ["Baobab", "Teranga"] } }
  ```

- `export` : exporte un tableau d'un écran (nom court ou `module:écran`) au nom du persona et juge ses valeurs canoniques ([`contrat-api.md`](contrat-api.md), « Export d'un tableau »). `table` est l'`id` du tableau (facultatif), `filter` une règle `filter`, `search` un texte. Les colonnes se nomment par leur titre, celui du fichier :

  ```json
  { "as": "khady", "export": { "screen": "tableau-absences", "table": "absences-par-service" },
    "expect": { "count": 2, "columns": ["Service", "Demandes", "Agents absents", "Jours ouvrés"],
                "lines": [{ "Service": "Service des études", "Demandes": 1 }] } }
  ```

- `validate` : valide à blanc l'étape `step` d'un écran `wizard` (du module du scénario) ; rien n'est enregistré. Les relations de `with` sont traduites comme pour `create`. La réponse est `{ "errors": [...] }`, comparée par `errors`.
- `setting` : change la valeur d'un paramètre applicatif (nom court, qualifié par le module du scénario, ou `module:nom`) au nom du persona, par l'API. Refus possibles : `forbidden` (pas de droit `write`), `range` (hors des bornes), `format` (mauvais type, code d'énumération inconnu), `conflict` (`version` périmée, donnée par l'étape pour simuler deux administrateurs). Une valeur hors des bornes dans une étape **sans** `refused`, ou dans les `settings` du scénario, est refusée par le validateur (`parametre-applicatif-hors-bornes`).

  ```json
  { "as": "drh", "setting": "seuilValidationDrh", "value": 8 },
  { "as": "agent", "setting": "seuilValidationDrh", "value": 8, "expect": { "refused": "forbidden" } }
  ```

- `import` : reprise de données (nom court, reprise du module du scénario, ou `module:nom` ; [`metamodele.md`](metamodele.md), « Reprise de données »). `file` est le nom d'un fichier d'import d'essai rangé sous `imports/` du module de la reprise ; l'exécuteur en envoie les octets, pris dans les ressources de l'essai (la même étape se joue contre une cible distante). Sans `apply`, l'étape contrôle à blanc ; avec `apply: true`, elle contrôle puis applique le lot sur le plan rendu, et le constat porte sur l'application (un contrôle qui a des lignes refusées fait refuser l'application : `import-has-rejections`). Refus usuels : `forbidden` (rubrique `imports` ou droit d'écriture absents), `import-closed` (fenêtre fermée, `importClosed: true` du scénario). Une étape `import` d'un scénario tenu à l'écart masque son fichier à l'assistant.

  ```json
  { "as": "mariama", "import": "demandes", "file": "demandes-essai.csv",
    "expect": { "import": { "created": 3, "rejected": 1, "errors": [{ "line": 5, "column": "Catégorie", "code": "reference" }] } } },
  { "as": "mariama", "import": "demandes", "file": "demandes-essai-corrige.csv", "apply": true,
    "expect": { "import": { "created": 4, "rejected": 0 }, "emitted": [], "notified": [] } }
  ```

- `replace` : remplacement d'un approbateur absent ([`contrat-api.md`](contrat-api.md), « Remplacements »). Le persona nomme `by`, du jour `from` au jour `to` compris, pour lui-même ou, s'il gère les remplacements, pour `for` ; avec `stop`, il met fin à ce remplacement. Refus possibles : `forbidden`, `self`, `unique`, `noEffect`, `notInPast`, `after`, `max`.

  ```json
  { "as": "ibrahima", "replace": { "by": "mariama", "from": "2027-01-04", "to": "2027-01-15" } },
  { "as": "mariama", "transition": "valider", "on": "demande",
    "expect": { "history": { "last": [{ "kind": "step", "by": { "persona": "mariama" }, "onBehalfOf": { "persona": "ibrahima" } }] } } },
  { "as": "ibrahima", "replace": { "by": "mariama", "stop": true } }
  ```

- `wait` : durée ISO 8601 (`P3D`, `PT2H`, `P1W`, `PT30S` ; années, mois, semaines, jours, heures, minutes, secondes, comme les délais des circuits ; les durées sont fixes : un mois vaut 30 jours, une année 365) ; l'horloge avance et les échéances (relances, escalades) sont traitées.

## Constats (`expect`)

| Constat | Vérifie |
|---|---|
| `refused` | `true` : l'action est refusée (statut 400 à 499). Une chaîne : refusée **et** ce motif figure dans le refus : le `code` du problème (`forbidden`, `not-found`, `transition-not-available`, `in-use`, `conflict`…), le `code` d'une de ses erreurs (`required`, `after`, `unique`, `min`…) ou la règle en cause, avec ou sans module (`pasDeChevauchement`, `reservations:pasDeChevauchement`) |
| `values` | valeurs de l'instance observée **après** l'action, lues sans contrôle de droits (`POST /api/essai/observer`) |
| `awaiting` | personas dont une décision d'approbation est attendue sur l'instance observée (ensemble, ordre indifférent ; `[]` : personne) |
| `history` | historique de l'instance observée (actes du cycle de vie, [`execution.md`](execution.md), « Historique »), lu sans contrôle de droits (`POST /api/essai/observer` avec `history: true`, même pour une instance supprimée) : une liste d'entrées attendues **dans l'ordre et en même nombre**, ou `{ "last": [...] }` pour les dernières seulement (suffixe). Chaque entrée ne compare que les champs qu'elle cite (`kind`, `transition`, `transitionLabel`, `from`, `fromLabel`, `to`, `toLabel`, `circuit`, `circuitLabel`, `step`, `rank`, `stepLabel`, `openedAt`, `outcome`, `closedBy`, `values`, `at`, `source`) ; `by` s'écrit par persona, `{ "persona": "moussa" }`, ou `{ "system": true }` pour le système ; `onBehalfOf` s'écrit par persona, ou `null` pour une décision prise en son nom ; `roles` cite tous les rôles notés, `["module:rôle"]`, dans un ordre quelconque, ou `[]` quand l'entrée n'en note aucun ; `values` ne compare que les membres qu'il cite, une relation par sa clé métier ou `{ "ref": nom }` |
| `changes` | journal des modifications de l'instance observée et de ses lignes ([`execution.md`](execution.md), « Journal des modifications »), lu sans contrôle de droits ; même forme que `history` : la liste entière, ou `{ "last": [...] }`. Une entrée cite `kind`, `entity` (nom court), `by`, `onBehalfOf`, `roles`, `source`, `transition`, et `values` par membre : `{ "libelle": { "before": "Échele", "after": "Échelle" } }`, une relation par sa clé métier ou `{ "ref": nom }`, `{ "concealed": true }` pour une valeur tue |
| `document` | document de l'instance observée ([`execution.md`](execution.md), « Documents »), lu sans contrôle de droits (`POST /api/essai/observer` avec `document: { name, produced }`) : `{ "name", "produced"?, "fields" }`. `name` est le nom du document (du module de l'entité, ou `module:nom`) ; sans `produced`, les valeurs du document à la demande calculées comme le système ; avec `"produced": true`, celles jointes au dernier document figé (`valeurs.json`), et le constat échoue s'il n'y en a pas. `definitive` est comparé d'office (vrai seulement avec `produced`). Seuls les champs cités sont comparés, sur les **valeurs canoniques**, jamais sur les octets : un texte, un booléen, `null` tels quels ; le `by` d'une étape ou d'une transition par persona, `{ "persona": "moussa" }` (son nom, tel que le sert `/api/meta/session`) ; une signature `{ "image": "<sha256>" \| null, "by": { "persona": … } }` (le login du persona ; `image` comparée si elle est citée) ; un code de vérification `{ "resolves": true }` (la route de vérification le résout vers ce document) |
| `can`, `cannot` | ce que le persona peut (ne peut pas) faire sur l'instance **dans la réponse** : `update`, `delete` (`_allowed.update/delete`) ou un identifiant de transition (`_allowed.transitions`) |
| `hidden` | attributs **absents** de la réponse (illisibles pour le persona) |
| `count` | avec `list` ou `calendar` : `total` de la liste ; avec `export` : nombre de lignes exportées |
| `columns` | avec `export` : titres des colonnes, tous, dans l'ordre |
| `lines` | avec `export` : lignes contenues dans le fichier, chacune par quelques valeurs (`{ titre: valeur }`) |
| `contains`, `excludes` | avec `list` ou `calendar` : instances présentes (absentes) dans la page rendue (taille 200) |
| `lanes` | avec `calendar` : lignes du planning, **dans l'ordre**, en même nombre : les valeurs de `lane` présentes dans la liste lue, rangées comme les groupes d'un agrégat (`ordonnerLignes`), la ligne « Non renseigné » en dernier ; chacune s'écrit par la clé métier (ou `{ "ref": nom }`) d'une relation, le code d'une énumération, la valeur, ou `null` pour « Non renseigné » |
| `errors` | avec `validate` : ensemble exact des erreurs rendues, ordre indifférent ; chaque erreur attendue ne compare que ce qu'elle cite : `path`, `code`, `rule` (avec ou sans module), `step` (`null` : étape inconnue) ; `[]` : aucune erreur |
| `rows` | avec `aggregate` : rangées attendues, **dans l'ordre**, en même nombre ; chaque rangée ne compare que les colonnes qu'elle cite (par leur clé, `sum:joursOuvres`) ; une valeur de relation s'écrit par la clé métier de la cible ou `{ "ref": nom }` et se compare par identifiant |
| `total`, `truncated` | avec `aggregate` : nombre de groupes avant `limit`, et si la réponse est tronquée |
| `import` | avec `import` : le lot contrôlé ou appliqué. Les comptes cités (`created`, `updated`, `unchanged`, `rejected`, `warnings`, nombre de lignes à avertissement) sont comparés ; `errors` et `lineWarnings`, s'ils sont cités, sont les listes **entières** des erreurs et des avertissements des lignes, **dans l'ordre des lignes** (puis de la ligne), chacun `{ line, code, column? }`, la colonne comparée si elle est citée ; `[]` : aucune. Les messages et les empreintes ne sont jamais comparés |
| `notified` | notifications produites par l'action : ensemble exact de `{ to: persona, template }`, ordre indifférent ; `[]` : aucune |
| `emailed` | courriels composés par l'action (`/api/essai/courriels`, `status: "composed"`) : même forme et même comparaison que `notified`. Une personne sans adresse valable n'en reçoit pas. Rejoué seulement sur une cible qui déclare `courriels` |
| `emitted` | événements émis par l'action : ensemble exact (avec répétitions), ordre indifférent ; `[]` : aucun |
| `called` | tentatives d'appel sortant faites pendant l'étape (`/api/essai/appels`) : ensemble exact (avec répétitions), ordre indifférent ; chaque tentative attendue ne compare que ce qu'elle cite : `service` (court, qualifié par le module du scénario, ou qualifié), `operation`, `body` (par inclusion : les propriétés citées, à toute profondeur ; une liste élément par élément), `status` (`null` : pas de réponse), `timeout`, `outcome` (`succeeded`, `retrying`, `failed`) ; `[]` : aucune tentative |

Règles communes :

- **Une réponse 5xx fait toujours échouer l'étape.** Une action refusée sans `refused`, ou réussie avec `refused`, aussi.
- **Toute réaction en échec** consignée pendant l'étape (`/api/essai/echecs`) fait échouer l'étape, qu'un constat la concerne ou non ; de même un **minuteur en échec** et un événement non livré (profondeur dépassée, `chaine-trop-longue`).
- **Une tentative d'appel `failed`** faite pendant l'étape fait échouer l'étape, **sauf si l'étape porte `called`** (qui doit alors la citer, l'ensemble étant exact). Une tentative `retrying` ne fait rien échouer.
- `notified`, `emitted` et `called` ne sont contrôlés que s'ils sont présents. Ils portent sur ce qui est apparu dans les journaux d'essai **pendant l'étape** (actions, réactions aux événements, échéances, minuteurs, tentatives d'appel). Pour une étape `emit`, l'événement simulé lui-même n'est pas compté parmi les événements émis.
- `notified.to` est un persona : le login du destinataire est ramené au persona qui le porte. `template` est qualifié par le module du scénario, sauf les modèles intégrés `approval-requested` et `approval-reminder`.
- `values`, `awaiting`, `history`, `document` exigent une instance observée ; `can`, `cannot`, `hidden` exigent que la réponse soit un enregistrement visible (une transition après laquelle le persona ne voit plus l'instance rend `{ "id" }` : ces constats échouent) ; `count`, `contains`, `excludes` exigent une liste ; `rows`, `total`, `truncated` un agrégat ; `lanes` un `calendar` à `lane` ; `errors` un `validate` ; `import` une étape `import` qui n'est pas refusée.

### Comparaison des valeurs

- Une relation observée (`{ id, key, _display }`) se compare à sa **clé métier** (à défaut son identifiant), ou à `{ "ref": nom }` par identifiant.
- Deux chaînes qui sont des instants se comparent comme instants (une valeur sans décalage est lue dans le fuseau de l'application) : `"2027-01-11T09:00"` égale `"2027-01-11T09:00:00Z"` à Dakar. Deux heures se comparent comme heures (`"09:00"` égale `"09:00:00"`).
- Une liste se compare élément par élément, dans l'ordre.
- Sinon, égalité stricte (`1.5` n'égale pas `"1.5"`) ; une valeur absente vaut `null`.

## Déroulement

Pour chaque scénario :

1. `POST /api/essai/reinitialiser` avec `clock` = `at` du scénario, sinon `clock` du jeu d'essai, `given`, `services` et `settings` du scénario s'il en porte : les données sont vidées, l'horloge figée, puis rechargées les données de référence, les données d'essai et `given` ; les simulations du scénario remplacent celles du jeu d'essai pour les opérations qu'il cite ; les paramètres applicatifs reviennent à leur défaut, puis prennent les valeurs du scénario ; les minuteurs sont initialisés (sans exécution). Les noms `_ref` rendus (`refs`) deviennent les noms du scénario.
2. Les journaux d'essai (`evenements`, `notifications`, `echecs`, et `appels` si le modèle déclare des services) sont relevés, pour ne compter ensuite que ce que produit chaque étape.
3. Chaque étape : l'action, puis lecture des nouveautés des journaux, puis les constats.
4. **La première étape en échec arrête le scénario** (les suivantes en dépendent). Un échec de mise en place (réinitialisation) fait échouer le scénario sans étape.

Les scénarios sont indépendants : chacun repart du jeu d'essai.

**Simulations d'un scénario.** Un scénario peut porter `services`, de même forme que celui du jeu d'essai, avec des noms de service courts (qualifiés par son module) ou qualifiés. Exemple : un registre indisponible une fois, puis qui accepte ; l'appel part avec la transition, la reprise une minute plus tard (`wait` fait le passage, voir [`execution.md`](execution.md), « Passage à l'essai ») :

```json
{
  "id": "registre-reprise",
  "label": "Le registre est indisponible une fois ; l'enregistrement est repris puis accepté",
  "services": { "registre": { "enregistrerDossier": [ { "status": 503 }, { "status": 201, "body": { "numero": "REG-2027-0042" } } ] } },
  "given": [ { "entity": "Dossier", "rows": [ { "_ref": "dossier", "reference": "D1", "echeance": "2027-01-10" } ] } ],
  "steps": [
    { "as": "awa", "transition": "transmettre", "on": "dossier",
      "expect": { "called": [ { "service": "registre", "operation": "enregistrerDossier", "body": { "statut": "TRANSMIS" }, "status": 503, "outcome": "retrying" } ] } },
    { "wait": "PT1M", "expect": { "called": [ { "status": 201, "outcome": "succeeded" } ], "emitted": ["DossierEnregistre"] } },
    { "as": "awa", "read": "dossier", "expect": { "values": { "referenceExterne": "REG-2027-0042" } } }
  ]
}
```

**Minuteurs.** Aucun minuteur ne se déclenche sans `wait` : une étape `wait` fait le passage (échéances d'approbation, minuteurs échus, livraison, tentatives dues). Les échéances manquées pendant un `wait` sont fusionnées : `{ "wait": "P6D" }` exécute un minuteur quotidien **une** fois.

L'application d'épreuve `examples/epreuve-primitives` montre ces constats sur un cas lisible : classement de nuit des brouillons périmés (`forEach`, brouillon supprimé non retenu, fusion des nuits manquées sans rattrapage, cas limites tenus à l'écart dont le filtre évalué à l'heure du passage), dans un fuseau décalé d'UTC (`Europe/Paris`), rappel du lundi (minuteur sans enregistrement), commande au fournisseur acceptée, reprise après `503` puis délai dépassé, refus `422` et échec définitif après six tentatives (`onFailure`), transitions réservées au système refusées à tous.

Exemple de relance (`valider-reservation`) : `point-projet`, chargé à l'état `SOUMISE` le 4 janvier à 8 h, a ouvert son circuit au chargement, sans notification ; l'étape « Chef de service » a un délai `P2D` avec relance.

```json
{ "wait": "P1D", "expect": { "notified": [] } },
{ "wait": "P2D", "expect": { "notified": [{ "to": "moussa", "template": "approval-reminder" }] } },
{ "as": "moussa", "transition": "valider", "on": "point-projet", "expect": { "awaiting": ["fatou"] } },
{ "wait": "P5D", "expect": { "notified": [] } }
```

## Scénarios de mise à jour

Quand une version est en service, un scénario peut commencer sur elle et finir sur la suivante. Il s'écrit dans `releases/scenarios.json`, à la racine du projet ([`conception-mise-a-jour.md`](conception-mise-a-jour.md), M11 ; schéma `update-scenarios`).

```json
{
  "from": "0.1.0",
  "scenarios": [{
    "id": "demande-en-cours", "module": "reservations",
    "label": "Une demande soumise avant la mise à jour finit avec les visas de sa version",
    "covers": ["reservations:reserver-salle/workflow.valider"],
    "before": [
      { "as": "awa", "create": "Reservation", "name": "reunion", "with": { "objet": "Réunion", "salle": "Baobab", "debut": "2027-01-11T09:00", "fin": "2027-01-11T10:30", "participants": 8 } },
      { "as": "awa", "transition": "soumettre", "on": "reunion", "expect": { "awaiting": ["moussa"] } }
    ],
    "after": [
      { "as": "moussa", "transition": "valider", "on": "reunion", "expect": { "awaiting": ["fatou"] } }
    ]
  }]
}
```

- `before` et `given` portent les noms de la version en service, `after` ceux du projet. Les étapes sont celles de tout scénario, sauf `import`. Un nom donné avant vaut encore après.
- `covers` cite les changements du plan que le scénario éprouve (leur `element`, `mettre-a-jour --plan --json`) : réussi, il lève la réserve du bon sur ce circuit ou cet état.
- L'horloge ne bouge pas pendant la mise à jour. Les simulations de services sont ensuite celles du jeu d'essai.
- La version en service repart de son propre jeu d'essai, gardé avec elle (`releases/<version>/trial.json`, sans scénarios). Une version archivée avant qu'il le soit ne se rejoue pas, et le bon le dit.
- Seule une cible qui a une vraie base les joue ; la référence n'a pas de migration.

À la mise en service, le fichier suit la version, sous `releases/<version>/scenarios.json`.

## Résolution

`resoudreProjet` (voir [`modele-resolu.md`](modele-resolu.md)) rend les scénarios de tous les modules dans `essai.scenarios`, références qualifiées par le module du fichier :

- `id` → `module:id` ; ajout de `module` et `feature` (qualifiée) ; `covers` → `module:catégorie.nom` ;
- `given[].entity`, `create`, `list`, `emit` → qualifiés ; les instances `{ entity, key }` de `update`, `delete`, `read`, `on`, `contains`, `excludes` → entité qualifiée (un nom reste un nom) ;
- `screen` → `module:écran` ; `filter` → règle qualifiée ; dans `calendar` et `validate`, `screen` → `module:écran` ; dans `aggregate`, `screen` → `module:écran`, `entity` → qualifiée, `filter` → règle qualifiée (`component`, `group`, `measure`, `sort` restent tels quels) ; `emitted` → qualifiés ; `notified[].template` → qualifié sauf modèles intégrés ; `services` (clés) et `called[].service` → services qualifiés ; `settings` (clés) et `setting` d'une étape → paramètres qualifiés ; `import` → reprise qualifiée, et `file` → `{ resource: <empreinte>, name, mediaType }`, le fichier entrant dans les ressources de l'essai.

```json
{ "id": "reservations:agent-parti", "module": "reservations", "feature": "reservations:reserver-salle",
  "covers": ["reservations:subscriptions.liberer-salles-agent-parti"],
  "given": [ { "entity": "reservations:Reservation", "rows": [ … ] } ],
  "steps": [ { "label": "Le socle RH annonce le départ d'Awa", "emit": "rh-socle:AgentParti", "with": { "matricule": "A001", "structure": "ETU" } }, … ] }
```

## Exécuteur

```
npm run scenarios -- <projet> [--catalogue <dossier>] [--seulement <id>]… [--url <http://hôte:port> [--sans-historique]] [--json]
```

- Sans `--url` : contre le moteur de référence, dans le processus (transport local : le routeur de l'API est appelé directement, sans HTTP).
- Avec `--url` : contre une application **démarrée en mode essai** à cette adresse (transport HTTP). Le projet est tout de même chargé et résolu localement : l'exécuteur en tire le modèle (entités, pour traduire les valeurs), le jeu d'essai et les scénarios.
- `--sans-historique` (avec `--url`) : les constats `history` ne sont pas rejoués, pour l'application d'une cible qui ne sert pas encore `GET …/_history` (`spring-react` jusqu'à l'étape 2 du chantier 18) ; le rapport dit combien ont été laissés de côté. Avec `--cible`, c'est le contrat de la cible (`historique`) qui en décide.
- `--seulement` : identifiant qualifié (`reservations:agent-parti`) ou court (`agent-parti`), répétable.
- `--json` : le bilan `{ ok, total, reussis, resultats, absentes }`, chaque résultat portant `id`, `label`, `feature`, `holdout`, `covers`, `steps`, `ok`, `etapes` (`index`, `label`, `as`, `action`, `ok`, `erreurs`), ou `erreur` si la mise en place a échoué. Sans `--json`, un compte rendu lisible (`✔`/`✘` par scénario, étapes en échec détaillées) et, contre la référence, la liste des parties à implémenter sans implémentation.
- Code de sortie : 0 si tous les scénarios passent, 1 sinon (ou si le projet est invalide).

```
$ npm run scenarios -- examples/gestion-salles --catalogue examples/catalogue
✔ reservations:reservation-nominale — Une réservation soumise est validée par le chef de service, puis par le gestionnaire des salles
✔ reservations:creneaux-qui-se-suivent — Deux créneaux qui se suivent, ou dont l'un contient l'autre [tenu à l'écart]
…
20 scénario(s) : 20 réussi(s), 0 en échec
```

En programme : `jouerScenarios({ modele, essai, transport, scenarios?, historique?, apres?, ressources? })` (`ressources` : celles de `resoudreProjet`, d'où l'étape `import` tire les octets de ses fichiers ; sans elles, une étape `import` échoue) (`historique: false` : les constats `history` ne sont pas rejoués, et le bilan les compte dans `historiqueNonRejoue` ; `apres(scenario, { noms, appel })`, appelée à la fin d'un scénario réussi, avant la remise à zéro, rend une valeur jointe à son résultat (`apres`) : l'approbation d'un document y lit le rendu de l'enregistrement nommé, [`fabrication.md`](fabrication.md), « Documents »), avec `transportLocal(api)` ou `transportHttp(url)` ; un transport est une fonction `(méthode, chemin, { requete, corps, persona, multipart? }) → { status, corps, type? }` (avec `multipart`, `corps` vaut `{ name, contentType, content (base64), …champs }` : `transportHttp` l'envoie en `multipart/form-data`, champ `file`, `transportLocal` le passe tel quel, sous la forme que donne le serveur de la référence) ; un contenu binaire (PDF d'un document, fichier déposé) est rendu par ses octets en base64 dans `corps`, avec son type de contenu dans `type`, par `transportLocal` comme par `transportHttp`.

**Compte rendu détaillé.** Avec `detail: true`, chaque étape jouée rend en plus `attentes` (une entrée par attente : `cle`, `membre` pour une valeur, `attendu`, `obtenu`, `ok`, ou `ok: null` quand un refus a arrêté l'étape avant de la vérifier), `refus` (`code`, `message`, `motifs`, et les erreurs avec leur `membre` et leur `regle`) et, pour une étape verte, `constats` : valeurs changées par l'étape, décisions attendues, avis, événements, ce qui est permis ou non, éléments d'une liste. Un constat est écrit comme une attente : recopié dans `expect`, il est vérifié au passage suivant. Le verdict et les messages sont les mêmes avec et sans détail (`tests/scenarios-detail.test.js`, sur tous les projets d'exemple) ; seules des lectures s'ajoutent. Le studio s'en sert ; la chaîne de fabrication, les cibles et l'assistant ne le demandent pas.

## Ce qu'une cible doit fournir pour passer les scénarios

L'exécuteur n'utilise que ces points d'entrée ; une cible les sert en mode essai exactement comme le décrit le [contrat](contrat-api.md#mode-essai) :

| Usage par l'exécuteur | Point d'entrée |
|---|---|
| Actions des personas | `/api/data/…` (création, lecture, modification, suppression, transitions, listes avec `size`, `screen`, `q`, `filter`), authentification Basic par persona |
| `aggregate` | `GET /api/meta/app` (forme écran) puis `GET /api/data/…/aggregate` |
| `calendar` | `GET /api/meta/app` (composant servi, retiré s'il n'est pas lisible) puis `GET /api/data/…` avec `sort`, `fields` et un filtre de fenêtre aux bornes d'instant sans décalage, lues dans le fuseau de l'application |
| `validate` | `POST /api/screens/{module}/{écran}/validate?step=n` → `{ errors }` avec `step` par erreur |
| `create` + `transition` | `POST /api/data/{module}/{Entité}?transition=t`, une seule transaction |
| Mise en place | `POST /api/essai/reinitialiser` (`clock`, `given`, `services`, `settings`) → `refs` |
| `setting` | `GET /api/settings` puis `PUT /api/settings/{module}/{nom}` (servis seulement si le modèle déclare des paramètres applicatifs) |
| Clé métier → identifiant | `POST /api/essai/resoudre` |
| `wait` | `POST /api/essai/horloge` `{ "avancer" }`, passage fait avant la réponse (échéances, minuteurs, livraison, tentatives d'appel dues) |
| `emit` | `POST /api/essai/evenement`, événement livré avant la réponse |
| `values`, `awaiting` | `POST /api/essai/observer` (sans droits ; relation → `{ id, key, _display }` ; `awaiting` : logins) |
| `history` | `POST /api/essai/observer` avec `history: true` → `history` : les entrées du journal, dans l'ordre (sans droits ; `by.login` ramené au persona). Une cible dont le contrat ne déclare pas `historique` ne le sert pas encore : la chaîne de fabrication ne rejoue alors pas ce constat et le dit en réserve (`jouerScenarios({ …, historique: false })`, bilan `historiqueNonRejoue`) |
| `changes` | `POST /api/essai/observer` avec `changes: true` → `changes` : les entrées du journal des modifications, dans l'ordre |
| `document` | `POST /api/essai/observer` avec `document: { name, produced }` → `document` : les valeurs canoniques (`defar-document-valeurs/1`), ou `null` sans document figé ; `GET /api/documents/verification/{code}` pour `{ "resolves": true }`. Une cible dont le modèle requiert `documents/1` doit les servir |
| `emitted`, `notified`, réactions et minuteurs en échec | `GET /api/essai/evenements`, `/notifications`, `/echecs` avec `depuis` (rang) → `{ items, total }` |
| `emailed` | `GET /api/essai/courriels` avec `depuis` → `{ items, total }` (lu seulement si le scénario porte ce constat) |
| `called`, tentatives `failed` | `GET /api/essai/appels` avec `depuis` → `{ items, total }` (lu seulement si le modèle déclare des services : une cible sans appels sortants n'a pas à le servir) |

Points d'attention pour une cible :

- **Livraison avant la réponse.** Les journaux sont lus juste après chaque action : en mode essai, les événements d'une action (et les notifications de leurs réactions) doivent être livrés avant que l'action ne réponde.
- **Mêmes refus.** `refused` compare des codes (`forbidden`, `transition-not-available`…) et des codes d'erreurs de validation : l'ordre des contrôles d'[`execution.md`](execution.md) détermine lequel sort quand plusieurs s'appliquent.
- **Journaux complets.** `/api/essai/notifications` compte toutes les notifications, quel que soit le canal ; `total` est le nombre total depuis la réinitialisation, `depuis` un rang dans ce journal.
- **Identifiants indifférents.** Les scénarios ne lisent jamais un identifiant : seuls comptent les noms `_ref`, les clés métier et `/api/essai/resoudre`.
- Les parties à implémenter de la cible doivent être présentes : une partie absente prend à l'essai son comportement par défaut, ce qui fait échouer les scénarios qui l'exercent.
