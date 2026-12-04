# Types d'éléments fournis par les modules

Section 5 de la spec : chaque élément d'une fonctionnalité a un type, défini par un JSON Schema et des outils fournis par un module. Le noyau de defar ne connaît que les projets, les modules, le domaine, les fonctionnalités, les rôles et les écrans ; le reste (workflow aujourd'hui, rapports, traitements planifiés demain) est apporté par les modules du catalogue.

## Déclarer un type (module fournisseur)

Dans `module.json`, rubrique `elementTypes` :

```json
"elementTypes": {
  "workflow": {
    "label": "Workflow",
    "schema": "schemas/workflow.schema.json",
    "validator": "validators/workflow.js",
    "editor": "diagramme-etats",
    "generators": { "jmix": "business-lifecycle-jmix" }
  }
}
```

- `schema` (obligatoire) : JSON Schema draft 2020-12 des éléments, relatif au dossier du module. Il peut référencer les définitions du noyau par leur `$id` (ex. `https://fabrique.local/schemas/domain/v1.json#/$defs/jsonLogic`) et utiliser le mot-clé d'annotation `message` pour un message métier.
- `validator` (facultatif) : module JavaScript qui vérifie les références des éléments vers le reste du module (voir plus bas).
- `references` (facultatif) : où les éléments font référence aux entités, membres, rôles et règles du module, pour que l'outillage puisse les renommer ; format décrit dans [`edition.md`](edition.md).
- `editor`, `generators` : utilisés plus tard par l'éditeur et la génération.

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
| `verifierRole(role, chemin)` | Rôle déclaré dans `roles.json` ? |
| `verifierExpression(entite, expr, chemin)` | Expression JSON Logic : opérateurs autorisés, variables existantes |
| `verifierRegle(ref, chemin, { usage, params })` | Règle du module, de la plateforme ou exportée par une dépendance ; vérifie l'usage attendu et les noms de paramètres passés |
| `verifierEvenement(nom, chemin, { entity })` | Événement du module émis par l'élément (déclaré dans events.json, de la même entité) |
| `erreur(code, chemin, message)`, `avertissement(…)` | Anomalies propres au type |

Valeur de retour : `{ transitions?: [{ id, entity, chemin }], incomplet?: true }`. Les transitions déclarées servent au noyau pour vérifier les boutons des écrans (`transition`) et les API de type `transition` ; `incomplet` indique qu'elles n'ont pas pu être déterminées (le noyau s'abstient alors de conclure). Si la fonction lève une exception : `validateur-en-echec`.

Les validateurs sont du code exécuté par la plateforme : ils viennent du catalogue de l'organisation, versionné et relu comme le reste.

## Le type `workflow` (business-lifecycle)

Exemple : `examples/catalogue/business-lifecycle/` (schéma et validateur) et `examples/gestion-salles/modules/reservations/features/reserver-salle/workflow.json`.

- Machine à états sur une entité : `stateField` (attribut `enum` dont les valeurs sont les états), `initial`, `final`.
- Transitions : `id`, `from` (un ou plusieurs états), `to`, `roles` (rôles du module), `when` (JSON Logic), `requires` (attributs à renseigner), `approval`, `onComplete` (`notify`, `set`, `emit`).
- Circuits d'approbation : `mode` (`sequential`, `parallel`), `quorum` (`all`, `any`), `delegation`, étapes avec approbateur (`role`, `user` ou `rule` de type `approver`), `when`, `timeout` ISO 8601, `onTimeout` (`remind`, `escalate` + `escalateTo`).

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
