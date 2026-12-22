# Orientation de la fabrique

Ce document fixe la direction du projet après la réanalyse du 4 décembre 2026. Il s'appuie sur les notes de `research_notes/Orientation de la fabrique/` (état de l'art des « dark factories », spécifications pour agents, vérification, audit du métamodèle) et sur des essais réels (construction d'une application Spring Boot 4.2 et d'une interface React 19 dans l'environnement de travail). Là où il contredit un document plus ancien, c'est lui qui fait foi ; les décisions révisées sont listées à la fin.

## Objectif

Partir d'une idée d'application de gestion et, en moins d'une journée :

1. cadrer le besoin avec un analyste, sur des maquettes et un aperçu qui fonctionne ;
2. obtenir l'application finale, de niveau entreprise, vérifiée, avec la preuve de ce qui a été vérifié.

## Positionnement : éclairée sur le modèle, éteinte sur le code

Une « dark factory » est une chaîne où personne n'écrit ni ne relit le code : des humains fixent l'intention, des machines produisent et vérifient. Les retours d'expérience publiés en 2026 disent tous la même chose : produire du code n'est plus le goulot, **vérifier** l'est, et une spécification en prose ne suffit pas à vérifier.

defar a déjà ce qui manque aux autres : une spécification **structurée et validée**, le modèle. La fabrique est donc :

- **éclairée sur le modèle** : l'analyste lit, essaie et approuve le modèle (écrans, règles, cas d'essai). C'est le seul endroit où un humain décide ;
- **éteinte sur le code** : personne ne relit le code de l'application fabriquée. Ce qui remplace la relecture, c'est une chaîne de vérification et un **bon de livraison**.

## Principes

1. **Le modèle est la spécification.** Tout ce que l'application fait est décrit dans le modèle ou dans une partie « à implémenter » dont le contrat est dans le modèle.
2. **Déterministe d'abord.** Tout ce que le modèle décrit est exécuté ou généré sans IA : même modèle, même application. L'IA n'intervient qu'à trois endroits, chacun borné :
   - le **cadrage** : l'assistant propose des changements du modèle par des opérations typées, que l'analyste accepte ou refuse ;
   - les parties **« à implémenter »** : un agent de code écrit l'implémentation derrière une signature fixée, sans voir les cas d'essai tenus à l'écart ;
   - la **réparation** : un nombre borné de reprises quand un contrôle échoue, puis remontée à un humain.
3. **La vérification remplace la relecture.** Une étape est finie quand ses contrôles passent, jamais sur la parole d'un agent. Ce qui n'a pas été vérifié est écrit comme tel.
4. **Des cas concrets plutôt que des confirmations.** Les scénarios d'acceptation et les jeux d'essai font partie du modèle : ils servent à la fois au cadrage (l'analyste voit le cas se dérouler), à la vérification de l'application et à celle des parties écrites par un agent.
5. **Un contrat, plusieurs cibles.** Le comportement d'une application fabriquée est fixé par des documents indépendants de la pile (`docs/execution.md`, `docs/expressions.md`, `docs/contrat-api.md`) et par une suite de conformité. Une cible est conforme si elle passe la suite.
6. **Moteur remplaçable.** L'assistant et les agents de code passent par des interfaces étroites (outils typés, commande d'agent) : changer de modèle d'IA ne change rien d'autre.

## La chaîne

```
idée ──► cadrage ──► modèle validé ──► aperçu et maquettes ──► application ──► vérification ──► bon de livraison
          (assistant,        (validateur)     (immédiat)           (cible)        (scénarios,
           analyste)                                                               contrôles dérivés)
```

| Étape | Ce qui se passe | Durée visée |
|---|---|---|
| Cadrer | L'analyste décrit le besoin ; l'assistant propose le modèle par opérations typées ; chaque proposition est validée et résumée | Minutes par échange |
| Essayer | L'aperçu exécute le modèle tel quel (exécution de référence, en mémoire) avec le jeu d'essai ; les maquettes wf en sont dérivées pour les échanges et les annotations | Secondes |
| Vérifier le besoin | Les scénarios de l'analyste sont joués sur l'exécution de référence | Secondes |
| Fabriquer | La cible assemble l'application : socle, modèle, migrations de base, parties « à implémenter » | Minutes |
| Implémenter | Pour chaque partie « à implémenter » sans implémentation à jour : un agent de code, en session neuve et bornée | Minutes par partie |
| Vérifier l'application | Compilation, démarrage, scénarios rejoués par l'API de l'application réelle, contrôles dérivés du modèle (droits, contraintes, transitions) | Minutes |
| Livrer | Bon de livraison : ce qui a été vérifié, par quoi, et ce qui ne l'a pas été | Secondes |

La chaîne est un programme ordinaire (`defar fabriquer`) : aucune IA ne décide de l'étape suivante.

## Exécuter le modèle plutôt que générer du code

Le choix de départ était de générer le code de chaque application par gabarits. La réanalyse conduit à aller au bout de l'idée « générateur mince, socle riche » : **le socle exécute le modèle**.

- Une **exécution de référence** en JavaScript (`src/execution/`) : données en mémoire, mêmes règles, mêmes droits, même API. Elle donne l'aperçu immédiat du studio, sert d'oracle aux tests, et qualifie toute nouvelle cible.
- Une **cible** est un socle qui exécute le même modèle sur une pile de production, plus ce qui dépend de l'application : migrations de base de données, emplacements des parties « à implémenter », conditionnement.

Ce que cela apporte :

- **vitesse** : essayer une application ne demande ni génération ni compilation ;
- **qualité** : le socle est qualifié une fois par version, par la suite de conformité ; une application n'ajoute que des données (son modèle) et ses parties « à implémenter » ;
- **surface non déterministe minimale** : le code écrit par un agent se limite aux parties « à implémenter » ;
- **évolution** : corriger le socle corrige toutes les applications à leur prochaine fabrication.

Ce que cela ne change pas : le modèle reste indépendant de la pile, et une autre cible peut tout à fait être un générateur de code (application mobile, autre architecture). Elle doit seulement respecter le même contrat.

## Première cible : `spring-react`

| Sujet | Choix |
|---|---|
| Serveur | Spring Boot 4.2, Java 21, PostgreSQL, migrations Flyway, jar exécutable ou WAR (Tomcat 11) |
| Accès aux données | SQL paramétré construit par le socle depuis le modèle (pas de classes d'entités générées) |
| Sécurité | Serveur de ressources OIDC (Keycloak ou autre) ; rôles applicatifs lus dans le jeton ; droits et filtres du modèle appliqués par le socle, côté serveur |
| Interface | Client générique React 19, TypeScript, Ant Design : il dessine les écrans du modèle servis par l'API (`/api/meta/app`) ; livré construit, aucune construction par application |
| API | Celle de `docs/contrat-api.md`, identique pour l'exécution de référence |
| Parties « à implémenter » | Classes Java derrière des interfaces du socle, rangées dans le projet (`modules/<module>/implementations/spring-react/`) et reprises à chaque fabrication |
| Exploitation | Santé et métriques (Actuator), journaux structurés, configuration par variables d'environnement, image de conteneur et fichier Compose |

Jmix n'est plus la première cible : la pile Spring Boot et React est plus répandue, sans licence, et se prête mieux à un socle qui exécute le modèle. Rien n'empêche d'écrire une cible Jmix plus tard.

## Vérification

Deux étages, comme pour un compilateur et les programmes qu'il compile.

**Qualification de la fabrique** (à chaque version d'un socle, d'une cible ou d'un module du catalogue) : vecteurs de conformité des expressions, scénarios des projets de référence joués sur l'exécution de référence **et** sur chaque cible, tests par mutation du modèle, revue humaine du code de la fabrique.

**Vérification d'une application** (à chaque fabrication) :

| Rang | Contrôle |
|---|---|
| 0 | Validateur global, dont les contrôles de complétude (rôle inatteignable, écran cible introuvable, partie « à implémenter » sans scénario…) |
| 1 | Scénarios sur l'exécution de référence |
| 2 | Assemblage, compilation, démarrage de l'application réelle |
| 3 | Scénarios rejoués en boîte noire par l'API de l'application réelle |
| 4 | Contrôles dérivés du modèle : matrice des droits (deux utilisateurs par rôle, cases refusées comprises), contraintes, transitions permises et interdites |
| 5 | Parties « à implémenter » : scénarios tenus à l'écart de l'agent qui les a écrites |

Le bon de livraison (`defar-bon/1`) n'est pas un rang : il consigne le résultat des rangs 0 à 5 (`RANGS` de `src/fabrication/chaine.js`), les réserves et le hors champ.

Garde-fous : l'agent qui écrit une implémentation n'a accès ni aux scénarios tenus à l'écart ni à la chaîne ; un contrôle non exécuté compte comme non vérifié ; la chaîne ne modifie jamais un scénario pour le faire passer.

## Ce qu'il fallait ajouter au métamodèle

L'audit (`A1-audit-metamodele.md`) a montré que le métamodèle était un bon langage de spécification mais pas encore une entrée exécutable : huit des quatorze étapes d'une fabrication à la main de `gestion-salles` demandaient d'inventer. Les ajouts retenus :

| Ajout | Où |
|---|---|
| Identité : entité des utilisateurs, attribut d'identification, adresse | `auth.user` du manifeste |
| Langue, fuseau, devise | `locale` du manifeste |
| Valeurs par défaut calculées (utilisateur connecté, date du jour), y compris sur une relation | `default: { "expr": … }` |
| Clé métier d'une entité | `key` |
| Jeux de données (de référence, d'essai) | `modules/<module>/data/` |
| Personas et horloge du jeu d'essai | `trial.json` à la racine du projet |
| Scénarios d'acceptation | `features/<fonctionnalité>/scenarios.json` |
| Modèles de notification | `modules/<module>/notifications.json` |
| Navigation entre écrans, filtre, tri, recherche d'un tableau | Attributs de la plateforme `screen`, `filter`, `sort`, `search`, `filters`, `entity`, `when` |
| Circuits d'approbation exécutables | Sémantique écrite, `onReject`, `onNoApprover`, `editableStates` dans le type `workflow` |
| Sémantique d'exécution (droits cumulés, moment des validations, transitions, événements) | `docs/execution.md` |

À différer explicitement, avec un signalement du validateur quand le modèle les utilise : rapports mis en page, tâches planifiées, paramètres applicatifs, intégrations sortantes, cloisonnement par structure (`dataScope`), historisation, délégation, API externes, personnalisations autres que `hide`. Note du 8 décembre 2026 : ce signalement n'a jamais été mis en place (aucun code d'anomalie ne l'émet, et `dataScope` est accepté sans être exécuté) ; les tâches planifiées et les intégrations sortantes sont en réalisation (primitives) ; voir [`programme-version-utilisable.md`](programme-version-utilisable.md). Mis en place le 8 décembre 2026 par les capacités activables ([`conception-capacites.md`](conception-capacites.md), section 8) : les API externes ne sont pas à différer, elles sont exécutées (capacité `externalApi`, par défaut) ; tâches planifiées et intégrations sortantes sont exécutées (primitives), comme capacités du catalogue au besoin (`planification`, `integrations`) ; le cloisonnement par `dataScope` est refusé par le validateur (erreur `notion-differee`) jusqu'au chantier 4 ; l'historisation, la délégation et les personnalisations autres que `hide` sont acceptées sans effet, relevées par le validateur et mises en réserve au bon de livraison ; rapports mis en page et paramètres applicatifs n'ont pas encore de schéma (chantiers 2 et 5). Réalisé les 8 et 9 décembre 2026 par le chantier 5 ([`conception-parametres.md`](conception-parametres.md), étapes 1 à 6) : les paramètres applicatifs ont leur schéma (`settings.json`) et sont exécutés (capacité `settings`, par défaut, capacité d'exécution `settings/1`) par la référence et `spring-react`, avec la page `/parametres` du client web ; de cette liste, les paramètres applicatifs ne sont donc plus différés ; restent les rapports mis en page (chantier 2), le cloisonnement par `dataScope` (refusé jusqu'au chantier 4), et l'historisation, la délégation et les personnalisations autres que `hide` (acceptées sans effet). Réalisé le 9 décembre 2026 par le chantier 4 ([`conception-cloisonnement.md`](conception-cloisonnement.md), étapes 1 à 8) : le cloisonnement par structure n'est plus différé ; `behaviors.dataScope` est sorti de la table du différé (plus aucune notion n'y donne l'erreur `notion-differee`) et il est exécuté, avec la portée d'un rôle (`scope`) et les rôles réservés à une structure (`for`), par la référence et `spring-react` (capacité de projet `organization`, du noyau, au besoin ; capacités d'exécution `organization/1` et `dataScope/1`) ; de cette liste restent donc les rapports mis en page (chantier 2), et l'historisation, la délégation et les personnalisations autres que `hide` (acceptées sans effet). Réalisé les 14 et 15 décembre 2026 par le chantier des documents ([`conception-documents.md`](conception-documents.md), étapes 1 à 9, retenue par délégation, à revoir par Ismaël) : les rapports mis en page ne sont plus différés pour leur première forme, le document d'un enregistrement (gabarit PDF à champs, `documents.json` au noyau, rendu à la demande « non définitif » ou figé par l'action `produce`, signature par le rendu seul, approbation du rendu dans `signoffs.json` ; capacité `documents`, au besoin, et `documents/1`), exécuté par la référence et `spring-react`, avec l'historique en ajout seul des actes du cycle de vie (chantier 18, toujours actif, sans capacité), la référence séquentielle (`sequence` et `assign`, capacité `sequences`, par défaut, et `sequences/1`) et les jetons minimaux du thème (logo et police) ; le reste des rapports (export Excel, synthèses, rapports périodiques, mise en forme standard, lignes répétées, gabarit `.docx`) attend un troisième document, `conception-rapports.md`, après la réalisation de la reprise de données (chantier 3). L'historisation des versions (`behaviors.history`) n'est pas cet historique : elle reste acceptée sans effet, comme la délégation et les personnalisations autres que `hide`. Réalisé le 22 décembre 2026 : la délégation ([`conception-remplacements.md`](conception-remplacements.md)) et `behaviors.history`, devenu la trace des modifications ([`conception-journal-probant.md`](conception-journal-probant.md)), sont exécutés par la référence et `spring-react` ; restent sans effet les personnalisations autres que `hide`.

## Décisions révisées

| Décision antérieure | Décision actuelle |
|---|---|
| Générer sur une pile cible, Jmix et Vaadin en premier | Exécuter le modèle par un socle ; première cible `spring-react` |
| Un module du catalogue n'est pas régénéré, son artefact compilé est stocké | Le catalogue distribue des métadonnées, exécutées comme le reste par la cible du projet |
| JSON Logic standard et bibliothèque fermée d'opérateurs | Inchangé, avec une sémantique sans conversion implicite (`docs/expressions.md`) et un sous-ensemble traduisible en requête pour les filtres |
| Ajouts de la plateforme aux écrans : `field`, `bind`, `transition`, `operation`, `roles` | Étendus (`screen`, `filter`, `sort`, `search`, `filters`, `entity`, `when`) ; valeurs toujours scalaires ou listes, conditions données par le nom d'une règle |
| `default` : constante | Constante ou expression |
| La plateforme fournit les règles `currentUser` et `roleMembers` | Inchangé ; s'y ajoutent les opérateurs `currentUser` et `hasRole` dans les expressions |

## Choix qui restent au porteur du projet

Aucun ne bloque le travail ; la valeur par défaut retenue est indiquée.

| Choix | Par défaut |
|---|---|
| Qui approuve une version du modèle et une mise en production | L'analyste approuve le modèle ; un responsable applicatif signe le bon de livraison |
| Relecture humaine des parties « à implémenter » | Seulement au-dessus d'un seuil de risque (argent, droits, données personnelles), signalé dans le bon de livraison |
| Indépendance du juge | Les scénarios tenus à l'écart suffisent au départ ; un second modèle d'IA comme relecteur est une option de la chaîne |
| Référent technique humain pour le code de la fabrique (socles, cibles) | Recommandé : c'est le seul code relu par un humain |
| Budget d'IA par application | Quelques dizaines de dollars par application et par jour de travail, à mesurer |

## Feuille de route

**La feuille de route qui fait foi est [`feuille-de-route.md`](feuille-de-route.md)**, validée par Ismaël le 22 décembre 2026. Le tableau et l'ordre ci-dessous gardent l'historique des étapes, à leur état du 15 décembre 2026.

| Étape | État |
|---|---|
| 1. Compléter le métamodèle et rendre `gestion-salles` exécutable, scénarios compris | Fait (20 scénarios au départ, 23 aujourd'hui) |
| 2. Exécution de référence et lanceur de scénarios ; maquettes wf dérivées du modèle | Fait (`npm run essayer`, `npm run scenarios`, `npm run maquettes`) |
| 3. Client générique React ; aperçu complet dans le navigateur | Fait et recetté (`clients/web`, parcours Playwright dont les scénarios joués à l'écran ; modèles `calendar` et `wizard`) |
| 4. Cible `spring-react` : socle, migrations, conditionnement ; scénarios rejoués sur l'application réelle | Fait sur les trois applications, puis mise en production : OIDC contre un vrai Keycloak, annuaire persistant, image OCI et Compose, migrations d'une version à l'autre avec renommages tracés, intégration continue Keycloak et migrations. Restent HTTPS derrière un mandataire et Compose éprouvé avec Docker |
| 5. Chaîne `defar fabriquer`, agents pour les parties « à implémenter », bon de livraison | Fait (contrôles dérivés, comparaison à l'oracle, atelier, provenance) |
| 6. Assistant de cadrage : opérations typées exposées comme outils, serveur MCP, studio | Fait : outils et serveur MCP (`npm run assistant`), studio au design « Atelier » (`npm run studio` : conversation, brouillons par étapes, vues métier, besoin et hypothèses) ; écrans modifiables dans l'éditeur de wf (`npm run ecrans-wf`) |
| 7. Seconde application de référence, intégration continue, évolutions de wf | Fait : `suivi-achats`, puis `conges` cadrée par l'assistant lors du premier essai pilote ; intégration continue ; wf jusqu'à 0.11.1 |
| 8. Seconde cible `dotnet-react` | Conforme (étapes 0 à 5), puis **en pause** depuis le 8 décembre 2026 (décision du porteur ; [`cibles/seconde-cible.md`](cibles/seconde-cible.md)) |
| 9. Primitives d'exécution : minuteurs, appels sortants, types `job` et `service` | Fait : conception validée le 8 décembre 2026 ([`conception-primitives.md`](conception-primitives.md)), étapes 1 à 8 réalisées (référence, `spring-react`, assistant et studio) |
| 10. Capacités activables par projet : `activations`, descripteurs du catalogue, différé signalé | Fait : conception validée le 8 décembre 2026 ([`conception-capacites.md`](conception-capacites.md)), étapes 1 à 7 réalisées (relevé et contrôles du validateur, section « Capacités du projet » du bon, `activerCapacite` et `desactiverCapacite`, assistant et studio) ; aucun modèle résolu ni moteur ne change, hors la version des trois modules du catalogue qui portent un descripteur |
| 11. Paramètres applicatifs : `settings.json`, opérateur `setting`, droit `write` dans `roles.json`, page `/parametres` | Fait : conception validée le 8 décembre 2026 ([`conception-parametres.md`](conception-parametres.md)), étapes 1 à 6 réalisées les 8 et 9 décembre 2026 (validateur et référence, famille de contrôles et section du bon, `spring-react`, démonstrateur `conges`, client web, outillage : renommage, comparaison, assistant ; vue du studio faite au chantier 14) |
| 12. Cloisonnement par structure : bloc `organization`, rôles réservés (`for`), portée (`scope`) et `behaviors.dataScope` | Fait : conception validée le 9 décembre 2026 ([`conception-cloisonnement.md`](conception-cloisonnement.md)), étapes 1 à 8 réalisées le 9 décembre 2026 (organisation de `rh-socle` 1.5.0 et vecteurs `portee.json`, `for` puis `dataScope` dans la référence et `spring-react`, famille de contrôles `portee` et section du bon, outillage) ; projet d'épreuve fictif `examples/epreuve-cloisonnement`, fabriqué en CI sur les deux cibles ; les modèles résolus des projets sans organisation ne changent que par la version 1.5.0 de `rh-socle` |
| 13. Studio à l'échelle : liste et fiche, adresses, recherche, droits par rôle applicatif, revue d'un brouillon, assistant au grain de l'élément | Fait : conception validée le 9 décembre 2026 ([`conception-studio-echelle.md`](conception-studio-echelle.md)), étapes 1 à 9 réalisées le 9 décembre 2026 (banc et cibles rejoués en CI sur `examples/guichet-epreuve`, API découpée, client en modules ES dessiné par zone, groupe « Modèle » en liste et fiche, matrice des rôles applicatifs, vues « Paramètres » et « Structures », « voir en tant que », écrans touchés indirectement et étiquettes `when` et rôles, relecture d'un brouillon entier, assistant au grain de l'élément) ; aucune notion du métamodèle ni format de fichier ne change |
| 14. Édition directe : saisies de l'analyste par opérations typées, sur les fiches du groupe « Modèle », sans JSON | Fait : conception retenue par délégation le 9 décembre 2026, à revoir par Ismaël ([`conception-edition-directe.md`](conception-edition-directe.md)), étapes 1 à 9 réalisées le 14 décembre 2026 (verrou entre processus et journal d'intention, étape « Saisies directes » et son journal, péremption par fichiers écrits et recalcul sans IA, 29 opérations typées de plus, `POST /api/saisies`, formulaires sur les fiches des objets, cycles, circuits, droits, paramètres, écrans, règles, fonctionnalités et besoin, suppressions confirmées avec « Utilisé par » ; « Saisir une proposition » quitte le menu) ; aucune notion du métamodèle ni format de fichier ne change |
| 15. Documents, historique et référence séquentielle | Fait : conception retenue par délégation le 14 décembre 2026, à revoir par Ismaël ([`conception-documents.md`](conception-documents.md)), étapes 1 à 9 réalisées les 14 et 15 décembre 2026 (historique en ajout seul des actes, ressources non JSON, document d'un enregistrement depuis un gabarit PDF à champs, jetons minimaux du thème, approbation du rendu, référence séquentielle ; référence et `spring-react` ; projet d'épreuve fictif `examples/epreuve-documents`) |

### Vers une première version utilisable

Le premier pilote (`conges`) a montré que la chaîne fonctionne, mais aussi que le modèle ne couvre pas encore ce qu'une application de gestion réelle demande presque toujours. La note du 8 décembre 2026 propose seize chantiers en cinq lots : socle fonctionnel, studio, évolution en production, confiance, échappatoire et adoption. Ses constats ont été vérifiés et l'ordre a été revu dans [`programme-version-utilisable.md`](programme-version-utilisable.md).

**Ordre validé par Ismaël le 8 décembre 2026**, avec les six décisions de [`programme-version-utilisable.md`](programme-version-utilisable.md) :

0. Chantier 7 (renommages tracés) clos par la vérification ; ses trous passent au chantier 8.
1. Primitives d'exécution (chantier 1) : faites (étapes 1 à 8). Les conceptions de 15, 5 et 4 ont été validées puis réalisées ; le projet d'épreuve du 14 est construit (`examples/guichet-epreuve`).
2. Capacités activables par projet (15) : faites (conception validée et réalisée le 8 décembre 2026, [`conception-capacites.md`](conception-capacites.md), étapes 1 à 7).
3. Studio à l'échelle (14) : fait (conception validée et réalisée le 9 décembre 2026, [`conception-studio-echelle.md`](conception-studio-echelle.md), étapes 1 à 9). Puis édition directe par l'analyste (13) : faite (conception retenue par délégation le 9 décembre 2026, à revoir par Ismaël, réalisée le 14 décembre 2026, [`conception-edition-directe.md`](conception-edition-directe.md), étapes 1 à 9), dessinée sur l'API découpée, les adresses, les fiches et l'index « où est utilisé » du 14.
4. Découpage de `src/fabrication/controles.js` en un module par famille, préalable aux familles nouvelles : fait le 8 décembre 2026 (`src/fabrication/controles/`, [`fabrication.md`](fabrication.md)).
5. Paramètres applicatifs (5) : faits (conception validée le 8 décembre 2026, réalisée les 8 et 9 décembre 2026, [`conception-parametres.md`](conception-parametres.md), étapes 1 à 6) ; la vue du studio est faite au 14.
6. Cloisonnement par structure (4) : fait (conception validée et réalisée le 9 décembre 2026, [`conception-cloisonnement.md`](conception-cloisonnement.md), étapes 1 à 8) : organisation déclarée par `rh-socle` 1.5.0, où le site est un niveau de la hiérarchie ; rôles réservés à une structure (`for`, d'où un F3 réservé à un site) ; cloisonnement des enregistrements (`dataScope` et `scope`) par la référence et `spring-react` ; famille de contrôles `portee` et section du bon ; opérations typées et matrice des rôles du studio. Le renommage des codes de niveau et la reprise des structures d'une entité nouvellement cloisonnée vont au chantier 8 ; la vue complète du studio est faite au 14, la vue du bon dans le studio renvoyée au rang 10.
7. Historique des circuits clos (18), puis rapports (2, amendé par le second pilote) et reprise de données (3), conçus ensemble, avec les jetons minimaux du thème (16) ; référence séquentielle (19) avec le 2. Documents, historique, jetons et référence séquentielle faits les 14 et 15 décembre 2026 ([`conception-documents.md`](conception-documents.md)) ; reprise de données réalisée du 15 au 17 décembre 2026 ([`conception-reprise.md`](conception-reprise.md), section 0 et étapes 1 à 6 : CSV seul en première version, référence et `spring-react`, page `/reprise` du client, famille `reprise` et section du bon, opérations typées et vue « Reprises » du studio) ; rapports conçus ([`conception-rapports.md`](conception-rapports.md), DA-19), à réaliser.
8. Second essai pilote, un guichet de formulaires ([`analyse-pilote-formulaires.md`](analyse-pilote-formulaires.md), validée le 8 décembre 2026), en deux temps : formulaires sans document après le 13, documents et signatures après le 2 ; conception des interfaces d'entités (22).
9. Migration des données (8), avant la première mise à jour d'une application en service : conçue le 22 décembre 2026 ([`conception-mise-a-jour.md`](conception-mise-a-jour.md), DA-23), en cours de réalisation.
10. Contrôles dérivés plus larges (9), rang de charge (10), HTTPS et Compose, avant la première mise en production réelle ; la vue du bon de livraison dans le studio y est inscrite (décision 15 de [`conception-studio-echelle.md`](conception-studio-echelle.md)).
11. Thème et design des cibles (16), pour le reste.
12. Composant d'écran personnalisé (6), documents dérivés (11), retour de la production (12), selon le pilote ; délégation et intérim (20), actions sur plusieurs lignes (21), étude des données sensibles (23).

Plus tard : reprise de `dotnet-react`, puis client mobile Expo.
