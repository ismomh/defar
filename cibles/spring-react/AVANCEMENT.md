# Cible spring-react : avancement

Passage de témoin entre les étapes du chantier (fondations, données, processus, production). Chaque étape
le lit d'abord et le tient à jour : ce qui est fait **et vérifié** (avec la commande), ce qui est en cours,
ce qui reste, les choix de conception et les pièges.

## Commandes

```sh
cibles/spring-react/outils/postgres-local.sh demarrer        # affiche la ligne « export DEFAR_TEST_JDBC_URL=… »
export DEFAR_TEST_JDBC_URL='jdbc:postgresql://127.0.0.1:55432/postgres?user=defar'
mvn -q -f cibles/spring-react/pom.xml verify                  # tous les tests, base comprise
cibles/spring-react/outils/postgres-local.sh arreter
cibles/spring-react/outils/modeles-de-test.sh                 # régénère le modèle résolu de gestion-salles (tests et application d'essai)
cibles/spring-react/outils/essai-gestion-salles.sh            # application d'essai sur 127.0.0.1:18201
cibles/spring-react/outils/comparer-avec-reference.sh         # comparaison différentielle avec le moteur de référence
```

Sans `DEFAR_TEST_JDBC_URL`, les tests qui demandent une base sont **ignorés** et le disent sur la sortie
d'erreur (« TESTS IGNORÉS : … »), même avec `-q`. Le nombre de tests se lit dans
`socle/target/surefire-reports/*.xml` (attributs `tests`, `skipped`).

## Étape 1 — Fondations (terminée)

Contrôle final : `mvn -q -f cibles/spring-react/pom.xml clean verify` avec `DEFAR_TEST_JDBC_URL` défini —
**745 tests, 0 échec, 0 ignoré** :

| Classe de tests | Tests | Ce qu'elle vérifie |
|---|---|---|
| `expressions.VecteursExpressionsTest` | 616 | les 521 vecteurs de `tests/vecteurs/expressions.json` et les 95 cas de `filtres.json` évalués en mémoire (un test par vecteur) |
| `donnees.VecteursFiltresSqlTest` | 95 | les 95 cas de `filtres.json` traduits en SQL et exécutés sur PostgreSQL 16 (un test par cas) |
| `donnees.TraducteurFiltresTest` | 10 | filtres des rôles, règles nommées (expression, appel, plateforme, à implémenter), paramètres de règle, refus ; résultat comparé à l'évaluation en mémoire quand elle est possible sans registre |
| `donnees.SchemaSqlTest` | 5 | création du schéma de gestion-salles sur PostgreSQL : tables, colonnes typées, clés étrangères, unicité partielle, contrainte d'énumération |
| `expressions.EvaluateurTest` | 10 | codes, messages et chemins des erreurs, décimal exact, appel des règles nommées (cas repris de `tests/evaluation.test.js`) |
| `modele.ChargeurModeleTest` | 7 | chargement du modèle résolu de gestion-salles, immuabilité, messages d'une forme inattendue |
| `configuration.SocleAutoConfigurationTest` | 2 | l'auto-configuration charge `defar/modele.json` s'il existe |

Fait :

| Sujet | Où |
|---|---|
| Projet Maven : parent `defar:defar-spring-react`, module `defar:defar-socle`, Spring Boot 4.2.0 (dernière 4.2.x sur Maven Central le 5 décembre 2026), Java 21 | `pom.xml`, `socle/pom.xml`, `.mvn/jvm.config` (console en UTF-8) |
| Grappe PostgreSQL locale (`demarrer`, `arreter`, `etat`) | `outils/postgres-local.sh` |
| Valeurs JSON en décimal exact | `defar.socle.json` |
| Modèle résolu « defar-modele/1 » en objets immuables | `defar.socle.modele` (`ChargeurModele`, `Modele`) |
| Évaluateur des expressions | `defar.socle.expressions` (`Evaluateur`, `Valeurs`, `Temps`, `Operateurs`, `Contexte`, `Expression`) |
| Sous-ensemble traduisible (analyse syntaxique) | `expressions.SousEnsembleTraduisible` |
| Traduction des filtres en SQL paramétré | `defar.socle.donnees` (`TraducteurFiltres`, `Jointures`, `Fragment`, `Filtre`, `FiltresDeRegle`) |
| Schéma de base depuis le modèle | `donnees.SchemaSql`, `donnees.Nommage`, `donnees.TypeSql` |
| Auto-configuration : bean `Modele` lu dans `classpath:defar/modele.json` | `configuration.SocleAutoConfiguration` |

Non fait (hors de l'étape) : accès aux données, moteur, API HTTP, mode essai, îlots, sécurité. Les scénarios
(`bin/scenarios.js … --url`) et la comparaison différentielle ne peuvent pas encore se jouer : il n'y a pas
de serveur.

## Correspondance avec le moteur de référence

| JavaScript | Java |
|---|---|
| `src/evaluation.js` : `evaluer`, `estVrai`, `egal`, `comparer` | `Evaluateur.evaluer`, `Valeurs.estVrai`, `Valeurs.egal`, `Valeurs.comparer` |
| `src/evaluation.js` : `operateursNonTraduisibles` | `SousEnsembleTraduisible.operateursNonTraduisibles` |
| `src/operateurs.js` : `parcourirExpression`, `lireDate`, `lireInstant`, `lireHeure`, `dateDansFuseau` | `Operateurs.parcourir` (visiteur), `Temps.*` |
| contexte `{ donnees, params, horloge, fuseau, utilisateur, regles, journal }` | `Contexte` (record, `avecDonnees`, `avecParams`…), `Utilisateur`, `Regles` |
| `moteur.filtreDeRegle`, `filtreDuRole`, `satisfait` | `FiltresDeRegle.deRegle`, `duRole`, `Filtre.satisfait` |
| filtre `null` / `false` / `{ expr, params }` | `Filtre.TOUT` / `Filtre.RIEN` / `Filtre.Expr` |
| `moteur.porteLaRelation` | `Modele.porteLaRelation` |
| tables `_events`, `_approvals`, `_notifications`, `_failures`, `_files` | `defar_evenement`, `defar_approbation`, `defar_notification`, `defar_echec`, `defar_fichier` |

Écarts voulus avec `src/evaluation.js` :

- nombres en `BigDecimal` : pas d'erreur `depassement`, pas de perte au-delà de 17 chiffres (`1e21 + 1` est
  exact) ; un quotient sans fin est arrondi à 34 chiffres (`MathContext.DECIMAL128`) ;
- le contexte est typé : pas d'erreur `contexte-invalide` à l'évaluation ; un fuseau inconnu est refusé
  par `Temps.fuseau` (même message) ;
- les instants sont exacts à la nanoseconde ; `now` s'écrit comme en JavaScript, à la milliseconde
  (`2027-01-10T23:30:00.000Z`) ;
- le contrôle d'ensemble d'une expression (opérateur inconnu, même dans une branche morte) est mémorisé
  dans l'objet `Expression` : garder les `Expression` du modèle plutôt que d'en recréer à chaque appel.

## Valeurs manipulées par le socle

`null`, `Boolean`, nombre (`BigDecimal` ; les autres `Number` sont admis en entrée), `String`, `List`,
`Map<String, Object>` (enregistrement). Une date est une chaîne `AAAA-MM-JJ`, un instant une chaîne ISO
8601, une heure `HH:MM[:SS]`, un identifiant un UUID écrit en minuscules. **L'accès aux données doit rendre
ces formes** (pas de `java.sql.Timestamp`, pas d'`UUID`) avant de passer un enregistrement à l'évaluateur :
l'égalité d'un enregistrement et d'un identifiant compare des chaînes. Une vue paresseuse (attributs
calculés, relations lues à la demande) peut être une `Map` dont `get` et `containsKey` calculent.

## Convention de nommage de la base (`donnees.Nommage`)

| Élément du modèle | Nom dans la base | Exemple |
|---|---|---|
| Entité `module:Nom` | table `<module>_<nom>`, minuscules et tirets bas | `rh-socle:Agent` → `rh_socle_agent`, `reservations:TypeSalle` → `reservations_type_salle` |
| Attribut | colonne de son nom | `nomComplet` → `nom_complet` |
| Relation vers un enregistrement portée par l'entité, fichier, image | colonne `<nom>_id` (`uuid`) | `salle` → `salle_id`, `photo` → `photo_id` |
| Relation à plusieurs-plusieurs, côté porteur | table `<table>__<relation>` (`source_id`, `cible_id`, `rang`) | |
| Identifiant | `id uuid PRIMARY KEY` | |
| Colonnes techniques | `_ordre` (séquence `defar_ordre`, ordre de création toutes tables confondues), `_version`, `_supprime` (si `softDelete`), `_cree_par`, `_cree_le`, `_modifie_par`, `_modifie_le` (si `audit`) | |
| Clé étrangère, index, unicité, contrainte | `fk_<table>_<colonne>`, `ix_…`, `ux_…`, `ck_…` | `ux_rh_socle_agent_matricule` |
| Tables du système | préfixe `defar_` | `defar_evenement` |

Types : `text`, `email`, `phone`, `url`, `enum` → `text` ; `integer` → `bigint` ; `decimal`, `amount` →
`numeric` ; `boolean` ; `date` ; `datetime` → `timestamptz` ; `time` ; relation, fichier → `uuid`. Un nom de
plus de 63 octets est abrégé et terminé par une empreinte (CRC32). Tous les identifiants sont écrits entre
guillemets. Deux membres (ou deux entités) que la convention confond sont refusés (`ErreurModele`).

Choix du schéma (`donnees.SchemaSql`) :

- un attribut calculé n'a pas de colonne ; une relation `oneToMany`, ou portée par l'autre côté, non plus ;
- pas de `NOT NULL`, de longueur ni de borne sur les colonnes métier : ces contrôles restent au moteur, qui
  les rend tous ensemble avec les messages du modèle ; la base garde les clés étrangères, l'unicité et les
  codes d'une énumération (`CHECK`) ;
- clés étrangères `DEFERRABLE INITIALLY DEFERRED` (Structure ↔ Agent se désignent l'une l'autre ; un jeu de
  données se charge dans n'importe quel ordre) : **le refus tombe au `COMMIT`**, pas à l'instruction ;
- index d'unicité partiel `WHERE NOT "_supprime"` quand l'entité a la suppression logique ;
- les tables `defar_*` sont une première proposition calquée sur le moteur de référence (valeurs
  structurées en `jsonb`) : à ajuster par l'étape qui les utilise ;
- `SchemaSql.instructions(modele)` crée un schéma **vide** ; les migrations Flyway d'une version du modèle à
  la suivante sont à faire (étape production).

## Traduction des filtres : mode d'emploi

```java
FiltresDeRegle filtres = new FiltresDeRegle(modele, ilotsDeFiltre);      // ilotsDeFiltre : FiltresAImplementer
TraducteurFiltres traducteur = new TraducteurFiltres(filtres);
Jointures jointures = new Jointures(modele, entite);                     // une par requête ; alias t0, t1…
Fragment droits = traducteur.traduire(filtres.duRole(spec, contexte), jointures, contexte);
Fragment appelant = traducteur.traduire(Filtre.de(Expression.de(arbre), Map.of()), jointures, contexte);
String sql = "SELECT … FROM " + jointures.origine() + jointures.sql() + " WHERE " + Fragment.et(List.of(droits, appelant)).sql();
```

- `Fragment` = texte SQL + paramètres liés dans l'ordre des `?`. Une condition est `TRUE` exactement quand
  le filtre est vrai, et peut être `FALSE` **ou `NULL`** sinon : combiner par `Fragment.et` / `ou`, nier par
  `Fragment.non()` (`IS NOT TRUE`), **jamais par un `NOT` écrit à la main**.
- Appeler `jointures.sql()` **après** toutes les traductions (et les tris) : les jointures s'ajoutent à la demande.
- Paramètres liés : `String`, `BigDecimal`, `Boolean`, `UUID`, `LocalDate`, `OffsetDateTime` (UTC),
  `LocalTime`, à passer par `setObject` ; chaque `?` est dans un `CAST(? AS type)`.
- Le filtre des enregistrements supprimés (`NOT t0."_supprime"`) n'est pas ajouté par le traducteur : c'est
  à la requête de liste de le faire. Une jointure vers un enregistrement lié ne filtre pas les supprimés
  (comme `vue` du moteur de référence).
- `{ "var": "id" }` désigne l'identifiant de l'enregistrement (utilisé par `awaitingDecision`).
- Refusé par `ErreurFiltre` (code `filtre-non-traduisible`, à rendre en `400`) : opérateur hors du
  sous-ensemble, attribut inconnu, attribut calculé, relation vers plusieurs, règle à implémenter qui n'est
  pas un filtre, règles en rond. Une expression fautive lève `ErreurEvaluation`, comme en mémoire.
- Une sous-expression qui ne lit pas l'enregistrement (littéraux, `today`, `hasRole`, calcul sur les
  paramètres d'une règle) est évaluée avant la requête par `Evaluateur`.
- Règle nommée appelée dans un filtre : développée sur place ; un paramètre peut être une colonne
  (`{ "rule": ["r", { "agent": { "var": "demandeur" } }] }`), et le chemin se poursuit au-delà
  (`agent.structure.code`).

## Pièges rencontrés

- **Identifiants des vecteurs** : `filtres.json` emploie `r1`, `s1`… qui ne sont pas des UUID. Le test en
  base remplace chaque identifiant par un UUID déduit de lui (enregistrements, contexte, filtre) et vérifie
  qu'aucun texte ordinaire du cas ne vaut un identifiant. Dans le traducteur, une constante qui n'a pas la
  forme canonique d'un UUID n'égale aucune relation (condition fausse), ce qui est le bon sens en production.
- **Casse et accents** : la sous-chaîne passe par `lower(…) LIKE lower(…) ESCAPE '\'`. `lower` ne traite
  « É » que si la base a un `LC_CTYPE` UTF-8 (`C.UTF-8`, comme la grappe locale) : avec `C` tout court le
  cas « COMITÉ » échouerait. À imposer à la création de la base de production.
- **Ordre des textes** : les comparaisons de textes portent `COLLATE "C"` (ordre des points de code, comme
  en mémoire). Le **tri** des listes suit `localeCompare('fr')` : collation ICU `defar_tri` (étape 2).
- **Fuseau de la session** : les tests règlent `SET TIME ZONE 'Pacific/Kiritimati'` pour prouver que rien
  n'en dépend ; les instants sont liés en `OffsetDateTime` UTC, `today` est calculé en Java.
- **`Json.lire` rend des valeurs immuables** (`Map` et `List` non modifiables) : copier avant de modifier.
- **Jackson 3** (`tools.jackson`) : c'est celui de Spring Boot 4 ; les nombres sont lus en `BigDecimal`
  sans retirer les zéros (`12.50` reste `12.50` ; `Nombres.ecrire` les retire pour l'affichage).
- **Maven hors ligne** (`-o`) : `test` passe, `verify` demande d'avoir déjà téléchargé le greffon jar.
- **Attributs calculés dans un filtre, un tri ou une recherche** : le moteur de référence les évalue en
  mémoire, la base ne les a pas. Le traducteur les refuse ; voir « points à trancher ».

## Points à trancher par les étapes suivantes

- `Modele` garde telles quelles (valeurs JSON immuables) les rubriques `features`, `screens`, `workflows`,
  `events`, `subscriptions`, `notifications`, `menu`, `roles`, `modules`, `elements` : à typer par l'étape
  qui les exécute. Les contraintes d'une entité (`Entite.contraintes`) sont aussi des objets JSON.
- Îlots : `validation`, `condition`, `computation`, `filter` sont posés (paquetage `ilots`) ; `approver` et
  `reaction` restent à l'étape processus.
- Filtre de l'API (`filter`) sur un attribut calculé : `400` ici, accepté par le moteur de référence.
- Égalité d'une colonne de texte et d'une colonne de relation (identifiant écrit dans un texte) : tenue pour
  fausse sauf si les deux sont vides ; en mémoire elle serait vraie si le texte est l'identifiant.

## Étape 2 — Données (terminée, sans le processus)

### Fait et vérifié (5 décembre 2026)

| Contrôle | Commande | Résultat |
|---|---|---|
| Tests du socle, base comprise | `DEFAR_TEST_JDBC_URL=… mvn -q -o -f cibles/spring-react/pom.xml clean verify` | sortie 0 ; 767 tests, 0 échec, 0 ignoré |
| Scénarios de gestion-salles sur l'application d'essai | `outils/essai-gestion-salles.sh` puis `npm run scenarios -- examples/gestion-salles --catalogue examples/catalogue --url http://127.0.0.1:18201` | 7 réussis sur 20 (liste ci-dessous) ; les 13 autres demandent le workflow |
| Comparaison différentielle avec le moteur de référence | `cibles/spring-react/outils/comparer-avec-reference.sh [--sans-construire] [--details]` | 3771 requêtes, 5 personas, 5 entités, aucun écart non expliqué |

Scénarios réussis : `saisie-controlee`, `double-reservation-refusee`, `creneaux-qui-se-suivent` (tenu à
l'écart), `chacun-ses-reservations`, `administration-des-salles`, `recherche-et-tri-des-salles`,
`annuaire-en-lecture`. Les 13 autres échouent sur une transition (`not-implemented` : « cette application
n'a pas de moteur de processus »), sur `_allowed.transitions`, une approbation, un événement ou une
notification : ils reviennent à l'étape processus.

Écarts expliqués de la comparaison (le script les classe ; tout autre écart le fait échouer) :
`_allowed.transitions` (225) et `_approval` (126), visibilité d'un enregistrement par son approbateur
désigné (69), partie à implémenter de workflow ou d'événement (1) : étape processus. Attribut calculé
(`duree`) dans un tri ou un filtre (20) : `400` ici, évalué en mémoire par la référence (point à trancher).

### Application d'essai

```sh
cibles/spring-react/outils/postgres-local.sh demarrer
cibles/spring-react/outils/essai-gestion-salles.sh            # construit, crée la base defar_gestion_salles, écoute sur 127.0.0.1:18201
cibles/spring-react/outils/arreter-port.sh 18201              # arrête ce qui écoute sur le port
```

`applications/gestion-salles/` est l'application fabriquée d'essai : un `pom.xml` qui dépend du socle et
ajoute aux sources les dossiers `implementations/spring-react/` de `reservations` et de `rh-socle`, le
modèle résolu et le jeu d'essai (`src/main/resources/defar/`, écrits par `outils/modeles-de-test.sh`).
Profil `essai` : authentification HTTP Basic (le nom d'utilisateur est un persona, par son nom ou son
identifiant de connexion ; le mot de passe est ignoré), schéma recréé et jeu d'essai chargé au démarrage,
routes `/api/essai/*`. Port (`DEFAR_ESSAI_PORT`) et base (`DEFAR_ESSAI_JDBC_URL`) se changent par
l'environnement.

### Correspondance avec le moteur de référence (étape 2)

| JavaScript | Java |
|---|---|
| `magasin.js` | `donnees.Magasin` (SQL paramétré, unité de travail par fil, suppression logique, `_ordre`), `donnees.Requete`, `donnees.Identifiants` |
| `moteur.js` : sessions, droits, `ouvrirSession`, `accesEntite` | `moteur.Session`, `moteur.Acces`, `moteur.Vue` |
| `moteur.js` : `creer`, `modifier`, `supprimer`, `valeursParDefaut`, `verifier` | `moteur.Ecriture`, `moteur.Validation` |
| `moteur.js` : `lire`, `lister`, relations, conditions d'écran | `moteur.Lecture`, `moteur.ParametresDeListe` |
| `moteur.js` : `reinitialiser`, jeu d'essai | `moteur.Chargement` |
| `probleme.js` | `moteur.Probleme` (RFC 9457) |
| `meta.js` | `api.Meta` (`defar-meta/1`) |
| `api.js` (routes) / `serveur.js` (HTTP) | `api.Routeur` / `api.ControleurApi` |
| `implementations/reference/*.js` | `ilots.*` : `@Ilot("<module>:rules.<nom>")` sur une classe qui implémente `IlotValidation`, `IlotCondition`, `IlotCalcul` ou `IlotFiltre` |
| workflow, approbations, événements, notifications, tâches | interface `moteur.Processus` ; `SansProcessus` par défaut (transitions `500 not-implemented`, listes vides) |

### Choix

- Le processus est derrière `moteur.Processus` : l'étape 3 fournit son bean, rien d'autre ne change.
- Identifiant d'un enregistrement créé : UUID aléatoire ; ceux du jeu d'essai sont déduits de leur clé
  (`Identifiants.deTexte`, même calcul que `identifiantDe` en JavaScript) pour que la comparaison les
  apparie. Le comparateur apparie les identifiants créés par la réponse `201`.
- Attributs calculés dans `sort`, `filter` ou `q` : refusés (`400`), aucune colonne n'existe. Voir
  « points à trancher ».
- Tri des listes : collation ICU `defar_tri` (ordre français, comme `localeCompare('fr')`), créée avec le
  schéma ; les comparaisons de filtres restent en `COLLATE "C"`.
- Pas de CORS (le client est servi par la même origine) ; le contrat ne le demande pas.
- Démarrage hors essai : le schéma n'est pas créé (les migrations viennent avec l'étape production).
- Restent à l'étape processus : `rh-socle:managerOf` (usage `approver`), les réactions, `awaitingDecision`.

### Pièges

- **Spring Boot 4** : les auto-configurations JDBC sont sous `org.springframework.boot.jdbc.autoconfigure` ;
  `SocleMoteurAutoConfiguration` s'ordonne après elles par `afterName`.
- **Nom des îlots** : `@Ilot` porte `@AliasFor(annotation = Component.class)` ; la référence de l'élément
  devient le nom du bean, et le balayage ne prend que `defar.ilots.*` annotés `@Ilot`.
- **MockMvc autonome** : un dépôt de fichier se simule avec `MockPart` (pas `MockMultipartFile`, invisible
  à `getParts()`), et une adresse avec `+` se passe par `URI.create` pour garder la requête brute.
- **`ss` absent** de l'environnement : `outils/arreter-port.sh` passe par `lsof`.
- **Scénarios par HTTP** : `npm run scenarios` demande `--catalogue examples/catalogue` pour gestion-salles.
- **Champ `key` du méta** : la référence l'écrit même `null` ; l'omettre est un écart.
- **Tri sur un attribut fichier** : la référence le trie comme vide ; ne pas suivre la relation.
