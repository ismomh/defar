# JSON Schema du noyau : choix et points ouverts

Schémas dans [`schemas/`](../schemas/) (draft 2020-12), validés par `npm test` contre l'exemple [`examples/gestion-salles`](../examples/gestion-salles/) et les cas de [`tests/valides`](../tests/valides/) et [`tests/invalides`](../tests/invalides/).

| Fichier | `$id` | Décrit |
|---|---|---|
| `app.schema.json` | `https://fabrique.local/schemas/app/v1.json` | Manifeste `app.json` |
| `module.schema.json` | `https://fabrique.local/schemas/module/v1.json` | Descripteur `module.json` |
| `domain.schema.json` | `https://fabrique.local/schemas/domain/v1.json` | Domaine `domain.json` |
| `feature.schema.json` | `https://fabrique.local/schemas/feature/v1.json` | Fonctionnalité `features/<nom>/feature.json` |
| `roles.schema.json` | `https://fabrique.local/schemas/roles/v1.json` | Rôles `roles.json` |
| `screen.schema.json` | `https://fabrique.local/schemas/screen/v1.json` | Écran `features/<nom>/screens/<id>.json` |
| `rules.schema.json` | `https://fabrique.local/schemas/rules/v1.json` | Règles `features/<nom>/rules.json` |
| `actions.schema.json` | `https://fabrique.local/schemas/actions/v1.json` | Actions en phrases `features/<nom>/actions.json`, facultatif |
| `events.schema.json` | `https://fabrique.local/schemas/events/v1.json` | Événements `events.json` (racine du module) |
| `subscriptions.schema.json` | `https://fabrique.local/schemas/subscriptions/v1.json` | Abonnements `features/<nom>/subscriptions.json` |
| `settings.schema.json` | `https://fabrique.local/schemas/settings/v1.json` | Paramètres applicatifs `settings.json` (racine du module), facultatif |
| `notifications.schema.json` | `https://fabrique.local/schemas/notifications/v1.json` | Modèles de notification `notifications.json` (racine du module) |
| `data.schema.json` | `https://fabrique.local/schemas/data/v1.json` | Jeux de données `data/<nom>.json` (données de référence `seed`, jeu d'essai `sample`) |
| `trial.schema.json` | `https://fabrique.local/schemas/trial/v1.json` | Jeu d'essai du projet `trial.json` (horloge, personas, données propres au projet pour toute entité, catalogue compris) |
| `scenarios.schema.json` | `https://fabrique.local/schemas/scenarios/v1.json` | Scénarios d'acceptation `features/<nom>/scenarios.json` |
| `requirements.schema.json` | `https://fabrique.local/schemas/requirements/v1.json` | Besoin et traçabilité du projet `requirements.json` (exigences reliées aux éléments et aux scénarios, hypothèses), facultatif |
| `primitives.schema.json` | `https://fabrique.local/schemas/primitives/v1.json` | Pas un fichier de métadonnées : sortie d'un traducteur de type d'élément (document racine) et forme résolue des primitives d'exécution (`$defs/resolved` : `capabilities`, `timers`, `services`, `subscriptions`) |

Les schémas ne vérifient que la forme de chaque fichier. Les références entre fichiers (un `bind` vers un attribut existant, un `display` qui nomme un attribut de l'entité, une entité `rh-socle:Agent` réellement exportée, le persona d'une étape de scénario, etc.) relèvent du [validateur global](validateur.md).

Chaque schéma a ses cas dans `tests/valides/<schéma>/` et `tests/invalides/<schéma>/`, l'erreur attendue de chaque cas invalide (chemin et mot-clé) étant déclarée dans `tests/invalides/attendus.json`. Les schémas des types d'éléments vivent avec le module qui les fournit (`workflow` dans `examples/catalogue/business-lifecycle/schemas/`, `job` dans `planification`, `service` dans `integrations`) mais leurs cas suivent la même convention ; la forme résolue des primitives a ses cas sous `primitives-resolues/`.

## Choix de modélisation

Validés le 1er décembre 2026.

- **Liste de référence** : entité marquée `"referenceList": true`. Un attribut `{ "type": "reference", "reference": "TypeSalle" }` y renvoie.
- **Énumérations** : deux formes acceptées, la forme courte de la spec (`["BROUILLON", …]`) et une forme longue avec libellés (`{ "values": [{ "code", "label" }] }`), utile pour un analyste francophone.
- **Options par type** : un attribut n'accepte que les options de son type (`maxLength` sur un `integer` est refusé). Ajouts : `scale` pour `decimal`/`amount`, `currency` au format ISO 4217, `maxSize` du type `5MB`, `accept` en types MIME ou extensions.
- **Dates et heures** : bornes au format ISO, fuseau facultatif ; heure locale `HH:MM[:SS]`.
- **Attribut calculé** : `computed` exige une `description` et soit `expr` (JSON Logic), soit `"toImplement": true`.
- **Contraintes prédéfinies** : `after`, `before`, `greaterThan`, `lessThan` (comparaison à un attribut `than` ou à une valeur `value`), `between`, `requiredIf` (condition JSON Logic `when`), plus `expr`. Le niveau `toImplement` est passé aux règles de validation (décision du 4 décembre 2026).
- **Composition** : refusée vers l'entité d'un autre module.
- **Comportements** : `history` (trace des modifications) et `dataScope` (relation, ou chemin de relations, qui porte le cloisonnement) en plus des trois comportements par défaut. `history` est exécuté depuis le journal des modifications (dernière section). `dataScope` est exécuté depuis l'étape 4 du chantier du cloisonnement (section « Organisation » ci-dessous).
- **Chemins d'éléments** (`uses`, `extensionPoints`, `customizations`) : `catégorie.nom[.sous-élément]`, catégories `entities`, `enums`, `roles`, `rules`, `screens`, `features`, `api`, `events`, `elementTypes`.
- **Opérations d'extension** : `add`, `hide`, `override`, `addFields`, `addActions`.
- **Personnalisations** du manifeste : par module, une opération → liste de chemins (`{ "hide": ["screens.agent-carriere"] }`).
- **Exports d'entités** : niveau d'accès `read` ou `write`.
- **Authentification** : fournisseurs `keycloak`, `oidc`, `ldap`, `database`. **Livraison** : `compose`, `kubernetes`, `helm`.

## Écarts de la spec, tranchés le 1er décembre 2026

1. **Préfixe de module** : le préfixe est toujours le nom du module (`rh-socle:Agent`), sans alias. L'exemple `rh:Agent` de la spec a été corrigé. Un champ `prefix` facultatif pourra être ajouté plus tard sans casser l'existant.
2. **Version des dépendances** : facultative dans `dependsOn` pour un module local (le manifeste fixe les versions), obligatoire pour un module publié au catalogue (contrôle à la publication, hors schéma). Quand elle est déclarée, le validateur global vérifie que la version retenue par le manifeste la respecte.
3. **Opérateurs JSON Logic** : `hoursBetween` et les autres opérateurs non standard forment une bibliothèque fermée de la plateforme (définition, implémentation de référence, tests, traduction par générateur). Le validateur global refuse tout opérateur inconnu ; les cas hors bibliothèque passent par `toImplement`.
4. **Entité `Salle`** : ajoutée à l'exemple de la spec, alignée sur `examples/gestion-salles`.
5. **Nomenclature** : hors noyau. Si le besoin se confirme, un module du catalogue « nomenclatures » l'apportera.
6. **Visibilité des entités** : `exports.entities` de `module.json` est la seule source ; la propriété `visibility` est retirée du domaine. Une entité non exportée est privée au module.

## Fonctionnalités et rôles

Choix faits à l'écriture des schémas `feature` et `roles` (1er décembre 2026), à valider :

- **Accès aux fonctionnalités** : déclaré uniquement dans `roles.json` (rôle → fonctionnalités). La spec plaçait aussi « les rôles autorisés » dans `feature.json`, ce qui aurait écrit la même décision à deux endroits ; `feature.json` refuse désormais une clé `roles`.
- **Icônes du projet** (`icons`, `icons.json` à la racine, facultatif) : nom `projet-…` et formes d'une liste fermée ; ce schéma est la frontière de sécurité de l'import d'un SVG ([`icones.md`](icones.md)).
- **Entrées de menu** : `id` unique dans le module (le manifeste les cite en `module:id`), `label`, `icon`, `category`, et `screen` obligatoire (écran ouvert, dans `screens/`, pas encore vérifié).
- **API** : `operation` parmi `list`, `read`, `create`, `update`, `delete` (sur `entity`, avec `fields` pour restreindre les champs exposés), `transition` (déclenche une transition du workflow) et `custom` (décrite en langage naturel, à développer, avec `inputs`/`outputs` typés). `visibility` `internal` (défaut) ou `external` ; une API externe exige `version` (entier) et `auth` (`oauth2`, `apiKey`, `mtls`). Une API hérite des droits de sa fonctionnalité.
- **Droits sur les entités** : forme courte (`"Salle": "read"`) ou longue (`access`, exceptions par `attributes`, `filter`). Niveaux `read`, `write`, `none` ; un attribut ne peut pas avoir plus de droits que son entité. Seules les entités du module sont concernées : les droits sur l'entité d'un autre module viennent des rôles de ce module, composés dans le manifeste.
- **Filtres sur les données** : règles prédéfinies `currentUser` (le champ désigne l'utilisateur connecté) et `sameStructureAs` (même structure que l'utilisateur connecté), expression JSON Logic (`expr`) ou `toImplement`. Ces deux règles prédéfinies sont les premières de la bibliothèque citée en section 8 de la spec ; elles supposent une source « utilisateur courant » à définir.
- **Exemple** : une troisième fonctionnalité, `gerer-salles`, porte les entrées de menu `salles` et `types-salle` (cette dernière est citée par le manifeste de la spec).

## Écrans

Décidé le 1er décembre 2026 : le contenu d'un écran reprend **tel quel le format JSON de wf** (v0.7.1), et la plateforme y ajoute ses propres attributs. Le format abstrait de l'exemple initial de la spec (`layout.tabs[].fields`, liste `actions`) est abandonné.

Écarts relevés entre la spec initiale et wf, et ce qui a été retenu :

| Point | Spec initiale | wf | Retenu |
|---|---|---|---|
| Structure | `layout.tabs[].fields`, `row`, `actions` | nœud `{ composant: { attributs, content, slots } }` | format wf |
| Champ | `{ "bind": "objet" }` | `input` / `select` / `checkbox` | nouveau composant `field` (déduit du domaine) ; `bind` accepté aussi sur les composants wf |
| Actions | liste `actions` | `button` dans le contenu | `button` avec `transition` ou `operation` |
| Tableau | — | `columns` (libellés) + lignes fictives | `bind` = liste des colonnes (libellés déduits du domaine) |
| Identité | `type`, `id`, `template`, `entity` | `file`, `title`, `icon`, `group`, `crumbs` | `id`, `title`, `template`, `entity` ; icône et groupe restent dans l'entrée de menu |
| Rôles d'une action | rôle applicatif (`gestionnaire-salles`) | — | rôle **du module** (`gestionnaire`) : un module ignore les rôles du projet qui l'assemble |

Autres choix :

- **Valeurs d'attributs** : celles de wf (chaîne, nombre, `true`, liste de chaînes ou nombres). Les raccourcis de wf (corps chaîne, liste, `null`, `true`) sont acceptés.
- **Registre wf** : `src/wf-registre.json`, copie des composants, attributs et slots de wf, produite par `node scripts/importer-wf.mjs <wf-app.schema.json> <version>`. Le schéma `screen` ne vérifie que la structure ; le validateur vérifie les noms de composants (erreur) et les attributs ou slots inconnus (avertissement, car wf évolue). Un composant préfixé hors `wf-` (ex. `app-planning`) est accepté avec un avertissement.
- **Messages d'erreur** : les erreurs de schéma sont simplifiées (voir `simplifierErreurs` dans `src/schemas.js`) et certains sous-schémas portent un `message` métier en français. Un nom de propriété refusé (`propertyNames`) donne une seule erreur, placée sur la clé fautive (`/entities/salle`, `/activations/events`), avec le mot-clé du sous-schéma (`pattern`, `enum`) et un message qui cite la clé (« « events » : … ») ; l'erreur `propertyNames` générique qu'Ajv rend en double au niveau de l'objet est écartée.
- **À faire côté wf** : accepter `field`, `bind`, `transition`, `operation` et `roles`, pour que l'éditeur et le générateur de wf ouvrent directement les écrans de defar.
- **Agrégats** (décidés le 6 décembre 2026, [`conception-agregats.md`](conception-agregats.md)) : trois attributs de la plateforme, `group` (colonne de regroupement ou liste de 1 à 2, sans doublon, motif `^((day|month|year):)?chemin$`), `measure` (colonne de mesure ou liste de 1 à 8, sans doublon, motif `^(count|(countDistinct|sum|avg|min|max):chemin)$`) et `limit` (entier de 1 à 500). Le motif de `sort` admet les mêmes préfixes. `group` et `limit` exigent `measure` (`dependentRequired`) ; `bind` et `measure` s'excluent (`not`, « un composant affiche soit des enregistrements (bind), soit des agrégats (measure), pas les deux »). Des valeurs restent des chaînes ou des listes de chaînes, pour que l'aller-retour avec l'éditeur de wf ne perde rien. Le schéma ne connaît ni le composant ni le domaine : nombre de regroupements et de mesures par composant, chemins et types sont contrôlés par le validateur (`agregat-composant`, `regroupement-invalide`, `mesure-invalide`…). Cas : `tests/valides/screen/tableau-de-bord-agrege.json` ; `tests/invalides/screen/` `group-sans-measure`, `bind-et-measure`, `trois-regroupements`, `mesure-hors-grammaire`, `limite-zero`, `limite-trop-grande`.
- **Calendrier et assistant** (décidés le 6 décembre 2026, [`conception-calendrier-assistant.md`](conception-calendrier-assistant.md)) : quatre attributs de la plateforme, `from`, `to`, `lane` et `color`, chacun un chemin (`bindPath`). `to`, `lane` et `color` exigent `from` (`dependentRequired`) ; `from` et `measure` s'excluent (`not`, « un composant est soit un calendrier (from), soit un agrégat (measure), pas les deux ») ; un composant `calendar` exige `from` (comme `field` exige `bind`). `wizard` et `step` sont des composants génériques pour le schéma : leur structure (étapes, slot `actions`), la place du calendrier et les types de la période sont contrôlés par le validateur (`assistant-structure`, `periode-invalide`…). Cas : `tests/valides/screen/` `calendrier-planning`, `calendrier-simple`, `assistant` ; `tests/invalides/screen/` `calendrier-sans-from`, `to-sans-from`, `from-et-measure`, `lane-en-liste`, `couleur-mal-formee`. Dans `scenarios.json`, deux actions (`calendar`, `validate`), les constats `lanes` et `errors`, et `create` accompagné de `transition`.
- **Graphique** : composant `chart` (`wf-chart`, wf 0.9.0 : barres, courbe ou secteurs), registre réimporté.

## Workflow (type fourni par business-lifecycle)

Choix faits le 1er décembre 2026, à valider (écarts avec l'exemple initial de la spec) :

- **Pas de `provider`** : le type est résolu par la dépendance `uses: ["elementTypes.workflow"]` déjà déclarée dans `module.json`.
- **Rôles du module** dans les transitions et les approbateurs (`demandeur`, et non le rôle applicatif `agent`) ; le rôle `directeur` cité par la spec est ajouté à `roles.json` de l'exemple.
- **Règle d'approbateur préfixée** : `rh-socle:managerOf`, conformément à la convention de préfixe inter-modules.
- **États finaux** déclarés par `final` (la spec les mentionne sans les montrer) ; les états sont les valeurs de l'énumération portée par `stateField`.
- `requires`, `when`, `onComplete` (`notify`, `set`, `emit`), `timeout` ISO 8601 et `onTimeout` (`remind`, `escalate` avec `escalateTo`), `quorum` et `delegation` sur les circuits.
- Le schéma et le validateur vivent dans le module fournisseur (`examples/catalogue/business-lifecycle/`), pas dans `schemas/` : le noyau reste minimal.

## Règles de gestion

Choix faits le 1er décembre 2026, à valider :

- **Usage déclaré** sur chaque règle (`validation`, `computation`, `condition`, `approver`, `filter`) : il conditionne où la règle peut être appelée (une règle `approver` ne sert pas de condition, un filtre de rôle appelle une règle `filter` ou `condition`). Une règle `validation` exige un `message`.
- **Paramètres** : `params` déclare les paramètres (`required`, et `field` quand la valeur est le nom d'un attribut de l'entité de l'appelant, comme pour `currentUser`) ; ils sont aussi des variables de l'expression.
- **Bibliothèque** : `currentUser` et `roleMembers` dans le noyau (`src/regles.js`) ; `managerOf`, `sameStructureAs` et `myStructure` (1.6.0) dans `rh-socle`, qui dispose de la source RH. Conséquence : un filtre `sameStructureAs` s'écrit désormais `rh-socle:sameStructureAs` (le schéma `roles` acceptait auparavant `sameStructureAs` sans préfixe).
- **Filtres de rôles** généralisés : `{ "rule": <règle>, <paramètres> }`, ou `rule: expr` / `rule: toImplement` comme avant.
- **Approbateurs** d'un workflow : règle du module (`chefDuDemandeur`), de la plateforme ou d'une dépendance.
- **Opérateur JSON Logic `rule`** ajouté à la bibliothèque fermée : seul moyen d'appeler une règle nommée dans une expression.
- **Sources** : simple libellé `source` pour l'instant ; leur déclaration reste à concevoir.

## Événements et abonnements

Décidé le 1er décembre 2026 : les événements sont des fichiers du **noyau**. Autres choix, à valider :

- `events.json` au niveau du **module** (et non d'une fonctionnalité) : un événement est un fait métier du module, comme une entité ; `exports.events` y renvoie.
- Écarts avec l'exemple initial de la spec : pas de `type`, de `name` (la clé est le nom), de `visibility` (règle des exports ; `external` pour les tiers) ni de `emittedBy` (l'émetteur déclare l'émission). Le champ `reservationId` de la spec, qui ne correspond à aucun attribut, est retiré de l'exemple : l'identifiant technique est l'affaire du générateur.
- `version` obligatoire pour tout événement (la spec le demande sans distinguer interne et externe).
- Réactions : `notify`, `create`, `callApi`, `toImplement` ; depuis le 8 décembre 2026, `transition` et `callService` (section « Primitives d'exécution »). « Démarrer un workflow » passe par `create` (une nouvelle instance démarre dans l'état initial de son workflow) ; « mettre à jour une entité » reste à `toImplement` tant qu'on ne sait pas désigner l'instance visée.
- Pas de transport configurable (mémoire, Kafka, RabbitMQ, webhooks) : publier vers un tiers s'écrit par un abonnement `callService` ([`conception-primitives.md`](conception-primitives.md), section 16).

## Décisions du 4 décembre 2026

- **Désignation par le nom** : pas d'identifiant technique caché dans les fichiers. Le renommage est une opération de l'outillage (mise à jour de toutes les références, trace dans l'historique, rejouée à l'intégration) ; voir la section 3 de la spec.
- **Contraintes du domaine sans `toImplement`** : `constraints` n'accepte plus que les contraintes prédéfinies et `expr`. Une validation non exprimable devient une règle `validation` de `rules.json` portant sur l'entité, **appliquée d'office** à chaque création ou modification. Les autres règles ne s'appliquent que si on les appelle ; une règle du module que rien n'applique (ni appel, ni export, ni point d'extension) déclenche l'avertissement `regle-jamais-appliquee`. Les attributs calculés gardent `toImplement`.

## Clé métier de type date (6 décembre 2026)

Une clé métier (`key` d'une entité) peut être un attribut `text`, `integer` **ou `date`**, obligatoire et unique. Le schéma `domain` ne voit pas le type de l'attribut désigné : sa description le dit, le validateur le contrôle (`cle-invalide`). Une date-heure reste refusée : un même instant a plusieurs écritures, et un instant n'identifie presque jamais seul une chose métier (il faudrait une clé composée).

## Blocs de l'exécution : cas de test

Ajoutés le 5 décembre 2026 (les schémas existaient, sans cas dédiés) :

- **notifications** : un modèle porte sur une entité **ou** un événement (`oneOf`), `subject` obligatoire, canaux `inApp` et `email`, noms en kebab-case ; un événement d'une dépendance s'écrit `module:Evenement`.
- **data** : `entity`, `kind` (`seed` ou `sample`) et au moins une ligne ; les clés d'une ligne sont des noms de membres en camelCase (pas de chemin) ou `_ref`, nom en kebab-case. Les valeurs ne sont pas typées par le schéma : le validateur les contrôle contre le domaine.
- **trial** : au moins un persona, nom en kebab-case, `label` et `roles` (rôles applicatifs, sans doublon) obligatoires, `login` facultatif ; horloge `AAAA-MM-JJTHH:MM[:SS]` avec fuseau facultatif.
- **scenarios** : une seule action par étape (`oneOf`), au moins une étape, `covers` sous la forme `catégorie.nom[.…]`, `wait` en durée ISO 8601 (jours, heures, minutes), `expect` non vide, cible `{ entity, key }` complète, `notified` avec destinataire et modèle.

## Primitives d'exécution (8 décembre 2026)

Étape 1 de [`conception-primitives.md`](conception-primitives.md) (validée le 8 décembre 2026) : formes sources et résolues des traitements planifiés et des appels sortants. Le validateur et la résolution les exploitent à l'étape 2.

- **`module`** : `elementTypes.<type>` gagne `version` (entier ≥ 1, 1 par défaut), `resolver`, `operations` et `migrations` (clés : version atteinte, à partir de 2) ; les chemins de code (`validator`, `resolver`, `operations`, valeurs de `migrations`) sont relatifs, en `.js`, sans `..` ni chemin absolu. `generators` devient facultatif, marqué obsolète (`deprecated`) ; seul `schema` reste obligatoire. Cas : `tests/valides/module/` `type-avec-traducteur`, `fournisseur-de-type`, `generateurs-obsoletes` ; `tests/invalides/module/` `version-de-type-nulle`, `migration-vers-la-version-un`, `traducteur-hors-du-module`, `type-sans-schema`.
- **`events`** : `entity` et `payload` facultatifs (`payload`, s'il est donné, a au moins un champ). Un événement sans entité n'a ni `lifecycle` (`dependentRequired`), ni champ alimenté par `from`, ni `delivery.orderedByEntity: true`. Cas : `tests/valides/events/sans-entite.json` ; `tests/invalides/events/` `sans-entite-avec-cycle-de-vie`, `sans-entite-champ-alimente`, `sans-entite-ordonne`.
- **`subscriptions`** : réactions `transition` (identifiant d'une transition, franchie par le système sur l'enregistrement de l'événement) et `callService` (`service` du module, `operation` = `operationId`, `with` : une expression par paramètre ou propriété du corps, `onSuccess: { emit, payload? }` avec des pointeurs JSON dans la réponse, `onFailure: { emit }` ; événements de résultat du module, sans préfixe). Cas : `tests/valides/subscriptions/appels-et-transitions.json` ; `tests/invalides/subscriptions/` `appel-sans-operation`, `appel-pointeur-mal-forme`, `appel-resultat-d-un-autre-module`, `appel-service-qualifie`, `transition-et-appel`.
- **`trial`** : `services`, réponses simulées par service qualifié (`conges:sirh`) puis par `operationId` : `{ status, body? }`, `{ timeout: true }` ou une suite non vide de ces réponses (`$defs/simulation`). Cas : `tests/valides/trial/services-simules.json` ; `tests/invalides/trial/` `service-sans-module`, `simulation-sans-statut`, `suite-de-simulations-vide`.
- **`scenarios`** : `services` sur un scénario (nom court ou `module:service`, mêmes simulations) ; constat `called`, ensemble exact des tentatives de l'étape, chacune `{ service?, operation?, body?, status?, timeout?, outcome? }` (`outcome` parmi `succeeded`, `retrying`, `failed`), `[]` pour aucune. Cas : `tests/valides/scenarios/appels-sortants.json` ; `tests/invalides/scenarios/` `constat-appel-issue-inconnue`, `constat-appel-propriete-inconnue`, `simulation-statut-hors-plage`.
- **`workflow`** (business-lifecycle, version 1 du type) : `system: true` sur une transition, qui exclut `roles`. Cas : `tests/valides/workflow/transition-systeme.json` ; `tests/invalides/workflow/transition-systeme-avec-roles.json`.
- **`workflow`** (`business-lifecycle` 2.3.0, chantier 18, 14 décembre 2026) : `name` facultatif sur une étape de circuit, identifiant (`$defs/id`, minuscules et tirets) ; son unicité dans le circuit est contrôlée par le validateur du type (`etape-en-double`), l'ambiguïté entre deux workflows d'une entité par le noyau (`etape-ambigue`). Le modèle résolu le garde (`approvals.<circuit>.steps[].name`, [`modele-resolu.md`](modele-resolu.md)). Cas : `tests/valides/workflow/etapes-nommees.json` ; `tests/invalides/workflow/nom-d-etape-mal-forme.json`. Le catalogue d'exemple passe à 2.3.0 ; les contraintes `^2.0` des exemples restent satisfaites, et les modèles embarqués par `spring-react` ont été régénérés à la version du module près (lignes `bin/resoudre.js` de `cibles/spring-react/outils/modeles-de-test.sh`).
- **`workflow`** (`business-lifecycle` 2.4.0, chantier 2, 15 décembre 2026) : action `produce` d'une transition, voir « Documents d'un enregistrement » ci-dessous.
- **`scenarios`** (chantier 18) : constat `history`, liste d'entrées (`$defs/historyEntry`) ou `{ "last": [...] }` non vide ; une entrée a `kind` (`created`, `transition`, `step`, `closed`) et ne peut citer que les champs d'une entrée de l'historique (`transition`, `transitionLabel`, `from`, `fromLabel`, `to`, `toLabel`, `circuit`, `circuitLabel`, `step`, `rank` ≥ 1, `stepLabel`, `openedAt`, `outcome`, `closedBy`, `values`, `at`, `source`), `by` valant `{ "persona" }` ou `{ "system": true }`. Cas : `tests/valides/scenarios/historique.json` ; `tests/invalides/scenarios/` `historique-champ-inconnu`, `historique-sorte-inconnue`, `historique-suffixe-vide`, `historique-personne-par-login`.
- **`job`** (planification) et **`service`** (integrations) : voir [`types-elements.md`](types-elements.md). Cas `job` : périodicités `daily`, `weekly`, `monthly` (dont `last` et 28), `every`, avec et sans `forEach` ; refus de `every: "P1D"`, `every: "PT7M"`, `day: 31`, de deux périodicités, d'une heure mal formée, d'un jour de semaine inconnu, de `forEach` sans filtre, d'un événement préfixé. Cas `service` : avec et sans `auth`, clé d'API ; refus de `retries: 21`, `timeout: "PT2M"` et `"PT0S"`, d'un en-tête réservé, d'une authentification inconnue, d'un contrat hors du module, d'un `name`.
- **`primitives`** (nouveau) : document racine = sortie d'un traducteur (`timers`, `services`, `subscriptions` seulement ; ni `fingerprint`, ni `config`, ni `origin`, ni réaction à implémenter) ; `$defs/resolved` = rubriques résolues de `defar-modele/2` (`capabilities` parmi `timers/1`, `services/1`, `systemTransitions/1`, `element:<module>:<type>/<version>` ; minuteurs avec `fingerprint` et `origin` ; services avec `config` `DEFAR_SERVICE__<MODULE>__<SERVICE>` et `origin` ; abonnements résolus, réactions `callService` et `transition` comprises). Le sous-ensemble normalisé de JSON Schema d'un contrat (`$defs/jsonSchemaSubset`) n'a ni `$ref`, ni composition. Cas : `tests/valides/primitives/` (sortie d'un job, d'un service, d'abonnements, sortie vide), `tests/valides/primitives-resolues/modele-a-primitives.json` ; `tests/invalides/primitives/` et `tests/invalides/primitives-resolues/` (rubrique inconnue, empreinte ou variables écrites par le traducteur, réaction à implémenter, identifiant de minuteur, intervalle hors liste, composition dans un schéma ; capacité inconnue, minuteur sans `origin`, préfixe de variables ambigu, clé d'API sans en-tête, réponse hors 2xx, `day: 29` mensuel).

## Capacités activables (8 décembre 2026)

Étape 1 de [`conception-capacites.md`](conception-capacites.md) (validée le 8 décembre 2026) : formes de la déclaration et du descripteur. Le relevé et les contrôles sont ceux du validateur (étapes 2 et 3, [`validateur.md`](validateur.md), « Capacités »).

- **`app`** : `activations` (facultatif), objet dont les clés sont les capacités du noyau hors cœur, en énumération fermée (`propertyNames` : `notifications`, `aggregates`, `files`, `externalApi`, puis `settings` depuis le chantier 5), et les valeurs des booléens. Un nom du cœur (`events`), un module du catalogue (`planification`, qui s'active par `modules.catalog`) ou un nom inconnu sont refusés par la même énumération ; l'erreur est placée sur la clé (`/activations/events`, mot-clé `enum`), son message cite la clé et les noms admis. La liste doit rester celle de `CAPACITES_DU_NOYAU` (`src/capacites.js`, étape 2) ; chaque chantier qui ajoute une capacité du noyau l'y inscrit (`settings` y est entré avec le chantier 5, ci-dessous). Cas : `tests/valides/app/` `activations-vide`, `notifications-desactivees` ; `tests/invalides/app/` `activation-capacite-inconnue`, `activation-capacite-du-coeur`, `activation-module-du-catalogue`, `activation-non-booleenne`.
- **`module`** : bloc `activation` (facultatif) : `label` et `level` obligatoires, `level` parmi `default` et `onDemand` (`core` est réservé au noyau), `description`, `execution` (capacités d'exécution, même motif que `capabilities` du modèle résolu : `$ref` vers `primitives/v1.json#/$defs/capability`), `exploitation` (phrases non vides), `requires` (noms de capacités, `$defs/capabilityName` : camelCase pour le noyau, kebab-case pour un module), sans autre champ. Le schéma ne sait pas si le module est local : un bloc `activation` dans un module local est refusé par le validateur (`activation-hors-catalogue`), comme le code des types. Cas : `tests/valides/module/` `capacite-du-catalogue`, `capacite-minimale` ; `tests/invalides/module/` `activation-niveau-coeur`, `activation-champ-inconnu`, `activation-sans-niveau`, `activation-capacite-d-execution-inconnue`.
- **`events`** : la description d'`external` dit désormais une visibilité (l'événement est déclaré visible des tiers), et non une publication, qu'aucune cible ne fait ; publier vers un tiers s'écrit par un abonnement `callService` ([`conception-primitives.md`](conception-primitives.md), section 16).
- **Catalogue d'exemple** : `business-lifecycle` 2.2.0 (`level: default`, `execution: ["systemTransitions/1"]`, `requires: ["notifications"]`), `planification` 1.1.0 et `integrations` 1.1.0 (`onDemand`, `timers/1` et `services/1`). Les contraintes `^2.0` et `^1.0` des exemples restent satisfaites ; la version du module entre dans le modèle résolu, si bien que les modèles embarqués par `spring-react` ont été régénérés (`cibles/spring-react/outils/modeles-de-test.sh`), à la version des modules près.

## Paramètres applicatifs (8 décembre 2026)

Étape 1 de [`conception-parametres.md`](conception-parametres.md) (validée le 8 décembre 2026) : forme de la déclaration, des droits, de l'export et des scénarios. Les contrôles entre fichiers sont ceux du validateur ([`validateur.md`](validateur.md), « Paramètres applicatifs »).

- **`settings`** (nouveau) : `settings`, au moins un paramètre ; nom `^[a-z][A-Za-z0-9]*$` (`$defs/settingName`) ; chaque paramètre a `label`, `type` et `default` obligatoires, `description` et `unit` facultatifs. `type` parmi `integer`, `decimal`, `amount`, `boolean`, `date`, `enum` (ni texte, ni durée, ni référence) ; par type, en `if`/`then` : `integer` (défaut, `min`, `max` entiers, bornes obligatoires), `decimal` et `amount` (nombres, bornes obligatoires), `boolean` (défaut booléen, sans borne), `date` (`AAAA-MM-JJ`, bornes facultatives), `enum` (défaut texte, `enum` obligatoire : nom d'une énumération du module) ; `unevaluatedProperties: false`. Le schéma ne compare pas le défaut aux bornes ni à l'énumération : c'est le validateur. `$defs/settingRef` (`nom` ou `module:nom`) sert aux scénarios. Cas : `tests/valides/settings/` `entier-borne`, `enum`, `date-sans-bornes`, `montant-decimal-booleen` ; `tests/invalides/settings/` `nombre-sans-min`, `type-text`, `type-duration`, `nom-mal-forme`, `sans-default`, `default-mauvais-type`, `enum-sans-enumeration`, `vide`.
- **`module`** : `exports.settings`, liste de noms de paramètres ; `settings` entre dans les chemins d'éléments (`elementPath`) pour `uses` (`settings.seuilValidationDrh`). Cas : `tests/valides/module/exporte-parametres.json` ; `tests/invalides/module/parametre-exporte-mal-nomme.json`.
- **`roles`** : rubrique `settings` d'un rôle, `{ nom: "write" }` (seul droit qui s'accorde : la lecture est ouverte à tout utilisateur connecté), au moins une entrée. Cas : `tests/valides/roles/droits-parametres.json` ; `tests/invalides/roles/droit-parametre-lecture.json` (`const`).
- **`app`** : `settings` entre dans l'énumération d'`activations`.
- **`primitives`** : `settings/1` entre dans le motif des capacités d'exécution (`$defs/capability`).
- **`scenarios`** : `settings` sur un scénario (`{ nom | module:nom : valeur }`, posés à la réinitialisation) ; étape `{ "setting": …, "value": … }` (avec `version` facultatif, la `_version` envoyée, pour provoquer un conflit), seule action de l'étape ; `value` et `version` exigent `setting` (`dependentRequired`) ; `covers` admet `settings.<nom>`. Cas : `tests/valides/scenarios/parametres.json` ; `tests/invalides/scenarios/version-sans-parametre.json`.

## Organisation (9 décembre 2026)

Étape 1 de [`conception-cloisonnement.md`](conception-cloisonnement.md) (validée le 9 décembre 2026, décision 4) : forme du bloc qui déclare l'organisation. Les contrôles entre fichiers sont ceux du validateur ([`validateur.md`](validateur.md), « Organisation »). `for` entre à l'étape 2 du chantier, `scope` et `dataScope` à l'étape 4 (ci-dessous).

- **`module`** : bloc `organization` (facultatif) : `entity` (entité des structures, nom du module sans préfixe), `parent` (relation vers la structure parente), `level` (facultatif : attribut qui porte le niveau), `members` (`entity`, l'entité des personnes, et `structure`, leur relation de rattachement), `entity`, `parent` et `members` obligatoires, sans autre champ. La clé de l'entité des structures (`key`) n'est pas répétée : c'est elle qui désigne une structure. Le schéma ne sait pas si le module est local, ni si les noms existent : un bloc dans un module local, un nom inconnu, un élément non exporté ou une forme qui n'est pas un arbre sont refusés par le validateur. Cas : `tests/valides/module/` `organisation`, `organisation-sans-niveau` ; `tests/invalides/module/` `organisation-sans-parent`, `organisation-entite-qualifiee` (`rh-socle:Structure` : le bloc ne nomme que des éléments de son module), `organisation-champ-inconnu`, `organisation-personnes-sans-rattachement`.
- **`roles`** (étape 2, décision 8) : condition de rattachement `for` d'un rôle (`$defs/for`) : `structure` (texte non vide, obligatoire : la clé de la structure, donnée de l'application) et `includeDescendants` (booléen facultatif, `false` par défaut : seules les personnes rattachées à la structure même ; `true` : aussi celles rattachées en dessous), sans autre champ (la forme `scope: "descendants"` de l'analyse du pilote est amendée par cette clé). Le schéma ne sait ni si une organisation existe, ni si la clé désigne une structure : c'est le validateur (`cloisonnement-sans-organisation`, `structure-inconnue`…). Cas : `tests/valides/roles/condition-de-rattachement.json` (avec, sans et à `false` `includeDescendants`) ; `tests/invalides/roles/` `condition-sans-structure` (`required`), `condition-cle-inconnue` (`scope` : `additionalProperties`), `condition-structure-vide` (`minLength`).
- **`roles`** (étape 4, décisions 2 et 7) : portée `scope` d'un rôle (`$defs/scope`) : `"structure"`, `"descendants"`, `"all"`, ou `{ "level": "<code>" }` dont le code a la forme d'un code d'énumération (`enumCode`), sans autre champ. Le schéma ne sait ni si le niveau existe, ni si le rôle touche une entité cloisonnée : c'est le validateur (`niveau-inconnu`, `portee-non-declaree`). Cas : `tests/valides/roles/portees.json` (chaque forme, et une portée avec `for`) ; `tests/invalides/roles/` `portee-inconnue` (`enum`), `portee-niveau-non-code` (`pattern`), `portee-cle-inconnue` (`additionalProperties`).
- **`domain`** (étape 4, décision 6) : `behaviors.dataScope` devient un chemin de noms de membres séparés par des points (`structure`, `demandeur.structure`), au motif `^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)*$`. Que chaque segment soit une relation vers-un, et que le chemin aboutisse à l'entité des structures, est contrôlé par le validateur (`reference-inconnue`, `cloisonnement-chemin-invalide`). Cas : `tests/valides/domain/cloisonnement-par-chemin.json` ; `tests/invalides/domain/cloisonnement-chemin-mal-forme.json` (`pattern`).
- **`primitives`** : `dataScope/1` entre dans le motif des capacités d'exécution.
- **`app`** : `activations` admet `organization` (capacité du noyau « Organisation et cloisonnement », au besoin).
- **Catalogue d'exemple** : `rh-socle` (depuis la 1.5.0 ; la 1.6.0 ajoute les données du personnel et l'export en `write`, [`conception-rh-socle-1-6.md`](conception-rh-socle-1-6.md) ; la 1.7.0 suit les modifications de `Agent` et `Structure`, [`conception-journal-probant.md`](conception-journal-probant.md)) porte le bloc (`Structure`, `parent`, `niveau`, `Agent`, `structure`), une énumération exportée `NiveauStructure` (`DIRECTION`, `SERVICE`, `SITE`, `ANTENNE`, `UNITE`), un attribut facultatif `niveau` sur `Structure`, et `behaviors.audit` écrit sur `Structure` et `Agent` (c'était déjà la valeur par défaut). La contrainte `^1.4` des exemples reste satisfaite ; leur modèle résolu ne change que par la version du module, l'énumération et l'attribut, d'où la régénération des modèles embarqués par `spring-react`. Le catalogue de test `tests/projets/catalogue-sans-organisation/` garde `rh-socle` 1.4.2, sans bloc.

## Documents d'un enregistrement (15 décembre 2026)

Étape 4 de [`conception-documents.md`](conception-documents.md) (retenue par délégation le 14 décembre 2026, décisions 6 à 9) : formes du document, de ses droits, du spécimen de signature, de l'action `produce` et du constat de scénario. Les contrôles entre fichiers, dont ceux qui lisent l'inventaire du gabarit, sont ceux du validateur ([`validateur.md`](validateur.md), « Documents »).

- **`documents`** (nouveau, `documents.json` à la racine du module) : `documents`, au moins un document, nommé comme un module (`kebabName`) ; chaque document a `label`, `entity` (`typeName`) et `template` obligatoires, `description`, `specimens` (`<Entité>.<attribut>`), `fields` et `blank` (noms de champs uniques) facultatifs. `template` désigne un gabarit PDF rangé directement dans `templates/`, sous un nom qui suit la règle des ressources et se termine par `.pdf` en minuscules ou en majuscules (aligné le 15 décembre 2026 sur le logo et la police, « Jetons du thème » ci-dessous ; cas `tests/valides/documents/gabarit-nom-libre.json`). Une clé de `fields` est un nom de champ du gabarit (1 à 200 caractères, nom complet AcroForm) ; sa source est l'une de cinq formes exclusives (`oneOf`) : `{ value, options? }` (chemin de noms de membres séparés par des points ; `options` : code d'énumération → valeur d'export, au moins une entrée), `{ step: "<circuit>.<étape>", show }` avec `show` parmi `by`, `onBehalfOf` (chantier 20), `at`, `outcome`, `signature`, `{ transition, show }` avec `show` parmi `by`, `onBehalfOf`, `at`, `signature` (pas d'issue pour une transition), `{ status: true }`, `{ verification: true }`. Cas : `tests/valides/documents/bon-complet.json` (le document de `epreuve-documents`), `minimal.json` ; `tests/invalides/documents/` : `vide` (`minProperties`), `nom-en-camelcase`, `sans-gabarit`, `gabarit-hors-templates`, `gabarit-docx`, `champ-inconnu`, `source-inconnue`, `statut-faux`, `etape-sans-circuit`, `transition-show-outcome`, `blank-en-double`, `registre-sans-attribut`.
- **`domain`** : `renderOnly` sur un attribut `image` (en `if`/`then` sur le type), `{ holder }` où `holder` est un nom de membre, sans autre champ. Que la relation soit `oneToOne`, ou `manyToOne` couverte par une contrainte unique sur elle seule, vers l'entité des utilisateurs, est contrôlé par le validateur (`registre-de-specimens-invalide`). Cas : `tests/invalides/domain/rendu-seul-sans-titulaire.json`, `rendu-seul-hors-image.json`.
- **`roles`** : rubrique `documents` d'un rôle, liste non vide et sans doublon de noms de documents du module (`kebabName`). Cas : `tests/valides/roles/documents.json` ; `tests/invalides/roles/documents-vide.json`, `document-nom-mal-forme.json`.
- **`workflow`** (`business-lifecycle` 2.4.0) : action `produce` d'une transition, `{ document, attachTo }`, tous deux obligatoires, sans autre champ ; le module déclare ses deux références (`references` du type : `document`, et `membre` de l'entité du workflow). Une contrainte du projet qui s'en sert s'écrit `^2.4`. Cas : `tests/valides/workflow/production-d-un-document.json` ; `tests/invalides/workflow/produire-sans-attribut.json`. Les modèles embarqués par `spring-react` ont été régénérés à la version du module près.
- **`scenarios`** : constat `document` d'une étape, `{ name, produced?, fields }` (`name` nom court ou `module:nom` ; `produced` booléen ; `fields` : nom de champ → valeur attendue, `{ "resolves": true }` pour un code de vérification, `{ "persona": nom }` pour un `by` d'étape ou de transition), sans autre champ. Cas : `tests/invalides/scenarios/document-sans-nom.json`, `document-propriete-inconnue.json`.
- **`module`** : `document` entre dans les genres des `references` d'un type d'élément.
- **`app`** : `activations` admet `documents` (capacité du noyau « Documents », au besoin). **`primitives`** : `documents/1` entre dans le motif des capacités d'exécution. **`requirements`** : `realizedBy` admet `module:documents.<nom>`.

## Approbations des documents (15 décembre 2026)

Étape 7 de [`conception-documents.md`](conception-documents.md) (décision 9) : **`signoffs`** (nouveau, `signoffs.json` à la racine du projet) : `documents` obligatoire, clés `module:nom` ; chaque approbation porte `scenario` (`module:identifiant`), `record`, `persona`, `template` et `element` (empreintes SHA-256), `font` (empreinte ou `null`), `values` (objet), `by` et `at` (`date-time`), tous obligatoires, sans autre propriété. Les contrôles entre fichiers (document déclaré, scénario non tenu à l'écart, enregistrement, persona) sont au validateur ([`validateur.md`](validateur.md), « Documents »). Cas : `tests/valides/signoffs/approbation.json`, `vide.json` ; `tests/invalides/signoffs/` : `document-non-qualifie` (`pattern`), `sans-police` (`required`), `empreinte-courte` (`pattern`), `propriete-inconnue` (`additionalProperties`), `instant-faux` (`format`).

Mise à jour d'une application en service ([`conception-mise-a-jour.md`](conception-mise-a-jour.md), M11) : **`update-scenarios`** (nouveau, `releases/scenarios.json`) : `from` et `scenarios` obligatoires ; chaque scénario porte `id`, `module`, `label`, `before` et `after`, au besoin `at`, `given` et `covers`. Les étapes sont celles du schéma `scenarios`. Le reste (version de départ, changement cité par `covers`) se contrôle à la lecture (`src/mise-a-jour/scenarios.js`).

Chantier de la mise à jour ([`conception-mise-a-jour.md`](conception-mise-a-jour.md), M2) : **`renames`** (nouveau, `renames.json` à la racine du projet ou d'un module du catalogue, facultatif) : `renames` obligatoire, liste ordonnée de lignes `kind` (`entity`, `member`, `setting`, `document`, `import` pour une reprise, `code`, `transition`, `circuit`, `step`, `feature`), `module`, `from`, `to` ; `entity` obligatoire pour un membre, une transition, un circuit ou une étape, `enum` pour un code et `circuit` pour une étape, interdits sinon. Cas : `tests/valides/renames/renommages.json`, `vide.json` ; `tests/invalides/renames/` : `membre-sans-entite`, `sans-nouveau-nom` (`required`), `sorte-inconnue` (`enum`).

## Jetons du thème (15 décembre 2026)

Étape 6 de [`conception-documents.md`](conception-documents.md) (décision 10, section 7) : `designSystem` de `app.json` porte deux couleurs, un logo et une police, déposés dans le projet ([`metamodele.md`](metamodele.md), « Système de design »).

- **`app`** : `designSystem.logo` se range directement sous `assets/`, `designSystem.font` sous `assets/polices/` ; le nom suit la règle des ressources (`cheminDeRessourceValide` de `src/ressources.js` : ni point ni espace en tête, ni barre oblique inverse, ni deux-points, ni caractère de contrôle) et se termine par `.png`, `.jpg` ou `.jpeg` (logo), `.ttf` ou `.otf` (police), en minuscules ou en majuscules (*corrigé à la relecture* : le premier motif, `[A-Za-z0-9][A-Za-z0-9._-]*` en minuscules, refusait de citer `assets/LOGO.PNG`, ressource admise, avec un message qui ne parlait que d'URL ; le gabarit de `documents` suit désormais la même règle) ; une URL n'est plus admise (elle l'était pour le logo : « Chemin relatif ou URL du logo »), et le message du motif le dit. `secondaryColor` est décrite à côté de `primaryColor` (couleur hexadécimale, réservée à la mise en forme standard des documents) ; `theme` reste un nom libre. L'existence des fichiers et l'embarquement de la police sont du validateur ([`validateur.md`](validateur.md), « Système de design »). Cas : `tests/valides/app/jetons-du-theme.json`, `jetons-noms-libres.json` (`assets/Logo société.PNG`, `assets/polices/Texte Courant.TTF`) ; `tests/invalides/app/` `logo-en-url`, `logo-cache`, `police-en-url`, `police-hors-de-polices`.

## Références séquentielles (15 décembre 2026)

Étape 8 de [`conception-documents.md`](conception-documents.md) (section 5, chantier 19) : forme d'un numéro attribué par le moteur et de l'action qui l'attribue. Les contrôles entre fichiers (unicité du compteur dans le format, attribut numéroté, incompatibilités) sont ceux du validateur ([`validateur.md`](validateur.md), « Références séquentielles »).

- **`domain`** : `sequence` sur un attribut `text` seulement (en `if`/`then` sur le type ; ailleurs `unevaluatedProperties` la refuse), `$defs/sequence` : `{ format }` obligatoire, sans autre champ. Le motif du format admet le texte littéral sans accolade, `{year}`, `{month}`, `{n}` et `{n:k}` (`k` de 1 à 12) ; qu'il y ait un `{n}` exactement, au plus un `{year}` et un `{month}`, et pas de `{month}` sans `{year}`, est contrôlé par le validateur (`format-de-sequence-invalide`), qui partage l'analyse du format avec les moteurs (`analyserFormat` de `src/numerotation.js`). Cas : `tests/valides/domain/reference-sequentielle.json` ; `tests/invalides/domain/` `sequence-jeton-inconnu` (`pattern`), `sequence-hors-texte` (`unevaluatedProperties`), `sequence-sans-format` (`required`).
- **`workflow`** (`business-lifecycle` 2.5.0) : action `{ "assign": "<attribut>" }` d'une transition (nom de membre, `memberName`), seule clé de son action ; le module déclare sa référence (`references` du type : genre `membre` de l'entité du workflow, `/transitions/*/onComplete/*/assign`). Une contrainte du projet qui s'en sert s'écrit `^2.5`. Cas : `tests/valides/workflow/attribution-d-une-reference.json` ; `tests/invalides/workflow/attribuer-un-objet.json` (`type`).
- **`app`** : `activations` admet `sequences` (capacité du noyau « Références séquentielles », par défaut). Cas : `tests/valides/app/activations-sequences.json`. **`primitives`** : `sequences/1` entre dans le motif des capacités d'exécution.
- Les modèles embarqués par `spring-react` ont été régénérés pour `epreuve-documents` (qui numérote ses demandes) ; les autres exemples ne changent pas.

## Reprises de données (15 décembre 2026)

Étape 2 de [`conception-reprise.md`](conception-reprise.md) (validée avec amendements le 15 décembre 2026 ; première version en CSV seul, section 0.8) : forme d'une reprise, de son droit et de l'étape de scénario qui l'exerce. Les contrôles entre fichiers sont ceux du validateur ([`validateur.md`](validateur.md), « Reprises de données »).

- **`imports`** (nouveau, `imports.json` à la racine du module) : `imports`, au moins une reprise nommée comme un module (`kebabName`) ; chaque reprise a `label`, `entity` (`typeName`, éventuellement `module:Entité`), `source` et `columns` obligatoires ; `description`, `match` (noms de membres), `onExisting` (`reject` ou `update`), `constants`, `states`, `openCircuits` (`{ author }`), `exempt` (`notInPast`, `rules`), `unscoped` (`allow`), `correctClosed` (`{ reason }`) facultatifs. `source.format` vaut `csv` (`const` : un xlsx est refusé avec un message qui demande d'enregistrer l'export en CSV) ; `encoding` `utf-8` ou `windows-1252`, `separator` `;`, `,` ou tabulation, `headerRow` entier positif. Une clé de `columns` est un texte d'en-tête sans blanc de début ni de fin ; une colonne porte `member` et ses options de conversion (`dateFormat` dans une liste fermée, `decimal`, `thousands`, `true`, `false`, `values`, `split`). `lines` (compositions) est refusé en première version. Cas : `tests/valides/imports/epreuve.json` ; `tests/invalides/imports/` : `entete-avec-blanc` (`pattern`), `format-xlsx` (`const`), `lignes` (`additionalProperties`).
- **`roles`** : rubrique `imports` d'un rôle, liste non vide et sans doublon de noms de reprises du module.
- **`scenarios`** : étape `import` (nom court ou `module:nom`) avec `file` (nom de fichier seul, en `.csv` ou `.xlsx`, rangé sous `imports/` du module de la reprise) et `apply` facultatif (`file` et `apply` demandent `import`) ; constat `import` de l'étape (`created`, `updated`, `unchanged`, `rejected`, `warnings` entiers ; `errors` et `lineWarnings`, listes de `{ line, code, column? }`), au moins une propriété ; `importClosed` booléen du scénario. Cas : `tests/valides/scenarios/reprise.json` ; `tests/invalides/scenarios/` : `reprise-sans-fichier` (`required`), `reprise-fichier-avec-dossier` (`pattern`), `reprise-erreur-sans-ligne` (`required`), `reprise-apply-sans-import` (`dependentRequired`).
- **`app`** : `activations` admet `import` (capacité du noyau « Reprise de données », au besoin). **`primitives`** : `import/1` entre dans le motif des capacités d'exécution.

## Personnes écartées des approbateurs (22 décembre 2026)

- **`workflow`** (`business-lifecycle` 2.6.0) : `excludeApprovers` d'un circuit, liste non vide et sans doublon de noms de membres ; le module déclare sa référence (genre `membre`, `/approvals/*/excludeApprovers/*`). Une contrainte du projet qui s'en sert s'écrit `^2.6`. Cas : `tests/valides/workflow/personnes-ecartees.json` ; `tests/invalides/workflow/exclusion-vide.json` (`minItems`).
- **`primitives`** : `excludedApprovers/1` entre dans le motif des capacités d'exécution.

## Remplacement d'un approbateur absent (22 décembre 2026)

[`conception-remplacements.md`](conception-remplacements.md), étape 1.

- **`workflow`** (`business-lifecycle` 2.8.0) : `bulk`, booléen facultatif d'une transition ([`conception-actions-groupees.md`](conception-actions-groupees.md)). Une contrainte du projet qui s'en sert s'écrit `^2.8`.
- **`workflow`** (`business-lifecycle` 2.7.0) : `delegation` d'un circuit, booléen ou `{ "role" }` ; le module déclare sa référence (`/approvals/*/delegation/role`). Une contrainte du projet qui s'en sert s'écrit `^2.7`.
- **`roles`** : rubrique `replacements`, seule valeur `"write"`.
- **`scenarios`** : étape `replace` (`by`, puis `from` et `to`, ou `stop`) et `onBehalfOf` d'une entrée d'historique.
- **`primitives`** : `delegation/1` entre dans le motif des capacités d'exécution.

## Vues d'une liste et mode d'ouverture

[`conception-vues-et-ouverture.md`](conception-vues-et-ouverture.md) (22 décembre 2026).

- **`screen`** : `views` (`$defs/listView`, de deux à huit) dans les attributs ajoutés. `open` n'a pas de définition propre : wf l'emploie déjà, avec un autre sens, sur `accordion` et `dropdown` ; ses quatre valeurs sur un tableau ou une liste sont contrôlées par le validateur (`ouverture-invalide`).
- **`scenarios`** : `view` sur une étape `list`, avec `screen`.

## En-tête d'une fiche

[`conception-en-tete-de-fiche.md`](conception-en-tete-de-fiche.md) (22 décembre 2026).

- **`screen`** : `header` (`$defs/header`), à la racine de l'écran et non dans `content`, qui reste au format de wf. Au moins une partie ; bornes de un à quatre éléments (trois pour `marks`), sans doublon. Le modèle d'écran et le type des valeurs sont contrôlés par le validateur.

## Export d'un tableau

Étape 1 de [`conception-rapports.md`](conception-rapports.md) (22 décembre 2026).

- **`scenarios`** : étape `export` (`screen` obligatoire ; `table`, `filter`, `search`) et constats `columns` et `lines`, une ligne ayant au moins une valeur.
- **`primitives`** (`$defs/resolved`) : la capacité `exports/1`.
- Le `target` d'un bouton reste l'attribut de wf : son sens pour `"operation": "export"` est contrôlé par le validateur (`export-sans-tableau`).

Étape 2 du même document (22 décembre 2026), délais par étape :

- **`screen`** et **`scenarios`** (étape `aggregate`) : attribut `source`, de seule valeur `steps`, qui demande `measure`.
- **`primitives`** (`$defs/resolved`) : la capacité `stepDurations/1`.
- **`primitives`** (`$defs/resolved`) : la capacité `expressions/2` (huit mots de plus dans les expressions, DA-46). Les schémas ne décrivent pas les opérateurs : le validateur les tient.

Étape 3 du même document (22 décembre 2026), lignes répétées d'un document :

- **`domain`** : `maxItems` sur une relation, de 1 à 1 000, admis seulement avec `composition: true` et `kind: "oneToMany"`. Cas : `composition-bornee`, `borne-hors-composition`, `borne-nulle`.
- **`documents`** : `rows`, un objet par préfixe de champs numérotés (`relation`, `count` et `fields` obligatoires) ; une colonne n'admet que la source `value` (`$defs/valueSource`, partagée avec `fields`). `fields` peut être vide le temps d'une saisie : les champs du gabarit restent alors signalés libres. Cas : `lignes-repetees`, `rangees-sans-nombre`, `rangees-etape`.
- **`primitives`** (`$defs/resolved`) : les capacités `documentRows/1` et `maxItems/1`.

## Journal des modifications

[`conception-journal-probant.md`](conception-journal-probant.md) (22 décembre 2026).

- **`domain`** : `behaviors.history` prend effet ; propriété `historyValues` d'un attribut ou d'une relation, qui ne s'écrit que `false` (valeurs tues).
- **`roles`** : `history`, qui ne s'écrit que `true`, dans la forme objet du droit sur une entité.
- **`app`** : capacité `changes` sous `activations`.
- **`scenarios`** : constat `changes`, liste d'entrées ou `{ "last": [...] }`, comme `history`.
- **`primitives`** (`$defs/resolved`) : la capacité `changes/1`.

## Actions en phrases

[`conception-actions-metier.md`](conception-actions-metier.md) (2 janvier 2027).

- **`actions`** : une étape est un objet à une seule clé, parmi six. Une cible est soit `on`, soit `entity` et `where` ; une suppression ou une modification de masse a donc toujours une condition. `orElse` est obligatoire : pas de défaut caché quand rien n'est trouvé. Un nom de fiche trouvée ne peut pas être `self`.
- **`subscriptions`** : réaction `run`, et `blocking` sur l'abonnement.
- **`module`** : `exports.blockingEvents`.
- **`app`** : capacité `actions` sous `activations`.
- **`workflow`** (`business-lifecycle` 2.9.0) : action `run` d'`onComplete`.

## Modèles de cycle de vie

`lifecycle-templates.schema.json` (DA-44) : `templates`, un modèle par nom. Un modèle est autonome : il ne cite ni objet, ni rôle, ni règle du projet. Ses `actors` sont des places à tenir, attribuées à l'emploi (le premier est celui qui crée la fiche) ; ses `states` commencent par le départ. Le même format sert au fichier de l'organisation, qui y ajoute `hidden`, les modèles fournis qu'elle ne propose plus. Le fichier n'entre pas dans le modèle résolu.
