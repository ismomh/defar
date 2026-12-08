# CLAUDE.md — defar

**defar** (« faire » en wolof) est une fabrique applicative : une plateforme pour créer rapidement des applications de gestion interne à partir de métadonnées, puis les exécuter sur une stack cible (`spring-react` en premier, `dotnet-react` ensuite ; voir `docs/orientation.md`).

## Référence

- Direction du projet : [`docs/orientation.md`](docs/orientation.md). La fabrique est « éclairée sur le modèle, éteinte sur le code » : le socle d'une cible **exécute le modèle** (pas de génération de code par application), on relit le modèle, les scénarios et le bon de livraison, jamais le code produit.
- Spécification du métamodèle : [`docs/metamodele.md`](docs/metamodele.md) (manifeste, modules, fonctionnalités, domaine, écrans, règles, workflows, sécurité, événements), avec des exemples JSON ; jeux de données, personas (`trial.json`) et scénarios : [`docs/scenarios.md`](docs/scenarios.md).
- Contrat entre le serveur et les clients d'une application fabriquée : [`docs/contrat-api.md`](docs/contrat-api.md).
- Modèle résolu `defar-modele/1` (ce qu'exécutent le moteur de référence et les cibles) : [`docs/modele-resolu.md`](docs/modele-resolu.md) ; comportement à reproduire derrière chaque appel : [`docs/execution.md`](docs/execution.md) ; format et exécution des scénarios : [`docs/scenarios.md`](docs/scenarios.md).

Lis ces documents avant toute tâche. En cas de doute ou de contradiction, signale-le plutôt que d'inventer.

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

- Le modèle validé est **résolu** en un seul document (`defar-modele/1`, `npm run resoudre`) ; c'est lui qu'exécutent le moteur de référence et les cibles.
- **Exécution de référence** en JavaScript (`src/execution/`, données en mémoire) : aperçu immédiat et oracle des cibles. Ce n'est pas une application de production.
- Première cible de production : **`spring-react`** (Spring Boot 4, Java 21, PostgreSQL, SQL paramétré construit depuis le modèle, OIDC ; client générique React + TypeScript + Ant Design alimenté par `/api/meta/app`). Paquetage Java racine et groupId Maven : `defar`. Une application fabriquée = le socle + le modèle résolu + ses parties à implémenter.
- Les **parties à implémenter** (`toImplement`) sont le seul code propre à une application : un fichier par partie dans `<module>/implementations/<cible>/`, écrit par un agent de code ou à la main, vérifié par des scénarios dont certains **tenus à l'écart** (`holdout`), provenance consignée dans `provenance.json`.
- Une application se livre avec son **bon de livraison** (`defar-bon/1`) : rangs de vérification 0 à 5, réserves, hors champ. C'est lui qu'on signe.
- Conditions d'affichage (`when`) évaluées par le serveur ; événements livrés après la transaction ; `_audit` et approbateurs servis comme `{ login, label }`.
- **Primitives d'exécution** (validé le 8 décembre 2026, `docs/conception-primitives.md`) : minuteurs et appels sortants sont des primitives du noyau ; les types `job` et `service` vivent dans les modules du catalogue `planification` et `integrations` et se traduisent en primitives par un `resolver` pur ; un `job` émet un événement (une fois ou par enregistrement d'un filtre) ; `defar-modele/2` avec `capabilities` seulement quand une capacité est requise ; échec définitif d'un appel : file d'erreurs et `onFailure.emit` ; lecture synchrone d'un service hors champ ; `spring-react` seul, `dotnet-react` à sa reprise.
- **Capacités activables** (validé le 8 décembre 2026, `docs/conception-capacites.md`, réalisation après l'étape 8 des primitives) : le projet active sous `activations` (noyau) ou par `modules.catalog` (modules du catalogue porteurs d'un bloc `activation`), jamais sous `capabilities`, réservé aux capacités d'exécution du modèle résolu ; trois niveaux (cœur, par défaut, au besoin) ; capacité activée et inutilisée ou notion sans effet : `releve`, pas une anomalie ; notion acceptée sans effet : table fermée du différé, erreur `notion-differee` si elle promet une restriction (`dataScope`) ; activation toujours soumise à l'analyste ; désactiver ne retire pas de routes de l'application fabriquée.
- **Paramètres applicatifs** (validé le 8 décembre 2026, `docs/conception-parametres.md`) : `settings.json` à la racine du module, `module:nom` et `exports.settings` ; droit d'écriture par une rubrique `settings` de `roles.json`, valeurs lisibles par tout utilisateur connecté ; page générique `/parametres` ; opérateur `{ "setting": "nom" }` lu au moment de l'action, interdit dans les droits ; pas de `timers/2` ; une valeur pour toute l'application, d'effet immédiat, journalisée ; types bornés ; capacité `settings` (`settings/1`), par défaut ; valeur devenue invalide après une mise à jour : retour au défaut, annoncé.
- Identifiants de code en **français sans accents** (JavaScript, Java, TypeScript), comme dans `src/`.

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
- `src/wf-registre.json` : copie du registre des composants et des icônes de wf, régénérée par `node scripts/importer-wf.mjs <wf-app.schema.json> <version>` (clone de `ismomh/wf`).
- `examples/catalogue/` : extraits de modules du catalogue (`rh-socle`, `business-lifecycle`), un dossier par module ; `business-lifecycle` fournit le type `workflow` (schéma et validateur). Mécanisme : [`docs/types-elements.md`](docs/types-elements.md).
- `docs/studio.md` : parcours de l'analyste dans le studio (proposition à valider), appuyés sur le rapport `reports/Parcours analyste fabrique applicative.md` ; maquettes wf des parcours « Faire évoluer » et « Corriger » dans `docs/maquettes/studio/`.
- `src/resolution.js`, `src/execution/` : modèle résolu et moteur de référence (données, droits, validation, workflow et approbations, événements, notifications, API, serveur d'essai, exécuteur de scénarios). Commandes : `npm run resoudre`, `npm run essayer -- <projet>` (application à l'essai dans le navigateur, personas du jeu d'essai), `npm run scenarios -- <projet> [--url <application>]`. Documentés dans [`docs/modele-resolu.md`](docs/modele-resolu.md), [`docs/execution.md`](docs/execution.md) et [`docs/scenarios.md`](docs/scenarios.md).
- `src/evaluation.js`, `tests/vecteurs/` : évaluateur de référence des expressions et vecteurs de conformité que toute cible doit passer ([`docs/expressions.md`](docs/expressions.md)).
- `src/fabrication/`, `bin/fabriquer.js`, `bin/implementer.js` : chaîne de fabrication (rangs de vérification, contrôles dérivés du modèle, bon de livraison), contrat des cibles, atelier des parties à implémenter. Documenté dans [`docs/fabrication.md`](docs/fabrication.md). Commandes : `npm run fabriquer -- <projet> [--cible …] [--sortie …]`, `npm run implementer -- <projet> --agent "<commande>"`.
- `src/maquettes/`, `bin/maquettes.js` : maquettes wf navigables remplies par le jeu d'essai ([`docs/maquettes.md`](docs/maquettes.md)). `src/ecrans-wf.js`, `bin/ecrans-wf.js`, `src/wf-extensions.json` : aller-retour des écrans du modèle avec l'éditeur de wf (une application wf par module, vocabulaire d'extension de defar, lookup tiré du domaine ; import par les opérations de `src/edition.js`), documenté dans [`docs/ecrans-wf.md`](docs/ecrans-wf.md). Commande : `npm run ecrans-wf -- <projet> [--catalogue …] [--sortie …] | --importer <app.json>`.
- `src/assistant/`, `bin/assistant-mcp.js` : assistant de cadrage (outils typés `outils.js`/`outils-mcp.js`, serveur MCP, registre des propositions `<projet>/.defar/propositions/`, brouillon `brouillon.js` sous `<projet>/.defar/brouillon/`), documenté dans [`docs/assistant.md`](docs/assistant.md). `src/assistant/moteurs/` : moteurs d'IA remplaçables (`claude-code`, `api`, `simule`) qui font travailler l'IA par ces outils. `src/studio/`, `bin/studio.js` : studio (serveur local, page en composants wf : tableau de bord, conversation avec l'assistant `conversation.js`, revue des propositions avec vues métier `vues.js` et aperçu « Ce que verra l'utilisateur » `apercu.js`, règles d'interface `interface.js`, thème « atelier » `studio.css` aux jetons du système de design `docs/design/systeme-atelier/tokens.json` (variables `--atelier-*`, clair et sombre), brouillon, besoin et hypothèses `besoin.js`), `npm run studio -- <projet> [--catalogue …] [--wf <clone de wf>] [--moteur …]` ; voir `docs/studio.md`, « Ce qui est fait ».
- `clients/web/` : client web générique (en cours). `cibles/spring-react/` : socle Java de la cible (en cours ; `notes/` garde les essais préparatoires). Chaque chantier tient un `AVANCEMENT.md`.
- `examples/suivi-achats/` : seconde application de référence (deux modules locaux, en cours).
- `examples/epreuve-primitives/` : application d'épreuve des primitives d'exécution (demandes de fournitures : minuteur `forEach` et minuteur simple, service et ses trois issues, transitions réservées au système ; `defar-modele/2`), fabriquée en CI sur les cibles `reference` et `spring-react` (`docs/conception-primitives.md`, section 19).
- `examples/guichet-epreuve/` : projet d'épreuve du chantier 14 (studio à l'échelle), **fictif** : un guichet de formulaires internes en option A (7 modules, 45 entités, 69 écrans, 30 workflows, 12 rôles applicatifs, 126 scénarios), décision 16 de `docs/analyse-pilote-formulaires.md`. Rien de réel n'y entre ; le projet réel du pilote vit dans un dépôt privé.
- `tests/` : `node:test`. Cas valides dans `tests/valides/<schéma>/`, cas invalides dans `tests/invalides/<schéma>/` avec l'erreur attendue (chemin + mot-clé) déclarée dans `tests/invalides/attendus.json`. Le validateur global se teste par mutations de l'exemple de référence : chaque cas introduit une seule incohérence et doit produire exactement l'anomalie attendue (`tests/validateur.test.js`).
- Lancer les tests : `npm install` puis `npm test`.

## État des travaux et suite

Feuille de route dans `docs/orientation.md`. Fait (décembre 2026) : métamodèle pour l'exécution et son outillage, évaluateur et vecteurs, moteur de référence, contrat d'API (OpenAPI par utilisateur, motifs d'indisponibilité, validation à blanc), trois applications de référence (`gestion-salles` 22 scénarios, `suivi-achats` 45, `conges` 26 — cette dernière cadrée par l'assistant lors de l'essai pilote, `docs/pilote-conges.md`), traçabilité du besoin (`requirements.json`) et hypothèses au bon de livraison, chaîne de fabrication et atelier, cible `spring-react` conforme sur les trois applications et mise en production (OIDC contre un vrai Keycloak, annuaire persistant, recherche simple en SQL, image OCI et Compose, migrations d'une version du modèle à l'autre avec renommages tracés), seconde cible `dotnet-react` conforme (étapes 0 à 5), client web générique recetté (dont `calendar` et `wizard`), maquettes wf, écrans dans l'éditeur de wf, assistant (serveur MCP, opérations typées, scénarios jouables par l'IA sans voir les holdouts), studio au design « Atelier » et son système de design (`docs/design/systeme-atelier/` : menu Modèle, modes Discuter et Proposer, traçabilité du besoin, demande de revue, brouillons par étapes, flux poussé), intégration continue, wf 0.11.1, agrégats dans les écrans et date comme clé métier.

**`dotnet-react` est en pause** (décision du porteur, 8 décembre 2026) : on y revient quand plusieurs autres aspects auront avancé. Ne pas y toucher d'ici là ; le portage commencé est rangé dans `cibles/dotnet-react/reprise/`.

À faire, dans l'ordre **validé par Ismaël le 8 décembre 2026**, avec les six décisions de `docs/programme-version-utilisable.md` (constats, raisons ; note « seize chantiers ») ; chaque chantier commence par sa conception `docs/conception-<sujet>.md`, validée avant tout code :

0. Chantier 7 (renommages tracés) clos par la vérification ; ses trous (codes, états, transitions, `job`, `service`, trace versionnée) passent au chantier 8.
1. Primitives d'exécution (`docs/conception-primitives.md`, section 19) : faites, étapes 1 à 8 (spring-react exécute minuteurs, appels sortants et transitions système ; `conges` en `defar-modele/2` ; opérations et migrations apportées par un type, vue « Automatismes » du studio). Restent en addendum `upsert/1` et l'émission par élément (second pilote), le renommage des événements, services et éléments typés.
2. Capacités activables par projet (15) : conception validée le 8 décembre 2026 (`docs/conception-capacites.md`), réalisation après l'étape 8.
3. Studio à l'échelle (14 ; projet d'épreuve de 30 formulaires fictifs, environ 45 entités et 7 modules, à construire dès maintenant), puis édition directe (13), après l'étape 8 ; y vont aussi la revue d'un brouillon entier, les écrans touchés indirectement, `when` et rôles dans le rendu, la sérialisation avec un serveur MCP lancé à part.
4. Découper `src/fabrication/controles.js` en un module par famille, avant les familles nouvelles.
5. Paramètres applicatifs (5) : conception validée le 8 décembre 2026 (`docs/conception-parametres.md`) ; réalisation après les capacités et le découpage de `controles.js`.
6. Cloisonnement par structure (4) : ne dépend plus du 5 (décision 10 des paramètres, validée) ; sa conception suit, avec le site comme niveau de la hiérarchie et la condition de rattachement `for` d'un rôle (second pilote).
7. Historique des circuits clos (18), puis rapports (2, amendé : document d'un enregistrement et PDF à champs d'abord, signature par le rendu seul) et reprise de données (3), conçus ensemble avec les jetons minimaux du thème (16) ; référence séquentielle (19) avec le 2.
8. Second essai pilote, guichet de formulaires (`docs/analyse-pilote-formulaires.md`, validée le 8 décembre 2026 ; projet dans un dépôt privé, rien de réel ici), en deux temps : temps 1 après le 13 et une version de `rh-socle` ; temps 2 (documents) après le 2. Conception des interfaces d'entités (22) pendant le pilote.
9. Migration des données (8), avant la première mise à jour d'une application en service.
10. Contrôles dérivés plus larges (9), rang de charge (10), HTTPS derrière un mandataire et Compose éprouvé avec Docker, avant la première mise en production.
11. Thème et design des cibles (16), le reste.
12. Composant d'écran personnalisé (6), documents dérivés (11), retour de la production (12), selon le pilote ; délégation et intérim (20), actions sur plusieurs lignes (21), étude des données sensibles (23).
13. Plus tard : reprise de `dotnet-react`, puis client mobile Expo.
