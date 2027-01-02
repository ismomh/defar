# Exécution de référence

Ce document décrit ce que fait une application fabriquée **derrière** chaque appel du [contrat d'API](contrat-api.md) : droits, validations, calculs, workflow, approbations, événements, notifications. Il est écrit d'après le moteur de référence (`src/execution/`), qui exécute le [modèle résolu](modele-resolu.md) en mémoire, en JavaScript. Ce moteur sert à essayer une application tout de suite (`npm run essayer`), à jouer ses scénarios (`npm run scenarios`, voir [`scenarios.md`](scenarios.md)) et d'**oracle** pour toute cible : une cible (Java, mobile…) est conforme si, sur le même modèle, elle rend les mêmes réponses et passe les mêmes scénarios.

Chaque section distingue ce qui est **garanti** (toute cible doit le reproduire) de ce qui est **propre à la référence** (choix d'implémentation qu'une cible n'a pas à copier). En cas de doute, le code fait foi ; un écart entre ce document et le code est une anomalie à signaler.

| Fichier | Rôle |
|---|---|
| `src/execution/demarrage.js` | chargement, validation, résolution, implémentations, moteur, API |
| `src/execution/moteur.js` | données, droits, validation, lecture, écriture, chargement, horloge |
| `src/execution/workflow.js` | transitions, circuits d'approbation, échéances, tâches |
| `src/execution/evenements.js` | émission et livraison des événements (profondeur), réactions, notifications |
| `src/execution/minuteurs.js` | échéances des minuteurs (bibliothèque pure, `tests/vecteurs/minuteurs.json`), état et passage |
| `src/execution/appels.js` | appels sortants : requête, simulateur, issues, conversion (bibliothèque pure, `tests/vecteurs/services.json`), file et tentatives |
| `src/execution/api.js` | routeur du contrat (sans HTTP) ; `meta.js` : métadonnées servies |
| `src/execution/serveur.js` | habillage HTTP du routeur (essai seulement) |
| `src/execution/implementations.js` | chargement des parties à implémenter |
| `src/evaluation.js` | évaluateur des expressions ([`expressions.md`](expressions.md)) |

## Mise en route

```
npm run essayer -- <projet> [--catalogue <dossier>] [--port 8080] [--hote 127.0.0.1] [--interface <dossier>] [--horloge-reelle]
```

`demarrer(dossier, { catalogue, essai })` charge le projet, le valide (un projet invalide n'est pas exécuté), le résout, charge les implémentations de la cible `reference`, crée le moteur et son API.

**Chargement du modèle (garanti).** Avant toute chose, le moteur contrôle le modèle résolu (`controlerModele`) et **refuse de démarrer** sur : un format inconnu (`defar-modele/1` et `defar-modele/2` seuls) ; une rubrique de premier niveau qu'il ne connaît pas pour ce format (`timers` et `services` n'existent qu'en `/2`) ; un `/2` sans liste `capabilities`, ou qui cite une capacité qu'il ne connaît pas (il connaît `dataScope/1`, `delegation/1`, `documents/1`, `excludedApprovers/1`, `import/1`, `organization/1`, `sequences/1`, `services/1`, `settings/1`, `systemTransitions/1`, `timers/1`) ; un motif (`pattern`) de service hors du sous-ensemble sans retour arrière. Une cible fait de même avec ses propres capacités : mieux vaut ne pas démarrer que d'ignorer un minuteur ou un appel. En **mode essai** (par défaut) le moteur repart du jeu d'essai (`reinitialiser`) ; sinon il charge les seules données de référence (`installer`).

`npm run essayer` sert l'API sur HTTP (et l'interface construite de `clients/web/dist` si elle existe), avec l'authentification du mode essai : HTTP Basic dont le nom d'utilisateur est un persona (ou son identifiant de connexion), mot de passe ignoré. La sonde de santé est `GET /sante` → `{"status":"UP"}`.

**Propre à la référence** : le moteur est mono-processus, sans concurrence ; il n'a ni OIDC, ni persistance, ni envoi de courriel. Ce n'est pas une application de production.

## Utilisateurs et sessions

- Un utilisateur a un identifiant de connexion (`login`), un nom affichable et des **rôles applicatifs**. Ses **rôles de module** sont l'union des `includes` de ses rôles applicatifs (`modele.roles`) ; un rôle applicatif inconnu du modèle ne donne rien. Un rôle de module réservé à une structure (`for`) n'en fait partie que si l'utilisateur y est rattaché au moment de la requête (« Rôles réservés à une structure » ci-dessous).
- À l'essai, les utilisateurs sont les personas du jeu d'essai (`login` vaut l'identifiant du persona s'il n'est pas donné). Une requête authentifiée par un nom inconnu reçoit `401`.
- **Enregistrement de l'utilisateur** : l'enregistrement de `app.auth.user.entity` dont l'attribut `app.auth.user.login` vaut le login (non supprimé). C'est lui que rendent `currentUser` et `{ "var": … }` sur l'utilisateur, et son `_display` est le nom affiché de l'utilisateur (`_audit`, approbateurs, `/api/meta/session`) ; à défaut, le libellé de l'annuaire.
- **Désigner un utilisateur** (destinataire d'une notification, approbateur rendu par une règle) : une valeur se ramène à un login ainsi — un enregistrement de l'entité des utilisateurs donne son attribut de login ; une chaîne qui est un login connu reste telle quelle, une chaîne qui est l'identifiant d'un enregistrement des utilisateurs donne son login, toute autre chaîne est prise pour un login.
- **Le système** agit sans utilisateur (réactions, chargement, actions internes) : il voit et peut tout, n'a pas de login, et figure dans `_audit` comme `{ "login": null, "label": "Système" }`.

## Données

### Stockage (propre à la référence)

Une table en mémoire par entité, plus des tables du système : `_approvals` (circuits), `_events`, `_notifications`, `_failures` (réactions et minuteurs en échec), `_files` (fichiers déposés, et fichiers d'essai déposés au chargement ; voir « Chargement des données »), `_timers` (état des minuteurs), `_calls` (file des appels sortants), `_attempts` (journal des tentatives d'appel), `_settings` (valeurs des paramètres applicatifs), `_settings_journal` (leur journal ; voir « Paramètres applicatifs ») et `_history` (journal des actes du cycle de vie ; voir « Historique »). Chaque enregistrement stocké porte ses attributs non calculés, les identifiants des relations qu'il porte (voir « côté porteur » dans [`modele-resolu.md`](modele-resolu.md#members)), `_version`, `_deleted`, `_audit` et un rang d'insertion.

Chaque opération est **tout ou rien** : le magasin tient un journal d'annulation, et toute erreur annule tout ce que l'opération a écrit (transactions imbriquées absorbées par la plus externe). Une cible obtient la même chose avec une transaction de base de données.

Identifiants : chaînes UUID. Les enregistrements créés en cours d'exécution reçoivent `00000000-0000-4000-8000-<compteur>` ; ceux des jeux de données un identifiant **déterministe** (forme v5, dérivé de l'entité et du `_ref`, sinon de la clé métier sous sa forme canonique, sinon du rang). Les lignes d'une composition décrites dans un jeu de données reçoivent elles aussi un identifiant **stable** : le même à chaque réinitialisation (la référence leur donne le compteur, remis à zéro par la réinitialisation ; `spring-react` le dérive du parent, de la composition et du rang). Un identifiant reçu dans une ligne par l'API n'est jamais repris pour en créer une. **Seul le caractère opaque des identifiants est garanti** ; les scénarios ne dépendent jamais de leur valeur.

### Comportements

- `optimisticLock` : `_version` vaut 1 à la création et augmente de 1 à chaque écriture de l'enregistrement (modification, transition, accord d'approbation qui apporte des valeurs, suppression logique). Un accord d'approbation sans valeurs ne change pas `_version`.
- `audit` : `createdBy/createdAt/updatedBy/updatedAt`, mis à jour à chaque écriture, à l'instant de l'horloge de l'application.
- `softDelete` : la suppression marque l'enregistrement supprimé ; il disparaît de toute lecture, liste, relation, contrôle d'unicité et contrôle `in-use`. Sans `softDelete`, il est retiré.
- `history` : garder la trace des modifications de l'entité (« Journal des modifications », plus bas ; capacité `changes/1`). Ce n'est pas l'**historique des actes du cycle de vie** (« Historique », plus bas), tenu pour toute entité qui a un workflow, sans comportement à déclarer : la route `…/_history` sert des actes, `…/_changes` des valeurs.

### Chargement des données

`charger(jeux)` charge des jeux `[{ entity, rows }]` (données de référence `seed`, jeu d'essai, `given` d'un scénario) :

- **sans contrôle** : ni droits, ni validation, ni événement ; les membres en lecture seule et l'état du workflow se renseignent librement ; les valeurs par défaut s'appliquent aux membres absents ;
- en deux passes, si bien qu'une ligne peut désigner une ligne chargée après elle : une relation se renseigne par la **clé métier** de la cible (comparée sous sa forme canonique, `src/cles.js` : `5` et `"5"` désignent la même ligne pour une clé entière, une date s'écrit `AAAA-MM-JJ`) ou par `{ "ref": nom }` (le `_ref` d'une ligne) ; une composition par la liste de ses lignes ; une valeur qui ne désigne rien fait échouer le chargement (`400`) ;
- une ligne dont l'identifiant existe déjà (même clé métier, même `_ref`) **met à jour** l'enregistrement : c'est ainsi que se rechargent les données de référence ;
- après chargement, les enregistrements qui se trouvent dans l'état de départ d'une transition soumise à approbation **ouvrent leur circuit**, sans notification et sans auteur (personne n'est écarté des approbateurs) ;
- **rien n'est écrit à l'historique** (ni création, ni étape passée à l'ouverture d'un circuit) : un enregistrement chargé a un journal vide, qui ne reçoit que les actes qui suivent ;
- un attribut `file` ou `image` dont la valeur est `{ "resource": <empreinte>, "name", "mediaType" }` (fichier d'essai, [`modele-resolu.md`](modele-resolu.md), « Ressources ») est **déposé dans `_files`** au nom du système (déposant vide, instant de l'horloge), sous l'identifiant déduit de `fichier-d-essai:<empreinte>:<nom>` (`identifiantDe`, le même sur toute cible), une seule fois par fichier et par nom, et prend cet identifiant pour valeur, comme un fichier déposé par l'API ; c'est vrai aussi d'une ligne de composition. Une ressource absente de celles reçues avec le modèle, ou dont le contenu n'a pas l'empreinte citée, fait échouer le chargement (`400`).
- un attribut numéroté (`sequence`) n'est **jamais attribué** par le chargement ; une ligne qui porte déjà un numéro relu au format porte le compteur de sa période à ce rang s'il est plus grand (voir « Références séquentielles »), avant l'ouverture des circuits.

Rend la table des noms `_ref` → `{ entity, id }`.

## Horloge

- L'horloge de l'application donne « maintenant » à toutes les expressions (`now`, `today`), à `notInPast`, à l'audit, aux événements, aux notifications et aux échéances. « Aujourd'hui » est la date courante **dans le fuseau de l'application** (`app.locale.timezone`).
- En mode essai, elle est **figée** sur `clock` du jeu d'essai (une valeur sans décalage est lue dans le fuseau de l'application) ; `POST /api/essai/horloge` la fige ailleurs, la libère (`null`) ou l'avance d'une durée ISO 8601, puis fait le **passage** (voir « Passage à l'essai ») ; `GET /api/essai/horloge` la lit (`{ instant, frozen }`) sans la changer. `--horloge-reelle` la libère, **initialise alors l'état des minuteurs à l'heure réelle** (dernière échéance passée, sans exécution, comme au démarrage d'une application en service ; l'état initialisé à `clock` du jeu d'essai ferait exécuter au premier passage des échéances fusionnées à une heure non prévue) et fait le passage chaque minute (voir « Passage à l'essai »).
- **Aucun passage spontané à l'essai** : ni une lecture, ni une écriture, ni le temps qui passe ne déclenchent une échéance ou un minuteur ; seul `POST /api/essai/horloge` le fait (et `--horloge-reelle`, propre à la référence). Sinon une horloge libérée déclencherait des traitements entre deux étapes d'un scénario, sur une cible seulement.
- Les durées sont **fixes** : un jour vaut 24 heures, une semaine 7 jours, un mois 30 jours, une année 365 jours (`dureeEnMs`).

## Droits et cloisonnement

Garanti :

- **Accès à une entité** : la session a au moins un rôle de module dont `entities[entité].access` n'est pas `none`. Sans aucun, toute lecture, liste ou écriture sur l'entité est refusée (`403`), sauf, pour un approbateur désigné d'un circuit de l'enregistrement, la lecture de cet enregistrement et les actions qui passent par sa seule visibilité : téléchargement de ses fichiers, décision de l'étape qui l'attend (et validation à blanc de cette transition), conditions d'affichage d'un écran sur lui, listes liées (dont les contrôles propres et ceux de l'entité cible s'appliquent ensuite) ; voir « Approbateurs » ci-dessous. La modification, la suppression et les autres transitions lui restent refusées.
- **Visibilité d'un enregistrement** : chaque rôle ne compte que pour les enregistrements que son `filter` lui montre ; l'enregistrement est visible si au moins un rôle le voit. Les droits **s'additionnent** : `update` (resp. `delete`) si l'un des rôles qui le voient a `update` (resp. `delete`). Un enregistrement invisible répond comme un enregistrement absent (`404`).
- **Approbateurs** : un utilisateur désigné comme approbateur dans un circuit de l'enregistrement (ouvert ou fermé) le voit, en lecture, avec tous ses membres, **même sans aucun rôle sur l'entité** : il le lit (`GET …/{id}`), télécharge ses fichiers, décide de l'étape qui l'attend, et obtient les conditions d'affichage d'un écran sur lui (`POST /api/screens/…/conditions` avec `id`). Sans rôle, il ne liste pas l'entité (`403`) et ne voit pas ses autres enregistrements : un enregistrement qu'il ne voit pas répond `403` (aucun droit sur l'entité), qu'il existe ou non (`visible`, `moteur.js` ; `Lecture.visible`, socle `spring-react`).
- **Niveau d'un membre** pour un enregistrement : le plus haut des niveaux donnés par les rôles qui le voient, le niveau d'un rôle étant `attributes[membre]` s'il est déclaré, sinon `access` ; au moins `read` pour un approbateur. Un membre de niveau `none` est **absent** de l'enregistrement servi.
- **Filtres de rôle** : `null` (tout), expression, règle de type `filter`, ou partie à implémenter. La règle `currentUser` (`{ "field": f }`) retient les enregistrements dont `f` désigne l'enregistrement de l'utilisateur ; un utilisateur sans enregistrement lié ne voit **rien** (et non les enregistrements où `f` est vide).
- **Création** : il faut un rôle avec `create` ; un membre se saisit à la création si un rôle avec `create` lui donne `write`.
- **Périmètre** : après une création, l'enregistrement doit être visible par un rôle qui a `create` ; après une modification, il doit rester modifiable par l'auteur. Sinon `403` (« cet enregistrement sortirait de votre périmètre »).
- **Fonctionnalités** : l'accès à une fonctionnalité (écran, API déclarée) vient de `moduleRoles.*.features`.
- Les expressions et les parties à implémenter **voient tout** : les droits ne s'appliquent qu'aux échanges avec l'utilisateur.

### Portée d'un rôle

Garanti, fixé par `tests/vecteurs/portee.json` ([`conception-cloisonnement.md`](conception-cloisonnement.md), décisions 2 et 10, section 7). Évaluateur de référence : `src/portee.js`. Il calcule, sur l'arbre que déclare le bloc `organization` (rubrique `organization` du modèle résolu), l'ensemble des structures que couvre une portée pour une personne, et dit si un enregistrement y appartient. Il sert à `for` (étape 2 du chantier : la fermeture `descendantsDe`, « Rôles réservés à une structure ») et à `scope` (étape 4 : `ensembleDePortee`, `dansLaPortee`, « Cloisonnement par structure »).

- **Rattachement** : la structure de la fiche de la personne (entité `members`, relation `members.structure`). Sans fiche, ou fiche sans structure : rien dans une portée restreinte.
- **`structure`** : la structure de rattachement seule. **`descendants`** : elle et la fermeture par `parent` de ce qui en dépend. **`{ level }`** : le sous-arbre (fermeture comprise) de la structure de rattachement si elle est de ce niveau (« ou soi-même »), sinon de son premier ancêtre de ce niveau, sinon rien ; un niveau plus bas que le rattachement ne descend pas. **`all`** : aucune restriction.
- **Données imparfaites** : les parcours s'arrêtent sur une boucle de `parent` (des données chargées en base peuvent en contenir malgré la garde de l'écriture) et sur un parent inconnu (structure orpheline, traitée comme une racine pour la remontée) ; une structure sans niveau ne compte pour aucun niveau mais se traverse.
- **Structure d'un enregistrement** : la valeur au bout du chemin (`["structure"]`, `["beneficiaire", "structure"]`), vide dès qu'un maillon est vide. Un enregistrement de structure vide n'appartient qu'à la portée `all`.
- La portée se calcule **à chaque requête** : un rattachement changé ou une structure déplacée vaut dès la requête suivante. `spring-react` la calcule en base (`WITH RECURSIVE`, depuis l'étape 5 du chantier) ; les deux chemins rendent les ensembles des vecteurs (`tests/portee.test.js`, `VecteursPorteeTest`).

### Rôles réservés à une structure

Garanti (capacité `organization/1`, [`conception-cloisonnement.md`](conception-cloisonnement.md), décision 8 ; réalisé dans la référence à l'étape 2 du chantier, `src/execution/organisation.js`). Un rôle de module qui porte `for: { structure, includeDescendants }` (`moduleRoles[r].for`, `includeDescendants` toujours écrit) **ne vaut** pour une personne que si sa structure de rattachement (rubrique `organization` : la relation `members.structure` de sa fiche, l'enregistrement de l'utilisateur) est la structure dont la clé (`entities[organization.entity].key`) vaut `structure`, ou, avec `includeDescendants: true`, une structure qui en dépend par `parent` (fermeture, arrêtée sur une boucle). Une clé qui ne désigne aucune structure vivante, une personne sans fiche ou sans structure : le rôle ne vaut pas.

- Le filtre s'applique aux **rôles de module de la session**, recalculés à chaque requête, et à **`membresDuRole`** (porteurs d'un rôle). Tout ce qui lit ces rôles en hérite : fonctionnalités (écrans, menu, API déclarées, `/api/openapi.json`), `hasRole`, composants d'écran réservés (`roles`), `moduleRoles` de `/api/meta/session`, droits sur les entités et transitions (`roles` d'une transition), rôles reçus par les parties à implémenter, `roleMembers`, approbateurs `{ "role" }` d'un circuit (un rôle qui ne retient personne déclenche `onNoApprover`), destinataires `{ "role" }` d'une notification, droit d'écriture des paramètres applicatifs. Les rôles applicatifs servis (`roles` de `/api/meta/session`) ne changent pas.
- Un changement de rattachement, ou le déplacement d'une structure, vaut **dès la requête suivante** ; une tâche ou une notification déjà adressée reste à son destinataire.
- Au démarrage, un rôle réservé dont la clé ne désigne aucune structure des données chargées donne l'avertissement « le rôle ne vaut pour personne » (`rolesSansStructure`, `demarrer` → `avertissements`, affiché par `npm run essayer`) ; le validateur l'a déjà refusé contre le jeu d'essai (`structure-inconnue`).
- Sans rôle réservé dans le modèle (pas de capacité `organization/1`), rien ne change.

### Écriture de l'organisation

Garanti avec la rubrique `organization` (décision 5) ; contrôles de toute session autre que le système, avant l'écriture :

- **Structures** (entité `organization.entity`) : créer, modifier ou supprimer demande que l'opération soit accordée par un rôle sans `for` et, s'il porte une portée, de portée `all` (`403`, `forbidden`, sinon). Le validateur refuse déjà un tel rôle (`organisation-ecrite-par-role-restreint`) ; le moteur garde la règle pour tout modèle. De plus, **personne ne déplace, ne renomme ni ne change de niveau** (modification de `parent`, de la clé de l'entité ou de `level`) une structure dont dépend son propre rattachement (la structure de sa fiche ou l'un de ses ancêtres), ou dont la clé, avant ou après l'écriture, est celle du `for` d'un rôle de module qu'il porte, directement ou par les `includes` de ses rôles applicatifs, qu'il vaille ou non pour lui (`403`) : sans quoi un rôle transverse se ferait valoir un rôle réservé en déplaçant ou en renommant une structure. Le libellé et les autres attributs s'écrivent comme d'ordinaire ; créer ou supprimer une structure n'est pas gardé (une structure créée n'a encore personne, la suppression d'une structure à laquelle une fiche ou une structure fille est rattachée est refusée, `409 in-use`).
- **Rattachement** : une création qui renseigne la relation `members.structure` de l'entité des personnes, une modification qui la change ou qui change l'**identifiant de connexion** (`auth.user.login`) d'une fiche rattachée (avant ou après), une suppression de fiche demandent un rôle sans `for` (et de portée `all` s'il en porte une) qui écrit chacun des membres changés (`403`) ; et **personne ne modifie son propre rattachement**, ni ne supprime sa propre fiche (`403`, la fiche dont l'identifiant de connexion vaut le login de la session, avant ou après l'écriture : ni changer celui de sa fiche, ni donner le sien à une autre fiche rattachée). Le reste de la fiche s'écrit comme d'ordinaire.
- **Boucle** : une structure dont le nouveau `parent` la compte parmi ses ancêtres (ou est elle-même) est refusée en validation : `422`, erreur `{ path: <parent>, code: "cycle" }`, avec les erreurs des membres, à l'écriture comme à blanc (`…/validate`).

### Cloisonnement par structure

Garanti (capacité `dataScope/1`, qui requiert `organization/1` ; [`conception-cloisonnement.md`](conception-cloisonnement.md), décisions 1, 6, 7 et 9, section 6 ; réalisé dans la référence à l'étape 4 du chantier : `src/execution/moteur.js`, `organisation.js`, `workflow.js`, `evenements.js`, `agregats.js` ; `spring-react` à l'étape 5, [`cibles/spring-react.md`](cibles/spring-react.md), « Cloisonnement des données par structure »). Une entité est **cloisonnée** si elle porte `behaviors.dataScope` (tableau de segments, enfants de composition compris). La **structure d'un enregistrement** est la valeur au bout du chemin, maillons intermédiaires lus dans le magasin (supprimés compris) ; vide dès qu'un maillon est vide. L'**ensemble d'un rôle** pour une personne est celui de sa portée (`moduleRoles[r].scope`, « Portée d'un rôle »), calculé une fois par requête ; un rôle **sans `scope`** n'a, sur une entité cloisonnée, aucun ensemble : il n'en voit rien (fermeture par défaut ; le validateur l'exige, `portee-non-declaree`).

- **Composition avec le filtre** : pour une entité cloisonnée, chaque rôle ne compte que pour les enregistrements dont la structure est dans son ensemble **et** que son `filter` lui montre ; les rôles s'additionnent ensuite comme d'ordinaire (un rôle `all` n'est pas annulé par un rôle restreint). Tout ce qui passe par la visibilité en hérite : liste, recherche, tri, filtre, calendrier, export, choix d'une relation, agrégats, fiche (`404` hors portée), route `/{id}/{relation}`, pièces jointes, `_allowed`.
- **Écritures** : le périmètre ordinaire s'applique avec la portée (création hors portée, modification qui en sort : `403`, « cet enregistrement sortirait de votre périmètre »). Une **transition ordinaire** dont l'état d'après (valeurs exigées et `set` des actions compris) n'est plus couvert par la portée d'aucun des rôles qui la permettent (`roles` de la transition, sinon les rôles qui ont `update`) est refusée (`403`) et annulée ; le système et l'accord d'un circuit ne sont pas contrôlés. Une relation directe (`dataScope` d'un seul segment) sans valeur par défaut prend, à la création, la structure de rattachement de l'utilisateur.
- **Cible d'une relation écrite** (9a) : une cible **nouvelle** (absente de l'état d'avant) d'une entité cloisonnée doit être visible de l'auteur : s'il a un rôle sur l'entité cible, par la visibilité ordinaire ; sinon, sa structure doit être dans l'ensemble d'un rôle qui écrit l'entité source (la racine de sa composition pour un enfant, que le moteur écrit au nom du système). Sinon, la réponse est **identique, octet pour octet, à celle d'un identifiant inexistant** (`422`, `{ path, code: "reference" }`), à l'écriture comme sur les trois validations à blanc (`…/validate`, `…/transitions/{t}/validate`, `/api/screens/…/validate`). Une cible déjà liée reste admise.
- **Chemins** (9b) : un chemin qui traverse une relation vers une entité cloisonnée (`equipement.libelle`) ne se lit pas : sa suite est **omise** de `fields` (le lien lui-même reste servi) ; il est refusé en `403` dans un filtre, un tri ou une colonne d'agrégat ; une **règle d'un filtre du client** (`filter={"rule": …}`) dont l'expression le traverse, de proche en proche, est refusée en `400` ; la recherche `q` ne le parcourt pas.
- **Désignations** (9c) : les porteurs d'un rôle désignés par rapport à un enregistrement d'une entité cloisonnée sont réduits à ceux dont l'ensemble du rôle couvre sa structure (après le filtre `for`) : approbateurs et escalade `{ role }` d'un circuit (enregistrement du circuit), destinataires `{ role }` d'un `notify` de circuit ou de transition (son enregistrement) et d'abonnement (`ev.entity`, `ev.record` si l'entité est cloisonnée), `roleMembers` (la vue de l'appel, qui porte son entité ; à défaut, l'enregistrement de la désignation en cours : celui de l'événement pour les destinataires d'un abonnement, `notify.to` étant une expression ou une règle qui appelle `roleMembers`). Un rôle qui ne retient personne déclenche `onNoApprover` (`block` : l'étape attend sans approbateur, et la recherche est relancée à chaque passage ; `skip` : elle est passée). Un approbateur désigné par rôle ne décide plus si sa portée ne couvre plus l'enregistrement. Sans enregistrement cloisonné de référence, seul `for` réduit.
- **Plusieurs-plusieurs** (9d) : une relation plusieurs-plusieurs vers une entité cloisonnée ne sert que ses cibles visibles (par les rôles qui donnent accès à la source) ; à l'écriture, les cibles que la session ne voit pas, qu'elle n'a donc pas reçues, restent liées.
- **Reste ouvert**, écrit au bon (« Hors du champ ») : le libellé `_display` d'un lien, les calculs, l'unicité et le refus `409 in-use`, les parties à implémenter, les API `custom` et les règles `toImplement` d'un filtre du client, les conditions `when`, la lecture par un ancien approbateur et les noms de `_audit` et `_approval`, le contenu des notifications adressées par une expression ou une règle.
- Sans entité cloisonnée dans le modèle, rien ne change.

## Lecture

Forme d'un enregistrement : [contrat, « Enregistrement »](contrat-api.md#enregistrement). Garanti en plus :

- `_display` : valeur de l'attribut `display`, sinon `"<libellé singulier> <6 derniers caractères de l'id>"`.
- `_allowed.update` / `.delete` : droit cumulé **et** enregistrement dans un état modifiable (`editableStates` de chacun de ses workflows ; toujours, sans workflow). `_allowed.transitions` : transitions dont l'état de départ correspond, que l'utilisateur a le droit de déclencher et dont la garde est vraie. `_allowed.unavailable` : pour chacune des autres, le premier contrôle qui échoue (`state`, `approval`, `forbidden`, `condition`) et son message ; la garde n'est évaluée que pour qui a le droit de déclencher (`docs/contrat-api.md`, « Enregistrement »).
- `_approval` : le premier circuit ouvert sur l'enregistrement (forme du contrat), ou `null`.
- Les enfants d'une composition sont servis complets (tous leurs membres sauf le lien caché), sans `_allowed` ni `_approval`, dans l'ordre de leur création : une validation à blanc ou une écriture refusée (annulée) ne change pas cet ordre.
- `oneToMany` sans composition, et le côté non porteur d'une `manyToMany`, sont absents ; on les lit par `/api/data/{module}/{Entité}/{id}/{relation}` (même filtrage de droits que la liste de l'entité cible).

### Listes

Ordre des traitements de `GET /api/data/{module}/{Entité}` :

1. Accès à l'entité (`403`).
2. Avec `screen` : l'écran doit exister (`404`) et appartenir à une fonctionnalité de l'utilisateur (`403`) ; on prend, dans l'écran tel que l'utilisateur le reçoit (sans les composants réservés à d'autres rôles, corrigé le 22 décembre 2026 : l'onglet d'un autre rôle imposait son filtre), le premier nœud qui a un `bind` tableau, n'a pas de `relation` et affiche l'entité (son `entity`, sinon celle de l'écran) : son `filter` (règle), son `sort` (si la requête n'en donne pas) et son `search`.
3. Enregistrements non supprimés et visibles, dans l'ordre de création.
4. Règle de filtre de l'écran.
5. `filter` de la requête : chaque attribut cité (premier segment) doit exister (`400`) et être lisible (`403`) ; l'expression doit être traduisible en requête (`400`, [`expressions.md`](expressions.md)) ; enfin les règles qu'elle appelle, de proche en proche (`moteur.controlerReglesDuFiltre`) : inconnue, ou à implémenter d'un autre usage que `filter`, `400`. Il se combine par ET avec les droits.
6. `q` : « contient », insensible à la casse, sur les chemins `search` de l'écran, sinon sur `display` (enregistré ou calculé) et les attributs `text` non calculés ; un chemin illisible pour l'enregistrement est ignoré. Le texte d'un chemin est `String(valeur ?? '')` ; « insensible à la casse » veut dire `toLowerCase()` de JavaScript des deux côtés (minuscules complètes d'Unicode, sans locale : « ΟΔΟΣ » → « οδος », « İ » → « i̇ »), sans autre normalisation : les accents comptent et une forme décomposée (NFD) ne trouve pas la forme composée (NFC).
7. `sort` : premier segment connu (`400`) et lisible (`403`). Tri stable ; textes comparés à la française, insensibles à la casse et aux accents (à égalité, par code de caractère) ; une relation se trie sur son `_display` ; les valeurs vides **toujours à la fin**, quel que soit le sens.
8. Pagination : `size` entre 1 et 200 (20 par défaut), `page` à partir de 1. `total` compte toutes les lignes retenues.

`fields` réduit les membres servis (premier segment) ; `id`, `_display` et les propriétés techniques restent. Un chemin qui mène à plusieurs enregistrements est omis (sa valeur citerait des enregistrements invisibles) ; un membre inconnu au-delà d'une relation vaut `null`. La lecture d'un enregistrement ignore `fields`.

### Agrégats — `GET …/aggregate`

Contrat et comportement garanti : [`contrat-api.md`, « Agrégat »](contrat-api.md#agrégat). Mise en œuvre (`src/execution/agregats.js`, appelé par `moteur.agreger`) :

1. Accès à l'entité (`403`), avant toute lecture des paramètres.
2. Analyse des colonnes (`analyserRequete`, grammaire et contrôles de types partagés avec le validateur dans `src/agregats.js`) : `400` avec un message qui nomme la colonne.
3. « Lisible partout » (`premierIllisible`) sur les premiers membres des regroupements, des mesures et des attributs connus du filtre de l'appelant, puis au-delà du premier membre des colonnes (`suiteIllisibleDesColonnes`, qui appelle `moteur.suiteIllisible` avec `partout`) (`403`) ; puis attributs inconnus du filtre (`400`), chemins du filtre au-delà du premier membre (`cheminsDe`, `moteur.suiteIllisible` : inconnu `400`, illisible `403`) et filtre non traduisible (`400`), puis règles appelées par le filtre (`controlerReglesDuFiltre`, `400`). Les listes appliquent `moteur.suiteIllisible` (sans `partout`) à leurs filtres et tris (`403`) et à `fields` (chemin omis).
4. Enregistrements non supprimés et visibles (même accès que les listes, approbateurs compris), lus par leur vue, puis filtre de l'appelant (avec ses règles).
5. Regroupement en un passage dans une `Map` indexée par les clés de groupe (identifiant pour une relation, chaîne de période pour une granularité, date d'une date-heure dans le fuseau de l'application).
6. Mesures : `sum` et `avg` en décimal exact, sur des entiers `BigInt` mis à l'échelle `s + 3`, pour que l'arrondi de la moyenne (`s + 2` décimales, à égale distance loin de zéro) ne dépende pas des nombres binaires de JavaScript.
7. Tri (textes par `localeCompare` en `fr`, sensibilité `base`, puis par code ; énumérations dans l'ordre de déclaration ; relations par `_display` puis identifiant ; vides à la fin), limite, colonnes et libellés (`colonneDeReponse`, `libelleColonne`).

`calculable(session, ref, corps)` dit si un composant agrégé est calculable pour une session ; `meta.js` retire de `/api/meta/app` ceux qui ne le sont pas, `openapi.js` décrit `…/aggregate` pour chaque entité servie.

**Délais par étape** (`source=steps`, [`contrat-api.md`](contrat-api.md#délais-par-étape)). Entre les étapes 4 et 5, chaque enregistrement visible est remplacé par une vue par entrée `step` de son historique dont l'issue est `approved` ou `rejected` (`etapesDecidees`) : les membres de l'enregistrement, plus ceux de `src/delais.js`. Le filtre de l'appelant s'applique après, donc aux deux. La durée se calcule en centièmes d'heure entiers, arrondis au plus proche. Un modèle dont un écran utilise cette source requiert `stepDurations/1` : sans elle, le moteur refuse de démarrer. La route, elle, répond pour toute entité qui a un circuit.

### Export d'un tableau — `GET /api/screens/{module}/{écran}/export`

Contrat : [`contrat-api.md`, « Export d'un tableau »](contrat-api.md#export-dun-tableau). Mise en œuvre (`src/execution/exports.js`, `src/tableaux-exportes.js`, `src/tableur/ecrire-xlsx.js`) :

1. `format` (`400`), puis l'écran (`404`) et sa fonctionnalité (`403`).
2. Le tableau, choisi dans le contenu que reçoit l'utilisateur : sans les composants réservés à d'autres rôles ni les synthèses qu'il ne peut pas calculer. Aucun : `404`.
3. Une liste passe par `moteur.lister` sans pagination, une synthèse par `moteur.agreger` : mêmes droits, portée, filtre, tri et recherche qu'à l'écran. La règle de filtre du tableau vient du modèle : elle n'est pas soumise au contrôle des règles qu'envoie un client.
4. La borne de 20 000 lignes se juge avant de présenter les lignes, celle de 100 colonnes ensuite (`422`, `export-too-large`).
5. Les colonnes illisibles sont retirées comme par le client : membre à `none` qu'aucune ligne ne porte (l'approbateur désigné lit l'enregistrement entier), chemin illisible au-delà d'une relation.
6. Les valeurs deviennent canoniques (`defar-tableau/1`, garanti par `tests/vecteurs/tableau.json`), puis un classeur ou un CSV. Dans le classeur, un entier a le format `0`, sans séparateur de milliers (une année, un matricule), un décimal et un montant le leur ; un nombre dont la colonne montre plus de quinze chiffres significatifs s'écrit en texte, parce qu'un tableur l'arrondirait.

Un export ne modifie rien et n'est pas un acte : ni historique, ni événement. Il fait pourtant sortir des données : l'export d'un tableau d'une entité suivie s'inscrit au journal des modifications.

## Écriture

### Création — `POST /api/data/{module}/{Entité}`

Dans l'ordre :

1. Droit de création (`403`).
2. Lecture du corps : un attribut inconnu ou caché est refusé (`400`) ; `id` et les propriétés `_…` sont ignorés ; le côté non porteur d'une relation (`oneToMany` sans composition, côté non porteur d'une `manyToMany`) est ignoré, sauf une valeur mal formée (pas une liste), qui donne une erreur `format` (à la modification, il est refusé : `400`) ; chaque valeur est convertie selon son type, une valeur mal formée donne une erreur `format`, mise de côté (le membre est traité comme non reçu) et rendue à la validation. Conversions : une date-heure est ramenée à un instant UTC (`…Z`), une heure `HH:MM` devient `HH:MM:00`, une relation `{ id }` ou un identifiant, une relation à plusieurs-plusieurs une liste d'identifiants dont les doublons sont retirés (première occurrence gardée), un fichier doit avoir été déposé. Une cible de production refuse aussi (`format`) un texte qui contient le caractère U+0000 (PostgreSQL ne peut pas le ranger) et un `integer` hors de la portée d'un entier signé de 64 bits (colonne `bigint`) ; la référence, en mémoire et en nombres binaires, ne les contrôle pas (propre à la référence).
3. Valeurs par défaut et attributs reçus, membre par membre : l'attribut d'état reçoit l'état initial du workflow ; un membre `readOnly`, d'état, ou que l'utilisateur ne peut pas écrire est refusé (`403`, `attribute-not-writable`) **s'il diffère de sa valeur par défaut** (une valeur mal formée en diffère toujours) ; un attribut calculé reçu est refusé (`403`). Un booléen obligatoire sans défaut vaut `false`.
4. Enregistrement, puis écriture des compositions.
5. Validation (voir plus bas), toutes les erreurs ensemble (`422`) : les erreurs `format` de la lecture du corps, puis les contrôles du parent (jugé avec ses enfants tels qu'ils ont été écrits ; aucune erreur sur un membre mal formé n'est répétée), puis les erreurs des enfants.
6. Périmètre (`403`).
7. Événements `lifecycle: created`, puis ouverture des circuits d'approbation de l'état initial (l'utilisateur est l'auteur de la demande).
8. Fin de la transaction, **livraison des événements**, réponse `201` avec l'enregistrement tel que le voit l'utilisateur.

### Modification — `PATCH /api/data/{module}/{Entité}/{id}`

1. Aucun droit sur l'entité : `403`, que l'enregistrement existe ou non (comme la lecture). Enregistrement absent, supprimé ou invisible : `404`.
2. Droit de modifier (`403`).
3. État modifiable (`409`, `not-editable`).
4. `_version` reçu différent de la version courante, si l'entité a le verrouillage optimiste (`409`, `conflict`).
5. Lecture du corps (`400` ; erreurs `format` mises de côté, comme à la création).
6. Valeurs mal formées d'abord, puis chaque valeur reçue : un attribut calculé renvoyé tel qu'il a été lu, ou une valeur inchangée, est ignoré ; sinon un membre `readOnly`, d'état, calculé ou de niveau inférieur à `write` est refusé (`403`, `attribute-not-writable`) ; le côté non porteur d'une relation est refusé (`400`). Un membre mal formé garde sa valeur.
7. Écriture (`_version` + 1, audit), compositions, validation (`422`, toutes les erreurs ensemble comme à la création), périmètre (`403`).
8. Événements `lifecycle: updated`, fin de la transaction, livraison, réponse.

Une modification ne change jamais l'état d'un workflow : elle n'ouvre ni ne ferme de circuit.

### Compositions

Le tableau reçu **remplace** les enfants : avec un `id` connu, l'enfant est modifié ; sans `id` (ou avec un `id` inconnu), il est créé et rattaché au parent par le lien inverse (le lien reçu est ignoré) ; un enfant existant absent du tableau est supprimé. Les enfants s'écrivent au nom du système (leurs droits sont ceux de la composition). Leurs erreurs de validation remontent avec un chemin préfixé : `lignes.2.quantite` (rang dans le tableau reçu, à partir de 0). Une composition reçue sous une forme qui n'est pas la sienne (`"lignes": "x"`) est une valeur mal formée : erreur `format` sur la composition, à la création comme à la modification (ce n'est pas le côté non porteur d'une relation, refusé par `400`).

### Suppression — `DELETE /api/data/{module}/{Entité}/{id}`

1. Aucun droit sur l'entité : `403` ; absent ou invisible : `404`, comme pour la modification.
2. Droit de supprimer (`403`).
3. État modifiable (`409`, `not-editable`), sauf pour le système.
4. Enregistrement **utilisé** : un enregistrement vivant d'une entité qui porte une relation vers lui (hors lien caché et hors parent de composition) → `409`, `in-use`.
5. Suppression en cascade des enfants de ses compositions ; fermeture de ses circuits ouverts (`cancelled` ; à l'historique, `closed` `cancelled` avec `closedBy: "deleted"`, au nom de qui supprime) ; suppression logique ou physique ; événements `lifecycle: deleted` (aussi pour chaque enfant).
6. Livraison des événements, `204`.

### Validation sans enregistrement — `POST …/validate`

La création (ou, avec un `id` existant, la modification) est jouée puis **entièrement annulée**, sans livraison d'événements. Rend `{ "errors": [...] }` pour un refus `422` ; tout autre refus (`400`, `403`, `409`) est rendu tel quel. Avec `?transition=t`, c'est la création suivie de la transition qui est jouée (voir « Création suivie d'une transition ») ; un `id` existant est alors refusé (`400`).

### Création suivie d'une transition — `POST …?transition=t`

Contrat : [`contrat-api.md`, « Création suivie d'une transition »](contrat-api.md#création-suivie-dune-transition). Dans l'ordre :

1. Transition connue parmi celles des workflows de l'entité (`400`), avant le droit de création.
2. Création, contrôles 1 à 5 de « Création » (valeurs par défaut, validation), puis périmètre ; événement `created` émis, circuits de l'état initial ouverts.
3. Dans la même transaction : état de départ contenant l'état de l'enregistrement créé (`409`), transition à approbation refusée (`403`, `transition-forbidden`), puis les contrôles et les effets d'une transition ordinaire (voir « Déclencher une transition » : permission, garde, attributs exigés lus sur l'enregistrement créé, validation dans le nouvel état, `set`, notifications, `emit`, circuits de l'état atteint).
4. Au moindre refus, tout est annulé : ni enregistrement, ni événement, ni notification.
5. Livraison des événements (création, puis transition) ; réponse `201` : l'enregistrement tel que le voit l'utilisateur, ou `{ id }` s'il ne le voit plus.

### Valeurs par défaut — `GET …/defaults`

Pour chaque membre non caché, non calculé, porté par l'entité : sa valeur par défaut (état initial pour l'attribut d'état ; expression évaluée pour l'utilisateur, dans l'ordre des membres, chaque défaut voyant les précédents), une relation servie `{ id, _display }`, `null` pour une relation vers plusieurs sans défaut (pas de liste vide). Exige le droit de création. Plus `_allowed` d'un enregistrement neuf : `{ create: true, transitions, unavailable }` (`workflow.js`, `transitionsALaCreation`) — transitions dont `from` contient l'état initial de leur workflow, sans `approval`, dont un des `roles` est un rôle de l'utilisateur sur l'entité (sans `roles` : un de ses rôles a `update`) ; gardes non évaluées ; pour les autres, `state` ou `forbidden`, dans l'ordre des workflows puis des transitions.

## Validation

Garanti : quels contrôles, quels codes, quels chemins ; et **quand** ils s'appliquent.

**Moment.** À la création, tout est contrôlé. À une écriture ultérieure (modification, transition, action `set`, accord avec valeurs), un contrôle n'est évalué que si un membre qu'il cite a changé (les membres lus par un attribut calculé comptent, de proche en proche ; une composition reçue compte comme changée). Les règles de validation de `kind: call` ou `toImplement`, et toute règle ou calcul qui appelle une autre règle, sont évalués **à chaque écriture**. Ainsi, la transition `rejeter` (qui change `statut`) déclenche la contrainte `requiredIf` sur `commentaire`, qui cite `statut`.

**Ordre.** Les erreurs sont rendues ensemble, dans cet ordre :

1. **Membres**, dans l'ordre de l'entité (sauf calculés, et sauf ceux qui n'ont pas changé) :
   - `required` (valeur vide : `null`, `""`, liste vide) — et rien d'autre pour ce membre ;
   - relation : chaque enregistrement désigné doit exister et être vivant (`reference`) ; une composition n'est pas contrôlée ici ;
   - `maxLength` ; `pattern` (expression ancrée, Unicode) → `pattern` ;
   - `format` : `email` (`^[^\s@]+@[^\s@]+\.[^\s@]+$`), `phone` (`^\+?[0-9][0-9 \-]*[0-9]$`), `url` (`^https?://\S+$`), code d'énumération inconnu, plus de `scale` décimales, plus de `precision` chiffres en tout (partie entière, plus `scale` décimales si `scale` est donné, sinon les décimales de la valeur) ;
   - `min`, `max` (bornes d'une date-heure lues dans le fuseau de l'application), comparés comme en expression ;
   - `notInPast` : une `date` comparée à aujourd'hui, une date-heure à maintenant ;
   - `unique` : aucun autre enregistrement vivant n'a la même valeur (égalité stricte).
2. **Contraintes** du domaine, dans l'ordre déclaré : `after`/`greaterThan`/`before`/`lessThan` (comparaison avec `than` ou `value`, ignorée si l'un des deux est vide ; chemin = `field`), `between` (`min <= valeur <= max`), `requiredIf` (vide alors que `when` est vrai), `unique` sur plusieurs champs (tous renseignés ; chemin = le premier), expression (`expr`, chemin vide, code `expr`).
3. **Règles de validation** de l'entité (`entity.validations`) : une règle fausse donne `{ path: "", code: "rule", rule: "module:nom", message }`.

Pour l'entité des structures d'une organisation (rubrique `organization`), une boucle dans `parent` s'ajoute, après les contrôles des membres et avant les contraintes : `{ path: <parent>, code: "cycle" }` (« Écriture de l'organisation »).

Messages : celui du modèle (`message` de la contrainte ou de la règle) s'il existe, sinon un message français construit à partir du libellé du membre (« « Objet » est obligatoire »). Les messages par défaut ne sont pas garantis mot pour mot ; les codes et chemins le sont.

**Non contrôlé par la référence** : `currency`.

**Paramètres applicatifs.** `setting` n'est pas un membre : il n'entre pas dans « les membres qu'il cite ». Une validation qui ne lit qu'un paramètre et des membres inchangés n'est donc pas réévaluée à une écriture ultérieure ; dès qu'un membre cité change, elle l'est avec la valeur courante du paramètre. Abaisser un seuil peut ainsi bloquer la modification d'un membre cité d'un enregistrement existant, sans gêner celle d'un membre non cité. De même, l'étape d'un assistant juge une validation selon les membres qu'elle cite, sans tenir compte des paramètres qu'elle lit.

## Calculs, valeurs par défaut et vues

- Un attribut calculé n'est **jamais stocké** : il est évalué à chaque lecture, sur l'enregistrement courant (expression, ou partie à implémenter d'usage `computation`).
- Les expressions voient une **vue** de l'enregistrement : `id`, `_display`, attributs, attributs calculés, relations vers un enregistrement (vue de la cible, ou `null`), relations vers plusieurs (liste de vues, enregistrements vivants, ordre de création). La vue est lue à la demande et sans droits.
- Valeur par défaut calculée (`{ expr }`) : évaluée à la création sur les valeurs reçues et les défauts déjà calculés ; pour une relation, une vue rendue devient son identifiant (`currentUser` comme défaut de `demandeur`).

## Expressions et règles

L'évaluation des expressions est spécifiée par [`expressions.md`](expressions.md) et vérifiée par les vecteurs `tests/vecteurs/`. Le contexte d'évaluation fourni par le moteur : données courantes, paramètres de la règle, horloge, fuseau, utilisateur (son enregistrement et ses rôles de module ; rien pour le système), l'appel des règles nommées et, si le modèle déclare des paramètres applicatifs, leurs valeurs courantes (`parametresApplicatifs`, `{ "module:nom": valeur }`, lues par l'opérateur `setting` ; entrée absente sinon).

Appel d'une règle (`rules[réf]`) :

| `kind` | Résultat |
|---|---|
| `platform` `currentUser` | vrai si `params.field` désigne l'enregistrement de l'utilisateur (faux sans enregistrement lié) |
| `platform` `roleMembers` | les utilisateurs du rôle `params.role` : leur enregistrement, à défaut leur login, triés par login |
| `expr` | l'expression, évaluée avec les paramètres |
| `call` | la règle cible, avec `with` (chaîne : transmise telle quelle ; sinon évaluée sur les données courantes) |
| `toImplement` | l'implémentation ; pour l'usage `filter`, l'expression qu'elle rend est évaluée sur l'enregistrement |

Usages : `validation` et `condition` (vrai/faux), `filter` (une règle de filtre se traduit en expression sur l'entité), `computation` (une valeur), `approver` (un ou plusieurs utilisateurs).

## Workflow

### Déclencher une transition — `POST …/{id}/transitions/{transition}`

Contrôles, dans l'ordre (identiques à ceux du contrat) :

1. Aucun accès à l'entité (`403`), puis enregistrement visible (`404`).
2. Transition connue de l'entité (`404`).
3. État de départ (`from`) (`409`, `transition-not-available` ; le message nomme l'état seulement si l'utilisateur lit l'attribut d'état, sinon « … n'est pas possible dans l'état actuel », comme le motif `state` de `_allowed.unavailable`).
4. Droit de déclencher (`403`, `transition-forbidden`) :
   - transition soumise à approbation : les seuls approbateurs **en attente** de l'étape en cours de son circuit ;
   - transition `onReject` d'un circuit ouvert : aussi ces approbateurs en attente ;
   - transition avec `roles` : un de ces rôles, **s'il donne accès à cet enregistrement** (son filtre le montre) ;
   - transition `system: true` : **personne** ; seul le système la franchit (réaction `transition`, action interne) ;
   - sinon : le droit de modifier l'enregistrement.
5. `_version` (`409`, `conflict`), si fourni et si l'entité a le verrouillage optimiste.
6. Garde `when` fausse (`409`, `transition-not-available` ; si la garde est exactement `{ "rule": réf }`, le message de la règle, à défaut une phrase qui cite son libellé, et `errors: [{ path: "", code: "rule", rule }]`).
7. `values` : lecture comme une écriture ; une valeur mal formée est refusée seule (`422` `format`), avant tout le reste ; puis un attribut bien formé hors de `requires` est refusé (`400`, « « x » n'est pas attendu par la transition « L » »). Le corps lui-même (absent ou `null` : `{}` ; autre chose qu'un objet : `400`) est contrôlé avant l'étape 1, après l'entité inconnue.
8. Attributs exigés (`requires`) vides, valeur reçue ou valeur enregistrée (`422`, `required`).

Puis :

- **Transition soumise à approbation, déclenchée par un utilisateur** : c'est un **accord** (voir « Circuits »). L'état ne change qu'au dernier accord.
- **Sinon** (ou si c'est le système qui déclenche) : la transition est **franchie**.

La réponse est l'enregistrement vu par l'utilisateur, ou `{ "id" }` s'il ne le voit plus.

**Transition système** (`system: true`) : refusée à tout utilisateur au contrôle 4 (`403`, `transition-forbidden`), y compris en validation à blanc et en création suivie d'une transition ; elle n'apparaît **ni** dans `_allowed.transitions` **ni** dans `_allowed.unavailable`, ni parmi les transitions du document OpenAPI (`openapi.js`) : un utilisateur n'a pas à la déclencher. `/api/meta/app` la décrit avec son workflow comme les autres (sans marque particulière) ; un client ne propose de toute façon que les transitions de `_allowed`.

`POST …/transitions/{transition}/validate` (validation à blanc) fait la même chose dans une transaction qui est toujours annulée, sans rien livrer : il rend `{ errors }` pour un refus `422` et laisse passer les autres refus.

### Franchir une transition

Dans la transaction de l'appel :

1. Écriture de l'état d'arrivée et des `values` (`_version` + 1, audit), puis validation (`422`).
2. Fermeture des circuits ouverts de l'enregistrement : celui de cette transition → `approved` (étapes non décidées : `skipped`) ; celui dont elle est le `onReject` → `rejected` (étapes en attente de l'appelant : `rejected`, les autres `cancelled`) ; les autres → `cancelled`.
3. Actions `onComplete`, dans l'ordre : `set` (valeur évaluée sur l'enregistrement, écrite et validée comme une écriture interne), `notify` (destinataires évalués sur l'enregistrement), `emit` (charge utile tirée de l'enregistrement à ce moment), `run` (une action, « Actions » ci-dessous).
4. Événements `lifecycle: updated` (comparaison avant la transition / après les actions).
5. Ouverture des circuits des transitions soumises à approbation qui partent du nouvel état. L'auteur de la demande est l'appelant ; si la transition a été franchie par l'aboutissement d'un circuit, l'auteur du circuit précédent est conservé (l'approbateur ne devient pas l'auteur).

Les transitions franchies automatiquement en chaîne (circuit dont toutes les étapes sont passées) sont limitées à 20 ; au-delà, erreur `500`.

### Circuits d'approbation

Un **circuit** s'ouvre quand l'enregistrement entre dans l'état de départ d'une transition qui porte `approval` (création, franchissement, chargement), s'il n'y en a pas déjà un ouvert pour cette transition. Il garde : la transition, l'auteur de la demande (`openedBy`, aucun pour le système ou un chargement), l'instant d'ouverture, et pour chaque étape son statut (`waiting`, `pending`, `approved`, `skipped`, `rejected`, `cancelled`), ses approbateurs, l'instant d'ouverture, la décision.

**Ouvrir une étape** :

1. `when` fausse (évaluée sur l'enregistrement) → `skipped`.
2. Approbateurs : `{ role }` → les utilisateurs qui ont ce rôle de module ; `{ user }` → ce login ; `{ rule, with }` → la règle d'usage `approver` (paramètres évalués sur l'enregistrement), dont le résultat (un ou plusieurs enregistrements ou logins) est ramené à des logins (voir « Utilisateurs »). Sauf `allowSelfApproval`, **l'auteur de la demande en est retiré**. Les personnes que désignent les relations `excludeApprovers` du circuit en sont retirées aussi, même avec `allowSelfApproval` ; un champ vide n'écarte personne. Une étape que cette exclusion a vidée (une personne désignée est écartée par elle, fût-elle aussi l'auteur) reste `pending`, même avec `onNoApprover: "skip"`.
3. Aucun approbateur et `onNoApprover: "skip"` → `skipped`. Avec `block`, l'étape reste `pending` sans approbateur : les échéances recherchent à nouveau ses approbateurs.
4. Sinon `pending`, et chaque approbateur reçoit la notification `approval-requested` (sauf ouverture par chargement).

**Avancer** : en `sequential`, on ouvre les étapes une à une jusqu'à en avoir une `pending` ; le circuit est complet quand toutes sont `approved` ou `skipped`. En `parallel`, toutes les étapes sont ouvertes ensemble ; complet quand plus aucune n'est `pending` (`quorum: all`) ou dès un accord (`quorum: any`, les étapes restantes passent `skipped`). Un circuit complet **franchit** sa transition (au nom de l'auteur du dernier accord, en conservant l'auteur de la demande).

**Accord** (un approbateur déclenche la transition soumise à approbation) : son étape en attente passe `approved` (en parallèle, toutes ses étapes en attente) ; les `values` éventuelles sont écrites, validées et donnent un événement `updated` ; puis le circuit avance.

**Refus** : en déclenchant la transition `onReject`, un approbateur en attente ferme le circuit en `rejected`.

**Approbateur désigné par rôle** : une étape garde les approbateurs trouvés à son ouverture (ou ajoutés par l'escalade), mais une personne désignée **seulement** par un rôle de module (`approver: { role }`, ou `escalateTo: { role }`) n'est approbateur en attente que si la session de la requête porte encore ce rôle : sinon elle ne peut ni accorder ni refuser (`403`), `canDecide` est faux, ses `_allowed` le reflètent (`approval`) et l'étape disparaît de ses tâches. Une désignation par personne (`{ user }`) ou par règle (`{ rule }`) ne dépend pas du rôle et reste acquise. En production, la session vient du jeton : une personne retirée du rôle dans le fournisseur d'identité ne décide plus, même si l'annuaire la connaît encore avec ses anciens rôles. Avec un rôle réservé à une structure (`for`), les rôles de la session se recalculent à chaque requête sur son rattachement : une personne mutée hors de la structure après l'ouverture de l'étape ne décide plus, ni à l'essai ni en production, et redevient approbateur si elle y revient (la liste figée n'a pas changé). Le filtre `awaitingDecision` et les attendus servis à l'essai (`awaiting` de `/api/essai/observer`) restent la liste figée, par login, comme dans `spring-react`.

**Personne écartée** (`excludeApprovers`, capacité `excludedApprovers/1`, [`conception-exclusion-approbateurs.md`](conception-exclusion-approbateurs.md)) : l'exclusion se relit sur l'enregistrement à chaque décision, comme le rôle ci-dessus et quelle que soit la désignation. Une personne devenue bénéficiaire après l'ouverture de l'étape ne peut plus accorder (`403`), `canDecide` est faux et l'étape quitte ses tâches ; elle redevient approbateur si le champ change encore. La liste figée ne change pas : une personne écartée à l'ouverture n'y entre pas plus tard. Le refus n'est fermé qu'à l'approbateur : un rôle de la transition `onReject` la déclenche toujours. Un modèle qui porte l'option sans la capacité est refusé au démarrage.

**Suppression** de l'enregistrement : circuits `cancelled`.

**Le système** franchit une transition soumise à approbation sans attendre les approbateurs.

### Échéances

`echeances` (au début de chaque passage, voir « Passage à l'essai » ; chaque minute avec l'horloge réelle) parcourt les étapes `pending` des circuits ouverts :

- étape sans approbateur : nouvelle recherche ; s'il y en a, ils reçoivent `approval-requested` ;
- `timeout` + `onTimeout: "remind"` : une relance (`approval-reminder`, aux approbateurs) **par délai écoulé** depuis l'ouverture de l'étape (deux délais écoulés d'un coup : deux relances) ;
- `timeout` + `onTimeout: "escalate"` : au premier délai écoulé, une fois, les approbateurs de `escalateTo` sont **ajoutés** (sans l'auteur, sauf `allowSelfApproval`, ni les personnes écartées par `excludeApprovers`) et reçoivent `approval-requested` ; ceux de départ peuvent toujours décider.

Une cible où d'autres transactions peuvent tenir des circuits pendant le passage (décisions, réaction qui annule plusieurs enregistrements, autre instance) ne doit pas **s'interbloquer** avec elles : soit elle ne tient qu'un circuit à la fois (`dotnet-react` : un circuit par transaction), soit elle n'attend jamais un circuit tenu ailleurs et le laisse au passage suivant (`spring-react` : `FOR UPDATE SKIP LOCKED`). Les relances se comptent par délai écoulé depuis l'ouverture de l'étape : un circuit laissé ainsi reçoit au passage suivant toutes celles qui sont dues, sans perte ni doublon. Il est recommandé qu'un circuit dont le traitement échoue n'empêche pas celui des autres (`dotnet-react` et `spring-react`, un circuit par transaction, les traitent tous, puis relèvent la première erreur ; le circuit en échec est laissé au passage suivant).

### Remplacements

Un circuit qui porte `delegation` (capacité `delegation/1`, [`conception-remplacements.md`](conception-remplacements.md)) admet qu'un approbateur absent soit remplacé. `src/execution/remplacements.js` tient les lignes (`_replacements`), `src/execution/workflow.js` décide qui est attendu et à quel titre (`titre`). Tests : `tests/remplacements.test.js`.

**Une ligne** : personne absente, remplaçant, premier et dernier jour (inclus, dans le fuseau de l'application), modules (`null` : tous). Elle ne se modifie ni ne se supprime ; on l'arrête. Rien n'en est recopié dans les circuits : tout se juge **à chaque requête**, si bien que les demandes déjà en attente au début de la période apparaissent chez le remplaçant, et le quittent à la fin ou à l'arrêt.

**Décider en remplacement.** L'utilisateur est attendu à une étape `pending` à la place d'un de ses approbateurs, la personne absente, si toutes ces conditions sont vraies :

1. le circuit porte `delegation`, et une ligne en cours du module nomme l'utilisateur remplaçant de cette personne ;
2. l'utilisateur n'est ni l'auteur (sauf `allowSelfApproval`), ni l'auteur déclaré d'une reprise, ni une personne d'`excludeApprovers` ;
3. si `delegation` exige un rôle, il le porte dans la session de la requête et la portée de ce rôle couvre l'enregistrement ;
4. la personne absente **pourrait encore décider elle-même** : rôle toujours porté, non écartée. Seule sa désignation propre compte : on ne remplace pas une personne à l'étape où elle-même n'est que remplaçante (pas de chaîne).

La personne absente garde ses tâches et peut décider ; le premier des deux l'emporte. Attendu à la même étape en son nom et en remplacement, l'utilisateur décide **en son nom**.

**Une seule décision par tour.** Qui a décidé une étape en remplacement n'en décide aucune autre du même circuit ouvert, à aucun titre ; qui a décidé en son nom n'en décide plus en remplacement. `canDecide` est alors faux, l'étape n'est pas dans ses tâches, l'accord est refusé (`403`) et `_allowed.unavailable` dit pourquoi. En parallèle, un accord en son nom vaut pour toutes ses étapes, un accord en remplacement pour une seule, la première.

**Lire.** Le remplaçant lit l'enregistrement tant qu'une étape l'y attend, comme tout approbateur, puis seulement ceux qu'il a décidés. `awaitingDecision`, les tâches, `canDecide` et les listes suivent la même règle.

**Trace.** L'étape décidée garde `onBehalfOf`, la personne absente, à côté de `by`, qui reste qui a décidé ; l'historique le porte sur `step` et sur la `transition` que cette décision franchit, refus compris.

**Déclarer et arrêter** : contrôles dans l'ordre de `declarer` (`403` avant `422`) ; codes dans [`contrat-api.md`](contrat-api.md), « Remplacements ».

**Prévenir.** Une demande ou une relance à un approbateur va aussi, avec le même modèle, à ceux qui peuvent décider à sa place, une seule fois par personne ; le corps est complété de « En remplacement de … ». `replacement-started` part une fois au remplaçant, à la déclaration si la période a commencé, sinon au premier passage du jour (avant les échéances), avec le nombre de demandes déjà en attente. `replacement-changed` prévient les deux personnes, sauf l'auteur du geste, d'une déclaration faite par un gestionnaire et de tout arrêt.

### Tâches — `GET /api/tasks`

Une tâche par étape `pending` dont l'utilisateur est approbateur, ou qu'il peut décider en remplacement (`onBehalfOf`, voir « Remplacements »), sur un enregistrement vivant ; `id` = `<circuit>.<rang de l'étape>` ; triées par ouverture de l'étape. `dueAt` : échéance de l'étape (ouverture + `timeout`, durée fixe : un mois vaut 30 jours, sans jours ouvrés), seulement si elle déclare un délai ; `late` : échéance atteinte à l'horloge de l'application (`false` sans délai) ; les mêmes `dueAt` et `late` sont servis sur l'étape `pending` de `_approval` (`echeanceDe`, `src/execution/workflow.js`) ; `screen` : l'écran d'une fonctionnalité de l'utilisateur qui affiche l'entité (voir « Écran d'un enregistrement ») ; `structure` : pour une entité cloisonnée, `{ id, _display }` de la structure au bout de `dataScope`, `null` si un maillon est vide, clé absente si un membre du chemin n'est pas lisible (`structureLisible`, `src/execution/moteur.js` : niveau du premier membre sur l'enregistrement, puis `suiteIllisible`), ajoutée après la pagination ([`conception-structure-des-taches.md`](conception-structure-des-taches.md)).

### Écran d'un enregistrement

Pour ouvrir un enregistrement (tâche, rangée d'une liste sans `screen`), parmi les écrans de l'entité (`entity` de l'écran) des fonctionnalités de l'utilisateur, on prend le premier selon le rang du modèle d'écran : `form` et `detail` 0, `masterDetail` 1, `wizard` 2, `list` 3, tous les autres (`dashboard`, `calendar`…) 4 ; à rang égal, l'ordre du modèle résolu (`workflow.js`, `rangEcran`). Le client web suit la même règle : un enregistrement existant ne s'ouvre dans un assistant que s'il n'y a pas de formulaire, jamais dans un calendrier.

### Historique — `GET /api/data/{module}/{Entité}/{id}/_history`

Garanti par la référence (chantier 18, étape 1 ; [`conception-documents.md`](conception-documents.md), décisions 1 et 2, section 4 ; `src/execution/historique.js`) et par `spring-react` depuis l'étape 2 (table `defar_historique`, [`cibles/spring-react.md`](cibles/spring-react.md), « Processus ») : son contrat de cible déclare `historique` et ses constats `history` sont rejoués au rang 3 ([`fabrication.md`](fabrication.md)). Une base `spring-react` plus ancienne reçoit, à la migration qui crée la table, les circuits déjà clos **reconstitués** : leurs entrées `step` et `closed` portent `source: "reconstitue"`, sans `created`, `transition` ni `values`, et la référence n'en écrit jamais (décision 13).

Toute entité qui a un **cycle de vie** (au moins un workflow) a un journal par enregistrement, **en ajout seul**, jamais purgé. Chaque entrée est écrite **dans la transaction de l'acte** : un acte refusé (`4xx`) n'y laisse rien. Elle **fige** la personne (`by: { login, label }`, `{ login: null, label: "Système" }` pour le système) et les libellés au moment de l'acte : renommer une transition, un état, un circuit ou une étape, ou changer le nom d'une personne, ne change pas ce qui est écrit. Une clôture porte le libellé de son circuit, car elle n'a pas toujours d'entrée d'étape du même tour (circuit annulé par une autre transition ou par une suppression, refus par qui n'était pas attendu).

| `kind` | Quand | Champs propres |
|---|---|---|
| `created` | création, par une personne ou le système | `roles` |
| `transition` | transition franchie, y compris par le dernier accord ou par le système | `transition`, `transitionLabel`, `from`, `fromLabel`, `to`, `toLabel`, `roles`, `values` |
| `step` | étape décidée (`approved`, `rejected`) ou passée (`skipped`) | `circuit`, `circuitLabel`, `run`, `step` (nom de l'étape, s'il existe), `rank` (à partir de 1), `stepLabel`, `openedAt`, `outcome`, `roles`, `values` |
| `closed` | circuit clos | `circuit`, `circuitLabel`, `run`, `outcome` (`approved`, `rejected`, `cancelled`), `closedBy` (la transition, `deleted` ou `update`), `roles` pour une suppression |
| `migrated` | état retiré par une mise à jour : écrite par la migration d'une cible, jamais par la référence ([`conception-mise-a-jour.md`](conception-mise-a-jour.md), M8) | `from`, `fromLabel`, `to`, `toLabel` |

Champs communs : `at`, `by`, `source` (`engine` ; `reconstitue` pour une entrée reconstituée par la migration d'une base `spring-react`, jamais à l'essai). `run` est l'identifiant du circuit ouvert (celui de `_approvals`) : il distingue les tours d'un même circuit quand une demande est soumise de nouveau. `round` le numérote à la lecture (`toursDe`, `src/execution/workflow.js`) : rang à partir de 1 parmi les circuits du même workflow et du même nom ouverts sur l'enregistrement, dans l'ordre de `_approvals`, clos compris ; il suit `run` dans les entrées `step` et `closed` et dans `_approval`, n'est jamais écrit dans `_history` et manque si le circuit n'est pas connu du moteur. `openedAt` est l'instant où l'étape est devenue attendue (ouverture du circuit, ou décision de l'étape précédente en séquence) ; une étape passée dès son ouverture (`when` fausse, aucun approbateur avec `onNoApprover: "skip"`) l'a pour `openedAt` et pour `at`, et elle est passée **par le système**. Les étapes encore en attente quand le circuit est clos par une autre transition, ou par une suppression, n'ont pas d'entrée (`cancelled` n'est pas une issue d'étape). `values` reprend, lues sur l'enregistrement, les valeurs des attributs exigés (`requires`) de la transition franchie, ou de la transition du circuit pour un accord ; une entrée sans attribut exigé n'en a pas.

**Rôle exercé** ([`conception-journal-probant.md`](conception-journal-probant.md), J7 ; `rolesExerces` et `rolesDesDecisions` de `src/execution/workflow.js`). `roles` est la liste des rôles de module au titre desquels la personne a agi, `{ name: "module:rôle", label }`, figée à l'acte et rangée par nom. Ils sont lus **avant** l'écriture, filtre et portée compris :

- **création** : ses rôles qui permettent de créer cet enregistrement (jugés sur l'enregistrement écrit), aussi pour une reprise de données ;
- **transition** : ceux que la transition cite, ou à défaut ceux qui permettent de modifier l'enregistrement ; si la personne refuse parce qu'une étape l'attend, ceux de sa décision ;
- **décision d'étape** : le rôle qui la désigne à cette étape (`approver`, et `escalateTo` après l'escalade) ; le dernier accord les donne aussi à la transition. En remplacement, ce sont ceux de la personne remplacée ;
- **suppression** : ceux qui la permettent, sur l'entrée `closed`, seule trace de cet acte.

`roles` manque pour un acte du système, pour une personne désignée par son nom ou par une règle, pour une clôture faite par une transition (qui porte déjà les siens), et dans les entrées écrites avant cette version.

**Ordre d'écriture**, celui du moteur :

- **création** : `created`, puis les circuits ouverts par l'état initial (étapes passées), puis une transition demandée par `?transition=` ;
- **accord qui ne termine pas le circuit** : `step approved` (en parallèle, une par étape de l'approbateur), puis les étapes suivantes passées ;
- **dernier accord** : `step approved` ; les étapes passées par l'avancée (en `parallel` `quorum: any`, les étapes restées en attente) ; `transition` ; `closed approved` ; actions `onComplete` ; ouverture des circuits suivants ;
- **refus** : `transition` de refus, avec son motif ; `step rejected` (les étapes où l'appelant était attendu) ; `closed rejected` ;
- **autre transition qui sort de l'état** : `transition`, puis `closed cancelled` ;
- **suppression** : `closed cancelled`, `closedBy: "deleted"`.

L'ordre de lecture est l'ordre d'insertion (à l'essai, l'horloge est figée et tous les `at` sont égaux). Les relances et l'escalade n'y entrent pas.

**Lecture** (décision 2) : permise à qui lit l'enregistrement, par la même règle que la fiche (`404` sinon, `403` sans aucun droit sur l'entité), portée et ancien approbateur compris ; il n'y a pas de droit propre à l'historique. Une entité sans cycle de vie : `404`. Les valeurs sont filtrées comme dans la fiche (membre caché ou au niveau `none` : omis ; `values` disparaît s'il ne reste rien) ; une valeur qui désigne un enregistrement lié est servie comme le lien de la fiche, `{ id, _display }`, jamais avec les membres de la cible, même si la cible a été supprimée depuis (la fiche sert aussi ce lien), et une plusieurs-plusieurs ne garde que les cibles vivantes et visibles. Réponse `{ items, page, size, total }`, le plus ancien d'abord ; `page` à partir de 1, `size` 50 par défaut, 200 au plus. `order=desc` inverse exactement l'ordre d'insertion avant la pagination ; `kind` (liste séparée par des virgules parmi `created`, `transition`, `step`, `closed`) filtre avant la pagination, et `total` compte les entrées retenues ; une valeur inconnue de l'un ou de l'autre est refusée en `400` (`bad-request`) avant le contrôle d'accès (`parametresDeLecture`, `src/execution/historique.js`). Une fois l'enregistrement supprimé, l'historique n'est plus lisible (`404`) ; l'essai l'observe encore (`POST /api/essai/observer` avec `history: true`, sans contrôle de droits ; les liens y sont `{ id, key, _display }`, comme dans `values`).

### Journal des modifications — `GET /api/data/{module}/{Entité}/{id}/_changes`

Conception : [`conception-journal-probant.md`](conception-journal-probant.md) (J1 à J9). Exécuté par la référence (`src/execution/journal.js`, table `_changes`) et par `spring-react` (`defar_modification`). Une entité est **suivie** si elle déclare `behaviors.history: true`, ou si elle est contenue dans une entité suivie (composition, à toute profondeur : la résolution étend le comportement). Sans entité suivie, rien n'est écrit et les routes n'existent pas (`404`).

**Écriture**, en ajout seul, dans la transaction de l'écriture : une écriture refusée ou annulée n'y laisse rien.

| Écriture | Entrée |
|---|---|
| Création | `created`, sans valeurs : la fiche les dit, et la première modification donne celles d'avant |
| Modification | `updated`, avec les seules valeurs changées ; aucune entrée si rien ne change |
| Transition, décision d'étape, `assign`, `produce` | `updated` avec `transition`, si elles changent autre chose que l'état ; l'état seul n'y est pas répété, l'historique le dit |
| Suppression | `deleted` ; avec les dernières valeurs (`before` seul) si l'entité n'a pas la suppression logique |
| Ligne d'une composition | sa propre entrée, après celle de l'enregistrement qui la contient, avec `parent` |
| Reprise de données | une entrée par ligne écrite, `source: "import"`, avec la reprise et le lot |
| Réaction d'un abonnement | au nom du système, `source: "reaction"`, avec l'abonnement |
| Export d'un tableau | `exported`, sans enregistrement : écran, format, nombre de lignes, attributs filtrés sans leurs valeurs, `search: true` si une recherche était posée (jamais son texte) |

Rien n'est écrit pendant un chargement (jeu d'essai, données de référence, `given`) ni par la mise à jour de la base d'une version à la suivante.

**Valeurs.** Figées au moment de l'acte : un lien garde l'identifiant et le libellé d'alors, une liste de liens tous les siens, un fichier son nom et l'empreinte SHA-256 de ses octets, jamais son contenu. Un attribut `historyValues: false`, caché ou `renderOnly` n'a que `concealed: true` : on sait qu'il a changé, sans les textes. La clé et le libellé de l'enregistrement sont tus (`null`) s'ils donneraient à lire une telle valeur. Les attributs calculés et les compositions n'ont pas de valeur au journal.

**Auteur et rôles.** `by` et `roles` suivent les règles de l'historique (« Rôle exercé »), `onBehalfOf` aussi.

**Lecture.** Il faut lire l'enregistrement **et** avoir un rôle qui porte `history: true` sur l'entité ; sinon `404`, puis `403`. Les valeurs sont filtrées comme dans la fiche : un attribut au niveau `none` est omis, et l'entrée d'une ligne aussi quand sa composition l'est. `GET /api/data/{module}/{Entité}/_changes?kind=deleted,exported` rend les suppressions et les exports de l'entité aux seuls rôles qui ont ce droit **sans filtre et sur toutes les structures** : on ne sait plus à qui aurait été visible un enregistrement disparu.

**Refus d'accès.** `spring-react` écrit une ligne au journal technique pour chaque `403` d'une personne connectée ; rien n'entre en base ([`cibles/spring-react.md`](cibles/spring-react.md), « Journal des modifications »).

## Documents

Garanti par la référence depuis l'étape 4 du chantier des documents ([`conception-documents.md`](conception-documents.md), décisions 6 à 9, section 6 ; `src/execution/documents.js`, couche PDF `src/pdf/`) ; `spring-react` depuis l'étape 5 (`defar.socle.processus.Documents`, couche PDF `defar.socle.documents.Pdf` sur PDFBox ; [`cibles/spring-react.md`](cibles/spring-react.md), « Documents d'un enregistrement »). Vocabulaire : [`metamodele.md`](metamodele.md), « Documents d'un enregistrement » ; routes : [`contrat-api.md`](contrat-api.md), « Documents ».

**Valeurs canoniques** (`defar-document-valeurs/1`, seules comparées entre les moteurs, jamais les octets du PDF ; vecteurs `tests/vecteurs/documents.json`) : `{ format, document, template (empreinte du gabarit), record, definitive, producedAt, fields }`, où `fields` donne, pour chaque champ lié et chaque champ de `blank`, sa valeur :

- texte : mis en forme comme dans une notification (`formater` : dates `jj/mm/aaaa`, instants dans le fuseau de l'application, nombres à la française avec l'espace fine insécable U+202F, libellé d'une énumération, `_display` d'une relation), mais **selon le type du membre** : seul un attribut `date` est mis en forme comme une date et seul un `datetime` comme un instant ; un attribut texte qui ressemble à une date (« 2027-01-15 ») reste tel quel ; puis normalisé NFC, retours à la ligne en `\n` ; un texte vide vaut `null` ;
- case à cocher : `true`, `false` ou `null` ; liste, liste déroulante ou boutons radio : `options[code]`, sinon le code ;
- bouton rempli par une image : `{ "image": "<sha256 des octets>" }`, ou `null` ;
- `step` : l'entrée `step` de l'historique pour cette étape dans le **dernier tour** du circuit (dernière ligne de `_approvals` de l'enregistrement pour ce circuit, puis l'entrée de même `run`) ; `by` : le libellé figé à l'historique, `onBehalfOf` : celui de la personne remplacée, `null` si la décision a été prise en son propre nom, `at` : l'instant mis en forme, `outcome` : « Accord », « Refus » ou « Étape passée » ; étape non décidée dans ce tour : `null` ;
- `transition` : la dernière entrée `transition` de cet identifiant ; jamais franchie : `null` ;
- signature (`show: "signature"`) : `{ "image": "<sha256>" | null, "by": "<login>" }` — l'image du spécimen de la personne consignée, lue au moment du rendu dans le registre du document (ligne dont le titulaire est l'enregistrement utilisateur de ce login) ; `image: null` sans spécimen ; `null` si l'acte n'a pas eu lieu ;
- `status` : « Document définitif » ou « Document non définitif » ; `verification` : le code, ou `null` à la demande ; champ de `blank` : `null`.

Un chemin `value` suit des relations vers-un, et finit sur un attribut ou une relation vers-un (jamais sur une relation vers plusieurs : rien n'y serait lu) ; à la demande, une cible que le demandeur ne voit pas (règle 9b du cloisonnement) rend la suite du chemin vide, le lien lui-même restant montré comme dans la fiche.

**Rendu.** Le gabarit (ressource reçue avec le modèle) est rempli champ par champ (police du projet, à défaut DejaVu Sans embarquée en sous-ensemble), tous les champs passent en lecture seule, les valeurs canoniques sont jointes au PDF sous `valeurs.json`, et un document à la demande porte la mention « Document non définitif » au bas de chaque page. Les dates du PDF sont l'instant de production et l'aléa de la bibliothèque est fixé par les valeurs : deux rendus des mêmes valeurs donnent les mêmes octets dans la référence, ce qu'aucune cible n'a à reproduire. Le moteur est synchrone, la bibliothèque PDF asynchrone : elle tourne dans un travailleur que le moteur attend (`src/pdf/pont.js`). Le rendu échoue (`422`, « ne peut pas être produit ») sur un caractère d'un texte, de l'option choisie d'une liste déroulante, des options d'une liste ou de la mention que la police ne dessine pas, fins de ligne exceptées (« la police du document ne dessine pas « ŋ » (champ « reference ») ») : pdf-lib dessinerait un glyphe vide sans rien dire, PDFBox refuse ; les deux moteurs refusent avec ce message (vecteurs « rendus » de `tests/vecteurs/documents.json`). De même pour une police dont la licence inscrite (`fsType`) interdit l'embarquement ; une licence qui n'interdit que le sous-ensemble fait embarquer la police entière.

**À la demande** — `GET /api/data/{module}/{Entité}/{id}/_documents/{nom}` :

1. document inconnu de l'entité : `404` ;
2. enregistrement non visible : `404` (`403` sans aucun droit sur l'entité), comme la fiche ;
3. aucun des rôles qui voient l'enregistrement (filtre et portée, après `for`) ne cite le document dans sa rubrique `documents` : `403` ; l'accès d'approbateur ne compte pas ;
4. sinon le PDF, `application/pdf`, nom `<nom>.pdf`, valeurs calculées pour ce demandeur, `definitive: false`, sans code ; rien n'est conservé. `?format=values` rend les valeurs canoniques en JSON (`format` inconnu : `400`, contrôlé avant les étapes 1 à 3, sans rien rendre).

`_allowed.documents` de la fiche liste les noms des documents que la session peut ainsi obtenir ; il n'apparaît que sur une entité qui a des documents. Un échec de rendu rend `422` (`errors: [{ path: "<nom>", code: "document", message }]`).

**Lignes répétées** (`rows`, capacité `documentRows/1`) : les lignes de la composition se lisent une fois, comme le système, dans l'ordre où la fiche les rend. Chaque champ d'une rangée se lit depuis la ligne de son rang ; une rangée sans ligne donne `null`. La liste a plus de lignes que de rangées : `422`, `{ path: "<composition>", code: "document", message: "« libellé » ne peut pas être produit : « Lignes » compte 12 lignes, le gabarit en contient 10 au plus" }`, à la demande comme pour `produce`, dont la transition échoue.

**Figé** — action `produce` d'une transition (`business-lifecycle` 2.4.0) : dans la transaction, à sa place parmi les actions `onComplete`, le document est calculé comme le système (`definitive: true`), son code de vérification est tiré de l'identifiant du fichier et de l'empreinte des valeurs sans code (douze caractères de l'alphabet de Crockford, `XXXX-XXXX-XXXX`), puis le PDF est déposé dans les fichiers (nom `<nom>.pdf`, déposant `null`, marque `produced { document, record, sha256, code }`) et devient la valeur de l'attribut `attachTo`. Il se lit ensuite comme tout fichier, avec les droits de cet attribut. Un échec de rendu fait échouer la transition (`422`, `errors[0].code: "document"`, chemin `attachTo`) : rien n'est écrit, ni fichier, ni état, ni historique.

**Vérification d'un code** — `GET /api/documents/verification/{code}`, ouverte à tout utilisateur connecté : le code est normalisé (casse, tirets et espaces ignorés, `O` lu `0`, `I` et `L` lus `1`) ; inconnu ou mal formé : `404` ; sinon `{ document, label, producedAt, sha256 }`, plus `record: { id, label }` si l'utilisateur lit l'enregistrement. Elle dit qu'un document a été produit par l'application avec ces octets, rien de plus : ce n'est pas une signature.

**Spécimens de signature** (`renderOnly`) : dès qu'un fichier devient la valeur d'un attribut `renderOnly` (écriture, chargement d'un jeu de données), il reçoit la marque `specimen`, qui ne s'enlève jamais. Seul un fichier que la personne vient de déposer le devient : un fichier refusé comme « fichier inconnu » (`422`, `format`) s'il est un document figé (marque `produced`), s'il a été déposé par une autre personne (le système et le chargement du jeu d'essai mis à part) ou s'il est déjà la valeur d'un autre attribut d'un enregistrement vivant (sans quoi une écriture retirerait à ses lecteurs un fichier qu'ils lisent). Une validation à blanc ou une condition d'affichage (`POST /api/screens/…/conditions`) ne pose jamais la marque : le brouillon ignore les attributs `renderOnly`. Quand une mise à jour du modèle rend un attribut `renderOnly`, la migration d'une cible à base marque les fichiers qu'il porte déjà ; un attribut `renderOnly` ne fait jamais lire un fichier à ses lecteurs. Un fichier marqué n'est servi à personne (`GET /api/files/{id}` : `404`, déposant et titulaire compris, même après le remplacement du spécimen) et ne peut pas devenir la valeur d'un attribut `file` ou `image` ordinaire (`422`, `format`, « fichier inconnu »), qui le servirait à ses lecteurs ou le placerait dans un bouton de document. La fiche présente l'attribut par `{ name, size, contentType }`, sans identifiant ; le spécimen n'est lu que par le rendu. Une cible à base porte cette marque sur la ligne du fichier. Un modèle qui porte `renderOnly` ou `produce` sans la capacité `documents/1` est refusé au démarrage.

**Mode essai et scénarios** : `POST /api/essai/observer` accepte `document: { name, produced? }` (valeurs canoniques calculées comme le système, ou lues dans le `valeurs.json` du document figé) ; le constat `document` d'un scénario s'y appuie ([`scenarios.md`](scenarios.md), « Documents »).

## Références séquentielles

Garanti par la référence et par `spring-react` depuis l'étape 8 du chantier des documents ([`conception-documents.md`](conception-documents.md), section 5 ; `src/execution/numerotation.js` et `src/numerotation.js`, `defar.socle.moteur.Numerotation` ; vecteurs `tests/vecteurs/numerotation.json`, rejoués par les deux moteurs). Vocabulaire : [`metamodele.md`](metamodele.md), « Références séquentielles ».

- **Compteur** : un par attribut numéroté et par période, désigné par `module:Entité.attribut` et la période (`"2027"`, `"2027-03"`, ou `""` pour la période unique). Il vaut le dernier rang attribué. La référence le garde dans le magasin (`compteurs`, clé `module:Entité.attribut|période`), restauré à l'annulation de la transaction comme le reste ; une cible à base le garde dans une table (`spring-react` : `defar_compteur`, voir [`cibles/spring-react.md`](cibles/spring-react.md), « Références séquentielles »).
- **Attribution** : dans la transaction de l'acte, la période est celle de l'horloge de l'application dans son fuseau (`locale.timezone`) ; le compteur de cette période avance d'un (1 s'il n'existe pas) et le numéro est rendu au format (`{n:k}` complété par des zéros, jamais tronqué). Une transaction annulée (refus de validation, validation à blanc, échec d'une autre action, `rollback` d'un scénario) ne consomme aucun numéro ; deux attributions concurrentes se suivent (n, puis n + 1). Un numéro attribué n'est jamais réutilisé : un enregistrement supprimé laisse un numéro inutilisé.
- **Quand** : par l'action `assign` d'une transition, à sa place parmi les actions `onComplete`, et seulement si l'attribut est vide (une nouvelle soumission après un refus garde le numéro) ; sinon, à la création par l'API (`POST`), si aucune action `assign` d'un workflow de l'entité ne cite l'attribut.
- **Écriture** : l'attribut est en lecture seule ; une valeur reçue par l'API est refusée comme pour tout attribut en lecture seule (`403`, `attribute-not-writable`, « « Numéro de sortie » ne se saisit pas » à la création, « … ne se modifie pas » quand elle change un numéro), validation à blanc comprise, **y compris pour une ligne de composition** (l'enfant est écrit au nom du système, mais la valeur vient du client). Une écriture interne (réaction d'abonnement, API déclarée, partie à implémenter) est refusée de même : seuls le moteur (numérotation à la création, action `assign`) et le chargement de données écrivent un numéro, si bien qu'un numéro attribué n'est jamais remplacé.
- **Chargement** (jeu d'essai, données de référence, `given`) : aucun numéro n'est attribué ; un numéro chargé est **relu** au format, strictement (le rendu de la période et du rang relus doit redonner exactement la valeur : pas de zéro de trop ni de moins, mois de 01 à 12, rang ≥ 1 et au plus 2^53 - 1, borne commune des deux moteurs, chiffres ASCII, texte littéral à la casse près). S'il est relu, le compteur de sa période est porté à `max(compteur, rang)` ; sinon rien n'avance. Sans cela, l'unicité d'office ferait échouer la première attribution après une ligne chargée. La réinitialisation de l'essai remet les compteurs à zéro avant de charger.
- **Changement de format** : il ne change que le rendu des numéros futurs ; une période différente fait partir de nouveaux compteurs (la migration d'une cible à base le dit). Un attribut existant qui devient numéroté garde ses valeurs ; une cible à base porte au démarrage chaque compteur au plus grand numéro déjà en base qui suit le format, pour ne jamais redonner un numéro (`spring-react` : `CompteursAuDemarrage`).
- Un modèle qui porte `sequence` sans la capacité `sequences/1` est refusé au démarrage, de même qu'un format invalide.

## Reprise de données

Garanti par la référence depuis l'étape 2 du chantier de la reprise ([`conception-reprise.md`](conception-reprise.md), sections 0, 7, 8 et 9 ; `src/execution/reprise.js`, lecteurs `src/tableur/`) ; `spring-react` à son étape 3 (il ne déclare pas encore `import/1` et refuse donc un modèle qui la requiert). Vocabulaire : [`metamodele.md`](metamodele.md), « Reprise de données » ; routes : [`contrat-api.md`](contrat-api.md), « Reprise de données ».

- **Contrôles d'accès, dans l'ordre** : reprise connue (`404`) ; un rôle de la session la cite dans sa rubrique `imports` (`403 forbidden`) ; un rôle de la session, sans `for`, de portée `all` (ou sans portée) et sans `filter` sur l'entité, a `write` avec création (et modification pour `onExisting: "update"`), puis chaque membre repris, hors membre d'état cité par `states`, membre `readOnly` et référence séquentielle, est en écriture pour la session (`403`) ; fenêtre ouverte (`409 import-closed`). Le journal des lots reste lisible fenêtre fermée. À l'essai, la fenêtre se ferme par `importClosed: true` de `POST /api/essai/reinitialiser` ; `GET /api/imports` la sert sous `window` (`{ open, until, reason }`, la référence n'ayant ni fin ni motif), avec, pour chaque reprise, ses colonnes attendues et ses exemptions. Une cible à base refuse un second contrôle ou une seconde application concurrents de la même reprise (`409 import-busy`, verrou sans attente) ; la référence traite une requête à la fois.
- **Fichier** : reçu en `multipart/form-data` (champ `file`), au plus 10 Mio (`413 too-large`) ; jamais écrit sur disque, seule son empreinte SHA-256 et sa taille sont gardées. Une erreur de lot (fichier illisible, encodage, colonne absente…) répond `422` sans rien journaliser.
- **Contrôle à blanc** (`POST …/check`) : chaque ligne est jugée dans une transaction **annulée** (magasin, compteurs et numéros compris), par les règles d'une écriture et celles de la reprise ([`metamodele.md`](metamodele.md), « Reprise de données », « Jugement d'une ligne ») ; l'unicité se juge par un index des valeurs du lot et du magasin (`unicite` de `valider`), les relations entre lignes du même lot sont résolues par la clé métier, une ligne en cycle est refusée (`cycle`). Le lot, `checked`, est journalisé **hors** de la transaction (table `_imports`) avec l'opérateur, l'empreinte et la taille du fichier, l'empreinte du modèle résolu (forme canonique), celle de la déclaration de la reprise, et le **plan** : par ligne, son issue, l'enregistrement visé et sa version, et son empreinte `plan.sha256`. Réponse `201` même avec des refus.
- **Application** (`POST …/runs/{id}/apply`, même fichier, champ `plan`) : refusée si le lot n'est pas à l'opérateur (`403 import-not-yours`), déjà appliqué (`409 import-applied`), si le fichier diffère (`409 import-file-changed`), si le modèle ou la déclaration ont changé ou si le lot a été rejeté (`409 import-stale`), s'il a des lignes refusées (`409 import-has-rejections`), si le plan envoyé n'est pas celui du lot (`409 import-plan-changed`). Sinon le lot est **rejugé** dans une transaction : une ligne refusée au rejeu donne `422 import-rejected` (les lignes refusées en `errors`), un plan rejugé différent `409 import-plan-changed` (`errors` : `{ line, planned, outcome }`) ; dans ces deux cas rien n'est écrit et le lot est journalisé `rejected` hors de la transaction. Sinon tout est écrit d'un bloc et le lot passe `applied` dans la même transaction.
- **Écritures** : créations et modifications sans action de transition, sans événement, sans notification et sans appel sortant ; un état admis est écrit tel quel. Marque `_import` (table `_import_marks`, clé `module:Entité|id` : reprise, lot, issue, instant, opérateur), servie sur la fiche de l'enregistrement (pas dans les listes) ; `_audit` à l'opérateur ; historique ouvert par une entrée `created` de source `import` (`import`, `importLabel`, `run`, état atteint). Un numéro séquentiel vide est attribué ; un numéro repris avance le compteur de sa période. Un circuit d'un état d'attente s'ouvre (`openCircuits`) avec l'opérateur pour ouvreur et l'auteur déclaré écarté des approbateurs ; une ligne dont le circuit n'aurait aucun approbateur (`circuit-sans-approbateur`) ou se franchirait d'office (`circuit-franchi`) est refusée.
- **Reprise répétée** : une ligne dont les valeurs reprises sont égales à l'enregistrement (cellule vide comparée au défaut, numéro vide au numéro attribué) est `unchanged` ; avec `update`, un enregistrement écrit par cette reprise et inchangé depuis (version de la marque) est modifié, sinon `modifie-depuis` ; un enregistrement saisi dans l'application, `existe`.
- **Confidentialité** : aucun message, compte rendu ou journal ne cite la valeur d'une cellule ; le compte rendu (`GET …/report`, CSV en UTF-8 avec marque d'ordre des octets, séparateur `;`) donne ligne, issue, nature, colonne, chemin, code et message fixe.

## Actions

Actions en phrases ([`conception-actions-metier.md`](conception-actions-metier.md), DA-52 ; `src/execution/actions.js`). Exécutées par la référence et par `spring-react` ([`cibles/spring-react.md`](cibles/spring-react.md), « Actions métier »).

- **Quand.** Une action lancée par une transition (`run`) ou par un abonnement `blocking` s'exécute **dans la transaction** de l'acte, à sa place parmi les autres actions de la transition. Lancée par un abonnement ordinaire, elle s'exécute à la livraison, dans la transaction de cette réaction ; un échec est consigné comme pour toute réaction.
- **Fiche de départ.** Celle de la transition ou de l'événement. Une action qui la modifie pendant sa transition écrit dans cette transition : une seule version, un seul événement `updated`. Elle ne peut alors ni la faire avancer, ni la supprimer. Une action partie d'une suppression lit encore la fiche supprimée.
- **Étapes**, dans l'ordre. Les fiches qu'une étape vise sont relevées avant qu'elle écrive ; l'ordre est celui de leur création. `find` refuse s'il trouve plusieurs fiches, en disant combien. `upward` cherche pour la structure donnée, puis pour celle du dessus, jusqu'à la racine, et s'arrête à la première qui a une réponse ; une structure vide ne trouve rien.
- **Écritures** : par les mêmes chemins qu'une personne (contrôles, calculs, numéros, historique, journal des modifications, événements), sans ses droits.
- **Refus.** `409`, `action-refused` : rien n'est enregistré, l'acte qui a lancé l'action non plus. Le message est celui de l'analyste, ou « « Engager le budget » n'a pas pu se faire : … » avec le message du contrôle qui a refusé. Il ne cite jamais la valeur d'une fiche que la personne ne lirait pas.
- **Bornes** : 1 000 fiches touchées (`FICHES_MAX`), lignes comprises, et 20 actions en chaîne (`ACTIONS_EN_CHAINE_MAX`), comptées pour tout ce qu'un même lancement entraîne dans sa transaction ; au-delà, refus.
- **Trace.** Dans `_history`, l'entrée porte la personne dont le geste a lancé l'action et, en plus, `action` et `actionLabel`, figés. Dans `_changes`, `source` vaut `action`, avec les mêmes champs. Lancée après coup, l'action est au nom du système.

- **Deux personnes en même temps** (à reproduire par toute cible qui traite plusieurs requêtes à la fois). Une action juge l'état réel au moment d'écrire : la fiche de départ et celles que `find` a trouvées ne peuvent plus changer jusqu'à la fin de l'acte. Si une autre personne les a changées entre-temps, l'acte entier est rejoué sur les données à jour ; si cela dure, `409`, `conflict`, et rien n'est enregistré. Un budget contrôlé par une action n'est donc jamais dépassé. La référence traite une requête à la fois et n'a rien à faire ; la preuve est dans `spring-react` (`ActionsSimultaneesTest`).
- **Rejouer un échec.** Une action lancée après coup qui échoue est consignée comme toute réaction. En production, l'exploitant peut demander qu'elle soit rejouée, une fois la cause corrigée ; rien n'est rejoué tout seul.

## Événements

Garanti :

- **Émission**, dans la transaction de l'action : par une action `emit` d'une transition, par le cycle de vie (`created` après validation d'une création ; `updated` après une modification, un franchissement ou un accord avec valeurs, filtré par `lifecycle.fields` si présent ; `deleted` après suppression), par un minuteur (« Minuteurs »), par le résultat d'un appel sortant (« Appels sortants »), ou par un tiers (`POST /api/essai/evenement` à l'essai). Un événement sans entité (`entity: null`, minuteur sans `forEach`) a `record` à `null`. Les écritures internes (réactions, enfants de compositions) émettent aussi ; un chargement de données n'émet rien.
- **Charge utile** : chaque champ `from` est lu par son chemin sur l'enregistrement ; un enregistrement y figure par sa **clé métier**, à défaut son identifiant ; un champ sans `from`, ou un chemin interrompu, vaut `null`. L'événement porte `event`, `version` (1 par défaut), `entity`, `record` (identifiant), `payload`, `at`.
- **Livraison après la transaction.** Les événements ne sont livrés qu'une fois l'action enregistrée ; si l'action échoue, ils n'existent pas. La livraison traite les événements dans l'ordre d'émission, jusqu'à épuisement (une réaction peut en émettre d'autres), bornée par la **profondeur** (ci-dessous). Une cible où plusieurs livreurs peuvent travailler à la fois (appels simultanés, plusieurs instances, reprise périodique) n'en laisse travailler qu'**un à la fois** : un livreur ne livre jamais un événement pendant qu'un précédent est en cours de livraison ailleurs. Une cible qui livre après la validation de l'action, dans une transaction à part, **reprend** une livraison tuée par une erreur transitoire de sa base (interblocage, échec de sérialisation, connexion perdue : rien n'en a été validé) ; si elle échoue encore, l'action reste acquise et **sa réponse n'en dépend pas** (jamais de `500` pour une action enregistrée), et l'événement reste à livrer : au prochain appel qui livre, ou à la reprise périodique.
- **Réactions** : pour chaque abonnement à l'événement, dans l'ordre du modèle, chacune **dans sa propre transaction** : `when` évalué sur la charge utile ; puis `notify` (destinataires : rôle de module, ou expression sur la charge utile), `create` (valeurs évaluées sur la charge utile, une relation donnée par clé métier ou identifiant, création par le système avec validation), `callApi` (API déclarée `create`, `update` ou `transition` sur `record`, ou `custom`), `callService` (mise en file d'un appel sortant, voir « Appels sortants »), `transition` (la transition nommée, franchie **par le système** sur `record` comme une action interne : mêmes contrôles d'état et de garde, droits non vérifiés, `system: true` admis ; un événement sans enregistrement fait échouer la réaction), ou la partie à implémenter. **L'échec d'une réaction annule ses seules écritures**, est consigné (`subscription`, `event`, `eventId`, `at`, `code`, `message`, `errors`) et n'empêche ni les autres réactions ni l'action d'origine ; l'événement est tenu pour livré.

- **Garantie de livraison, en résumé** (consolidation du 15 décembre 2026, lot L0 de [`feuille-de-route.md`](feuille-de-route.md) ; récapitule ce qui précède sans rien y ajouter). Un événement est livré **au plus une fois quant à ses effets en base** : la marque « livré » et les écritures de ses réactions sont validées ensemble, ou rien ne l'est (`spring-react` : une transaction par événement, un point de reprise par réaction, `defar.socle.processus.Evenements`) ; et **au moins une fois** tant que l'action d'origine est acquise : une livraison annulée par une erreur transitoire est reprise. Les seuls effets hors de la base sont les appels sortants, mis en file par la réaction puis envoyés **au moins une fois** avec leur clé d'idempotence (« Appels sortants ») : un service qui ignore `Idempotency-Key` peut recevoir un appel en double. Une réaction en échec ne se rejoue pas d'elle-même : son échec est consigné et l'événement est tenu pour livré ; dans `spring-react`, l'exploitant peut demander qu'elle soit rejouée (`exploitation/rejouer.sh`). Cette garantie est **qualifiée par des tests de panne** (DA-11, 22 décembre 2026, `PannesDeLivraisonTest` de `spring-react`) : application arrêtée net dans un vrai processus après la validation de l'action, puis au milieu d'une réaction ; connexion fermée par la base pendant une réaction, une fois puis deux ; confirmation d'une livraison perdue alors que la base l'a validée ; deux instances qui reprennent ensemble ; application tuée pendant un appel sortant, qui repart avec la même clé. Hors de ces tests : une panne du disque ou de la réplication de PostgreSQL, dont la durabilité est celle que l'exploitant configure.
- **Profondeur.** Chaque événement porte une profondeur : 0 pour un événement émis par une action d'un utilisateur, par un minuteur ou par `POST /api/essai/evenement` ; profondeur de l'événement livré + 1 pour ce qu'émet une réaction (création, API, transition…). Un appel sortant garde la profondeur de l'événement qui l'a mis en file ; ses événements `onSuccess` et `onFailure` prennent cette profondeur + 1. Un événement de profondeur **supérieure à 32** n'est pas livré : il est tenu pour livré et consigné comme échec (`code: chaine-trop-longue`, `subscription: null`, `event`, `eventId`), en production comme à l'essai. Cette borne remplace l'ancienne limite de 500 événements par appel : un minuteur `forEach` peut émettre 10 000 événements sans boucle, et une boucle « événement → `callService` → `onSuccess` → même événement » s'arrête aussi en production.
- **Livraison bornée en production.** En production, une requête d'écriture ne livre pas toute la file avant de répondre : elle livre les événements de **sa** transaction et leurs descendants, et avant chacun les événements en attente plus anciens **du même enregistrement** ; le reste (reliquat d'un passage de minuteur, par exemple) est livré par la reprise périodique ou un livreur en arrière-plan. L'ordre garanti des événements est donc l'ordre **par enregistrement** (celui que promet `orderedByEntity`), pas un ordre total. À l'essai, rien ne change : tout est livré avant la réponse (« Passage à l'essai »).
- **Erreurs transitoires de la base.** La liste est fermée, la même sur toutes les cibles : SQLSTATE `40001` (échec de sérialisation), `40P01` (interblocage), toute la classe `08` (connexion), `57P01` (arrêt de l'administrateur). Une erreur de cette liste annule la transaction en cours (livraison, minuteur, issue d'un appel) et le travail est repris tel quel plus tard ; toute autre erreur est un échec consigné. La référence, en mémoire, n'en a aucune.

**Propre à la référence** : la livraison est **synchrone**, dans le même appel, avant la réponse HTTP. Les scénarios lisent les événements, notifications et échecs juste après chaque étape : une cible qui livre de façon asynchrone doit, en mode essai, avoir fini de livrer avant de répondre (ou avant que les journaux `/api/essai/…` soient lus). Les options `delivery` (`retries`, `deadLetter`, `orderedByEntity`) et `external` ne changent rien dans la référence (pas de transport, pas de nouvelle tentative).

## Minuteurs

Un minuteur (`modele.timers`, [`modele-resolu.md`](modele-resolu.md)) émet un événement selon une périodicité ; avec `forEach`, un événement par enregistrement retenu par une règle de filtre. `src/execution/minuteurs.js`.

### Échéances (garanti, `tests/vecteurs/minuteurs.json`)

- `daily` (`at`), `weekly` (`day` 1 = lundi … 7, `at`), `monthly` (`day` 1 à 28, ou -1 pour le dernier jour du mois, `at`) : heures **locales**, dans le fuseau de l'application, comme « aujourd'hui ».
- **Changement d'heure** : une heure qui n'existe pas (avance) est décalée de la durée du saut (Paris, 28 mars 2027 : `02:30` → `03:30` heure d'été, soit 01:30 UTC) ; une heure qui existe deux fois (recul) ne compte qu'à sa **première** occurrence. C'est la résolution indulgente de `java.time` (`ZonedDateTime.of`) et de NodaTime (`LenientResolver`).
- `interval` (`every`, de `PT5M` à `PT12H`) : multiples de l'intervalle depuis le 1er janvier 1970 à 00:00 UTC, indépendants du fuseau (à Kolkata, `PT1H` tombe à la demi-heure locale).
- **Dernière échéance** à un instant : la plus grande échéance inférieure ou égale à l'instant (un instant égal à une échéance la compte comme passée). **Prochaine** : la première strictement postérieure.

### État et passage (garanti)

Une ligne par minuteur (`_timers` ; `defar_minuteur` dans les socles) : `fingerprint` (empreinte de la définition résolue), `last` (dernière échéance traitée), `runs` (nombre d'exécutions).

- **Initialisation**, au démarrage (`installer`) et à la réinitialisation de l'essai, hors du passage : pour chaque minuteur sans ligne, `last` = dernière échéance à maintenant, `runs` = 0, **sans exécution** (`INSERT … ON CONFLICT DO NOTHING` dans un socle). Un minuteur ajouté à une application en service ne rattrape pas le passé.
- **Passage**, pour chaque minuteur, dans **sa propre transaction** (un socle relit la ligne `FOR UPDATE SKIP LOCKED` et passe au suivant si une autre instance la tient) :
  1. pas de ligne : initialisation, sans exécution ;
  2. `due` = dernière échéance à maintenant ;
  3. empreinte de la ligne différente de celle du modèle (périodicité, événement, `forEach` ou fuseau d'une heure locale changés ; [`modele-resolu.md`](modele-resolu.md), « Minuteurs ») : `fingerprint` et `last := due`, **sans exécution** ;
  4. `due <= last` : rien — le passage ne fait **jamais reculer** `last` ;
  5. sinon **une** exécution, `last := due`, `runs + 1` : les échéances manquées (arrêt, horloge d'essai avancée de plusieurs jours) sont **fusionnées** en une exécution.
- **Exécution**, à l'instant du passage (pas à l'échéance traitée) : sans `forEach`, un événement, `record` à `null`, chaque champ déclaré de la charge utile à `null` ; avec `forEach`, les enregistrements vivants de l'entité qui satisfont la règle, lus **sans droits**, au plus 10 000 (au-delà : échec `trop-d-enregistrements`, rien n'est émis), puis un événement par enregistrement, `record` = son identifiant, charge utile tirée par les `from` comme pour un `emit` de transition. Profondeur 0. L'ordre des émissions n'est pas garanti. Les événements sont écrits dans la transaction qui avance `last` : une échéance produit ses événements exactement une fois.
- **Échec** : l'exécution se fait derrière un point de reprise. Une erreur transitoire de la base (« Événements ») annule tout, l'échéance sera reprise au passage suivant. Toute autre erreur (évaluation impossible, partie à implémenter absente en production, plus de 10 000 enregistrements) annule les seules écritures de l'exécution, consigne l'échec (`{ timer, at, code, message, errors }`, `subscription`, `event` et `eventId` à `null` ; code `internal` pour une erreur inattendue, comme pour une réaction) et **avance quand même** `last` et `runs` : l'échéance est consommée une fois. Un minuteur en échec n'empêche jamais les autres.

**Écart de réalisation** : la conception (section 7.4) dit « avance de `derniere` » sans préciser `executions` ; la référence compte aussi l'exécution en échec dans `runs` (une échéance traitée, quelle qu'en soit l'issue), ce que lisent les contrôles dérivés.

**Propre à la référence** : pas de verrou ni d'erreur transitoire (mono-processus, en mémoire) ; hors de l'essai, `installer` initialise les minuteurs mais rien ne fait de passage (la référence n'est pas une application de production).

## Appels sortants

Une réaction `callService` appelle une opération d'un service déclaré (`modele.services`, type `integrations:service`). `src/execution/appels.js`.

### Mise en file (garanti)

La réaction n'appelle rien : dans sa transaction, elle évalue `with` sur la charge utile, **construit et contrôle** la requête (ci-dessous) et écrit un appel dans la file (`_calls`) : service, opération, méthode, chemin, corps (figé), clé d'idempotence, état `a_envoyer`, tentative 0, prochaine tentative = maintenant, profondeur de l'événement, événement, abonnement, entité et enregistrement d'origine, valeurs de `with`. Un contrôle en échec fait échouer la réaction (`parametre-invalide`, consigné comme toute réaction) : aucun appel. Un appel n'existe donc que si l'action d'origine **et** la réaction ont été validées : une action refusée, une validation à blanc, une réaction annulée ne laissent aucun appel.

### Construction d'une requête sortante (garanti, `tests/vecteurs/services.json`)

Une cible doit reproduire la requête **au caractère près** :

- **Valeurs** : forme canonique du contrat d'API — date `AAAA-MM-JJ` ; instant (schéma `format: date-time`) en UTC **avec millisecondes** (`2027-01-04T09:00:00.000Z`), une valeur sans décalage étant lue dans le fuseau de l'application ; décimal en nombre JSON ; liste élément par élément. **En texte** (chemin, requête) : un nombre s'écrit en chiffres décimaux, **sans exposant ni zéro de fin** — la plus courte écriture décimale qui redonne le même nombre en double précision IEEE 754 (`12.5`, `0.0000001`, `1000000000000000000000`, `12.0` → `12` ; en Java 21, `new BigDecimal(Double.toString(x)).stripTrailingZeros().toPlainString()`, ou `stripTrailingZeros().toPlainString()` d'un décimal exact) ; un booléen s'écrit `true` ou `false`.
- **Chemin** : chaque `{paramètre}` est remplacé par sa valeur encodée selon RFC 3986, où seuls les caractères non réservés (`A-Z a-z 0-9 - . _ ~`) restent tels quels (`/`, espace, `'`, `(`, `)`, `*`, `!` sont encodés ; UTF-8 par octet). Une valeur absente, `null`, non scalaire, vide, `.` ou `..` fait échouer la réaction : une valeur saisie par un utilisateur ne peut pas réécrire le chemin.
- **Requête** : `?` puis les paramètres de requête **dans l'ordre de `with`**, `nom=valeur` encodés de même, séparés par `&` ; `null` omis ; une liste donne un paramètre répété par élément (une liste vide, aucun). Un paramètre obligatoire `null` ou absent fait échouer la réaction.
- **Corps** : objet des autres valeurs de `with`, dans leur ordre. Une valeur `null` est **gardée** si le schéma de la propriété admet `null` (`["string", "null"]`) ou si la propriété est `required` (le contrôle la refuse alors, sauf schéma nullable) ; elle est **omise** pour une propriété facultative dont le schéma refuse `null` : un champ facultatif vide de l'événement ne fait pas échouer l'appel. Une opération sans corps refuse une valeur qui n'est pas un paramètre. Pas de corps (`null`) pour une opération qui n'en déclare pas.
- **Contrôle** : chaque paramètre et le corps sont contrôlés contre le schéma de l'opération (sous-ensemble de JSON Schema de `integrations` : `type` où `integer` admet `1.0`, `properties`, `required`, `additionalProperties`, `enum`, `items`, `format` `date` et `date-time` contrôlés au calendrier, `minimum`, `maximum`, `minLength` et `maxLength` comptés en points de code, `pattern` en sémantique ECMAScript avec le drapeau `u`).
- **Jonction** : l'adresse de base (`DEFAR_SERVICE__…__URL`) et le chemin sont joints par un seul `/`, le préfixe de chemin de l'adresse de base gardé (`https://sirh.example/api/` + `/absences` → `https://sirh.example/api/absences`).
- **En-têtes** : `Content-Type: application/json` s'il y a un corps, `Idempotency-Key: <identifiant de l'événement>:<identifiant de l'abonnement>` (la même à chaque tentative), et l'authentification du service.
- **Transport** : `https` exigé en production, sauf `…__HTTP_ADMIS=oui`, pour l'adresse du service **et pour le point de jeton** d'un service `oauth2ClientCredentials` : sans `https`, rien n'est envoyé (ni requête, ni demande de jeton), la tentative est une erreur transitoire. Une valeur de configuration qui ne peut pas faire un en-tête (caractère de contrôle, comme le `\r` final d'un fichier `.env`) ne fait rien partir non plus ; le motif nomme la variable, jamais sa valeur.

### Tentatives et issues (garanti)

Un expéditeur prend les appels `a_envoyer` ou `a_reprendre` dont la prochaine tentative est due, fait la tentative (tentative + 1) **hors de toute transaction tenue pendant l'appel HTTP**, puis écrit ensemble l'issue, le nouvel état, l'entrée du journal et l'éventuel événement de résultat.

| Résultat | Catégorie | Issue |
|---|---|---|
| `2xx` | succès | `succeeded` |
| `401` d'un service `oauth2ClientCredentials`, premier pour ce jeton | renouvellement : jeton renouvelé et requête refaite aussitôt, **dans la même tentative** ; un second `401` est définitif | — |
| `408`, `425`, `429`, `5xx`, délai dépassé, erreur de réseau, point de jeton injoignable ou en `5xx`, bail expiré | transitoire | `retrying` si `tentative <= retries`, sinon `failed` |
| autre `4xx` (dont point de jeton en `4xx`), `3xx` (redirections non suivies), `2xx` au corps illisible ou de plus de 1 Mo | définitif | `failed` |

Le corps de la réponse n'est lu, donc borné à 1 Mo et analysé, **que pour une réponse `2xx`** (seul `onSuccess` le lit) : un `503` au corps de plus de 1 Mo ou illisible reste transitoire, un `422` reste définitif. Le statut décide d'abord, le corps ensuite.

- **Délais** entre tentatives, comptés depuis l'instant de la tentative précédente, sans aléa : 1 min, 5 min, 15 min, 1 h, 4 h, puis 4 h. `Retry-After` est ignoré. Avec `retries: 5`, un appel fait au plus 6 tentatives.
- **`onSuccess`** : à l'issue `succeeded`, l'événement nommé est émis (profondeur de l'appel + 1) ; `record` est celui de l'événement d'origine si l'événement de résultat a une entité, sinon `null`. Chaque champ prend la valeur désignée par `onSuccess.payload` (pointeur JSON RFC 6901 dans le corps de la réponse), à défaut la propriété de premier niveau de même nom, **convertie au type du champ** par une table fermée : texte → `text`, `email`, `phone`, `url`, `enum` ; entier JSON (`12.0` compris) → `integer` ; nombre → `decimal`, `amount` ; `AAAA-MM-JJ` existant au calendrier → `date` ; instant `AAAA-MM-JJTHH:MM:SS[.fraction]` **avec décalage** `Z` ou `±HH:MM` (RFC 3339 restreint : `T` et `Z` majuscules, secondes obligatoires ; `+0100`, `+01`, sans secondes ou sans décalage → `null`), jour existant au calendrier → `datetime`, rendu en UTC, la fraction au-delà de la milliseconde **tronquée** (`.123456Z` → `.123Z`, `.9999` → `.999`, jamais arrondie) ; `HH:MM` ou `HH:MM:SS` (deux chiffres par composante, heures 00 à 23, minutes et secondes 00 à 59, sans fraction ni décalage) → `time` (`HH:MM:SS`) ; booléen JSON → `boolean` ; sinon `null`. Une réponse sans corps donne des champs `null`.
- **`onFailure`** : à l'issue `failed`, l'événement nommé est émis, chaque champ prenant la valeur de `with` de même nom (sinon `null`).
- Un appel `failed` reste dans la file avec sa dernière erreur `{ status, code, message }` (message tronqué à 500 caractères) ; il n'est jamais rejoué automatiquement.
- Un appel resté dans la file d'une version précédente du modèle, dont le service, l'opération ou un événement de résultat n'existe plus, n'est pas tenté : il passe `failed` (dernière erreur `{ status: null, code: "service-inconnu", message }`), sans entrée au journal des tentatives ni événement de résultat, et l'échec est consigné (`code: service-inconnu`, avec l'abonnement et l'événement d'origine). Il n'arrête jamais la file. La référence, dont le modèle ne change pas en cours d'exécution, ne le rencontre pas.
- Plusieurs requêtes simultanées à l'essai ne font jamais deux fois la même tentative : un appel est relu sous verrou, dû, à l'état et à la tentative lus, avant d'être tenté.
- **Bornes** : la profondeur (« Événements ») ; à l'essai, **500 tentatives au plus par requête** — la 501e fait répondre `500` (`internal`) et les appels restent dans la file.

**Écarts de réalisation** (à reporter dans la conception) : la table de conversion ajoute `boolean`, `time`, `email`, `phone`, `url` et `amount` à celle de la section 8.5, et `enum` admet tout texte (un champ d'événement ne nomme pas son énumération, il n'y a donc pas de liste de codes à contrôler) ; un instant sans décalage est refusé (`null`), sa lecture dépendrait du fuseau du service ; le corps garde les `null` de `with` qu'admet le schéma ou qu'exige `required`, et omet ceux d'une propriété facultative non nullable (la section 8.6 ne le dit pas ; `{ "note": null }` n'a pas le même sens qu'une propriété absente pour un service, mais garder un `null` que le schéma refuse faisait échouer, sans avertissement du validateur, toute réaction dont le champ facultatif était vide).

**Propre à la référence** : la référence ne fait **jamais** d'appel réseau. À l'essai, l'expéditeur est le simulateur du jeu d'essai (voir ci-dessous) ; hors de l'essai, les appels restent dans la file (`a_envoyer`). Ni bail, ni pool, ni jeton OAuth : `interrupted` vaut toujours `false`.

### Simulateur (mode essai seulement, garanti)

`services` du jeu d'essai (et d'un scénario, qui remplace les opérations qu'il cite) donne, par service et par opération, la réponse simulée :

- `{ "status", "body"? }` : chaque tentative reçoit cette réponse ;
- `[ r1, r2, … ]` : la tentative n **de chaque appel** reçoit `rn`, la dernière se répétant ;
- `{ "timeout": true }` : délai dépassé, sans attente réelle ;
- opération non simulée : `200` sans corps.

Le simulateur **contrôle d'abord le corps de la requête** contre le schéma de l'opération : non conforme, il répond `400`, quelle que soit la simulation. Il n'existe jamais hors du mode essai.

À l'essai, l'application n'instancie aucun client HTTP sortant : l'expéditeur ne connaît que le simulateur. Elle **refuse de démarrer** si sa configuration, toutes sources confondues, donne l'adresse d'un service du modèle (`DEFAR_SERVICE__…__URL` non vide), en nommant la variable. La garantie est structurelle, le refus en est le témoin ; le rang 2 de la fabrication le vérifie par chaque voie de configuration que déclare la cible ([`fabrication.md`](fabrication.md)). Le moteur de référence lit l'environnement du processus (`demarrer(…, { environnement })`, `src/execution/demarrage.js`).

## Passage à l'essai

Ordre des traitements, le même sur toutes les cibles :

- **après toute action qui livre** (écriture, transition, API, `POST /api/essai/evenement`) : livrer les événements ; puis, tant qu'il reste des tentatives d'appel dues (prochaine tentative ≤ maintenant), les faire, puis livrer ; au plus 500 tentatives par requête ;
- **`POST /api/essai/horloge`** (avancer, fixer ou libérer l'horloge) : les échéances d'approbation ; puis, si l'horloge a reculé avant `last` d'un minuteur, `last` est ramenée à la dernière échéance inférieure ou égale à ce nouvel instant, sans exécution (**recalage** ; recalée exactement sur une échéance, celle-ci reste traitée et le passage qui suit ne l'exécute pas) ; puis les minuteurs échus ; puis la boucle ci-dessus. Un appel mis en file par la réaction à un événement de minuteur part donc dans la même requête.

`POST /api/essai/reinitialiser` vide tout (données, journaux, file des appels, état des minuteurs), applique les simulations (`services` du corps par-dessus celles du jeu d'essai, chacune contrôlée contre la forme d'une simulation du jeu d'essai, `400` sinon), puis initialise les minuteurs à l'instant de l'horloge.

**Passage périodique** (`--horloge-reelle`, propre à la référence) : le même passage que `POST /api/essai/horloge`, chaque minute, hors de toute requête. La borne de 500 tentatives vaut **par passage** : à la 501e, le passage s'arrête, l'erreur est consignée sur la sortie d'erreur, les appels restent dans la file et le passage suivant reprend. Toute autre erreur inattendue d'un passage est traitée de même : elle n'arrête jamais le serveur (`passagePeriodique`, `src/execution/demarrage.js`).

## Paramètres applicatifs

Comportement des routes `/api/settings` ([`contrat-api.md`](contrat-api.md), « Paramètres applicatifs ») ; code : `parametres.js` (référence) et `src/parametres.js` (contrôle d'une valeur, partagé avec le validateur). Rien de tout cela n'existe si le modèle ne déclare aucun paramètre : routes inconnues, contexte sans `parametresApplicatifs`, métadonnées et OpenAPI inchangées.

- **Valeur unique.** Une valeur par paramètre pour toute l'application, sans dimension de structure ni date d'effet.
- **Lue à l'évaluation, jamais figée (garanti).** Le contexte relit les valeurs à chaque évaluation : une garde voit la valeur courante, une étape d'approbation la lit à son ouverture, un abonnement à la livraison, une validation à l'écriture. Dans une cible, l'unité est une lecture par transaction (requête, réaction livrée, exécution d'un minuteur, passage des échéances d'un circuit) ; la référence, qui reconstruit son contexte à chaque évaluation et ne s'exécute que sur un fil, s'y conforme. Une valeur n'est jamais recopiée dans un enregistrement.
- **Stockage (garanti dans ses effets).** Une ligne par paramètre (`_settings`, clé `module:nom`), créée au premier changement et jamais effacée : `module`, `nom`, `valeur`, `est_defaut`, `version`, `modifie_par`, `modifie_le`. Revenir au défaut met `est_defaut` à vrai et incrémente la version ; sans ligne, `_version` vaut 0. Une valeur identique à la valeur courante (et `isDefault` inchangé) n'écrit rien.
- **Journal (garanti).** Une ligne par changement effectif dans `_settings_journal` : qui (login, `null` pour le système), quand (instant de l'horloge de l'application), valeur effective avant et après, retour au défaut. C'est le premier journal d'écriture de la plateforme : l'audit des enregistrements ne garde que le dernier auteur. Valeurs et journal sont écrits dans la même transaction, annulés avec elle.
- **Droits.** Lecture par tout utilisateur connecté ; écriture et journal réservés aux rôles de module qui ont `write` sur le paramètre (`moduleRoles[…].settings` du modèle résolu ; un rôle d'application en hérite par ses `includes`).
- **Réinitialisation du mode essai.** Le magasin neuf part des défauts (valeurs et journal vides) ; les `settings` reçus sont contrôlés avant de rien vider, puis posés après les données, chacun en version 1, sans journal.

## Notifications

- Une notification est produite pour **un** destinataire (login) à partir d'un modèle : `subject` et `body` sont rendus en remplaçant `{{chemin}}` par la valeur lue sur l'enregistrement (ou la charge utile d'un événement), ou par une variable du moteur (`{{_step}}` libellé de l'étape, `{{_entity}}` libellé singulier de l'entité, `{{_since}}` ouverture de l'étape).
- Rendu des valeurs (dans la langue de l'application) : vide → `""` ; liste → valeurs séparées par `, ` ; booléen → `oui`/`non` ; nombre → format local ; enregistrement → son `_display` ; code d'énumération (quand le chemin désigne un attribut `enum` de l'entité) → son libellé ; date → date courte ; instant → date et heure courtes **dans le fuseau de l'application** (en français : `11/01/2027 09:00`). Date et instant se reconnaissent à la **nature de la valeur** ([`expressions.md`](expressions.md), « Nature d'une chaîne »), quel que soit le type déclaré de l'attribut ou du champ : un texte `2027-01-05` est rendu `05/01/2027`, un champ `datetime` qui reçoit `2027-01-05` aussi ; une heure (`10:30`) reste telle quelle.
- Champs : `id`, `to`, `template`, `label`, `channels`, `subject`, `body`, `entity`, `record`, `screen` (celui du modèle), `at`, `read`.
- `/api/notifications` ne sert que les notifications du canal `inApp` de l'utilisateur, les plus récentes d'abord ; le journal d'essai `/api/essai/notifications` les sert toutes, tous canaux.
- `GET /api/notifications/{id}` sert au destinataire, et à lui seul, une notification de n'importe quel canal (`404` pour tout autre).

### Courriels

Une notification qui porte le canal `email` donne **un** courriel, au même destinataire ([`conception-courriels.md`](conception-courriels.md) ; `src/courriels.js`, vecteurs `tests/vecteurs/courriels.json`).

- **Adresse** : l'attribut `auth.user.email` de la fiche de la personne, lu au moment de composer, jamais une adresse du jeton. Il faut exactement une adresse en ASCII, sans nom ni liste ; sinon il n'y a pas de courriel.
- **Objet** : celui de la notification, à défaut son libellé, à défaut « Une notification vous attend ». Tout caractère de contrôle ou saut de ligne devient une espace, et l'objet fait 200 caractères au plus.
- **Texte** : du texte simple, sans HTML : le corps de la notification, l'adresse `<application>/notifications/<id>`, puis « Message automatique de <application>. Merci de ne pas y répondre. »
- **`app.email.content: "notice"`** : ni l'objet ni le texte ne citent quoi que ce soit de la notification.
- **À l'essai**, rien n'est envoyé : `GET /api/essai/courriels` rend le message exact, avec l'adresse fictive `https://application.example`. L'application refuse de démarrer si `DEFAR_COURRIEL_SERVEUR` est donné.

Sources de notifications : actions `notify` des transitions, réactions `notify`, et moteur de workflow (`approval-requested`, `approval-reminder`).

## Fichiers et conditions d'affichage

- `POST /api/files` : le routeur reçoit `{ name, contentType, content (base64), entity?, attribute? }` ; le serveur HTTP y convertit un envoi `multipart/form-data` (champ `file`). `name` est un texte non vide (`400` sinon). Avec `entity` et `attribute`, `accept` (le `contentType` reçu doit être l'un des types MIME listés, comparé tel quel : casse et paramètres compris, `IMAGE/PNG` ou `image/png; q=1` ne valent pas `image/png` ; une famille `image/*` vaut pour tous ses types, une extension `.docx` pour le nom du fichier, sans la casse ; `src/fichiers-admis.js`) et `maxSize` (`B`, `KB`, `MB`, `GB`, multiples de 1024) sont contrôlés (`422`, codes `format` et `max`). Rattacher un fichier à un enregistrement le rend lisible à qui lit cet enregistrement : la personne qui écrit doit donc le lire elle-même (sinon `422`, `format`, « fichier inconnu », comme un fichier absent), et `accept` et `maxSize` sont contrôlés de nouveau, car le dépôt a pu ne pas nommer l'attribut. Le fichier que l'attribut porte déjà n'est pas rejugé, ni une valeur écrite par le système ou par l'action `set` d'une transition. Un fichier se lit (`GET /api/files/{id}`) par celui qui l'a déposé, ou par qui peut lire un enregistrement vivant qui le référence dans un attribut lisible : exactement la règle de lecture de cet enregistrement, approbateur sans rôle sur l'entité compris (`lireFichier`). Rien de plus : ni le fichier d'un enregistrement que l'utilisateur ne lit pas, ni un fichier qui n'est porté par aucun enregistrement (sauf pour son déposant) ; ces cas répondent `404` « fichier inconnu », comme un fichier absent.
- `POST /api/screens/{module}/{écran}/conditions` : écran connu (`404`) et accessible (`403`) ; les règles citées par un `when` du contenu sont évaluées sur un brouillon (enregistrement existant si `id`, valeurs reçues posées dessus, une valeur illisible tenue pour vide). Un `id` non nul doit désigner un enregistrement existant et visible de l'utilisateur, sinon refus comme `visible` : `403` sans aucun droit sur l'entité (que l'enregistrement existe ou non), `404` avec ; un approbateur d'un circuit de l'enregistrement le voit, même sans rôle sur l'entité, et ses conditions s'évaluent sur lui. Un écran sans `when` (ou sans entité) ne lit pas l'enregistrement et rend ses conditions sans contrôler l'`id`. Un écran qui montre un champ calculé lit aussi le brouillon : `computed` rend ces champs, lisibles par la session, tels que la saisie les donne ; une cible liée que la session n'a pas le droit de choisir fait taire le calcul (`ciblesAdmises`), sans refuser la requête.

## Modèles d'écran : calendrier et assistant

Spécification de l'analyste : [`metamodele.md`](metamodele.md), « Calendrier » et « Assistant » ; contrat : [`contrat-api.md`](contrat-api.md), « Calendrier », « Validation d'une étape », « Conditions d'affichage ».

- **Calendrier dans `/api/meta/app`** (`meta.js`, `placable`) : un composant `calendar` est retiré si l'utilisateur n'a aucun rôle sur son entité (`entity` du composant, sinon de l'écran), si le premier membre de `from` ou de `to` a le niveau `none` pour l'un de ses rôles sur l'entité (même règle que les agrégats, `premierIllisible`), ou si `lane` n'est lisible par aucun de ses rôles (premier membre ; la suite du chemin comme pour un filtre de liste, `suiteIllisible`). Un `step` n'est jamais retiré ; ses composants à `roles` le sont comme ailleurs.
- **Lecture d'un calendrier** : aucun appel propre ; le module commun `src/calendrier.js` (`fenetre`, `filtreDeFenetre`, `requeteCalendrier`, `joursDElement`, `comparerElements`, `empiler`, `ordonnerLignes`, `rangCouleur`) calcule la requête de liste et l'affichage, pour l'exécuteur de scénarios et les maquettes ; il est figé par `tests/vecteurs/calendrier.json`, que le client et toute cible rejouent.
- **Conditions avec compositions** (`moteur.js`, `conditions`, `brouillon`) : dans une transaction annulée, le brouillon (enregistrement existant, ou neuf avec les valeurs par défaut des membres non reçus) reçoit les valeurs converties sans contrôle (une valeur illisible vaut vide) ; les lignes reçues d'une composition remplacent ses lignes (valeurs par défaut des membres de ligne non reçus) ; les règles des `when` sont évaluées sur la vue du brouillon, attributs calculés compris ; puis tout est annulé.
- **Validation d'une étape** (`moteur.js`, `validerEtape`, `etapesDeLAssistant`) : les membres de chaque étape sont lus dans le contenu servi (après retrait des composants à `roles`) ; la validation à blanc est celle de `…/validate` ; chaque erreur de `valider` garde, hors de sa forme JSON, les **membres enregistrés qu'elle cite** (`CITES` : le membre d'une erreur de membre ; pour une contrainte, ses `field`, `than`, `fields` et les variables de `expr` et `when`, chaque attribut calculé remplacé par ses `dependances`, de proche en proche ; pour une règle à expression, ses variables ; `null`, c'est-à-dire inconnus, dès qu'un calcul ou une règle à implémenter, ou l'opérateur `rule`, intervient) ; une erreur sans cette information (erreur d'une ligne, valeur mal formée) cite le premier segment de son chemin. Les noms qui ne sont pas des membres de l'entité sont ignorés. `step` = la plus grande étape des membres cités liés dans l'écran (étape d'un membre : la première qui le lie, premier segment d'un `bind` d'un composant sans `entity`, ou `relation`), `null` sinon ; rendues : `step ≤ n`, plus les `step: null` à la dernière étape.

## API déclarées

`/api/services/{module}/{id}` (`internal`) et `/api/external/v{version}/{module}/{id}` (`external`, version 1 par défaut) servent les opérations de `features.*.api`. L'appelant doit avoir accès à la fonctionnalité (`403`) ; une méthode ou une forme de chemin qui ne correspond pas à l'opération donne `404`. Les opérations du modèle passent par les mêmes chemins que l'API de données (droits, validation, workflow) ; `fields` restreint l'entrée (`400` sur un champ hors liste) et la sortie ; `list` applique `filter` et `sort` de la déclaration. `custom` appelle la partie à implémenter `module:api.<id>` avec `{ entree }`.

## Parties à implémenter

Une partie « à implémenter » (`modele.toImplement`) est le seul code propre à une application. Dans la référence, la partie `module:chemin` est le fichier `<dossier du module>/implementations/reference/<chemin>.js` (ex. `reservations/implementations/reference/rules.pasDeChevauchement.js`), qui **exporte par défaut une fonction**. Elle est relue si le fichier change. Le contrat d'une autre cible est le sien (pour `spring-react` : [`cibles/spring-react.md`](cibles/spring-react.md#parties--à-implémenter-)), mais les entrées, les sorties et la sémantique sont les mêmes.

Un fichier qui emploie le réseau, le disque, l'horloge, le hasard ou un import est refusé avant d'être chargé ([`code-specifique.md`](code-specifique.md)). La fonction reçoit un objet :

| Propriété | Toujours | Contenu |
|---|---|---|
| `donnees` | oui | `lire(entité, id)`, `chercher(entité, filtre?, { tri?, limite? })`, `compter(entité, filtre?)` : vues sans droits, enregistrements vivants ; entité courte (module de la partie) ou qualifiée ; filtre = expression. Pour `reaction` et `api`, en plus : `creer`, `modifier`, `supprimer`, `transition(entité, id, transition, valeurs?)`, au nom du système, validés comme toute écriture, dans la transaction de la partie |
| `maintenant`, `aujourdhui` | oui | instant ISO et date du jour (fuseau de l'application) |
| `utilisateur`, `roles` | oui | vue de l'enregistrement de l'utilisateur (`null` pour le système) ; ses rôles de module |

et, selon l'usage :

| Usage (`kind`) | Arguments | Rend |
|---|---|---|
| `validation`, `condition` (`rule`) | `enregistrement` (vue), `params` | vrai si la règle est respectée |
| `filter` (`rule`, `roleFilter`) | `params` | une expression sur l'entité (ou `{ expr, params }`) ; `false` ou `null` : rien n'est visible |
| `computation` (`computed`) | `enregistrement` | la valeur |
| `approver` (`rule`) | `enregistrement`, `params` | un ou plusieurs utilisateurs (enregistrements ou logins), ou `null` |
| `reaction` | `charge` (charge utile), `evenement` (`{ name, version, at, record }`) | rien |
| `api` (`custom`) | `entree` (corps de l'appel) | la réponse |

Dans `params`, une valeur de paramètre qui désigne un enregistrement est sa vue (`params.of` pour `managerOf`), un nom de champ reste une chaîne (`params.field`).

**Partie absente.** En production : l'appel échoue (`500`, `not-implemented`). En mode essai : il n'échoue pas, l'absence est consignée (`GET /api/essai/non-implementes`, `called: true`) et le comportement par défaut de l'usage s'applique :

| Usage | Comportement par défaut à l'essai |
|---|---|
| `validation`, `condition` | vraie |
| `filter` | rien n'est visible |
| `computation` | vide (`null`) |
| `approver` | personne |
| `reaction`, `api` | rien |

### Parties fournies par le moteur

`business-lifecycle:rules.awaitingDecision` (filtre « enregistrements qui attendent une décision de l'utilisateur ») est une partie à implémenter du module `business-lifecycle` que **le moteur de workflow fournit lui-même** (`ILOTS_INTEGRES`) : elle retient les enregistrements dont un circuit ouvert a une étape `pending` qui attend l'utilisateur. Toute cible doit la fournir de même ; elle ne figure pas parmi les parties absentes.

## Erreurs

Forme RFC 9457 du contrat (`type`, `title`, `status`, `code`, `detail`, `errors`). Une exception inattendue donne `500`, `internal` : en mode essai avec le message de l'exception et une `trace` (propre à la référence), en production avec « erreur inattendue ». Un chemin inconnu donne `404` ; un chemin connu avec une méthode non admise, `405` (`bad-request`).

## Correspondance avec le contrat d'API

| Contrat ([`contrat-api.md`](contrat-api.md)) | Ici | Code |
|---|---|---|
| Authentification, mode essai | Utilisateurs et sessions | `moteur.js` (`session`, `inscrire`), `serveur.js` |
| Enregistrement | Lecture | `moteur.js` (`presenter`) |
| Données, paramètres d'une liste | Lecture, Listes | `moteur.js` (`lister`, `lire`, `tableauDe`) |
| Agrégat | Agrégats | `agregats.js` (`agreger`, `calculable`), `moteur.js` (`agreger`) |
| Export d'un tableau | Export d'un tableau | `exports.js` (`tableauExporte`, `exporter`), `src/tableaux-exportes.js`, `src/tableur/ecrire-xlsx.js` |
| Ordre des contrôles en écriture | Écriture, Validation | `moteur.js` (`creer`, `modifier`, `supprimer`, `valider`) |
| Workflow, tâches | Workflow | `workflow.js` |
| Notifications et fichiers | Notifications, Fichiers | `evenements.js`, `moteur.js` (`deposerFichier`, `lireFichier`) |
| Métadonnées, conditions d'affichage | Droits ; Fichiers et conditions ; Modèles d'écran | `meta.js` (`placable`), `moteur.js` (`conditions`, `brouillon`) |
| Création suivie d'une transition, valeurs par défaut | Création suivie d'une transition ; Valeurs par défaut | `moteur.js` (`creer`, `transitionALaCreation`, `verifier`, `defauts`), `workflow.js` (`franchirSansLivrer`, `transitionsALaCreation`) |
| Validation d'une étape | Modèles d'écran | `moteur.js` (`validerEtape`, `etapesDeLAssistant`) |
| Calendrier | Modèles d'écran | `meta.js` (`placable`), `src/calendrier.js` |
| Document OpenAPI | — | `openapi.js` (`documentOpenApi`, `openApiPour`) |
| API déclarées | API déclarées | `api.js` (`servir`), `evenements.js` (`appelerApi`) |
| Erreurs | Erreurs | `probleme.js` |
| Mode essai | Chargement, Horloge, Événements, Passage à l'essai, Parties à implémenter | `api.js` (routes `essai/…`), `moteur.js` (`reinitialiser`, `avancerHorloge`, `passage`) |
| Mode essai : minuteurs, appels | Minuteurs, Appels sortants | `minuteurs.js` (`passerMinuteurs`, `etatDesMinuteurs`), `appels.js` (`mettreEnFile`, `tenter`), `api.js` (`essai/minuteurs`, `essai/appels`) |
| Transitions système | Workflow | `workflow.js` (`autorise`, `transitionsPermises`), `openapi.js` (`openApiPour`) |
| Paramètres applicatifs | Paramètres applicatifs | `parametres.js` (`lister`, `modifier`, `revenirAuDefaut`, `historique`, `valeursCourantes`, `poserValeursDEssai`), `moteur.js` (`contexte`, `reinitialiser`), `meta.js`, `openapi.js` (`cheminsParametres`) |
| Documents | Documents | `documents.js` (`aLaDemande`, `produire`, `verifier`, `valeursCanoniques`, `observer`), `src/pdf/` (`pont.js`, `pdf.js`), `moteur.js` (`lireFichier`, `presenter`) |
| Journal des modifications | Journal des modifications | `journal.js` (`creation`, `modification`, `suppression`, `exportation`, `differer`, `lire`, `lireDeLEntite`, `observer`), appelé par `moteur.js`, `workflow.js`, `reprise.js`, `evenements.js` et `exports.js` |
| Références séquentielles | Références séquentielles | `numerotation.js` (`attributionsALaCreation`, `prochainNumero`, `attribuer`, `porterCompteurs`), `src/numerotation.js`, `magasin.js` (`avancerCompteur`, `porterCompteur`), `moteur.js` (`creer`, `modifier`, `charger`, `controlerModele`), `workflow.js` (`franchir`) |
| Remplacements | Remplacements | `remplacements.js` (`lister`, `candidats`, `declarer`, `arreter`, `remplacantsDe`, `annoncerLesDebuts`), `workflow.js` (`titre`, `etapesDecidees`) |

## Écarts connus entre la référence et le contrat

Aucun. Les écarts relevés jusqu'ici ont été tranchés ainsi (la référence et le socle `spring-react` suivent le contrat) :

- `GET /api/openapi.json` est servi : document OpenAPI 3.1 déduit de `/api/meta/app` et des API déclarées ouvertes à l'utilisateur (`openapi.js`), authentifié.
- Ordre des contrôles en écriture : un attribut non modifiable est refusé (`403`) avant toute erreur de validation, même si sa valeur est mal formée ; les erreurs `format` sont rendues **avec** les autres erreurs de validation (contrat corrigé : il précise qu'un attribut inconnu donne `400` à la lecture du corps, après les étapes 1 à 3).
- Compositions : les erreurs des enfants sont rendues avec celles du parent, jugé avec ses enfants tels qu'ils ont été reçus.
- Modification ou suppression sans aucun droit sur l'entité : `403`, que l'identifiant existe ou non (une réponse `404` aurait révélé l'existence d'un enregistrement).
- Tâches : `reject` vaut `null` et `late` vaut `false` au lieu d'être absents.
- `/api/meta/public` : `trial` vaut `false` hors mode essai.
- Refus `409` d'une transition hors de son état de départ : l'état n'est nommé que pour qui lit l'attribut d'état.
- `minLength` retiré des codes du contrat (le domaine n'a pas cette option) ; `precision` est contrôlée (code `format`).
- Les rôles de module du modèle résolu ne citent plus les fonctionnalités masquées (`docs/modele-resolu.md`).
- Durées : `wait` (scénarios) admet la même forme que les délais des circuits et que `POST /api/essai/horloge` (`Y`, `M`, `W`, `D`, `H`, `M`, `S`).
