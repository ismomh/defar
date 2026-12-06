# Assistant de cadrage

L'assistant aide l'analyste à faire évoluer une application (parcours « Faire évoluer » de [`studio.md`](studio.md)). Il ne modifie jamais un fichier lui-même : il **propose** des opérations typées, la plateforme les applique sur une copie, valide, calcule un résumé par changement et signale ce qui mérite l'attention ; l'analyste accepte ou rejette chaque ligne.

Le modèle d'IA est remplaçable : il ne voit que des outils décrits par des schémas JSON, servis par un serveur [MCP](https://modelcontextprotocol.io) que n'importe quel client peut utiliser.

```
npm run assistant -- <projet> [--catalogue <dossier>]
```

lance le serveur sur l'entrée et la sortie standard. Pour un client comme Claude Code, la configuration ressemble à :

```json
{ "mcpServers": { "defar": { "command": "node", "args": ["bin/assistant-mcp.js", "examples/gestion-salles", "--catalogue", "examples/catalogue"] } } }
```

Chaque proposition est enregistrée dans `<projet>/.defar/propositions/<id>.json` : l'analyste la retrouve dans le **studio** (`npm run studio -- <projet>`, voir [`studio.md`](studio.md#ce-qui-est-fait)) et y décide ligne par ligne. Une proposition préparée sur un état du projet qui a changé depuis est périmée.

## Outils

| Outil | Rôle |
|---|---|
| `projet_resume` | Modules, entités (attributs, relations), énumérations, rôles et leurs fonctionnalités, fichiers des fonctionnalités |
| `projet_fichiers`, `projet_lire` | Liste et contenu des fichiers de métadonnées (sans les scénarios tenus à l'écart) |
| `catalogue_resume`, `catalogue_lire` | Modules du catalogue (version, exports, types d'éléments, points d'extension, fichiers) et contenu d'un de leurs fichiers |
| `reference_lire` | Documentation de la plateforme en lecture seule : spécification (`docs/`), schémas (`schemas/`), applications d'exemple (`gestion-salles`, `suivi-achats`) |
| `projet_valider` | Anomalies du projet tel qu'il est |
| `scenarios_jouer` | `fonctionnalite`, `scenario` ou rien (tous), `proposition` (facultatif) → joue les scénarios ordinaires sur le moteur de référence, en mémoire : réussis, échecs avec l'étape et les écarts, parties à implémenter absentes (comportement par défaut du mode essai). Avec `proposition`, joue sur le projet tel que cette proposition en attente le laisserait, avant acceptation. Les scénarios tenus à l'écart (`holdout`) ne sont ni joués, ni montrés, ni nommés, ni comptés : `projet_lire` et `reference_lire` les retirent des fichiers de scénarios ; les anomalies qui les concernent (`projet_valider`, `proposer`, `accepter`, `scenarios_jouer` sur un projet invalide) sont remplacées par une seule mention générique (`scenario-tenu-a-ecart`) ; les changements et détails d'un renommage qui les met à jour sont masqués. L'assistant ne peut pas écrire un fichier de scénarios par une opération générique (il en écraserait sans le savoir) : il passe par `ajouterScenario` et `ajouterEtape` ; une étape ajoutée à un scénario tenu à l'écart est refusée comme pour un scénario inconnu, et il n'écrit pas lui-même de scénario tenu à l'écart (`src/assistant/scenarios.js`). Seule fuite possible : `ajouterScenario` refuse un identifiant déjà pris, y compris par un scénario tenu à l'écart |
| `proposer` | `demande` (les mots de l'analyste), `perimetre`, `operations` → proposition (rien n'est écrit) |
| `accepter` | `id` d'une proposition, `indices` des lignes acceptées → écrit seulement celles-là |
| `refuser` | `id` d'une proposition en attente (remplacée par une autre, par exemple) → rien n'est écrit, elle reste visible, refusée, dans le studio |

La réponse de `proposer` ne répète pas les opérations (seulement leur nom `op` par ligne) : une grosse proposition restait sinon illisible pour le client.

Les opérations sont celles de [`edition.md`](edition.md), chacune avec son schéma (`SCHEMA_OPERATION` dans `src/assistant/outils.js`), plus deux champs : `pourquoi` (obligatoire : ce qui, dans la demande, justifie l'opération) et `hypothese` (vrai quand la demande ne le dit pas).

## Périmètre et signalements

L'assistant déclare ce que la demande touche : une liste de `{ module }` (tout le module), `{ module, entite | fonctionnalite | role | regle | enumeration }`, ou `{ application: true }` pour le manifeste `app.json`. La plateforme calcule, opération par opération, ce qu'elle touche vraiment, et signale :

- **hors périmètre** : l'opération touche autre chose que ce qui est déclaré. Les droits (une opération qui vise un rôle) ne sont couverts que si le rôle est déclaré nommément, même quand tout le module l'est : toucher aux droits est toujours un changement à part.
- **ajouté par hypothèse** : l'opération porte `hypothese: true`.
- **suppression** : l'opération supprime ou retire quelque chose.

Une énumération et une liste de référence sont toutes deux « une liste » pour l'analyste : déclarer l'une couvre l'autre du même nom.

La proposition rend, pour chaque ligne, l'opération, sa justification, les changements résumés (calculés par la plateforme, jamais rédigés par l'IA) et les signalements ; pour l'ensemble, la validité et les anomalies introduites ou corrigées. Une anomalie introduite se corrige par une nouvelle proposition complète. Accepter une partie des lignes revalide le résultat avant de l'écrire.

## Essai

Sur la demande d'exemple de `studio.md` (« Quand on rejette une réservation, on doit choisir un motif… »), un agent de code passant par ce serveur a lu le projet, proposé six changements valides du premier coup (liste des motifs, attribut, contrainte, transition *rejeter* qui exige le motif, deux écrans), marqué l'un d'eux comme hypothèse, et posé à l'analyste deux questions par cas concrets. Il a aussi révélé qu'aucune opération typée ne créait une énumération : `ajouterEnumeration` a été ajoutée.

## Créer une application depuis rien

Lancé sur un dossier qui n'existe pas encore, le serveur le crée vide. L'assistant construit alors l'application par les mêmes propositions : `creerApplication`, `ajouterModule`, `ajouterDependance`, `ajouterFonctionnalite`, `ajouterRole`, `exporter`, `ajouterRoleApplication` (voir [`edition.md`](edition.md)), puis le domaine et, par les opérations génériques, les autres blocs. Essai pilote : [`pilote-conges.md`](pilote-conges.md).

## Limites

- Pas encore d'opérations typées pour les écrans, les workflows et les règles : l'assistant passe par les opérations génériques (`ajouter`, `remplacer`, `supprimer` par pointeur), dont les résumés sont génériques.
- Le périmètre se juge par élément touché, pas par sens : une opération dans le bon élément mais sans rapport avec la demande n'est pas signalée.
- Le studio présente les propositions et permet d'y décider, mais n'a pas encore de panneau de conversation : l'échange avec l'IA se fait dans le client MCP.
- `proposer` vérifie maintenant chaque opération contre son schéma (message précis par opération), et une opération générique ne peut viser qu'un fichier `.json` du projet.
