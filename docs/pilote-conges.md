# Essai pilote : de l'idée à l'application (gestion des congés)

Essai du 5 décembre 2026. Une IA de cadrage doit construire une application à partir du besoin tel que le métier l'a écrit. Elle part d'un dossier vide et ne passe que par le serveur MCP de l'assistant ([`assistant.md`](assistant.md)). Chaque changement est une proposition relisible dans le studio. Résultat : [`examples/conges`](../examples/conges), valide, avec 17 scénarios qui passent sur le moteur de référence et un bon de livraison « conforme avec réserves ». La même application a ensuite été fabriquée sur la cible de production `spring-react` (section « Fabrication complète ») : bon « conforme avec réserves » là aussi. Après les deux séances, une relecture critique a complété le modèle et porté les scénarios à 20 (section « Relecture critique du modèle »).

## Besoin

> Une direction veut gérer les demandes de congés de ses agents. Un agent saisit une demande (type : congé annuel, maladie, exceptionnel ; dates de début et de fin ; motif facultatif). Le nombre de jours ouvrés est calculé. Le solde de congé annuel de l'agent ne peut pas devenir négatif. Le chef de service valide ou refuse (motif obligatoire en cas de refus) ; au-delà de 10 jours, la DRH valide aussi. Une demande validée peut être annulée par l'agent avant son début. Les agents voient leurs demandes ; le chef de service voit celles de son service ; la DRH voit tout et tient les soldes. Un tableau de bord montre les absences du mois par service.

## Dispositif

- **Client MCP réel** : `claude -p "<consigne>" --mcp-config mcp.json --strict-mcp-config --allowedTools "mcp__defar__*"`, avec la sortie `stream-json` pour le décompte. Le serveur était `node bin/assistant-mcp.js examples/conges --catalogue examples/catalogue`. Le CLI a fonctionné, sans repli sur un pilotage JSON-RPC à la main.
- **Consigne** : le besoin, la cible (un module local `conges` qui réutilise `rh-socle` et `business-lifecycle`), la méthode (une proposition par bloc) et la forme du compte rendu. L'analyste autorisait par avance l'acceptation de toute proposition **valide**.
- **Parties à implémenter** : écrites ensuite par l'atelier (`npm run implementer`), avec Claude Code comme agent. Elles sont vérifiées par les scénarios visibles et par les scénarios tenus à l'écart (`holdout`).

## Préparation : ce qui manquait avant de commencer

Le serveur ne savait pas créer un projet depuis rien, et l'IA n'avait aucun moyen de lire le format attendu. Ajouts, avec leurs tests (`tests/edition.test.js`, `tests/assistant.test.js`) :

| Ajout | Où |
|---|---|
| Opérations `creerApplication`, `ajouterModule`, `ajouterDependance`, `ajouterFonctionnalite`, `ajouterRole`, `exporter`, `ajouterRoleApplication` | `src/edition.js`, schémas d'outil dans `src/assistant/outils.js` ; documentées dans [`edition.md`](edition.md) |
| Périmètre `{ application: true }` pour `app.json` | `outils.js` (`dansPerimetre`, `verifierEntree`), schéma du périmètre dans `bin/assistant-mcp.js` |
| Serveur lancé sur un dossier absent : le dossier est créé vide | `bin/assistant-mcp.js` |
| Outils `catalogue_resume` et `catalogue_lire` (exports, types d'éléments, données d'essai du catalogue) | `outils.js`, `bin/assistant-mcp.js` |
| Outil `reference_lire` : spécification, schémas et applications d'exemple, en lecture seule. Sans lui, l'IA ne connaît pas le métamodèle | idem |

Un premier essai à vide a aussi montré qu'un rôle applicatif exige un rôle de module **exporté**. D'où l'opération `exporter`.

## Déroulé

| Étape | Début (UTC) | Fin (UTC) | Durée |
|---|---|---|---|
| Préparation de l'outillage (lecture du dépôt, opérations, outils, tests) | 22:59:08 | 23:03:17 | 4 min |
| Cadrage par l'IA, uniquement par le serveur MCP | 23:03:23 | 23:17:30 | 14 min |
| Parties à implémenter (atelier, deux passes) | 23:18:19 | 23:22:21 | 4 min |
| Bon de livraison (`npm run fabriquer`, cible `reference`) | 23:22:21 | 23:22:31 | — |
| **Total** | **22:59:08** | **23:23** | **≈ 24 min** |

Propositions de l'IA, chacune enregistrée dans `examples/conges/.defar/propositions/` :

| id | Bloc | Opérations | Issue |
|---|---|---|---|
| p1 | application, module, dépendances, 4 fonctionnalités, 3 rôles de module, exports, 3 rôles applicatifs | 17 | acceptée |
| p2 | domaine et authentification | 6 | refusée : clé métier `date` sur `JourFerie` (`cle-invalide`) |
| p3 | domaine (corrigé) | 6 | acceptée |
| p4 | règles (3 fichiers `rules.json`) | 3 | acceptée ; 10 avertissements « règle jamais appliquée », levés par les blocs suivants |
| p5 | workflow et circuit d'approbation | 1 | acceptée |
| p6 | droits des rôles | 3 | acceptée |
| p7 | 10 écrans et menus | 15 | refusée : modèle d'écran `detail` inconnu (`schema`) |
| p8 | écrans (corrigés, `form`) | 15 | acceptée |
| p9 | notifications, jeu d'essai, données | 7 | refusée : données de référence sur une entité sans clé (`cle-absente`) |
| p10 | idem, jours fériés en données d'essai | 7 | acceptée |
| p11 | tous les scénarios | 4 | refusée : réponse de 68 Ko, illisible pour le client |
| p12 à p14 | scénarios, une proposition par fonctionnalité | 1 + 1 + 2 | acceptées |

Les propositions remplacées (p2, p7, p9, p11) étaient restées « en attente », faute d'outil pour les refuser. L'outil `refuser` a été ajouté après l'essai, et elles ont été refusées par lui.

## Chiffres

| Mesure | Valeur |
|---|---|
| Propositions | 14 : 10 acceptées, 4 refusées (remplacées) |
| Opérations proposées | 88, dont 56 acceptées |
| Opérations typées / génériques (acceptées) | 22 / 34. Les génériques (`ajouter` d'un fichier entier) couvrent les écrans, le workflow, les règles, les scénarios, les notifications, les données et `trial.json` |
| Lignes marquées hypothèse | 22 sur les 88 proposées (recompté dans le registre ; le premier compte rendu disait 23) |
| Lignes hors périmètre | 2 (`trial.json`, avant que `{ application: true }` le couvre) |
| Anomalies introduites | 3 erreurs bloquantes (p2, p7, p9), toutes corrigées par une nouvelle proposition ; 11 avertissements, levés ensuite |
| Erreurs d'outil MCP (`isError`) | 0 |
| Appels d'outils MCP | 70 : 24 `reference_lire`, 8 `catalogue_lire`, 14 `proposer`, 10 `accepter`, 10 `projet_valider`… |
| Coût du cadrage | 73 tours, 6,22 USD |
| Validation finale | `npm run valider -- examples/conges --catalogue examples/catalogue` : 0 erreur, 0 avertissement |
| Scénarios | 17 en 4 fonctionnalités, dont 3 tenus à l'écart ; 17 réussis sur le moteur de référence |
| Parties à implémenter | 4, écrites par l'atelier ; la provenance note 1 essai chacune, mais elle ne compte que la passe qui a réussi : les essais de `joursPris` abandonnés à la première passe n'y figurent pas (manque 13) |
| Bon de livraison | rangs 0 à 5 réussis (632 contrôles dérivés). « Conforme avec réserves » : les mêmes trois réserves que tout projet appuyé sur le catalogue et la cible `reference` |

## Ce qui a été produit

- **Domaine** : `DemandeConge` (type, dates, motif, `joursOuvres` à implémenter, statut, motif du refus), `SoldeConge` (agent, année, droits, `joursPris` à implémenter, `solde` calculé par expression) et `JourFerie`. Énumérations `TypeConge` et `StatutDemande`.
- **Workflow** (`business-lifecycle`) :
  - soumission, puis validation par le chef de service (`rh-socle:managerOf`) et par la DRH au-delà de 10 jours ouvrés ;
  - refus avec motif obligatoire ;
  - annulation par l'agent avant le début du congé.
- **Rôles** : `demandeur`, `responsable` (filtre `rh-socle:sameStructureAs`) et `drh`, repris par les rôles applicatifs `agent`, `chef-service` et `drh`.
- **Écrans** : 10, dont le tableau de bord des absences du mois.
- **Jeu d'essai** : les agents et structures de `rh-socle`, soit deux services (études et logistique) et la direction générale.
- **Parties à implémenter** et scénarios qui les couvrent (tenus à l'écart en italique) :

| Partie | Scénarios |
|---|---|
| `entities.DemandeConge.attributes.joursOuvres` | demande-nominale, jours-ouvres-et-feries, au-dela-de-dix-jours, *jours-ouvres-cas-limites* |
| `rules.soldeSuffisant` (validation) | solde-insuffisant, *solde-cas-limites* |
| `entities.SoldeConge.attributes.joursPris` | demandes-a-valider, *solde-cas-limites* |
| `rules.absencesDuMois` (filtre) | absences-du-mois, *absences-limites-du-mois* |

## Hypothèses prises par l'IA (à confirmer par l'analyste)

- **Personas** : la DRH est Mariama Ba (A005, service logistique). Ibrahima Sow (directeur général) est le chef des chefs de service. Les données de `rh-socle` ne comptent aucun agent de DRH, et un module local ne peut pas ajouter d'agents au jeu d'essai du catalogue.
- **Rôles** : le chef de service et la DRH posent aussi leurs propres congés. La DRH lit le fichier des agents.
- **Circuit** :
  - la DRH intervient au-delà de 10 jours ouvrés (strictement), quel que soit le type de congé ;
  - elle peut refuser à toute étape ;
  - une étape sans valideur est passée (directeur général sans supérieur, DRH qui ne valide pas sa propre demande) ;
  - un refus est définitif ;
  - seul le brouillon est modifiable ;
  - l'annulation est possible jusqu'à la veille du premier jour.
- **Solde** :
  - un solde par agent et par année civile, en jours ouvrés entiers ;
  - le contrôle compte aussi les demandes soumises ;
  - une demande compte sur l'année de sa date de début ;
  - maladie et congé exceptionnel ne sont pas décomptés ;
  - un agent sans solde pour l'année n'a aucun droit.
- **Jours fériés** : une liste tenue par la DRH. L'IA les a ajoutés au besoin, qui n'en parlait pas, pour calculer les jours ouvrés ; c'est signalé comme hypothèse.
- **Tableau de bord** : seules les demandes validées comptent. Le chef de service voit son service, la DRH voit tout. Le graphique par service est un emplacement réservé.

L'IA a aussi rendu neuf questions pour l'analyste : brouillons visibles du chef, refus par la DRH à toute étape, notification d'annulation, demande longue de la DRH elle-même, circuit des congés maladie et exceptionnels, demi-journées et report, chevauchement de deux demandes, fêtes à date variable, graphique du tableau de bord.

## Manques de l'outillage

Corrigés pendant l'essai :

1. Pas de création depuis rien : opérations ajoutées (voir « Préparation »).
2. Pas d'accès au métamodèle, aux schémas, aux exemples ni au catalogue : outils `reference_lire`, `catalogue_resume` et `catalogue_lire`.
3. Pas de refus d'une proposition remplacée : outil `refuser`.
4. Réponse de `proposer` trop longue : elle répétait toutes les opérations (68 Ko pour p11), et le client n'y voyait plus `valide` ni les anomalies. Elle ne rend plus que le nom de l'opération de chaque ligne.
5. `trial.json` était toujours « hors périmètre » : il est maintenant couvert par `{ application: true }`.

Restent ouverts :

6. **Pas d'opérations typées** pour les écrans, workflows, règles, scénarios, notifications, données et le jeu d'essai : 34 des 56 opérations acceptées sont des `ajouter` d'un fichier entier, avec des résumés pauvres (« Ajout de l'écran X »). Il manque aussi :
   - une opération pour modifier les droits d'un rôle existant (`ajouterRole` ne sert qu'à la création) ;
   - une opération pour le menu et l'authentification de `app.json` ;
   - une opération pour les entrées de menu d'une fonctionnalité.
7. **Résumés** :
   - `ajouterModule` crée `domain.json` et `roles.json` vides, résumés en « modification de forme » ;
   - des données d'essai (`kind: sample`) sont résumées en « données de référence » ;
   - un droit en écriture apparaît comme « modification », sans création ni suppression ;
   - deux écrans de même titre sont indiscernables.
8. **Messages** :
   - « doit être égal à une des valeurs prédéfinies » sur `/template` ne cite pas les valeurs admises ;
   - le refus d'une clé métier de type date ne dit pas comment faire autrement.
9. **Métamodèle** : une date ne peut pas être clé métier, et une entité sans clé ne peut pas avoir de données de référence. Une liste de jours fériés livrée avec l'application demande donc un code artificiel. Elle est livrée ici en données d'essai. Point à trancher dans [`schemas.md`](schemas.md).
10. **Construction bloc par bloc** : l'avertissement « règle jamais appliquée » se déclenche à tort tant que les écrans et le workflow qui utiliseront la règle ne sont pas encore proposés.
11. **Pas d'outil pour jouer les scénarios** (ou résoudre le modèle) depuis le serveur MCP : l'IA a écrit 17 scénarios sans pouvoir les exécuter. Ils ont tous passé du premier coup après l'implémentation des quatre parties, mais rien ne le garantissait. Un outil `scenarios_jouer` (moteur de référence, parties à implémenter absentes signalées) est la suite la plus utile.
12. **Jeu d'essai du catalogue figé** : un projet ne peut pas ajouter de personas sans enregistrement dans `rh-socle` (ici, pas d'agent de DRH).
13. **Ordre de l'atelier** : `joursPris` (qui somme des `joursOuvres`) a été abandonné à la première passe parce que `joursOuvres` n'existait pas encore. `soldeSuffisant` est passé « à revoir » pour la même raison : son scénario tenu à l'écart lit `joursPris`. Une seconde passe sur `joursPris` a suffi, et tous les scénarios passent. **Corrigé ensuite** (voir « Fabrication complète ») : une partie abandonnée est reprise après le tour, tant qu'une autre partie y a été écrite.

## Interventions hors des outils typés

Liste exhaustive :

1. Les ajouts à l'outillage décrits plus haut (code et tests de la plateforme, pas du projet).
2. Le lancement du client MCP, de l'atelier (`npm run implementer`, deux passes), de `npm run scenarios` et de `npm run fabriquer`, qui sont des commandes de la chaîne.
3. Le refus de p2, p7, p9 et p11, envoyé à la main en JSON-RPC au serveur MCP (outil `refuser`, ajouté après l'essai).
4. Une tentative de l'IA d'utiliser `Bash` pour lire une réponse trop longue. Elle a été refusée par les permissions, et rien n'a tourné.

Aucun fichier de `examples/conges` n'a été écrit à la main. Les métadonnées viennent toutes des propositions acceptées, et le code des parties à implémenter vient de l'atelier.


## Fabrication complète : de l'aperçu à la cible `spring-react`

Seconde séance, le même soir (5 décembre 2026, 23:24 → 23:41 UTC, ≈ 17 min). Elle part du projet laissé par le cadrage, sans y retoucher une seule métadonnée.

### Déroulé

| Étape | Début (UTC) | Fin (UTC) | Durée | Résultat |
|---|---|---|---|---|
| Scénarios sur le moteur de référence (`npm run scenarios`) | 23:24:44 | 23:24:44 | < 1 s | 17 réussis sur 17 ; aucun scénario ni le moteur à corriger |
| Bon, cible `reference` (`npm run fabriquer`) | 23:25:02 | 23:25:03 | 1 s | **conforme avec réserves** : rangs 0 à 5 réussis, 632 contrôles dérivés, 3 réserves (catalogue `rh-socle`, catalogue `business-lifecycle`, cible d'aperçu) |
| Maquettes wf (`npm run maquettes -- … --wf ../wf`) | 23:26:18 | 23:26:18 | < 1 s | 83 pages pour 5 personas, 1 processus, aucun avertissement |
| Captures du client web générique et des maquettes | 23:26:43 | 23:27:33 | 1 min | 9 captures dans [`captures/pilote-conges/`](captures/pilote-conges/) |
| Atelier `spring-react`, premier essai | 23:25:19 | 23:28:53 | 3,5 min | arrêté : fichier `entities.SoldeConge.attributes.joursPris.java` imposé à l'agent, impossible en Java (défaut 1 ci-dessous) |
| Corrections de l'outillage (défauts 1 et 2), tests | 23:28:53 | 23:30:04 | 1 min | — |
| Atelier `spring-react`, second essai | 23:30:04 | 23:38:11 | 8 min | 4 parties écrites (1 essai chacune), provenance consignée ; `joursPris` reprise au second tour |
| Bon, cible `spring-react` | 23:39:01 | 23:39:14 | 13 s | **non conforme** : 5 écarts de comparaison avec la référence (défaut 4) |
| Correction du moteur de référence, test | 23:39:14 | 23:39:48 | < 1 min | — |
| Bon, cible `spring-react` | 23:39:48 | 23:40:03 | 15 s | **conforme avec réserves** (détail ci-dessous) |
| Application d'essai `cibles/spring-react/applications/conges` + `npm run scenarios -- --url` | 23:40:05 | 23:40:23 | 20 s | 17 réussis sur 17 sur PostgreSQL |

### Verdicts

| Cible | Verdict | Rangs | Contrôles dérivés | Réserves |
|---|---|---|---|---|
| `reference` | conforme avec réserves | 0 à 5 réussis | 632 sur 632 | 3 : les deux modules du catalogue se vérifient à leur publication ; la cible n'est qu'un aperçu |
| `spring-react` | conforme avec réserves | 0 à 5 réussis ; construction et démarrage 9,2 s, scénarios par HTTP 3 s | 673 sur 673, dont 41 de comparaison avec la référence | 2 : les deux modules du catalogue |

Sur les deux cibles, les quatre parties à implémenter sont « vérifiées » : scénarios visibles et tenus à l'écart réussis. `business-lifecycle:rules.awaitingDecision` est « fournie par la plateforme », `rh-socle:managerOf` et `sameStructureAs` restent « sans scénario » dans ce projet (réserve du catalogue).

### Parties à implémenter en Java

L'atelier (`npm run implementer -- examples/conges --catalogue examples/catalogue --cible spring-react --agent "claude -p --permission-mode acceptEdits --allowedTools 'Read,Write,Edit,Glob,Grep,Bash(node:*),Bash(javac:*)' --output-format json"`) a écrit `JoursOuvres.java`, `SoldeSuffisant.java`, `AbsencesDuMois.java` et `JoursPris.java` (284 lignes en tout) dans `modules/conges/implementations/spring-react/`, avec leur `provenance.json`. Chaque essai est jugé sur l'application assemblée, construite et démarrée sur PostgreSQL.

| Atelier | Partie | Essais | Coût | Tours | Durée de l'agent | Issue |
|---|---|---|---|---|---|---|
| 1 | `joursPris` | 2 | 0,80 USD | 29 | 92 s | abandonnée : `joursOuvres` n'existe pas encore en Java |
| 2 | `joursOuvres` | 1 | 0,45 USD | 17 | 55 s | écrite ; tenu à l'écart 1/1 |
| 3 | `soldeSuffisant` | 1 | 0,47 USD | 17 | 64 s | « à revoir » sur le moment (son scénario tenu à l'écart lit `joursPris`, encore absent) ; vérifiée par le bon |
| 4 | `absencesDuMois` | 1 | 0,28 USD | 8 | 29 s | écrite ; tenu à l'écart 1/1 |
| 5 | `awaitingDecision` (catalogue) | 1 | 0,65 USD | 20 | 71 s | n'aurait pas dû être demandée (défaut 2) ; fichier supprimé |
| 6 | `joursPris`, second tour | 1 | 0,29 USD | 6 | 28 s | écrite ; tenu à l'écart 1/1 |

Coût de l'atelier `spring-react` : **2,94 USD** (7 appels de l'agent, 97 tours, 4,0 millions de jetons lus en cache, 30 000 jetons écrits), dont 1,44 USD perdus sur `joursPris` au premier tour et sur `awaitingDecision`. Le premier essai, arrêté, avait coûté 0,75 USD de plus (deux appels sur `joursPris`) et un appel interrompu. Les montants viennent de la sortie `--output-format json` de Claude Code, que l'atelier garde dans ses coulisses (`agent-essai-<n>.txt`).

### Défauts trouvés et corrigés pendant la fabrication

1. **Nom du fichier d'un îlot Java** : la cible `spring-react` ne déclarait pas `fichierIlot`, et l'atelier imposait `entities.SoldeConge.attributes.joursPris.java`. Une classe publique Java doit porter le nom de son fichier : l'agent ne pouvait pas réussir. Les îlots Java des deux autres exemples avaient été écrits à la main. Correction : `fichierIlot` et `classeDeLIlot` dans `cibles/spring-react/cible.js` (`JoursPris.java`) ; test `tests/cible-spring-react.test.js`.
2. **Parties fournies par le socle Java** : `business-lifecycle:rules.awaitingDecision` n'était tenue pour « fournie par la plateforme » que sur la cible `reference`. Sur `spring-react`, l'atelier l'a fait écrire, dans le dossier du **catalogue**. L'agent l'a d'ailleurs relevé dans sa classe, qui rendait `false`. Correction : une cible déclare `ilotsIntegres` (`spring-react` : `awaitingDecision`, que `MoteurDeProcessus` traite lui-même), lu par `fichiersDeLIlot` pour l'atelier et pour le bon ; fichier supprimé ; test ; contrat dans [`fabrication.md`](fabrication.md).
3. **Ordre de l'atelier** (manque 13) : une partie abandonnée est reprise après le tour, tant qu'une autre partie y a été écrite (`src/fabrication/implementer.js`). Test sur une copie de `conges` : `joursPris` abandonnée, `joursOuvres` écrite, puis `joursPris` écrite (`tests/fabrication.test.js`).
4. **Écart entre le moteur de référence et le socle Java** : sans `designSystem` dans `app.json` (premier exemple dans ce cas), la référence servait `"designSystem": {}` dans `/api/meta/app` et `/api/meta/public`, alors que le socle l'omet. Le client le tient pour facultatif. Le moteur de référence l'omet maintenant aussi (`src/execution/meta.js`), et [`contrat-api.md`](contrat-api.md) le dit. Test dans `tests/execution-conges.test.js`.

Aucun scénario ni aucune métadonnée du projet n'était faux. Aucun fichier de `examples/conges` n'a été écrit à la main : seul l'atelier a ajouté les îlots Java et leur provenance.

### Mis en place autour de l'application

- **Application d'essai** `cibles/spring-react/applications/conges`, comme les deux autres (module du pom parent, modèle résolu par `outils/modeles-de-test.sh`), et `outils/essai-conges.sh` (port 18203, base `defar_conges`).
- **CI** (`.github/workflows/ci.yml`) : `conges` est fabriqué sur les cibles `reference` (job `fabrique`) et `spring-react` (job `spring-react`, dont le `mvn install` construit aussi l'application d'essai).
- **Tests** : `tests/execution-conges.test.js` (validité sans avertissement, 17 scénarios, couverture de chaque partie par un scénario ordinaire et un scénario tenu à l'écart, absence de chaque partie détectée par ses scénarios, maquettes sans avertissement, `designSystem` absent) ; `tests/cible-spring-react.test.js` ; un test de reprise dans `tests/fabrication.test.js`. `npm test` : 1441 tests, 0 échec.
- **Captures** ([`captures/pilote-conges/`](captures/pilote-conges/)), prises sur le moteur de référence (`npm run essayer`) avec le client web générique, Playwright, `deviceScaleFactor` 2 : choix du persona, demandes et fiche d'une demande (agent), tâches et demandes du service (chef de service), tableau de bord des absences du mois et soldes (DRH), puis la maquette wf du tableau de bord et celle du workflow. La console du navigateur n'a relevé aucune erreur.

![Tableau de bord des absences du mois, vu par la DRH](captures/pilote-conges/06-drh-tableau-de-bord.png)

Constats visibles sur les captures, à verser aux questions de l'analyste :

- la fiche d'une demande refusée montre l'étape « Validée » sans signaler le refus dans la barre d'étapes ;
- les demandes du jeu d'essai sont « Créé par Système » ;
- le graphique du tableau de bord reste un emplacement réservé, comme l'IA l'avait signalé.

### Interventions humaines de cette séance

1. Le lancement des commandes de la chaîne : `scenarios`, `fabriquer` (×3), `maquettes`, `implementer` (×2), l'application d'essai, la base PostgreSQL locale.
2. Les quatre corrections de l'outillage ci-dessus, avec leurs tests. Aucune ne touche au projet.
3. L'arrêt du premier atelier, voué à l'échec, et la suppression de `AwaitingDecision.java` écrit dans le catalogue.
4. Le script de captures (Playwright), hors du dépôt.

### Ce qui reste ouvert

- La consigne de l'atelier donne aux agents une commande de scénarios qui joue le **moteur de référence**, même pour une autre cible : deux agents l'ont relevé, sans moyen de compiler ni de rejouer leur Java avant le jugement de l'atelier. Il faudrait leur donner la commande qui construit l'application et joue les scénarios dessus.
- L'ordre de l'atelier se corrige par reprise, ce qui coûte encore un tour perdu (0,80 USD ici). Un ordre tiré des dépendances (un calcul qui lit un autre attribut calculé) l'éviterait.
- `soldeSuffisant` est passé « à revoir » pour une raison étrangère à son code : l'atelier juge les scénarios tenus à l'écart sur le moment, et ne les rejoue pas en fin de tour.

## Relecture critique du modèle

Relecture faite après les deux séances, le 5 décembre 2026. On a confronté le modèle au besoin phrase par phrase, sondé le moteur de référence avec des scénarios jetables, puis recompté les chiffres du journal dans le registre des propositions, la trace `stream-json` du cadrage et les sorties de l'atelier.

### Le besoin, point par point

| Exigence du besoin | Dans le modèle | Verdict |
|---|---|---|
| Types congé annuel, maladie, exceptionnel ; dates de début et de fin ; motif facultatif | `TypeConge`, `dateDebut` et `dateFin` obligatoires, `motif` facultatif ; contrainte « fin ≥ début » | couvert |
| Nombre de jours ouvrés calculé | `joursOuvres` à implémenter (lundi à vendredi, hors `JourFerie`) | couvert ; la liste des jours fériés est un ajout de l'IA, signalé comme hypothèse |
| Le solde de congé annuel ne peut pas devenir négatif | règle `soldeSuffisant`, refaite à chaque enregistrement et à chaque transition | **incomplet** : rien n'empêchait la DRH de ramener les droits d'un agent sous ses jours déjà pris (sonde : droits 3 pour 5 jours pris, solde −2 accepté). **Corrigé** : contrainte « solde ≥ 0 » sur `SoldeConge` |
| Le chef de service valide ou refuse, motif obligatoire en cas de refus | étape `rh-socle:managerOf`, `refuser` avec `requires: motifRefus` et contrainte `requiredIf` | couvert. Le chef d'un chef est son supérieur (directeur général), et celui-ci n'a pas de valideur : sa demande est validée dès sa soumission |
| Au-delà de 10 jours, la DRH valide aussi | seconde étape si `joursOuvres > 10` | couvert (jours **ouvrés**, au-delà strict : hypothèses signalées). Quand la DRH demande elle-même, l'étape DRH est **passée** : une seule personne a le rôle, et `onNoApprover: skip`. C'est signalé dans les hypothèses, et désormais tenu par un scénario |
| Une demande validée peut être annulée par l'agent avant son début | `annuler` depuis `VALIDEE`, rôle `demandeur`, condition `dateDebut > aujourd'hui` | couvert. Une demande seulement soumise ne peut pas être retirée par l'agent : le besoin ne le demande pas, mais c'est une question à poser |
| Les agents voient leurs demandes | filtre `mesDemandes` | couvert |
| Le chef de service voit celles de son service | filtre `rh-socle:sameStructureAs` | couvert pour un service. Le directeur général ne voit que la direction générale, pas les services qu'il chapeaute, mais il lit les demandes qu'il doit valider |
| La DRH voit tout et tient les soldes | `drh` : lecture de toutes les demandes, écriture des soldes et des jours fériés | couvert. **Ajout non demandé** : la DRH peut refuser une demande à toute étape, même une demande courte qui attend le chef (hypothèse « elle peut refuser à toute étape », non reprise dans le premier compte rendu) |
| Tableau de bord des absences du mois par service | filtre `absencesDuMois` ; tableau avec une colonne « service », trois indicateurs globaux, graphique en emplacement réservé | **partiel** : le tableau était trié par date, si bien que les services se mélangeaient, et aucun chiffre n'était donné par service. **Corrigé en partie** : tri par service puis par date. Le métamodèle n'a ni regroupement ni agrégat (un compte par service, un graphique) : c'est un manque de la fabrique, pas du cadrage |

Autres constats, hors besoin :

- **Texte d'affichage** : `DemandeConge` et `SoldeConge` prennent pour `display` un attribut **calculé** (`intitule`). Les deux cibles ne l'utilisent pas : le moteur de référence (`affichage`) comme le socle Java (`affichageSql`) n'affichent qu'un attribut enregistré. Partout où une demande ou un solde est désigné (titres, listes de choix, `_display`), on lit donc « Demande de congé 31b33a ». Le validateur ne dit rien. C'est un défaut de la fabrique : la règle n'est écrite nulle part, aucun avertissement ne la signale, et le cas est fréquent.
- **Pas de contrôle de chevauchement** entre deux demandes du même agent. Le besoin ne le demande pas ; l'IA l'a mis parmi ses questions.
- La barre d'étapes de la fiche est statique (`current: 1`) : une demande refusée y apparaît en route vers « Validée » (constat déjà fait sur les captures).

### Les scénarios testent-ils les règles ?

| Règle | Avant la relecture | Ajouté |
|---|---|---|
| Solde négatif | oui : solde exactement à zéro accepté, un jour de plus refusé ; demandes soumises comptées ; brouillons, refus, annulations, maladie et année sans solde (`solde-insuffisant`, `solde-cas-limites`) | droits de la DRH sous les jours pris refusés, solde ramené pile à zéro accepté (`tenir-les-soldes`) ; solde contrôlé de nouveau quand le chef valide (`solde-revu-a-la-validation`) |
| Refus sans motif | oui, au chef de service (`refus-motive`) | à la DRH, à son étape (`solde-revu-a-la-validation`) |
| Seuil de 10 jours | oui : 10 jours ouvrés (12 jours de calendrier), le chef suffit ; 11, la DRH suit ; la DRH ne passe pas avant le chef (`au-dela-de-dix-jours`) | demande longue de la DRH elle-même (`drh-propre-demande`) |
| Annulation avant début | oui : la veille, le jour même (arrêt maladie commencé), après attente de 21 jours, refus pour le chef (`annulation-avant-debut`) | une demande seulement soumise ne s'annule pas |
| Cloisonnement par service | **en lecture seulement** (`perimetres`) | en décision : la cheffe d'un autre service ne lit, ne valide ni ne refuse une demande des études ; le directeur général ne valide pas à la place du chef (`cloisonnement-des-decisions`) |

Bilan : 20 scénarios (3 tenus à l'écart), 20 réussis sur le moteur de référence ; `npm run valider` sans erreur ni avertissement. Bons refaits sur les deux cibles, tous deux « conforme avec réserves » : `reference` avec 632 contrôles et 3 réserves, `spring-react` avec 673 contrôles et 2 réserves, 20 scénarios rejoués sur PostgreSQL. `npm test` : 1444 tests réussis. Les quatre corrections (une contrainte, un tri, trois scénarios ajoutés, des étapes ajoutées à deux scénarios existants) ont été faites **à la main**, hors des outils de l'assistant.

### Honnêteté du journal

Chiffres recomptés :

- **Confirmés** dans le registre `examples/conges/.defar/propositions/` et dans la trace du cadrage :
  - 14 propositions, dont 10 acceptées ; 88 opérations proposées, dont 56 acceptées (22 typées, 34 `ajouter`) ; 2 lignes hors périmètre ;
  - 70 appels d'outils MCP, 0 erreur d'outil MCP (la seule erreur de la trace est le `Bash` refusé) ;
  - 73 tours, 6,22 USD, de 23:03:23 à 23:17:30.
- **Confirmés** dans les sorties de l'atelier `spring-react` : 2,94 USD pour 7 appels, dont 1,44 USD perdus.
- **Corrigé** : 22 lignes marquées hypothèse, et non 23.
- **Nuancé** : « 1 essai chacune » pour les parties de la cible `reference`. La provenance ne garde que la passe qui a réussi.
- **Compte rendu incomplet** : le compte rendu de la séance de cadrage ne listait que quatre hypothèses. Le journal en donne plus, dont deux qui changent le comportement : la DRH refuse à toute étape, et une étape sans valideur est passée. Le journal, lui, les donnait bien.
- **Phrase trop forte** : « Aucun scénario ni aucune métadonnée du projet n'était faux. » C'est vrai des scénarios, qui passaient tous. Mais le modèle ne couvrait pas tout le besoin : solde rendu négatif par la DRH, tableau qui ne range pas par service. Des scénarios qui passent prouvent que le modèle tient ce qu'il dit, pas qu'il dit tout ce que le besoin demande.

## Ce que l'essai enseigne

Priorités pour la fabrique, de la plus utile à la moins utile :

1. **Vérifier le besoin, pas seulement le modèle.** Les trois écarts relevés à la relecture (solde rendu négatif par une modification des droits, tableau qui ne range pas par service, décisions hors service non testées) ont traversé 17 scénarios verts et deux bons « conformes ». Il faut une **matrice de traçabilité** : chaque phrase du besoin reliée aux éléments et aux scénarios qui la couvrent. Le studio l'afficherait. Pour un invariant (« ne peut pas devenir négatif »), il faut aussi une question systématique : quelles opérations peuvent le casser ? Ici, la création d'une demande, mais aussi la modification d'un solde. L'assistant peut produire cette matrice ; une relecture critique par un second agent l'a fait à peu de frais.
2. **Faire jouer les scénarios à l'assistant** (`scenarios_jouer` par MCP). Il a écrit 17 scénarios à l'aveugle. Avec cet outil, il aurait aussi pu sonder le modèle, comme on l'a fait à la relecture.
3. **Combler les trous silencieux du métamodèle** :
   - un `display` calculé ignoré sans avertissement par les deux cibles : il faut le prendre en charge, ou au moins un avertissement du validateur ;
   - pas de regroupement ni d'agrégat dans les écrans, alors que « par service » ou « par mois » reviendra dans toute application de gestion ;
   - une date qui ne peut pas être clé métier (les jours fériés).
4. **Typer les opérations restantes** de l'assistant (écrans, workflow, règles, scénarios, données, droits d'un rôle existant). Aujourd'hui, 34 des 56 opérations acceptées remplacent un fichier entier : l'analyste relit alors un bloc, pas un changement.
5. **Rendre les hypothèses lisibles d'un coup d'œil.** Les 22 lignes marquées hypothèse et les neuf questions sont dans le registre. Les deux hypothèses qui changent le comportement (la DRH refuse à toute étape, une étape sans valideur est passée) ne figuraient pas dans le premier compte rendu. Le bon de livraison devrait en reprendre la liste et dire, pour chacune, quel scénario la tient.
6. **Atelier** :
   - ordonner les parties selon leurs dépendances ;
   - donner à l'agent la commande qui construit et joue la cible visée ;
   - rejouer les scénarios tenus à l'écart en fin de tour ;
   - compter dans la provenance tous les essais, passes abandonnées comprises.
7. **Jeu d'essai du catalogue** : permettre d'ajouter des personas ou des agents propres au projet. Il aurait fallu une vraie DRH, distincte d'un agent du service logistique : c'est ce manque qui rend douteux le cas « demande longue de la DRH ».

### Suites données (6 décembre 2026)

- **Texte d'affichage calculé** : les deux cibles servent désormais un `display` qui désigne un attribut calculé (`affichage` du moteur de référence, `Moteur.affichage` du socle Java, tri sur une relation fait en mémoire). Une demande se lit « Awa Diop du 2027-02-08 au 2027-02-12 », un solde « Awa Diop — 2027 ». Le validateur avertit (`affichage-non-servi`) quand le `display` est une relation ou un fichier, que rien ne sait afficher.
- **`scenarios_jouer`** : l'assistant joue les scénarios ordinaires sur le moteur de référence, y compris sur l'état qu'une proposition en attente laisserait. Les scénarios tenus à l'écart ne lui sont ni joués ni montrés (`projet_lire` les masque).
- **Opérations typées** pour les écrans, le workflow, les règles, les scénarios, les données, les personas, les droits d'un rôle existant, les notifications, les menus et l'authentification : chacun des 34 `ajouter` génériques acceptés pendant le pilote a désormais son équivalent typé ([`edition.md`](edition.md)). Les résumés distinguent données d'essai et de référence, détaillent un droit en écriture, nomment l'identifiant de deux écrans de même titre, et disent « fichier créé, encore vide » pour le domaine et les rôles d'un nouveau module.
- **Personas propres au projet** : `trial.json` déclare des données propres (`data`), pour toute entité, catalogue compris. `examples/conges` a maintenant une vraie DRH, Khady Sarr (A010), cheffe d'un service des ressources humaines rattaché à la direction générale ; Mariama Ba redevient un agent du service logistique. **Comportement changé** dans `drh-propre-demande` : cheffe de service, la DRH relève du directeur général, si bien que sa demande longue va à Ibrahima Sow (et non plus à Fatou Ndiaye), puis l'étape DRH est passée. Les dénombrements de soldes de `perimetres` et `tenir-les-soldes` comptent son solde (6 et 7). Les 20 scénarios passent sur les deux cibles.
- **Agrégats et graphique** (priorité 2 de la feuille de route, [`conception-agregats.md`](conception-agregats.md)) : un tableau, un indicateur ou un graphique (`wf-chart`, wf 0.9.0) regroupe et mesure les enregistrements (`group`, `measure`, `limit` ; `GET …/aggregate`). Le tableau de bord de `conges` montre maintenant les absences du mois **par service** : deux indicateurs calculés (agents absents, `countDistinct:agent` ; jours ouvrés, `sum:joursOuvres`), un tableau « Par service » (demandes, agents absents, jours ouvrés), un graphique des jours ouvrés par service, un graphique des demandes par état et un tableau des jours pris par type et par année. L'exigence E14 est réalisée par l'écran et vérifiée par trois scénarios de plus (`absences-par-service`, `demandes-par-etat`, `jours-par-type`) et un scénario tenu à l'écart (`agregats-limites` : demande à cheval sur deux mois, groupe vide, demande refusée exclue). Nouvelle hypothèse **H19**, à confirmer par l'analyste : une demande à cheval sur deux mois compte tous ses jours ouvrés dans chacun des deux mois, sans répartition (les jours « dans le mois » demanderaient un attribut calculé de plus). Le tableau du détail des absences reste, trié par service puis par date.
- **Date comme clé métier** (manques 8 et 9) : une clé métier peut être `text`, `integer` ou `date` ; le refus `cle-invalide` dit maintenant quoi faire (« donner à chacune un nom `_ref` »), et une date impossible (`2027-02-30`) est refusée dans les jeux de données. `JourFerie` a pour clé `date` et les jours fériés sont livrés en **données de référence** (`kind: "seed"`) ; le scénario `jours-feries` désigne un jour férié par sa date (`{ "entity": "JourFerie", "key": "2027-04-04" }`). Une même forme canonique des clés (`src/cles.js`, `moteur.Cles` en Java) sert partout où une clé est comparée, ce qui referme aussi un écart latent sur les clés entières écrites en chaîne.
- **Résultat** : 24 scénarios dans `conges` (dont 4 tenus à l'écart), verts sur la référence et sur `spring-react` ; bon de livraison rangs 0 à 5 verts, 877 contrôles dérivés dont 66 de la famille `agregats`.

### Traitement planifié et appel sortant (8 décembre 2026)

`conges` sert d'exemple aux primitives d'exécution ([`conception-primitives.md`](conception-primitives.md), sections 9 et 12, étape 7). Ces ajouts ne viennent pas du besoin du métier : ils démontrent deux notions que le modèle ne savait pas décrire. Le texte du besoin (`statement`) n'a donc pas changé ; les trois exigences nouvelles portent une note qui le dit.

- **Classement nocturne** (E16) : chaque nuit à 02:00, heure de Dakar, un brouillon dont la date de début est passée est classé sans suite. Pièces : le traitement planifié `saisir-demandes/classement.json` (type `job` du module du catalogue `planification`), la règle `brouillonsPerimes`, l'événement `DemandePerimee`, l'abonnement `classer-brouillon-perime` et la transition `classer` (`BROUILLON` → `ANNULEE`, `system: true` : personne ne la déclenche à la main). Pas d'état nouveau : un brouillon classé est `ANNULEE`, hors de tout calcul (hypothèse H20, décidée par Ismaël, section 18, point 11). L'heure du passage et la règle « une demande qui commence le jour même n'est pas encore périmée » sont l'hypothèse H21, à confirmer.
- **Déclaration au SIRH** (E17) : la transition `valider` émet `DemandeValidee` ; l'abonnement `declarer-absence-sirh` appelle l'opération `declarerAbsence` du service `valider-demandes/sirh.json` (type `service` du module du catalogue `integrations`, contrat réduit `contracts/sirh.openapi.json`, authentification OAuth 2 tirée du contrat) ; la réponse `201` émet `AbsenceDeclaree`, dont la référence est rangée sur la demande (`referenceSirh`, en lecture seule) par l'API `ranger-reference-sirh`. Le jeu d'essai simule le SIRH (`201`, `ABS-2027-0001`) ; aucune requête réelle ne part à l'essai.
- **Échec définitif** (E18) : un refus du SIRH, ou six tentatives en échec transitoire (SIRH indisponible ou délai dépassé, environ cinq heures), émet `DeclarationAbsenceEchouee`, qui prévient la DRH (notification `declaration-sirh-echouee`). La demande reste validée (hypothèse H22, à confirmer).
- **Scénarios** : sept de plus, `classement-brouillons-perimes`, `declaration-sirh`, `declaration-sirh-reprise`, `declaration-sirh-echec`, `declaration-sirh-refus`, `pas-de-declaration-sans-validation` et, tenu à l'écart, `primitives-limites` (brouillon qui commence le jour du passage, passage de minuit, échéance manquée dont le filtre est évalué à l'instant du passage, nuits fusionnées, demande validée le jour même de son début). Les 26 scénarios existants n'ont pas changé.
- **Résultat** : `conges` est résolu en `defar-modele/2` (capacités `services/1`, `systemTransitions/1`, `timers/1`) ; 33 scénarios (6 tenus à l'écart), verts sur la référence et sur `spring-react` ; bon « conforme avec réserves », avec sa section « Services et traitements planifiés ». `dotnet-react`, en pause, ne déclare pas ces capacités : il ne fabrique plus `conges` jusqu'à sa reprise.

### Seuil de la DRH réglable en service (8 décembre 2026)

`conges` sert de démonstrateur aux paramètres applicatifs ([`conception-parametres.md`](conception-parametres.md), section 13, étape 4). Comme pour les primitives, l'ajout ne vient pas du besoin du métier : le texte du besoin (`statement`) n'a pas changé, et l'exigence nouvelle porte une note qui le dit.

- **Paramètre** : `modules/conges/settings.json` déclare `seuilValidationDrh`, entier de 1 à 60 jours ouvrés, livré à 10. L'étape de la DRH du circuit de validation (`saisir-demandes/workflow.json`) l'appelle par `{ "rule": ["plusDeJoursQue", { "seuil": { "setting": "seuilValidationDrh" } }] }` au lieu du 10 écrit en dur. La valeur est lue quand le chef de service valide, à l'ouverture de l'étape de la DRH : une demande déjà soumise suit un changement, une demande déjà validée par le chef de service n'est pas reprise (hypothèse **H23**, à confirmer par l'analyste).
- **Droit** : seule la DRH le modifie (`roles.json`, rubrique `settings` du rôle `drh`) ; tout utilisateur connecté lit la valeur.
- **Exigence E19** : « La DRH change en service, sans nouvelle livraison, le seuil au-delà duquel elle valide ; personne d'autre ne le peut. » E8 cite aussi le paramètre et le premier scénario nouveau.
- **Scénarios** : deux de plus, dans `valider-demandes`. `seuil-abaisse-par-la-drh` : une demande de 9 jours ouvrés s'arrête au chef de service au seuil livré ; la DRH abaisse le seuil à 8 ; une demande de 9 jours soumise avant le changement passe alors par elle, et une demande de 8 jours, au seuil exactement, s'arrête au chef de service. `seuil-reserve-a-la-drh` : un agent puis un chef de service essaient de changer le seuil et reçoivent `forbidden` ; le seuil n'a pas changé. Les 33 scénarios existants n'ont pas changé.
- **Textes qui recopient le seuil** : la description du rôle DRH (`roles.json`), la description de l'application (`app.json`) et deux textes de l'écran de la demande (frise et aide) écrivent « 10 jours ouvrés » ; la description du rôle applicatif DRH (`app.json`) écrit « au-delà de 10 jours ». Ils ne suivent pas la valeur en service. Le bon de livraison relève en réserve les quatre premiers, qui écrivent la valeur suivie de l'unité du paramètre ; le dernier ne l'est pas (ligne « Hors du champ » sur les textes qui recopient une valeur). Comme la conception le prévoit, ils sont laissés tels quels.
- **Résultat** : `conges` est résolu en `defar-modele/2` avec une capacité de plus, `settings/1` ; 35 scénarios (6 tenus à l'écart), verts sur la référence et sur `spring-react` ; bon « conforme avec réserves », avec sa section « Paramètres applicatifs ». Une valeur changée par la DRH survit à une montée de version de l'application (`DemarrageApresMigrationTest`, cible `spring-react`).
