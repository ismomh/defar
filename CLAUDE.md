# CLAUDE.md — defar

**defar** (« faire » en wolof) est une fabrique applicative : une plateforme pour créer rapidement des applications de gestion interne à partir de métadonnées, puis les générer sur une stack cible (Jmix/Vaadin en premier).

## Référence

La spécification de travail est dans [`docs/metamodele.md`](docs/metamodele.md). Lis-la avant toute tâche : elle décrit le métamodèle (manifeste, modules, fonctionnalités, domaine, écrans, règles, workflows, sécurité, événements) avec des exemples JSON. En cas de doute ou de contradiction, signale-le plutôt que d'inventer.

## Décisions déjà prises

- Métadonnées en **JSON**, validées par **JSON Schema** (draft 2020-12).
- **Fichiers séparés** par bloc + un manifeste `app.json` à la racine de chaque projet décrit.
- Application = un ou plusieurs **modules** ; chaque module a son domaine partagé et ses **fonctionnalités** (écrans, règles, workflow, rôles, points d'entrée).
- Références entre modules uniquement vers les éléments **exportés**, avec dépendance déclarée.
- **Éléments typés** extensibles par plugins ; un module du catalogue peut fournir ses propres types (ex. `workflow`).
- Modules partagés dans un **catalogue** versionné, personnalisables seulement via leurs **points d'extension**.
- Règles à trois niveaux : prédéfinie, **JSON Logic**, ou `toImplement` (langage naturel, implémentée par un développeur). Règles nommées dans `rules.json` avec un **usage** déclaré ; appel `{ "rule": …, <paramètres> }`, et opérateur JSON Logic `rule` dans les expressions. La plateforme ne fournit que les règles sans source (`currentUser`, `roleMembers`) ; les autres viennent de modules du catalogue (`rh-socle:managerOf`).
- Écrans : vocabulaire repris du format JSON de la librairie de wireframes `ismomh/wf`.
- Le modèle reste **indépendant de la stack** : rien de spécifique à Jmix dans les schémas ; la correspondance vit dans les générateurs.
- L'utilisateur final de la plateforme est un **analyste**, pas un développeur.
- Le moteur IA doit rester remplaçable (Claude aujourd'hui, autre modèle demain).
- Le préfixe d'une référence inter-modules est le **nom du module** (`rh-socle:Agent`), sans alias.
- Expressions : JSON Logic standard + **bibliothèque fermée d'opérateurs** de la plateforme ; tout opérateur inconnu est refusé.
- Version des dépendances facultative pour un module local, obligatoire pour un module du catalogue.
- Pas de nomenclature dans le noyau (module du catalogue si besoin) ; listes de référence via `"referenceList": true`.
- Visibilité d'un élément vis-à-vis des autres modules : déclarée **uniquement** dans `exports` de `module.json`, jamais redéclarée dans l'élément.
- Accès aux fonctionnalités déclaré **uniquement** dans `roles.json` (rôle → fonctionnalités) ; `feature.json` ne liste pas ses rôles.
- Types d'éléments (workflow…) : le module fournisseur apporte dans `elementTypes` un **JSON Schema** et un **validateur JS** facultatif (contrat dans `docs/types-elements.md`) ; le type est résolu par la dépendance déclarée, sans champ `provider`.
- Événements dans le **noyau** : `events.json` (racine du module) et `subscriptions.json` (fonctionnalité) ; visibilité par `exports.events` (+ `external` pour les tiers), émission déclarée par l'émetteur (`emit`) ou par `lifecycle`.
- Éléments désignés par leur **nom**, sans identifiant caché ; le **renommage** est une opération tracée de l'outillage, qui met à jour toutes les références.
- Une règle `validation` portant sur une entité s'applique **d'office** ; les contraintes du domaine n'ont pas de niveau `toImplement` (une validation non exprimable devient une règle nommée).
- Écrans : contenu **au format JSON de wf tel quel** (nœud = objet à une clé), plus les ajouts de la plateforme : composant `field`, attributs `bind`, `transition`, `operation`, `roles` (rôles du module).

## Conventions

- Langue : documentation, messages de validation et commits en **français** ; identifiants techniques (clés JSON, noms de types) en anglais camelCase.
- Exemple de référence pour les tests : le projet `gestion-salles` (module `reservations`) décrit dans la spec.
- Avancer par petites étapes vérifiables ; chaque schéma s'accompagne d'exemples valides et invalides.

## Organisation du dépôt

- `schemas/` : JSON Schema (`app`, `module`, `domain`, `feature`, `roles`, `screen`, `rules`, `events`, `subscriptions`). Choix et points ouverts : [`docs/schemas.md`](docs/schemas.md).
- `examples/gestion-salles/` : projet de référence, doit toujours rester valide.
- `src/schemas.js` : chargement des schémas (Ajv, mode strict) et validation avec messages en français.
- `src/validateur.js` (+ `projet.js`, `types.js`, `regles.js`, `versions.js`, `operateurs.js`, `anomalies.js`) : validateur global, documenté dans [`docs/validateur.md`](docs/validateur.md). Commande : `npm run valider -- <projet> [--catalogue <dossier>]`.
- `src/espace.js`, `edition.js`, `references.js`, `comparaison.js`, `pointeurs.js` : bibliothèque d'édition et de comparaison (espace en mémoire, opérations typées, renommage, résumés des changements), documentée dans [`docs/edition.md`](docs/edition.md). Toute nouvelle sorte de référence entre fichiers doit être ajoutée à `REFERENCES_NOYAU` (ou aux `references` d'un type d'élément), sans quoi le renommage l'oubliera.
- `src/wf-registre.json` : copie du registre des composants wf, régénérée par `node scripts/importer-wf.mjs <wf-app.schema.json> <version>` (clone de `ismomh/wf`).
- `examples/catalogue/` : extraits de modules du catalogue (`rh-socle`, `business-lifecycle`), un dossier par module ; `business-lifecycle` fournit le type `workflow` (schéma et validateur). Mécanisme : [`docs/types-elements.md`](docs/types-elements.md).
- `docs/studio.md` : parcours de l'analyste dans le studio (proposition à valider), appuyés sur le rapport `reports/Parcours analyste fabrique applicative.md`.
- `tests/` : `node:test`. Cas valides dans `tests/valides/<schéma>/`, cas invalides dans `tests/invalides/<schéma>/` avec l'erreur attendue (chemin + mot-clé) déclarée dans `tests/invalides/attendus.json`. Le validateur global se teste par mutations de l'exemple de référence : chaque cas introduit une seule incohérence et doit produire exactement l'anomalie attendue (`tests/validateur.test.js`).
- Lancer les tests : `npm install` puis `npm test`.

## Prochaine tâche suggérée

Maquetter avec la librairie wf (skill `wireframe-wf`) les écrans du studio pour les parcours « Faire évoluer » et « Corriger » de `docs/studio.md` : tableau de bord du projet, panneau de l'assistant (modes Discuter et Proposer), liste des changements proposés (résumés de `comparer`, signalements hors périmètre et par hypothèse, acceptation un par un), rendu d'un changement dans une vue (fiche d'entité, diagramme d'états), liste des anomalies et marqueurs. Les maquettes servent à tester les parcours avec un ou deux analystes avant le prototype. En parallèle possible : le générateur Jmix (faire trancher la version de Jmix et le paquetage Java racine).
