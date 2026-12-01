# JSON Schema du noyau : choix et points ouverts

Schémas dans [`schemas/`](../schemas/) (draft 2020-12), validés par `npm test` contre l'exemple [`examples/gestion-salles`](../examples/gestion-salles/) et les cas de [`tests/valides`](../tests/valides/) et [`tests/invalides`](../tests/invalides/).

| Fichier | `$id` | Décrit |
|---|---|---|
| `app.schema.json` | `https://fabrique.local/schemas/app/v1.json` | Manifeste `app.json` |
| `module.schema.json` | `https://fabrique.local/schemas/module/v1.json` | Descripteur `module.json` |
| `domain.schema.json` | `https://fabrique.local/schemas/domain/v1.json` | Domaine `domain.json` |

Les schémas ne vérifient que la forme de chaque fichier. Les références entre fichiers (un `bind` vers un attribut existant, un `display` qui nomme un attribut de l'entité, une entité `rh-socle:Agent` réellement exportée, etc.) relèvent du validateur global, pas encore écrit.

## Choix faits en l'absence de précision dans la spec

À valider ; chacun se change facilement.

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

## Écarts relevés dans la spec

1. **Préfixe de module** : l'exemple du domaine référence `rh:Agent`, mais le module s'appelle `rh-socle` et la section 9 dit que le nom du module sert de préfixe. L'exemple du dépôt utilise `rh-socle:Agent`. Si un alias court est souhaité, il faut un champ `prefix` dans `module.json`.
2. **Version des dépendances** : la section 9 parle de dépendances « avec version », mais l'exemple de `module.json` n'en donne pas. `version` est facultatif dans `dependsOn` ; la version effective vient du manifeste.
3. **Opérateur `hoursBetween`** : utilisé dans l'exemple d'attribut calculé, il n'existe pas dans JSON Logic standard. Il faudra le définir dans la bibliothèque d'opérateurs de la plateforme, avec son implémentation pour chaque stack.
4. **Entité `Salle`** : référencée mais absente de l'exemple de domaine. Ajoutée dans l'exemple du dépôt (avec la liste de référence `TypeSalle`).
