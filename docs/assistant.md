# Assistant de cadrage

L'assistant aide l'analyste à faire évoluer une application (parcours « Faire évoluer » de [`studio.md`](studio.md)). Il ne modifie jamais un fichier lui-même : il **propose** des opérations typées, la plateforme les applique sur une copie, valide, calcule un résumé par changement et signale ce qui mérite l'attention ; l'analyste accepte ou rejette chaque ligne.

Le modèle d'IA est remplaçable : il ne voit que des outils décrits par des schémas JSON, servis par un serveur [MCP](https://modelcontextprotocol.io) que n'importe quel client peut utiliser.

```
npm run assistant -- <projet> [--catalogue <dossier>] [--sans-decision] [--mode discuter|proposer] [--conversation c<n>]
```

lance le serveur sur l'entrée et la sortie standard. Pour un client comme Claude Code, la configuration ressemble à :

```json
{ "mcpServers": { "defar": { "command": "node", "args": ["bin/assistant-mcp.js", "examples/gestion-salles", "--catalogue", "examples/catalogue"] } } }
```

Chaque proposition est enregistrée dans `<projet>/.defar/propositions/<id>.json` : l'analyste la retrouve dans le **studio** (`npm run studio -- <projet>`, voir [`studio.md`](studio.md#ce-qui-est-fait)) et y décide ligne par ligne. Une proposition préparée sur un état du projet qui a changé depuis est périmée. Statuts : en attente, acceptée, refusée, périmée. Une demande de revue faite dans le studio (« Demander une revue ») n'est pas un statut : elle est notée dans l'attribut `revue` de la proposition (`{ demandes: [{ date, fichier }], retours: [{ date, auteur, texte }] }`, page de revue sous `<projet>/.defar/revues/`), et la proposition reste acceptable ou refusable, par l'analyste comme par `accepter` et `refuser`.

## Outils

| Outil | Rôle |
|---|---|
| `projet_resume` | Modules, entités (attributs, relations), énumérations, rôles et leurs fonctionnalités, fichiers des fonctionnalités |
| `projet_fichiers`, `projet_lire` | Liste et contenu des fichiers de métadonnées (sans les scénarios tenus à l'écart) |
| `catalogue_resume`, `catalogue_lire` | Modules du catalogue (version, exports, types d'éléments, opérations de leurs types `{ nom: libellé }`, points d'extension, fichiers) et contenu d'un de leurs fichiers |
| `reference_lire` | Documentation de la plateforme en lecture seule : spécification (`docs/`), schémas (`schemas/`), applications d'exemple (`gestion-salles`, `suivi-achats`, `epreuve-primitives`) |
| `projet_valider` | Anomalies du projet tel qu'il est |
| `scenarios_jouer` | `fonctionnalite`, `scenario` ou rien (tous), `proposition` (facultatif) → joue les scénarios ordinaires sur le moteur de référence, en mémoire : réussis, échecs avec l'étape et les écarts, parties à implémenter absentes (comportement par défaut du mode essai). Avec `proposition`, joue sur le projet tel que cette proposition en attente le laisserait, avant acceptation. Les scénarios tenus à l'écart (`holdout`) ne sont ni joués, ni montrés, ni nommés, ni comptés : `projet_lire` et `reference_lire` les retirent des fichiers de scénarios ; les anomalies qui les concernent (`projet_valider`, `proposer`, `accepter`, `scenarios_jouer` sur un projet invalide) sont remplacées par une seule mention générique (`scenario-tenu-a-ecart`), y compris une anomalie d'un autre fichier qui cite un scénario tenu à l'écart par son identifiant ou son libellé (par exemple une exigence de `requirements.json` qui vise un tel scénario supprimé par la proposition : les identifiants de l'avant et de l'après sont pris ensemble) ; les changements et détails d'un renommage qui les met à jour sont masqués. L'assistant ne peut pas écrire un fichier de scénarios par une opération générique (il en écraserait sans le savoir) : il passe par `ajouterScenario` et `ajouterEtape` ; une étape ajoutée à un scénario tenu à l'écart est refusée comme pour un scénario inconnu, et il n'écrit pas lui-même de scénario tenu à l'écart (`src/assistant/scenarios.js`) Dans `requirements.json`, `projet_lire` retire aussi des `verifiedBy` les références aux scénarios tenus à l'écart (leur nom est caché) ; une écriture générique de ce fichier qui confirmerait ou rejetterait une hypothèse, reviendrait sur une décision de l'analyste (statut ou motif d'une hypothèse confirmée ou rejetée), retirerait une hypothèse décidée ou effacerait une de ces références masquées est refusée (confirmer ou rejeter est une décision de l'analyste, page « Besoin » du studio). Fuites possibles : `ajouterScenario` refuse un identifiant déjà pris, y compris par un scénario tenu à l'écart ; une fois la suppression d'un scénario tenu à l'écart acceptée, il n'existe plus dans le projet, et l'anomalie de `requirements.json` qui le cite encore n'est plus reconnue comme le concernant (`projet_valider`), pas plus que sa référence restée dans `verifiedBy` (`projet_lire`) |
| `proposer` | `demande` (les mots de l'analyste), `perimetre`, `operations` → proposition (rien n'est écrit) |
| `accepter` | `id` d'une proposition, `indices` des lignes acceptées → écrit seulement celles-là |
| `refuser` | `id` d'une proposition en attente (remplacée par une autre, par exemple) → rien n'est écrit, elle reste visible, refusée, dans le studio |
| `questions_poser` | `questions` : `[{ question, exemple }]` → les questions de l'IA à l'analyste, montrées par le studio dans la conversation (l'outil ne fait qu'en prendre acte) |

Avec `--sans-decision`, le serveur ne propose pas `accepter` : c'est ainsi que le studio le lance pour ses moteurs, la décision restant à l'analyste. Avec `--mode discuter`, il ne sert aucun outil qui écrit (voir « Modes Discuter et Proposer »). Avec `--conversation c3`, chaque proposition enregistrée note la conversation du studio qui l'a faite (`conversation` dans la proposition et dans la liste) : le studio n'attribue à une conversation que les propositions qui portent son identifiant, jamais celles qu'un autre processus (serveur MCP lancé à part, plugin) enregistre au même moment avec la même source ; une conversation en mode Discuter n'en a aucune. Les opérations `confirmerHypothese` et `rejeterHypothese` sont refusées à l'assistant (seul l'analyste décide d'une hypothèse, page « Besoin » du studio). Quand un **brouillon** est ouvert (voir [`studio.md`](studio.md#ce-qui-est-fait)), tous les outils lisent et proposent sur le brouillon, et `accepter` y écrit ; `accepter` peut aussi en ouvrir un (`brouillon: true` dans la session). Chaque acceptation dans un brouillon en est une étape ; l'analyste peut revenir à une étape antérieure depuis le studio (jamais l'assistant), les propositions annulées repassant en attente ou périmées.

La réponse de `proposer` ne répète pas les opérations (seulement leur nom `op` par ligne) : une grosse proposition restait sinon illisible pour le client.

Les opérations sont celles de [`edition.md`](edition.md), chacune avec son schéma (`SCHEMA_OPERATION` dans `src/assistant/outils.js` pour celles du noyau), plus deux champs : `pourquoi` (obligatoire : ce qui, dans la demande, justifie l'opération) et `hypothese` (vrai quand la demande ne le dit pas).

**Opérations des types.** S'y ajoutent les opérations apportées par les types d'éléments du catalogue ([`types-elements.md`](types-elements.md), « Opérations et migrations ») : `job.planifier`, `job.modifierPlanification`, `service.declarerService`, `service.importerContrat`, `service.choisirOperations`. La session charge leur table à l'ouverture (`chargerTableDesTypes` ; `session.types()` l'attend) et la fait relire avant chaque proposition, acceptation ou jeu de scénarios (rechargée si le catalogue a changé), et le schéma de `proposer` servi par le serveur MCP les contient (`schemaOperations(table)` : le `oneOf` du noyau plus un schéma par opération de type, paramètres communs `module`, `element`, `fonctionnalite` compris). `verifierEntree(entree, table)` contrôle chaque opération contre ce schéma (`operation-inconnue` pour un nom ni du noyau ni d'un type). Les noms sont stables (`type.operation`, résolu par la dépendance déclarée du module visé) ; quand deux modules du catalogue fournissent un type homonyme, le schéma offre en plus leurs noms qualifiés (`planification:job.planifier`). Une opération de type dont les paramètres ne sont pas du JSON Schema est écartée de la table au chargement (anomalie de la table), pour que le schéma de `proposer` reste compilable. Une proposition dont l'application ligne à ligne et d'un coup ne donnent pas le même état, ou dont l'état réappliqué à l'acceptation diffère de celui qui a été relu, est refusée (`operation-non-deterministe`) : ce qui est écrit est ce qui a été relu. Les phrases d'une ligne (abonnements, éléments typés) sont dites sur l'état final de la proposition. La table est celle de **tous les modules disponibles** dans le catalogue, déclarés ou non par le projet : l'IA voit toutes les opérations, et une opération dont le module n'est pas déclaré échoue à l'application (`module-du-type-non-declare`, en nommant `ajouterDependance`). Une même proposition peut déclarer la dépendance puis s'en servir ; le chantier des capacités ([`conception-capacites.md`](conception-capacites.md), décision 6) changera seulement l'opération nommée. Une proposition refusée par une opération garde son `code` (ErreurEdition).

Pour cadrer un traitement planifié ou un appel sortant sans opération générique (`docs/conception-primitives.md`, 9.1 et 9.2) : `ajouterDependance` (planification ou integrations), `ajouterEvenement`, `ajouterRegle` (filtre), `job.planifier` ou `service.declarerService` (le contrat publié par le fournisseur, JSON ou YAML, OpenAPI 3.0 ou 3.1, est réduit aux opérations choisies), `ajouterApi`, `ajouterNotification`, `ajouterAbonnement` (réactions `transition`, `callService`, `callApi`, `notify`), `definirSimulation`, `ajouterScenario`. `migrerElements` fait passer les éléments d'un type à sa version courante. Le test `tests/primitives-outillage.test.js` fait cadrer 9.1 et 9.2 au moteur `simule` sur `conges` d'avant l'étape 7 et compare le résultat à `examples/conges`.

## Périmètre et signalements

L'assistant déclare ce que la demande touche : une liste de `{ module }` (tout le module), `{ module, entite | fonctionnalite | role | regle | enumeration }`, ou `{ application: true }` pour le manifeste `app.json`. La plateforme calcule, opération par opération, ce qu'elle touche vraiment, et signale :

- **hors périmètre** : l'opération touche autre chose que ce qui est déclaré. Les droits (une opération qui vise un rôle) ne sont couverts que si le rôle est déclaré nommément, même quand tout le module l'est : toucher aux droits est toujours un changement à part.
- **ajouté par hypothèse** : l'opération porte `hypothese: true`.
- **suppression** : l'opération supprime ou retire quelque chose.

Une énumération et une liste de référence sont toutes deux « une liste » pour l'analyste : déclarer l'une couvre l'autre du même nom.

La proposition rend, pour chaque ligne, l'opération, sa justification, les changements résumés (calculés par la plateforme, jamais rédigés par l'IA) et les signalements ; pour l'ensemble, la validité et les anomalies introduites ou corrigées. Une anomalie introduite se corrige par une nouvelle proposition complète. Accepter une partie des lignes revalide le résultat avant de l'écrire.

## Moteurs

Le studio fait travailler l'IA lui-même (vue « Conversation ») par un **moteur** remplaçable (`src/assistant/moteurs/`). Un moteur est un objet `{ nom, libelle, disponibilite(), lancer({ demande, suite, brouillon, element, mode, dossier, catalogue, signal, evenement, limites }) }` : `lancer` rend `{ reponse, cout, tours }` et signale son avancement par `evenement` (`info`, `texte`, `outil`, `resultat`, `questions`, `cout`). `element` est l'élément du modèle visé depuis le groupe « Modèle » du studio (« Proposer un changement ») : retrouvé dans le modèle par le studio, son texte est ajouté au message de l'analyste après la demande (« Élément visé par l'analyste : … »). Tous reçoivent la même consigne pour un mode donné (`consigne.js` : méthode, ne jamais accepter, ne jamais trancher une hypothèse, questions par `questions_poser`, réponse courte en français) et ne disposent que des outils de l'assistant, sans `accepter` ; `mode` (`discuter` ou `proposer`) restreint encore ces outils, voir plus bas.

| Moteur | Fonctionnement | Disponible si |
|---|---|---|
| `claude-code` (défaut) | `claude -p` dans un dossier temporaire, avec `--mcp-config` (le serveur `bin/assistant-mcp.js <projet> --sans-decision --mode <mode>`) et `--strict-mcp-config`, `--allowedTools "mcp__defar__*"`, `--tools ""` (aucun outil intégré : ni fichiers, ni shell), `--output-format stream-json --verbose` (avancement et coût lus au fil de l'eau), `--max-budget-usd`, `--no-session-persistence` ; `--modele` ou `DEFAR_CLAUDE_MODELE` | la commande `claude` (ou `DEFAR_CLAUDE`) répond à `--version` |
| `api` | API Messages d'Anthropic par `fetch`, boucle d'outils menée par defar sur les mêmes outils (en processus), consigne mise en cache, effort `high`, repli côté serveur ; modèle `claude-opus-5-5` par défaut (`--modele`, `DEFAR_API_MODELE`), coût calculé sur les tarifs connus, arrêt au coût maximal | `ANTHROPIC_API_KEY` est définie |
| `simule` | Script d'étapes (outil, texte, questions, coût, attente, réponse), en processus ; script par défaut ou `DEFAR_MOTEUR_SCRIPT` | toujours (tests, démonstrations) |

Choix : `npm run studio -- <projet> --moteur …`, sinon `DEFAR_MOTEUR`.

## Modes Discuter et Proposer

Une conversation du studio a un **mode**, choisi par l'analyste au-dessus de la zone de saisie (voir [`studio.md`](studio.md#direction-visuelle-atelier)) et gardé dans sa fiche (`mode` de `defar-conversation/1` ; une fiche plus ancienne, sans mode, était en Proposer) :

| Mode | Ce que fait l'IA | Outils servis |
|---|---|---|
| `discuter` | Répond aux questions et explique d'après le modèle (« pourquoi cette erreur ? », « qui peut valider une réservation ? ») ; pour une évolution, dit ce qu'il faudrait changer et renvoie au mode Proposer. **Aucune modification.** | Lecture seule : `projet_resume`, `projet_fichiers`, `projet_lire`, `catalogue_resume`, `catalogue_lire`, `reference_lire`, `projet_valider`, `scenarios_jouer` (en mémoire, rien n'est écrit), `questions_poser` |
| `proposer` (défaut) | Prépare des propositions, comme avant les modes | Tous, sauf `accepter` |

**C'est le serveur qui impose le mode, pas la consigne.** Les outils qui écrivent (`OUTILS_QUI_ECRIVENT` de `src/assistant/outils-mcp.js` : `proposer`, `refuser`, `accepter`) ne sont pas dans la liste que reçoit l'IA en mode Discuter (`creerOutils(session, { mode: 'discuter' })`), et leur appel est refusé avec le message « outil « proposer » refusé : la conversation est en mode Discuter (questions et explications, aucune modification). L'analyste peut passer en mode Proposer. » :

- moteurs `api` et `simule` : la boîte à outils en processus (`boiteAOutils({ mode })`) ne déclare pas ces outils au modèle et rend un résultat en erreur (`is_error`) à un appel qui les nomme quand même ; rien n'est enregistré ;
- moteur `claude-code` : le serveur MCP est lancé avec `--mode discuter`, qui ne sert pas ces outils (`tools/list`) et répond à leur appel par une erreur JSON-RPC (-32602) avec le même message ; Claude Code reçoit en plus `--disallowedTools mcp__defar__proposer,mcp__defar__refuser,mcp__defar__accepter`.

La consigne suit le mode (`consigneSysteme(mode)` : `CONSIGNE_DISCUTER` ou `CONSIGNE_SYSTEME`), et le message de l'analyste l'annonce (« Mode Discuter : répondez sans rien proposer ni modifier. », puis « Question de l'analyste : … »). **Passer de Discuter à Proposer** se fait par une suite : la conversation précédente est rappelée avec son mode (« Conversation précédente (mode Discuter) : … »), suivie de « Mode Proposer : l'analyste vous demande maintenant de préparer les propositions. ». Le mode vaut pour toute la conversation : on ne le change pas pendant que le moteur travaille. Le serveur MCP lancé à part sans `--mode` reste en Proposer.

Tests : `tests/studio-conversation.test.js` (« modes Discuter et Proposer » : une tentative de proposer en mode Discuter est refusée avec chacun des trois moteurs, sans proposition enregistrée ni fichier changé ; le moteur `api` contre un faux client qui appelle `proposer` et `refuser` ; le moteur `claude-code` contre une fausse commande qui lance le vrai serveur MCP de sa configuration), `tests/assistant.test.js` (serveur MCP `--mode discuter`). Les limites (durée, coût, une conversation à la fois, arrêt) sont appliquées par le studio, pas par le moteur. Changer de modèle d'IA revient à écrire un moteur de plus : les outils, les propositions et la revue ne changent pas.

## Essai

Sur la demande d'exemple de `studio.md` (« Quand on rejette une réservation, on doit choisir un motif… »), un agent de code passant par ce serveur a lu le projet, proposé six changements valides du premier coup (liste des motifs, attribut, contrainte, transition *rejeter* qui exige le motif, deux écrans), marqué l'un d'eux comme hypothèse, et posé à l'analyste deux questions par cas concrets. Il a aussi révélé qu'aucune opération typée ne créait une énumération : `ajouterEnumeration` a été ajoutée.

Depuis le studio, avec le moteur `claude-code` (6 décembre 2026, `claude-opus-5-5`) : une demande courte (numéro de téléphone de contact sur la réservation) a donné en 28,6 s et 0,39 USD une proposition valide de trois lignes, après un premier essai refusé par la plateforme et corrigé seul ; détail dans [`studio.md`](studio.md#ce-qui-est-fait).

## Créer une application depuis rien

Lancé sur un dossier qui n'existe pas encore, le serveur le crée vide. L'assistant construit alors l'application par les mêmes propositions : `creerApplication`, `ajouterModule`, `ajouterDependance`, `ajouterFonctionnalite`, `ajouterRole`, `exporter`, `ajouterRoleApplication` (voir [`edition.md`](edition.md)), puis le domaine et, par les opérations génériques, les autres blocs. Essai pilote : [`pilote-conges.md`](pilote-conges.md).

## Limites

- Restent sans opération typée : contraintes d'entité, changement de version d'une dépendance, suppressions d'un écran, d'une règle, d'un scénario, d'un abonnement ou d'un élément typé ; l'assistant y passe par les opérations génériques (`ajouter`, `remplacer`, `supprimer` par pointeur), dont les résumés sont génériques.
- Ni renommage d'un événement, d'un service ou d'un élément typé (section 14.2 de [`conception-primitives.md`](conception-primitives.md)).
- Le périmètre se juge par élément touché, pas par sens : une opération dans le bon élément mais sans rapport avec la demande n'est pas signalée.
- Le studio présente les propositions et permet d'y décider, mais n'a pas encore de panneau de conversation : l'échange avec l'IA se fait dans le client MCP.
- `proposer` vérifie maintenant chaque opération contre son schéma (message précis par opération), et une opération générique ne peut viser qu'un fichier `.json` du projet.
