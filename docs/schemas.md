# JSON Schema du noyau : choix et points ouverts

Schémas dans [`schemas/`](../schemas/) (draft 2020-12), validés par `npm test` contre l'exemple [`examples/gestion-salles`](../examples/gestion-salles/) et les cas de [`tests/valides`](../tests/valides/) et [`tests/invalides`](../tests/invalides/).

| Fichier | `$id` | Décrit |
|---|---|---|
| `app.schema.json` | `https://fabrique.local/schemas/app/v1.json` | Manifeste `app.json` |
| `module.schema.json` | `https://fabrique.local/schemas/module/v1.json` | Descripteur `module.json` |
| `domain.schema.json` | `https://fabrique.local/schemas/domain/v1.json` | Domaine `domain.json` |

Les schémas ne vérifient que la forme de chaque fichier. Les références entre fichiers (un `bind` vers un attribut existant, un `display` qui nomme un attribut de l'entité, une entité `rh-socle:Agent` réellement exportée, etc.) relèvent du validateur global, pas encore écrit.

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
