# Bibliothèque d'édition et de comparaison

Premier jalon du studio (voir [`studio.md`](studio.md), « Ordre de réalisation »). Elle applique des opérations typées aux métadonnées d'un projet, renomme un élément partout où il est cité, compare deux états et résume les changements en français, puis valide le résultat. Elle n'a pas d'interface : les vues du studio, les correctifs rapides et l'assistant IA s'en serviront de la même façon.

| Fichier | Rôle |
|---|---|
| `src/espace.js` | Espace de travail : les fichiers du projet en mémoire, validation sans toucher au disque, écriture |
| `src/edition.js` | Opérations typées, application tout ou rien, propositions |
| `src/references.js` | Table des références entre éléments et renommage |
| `src/comparaison.js` | Comparaison sémantique et résumés |
| `src/pointeurs.js` | Pointeurs JSON (lecture, ajout, remplacement, suppression) |

## Espace de travail

```js
import { ouvrirEspace, validerEspace, ecrireEspace } from './src/espace.js';
const espace = ouvrirEspace('examples/gestion-salles', { catalogue: 'examples/catalogue' });
await validerEspace(espace);   // { valide, anomalies } — même validateur que npm run valider
ecrireEspace(espace);          // écrit les fichiers modifiés, supprime ceux qui ont disparu
```

L'espace contient les fichiers JSON du projet (`fichiers` : chemin relatif → document). Le catalogue reste lu sur le disque. La validation passe par le chargeur habituel, auquel l'espace fournit un système de fichiers en mémoire. Un fichier réécrit prend la mise en forme standard (indentation de 2 espaces) : la mise en forme manuelle d'un fichier modifié est perdue.

## Opérations

Une opération est un objet JSON sérialisable : c'est la forme que prendront les appels d'outils de l'assistant IA, qui n'écrit jamais de JSON en texte libre. Elles ne s'appliquent qu'aux modules locaux.

| Opération | Paramètres |
|---|---|
| `ajouterEntite` | `module`, `entite`, `definition` |
| `supprimerEntite` | `module`, `entite` |
| `ajouterAttribut` | `module`, `entite`, `attribut`, `definition` |
| `modifierAttribut` | `module`, `entite`, `attribut`, `changements` (une valeur `null` retire la propriété) |
| `supprimerAttribut` | `module`, `entite`, `attribut` |
| `ajouterRelation`, `supprimerRelation` | `module`, `entite`, `relation`, `definition` |
| `ajouterEnumeration` | `module`, `enumeration`, `label`, `valeurs` (`[{ code, label }]`) |
| `ajouterValeurEnumeration` | `module`, `enumeration`, `code`, `label` |
| `accorderFonctionnalite`, `retirerFonctionnalite` | `module`, `role`, `fonctionnalite` |
| `renommer` | `module`, `genre` (`entite`, `membre`, `role`, `regle`), `ancien`, `nouveau`, `entite` (pour un membre) |
| `creerApplication` | `nom`, `label`, `description`, `version` (0.1.0), `cible` (spring-react), `langue` (fr), `fuseau`, `devise` — crée `app.json` dans un projet vide |
| `ajouterModule` | `module`, `label`, `description`, `version` — crée `module.json`, `domain.json`, `roles.json` et inscrit le module dans `app.json` (`modules.local`) |
| `ajouterDependance` | `module`, `dependance`, `version` (obligatoire pour un module du catalogue, à la première déclaration), `utilise` (éléments exportés) — complète une dépendance existante ; un module du catalogue est aussi déclaré dans `app.json` (`modules.catalog`) |
| `ajouterFonctionnalite` | `module`, `fonctionnalite`, `label`, `description` — crée `features/<nom>/feature.json` et l'inscrit dans `module.json` |
| `ajouterRole` | `module`, `role`, `label`, `description`, `fonctionnalites`, `entites` (droits, forme de `roles.json`) |
| `exporter` | `module`, `genre` (`entite`, `role`, `regle`, `evenement`), `element`, `acces` (entité : `read` ou `write`) |
| `ajouterRoleApplication` | `role`, `label`, `description`, `inclut` (`module:rôle`) — rôle applicatif du manifeste |
| `modifierDroits` | `module`, `role` (existant), `entite`, `acces` (`read`, `write`, `none`), `attributs` (`{ membre: accès }`, `null` retire l'exception), `filtre` (`{ rule, … }`, `null` le retire), `creation`, `modification`, `suppression` (`false` retire ce droit à un accès `write`, `null` le rétablit) — droits d'un rôle existant ; forme courte (`"read"`) quand il ne reste que l'accès |
| `retirerDroits` | `module`, `role`, `entite` |
| `ajouterEcran` | `module`, `fonctionnalite`, `ecran` (identifiant, nom du fichier), `titre`, `gabarit` (`form`), `entite`, `description`, `contenu` (composants wf) |
| `modifierEcran` | `module`, `ecran`, `changements` (`title`, `description`, `template`, `entity`) |
| `ajouterComposant` | `module`, `ecran`, `parent` (pointeur JSON du composant parent dans l'écran ; vide = racine), `slot` (emplacement nommé du parent), `position` (défaut : à la fin), `composant` (objet à une clé) |
| `retirerComposant` | `module`, `ecran`, `composant` (pointeur JSON, ex. `/content/1/card/content/0`) |
| `deplacerComposant` | `module`, `ecran`, `composant`, `parent`, `slot`, `position` (rang dans la liste de destination, le composant une fois retiré) |
| `modifierComposant` | `module`, `ecran`, `composant`, `changements` (`null` retire un attribut ; les enfants se modifient un par un), `type` (nouveau type) |
| `ajouterWorkflow` | `module`, `fonctionnalite`, `entite`, `attributEtat` (énumération), `initial`, `label`, `final`, `modifiables`, `fichier` (`workflow.json`) |
| `ajouterEtat` | `module`, `fonctionnalite`, `code`, `label`, `final`, `modifiable` — ajoute la valeur à l'énumération de l'attribut d'état |
| `ajouterTransition` | `module`, `fonctionnalite`, `transition` (forme du workflow), `position` — états connus exigés |
| `modifierTransition` | `module`, `fonctionnalite`, `transition` (identifiant), `changements` (`null` retire) |
| `ajouterEtapeApprobation` | `module`, `fonctionnalite`, `circuit`, `etape` (`approver` exigé), `position`, `nouveauCircuit` (pour créer le circuit) |
| `ajouterRegle` | `module`, `fonctionnalite`, `regle`, `definition` (forme de `rules.json`) — crée `rules.json` au besoin ; nom unique dans le module |
| `modifierRegle` | `module`, `regle`, `changements` — la règle est cherchée dans toutes les fonctionnalités |
| `ajouterScenario` | `module`, `fonctionnalite`, `scenario` (au moins une étape), `position` — crée `scenarios.json` au besoin ; identifiant unique dans le module |
| `ajouterEtape` | `module`, `scenario`, `etape`, `position` |
| `ajouterEnregistrement` | `module`, `jeu` (fichier `data/<jeu>.json`), `entite` (pour créer le jeu), `sorte` (`sample` par défaut, ou `seed`), `valeurs` ; sans `module`, une ligne des données propres du jeu d'essai (`trial.json`, `data`), `entite` qualifiée (`rh-socle:Agent`) |
| `ajouterPersona`, `modifierPersona` | `persona`, `label`, `login`, `roles` (rôles applicatifs connus) ; `changements` pour la modification |
| `definirHorloge` | `horloge` (`2027-01-04T08:00`) — horloge du jeu d'essai |
| `ajouterNotification` | `module`, `notification`, `definition` (forme de `notifications.json`) |
| `ajouterEntreeMenu` | `module`, `fonctionnalite`, `entree` (`id`, `label`, `icon`, `category`, `screen` existant), `position` |
| `ajouterGroupeMenu` | `groupe`, `icone`, `depuis` (module) ou `entrees` (`module:entrée`), `position` — complète un groupe existant |
| `definirAuthentification` | `fournisseur`, `entite` (qualifiée), `login`, `email`, `parametres` — `auth` de `app.json` |
| `confirmerHypothese` | `identifiant` (`H1`) — passe l'hypothèse de `requirements.json` à `confirmed` ; refusée si elle l'est déjà |
| `rejeterHypothese` | `identifiant`, `motif` (facultatif) — passe l'hypothèse au statut `rejected` et garde le motif dans `rejectionReason` (l'hypothèse reste dans le besoin, pour mémoire) ; refusée pour une hypothèse confirmée ou déjà rejetée. `confirmerHypothese` accepte une hypothèse rejetée (l'analyste revient sur sa décision). Ces deux opérations sont réservées à l'analyste (page « Besoin » du studio) : l'assistant ne peut pas les proposer |
| `ajouter`, `remplacer`, `supprimer` | `fichier`, `chemin` (pointeur JSON ; `-` = fin d'une liste), `valeur` — pour les rares cas sans opération typée. L'assistant ne peut pas s'en servir sur un fichier de scénarios (il ne voit pas les scénarios tenus à l'écart). `ajouter` et `remplacer` n'écrivent pas `elementTypes` d'un `module.json` (chemin sous `/elementTypes`, ou fichier entier dont les types changent) : ils désignent du code exécuté par l'outillage, réservé aux modules du catalogue |

Une opération générique ne vise qu'un fichier `.json` du projet : chemin relatif, sans `..` ni dossier caché (`cheminDeProjetValide`, `src/espace.js`, vérifié aussi par `ecrireEspace`). L'espace ignore les dossiers cachés (`.defar/`, `.git`).

```js
import { appliquerOperations, proposer } from './src/edition.js';
const { espace: nouvel, journal } = appliquerOperations(espace, operations); // tout ou rien
const p = await proposer(espace, operations);
// p.changements : résumés ; p.valide, p.anomalies ; p.introduites, p.corrigees ; p.espace : à garder si l'analyste accepte
```

`appliquerOperations` travaille sur une copie. À la première opération impossible (entité absente, nom déjà pris…), elle lève une `ErreurEdition` avec un message pour l'analyste et l'indice de l'opération, et rien n'est gardé. `proposer` ajoute la validation avant et après, les anomalies introduites ou corrigées par les opérations, et les changements résumés.

## Renommage

`renommer` met à jour, en une étape, la définition et toutes les références, y compris dans les autres modules du projet, le manifeste et les éléments typés. Le journal garde la liste des modifications (fichier, pointeur, avant, après). Ce sera la trace rejouée à l'intégration d'un autre brouillon et suivie par les commentaires et les tickets.

Les références sont décrites de façon déclarative dans `REFERENCES_NOYAU` (`src/references.js`), par sorte de fichier :

```js
ref('/entities/{e}/constraints/*/expr', 'expression', { entite: '{e}' })
ref('/content/**/bind', 'chemin', { entite: '@/entity' })
ref('/entities/*/relations/*/inverse', 'membre', { entite: '^target' })
```

- **Motif** : pointeur JSON avec jokers. `*` désigne un segment quelconque, `**` zéro ou plusieurs segments, et `{x}` un segment quelconque mémorisé sous le nom `x`.
- **Genre** : ce que contient la valeur, ou la clé pour les genres `cle-…`.

| Genre | Contenu |
|---|---|
| `entite`, `cle-entite` | Entité (`Salle`, ou `module:Entite`) |
| `membre`, `cle-membre` | Attribut ou relation de l'entité de référence |
| `chemin` | Attribut ou chemin à travers des relations (`salle.nom`), depuis l'entité de référence |
| `expression` | JSON Logic : variables (chemins depuis l'entité de référence) et appels de règles |
| `expression-regles` | JSON Logic dont on ne suit que les appels de règles |
| `role`, `cle-role`, `role-qualifie` | Rôle du module, ou `module:rôle` |
| `regle`, `cle-regle` | Règle du module, ou `module:règle` |
| `element`, `cle-element` | Chemin d'élément (`entities.Salle.attributes`, `entities.Salle.attributes.nom`, `rules.capaciteMax`, `roles.responsable.DemandeAchat`) |
| `cle-element-qualifie` | Clé `module:chemin d'élément` (`reservations:rules.pasDeChevauchement`, dans `provenance.json`) |
| `element-qualifie` | Valeur `module:chemin d'élément` (`conges:rules.soldeSuffisant`, dans `realizedBy` de `requirements.json`) |
| `tri` | Chemins précédés ou non de `-` |
| `modele` | Texte à `{{chemins}}` (objet et corps d'une notification) |
| `appel-regle`, `parametres-regle` | Appel `{ rule, …paramètres }` : les paramètres déclarés `field` par la règle nomment un membre |
| `valeurs` | Valeurs d'une instance (ligne d'un jeu de données, `given`) : clés des membres, et lignes des compositions rattachées à leur entité cible |
| `scenario` | Étapes d'un scénario : `with`, `expect.values` (chemins permis) et `expect.hidden`, rattachés à l'entité de l'instance que l'étape désigne (`create`, `list`, nom donné par le jeu d'essai, `given` ou une étape précédente, ou `{ entity, key }`) |

- **Entité de référence** (option `entite`) : `{x}` (segment mémorisé), `@/pointeur/{x}` (valeur ailleurs dans le document), `^cle` (clé sœur du nœud trouvé) ou `~composant` (écrans : entité du composant qui porte l'attribut, c'est-à-dire son `entity`, la cible de sa `relation`, sinon l'entité de l'écran).
- **Module visé** (option `module`) : pour un chemin d'élément, `^cle` ou `@/pointeur/{x}` (`uses` d'une dépendance : `@/dependsOn/{d}/module`).

Les chemins sont suivis relation par relation, et à travers les attributs de type `reference`. Renommer `capacite` dans `Salle` met aussi à jour `{ "var": "salle.capacite" }` dans une règle sur `Reservation` ; renommer `plafond` dans `CategorieAchat` met à jour `categorie.plafond` dans une règle sur `DemandeAchat`, où `categorie` est un attribut `reference`.

**Blocs de l'exécution.** Les références des jeux de données (entité, membres des lignes, lignes des compositions), des modèles de notification (entité, `{{chemins}}`), des scénarios (entités de `given` et des étapes, membres de `given`, `with`, `expect.values` et `expect.hidden`, règle `filter`, `covers`) des registres `provenance.json` (`<module>/implementations/<cible>/provenance.json`) et du besoin (`requirements.json` : `realizedBy` des exigences et des hypothèses) sont dans `REFERENCES_NOYAU`. Les scénarios cités par `verifiedBy` ne se renomment pas (aucune opération ne renomme un scénario). Dans `trial.json`, les entités et les membres des lignes de `data` sont des références ; les rôles applicatifs et les logins des personas ne sont touchés par aucun renommage.

**Types d'éléments.** Un module qui fournit un type déclare ses références dans `elementTypes.<type>.references`, dans le même format : `business-lifecycle` le fait pour `workflow` (rôles des transitions, variables des conditions, règles d'approbateur…). Le noyau renomme ainsi dans un workflow sans en connaître la structure.

**Vérification.** Les tests renomment douze éléments de `gestion-salles` (entités, attributs, relations, rôles, règles) et vérifient à chaque fois que le projet reste valide, sans aucune anomalie. Sur `suivi-achats`, un test par sorte de référence de l'exécution (dépendances, attributs `reference`, `covers`, compositions des jeux de données et des scénarios, tableaux d'écran sur une relation ou une entité propre, `provenance.json`). Renommer tour à tour chacun des 115 éléments renommables de `suivi-achats` (entités, membres, rôles, règles) laisse le projet sans anomalie.

Corrigé le 5 décembre 2026 : les `uses` d'une dépendance (`dependsOn`) cherchaient le module visé au mauvais endroit et n'étaient jamais renommés ; les `covers` de la forme `entities.<Entité>.attributes.<membre>` n'étaient pas renommés ; les chemins ne traversaient pas les attributs `reference` ; les lignes des compositions (jeux de données, `given`, `with`) et les `bind`, `sort`, `search` et `filters` d'un tableau qui affiche une relation ou déclare sa propre entité étaient rattachés à la mauvaise entité.

## Comparaison et résumés

`comparer(avant, apres, { journal })` renvoie la liste des changements : `{ nature, bloc, fichier, chemin, resume, details?, technique? }`, avec `nature` parmi `ajout`, `suppression`, `modification`, `renommage`. Les résumés sont calculés à partir des métadonnées et de leurs libellés, de façon déterministe, jamais rédigés par l'IA. Ils parlent du modèle (libellés des entités, attributs, rôles, états, composants), jamais de pointeurs JSON, avec de vrais pluriels :

`marquesEcran(apres, fichier, docAvant, docApres)` rend, pour un écran modifié, les composants concernés par chaque changement (`{ nature: ajout | suppression | modification | deplacement, avant, apres, resume }`, `avant` et `apres` étant les nœuds eux-mêmes dans chaque version), avec le même appariement que les résumés : c'est ce qui place les pastilles de la vue « écran » du studio ([`studio.md`](studio.md)).

- « Ajout de l'entité « Motif de rejet », liste de référence, 2 attributs. »
- « Ajout de l'attribut « motif de rejet » à « Réservation » : liste de référence « Motif de rejet ». »
- « Modification de l'attribut « objet » de « Réservation » : longueur maximale : 200 → 250 ; devient unique. »
- « Modification de l'attribut « commentaire » de « Réservation » : aide « Obligatoire si le motif est « autre » » ajoutée. »
- « Le rôle « Directeur » a désormais accès à « Réserver une salle ». »
- « Droits du rôle « Gestionnaire des salles » sur « Réservation » : filtre ajouté. »
- « Modification de la règle « Capacité de la salle respectée » (condition) : message : « … » → « … ». »
- « Modification de l'événement « Réservation validée » : version : 1 → 2 ; champ « duree » ajouté à la charge utile. »
- Workflow : « La transition « Rejeter » exige désormais « Motif de rejet ». », « La transition « Annuler » mène désormais à « Rejetée » (au lieu de « Annulée »). », « Ajout de la transition « Archiver » au workflow « Cycle de vie d'une réservation » (de « Validée » vers « Annulée », permise au rôle « Gestionnaire des salles »). », « Étape « Chef de service » du circuit d'approbation « Validation d'une réservation » : délai retiré. »
- Écrans : « Champ « Motif de rejet » ajouté dans la carte « Détail » de l'écran « Réservations à valider ». », « Bouton « Rejeter » retiré de la carte « Détail » de l'écran « … ». », « Champ « commentaire » modifié dans la carte « Détail » de l'écran « … » (indication : « … » → « … »). »
- « Renommage de la relation « salle » de « Réservation » en « lieu » (9 références mises à jour). »

Champs :

- `resume` : la phrase pour l'analyste, complète ; `details` ne la répète jamais. Il ne sert qu'à ce qui la complète (lieux des références mises à jour par un renommage, dits comme dans les anomalies : « Écran « Réservations à valider », tableau »).
- `technique` : les différences brutes (« /transitions/2/requires/1 ajouté » ; pour un renommage, « fichier pointeur : avant → après »), affichées repliées dans le studio (« Détail technique »). Tout changement en a un (au moins le pointeur de l'élément et sa nature) ; `chemin` est le pointeur de l'élément concerné.

Un renommage du journal compte pour un seul changement : il est rejoué sur l'état d'origine avant la comparaison du reste.

Comparaison dédiée : domaine (entités, attributs, relations, listes), rôles (accès, droits : « lecture et écriture (création et modification, sans suppression), sauf Capacité : lecture »), jeux de données (« Ajout des données d'essai « soldes » sur « Solde de congé », 5 lignes. », une ligne ajoutée, retirée ou modifiée, données d'essai et de référence distinguées), jeu d'essai (horloge, personas, données propres par entité), règles, événements, abonnements, notifications, scénarios, fonctionnalités (menus, API), écrans (un changement par composant ajouté, retiré ou modifié, situé par le composant englobant qui porte un titre ; les listes sont alignées, de sorte qu'une insertion au milieu ne se lit pas comme une cascade de modifications ; un composant n'est apparié à sa nouvelle version que par son identité (attribut relié, transition, opération, libellé), jamais un champ avec un champ relié à un autre attribut ; un composant retiré ici et ajouté tel quel ailleurs est « déplacé » ; un composant retiré ou ajouté nomme son contenu ; un composant modifié est nommé par son ancien libellé), workflows (un changement par fait : champ exigé, rôle, état de départ ou d'arrivée, condition, circuit, actions de fin, ordre des transitions, étapes des circuits, renommage d'une étape). Une liste de valeurs simples (colonnes, rôles, états) se résume par ce qui entre et ce qui sort ; deux valeurs différentes au libellé identique ne s'affichent pas « X → X ». Deux écrans de même titre dans un module sont distingués par leur identifiant (« « Salles » (salle-archives) »). Un fichier créé vide (domaine et rôles d'un nouveau module) est une création (« fichier créé, encore vide »). Un fichier modifié dont aucun comparateur ne sait rien dire donne quand même un changement (« modification de forme (ordre ou écriture), voir le détail technique »). Les autres fichiers (manifeste, descripteur de module, éléments d'autres types, jeux de données) sont résumés propriété par propriété (« Modification du manifeste du projet : description « … » ajoutée. »).

## Lieux lisibles

`src/lieux.js` traduit un fichier du projet et un pointeur JSON en lieu exprimé dans le modèle : `decrireLieu(fichier, chemin, lire)` rend « Entité « Réservation », attribut « Début » », « Écran « Réservations à valider », champ « Début » », « Workflow « Cycle de vie d'une réservation », transition « Rejeter » », « Rôle « Directeur », droits sur « Salle » ». `lire(fichier)` rend le document d'un fichier (`lecteurEspace(espace)`, `lecteurDossier(dossier)`) ; sans document, les noms techniques remplacent les libellés. Le module fournit aussi les libellés partagés avec les résumés (`libelles`, noms et genres des composants wf).

Usages : `avecLieux` (`src/anomalies.js`) ajoute un champ `lieu` aux anomalies introduites et corrigées d'une proposition et à celles du tableau de bord du studio ; `formaterAnomalies(anomalies, { lire })` (console, `npm run valider`) affiche le lieu et le message, puis le fichier, le pointeur et le code.

## Limites et suites

- Renommage limité aux entités, membres, rôles et règles ; à venir : transitions, écrans, fonctionnalités, événements, énumérations, modèles de notification, personas, rôles applicatifs.
- Les fichiers des parties à implémenter (`<module>/implementations/<cible>/rules.capaciteMax.js`…) ne sont pas dans l'espace (seuls les fichiers JSON le sont) : un renommage met à jour leur clé dans `provenance.json`, mais ni le nom du fichier ni son contenu. Il faut les renommer à part.
- Opérations typées pour les écrans, workflows, règles, scénarios, données, personas, droits, notifications, menus et authentification ; restent génériques : abonnements, événements, API d'une fonctionnalité, contraintes d'entité, suppression d'un écran, d'une règle ou d'un scénario. Les autres types d'éléments que `workflow` sont résumés propriété par propriété.
- Les résumés ne disent pas encore si un changement sort du périmètre d'une demande ni s'il a été ajouté par hypothèse : il faudra comparer les changements au périmètre annoncé par l'assistant.
- La validation des éléments d'un type fourni par un module local reste lue sur le disque pour son validateur JavaScript.
- La mise en forme manuelle des fichiers réécrits est perdue.
