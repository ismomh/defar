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
- Règles à trois niveaux : prédéfinie, **JSON Logic**, ou `toImplement` (langage naturel, implémentée par un développeur).
- Écrans : vocabulaire repris du format JSON de la librairie de wireframes `ismomh/wf`.
- Le modèle reste **indépendant de la stack** : rien de spécifique à Jmix dans les schémas ; la correspondance vit dans les générateurs.
- L'utilisateur final de la plateforme est un **analyste**, pas un développeur.
- Le moteur IA doit rester remplaçable (Claude aujourd'hui, autre modèle demain).
- Le préfixe d'une référence inter-modules est le **nom du module** (`rh-socle:Agent`), sans alias.
- Expressions : JSON Logic standard + **bibliothèque fermée d'opérateurs** de la plateforme ; tout opérateur inconnu est refusé.
- Version des dépendances facultative pour un module local, obligatoire pour un module du catalogue.
- Pas de nomenclature dans le noyau (module du catalogue si besoin) ; listes de référence via `"referenceList": true`.

## Conventions

- Langue : documentation, messages de validation et commits en **français** ; identifiants techniques (clés JSON, noms de types) en anglais camelCase.
- Exemple de référence pour les tests : le projet `gestion-salles` (module `reservations`) décrit dans la spec.
- Avancer par petites étapes vérifiables ; chaque schéma s'accompagne d'exemples valides et invalides.

## Organisation du dépôt

- `schemas/` : JSON Schema du noyau (`app`, `module`, `domain`). Choix et points ouverts : [`docs/schemas.md`](docs/schemas.md).
- `examples/gestion-salles/` : projet de référence, doit toujours rester valide.
- `src/schemas.js` : chargement des schémas (Ajv, mode strict) et validation avec messages en français.
- `tests/` : `node:test`. Cas valides dans `tests/valides/<schéma>/`, cas invalides dans `tests/invalides/<schéma>/` avec l'erreur attendue (chemin + mot-clé) déclarée dans `tests/invalides/attendus.json`.
- Lancer les tests : `npm install` puis `npm test`.

## Prochaine tâche suggérée

Écrire le validateur global (section 9 de la spec) sur un dossier de projet : charger `app.json`, les modules locaux et leurs domaines, puis vérifier les références entre fichiers (modules locaux existants, `display` et `inverse` existants, cibles de relations et énumérations définies, entités d'autres modules exportées et dépendance déclarée, absence de cycle entre modules, rôles et personnalisations limités aux exports et points d'extension). Y inclure le refus des opérateurs JSON Logic hors bibliothèque (commencer par une bibliothèque minimale : `hoursBetween`, `daysBetween`, `today`, `now`) et la compatibilité des versions déclarées dans `dependsOn` avec celles du manifeste.
