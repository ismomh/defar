# Cible `spring-react`

La cible `spring-react` est un **socle** qui exécute le modèle résolu d'une application (format
« defar-modele/1 ») sur Spring Boot 4.2, Java 21 et PostgreSQL 16. Elle ne génère pas de code par
application : une application fabriquée est un petit projet Maven qui dépend du socle et lui apporte son
modèle, ses migrations de base, les implémentations de ses parties « à implémenter » et l'interface web
construite. Son comportement est celui du moteur de référence (`src/execution/`), dont le socle est un
portage ; l'API est celle de [`docs/contrat-api.md`](../contrat-api.md).

Ce document décrit ce qui est en place. L'état du chantier, étape par étape, est dans
[`cibles/spring-react/AVANCEMENT.md`](../../cibles/spring-react/AVANCEMENT.md).

## Organisation

| Emplacement | Contenu |
|---|---|
| `cibles/spring-react/pom.xml` | projet Maven parent (`defar:defar-spring-react`) |
| `cibles/spring-react/socle/` | le socle (`defar:defar-socle`), bibliothèque Spring Boot auto-configurée, paquetage `defar.socle` |
| `cibles/spring-react/applications/gestion-salles/`, `applications/suivi-achats/` | applications fabriquées d'essai : socle + modèle résolu de l'exemple + ses implémentations Java |
| `cibles/spring-react/cible.js`, `fabriquer.js` | contrat de cible (`assembler`, `construire`, `demarrer`) et commande de fabrication |
| `cibles/spring-react/gabarit/` | gabarit du projet Maven d'une application fabriquée (pom avec Jib pour l'image OCI, classe de lancement, configuration, `Dockerfile`, `compose.yaml`, `integration.env`, README) |
| `cibles/spring-react/outils/` | `postgres-local.sh` (grappe PostgreSQL des essais), `modeles-de-test.sh` (modèles résolus), `essai-gestion-salles.sh`, `essai-suivi-achats.sh` (applications d'essai), `comparer-avec-reference.sh [--projet …]` (comparaison différentielle), `arreter-port.sh`, `keycloak-local.sh`, `royaume-keycloak.mjs`, `parcours-keycloak.mjs` (production contre un vrai Keycloak), `inspecter-image.mjs` (contrôle d'une archive d'image OCI) |
| `<module>/implementations/spring-react/*.java` | implémentations Java des parties « à implémenter » d'un module, à côté de celles de référence (`implementations/reference/*.js`) |

Une application fabriquée range son modèle résolu dans `src/main/resources/defar/modele.json` (et
`essai.json` pour le mode essai) ; le socle le charge au démarrage.

## Ce que fait le socle aujourd'hui

| Paquetage | Rôle |
|---|---|
| `defar.socle.json` | valeurs JSON du socle : tout nombre est un décimal exact |
| `defar.socle.modele` | modèle résolu chargé en objets immuables (`ChargeurModele`, `Modele`) |
| `defar.socle.expressions` | évaluateur des expressions de [`docs/expressions.md`](../expressions.md) |
| `defar.socle.donnees` | schéma PostgreSQL déduit du modèle, traduction des filtres en SQL paramétré, magasin |
| `defar.socle.moteur` | sessions, droits (`403` ou `404`, visibilité traduite en SQL), écritures et validations (`422` groupées), lectures, listes, jeu d'essai, erreurs RFC 9457 |
| `defar.socle.api` | routes de [`docs/contrat-api.md`](../contrat-api.md) (`Routeur`), méta `defar-meta/1`, habillage HTTP (`ControleurApi`), sonde `/sante` |
| `defar.socle.processus` | workflow (transitions, circuits d'approbation, délais, relances, escalades, tâches), événements (journal transactionnel, livraison après la transaction, réactions), notifications, reprise périodique |
| `defar.socle.ilots` | interfaces des parties « à implémenter » et leur recensement |
| `defar.socle.securite` | serveur de ressources OIDC (jeton porteur), identité lue dans le jeton, réponses `401`, CORS, en-têtes de sécurité, garde du mode essai |
| `defar.socle.migrations` | migrations Flyway écrites depuis le modèle (`Migration`, `OutilMigrations`), vérification de la base au démarrage |
| `defar.socle.essai` | mode essai (profil Spring `essai`) : authentification Basic par persona, jeu d'essai chargé au démarrage |
| `defar.socle.configuration` | auto-configuration Spring Boot |

Le workflow, les approbations, les événements et les notifications passent par l'interface
`defar.socle.moteur.Processus`, mise en œuvre par `defar.socle.processus.MoteurDeProcessus`. La sécurité
OIDC, les migrations et l'exploitation sont décrites plus bas (« Sécurité », « Migrations », « Exploitation »).

## Processus

Portage de `src/execution/workflow.js`, `evenements.js` et des routes de processus de `api.js`.

- **Transitions** : mêmes contrôles que la référence, dans le même ordre, donc mêmes refus. L'enregistrement
  est verrouillé (`SELECT … FOR UPDATE`) pendant la transition.
- **Circuits d'approbation** (`defar_approbation`, étapes en `jsonb`) : ouverture à l'entrée dans l'état,
  approbateurs par rôle, utilisateur ou règle (`roleMembers`, îlot `IlotApprobateur`), séquentiel ou
  parallèle avec quorum, étapes conditionnelles, `onNoApprover`, enchaînement, `onReject`, fermeture,
  délais, relances et escalades (`POST /api/essai/horloge` à l'essai, `ReprisePeriodique` en production,
  propriété `defar.processus.reprise`, une minute par défaut). Tâches : `/api/tasks` et `/api/tasks/count`.
- **Événements** (`defar_evenement`) : écrits dans la transaction de l'action qui les émet (`emit`,
  `lifecycle`, `onComplete`), livrés **après** elle, un événement par transaction, jusqu'au repos (500 au
  plus par livraison). Chaque réaction (`notify`, `create`, `callApi`, îlot `IlotReaction`) s'exécute
  derrière un point de reprise : son échec annule ses seules écritures et est consigné (`defar_echec`),
  l'événement est tout de même tenu pour livré. Un seul livreur à la fois, toutes instances confondues
  (verrou consultatif de transaction `pg_advisory_xact_lock`, même clé que `dotnet-react`) : celui qui attend
  reprend au premier événement non livré, l'ordre d'émission est gardé (défaut D20 de `dotnet-react`, sondé
  et corrigé ici, `LivraisonConcurrenteTest`). Les échéances prennent les circuits ouverts par
  `FOR UPDATE SKIP LOCKED` : elles n'attendent jamais un circuit tenu ailleurs, le laissent au passage
  suivant et ne peuvent donc pas s'interbloquer avec une décision ou une réaction (`EcheancesConcurrentesTest`) ;
  tous les circuits d'un passage sont traités dans une seule transaction, qu'un échec annule entièrement.
- **Notifications** (`defar_notification`) : rendu des gabarits avec les formats français de la référence,
  `/api/notifications`, `/count`, `/{id}/read`.
- **API déclarées** : `/api/services/…` (opérations du modèle, et `custom` par un îlot `IlotApi`, dans une
  transaction suivie de la livraison des événements) et `/api/external/…`.

## Expressions

L'évaluateur Java (`Evaluateur`) est le portage de `src/evaluation.js` : mêmes opérateurs, mêmes erreurs
(codes et messages), même contrôle d'ensemble avant évaluation. Il passe tous les vecteurs de
`tests/vecteurs/`. Deux différences tiennent à Java :

- les nombres sont des `BigDecimal` de bout en bout : aucun résultat ne dépend de l'arrondi binaire, et il
  n'y a pas de dépassement ; un quotient qui ne tombe pas juste est arrondi à 34 chiffres significatifs ;
- le contexte d'évaluation est typé (`Contexte` : données, paramètres, horloge, fuseau, utilisateur,
  registre des règles) ; un fuseau inconnu est refusé à sa lecture.

## Base de données

Le schéma se déduit du modèle (`SchemaSql`) : une table par entité, des colonnes typées, des clés
étrangères, des index d'unicité (partiels quand l'entité a la suppression logique), une table de liaison
par relation à plusieurs-plusieurs, et les tables du système (`defar_evenement`, `defar_approbation`,
`defar_notification`, `defar_echec`, `defar_fichier`, `defar_utilisateur`).

| Type du modèle | Colonne |
|---|---|
| `text`, `email`, `phone`, `url`, `enum` | `text` (les codes d'une énumération sont contrôlés par la base) |
| `integer` | `bigint` |
| `decimal`, `amount` | `numeric` |
| `boolean`, `date`, `time` | `boolean`, `date`, `time` |
| `datetime` | `timestamptz` |
| relation vers un enregistrement, `file`, `image` | `uuid`, colonne `<nom>_id` |
| attribut calculé | pas de colonne |

Les noms suivent une convention sans table de correspondance : `rh-socle:Agent` → table `rh_socle_agent`,
`nomComplet` → colonne `nom_complet`. Les contrôles d'une donnée valide (obligatoire, longueur, bornes,
règles) restent au moteur, qui rend toutes les erreurs ensemble avec les messages du modèle ; la base garde
l'intégrité (références, unicité, énumérations).

La base doit être créée en UTF-8, sur un PostgreSQL construit avec ICU (la collation de tri `defar_tri`
en dépend déjà). La recherche sans tenir compte de la casse (`q`, opérateur `in` sur des textes) ne dépend
pas de la locale de la base : elle passe par la collation ICU racine `pg_catalog."und-x-icu"`, que
PostgreSQL crée avec la grappe ; la vérification au démarrage refuse une base où elle manque.

## Filtres

Un filtre (filtre d'un rôle, règle d'usage `filter`, filtre d'un écran, paramètre `filter` de l'API)
s'exécute dans la base : `TraducteurFiltres` le traduit en condition SQL, pour une entité du modèle.

- Les valeurs sont toujours des paramètres liés, jamais écrites dans la requête.
- `today`, `now`, `currentUser`, `hasRole`, et plus largement tout ce qui ne lit pas l'enregistrement, sont
  évalués avant la requête.
- Un chemin à travers des relations (`salle.type.code`) devient des jointures externes : une relation vide
  donne une valeur vide, elle n'écarte pas l'enregistrement.
- La condition retient exactement ce que retient l'évaluateur en mémoire : une comparaison est fausse sur
  une valeur vide, une négation retient les valeurs vides, deux valeurs vides sont égales, une constante
  n'est jamais convertie vers le type de la colonne, les textes s'ordonnent par points de code.
- Une règle nommée appelée par le filtre est développée sur place ; une règle « à implémenter » d'usage
  `filter` fournit son expression avant la requête.
- Ce qui ne peut pas se traduire est refusé avec l'erreur `filtre-non-traduisible` : opérateur hors du
  sous-ensemble, attribut inconnu, relation vers plusieurs enregistrements, règle « à implémenter » qui n'est
  pas un filtre.
- Exception : un filtre ou un tri de liste qui lit un **attribut calculé** (qui n'a pas de colonne) est
  évalué en mémoire, comme dans la référence : la liste filtrée en SQL par le reste (droits compris) est
  chargée, le filtre et le tri sont appliqués par l'évaluateur, puis la page est découpée. Ce repli est borné
  à 10 000 enregistrements candidats ; au-delà, la liste est refusée (`400`) et invite à filtrer davantage.

### Recherche simple (`q`)

Mêmes chemins que la référence (`lister`) : ceux de `search` du tableau de l'écran (`screen`), sinon
l'attribut d'affichage (**enregistré ou calculé**) et les attributs `text` enregistrés ; un chemin ne compte
que sur les lignes où l'utilisateur lit son premier membre ; un chemin qui s'arrête sur un enregistrement ou
un fichier n'est jamais parcouru.

- **En SQL** (`donnees.TexteCalcule`) : le texte de chaque chemin, `String(valeur ?? '')` de la référence,
  est écrit par la base. Attribut enregistré de texte (texte, adresse, téléphone, lien, énumération), entier
  (`CAST(… AS text)`), booléen (`'true'`, `'false'`) ou date (`to_char(…, 'YYYY-MM-DD')`) ; attribut calculé
  fait de `cat` de textes, nombres et booléens écrits dans l'expression et de variables (`var` sans valeur
  par défaut) : attributs de l'enregistrement, chemins de relations vers un enregistrement (jointures
  externes, sans filtre de droits, comme une vue), autres attributs calculés traduisibles ; un décimal
  seulement dans un `cat` (`trim_scale`, l'écriture sans exposant de `ecrireNombre`). Exemple : l'intitulé
  d'une demande de congé, `cat(agent.nomComplet, " du ", dateDebut, " au ", dateFin)`.
- **En mémoire** dès qu'un chemin ne se traduit pas (tout autre opérateur, calcul à implémenter, décimal hors
  d'un `cat`, date-heure, heure) : toute la recherche se fait alors sur les vues des candidats, comme le
  repli des filtres (10 000 au plus, puis `400` « filtre, tri ou recherche sur un attribut calculé… » ; un
  filtre sur des attributs enregistrés ramène la liste sous la borne). Les nombres y sont écrits comme
  `String(n)` en JavaScript (`12.5`, `1e+21`).
- **Casse** : « contient » après passage en minuscules des deux côtés, exactement `toLowerCase` de
  JavaScript (règles complètes d'Unicode, sans locale) : en SQL
  `strpos(lower((texte) COLLATE pg_catalog."und-x-icu"), lower((q) COLLATE pg_catalog."und-x-icu")) > 0`,
  en mémoire `toLowerCase(Locale.ROOT)`. Ainsi « ΟΔΟΣ » donne « οδος » (sigma final) et « İ » donne « i̇ »,
  ce que `lower()` d'une base en `C.UTF-8` (« οδοσ », « i ») ou en `C` (rien) ne donne pas. **Aucune
  normalisation** : les accents comptent (« ete » ne trouve pas « été »), une forme décomposée (NFD) ne
  trouve pas la forme composée (NFC), comme dans la référence ; `%`, `_` et `\` sont des caractères
  ordinaires (pas de `LIKE`). L'opérateur `in` d'un filtre sur deux textes suit la même règle.

## Agrégats

`GET …/aggregate` ([contrat, « Agrégat »](../contrat-api.md#agrégat)) est servi par `moteur/Agregation`,
portage de `src/execution/agregats.js` : même analyse des colonnes, mêmes messages, même ordre des refus
(`403` sans rôle sur l'entité avant toute lecture des paramètres, puis `400`, « lisible partout » `403`,
filtre `400`). Les chemins au-delà du premier membre sont contrôlés entité par entité par
`Moteur.suiteIllisible` (portage de `suiteIllisible` du moteur de référence), pour les agrégats comme pour
les filtres, tris et `fields` des listes (contrat, « Chemins à travers les relations »). Deux chemins de
calcul, au même résultat :

- **En SQL** quand ni les colonnes, ni le filtre, ni le tri ne lisent d'attribut calculé : une requête
  `GROUP BY` paramétrée (`Magasin.grouper`), construite depuis le modèle sur la condition de visibilité et
  le filtre traduit d'une liste (`Lecture.candidats`). Regroupement **par position** (`GROUP BY 1, 2`) ; une
  relation se groupe par `CAST(id AS text)`, son lien `{ id, _display }` est relu ensuite (le texte
  d'affichage peut être calculé) ; une granularité d'une date est `to_char(col, 'YYYY-MM')` (ou `'YYYY'`,
  `'YYYY-MM-DD'`), celle d'une date-heure `to_char(col AT TIME ZONE CAST(? AS text), …)` avec le fuseau de
  l'application en paramètre. Mesures : `COUNT(*)`, `COUNT(DISTINCT …)`, `COALESCE(SUM(…), 0)`,
  `ROUND(AVG(…), s + 2)`, `MIN`, `MAX`.
- **En mémoire** dès qu'un attribut calculé est cité (`sum:joursOuvres` de `conges`) : les vues des
  candidats retenus par la partie traduisible sont chargées (au plus 10 000, comme pour une liste, sinon
  `400`), puis regroupées et mesurées en `BigDecimal` (moyenne arrondie `HALF_UP`).

Dans les deux cas, le **tri et la limite** s'appliquent ensuite aux groupes, en Java, avec le comparateur
de la référence (collateur français au niveau primaire puis code, énumérations dans l'ordre de leur
déclaration, relations par `_display` puis identifiant, vides à la fin). C'est un écart assumé avec la
conception (`ORDER BY` et `LIMIT` en SQL) : les groupes sont peu nombreux, et le même comparateur garantit
le même ordre que la référence quelle que soit la collation de la base. `Meta` retire les composants
agrégés non calculables (`Agregation.calculable`), `OpenApi` décrit `…/aggregate` (`agreger.<n>`, schémas
`Agregat` et `ColonneDAgregat`). Tests : `VecteursAgregatsTest` rejoue `tests/vecteurs/agregats.json`
deux fois (SQL et mémoire forcée) sur PostgreSQL ; `AgregatsTest` couvre l'ordre des refus, « lisible
partout », la cohérence avec le total d'une liste, le repli en mémoire, le retrait de `/api/meta/app` et
OpenAPI.

## Clés métier

`moteur/Cles` porte `src/cles.js` : une clé est `text`, `integer` ou `date`, comparée sous sa forme
canonique (`5`, `5.0` et `"5"` pour un entier ; `AAAA-MM-JJ` d'une date du calendrier). Elle sert à
l'identifiant déterministe des lignes chargées (`Chargement`), à la recherche par clé du chargement, à
`POST /api/essai/resoudre` et aux relations des charges utiles d'événements (`Evenements`) : la même
écriture désigne la même ligne que dans la référence.

## Parties « à implémenter »

Une partie « à implémenter » est une classe Java de l'application, derrière une interface du socle propre
à son usage, repérée par une annotation qui porte la référence de l'élément
(`reservations:rules.pasDeChevauchement`) :

```java
package defar.ilots.reservations;

@Ilot("reservations:rules.pasDeChevauchement")
public class PasDeChevauchement implements IlotValidation { … }
```

Interfaces : `IlotValidation`, `IlotCondition`, `IlotCalcul`, `IlotFiltre`, `IlotApprobateur` (usage
`approver`), `IlotReaction` (réaction à un événement, `ContexteReaction`) et `IlotApi` (API d'opération
`custom`, `ContexteApi`). Le socle recense les classes annotées du paquetage `defar.ilots` ; l'îlot lit les
données par `donnees()` (comptage, recherche) sans filtre de droits. Réactions et API reçoivent un
`DonneesEnEcriture` : création, modification, suppression et transition au nom du système, validées comme
toute écriture et faites dans la transaction de la partie.

Sans implémentation, l'appel échoue (`500`, `not-implemented`). En mode essai seulement, il n'échoue pas :
l'absence est consignée (`GET /api/essai/non-implementes`) et le comportement par défaut de l'usage
s'applique, comme dans le moteur de référence :

| Usage | Comportement par défaut à l'essai |
|---|---|
| `validation`, `condition` | la règle est tenue pour respectée (vraie) |
| `filter` | le filtre ne montre rien |
| `computation` | la valeur est vide |
| `approver` | personne n'approuve |
| `reaction` | rien n'est fait |

## Fabriquer une application

```sh
node cibles/spring-react/fabriquer.js examples/gestion-salles -c examples/catalogue \
     [--sortie build/gestion-salles] [--essai] [--packaging jar|war] [--migrations <dossier>] \
     [--construire] [--image] [--image-base <image>] [--image-nom <nom:étiquette>] [--demarrer] [--port <n>]
```

`--image` construit aussi l'image OCI de l'application, en archive, sans démon Docker (voir « Déployer »).

`cible.js` exporte le contrat de cible de [`docs/fabrication.md`](../fabrication.md) : `nom`, `ilots`
(dossier `spring-react`, extension `java`), `contratIlot(usage)`, `assembler`, `construire` (`mvn package`)
et `demarrer` (rend `{ url, journal, arreter }`). L'assemblage :

1. valide et résout le projet, installe le socle dans le dépôt Maven local s'il a changé ;
2. réécrit le dossier de sortie (sauf `migrations/` et `target/`) depuis `gabarit/` : `pom.xml`, classe de
   lancement dans le paquetage `target.options.basePackage` (par défaut `defar.applications.<nom>`),
   `application.properties`, `application-essai.properties`, `Dockerfile`, `compose.yaml`, `integration.env`,
   `README.md`, et le royaume Keycloak de l'essai d'intégration (`keycloak/<application>.json`) ;
3. range `src/main/resources/defar/modele.json` et `essai.json` avec `--essai` seulement (le document
   OpenAPI n'est pas joint : le socle le produit depuis le modèle, `GET /api/openapi.json`) ;
4. copie les îlots Java des modules (`<module>/implementations/spring-react/*.java`) selon leur paquetage,
   qui doit être sous `defar.ilots` ;
5. joint l'interface web construite (`clients/web/dist`) dans `static/` : elle est servie à la racine, et
   tout chemin sans extension hors de `/api/` rend `index.html` ;
6. écrit la migration de la version (« Migrations ») et `fabrication.json` (version du socle, îlots,
   migration écrite, décisions en attente).

Conditionnement : `jar` exécutable par défaut ; `war` par `target.options.packaging` ou `--packaging war`
(Tomcat fourni, `SpringBootServletInitializer` ; le `war` reste exécutable par `java -jar`).

## Correspondance modèle → base

Rappel de la section « Base de données », vue par le schéma (`donnees.Schema`, construit depuis le modèle
et rendu en SQL par `SchemaSql`) :

| Élément du modèle | Objet de la base |
|---|---|
| entité `module:Entite` | table `module_entite`, clé `id uuid`, colonnes `_ordre` (séquence `defar_ordre`) et `_version` ; `_cree_par`, `_cree_le`, `_modifie_par`, `_modifie_le` avec l'audit ; `_supprime` avec la suppression logique |
| attribut stocké | colonne `snake_case` typée, toujours facultative pour la base (l'obligation est contrôlée par le moteur, avec les messages du modèle) |
| énumération | `text` + contrainte `CHECK` sur les codes |
| `unique` | index unique (partiel `WHERE NOT _supprime` en suppression logique) |
| relation vers un enregistrement, fichier, image | `<nom>_id uuid` + clé étrangère vérifiée au `COMMIT` (vers `defar_fichier` pour un fichier) |
| relation à plusieurs-plusieurs | table de liaison `<table>__<relation>` (`source_id`, supprimée avec la source ; `cible_id` ; `rang`) |
| attribut calculé | aucune colonne |
| langue de l'application | collation `defar_tri` (ICU, tri des textes) |

Cette convention fait foi pour toute cible qui range ses données dans PostgreSQL (`dotnet-react` produit le
même script, octet pour octet, sur les trois applications de référence) :

- **Noms.** Un nom du modèle devient un identifiant ainsi : un tiret bas entre une minuscule ou un chiffre et
  la majuscule qui la suit, tout en minuscules, puis tout caractère hors de `[a-z0-9_]` remplacé par un tiret
  bas (`nomComplet` → `nom_complet`, `rh-socle` → `rh_socle`, lien caché `_DemandeAchat_lignes` →
  `_demande_achat_lignes_id`). Table d'une entité : `<module>_<entité>`. Un identifiant de plus de 63
  caractères est coupé à 54 et terminé par `_` et l'empreinte CRC-32 (IEEE) du nom complet, en 8 chiffres
  hexadécimaux minuscules. Tous les identifiants sont écrits entre guillemets. Deux membres (ou deux tables)
  que la convention confond sont une erreur du modèle.
- **Contraintes et index** : `<préfixe>_<table>_<colonne>`, préfixes `ck` (codes d'une énumération), `ux`
  (unicité), `ix` (index), `fk` (clé étrangère). Chaque table d'entité a un index sur `_ordre`, sur chaque
  colonne de relation et sur chaque colonne de fichier ; une table de liaison a pour clé (`source_id`,
  `cible_id`), un index sur `cible_id`, une clé étrangère `ON DELETE CASCADE` vers la source. Toutes les clés
  étrangères sont `DEFERRABLE INITIALLY DEFERRED`. Pas d'unicité sur une relation un-à-un.
- **Colonnes techniques**, dans cet ordre : `id uuid PRIMARY KEY`, `_ordre bigint NOT NULL DEFAULT
  nextval('defar_ordre')`, `_version integer NOT NULL DEFAULT 1`, puis `_supprime boolean NOT NULL DEFAULT
  false` (suppression logique), puis `_cree_par text`, `_cree_le timestamptz`, `_modifie_par text`,
  `_modifie_le timestamptz` (audit) ; ensuite les membres stockés, dans l'ordre du modèle.
- **Collation** : `CREATE COLLATION "defar_tri" (provider = icu, locale = '<langue>-u-ks-level1',
  deterministic = false)`, `<langue>` étant `app.locale.language`.
- **Tables du système** (créées avant celles des entités ; `rang bigint NOT NULL DEFAULT
  nextval('defar_ordre')` sauf pour les fichiers ; colonnes obligatoires marquées *) :

  | Table | Colonnes | Index |
  |---|---|---|
  | `defar_fichier` | `id`, `nom`*, `type_contenu`*, `taille`* `bigint`, `contenu` `bytea`, `depose_par`, `depose_le`* `timestamptz` | — |
  | `defar_evenement` | `id`, `rang`, `evenement`*, `version`* `integer`, `entite`, `enregistrement` (texte), `charge`* `json`, `emis_le`*, `livre` `boolean NOT NULL DEFAULT false` | `ix_defar_evenement_en_attente` sur `rang` `WHERE NOT "livre"` |
  | `defar_approbation` | `id`, `rang`, `entite`*, `enregistrement`* `uuid`, `workflow`*, `transition`*, `circuit`*, `statut`*, `ouverte_par`, `ouverte_le`*, `close_par`, `close_le`, `etapes`* `jsonb` | `enregistrement`, `statut` |
  | `defar_notification` | `id`, `rang`, `destinataire`*, `modele`*, `libelle`, `canaux`* `jsonb`, `sujet`, `corps`, `entite`, `enregistrement` (texte), `ecran`, `emise_le`*, `lue` `boolean NOT NULL DEFAULT false` | `destinataire` |
  | `defar_echec` | `id`, `rang`, `abonnement`*, `evenement`*, `evenement_id`* `uuid`, `survenu_le`*, `code`*, `message`, `erreurs`* `json` | — |
  | `defar_utilisateur` | `login` (clé primaire), `libelle`, `roles`* `jsonb`, `premiere_connexion`*, `derniere_connexion`* | — |

  Les colonnes sans type indiqué sont `text`, les dates `timestamptz`. `defar_utilisateur` (annuaire de la
  production, voir « Sécurité ») n'a ni `id` ni `rang` : sa clé est l'identifiant de connexion. Elle est
  apparue avec la **version 2 des tables du système** (7 décembre 2026) ; `dotnet-react` tient encore son
  annuaire en mémoire et ne la crée pas : jusqu'à ce qu'il s'aligne, les deux scripts diffèrent de cette
  seule table (et de la ligne d'en-tête « Tables du système » des migrations).
- **Ordre des instructions** : séquence, collation, tables (système puis entités dans l'ordre du modèle, la
  table de liaison d'une relation avant celle de son entité), index, clés étrangères.

## Migrations

La base de production est menée par **Flyway** (`classpath:db/migration`). Les migrations ne sont pas
écrites à la main : elles se déduisent des modèles résolus successifs.

- **Première version** : `V1__initiale.sql`, le schéma complet du modèle.
- **Version suivante** : comparaison du modèle résolu de la dernière migration (`V<n>.modele.json`, gardé
  dans l'historique) et du modèle courant ; `V<n+1>__version_<x_y_z>.sql` n'est écrite que si le schéma
  change. Sont **appliqués** : nouvelles tables, nouvelles colonnes, nouveaux index et clés étrangères, codes ajoutés à une
  énumération, contraintes relâchées. Restent **en commentaire** `-- À DÉCIDER : …`, avec le SQL proposé :
  table ou colonne supprimée (avec l'indice d'un renommage quand une colonne apparaît dans la même table),
  changement de type, de nullabilité ou de valeur par défaut, codes retirés, cible de relation changée,
  langue changée. La fabrication les liste ; un humain les tranche en éditant la migration avant de la
  livrer.
- L'historique vit dans `<sortie>/migrations` (ou `--migrations <dossier>`, à garder sous gestion de
  versions avec le projet) et est copié dans l'application à chaque assemblage.
- **Tables du système** : elles ont une version (`Schema.VERSION_SYSTEME`, 2 depuis l'annuaire persistant),
  écrite dans l'en-tête de chaque migration (`-- Tables du système : version 2.`). La fabrication relit celle
  de la dernière migration (1 si l'en-tête ne la dit pas : migration écrite avant le 7 décembre 2026) et la
  passe à la comparaison : une base créée par un socle plus ancien reçoit les tables qui lui manquent dans la
  migration suivante, même si le modèle n'a pas changé (`V2__version_0_1_0.sql` ne contient alors que
  `CREATE TABLE "defar_utilisateur"`).
- Outil en ligne de commande, sans fabrication :
  `java -cp <classpath du socle> defar.socle.migrations.OutilMigrations initiale <modele.json> <V1.sql>` ou
  `suivante <ancien.json> <nouveau.json> <V2.sql> [<version des tables du système de l'ancienne>]` ; il
  affiche `{ ecrite, automatiques, aDecider, systeme }`.

**Vérification au démarrage** (hors essai, `defar.base.verifier=true` par défaut) : après Flyway, le socle
compare la base au schéma attendu (tables, colonnes et types, nullabilité, index uniques, clés étrangères et
leurs cibles, codes des énumérations, séquence, collation). Un écart arrête le démarrage avec la liste des
écarts ; une table ou une colonne en trop n'est qu'un avertissement.

## Sécurité

- **Production** (tout profil autre que `essai`) : serveur de ressources OIDC. Chaque appel à `/api/**`
  porte un jeton `Authorization: Bearer`, vérifié par signature (JWKS de l'émetteur, ou `jwk-set-uri`
  explicite, `file:` admis), émetteur, dates (tolérance d'horloge `DEFAR_OIDC_TOLERANCE`, 60 s), et audience
  si `DEFAR_OIDC_AUDIENCES` est fixé. Seule
  `/api/meta/public` est ouverte ; elle publie `auth: { mode: "oidc", issuer, clientId, scope }` pour le
  client web. Les routes `/api/essai/**` n'existent pas.
- **Identité** : identifiant de connexion lu dans la revendication `auth.user.claim` du modèle, à défaut
  `preferred_username` ; libellé dans `name` ; rôles dans `auth.rolesClaim` (chemin pointé admis), à
  défaut `roles`, sinon `realm_access.roles` (Keycloak). Seuls les rôles de l'application sont retenus.
- **Annuaire** (`moteur.AnnuairePersistant`, table `defar_utilisateur`) : à chaque requête authentifiée,
  l'utilisateur y est inscrit ou mis à jour (libellé `name`, rôles applicatifs retenus, dernière connexion).
  Une instance ne réécrit pas une personne dont le jeton n'a changé ni de libellé ni de rôles avant
  `DEFAR_ANNUAIRE_RAFRAICHISSEMENT` (5 min) : la dernière connexion est exacte à ce délai près ; un
  changement de rôles ou de nom est écrit tout de suite. Les membres d'un rôle (`roleMembers`, approbateurs et
  destinataires par rôle) et le libellé d'un identifiant sans fiche (`_audit`, approbateurs,
  `/api/meta/session`) sont **lus dans la base**, dans la transaction de l'action : toutes les instances voient
  les mêmes personnes, y compris après un redémarrage. Seule la session de l'utilisateur de la requête vient
  de la mémoire de l'instance (son jeton fait foi). Des personnes peuvent être **déclarées** par la
  configuration (`defar.annuaire.personnes[n].login`, `.libelle`, `.roles`, ou `DEFAR_ANNUAIRE_PERSONNES_n_*`) :
  connues avant de s'être présentées, elles ne sont pas écrites dans la table, et leur ligne l'emporte dès
  qu'elles se présentent. **Utilisateur jamais vu** (ni présenté, ni déclaré) : inconnu de l'annuaire, membre
  d'aucun rôle (un circuit dont l'étape ne trouve personne suit `onNoApprover`), libellé = son identifiant de
  connexion. La référence (`src/execution`) ne connaît que ses personas et ne dit rien de ce cas.
  À l'essai, l'annuaire reste en mémoire : ce sont les personas du jeu d'essai (`AnnuaireEnMemoire`).
- **Refus** : `401` (`unauthenticated`, en-tête `WWW-Authenticate: Bearer`) sans jeton ou jeton refusé,
  avec la raison en français dans `detail` (« jeton expiré », « émetteur inattendu », « audience inattendue »,
  « signature invalide ou clé inconnue de l'émetteur », « jeton illisible », identifiant de connexion absent ;
  la description anglaise de Spring reste dans `WWW-Authenticate`) ; `403`/`404` par les droits du modèle,
  comme à l'essai. `WWW-Authenticate` annonce les métadonnées de la ressource protégée (RFC 9728,
  `/.well-known/oauth-protected-resource`), qui nomment l'émetteur (`authorization_servers`).
- **Web** : CORS fermé par défaut (`DEFAR_CORS_ORIGINES`), sans session ni cookie ni CSRF (jeton porteur),
  en-têtes `Content-Security-Policy` (origine du fournisseur d'identité admise en `connect-src`, `frame-src`
  et `form-action`), `X-Frame-Options: DENY` et `frame-ancestors 'none'` partout sauf sur `/oidc/retour`,
  encadrable par l'application seule (`SAMEORIGIN`, `frame-ancestors 'self'`) : le renouvellement silencieux
  de la session y revient dans un cadre caché ; `Referrer-Policy: same-origin`, `X-Content-Type-Options`,
  HSTS en HTTPS.
- **Mode essai** : authentification Basic par persona, jeu d'essai, Flyway coupé (schéma recréé). Il refuse
  de démarrer si une configuration OIDC de production est présente (`DEFAR_OIDC_ISSUER`,
  `DEFAR_OIDC_JWK_SET_URI`, `spring.security.oauth2.resourceserver.jwt.*`) et l'annonce dans le journal
  (« MODE ESSAI »). Le mot de passe des personas n'existe que dans ce profil.

## Configuration

Toute la configuration passe par des variables d'environnement (`application.properties` du gabarit,
détaillées dans le README de l'application fabriquée) :

| Variable | Rôle | Défaut |
|---|---|---|
| `DEFAR_PORT` | port HTTP | `8080` |
| `DEFAR_BASE_URL`, `DEFAR_BASE_UTILISATEUR`, `DEFAR_BASE_MOT_DE_PASSE`, `DEFAR_BASE_CONNEXIONS` | base PostgreSQL 16 (UTF-8, `C.UTF-8`) | —, —, —, `10` |
| `DEFAR_OIDC_ISSUER` | émetteur des jetons (obligatoire hors essai) | — |
| `DEFAR_OIDC_JWK_SET_URI` | clés de signature, si elles ne se découvrent pas par l'émetteur | — |
| `DEFAR_OIDC_CLIENT_ID`, `DEFAR_OIDC_SCOPE`, `DEFAR_OIDC_AUDIENCES` | client public du navigateur, portée, audiences exigées | —, `openid profile`, — |
| `DEFAR_OIDC_TOLERANCE` | écart d'horloge toléré sur `exp` et `nbf` | `60s` |
| `DEFAR_CORS_ORIGINES` | origines admises (liste séparée par des virgules) | aucune |
| `DEFAR_FICHIERS_STOCKAGE`, `DEFAR_FICHIERS_DOSSIER`, `DEFAR_FICHIERS_TAILLE_MAXIMALE` | fichiers en base ou sur disque, dossier partagé, taille admise | `base`, —, `12MB` |
| `DEFAR_REPRISE` | période du traitement des échéances et événements en attente | `PT1M` |
| `DEFAR_ANNUAIRE_RAFRAICHISSEMENT` | délai avant de réécrire dans l'annuaire une personne inchangée | `5m` |
| `DEFAR_ANNUAIRE_PERSONNES_<n>_LOGIN`, `_LIBELLE`, `_ROLES` | personnes connues de l'annuaire avant de s'être présentées | — |
| `DEFAR_GESTION_PORT`, `DEFAR_GESTION_DETAILS` | port de santé et métriques, détail de la santé | `8081`, `never` |
| `DEFAR_DELAI_ARRET` | délai de l'arrêt en douceur | `30s` |
| `DEFAR_EN_TETES_MANDATAIRE` | `native` derrière un mandataire inverse (`X-Forwarded-*`) | `none` |
| `DEFAR_JOURNAUX_FORMAT` | `ecs`, `logstash` ou `gelf` | `ecs` |

### Keycloak

Éprouvé contre Keycloak 26.8.2 (distribution officielle de Maven Central, mode dev, sans Docker) :

```sh
cibles/spring-react/outils/keycloak-local.sh demarrer                 # http://127.0.0.1:18280, admin/admin
node cibles/spring-react/outils/parcours-keycloak.mjs                  # gestion-salles en production : 53 contrôles
node cibles/spring-react/outils/parcours-keycloak.mjs --garder         # puis le client web sur http://127.0.0.1:18210
node cibles/spring-react/outils/royaume-keycloak.mjs examples/conges -c examples/catalogue --sortie royaume.json
cibles/spring-react/outils/keycloak-local.sh importer royaume.json
```

Le royaume (`royaume-keycloak.mjs`, depuis le modèle résolu) : les rôles de l'application en rôles du
royaume ; un client confidentiel `<application>` (comptes de service, grant « password » réservé au royaume
d'essai) ; un client public `<application>-web` (code d'autorisation, PKCE S256, retour
`<origine>/oidc/retour`, origine web pour CORS) ; une audience `<application>` sur les deux ; un utilisateur
par persona (`awa`…, mot de passe `defar-essai`). Ce qu'un vrai Keycloak demande et qu'un royaume de
production doit reprendre :

- **Identifiant de connexion** : Keycloak range les noms d'utilisateur en minuscules (`A001` deviendrait
  `a001`). L'identifiant est porté par un attribut d'utilisateur (`login`, déclaré au profil d'utilisateur de
  Keycloak 24 et suivants) et rendu dans `preferred_username` (ou `auth.user.claim`) par la portée `profile`.
  Un mappeur au niveau du client ne suffit pas (à priorité égale, celui de la portée passe après et
  l'emporte) et retirer `profile` du client fait refuser `scope=openid profile` (`invalid_scope`) : le royaume
  déclare donc ses portées clientes en entier.
- **Rôles** : `realm_access.roles` (portée `roles`), lus par défaut ; les rôles techniques de Keycloak et
  ceux qui manquent au modèle sont ignorés.
- **Client web** : l'origine exacte (port compris) dans les origines web du client, sinon l'échange du code
  est bloqué par CORS (Keycloak admet `http://127.0.0.1` sur tout port en retour, RFC 8252, pas en CORS).
- Un compte de service (client credentials) n'a pas d'identifiant de connexion : `401`.

Vérifié dans Chromium (Playwright) avec le client web générique : connexion par la page de Keycloak, retour,
appels d'API porteurs du jeton, renouvellement silencieux par cadre caché, déconnexion (session Keycloak
fermée), aucune violation de la politique de contenu.

## Exploitation

- **Santé et métriques** : Actuator sur un port à part (`/actuator/health`, sondes `liveness` et
  `readiness`, `/actuator/metrics`, `/actuator/info`), à ne pas exposer hors du réseau d'exploitation.
- **Journaux** : JSON structuré (ECS) sur la sortie standard en production, texte en essai.
- **Arrêt en douceur** : sur `SIGTERM`, les requêtes en cours finissent (délai `DEFAR_DELAI_ARRET`), la
  reprise périodique s'arrête (30 s au plus), puis le pool de connexions se ferme.
- **Plusieurs instances** : la reprise périodique prend un verrou consultatif PostgreSQL
  (`pg_try_advisory_lock`, clé dérivée du nom de l'application) ; une seule instance traite les échéances à
  la fois, les autres passent leur tour. Les événements ne sont livrés que par un livreur à la fois, sous
  un verrou consultatif de transaction (voir « Processus »). Les fichiers sur disque demandent un dossier partagé. L'annuaire est dans la
  base (`defar_utilisateur`), donc commun à toutes les instances.
- **Fichiers** : en base (`defar_fichier.contenu`, par défaut) ou sur disque (`<dossier>/<2 car.>/<id>`,
  écriture dans un fichier temporaire puis renommage atomique). Au-delà de la taille admise : `413`. La taille
  des requêtes multipart est réglée sur la même limite.
- **Conteneurs** : image OCI produite par Jib sans démon Docker, `compose.yaml` de référence (PostgreSQL 16,
  l'application, Keycloak en mode dev pour l'essai d'intégration) ; `Dockerfile` pour qui a un démon Docker
  (JRE 21, même utilisateur ; Tomcat 11 pour un `war`). Voir « Déployer ».

## Déployer

### Image OCI (Jib, sans démon Docker)

```sh
node cibles/spring-react/fabriquer.js examples/gestion-salles -c examples/catalogue --image \
     [--image-base eclipse-temurin:21-jre] [--image-nom registre.exemple.org/defar/gestion-salles:0.1.0]
node cibles/spring-react/outils/inspecter-image.mjs build/gestion-salles/target/gestion-salles-image.tar
# ou, dans le projet fabriqué : mvn package jib:buildTar [-Ddefar.image.base=…] [-Ddefar.image.nom=…] [-Ddefar.image.format=Docker]
```

Le pom fabriqué porte `jib-maven-plugin` (conditionnement `jar` seulement : un `war` se dépose dans un
Tomcat existant, ou passe par son `Dockerfile`). Le but `jib:buildTar` écrit
`target/<application>-image.tar`, une archive au layout OCI, sans démon ni registre de destination ; seule
l'image de base est lue dans son registre (puis gardée dans le cache de Jib,
`~/.cache/google-cloud-tools-java/jib`). L'image :

| | |
|---|---|
| Base | `eclipse-temurin:21-jre` (Docker Hub), réglable : `--image-base`, `-Ddefar.image.base` ; `gcr.io/distroless/java21-debian12` convient aussi (sans shell : pas de sonde du compose) |
| Plateforme | `linux/amd64` |
| Point d'entrée | `java -XX:MaxRAMPercentage=75 -cp @/app/jib-classpath-file <paquetage>.Application` (forme exec : `java` reçoit `SIGTERM`) |
| Utilisateur | `10001:0`, numérique (compatible `runAsNonRoot` de Kubernetes et des uid arbitraires d'OpenShift) |
| Ports | `8080` (application et interface web), `8081` (santé, métriques) ; variables `DEFAR_PORT=8080`, `DEFAR_GESTION_PORT=8081` |
| Fichiers | volume `/fichiers` (`DEFAR_FICHIERS_DOSSIER=/fichiers`), dossier `0770` du groupe 0 : un volume nommé en hérite et reste inscriptible |
| Couches | dépendances (dont le socle, couche à part car `SNAPSHOT`), ressources (modèle résolu, migrations, interface web), classes (îlots, classe de lancement) : une nouvelle version du modèle ne change que les couches légères |
| Reproductible | date de création fixée (1970) : le même projet donne les mêmes couches et la même image |
| Rien de secret | aucune variable de base ni de fournisseur d'identité n'est figée dans l'image ; une image fabriquée avec `--essai` contient le jeu d'essai (l'inspection le signale) |

Le format par défaut est OCI : `podman load -i`, `skopeo copy oci-archive:<archive> docker://<registre>/<nom>`,
et `docker load -i` depuis Docker 25 ; `-Ddefar.image.format=Docker` écrit l'archive de `docker save` pour un
Docker plus ancien. Pour pousser directement vers un registre, `mvn jib:build` (avec les accès au registre)
reste possible, mais n'est pas proposé par la fabrication.

**Registre de l'image de base injoignable** (réseau fermé, mandataire) : la construction hors ligne n'est
possible que depuis une copie de la base, à fournir. Trois replis, au choix :

- une base prise dans un registre interne (miroir) : `--image-base registre.interne/eclipse-temurin:21-jre` ;
- une archive de la base (au format de `docker save`, par exemple produite là où le registre est joignable) :
  `--image-base tar:///chemin/eclipse-temurin-21-jre.tar` ; aucune connexion n'est alors faite
  (`mvn -o` accepté) ;
- le cache de Jib, rempli lors d'une construction précédente : `mvn -o package jib:buildTar`.

Le point d'entrée de Jib remplace celui de l'image Temurin (`/__cacert_entrypoint.sh`) : les certificats
d'une autorité interne (fournisseur d'identité en HTTPS signé par elle) passent par un magasin de confiance
monté et `JAVA_TOOL_OPTIONS=-Djavax.net.ssl.trustStore=…`, ou par une image de base qui les contient.

### `compose.yaml` de référence

Le projet fabriqué contient `compose.yaml`, `integration.env` et `keycloak/<application>.json` :

```sh
docker load -i target/gestion-salles-image.tar                         # ou podman load
docker compose up -d                                                   # production : variables ci-dessous (.env)
docker compose --env-file integration.env --profile integration up -d  # essai d'intégration avec Keycloak
```

| Service | Rôle |
|---|---|
| `base` | `postgres:16` (`DEFAR_IMAGE_POSTGRES`), base `<application>` en UTF-8 / `C.UTF-8` (collation ICU `und-x-icu` fournie par l'image), volume `donnees`, sonde `pg_isready` |
| `application` | `DEFAR_IMAGE` (défaut `<application>:<version>`, l'image de Jib), ou construite par le `Dockerfile` ; démarre quand la base est prête ; stockage des fichiers sur disque dans le volume `fichiers` ; port public `DEFAR_PORT_PUBLIC` (8080) ; 8081 reste interne |
| `keycloak` | profil `integration` seulement : `keycloak/keycloak:26.8.2` (`DEFAR_IMAGE_KEYCLOAK`) en mode dev, royaume importé au démarrage (un utilisateur par persona, mot de passe `defar-essai`), port `DEFAR_KEYCLOAK_PORT` (8180) |

Variables du compose : `DEFAR_BASE_MOT_DE_PASSE`, `DEFAR_OIDC_ISSUER` et `DEFAR_OIDC_CLIENT_ID` sont
obligatoires (compose refuse de démarrer sans elles) ; `DEFAR_OIDC_JWK_SET_URI` quand le conteneur ne joint
pas l'émetteur à son adresse publique ; `DEFAR_OIDC_AUDIENCES`, `DEFAR_EN_TETES_MANDATAIRE`, `DEFAR_IMAGE`,
`DEFAR_PORT_PUBLIC`. Les autres réglages (section « Configuration ») s'ajoutent sous `environment`.

Essai d'intégration : l'émetteur doit être le même pour le navigateur et pour l'application. Keycloak est
lancé avec `--hostname=http://localhost:8180` (l'émetteur écrit dans `iss`, quel que soit l'appelant) et
`--hostname-backchannel-dynamic=true` ; l'application lit les clés par le réseau de compose
(`DEFAR_OIDC_JWK_SET_URI=http://keycloak:8080/realms/<application>/…/certs`). Le royaume admet l'interface
web sur `http://localhost:8080` seulement : changer `DEFAR_PORT_PUBLIC` demande de refabriquer avec une autre
origine (`outils/royaume-keycloak.mjs --origine`). Jamais sur un serveur réel : mots de passe connus de tous.

### Santé

- `http://<instance>:8081/actuator/health/liveness` : le processus répond ; `…/readiness` : `UP` une fois les
  migrations appliquées et la base vérifiée ; Spring Boot la passe à `OUT_OF_SERVICE` dès le début de l'arrêt
  (non mesuré ici). Port à ne pas publier.
- `GET /sante` sur le port public : sonde simple pour un répartiteur.
- Compose : sonde `readiness` par le `bash` de l'image (`/dev/tcp`, sans curl). Kubernetes :
  `livenessProbe`/`readinessProbe` `httpGet` sur le port 8081, `startupProbe` pour couvrir les migrations.

### Migrations au démarrage

Chaque instance applique au démarrage les migrations Flyway qui manquent (`db/migration` dans l'image), puis
vérifie que la base correspond au modèle et **refuse de démarrer** sinon (sortie 1, écarts listés) : la sonde
`readiness` ne passe donc jamais sur une base non conforme. Flyway prend un verrou de la base pendant la
migration : deux instances lancées ensemble sur une base neuve donnent une seule application de `V1`, la
seconde attend puis trouve le schéma à jour. Les migrations écrites automatiquement n'ajoutent que (tables,
colonnes, index) ; une version encore en service tolère ces ajouts (avertissement « en trop » à son
redémarrage), mais une colonne obligatoire ajoutée peut faire échouer ses écritures : en cas de doute, arrêter
l'ancienne version avant de démarrer la nouvelle plutôt qu'une mise à jour progressive. Les décisions
« À DÉCIDER » (suppressions, renommages) se prennent à la fabrication, jamais au démarrage.

### Deux instances ou plus

Sans session collante : l'API est sans état (jeton porteur). La reprise périodique ne tourne que sur une
instance à la fois (verrou consultatif), la livraison des événements prend chaque événement sous verrou,
l'annuaire est dans la base. Le stockage `disque` demande un volume partagé par les instances (ou
`DEFAR_FICHIERS_STOCKAGE=base`). Avec compose, `docker compose up -d --scale application=2` demande de
retirer la publication du port 8080 et de mettre un mandataire inverse devant (`DEFAR_EN_TETES_MANDATAIRE=native`).

### Arrêt propre

`SIGTERM` (forme exec : `java` le reçoit directement, même en PID 1) : les requêtes en cours finissent (`DEFAR_DELAI_ARRET`, 30 s), la reprise périodique s'arrête,
puis le pool de connexions se ferme. Le délai du moteur doit couvrir cette durée : `stop_grace_period: 40s`
dans le compose, `terminationGracePeriodSeconds` d'au moins 40 sous Kubernetes.

## Contrat d'un îlot Java

Une partie « à implémenter » est un fichier `<module>/implementations/spring-react/<Classe>.java` :
la classe publique porte le nom du fichier, que l'atelier tire du dernier segment de l'élément en casse
« Pascal » (`rules.pasDeChevauchement` → `PasDeChevauchement.java`, `cible.fichierIlot`) ;
paquetage `defar.ilots.<module>` (sans tiret), annotation `@Ilot("<module>:<chemin de l'élément>")`,
interface de l'usage (section « Parties à implémenter »), aucun état partagé entre appels, accès aux données
par le contexte seulement. Exemple réel (`examples/gestion-salles/.../PasDeChevauchement.java`) :

```java
package defar.ilots.reservations;

@Ilot("reservations:rules.pasDeChevauchement")
public class PasDeChevauchement implements IlotValidation {
    private static final List<String> CLOSES = List.of("REJETEE", "ANNULEE");

    @Override
    public boolean valider(ContexteIlot contexte) {
        Map<String, Object> reservation = contexte.enregistrement();
        if (!(reservation.get("salle") instanceof Map<?, ?> salle) || reservation.get("debut") == null
                || reservation.get("fin") == null || CLOSES.contains(reservation.get("statut"))) return true;
        long enConflit = contexte.donnees().compter("Reservation", Map.of("and", List.of(
                Map.of("!=", List.of(Map.of("var", "id"), reservation.get("id"))),
                Map.of("==", List.of(Map.of("var", "salle"), salle.get("id"))),
                Map.of("!", Map.of("in", List.of(Map.of("var", "statut"), CLOSES))),
                Map.of("<", List.of(Map.of("var", "debut"), reservation.get("fin"))),
                Map.of(">", List.of(Map.of("var", "fin"), reservation.get("debut"))))));
        return enConflit == 0;
    }
}
```

L'atelier (`npm run implementer`) remet à l'agent le contrat de l'usage par `cible.contratIlot(usage)`.

## Limites connues

- Repli en mémoire des listes et des agrégats sur attribut calculé borné à 10 000 candidats (et de la
  recherche simple quand un de ses chemins ne se traduit pas en SQL, voir « Recherche simple »).
- Annuaire : il ne connaît que les personnes qui se sont présentées au moins une fois avec un jeton (ou
  déclarées par la configuration) ; pas de synchronisation avec le fournisseur d'identité (API
  d'administration de Keycloak, SCIM). Les rôles retirés dans le fournisseur restent dans l'annuaire jusqu'à
  la prochaine connexion de la personne ; une personne désactivée y reste (ligne à supprimer à la main).
- Non éprouvés ici (pas de moteur de conteneurs) : `docker load`/`podman load` de l'archive, `docker compose
  up`, le `Dockerfile`. L'image de Jib a été inspectée et lancée dépliée par `chroot` (voir AVANCEMENT.md,
  « Conditionnement ») ; le compose a été validé contre le schéma compose-spec. Keycloak en HTTPS derrière un
  mandataire : seulement le mode dev en HTTP sur 127.0.0.1.

## Construire et vérifier

```sh
cibles/spring-react/outils/postgres-local.sh demarrer
export DEFAR_TEST_JDBC_URL='jdbc:postgresql://127.0.0.1:55432/postgres?user=defar'
mvn -q -f cibles/spring-react/pom.xml verify
cibles/spring-react/outils/postgres-local.sh arreter
```

Les tests rejouent les vecteurs de conformité du dépôt (`tests/vecteurs/`, lus sur place) : toutes les
expressions en mémoire, et tous les filtres deux fois — en mémoire, puis traduits et exécutés sur
PostgreSQL ; les vecteurs d'agrégats deux fois aussi, en SQL et en mémoire. Sans `DEFAR_TEST_JDBC_URL`, les tests qui demandent une base sont ignorés et le signalent.

Application d'essai et comparaison avec le moteur de référence :

```sh
cibles/spring-react/outils/essai-gestion-salles.sh            # http://127.0.0.1:18201, personas du jeu d'essai
npm run scenarios -- examples/gestion-salles --catalogue examples/catalogue --url http://127.0.0.1:18201
cibles/spring-react/outils/essai-suivi-achats.sh              # http://127.0.0.1:18202
npm run scenarios -- examples/suivi-achats --catalogue examples/catalogue --url http://127.0.0.1:18202
cibles/spring-react/outils/essai-conges.sh                    # http://127.0.0.1:18203 (application du pilote)
npm run scenarios -- examples/conges --catalogue examples/catalogue --url http://127.0.0.1:18203
cibles/spring-react/outils/comparer-avec-reference.sh         # mêmes requêtes aux deux serveurs, écarts classés
cibles/spring-react/outils/comparer-avec-reference.sh --projet conges   # idem sur conges (ou suivi-achats)
```

La comparaison différentielle couvre aussi les agrégats : pour chaque entité et chaque persona, comptes
simples, par relation, par période, par valeur avec `limit`, mesures numériques et bornes, deux
regroupements, et des refus (colonne mal formée, type incompatible).
