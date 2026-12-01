# JSON Schema du noyau : choix et points ouverts

Schémas dans [`schemas/`](../schemas/) (draft 2020-12), validés par `npm test` contre l'exemple [`examples/gestion-salles`](../examples/gestion-salles/) et les cas de [`tests/valides`](../tests/valides/) et [`tests/invalides`](../tests/invalides/).

| Fichier | `$id` | Décrit |
|---|---|---|
| `app.schema.json` | `https://fabrique.local/schemas/app/v1.json` | Manifeste `app.json` |
| `module.schema.json` | `https://fabrique.local/schemas/module/v1.json` | Descripteur `module.json` |
| `domain.schema.json` | `https://fabrique.local/schemas/domain/v1.json` | Domaine `domain.json` |
| `feature.schema.json` | `https://fabrique.local/schemas/feature/v1.json` | Fonctionnalité `features/<nom>/feature.json` |
| `roles.schema.json` | `https://fabrique.local/schemas/roles/v1.json` | Rôles `roles.json` |

Les schémas ne vérifient que la forme de chaque fichier ; les liens entre fichiers relèvent du [validateur global](validateur.md). Les références entre fichiers (un `bind` vers un attribut existant, un `display` qui nomme un attribut de l'entité, une entité `rh-socle:Agent` réellement exportée, etc.) relèvent du validateur global, pas encore écrit.

## Choix de modélisation

Validés le 1er décembre 2026.

- **Liste de référence** : entité marquée `"referenceList": true`. Un attribut `{ "type": "reference", "reference": "TypeSalle" }` y renvoie.
- **Énumérations** : deux formes acceptées, la forme courte de la spec (`["BROUILLON", …]`) et une forme longue avec libellés (`{ "values": [{ "code", "label" }] }`), utile pour un analyste francophone.
- **Options par type** : un attribut n'accepte que les options de son type (`maxLength` sur un `integer` est refusé). Ajouts : `scale` pour `decimal`/`amount`, `currency` au format ISO 4217, `maxSize` du type `5MB`, `accept` en types MIME ou extensions.
- **Dates et heures** : bornes au format ISO, fuseau facultatif ; heure locale `HH:MM[:SS]`.
- **Attribut calculé** : `computed` exige une `description` et soit `expr` (JSON Logic), soit `"toImplement": true`.
- **Contraintes prédéfinies** : `after`, `before`, `greaterThan`, `lessThan` (comparaison à un attribut `than` ou à une valeur `value`), `between`, `requiredIf` (condition JSON Logic `when`), plus `expr` et `toImplement`. Liste fermée pour l'instant ; elle s'ouvrira avec la bibliothèque de règles.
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
