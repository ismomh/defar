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
| `events.schema.json` | `https://fabrique.local/schemas/events/v1.json` | Événements `events.json` (racine du module) |
| `subscriptions.schema.json` | `https://fabrique.local/schemas/subscriptions/v1.json` | Abonnements `features/<nom>/subscriptions.json` |
| `notifications.schema.json` | `https://fabrique.local/schemas/notifications/v1.json` | Modèles de notification `notifications.json` (racine du module) |
| `data.schema.json` | `https://fabrique.local/schemas/data/v1.json` | Jeux de données `data/<nom>.json` (données de référence `seed`, jeu d'essai `sample`) |
| `trial.schema.json` | `https://fabrique.local/schemas/trial/v1.json` | Jeu d'essai du projet `trial.json` (horloge, personas, données propres au projet pour toute entité, catalogue compris) |
| `scenarios.schema.json` | `https://fabrique.local/schemas/scenarios/v1.json` | Scénarios d'acceptation `features/<nom>/scenarios.json` |
| `requirements.schema.json` | `https://fabrique.local/schemas/requirements/v1.json` | Besoin et traçabilité du projet `requirements.json` (exigences reliées aux éléments et aux scénarios, hypothèses), facultatif |

Les schémas ne vérifient que la forme de chaque fichier. Les références entre fichiers (un `bind` vers un attribut existant, un `display` qui nomme un attribut de l'entité, une entité `rh-socle:Agent` réellement exportée, le persona d'une étape de scénario, etc.) relèvent du [validateur global](validateur.md).

Chaque schéma a ses cas dans `tests/valides/<schéma>/` et `tests/invalides/<schéma>/`, l'erreur attendue de chaque cas invalide (chemin et mot-clé) étant déclarée dans `tests/invalides/attendus.json`. Le schéma `workflow` vit avec le module qui fournit le type (`examples/catalogue/business-lifecycle/schemas/`) mais ses cas suivent la même convention.

## Choix de modélisation

Validés le 1er décembre 2026.

- **Liste de référence** : entité marquée `"referenceList": true`. Un attribut `{ "type": "reference", "reference": "TypeSalle" }` y renvoie.
- **Énumérations** : deux formes acceptées, la forme courte de la spec (`["BROUILLON", …]`) et une forme longue avec libellés (`{ "values": [{ "code", "label" }] }`), utile pour un analyste francophone.
- **Options par type** : un attribut n'accepte que les options de son type (`maxLength` sur un `integer` est refusé). Ajouts : `scale` pour `decimal`/`amount`, `currency` au format ISO 4217, `maxSize` du type `5MB`, `accept` en types MIME ou extensions.
- **Dates et heures** : bornes au format ISO, fuseau facultatif ; heure locale `HH:MM[:SS]`.
- **Attribut calculé** : `computed` exige une `description` et soit `expr` (JSON Logic), soit `"toImplement": true`.
- **Contraintes prédéfinies** : `after`, `before`, `greaterThan`, `lessThan` (comparaison à un attribut `than` ou à une valeur `value`), `between`, `requiredIf` (condition JSON Logic `when`), plus `expr`. Le niveau `toImplement` est passé aux règles de validation (décision du 4 décembre 2026).
- **Composition** : refusée vers l'entité d'un autre module.
- **Comportements** : `history` (historisation) et `dataScope` (nom de la relation qui porte le cloisonnement) en plus des trois comportements par défaut.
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
- **Messages d'erreur** : les erreurs de schéma sont simplifiées (voir `simplifierErreurs` dans `src/schemas.js`) et certains sous-schémas portent un `message` métier en français.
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
- **Bibliothèque** : `currentUser` et `roleMembers` dans le noyau (`src/regles.js`) ; `managerOf` et `sameStructureAs` dans `rh-socle`, qui dispose de la source RH. Conséquence : un filtre `sameStructureAs` s'écrit désormais `rh-socle:sameStructureAs` (le schéma `roles` acceptait auparavant `sameStructureAs` sans préfixe).
- **Filtres de rôles** généralisés : `{ "rule": <règle>, <paramètres> }`, ou `rule: expr` / `rule: toImplement` comme avant.
- **Approbateurs** d'un workflow : règle du module (`chefDuDemandeur`), de la plateforme ou d'une dépendance.
- **Opérateur JSON Logic `rule`** ajouté à la bibliothèque fermée : seul moyen d'appeler une règle nommée dans une expression.
- **Sources** : simple libellé `source` pour l'instant ; leur déclaration reste à concevoir.

## Événements et abonnements

Décidé le 1er décembre 2026 : les événements sont des fichiers du **noyau**. Autres choix, à valider :

- `events.json` au niveau du **module** (et non d'une fonctionnalité) : un événement est un fait métier du module, comme une entité ; `exports.events` y renvoie.
- Écarts avec l'exemple initial de la spec : pas de `type`, de `name` (la clé est le nom), de `visibility` (règle des exports ; `external` pour les tiers) ni de `emittedBy` (l'émetteur déclare l'émission). Le champ `reservationId` de la spec, qui ne correspond à aucun attribut, est retiré de l'exemple : l'identifiant technique est l'affaire du générateur.
- `version` obligatoire pour tout événement (la spec le demande sans distinguer interne et externe).
- Réactions : `notify`, `create`, `callApi`, `toImplement`. « Démarrer un workflow » passe par `create` (une nouvelle instance démarre dans l'état initial de son workflow) ; « mettre à jour une entité » reste à `toImplement` tant qu'on ne sait pas désigner l'instance visée.
- Le transport (mémoire, Kafka, RabbitMQ, webhooks) n'est pas encore configurable dans `app.json`.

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
