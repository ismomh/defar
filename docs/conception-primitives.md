# Conception : primitives d'exécution, tâches planifiées et appels sortants

Document de conception du 7 décembre 2026, à valider avant tout code. Il répond à la note « Proposition : primitives d'exécution, tâches planifiées et appels sortants » du même jour, rédigée à partir d'une discussion avec Ismaël. Deux besoins que le modèle ne sait pas décrire, rangés parmi ce qui est différé ([`orientation.md`](orientation.md):121, « tâches planifiées », « intégrations sortantes ») :

- **lancer un traitement à heure fixe** (clôture de nuit, relance hebdomadaire) ;
- **appeler un service externe** (SIRH, annuaire, autre application).

Derrière eux, un problème de structure : le mécanisme des types d'éléments ([`types-elements.md`](types-elements.md)) promet qu'on ajoute une notion sans toucher au noyau, mais il ne tient cette promesse que pour la description et la validation. Le document traite :

- **A.** la vérification des constats de la note dans le code (section 2) ;
- **B.** un petit jeu de **primitives** que tout moteur exécute, et un format du modèle résolu qui garantit qu'une cible refuse ce qu'elle ne sait pas exécuter (sections 4 et 5) ;
- **C.** le **traducteur** (`resolver`) d'un type d'élément, qui réduit un élément en primitives à la résolution (section 6) ;
- **D.** deux notions nouvelles pour l'éprouver : le type **`job`** (primitive « minuteur ») et le type **`service`** (primitive « appel sortant ») (sections 7 et 8), leur vérification par la chaîne (sections 10 à 13), l'outillage (sections 14 et 15).

Rien n'est codé ici. Chaque choix est justifié ; les décisions qui reviennent à Ismaël sont en section 18, les points douteux en section 21. Les numéros de ligne cités sont ceux du 7 décembre 2026 : d'autres chantiers modifient la branche en parallèle, ils peuvent glisser.

## 1. Résumé des décisions

| Sujet | Décision |
|---|---|
| Primitives | Trois **déclencheurs** (action d'un utilisateur, événement livré, **minuteur**) et six **effets** (écriture au nom du système, transition, notification, émission d'un événement, **appel sortant**, partie à implémenter comme échappatoire). Le minuteur n'a qu'un effet : émettre un événement, une fois ou **une fois par enregistrement d'un filtre**. Tout le reste passe par les abonnements, qui existent déjà. `callApi` reste une forme de réaction, mais n'est pas une primitive : il se ramène à une écriture, une transition ou une partie. |
| Format du modèle résolu | Un ajout dans `defar-modele/1` serait **ignoré sans bruit** par les trois moteurs actuels (prouvé, section 5.1). La résolution écrit `defar-modele/1`, inchangé, quand le modèle n'utilise aucune primitive nouvelle, et sinon **`defar-modele/2`** avec une liste **`capabilities`** (`["timers/1", "services/1"]`). Les socles actuels refusent déjà tout autre format ; un socle « v2 » refuse une capacité qu'il ne connaît pas. |
| Traducteur d'un type | `elementTypes.<type>.resolver` : module JavaScript qui exporte `traduire(element, ctx)`, synchrone et déterministe. Il ne peut produire que des primitives (`timers`, `services`, `subscriptions`), validées par un schéma du noyau (`schemas/primitives.schema.json`) puis par le validateur global. Il est appelé deux fois sur des copies gelées ; deux sorties différentes donnent `traduction-instable`. |
| Type sans traducteur | Reste possible (extension de socle par cible, relue par un humain). Ses éléments vont dans `elements` et ajoutent la capacité `element:<module>:<type>/<version>` : une cible qui n'a pas l'extension refuse de démarrer, et le bon de livraison nomme l'extension. Le champ `generators` est retiré. |
| Où vivent `job` et `service` | Recommandé : deux modules du catalogue, **`planification`** (type `job`) et **`integrations`** (type `service`). Les primitives, elles, sont du noyau (point à trancher 2). |
| Périodicités | Vocabulaire fermé, distinct des durées ISO 8601 (qui sont fixes : un mois vaut 30 jours, [`execution.md`](execution.md):70) : `daily`, `weekly`, `monthly` à une heure locale, dans le **fuseau de l'application**, et `interval` (`PT5M` à `PT12H`, diviseur d'une journée). |
| Une seule exécution par échéance | Une ligne par minuteur (`defar_minuteur`, dernière échéance traitée), relue `FOR UPDATE SKIP LOCKED` dans la transaction qui émet les événements. Aucun verrou entre instances à spécifier. |
| Rattrapage | Les échéances manquées pendant un arrêt sont **fusionnées** : une seule exécution au passage suivant. Un minuteur nouveau ne s'exécute pas pour une échéance passée. |
| Horloge d'essai | `POST /api/essai/horloge` traite les échéances, puis les minuteurs échus, puis les nouvelles tentatives d'appel dues, et livre tout avant de répondre. Aucun passage spontané en mode essai, sur aucune cible, sauf option explicite. |
| Appel sortant | La réaction `callService` **met l'appel en file** (`defar_appel`) dans sa transaction : un appel n'existe que si l'action et la réaction ont été validées. Un expéditeur l'envoie ensuite, hors transaction, avec un bail. Garantie « au moins une fois », clé `Idempotency-Key` stable. Reprises selon une table fixe (1 min, 5 min, 15 min, 1 h, 4 h), file d'erreurs toujours tenue. |
| Résultat d'un appel | Facultatif : `onSuccess: { emit }` (charge utile tirée de la réponse) et `onFailure: { emit }` (échec définitif). L'analyste branche ces événements sur les réactions existantes (notification d'un rôle d'exploitation, écriture). |
| Contrat du service | Fichier OpenAPI 3.1 en JSON dans le module consommateur, opérations désignées par `operationId`, schémas limités à un **sous-ensemble** de JSON Schema. La résolution normalise les opérations : aucun socle ne lit d'OpenAPI. `with` est vérifié statiquement contre le schéma de l'opération. |
| Adresse et secrets | Jamais dans le modèle. Variables d'environnement au nom dérivé : `DEFAR_SERVICE_<MODULE>_<SERVICE>_URL`, `…_JETON`, `…_CLIENT_ID`… Le nom est calculé une fois, à la résolution. En mode essai, une cible refuse de démarrer si une adresse de service est fournie. |
| Simulateur | `trial.json` gagne `services` : réponses par service et par opération, séquences (pannes puis succès), délais dépassés. Un scénario peut les remplacer. Aucun appel ne sort à l'essai. |
| Journal et constats | `GET /api/essai/appels?depuis=n` (une entrée par tentative) ; constat de scénario **`called`** ; un échec définitif non attendu fait échouer l'étape, comme une réaction en échec. |
| Contrôles dérivés | Familles `minuteurs` (une échéance, une exécution ; fusion des échéances manquées ; prochaine échéance comparée à l'oracle) et `appels` (aucun appel pour une action refusée ou validée à blanc ; même clé d'une tentative à l'autre). Le fonctionnement à plusieurs instances relève des tests du socle et figure dans « Hors du champ ». |
| Assistant | Un type apporte ses opérations typées (`operations`) et le résumé de ses changements. Le noyau gagne les opérations qui manquent pour les événements et les abonnements. |
| Version des types | `elementTypes.<type>.version` (entier, 1 par défaut). L'élément porte sa version par son `$schema`. Un élément périmé est une erreur ; le type fournit ses migrations, appliquées par une opération tracée de l'outillage (`migrerElements`). |
| Options des événements | `orderedByEntity` est garanti par la livraison actuelle et se documente comme tel ; `retries` et `deadLetter` restent sans effet et donnent un avertissement (réserve au bon) ; `external` reste une déclaration de visibilité, la publication vers un tiers s'écrit par un abonnement `callService`. |

## 2. Vérification des constats

La note demandait de vérifier ses constats, tirés de la documentation, dans le code. Aucun n'est inventé, mais six sur sept sont incomplets ou faux sur un point qui compte pour la conception.

| Constat de la note | Verdict | Ce qui est faux ou manque | Preuves |
|---|---|---|---|
| 1. Un type fournit un schéma, un validateur facultatif et ses références ; `editor` et `generators` sont « utilisés plus tard », `generators` date de la génération de code. | **Partiellement faux** | Exact pour `schema`, `validator`, `references` ; personne ne lit `editor` ni `generators`. Mais `generators` est **obligatoire** dans le schéma, et il a déjà changé de sens : `business-lifecycle` y écrit `"integre"` par cible (déclaration « exécuté par le socle »), sans `dotnet-react`. La doc et un cas de test montrent encore `jmix`. Le workflow est reconnu par son nom dans tout l'outillage. Surtout, le contrat « générique » est taillé pour le workflow : le validateur rend des `transitions`, et les opérations d'édition du workflow sont dans le noyau. | `schemas/module.schema.json`:160-168 (`required: ["schema", "generators"]`, « ex. jmix » en 161) ; `examples/catalogue/business-lifecycle/module.json`:16-20 ; `docs/types-elements.md`:16, 24, 52 ; `tests/valides/module/fournisseur-de-type.json` ; `src/validateur.js`:609-620 ; `src/edition.js`:78, 482-530 ; `src/studio/vues.js`:126, `src/comparaison.js`:949, 960, `src/lieux.js`:330 |
| 2. `business-lifecycle` ne contient que le schéma et le validateur du type `workflow` ; son exécution est écrite dans chaque moteur. | **Partiellement faux** | Le module contient aussi les `references` du type et une fonctionnalité `approbations` qui exporte la règle `awaitingDecision`, partie « à implémenter » que **chaque socle fournit lui-même**. L'exécution est bien réécrite trois fois. Ce que le constat oublie : la **résolution** du workflow (rubrique `workflows`, `state: true`, notifications intégrées) et son contrat d'API sont aussi dans le noyau. | `business-lifecycle/module.json`:7-11, 22-96, 99-101 ; `features/approbations/rules.json`:4-9 ; `src/execution/workflow.js`:26-29 (517 lignes) ; `src/fabrication/cibles.js`:8, 101-102 ; `docs/execution.md`:384-386 ; `MoteurDeWorkflow.java` (839 lignes) ; `MoteurProcessus.cs` (775 lignes) ; `src/resolution.js`:11-24, 351-352, 446-500 |
| 3. Les autres éléments typés sont recopiés dans `elements`, et une cible qui ne connaît pas leur type les ignore. | **Partiellement faux** | La recopie est exacte. Mais aucun moteur ne « connaît » de type dans `elements` : la rubrique est chargée et jamais lue, partout. L'abandon est silencieux : ni avertissement, ni contrôle, ni ligne au bon. L'aiguillage se fait sur le **nom nu** `workflow`, pas sur le module fournisseur ; le `type` recopié n'est qualifié ni par son fournisseur ni par sa version. Le chemin n'a jamais servi : les trois exemples n'ont que des `workflow.json`. Enfin, les trois moteurs ignorent **toute** clé inconnue du modèle résolu, ce qui contredit [`cibles/dotnet-react.md`](cibles/dotnet-react.md):73. | `src/resolution.js`:350-355 ; `docs/modele-resolu.md`:68, 354 ; `ChargeurModele.java`:73, `Modele.java`:30 ; `ChargeurModele.cs`:19, 53, 203-220 ; `Configuration/ExtensionsDefar.cs`:124 ; `src/execution/moteur.js`:71-72 ; `src/fabrication/chaine.js`:30-37 |
| 4. Actions existantes : `notify`, `set`, `emit` dans `onComplete` ; `notify`, `create`, `callApi` ou partie dans une réaction. | **Exact, incomplet** | `callApi` n'accepte que `create`, `update`, `transition` et `custom` ; `update` et `transition` exigent un `record` ; une API `list` passe le validateur et échoue à la livraison. Oublis : émission par `lifecycle`, notifications intégrées des circuits, échéances `remind`/`escalate`, `values` d'un accord, transitions automatiques en chaîne. Aucune action déclarative ne supprime, n'écrit ailleurs que sur l'enregistrement de la transition, ni ne déclenche une transition depuis `onComplete`. Une partie à implémenter ne peut ni notifier ni émettre. Le canal `email` n'est envoyé nulle part. | `workflow.schema.json`:88-123 ; `schemas/subscriptions.schema.json`:38-87 ; `src/execution/evenements.js`:93-105, 145-159 ; `src/validateur.js`:836-837 ; `src/execution/moteur.js`:380-399 ; `docs/execution.md`:327 ; `chaine.js`:34 |
| 5. Livraison après la transaction, un livreur à la fois, chaque réaction dans sa transaction ; `delivery` et `external` sans effet dans la référence. | **Partiellement faux** | Exact pour la doc et la référence. **Faux pour les deux socles** : une transaction par événement sous le verrou `pg_advisory_xact_lock`, et un `SAVEPOINT` par réaction ; une réaction qui casse une clé étrangère différée fait échouer tout l'événement au `COMMIT`. `spring-react` n'a pas la reprise d'une livraison tuée par une erreur transitoire (écart 51, porté par `.NET` seul). La référence ne livre pas les événements d'une API `custom`, écart signalé par `spring-react` alors que `execution.md` dit « Aucun ». « Sans effet » vaut aussi pour les deux socles. | `docs/execution.md`:316-319, 412-414 ; `evenements.js`:70-120 ; `Evenements.java`:174-238 (verrou en 202) ; `MoteurProcessus.Evenements.cs`:102-209 (verrou en 179) ; `cibles/dotnet-react/AVANCEMENT.md`:350-353 ; `cibles/spring-react/AVANCEMENT.md`:321-322, 329-331 ; `src/execution/api.js`:113 |
| 6. Passage périodique des échéances (chaque minute, après chaque avance de l'horloge à l'essai), avec un verrou entre instances sur `spring-react` (`DEFAR_REPRISE`). | **Partiellement faux** | `DEFAR_REPRISE` n'est pas le verrou mais l'**intervalle** du passage (PT1M par défaut, délai fixe). Le verrou est un verrou consultatif de session dont la clé vient du **nom** de l'application. Le passage livre aussi les événements en attente. `dotnet-react` n'a **aucun** verrou de passage (un circuit par transaction) et tourne aussi en mode essai si l'horloge est libérée ; `spring-react` ne tourne jamais en mode essai ; la référence seulement avec `--horloge-reelle`. Ce ne sont pas les verrous qui empêchent les doublons, mais les compteurs tenus dans le circuit. | `gabarit/src/main/resources/application.properties`:37 ; `ReprisePeriodique.java`:50-55, 64, 69-96 ; `SocleMoteurAutoConfiguration.java`:129-131 ; `Processus/ReprisePeriodique.cs`:13-35 (22) ; `bin/essayer.js`:30-35 ; `workflow.js`:505-516 ; `docs/execution.md`:294-300 |
| 7. L'essai tient des journaux lisibles par les scénarios (notifications, événements, parties non implémentées) et une horloge. | **Partiellement faux** | Exact pour les notifications, les événements et l'horloge. `/api/essai/non-implementes` n'est pas un journal (ni `depuis` ni `total`) et les scénarios ne le lisent pas : c'est le rang 5 qui le lit. La note oublie le journal `/api/essai/echecs`, le plus proche d'un futur journal des appels : une réaction en échec fait échouer l'étape. Les scénarios ne lisent les journaux que par `emitted` et `notified` : un journal des appels demande donc un constat nouveau, pas seulement une route. | `docs/contrat-api.md`:425-428 ; `src/execution/scenarios.js`:66 ; `chaine.js`:212-221 ; `docs/scenarios.md`:151-152, 157-158 |

Autres affirmations de la note, vérifiées en passant :

- « La seule voie est une partie `toImplement` qui fait l'appel HTTP elle-même » : **faux**. Le contrat des trois cibles l'interdit (« pas d'accès au réseau », `src/fabrication/cibles.js`:35 ; `cibles/spring-react/cible.js`:59 ; `cibles/dotnet-react/cible.js`:68). Dans la référence, c'est même impraticable : la partie est appelée de façon synchrone et son résultat n'est pas attendu (`moteur.js`:358-376, `evenements.js`:104). L'appel sortant ne peut donc pas être « sorti » d'une partie existante : c'est une capacité nouvelle.
- « Un ordonnanceur externe qui appelle une API `custom` » : possible, mais la référence ne livre pas les événements émis par une API `custom` (`api.js`:113), écart non consigné dans [`execution.md`](execution.md):412.
- « 34 opérations acceptées sur 56 remplaçaient un fichier » : chiffre exact ([`pilote-conges.md`](pilote-conges.md):63-64), argument **périmé** : chacun de ces 34 `ajouter` a désormais son opération typée ([`pilote-conges.md`](pilote-conges.md):314). Ce qui reste vrai : un **nouveau** type n'a pas d'opérations typées, faute de mécanisme pour les apporter (section 14.3).
- « Minuteurs sous le verrou existant » (étape 6 de la note) : ce verrou n'existe que sur `spring-react` ; la conception n'en a pas besoin (section 7.4).
- L'exemple `conges:suivre-demandes/cloture` cite une fonctionnalité qui n'existe pas (`examples/conges/modules/conges/module.json` : `saisir-demandes`, `valider-demandes`, `gerer-soldes`, `tableau-de-bord`). `conges` n'a ni `events.json` ni état de clôture (section 9).
- L'exemple `service` réutilise `delivery: { retries, deadLetter }`, nom déjà pris deux fois : options d'un événement (`schemas/events.schema.json`) et rubrique du manifeste (`delivery: { targets, observability }`, [`metamodele.md`](metamodele.md):588).

Contradictions entre documents relevées pendant la vérification, à corriger quand on touchera ces fichiers :

- [`metamodele.md`](metamodele.md):648-653 : un événement peut être émis « par une règle ou un traitement planifié » ; ni le schéma ni les moteurs ne le permettent ([`metamodele.md`](metamodele.md):671). La primitive minuteur réalisera la seconde moitié.
- [`metamodele.md`](metamodele.md), section 5 : « Ajouter une notion nouvelle = ajouter un schéma et un générateur, sans toucher au noyau » ; et section 6 : l'artefact compilé d'un module du catalogue « n'est pas régénéré ». Les deux datent de l'approche par génération, révisée par [`orientation.md`](orientation.md) (« Décisions révisées »).
- [`metamodele.md`](metamodele.md):662 et 723 promettent un transport configurable dans le manifeste (mémoire, Kafka, webhooks) ; rien n'est fait, et la section 16 propose d'y renoncer.
- [`cibles/dotnet-react.md`](cibles/dotnet-react.md):73 : le chargeur « refuse toute propriété que `modele-resolu.md` ne décrit pas » ; en production il les ignore (`ExtensionsDefar.cs`:124 appelle `Charger`, qui jette la liste) ; `cibles/dotnet-react/AVANCEMENT.md`:98 dit plus justement « relève ».
- `CLAUDE.md`, « À faire » n° 2 présente `dotnet-react` et la comparaison différentielle étendue comme à faire, avec 20/41/20 scénarios ; les étapes 0 à 5 de `dotnet-react` sont faites, avec 22/22, 45/45 et 26/26 ([`cibles/seconde-cible.md`](cibles/seconde-cible.md):148-170 ; `cibles/dotnet-react/AVANCEMENT.md`:492-494).

## 3. Point de départ

Ce qui existe et que la conception réutilise :

- **File d'événements durable** dans les socles : `defar_evenement` (rang, `livre`) et `defar_echec`, écrits dans la transaction de l'action ; la livraison prend `WHERE NOT livre ORDER BY rang LIMIT 1 FOR UPDATE SKIP LOCKED` sous verrou (`Evenements.java`:124-134, 198-210 ; `MoteurProcessus.Evenements.cs`:72-87). C'est le patron *outbox* que [`metamodele.md`](metamodele.md):664 anticipait. Une seconde file du même type portera les appels sortants.
- **Rattrapage idempotent** des échéances : le passage ne se déclenche pas « à l'échéance », il compte les délais écoulés depuis une origine stockée et rattrape l'écart avec un compteur persistant (`workflow.js`:505-510). C'est le seul mécanisme sans doublon prouvé ([`execution.md`](execution.md):300). Les minuteurs en reprennent le principe.
- **Point d'entrée temporel unique** : `echeances` est appelé après `POST /api/essai/horloge` (`api.js`:192-205, `moteur.js`:1579-1582), par la reprise périodique des socles (`MoteurDeProcessus.java`:120-126 ; `ReprisePeriodique.cs`:25-26) et par `--horloge-reelle` (`bin/essayer.js`:35). Les minuteurs et les nouvelles tentatives d'appel s'y ajoutent.
- **Journaux d'essai** `{ items, total }` avec `depuis`, et règle « toute réaction en échec fait échouer l'étape » ([`scenarios.md`](scenarios.md):157).
- **Comportement par défaut à l'essai** d'une partie absente ([`execution.md`](execution.md):374) : modèle du simulateur.
- **Configuration par variables d'environnement** : `DEFAR_BASE_*`, `DEFAR_OIDC_*` (`gabarit/src/main/resources/application.properties`:13-26 ; `ExtensionsDefar.cs`:87-118, refus de démarrer si une variable obligatoire manque) ; `dotnet-react` refuse déjà le mode essai si `DEFAR_OIDC_ISSUER` est présent (`cibles/dotnet-react/AVANCEMENT.md`:158).
- **Parties fournies par le socle** (`ilotsIntegres`, `cibles.js`:8 ; verdict « fournie par la plateforme », `chaine.js`:225) : modèle pour un type qui demande une extension de socle.
- **Chargement des validateurs de types** (`src/types.js`:55-72) : import dynamique, cache par chemin, appel synchrone (`validateur.js`:599-607). Le traducteur suit le même chemin.

## 4. Les primitives

### 4.1 Déclencheurs et effets

La note mettait dans une seule liste des choses de nature différente. On sépare ce qui **déclenche** de ce qui **agit**.

| Déclencheur | État | Forme dans le modèle résolu |
|---|---|---|
| Action d'un utilisateur (API de données, transition, API déclarée) | existe | `entities`, `workflows`, `features.*.api` |
| Événement livré, après la transaction | existe | `subscriptions` |
| **Minuteur** | **nouveau** | `timers` |

| Effet | État | Où il s'écrit |
|---|---|---|
| Écriture au nom du système (création ; modification de l'enregistrement d'un événement) | existe | réaction `create` ; `callApi` vers une API `create` ou `update` ; `set` d'une transition |
| Transition | existe | `callApi` vers une API `transition` |
| Notification | existe | `notify` (transition, réaction) |
| Émission d'un événement | existe | `emit`, `lifecycle` ; **minuteur** ; résultat d'un **appel sortant** |
| **Appel sortant** vers un service déclaré | **nouveau** | réaction `callService` |
| Partie à implémenter | existe | réaction `toImplement`, API `custom` |

Le minuteur n'a qu'un effet : il **émet un événement**. Tout ce qui suit passe par un abonnement ordinaire. Ce choix garde un seul endroit où les effets s'écrivent (les réactions), un seul journal d'échecs, une seule règle de transaction (une réaction en échec n'annule qu'elle-même), et un seul constat de scénario (`emitted`) pour voir qu'un minuteur est passé.

**`forEach` est une forme d'émission, pas une boucle d'actions.** La note demandait s'il manque « boucle sur un filtre ». Oui : sans elle, la clôture de `conges` (section 9.1) serait une partie à implémenter qui cherche puis transitionne, ce qui ne prouverait rien du mécanisme. Mais la boucle se place à l'émission : un minuteur avec `forEach` émet **un événement par enregistrement** retenu par une règle `filter`, avec `record` renseigné. Tout l'existant s'applique alors sans changement : `callApi` vers une API `update` ou `transition` sur `record`, une réaction par enregistrement dans sa propre transaction, un échec par enregistrement consigné à part. Une action « pour chaque enregistrement, faire telle chose » dans la réaction aurait demandé une transaction par itération à l'intérieur d'une réaction, et un journal d'échecs par itération : un second mécanisme pour le même besoin.

### 4.2 Ce qui n'est pas une primitive

- **`callApi`** est un raccourci : il se ramène à une écriture, une transition ou une partie (`evenements.js`:145-159). Il reste une forme de réaction, utile parce qu'il applique les `fields` de l'API déclarée.
- **La partie à implémenter** est l'échappatoire, pas une primitive : son effet n'est pas décrit par le modèle.
- **`workflows`** est une primitive riche du noyau (rubrique de `defar-modele/1`), pas une composition des primitives ci-dessus (section 17).
- **Un minuteur par enregistrement** (« trois jours après la date de début, relancer ») n'est pas proposé : un minuteur périodique avec `forEach` et un filtre sur `today` le couvre, et il reste idempotent dès que la réaction change l'état de l'enregistrement.

### 4.3 Notification et écriture : deux primitives distinctes

Oui. Une notification n'est pas un enregistrement du modèle : elle n'a ni droits, ni validation, ni événement de cycle de vie, ni écran ; elle est rendue à partir d'un modèle et adressée à un login ([`execution.md`](execution.md):321-329). La fondre dans l'écriture obligerait à décrire une entité « notification » dans chaque application. Inversement, une écriture passe par la validation et peut émettre des événements ; une notification jamais.

Le canal `email` d'une notification est en revanche un appel sortant latent, jamais envoyé (`docs/execution.md`:327 ; `chaine.js`:34). Il pourra plus tard reposer sur la file des appels sortants (un service « messagerie » de la plateforme) ; ce n'est pas dans ce chantier.

### 4.4 Ce qui manque encore, et n'est pas proposé

| Manque | Pourquoi pas maintenant |
|---|---|
| Suppression déclarative | Aucun besoin des trois applications ; une partie à implémenter la fait (`supprimer`). |
| Écriture « par clé métier » (créer ou mettre à jour) | Nécessaire à une **synchronisation** vers une table locale (section 18, point 6). Sans elle, une synchronisation répétée crée des doublons. |
| Émission « pour chaque élément de la réponse » d'un appel | Même raison : une liste d'agents rendue par l'annuaire ne tient pas dans une charge utile (les types d'une charge sont ceux du domaine, sans liste). |
| Lecture synchrone d'un service dans une règle | Hors champ (section 22). |

Conséquence à dire clairement : la note présente la synchronisation planifiée (`job` + `service`) comme le substitut de la lecture synchrone. Avec les primitives de ce document, elle n'est **pas** encore possible ; il lui faut les deux primitives de la deuxième et troisième ligne.

## 5. Format du modèle résolu

### 5.1 Pourquoi un ajout dans `defar-modele/1` serait ignoré

Les trois moteurs refusent un autre `format`, mais aucun ne refuse une clé inconnue :

| Moteur | Format | Clé ou rubrique inconnue |
|---|---|---|
| Référence | ne le contrôle pas : il résout en mémoire dans le même processus (`src/execution/demarrage.js`:24-31) | ignorée (`moteur.js`:71-72) |
| `spring-react` | refusé s'il n'est pas `defar-modele/1` (`ChargeurModele.java`:54-57) | ignorée : `Lecture` ne suit pas les clés lues |
| `dotnet-react` | refusé (`ChargeurModele.cs`:32-33) | relevée par `Lecteur.Fin()` puis jetée par `Charger` (`ChargeurModele.cs`:19, 203-220) ; seuls les tests échouent |

Un modèle `defar-modele/1` qui porterait une rubrique `timers` démarrerait donc sur un socle actuel, et le traitement de nuit ne se ferait jamais, sans un mot. Pire, une réaction `callService` inconnue tombe dans la branche « partie à implémenter » en référence et en Java (échec à la livraison, `evenements.js`:103-105, `Evenements.java`:252-259) et est ignorée en .NET (`MoteurProcessus.Evenements.cs`:231-282) : les moteurs divergent déjà sur ce cas.

### 5.2 Règle retenue : format minimal et capacités requises

> La résolution écrit `"format": "defar-modele/1"` quand le modèle n'utilise aucune capacité au-delà de celles de `defar-modele/1`. Sinon elle écrit `"format": "defar-modele/2"` et une liste triée `capabilities`. Un socle qui lit `defar-modele/2` connaît une liste de capacités et **refuse de démarrer** si le modèle en requiert une autre, en la nommant.

```json
{ "format": "defar-modele/2", "capabilities": ["services/1", "timers/1"], "app": { … }, … }
```

| Capacité | Requise quand |
|---|---|
| `timers/1` | `timers` n'est pas vide |
| `services/1` | `services` n'est pas vide, ou une réaction `callService` existe |
| `element:<module>:<type>/<version>` | un élément typé non traduit (ni `workflow`, ni type à traducteur) figure dans `elements` |

Pourquoi cette règle :

- **Aucun modèle existant ne change.** Les trois applications de référence restent en `defar-modele/1`, octet pour octet. Les socles déployés continuent de les exécuter.
- **Le refus est garanti pour les socles déjà déployés**, sans les modifier : ils refusent `defar-modele/2`. C'est la seule clé qu'ils contrôlent ; aucun ajout dans `/1` ne pourrait obtenir ce résultat.
- **Les primitives suivantes n'useront pas le numéro de format.** Une capacité nouvelle (`timers/2`, `upsert/1`) s'ajoute à la liste ; seul un socle qui ne la connaît pas refuse.
- **L'abandon silencieux de `elements` disparaît** (constat 3) : un type sans traducteur produit une capacité, donc un refus partout où l'extension manque.

Rejeté : **`defar-modele/2` pour tous les modèles**, qui ferait refuser par tous les socles déployés des modèles qu'ils savent exécuter ; **un ajout compatible dans `/1`**, ignoré comme on vient de le voir ; **une liste `capabilities` dans `/1`**, que les socles actuels ignoreraient aussi.

Ce que doit faire un socle « v2 » (référence comprise) : accepter `/1` et `/2` ; refuser une capacité inconnue ; et refuser une rubrique de premier niveau qu'il ne connaît pas (le `Lecteur.Fin()` de .NET le sait déjà ; `Lecture` en Java doit apprendre à suivre ses clés ; la référence contrôle `format` et les rubriques au démarrage). Le refus des clés inconnues **à l'intérieur** des objets reste souhaitable mais n'est pas exigé ici : il toucherait tous les chargeurs et n'est pas nécessaire au refus des primitives.

Côté fabrication, le contrat de cible (`src/fabrication/cibles.js`) gagne `capacites: [...]`. Le rang 2 compare les capacités requises à celles de la cible **avant** d'assembler : un manque est un échec du rang 2 avec un message clair (« la cible dotnet-react ne sait pas exécuter timers/1 »). Le bon de livraison liste les capacités requises.

### 5.3 Rubriques nouvelles

| Rubrique | Forme | Contenu |
|---|---|---|
| `capabilities` | tableau trié | seulement en `defar-modele/2` |
| `timers` | tableau | minuteurs (section 7.2) |
| `services` | `{ "module:nom": … }` | services externes et leurs opérations normalisées (section 8.4) |
| `subscriptions` | inchangée | nouvelle forme de réaction `callService` (section 8.3) |
| `elements` | tableau | chaque entrée gagne `provider` (module fournisseur) et `version` (version du type) |

Chaque primitive produite par un traducteur porte `origin: { "type": "<module>:<type>", "version": n, "element": "<identifiant de l'élément>" }`, pour que le bon, le studio et un développeur de cible remontent à l'élément écrit par l'analyste.

## 6. Le traducteur d'un type

### 6.1 Déclaration

```json
"elementTypes": {
  "job": {
    "label": "Traitement planifié",
    "version": 1,
    "schema": "schemas/job.schema.json",
    "validator": "validators/job.js",
    "resolver": "resolvers/job.js",
    "operations": "operations/job.js",
    "migrations": {},
    "references": [ … ]
  }
}
```

- `resolver` (nouveau, facultatif) : le traducteur.
- `version` (nouveau, entier, 1 par défaut) et `migrations` : section 15.
- `operations` (nouveau, facultatif) : section 14.3.
- `generators` : **retiré**. Ce qui dit « cette cible exécute ce type » est le socle, pas le module : la capacité `element:…` et la liste `capacites` de la cible suffisent. Le schéma le rend facultatif, puis le validateur avertit (`generators-obsolete`) ; on le retire du schéma, de [`types-elements.md`](types-elements.md):16-24, de `business-lifecycle/module.json` et du cas valide `fournisseur-de-type.json` (qui montre encore `jmix`).
- `editor` : gardé, sans effet, tant que le studio n'a pas de vue fournie par un type.

`elementType` est fermé (`additionalProperties: false`, `module.schema.json`:169) : ces champs passent par un changement de schéma.

### 6.2 Signature

```js
// resolvers/job.js
export default function traduire(element, ctx) {
  return { timers: [ { id: ctx.id, … } ] };
}
```

| Membre de `ctx` | Rôle |
|---|---|
| `id` | identifiant de l'élément, `<fonctionnalité qualifiée>/<fichier sans .json>` (même convention que les workflows, `resolution.js`:289, 466) |
| `module`, `feature`, `fichier`, `version` | module consommateur, fonctionnalité qualifiée, nom du fichier, version du type |
| `qualifier(nom)` | `module:nom` pour un nom court, inchangé s'il est déjà qualifié |
| `qualifierRegle(nom)`, `expression(expr)` | les réécritures de la résolution (règles qualifiées, `hasRole`), celles déjà passées à `workflow()` (`resolution.js`:352) |
| `domaine` | domaine du module consommateur, en lecture seule (gelé) |
| `lireFichier(chemin)` | texte d'un fichier du **module consommateur**, chemin relatif sans `..` (le contrat OpenAPI d'un service) |

La fonction rend un objet dont les seules clés admises sont des rubriques de primitives : `timers`, `services`, `subscriptions`. Elle ne lève une exception que sur un élément qu'elle ne sait pas traduire (`traduction-en-echec`).

**Synchrone**, comme le validateur (`validateur.js`:599-607) : `resoudreProjet` est synchrone, et les traducteurs sont chargés à l'avance par `chargerTypesFournis` (`src/types.js`:23), qui est asynchrone.

### 6.3 Ce qu'un traducteur peut produire

| Il peut | Il ne peut pas |
|---|---|
| des minuteurs, des services, des abonnements (forme résolue) | créer une entité, un attribut, un droit, une règle, un écran, un événement, une notification, une partie à implémenter |
| citer des éléments existants du modèle, qualifiés | citer un élément d'un autre module non exporté |

Les événements restent déclarés par l'analyste dans `events.json` : ils sont une notion de modularité (exports, abonnements entre modules, [`metamodele.md`](metamodele.md), « Mise en œuvre »), et un abonnement écrit par l'analyste doit pouvoir les citer. Un traducteur qui pourrait créer un événement rendrait les abonnements invérifiables avant traduction.

Identifiants : un minuteur ou un abonnement produit a un `id` égal à `ctx.id` ou qui commence par `ctx.id + "/"` ; un service a l'identifiant `module:<fichier sans .json>`. Le noyau refuse un identifiant hors de ces formes ou en double (`traduction-invalide`).

### 6.4 Déterminisme et vérification

Règles du contrat, écrites dans [`types-elements.md`](types-elements.md) :

- même entrée, même sortie : pas de `Date`, de `Math.random`, d'état gardé entre deux appels, d'accès au réseau ou au disque hors de `ctx.lireFichier` ;
- l'élément et `ctx` sont en lecture seule ;
- aucune dépendance hors du module fournisseur.

Vérifications faites par le noyau, à la **validation** (pour que `npm run valider`, le studio et l'assistant voient les erreurs) et à la **résolution** :

1. Appel sur une copie **gelée en profondeur** de l'élément : une tentative de modification lève une exception (`traduction-en-echec`).
2. Second appel sur une autre copie gelée ; les deux sorties, écrites en JSON canonique, doivent être identiques (`traduction-instable`). Cela attrape l'horloge et le hasard, pas tout ; c'est un filet, pas une preuve.
3. Validation de la sortie par `schemas/primitives.schema.json` (`traduction-invalide`, chemin dans la sortie et rappel de l'élément d'origine).
4. Contrôle des références de la sortie par le validateur global, comme si l'analyste les avait écrites (événement déclaré, règle `filter` de la bonne entité, service et opération connus…), anomalie rapportée sur le fichier de l'élément.

Où il s'exécute : dans le processus Node de l'outillage, avec les mêmes droits que le validateur d'un type (`src/types.js`:55-72, import dynamique sans bac à sable). La confiance repose, comme pour les validateurs, sur le catalogue « versionné et relu » ([`types-elements.md`](types-elements.md):54). Un bac à sable (`node:vm` sans variables globales, ou un *worker* avec le modèle de permissions de Node) est possible plus tard ; c'est une décision d'Ismaël (section 18, point 9).

Le traducteur ne s'exécute **jamais** dans une cible : les cibles ne reçoivent que des primitives.

### 6.5 Type sans traducteur

Un type qui ne se réduit à aucune primitive reste admis. Ses éléments vont dans `elements` (`{ module, feature, file, type, provider, version, document }`) et ajoutent la capacité `element:<fournisseur>:<type>/<version>`. Une cible qui l'exécute la déclare dans `capacites` et la réalise par une extension de son socle, relue par un humain, sur le modèle des parties fournies par le socle (`ilotsIntegres`). Le bon de livraison la porte en **réserve** : « extension de socle `<type>` : code de la plateforme hors de la vérification par le modèle ». C'est l'exception.

### 6.6 Aiguillage par le fournisseur

`resolution.js`:351 aiguille sur `doc.type === 'workflow'`. Il doit aiguiller sur le **fournisseur résolu** (`resoudreType`, `validateur.js`:625-645) : le type `workflow` de `business-lifecycle` va dans `workflows`, un type à traducteur est traduit, tout autre va dans `elements`. `referencesDuType` (`src/references.js`:243-255) prend le premier fournisseur trouvé sans contrôler l'ambiguïté : il doit suivre la même règle.

## 7. Le type `job` et la primitive minuteur

### 7.1 Forme source (module du catalogue `planification`)

```json
{
  "$schema": "https://fabrique.local/catalogue/planification/schemas/job/v1.json",
  "type": "job",
  "label": "Classer les brouillons périmés",
  "description": "Chaque nuit, un brouillon dont la date de début est passée est classé sans suite.",
  "schedule": { "daily": "02:00" },
  "emit": "DemandePerimee",
  "forEach": { "entity": "DemandeConge", "filter": "brouillonsPerimes" }
}
```

| Propriété | Rôle |
|---|---|
| `schedule` | une seule clé parmi `daily` (`"HH:MM"`), `weekly` (`{ "day": "monday", "at": "HH:MM" }`), `monthly` (`{ "day": 1…28 \| "last", "at": "HH:MM" }`), `every` (`"PT15M"`…) |
| `emit` | événement du module |
| `forEach` | facultatif : entité du module et règle `filter` de cette entité |

**Pourquoi pas `{ "every": "P1D", "at": "02:00" }`** comme dans la note. Les durées ISO 8601 sont fixes dans toute la plateforme : un mois vaut 30 jours, un jour 24 heures ([`execution.md`](execution.md):70). « Le 1er de chaque mois » écrit `P1M` changerait de sens d'un document à l'autre. Les périodicités calendaires ont donc leur vocabulaire ; `every` n'accepte que des minutes et des heures.

Validation propre au type (validateur de `planification`) : événement déclaré dans le module (`reference-inconnue`) ; avec `forEach`, l'entité de l'événement est celle de `forEach` (`evenement-de-minuteur-invalide`) ; sans `forEach`, l'événement n'a pas d'entité, et un champ de charge utile avec `from` donne un avertissement (`charge-de-minuteur`, il vaudrait toujours `null`) ; règle `filter` de la bonne entité (`ctx.verifierRegle(…, { usage: "filter" })`) ; périodicité admise (`planification-invalide`).

### 7.2 Forme résolue

```json
"timers": [
  { "id": "conges:saisir-demandes/classement", "module": "conges", "feature": "conges:saisir-demandes",
    "label": "Classer les brouillons périmés",
    "schedule": { "frequency": "daily", "at": "02:00" },
    "emit": "conges:DemandePerimee",
    "forEach": { "entity": "conges:DemandeConge", "filter": "conges:brouillonsPerimes" },
    "origin": { "type": "planification:job", "version": 1, "element": "conges:saisir-demandes/classement" } }
]
```

| `schedule.frequency` | Autres propriétés |
|---|---|
| `daily` | `at` (`HH:MM`) |
| `weekly` | `day` (1 = lundi … 7 = dimanche, ISO 8601), `at` |
| `monthly` | `day` (1 à 28, ou −1 pour le dernier jour du mois), `at` |
| `interval` | `every` : `PT5M`, `PT10M`, `PT15M`, `PT20M`, `PT30M`, `PT1H`, `PT2H`, `PT3H`, `PT4H`, `PT6H`, `PT8H`, `PT12H` |

La traduction normalise : c'est l'exemple même de ce qu'un traducteur fait (une forme commode pour l'analyste, une forme unique pour les moteurs). `day` au-delà de 28 est refusé : « le 31 » n'existe pas tous les mois, et `last` dit ce qu'on veut dire.

### 7.3 Échéances

- **Fuseau** : les échéances `daily`, `weekly`, `monthly` sont des heures **locales**, dans `app.locale.timezone`, comme « aujourd'hui » ([`execution.md`](execution.md):68).
- **Changement d'heure** : une heure locale qui n'existe pas (avance) est décalée de la durée du saut (02:30 devient 03:30 si 02:00-03:00 est sauté) ; une heure locale qui existe deux fois (recul) ne compte qu'une fois, à sa première occurrence. C'est la résolution « indulgente » de `java.time` (`ZonedDateTime.of`) et de NodaTime (`Resolvers.LenientResolver`) ; la référence l'écrit à la main et les vecteurs la fixent.
- **`interval`** : échéances aux multiples de l'intervalle depuis le 1er janvier 1970 à 00:00 UTC. C'est simple, sans changement d'heure ; dans un fuseau à décalage non entier, `PT1H` tombe à la demi-heure locale. C'est écrit.
- **Précision** : une échéance est traitée au premier passage qui la suit. Avec l'horloge réelle, au plus un intervalle de reprise plus tard (`DEFAR_REPRISE`, PT1M par défaut sur `spring-react` ; une minute sur `dotnet-react`).

### 7.4 Sémantique (garantie, toute cible)

Chaque minuteur a un **état** persistant : `derniere` (dernière échéance traitée). Table des socles `defar_minuteur (id, derniere)` ; collection `_timers` dans la référence. À chaque passage, pour chaque minuteur, **dans sa propre transaction** :

1. `due` = la dernière échéance inférieure ou égale à maintenant.
2. Si l'état n'existe pas (minuteur nouveau, ou réinitialisation de l'essai) : `derniere := due`, **sans exécution**. Un minuteur ajouté à une application en service ne rattrape pas le passé.
3. Si `due > derniere` : **une** exécution, puis `derniere := due`. Les échéances manquées pendant un arrêt sont **fusionnées** en cette exécution unique.
4. Exécution : sans `forEach`, émission de l'événement (charge utile vide, `entity` et `record` à `null`). Avec `forEach`, lecture des enregistrements vivants de l'entité qui satisfont la règle, **sans droits** (comme `donnees.chercher` d'une partie, [`execution.md`](execution.md):357), puis émission d'un événement par enregistrement, charge utile tirée de l'enregistrement par les `from` de l'événement, `record` = son identifiant. L'ordre des émissions n'est pas garanti ; aucun scénario ne l'observe.
5. Les événements sont écrits dans la file **dans la même transaction** que la mise à jour de `derniere`, puis livrés comme tout événement.

Une seule exécution par échéance, même avec plusieurs instances : la ligne du minuteur est relue `FOR UPDATE SKIP LOCKED` en tête de sa transaction. Une instance qui la trouve tenue passe au minuteur suivant. Comme l'émission et l'avance de `derniere` sont validées ensemble, une échéance produit ses événements exactement une fois. Cette règle se réalise de la même façon sur les deux socles et dispense de spécifier un verrou de passage, que `dotnet-react` n'a pas.

**Échecs** :

- une erreur transitoire de la base (interblocage, sérialisation, connexion perdue) annule la transaction : l'échéance sera reprise au passage suivant ;
- toute autre erreur (règle à implémenter absente en production, plus de 10 000 enregistrements retenus, évaluation impossible) est consignée dans le journal des échecs (`{ timer, at, code, message }`, `subscription` et `event` à `null`), et `derniere` avance quand même : l'échéance est consommée, la suivante réessaiera. Sans cela, une erreur permanente se répéterait à chaque minute ;
- un minuteur en échec n'empêche jamais les autres (on exige d'emblée ce que [`execution.md`](execution.md):300 ne fait que recommander pour les échéances).

**Limite des événements en chaîne.** Aujourd'hui, la livraison compte tous les événements livrés en un appel, plus de 500 → erreur (`evenements.js`:10, `Evenements.java`:48, `MoteurProcessus.Evenements.cs`:19). Un minuteur `forEach` sur 800 brouillons la dépasserait sans boucle. La limite change de sens dans les trois moteurs : elle compte les événements émis **par des réactions** pendant une livraison, pas ceux qu'une action ou un minuteur a émis. Le nombre d'enregistrements d'une exécution `forEach` est borné à 10 000, comme le repli en mémoire des listes.

**`at` de l'événement** : l'instant du passage, comme pour les relances ([`execution.md`](execution.md):297 ; `workflow.js`:477-516). L'échéance traitée est dans l'état du minuteur, lisible par `GET /api/essai/minuteurs`.

**Horloge d'essai.** Les minuteurs sont traités au même point que les échéances :

| Moment | Référence | `spring-react` | `dotnet-react` |
|---|---|---|---|
| `POST /api/essai/horloge` (avancer ou figer) | échéances, minuteurs, appels dus, livraison, avant la réponse | idem | idem |
| `POST /api/essai/reinitialiser` | état des minuteurs effacé, puis initialisé à l'horloge (règle 2) | idem | idem |
| Figer à un instant antérieur à `derniere` | `derniere` ramenée à la dernière échéance avant l'instant, sans exécution | idem | idem |
| Passage spontané, mode essai | seulement avec `--horloge-reelle` | jamais | **jamais** : à aligner (aujourd'hui `ReprisePeriodique.cs`:22 tourne dès que l'horloge n'est pas figée) |
| Passage spontané, production | — (la référence n'est pas une application de production) | `ReprisePeriodique` (intervalle `DEFAR_REPRISE`) | `ReprisePeriodique` (une minute) |

La règle « aucun passage spontané à l'essai » est nécessaire : sinon un jeu d'essai sans `clock` ou une horloge libérée déclencheraient des traitements entre deux étapes d'un scénario, sur une cible seulement.

## 8. Le type `service` et la primitive appel sortant

### 8.1 Forme source (module du catalogue `integrations`)

Fichier `features/valider-demandes/sirh.json` ; le nom du service est celui du fichier (les éléments sont désignés par leur nom, `CLAUDE.md`), unique dans le module (`service-en-double`).

```json
{
  "$schema": "https://fabrique.local/catalogue/integrations/schemas/service/v1.json",
  "type": "service",
  "label": "SIRH de la direction",
  "contract": "contracts/sirh.openapi.json",
  "auth": "oauth2ClientCredentials",
  "timeout": "PT10S",
  "retries": 5
}
```

| Propriété | Rôle | Défaut |
|---|---|---|
| `contract` | fichier OpenAPI 3.1 en JSON, relatif au dossier du module consommateur | obligatoire |
| `auth` | `none`, `bearer`, `basic`, `apiKey` (`{ "apiKey": "X-Api-Key" }`, nom de l'en-tête), `oauth2ClientCredentials` | `none` |
| `timeout` | délai d'une tentative, `PT1S` à `PT60S` | `PT10S` |
| `retries` | nombre de nouvelles tentatives après la première, 0 à 20 | 5 |

Écarts avec la note, justifiés : pas de champ `name` (le nom est celui du fichier) ; pas de `delivery: { retries, deadLetter }` : `delivery` est déjà le nom de deux choses (section 2), et la file d'erreurs n'est pas une option (un appel en échec définitif est toujours gardé, section 8.5).

### 8.2 Contrat OpenAPI

- Fichier JSON (« métadonnées en JSON », `CLAUDE.md`), OpenAPI 3.1, dans le module consommateur, par exemple `modules/conges/contracts/sirh.openapi.json`. Il décrit le service tel qu'il est ; il n'est pas produit par defar.
- Une **opération** est désignée par son `operationId`. Une opération sans `operationId` n'est pas appelable (`operation-sans-identifiant` ⚠).
- Corps : `application/json` seulement. Paramètres : de chemin (`/agents/{matricule}`) et de requête.
- Schémas : un **sous-ensemble** de JSON Schema, que les trois socles et le simulateur savent contrôler à l'identique : `type` (dont `["string", "null"]`), `properties`, `required`, `additionalProperties`, `enum`, `items`, `format` (`date`, `date-time`), `minimum`, `maximum`, `minLength`, `maxLength`, `pattern`, `$ref` vers `components/schemas`. Le reste (`oneOf`, `allOf`, `discriminator`…) est refusé (`contrat-hors-sous-ensemble`), sauf les annotations (`description`, `example`). Un contrat réel peut demander à être simplifié ; c'est un point douteux (section 21).

La **traduction** lit le contrat (`ctx.lireFichier`), résout les `$ref` et produit, par opération utilisée ou non, une forme normalisée (section 8.4). Aucun socle ne lit d'OpenAPI.

### 8.3 Réaction `callService`

Dans `subscriptions.json` (schéma du noyau) :

```json
{
  "id": "declarer-absence-sirh",
  "label": "Déclarer l'absence au SIRH",
  "event": "DemandeValidee",
  "reaction": {
    "callService": {
      "service": "sirh",
      "operation": "declarerAbsence",
      "with": { "matricule": { "var": "agent" }, "debut": { "var": "dateDebut" }, "fin": { "var": "dateFin" }, "nature": { "var": "type" } },
      "onSuccess": { "emit": "AbsenceDeclaree" },
      "onFailure": { "emit": "DeclarationAbsenceEchouee" }
    }
  }
}
```

- `service` : un service du module (comme `callApi`, qui ne vise que les API du module). Le noyau le vérifie contre les **primitives** produites par les traducteurs, pas contre le type : c'est ce qui permet de garder `service` dans le catalogue (section 18, point 2). Sans le catalogue, le noyau s'abstient, comme pour les transitions.
- `with` : une expression par paramètre, évaluée sur la charge utile, comme `create.set`. Un nom de `with` est un paramètre de chemin, de requête, ou une propriété du corps.
- `onSuccess`, `onFailure` : facultatifs, section 8.5.

Vérification statique (validateur global) :

| Code | Vérifie |
|---|---|
| `service-inconnu`, `operation-inconnue` | le service existe dans le module, l'opération dans son contrat |
| `parametre-inconnu` | chaque clé de `with` est un paramètre ou une propriété du corps (sauf `additionalProperties`) |
| `parametre-manquant` | chaque paramètre de chemin et chaque propriété `required` a une clé dans `with` |
| `parametre-incompatible` | une valeur littérale est valide pour le schéma ; une variable de charge utile a un type compatible (`date` ↔ `format: date`, `integer` ↔ `integer`, `text` ↔ `string`, énumération ↔ `enum` dont les codes sont inclus…) |
| `parametre-peut-etre-vide` ⚠ | un paramètre `required` reçoit un champ de charge utile qui n'est pas `required` |
| `charge-de-reponse` | l'événement de `onSuccess` ou `onFailure` est du module, a l'entité de l'événement écouté (ou aucune), et ses champs n'ont pas de `from` |

### 8.4 Forme résolue

```json
"services": {
  "conges:sirh": {
    "id": "conges:sirh", "module": "conges", "feature": "conges:valider-demandes", "label": "SIRH de la direction",
    "config": "DEFAR_SERVICE_CONGES_SIRH",
    "auth": { "kind": "oauth2ClientCredentials" }, "timeout": "PT10S", "retries": 5,
    "operations": {
      "declarerAbsence": {
        "method": "POST", "path": "/absences", "pathParams": [], "queryParams": [],
        "body": { "type": "object", "required": ["matricule", "debut", "fin"], "additionalProperties": false,
                  "properties": { "matricule": { "type": "string" }, "debut": { "type": "string", "format": "date" },
                                  "fin": { "type": "string", "format": "date" }, "nature": { "type": "string", "enum": ["ANNUEL", "MALADIE", "EXCEPTIONNEL"] } } },
        "response": { "type": "object", "properties": { "referenceSirh": { "type": "string" } } }
      }
    },
    "origin": { "type": "integrations:service", "version": 1, "element": "conges:valider-demandes/sirh", "contract": "sha256:…" }
  }
}
```

Réaction résolue : `{ "callService": { "service": "conges:sirh", "operation": "declarerAbsence", "with": { … }, "onSuccess": { "emit": "conges:AbsenceDeclaree" }, "onFailure": { "emit": "conges:DeclarationAbsenceEchouee" } } }`.

`config` est le préfixe des variables d'environnement, calculé **une fois** par la résolution : `DEFAR_SERVICE_` + module + `_` + nom, en majuscules, `-` remplacé par `_`. Les noms de module et d'élément ne contiennent pas de `_` (kebab-case), le préfixe est donc sans collision.

### 8.5 Sémantique (garantie, toute cible)

**Mise en file.** La réaction `callService` n'appelle rien. Dans sa transaction (son point de reprise dans les socles), elle évalue `with`, contrôle le résultat contre le schéma de l'opération et écrit un **appel** dans la file (`defar_appel` ; `_calls` dans la référence) : service, opération, méthode, chemin avec ses paramètres, corps, clé d'idempotence, état `a_envoyer`, tentative 0, prochaine tentative = maintenant, événement et abonnement d'origine. Si le contrôle échoue (paramètre requis vide), la réaction échoue comme toute réaction : consignée dans les échecs, aucun appel.

Conséquence : **un appel n'existe que si l'action d'origine et la réaction ont été validées.** Une action refusée, une validation à blanc, une réaction annulée ne laissent aucun appel. C'est la propriété « un appel sortant n'est jamais émis par une action qui a échoué » de la note, obtenue par construction. Et une livraison reprise après une erreur transitoire (`MoteurProcessus.Evenements.cs`:146-163) ne double pas l'appel, puisque la mise en file a été annulée avec la tentative précédente.

**Envoi.** Un expéditeur prend un appel dû, **hors de toute transaction tenue pendant l'appel HTTP** :

1. dans une courte transaction : choisir un appel `a_envoyer` ou `a_reprendre` dont la prochaine tentative est due, ou `en_cours` dont le bail a expiré, `FOR UPDATE SKIP LOCKED` ; le passer `en_cours` avec un bail = maintenant + `timeout` + 30 s ; incrémenter la tentative ;
2. hors transaction : la requête HTTP, avec le délai `timeout` ;
3. dans une transaction : l'issue de la tentative, l'état de l'appel, et l'éventuel événement de résultat, écrits ensemble, puis livraison.

Pourquoi : un appel HTTP lent dans une réaction tiendrait le verrou global de livraison (`Evenements.java`:202) et bloquerait toutes les livraisons de l'application, et la réponse de l'utilisateur, puisque la livraison est synchrone dans sa requête (`Ecriture.java`:276). `dotnet-react` a déjà constaté qu'« une livraison longue fait attendre les appels qui livrent après elle » (`cibles/dotnet-react/AVANCEMENT.md`:1036-1037).

**Quand part la première tentative.** En production : dès la validation de la transaction de livraison, par un expéditeur en arrière-plan ; la réponse de l'utilisateur n'attend pas. Les tentatives suivantes et les appels laissés par une instance arrêtée sont pris par la reprise périodique. En mode essai : avant la réponse, comme la livraison des événements ([`scenarios.md`](scenarios.md):246), contre le simulateur.

**Issue d'une tentative.**

| Résultat | Issue |
|---|---|
| `2xx` | `succeeded` ; l'appel est fait |
| `408`, `425`, `429`, `5xx`, délai dépassé, erreur de réseau | `retrying` s'il reste des tentatives, sinon `failed` |
| autre `4xx`, `3xx` (les redirections ne sont pas suivies), corps de réponse illisible quand l'opération en attend un | `failed` aussitôt : réessayer ne changerait rien |

**Délais entre tentatives** (table fixe, sans aléa, pour que les scénarios soient reproductibles) : 1 min, 5 min, 15 min, 1 h, 4 h, puis 4 h. Avec `retries: 5`, le dernier essai a lieu environ 5 h 21 min après le premier. Le délai court à partir de l'**instant de la tentative précédente**, pas de son échéance : après une panne de la plateforme, les tentatives en retard ne partent pas toutes d'un coup vers un service peut-être encore indisponible. Il n'y a pas d'ordre garanti entre les appels, même pour un même enregistrement.

**File d'erreurs.** Un appel `failed` reste dans la file avec sa dernière erreur ; il n'est jamais supprimé ni rejoué automatiquement. Le rejeu en production est une opération d'exploitation (section 18, point 5).

**Idempotence.** Garantie : **au moins une fois**. Une instance arrêtée entre la requête et l'écriture de son issue laisse un appel `en_cours` dont le bail expire ; il est renvoyé. Chaque requête porte l'en-tête `Idempotency-Key: <identifiant de l'événement>:<identifiant de l'abonnement>`, le même à chaque tentative. Un service qui l'ignore peut recevoir un doublon : le bon le dit (section 13).

**Le corps est figé à la mise en file.** Les tentatives suivantes envoient le même corps, même si l'enregistrement a changé entre-temps.

**Authentification** (secrets lus dans les variables de la section 8.6) : `bearer` → `Authorization: Bearer <jeton>` ; `basic` → `Authorization: Basic …` ; `apiKey` → l'en-tête nommé dans le modèle ; `oauth2ClientCredentials` → jeton obtenu sur l'URL de jeton, gardé en mémoire de l'instance jusqu'à son expiration ; un `401` à l'envoi invalide le jeton et compte comme erreur transitoire une fois.

**Résultat.**

- `onSuccess.emit` : à l'issue `succeeded`, émission de l'événement dans la transaction de l'issue. `entity` et `record` sont ceux de l'événement d'origine ; chaque champ de la charge utile prend la propriété **de premier niveau** du corps de réponse qui porte son nom, convertie au type déclaré (absente ou de nature incompatible : `null`). Avec `record`, une réaction `callApi` vers une API `update` peut ranger la réponse sur l'enregistrement (section 9.2).
- `onFailure.emit` : à l'issue `failed`, émission de l'événement ; sa charge utile prend les valeurs de `with` de même nom. L'analyste y branche une notification ou une écriture.

**Bornes** : 500 tentatives au plus par requête d'essai (garde contre une réaction qui rappellerait un service en boucle) ; aucune borne en production autre que `retries`.

### 8.6 Configuration par variables d'environnement

L'adresse et les secrets ne sont jamais dans le modèle ni dans le jeu d'essai. Pour un service de préfixe `DEFAR_SERVICE_CONGES_SIRH` :

| Variable | Pour | Obligatoire en production |
|---|---|---|
| `…_URL` | adresse de base, préfixée aux chemins des opérations | oui |
| `…_JETON` | `bearer` | oui avec `bearer` |
| `…_CLE` | `apiKey` | oui avec `apiKey` |
| `…_UTILISATEUR`, `…_MOT_DE_PASSE` | `basic` | oui avec `basic` |
| `…_JETON_URL`, `…_CLIENT_ID`, `…_CLIENT_SECRET`, `…_PORTEE` | `oauth2ClientCredentials` | oui sauf `…_PORTEE` |

- **En production**, le socle refuse de démarrer si une variable obligatoire manque, en la nommant (comme `ExtensionsDefar.cs`:114-118 pour la base et l'OIDC). `dotnet-react` lit aussi la section `Defar:Services:<préfixe>` de sa configuration, avec priorité, comme pour ses autres réglages.
- **En mode essai**, le socle refuse de démarrer si une variable `DEFAR_SERVICE_*_URL` est présente : « aucun appel ne sort à l'essai » est ainsi vérifiable au démarrage, sur le modèle du refus de `DEFAR_OIDC_ISSUER` à l'essai (`cibles/dotnet-react/AVANCEMENT.md`:158).
- Le gabarit de chaque cible documente la liste des variables du modèle (le bon de livraison la reprend, section 13).

## 9. Exemples tirés de `conges`

Horloge du jeu d'essai : lundi 4 janvier 2027, 08:00 à Dakar (UTC+0, sans changement d'heure). `conges` n'a aujourd'hui ni `events.json`, ni abonnement, ni service.

### 9.1 Classement nocturne des brouillons périmés

**Le choix de l'exemple.** La note propose une « clôture quotidienne des demandes passées ». Lue comme « une demande validée dont la date de fin est passée passe à l'état Clôturée », elle demanderait un état nouveau, et l'état `VALIDEE` sert aujourd'hui de critère à `joursPris` (`domain.json`:57), à `absencesDuMois`, `absencesPrevues` et `demandesValidees` (`features/tableau-de-bord/rules.json`), aux parties `joursPris` et `absencesDuMois` (une implémentation par cible) et à des scénarios de trois fonctionnalités : clore une demande ferait remonter le solde de l'agent et sortir l'absence du tableau de bord. On retient une lecture sans effet de bord, qui exerce la même mécanique : **un brouillon dont la date de début est passée est classé sans suite** (état `ANNULEE`, qui existe, est final et n'entre dans aucun calcul). Le choix revient à l'analyste et au porteur (section 18, point 11).

Ajouts au modèle :

```json
// features/saisir-demandes/workflow.json, transitions
{ "id": "classer", "label": "Classer sans suite", "from": "BROUILLON", "to": "ANNULEE", "roles": ["demandeur"] }

// features/saisir-demandes/rules.json
"brouillonsPerimes": {
  "label": "Brouillons dont la date de début est passée", "usage": "filter", "entity": "DemandeConge",
  "expr": { "and": [ { "==": [{ "var": "statut" }, "BROUILLON"] }, { "<": [{ "var": "dateDebut" }, { "today": [] }] } ] }
}

// events.json (nouveau, racine du module)
"DemandePerimee": { "version": 1, "entity": "DemandeConge", "payload": { "dateDebut": { "type": "date", "from": "dateDebut" } } }

// features/saisir-demandes/feature.json, api
{ "id": "classer-demande", "operation": "transition", "entity": "DemandeConge", "transition": "classer" }

// features/saisir-demandes/subscriptions.json (nouveau)
{ "id": "classer-brouillon-perime", "event": "DemandePerimee", "reaction": { "callApi": "classer-demande" } }

// features/saisir-demandes/classement.json : l'élément job de la section 7.1
```

Le système franchit `classer` sans contrôle de rôle ([`execution.md`](execution.md):251 : « ou si c'est le système qui déclenche » ; `src/execution/workflow.js`:73-74) ; `roles: ["demandeur"]` laisse aussi l'agent classer lui-même un brouillon. Il n'existe pas de transition « réservée au système » : c'est un manque du workflow, signalé en section 21.

Déroulement, sur un jeu `given` qui ajoute deux brouillons d'Awa, `vieux` (début le 3 janvier) et `prochain` (début le 10 janvier) :

| Étape | Horloge après | Échéances traitées | Effet |
|---|---|---|---|
| réinitialisation | lun. 4 janv. 08:00 | aucune : état initialisé à 4 janv. 02:00 | `vieux` reste un brouillon jusqu'à la nuit suivante |
| `wait: P1D` | mar. 5 janv. 08:00 | 5 janv. 02:00 | `DemandePerimee` émis pour `vieux`, classé ; `prochain` intact |
| `wait: PT1H` | mar. 5 janv. 09:00 | aucune | rien |
| `wait: P6D` | lun. 11 janv. 09:00 | 6 au 11 janv. 02:00, **fusionnées** | une exécution : `prochain` classé |

### 9.2 Déclaration de l'absence au SIRH

Ajouts :

- `events.json` : `DemandeValidee` (entité `DemandeConge` ; `agent` depuis `agent`, rendu par la clé métier, le matricule ; `type`, `dateDebut`, `dateFin`, obligatoires) ; `AbsenceDeclaree` (même entité, champ `referenceSirh`, sans `from`) ; `DeclarationAbsenceEchouee` (même entité, champs `matricule`, `debut`, `fin`, sans `from`).
- `workflow.json`, transition `valider` : `onComplete` gagne `{ "emit": "DemandeValidee" }` après la notification existante.
- `domain.json` : attribut `referenceSirh` de `DemandeConge` (`text`, `readOnly`). Les écritures internes passent outre `readOnly` et l'état non modifiable (`moteur.js`:904, 932).
- `module.json` : dépendance `{ "module": "integrations", "version": "^1.0", "uses": ["elementTypes.service"] }` (et `planification` pour 9.1) ; `app.json`, `modules.catalog`.
- `modules/conges/contracts/sirh.openapi.json` : opération `declarerAbsence` (`POST /absences`).
- `features/valider-demandes/sirh.json` : l'élément de la section 8.1.
- `features/valider-demandes/subscriptions.json` : l'abonnement de la section 8.3, et `{ "id": "ranger-reference-sirh", "event": "AbsenceDeclaree", "reaction": { "callApi": "ranger-reference-sirh" } }`, avec dans `feature.json` l'API `{ "id": "ranger-reference-sirh", "operation": "update", "entity": "DemandeConge", "fields": ["referenceSirh"] }`. `callApi` filtre la charge utile par les `fields` de l'API, **par nom** (`evenements.js`:148) : le champ de l'événement doit donc s'appeler `referenceSirh`, et, pour l'exemple, le contrat du SIRH rend une propriété `referenceSirh`. Un vrai contrat ne nommera pas ses propriétés comme notre domaine : section 21, point 7.

Réponse simulée par défaut (`trial.json`, section 11) : `201` avec `{ "referenceSirh": "ABS-2027-0001" }`.

### 9.3 Échec définitif

`features/valider-demandes/subscriptions.json` : `{ "id": "prevenir-drh-declaration", "event": "DeclarationAbsenceEchouee", "reaction": { "notify": { "to": { "role": "drh" }, "template": "declaration-sirh-echouee" } } }`, et le modèle de notification « La déclaration au SIRH de l'absence de {{matricule}} du {{debut}} au {{fin}} a échoué ; elle reste dans la file des appels en échec. » Aucun concept nouveau : l'échec d'un appel devient un événement, et les réactions existantes font le reste.

## 10. Contrat d'API

Rien ne change dans l'API servie aux utilisateurs : `/api/meta/app`, `/api/openapi.json` et le client web ignorent minuteurs et services. Mode essai ([`contrat-api.md`](contrat-api.md), « Mode essai ») :

| Méthode et chemin | Changement |
|---|---|
| `POST /api/essai/reinitialiser` `{ "clock"?, "given"?, "services"? }` | `services` : simulations propres au scénario, qui remplacent celles du jeu d'essai pour les opérations citées (section 11). L'état des minuteurs est effacé puis initialisé à l'horloge ; la file des appels est vidée |
| `POST /api/essai/horloge` | après le changement d'horloge, dans l'ordre : échéances, minuteurs échus, livraison, tentatives d'appel dues, livraison ; jusqu'à épuisement, avant la réponse |
| `GET /api/essai/appels?depuis=n` | **nouveau** : une entrée par tentative → `{ "items": [{ "id", "call", "service", "operation", "attempt", "method", "path", "body", "key", "status", "timeout", "outcome", "at", "event", "eventId", "subscription" }], "total" }`. `service` qualifié ; `status` `null` si délai dépassé (`timeout: true`) ; `outcome` : `succeeded`, `retrying`, `failed` |
| `GET /api/essai/minuteurs` | **nouveau**, un état et non un journal : `{ "items": [{ "id", "last", "next" }] }`, dernière échéance traitée et prochaine échéance |
| `GET /api/essai/echecs?depuis=n` | une entrée peut porter `timer` (minuteur en échec) ; `subscription`, `event` et `eventId` valent alors `null` |

`next` sert aux contrôles dérivés : il expose le calcul des échéances d'une cible, que la chaîne compare à l'oracle (section 13).

## 11. Jeu d'essai : le simulateur

`trial.json` gagne une clé `services` (aujourd'hui fermé : `schemas/trial.schema.json`, `additionalProperties: false`) :

```json
"services": {
  "conges:sirh": {
    "declarerAbsence": { "status": 201, "body": { "referenceSirh": "ABS-2027-0001" } }
  }
}
```

| Forme d'une simulation | Effet |
|---|---|
| `{ "status", "body"? }` | chaque tentative reçoit cette réponse |
| `[ r1, r2, … ]` | séquence : la tentative n reçoit `rn`, la dernière se répète ; un compteur par opération, remis à zéro par la réinitialisation |
| `{ "timeout": true }` | la tentative est traitée comme un délai dépassé, sans attente réelle |

- Une opération utilisée et non simulée répond `200` avec un corps vide, et le validateur avertit (`appel-non-simule` ⚠, réserve au bon) : une valeur par défaut silencieuse cacherait un oubli.
- Le simulateur **contrôle la requête** contre le schéma de l'opération et répond `400` si elle n'y est pas conforme, comme le ferait un service sérieux. C'est ce qui rend utiles, à l'essai, le sous-ensemble de JSON Schema et ses vecteurs.
- Le simulateur est la même chose sur toutes les cibles : une table de réponses dans le jeu d'essai. Il n'est **jamais** présent hors du mode essai.
- La résolution recopie `services` dans `essai.json` ([`scenarios.md`](scenarios.md):49 ; `resolution.js`:504-510). Un scénario peut porter `services` (même forme, noms courts qualifiés par le module du scénario), transmis à `POST /api/essai/reinitialiser`.
- Les réponses sont statiques : pas de gabarit qui reprendrait la requête (section 21).

## 12. Scénarios

Nouveau constat **`called`** : ensemble exact (avec répétitions, ordre indifférent) des tentatives apparues dans `/api/essai/appels` pendant l'étape ; chaque tentative attendue ne compare que ce qu'elle cite : `service`, `operation` (noms courts du module du scénario), `body` (inclusion : seules les propriétés citées sont comparées, avec les règles de comparaison des valeurs, [`scenarios.md`](scenarios.md):162-167), `status`, `timeout`, `outcome`. `[]` : aucune tentative.

Règle commune ajoutée, sur le modèle des réactions en échec : **une tentative d'issue `failed` pendant l'étape la fait échouer, sauf si l'étape porte `called` et l'attend.** Les tentatives `retrying` ne font rien échouer. Un minuteur en échec (journal des échecs) fait échouer l'étape comme une réaction.

L'exécuteur ajoute le repère `appels` à `reperes` (`src/execution/scenarios.js`:66).

```json
{
  "id": "declaration-sirh-reprise",
  "label": "Le SIRH est indisponible deux fois ; la déclaration de l'absence est reprise puis acceptée",
  "services": { "sirh": { "declarerAbsence": [ { "status": 503 }, { "timeout": true }, { "status": 201, "body": { "referenceSirh": "ABS-2027-0042" } } ] } },
  "steps": [
    { "as": "awa", "create": "DemandeConge", "name": "demande", "transition": "soumettre",
      "with": { "type": "ANNUEL", "dateDebut": "2027-02-01", "dateFin": "2027-02-05" } },
    { "label": "Moussa valide : la déclaration part et échoue",
      "as": "moussa", "transition": "valider", "on": "demande",
      "expect": { "emitted": ["DemandeValidee"],
                  "called": [ { "service": "sirh", "operation": "declarerAbsence",
                                "body": { "matricule": "A001", "debut": "2027-02-01", "fin": "2027-02-05" },
                                "status": 503, "outcome": "retrying" } ] } },
    { "wait": "PT1M", "expect": { "called": [ { "operation": "declarerAbsence", "timeout": true, "outcome": "retrying" } ] } },
    { "wait": "PT5M", "expect": { "called": [ { "operation": "declarerAbsence", "status": 201, "outcome": "succeeded" } ],
                                  "emitted": ["AbsenceDeclaree"] } },
    { "as": "khady", "read": "demande", "expect": { "values": { "referenceSirh": "ABS-2027-0042" } } }
  ]
}
```

Scénarios à ajouter à `conges` :

| Scénario | Ce qu'il montre |
|---|---|
| `classement-brouillons-perimes` | déroulement de 9.1 : une échéance, une exécution ; rien entre deux échéances ; fusion sur `P6D` |
| `declaration-sirh` | validation → un appel conforme, `referenceSirh` rangée |
| `declaration-sirh-reprise` | ci-dessus |
| `declaration-sirh-echec` | `[{ "status": 503 }]` répété : six tentatives sur `PT1M`, `PT5M`, `PT15M`, `PT1H`, `PT4H` ; la dernière `failed` attendue, `notified: [{ "to": "khady", "template": "declaration-sirh-echouee" }]` |
| `declaration-sirh-refus` | `{ "status": 422 }` : `failed` dès la première tentative, aucune reprise |
| `pas-de-declaration-sans-validation` | refus de la DRH (`refuser`), validation à blanc de `valider` : `called: []` |
| **tenu à l'écart** `primitives-limites` | demande validée qui commence le jour même (aucun classement), brouillon dont la date de début est aujourd'hui (pas périmé : `<` strict), passage de minuit, `P6D` qui ne doit donner qu'une exécution |

Le scénario tenu à l'écart protège ici le modèle contre l'assistant qui l'écrit (les scénarios sont « jouables par l'IA sans voir les holdouts »), pas une partie à implémenter : il n'y en a pas dans ces exemples.

Les exigences de `requirements.json` (« les brouillons périmés sont classés chaque nuit », « toute absence validée est déclarée au SIRH ») gagnent ces scénarios dans `verifiedBy`.

## 13. Contrôles dérivés et bon de livraison

Nouvelles familles de `src/fabrication/controles.js` (rang 4), jouées en boîte noire contre une application en mode essai :

| Famille | Ce qui est vérifié |
|---|---|
| `minuteurs` | Pour chaque minuteur : après réinitialisation, `next` de `/api/essai/minuteurs` est l'échéance calculée par l'oracle ; horloge figée une seconde avant `next` : aucun événement ; une seconde après : une exécution (un événement, ou autant que d'enregistrements retenus par la règle selon l'oracle) ; même instant figé à nouveau : rien ; trois périodes d'un coup : une seule exécution. |
| `appels` | Pour chaque transition qui émet un événement écouté par un `callService` : un persona sans droit la déclenche (refus) et la valide à blanc (`…/validate`) : aucune tentative, aucun événement. Pour chaque `callService`, avec une simulation `[503, 201]` passée à la réinitialisation et une charge utile calculée par l'oracle sur un enregistrement du jeu d'essai : deux tentatives, même `key`, `attempt` 1 puis 2, la seconde après `PT1M` exactement ; le corps est conforme au schéma de l'opération. |
| `reference` (étendue) | Pour chaque scénario rejoué, le journal des appels de la cible et celui de l'oracle ont les mêmes tentatives (service, opération, corps, issue). |

Au rang 2, la chaîne démarre l'application en mode essai **avec** une variable `DEFAR_SERVICE_<…>_URL` factice et vérifie qu'elle refuse de démarrer, puis la démarre sans. C'est la preuve qu'aucun appel ne peut sortir à l'essai.

**Ce que la chaîne ne peut pas vérifier**, et qui va dans « Hors du champ » (`chaine.js`:30-37) :

- « Le comportement du vrai service externe : seuls son contrat (OpenAPI) et des réponses simulées sont vérifiés. »
- « Le fonctionnement à plusieurs instances (minuteurs, appels sortants, livraison) : vérifié par les tests du socle, pas par la chaîne. » La note demandait un contrôle dérivé « même avec deux instances » : la chaîne joue une seule application (`chaine.js`:200), et `spring-react` n'a pas de passage périodique en mode essai. Le contrôle juste est un test de socle (deux moteurs sur la même base, comme `ReprisePeriodiqueTest.java`:27-31). Un rang « deux instances » est possible plus tard (section 21).
- « La ponctualité des minuteurs avec l'horloge réelle (au plus un intervalle de reprise de retard). »

**Réserves** ajoutées au bon : opération appelée sans simulation (`appel-non-simule`) ; opération appelée qu'aucun scénario ne constate (`called`) ; appel sans `onFailure` (« un échec définitif ne se voit que dans la file des appels en échec ») ; garantie « au moins une fois » (« le service doit tenir compte de l'en-tête `Idempotency-Key`, sinon une déclaration peut être reçue deux fois ») ; extension de socle (section 6.5) ; options d'événement sans effet (section 16).

**Section nouvelle du bon** « Services et traitements planifiés » : chaque service (contrat et son empreinte, opérations utilisées, variables d'environnement à fournir), chaque minuteur (périodicité en clair dans le fuseau de l'application, événement émis), et les capacités requises.

## 14. Outillage

### 14.1 Validation

Codes nouveaux du validateur global (en plus de ceux des sections 7.1 et 8.3) :

| Code | Fichier | Vérifie |
|---|---|---|
| `traduction-en-echec` | élément | le traducteur a levé une exception |
| `traduction-invalide` | élément | la sortie n'est pas conforme à `schemas/primitives.schema.json`, ou un identifiant est hors forme ou en double |
| `traduction-instable` | élément | deux appels ont rendu deux sorties différentes |
| `type-element-perime` | élément | version de l'élément inférieure à celle du type (section 15) |
| `contrat-illisible`, `contrat-hors-sous-ensemble`, `operation-sans-identifiant` ⚠ | élément `service` | contrat OpenAPI (8.2) |
| `simulation-inconnue` | trial.json, scenarios.json | service ou opération simulés inconnus |
| `appel-non-simule` ⚠ | trial.json | opération appelée sans simulation |
| `option-sans-effet` ⚠ | events.json | `delivery.retries`, `delivery.deadLetter` (section 16) |
| `generators-obsolete` ⚠ | module.json | `generators` d'un type |

[`orientation.md`](orientation.md):121 promettait un « signalement du validateur » quand le modèle utilise une tâche planifiée ou une intégration sortante. Faute de type, rien ne pouvait le déclencher ; il devient sans objet.

### 14.2 Renommage

Les `references` du type `job` : `/forEach/entity` (genre `entite`), `/forEach/filter` (`regle`, entité `@/forEach/entity`). Celles du type `service` : aucune vers le domaine. Dans `REFERENCES_NOYAU` (`src/references.js`) : `/subscriptions/*/reaction/callService/with/*` (expressions sur la charge utile, traitées comme le `when` des abonnements).

Ce que le renommage ne sait toujours pas faire : renommer un événement (`/emit` d'un job, `onSuccess`, `onFailure`), un service, un type ou le fichier d'un élément. `renommer` ne connaît que les entités, membres, rôles et règles (`src/edition.js`:277-301), et les genres admis dans `references` n'ont ni événement ni service (`module.schema.json`:152). Le même manque existe déjà pour l'`emit` des workflows. Renommer le fichier d'un job change l'identifiant de son minuteur, donc perd son état : section 21.

### 14.3 Opérations typées apportées par un type

```js
// operations/job.js
export default {
  planifier: {
    label: 'Planifier un traitement',
    parametres: { /* JSON Schema des paramètres */ },
    appliquer(element, params, ctx) { return { type: 'job', … }; },   // element : null à la création
  },
  modifierPlanification: { … },
  resumer(avant, apres) { return 'Chaque nuit à 02:00 (Dakar) : brouillons périmés → « Demande périmée »'; },
};
```

- Le noyau expose chaque opération à l'assistant sous un nom dérivé du type (`job.planifier` ; forme exacte à fixer avec les contraintes de nom des outils MCP), avec ses paramètres. Il charge l'élément, appelle `appliquer` (pure, comme un traducteur), valide le résultat par le schéma et le validateur du type, et l'écrit dans l'espace comme toute opération (proposition tracée, retour en arrière).
- Une opération de type ne touche que son élément. Ce qui va ailleurs passe par les opérations du noyau.
- `resumer` remplace, pour ce type, le résumé générique de `src/comparaison.js` (qui ne traite aujourd'hui que le workflow, l. 960).
- L'assistant ne voit d'un module que les noms de ses `elementTypes` (`src/assistant/outils.js`:274) ; il verra aussi leurs opérations.

Les opérations du workflow restent dans le noyau (`src/edition.js`:482-530) ; les déplacer dans `business-lifecycle` serait possible, sans urgence.

Le noyau gagne aussi les opérations qui **manquent déjà** et dont les primitives ont besoin : `ajouterEvenement` (événement et charge utile) et `ajouterAbonnement` (abonnement et sa réaction, dont `callService`). L'assistant n'a aujourd'hui aucune opération typée pour `events.json` ni `subscriptions.json` (seul `exporter` connaît le genre `evenement`, `outils.js`:47).

Le studio : vue générique de l'élément (JSON et résumé) en premier ; une vue propre au type (`editor`) plus tard.

## 15. Version des types et migration

- `elementTypes.<type>.version` : entier, 1 par défaut. Il change quand un élément valide pour l'ancienne version ne l'est plus pour la nouvelle.
- **L'élément porte sa version par son `$schema`**, déjà présent dans les trois `workflow.json` (`…/workflow/v1.json`). Le `$id` du schéma du type suit `…/v<version>.json`. Un élément sans `$schema` est de version 1. Aujourd'hui le `$id` du workflow porte `v1` alors que le module est en 2.1.0 (`workflow.schema.json`:3, `module.json`:6) : deux numérotations sans lien ; la version du type les relie.
- Un type n'a qu'**une version courante** ; le traducteur ne connaît qu'elle. Un élément d'une version antérieure est une **erreur** (`type-element-perime`) : la résolution ne le traduit pas.
- `migrations: { "2": "migrations/job-2.js" }` : pour chaque version, un module qui exporte `migrer(element) → element`, pure, de la version précédente à celle-ci. Une version sans migration rend l'erreur définitive (« réécrire l'élément »).
- L'outillage d'édition applique les migrations par une opération tracée, `migrerElements({ module, type })`, qui enchaîne les migrations nécessaires sur tous les éléments du type, met à jour leur `$schema` et rend un résumé par élément. Elle passe par une proposition, comme un renommage : l'analyste la voit et l'accepte. Rien n'est migré à la résolution.
- Les schémas de types partagent une instance Ajv et un `$id` déjà enregistré n'est pas réenregistré (`src/types.js`:43-44) : deux versions d'un type de même `$id` se masqueraient. Avec la version dans le `$id`, et une seule version courante par module, ce cas ne se présente pas ; le chargement le refuse s'il arrive.
- Règle de publication du catalogue (à écrire, rien ne la contrôle aujourd'hui : le catalogue ne garde qu'une version par module, `src/projet.js`:243-245) : une nouvelle version d'un type impose une version majeure du module, pour que la contrainte de dépendance (`^1.0`) protège les projets qui ne l'ont pas encore migré.

## 16. Options `delivery` et `external` des événements

`gestion-salles` et `suivi-achats` déclarent `delivery: { orderedByEntity, retries: 5, deadLetter: true }` (`examples/gestion-salles/modules/reservations/events.json`:16 ; `examples/suivi-achats/modules/achats/events.json`:17), et `suivi-achats` un événement `external: true` (`DemandeSoldee`, l. 24). Aucune cible n'en fait rien, et leurs bons ne le disent pas.

| Option | Ce qui se passe de fait | Décision proposée |
|---|---|---|
| `orderedByEntity` | garanti, et même plus : ordre total des événements sous un livreur unique ([`execution.md`](execution.md):316) | documentée comme garantie ; aucun avertissement |
| `retries` | une réaction en échec n'est jamais reprise | avertissement `option-sans-effet`, réserve au bon ; retrait au prochain changement du schéma `events` |
| `deadLetter` | tout échec est consigné, sans rejeu | idem : la file d'erreurs n'est pas une option |
| `external` | aucune publication vers un tiers, aucune route de réception hors essai | reste une **déclaration de visibilité** (contrat publié plus tard) ; publier vers un tiers s'écrit explicitement par un abonnement `callService` vers le service du tiers. Pas de transport configurable dans le manifeste ([`metamodele.md`](metamodele.md):662, 723 à corriger) |

Pourquoi ne pas donner un effet à `retries` pour les réactions : une réaction est une écriture locale ; un échec y vient presque toujours d'une règle ou d'une donnée, que la reprise ne corrigera pas. La reprise a du sens pour un appel sortant, et c'est là qu'elle est mise (section 8.5).

## 17. Workflow en primitives : faisabilité

Hors du chantier, et non planifié. Deux choses différentes se cachent derrière « réécrire le workflow en primitives » :

- **Faire traduire le workflow par un traducteur de `business-lifecycle`.** La fonction `workflow()` de `src/resolution.js`:446-500 et les notifications intégrées (l. 11-24) produisent déjà une primitive, la rubrique `workflows`. Les déplacer dans `resolvers/workflow.js` ne change rien pour les moteurs : coût faible (un fichier déplacé, l'aiguillage de la section 6.6), gain modeste mais réel (le noyau de l'outillage ne connaît plus le workflow ; les opérations d'édition et le résumé peuvent suivre). C'est la suite naturelle une fois le mécanisme éprouvé par `job`.
- **Exprimer le workflow avec les primitives de ce document.** Les transitions (gardes, `requires`, `onComplete`) sont déjà une primitive du noyau, la « transition ». Les circuits d'approbation ne se réduisent à rien de ce qui est proposé : état persistant par enregistrement (`defar_approbation`), tâches (`/api/tasks`), approbateurs recalculés, délais relatifs à l'ouverture d'une étape (des minuteurs par enregistrement, écartés en 4.2), règle `awaitingDecision` fournie par le socle, verrouillage entre transactions (écarts D19, D20, [`execution.md`](execution.md):300). Il faudrait une primitive « circuit » aussi riche que le code actuel : on déplacerait la complexité sans la réduire, au prix d'une refonte des trois moteurs et de leurs tests. Ce n'est pas rentable.

## 18. Points à trancher par Ismaël

Chaque point donne les options et une valeur par défaut recommandée.

**1. Ordre des chantiers.** La question de la note (« avant ou après la fin de `dotnet-react` ») ne se pose plus ainsi : les étapes 0 à 5 de `dotnet-react` sont faites, avec les trois applications conformes et la comparaison à l'oracle sans écart non expliqué ([`cibles/seconde-cible.md`](cibles/seconde-cible.md):148-170). Il reste l'annuaire persistant, l'OIDC réel et l'image de conteneur. La vraie question : faut-il porter chaque primitive sur **deux** socles déjà conformes ?

| Option | Pour | Contre |
|---|---|---|
| a. Spécification, référence et `conges` d'abord (étapes 1 à 5), puis `spring-react`, puis `dotnet-react` aussitôt après | la spécification est éprouvée par un second socle écrit **depuis la documentation seule**, ce qui a déjà corrigé 55 écarts de spécification | deux portages |
| b. `spring-react` seul, `dotnet-react` plus tard | moins de travail immédiat | `dotnet-react` refusera tout modèle qui utilise ces primitives (`defar-modele/2`) : il ne pourra plus livrer `conges` |
| c. Reporter tout le chantier | rien | les deux besoins restent hors de la fabrique |

**Recommandé : a.** Les primitives ne sont déclarées livrables que quand les deux socles passent les scénarios et les familles nouvelles. Ordre de grandeur, non mesuré : 3 à 5 jours-agent par socle (table et calcul des échéances, file des appels, client HTTP et OAuth, simulateur, routes d'essai), à comparer aux 10 à 14 jours estimés pour tout le socle .NET.

**2. Où vivent `job` et `service`.**

| Option | Pour | Contre |
|---|---|---|
| a. Deux modules du catalogue, `planification` et `integrations` ; primitives (`timers`, `services`, `callService`) dans le noyau | c'est ce qu'annoncent [`types-elements.md`](types-elements.md):3 et [`metamodele.md`](metamodele.md), section 5 ; seule façon d'**éprouver** le traducteur, la version des types et les opérations apportées par un type ; versions indépendantes du noyau | une dépendance de plus à déclarer (version obligatoire) ; `callService`, du noyau, cite une primitive produite par un type |
| b. Dans le noyau, comme les événements (`jobs.json`, `services.json` à la racine du module) | plus simple pour l'analyste ; même raisonnement que pour les événements : `callService` les cite | les événements sont du noyau parce qu'ils sont une notion de **modularité** (exports, abonnements entre modules) ; un service n'en est pas une dans ce document (il ne vise que son module). Le mécanisme des types resterait sans second utilisateur |
| c. `job` au catalogue, `service` au noyau | un seul utilisateur du traducteur | mélange difficile à expliquer |

**Recommandé : a.** Le noyau connaît les primitives ; le catalogue apporte les notions. Le noyau vérifie `callService` contre les primitives produites, pas contre le type (section 8.3).

**3. Forme d'un `job`.**

| Option | Pour | Contre |
|---|---|---|
| a. Émettre un événement, une seule fois | la plus simple | la clôture de `conges` devient une partie à implémenter (chercher, puis transitionner) : rien n'est prouvé |
| b. Émettre un événement **une fois, ou une fois par enregistrement** d'une règle `filter` (`forEach`) | réutilise tout l'existant (réaction par enregistrement, `callApi` sur `record`, échecs par enregistrement) | change la limite des événements en chaîne dans trois moteurs (section 7.4) |
| c. « Pour chaque enregistrement, faire telle action » dans le job | une seule déclaration | second mécanisme de transactions et d'échecs, à côté des réactions |

**Recommandé : b.**

**4. Format du modèle résolu.**

| Option | Effet |
|---|---|
| a. Ajout compatible dans `defar-modele/1` | **ignoré sans bruit** par les trois moteurs actuels (section 5.1) |
| b. `defar-modele/2` pour tous les modèles | tous les socles déployés refusent aussitôt des modèles qu'ils savent exécuter |
| c. `defar-modele/2` **seulement** pour un modèle qui requiert une capacité, avec `capabilities` | rien ne change pour les modèles existants ; refus garanti ailleurs ; les primitives suivantes n'usent plus le numéro |

**Recommandé : c.**

**5. Échec définitif d'un appel sortant.**

| Option | Pour | Contre |
|---|---|---|
| a. File d'erreurs seule | aucun concept nouveau | personne n'est prévenu |
| b. File d'erreurs + `onFailure: { emit }` que l'analyste branche sur une notification ou une écriture | tout passe par les réactions existantes ; l'analyste choisit qui est prévenu (rôle d'exploitation ou métier) | une ligne de modèle de plus ; l'assistant doit la proposer |
| c. Une tâche visible d'un rôle d'exploitation, intégrée | rien à écrire | un rôle et une notion de tâche que le modèle ne connaît pas (les tâches sont celles des circuits) |

**Recommandé : b**, avec une réserve au bon quand `onFailure` manque. Sous-question : le **rejeu** d'un appel en échec en production. Recommandé pour la première version : pas d'API, une procédure d'exploitation documentée par cible (repasser un appel à `a_reprendre`) ; une API d'exploitation authentifiée plus tard si le besoin est réel.

**6. Lecture synchrone d'un service dans une règle.** **Recommandé : confirmée hors champ.** Elle lie la disponibilité de l'application à celle du service, et ne se joue pas en SQL dans un filtre. Mais il faut savoir que le substitut annoncé par la note, une synchronisation planifiée vers une table locale, demande deux primitives qui ne sont **pas** dans ce document (section 4.4) : émission par élément d'une réponse, et écriture par clé métier. À décider : les ajouter dans une seconde version, ou attendre un besoin réel.

Autres décisions qui reviennent à Ismaël :

**7. Priorité par rapport au second essai pilote** (`CLAUDE.md`, « À faire » n° 1). Recommandé : étapes 1 à 5 avant le pilote si son besoin réel comporte un traitement de nuit ou un appel à un SIRH (le studio et l'aperçu tournent sur la référence) ; sinon après.

**8. Options d'événement sans effet** (section 16). Recommandé : `orderedByEntity` documenté comme garanti, avertissement pour `retries` et `deadLetter`, retrait au prochain changement du schéma `events` ; `external` reste une déclaration, sans transport.

**9. Confiance accordée au code des types** (validateur, traducteur, opérations, migrations). Recommandé : la même que pour les validateurs aujourd'hui (catalogue de l'organisation, relu), avec les contrôles de 6.4 ; bac à sable seulement si des types de tiers entrent au catalogue.

**10. Retrait de `generators`** et des mentions de génération de code dans [`metamodele.md`](metamodele.md), sections 5 et 6. Recommandé : oui.

**11. Exemple de `conges`.** Recommandé : classement des brouillons périmés (section 9.1), sans état nouveau. La « clôture des demandes validées passées » demanderait un état et la reprise de `joursPris`, de trois règles, des parties `joursPris` et `absencesDuMois` sur chaque cible et de scénarios de trois fonctionnalités.

## 19. Ordre de réalisation proposé, après validation

Les huit étapes de la note, ajustées. Chaque étape se termine par ses contrôles, pas par une déclaration. La spécification précède le code à chaque étape, pour que `dotnet-react` puisse suivre depuis la documentation seule.

**Étape 1 — Schémas et types.**
`schemas/module.schema.json` (`resolver`, `version`, `operations`, `migrations`, `generators` facultatif), `schemas/subscriptions.schema.json` (`callService`), `schemas/trial.schema.json` et `schemas/scenarios.schema.json` (`services`, `called`), nouveau `schemas/primitives.schema.json` ; `examples/catalogue/planification/` et `examples/catalogue/integrations/` (module, schéma, validateur, traducteur) ; `tests/valides/`, `tests/invalides/` et `tests/invalides/attendus.json` ; `docs/types-elements.md`, `docs/schemas.md`, `docs/metamodele.md`.
Sortie : `npm test` vert ; cas valides et invalides pour chaque forme (périodicités, `forEach`, `auth`, simulations, `called`) ; `examples/gestion-salles` valide et inchangé.

**Étape 2 — Validation et résolution.**
`src/types.js` (chargement des traducteurs, opérations, migrations), `src/validateur.js` (appel des traducteurs, codes de 14.1, `callService`, aiguillage par fournisseur), `src/resolution.js` (traduction, `timers`, `services`, `capabilities`, format minimal, `origin`, `provider` et `version` dans `elements`), `src/references.js` ; `docs/modele-resolu.md`, `docs/validateur.md`.
Sortie : mutations du validateur (une anomalie par code) ; traducteur volontairement instable → `traduction-instable` ; sortie hors schéma → `traduction-invalide` ; les trois applications de référence résolues **octet pour octet** comme avant (`defar-modele/1`) ; un modèle à minuteur résolu en `defar-modele/2` avec `capabilities`.

**Étape 3 — Moteur de référence.**
D'abord `docs/execution.md` (« Minuteurs », « Appels sortants », limite des événements en chaîne, passage spontané à l'essai) et `docs/contrat-api.md` (section 10) ; puis `src/execution/minuteurs.js` et `src/execution/appels.js` (nouveaux), `evenements.js`, `workflow.js` (point d'entrée temporel commun), `api.js`, `moteur.js` (refus d'une capacité ou d'une rubrique inconnue), `scenarios.js` (`called`, repère `appels`, `services` à la réinitialisation) ; vecteurs `tests/vecteurs/minuteurs.json` et `tests/vecteurs/services.json`.
Sortie : vecteurs verts ; tests d'exécution (section 20) ; scénarios existants des trois applications inchangés et verts.

**Étape 4 — Application de référence.**
`examples/conges` (section 9), `requirements.json`, scénarios de la section 12 dont `primitives-limites` tenu à l'écart ; `docs/pilote-conges.md` (suites).
Sortie : `npm run valider` et `npm run scenarios -- examples/conges` verts sur la référence ; bon de livraison de `conges` sur la cible `reference` avec la section « Services et traitements planifiés ».

**Étape 5 — Contrôles dérivés et bon.**
`src/fabrication/controles.js` (familles `minuteurs`, `appels`, extension de `reference`), `src/fabrication/chaine.js` (« Hors du champ », réserves, capacités au rang 2, démarrage refusé avec une adresse de service), `src/fabrication/cibles.js` (`capacites`) ; `docs/fabrication.md`.
Sortie : contrôles vérifiés par mutation (`tests/fabrication.test.js`) : un minuteur qui s'exécute deux fois, un appel mis en file avant la validation, une clé qui change d'une tentative à l'autre, un délai de reprise faux sont relevés.

**Étape 6 — `spring-react`.**
Table `defar_minuteur`, file `defar_appel`, minuteurs dans `ReprisePeriodique` (ligne par minuteur `FOR UPDATE SKIP LOCKED`, pas le verrou de passage), expéditeur en arrière-plan, client HTTP et OAuth, variables d'environnement, simulateur et routes d'essai, chargeur « v2 » (`capabilities`, rubriques inconnues refusées) ; `docs/cibles/spring-react.md`, `cibles/spring-react/AVANCEMENT.md`.
Sortie : vecteurs ; tests de socle à deux moteurs sur une même base (une exécution par échéance, un envoi par tentative) ; scénarios de `conges` ; familles `minuteurs`, `appels` et `reference` à 100 % ; bons des trois applications refaits.

**Étape 7 — Assistant et studio.**
Opérations apportées par un type (`src/assistant/outils.js`, `outils-mcp.js`, `src/edition.js`), `ajouterEvenement`, `ajouterAbonnement`, `migrerElements`, résumés (`src/comparaison.js`), vue générique d'un élément dans le studio ; `docs/assistant.md`, `docs/edition.md`.
Sortie : l'assistant (moteur `simule`) cadre le classement de 9.1 et la déclaration de 9.2 sans opération générique `ajouter` ; une migration de démonstration (job v1 → v2 dans les tests) appliquée et tracée.

**Étape 8 — `dotnet-react`**, selon le point à trancher 1 (recommandé : aussitôt après l'étape 6), écrit depuis la documentation seule.
Sortie : mêmes contrôles qu'à l'étape 6 ; passage périodique désactivé en mode essai ; comparaison à l'oracle sans écart non expliqué ; écarts de spécification relevés reportés dans `docs/execution.md`.

## 20. Tests à écrire

- **Schémas** : cas valides (job quotidien, hebdomadaire, mensuel `last`, intervalle, avec et sans `forEach` ; service par type d'authentification ; simulation simple, séquence, délai dépassé ; constat `called`) et invalides (`every: "P1D"`, `day: 31`, `every: "PT7M"`, `retries: 21`, `timeout: "PT2M"`, réaction à deux clés), avec l'erreur attendue.
- **Validateur par mutations** de `conges` : un cas par code des sections 7.1, 8.3 et 14.1, chacun produisant exactement l'anomalie attendue.
- **Traducteurs** : déterminisme (deux appels), élément gelé, sortie hors schéma, identifiant en double, traducteur absent (élément dans `elements`, capacité `element:…`).
- **Résolution** : format minimal ; `capabilities` triées ; les trois applications inchangées ; nom des variables (`rh-socle` → `DEFAR_SERVICE_RH_SOCLE_…`).
- **Vecteurs `tests/vecteurs/minuteurs.json`**, joués par les trois moteurs : prochaine échéance pour chaque périodicité, à partir d'un instant et d'un fuseau ; Africa/Dakar, Europe/Paris autour des deux changements d'heure (heure sautée, heure doublée), Pacific/Auckland ; `monthly` le 28, le dernier jour de février d'une année bissextile ; `interval` dans un fuseau à décalage non entier (Asia/Kolkata) ; fusion de plusieurs échéances ; initialisation sans exécution.
- **Vecteurs `tests/vecteurs/services.json`** : contrôle du sous-ensemble de JSON Schema (requête conforme ou non, avec le chemin de l'erreur) ; classement des issues par statut ; table des délais ; construction du chemin avec paramètres et de la requête.
- **Exécution** (`tests/execution-minuteurs.test.js`, `tests/execution-appels.test.js`) : chaque règle de 7.4 et 8.5 ; minuteur en échec qui n'empêche pas les autres ; 800 événements `forEach` livrés sans dépasser la limite ; réaction `callService` annulée → aucun appel ; validation à blanc → aucun appel ; `onSuccess`, `onFailure` ; 500 tentatives au plus par requête d'essai ; refus d'une capacité inconnue au démarrage.
- **Scénarios** de `conges` (section 12) sur la référence puis sur chaque socle.
- **Socles** : deux moteurs, une base, un minuteur : une seule exécution ; bail expiré → renvoi avec la même clé ; démarrage refusé en production sans `…_URL`, et en essai avec.

## 21. Points douteux et questions ouvertes

1. **Contrat OpenAPI réel et sous-ensemble.** Un SIRH du marché publie souvent un contrat en YAML, en OpenAPI 3.0, avec `allOf` et `oneOf`. Le sous-ensemble obligera à le simplifier à la main. L'autre voie (valider en Java et en C# avec une bibliothèque complète de JSON Schema) rend les trois cibles moins sûrement d'accord. On part sur le sous-ensemble ; à revoir au premier contrat réel.
2. **Fonctionnement à plusieurs instances** hors de la chaîne : la propriété « une exécution par échéance » repose sur des tests de socle. Un rang « deux instances » (la cible démarre deux applications sur une base, `cibles.js` `demarrer({ instances: 2 })`) est faisable ; il n'est pas proposé tant qu'aucune application n'est déployée en grappe.
3. **Verrou de reprise de `spring-react`.** Sa clé vient du nom de l'application (`ReprisePeriodique.java`:50-55), alors que le verrou de livraison vient du schéma (`Evenements.java`:202). Deux déploiements de la même application dans deux schémas d'une même base (recette et production) se partagent le verrou de reprise, et l'un saute ses passages. Sans effet sur les minuteurs proposés ici (ligne par minuteur), mais à corriger.
4. **Divergence actuelle du passage à l'essai** : `dotnet-react` traite les échéances chaque minute en mode essai dès que l'horloge est libérée (`ReprisePeriodique.cs`:22), ni `spring-react` ni la référence ne le font. [`execution.md`](execution.md):69 ne règle que la commande de la référence. La règle de 7.4 tranche pour toutes les cibles.
5. **Identifiant d'un minuteur et renommage.** L'identifiant dépend du nom du fichier. Renommer le fichier perd l'état : le minuteur renommé s'initialise sans exécuter, et peut manquer une échéance. Il faudrait que le renommage d'un élément, opération tracée qui n'existe pas encore, le dise à la migration de la base, comme la trace des renommages ([`modele-resolu.md`](modele-resolu.md):25).
6. **Transition réservée au système.** Le workflow n'a pas de transition que seul le système franchit : sans `roles`, c'est « le droit de modifier l'enregistrement » ([`execution.md`](execution.md):242). Pour un classement automatique, `roles: ["demandeur"]` convient ; pour d'autres cas, il faudra `roles: []` avec un sens « personne », ce qui change le comportement actuel.
7. **Correspondance des noms entre une réponse et un enregistrement.** Les champs de `onSuccess` prennent les propriétés de premier niveau de même nom ; `callApi` filtre la charge utile par les `fields` de l'API, par nom aussi. Ranger `reference` du SIRH dans `referenceSirh` demande soit qu'ils portent le même nom, soit une correspondance (`from` admis sur un champ d'événement de réponse, avec un pointeur JSON dans la réponse). La seconde est plus juste, mais donne deux sens à `from`. À trancher sur un vrai contrat.
8. **`callApi` comme seul moyen de transitionner en réaction.** Il faut déclarer une API (`classer-demande`), donc l'exposer en HTTP aux utilisateurs de la fonctionnalité. Une réaction `transition` directe serait plus simple pour l'analyste, au prix d'un aiguillage de plus par moteur. Pas proposée ici.
9. **`at` d'un événement de minuteur** : instant du passage, pour rester cohérent avec les relances. Une réaction qui voudrait l'instant dû ne l'a pas ; une variable de charge utile réservée serait possible plus tard.
10. **Réponses simulées statiques.** Pas de gabarit qui reprendrait la requête (`"referenceSirh": "ABS-{{matricule}}"`). Suffisant pour les scénarios prévus ; à rouvrir si un scénario a besoin de deux appels distincts dans une même séquence.
11. **Jeton OAuth par instance.** Chaque instance obtient le sien ; un service qui limite le nombre de jetons actifs pourrait s'en plaindre.
12. **Garde des 500 tentatives par requête d'essai.** Elle protège contre une boucle (un événement de résultat qui rappelle le service). En production, rien de tel : une boucle de ce genre devrait être refusée par le validateur (cycle événement → `callService` → `onSuccess` → même événement), ce qui n'est pas spécifié ici.
13. **Contrôle de la requête par le simulateur des socles** : il demande à Java et à C# un contrôleur du sous-ensemble de JSON Schema (petit, mais à écrire deux fois), figé par les vecteurs.
14. **Version des types et version du module** : la règle « nouvelle version d'un type → version majeure du module » n'est contrôlée par rien tant que le catalogue n'a pas de processus de publication.
15. **Contradictions documentaires** relevées en section 2 (`metamodele.md` sections 5, 6 et 10 ; `cibles/dotnet-react.md`:73 ; `execution.md`:412 et l'API `custom` ; `CLAUDE.md`, « À faire »). Elles ne bloquent pas la conception, mais doivent être corrigées par les chantiers qui touchent ces fichiers.

## 22. Hors champ

- **Lecture synchrone d'un service dans une règle** (validation qui interroge le SIRH pendant l'enregistrement) : section 18, point 6.
- **Synchronisation planifiée vers une table locale** : demande deux primitives de plus (section 4.4).
- **Rapports mis en page, paramètres applicatifs, cloisonnement par structure (`dataScope`)** : restent différés ([`orientation.md`](orientation.md):121).
- **Réécriture du workflow en primitives** : section 17.
- **Réception d'un appel d'un tiers** : déjà couverte par les API déclarées `external` (`/api/external/v{version}/…`).
- **Transport des événements** (Kafka, webhooks configurés dans le manifeste) : remplacé par des abonnements `callService` explicites (section 16).
- **Envoi réel des courriels** : pourra reposer plus tard sur la file des appels sortants (section 4.3).
- **API d'exploitation** (rejeu, purge de la file des appels, état des minuteurs en production).
- **Minuteur par enregistrement** et périodicités plus riches (expressions cron, jours ouvrés, jours fériés).
