# Conception : primitives d'exécution, tâches planifiées et appels sortants

Document de conception du 7 décembre 2026, revu le 8 décembre après relecture. **Validé par Ismaël le 8 décembre 2026** : toutes les valeurs recommandées de la section 18 sont retenues ; la réalisation suit la section 19. Il répond à la note « Proposition : primitives d'exécution, tâches planifiées et appels sortants » du 7 décembre, rédigée à partir d'une discussion avec Ismaël. Deux besoins que le modèle ne sait pas décrire, rangés parmi ce qui est différé ([`orientation.md`](orientation.md):121) : **lancer un traitement à heure fixe** (clôture de nuit, relance hebdomadaire) et **appeler un service externe** (SIRH, annuaire, autre application). Derrière eux, un problème de structure : le mécanisme des types d'éléments ([`types-elements.md`](types-elements.md)) promet qu'on ajoute une notion sans toucher au noyau, mais ne tient cette promesse que pour la description et la validation.

Le document traite : la vérification des constats de la note (section 2) ; un petit jeu de **primitives** et un format du modèle résolu qui garantit qu'une cible refuse ce qu'elle ne sait pas exécuter (sections 4 et 5) ; le **traducteur** d'un type d'élément (section 6) ; deux notions pour l'éprouver, le type **`job`** (primitive « minuteur ») et le type **`service`** (primitive « appel sortant ») (sections 7 à 9) ; leur vérification par la chaîne (sections 10 à 13) et l'outillage (sections 14 et 15).

Rien n'était codé à la validation. Les décisions qui reviennent à Ismaël sont en section 18, les points douteux en section 21, le hors champ en section 22. Depuis le 8 décembre, **`dotnet-react` est en pause** (`CLAUDE.md`:77) : la conception vise `spring-react` seul, `dotnet-react` suivra à sa reprise, depuis la documentation. Les numéros de ligne sont ceux du 8 décembre ; d'autres chantiers modifient la branche, ils peuvent glisser.

## 1. Résumé des décisions

| Sujet | Décision |
|---|---|
| Primitives | Trois déclencheurs (action, événement livré, **minuteur**) et cinq effets (écriture système, transition, notification, émission, **appel sortant**), plus la partie à implémenter comme échappatoire. |
| Minuteur | Un seul effet : émettre un événement, une fois ou **une fois par enregistrement** d'une règle `filter` ; les abonnements font le reste. |
| Format résolu | `defar-modele/1` inchangé sans primitive nouvelle ; sinon **`defar-modele/2`** avec `capabilities`, que tout socle « v2 » contrôle. |
| Traducteur | `elementTypes.<type>.resolver` : fonction pure et synchrone, sortie limitée aux primitives et vérifiée par le noyau. |
| Où vivent les types | Modules du catalogue `planification` (`job`) et `integrations` (`service`) ; les primitives sont du noyau. |
| Périodicités | Vocabulaire fermé (`daily`, `weekly`, `monthly`, `every`) à l'heure locale de l'application. |
| Une exécution par échéance | Une ligne par minuteur, créée par `INSERT … ON CONFLICT DO NOTHING`, relue `FOR UPDATE SKIP LOCKED` ; `derniere` ne recule jamais dans un passage. |
| Appel sortant | Mis en file dans la transaction de la réaction, envoyé hors transaction sous bail, issue écrite par mise à jour conditionnelle ; « au moins une fois », `Idempotency-Key`. |
| Résultat d'un appel | `onSuccess` et `onFailure` émettent des événements ; correspondance explicite des champs de la réponse. |
| Contrat | OpenAPI 3.1 réduit à un sous-ensemble, **importé par l'outillage** depuis le contrat du fournisseur ; aucun socle ne lit d'OpenAPI. |
| Configuration | Variables `DEFAR_SERVICE__<MODULE>__<SERVICE>__<CLÉ>`, sans collision possible ; à l'essai, aucun client HTTP n'existe. |
| Vérification | Simulateur dans `trial.json`, journal `/api/essai/appels`, constat `called`, familles de contrôles `minuteurs` et `appels`. |
| Version des types | Version entière, portée par `$schema` ; migrations appliquées par une opération tracée. |
| Ordre | Spécification, référence, application d'épreuve, contrôles, `spring-react`, puis `conges` et l'assistant ; `dotnet-react` à la reprise. |

## 2. Vérification des constats

Aucun constat n'est inventé ; tous sont incomplets sur un point qui compte pour la conception, et trois (2, 5, 7) sont faux sur un point.

| Constat de la note | Verdict | Ce qui est faux ou manque |
|---|---|---|
| 1. Contrat d'un type ; `editor`, `generators` « plus tard » | Exact, incomplet | `generators` est obligatoire et a changé de sens ; contrat taillé pour le workflow |
| 2. `business-lifecycle` = schéma + validateur de `workflow` | **Partiellement faux** | contient aussi `references` et une partie fournie par chaque socle ; résolution du workflow dans le noyau |
| 3. Autres éléments recopiés dans `elements`, ignorés | Exact, incomplet | aucune cible ne lit `elements` ; abandon silencieux ; aiguillage sur le nom nu |
| 4. Actions existantes | Exact, incomplet | restrictions de `callApi` ; actions oubliées |
| 5. Livraison après la transaction, une transaction par réaction | **Partiellement faux** | dans les socles, un point de reprise par réaction, pas une transaction |
| 6. Passage périodique avec verrou entre instances sur `spring-react` | Exact, incomplet | clé du verrou tirée du nom ; `dotnet-react` sans verrou |
| 7. Journaux d'essai, dont parties non implémentées | **Partiellement faux** | `/api/essai/non-implementes` n'est pas un journal lu par les scénarios |

**1.** `schema`, `validator` et `references` sont exacts ; personne ne lit `editor` ni `generators`. Mais `generators` est **obligatoire** (`schemas/module.schema.json`:160-168, `required: ["schema", "generators"]`) et a déjà changé de sens : `business-lifecycle` y écrit `"integre"` par cible, sans `dotnet-react` (`examples/catalogue/business-lifecycle/module.json`:16-20) ; la doc et un cas de test montrent encore `jmix` (`docs/types-elements.md`:16, 24 ; `tests/valides/module/fournisseur-de-type.json`). Le contrat « générique » est taillé pour le workflow : le validateur d'un type rend des `transitions` (`src/validateur.js`:609-620), les opérations d'édition du workflow sont dans le noyau (`src/edition.js`:482-530), et le workflow est reconnu par son nom dans l'outillage (`src/studio/vues.js`:126, `src/comparaison.js`:949, 960, `src/lieux.js`:330).

**2.** Le module contient aussi les `references` du type et une fonctionnalité `approbations` qui exporte la règle `awaitingDecision`, partie « à implémenter » que **chaque socle fournit lui-même** (`business-lifecycle/module.json`:7-11, 99-101 ; `features/approbations/rules.json`:4-9 ; `src/fabrication/cibles.js`:8, 101-102). L'exécution est bien écrite trois fois (`src/execution/workflow.js`, 517 lignes ; `MoteurDeWorkflow.java`, 845 lignes ; `MoteurProcessus.cs`, 775 lignes). Le constat oublie que la **résolution** du workflow (rubrique `workflows`, notifications intégrées) est aussi dans le noyau (`src/resolution.js`:11-24, 351-352, 446-500).

**3.** La recopie est exacte (`src/resolution.js`:350-355). Mais aucun moteur ne « connaît » de type dans `elements` : la rubrique est chargée et jamais lue (`ChargeurModele.java`:73, `Modele.java`:30 ; `ChargeurModele.cs`:19, 53 ; `moteur.js`:71-72). L'abandon est silencieux : ni avertissement, ni contrôle, ni ligne au bon (`src/fabrication/chaine.js`:30-37). L'aiguillage se fait sur le nom nu `workflow`, et le `type` recopié n'est qualifié ni par son fournisseur ni par sa version. Le chemin n'a jamais servi : les trois exemples n'ont que des `workflow.json`.

**4.** `callApi` n'accepte que `create`, `update`, `transition` et `custom` ; `update` et `transition` exigent un `record` ; une API `list` passe le validateur et échoue à la livraison (`schemas/subscriptions.schema.json`:38-87 ; `src/execution/evenements.js`:145-159 ; `src/validateur.js`:836-837). Oublis : émission par `lifecycle`, notifications intégrées des circuits, échéances `remind`/`escalate`, `values` d'un accord, transitions automatiques en chaîne. Aucune action d'`onComplete` n'écrit ailleurs que sur l'enregistrement de la transition ni ne déclenche de transition (`workflow.schema.json`:88-123) ; les réactions `create` et `callApi` → `create` écrivent bien ailleurs (`evenements.js`:97-99). Une partie à implémenter n'a ni notification ni émission explicites ; ses écritures émettent les événements de cycle de vie et les `emit` des transitions (`moteur.js`:394-398, 823, 945). Le canal `email` n'est envoyé nulle part (`docs/execution.md`:327).

**5.** Exact pour la doc et la référence (`docs/execution.md`:316-319 ; `evenements.js`:70-120). **Faux pour les deux socles** : une transaction par événement sous le verrou `pg_advisory_xact_lock`, et un `SAVEPOINT` par réaction ; une réaction qui casse une clé étrangère différée fait échouer tout l'événement au `COMMIT` (`Evenements.java`:174-238, verrou en 202 ; `MoteurProcessus.Evenements.cs`:102-209). `spring-react` n'a pas la reprise d'une livraison tuée par une erreur transitoire (écart 51, `cibles/dotnet-react/AVANCEMENT.md`:358-361, 815). La référence ne livre pas **avant la réponse** les événements émis par une API `custom` : les écritures de la partie passent par `creer`/`modifier` avec `interne: true`, qui consignent les événements mais sautent `faits.livrer` ; ils partent au prochain appel qui livre (`moteur.js`:823, 828-829, 945-949 ; `api.js`:113 ; écart signalé par `cibles/spring-react/AVANCEMENT.md`:321-322, alors que `execution.md`:412 dit « Aucun »). « Sans effet » vaut aussi pour les deux socles.

**6.** La note cite `DEFAR_REPRISE` comme source ; c'est l'**intervalle** du passage (PT1M, délai fixe, `gabarit/src/main/resources/application.properties`:37). Le verrou existe : `pg_try_advisory_lock` de session (`ReprisePeriodique.java`:23-26, 69-96), dont la clé vient du **nom** de l'application (l. 50-55). Compléments : le passage livre aussi les événements en attente (`MoteurDeProcessus.java`:131-150) ; `dotnet-react` n'a **aucun** verrou de passage (un circuit par transaction) et tourne aussi à l'essai si l'horloge est libérée (`Processus/ReprisePeriodique.cs`:13-35) ; `spring-react` ne tourne jamais à l'essai, la référence seulement avec `--horloge-reelle` (`bin/essayer.js`:30-35). Ce sont les compteurs tenus dans le circuit qui empêchent les doublons (`workflow.js`:494-501), pas les verrous.

**7.** Exact pour les notifications, les événements et l'horloge. `/api/essai/non-implementes` n'a ni `depuis` ni `total` et les scénarios ne le lisent pas ; c'est le rang 5 qui le lit (`docs/contrat-api.md`:425-428 ; `chaine.js`:212-221). La note oublie `/api/essai/echecs`, le plus proche d'un futur journal des appels : une réaction en échec fait échouer l'étape ([`scenarios.md`](scenarios.md):157). Les scénarios ne lisent les journaux que par `emitted` et `notified` (`src/execution/scenarios.js`:66) : un journal des appels demande un constat nouveau.

Autres affirmations de la note :

- « La seule voie est une partie `toImplement` qui fait l'appel HTTP » : **faux**. Le contrat des cibles l'interdit (« pas d'accès au réseau », `src/fabrication/cibles.js`:35 ; `cibles/spring-react/cible.js`:59), et dans la référence la partie est appelée de façon synchrone (`moteur.js`:358-376). L'appel sortant est une capacité nouvelle.
- « Un ordonnanceur externe qui appelle une API `custom` » : possible, avec le retard de livraison du constat 5.
- « 34 opérations sur 56 remplaçaient un fichier » : exact ([`pilote-conges.md`](pilote-conges.md):63-64) mais **périmé** : chacune a désormais son opération typée (l. 314). Reste vrai : un **nouveau** type n'a pas d'opérations typées, faute de mécanisme (section 14.3).
- L'exemple `conges:suivre-demandes/cloture` cite une fonctionnalité qui n'existe pas (`examples/conges/modules/conges/module.json`) ; `conges` n'a ni `events.json` ni état de clôture.
- L'exemple `service` réutilise `delivery: { retries, deadLetter }`, nom déjà pris deux fois (options d'un événement ; rubrique du manifeste, [`metamodele.md`](metamodele.md):588).

Contradictions entre documents, à corriger par les chantiers qui toucheront ces fichiers : [`metamodele.md`](metamodele.md):648-653 (événement émis « par un traitement planifié », que rien ne permet, l. 671) ; `metamodele.md`, sections 5 et 6 (« ajouter un schéma et un générateur », artefact compilé « non régénéré » : approche par génération, révisée par `orientation.md`) ; `metamodele.md`:662 et 723 (transport configurable jamais fait, section 16) ; [`cibles/dotnet-react.md`](cibles/dotnet-react.md):73 (le chargeur « refuse » les propriétés inconnues, il les ignore en production, `ExtensionsDefar.cs`:124).

## 3. Point de départ

- **File d'événements durable** des socles : `defar_evenement` et `defar_echec`, écrits dans la transaction de l'action, livrés par `WHERE NOT livre ORDER BY rang LIMIT 1 FOR UPDATE SKIP LOCKED` sous verrou (`Evenements.java`:124-134, 198-210). C'est le patron *outbox* que [`metamodele.md`](metamodele.md):664 anticipait ; une seconde file du même type portera les appels.
- **Rattrapage idempotent** des échéances : compteur persistant et délais écoulés depuis une origine stockée (`workflow.js`:494-501), seul mécanisme sans doublon prouvé ([`execution.md`](execution.md):300). Les minuteurs en reprennent le principe.
- **Point d'entrée temporel unique** : `echeances`, appelé après `POST /api/essai/horloge` (`api.js`:192-205), par la reprise des socles (`MoteurDeProcessus.java`:131-150) et par `--horloge-reelle` (`bin/essayer.js`:35).
- **Journaux d'essai** `{ items, total }` avec `depuis` ; **configuration par variables d'environnement** (`DEFAR_BASE_*`, `DEFAR_OIDC_*`, `application.properties`:13-26), refus de démarrer si une variable obligatoire manque.
- **Parties fournies par le socle** (`ilotsIntegres`, `cibles.js`:8), modèle d'un type à extension de socle ; **chargement des validateurs de types** (`src/types.js`:55-72, appel synchrone `validateur.js`:599-607), que le traducteur suivra.

## 4. Les primitives

### 4.1 Déclencheurs et effets

La note mettait dans une seule liste des choses de nature différente. On sépare ce qui **déclenche** de ce qui **agit**.

Déclencheurs : l'**action d'un utilisateur** (API de données, transition, API déclarée ; existe), l'**événement livré** après la transaction (`subscriptions` ; existe) et le **minuteur** (`timers` ; nouveau).

| Effet primitif | État | Où il s'écrit |
|---|---|---|
| Écriture au nom du système | existe | réaction `create` ; `callApi` vers `create` ou `update` ; `set` d'une transition |
| Transition | existe | `callApi` vers une API `transition` ; réaction `transition` (section 9.1) |
| Notification | existe | `notify` |
| Émission d'un événement | existe | `emit`, `lifecycle` ; **minuteur** ; résultat d'un **appel sortant** |
| **Appel sortant** vers un service déclaré | **nouveau** | réaction `callService` |

**La partie à implémenter n'est pas une primitive** : c'est l'échappatoire (réaction `toImplement`, API `custom`), dont l'effet n'est pas décrit par le modèle. `callApi` n'en est pas une non plus : il se ramène à une écriture, une transition ou une partie (`evenements.js`:145-159), et reste une forme de réaction parce qu'il applique les `fields` de l'API.

Le minuteur n'a qu'un effet : il **émet un événement**. Tout ce qui suit passe par un abonnement ordinaire : un seul endroit où les effets s'écrivent, un seul journal d'échecs, une seule règle de transaction, un seul constat (`emitted`) pour voir qu'un minuteur est passé.

**`forEach` est une forme d'émission, pas une boucle d'actions.** Sans elle, la clôture de `conges` serait une partie à implémenter qui cherche puis transitionne, ce qui ne prouverait rien. Un minuteur avec `forEach` émet **un événement par enregistrement** retenu par une règle `filter`, avec `record` renseigné ; tout l'existant s'applique sans changement (réaction par enregistrement dans sa propre transaction, `callApi` sur `record`, échec par enregistrement consigné à part). Une boucle dans la réaction demanderait une transaction et un journal d'échecs par itération : un second mécanisme pour le même besoin.

### 4.2 Ce qui n'est pas proposé

- **`workflows`** reste une primitive riche du noyau, pas une composition (section 17).
- **Un minuteur par enregistrement** (« trois jours après la date de début ») : un minuteur périodique avec `forEach` et un filtre sur `today` le couvre, idempotent dès que la réaction change l'état.
- **Notification et écriture restent distinctes** : une notification n'a ni droits, ni validation, ni événement, ni écran ([`execution.md`](execution.md):321-329). Le canal `email`, appel sortant latent, pourra reposer plus tard sur la file des appels.
- **Suppression déclarative** : aucun besoin ; une partie la fait.
- **Écriture par clé métier** et **émission par élément d'une réponse** : nécessaires à une synchronisation planifiée vers une table locale. Conséquence : le substitut de la lecture synchrone que la note annonce (`job` + `service`) n'est **pas** encore possible avec ce document (section 18, point 6).

## 5. Format du modèle résolu

### 5.1 Pourquoi un ajout dans `defar-modele/1` serait ignoré

Les deux socles refusent un `format` autre que `defar-modele/1` (`ChargeurModele.java`:54-57 ; `ChargeurModele.cs`:32-33) ; la référence ne le contrôle pas, elle résout en mémoire (`src/execution/demarrage.js`:24-31). Aucun ne refuse une rubrique inconnue : ignorée par la référence (`moteur.js`:71-72) et par Java, relevée par `Lecteur.Fin()` puis jetée par .NET (`ChargeurModele.cs`:19, 203-220). Une rubrique `timers` dans `/1` démarrerait donc sur un socle actuel, et le traitement de nuit ne se ferait jamais. Une réaction `callService` inconnue est **ignorée sans bruit à l'essai** par les trois moteurs : la référence et Java la prennent pour une partie absente sans nom (`moteur.js`:358-363 ; `evenements.js`:104 ; `Moteur.java`:509-517, 566-570), .NET n'a pas de branche finale (`MoteurProcessus.Evenements.cs`:280). En production, échec à la livraison en référence et en Java, ignorée en .NET. Rien ne la signalerait donc dans les scénarios.

### 5.2 Règle retenue : format minimal et capacités requises

> La résolution écrit `"format": "defar-modele/1"` quand le modèle n'utilise aucune capacité au-delà de celles de `/1`. Sinon elle écrit `"format": "defar-modele/2"` et une liste triée `capabilities`. Un socle qui lit `/2` connaît une liste de capacités et **refuse de démarrer** si le modèle en requiert une autre, en la nommant.

```json
{ "format": "defar-modele/2", "capabilities": ["services/1", "timers/1"], "app": { … }, … }
```

| Capacité | Requise quand |
|---|---|
| `timers/1` | `timers` n'est pas vide |
| `services/1` | `services` n'est pas vide, ou une réaction `callService` existe |
| `systemTransitions/1` | une transition porte `system: true` ou une réaction `transition` existe (section 9.1) |
| `element:<module fournisseur>:<type>/<version>` | un élément typé non traduit figure dans `elements` (section 6.5) |

Pourquoi : les socles déployés refusent déjà `/2` sans modification, c'est la seule clé qu'ils contrôlent ; les capacités suivantes (`timers/2`, `upsert/1`) n'useront plus le numéro de format ; l'abandon silencieux de `elements` disparaît. À l'**étape 2**, les trois applications de référence restent en `defar-modele/1`, octet pour octet ; `conges` passe en `/2` à l'étape 7, avec les conséquences pour l'intégration continue dites en section 19. Les options rejetées sont en section 18, point 4.

Un socle « v2 » (référence comprise) accepte `/1` et `/2`, refuse une capacité inconnue et refuse une rubrique de premier niveau inconnue (`Lecture` en Java doit apprendre à suivre ses clés ; la référence contrôle au démarrage). Le refus des clés inconnues **à l'intérieur** des objets reste souhaitable, non exigé ici.

Côté fabrication, le contrat de cible (`src/fabrication/cibles.js`) gagne `capacites: [...]` ; le rang 2 compare les capacités requises à celles de la cible **avant** d'assembler (« la cible dotnet-react ne sait pas exécuter timers/1 »). Le bon liste les capacités requises.

### 5.3 Rubriques nouvelles

`capabilities` (tableau trié, seulement en `/2`), `timers` (tableau, section 7.2) et `services` (`{ "module:nom": … }`, section 8.4) sont nouvelles. `subscriptions` gagne les réactions `callService` et `transition` ; dans `events`, `entity` peut valoir `null` (section 7.1), ce que [`modele-resolu.md`](modele-resolu.md):373 admet déjà ; chaque entrée d'`elements` gagne `provider` et `version`. `provider` n'existe que dans le modèle résolu, calculé par `resoudreType` (`validateur.js`:625-645) ; l'élément source n'en porte toujours pas (`CLAUDE.md`, « Types d'éléments » ; [`types-elements.md`](types-elements.md):31).

Chaque primitive produite par un traducteur porte `origin: { "type": "<module>:<type>", "version": n, "element": "<identifiant>" }`, pour que le bon, le studio et un développeur de cible remontent à l'élément écrit par l'analyste.

## 6. Le traducteur d'un type

### 6.1 Déclaration

```json
"elementTypes": {
  "job": { "label": "Traitement planifié", "version": 1, "schema": "schemas/job.schema.json",
           "validator": "validators/job.js", "resolver": "resolvers/job.js", "operations": "operations/job.js",
           "migrations": {}, "references": [ … ] }
}
```

- `resolver` (facultatif) : le traducteur. `operations` : section 14.3. `version` et `migrations` : section 15.
- `generators` est **retiré** : ce qui dit « cette cible exécute ce type » est le socle (capacités), pas le module. Le schéma le rend facultatif avec un avertissement (`generators-obsolete`), puis le retire (section 18, point 10).
- `editor` : gardé, sans effet. `elementType` est fermé (`module.schema.json`:169) : ces champs passent par un changement de schéma.

### 6.2 Signature

```js
// resolvers/job.js
export default function traduire(element, ctx) { return { timers: [ { id: ctx.id, … } ] }; }
```

`ctx` porte : `id` (`<fonctionnalité qualifiée>/<fichier sans .json>`, convention des workflows, `resolution.js`:289, 466) ; `module`, `feature`, `fichier`, `version` ; les réécritures déjà passées à `workflow()` (`qualifier`, `qualifierRegle`, `expression`, `resolution.js`:352) ; `domaine`, gelé ; `lireFichier(chemin)`, texte d'un fichier du module consommateur (le contrat d'un service), une convenance et non une barrière (section 6.4). La fonction rend un objet dont les seules clés admises sont `timers`, `services`, `subscriptions`. Elle est **synchrone**, comme le validateur : `resoudreProjet` est synchrone et les traducteurs sont chargés à l'avance par `chargerTypesFournis` (`src/types.js`:23).

### 6.3 Ce qu'un traducteur peut produire

Il produit des minuteurs, des services et des abonnements, qui citent des éléments existants. Il ne crée ni entité, ni attribut, ni droit, ni règle, ni écran, ni événement, ni notification, ni partie à implémenter. Les événements restent déclarés par l'analyste dans `events.json` : ils sont une notion de modularité, et un abonnement écrit par l'analyste doit pouvoir les citer avant traduction. Un minuteur ou un abonnement produit a pour `id` `ctx.id` ou `ctx.id + "/…"` ; un service, `module:<fichier sans .json>` ; hors de ces formes ou en double : `traduction-invalide`.

### 6.4 Déterminisme, vérification et confiance

Contrat, écrit dans [`types-elements.md`](types-elements.md) : même entrée, même sortie (ni `Date`, ni hasard, ni état gardé, ni réseau, ni disque) ; élément et `ctx` en lecture seule ; aucune dépendance hors du module fournisseur. Le noyau vérifie, à la **validation** (pour que le studio et l'assistant voient les erreurs) comme à la résolution :

1. appel sur une copie **gelée en profondeur** : une modification lève une exception (`traduction-en-echec`) ;
2. second appel sur une autre copie ; sorties différentes en JSON canonique → `traduction-instable` (un filet, pas une preuve) ;
3. sortie validée par `schemas/primitives.schema.json` (`traduction-invalide`) ;
4. références de la sortie contrôlées par le validateur global comme si l'analyste les avait écrites (événement déclaré et émis, règle `filter` de la bonne entité, service et opération connus), anomalie rapportée sur le fichier de l'élément.

**Confiance.** Le traducteur s'exécute dans le processus Node de l'outillage, sans bac à sable, comme les validateurs (`src/types.js`:55-72). Or aujourd'hui n'importe quel module chargé, y compris local, peut déclarer un `validator`, dont le chemin est joint sans confinement (`join(charge.dossier, def.validator)`, `..` admis, `src/types.js`:57, 64) puis importé ; et l'opération générique `ajouter` de l'assistant peut écrire dans un `module.json` (`src/edition.js`:691-698). Une proposition de l'IA pourrait donc faire importer au studio n'importe quel `.js` du disque. Ajouter `resolver`, `operations` et `migrations` élargit cette surface. Règles proposées (section 18, point 9) : seuls les modules du **catalogue** fournissent du code ; pour un module local, ces champs sont une erreur (`code-hors-catalogue`) ; chaque chemin est confiné au dossier du module après `realpath` ; les opérations génériques `ajouter` et `remplacer` refusent d'écrire `/elementTypes` d'un `module.json`. Le traducteur ne s'exécute **jamais** dans une cible.

### 6.5 Type sans traducteur

Il reste admis. Ses éléments vont dans `elements` (`{ module, feature, file, type, provider, version, document }`) et ajoutent la capacité `element:<module fournisseur>:<type>/<version>`. Une cible qui l'exécute la déclare dans `capacites` et la réalise par une extension de socle relue par un humain, sur le modèle des `ilotsIntegres`. Le bon la porte en **réserve** (« extension de socle : code de la plateforme hors de la vérification par le modèle »).

### 6.6 Aiguillage par le fournisseur

`resolution.js`:351 aiguille sur `doc.type === 'workflow'`. Il doit aiguiller sur le **fournisseur résolu** (`resoudreType`) : `workflow` de `business-lifecycle` va dans `workflows`, un type à traducteur est traduit, tout autre va dans `elements`. `referencesDuType` (`src/references.js`:243-255) prend le premier fournisseur trouvé sans contrôler l'ambiguïté : il doit suivre la même règle.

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
| `schedule` | une clé parmi `daily` (`"HH:MM"`), `weekly` (`{ "day": "monday", "at" }`), `monthly` (`{ "day": 1…28 \| "last", "at" }`), `every` (`"PT15M"`…) |
| `emit` | événement du module |
| `forEach` | facultatif : entité du module et règle `filter` de cette entité |

**Pourquoi pas `{ "every": "P1D", "at": "02:00" }`** : les durées ISO 8601 sont fixes dans la plateforme (un mois vaut 30 jours, [`execution.md`](execution.md):70) ; « le 1er de chaque mois » écrit `P1M` changerait de sens. `every` n'accepte que minutes et heures.

**Nom du fichier.** Il donne l'identifiant du minuteur, donc la clé de son état persistant : il doit être en kebab-case (`nom-d-element-invalide`, contrôle du validateur du type ; aujourd'hui rien ne contraint le nom d'un élément, `src/projet.js`:181-184, [`types-elements.md`](types-elements.md):29).

**Événement sans entité.** Sans `forEach`, l'événement émis n'a pas d'entité. Le noyau le refuse aujourd'hui : `entity` et `payload` sont obligatoires et `payload` a `minProperties: 1` (`schemas/events.schema.json`, `$defs.event`), et `verifierEvenements` rend `reference-inconnue` (`src/validateur.js`:717-721). Le schéma `events` change donc : `entity` facultatif, `payload` facultatif (vide par défaut). Un événement sans entité ne peut avoir ni `lifecycle`, ni `from`, ni `delivery.orderedByEntity`, et une réaction qui exige un `record` (`callApi` vers `update` ou `transition`, réaction `transition`) y est refusée (`reaction-sans-enregistrement`). Forme résolue : `entity: null`. L'autre voie, renoncer au minuteur sans `forEach`, priverait des cas simples (relance hebdomadaire d'un rôle, appel de synchronisation) ; elle n'est pas retenue.

Validation propre au type : événement déclaré (`reference-inconnue`) ; avec `forEach`, l'événement a l'entité de `forEach` (`evenement-de-minuteur-invalide`) ; sans `forEach`, l'événement n'a pas d'entité ; règle `filter` de la bonne entité ; périodicité admise (`planification-invalide`).

### 7.2 Forme résolue

```json
"timers": [
  { "id": "conges:saisir-demandes/classement", "module": "conges", "feature": "conges:saisir-demandes",
    "label": "Classer les brouillons périmés", "schedule": { "frequency": "daily", "at": "02:00" },
    "emit": "conges:DemandePerimee", "forEach": { "entity": "conges:DemandeConge", "filter": "conges:brouillonsPerimes" },
    "fingerprint": "sha256:…",
    "origin": { "type": "planification:job", "version": 1, "element": "conges:saisir-demandes/classement" } }
]
```

`schedule.frequency` vaut `daily` (avec `at`, `HH:MM`), `weekly` (`day` de 1 = lundi à 7, `at`), `monthly` (`day` de 1 à 28, ou −1 pour le dernier jour, `at`) ou `interval` (`every` parmi `PT5M`, `PT10M`, `PT15M`, `PT20M`, `PT30M`, `PT1H`, `PT2H`, `PT3H`, `PT4H`, `PT6H`, `PT8H`, `PT12H`, diviseurs d'une journée). `fingerprint` : empreinte de `schedule`, `emit` et `forEach` en JSON canonique, calculée par la résolution (règle 3 de 7.4). *Écart de réalisation (relecture de l'étape 3)* : l'empreinte porte aussi `timezone` (`app.locale.timezone`) pour une heure locale (`daily`, `weekly`, `monthly`), puisque ces échéances sont des heures locales (7.3) : sans lui, un changement de fuseau déployé dans la nuit faisait exécuter deux fois la même échéance, le cas même que la règle 3 écarte. Il est omis pour `interval`, compté en UTC.

### 7.3 Échéances

- **Fuseau** : `daily`, `weekly`, `monthly` sont des heures **locales**, dans `app.locale.timezone`, comme « aujourd'hui » ([`execution.md`](execution.md):68).
- **Changement d'heure** : une heure qui n'existe pas (avance) est décalée de la durée du saut ; une heure qui existe deux fois (recul) ne compte qu'à sa première occurrence. C'est la résolution indulgente de `java.time` (`ZonedDateTime.of`) et de NodaTime (`LenientResolver`) ; la référence l'écrit à la main, les vecteurs la fixent.
- **`interval`** : multiples de l'intervalle depuis le 1er janvier 1970 à 00:00 UTC ; dans un fuseau à décalage non entier, `PT1H` tombe à la demi-heure locale.
- **Précision** : une échéance est traitée au premier passage qui la suit, soit au plus un intervalle de reprise **plus la durée du passage précédent** (`scheduleWithFixedDelay`, `ReprisePeriodique.java`:64).

### 7.4 Sémantique (garantie, toute cible)

**État.** Une ligne par minuteur : `defar_minuteur (id, empreinte, derniere, executions)` dans les socles, collection `_timers` dans la référence. `derniere` est la dernière échéance traitée, `executions` le nombre d'exécutions (lu par les contrôles, section 13).

**Horloge.** À l'essai, l'horloge de l'application. En production, celle de la base (`now()`) pour les échéances des minuteurs, les baux et les tentatives d'appel : les horloges des instances (`Moteur.java`:162-166, `Instant.now()` de chaque JVM) peuvent différer.

**Initialisation**, au démarrage et à la réinitialisation de l'essai, **hors du passage** : pour chaque minuteur, `INSERT … (id, empreinte, derniere = due, 0) ON CONFLICT (id) DO NOTHING`, où `due` est la dernière échéance inférieure ou égale à maintenant. Un minuteur ajouté à une application en service ne rattrape pas le passé, et deux instances qui démarrent ensemble ne se gênent pas.

**Passage.** Pour chaque minuteur, dans **sa propre transaction** :

1. relire la ligne `FOR UPDATE SKIP LOCKED` ; tenue par une autre instance → minuteur suivant ; absente → l'initialiser comme ci-dessus, sans exécution ;
2. `due` = dernière échéance inférieure ou égale à maintenant ;
3. si l'empreinte de la ligne n'est pas celle du modèle (périodicité, fuseau d'une heure locale, événement ou `forEach` changés d'une version à l'autre) : `empreinte := …`, `derniere := due`, **sans exécution**. Sans cette règle, `daily 02:00` devenu `daily 03:00` et déployé à 03:30 s'exécuterait une seconde fois la même nuit ;
4. si `due <= derniere` : rien. **Le passage ne fait jamais reculer `derniere`** ; le recul n'existe que dans le traitement de `POST /api/essai/horloge` vers un instant antérieur (section 10) ;
5. si `due > derniere` : **une** exécution, puis `derniere := due`, `executions + 1`. Les échéances manquées pendant un arrêt sont **fusionnées** en cette exécution.

**Exécution.** Toutes ses expressions (règle `filter`, `from` de la charge utile, `at`) sont évaluées à l'**instant du passage**, pas à l'échéance traitée. Sans `forEach` : un événement, charge utile vide, `entity` et `record` à `null`. Avec `forEach` : lecture des enregistrements vivants qui satisfont la règle, **sans droits** (comme `donnees.chercher` d'une partie, [`execution.md`](execution.md):357), au plus 10 000 (au-delà, erreur), puis un événement par enregistrement, `record` = son identifiant, charge utile tirée par les `from`. L'ordre des émissions n'est pas garanti. Les événements sont écrits dans la file **dans la transaction** qui avance `derniere` : une échéance produit ses événements exactement une fois, même avec plusieurs instances, sans verrou de passage à spécifier.

**Échecs.** L'exécution se fait derrière un point de reprise, dans la transaction qui tient la ligne.

- Erreur **transitoire** : la transaction est annulée, l'échéance sera reprise au passage suivant. Liste fermée : SQLSTATE `40001`, `40P01`, classe `08`, `57P01` ; la référence n'en a aucune. (`dotnet-react` s'appuie aujourd'hui sur `IsTransient` de Npgsql, une heuristique, `MoteurProcessus.Evenements.cs`:164-173 : à aligner à la reprise.)
- Toute autre erreur (règle à implémenter absente en production, plus de 10 000 enregistrements, évaluation impossible) : retour au point de reprise, écriture de l'échec au journal (`{ timer, at, code, message }`) et avance de `derniere`, puis validation, **sans relâcher le verrou** : l'échéance est consommée une seule fois.
- Un minuteur en échec n'empêche jamais les autres.

### 7.5 Effets sur la livraison existante

**Profondeur au lieu d'un compte.** La livraison refuse aujourd'hui plus de 500 événements en un appel (`evenements.js`:10, 75-78 ; `Evenements.java`:48, 182-183) : un minuteur `forEach` sur 800 brouillons la dépasserait sans boucle. Et `defar_evenement` ne garde aucune origine, si bien qu'un compte « des événements émis par des réactions » ne se calculerait pas pareil partout. On ajoute une **profondeur** aux événements et aux appels : 0 pour une action, un minuteur ou `POST /api/essai/evenement` ; profondeur de l'événement livré + 1 pour ce qu'émet une réaction ; un appel garde la profondeur de l'événement qui l'a mis en file, et ses `onSuccess`/`onFailure` prennent cette profondeur + 1. Au-delà de **32**, l'événement n'est pas livré : il est consigné comme échec (`chaine-trop-longue`), sur les trois moteurs, en production comme à l'essai. Cela borne aussi la boucle « événement → `callService` → `onSuccess` → même événement », que la remise à zéro du compte à chaque livraison laisserait tourner sans fin en production. Le validateur la détecte statiquement (section 14.1).

**Livraison bornée en production.** `livrer()` est appelé à la fin de chaque requête d'écriture et vide toute la file, sur le fil de la requête (`Ecriture.java`:277 ; `MoteurDeProcessus.java`:162 ; `Evenements.java`:81). Après un passage `forEach` de 10 000 événements, la première requête d'un utilisateur livrerait ce reliquat avant de répondre. Proposition (section 18, point 14) : en production, une requête livre les événements de sa transaction, leurs descendants, et avant chacun les événements en attente plus anciens **du même enregistrement** ; le reste est livré par la reprise ou un livreur en arrière-plan. Coût : l'ordre total des événements devient un ordre par enregistrement, celui que promet `orderedByEntity`. À l'essai, rien ne change : tout est livré avant la réponse.

**Horloge d'essai.** Aucun passage spontané en mode essai, sur aucune cible (sinon une horloge libérée déclencherait des traitements entre deux étapes, sur une cible seulement) ; seulement avec `--horloge-reelle` dans la référence. L'ordre des traitements est défini une seule fois, en section 10. En production, la reprise périodique de chaque socle traite échéances et minuteurs.

## 8. Le type `service` et la primitive appel sortant

### 8.1 Forme source (module du catalogue `integrations`)

Fichier `features/valider-demandes/sirh.json` ; le nom du service est celui du fichier, en kebab-case (`nom-d-element-invalide`), unique dans le module (`service-en-double`).

```json
{
  "$schema": "https://fabrique.local/catalogue/integrations/schemas/service/v1.json",
  "type": "service",
  "label": "SIRH de la direction",
  "contract": "contracts/sirh.openapi.json",
  "timeout": "PT10S",
  "retries": 5
}
```

| Propriété | Rôle | Défaut |
|---|---|---|
| `contract` | contrat réduit (section 8.2), relatif au dossier du module | obligatoire |
| `auth` | surcharge de l'authentification tirée du contrat : `none`, `bearer`, `basic`, `{ "apiKey": "<en-tête>" }`, `oauth2ClientCredentials` | tirée du contrat |
| `timeout` | durée **totale** d'une tentative (résolution DNS, jeton, requête, lecture du corps), `PT1S` à `PT60S` | `PT10S` |
| `retries` | nouvelles tentatives après la première, 0 à 20 | 5 |

**Authentification tirée du contrat.** La traduction lit `components.securitySchemes` et l'exigence `security` des opérations utilisées : `http`/`bearer` → `bearer` ; `http`/`basic` → `basic` ; `apiKey` en en-tête → `apiKey` ; `oauth2` avec le flux `clientCredentials` → `oauth2ClientCredentials` (son `tokenUrl` sert de valeur par défaut de l'URL de jeton). Un schéma hors de cette liste (clé en requête ou en cookie, `openIdConnect`, `mutualTLS`) ou plusieurs exigences différentes demandent `auth` dans l'élément (`authentification-indeterminee`) ; un `auth` qui contredit le contrat donne un avertissement (`auth-incoherente`). L'analyste n'a ainsi rien à choisir dans le cas courant. Le nom d'en-tête d'`apiKey` doit être un nom d'en-tête valide, hors d'une liste fermée d'en-têtes réservés (`Host`, `Content-Length`, `Content-Type`, `Authorization`, `Idempotency-Key`, `Connection`, `Transfer-Encoding`).

**Où ranger un service.** Un élément typé vit dans une fonctionnalité (c'est la contrainte du mécanisme des types, `src/projet.js`:179-184). Toute fonctionnalité du module peut appeler le service ; on le range dans celle qui « possède » l'intégration. Des éléments typés à la racine du module seraient plus clairs ; ce serait un changement du mécanisme, hors de ce chantier (section 21).

Écarts avec la note : pas de `name` (le nom est celui du fichier) ; pas de `delivery` (déjà le nom de deux choses ; la file d'erreurs n'est pas une option).

### 8.2 Contrat OpenAPI

**Qui fournit le contrat.** Le propriétaire du service (éditeur, DSI) publie un contrat, souvent en YAML, en OpenAPI 3.0, avec `allOf`. L'analyste ne le lit pas : il le **dépose**, et l'outillage l'importe par l'opération typée `importerContrat` du type `service` (section 14.3) : conversion du YAML en JSON, passage de 3.0 à 3.1, mise à plat des `allOf` qui s'y prêtent, conservation des seules opérations choisies, et compte rendu en langage métier de ce qui sort du sous-ensemble (« l'opération *déclarer une absence* accepte deux formes de corps ; une seule peut être utilisée »). Le contrat réduit est rangé dans `contracts/` avec l'empreinte de l'original. Sans contrat publié, l'assistant peut écrire le contrat réduit à partir d'une documentation (section 18, point 13).

**Contrat réduit.** Fichier JSON, OpenAPI 3.1, dans le module consommateur. Une opération est désignée par son `operationId` (sans : `operation-sans-identifiant` ⚠). Corps `application/json` seulement ; paramètres de chemin et de requête.

**Sous-ensemble de JSON Schema**, contrôlable à l'identique par tous les moteurs : `type` (dont `["string", "null"]`), `properties`, `required`, `additionalProperties`, `enum`, `items`, `format` (`date`, `date-time`), `minimum`, `maximum`, `minLength`, `maxLength`, `pattern`, `$ref` vers `components/schemas`, plus les annotations. Précisions :

- `pattern` : sous-ensemble sans retour arrière (classes de caractères, ancres, quantificateurs `?`, `*`, `+`, `{n,m}` sur un caractère ou une classe, alternance au premier niveau), évalué avec la sémantique ECMAScript (option `RegexOptions.ECMAScript` en .NET) ; au-delà : `contrat-hors-sous-ensemble`. Un motif tiré d'un contrat externe et appliqué à des données d'utilisateur ne doit pas ouvrir de déni de service.
  *Écart de réalisation (relecture des étapes 1-2) : la règle ci-dessus était fausse.* Des atomes quantifiés successifs dont les classes se recouvrent (`^\d*\d*…\d*$`, douze fois) coûtent O(n^k) en retour arrière avec V8, Java et .NET : 31 caractères, 45 s. Un seul atome variable sans ancre de début (`\d+$`) coûte encore O(n²), le moteur reprenant à chaque position : 100 000 caractères, 10 s. La règle retenue est donc : **au plus un quantificateur variable** (`?`, `*`, `+`, `{n,}`, `{n,m}` avec m > n) **par alternative**, et une alternative qui en a un **commence par `^`**. Un motif admis s'évalue alors en temps linéaire. `{n}` reste libre (`^[A-Z]{2}[0-9]{4}$` est admis). Prix : `^[a-z]+-[a-z]+$` ou `\d+` sont refusés (point douteux 17).
- `minLength`, `maxLength` comptent des **points de code**, comme JSON Schema, et non des unités UTF-16.
- `integer` admet `1.0`.
- Un `$ref` cyclique est refusé : la forme normalisée n'a pas de `$ref`.
- *Écart de réalisation (relecture des étapes 1-2)* : la forme normalisée est **bornée** à 10 000 schémas pour tout le contrat et à 32 niveaux d'imbrication (`properties`, `items`, `additionalProperties`) ; au-delà : `contrat-hors-sous-ensemble`. Sans cette borne, des références en graphe sans cycle (deux propriétés vers le même schéma, sur vingt niveaux) doublaient la taille à chaque niveau : un contrat de 3 Ko donnait un modèle résolu de 62 Mo en 38 s. La borne sera reprise par les vecteurs `services.json` de l'étape 3, qui n'existent pas encore.
- `oneOf`, `anyOf`, `allOf` non aplatis, `discriminator` : `contrat-hors-sous-ensemble`.

La **traduction** lit le contrat réduit, résout les `$ref` et produit une forme normalisée (section 8.4).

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
      "onSuccess": { "emit": "AbsenceDeclaree", "payload": { "referenceSirh": "/reference" } },
      "onFailure": { "emit": "DeclarationAbsenceEchouee" }
    }
  }
}
```

- `service` : un service du module. Le noyau le vérifie contre les **primitives** produites par les traducteurs, pas contre le type : c'est ce qui permet de garder `service` au catalogue.
- `with` : une expression par paramètre, évaluée sur la charge utile, comme `create.set`. Un nom de `with` est un paramètre de chemin, de requête ou une propriété du corps ; un nom qui serait à la fois paramètre et propriété est refusé (`parametre-ambigu`).
- `onSuccess.payload` : correspondance facultative entre un champ de l'événement et un **pointeur JSON** dans le corps de la réponse ; sans correspondance, un champ prend la propriété de premier niveau de même nom. Un vrai contrat ne nomme pas ses propriétés comme notre domaine ; la correspondance appartient à l'appel, pas à l'événement, qui peut être émis par plusieurs appels.

| Code | Vérifie |
|---|---|
| `service-inconnu`, `operation-inconnue` | le service existe dans le module, l'opération dans son contrat |
| `parametre-inconnu`, `parametre-ambigu` | chaque clé de `with` est un seul paramètre ou une propriété (sauf `additionalProperties`) |
| `parametre-manquant` | chaque paramètre de chemin et chaque propriété `required` a une clé |
| `parametre-incompatible` | littéral valide pour le schéma ; variable de type compatible (`date` ↔ `format: date`, énumération ↔ `enum` dont les codes sont inclus…) |
| `parametre-peut-etre-vide` ⚠ | un paramètre `required` reçoit un champ non `required` |
| `charge-de-reponse` | l'événement de résultat est du module, a l'entité de l'événement écouté ou aucune, ses champs n'ont pas de `from` |
| `reponse-inconnue` | un pointeur de `onSuccess.payload` désigne une propriété de la réponse retenue, de type compatible |

### 8.4 Forme résolue

```json
"services": {
  "conges:sirh": {
    "id": "conges:sirh", "module": "conges", "feature": "conges:valider-demandes", "label": "SIRH de la direction",
    "config": "DEFAR_SERVICE__CONGES__SIRH",
    "auth": { "kind": "oauth2ClientCredentials", "tokenUrl": "https://sirh.example/oauth/token" }, "timeout": "PT10S", "retries": 5,
    "operations": {
      "declarerAbsence": {
        "method": "POST", "path": "/absences", "pathParams": [], "queryParams": [],
        "body": { "type": "object", "required": ["matricule", "debut", "fin"], "additionalProperties": false,
                  "properties": { "matricule": { "type": "string" }, "debut": { "type": "string", "format": "date" },
                                  "fin": { "type": "string", "format": "date" }, "nature": { "type": "string", "enum": ["ANNUEL", "MALADIE", "EXCEPTIONNEL"] } } },
        "response": { "status": 201, "schema": { "type": "object", "properties": { "reference": { "type": "string" } } } }
      }
    },
    "origin": { "type": "integrations:service", "version": 1, "element": "conges:valider-demandes/sirh", "contract": "sha256:…" }
  }
}
```

La réponse retenue est celle du **plus petit code `2xx`** déclaré. Réaction résolue : `{ "callService": { "service": "conges:sirh", "operation": "declarerAbsence", "with": { … }, "onSuccess": { "emit": "conges:AbsenceDeclaree", "payload": { … } }, "onFailure": { "emit": "conges:DeclarationAbsenceEchouee" } } }`.

**Nom des variables.** `config` est calculé une fois par la résolution : `DEFAR_SERVICE__` + module + `__` + service, en majuscules, `-` remplacé par `_` ; chaque variable ajoute `__` + sa clé (`__URL`, `__JETON_URL`…). Les noms sont en kebab-case (`schemas/module.schema.json`:56-60 pour les modules ; section 8.1 pour les services) : ils ne commencent ni ne finissent par `-` et n'en ont jamais deux de suite, donc un segment converti ne contient jamais `__`, et le découpage sur `__` rend module, service et clé sans ambiguïté. Les deux collisions de la forme à un seul `_` (`rh` + `socle-paie` contre `rh-socle` + `paie` ; service `sirh` et clé `JETON_URL` contre service `sirh-jeton` et clé `URL`) deviennent des vecteurs de résolution.

### 8.5 Sémantique (garantie, toute cible)

**Mise en file.** La réaction `callService` n'appelle rien. Dans sa transaction (son point de reprise dans les socles), elle évalue `with`, contrôle le résultat contre le schéma de l'opération et écrit un **appel** dans la file (`defar_appel` ; `_calls` dans la référence) : service, opération, requête construite (section 8.6), clé d'idempotence, état `a_envoyer`, tentative 0, prochaine tentative = maintenant, profondeur, événement et abonnement d'origine. Si le contrôle échoue, la réaction échoue comme toute réaction : consignée, aucun appel. **Un appel n'existe donc que si l'action d'origine et la réaction ont été validées** : une action refusée, une validation à blanc, une réaction annulée ne laissent aucun appel, et une livraison reprise après une erreur transitoire ne le double pas.

**Envoi**, par un expéditeur, **hors de toute transaction tenue pendant l'appel HTTP** :

1. courte transaction : prendre un appel `a_envoyer` ou `a_reprendre` dont la prochaine tentative est due, `FOR UPDATE SKIP LOCKED` ; le passer `en_cours`, tentative + 1, bail = maintenant + `timeout` + 30 s ;
2. hors transaction : la requête, bornée par `timeout` (durée totale) ;
3. transaction : `UPDATE defar_appel … WHERE id = ? AND tentative = ? AND etat = 'en_cours'`, avec l'issue, le prochain état et l'éventuel événement de résultat écrits ensemble. Si aucune ligne n'est touchée (bail expiré et appel repris par une autre instance), l'issue est **jetée** : ni événement de résultat, ni entrée au journal.

Un appel `en_cours` dont le bail a expiré (instance arrêtée, requête bloquée) compte comme une tentative en échec transitoire : consignée (`outcome: retrying`, `status: null`, `interrupted: true`), puis reprise selon la table des délais.

Pourquoi hors transaction : un appel lent dans une réaction tiendrait le verrou global de livraison (`Evenements.java`:202) et retiendrait la réponse de l'utilisateur, puisque la livraison est synchrone dans sa requête (`Ecriture.java`:277).

**Qui envoie.** En production, un expéditeur en arrière-plan, sur son **propre pool** de taille bornée (`DEFAR_APPELS_PARALLELES`, 4 par défaut), hors du verrou de reprise. La reprise périodique ne fait jamais d'appel HTTP : elle réveille l'expéditeur, pour que cent appels dus ne retardent ni les échéances ni les minuteurs. À l'arrêt, les appels `en_cours` sont abandonnés et repris à l'expiration de leur bail. En mode essai : avant la réponse, contre le simulateur (section 10).

**Issue d'une tentative.**

| Résultat | Issue |
|---|---|
| `2xx` | `succeeded` |
| `401` avec `oauth2ClientCredentials`, premier pour ce jeton | jeton renouvelé et requête refaite aussitôt, dans la même tentative, sans consommer de reprise ; un second `401` → `failed` |
| `408`, `425`, `429`, `5xx`, délai dépassé, erreur de réseau, point de jeton injoignable ou en `5xx`, bail expiré | `retrying` s'il reste des tentatives, sinon `failed` |
| autre `4xx` (dont point de jeton en `4xx`), `3xx` (redirections non suivies), corps illisible ou de plus de 1 Mo | `failed` aussitôt |

*Écart de réalisation (relecture de l'étape 3)* : le tableau ne disait pas qui l'emporte d'un `5xx` et d'un corps de plus de 1 Mo. Le corps n'est lu, donc borné et analysé, **que pour une réponse `2xx`**, seule à servir (`onSuccess`) : « corps illisible ou de plus de 1 Mo » ne vaut que pour un `2xx`, un `5xx` reste transitoire quel que soit son corps.

`Retry-After` est ignoré. **Délais entre tentatives** (table fixe, sans aléa, pour des scénarios reproductibles) : 1 min, 5 min, 15 min, 1 h, 4 h, puis 4 h, comptés depuis l'instant de la tentative précédente. Il n'y a pas d'ordre garanti entre les appels, même pour un même enregistrement.

**Idempotence.** Garantie : **au moins une fois**. Chaque requête porte `Idempotency-Key: <identifiant de l'événement>:<identifiant de l'abonnement>`, la même à chaque tentative ; un service qui l'ignore peut recevoir un doublon (réserve au bon). Le corps est figé à la mise en file.

**Authentification** (secrets de la section 8.7) : `bearer` → `Authorization: Bearer <jeton>` ; `basic` → `Authorization: Basic …` ; `apiKey` → l'en-tête nommé ; `oauth2ClientCredentials` → jeton demandé au point de jeton, client authentifié par `client_secret_basic` (ou `client_secret_post` si `…__METHODE` le dit), `scope` = `…__PORTEE` s'il est donné ; jeton gardé en mémoire de l'instance et renouvelé 60 s avant son expiration ; sans `expires_in`, il n'est pas gardé.

**Résultat.** `onSuccess.emit` : à l'issue `succeeded`, émission dans la transaction de l'issue ; `entity` et `record` sont ceux de l'événement d'origine ; chaque champ prend la valeur désignée par `onSuccess.payload` (ou la propriété de même nom), convertie au type déclaré par une table fermée (texte → `text` ; entier JSON ou décimal sans partie fractionnaire → `integer` ; nombre → `decimal` ; `AAAA-MM-JJ` → `date` ; instant ISO → `datetime` ; code de l'énumération → énumération), sinon `null`. `onFailure.emit` : à l'issue `failed`, charge utile prise dans les valeurs de `with` de même nom.

**File d'erreurs et conservation.** Un appel `failed` reste dans la file avec sa dernière erreur, `{ status, code, message }` tronqué à 500 caractères, sans corps ni en-têtes ; il n'est jamais rejoué automatiquement (rejeu : section 18, point 5). Les appels `succeeded` sont purgés après `DEFAR_APPELS_CONSERVATION` (`P30D` par défaut) ; les `failed` restent jusqu'à leur traitement (réserve au bon : ils peuvent contenir des données personnelles). Aucun socle ne journalise `Authorization`, l'en-tête d'`apiKey` ni un secret ; un test le vérifie.

**Bornes.** Profondeur (section 7.5) partout ; à l'essai, 500 tentatives au plus par requête : à la 501e, la requête répond `500` `internal` et les appels restent dans la file.

### 8.6 Construction d'une requête sortante

Écrite dans [`execution.md`](execution.md), pour qu'une cible reproduise la requête au caractère près, et couverte par `tests/vecteurs/services.json` :

- **Chemin** : chaque paramètre est encodé par segment (RFC 3986, caractères non réservés seuls laissés tels quels) ; une valeur `.` ou `..`, ou vide, fait échouer la réaction (`parametre-invalide`). Une valeur saisie par un utilisateur ne peut donc pas réécrire le chemin.
- **Requête** : paramètres dans l'ordre de `with`, `null` omis, liste en paramètres répétés, encodage RFC 3986.
- **Jonction** : adresse de base et chemin joints par un seul `/`, le préfixe de chemin de l'adresse de base étant gardé.
- **Valeurs** : formats canoniques du contrat d'API (date `AAAA-MM-JJ`, instant UTC avec millisecondes `…T…:…:….sssZ`, décimal en nombre JSON). *Précisé après la relecture de l'étape 3* : en texte (chemin, requête), un nombre s'écrit en chiffres décimaux sans exposant ni zéro de fin (la plus courte écriture qui redonne le même nombre en double précision : `12.5`, `0.0000001`, `1000000000000000000000`), un booléen `true` ou `false` ; la référence écrivait le `String()` de JavaScript (`1e-7`, `1e+21`).
- **Transport** : `https` exigé en production, sauf `…__HTTP_ADMIS=oui` explicite.

### 8.7 Configuration par variables d'environnement

L'adresse et les secrets ne sont jamais dans le modèle ni dans le jeu d'essai. Pour `DEFAR_SERVICE__CONGES__SIRH` :

| Clé | Pour | Obligatoire en production |
|---|---|---|
| `__URL` | adresse de base | oui |
| `__JETON` | `bearer` | oui avec `bearer` |
| `__CLE` | `apiKey` | oui avec `apiKey` |
| `__UTILISATEUR`, `__MOT_DE_PASSE` | `basic` | oui avec `basic` |
| `__CLIENT_ID`, `__CLIENT_SECRET`, `__JETON_URL`, `__PORTEE`, `__METHODE` | `oauth2ClientCredentials` | identifiant et secret ; URL si le contrat n'en donne pas |

- **En production**, le socle refuse de démarrer si une valeur obligatoire manque, en la nommant. Une cible peut lire ces valeurs par son mécanisme de configuration (toutes sources).
- **En mode essai**, le socle **n'instancie aucun client HTTP sortant** : l'expéditeur ne connaît que le simulateur. Il refuse en outre de démarrer si la configuration **résolue**, toutes sources confondues, contient une adresse de service. La garantie est structurelle, le refus en est le témoin.
- Le bon de livraison reprend la liste des variables du modèle.

## 9. Exemples tirés de `conges`

Horloge du jeu d'essai : lundi 4 janvier 2027, 08:00 à Dakar (UTC+0). `conges` n'a aujourd'hui ni `events.json`, ni abonnement, ni service.

### 9.1 Classement nocturne des brouillons périmés

La note propose une « clôture quotidienne des demandes passées ». Lue comme « une demande validée passée devient Clôturée », elle demanderait un état nouveau, alors que `VALIDEE` sert de critère à `joursPris` (`domain.json`:57), à trois règles du tableau de bord, aux parties `joursPris` et `absencesDuMois` et à des scénarios de trois fonctionnalités. On retient une lecture sans effet de bord, qui exerce la même mécanique : **un brouillon dont la date de début est passée est classé sans suite** (état `ANNULEE`, final, hors de tout calcul ; section 18, point 11).

**Transition réservée au système.** Aujourd'hui, une transition sans `roles` revient au droit de modifier (`workflow.js`:73-74 ; [`execution.md`](execution.md):241-242), `roles` a `minItems: 1` (`workflow.schema.json`), et la forme résolue écrit `roles: []` pour « absent » ([`modele-resolu.md`](modele-resolu.md):339). Classer par le traitement de nuit obligerait donc à donner `classer` à un rôle d'utilisateur, et à déclarer une API exposée en HTTP pour la seule réaction. Proposition (section 18, point 12) : un drapeau `"system": true` sur la transition (refusée à tout utilisateur, absente de `_allowed`, franchie par le système seul) et une réaction **`transition`** directe, sans API, sur le `record` de l'événement. Ce n'est pas `roles: []`, qu'un socle `/1` lirait comme « absent » ; les deux ajouts requièrent la capacité `systemTransitions/1`.

```json
// features/saisir-demandes/workflow.json, transitions
{ "id": "classer", "label": "Classer sans suite", "from": "BROUILLON", "to": "ANNULEE", "system": true }

// features/saisir-demandes/rules.json
"brouillonsPerimes": { "label": "Brouillons dont la date de début est passée", "usage": "filter", "entity": "DemandeConge",
  "expr": { "and": [ { "==": [{ "var": "statut" }, "BROUILLON"] }, { "<": [{ "var": "dateDebut" }, { "today": [] }] } ] } }

// events.json (nouveau, racine du module)
"DemandePerimee": { "version": 1, "entity": "DemandeConge", "payload": { "dateDebut": { "type": "date", "from": "dateDebut" } } }

// features/saisir-demandes/subscriptions.json (nouveau)
{ "id": "classer-brouillon-perime", "event": "DemandePerimee", "reaction": { "transition": "classer" } }

// features/saisir-demandes/classement.json : l'élément job de la section 7.1
```

Déroulement, sur un jeu `given` qui ajoute deux brouillons d'Awa, `vieux` (début le 3 janvier) et `prochain` (début le 10) :

| Étape | Horloge après | Échéances traitées | Effet |
|---|---|---|---|
| réinitialisation | lun. 4 janv. 08:00 | aucune : état initialisé à 4 janv. 02:00 | `vieux` reste un brouillon jusqu'à la nuit suivante |
| `wait: P1D` | mar. 5 janv. 08:00 | 5 janv. 02:00 | `vieux` classé ; `prochain` intact |
| `wait: PT1H` | mar. 5 janv. 09:00 | aucune | rien |
| `wait: P6D` | lun. 11 janv. 09:00 | 6 au 11 janv., **fusionnées** | une exécution, filtre évalué le 11 : `prochain` classé |

### 9.2 Déclaration de l'absence au SIRH

- `events.json` : `DemandeValidee` (entité `DemandeConge` ; `agent` rendu par sa clé métier, le matricule ; `type`, `dateDebut`, `dateFin`) ; `AbsenceDeclaree` (même entité, champ `referenceSirh`, sans `from`) ; `DeclarationAbsenceEchouee` (même entité, champs `matricule`, `debut`, `fin`).
- `workflow.json`, transition `valider` : `onComplete` gagne `{ "emit": "DemandeValidee" }`.
- `domain.json` : attribut `referenceSirh` de `DemandeConge` (`text`, `readOnly`) ; les écritures internes passent outre `readOnly` (`moteur.js`:904, 932).
- `module.json` : dépendances `integrations` et `planification` (`"uses": ["elementTypes.service"]`, version obligatoire) ; `app.json`, `modules.catalog`.
- `contracts/sirh.openapi.json` (importé, section 8.2) : opération `declarerAbsence` (`POST /absences`), réponse `201` `{ "reference" }`.
- `features/valider-demandes/sirh.json` et l'abonnement de la section 8.3 ; puis `{ "id": "ranger-reference-sirh", "event": "AbsenceDeclaree", "reaction": { "callApi": "ranger-reference-sirh" } }`, avec l'API `{ "id": "ranger-reference-sirh", "operation": "update", "entity": "DemandeConge", "fields": ["referenceSirh"] }`. La correspondance `"referenceSirh": "/reference"` de `onSuccess` fait le lien entre le nom du SIRH et le nôtre.

Réponse simulée par défaut (`trial.json`) : `201` `{ "reference": "ABS-2027-0001" }`.

### 9.3 Échec définitif

`{ "id": "prevenir-drh-declaration", "event": "DeclarationAbsenceEchouee", "reaction": { "notify": { "to": { "role": "drh" }, "template": "declaration-sirh-echouee" } } }`, modèle « La déclaration au SIRH de l'absence de {{matricule}} du {{debut}} au {{fin}} a échoué ; elle reste dans la file des appels en échec. » Aucun concept nouveau : l'échec d'un appel devient un événement.

### 9.4 Ce que lit l'analyste

Une phrase métier, « chaque nuit, les brouillons périmés sont classés sans suite », demande cinq pièces dans quatre fichiers (transition, règle, événement, abonnement, minuteur). L'analyste ne doit pas avoir à recomposer la chaîne. Le studio et le bon recomposent **minuteur → événement → abonnements → réactions** en phrases :

- « Chaque nuit à 02:00 (heure de Dakar), chaque demande en brouillon dont la date de début est passée est classée sans suite. »
- « Quand une demande est validée, l'absence est déclarée au SIRH ; sa référence est rangée sur la demande. Si le SIRH refuse ou reste indisponible environ cinq heures, la DRH est prévenue. »

Cette recomposition est un livrable de l'étape 8 ; le résumé est la vue par défaut d'un élément typé, le JSON un dépliant. C'est aussi ce qui fait préférer l'option b du point 3 (section 18) malgré la dispersion : chaque pièce reste une notion que l'analyste connaît déjà, et la phrase recomposée lui rend la vue d'ensemble que l'option c donnerait par une seule déclaration.

## 10. Contrat d'API

Rien ne change dans l'API servie aux utilisateurs : `/api/meta/app`, `/api/openapi.json` et le client web ignorent minuteurs et services. Le joueur de scénarios à l'écran (`clients/web/e2e/joueur.ts`), lui, rejoue tous les scénarios d'une application : il transmet `services`, contrôle `called` et fait une attente en un seul passage (relecture de l'étape 7, section 19). Mode essai ([`contrat-api.md`](contrat-api.md), « Mode essai ») :

**Ordre des traitements, défini ici seulement.** Après toute action à l'essai qui livre (écriture, transition, API, `POST /api/essai/evenement`) : livrer ; puis, tant qu'il reste des tentatives d'appel dues (prochaine tentative ≤ maintenant), les faire puis livrer ; borne de 500 tentatives. Pour `POST /api/essai/horloge`, cette boucle est précédée des échéances d'approbation puis des minuteurs échus. Un appel mis en file par la réaction à un événement de minuteur part donc dans la même requête, sur toutes les cibles.

| Méthode et chemin | Changement |
|---|---|
| `POST /api/essai/reinitialiser` `{ "clock"?, "given"?, "services"? }` | `services` : simulations du scénario, qui remplacent celles du jeu d'essai pour les opérations citées. État des minuteurs effacé puis initialisé (section 7.4) ; file des appels vidée |
| `POST /api/essai/horloge` | ordre ci-dessus ; vers un instant antérieur à `derniere` d'un minuteur, `derniere` est ramenée à la dernière échéance **inférieure ou égale** à l'instant, sans exécution (une horloge recalée exactement sur une échéance la garde pour traitée) |
| `GET /api/essai/appels?depuis=n` | **nouveau**, une entrée par tentative : `{ "items": [{ "id", "call", "service", "operation", "attempt", "method", "path", "body", "key", "status", "timeout", "interrupted", "outcome", "at", "event", "eventId", "subscription" }], "total" }` ; `status` `null` si délai dépassé ou bail expiré |
| `GET /api/essai/minuteurs` | **nouveau**, un état : `{ "items": [{ "id", "last", "next", "runs" }] }` |
| `GET /api/essai/echecs?depuis=n` | une entrée peut porter `timer` ; `subscription`, `event`, `eventId` valent alors `null` |

## 11. Jeu d'essai : le simulateur

`trial.json` gagne `services` (aujourd'hui fermé, `schemas/trial.schema.json`) :

```json
"services": { "conges:sirh": { "declarerAbsence": { "status": 201, "body": { "reference": "ABS-2027-0001" } } } }
```

| Forme d'une simulation | Effet |
|---|---|
| `{ "status", "body"? }` | chaque tentative reçoit cette réponse |
| `[ r1, r2, … ]` | la tentative n **de chaque appel** (`attempt`) reçoit `rn`, la dernière se répète. Pas de compteur par opération : l'ordre entre appels n'est pas garanti, et deux appels d'un `forEach` doivent recevoir la même suite sur toutes les cibles |
| `{ "timeout": true }` | délai dépassé, sans attente réelle |

- Une opération utilisée et non simulée répond `200` corps vide, et le validateur avertit (`appel-non-simule` ⚠, réserve au bon).
- Le simulateur **contrôle la requête** contre le schéma de l'opération et répond `400` si elle n'est pas conforme.
- Il est le même sur toutes les cibles, et **jamais** présent hors du mode essai. La résolution recopie `services` dans `essai.json` (`resolution.js`:504-510) ; un scénario peut porter `services` (noms courts qualifiés par son module).
- Réponses statiques, sans gabarit qui reprendrait la requête (section 21).

## 12. Scénarios

Nouveau constat **`called`** : ensemble exact (avec répétitions, ordre indifférent) des tentatives apparues dans `/api/essai/appels` pendant l'étape ; chaque tentative attendue ne compare que ce qu'elle cite (`service`, `operation`, `body` par inclusion, `status`, `timeout`, `outcome`). `[]` : aucune tentative. Règle commune : **une tentative `failed` fait échouer l'étape, sauf si l'étape porte `called` et l'attend** ; `retrying` ne fait rien échouer ; un minuteur en échec fait échouer l'étape comme une réaction. L'exécuteur ajoute le repère `appels` (`src/execution/scenarios.js`:66).

```json
{
  "id": "declaration-sirh-reprise",
  "label": "Le SIRH est indisponible deux fois ; la déclaration est reprise puis acceptée",
  "services": { "sirh": { "declarerAbsence": [ { "status": 503 }, { "timeout": true }, { "status": 201, "body": { "reference": "ABS-2027-0042" } } ] } },
  "steps": [
    { "as": "awa", "create": "DemandeConge", "name": "demande", "transition": "soumettre",
      "with": { "type": "ANNUEL", "dateDebut": "2027-02-01", "dateFin": "2027-02-05" } },
    { "label": "Moussa valide : la déclaration part et échoue", "as": "moussa", "transition": "valider", "on": "demande",
      "expect": { "emitted": ["DemandeValidee"],
                  "called": [ { "service": "sirh", "operation": "declarerAbsence",
                                "body": { "matricule": "A001", "debut": "2027-02-01", "fin": "2027-02-05" }, "status": 503, "outcome": "retrying" } ] } },
    { "wait": "PT1M", "expect": { "called": [ { "operation": "declarerAbsence", "timeout": true, "outcome": "retrying" } ] } },
    { "wait": "PT5M", "expect": { "called": [ { "operation": "declarerAbsence", "status": 201, "outcome": "succeeded" } ], "emitted": ["AbsenceDeclaree"] } },
    { "as": "khady", "read": "demande", "expect": { "values": { "referenceSirh": "ABS-2027-0042" } } }
  ]
}
```

| Scénario | Ce qu'il montre |
|---|---|
| `classement-brouillons-perimes` | déroulement de 9.1 |
| `declaration-sirh`, `declaration-sirh-reprise` | appel conforme, référence rangée ; reprise |
| `declaration-sirh-echec` | `503` répété : six tentatives, la dernière `failed` attendue, `notified` à la DRH |
| `declaration-sirh-refus` | `422` : `failed` dès la première tentative |
| `pas-de-declaration-sans-validation` | refus de `valider`, validation à blanc : `called: []` |
| **tenu à l'écart** `primitives-limites` | demande qui commence le jour même, brouillon dont la date de début est aujourd'hui (`<` strict), passage de minuit, `P6D` : une exécution, filtre évalué à l'instant du passage |

Le scénario tenu à l'écart protège ici le modèle contre l'assistant qui l'écrit, pas une partie à implémenter. Les exigences de `requirements.json` gagnent ces scénarios dans `verifiedBy`.

## 13. Contrôles dérivés et bon de livraison

Nouvelles familles de `src/fabrication/controles.js` (rang 4), en boîte noire contre une application en mode essai :

| Famille | Ce qui est vérifié |
|---|---|
| `minuteurs` | Pour chaque minuteur : après réinitialisation, `next` de `/api/essai/minuteurs` est l'échéance calculée par la bibliothèque de référence (les fonctions des vecteurs, sans dépendre du transport `oracle`, `controles.js`:232) ; horloge figée une seconde avant `next` : `runs` inchangé ; une seconde après : `runs + 1` ; même instant à nouveau : inchangé ; trois périodes d'un coup : `runs + 1`, `last` à l'échéance due, puis même instant à nouveau : inchangé (*ajouté après la relecture des étapes 4 et 5* : sans ces deux contrôles, une cible qui rattrape une échéance par passage passait). On mesure `runs`, pas les événements, que d'autres minuteurs ou les échéances d'approbation peuvent émettre. |
| `appels` | Pour chaque `callService` : l'événement écouté est provoqué par `POST /api/essai/evenement` ([`contrat-api.md`](contrat-api.md):427), charge utile tirée du jeu d'essai, avec la simulation `[503, 201]` : deux tentatives, même `key`, `attempt` 1 puis 2, la seconde après `PT1M` exactement, corps conforme au schéma ; avec `503` répété, `onFailure` émis une fois, sa charge faite des valeurs de `with` de même nom (*ajouté après la relecture des étapes 4 et 5*). Pour chaque transition qui émet un événement écouté par un `callService` : refus par un persona sans droit et validation à blanc → aucune tentative. Les familles actuelles ne savent que des refus de transition (`controles.js`:361-404) : on n'en exige pas davantage. |
| `reference` (étendue) | Pour chaque scénario rejoué, mêmes tentatives que l'oracle (service, opération, corps, issue). |

Au rang 2, la chaîne démarre l'application en mode essai **avec** une adresse de service factice fournie par chacune des voies de configuration que la cible déclare dans son contrat (`cibles.js`), et vérifie qu'elle refuse de démarrer. *Précisé après la relecture des étapes 4 et 5* : par chaque voie, deux démarrages avec une configuration de production complète et factice (secrets obligatoires de 8.7) : sans adresse, l'application doit démarrer ; avec l'adresse, elle doit refuser en nommant la variable de l'adresse. Sinon un refus dû à la configuration incomplète (jeton exigé quand l'adresse est donnée) passait pour la règle de l'essai.

**Hors du champ** (`chaine.js`:30-37) : le comportement du vrai service (seuls son contrat et des réponses simulées sont vérifiés) ; le fonctionnement à plusieurs instances (tests du socle : la chaîne joue une seule application, `chaine.js`:200) ; la ponctualité des minuteurs avec l'horloge réelle. *Précisé après la relecture des étapes 4 et 5* : le bon dit « non vérifié par cette chaîne » pour les plusieurs instances, sans prétendre que des tests du socle existent ; et, pour un modèle à minuteurs ou à services, il ajoute la livraison bornée en production (7.5 : ordre par enregistrement), que la chaîne n'exerce pas puisqu'elle ne joue que le mode essai.

**Réserves** : opération sans simulation ; opération qu'aucun scénario ne constate ; appel sans `onFailure` ; garantie « au moins une fois » ; conservation des appels en échec ; changement de périodicité d'un minuteur entre deux versions (une échéance peut être sautée, section 7.4) ; minuteur ou service renommé (état perdu, variables à fournir changées) ; extension de socle ; options d'événement sans effet ; ordre non garanti des appels issus d'un événement `orderedByEntity`.

**Section nouvelle du bon** « Services et traitements planifiés » : chaque service (contrat, empreinte, opérations utilisées, variables à fournir), chaque minuteur en phrase (section 9.4), les capacités requises.

## 14. Outillage

### 14.1 Validation

| Code | Fichier | Vérifie |
|---|---|---|
| `traduction-en-echec`, `traduction-invalide`, `traduction-instable` | élément | section 6.4 |
| `code-hors-catalogue` | module.json | `validator`, `resolver`, `operations` ou `migrations` dans un module local |
| `type-element-perime`, `type-element-version-inconnue` | élément | version de l'élément inférieure à celle du type ; supérieure, ou `$schema` qui n'est pas celui du type |
| `nom-d-element-invalide` | élément `job`, `service` | nom de fichier hors kebab-case |
| `contrat-illisible`, `contrat-hors-sous-ensemble`, `operation-sans-identifiant` ⚠, `authentification-indeterminee`, `auth-incoherente` ⚠ | élément `service` | section 8 |
| `reaction-sans-enregistrement` | subscriptions.json | réaction qui exige un `record` sur un événement sans entité |
| `cycle-d-appels` | subscriptions.json | cycle du graphe événement → abonnement → (`callService` → `onSuccess`/`onFailure` ; `callApi` ou `transition` → `emit`) : erreur s'il ne passe que par des résultats d'appels, avertissement s'il passe par une transition |
| `simulation-inconnue`, `appel-non-simule` ⚠ | trial.json, scenarios.json | section 11 |
| `fuseau-inconnu` | app.json | `locale.timezone`, référence des échéances (section 7.3), est un fuseau IANA connu, casse comprise (*ajout de réalisation, relecture des étapes 1-2*) |
| `option-sans-effet` ⚠, `generators-obsolete` ⚠ | events.json, module.json | sections 16 et 6.1 |

L'émission par un minuteur produit et par `onSuccess`/`onFailure` passe par `verifierEmission`, qui remplit `etat.emis` (`validateur.js`:695-698) : sans cela, `evenement-jamais-emis` (l. 745-752) avertirait à tort pour `DemandePerimee` ou `AbsenceDeclaree`. Son message devient « n'est émis ni par un workflow, ni par son cycle de vie, ni par un minuteur, ni par le résultat d'un appel ». `verifierEvenements` (l. 712-753) admet l'événement sans entité (section 7.1). La promesse d'[`orientation.md`](orientation.md):121 d'un « signalement du validateur » devient sans objet.

### 14.2 Renommage

`references` du type `job` : `/forEach/entity` (`entite`), `/forEach/filter` (`regle`, entité `@/forEach/entity`). Dans `REFERENCES_NOYAU` : `/subscriptions/*/reaction/callService/with/*` (expressions sur la charge utile) et `/subscriptions/*/reaction/transition`. Le renommage ne sait toujours pas renommer un événement, un service, un type ou le fichier d'un élément (`src/edition.js`:277-301 ; genres de `module.schema.json`:152), manque qui existe déjà pour l'`emit` des workflows. Renommer le fichier d'un job ou d'un service change l'identité de son état ou de ses variables : section 21.

### 14.3 Opérations typées apportées par un type

```js
// operations/job.js
export default {
  planifier: { label: 'Planifier un traitement', parametres: { /* JSON Schema */ },
               appliquer(element, params, ctx) { return { type: 'job', … }; } },   // element : null à la création
  modifierPlanification: { … },
  resumer(avant, apres) { return 'Chaque nuit à 02:00 (Dakar) : brouillons périmés → « Demande périmée »'; },
};
```

- Le noyau expose chaque opération à l'assistant sous un nom dérivé du type (`job.planifier`, forme exacte à fixer avec les contraintes de nom des outils MCP). Il charge l'élément, appelle `appliquer` (pure), valide le résultat par le schéma et le validateur du type, et l'écrit comme toute opération (proposition tracée, retour en arrière).
- Une opération de type ne touche que son élément et les fichiers qu'il cite dans son module (le contrat d'un service). `integrations` apporte `declarerService`, `importerContrat` (section 8.2 ; demande une bibliothèque YAML dans l'outillage) et `choisirOperations`.
- `resumer` remplace, pour ce type, le résumé générique de `src/comparaison.js` (qui ne traite que le workflow, l. 960). L'assistant, qui ne voit aujourd'hui que les noms des `elementTypes` (`src/assistant/outils.js`:274), verra leurs opérations.
- Le noyau gagne les opérations qui **manquent déjà** : `ajouterEvenement` et `ajouterAbonnement` (réactions `callService` et `transition` comprises) ; l'assistant n'a aucune opération typée pour `events.json` ni `subscriptions.json` (seul `exporter` connaît le genre `evenement`, `outils.js`:47).
- Studio : le résumé en phrase (section 9.4) est la vue par défaut d'un élément typé, le JSON un dépliant ; une vue propre au type (`editor`) plus tard.

## 15. Version des types et migration

- `elementTypes.<type>.version` : entier, 1 par défaut ; il change quand un élément valide pour l'ancienne version ne l'est plus.
- **L'élément porte sa version par son `$schema`** (déjà dans les trois `workflow.json`) ; le `$id` du schéma du type suit `…/v<version>.json` ; sans `$schema`, version 1. Aujourd'hui le `$id` du workflow porte `v1` et le module est en 2.1.0 (`workflow.schema.json`:3, `module.json`:6) : la version du type relie les deux numérotations.
- Un type n'a qu'**une version courante**. Un élément d'une version antérieure est une erreur (`type-element-perime`), une version supérieure aussi (`type-element-version-inconnue`) ; la résolution ne les traduit pas.
- `migrations: { "2": "migrations/job-2.js" }` : `migrer(element) → element`, pure, de la version précédente à celle-ci ; sans migration, l'erreur est définitive.
- L'outillage applique les migrations par une opération tracée, `migrerElements({ module, type })`, qui passe par une proposition comme un renommage. Rien n'est migré à la résolution.
- Deux versions d'un type de même `$id` se masqueraient dans l'instance Ajv partagée (`src/types.js`:43-44) ; avec la version dans le `$id`, le cas ne se présente pas, et le chargement le refuse s'il arrive.
- Règle de publication du catalogue, à écrire (rien ne la contrôle, `src/projet.js`:243-245) : une nouvelle version d'un type impose une version majeure du module.

## 16. Options `delivery` et `external` des événements

`gestion-salles` et `suivi-achats` déclarent `delivery: { orderedByEntity, retries: 5, deadLetter: true }` (`examples/gestion-salles/modules/reservations/events.json`:16 ; `examples/suivi-achats/modules/achats/events.json`:17), et `suivi-achats` un événement `external: true` (l. 24). Aucune cible n'en fait rien, et leurs bons ne le disent pas.

| Option | De fait | Décision proposée |
|---|---|---|
| `orderedByEntity` | garanti par la livraison actuelle ([`execution.md`](execution.md):316) | documentée comme garantie **pour la livraison aux abonnés**, pas pour les appels sortants qui en découlent (section 8.5) ; réserve au bon quand un `callService` écoute un tel événement |
| `retries`, `deadLetter` | une réaction en échec n'est jamais reprise ; tout échec est consigné, sans rejeu | `option-sans-effet` ⚠, réserve ; retrait au prochain changement du schéma `events`. *Réalisé autrement par le chantier 15 (8 décembre 2026)* : pas d'avertissement ; notions acceptées sans effet (`events.delivery.retries` supérieur à 0, `events.delivery.deadLetter: true`), rendues au relevé du validateur et mises en réserve au bon, une par lieu ([`conception-capacites.md`](conception-capacites.md), décision 4 et section 8) ; le retrait au prochain changement du schéma `events` tient |
| `external` | aucune publication vers un tiers | reste une déclaration de visibilité ; publier s'écrit par un abonnement `callService` ; pas de transport configurable ([`metamodele.md`](metamodele.md):662, 723 à corriger ; *corrigé*, ainsi que la description d'`external` dans `schemas/events.schema.json`, étape 1 des capacités) |

`retries` n'a pas d'effet pour les réactions parce qu'une réaction est une écriture locale, dont l'échec vient presque toujours d'une règle ou d'une donnée que la reprise ne corrigera pas. La reprise a du sens pour un appel sortant, et c'est là qu'elle est mise.

## 17. Workflow en primitives : faisabilité

Hors du chantier, non planifié.

- **Faire traduire le workflow par un traducteur de `business-lifecycle`** : `workflow()` (`src/resolution.js`:446-500) et les notifications intégrées (l. 11-24) produisent déjà une primitive, la rubrique `workflows`. Les déplacer dans `resolvers/workflow.js` ne change rien pour les moteurs ; coût faible, gain réel (le noyau de l'outillage ne connaît plus le workflow). Suite naturelle une fois le mécanisme éprouvé par `job`.
- **Exprimer le workflow avec les primitives de ce document** : les circuits d'approbation ne se réduisent à rien de ce qui est proposé (état par enregistrement, tâches, approbateurs recalculés, délais relatifs à l'ouverture d'une étape, règle `awaitingDecision` fournie par le socle, verrouillage entre transactions, [`execution.md`](execution.md):300). Il faudrait une primitive « circuit » aussi riche que le code actuel : on déplacerait la complexité sans la réduire, au prix d'une refonte des moteurs. Pas rentable.

## 18. Points à trancher par Ismaël

Les six points de la note, puis les autres décisions. Chaque point a une valeur par défaut recommandée. **Décision du 8 décembre 2026 : toutes les recommandations sont retenues.**

**1. Ordre des chantiers.** La question de la note (« avant ou après la fin de `dotnet-react` ») est tranchée par la pause du 8 décembre (`CLAUDE.md`:77 ; `cibles/dotnet-react/AVANCEMENT.md`:3-9).

| Option | Pour | Contre |
|---|---|---|
| a. `spring-react` seul ; `dotnet-react` à la reprise, depuis la documentation | respecte la pause ; un seul portage | pendant la pause, `dotnet-react` ne livre plus `conges` (passé en `/2`) ; la spécification n'est éprouvée par un second socle qu'à la reprise |
| b. Lever la pause pour porter aussi sur `dotnet-react` | spécification éprouvée par un socle écrit depuis la documentation seule (55 écarts corrigés ainsi) | contraire à la décision du porteur |
| c. Reporter tout le chantier | rien | les deux besoins restent hors de la fabrique |

**Recommandé : a.** Le portage sur `dotnet-react` et l'alignement de son passage à l'essai (`ReprisePeriodique.cs`:22) vont au « Reste à faire » de la reprise (`cibles/dotnet-react/reprise/`). Effort sur `spring-react` : ordre de grandeur non mesuré, estimé par l'auteur à 3 à 5 jours-agent d'après les composants à écrire (table et calcul des échéances, file des appels et expéditeur, client HTTP et OAuth, simulateur et routes d'essai), à comparer aux 10 à 14 jours-agent estimés pour tout un socle .NET (`docs/cibles/etudes-seconde-cible.md`:172).

**2. Où vivent `job` et `service`.** a. Modules du catalogue `planification` et `integrations`, primitives dans le noyau : ce qu'annoncent [`types-elements.md`](types-elements.md):3 et `metamodele.md`, seule façon d'éprouver le traducteur, la version des types et les opérations apportées par un type ; une dépendance de plus, version obligatoire. b. Dans le noyau, comme les événements : plus simple pour l'analyste, mais les événements y sont parce qu'ils sont une notion de modularité, ce qu'un service n'est pas ici, et le mécanisme des types resterait sans second utilisateur. c. `job` au catalogue, `service` au noyau : mélange difficile à expliquer. **Recommandé : a.**

**3. Forme d'un `job`.** a. émettre un événement une fois (la clôture de `conges` deviendrait une partie à implémenter : rien n'est prouvé) ; b. une fois **ou une fois par enregistrement** d'une règle `filter` (réutilise tout l'existant ; demande la profondeur de 7.5) ; c. « pour chaque enregistrement, faire telle action » dans le job (une seule déclaration, plus lisible d'un coup d'œil, mais un second mécanisme de transactions et d'échecs). **Recommandé : b**, la lisibilité pour l'analyste étant rendue par la recomposition en phrase (section 9.4).

**4. Format du modèle résolu.** a. ajout compatible dans `/1` : ignoré sans bruit (section 5.1) ; b. `/2` pour tous les modèles : tous les socles déployés refusent des modèles qu'ils savent exécuter ; c. `/2` **seulement** quand une capacité est requise, avec `capabilities` (une liste `capabilities` dans `/1` serait ignorée elle aussi). **Recommandé : c.**

**5. Échec définitif d'un appel sortant.** a. file d'erreurs seule (personne n'est prévenu) ; b. file + `onFailure: { emit }` branché par l'analyste sur une notification ou une écriture ; c. tâche intégrée d'un rôle d'exploitation (un rôle et une notion de tâche que le modèle ne connaît pas). **Recommandé : b**, avec réserve au bon quand `onFailure` manque. Rejeu en production : pas d'API en première version, procédure d'exploitation documentée par cible (repasser l'appel à `a_reprendre`).

**6. Lecture synchrone.** **Recommandé : confirmée hors champ** : elle lie la disponibilité de l'application à celle du service et ne se joue pas en SQL. Le substitut, une synchronisation planifiée vers une table locale, demande l'écriture par clé métier et l'émission par élément d'une réponse (section 4.2). **Recommandé : attendre un besoin réel** pour les ajouter, le premier pilote sur besoin réel servant de déclencheur : deux primitives de plus se paient sur chaque socle.

**7. Priorité par rapport au second pilote.** `CLAUDE.md`:80-85 met déjà les primitives en n° 1 et le pilote en n° 2. Recommandé : garder cet ordre ; si le besoin réel du pilote ne comporte ni traitement de nuit ni appel externe, le pilote peut commencer dès l'étape 3 (le studio et l'aperçu tournent sur la référence).

**8. Options d'événement** (section 16). Recommandé : `orderedByEntity` garanti pour la livraison aux abonnés, avertissement pour `retries` et `deadLetter`, `external` sans transport.

**9. Confiance accordée au code des types.** Recommandé : code seulement dans les modules du catalogue, chemins confinés, `elementTypes` hors de portée des opérations génériques (section 6.4) ; bac à sable (`node:vm`, *worker* avec permissions) seulement si des types de tiers entrent au catalogue.

**10. Retrait de `generators`** et des mentions de génération de code dans `metamodele.md`, sections 5 et 6. Recommandé : oui.

**11. Exemple de `conges`.** Recommandé : classement des brouillons périmés (section 9.1), sans état nouveau.

**12. Transition réservée au système.** Recommandé : `system: true` et réaction `transition` directe (section 9.1), plutôt que donner la transition à un rôle d'utilisateur et déclarer une API pour la seule réaction.

**13. Origine du contrat d'un service.** a. contrat du fournisseur importé et réduit par l'outillage (`importerContrat`) ; b. opérations décrites par l'assistant à partir d'une documentation. Recommandé : **a**, avec b en repli quand aucun contrat n'existe.

**14. Livraison bornée en production** (section 7.5). Elle change l'ordre total en ordre par enregistrement. Recommandé : oui, en même temps que les minuteurs `forEach`, qui la rendent nécessaire.

## 19. Ordre de réalisation proposé, après validation

Chaque étape se termine par ses contrôles. La spécification précède le code, pour que `dotnet-react` suive depuis la documentation à sa reprise. **Conséquence pour l'intégration continue** : `conges` est fabriqué sur `spring-react` et sur `dotnet-react` (`.github/workflows/ci.yml`:136, 183), et les deux socles refusent tout format autre que `/1` (`ChargeurModele.java`:54-57 ; `ChargeurModele.cs`:32-33). Les étapes 3 à 6 s'éprouvent donc sur une **application d'épreuve** à part, et `conges` ne reçoit ses ajouts qu'à l'étape 7, une fois `spring-react` prêt, ce qui garde la couverture de `conges` sur `spring-react` pendant que d'autres chantiers modifient ce socle.

**Étape 1 — Schémas et types.** `schemas/module.schema.json` (`resolver`, `version`, `operations`, `migrations`, `generators` facultatif), `schemas/events.schema.json` (`entity` et `payload` facultatifs), `schemas/subscriptions.schema.json` (`callService`, `transition`), `schemas/trial.schema.json` et `schemas/scenarios.schema.json` (`services`, `called`), nouveau `schemas/primitives.schema.json` ; `workflow.schema.json` de `business-lifecycle` (`system`, version de type) ; `examples/catalogue/planification/` et `examples/catalogue/integrations/` ; `tests/valides/`, `tests/invalides/`, `attendus.json` ; `docs/types-elements.md`, `docs/schemas.md`, `docs/metamodele.md`. Sortie : `npm test` vert, cas valides et invalides pour chaque forme, `examples/gestion-salles` valide et inchangé.

*Réalisée le 8 décembre 2026.* Fichiers : les schémas cités, `schemas/primitives.schema.json` (document racine = sortie d'un traducteur, `$defs/resolved` = rubriques résolues), `examples/catalogue/planification/` et `examples/catalogue/integrations/` (schéma, validateur, traducteur ; `integrations/lib/contrat.js` lit le contrat réduit pour les deux), `business-lifecycle` (`system`, `version: 1`, `generators` retiré), `tests/types-catalogue.test.js` (validateurs et traducteurs appelés avec un contexte factice), une entrée de `REFERENCES_NOYAU` (`/subscriptions/*/reaction/callService/with/*`, `expression-regles`). **Écarts de réalisation**, choisis au plus simple dans le respect des décisions :

- **Ce que le traducteur ne produit pas** (6.2, 6.3, 5.3) : `fingerprint` d'un minuteur, `config` d'un service et `origin` de toute primitive sont ajoutés par la résolution ; le schéma de sortie d'un traducteur les refuse. `origin.contract` est l'empreinte du fichier lu par `ctx.lireFichier`. Les réécritures du contexte sont liées au module consommateur et prennent un seul argument (`ctx.qualifier(nom)`, `ctx.qualifierRegle(ref)`, `ctx.expression(expr)`) ; `ctx.feature` est qualifiée.
- **Contexte du validateur** : il gagne `evenement(nom)`, `lireFichier(chemin)` et l'option `entity` de `verifierRegle`, branchés à l'étape 2 ; les validateurs de `job` et `service` s'en passent s'ils manquent.
- **Codes du type `job`** (7.1) : un événement non déclaré est signalé par le code existant du noyau, `evenement-inconnu` (comme l'`emit` d'un workflow), non `reference-inconnue` ; `planification-invalide` n'est pas émis : le schéma du type ferme le vocabulaire (anomalie `schema`). `label` est obligatoire pour `job` et `service`.
- **Événement sans entité** (7.1) : `lifecycle`, `from` et `orderedByEntity: true` sont refusés dès le schéma. `payload`, s'il est donné, garde au moins un champ.
- **`system: true`** (9.1) exclut `roles` dès le schéma du workflow.
- **Sous-ensemble du contrat** (8.2), précisions : `format` autre que `date` et `date-time` est hors du sous-ensemble (lecture stricte ; voir point douteux 14) ; le corps est un objet ; paramètres en sérialisation par défaut seulement ; un même nom en chemin et en requête est refusé comme un nom à la fois paramètre et propriété ; `example`, `$comment` et `x-…` sont écartés ; les `$ref` vers `components/parameters`, `requestBodies` et `responses` sont suivis. Le contrat est en JSON (`contract` finit par `.json`) : le YAML passe par `importerContrat`.
- **Scénarios** : les clés de `services` et `called.service` acceptent le nom court ou `module:service`.
- **Renommage** (14.2) : `/subscriptions/*/reaction/transition` n'est pas ajouté à `REFERENCES_NOYAU` : aucun genre ne renomme une transition (les identifiants de transition des workflows ne se renomment pas non plus).

**Étape 2 — Validation et résolution.** `src/types.js` (chargement et confinement), `src/validateur.js` (traducteurs, codes de 14.1, `callService`, `verifierEvenements` et `verifierEmission`, aiguillage par fournisseur), `src/resolution.js` (`timers`, `services`, `capabilities`, format minimal, `origin`, `provider`), `src/references.js`, `src/edition.js` (refus d'écrire `/elementTypes`) ; `docs/modele-resolu.md`, `docs/validateur.md`. Sortie : mutations (une anomalie par code), traducteur instable et sortie hors schéma relevés, les trois applications résolues **octet pour octet** en `/1`, un modèle à minuteur en `/2`.

*Réalisée le 8 décembre 2026.* Fichiers : `src/types.js` (traducteurs chargés comme les validateurs, code réservé au catalogue, chemins confinés après `realpath`, version et `$id` du schéma), `src/primitives.js` (nouveau : JSON canonique, empreintes, gel, réécritures partagées avec la résolution, contexte et appel vérifié d'un traducteur, `nomDeConfig`, `capacitesRequises`, contrôle d'une valeur par le sous-ensemble de JSON Schema), `src/validateur-primitives.js` (nouveau : références des primitives, `callService`, cycles d'appels, simulations), `src/validateur.js`, `src/projet.js` (fichiers annexes), `src/resolution.js`, `src/references.js`, `src/edition.js` ; projet de test `tests/projets/primitives` (pas un exemple), `tests/primitives-validation.test.js`, `tests/primitives-resolution.test.js` ; `docs/modele-resolu.md`, `docs/validateur.md`, `docs/types-elements.md`, `docs/edition.md`. **Écarts de réalisation** :

- **`option-sans-effet` n'est pas émis** (14.1, section 16). `gestion-salles` et `suivi-achats` déclarent `retries` et `deadLetter` : l'avertissement leur donnerait une anomalie, alors que de nombreux tests (validateur, édition, besoin, agrégats, écrans) posent « exemple de référence sans aucune anomalie » et que les tests par mutation comptent les avertissements. Voir le point douteux 16.
- **`lireFichier`** lit les **fichiers annexes** du module (JSON hors métadonnées : `contracts/…`), lus une fois au chargement (`charge.annexes`) : le projet chargé reste clonable par `structuredClone`, et le studio, qui valide un espace en mémoire, voit le même contrat. `origin.contract` est l'empreinte du contrat **en JSON canonique**, identique depuis le disque et depuis l'espace (l'espace réécrit les fichiers).
- **Le traducteur n'est appelé que sur un élément sans erreur** (schéma et validateur du type) : les contrôles des références de la sortie (6.4, point 4) ne doublent pas ceux du validateur du type ; ils servent de filet pour un traducteur fautif ou un type sans validateur, et sont rapportés sur le fichier de l'élément avec un chemin vide, sous les codes du noyau (`evenement-inconnu`, `evenement-de-minuteur-invalide`, `reference-inconnue`, `entite-regle-incompatible`…).
- **Chargement** : `code-hors-catalogue` est signalé par le chargement des types (le code d'un module local n'est jamais importé). `operations` et `migrations` ont seulement leur chemin contrôlé (importés à l'étape 8). Le `$id` du schéma d'un type doit se terminer par `v<version>.json` (`type-element-invalide`) ; un schéma sans `$id` reçoit `https://fabrique.local/types/<module>/<type>/v<version>.json`.
- **Version d'un élément** contrôlée avant son schéma : un élément périmé ou d'une version inconnue n'est ni validé ni traduit (chemin `/$schema`).
- **Précisions des contrôles** : un workflow qui émet un événement sans entité → `entite-evenement-incoherente` ; une réaction `transition` sur un événement d'un autre module → `transition-inconnue` ; `parametre-manquant` couvre aussi les paramètres de requête obligatoires ; `parametre-ambigu` ne se produit pas avec le type `service` d'`integrations`, dont l'analyse du contrat refuse déjà un nom à la fois paramètre et propriété (`contrat-hors-sous-ensemble`) ; une clé de `onSuccess.payload` qui n'est pas un champ de l'événement de résultat → `charge-de-reponse` ; `appel-non-simule` est rapporté sur `trial.json` (`/services`, ou la racine sans simulation). `cycle-d-appels` : une anomalie par composante fortement connexe, sur le premier abonnement qui y participe ; les émissions de cycle de vie d'une écriture (`create`, `callApi` vers `create` ou `update`) ne font pas d'arc. Les abonnements produits par un traducteur passent par les mêmes contrôles que ceux de l'analyste (corrigé après relecture, voir plus bas). Le service d'un constat `called` n'est pas contrôlé.
- **`evenement-jamais-emis`** est désormais vérifié après les abonnements (`verifierEvenementsEmis`), pour compter les émissions des résultats d'appels.
- **Renommage** : `REFERENCES_NOYAU` ne change pas à cette étape. L'événement émis par un job, le service d'un `callService` ou la transition d'une réaction ne se renomment pas : aucun genre ne renomme un événement, un service ou une transition (14.2). `referencesDuType` suit la règle du validateur : un type fourni par plusieurs dépendances n'a pas de références suivies.
- **Jeu d'essai** : la résolution recopie `trial.json` `services` dans `essai.services` (seulement s'il existe, pour garder les jeux d'essai actuels inchangés) et qualifie les `services` d'un scénario et le `service` de ses constats `called`.
- **Octet pour octet** : les trois applications sont comparées, dans `tests/primitives-resolution.test.js`, au `modele.json` livré à `spring-react` (`cibles/spring-react/applications/<app>/src/main/resources/defar/modele.json`), identique à la résolution d'avant l'étape ; le jeu d'essai et les anomalies ont été comparés à ceux d'avant l'étape, hors des tests.

*Corrections après la relecture des étapes 1 et 2 (8 décembre 2026).* Chaque défaut a été reproduit, puis couvert par un test rouge avant la correction et vert après (`tests/primitives-validation.test.js`, `tests/types-catalogue.test.js`) :

- **Expressions de `callService.with`** (8.3) : elles sont maintenant vérifiées comme celles de `create.set` (opérateur inconnu, variable hors de la charge utile, règle inconnue). Le contrôle de type d'une variable ne consulte plus le prototype (`{ "var": "constructor" }`).
- **Abonnements produits** (6.4, point 4) : un abonnement produit est ramené aux noms du module (`localiserAbonnement`), puis contrôlé par la même méthode que ceux de `subscriptions.json` (`verifierAbonnement`). L'anomalie est rapportée sur le fichier de l'élément, avec un chemin vide.
- **Noms pris dans le prototype** (`constructor`, `toString`) pour une opération, une simulation, un rôle ou une entité : `Object.hasOwn` partout. Avant, le validateur plantait ou acceptait la valeur sans rien signaler. `lib/contrat.js` ne voit plus un faux doublon sur un `operationId` `toString`.
- **Simulation d'un module absent du projet** : `simulation-inconnue`. Un module connu mais non examinable n'est toujours pas jugé.
- **Traducteur** (6.2, 6.4) : une valeur levée qui n'est pas une `Error` donne `traduction-en-echec`. Une promesse (traducteur `async`, qu'il réussisse ou échoue, sans rejet laissé sans suite) ou un objet qui n'est pas simple donne `traduction-invalide`, de même qu'une sortie qui n'est pas du JSON (accesseur qui lève, `BigInt`, référence circulaire). Chaque sortie est convertie en JSON pur sous garde avant la comparaison. Même garde pour `validateur-en-echec`.
- **Motifs et contrats démesurés** (8.2) : voir les deux écarts de réalisation de la section 8.2.
- **Fichiers annexes** : les liens symboliques sont ignorés, ainsi que les dossiers et fichiers illisibles. Un lien cassé ou en boucle faisait planter `chargerProjet` ; un lien vers l'extérieur faisait lire hors du module. L'espace en mémoire du studio fournit `lstatSync`.
- **Schéma d'un type local modifié dans un processus long** (15) : l'unicité des `$id` est contrôlée par chargement. D'un chargement à l'autre, un nouveau contenu pour un même `$id` remplace l'ancien dans l'instance Ajv partagée, au lieu de donner une fausse erreur `type-element-invalide` jusqu'au redémarrage du studio.
- **Fuseau de l'application** : `fuseau-inconnu` (14.1).

**Étape 3 — Moteur de référence.** D'abord `docs/execution.md` (« Minuteurs », « Appels sortants », construction d'une requête, profondeur, livraison bornée, passage à l'essai, SQLSTATE transitoires) et `docs/contrat-api.md` (section 10) ; puis `src/execution/minuteurs.js` et `appels.js`, `evenements.js`, `workflow.js`, `api.js`, `moteur.js`, `scenarios.js` ; vecteurs `tests/vecteurs/minuteurs.json` et `services.json`. Sortie : vecteurs verts, tests d'exécution, scénarios existants inchangés et verts.

*Réalisée le 8 décembre 2026.* Spécification d'abord : `docs/execution.md` (« Chargement du modèle », « Minuteurs », « Appels sortants » avec « Construction d'une requête sortante », « Simulateur », « Passage à l'essai », profondeur, livraison bornée en production, SQLSTATE transitoires, transitions système, tables du système, correspondance), `docs/contrat-api.md` (lignes du mode essai, transitions système dans `_allowed`), `docs/scenarios.md` (`called`, `services` du jeu d'essai et d'un scénario, règle des tentatives `failed`). Code : `src/execution/minuteurs.js` et `appels.js` (nouveaux : une bibliothèque pure figée par les vecteurs, puis le branchement sur le moteur), `evenements.js` (profondeur, réactions `callService` et `transition`, boucle livraison/tentatives), `workflow.js` (transitions système, `echeances` sans livraison), `moteur.js` (`controlerModele`, `passage`, simulations, initialisation des minuteurs), `api.js` (`essai/appels`, `essai/minuteurs`, `services` de la réinitialisation, passage de l'horloge), `openapi.js`, `scenarios.js`, `bin/essayer.js` ; `src/operateurs.js` exporte `heureLocale` et `instantLocal`. Vecteurs `tests/vecteurs/minuteurs.json` et `services.json`, rejoués par `tests/execution-minuteurs.test.js` et `tests/execution-appels.test.js`, qui éprouvent aussi le moteur sur `tests/projets/primitives`. **Aucun appel réseau** dans la référence : à l'essai, l'expéditeur est le simulateur ; hors de l'essai, les appels restent dans la file. **Écarts de réalisation** :

- **Exécution en échec comptée** (7.4) : un minuteur en échec avance `derniere` **et** `executions` (l'échéance est traitée, quelle qu'en soit l'issue). L'échec est consigné avec `subscription`, `event` et `eventId` à `null` et, pour une erreur inattendue, le code `internal` des réactions ; plus de 10 000 enregistrements donne `trop-d-enregistrements`.
- **Minuteur sans `forEach`** : chaque champ déclaré de la charge utile vaut `null` (la section 7.4 dit « charge utile vide » ; un événement sans entité peut déclarer des champs sans `from`).
- **`next`** de `GET /api/essai/minuteurs` est la première échéance **strictement postérieure à l'instant de l'horloge**, même si une échéance passée n'a pas encore été traitée (elle le sera au prochain passage) ; les minuteurs sont servis dans l'ordre du modèle.
- **Requête sortante** (8.6) : le corps garde les `null` de `with` qu'admet le schéma de la propriété ou qu'exige `required`, et omet ceux d'une propriété facultative non nullable (*corrigé après relecture* : les garder tous faisait échouer, sans avertissement du validateur, toute réaction dont un champ facultatif était vide) ; une valeur sans paramètre ni corps déclaré fait échouer la réaction ; un paramètre de requête obligatoire `null` aussi ; le code d'échec d'un contrôle est `parametre-invalide` pour toute non-conformité (pas seulement `.`, `..` et vide). L'instant sortant garde ses millisecondes (`toISOString`), même `.000`.
- **Conversion de la réponse** (8.5) : la table gagne `boolean`, `time` (`HH:MM` ou `HH:MM:SS`, sans fraction : *précisé après relecture*), `email`, `phone`, `url`, `amount` ; un instant doit porter son décalage (sinon `null`), sous la forme RFC 3339 restreinte `AAAA-MM-JJTHH:MM:SS[.fraction](Z|±HH:MM)`, fraction tronquée à la milliseconde (*précisé après relecture* : la référence admettait `+0100`, que refuse `OffsetDateTime.parse`) ; une date doit exister au calendrier ; `enum` admet tout texte, un champ d'événement ne nommant pas son énumération.
- **Contrôle des valeurs** (`conformeAuSchema`) : les formats `date` et `date-time` exigent un jour qui existe (`2027-02-30` est refusé ; l'an `0099` est lu tel quel).
- **Profondeur** (7.5) : l'événement non livré est consigné avec `subscription: null`. Un appel garde la profondeur de l'événement ; les événements émis par une réaction (création, API, transition) prennent la profondeur de l'événement livré + 1 ; ceux d'un passage (échéances d'approbation, minuteurs) 0.
- **Livraison bornée en production** (7.5, point 14) : spécifiée dans `execution.md`, sans effet dans la référence, qui n'est pas une application de production et livre tout avant de répondre dans les deux modes. Pas de bail, de pool ni d'erreur transitoire non plus (`interrupted` vaut toujours `false`).
- **Transitions système** : absentes aussi de `_allowed.unavailable` et du document OpenAPI ; `/api/meta/app` les décrit sans marque (le client ne propose que celles de `_allowed`). La validation à blanc d'une transition système suit l'ordre des contrôles (état, puis droit : `409` hors de l'état de départ, `403` sinon).
- **Chargement** : outre une capacité inconnue, le moteur refuse un format inconnu, une rubrique de premier niveau inconnue pour le format (une capacité `element:…` est inconnue de la référence) et un motif hors du sous-ensemble (point douteux 18).
- **Exécuteur de scénarios** : le journal `appels` n'est relevé que si le modèle déclare des services, pour qu'une cible sans appels sortants (`spring-react` aujourd'hui, sur les trois applications) n'ait pas à servir `/api/essai/appels`. Un minuteur en échec et un événement non livré font échouer l'étape, avec un message propre.

*Corrections après la relecture de l'étape 3 (8 décembre 2026).* Chaque défaut a été reproduit, puis couvert par un test rouge avant la correction et vert après (sauf le deuxième, purement documentaire : le vecteur ajouté passe déjà et fait échouer une lecture stricte de « avant ») :

- **Empreinte d'un minuteur** (7.2, 7.4 règle 3) : elle porte le fuseau de l'application pour `daily`, `weekly` et `monthly`, pas pour `interval` (`src/resolution.js` ; `tests/primitives-resolution.test.js`). Les trois applications de référence, sans minuteur, ne changent pas.
- **Recalage de l'horloge d'essai** (section 10) : « dernière échéance inférieure ou égale à l'instant », comme le code ; vecteur « recalage exactement sur une échéance » (`tests/vecteurs/minuteurs.json`).
- **`--horloge-reelle`** : l'état des minuteurs est initialisé à l'heure réelle une fois l'horloge libérée (`moteur.libererHorloge`, option `horlogeReelle` de `demarrer`), non plus à `clock` du jeu d'essai.
- **Passage périodique protégé** (8.5, « Bornes ») : hors requête, la 501e tentative arrête le passage, l'erreur est consignée et le serveur continue ; le passage suivant reprend la file (`passagePeriodique`, `src/execution/demarrage.js`).
- **`null` dans le corps** (8.6) : voir l'écart « Requête sortante » ci-dessus.
- **Simulations de `POST /api/essai/reinitialiser`** (section 10) : contrôlées contre `$defs/simulation` de `schemas/trial.schema.json`, `400` sinon ; une liste vide faisait répondre `500` à toute écriture suivante.
- **Conversion de la réponse** (8.5) : `time` en `HH:MM[:SS]` strict ; `datetime` en RFC 3339 restreint (décalage `Z` ou `±HH:MM`, secondes obligatoires), fraction tronquée à la milliseconde.
- **Corps d'une réponse non `2xx`** (8.5) : jamais lu, donc jamais « de plus de 1 Mo » ni « illisible » ; un `5xx` reste transitoire.
- **Nombre en texte** (8.6) : sans exposant ni zéro de fin.

**Étape 4 — Application d'épreuve.** Petite application (un module, une entité à états, un minuteur avec `forEach`, un minuteur sans, un service et ses trois issues), avec ses scénarios dont un tenu à l'écart ; fabriquée en CI sur la référence seulement. Sortie : `npm run valider`, `npm run scenarios` et bon sur la cible `reference`.

*Réalisée le 8 décembre 2026.* `examples/epreuve-primitives`, « Demandes de fournitures » : un module `fournitures`, deux fonctionnalités, une entité `DemandeFourniture` (brouillon, soumise, commandée, classée sans suite) à workflow de `business-lifecycle`. Primitives éprouvées : minuteur `forEach` `demander-fournitures/classement` (chaque nuit à 02:00, règle `brouillonsPerimes`, événement `DemandePerimee` par enregistrement, réaction `transition` vers `classer`, `system: true`) ; minuteur sans enregistrement `commander-fournitures/rappel` (lundi 08:00, `RappelHebdomadaire`, notification de l'acheteur) ; service `fournisseur` (contrat réduit `contracts/fournisseur.openapi.json`, `passerCommande`, authentification `bearer` tirée du contrat) appelé par `callService` sur `DemandeCommandee`, `onSuccess` → `CommandeConfirmee` par pointeurs (`/numero`, `/livraisonPrevue`) rangée par une API `update`, `onFailure` → `CommandeEchouee`, branchée sur une notification et sur une seconde transition système `rouvrir` (la demande revient à commander). Jeu d'essai (deux personas, simulation par défaut `201`), trois données d'essai, quatre écrans, `requirements.json` (sept exigences, toutes couvertes). Onze scénarios, dont deux tenus à l'écart (`primitives-limites` : brouillon du jour non périmé, minuit sans effet, nuits fusionnées ; `deux-commandes-reprises` : suite de réponses par appel, reprise comptée depuis la tentative de chaque appel) : minuteur échu par `wait`, `forEach`, appel réussi, reprise après `503` puis délai dépassé, refus `422`, échec définitif après six tentatives (1 min, 5 min, 15 min, 1 h, 4 h), transitions système refusées, constat `called` (dont `[]`). Deux mutations sondées à la main : `retries: 2` fait échouer `commande-echec-definitif` ; `<=` au lieu de `<` dans le filtre n'est vu que par le scénario tenu à l'écart. Fabriquée en CI sur `reference` (job `fabrique`) ; `tests/epreuve-primitives.test.js` (validation sans anomalie, résolution en `/2` avec ses trois capacités, scénarios, contrôles des transitions système). **Écarts de réalisation** :

- **Contrôles dérivés des transitions** (`src/fabrication/controles.js`, famille `transitions`) : ils exigeaient, pour toute transition non annoncée, un motif dans `_allowed.unavailable`, alors que l'étape 3 a décidé qu'une transition système n'y figure jamais. La fabrication de l'application était « non conforme » (12 contrôles en échec sur 107). Corrigé au plus simple : pour une transition `system: true`, le contrôle attend l'absence de motif et le refus dans l'ordre des contrôles (`409` hors de l'état de départ, `403` sinon) ; une cible qui l'annonce est prise en défaut (test de mutation). Les familles nouvelles (`minuteurs`, `appels`) restent à l'étape 5.
- **Ce que dit le bon** : rangs 0 à 5 réussis (11 scénarios sur 11 en référence et rejoués par l'API, 107 contrôles dérivés), verdict « conforme avec réserves » (les deux réserves habituelles : `business-lifecycle` non revérifié, cible `reference`). Le bon JSON porte `modele.format: "defar-modele/2"`, mais **rien d'autre sur les primitives** : ni capacités requises, ni section « Services et traitements planifiés », ni les réserves de la section 13 (garantie « au moins une fois », conservation des appels en échec…), ni les lignes « Hors du champ » ; le Markdown ne montre pas le format. La chaîne ne compare pas non plus les capacités requises à celles de la cible au rang 2 (`cibles.js` n'a pas `capacites`). Tout cela est l'étape 5 ; d'ici là, ce bon n'affirme rien de faux, il se tait.
- **Validation à blanc** (« pas de déclaration sans validation », section 12) : le format des scénarios n'a pas d'action de transition à blanc (`validate` ne vaut que pour un écran `wizard`). Le cas reste couvert par `tests/execution-appels.test.js` (« validation à blanc, transition refusée, transition système demandée par un utilisateur : aucun appel ») ; les scénarios couvrent les refus (`called: []`).
- **File d'erreurs** : un appel `failed` n'est observable par un scénario que par sa dernière tentative dans `/api/essai/appels` (`outcome: failed`) ; aucun journal d'essai ne liste la file elle-même (section 10 n'en prévoit pas).
- **Nom** : dossier et application `epreuve-primitives`, comme le nom du projet de test `tests/projets/primitives`, sans conséquence (le projet de test n'est ni fabriqué ni livré à une cible).
- **Assistant** : `reference_lire` (`src/assistant/outils.js`:291) ne montre que `gestion-salles` et `suivi-achats` ; y ajouter l'application d'épreuve, pour que l'IA imite minuteurs et services, revient à l'étape 8.

**Étape 5 — Contrôles dérivés et bon.** `src/fabrication/controles.js`, `chaine.js` (« Hors du champ », réserves, capacités au rang 2, refus de démarrer avec une adresse), `cibles.js` (`capacites`, voies de configuration) ; `docs/fabrication.md`. Sortie : contrôles vérifiés par mutation (minuteur exécuté deux fois, appel mis en file avant la validation, clé qui change, délai faux).

*Réalisée le 8 décembre 2026.* Familles `minuteurs` et `appels` et comparaison des tentatives avec l'oracle dans `src/fabrication/controles-primitives.js` (depuis le découpage par famille du rang 4 de l'ordre validé : `src/fabrication/controles/minuteurs.js`, `appels.js` et `reference.js`), appelées par `jouerControles` (`controles.js`, dont la réinitialisation accepte des simulations ; depuis le découpage, la réinitialisation est dans `src/fabrication/controles/contexte.js`, `reinitialiser({ services })`) ; capacités et refus de démarrer au rang 2 dans `chaine.js` ; section « Services et traitements planifiés », réserves et lignes « Hors du champ » des primitives dans `src/fabrication/bon-primitives.js`, rendues par `bon.js` ; contrat des cibles (`capacites`, `voiesDeConfiguration`, option `configuration` de `demarrer`) dans `cibles.js`, la cible `reference` déclarant `services/1`, `systemTransitions/1`, `timers/1` et la voie `environnement` ; refus du moteur de référence dans `src/execution/demarrage.js` ; `docs/fabrication.md`, `docs/execution.md` (« Simulateur ») ; `tests/fabrication-primitives.test.js` (17 tests). Bon de l'application d'épreuve sur `reference` : rangs 0 à 5 réussis, 140 contrôles dérivés (dont `minuteurs` 16 et `appels` 17), « conforme avec réserves », six réserves. Sur `spring-react`, qui ne déclare encore aucune capacité, l'application d'épreuve est refusée au rang 2 (« non conforme »), avant tout assemblage. **Écarts de réalisation** :

- **Module à part.** Les familles nouvelles vivent dans `controles-primitives.js` plutôt que dans `controles.js` (681 lignes), en avance sur le découpage par famille prévu au programme (`CLAUDE.md`, point 4). *Ce découpage fait, elles sont dans `src/fabrication/controles/minuteurs.js` et `appels.js`, la comparaison des tentatives dans `reference.js` ; `controles-primitives.js` n'existe plus.*
- **Contrôles plus serrés que la section 13**, tous déduits du modèle : à l'initialisation, `last` est la dernière échéance passée et **aucun** événement du minuteur n'est émis (à cet instant, rien d'autre ne peut l'émettre) ; la clé vaut exactement `<identifiant de l'événement>:<identifiant de l'abonnement>` (l'identifiant est celui que rend `POST /api/essai/evenement`) ; la requête a la méthode de l'opération ; après le succès, plus aucune tentative et `onSuccess` émis une seule fois ; un second jeu, `503` répété, parcourt **toute la table** des délais (chaque reprise ni une seconde trop tôt ni plus tard que son délai, compté depuis la tentative précédente), finit `failed` à la tentative `retries + 1`, puis plus rien, et `onFailure` émis une seule fois. Sans ce second jeu, un délai faux après la troisième tentative passait (mutation dédiée).
- **Charge utile tirée du jeu d'essai** : l'enregistrement est le premier que liste un persona, de préférence sans champ obligatoire vide ; ses valeurs sont lues par `POST /api/essai/observer` sur les chemins `from` (un enregistrement lié donne sa clé métier, à défaut son identifiant, comme la charge d'un événement). Un événement sans entité est provoqué sans enregistrement, champs à `null`. Sans enregistrement de l'entité dans le jeu d'essai, le contrôle échoue en le disant plutôt que de se taire.
- **Droit sur une transition** recalculé du modèle : jamais pour une transition système ; sinon un rôle de la transition, ou, sans rôles, le droit de modifier l'entité. La validation à blanc est demandée par chaque persona qui a le droit et voit un enregistrement dans l'état de départ ; elle doit répondre `200`. Seules les émissions `onComplete` des transitions sont suivies : une écriture refusée dont l'émission par cycle de vie (`lifecycle`) déclencherait un `callService` n'est pas contrôlée (les familles actuelles ne savent que des refus de transition, section 13).
- **Famille `reference` étendue** : chaque scénario est rejoué seul (`jouerScenarios`, option `scenarios`) sur l'application puis sur l'oracle ; le journal des appels, vidé par la réinitialisation du scénario, est comparé en multiensemble (service, opération, corps, issue). Elle ne se joue, comme toute la famille, que sur une vraie cible.
- **Refus de démarrer avec une adresse** (rang 2) : le refus doit **nommer la variable**, sinon il ne prouve rien (un port occupé ferait aussi échouer le démarrage). Une cible qui déclare des services sans voie de configuration fait échouer le rang. Le refus est mis dans le moteur de référence lui-même (`demarrer`, option `environnement`, `process.env` par défaut), pas seulement dans la cible : `npm run essayer` refuse aussi. Hors de l'essai, la référence ne refuse pas une adresse manquante : elle n'est pas une application de production et n'envoie jamais rien.
- **Capacités** : contrôlées avant `assembler` ; une cible sans `capacites` n'exécute que `/1`. Le bon porte `modele.capacites` (avec le nombre de minuteurs et de services) et `cible.capacites` **seulement pour un modèle `/2`**, pour que les bons des applications `/1` ne changent pas.
- **Phrase d'un minuteur** (section 9.4) : recomposition simple (périodicité, enregistrements retenus, événement, libellés des abonnements qui l'écoutent) ; la recomposition jusqu'aux réactions reste un livrable de l'étape 8.
- **Réserves** : « opération sans simulation » n'est pas dupliquée, l'avertissement `appel-non-simule` du validateur devenant déjà une réserve au rang 0. « Changement de périodicité » et « minuteur ou service renommé » sont des réserves générales dès qu'il y a un minuteur ou un service : la chaîne ne compare pas avec la version précédente du modèle (que seule la migration d'une cible connaît) ; les rendre précises relève du chantier des migrations (8). « Options d'événement sans effet » (section 16, point douteux 16 tranché par sa première voie) vaut pour **tout** modèle : c'est le seul changement des bons de `gestion-salles` et de `suivi-achats`, une réserve chacun (`ReservationValidee`, `DemandeApprouvee`), verdict inchangé ; celui de `conges` ne change pas.
- **« Hors du champ »** : les trois lignes des primitives ne figurent que sur le bon d'un modèle qui a des services ou des minuteurs (le service réel, s'il y a des services ; la ponctualité, s'il y a des minuteurs ; plusieurs instances, dans les deux cas).
- **Mutations** : elles altèrent le **moteur** qui joue l'application (écritures du magasin ou méthodes enveloppées, réappliquées à chaque réinitialisation), pas le modèle exécuté : aucun modèle altéré ne fait exécuter deux fois une échéance ni changer une clé. Mutations vérifiées : dernière échéance non avancée (exécution double), exécution à l'initialisation, appel mis en file avant que la transition soit jugée (refus et validation à blanc), clé qui change à chaque reprise, première reprise à 2 min, troisième reprise à 10 min (vue par la seule table complète), appel réussi repris (`onSuccess` émis deux fois), corps différent de l'oracle.

*Corrections après la relecture des étapes 4 et 5 (8 décembre 2026).* Chaque défaut a été reproduit, puis couvert par un test rouge avant la correction et vert après. Les mutations des scénarios altèrent le moteur de référence qui les joue (`tests/epreuve-primitives.test.js`, « ce que ses scénarios voient d'une cible fautive ») ; celles des contrôles et du rang 2 sont dans `tests/fabrication-primitives.test.js` :

- **Fusion des échéances manquées** (7.4, point 5) : une cible qui rattrapait une échéance par passage (`last` avancée d'une période au lieu d'être portée à l'échéance due) passait les scénarios et les contrôles. La famille `minuteurs` vérifie maintenant, après les trois échéances d'un coup, que `last` vaut l'échéance due, puis qu'un nouveau passage au même instant n'exécute rien (deux contrôles par minuteur). Dans les scénarios : `rappel-hebdomadaire` saute deux lundis (`P14D`, un seul rappel) puis attend `PT1M` (aucun) ; dans `primitives-limites`, après les nuits fusionnées, un brouillon déjà périmé est saisi et reste brouillon une minute plus tard. *Écart de réalisation* : l'étape `wait PT1M` → `emitted: []` proposée seule ne voit rien dans `primitives-limites`, car le second passage d'un minuteur `forEach` sans enregistrement restant n'émet rien ; d'où le brouillon saisi après coup. La mutation fait échouer `primitives-limites` et `rappel-hebdomadaire`.
- **Filtre évalué à l'instant du passage** (7.4, « Exécution », et section 12) : `primitives-limites` ne le montrait pas, ses passages tombant le même jour civil que l'échéance due. Le scénario est refait : jeudi 00:30, l'échéance de mercredi 02:00 a été manquée ; le brouillon dont la date de besoin est mercredi est classé (évalué à l'échéance due, mercredi, il ne l'aurait pas été). Les nuits fusionnées suivantes sont cinq (jeudi à lundi), toujours avant le rappel de 08:00. Une évaluation à l'échéance due fait échouer ce seul scénario.
- **Fuseau de l'application** (7.3) : l'application d'épreuve passe d'`Africa/Dakar` (UTC+0, sans heure d'été) à `Europe/Paris`, monnaie `EUR` par cohérence (aucun montant). Ses scénarios restent verts tels quels. Une cible qui compte les échéances en UTC fait maintenant échouer quatre scénarios (`classement-brouillons-perimes`, `commande-echec-definitif`, `primitives-limites`, `rappel-hebdomadaire`) et les contrôles `minuteurs`. Les trois applications de référence gardent leur fuseau (elles n'ont pas de minuteur et ne changent pas à cette étape).
- **Charge utile de `onFailure`** (8.5) : non constatée. *Écart de réalisation* : plutôt qu'une donnée de plus dans le modèle pour la ranger et la lire dans un scénario (le constat `notified` ne compare que `to` et `template`), la famille `appels` la vérifie pour toute application : après l'échec définitif, l'événement `onFailure` porte les valeurs de `with` de même nom, évaluées sur la charge provoquée par l'évaluateur de référence (contrôle omis, donc non déclaré, si elles ne s'évaluent pas hors de l'application). Une charge mise à `null` fait échouer ce seul contrôle.
- **Enregistrements supprimés** (7.4, « enregistrements vivants ») : `classement-brouillons-perimes` commence par la suppression, par Awa, d'un brouillon périmé ; la nuit suivante ne classe que le brouillon vivant. Un minuteur qui retiendrait les supprimés fait échouer ce scénario.
- **Refus de démarrer avec une adresse** (8.7, section 13) : le rang 2 acceptait tout refus qui nommait la variable de l'adresse, y compris celui d'une cible qui n'applique que le contrôle de complétude de la production (« `…__JETON` est obligatoire quand `…__URL` est donnée »), et qui démarrerait à l'essai avec une configuration complète. Chaque voie est maintenant jouée deux fois avec les secrets obligatoires factices (`variablesDuService`) : sans adresse, l'application doit démarrer ; avec, elle doit refuser en nommant l'adresse (`refusAvecAdresse`, `src/fabrication/chaine.js`). Une cible qui refuse toute configuration de service, même sans adresse, échoue aussi.
- **« Hors du champ »** : la ligne « plusieurs instances […] vérifié par les tests du socle » était fausse (aucun test de socle n'existe avant l'étape 6, et la référence n'a ni bail ni pool). Elle dit « non vérifié par cette chaîne, qui joue une seule application ; il relève des tests du socle de la cible ». Une ligne s'ajoute : la livraison bornée en production, non vérifiée puisque la chaîne ne joue que le mode essai. *Écart de réalisation* : elle figure sur le bon de tout modèle à minuteurs **ou** à services (la relecture proposait les seuls minuteurs `forEach`), car les résultats d'appels sont aussi émis hors d'une requête en production ; les bons des applications `/1` ne changent pas.

Bon de l'application d'épreuve sur `reference` après ces corrections : rangs 0 à 5 réussis, 11 scénarios sur 11 (rangs 1 et 3), 145 contrôles dérivés (dont `minuteurs` 20 et `appels` 18), « conforme avec réserves », six réserves.

**Étape 6 — `spring-react`.** Tables `defar_minuteur` et `defar_appel`, colonne `profondeur` de `defar_evenement`, migration de `defar_echec` (`abonnement`, `evenement`, `evenement_id` sans `NOT NULL`, colonne `minuteur` ; `Schema.java`:242-243) par une nouvelle version des tables du système, avec un test de mise à niveau d'une base existante ; minuteurs dans la reprise, expéditeur sur son pool, client HTTP et OAuth, configuration, simulateur et routes d'essai, chargeur « v2 », livraison bornée ; l'application d'épreuve entre dans le job `spring-react` ; `docs/cibles/spring-react.md`, `cibles/spring-react/AVANCEMENT.md`. Sortie : vecteurs ; tests de socle à deux moteurs sur une base (une exécution par échéance ; initialisation simultanée ; horloges décalées de 2 minutes ; bail expiré pendant la requête → une seule émission de `onSuccess` ; aucun secret journalisé ; minuteur `forEach` de 800 enregistrements puis écriture qui répond sans les livrer) ; familles nouvelles à 100 % ; bons refaits.

*Réalisée le 8 décembre 2026.* Socle : bibliothèque pure `defar.socle.primitives` (`Echeances`, `RequeteSortante`, `Reponses`, `SchemaJson`) rejouée par les vecteurs (`VecteursMinuteursTest`, `VecteursServicesTest`) ; `ChargeurModele` (`/1` et `/2`, capacités, rubriques, motifs) ; tables du système en version 4 (`Schema.java`, `Migration.java`, `VerificationDeLaBase.java`) avec le test de mise à niveau d'une base en version 3 (`MigrationTest`) ; `processus/` : `Minuteurs`, `Appels`, `Expediteur`, `ClientHttp`, `ConfigurationDesServices`, `InstallationDesMinuteurs`, `JeuEtSimulations`, `ErreursTransitoires`, `Evenements` (profondeur, `callService`, `transition`, livraison bornée), `MoteurDeWorkflow` (transitions système) ; `api/Routeur.java` (routes d'essai, OpenAPI) ; auto-configuration. Cible : capacités `services/1`, `systemTransitions/1`, `timers/1`, voie `environnement`, `demarrer` avec `configuration` ; gabarit (`DEFAR_APPELS_PARALLELES`, `DEFAR_APPELS_CONSERVATION`) ; l'application d'épreuve dans le job `spring-react` de `ci.yml` ; `docs/cibles/spring-react.md` (« Minuteurs et appels sortants ») et `cibles/spring-react/AVANCEMENT.md`. Tests de socle à deux moteurs sur une base : `PrimitivesEnProductionTest` (une exécution par échéance sur cinq tours, initialisation simultanée, horloges décalées de ±2 minutes, bail expiré pendant la requête → une seule émission de `onSuccess`, aucun secret journalisé, `forEach` de 800 enregistrements puis écriture qui répond sans les livrer), avec `ClientHttpTest`, `LivraisonTransitoireTest` et `PrimitivesALEssaiTest`. Application d'épreuve sur `spring-react` : rangs 0 à 5 réussis, 11 scénarios sur 11, 165 contrôles dérivés dont `minuteurs` 20/20, `appels` 18/18 et `reference` 20/20, « conforme avec réserves », cinq réserves (les six de `reference` moins celle propre à la cible de référence). Bons de `gestion-salles`, `suivi-achats` et `conges` refaits sur `spring-react` : familles et comptes identiques à ceux de `reference`, plus la famille `reference` ; leurs modèles `/1` sont identiques, octet pour octet, au `modele.json` livré. **Écarts de réalisation** :

- **Table `defar_tentative`** : l'étape nomme `defar_minuteur` et `defar_appel` ; le journal des tentatives (`GET /api/essai/appels`, une entrée par tentative) vit dans une troisième table, purgée avec les appels réussis.
- **Migration d'une colonne relâchée** : passer `abonnement`, `evenement`, `evenement_id` de `defar_echec` en facultatives demandait un changement que `Migration` rangeait « à décider ». Une colonne devenue facultative, au même défaut, est maintenant migrée d'office (`ALTER COLUMN … DROP NOT NULL`, sans perte possible) ; les colonnes des attributs étant toujours facultatives pour la base, cela ne touche en pratique que les tables du système. La vérification au démarrage signale, pour les tables du système seulement, une colonne restée `NOT NULL` dans la base alors que le modèle la veut facultative.
- **Point de jeton en `2xx` sans jeton lisible** (corps illisible ou sans `access_token`) : la section 8.5 ne le dit pas ; il est traité comme un point de jeton en `502`, donc transitoire.
- **Erreur transitoire pendant la livraison qui suit une action** : `docs/execution.md` demande de reprendre la livraison ; elle est reprise **une fois**, puis laissée à la reprise périodique, sans erreur pour l'action (`LivraisonTransitoireTest`).
- **Horloges décalées** : le socle compare les échéances et les baux à l'horloge de la base (`now()`), ce qui rend le décalage des machines sans effet ; le test l'éprouve en figeant l'horloge des deux moteurs à ±2 minutes et avec des échéances à 1 min 30 dans le passé et à moins d'une minute dans le futur selon la base (le modèle d'épreuve ne fixe que 02:00 et lundi 08:00 : le test retouche la périodicité des deux minuteurs).
- **Défaut trouvé en route** : un point de jeton injoignable faisait envoyer `Authorization: Bearer injoignable` (le jeton et l'erreur étaient deux textes) ; corrigé, et couvert par `ClientHttpTest`.
- **Test de transition dans `tests/fabrication-primitives.test.js`** : « spring-react ne déclare encore aucune capacité nouvelle » devient « spring-react déclare les capacités des primitives et la voie environnement » ; la fabrication complète de l'épreuve sur `spring-react` est jouée par l'intégration continue.

*Corrections après la relecture de l'étape 6 (8 décembre 2026).* Chaque défaut a été reproduit (bancs de la relecture, puis tests du socle), couvert par un test rouge avant la correction et vert après ; la spécification a été précisée d'abord quand elle se taisait :

- **À l'essai, deux requêtes simultanées faisaient la même tentative** (tentative en double, `onSuccess` émis deux fois : 159 tentatives et 159 `CommandeConfirmee` pour 80 appels). `Appels.tenterALEssai` relit l'appel `FOR UPDATE SKIP LOCKED`, dû, à l'état et à la tentative lus, et le laisse s'il ne lui est pas rendu ; la livraison d'essai s'arrête quand toutes les tentatives dues sont prises ailleurs. `docs/execution.md` (« Tentatives et issues ») le dit. Test : `AppelsALEssaiSimultanesTest` (deux écritures simultanées ; deux livraisons simultanées d'une tentative due), 60 tentatives au lieu de 120 et 90.
- **Un appel dont le service n'est plus dans le modèle bloquait la file**, la reprise des baux et la purge. Un appel dont le service, l'opération ou un événement de résultat n'existe plus passe `failed` (`{ status: null, code: "service-inconnu", message }`), sans tentative ni événement de résultat, et l'échec est consigné dans `defar_echec` (abonnement et événement d'origine) ; `prendre` passe à l'appel suivant dans la même transaction. La reprise des baux expirés traite chaque appel dans sa propre transaction (relu sous verrou) et attrape l'erreur appel par appel ; la purge a son propre essai dans `MoteurDeProcessus.echeances`. *Écart de réalisation* : la conception ne dit rien d'un appel resté d'une version précédente du modèle ; la voie retenue (échec consigné sans tentative, sans `onFailure` puisque l'abonnement qui l'attend peut avoir disparu) est écrite dans `docs/execution.md`. Test : `PrimitivesEnProductionTest.appelDUnServiceRetireDuModeleNeBloquePasLaFile`.
- **À l'arrêt de l'expéditeur, la tentative en cours était conclue comme une erreur de réseau** (`interrupted: false`, une reprise consommée). Une tentative dont le fil a été interrompu n'est plus conclue : l'appel reste `en_cours`, et la reprise des baux expirés le compte comme tentative interrompue (`interrupted: true`, statut `null`) ; `stop()` attend la fin de chaque fil, 2 s au plus. Test : `PrimitivesEnProductionTest.arretDeLExpediteurPendantUneRequeteLaTentativeEstAbandonnee`.
- **Le filtre `forEach` était évalué à l'horloge de la machine**, l'échéance à celle de la base. L'exécution d'un minuteur se fait à l'instant du passage lu sur la base (`Moteur.aLInstant`, instant fixé pour le fil) : règle `filter`, `from` et horodatage des événements émis. Test : `PrimitivesEnProductionTest.filtreForEachEvalueALInstantDuPassageSelonLaBase` (machine en retard d'un jour, 1 `DemandePerimee` au lieu de 0).
- **Le secret du client OAuth 2 partait en clair vers un point de jeton en `http`.** Le contrôle `https` / `…__HTTP_ADMIS=oui` s'applique au point de jeton (`…__JETON_URL` ou `tokenUrl`) avant toute demande : sans lui, rien n'est envoyé, la tentative est transitoire au motif « https exigé pour le point de jeton ». En production, le démarrage refuse aussi une adresse ou un point de jeton en `http` sans `…__HTTP_ADMIS=oui`, en nommant la variable. `docs/execution.md` (« Transport ») le dit. Tests : `ClientHttpTest.pointDeJetonEnHttpSansHttpAdmisAucuneRequete`, `ConfigurationDesServicesTest`.
- **Un secret mal formé (`\r` final d'un fichier `.env`) était journalisé en clair**, avec la pile, à chaque tentative (le JDK cite la valeur d'en-tête refusée). La requête est construite à l'abri : une valeur d'en-tête refusée, un jeton rendu mal formé, une adresse sans hôte donnent une erreur transitoire au motif fixe (« en-tête d'authentification (…__JETON) invalide : rien n'est envoyé »), sans la valeur. En production, le démarrage refuse une valeur à caractère de contrôle, en nommant la variable, jamais sa valeur. Tests : `ClientHttpTest.secretOuAdresseMalFormesSansExceptionNiSecretDansLeMessage`, `ClientHttpTest.jetonMalFormeRenduParLePointDeJetonSansException`, `PrimitivesEnProductionTest.aucunSecretJournaliseMemeTermineParUnRetourChariot`, `ConfigurationDesServicesTest`.
- **Commentaire de `ci.yml` devenu faux** (l'épreuve « sur la référence seulement ») : corrigé ; l'épreuve est aussi fabriquée par le job `spring-react`.

Contrôles après ces corrections : socle 1253 tests (12 de plus), 0 échec ; `npm test` 2477 tests, 0 échec ; les quatre applications fabriquées sur `spring-react`, rangs 0 à 5 réussis, l'épreuve à `minuteurs` 20/20 et `appels` 18/18 ; comparaison différentielle sans écart non expliqué ; modèles `/1` des trois applications de référence identiques, octet pour octet, au `modele.json` livré.

**Étape 7 — `conges`.** Ajouts de la section 9, scénarios de la section 12, `requirements.json`, `docs/pilote-conges.md`. `conges` sort du job `dotnet-react` (`ci.yml`:183), ce qui est écrit dans le « Reste à faire » de `cibles/dotnet-react/AVANCEMENT.md`. Sortie : scénarios verts sur la référence et sur `spring-react`, familles à 100 %, bon avec « Services et traitements planifiés ».

*Réalisée le 8 décembre 2026.* `examples/conges` : dépendances `planification` et `integrations` (`app.json`, `module.json`) ; `events.json` (nouveau : `DemandePerimee`, `DemandeValidee`, `AbsenceDeclaree`, `DeclarationAbsenceEchouee`) ; transition système `classer` et `{ "emit": "DemandeValidee" }` dans l'`onComplete` de `valider` (`workflow.json`) ; règle `brouillonsPerimes` ; traitement planifié `saisir-demandes/classement.json` et abonnement `classer-brouillon-perime` ; service `valider-demandes/sirh.json`, contrat réduit `contracts/sirh.openapi.json` (OAuth 2 `clientCredentials`, comme en 8.4), abonnements `declarer-absence-sirh`, `ranger-reference-sirh`, `prevenir-drh-declaration`, API `ranger-reference-sirh` (`feature.json`) ; attribut `referenceSirh` ; notification `declaration-sirh-echouee` ; simulation par défaut dans `trial.json`. Sept scénarios ajoutés (section 12), les 26 existants inchangés : `classement-brouillons-perimes` (saisir-demandes), `declaration-sirh`, `declaration-sirh-reprise`, `declaration-sirh-echec`, `declaration-sirh-refus`, `pas-de-declaration-sans-validation` (valider-demandes) et, tenu à l'écart, `primitives-limites`. `requirements.json` : exigences E16 à E18, hypothèses H20 à H22. `conges` est résolu en `defar-modele/2` (`services/1`, `systemTransitions/1`, `timers/1`) ; `modele.json` et `essai.json` livrés à `spring-react` (application d'essai et ressources de test du socle) régénérés par `cibles/spring-react/outils/modeles-de-test.sh`, et le test d'identité octet pour octet de `tests/primitives-resolution.test.js` vise maintenant ce modèle `/2` ; ceux de `gestion-salles` et `suivi-achats` restent `/1`, inchangés. `conges` sort du job `dotnet-react` de `ci.yml` (une ligne au « Reste à faire » de `cibles/dotnet-react/AVANCEMENT.md`) ; `docs/pilote-conges.md`, `docs/fabrication.md`, `cibles/spring-react/AVANCEMENT.md`. Aucune ligne des moteurs ni du socle n'a changé : les scénarios nouveaux ont passé du premier coup sur les deux cibles. Bons : sur `reference`, rangs 0 à 5 réussis, 33 scénarios sur 33, 894 contrôles dérivés (`minuteurs` 10, `appels` 22), « conforme avec réserves », 28 réserves ; sur `spring-react`, mêmes familles et comptes plus `reference` 106/106, 1000 contrôles, 27 réserves (la différence est la réserve propre à la cible `reference`), section « Services et traitements planifiés » dans les deux. Mutations sondées à la main : `<=` au lieu de `<` dans `brouillonsPerimes` n'est vu que par `primitives-limites` ; `retries: 2` fait échouer `declaration-sirh-echec`. **Écarts de réalisation** :

- **Droit sur une transition à circuit d'approbation** (famille `appels`, étape 5) : le contrôle « refus par un persona sans droit, validation à blanc par un persona qui a le droit » déduisait le droit des rôles de la transition, ou, sans rôles, du droit de modifier l'entité. `valider` n'a pas de rôles : il est ouvert aux **approbateurs attendus** de l'étape en cours ([`contrat-api.md`](contrat-api.md)), que le modèle seul ne calcule pas (règle d'approbateur `rh-socle:managerOf`). Moussa et Khady, qui peuvent modifier leurs propres demandes, faisaient la validation à blanc d'une demande qu'attend Ibrahima : `403`, deux contrôles en échec sur une cible conforme. Corrigé au plus simple (`src/fabrication/controles-primitives.js`, aujourd'hui `src/fabrication/controles/appels.js`) : pour une transition à circuit, le droit sur un enregistrement est d'être parmi ses approbateurs attendus, lus par `POST /api/essai/observer` (`awaiting`, ce que lit déjà le constat `awaiting` des scénarios) ; la règle d'avant reste pour les autres transitions (l'application d'épreuve ne change pas). Test rouge avant, vert après : `tests/fabrication-primitives.test.js` (« conges (étape 7) »), avec une mutation (validation à blanc qui met l'appel en file). `docs/fabrication.md` le dit.
- **Validation à blanc dans les scénarios** (`pas-de-declaration-sans-validation`, section 12) : comme à l'étape 4, le format des scénarios n'a pas de transition à blanc ; le scénario couvre le brouillon, l'agent, la DRH avant le chef, l'étape intermédiaire du circuit, le refus et l'annulation (`called: []`), et la validation à blanc est couverte par la famille `appels` (« ibrahima : la validation à blanc de « valider » … »).
- **Lecture de `primitives-limites`** (section 12) : « demande qui commence le jour même » est lue deux fois : un brouillon qui commence le jour d'un passage n'est pas classé (`<` strict ; c'est ce qui fait voir la mutation `<=`), et une demande validée le jour même de son début est déclarée normalement. « Filtre évalué à l'instant du passage » est montré comme dans l'application d'épreuve : l'échéance de mercredi 02:00, manquée, est traitée jeudi 00:30 et classe le brouillon de mercredi.
- **Charge de `DemandeValidee`** (9.2) : `agent` est `{ "type": "text", "from": "agent" }` (la relation y figure par sa clé métier, le matricule) ; `agent`, `type`, `dateDebut` et `dateFin` sont `required` dans l'événement, sans quoi le validateur avertit `parametre-peut-etre-vide` pour les paramètres obligatoires du contrat (le projet reste sans avertissement).
- **Besoin** (`requirements.json`) : le texte du besoin (`statement`) n'est pas modifié, ces ajouts ne venant pas du métier (comme E15, le calendrier) ; E16 à E18 portent une note qui le dit. Les éléments typés (traitement, service) et la transition système ne sont pas des références d'exigence admises par `schemas/requirements.schema.json` : les exigences citent la règle, les événements, les abonnements, l'API et l'attribut. Hypothèses d'origine « analyste » : H20 confirmée (section 18, point 11), H21 (02:00, heure de Dakar ; jour même non périmé) et H22 (environ cinq heures de reprises, la demande reste validée) à confirmer ; les tests qui posaient « toutes les hypothèses viennent de l'assistant » ne le posent plus que pour H1 à H19.
- **Comptes des tests** mis à jour, sans toucher aux scénarios : 33 scénarios dont 6 tenus à l'écart (`tests/execution-conges.test.js`), 27 joués par l'assistant (`tests/assistant.test.js`), 18 exigences et 22 hypothèses dont 21 à confirmer (bon, studio).

*Corrections après la relecture de l'étape 7 (8 décembre 2026).* Chaque défaut a été reproduit, puis couvert par un test (ou une reproduction chiffrée pour l'intégration continue) rouge avant la correction et vert après :

- **`referenceSirh` borné à 50 caractères** : la section 9.2 ne prévoit aucune borne, et le contrat réduit du SIRH ne borne pas `Accuse.reference`. Une référence de 60 caractères rendue par le SIRH faisait échouer la réaction `ranger-reference-sirh` (« « Référence SIRH » dépasse 50 caractères ») alors que l'appel était `succeeded` : ni `onFailure` ni la notification à la DRH, et la référence se perdait (contraire à E17). Corrigé en s'en tenant à la section 9.2 : `maxLength` retiré de `domain.json` ; `modele.json` de `conges` livrés à `spring-react` régénérés (deux lignes). Test : `tests/execution-conges.test.js` (« une référence longue rendue par le SIRH est rangée sur la demande », le scénario `declaration-sirh` rejoué avec une simulation propre). *Reste ouvert* (pour le chantier du validateur) : `reponse-inconnue` ne compare pas les longueurs ; une borne d'un attribut alimenté par la réponse d'un service, plus stricte que le contrat, peut casser la réaction qui le range sans que rien ne le signale avant l'exécution.
- **`docs/pilote-conges.md`, échec définitif** : la phrase citait H21 (classement nocturne, E16) au lieu de H22 seule, et disait « six tentatives sans réponse » alors que le scénario `declaration-sirh-echec` simule des `503`. Réécrite (« six tentatives en échec transitoire (SIRH indisponible ou délai dépassé) », hypothèse H22) ; H21 est citée sous le classement nocturne. Test : `tests/execution-conges.test.js` (une hypothèse citée sous une exigence de `pilote-conges.md` porte sur cette exigence dans `requirements.json`).
- **Job `dotnet-react` de l'intégration continue** : seule la fabrication de `conges` en avait été retirée ; l'étape « Socle » lance `cibles/dotnet-react/outils/tester.sh`, dont les tests (`Depot.cs`, `Exemples` comprend `conges`) résolvent `examples/conges`, en `defar-modele/2` depuis l'étape 7, que `ChargeurModele.cs` refuse (théories de `ModeleTests`, `SchemaTests`, `FiltresDuModeleTests` pour `conges`, `MoteurCongesTests`, `RegistreIlotsTests`). Aucun outil `dotnet` n'a été lancé (cible en pause) ; reproduction : la résolution que fait `Depot.cs` sans `DEFAR_MODELES` donne `defar-modele/2`. Corrigé sans rien changer sous `cibles/dotnet-react/` hors la ligne du « Reste à faire » : `scripts/modeles-dotnet-react.sh` prépare un dossier `DEFAR_MODELES` avec `gestion-salles` et `suivi-achats` résolus tels quels et `conges` résolu depuis le commit qui précède celui où `events.json` a été ajouté (historique complet : `fetch-depth: 0` dans ce job) ; le job l'exporte avant `tester.sh`. Après : les trois modèles sont en `/1`, `conges` est identique octet pour octet au modèle `/1` d'avant l'étape 7 (celui de `6bc6471`), `gestion-salles` et `suivi-achats` aux ressources de test de `spring-react`. **Écart de réalisation** : la relecture proposait de copier `cibles/dotnet-react/applications/conges/defar/`, mais ce dossier est ignoré par git et n'existe pas dans l'intégration continue ; l'autre voie (`--filter`) aurait aussi exclu `RegistreIlotsTests`, qui porte sur `gestion-salles`. La ligne de `cibles/dotnet-react/AVANCEMENT.md` disait à tort que l'intégration continue ne fait plus jouer `conges` au socle .NET ; elle dit maintenant ce qu'il en est.
- **Job `client-web` : joueur de scénarios à l'écran** (`clients/web/e2e/joueur.ts`), qui rejoue tous les scénarios de `conges` : il ne transmettait pas les simulations `services` du scénario à `POST /api/essai/reinitialiser`, ne contrôlait pas `called`, et découpait une attente `wait` en clics « + 1 jour » puis « + 1 heure », donc en plusieurs passages (contraire à [`execution.md`](execution.md), « Passage à l'essai »). Reproduction : 4 parcours en échec sur 7 nouveaux (`declaration-sirh-reprise`, `-echec`, `-refus`, `primitives-limites`). Corrigé : `services` transmis (type `Scenario`), `called` contrôlé par `GET /api/essai/appels` comme l'exécuteur de référence (ensemble exact ; sans `called`, une tentative `failed` fait échouer l'étape ; constat `api`), et, quand le modèle a des minuteurs ou des services, une attente en un seul `POST /api/essai/horloge { avancer }`. Après : 7 parcours sur 7 ; mutation (simulation par défaut `200` au lieu de `201`) vue par `called` sur `declaration-sirh`. Section 10 et [`client-web.md`](client-web.md) le disent ; aucun scénario n'a changé.

**Étape 8 — Assistant et studio.** Opérations apportées par un type (`src/assistant/outils.js`, `outils-mcp.js`, `src/edition.js`), `ajouterEvenement`, `ajouterAbonnement`, `importerContrat`, `migrerElements`, résumés en phrase (`src/comparaison.js`), vue d'un élément typé dans le studio ; `docs/assistant.md`, `docs/edition.md`, `docs/studio.md`. Sortie : l'assistant (moteur `simule`) cadre 9.1 et 9.2 sans opération générique `ajouter` ; une migration de démonstration appliquée et tracée.

*Réalisée le 8 décembre 2026.* **Opérations des types** : `src/operations-types.js` (nouveau) charge, pour **tous** les modules du dossier du catalogue, les `operations` et `migrations` de leurs types (code confiné comme validateurs et traducteurs, `confiner` exporté par `src/types.js`), rechargée quand le catalogue change (`chargerTableDesTypes`, puis `tableDesTypes` sans attente ; d'abord « une fois par processus », corrigé après la relecture) ; il applique une opération `<type>.<op>` (nom stable, résolu par la dépendance déclarée du module visé, `module:type.op` accepté pour lever une ambiguïté : voir les corrections après la relecture ; paramètres contrôlés, `appliquer` pure sur des copies gelées, résultat contrôlé par le schéma du type, fichiers annexes cités par l'élément seuls écrits), migre les éléments d'un type (`migrerElementsDuType`) et prête le contexte du résumé. `src/edition.js` y renvoie toute opération inconnue du noyau (`operation-inconnue` sinon) et garde le `code` dans l'`ErreurEdition`. Opérations des exemples : `examples/catalogue/planification/operations/job.js` (`job.planifier`, `job.modifierPlanification`, phrase de 9.4) et `examples/catalogue/integrations/operations/service.js` (`service.declarerService`, `service.importerContrat`, `service.choisirOperations`), avec `integrations/lib/import.js` (import d'un contrat publié : JSON ou YAML, 3.0 ou 3.1, `allOf` aplati, `nullable` converti, réduction aux opérations choisies, compte rendu, `x-defar-original`) ; `module.json` des deux modules (`operations`), sans changement des modèles résolus. **Noyau** : `ajouterEvenement`, `ajouterAbonnement` (réactions `callService` et `transition` comprises), `ajouterApi`, `definirSimulation`, `migrerElements`, chaque refus avec son code. **Assistant** (`src/assistant/outils.js`, `outils-mcp.js`, `bin/assistant-mcp.js`, moteurs `api`, `simule`, `en-processus.js`) : schéma de `proposer` = noyau + opérations des types disponibles, `verifierEntree` avec la table, `catalogue_resume` liste les opérations, `reference_lire` sert `examples/epreuve-primitives`. **Phrases** : `src/phrases-primitives.js` (nouveau : réactions recomposées depuis les libellés des abonnements, chaînes `callService`, durée avant l'échec définitif), `src/comparaison.js` (abonnement, élément typé, fichier annexe et compte rendu, simulation, événement sans entité, migration en un seul changement). **Studio** : vue « Automatismes » (`src/studio/vues.js`, `studio.js`, `interface.js`, `serveur.js`, `modele.js`, `studio.css`). `src/yaml.js` : lecteur YAML restreint. Docs : [`assistant.md`](assistant.md), [`edition.md`](edition.md), [`studio.md`](studio.md), [`types-elements.md`](types-elements.md) (« Opérations et migrations »). Tests : `tests/primitives-outillage.test.js` (89 tests, dont un parcours Playwright) et ses données `tests/primitives-outillage/` (propositions de cadrage, contrat du fournisseur en YAML 3.0, `conges` d'avant l'étape 7 tiré de `fa5c5ac^`, catalogue `catalogue-v2` de la migration, catalogue `catalogue-fautif` d'un type fautif). Sortie : le moteur `simule` joue deux scripts (9.1 puis 9.2, opérations typées seules, aucune `ajouter`, `remplacer` ni `supprimer`) sur `conges` d'avant l'étape 7 ; les propositions, enregistrées au registre et acceptées par une session à part, donnent les fichiers de `examples/conges` (comparaison canonique, hors descriptions du manifeste, du module et des fonctionnalités, scénarios, besoin et `x-defar-original`), un projet valide résolu avec le minuteur et les trois capacités. Migration de démonstration : type `job`, voir ci-dessous. **Capacités (chantier 15, décision 6)** : la table est celle des types **disponibles**, le schéma offert à l'assistant n'est pas filtré par le projet, et l'application d'une opération échoue sur un module non déclaré (`module-du-type-non-declare`, état cumulé de la proposition, message qui nomme `ajouterDependance`) ; déclaration et usage tiennent dans une même proposition ; le chantier des capacités ne changera que l'opération nommée (`activerCapacite`) *(fait par le chantier 15 : `activerCapacite` pour une capacité que le manifeste ne déclare pas, `ajouterDependance` pour un module déclaré absent des dépendances ou un module de contenu)*. **Écarts de réalisation** :

- **Lecteur YAML.** L'ajout d'une dépendance (`yaml`) a été refusé dans cet environnement ; `src/yaml.js` lit le sous-ensemble des contrats publiés (un seul document, mappings et séquences en bloc ou en ligne, scalaires simples, blocs `|` et `>`), sans ancres, étiquettes ni documents multiples (refusés avec un message). À remplacer par une bibliothèque si un contrat réel le dépasse.
- **`importerContrat` est une opération du type `service`**, pas du noyau : le contrat et son sous-ensemble relèvent de `integrations`. Trois opérations : `declarerService` (crée l'élément et importe), `importerContrat` (remplace le contrat d'un service existant), `choisirOperations` (réduit le contrat actuel). Le contrat réduit garde la trace de l'original dans `x-defar-original` (`empreinte`, `openapi`) et son `info.description` devient « Contrat réduit : … ».
- **Deux opérations du noyau de plus** : `ajouterApi` (l'API `update` qui range la référence du SIRH, 9.2) et `definirSimulation` (simulation par défaut du jeu d'essai) ; sans elles, 9.2 exigeait `ajouter`.
- **`resumer(element, ctx)`** au lieu d'un résumé avant/après : la comparaison dit déjà ajout ou modification, le type rend la phrase de l'état après ; `ctx.reactions(evenement)` fournit les réactions recomposées par le noyau (9.4), `ctx.dureeAvantEchec` la durée avant l'échec définitif.
- **Contrôle du résultat d'une opération de type** par le schéma du type seulement ; le validateur du type et le traducteur passent dans la validation de toute la proposition (anomalies introduites), qui voit aussi les références vers le reste du module.
- **Migration de démonstration hors du catalogue des exemples.** Faire passer `planification` à 2.0.0 dans `examples/catalogue` aurait rendu `conges` et `epreuve-primitives` périmés (`type-element-perime`) et changé leurs modèles résolus. Elle vit dans `tests/primitives-outillage/catalogue-v2/` : type `job` en version 2 (`daily: "02:00"` devient `daily: { at: "02:00" }`, migration `migrations/job-2.js`) ; une copie de `conges` passe sa dépendance à `^2.0` par `remplacer` (aucune opération typée ne change la version d'une dépendance), puis `migrerElements { module: "conges", type: "job" }`, par une proposition de l'assistant acceptée et consignée au registre ; un seul changement résumé (« Migration de 1 élément de type « Traitement planifié » … vers la version 2 du type (depuis la version 1). ») ; le projet migré est valide et ses minuteurs résolus ne diffèrent que par `origin.version` et l'empreinte. Codes testés sur un type fautif : `migration-manquante`, `migration-en-echec`, `aucun-element-a-migrer`, `type-inconnu`, `module-du-type-non-declare`.
- **Vue du studio nommée « Automatismes »**, entrée du groupe « Modèle » présente seulement s'il y a des éléments typés (hors `workflow`) ; `vuesMetier` n'ajoute sa clé que si une proposition en touche : les menus et vues des projets sans primitives ne changent pas. Les réactions aux événements émis par un traitement ou par un appel ne sont pas répétées dans la section des réactions.
- **Comparaison de 9.1 et 9.2** : hors descriptions du manifeste, du module et des fonctionnalités (aucune opération typée ne les écrit), scénarios et `requirements.json` (cadrés à part, avec `ajouterScenario`), et `x-defar-original` (absent du contrat de `examples/conges`, écrit à la main avant l'import).
- **Toujours sans renommage** : événements, services, éléments typés (14.2, point 4 de la section 21).
- **Bon de livraison** (relevé par la relecture) : la recomposition de 9.4 jusqu'aux réactions, renvoyée par l'étape 5 à celle-ci, n'avait été faite que pour le studio ; le bon gardait sa phrase simple. Fait après la relecture (voir ci-dessous).

**Ce qui reste après l'étape 8** : renommer un événement, un service, un élément typé ou son fichier (14.2 ; point 4 de la section 21) ; faire suivre au renommage d'un attribut le champ de charge utile homonyme qui l'alimente par une API `update` (aujourd'hui le validateur le refuse, `champ-hors-charge`, sans le corriger) ; déclarer dans `elementTypes` les champs d'un élément qui désignent ses fichiers annexes (aujourd'hui toute chaîne de l'élément égale au chemin compte comme citation) ; changer la version d'une dépendance par une opération typée (la migration de démonstration passe par `remplacer`) ; un lecteur YAML complet si un contrat réel dépasse le sous-ensemble ; l'opération `activerCapacite` (chantier 15) *(faite le 8 décembre 2026, avec `desactiverCapacite`)*.

*Corrections après la relecture de l'étape 8 (8 décembre 2026).* Chaque défaut a été reproduit (bancs de la relecture), puis couvert par un test rouge avant la correction et vert après (`tests/primitives-outillage.test.js`, « corrections après la relecture de l'étape 8 », « import d'un contrat : temps borné », « lecteur YAML : jamais une lecture approximative » ; `tests/fabrication-primitives.test.js` pour le bon). Aucun défaut n'a été écarté ; les deux relevés d'écrasement d'un fichier réservé sont un seul défaut.

- **Le bon recompose la chaîne de 9.4.** Il donnait « Chaque jour à 02:00 (heure de Africa/Dakar), pour chaque enregistrement … ; il déclenche : … » et un simple tableau pour un service, quand le studio disait « Chaque nuit à 02:00 (heure de Dakar) … » et suivait le `callService` jusqu'à `onSuccess` et `onFailure`. La chaîne de fabrication lit maintenant le projet source (`phrasesDuProjet`, `src/phrases-primitives.js`) et le bon prend les phrases du studio : le résumé du type pour chaque minuteur et chaque service, et, par service, la phrase de chaque abonnement qui l'appelle (« Quand « Demande validée » survient : déclarer l'absence au SIRH ; si l'appel réussit : ranger la référence du SIRH sur la demande ; si « SIRH de la direction » refuse ou reste indisponible environ cinq heures : prévenir la DRH d'une déclaration échouée. »), avant le tableau des opérations, gardé. *Écart de réalisation* : la section 13 tire le bon du modèle résolu ; les phrases viennent du modèle source, parce que les résumés des types et les libellés en ont besoin et que le studio les calcule ainsi ; la phrase recomposée du modèle résolu (`minuteurEnPhrase`) reste le repli d'un type sans résumé. Tests : bon de `conges` (minuteur, service, appel, Markdown) ; la phrase attendue du bon de l'épreuve devient celle du studio.
- **Écrasement d'un fichier réservé par une opération de type.** `job.planifier` avec `element: "rules"` (ou `feature`, `scenarios`, `subscriptions`) remplaçait ce fichier de la fonctionnalité par le job, scénarios tenus à l'écart compris, sans code de refus ; l'acceptation l'aurait écrit. Refusé avant tout appel (`nom-reserve`, aussi pour `workflow`) ; et une création est refusée (`element-existant`) dès que la fonctionnalité a un fichier de ce nom, quel que soit son contenu. *Écart de réalisation* : la relecture proposait `nom-invalide` ou `element-existant` ; un code à part dit mieux la cause. Tests : un cas par nom sur `conges`, quatre sur l'épreuve.
- **Noms des opérations stables.** La table qualifiait les noms (`planification:job.planifier`) dès que deux modules du dossier du catalogue fournissaient un type homonyme : ajouter au catalogue un module que le projet n'utilise pas rendait `job.modifierPlanification` inconnu pour `conges`. Une opération s'appelle toujours `type.operation` ; le nom court est résolu, à l'application, dans l'état cumulé de la proposition, par la dépendance déclarée du module visé (`operationDeType`) ; `module:type.op` est accepté en plus. Refus : `operation-ambigue` seulement si le module visé déclare lui-même deux fournisseurs ; `module-du-type-non-declare` s'il n'en déclare aucun. Le schéma de `proposer` offre le nom court (pour un nom partagé, l'un des schémas des fournisseurs) et, pour un nom partagé seulement, les noms qualifiés. **Capacités (décision 6)** : la table reste celle des types disponibles ; comme la résolution se fait par la dépendance déclarée au moment de l'application, étendre la table à toute capacité présente dans le catalogue ne renomme rien et ne crée d'ambiguïté que pour un projet qui déclare deux fournisseurs ; `activerCapacite` déclarera le module dans la même proposition, avant la ligne qui utilise l'opération, exactement comme `ajouterDependance` aujourd'hui. `docs/types-elements.md` et `docs/assistant.md` le disent. Tests : catalogue augmenté d'un module `ordonnanceur` (copie de `planification`) : nom court et qualifié appliqués sur `conges`, nom qualifié d'un module non déclaré refusé, schéma sans doublon, `operation-ambigue` quand `conges` déclare les deux.
- **Attribut renommé, déclaration au SIRH cassée en silence.** Renommer `referenceSirh` laissait le champ de charge utile homonyme de `AbsenceDeclaree` ; l'API `update` ne l'écrivait plus, projet valide et trois scénarios en échec. Le validateur signale maintenant toute API `create` ou `update` appelée en réaction (`callApi`) dont un membre de `fields` n'est pas un champ de la charge utile de l'événement écouté (`champ-hors-charge`, erreur ; pas pour une API `update` sur un événement sans entité, déjà `reaction-sans-enregistrement`). *Écart de réalisation* : la voie prise est le contrôle, pas le suivi du renommage (qui deviendrait une sorte de référence par homonymie) ; le renommage du champ de charge reste à faire (« Ce qui reste »). Les quatre applications restent valides. Test : la proposition de renommage est invalide, avec cette anomalie introduite.
- **Phrases d'une ligne calculées sur l'état intermédiaire.** La ligne `ajouterAbonnement declarer-absence-sirh` de 9.2 disait « « Déclaration au SIRH échouée » est émis, sans abonné », sans la branche de succès, alors que les lignes suivantes de la même proposition ajoutent les deux abonnés. Les résumés d'une ligne restent un avant/après de cette ligne, mais les phrases des abonnements et des éléments typés sont dites sur l'état final de la proposition (option `phrasesSur` de `comparer`). Test : la ligne de 9.2, rejouée par le moteur `simule`, porte la phrase de 9.4.
- **Refus sans code.** Une `position` hors de la liste (`ajouterAbonnement`, `ajouterApi`, et toute opération qui insère) et une API qui n'est pas un objet échouaient sans code : `position-invalide`, `api-invalide`. Tests : un cas par code.
- **Import d'un contrat en temps exponentiel.** `formesMultiples` et `aplatir` suivaient les références sans mémoire, avant la borne d'`analyserContrat` : 2,6 s pour un contrat de 2,8 Ko à 21 niveaux, 6,2 s pour un composant inutilisé de 3,2 Ko, le double à chaque niveau. Chaque référence n'est plus suivie qu'une fois (mémoire par référence ; ensemble des schémas déjà mis à plat), une borne de travail globale refuse au-delà de 100 000 schémas visités (`contrat-hors-sous-ensemble`) et un texte de plus de 2 000 000 de caractères n'est pas lu (`contrat-illisible`). Après : 59 ms et 30 ms à 21 niveaux, 52 ms et 22 ms à 30, 29 ms et 26 ms à 40. Tests : graphes de 30 niveaux (corps et composant inutilisé) en moins d'une seconde ; texte trop long.
- **Paramètres mal formés d'un module du catalogue.** Une opération dont les `parametres` ne sont pas du JSON Schema entrait dans la table et rendait le schéma de `proposer` incompilable pour toute session (API, serveur MCP). Au chargement, le schéma de ses paramètres est compilé ; en cas d'échec, ou si elle redéfinit `op`, `module`, `element`, `fonctionnalite`, `pourquoi` ou `hypothese`, elle est écartée avec une anomalie de la table. Test : catalogue fautif (`essai.schemaFaux`, `essai.redefinir`), schéma de `proposer` compilé par Ajv.
- **Contenu accepté différent du contenu relu.** Une opération non pure (compteur caché) était rejouée à l'acceptation sans contrôle : relu « appel 1 », écrit « appel 3 ». Deux contrôles (`operation-non-deterministe`) : à la proposition, l'application ligne à ligne et l'application d'un coup doivent donner le même état ; son empreinte est enregistrée (`empreinteApres`, non rendue par `proposition()`) et, à l'acceptation, l'état réappliqué doit lui être identique ; pour une partie des lignes, ou une proposition enregistrée avant ce contrôle, identique à deux applications. Rien n'est écrit sinon. *Écart de réalisation* : pour une acceptation partielle, la relecture proposait de recalculer l'empreinte ou de refuser ; la double application suffit à voir un état caché sans refuser les acceptations partielles. Tests : proposition refusée ; proposition enregistrée puis altérée, refusée à l'acceptation, rien d'écrit.
- **Table figée pour le processus.** Après une mise à jour du catalogue, le validateur disait « migrez » et `migrerElements` répondait qu'il n'y avait rien à migrer, jusqu'au redémarrage du studio ou du serveur MCP. La table porte une signature (chaque `module.json`, taille et date des fichiers de schéma, d'opérations et de migrations qu'ils désignent), relue à chaque `chargerTableDesTypes`, que les sessions attendent avant de proposer, d'accepter et de jouer des scénarios ; si elle a changé, la table est reconstruite, le code réimporté (adresse d'import marquée de la taille et de la date du fichier) et un schéma de type changé remplacé dans l'instance Ajv. Test : catalogue changé pendant une session ouverte, migration proposée, acceptée et écrite sans redémarrer.
- **Fichier annexe d'un autre élément.** `cite()` acceptait toute chaîne de l'élément (label, description) et ne regardait pas les autres éléments : `service.declarerService` pouvait remplacer le contrat d'un autre service, une opération hostile aussi. Refusé (`fichier-d-un-autre-element`) : un fichier cité par un autre fichier des fonctionnalités du module, ou déjà présent sans être cité par la version précédente de l'élément traité (toujours, à la création). *Écart de réalisation* : la liste des champs annexes déclarée par le type, suggérée par la relecture, n'est pas faite (« Ce qui reste ») ; la règle ci-dessus ferme les deux cas sans changer le contrat des types. Tests : contrat d'un service cité dans un label, annexe d'un autre élément du même type, fichier orphelin existant, `declarerService` sur le contrat d'un autre service ; l'élément qui cite déjà son annexe peut la réécrire.
- **Lecteur YAML approximatif.** `a: b: c` rendait `{ "a": "b: c" }` ; une clé `__proto__` disparaissait et devenait le prototype (un contrat aurait été pris pour du Swagger 2.0) ; `0x1F`, `0o17`, `.inf` restaient des textes. Un « : » suivi d'un blanc dans une valeur simple est refusé ; les clés sont posées comme propriétés propres (`__proto__` est une clé comme une autre, dans les correspondances en bloc et en ligne, et dans `nettoyer` et la mise à plat de l'import pour un contrat JSON) ; une clé en double dans une correspondance en ligne est refusée comme en bloc ; `0x…` et `0o…` sont des entiers (schéma core), `.inf` et `.nan` sont refusés (pas d'équivalent JSON). Tests : quatre cas YAML, une propriété `__proto__` gardée par l'import.
- **`definirSimulation` avec `operation: "__proto__"`** : proposition « valide » sans changement et prototype modifié en mémoire. `__proto__`, `constructor` et `prototype` sont refusés (`simulation-invalide`) et la simulation est posée comme propriété propre. Tests : deux cas.

Contrôles après ces corrections : `npm test` 2610 tests, 2608 réussis, 0 échec, 2 sautés (34 de plus qu'avant la relecture, alors 2576 dont 2 sautés) ; scénarios sur la référence : `gestion-salles` 22/22, `suivi-achats` 45/45, `conges` 33/33, `epreuve-primitives` 11/11 ; les quatre projets valides sans avertissement ; modèles résolus de `gestion-salles`, `suivi-achats` et `conges` identiques, octet pour octet, au `modele.json` livré à `spring-react`.

**À la reprise de `dotnet-react`** (`cibles/dotnet-react/reprise/`) : mêmes contrôles qu'à l'étape 6, passage spontané coupé à l'essai, SQLSTATE transitoires alignés, retour de `conges` dans son job ; `cibles/dotnet-react/AVANCEMENT.md` et `docs/cibles/dotnet-react.md`.

## 20. Tests à écrire

- **Schémas** : cas valides (périodicités, avec et sans `forEach`, événement sans entité, service avec et sans `auth`, simulations, `called`, `system`) et invalides (`every: "P1D"`, `day: 31`, `every: "PT7M"`, `retries: 21`, `timeout: "PT2M"`, réaction à deux clés).
- **Validateur par mutations** de l'application d'épreuve puis de `conges` : un cas par code de 7.1, 8.3 et 14.1.
- **Traducteurs** : déterminisme, élément gelé, sortie hors schéma, identifiant en double, traducteur absent ; module local qui déclare un traducteur ; chemin qui sort du module.
- **Résolution** : format minimal, `capabilities` triées, trois applications inchangées, nom des variables avec les deux cas de collision de 8.4.
- **Vecteurs `minuteurs.json`** : prochaine échéance par périodicité, fuseau et instant (Africa/Dakar, Europe/Paris autour des deux changements d'heure, Pacific/Auckland, Asia/Kolkata pour `interval`) ; `monthly` le 28 et le dernier jour de février bissextile ; fusion ; initialisation sans exécution ; empreinte changée ; horloge antérieure à `derniere`.
- **Vecteurs `services.json`** : sous-ensemble de JSON Schema (dont `pattern` hors sous-ensemble, points de code, `1.0`, `$ref` cyclique) ; classement des issues, `401` compris ; table des délais ; construction de la requête (encodage, `..`, `null` omis, jonction, formats) ; conversion de la réponse ; authentification tirée de `securitySchemes`.
- **Exécution** (`tests/execution-minuteurs.test.js`, `tests/execution-appels.test.js`) : chaque règle de 7.4, 7.5 et 8.5 ; minuteur en échec qui n'empêche pas les autres ; 800 événements `forEach` ; profondeur dépassée ; réaction annulée ou validation à blanc → aucun appel ; 501e tentative → `500` ; refus d'une capacité inconnue.
- **Socles** : section 19, étape 6 ; démarrage refusé en production sans `__URL`, et à l'essai avec une adresse par chaque voie de configuration.

## 21. Points douteux et questions ouvertes

1. **Contrat réel et sous-ensemble.** L'import réduit la peine, mais un contrat fait de `oneOf` profonds ne passera pas. L'autre voie (bibliothèques complètes de JSON Schema en Java et en C#) rend les cibles moins sûrement d'accord. À revoir au premier contrat réel.
2. **Plusieurs instances hors de la chaîne** : la propriété « une exécution par échéance » repose sur des tests de socle. Un rang « deux instances » (`demarrer({ instances: 2 })`) est faisable, pas proposé tant qu'aucune application n'est déployée en grappe.
3. **Verrou de reprise de `spring-react`** : clé tirée du nom de l'application (`ReprisePeriodique.java`:50-55), alors que celle du verrou de livraison vient du schéma (`Evenements.java`:202). Deux déploiements dans deux schémas d'une même base se partagent le verrou de reprise. Sans effet sur les minuteurs (ligne par minuteur), à corriger.
4. **Identité tirée du nom de fichier.** Renommer un job fait perdre son état (il repart sans exécution et peut manquer une échéance) ; renommer un service change les variables à fournir. Le bon le dit ; le renommage d'un élément, opération tracée qui n'existe pas encore, devra le signaler et passer à la migration de la base (comme la trace des renommages, [`modele-resolu.md`](modele-resolu.md):25). Autre voie : un champ `name` stable distinct du fichier, comme dans la note.
5. **Éléments typés à la racine du module** : un service est rangé dans une fonctionnalité faute de mieux (section 8.1).
6. **Événement sans entité dans les socles actuels** : [`modele-resolu.md`](modele-resolu.md):373 admet `entity: null`, mais aucun exemple ne l'a jamais exercé ; un test de socle le vérifiera à l'étape 6.
7. **Livraison bornée en production** : elle touche un mécanisme commun à toutes les applications (section 7.5). Un livreur en arrière-plan de plus est une source de concurrence nouvelle à tester.
8. **Changement de périodicité** : la réinitialisation sur empreinte peut sauter une échéance (passage de 02:00 à 00:30 déployé à 01:00) ; on préfère sauter que doubler, et le bon le dit.
9. **`at` d'un événement de minuteur** : l'instant du passage, cohérent avec les relances ; une réaction qui voudrait l'échéance traitée ne l'a pas.
10. **Réponses simulées statiques** : pas de gabarit (`"ABS-{{matricule}}"`) ; à rouvrir si un scénario a besoin de deux réponses distinctes à une même tentative.
11. **Jeton OAuth par instance** : un service qui limite le nombre de jetons actifs pourrait s'en plaindre.
12. **Contrôleur du sous-ensemble de JSON Schema** à écrire en Java (puis en C# à la reprise), figé par les vecteurs.
13. **Version des types et version du module** : la règle de publication n'est contrôlée par rien tant que le catalogue n'a pas de processus de publication.
14. **`format` dans un contrat réel** (étape 1) : les contrats de fournisseurs portent souvent `uuid`, `email`, `int64`… ; le sous-ensemble les refuse. Deux voies : `importerContrat` les retire avec un compte rendu, ou le sous-ensemble les admet comme simples annotations, non contrôlées. À trancher au premier contrat réel.
15. **Contrat lu deux fois** (étape 1) : le validateur et le traducteur d'un service analysent chacun le contrat (`lib/contrat.js`), et le noyau appelle le traducteur deux fois (6.4). Sans effet visible sur des contrats réduits ; à mesurer si un contrat devient gros.
16. **`option-sans-effet`** (étape 2) : non émis par le validateur (voir l'écart de l'étape 2). Deux voies : une réserve du bon calculée par la chaîne à l'étape 5 (« options d'événement sans effet », déjà prévue en section 13), sans avertissement du validateur ; ou l'avertissement, avec les tests qui posent « aucune anomalie » sur `gestion-salles` et `suivi-achats` revus pour l'admettre. La première est la plus simple ; à trancher. *Étape 5* : première voie prise, la réserve du bon (`src/fabrication/bon-primitives.js`) ; l'avertissement du validateur reste à décider. Confirmé par Ismaël le 8 décembre 2026 : la réserve est gardée sur tous les bons concernés. *Tranché par le chantier 15* : pas d'avertissement ; la réserve devient une par lieu, tirée du relevé du différé ([`conception-capacites.md`](conception-capacites.md), décision 4).
17. **Motifs admis** (relecture des étapes 1-2, section 8.2) : la règle « un quantificateur variable par alternative, ancrée en tête » est sûre mais stricte. Elle refuse `^[a-z]+-[a-z]+$`, `^[A-Z]{2}-?[0-9]+$` et tout motif non ancré à quantificateur (`\d+`), alors que des atomes séparés par des classes disjointes seraient sans danger. Deux assouplissements possibles, à décider au premier contrat réel : admettre plusieurs atomes variables séparés par un atome obligatoire de classe disjointe des deux (il faut alors calculer l'intersection des classes, `\p{…}` compris) ; ou faire retirer ces motifs par `importerContrat`, avec un compte rendu, en les remplaçant par une borne de longueur. Les cibles gardent par ailleurs une borne de longueur des valeurs (corps de 1 Mo au plus, section 8.5).
18. **Motif d'un service produit par un autre type** (relecture des étapes 1-2) : seul `integrations` (`lib/contrat.js`) contrôle `motifAdmis`. Un type tiers dont le traducteur produirait un service avec un motif quelconque passerait `schemas/primitives.schema.json`, qui ne peut pas exprimer ce sous-ensemble. À l'étape 3, le moteur (ou la vérification de la sortie d'un traducteur) devra contrôler `motifAdmis` sur toute forme normalisée, ce qui suppose de déplacer le contrôleur des motifs dans le noyau. *Résolu à l'étape 3* : `src/primitives.js` porte une copie de `motifAdmis` (le module `integrations` ne peut dépendre que de lui-même, et le noyau ne peut importer le code d'un module du catalogue hors du chargement des types) ; la vérification de la sortie d'un traducteur refuse un service produit avec un motif hors du sous-ensemble (`traduction-invalide`), et le moteur refuse de démarrer sur un modèle résolu qui en contient un (`controlerModele`, `motifsRefuses`). Les deux mises en œuvre rejouent les mêmes vecteurs (`tests/vecteurs/services.json`, « motifs »).

## 22. Hors champ

- **Lecture synchrone d'un service dans une règle** (section 18, point 6) et **synchronisation planifiée vers une table locale** (section 4.2).
- **Rapports mis en page, paramètres applicatifs, cloisonnement par structure** : restent différés ([`orientation.md`](orientation.md):121). *Mise à jour du 8 décembre 2026 : les paramètres applicatifs ne le sont plus, réalisés par le chantier 5 ([`conception-parametres.md`](conception-parametres.md), étapes 1 à 6 ; pas de `timers/2` : une périodicité, un `timeout` d'étape et le délai d'un minuteur restent littéraux, décision 5) ; rapports et cloisonnement restent différés. Mise à jour du 9 décembre 2026 : le cloisonnement par structure ne l'est plus, réalisé par le chantier 4 ([`conception-cloisonnement.md`](conception-cloisonnement.md), étapes 1 à 8 ; capacités d'exécution `organization/1` et `dataScope/1`) ; seuls les rapports mis en page restent différés. Mise à jour du 15 décembre 2026 : le document d'un enregistrement (PDF à champs, rendu à la demande ou figé par l'action `produce` de `business-lifecycle` 2.4.0, capacité d'exécution `documents/1`) est réalisé par le chantier des documents ([`conception-documents.md`](conception-documents.md), étapes 1 à 9) ; le rapport périodique n'en fait pas partie : un `job` n'émet qu'un événement et aucune réaction ne produit de document, il demandera une réaction « produire » ou une partie `toImplement`, à concevoir avec l'export Excel et les synthèses dans `conception-rapports.md`, après la reprise de données (chantier 3).*
- **Réécriture du workflow en primitives** (section 17).
- **Réception d'un appel d'un tiers** : couverte par les API déclarées `external`.
- **Transport des événements** (Kafka, webhooks du manifeste) : remplacé par des abonnements `callService` (section 16).
- **Envoi réel des courriels** : pourra reposer plus tard sur la file des appels (section 4.2).
- **API d'exploitation** (rejeu, purge manuelle, état des minuteurs en production).
- **Minuteur par enregistrement** et périodicités plus riches (cron, jours ouvrés, jours fériés).
- **Portage sur `dotnet-react`** pendant sa pause (section 18, point 1).
