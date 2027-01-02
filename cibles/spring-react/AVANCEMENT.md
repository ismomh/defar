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
cibles/spring-react/outils/modeles-de-test.sh                 # régénère les modèles résolus (tests, applications d'essai)
cibles/spring-react/outils/essai-gestion-salles.sh            # application d'essai sur 127.0.0.1:18201
cibles/spring-react/outils/essai-suivi-achats.sh              # application d'essai sur 127.0.0.1:18202
cibles/spring-react/outils/essai-conges.sh                    # application d'essai sur 127.0.0.1:18203 (pilote congés)
cibles/spring-react/outils/comparer-avec-reference.sh         # comparaison différentielle avec le moteur de référence
cibles/spring-react/outils/comparer-avec-reference.sh --projet conges   # idem sur conges (ou suivi-achats)
node cibles/spring-react/fabriquer.js examples/gestion-salles -c examples/catalogue --essai --construire --demarrer --port 18201
cibles/spring-react/outils/keycloak-local.sh demarrer          # Keycloak 26 en mode dev sur 127.0.0.1:18280 (sans Docker)
node cibles/spring-react/outils/parcours-keycloak.mjs          # gestion-salles en production contre ce Keycloak
node cibles/spring-react/outils/renommages-bout-en-bout.mjs   # migrations V1 à V5 avec un renommage accepté (base neuve)
node cibles/spring-react/fabriquer.js examples/gestion-salles -c examples/catalogue --image   # + image OCI (Jib, sans Docker)
node cibles/spring-react/outils/inspecter-image.mjs build/gestion-salles/target/gestion-salles-image.tar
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
| Projet Maven : parent `defar:defar-spring-react`, module `defar:defar-socle`, Spring Boot 4.2.1 (depuis le 22 décembre 2026, pour Tomcat 11.0.30 : faille GHSA-hjgg-fgrg-v37h vue par l'audit), Java 21 | `pom.xml`, `socle/pom.xml`, `.mvn/jvm.config` (console en UTF-8) |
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
- Îlots : tous les usages sont posés (`validation`, `condition`, `computation`, `filter`, `approver`,
  réaction, API `custom`).
- ~~**Attribut calculé dans un filtre ou un tri**~~ (réglé à l'étape 4 par un repli en mémoire borné) : `400` ici,
  évalué en mémoire par la référence. C'est la cause des 3 scénarios de suivi-achats en échec
  (`disponible`, `tauxEngagement` de `budget:LigneBudgetaire`). Deux voies : traduire l'expression calculée
  en SQL (sous-requête agrégée pour `reduce`/`filter` sur une relation), ou repli en mémoire borné.
- Annuaire en production : `roleMembers` et les destinataires par rôle ne connaissent que les utilisateurs
  rattachés à un rôle par la configuration ou déjà vus (étape production, OIDC).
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
| workflow, approbations, événements, notifications, tâches | interface `moteur.Processus` ; mise en œuvre à l'étape 3 (`processus.MoteurDeProcessus`) |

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

## Étape 3 — Processus (terminée)

### Fait et vérifié (5 décembre 2026)

| Contrôle | Commande | Résultat |
|---|---|---|
| Tests du socle, base comprise | `DEFAR_TEST_JDBC_URL=… mvn -o -f cibles/spring-react/pom.xml clean verify` | sortie 0 ; 777 tests, 0 échec, 0 ignoré (dont `api.ProcessusTest`, 10) |
| Scénarios de gestion-salles | `outils/essai-gestion-salles.sh` puis `node bin/scenarios.js examples/gestion-salles -c examples/catalogue --url http://127.0.0.1:18201` | **20 réussis sur 20** |
| Scénarios de suivi-achats | `outils/essai-suivi-achats.sh` puis `node bin/scenarios.js examples/suivi-achats -c examples/catalogue --url http://127.0.0.1:18202` | **38 réussis sur 41** (référence : 41 sur 41) |
| Comparaison différentielle, processus compris | `outils/comparer-avec-reference.sh` | 4161 requêtes, aucun écart non expliqué ; seul reste l'écart expliqué « attribut calculé dans un filtre ou un tri » (20) |

Échecs de suivi-achats, tous sur un attribut calculé dans une liste (point à trancher plus haut) :
`budget:depassement-signale` (étape 1), `budget:gestion-du-budget` (étape 18),
`budget:tableau-de-bord-budget` (étape 1). Les étapes qui suivent ces listes ne sont donc pas vérifiées
sur l'application (notification de dépassement comprise).

La comparaison (`comparerLeProcessus` dans `outils/comparer-reference.mjs`) joue en plus, sur les deux
serveurs : transitions (refus compris, corps mal formés), circuit d'approbation de bout en bout, tâches,
horloge et relances, notifications (`read`, `count`), journaux d'essai des événements et des échecs, API
déclarées. Les identifiants propres à chaque serveur (tâches, notifications, événements) sont appariés par
position.

### Correspondance avec le moteur de référence (étape 3)

| JavaScript | Java |
|---|---|
| `workflow.js` | `processus.MoteurDeWorkflow` (+ `Workflows` : modèle typé, `Approbation`/`Approbations` : circuits et leur dépôt SQL) |
| `evenements.js` | `processus.Evenements` (émission, cycle de vie, livraison, réactions, `callApi`, échecs) |
| notifications (`evenements.js`, `api.js`) | `processus.Notifications` |
| routes de processus de `api.js` | `api.Routeur` → `moteur.Processus` (façade `processus.MoteurDeProcessus`) ; API déclarées : `modele.ApiDeclaree` |
| `implementations/reference/*.js` (approver, réaction, API) | `IlotApprobateur`, `IlotReaction` (`ContexteReaction`), `IlotApi` (`ContexteApi`), écritures par `DonneesEnEcriture` |

Îlots Java écrits : `rh-socle:rules.managerOf`, `reservations:subscriptions.liberer-salles-agent-parti`,
et pour suivi-achats `achats:api.solder-demande`, `achats:entities.DemandeAchat.attributes.joursOuvresAvantBesoin`,
`achats:roles.responsable.DemandeAchat`, `achats:rules.lignesSansDoublon`, `budget:subscriptions.engager-budget`.

### Choix

- `Moteur` reçoit une fabrique `Function<Moteur, Processus>` (`MoteurDeProcessus::new`) : le processus a
  besoin du moteur et inversement ; `SansProcessus` a disparu.
- Une transaction par événement livré (`… WHERE NOT livre ORDER BY rang LIMIT 1 FOR UPDATE SKIP LOCKED`),
  chaque réaction derrière `Magasin.pointDeReprise` (transaction `NESTED`) ; une garde par fil empêche une
  livraison imbriquée. Limite de 500 événements par livraison, comme la référence.
- Recherche d'un approbateur dans les étapes `jsonb` par `etapes @> CAST(? AS jsonb)` (évite l'opérateur
  `?` de PostgreSQL, que JDBC prend pour un paramètre).
- Charge des événements en `json` (garde l'ordre des clés, que la comparaison voit) ; enregistrement en
  `text` dans `defar_evenement` et `defar_notification`.
- Les écritures d'une API `custom` sont suivies de la livraison des événements (la référence ne livre pas
  à cet endroit : écart sans effet sur les scénarios, signalé).
- Production : `ReprisePeriodique` (hors profil `essai`) traite échéances et événements en attente.
- Application d'essai suivi-achats : `applications/suivi-achats` (port 18202, base `defar_suivi_achats`).

### Pièges

- **Exemples modifiés** : relancer `outils/modeles-de-test.sh` dès qu'un exemple change (libellés accentués
  ajoutés depuis l'étape 2 : sans régénération, la comparaison montre 64 écarts de libellés).
- **Clés étrangères différées** : vérifiées au `COMMIT`, pas au point de reprise d'une réaction ; une
  réaction qui laisse une référence cassée fait échouer la transaction de l'événement entière.
- **Formats français** : `NumberFormat` à 3 décimales au plus, `HALF_UP`, espace fine insécable U+202F ;
  `FormatStyle.SHORT` donne « 11/01/2027 09:00 », comme `Intl` de Node.
- **Suppression d'un agent** : `A005` est demandeur de réservations (refus `409 in-use`) ; les tests de
  cycle de vie créent un agent sans réservation.
- **`_allowed.transitions`** : les attendus écrits à l'étape 2 (liste vide) sont faux depuis le processus.

## Étape 4 — Production et assemblage (terminée)

### Fait et vérifié (5 décembre 2026)

| Contrôle | Commande | Résultat |
|---|---|---|
| Tests du socle, base comprise | `DEFAR_TEST_JDBC_URL=… mvn -q -f cibles/spring-react/pom.xml clean verify` | sortie 0 en 16 s ; 807 tests, 0 échec, 0 ignoré |
| gestion-salles depuis `build/` vide | `node cibles/spring-react/fabriquer.js examples/gestion-salles -c examples/catalogue --essai --construire --demarrer --port 18201` puis `npm run scenarios -- … --url http://127.0.0.1:18201` | assemblage 0,5 s (15 s la première fois, socle installé), construction 3,0 s, démarrage 2,7 s ; **20/20** en 3,5 s |
| suivi-achats depuis `build/` vide | même commande, port 18202 | 0,5 s, 2,5 s, 2,4 s ; **41/41** en 9,9 s (38/41 à l'étape 3) |
| Conditionnement `war` | `fabriquer.js … --packaging war --essai --construire --demarrer --port 18206` | `gestion-salles.war` lancé par `java -jar` ; 20/20 |
| Comparaison différentielle | `outils/comparer-avec-reference.sh` | 4161 requêtes, aucun écart non expliqué (l'écart « attribut calculé » a disparu) ; 25 s |
| Production, base migrée par Flyway | fabrication sans `--essai`, base neuve `defar_gs_prod`, jetons RS256 signés par une clé de test, JWKS `file:`, ports 18203/18208 | V1 appliquée, « Base conforme », démarrage 3,2 s ; journaux JSON (ECS) ; `401` sans jeton et émetteur étranger ; G001 crée un `TypeSalle` (`201`), A002 le lit (`200`) et ne peut ni en créer (`403`) ni lire `rh-socle:Agent` (`403`) ; `/api/essai/**` absent (`404`) ; santé `UP` sur 18208 seulement ; CSP et en-têtes présents |
| Migration suivante | modèle copié en 0.2.0 avec `TypeSalle.couleur`, refabriqué dans le même dossier | `V2__version_0_2_0.sql` (1 instruction), appliquée au démarrage sur la base de V1, données gardées, `couleur` modifiable |
| Refus au démarrage | base dérivée (type de colonne changé) ; base vide avec Flyway coupé | sortie 1 avec la liste des écarts (1, puis 12) |
| Garde du mode essai | `DEFAR_OIDC_ISSUER=… java -jar … --spring.profiles.active=essai` | sortie 1 : « Le profil « essai » refuse de démarrer… » |
| Deux instances, arrêt | seconde instance sur la même base (18204/18205, reprise toutes les 2 s) ; `SIGTERM` | les deux démarrent ; « Graceful shutdown complete », arrêt en 1,2 s |

### Ce qui a été ajouté

- `securite/` : serveur de ressources OIDC (`DecodeurDeJetons` : émetteur découvert, `jwk-set-uri`, JWKS
  `file:`/`classpath:`), `IdentiteDuJeton` (revendications du modèle, `preferred_username`, `roles`,
  `realm_access.roles`), `ConversionDuJeton`, `AuthentificationOidc` (inscrit l'utilisateur dans l'annuaire),
  `ReponsesDeSecurite` (`401` RFC 9457 avec la raison), CORS, en-têtes, `GardeDuModeEssai`.
- `donnees/Schema` (schéma en objets, depuis le modèle) ; `SchemaSql` n'en est plus que le rendu.
- `migrations/` : `Migration` (initiale, suivante avec « À DÉCIDER »), `VerificationDeLaBase`,
  `VerificationAuDemarrage`, `OutilMigrations`.
- Fichiers : `StockageFichiers` (base ou disque), `ReglagesFichiers`, `413` au-delà de la taille admise.
- `ReprisePeriodique` sous verrou consultatif, arrêt attendu ; `InterfaceWeb` (client à la racine, repli
  sur `index.html`) ; repli en mémoire des filtres et tris sur attribut calculé (`Lecture`, 10 000 au plus).
- `gabarit/`, `cible.js`, `fabriquer.js` ; documentation : `docs/cibles/spring-react.md`.

### Choix

- Profil `essai` = mode essai ; tout autre profil est la production (pas de profil `prod` à activer).
- Flyway coupé à l'essai par un `EnvironmentPostProcessor` (`essai.ReglagesDuModeEssai`, source de plus
  basse priorité) : le schéma d'essai est recréé à chaque démarrage, comme avant.
- La vérification au démarrage compare la base au schéma du modèle, pas à l'historique Flyway : elle
  attrape aussi une décision « À DÉCIDER » oubliée ou une base modifiée à la main.
- L'historique des migrations garde le modèle résolu de chaque version (`V<n>.modele.json`) : la suivante
  se calcule sans base.
- Le jeton identifie ; le modèle autorise. Les rôles du jeton hors de l'application sont ignorés.
- `defar_fichier.contenu` devient facultatif (stockage sur disque).

### Pièges

- **`#---` dans `application.properties`** casse `spring.main.banner-mode` des documents suivants :
  journaux JSON mis dans le document principal, remis en texte par `application-essai.properties`.
- **Description d'une `OAuth2Error` non ASCII** : Spring la remplace par « Invalid token ». D'où
  `IdentiteIllisible` (description ASCII, message français) et la recherche de la cause dans `401`.
- **Attribut calculé dans un filtre nommé** (`{"rule":"enDepassement"}`) : la détection statique ne suffit
  pas ; `TraducteurFiltres` signale l'attribut calculé (`ErreurFiltre.surAttributCalcule()`) et `Lecture`
  bascule en mémoire.
- Boot 4 : `EnvironmentPostProcessor` est `org.springframework.boot.EnvironmentPostProcessor` ;
  `AutoConfigureMockMvc` dans `org.springframework.boot.webmvc.test.autoconfigure` ; démarreur
  `spring-boot-starter-security-oauth2-resource-server`.
- Le port de gestion répond sur le port principal par l'interface web (`/actuator/health` y rend
  `index.html`, pas la santé).

### Non fait

- ~~Pas d'`openapi.json`~~ : produit par le socle depuis le modèle (`api.OpenApi`, voir « Écarts du contrat tranchés »).
- ~~Annuaire non persistant~~ : rangé dans `defar_utilisateur` (voir « Annuaire persistant », 7 décembre 2026).
- Non éprouvés : ~~vrai Keycloak~~, ~~image~~ (image OCI par Jib, voir « Conditionnement », 7 décembre 2026 ;
  `docker load` et `docker compose up` restent non éprouvés, pas de moteur de conteneurs ici), ~~CSP dans un
  navigateur avec le client web~~ (voir « OIDC contre un vrai Keycloak »).

## Compléments du contrat demandés par le client web (5 décembre 2026)

- `GET /api/essai/horloge` → `{ instant, frozen }` ; `POST /api/essai/horloge` rend aussi `frozen` (`Routeur.horloge()`, `Moteur.horlogeFigee()`).
- `_allowed.unavailable` : motif de chaque transition non permise (`state`, `approval`, `forbidden`, `condition`), mêmes contrôles et même ordre que `declencher` ; la garde n'est évaluée que pour qui a le droit (`MoteurDeWorkflow.transitionsPermises` / `indisponibilite`, `Processus.transitionsPermises`).
- `POST …/transitions/{t}/validate` : validation à blanc dans `Magasin.essayer` (transaction annulée, rien livré) ; `422` → `{ errors }`, autres refus inchangés (`Processus.verifierTransition`).
- Tests : `ProcessusTest` (motifs, validation à blanc), `RouteurTest` (horloge, `_allowed` complet, page 1). Contrôles de la fabrique : la famille `reference` compare `_allowed` (donc `unavailable`) et `GET /api/essai/horloge` ; la famille `transitions` vérifie que chaque motif annonce le refus obtenu.

## Écarts du contrat tranchés (5 décembre 2026)

Mêmes décisions que le moteur de référence (`docs/execution.md`, fin) :

- `GET /api/openapi.json` : document OpenAPI 3.1 vu par l'utilisateur (`api.OpenApi`, portage de
  `src/execution/openapi.js`, entrée : `Meta.application` et les API déclarées ouvertes). Le document du
  socle est comparé à celui de la référence pour chaque persona (`EcartsDuContratTest`, ressources
  `defar/gestion-salles/openapi/*.json` produites par `outils/modeles-de-test.sh`) et par la comparaison
  différentielle. `cible.js` ne joint plus d'`openapi.json` du projet.
- Écriture : `403 attribute-not-writable` avant toute erreur de validation ; erreurs `format` rendues avec les
  autres ; erreurs des lignes d'une composition rendues avec celles du parent (`Ecriture.ensemble`).
- Modification ou suppression sans aucun droit sur l'entité : `403` même pour un identifiant inconnu.
- Tâches : `reject` (`null`) et `late` (`false`) toujours présents ; `/api/meta/public` : `trial: false` hors essai.
- Refus `409` hors état de départ : l'état n'est nommé que pour qui lit l'attribut d'état.
- `precision` contrôlée (`Validation`, code `format`).
- Tests : `EcartsDuContratTest` (9), `SecuriteProductionTest` (OpenAPI en production, `trial` à `false`) ;
  `RouteurTest.uneCreationInvalideRendToutesSesErreursEtNEcritRien` adapté (la référence inconnue est
  maintenant rendue avec les erreurs `format`). Modèle de test suivi-achats ajouté (`SocleDeTest.suiviAchats`).
- Vérifié : `mvn -B -q install` (819 tests, 0 échec, 0 ignoré) ; `outils/comparer-avec-reference.sh`
  (4167 requêtes, aucun écart non expliqué).

## Texte d'affichage calculé et données propres du jeu d'essai (6 décembre 2026)

- `Moteur.affichage` sert un `display` qui désigne un attribut calculé (calcul sans filtre de droits, repli sur « libellé + fin de l'identifiant » en cas d'échec ou de calcul qui se cite lui-même), comme le moteur de référence ; une relation ou un fichier retombe sur le texte par défaut. Le tri sur une relation dont la cible a un affichage calculé passe en mémoire (`Lecture.calcule`). Test : `api.AffichageCalculeTest` (gestion-salles retouché). ~~La recherche simple par défaut ignore toujours un affichage calculé~~ : traité, en SQL (voir « Recherche simple sur un affichage calculé, en SQL », 7 décembre 2026).
- Les données propres de `trial.json` (`data`) arrivent par `essai.json` (résolution) : aucun code du socle n'a changé. Vérifié par `npm run fabriquer -- examples/conges --catalogue examples/catalogue --cible spring-react` (rang 3 : 20 scénarios sur 20, dont ceux de la DRH Khady Sarr déclarée dans le jeu d'essai du projet).

## Agrégats et clé métier de type date (6 décembre 2026)

Conception : `docs/conception-agregats.md` ; référence : `docs/cibles/spring-react.md`, « Agrégats » et « Clés métier ».

- `GET /api/data/{module}/{Entité}/aggregate` : `moteur.Agregation` (analyse, refus dans l'ordre de la
  référence, « lisible partout », calcul SQL ou en mémoire, tri et limite, colonnes et libellés),
  `donnees.Magasin.grouper` (`GROUP BY` paramétré par position), `moteur.Lecture.candidats` / `vues`
  (visibilité, filtre traduit et repli en mémoire partagés avec les listes), route dans `api.Routeur`
  (`exigerAcces` avant la lecture des paramètres, pour rendre `403` avant un `400` comme la référence).
- `api.Meta` retire les composants agrégés non calculables ; `api.OpenApi` décrit `…/aggregate`
  (`EcartsDuContratTest` inchangé et vert).
- `moteur.Cles` : forme canonique des clés (`text`, `integer`, `date`), utilisée par `Chargement`
  (identifiant déterministe, recherche par clé), `processus.Evenements` et `POST /api/essai/resoudre`.
- Tests : `moteur.VecteursAgregatsTest` (25 vecteurs × SQL et mémoire forcée, un schéma par vecteur ;
  modèle produit par `outils/modeles-de-test.sh` depuis `tests/vecteurs/modele-agregats.js`),
  `api.AgregatsTest` (7). Modèle de test `conges` ajouté (`Modeles.conges()`).
- Écart assumé avec la conception : tri et limite des groupes **en Java** après le `GROUP BY` (même
  comparateur que la référence, indépendant de la collation de la base), au lieu d'`ORDER BY` et `LIMIT`
  en SQL avec `COUNT(*) OVER ()`.
- Pièges : les cartes lues par `Json` sont immuables (les tests substituent le fuseau dans le texte) ; une
  ligne insérée par un test doit porter `_version` ; un 403 « aucun accès » doit précéder l'analyse.
- Vérifié : `mvn -B -q install` (853 tests, 0 échec) ; `npm run fabriquer` des trois applications, rangs 0 à 5
  verts (conges : famille `agregats` 66/66) ; `outils/comparer-avec-reference.sh` (4557 requêtes, agrégats
  compris, aucun écart non expliqué).

### Relecture de sécurité des agrégats (6 décembre 2026)

Trou corrigé : un chemin à travers une relation (`fournisseur.evaluation`) n'était contrôlé que sur son
premier membre ; Mariama (`suivi-achats`) lisait l'évaluation interne des fournisseurs par
`group=fournisseur&measure=max:fournisseur.evaluation`, et par `fields=` dans une liste, sur les deux socles.
`Moteur.suiteIllisible` (portage de `suiteIllisible` de la référence) contrôle chaque entité traversée, pour
les agrégats (partout) et pour les filtres, tris et `fields` des listes. Vérifié : `mvn -B -q install` avec la
base, 854 tests, 0 échec (dont `AgregatsTest.cheminsATraversLesRelations`) ; `comparer-avec-reference.sh`,
4917 requêtes (chemins à travers les relations ajoutés), aucun écart ; `fabriquer` conges en spring-react,
rangs 0 à 5 verts.

## Calendrier et assistant côté serveur (7 décembre 2026)

Conception : `docs/conception-calendrier-assistant.md` ; contrat : `docs/contrat-api.md` (« Création suivie
d'une transition », « Valeurs par défaut », « Validation d'une étape », « Conditions d'affichage »,
« Calendrier ») et `docs/execution.md` (« Écran d'un enregistrement ») ; référence : commit 4fc55d2.

- **Création suivie d'une transition** (`POST …?transition=t`, `validate?transition=t`) :
  `Ecriture.creer`/`verifier` → `creerPuisDeclencher` dans une seule transaction (rien d'écrit si la
  transition est refusée), `Processus.estTransition` / `declencherALaCreation` (transition inconnue 400 avant
  les droits, état initial hors `from` 409, transition soumise à approbation 403) implémentés par
  `MoteurDeWorkflow` (`Workflows.Workflow.initial` ajouté). Une transition sur un enregistrement existant
  (`validate` avec `id`) : 400. Réponse : l'enregistrement présenté, ou `{ id }` s'il n'est plus visible.
- **`_allowed` des valeurs par défaut** : `{ create, transitions, unavailable }` (transitions depuis l'état
  initial, gardes non évaluées) par `Processus.transitionsALaCreation`.
- **Validation d'une étape** (`POST /api/screens/{m}/{écran}/validate?step=n`, `Ecriture.validerEtape`) :
  membres de chaque étape par `moteur.Ecrans.etapesDeLAssistant` (contenu filtré par les rôles), membres
  cités par chaque erreur portés par `Validation.ErreurCitee` (sous-classe de carte, champ `transient` : le
  JSON ne change pas ; calculés remplacés par leurs dépendances, `null` pour une règle à implémenter ou un
  appel), erreurs des étapes ≤ n plus celles sans étape à la dernière.
- **Conditions d'affichage avec les lignes en cours** : `Lecture.conditions` construit un brouillon **en
  mémoire** (valeurs par défaut, valeurs reçues converties, lignes de composition en vues filles) au lieu
  d'un essai en base : aucune contrainte d'unicité ni CHECK ne peut échouer. Un `id` présent mais vide : 404.
- **Calendrier** : `moteur.Ecrans` (filtrage déplacé de `api.Meta`) retire de `/api/meta/app` un
  `calendar` que l'utilisateur ne pourrait pas remplir (`Agregation.placable` : début et fin lisibles
  partout, couloir lisible par la règle de liste, `suiteIllisible`). La fenêtre arrive par la liste : les
  filtres de `tests/vecteurs/calendrier.json` restent traduisibles et se lisent dans le fuseau
  (`expressions.VecteursCalendrierTest`, 12 tests).
- Rang des écrans (`MoteurDeWorkflow.rang`) : assistant 2, autres modèles 4 (une tâche s'ouvre dans la fiche).
- `api.OpenApi` : paramètre `transition`, schémas `PermissionsCreation` et `ErreursEtape`, chemins de
  validation d'étape des assistants.
- Reports de la relecture dotnet dans les deux moteurs : doublons d'une plusieurs-plusieurs retirés, `page`
  et `size` tronqués (valeur non finie = défaut, `Lecture.nombre` partagé avec le routeur), chemin `fields`
  menant à plusieurs enregistrements omis.
- `outils/comparer-reference.mjs` (partagé avec dotnet-react) : sondes de pagination (`0.5`, `3.9`,
  `1e400`, `-0`), `fields` vers plusieurs enregistrements, et `comparerLaCreationSuivieDUneTransition`
  (valeurs par défaut de quatre personas, création suivie de transitions permises, vides, inconnues, gardées,
  soumises à approbation, invalides ; `validate?transition` ; étapes sur un écran qui n'est pas un assistant,
  inconnu ou fermé), seulement sans `--sans-processus`. dotnet-react y verra des écarts tant qu'il n'a pas
  rattrapé ce portage.
- Tests : `api.EcransModelesTest` (15, portage de `tests/execution-ecrans-modeles.test.js` sur suivi-achats et
  gestion-salles), `expressions.VecteursCalendrierTest` (12), `RouteurTest` complété ; modèles de test
  régénérés (`outils/modeles-de-test.sh`).
- Pièges : sur suivi-achats, sans îlot pour `rh-socle:managerOf` le visa n'a pas d'approbateur
  (`onNoApprover: skip`) et une demande soumise passe directement à `APPROUVEE` ; sans îlot pour
  `joursOuvresAvantBesoin`, la garde `achats:soumissible` refuse la soumission (409).
- Vérifié : `mvn -q -o test` avec la base, 891 tests, 0 échec ; scénarios contre le serveur Java
  (`outils/essai-<app>.sh` puis `npm run scenarios -- examples/<app> --catalogue examples/catalogue --url …`) :
  gestion-salles 22/22, suivi-achats 45/45, conges 26/26 ; `outils/comparer-avec-reference.sh`, 4973 requêtes,
  aucun écart ; `npm run fabriquer` des trois applications, rangs 0 à 5 verts (familles calendriers et
  assistants comprises).

### Relecture adverse du calendrier et de l'assistant (7 décembre 2026)

Sondes en boîte noire envoyées aux deux moteurs (référence et serveur Java d'essai) : 79 sur l'assistant et
ses conditions (étapes 1 à 4 × corps hostiles, `step` répété, en chiffres arabes-indiens, énorme, à blancs ;
`id` vide, `0`, `false` ; lignes mal formées), 72 sur le planning (fenêtres des cinq personas, bornes d'instant
sous douze formes) et 13 règles appelées par le filtre d'une liste. Écarts trouvés, prouvés par un test qui
échouait, corrigés (`api.RelectureCalendrierTest`, 4 tests) :

- **Règle inconnue dans le filtre d'une liste ou d'un agrégat** (`{"rule":"reservations:inconnue"}`, adresse
  forgée du calendrier) : `500` avec la pile Java dans la réponse ; désormais `400` comme la référence
  (`TraducteurFiltres`).
- **Composition mal formée à la modification** (`PATCH … {"lignes":"x"}`, le corps d'un assistant ouvert sur
  un enregistrement existant) : `400` « se renseigne depuis » (traitée comme le côté non porteur d'une
  relation) au lieu de `422` `format` (`Ecriture.modifier`). Cette sonde de `comparerLAssistantDesAchats`
  n'avait jamais tourné contre Java : `comparer-avec-reference.sh` ne lance que gestion-salles.
- Côté référence (même relecture) : une règle à implémenter qui n'est pas un filtre (validation,
  approbateurs) était acceptée dans un filtre de liste, évaluée par son comportement d'essai ; elle est
  refusée (`400`) comme ici. `currentUser` sans `field` : même message que le socle.
- `outils/comparer-reference.mjs` : 18 sondes de règles dans le filtre d'une liste et d'un agrégat
  (gestion-salles). dotnet-react y verra des écarts tant qu'il n'a pas fait le même contrôle.
- Vérifié : `mvn -o package` avec la base, 901 tests (ceux du chantier OIDC mené en parallèle compris), 0 échec ;
  scénarios contre le serveur Java : gestion-salles
  22/22, suivi-achats 45/45, conges 26/26 ; comparaison avec la référence sur gestion-salles : 4991 requêtes,
  aucun écart non expliqué.
- Reste : la comparaison sur suivi-achats n'est pas outillée (les identifiants des lignes de composition,
  aléatoires ici, ne sont pas appariés : environ 400 écarts de bruit) ; hors ce bruit, un seul écart, corrigé
  ci-dessus.

## OIDC contre un vrai Keycloak (7 décembre 2026)

Keycloak 26.8.2 (`org.keycloak:keycloak-quarkus-dist`, dernière version publiée sur Maven Central, zip
contrôlé par son SHA-1), déplié dans `~/.cache/defar/keycloak`, lancé par `kc.sh start-dev` (HTTP sur
127.0.0.1:18280, H2 intégrée). Référence : `docs/cibles/spring-react.md`, « Sécurité » et « Keycloak ».

### Fait et vérifié

| Contrôle | Commande | Résultat |
|---|---|---|
| Keycloak local | `outils/keycloak-local.sh demarrer` puis `etat`, `arreter`, `demarrer` | téléchargement 7,5 s (174 Mo), premier démarrage 33 s, suivants 14 s ; arrêt 2,6 s, plus aucun processus |
| Parcours de production, gestion-salles | `node cibles/spring-react/outils/parcours-keycloak.mjs` | royaume importé, fabrication sans `--essai` et construction 5 à 12 s, base neuve, démarrage 5,5 s ; **42 contrôles, 0 écart**, 28 s (dont l'attente de l'expiration) |
| Même parcours, conges | `node cibles/spring-react/outils/parcours-keycloak.mjs examples/conges --port 18212` | contrôles génériques : **36, 0 écart** |
| Client web dans Chromium | script Playwright hors dépôt (`chromium.launch()`) contre l'application laissée par `parcours-keycloak.mjs --garder` | connexion par la page de Keycloak (PKCE S256, client `gestion-salles-web`, portée `openid profile`), retour, `meta/app`, `meta/session`, liste des types de salle (200, jeton porteur) ; renouvellement silencieux par cadre caché ; déconnexion (Keycloak redemande le mot de passe) ; **0 erreur, 0 violation de CSP** en console |
| Tests du socle, base comprise | `DEFAR_TEST_JDBC_URL=… mvn -q -f cibles/spring-react/pom.xml clean verify` | sortie 0 en 52 s ; **901 tests, 0 échec, 0 ignoré** |
| Scénarios contre le serveur Java (essai) | `outils/essai-<app>.sh` puis `npm run scenarios -- examples/<app> --catalogue examples/catalogue --url …` | gestion-salles **22/22**, suivi-achats **45/45**, conges **26/26** |

Le parcours (`parcours-keycloak.mjs`, sortie 1 au premier écart) vérifie : `/api/meta/public` (mode `oidc`,
émetteur, client web, `trial: false`) ; CSP et `X-Frame-Options` de la racine et de `/oidc/retour` ;
métadonnées RFC 9728 ; PKCE S256 annoncé ; `401` sans jeton, jeton illisible, jeton aux rôles ajoutés après
signature, même royaume par `http://localhost:18280` (même clé, **autre émetteur**), royaume `master`
(autre clé), client sans l'audience, compte de service (pas d'identifiant de connexion), jeton de 5 s
**expiré** (tolérance réglée à 2 s) — chaque fois avec la raison attendue ; pour chaque persona,
`preferred_username` = son login et la session porte exactement ses rôles du modèle (Awa porte aussi
`administrateur`, ignoré) ; l'intrus (`administrateur`, un rôle de module) est authentifié sans aucun rôle,
sans menu, `403` partout ; `/api/essai/**` en `404` avec un jeton valide ; gestion-salles : Fatou crée un
type de salle (`201`, `createdBy` A003), Moussa le lit (`_allowed.update` faux) mais ne crée pas (`403`) ni ne
lit `rh-socle:Agent` (`403`), Fatou le lit (`200`).

### Corrigé dans le socle (`securite/`)

- **Renouvellement silencieux bloqué** (vu dans Chromium) : le cadre caché d'`oidc-client-ts` revient sur
  `/oidc/retour` de l'application ; la CSP n'admettait que l'émetteur en `frame-src` et interdisait tout
  encadrement (`frame-ancestors 'none'`, `X-Frame-Options: DENY`). Désormais `frame-src 'self' <émetteur>`, et
  `/oidc/retour` (lui seul) encadrable par l'application (`frame-ancestors 'self'`, `SAMEORIGIN`) ; les autres
  pages restent `DENY`. En-têtes écrits par `SecuriteAutoConfiguration.EntetesDeCadres`.
- **Raisons des `401` en français** (`ReponsesDeSecurite.enFrancais`) : « jeton expiré », « émetteur
  inattendu », « audience inattendue », « signature invalide ou clé inconnue de l'émetteur », « jeton
  illisible »… au lieu de « An error occurred while attempting to decode the Jwt: … ».
- **Tolérance d'horloge réglable** : `defar.oidc.tolerance` / `DEFAR_OIDC_TOLERANCE` (60 s par défaut, comme
  Spring) ; `DecodeurDeJetons` garde les autres validateurs par défaut de Spring (type, empreinte de
  certificat).
- **Métadonnées de la ressource protégée** (RFC 9728, annoncées par `WWW-Authenticate` par Spring Security 7) :
  elles nomment maintenant l'émetteur (`authorization_servers`) et l'application (`resource_name`).
- Avertissement au démarrage si `DEFAR_OIDC_CLIENT_ID` manque (l'interface web ne pourrait pas se connecter).
- Le serveur publiait déjà pour le client tout ce qu'il lui faut (`auth: { mode, issuer, clientId, scope }`) :
  rien à ajouter.
- Tests : `SecuriteProductionTest` (+4 : raisons des refus, tolérance, cadres, métadonnées),
  `DecodeurDeJetonsTest` (3 : tolérance, audience) ; `JetonsDeTest` délivre un jeton expiré avant son
  expiration (le test « jeton expiré » passait jusque-là pour une autre raison : `iat` après `exp`, jeton
  illisible).

### Outils

- `outils/keycloak-local.sh demarrer [royaume.json…] | importer <royaume.json>… | arreter | etat` :
  téléchargement et contrôle de la distribution, mode dev, import par l'API d'administration (un royaume du
  même nom est d'abord supprimé).
- `outils/royaume-keycloak.mjs <projet> | --resolu <dossier>` : royaume depuis le modèle résolu (rôles,
  client confidentiel et client web, personas) ; `--essais-securite` ajoute l'intrus, un client aux jetons de
  5 s et un client sans audience.
- `outils/parcours-keycloak.mjs [<projet>] [--port] [--sans-construire] [--garder]` : décrit plus haut ;
  fabrique dans `build/keycloak/<application>`, base `defar_<application>_keycloak` recréée.

### Choix

- Nom d'utilisateur Keycloak = clé du persona (`fatou`), identifiant de connexion dans l'attribut `login`
  rendu en `preferred_username` : Keycloak range les noms d'utilisateur en minuscules et `A003` deviendrait
  `a003`, qui ne correspond à aucun matricule.
- Portées clientes du royaume écrites en entier (celles de Keycloak 26, `profile` modifiée) : seul moyen
  sûr de remplacer la source de `preferred_username` (voir Pièges).
- Clients sans « full scope allowed » (déprécié par Keycloak 26) : les rôles du royaume leur sont ouverts
  par `scopeMappings`.
- Grant « password » seulement sur le client confidentiel du royaume d'essai, pour le parcours ; le client
  web n'a que le code d'autorisation avec PKCE.
- Un jeton « d'un autre émetteur » vraiment signé par la même clé s'obtient en appelant Keycloak par
  `localhost` (le mode dev déduit l'émetteur de l'adresse appelée) : il éprouve le contrôle de `iss` après la
  signature.

### Pièges

- Keycloak range les noms d'utilisateur en **minuscules**.
- Un mappeur de client et un mappeur de portée de même priorité sur la même revendication : celui de la
  portée passe après et l'emporte (`ProtocolMapperUtils` trie par priorité seulement). Retirer `profile` des
  portées d'un client fait refuser `scope=openid profile` (`invalid_scope`).
- Keycloak 24+ : un attribut d'utilisateur hors du **profil d'utilisateur** déclaré n'est pas géré ; le
  royaume déclare donc `login`, et chaque utilisateur a prénom, nom et courriel, requis par le profil par
  défaut (précaution tirée de la documentation de Keycloak, non éprouvée en l'enlevant).
- Retour `http://127.0.0.1` admis sur tout port (RFC 8252), mais l'appel CORS au point de jetons exige
  l'origine exacte dans les origines web du client.
- Tolérance de 60 s par défaut : un jeton de 5 s reste accepté une minute ; le parcours règle 2 s.
- `JAVA_TOOL_OPTIONS` de l'environnement pose un mandataire HTTPS ; 127.0.0.1 et localhost en sont exclus
  (rien à faire pour Keycloak local).
- `/api/essai/**` sans jeton répond `401` (tout `/api/**` exige un jeton), `404` avec un jeton : voulu.

### Non fait

- Keycloak en HTTPS, derrière un mandataire, avec un nom d'hôte fixe (`--hostname`) : seul le mode dev en
  HTTP a été éprouvé.
- ~~Annuaire : toujours en mémoire~~ (voir « Annuaire persistant ») ; pas de synchronisation avec
  Keycloak (API d'administration ou SCIM).
- Le script Playwright est resté hors du dépôt (consigne) ; un job de CI pourrait jouer
  `parcours-keycloak.mjs` (Java 21, PostgreSQL, ~180 Mo de Keycloak mis en cache).
- Pas de comparaison différentielle relancée : le comportement de l'API à l'essai n'a pas changé (seuls les
  en-têtes de cadres et la production sont touchés).

## Annuaire persistant (7 décembre 2026)

L'annuaire de la production (membres d'un rôle pour `roleMembers`, les approbateurs `{ role }` et les
destinataires par rôle ; libellé `{ login, label }` d'un identifiant sans fiche dans `_audit`, les
approbateurs et `/api/meta/session`) est rangé dans la base, table système `defar_utilisateur`, partagée par
les instances et gardée d'un démarrage à l'autre. À l'essai, rien ne change : les personas, en mémoire.
Référence : `docs/cibles/spring-react.md`, « Sécurité » (Annuaire), « Correspondance modèle → base »,
« Migrations » (Tables du système).

### Fait et vérifié

| Contrôle | Commande | Résultat |
|---|---|---|
| Tests du socle, base comprise | `DEFAR_TEST_JDBC_URL=… mvn -q -f cibles/spring-react/pom.xml verify` | sortie 0 en 77 s ; **909 tests, 0 échec, 0 ignoré** (901 avant : +6 `AnnuairePersistantTest`, +1 `MigrationTest`, +1 `SecuriteProductionTest`) |
| Parcours de production contre Keycloak 26.8.2 | `node cibles/spring-react/outils/parcours-keycloak.mjs` | **53 contrôles, 0 écart** en 24 s (42 avant) ; l'historique de `build/keycloak/gestion-salles/migrations`, écrit avant ce changement, a reçu `V2__version_0_1_0.sql` (la seule table de l'annuaire) |
| Base existante créée avant le changement | ancien `gestion-salles.jar` (socle sans annuaire, vérifié : aucune classe `Annuaire*`) lancé sur une base neuve `defar_annuaire_ancienne` (V1 appliquée, Fatou crée le type de salle `ANCIEN`), puis le nouveau jar (V1 + V2) sur la même base | Flyway « Successfully validated 2 migrations », V2 appliquée, « Base conforme au modèle « gestion-salles » version 0.1.0 (11 tables) », donnée `ANCIEN` gardée ; Moussa lit `ANCIEN` : auteur `{ "login": "A003", "label": "A003" }` (Fatou jamais vue depuis), puis Fatou se présente : `{ "login": "A003", "label": "Fatou Ndiaye" }` ; `defar_utilisateur` : `A002 Moussa Fall ["agent"]`, `A003 Fatou Ndiaye ["agent","gestionnaire-salles"]` |
| Refabrication sans changement | `cible.assembler(…)` sur le même dossier | aucune migration écrite (`fichier: null`, l'en-tête de V2 dit « version 2 ») |
| Scénarios contre le serveur Java (essai) | `outils/essai-<app>.sh --sans-construire` puis `npm run scenarios -- examples/<app> --catalogue examples/catalogue --url …` | gestion-salles **22/22**, suivi-achats **45/45**, conges **26/26** |
| Comparaison différentielle | `outils/comparer-avec-reference.sh --sans-construire` | 4991 requêtes, 5 personas, 5 entités ; aucun écart non expliqué ; 41 s |
| Contrôles de la cible côté Node | `node --test tests/cible-spring-react.test.js` | 2/2 |

Le parcours Keycloak ajoute une étape « Annuaire persistant » (générique, plus deux contrôles propres à
gestion-salles) : chaque persona et l'intrus sont dans `defar_utilisateur` avec exactement les rôles retenus
et un nom (intrus : `[]`) ; une **seconde instance** sur la même base (port 18212) sert à Moussa le type de
salle créé par Fatou sur la première avec le nom de Fatou (« Fatou Ndiaye », pas `A003`) alors que Fatou ne
l'a jamais appelée ; la première instance **redémarrée** sert le même nom et l'annuaire est intact ; les
rôles d'Awa sont **changés dans Keycloak** par l'API d'administration (`["agent"]` → `["gestionnaire-salles"]`) :
le jeton suivant, présenté à la seconde instance, les porte, et `defar_utilisateur` aussi.

`AnnuairePersistantTest` (deux moteurs, chacun sa source de données et sa mémoire, sur le même schéma ;
horloge réglable) : mêmes membres d'un rôle vus des deux instances (`membresDuRole`, règle `roleMembers`,
`nomDe`, `loginDe`, `utilisateurs`, `session` d'un utilisateur inscrit par l'autre) ; redémarrage (nouveau
moteur) ; rôles et nom du dernier jeton, même présenté à l'autre instance et dans le délai de réécriture ;
plus aucun rôle : connu, membre de rien ; une personne inchangée n'est pas réécrite avant le délai, l'est
après, et une instance à l'horloge en retard ne fait pas reculer la dernière connexion ; utilisateur jamais
vu : aucun rôle, libellé = identifiant, `401` pour une session ; personnes déclarées : connues sans être
écrites, puis leur ligne l'emporte. `SecuriteProductionTest` (application Spring complète) : annuaire
persistant en production, personne déclarée par la configuration (rôle hors modèle ignoré), ligne écrite au
premier jeton, rôles et nom suivis au jeton suivant, libellé d'audit d'un auteur sans fiche lu par un autre
utilisateur. `MigrationTest` : base aux tables du système en version 1 → écart « table « defar_utilisateur »
absente » ; la migration suivante (même modèle) n'ajoute que cette table, la base redevient conforme, les
données restent ; avec un changement du modèle, les deux ajouts dans la même migration.

### Ce qui a été ajouté ou changé

- `moteur/Annuaire` (interface : `inscrire`, `trouver`, `presentee`, `personnes`, `membres(rôles applicatifs)`),
  `AnnuaireEnMemoire` (essai, tests : comportement d'avant), `AnnuairePersistant` (production),
  `ReglagesAnnuaire` (`defar.annuaire.rafraichissement`, `defar.annuaire.personnes[n].{login,libelle,roles}`).
- `Moteur` : l'annuaire est injecté (constructeur à 6 arguments ; celui à 5 garde l'annuaire en mémoire) ;
  `membresDuRole` cherche les rôles applicatifs qui incluent le rôle de module puis interroge l'annuaire ;
  `nomDe` et `loginDe` lisent l'annuaire une fois par transaction (`magasin.memoriser`) ; `session` sert
  l'utilisateur de la requête depuis l'instance (`presentee`).
- `SocleMoteurAutoConfiguration` : bean `Annuaire` (en mémoire à l'essai, persistant sinon), journal
  « Annuaire : table « defar_utilisateur » ; n personne(s) déclarée(s) ; … ».
- `donnees/Schema` : `VERSION_SYSTEME = 2`, `Schema.de(modele, versionSysteme)` ; table `defar_utilisateur`
  (`login` clé primaire, `libelle`, `roles jsonb`, `premiere_connexion`, `derniere_connexion`).
- `migrations/OutilMigrations` : en-tête « Tables du système : version 2. » ; `suivante … [<version ancienne>]` ;
  bilan `systeme`. `cible.js` relit la version dans l'en-tête de la dernière migration (`versionSystemeDe`,
  1 sans en-tête) et la passe à l'outil.
- `outils/parcours-keycloak.mjs` : étape « Annuaire persistant » (seconde instance, redémarrage, rôles changés
  par l'API d'administration de Keycloak, lecture de `defar_utilisateur` par `psql`).
- Documentation : `docs/cibles/spring-react.md` (Sécurité, tables du système, Migrations, Configuration,
  Exploitation, Limites), `gabarit/README.md` (variables, exploitation).

### Choix

- **Clé = identifiant de connexion**, pas d'`id` ni de `rang` : une ligne par personne, réécrite par
  `INSERT … ON CONFLICT DO UPDATE` ; la première connexion ne bouge pas, la dernière ne recule pas (`GREATEST`).
- **Rôles applicatifs** stockés (ceux du jeton retenus par le modèle, en `jsonb`), rôles de module déduits à
  la lecture : un modèle qui change ses `includes` s'applique sans réécrire l'annuaire. Recherche des membres
  par `roles @> '["r"]'` (un `OR` par rôle applicatif qui inclut le rôle de module).
- **Écriture limitée** : une instance ne réécrit une personne inchangée (même libellé, mêmes rôles)
  qu'après `rafraichissement` (5 min) ; un changement est écrit tout de suite. Sans cela, chaque requête
  écrirait une ligne.
- **Lecture toujours dans la base** pour les membres et les libellés (dans la transaction de l'action) ; seule
  la session de l'utilisateur de la requête vient de la mémoire de l'instance, celle que son jeton vient
  d'inscrire. Ainsi un jeton plus ancien présenté au même moment à une autre instance ne change pas les
  droits de la requête en cours.
- **Utilisateur jamais vu** (la référence ne connaît que ses personas et n'en dit rien) : inconnu, membre de
  rien, libellé = identifiant de connexion. Conforme à `contrat-api.md` (« utilisateurs déclarés par la
  configuration et ceux qui se sont déjà présentés avec un jeton valide »), que le socle Java ne suivait pas
  jusqu'ici pour la configuration : **personnes déclarées** ajoutées (`defar.annuaire.personnes`), comme
  `Defar:Annuaire` de `dotnet-react` ; non écrites dans la table, leur ligne l'emporte dès qu'elles se
  présentent.
- **Version des tables du système** dans l'en-tête des migrations plutôt qu'un fichier de plus dans
  l'historique : la migration dit elle-même ce qu'elle a mis dans la base. Sans en-tête, version 1.
- La table est aussi créée à l'essai (schéma identique), sans y être utilisée.

### Pièges

- **MockMvc et `param(…)`** : `ControleurApi` lit la chaîne de requête (`getQueryString`), que `param` ne
  remplit pas ; le filtre était ignoré et `ecritureEtLectureSelonLesRolesDuJeton` ne passait (`total` 1) que
  parce qu'il n'y avait qu'un type de salle. Les deux tests passent maintenant le filtre dans l'URL
  (`get("…?filter={f}", filtre)`).
- **Lancer un jar en arrière-plan** depuis un `cd … && nohup … &` : `$!` désigne le sous-shell, pas Java ;
  l'ancienne instance est restée sur le port, et la nouvelle a appliqué V2 (Flyway passe avant le serveur
  web) puis s'est arrêtée sur « Port 18220 was already in use ». Utiliser `exec java …` ou `pkill -f`.
- Flyway applique la migration avant que le serveur web ne démarre : une instance qui échoue ensuite a déjà
  migré la base.

### Non fait

- `dotnet-react` (autre chantier, non touché) tient toujours son annuaire en mémoire et ne crée pas
  `defar_utilisateur` : son script de schéma diffère désormais de cette table (et de l'en-tête « Tables du
  système ») ; à aligner par ce chantier si la convention commune doit rester octet pour octet.
- `contrat-api.md` ne dit pas si l'annuaire survit à un redémarrage ou se partage entre instances (il admet
  les deux comportements) : non modifié, à trancher par le coordinateur.
- Pas de synchronisation avec le fournisseur d'identité (rôles retirés dans Keycloak : visibles à la prochaine
  connexion seulement ; personne désactivée : reste dans l'annuaire), pas de purge, pas d'index GIN sur
  `roles` (annuaire de quelques milliers de personnes au plus).
- Pas de job de CI ajouté (consigne) : `parcours-keycloak.mjs` couvrirait maintenant aussi l'annuaire (Java 21,
  PostgreSQL, Keycloak ~180 Mo en cache, ~25 s).

## Recherche simple sur un affichage calculé, en SQL (7 décembre 2026)

Avant : la recherche simple (`q`) **sautait** l'attribut d'affichage quand il était calculé (pas de colonne),
alors que la référence le parcourt (`lister` : `[e.display, …textes enregistrés]`, `String(valeur ?? '')`,
`toLowerCase`). Sur `conges`, dont les demandes et les soldes s'affichent par un intitulé calculé
(`cat(agent.nomComplet, " du ", dateDebut, " au ", dateFin)`, `cat(agent.nomComplet, " — ", annee)`), chercher
« Awa Diop » parmi les demandes ne trouvait rien. Un chemin `search` d'écran qui menait à un attribut calculé
était refusé (`400`). Référence : `docs/cibles/spring-react.md`, « Recherche simple (`q`) ».

Maintenant : le texte de chaque chemin est écrit en SQL quand il se traduit, la recherche passe en mémoire
(10 000 candidats au plus) sinon, et les minuscules sont celles de JavaScript quelle que soit la locale de la
base. Une partie de ce travail avait été commitée par l'agent interrompu (`TexteCalcule`, sans usage, dans
`25142ee`) ; le coordinateur a fait entrer un état intermédiaire du mien dans `4c401be`.

### Fait et vérifié

| Contrôle | Commande | Résultat |
|---|---|---|
| Tests du socle, base comprise | `DEFAR_TEST_JDBC_URL=… mvn -q -f cibles/spring-react/pom.xml verify` | sortie 0 en 44 s ; **919 tests, 0 échec, 0 ignoré** (909 au dernier relevé : +6 `api.RechercheSimpleTest`, +2 `moteur.TexteDeRechercheTest`, +2 d'autres travaux entrés entre-temps : `LivraisonConcurrenteTest`, `EcheancesConcurrentesTest`) |
| Comparaison différentielle, conges (nouvelle option `--projet`) | `outils/comparer-avec-reference.sh --projet conges` | **7172 requêtes**, 6 personas, 5 entités, **aucun écart** (1 min 9 s) |
| La même comparaison contre l'ancien socle | jar `conges` construit depuis `25142ee` (avec `examples/`), mêmes requêtes | **174 requêtes en écart, toutes de recherche** : `DemandeConge` 15 « recherche », 56 « recherche sur le texte d'affichage », 45 « screen et recherche » ; `SoldeConge` 15, 40, 3 |
| Comparaison différentielle, gestion-salles | `outils/comparer-avec-reference.sh` | **5294 requêtes**, 5 personas, 5 entités, aucun écart (49 s) |
| Comparaison différentielle, suivi-achats (jamais jouée jusqu'ici) | `outils/comparer-avec-reference.sh --projet suivi-achats` | 13295 requêtes ; 480 en écart (2044 différences), **toutes sur `lignes.N.id`** de `DemandeAchat` et rien d'autre ; **exactement les mêmes** (480, 2044) avec le jar construit depuis `25142ee` : préexistant, sans rapport avec la recherche (voir « Non fait ») |
| Scénarios contre le serveur Java (essai) | `outils/essai-<app>.sh --sans-construire` puis `npm run scenarios -- examples/<app> --catalogue examples/catalogue --url …` | gestion-salles **22/22**, suivi-achats **45/45**, conges **26/26** (holdouts compris) |
| Contrôles de la cible côté Node | `node --test tests/cible-spring-react.test.js` | 2/2 |
| Mutation : minuscules sans la collation ICU | `lower(x)` de la base (`C.UTF-8`) à la place, `-Dtest=RechercheSimpleTest` | `lesMinusculesSontCellesDeJavaScript…` échoue (« οδος » ne trouve plus « ΟΔΟΣ ») ; rétabli |

`api.RechercheSimpleTest` (conges, base PostgreSQL), contre un oracle qui suit `lister` de la référence (sur
chaque enregistrement que voit la persona, un membre présenté donc lisible dont `String(v ?? '')`, en
`toLowerCase(Locale.ROOT)`, contient `q` en minuscules ; pages parcourues jusqu'au bout et `total` contrôlé) :

- recherche par défaut sur `DemandeConge` (khady, awa, moussa, fatou : droits ligne à ligne) et `SoldeConge`,
  pour des morceaux d'intitulés tirés des données, tels quels, en capitales, coupés, et des textes absents ou
  spéciaux (`%`, `_`, `\`, espace, « É ») ; « AWA DIOP DU » trouve la demande alors qu'aucun texte enregistré
  ne contient le nom ;
- même modèle mais intitulé du solde passé par `if` (non traduisible) : recherche en mémoire, même résultat ;
- chemin `search` d'un écran à travers une relation (`solde-list` : `agent.nomComplet`) ;
- minuscules : un agent renommé « ΟΔΟΣ İlhan Diop » et des motifs « ÉTÉ À ΑΘΗΝΑΣ » : « οδος » trouve (sigma
  final), « οδοσ » ne trouve pas, « ilhan » ne trouve pas (« İ » donne « i̇ »), « ete » ne trouve pas (les accents
  comptent), et le filtre `{"in":["αθηνας",{"var":"motif"}]}` suit la même règle ;
- **au-delà de 10 000** : 10 500 soldes ajoutés en SQL (années 100000 à 110499, agents à tour de rôle) ;
  « — 10012 » donne 10 lignes, « <NOM EN CAPITALES> — 1000 » le compte attendu pour chaque agent, et un tri
  `-annee` avec page 2 de taille 5 donne le bon total (100) et les bonnes lignes ; avec le calcul non traduisible,
  la même recherche est refusée (`400` « filtre, tri ou recherche sur un attribut calculé : 10506 enregistrements
  à examiner, au plus 10000 ; … »), puis répond juste (10) une fois la liste restreinte par un filtre sur
  `annee`.

`moteur.TexteDeRechercheTest` : écriture des nombres en mémoire contre `String(n)` relevé avec Node (`12.5`,
`1e+21`, `1e-7`, `5e-324`, `123456789012345680000`, `-0` → `0`…), décimal lu avec l'échelle de sa colonne
(`12.50` → `12.5`), enregistrement et liste : rien n'y est cherché.

### Ce qui a été ajouté ou changé

- `donnees/TexteCalcule` : `traduire(modele, jointures, chemin)` écrit le texte d'un chemin d'attribut
  (enregistré ou calculé) ; `contient(botte, aiguille)` :
  `(strpos(lower((botte) COLLATE pg_catalog."und-x-icu"), lower((aiguille) COLLATE pg_catalog."und-x-icu")) > 0)`.
- `donnees/Nommage.COLLATION_MINUSCULES` (`und-x-icu`).
- `moteur/Lecture` : `rechercheSimple` rend une `Recherche` (condition SQL, ou chemins pour la mémoire) ;
  l'affichage calculé entre dans les chemins par défaut ; un chemin qui passe par un attribut calculé n'est plus
  refusé ; `enMemoire(…, recherche)` applique la recherche après les filtres en mémoire, avec l'accès de chaque
  ligne (`accesDeLigne`) ; `texteDeRecherche` et `nombreEnJavaScript` (`Number::toString`) ; message de la
  borne « filtre, tri ou recherche sur un attribut calculé ».
- `donnees/TraducteurFiltres` : la sous-chaîne de `in` passe par `TexteCalcule.contient` (plus de `LIKE` ni
  d'échappement des jokers).
- `migrations/VerificationDeLaBase` : écart « collation ICU « pg_catalog.und-x-icu » absente (PostgreSQL sans
  ICU) » au démarrage.
- `outils/comparer-avec-reference.sh` : `--projet gestion-salles|suivi-achats|conges` (port du socle 18201,
  18202, 18203 ; gestion-salles par défaut, comportement inchangé).
- `outils/comparer-reference.mjs` (**commun avec dotnet-react**) : pour chaque entité et persona, recherche sur
  des morceaux du `_display` des trois premiers enregistrements visibles (tel quel, en capitales, coupé), puis
  avec chaque écran de l'entité (`screen` + `q`).
- Documentation : `docs/cibles/spring-react.md` (base et ICU, « Recherche simple (`q`) », limites),
  `docs/execution.md` (étape 6 de `lister` : `String(valeur ?? '')`, `toLowerCase` des deux côtés, aucune
  normalisation ; description de la référence, pas une décision nouvelle).

### Choix

- **Sémantique exacte de la référence, pas d'à-peu-près.** Ce qui s'écrit à coup sûr pareil en SQL y va :
  texte, entier, booléen, date (`to_char`, indépendant de `DateStyle`), décimal dans un `cat` (`trim_scale`,
  comme `ecrireNombre`), `cat`, `var` à travers des relations vers un enregistrement (jointures externes, sans
  filtre de droits, les supprimés compris comme dans une vue ; un un-à-un porté par l'autre côté ne joint que le
  vivant). Le reste (autre opérateur, calcul à implémenter, décimal hors `cat` où `String` peut prendre un
  exposant, date-heure dont l'écriture varie, heure) passe **toute** la recherche en mémoire : un `OU` entre une
  partie SQL et une partie mémoire ne se découpe pas. Conséquence : un chemin enregistré de type décimal,
  date-heure ou heure (rare : un affichage ou un chemin `search` de ce type), cherché jusqu'ici par
  `CAST(… AS text)` (`12.50`, `2027-01-11 09:00:00+00`), l'est désormais en mémoire, exactement.
- **Minuscules par la collation ICU racine `und-x-icu`** (créée par `initdb` sur un PostgreSQL avec ICU, que
  `defar_tri` demande déjà), pas par la locale de la base : `lower()` d'une base `C.UTF-8` (libc) fait les
  minuscules simples (« ΟΔΟΣ » → « οδοσ », « İ » → « i »), celui d'une base `C` ne touche pas aux lettres
  accentuées (« École » reste « École ») ; ICU racine donne exactement `toLowerCase` de V8 (relevé sur six
  textes, dont le sigma final et « İ »). Pas de nouvelle collation dans le schéma (ni migration, ni
  `VERSION_SYSTEME`, ni désalignement du script de schéma avec dotnet-react) ; la vérification au démarrage
  refuse une base qui ne l'a pas.
- **`strpos` plutôt que `LIKE`** : pas de jokers à échapper, et recherche par points de code sur une collation
  déterministe (comme `includes`) ; le `q` est lié tel quel.
- Aucune normalisation (accents, NFC/NFD), comme la référence : « ete » ne trouve pas « été ». Un analyste qui
  voudrait l'inverse demande un changement de la référence d'abord.
- La règle de la référence est suivie jusque dans ses angles : droit de lecture contrôlé sur le **premier**
  membre du chemin, à la ligne (`surLaLigne`, ou l'accès de la ligne en mémoire) ; un chemin qui s'arrête sur un
  enregistrement ou un fichier n'est pas parcouru (la référence y lirait « [object Object] » : écart assumé,
  inchangé).

### Pièges

- `Double.toString` rend au moins deux chiffres : `4.9E-324` là où JavaScript écrit `5e-324` ; on essaie
  d'abord l'arrondi à un chiffre, gardé s'il relit le même nombre.
- `COLLATE` lie plus fort que `||` : `lower((a || b) COLLATE …)`, parenthèses obligatoires autour du texte.
- `strpos`, `LIKE` et `lower` refusent une collation **non déterministe** (`defar_tri`, `ks-level1`) : il faut
  une collation ICU déterministe, d'où `und-x-icu` et non `defar_tri`.
- Comparer à l'ancien socle : le jar d'une application lit ses parties à implémenter dans
  `examples/<app>/…/implementations/spring-react` ; sans elles (copie de `cibles/` seule), `joursPris` est vide et
  la comparaison montre 1128 écarts qui n'ont rien à voir.
- Dans `comparer-avec-reference.sh`, une apostrophe dans `${2:?message}` casse le script (`unexpected EOF`).

### Non fait

- `dotnet-react` (autre chantier, non touché) : à aligner s'il saute aussi l'affichage calculé ou s'il passe
  par `lower()` de la base ou `ToLowerInvariant` (minuscules simples : pas de sigma final ni de « İ » → « i̇ »).
  Les nouvelles requêtes de `comparer-reference.mjs` (outil commun) le diront sur `conges` ; sur
  gestion-salles, elles ne cherchent que des affichages enregistrés.
- `suivi-achats` dans la comparaison : les lignes de composition (`DemandeAchat.lignes`) reçoivent de
  nouveaux identifiants aléatoires du socle à chaque réinitialisation, alors que la référence leur donne des
  identifiants fixes (`00000000-0000-4000-8000-000000000001`…) et que l'outil n'apparie les données d'essai
  qu'une fois : 480 requêtes en écart sur ces seuls identifiants, avant comme après ce chantier. À traiter
  (identifiant déterministe des lignes au chargement, ou appariement à chaque réinitialisation) par le chantier
  de la comparaison.
- Pas d'index pour la recherche : `strpos(lower(…))` parcourt les candidats que laissent les droits et les
  filtres (10 500 soldes : sous la seconde). Un index trigramme (`pg_trgm`) sur une expression qui traverse des
  relations n'est pas possible ; une colonne générée ne peut pas lire une autre table.
- Pas de job de CI ajouté (consigne) : `outils/comparer-avec-reference.sh --projet conges` (Java 21,
  PostgreSQL, Node ; ~1 min 10) couvrirait la recherche sur un affichage calculé.

## Conditionnement : image OCI et compose (7 décembre 2026)

Production d'une image OCI **sans démon Docker** par Jib (`jib-maven-plugin` 3.5.2, but `jib:buildTar`), portée
par le pom fabriqué (conditionnement `jar`), et `compose.yaml` de référence (PostgreSQL 16, l'application,
Keycloak en mode dev sous le profil `integration`). Référence : `docs/cibles/spring-react.md`, « Déployer ».
Pas de moteur de conteneurs ici : l'image n'a **pas** été lancée par Docker ni par podman. Elle a été inspectée
(tar), puis dépliée et lancée par `chroot` (espaces de noms de montage et de processus, utilisateur, dossier de
travail, variables et point d'entrée de sa configuration ; réseau de l'hôte, pas de cgroups ni de seccomp).

Registres joignables d'ici par le mandataire : Docker Hub (`registry-1.docker.io`, blobs sur
`production.cloudfront.docker.com`) et `gcr.io` (images tirées pour de vrai) ; `ghcr.io`, `public.ecr.aws`,
`mcr.microsoft.com` répondent sur `/v2/` (non tirés). **`quay.io` est refusé** (`CONNECT tunnel failed, response
403`) : le Keycloak du compose est donc pris sur Docker Hub (`keycloak/keycloak:26.8.2`, étiquette vérifiée), image
réglable par `DEFAR_IMAGE_KEYCLOAK`.

### Fait et vérifié

| Contrôle | Commande | Résultat |
|---|---|---|
| Image OCI, première fois | `node cibles/spring-react/fabriquer.js examples/gestion-salles -c examples/catalogue --sortie build/image-gs --image` | assemblage 4,3 s, construction et image 22,9 s (base de 115,5 Mo tirée de Docker Hub) ; `target/gestion-salles-image.tar`, 144 460 288 octets, layout OCI (`oci-layout`, `index.json`, `blobs/`) |
| Image OCI, ensuite | même commande | 10,5 s en tout (cache de Jib) |
| Inspection de l'archive | `node cibles/spring-react/outils/inspecter-image.mjs build/image-gs/target/gestion-salles-image.tar` | « image conforme » : 12 couches (6 de base, 6 de Jib : dépendances, `defar-socle-0.1.0-SNAPSHOT.jar` seul, ressources, classes, fichiers d'arguments, `/fichiers`), point d'entrée `["java","-XX:MaxRAMPercentage=75","-cp","@/app/jib-classpath-file","org.exemple.salles.Application"]`, utilisateur `10001:0`, `/app`, ports 8080/8081, volume `/fichiers` (`drwxrwx--- 0/0`), `DEFAR_PORT=8080`, `DEFAR_GESTION_PORT=8081`, `DEFAR_FICHIERS_DOSSIER=/fichiers`, `linux/amd64`, créée `1970-01-01T00:00:00Z` ; chaque entrée du chemin de classes présente |
| Contre-épreuve de l'inspection | même outil sur l'image de base seule | sortie 1, 11 écarts (utilisateur root, point d'entrée, ports, variables, volume, modèle, migration) |
| Repli hors ligne | base extraite en archive `docker save`, puis `mvn -q -o -f build/image-gs/pom.xml package jib:buildTar -Ddefar.image.base=tar://…/base-temurin.tar -Djib.baseImageCache=<dossier vide>` | 5,0 s, Maven hors ligne, aucun accès au registre ; **mêmes 12 couches** (mêmes empreintes) qu'en tirant la base du registre : image reproductible |
| Autre base, autre nom | `fabriquer.js … --image --image-base gcr.io/distroless/java21-debian12 --image-nom registre.exemple.org/defar/gestion-salles:essai` | 11 s ; conforme ; `ref.name` = le nom donné ; Java 21.0.10 dans distroless (21.0.13 dans Temurin) |
| Format Docker | `mvn -q -f build/image-gs/pom.xml jib:buildTar -Ddefar.image.format=Docker` | archive de `docker save` (`manifest.json`, `config.json`, `RepoTags: ["gestion-salles:0.1.0"]`) |
| Refus | `--packaging war --image` ; `--image-base` sans `--image` | « image OCI : conditionnement jar seulement… » (sortie 1) ; « --image-base et --image-nom vont avec --image » (sortie 2) |
| Image lancée dépliée (chroot), production | base neuve `defar_gs_image`, Keycloak 26.8.2 lancé comme dans le compose (`--hostname=http://localhost:18290 --hostname-backchannel-dynamic=true`), `DEFAR_OIDC_JWK_SET_URI` par 127.0.0.1, `DEFAR_FICHIERS_STOCKAGE=disque` | démarrage 3,7 s, processus `java` en PID 1 sous l'uid 10001 ; `V1` appliquée, « Base conforme » ; `/sante` 200, `readiness` UP ; sans jeton `401` ; jeton pris par 127.0.0.1 : `iss` = `http://localhost:18290/realms/gestion-salles` ; Fatou crée un `TypeSalle` (`201`, `_audit` A003), Moussa le lit (`200`) et ne peut en créer (`403`) ; `POST /api/files` `201`, fichier écrit dans `/fichiers/73/…` par `10001:0` |
| Sonde du compose | la chaîne `healthcheck.test` lue dans le compose interpolé, jouée par le `bash` de l'image dépliée | sortie 1 tant que l'application démarre (7 échecs), sortie 0 après 3,7 s ; sortie 1 sur un chemin faux |
| Deux instances | seconde instance (18082/18083) sur la même base ; puis deux instances lancées ensemble sur une base neuve `defar_gs_concurrence` | la seconde voit les données de la première ; démarrage simultané : une seule application de `V1` (`flyway_schema_history` : `1\|t`), l'autre trouve le schéma à jour, les deux « Base conforme » et UP |
| Arrêt propre | `kill -TERM` des deux `java` | « Graceful shutdown complete », pool fermé, arrêt en 0,3 s |
| Image d'essai, scénarios | `fabriquer.js … --essai --image --image-nom gestion-salles:essai`, image dépliée lancée avec `--spring.profiles.active=essai`, puis `npm run scenarios -- examples/gestion-salles -c examples/catalogue --url http://127.0.0.1:18221` | **22/22** en 4,0 s (la disposition éclatée de Jib, sans jar Spring Boot, sert l'interface, le modèle et Flyway) ; l'inspection signale « jeu d'essai joint » |
| `compose.yaml` | rendu pour gestion-salles, lu par PyYAML, interpolé avec `integration.env` puis sans variables, validé par Ajv (2020-12) contre le schéma officiel `compose-spec.json` | conforme brut et interpolé ; sans variables, manquent exactement `DEFAR_BASE_MOT_DE_PASSE`, `DEFAR_OIDC_ISSUER`, `DEFAR_OIDC_CLIENT_ID` ; le schéma attrape une clé mal écrite (`healtcheck`) et un port mal formé |
| Tests de la cible (Node) | `node --test tests/cible-spring-react.test.js` | 5/5 (3 nouveaux : pom jar avec Jib et war sans ; compose, `integration.env` et royaume qui se répondent ; `inspecter-image` sur une image synthétique conforme, root, `10001:10001`, sans `/fichiers`) |
| `npm test` | `npm test` | 1883 tests, 1882 réussis, 0 échec, 1 ignoré (navigateur du studio, `DEFAR_NAVIGATEUR` non demandé : préexistant) |
| Socle, base comprise | `DEFAR_TEST_JDBC_URL='jdbc:postgresql://127.0.0.1:55432/postgres?user=defar' mvn -q -f cibles/spring-react/pom.xml verify` | sortie 0 en 44,8 s ; **919 tests, 0 échec, 0 erreur, 0 ignoré** (socle non modifié) |
| Trois applications par la fabrication | `fabriquer.js examples/<app> -c examples/catalogue --essai --construire --demarrer --port 1823x` puis `npm run scenarios -- … --url …` | gestion-salles **22/22**, suivi-achats **45/45**, conges **26/26** |
| `war` | `fabriquer.js … --packaging war --construire` | `gestion-salles.war` construit, pas de Jib ni de `src/main/jib` |
| Parcours Keycloak | `outils/keycloak-local.sh demarrer` puis `node cibles/spring-react/outils/parcours-keycloak.mjs` | **53 contrôles, 0 écart**, 22,5 s (l'assemblage importe désormais `royaume-keycloak.mjs`) |

### Ce qui a été ajouté ou changé

- `gabarit/pom.xml` (jar seulement) : `jib-maven-plugin` 3.5.2 ; propriétés `defar.image.base`
  (`eclipse-temurin:21-jre`), `defar.image.nom` (`<application>:<version>`), `defar.image.format` (`OCI`) ;
  classe de lancement explicite, `-XX:MaxRAMPercentage=75`, utilisateur `10001:0`, `/app`, ports, variables,
  volume `/fichiers` (dossier vide `src/main/jib/fichiers` créé par l'assemblage, mode `770`), étiquettes OCI
  (titre, description, version, base, `created` fixée), archive `target/<application>-image.tar`.
- `cible.js` : `valeursDuGabarit(resolu, options)` exportée (valeurs des gabarits sans Maven ni Java),
  `royaumeDIntegration(resolu)` (royaume de `royaume-keycloak.mjs`, origine `http://localhost:8080`, écrit dans
  `keycloak/<application>.json`), `integration.env` écrit, `fabrication.json` reçoit `image: { nom, base }` ;
  `construire({ dossier, image })` ajoute `jib:buildTar` et rend `{ artefact, image, imageNom, imageBase }`.
- `fabriquer.js` : `--image`, `--image-base <image>`, `--image-nom <nom:étiquette>` (`--image` implique la
  construction).
- `gabarit/compose.yaml` réécrit : variables documentées en tête ; `application` par `DEFAR_IMAGE` (image de
  Jib) ou `build: .` ; sonde `readiness` par `bash` et `/dev/tcp` ; `restart: unless-stopped` ; service
  `keycloak` (profil `integration`) avec émetteur fixé et clés par le réseau de compose.
- `gabarit/integration.env` (nouveau) : valeurs de l'essai d'intégration (émetteur, clés, client, audience).
- `gabarit/Dockerfile` : même utilisateur `10001:0` et même `/fichiers` que l'image de Jib ; mention de Jib.
- `gabarit/README.md` : construire l'image, la charger, la pousser ; essai d'intégration.
- `outils/inspecter-image.mjs` (nouveau) : lecteur tar/OCI sans dépendance, résumé et vérification (sortie 1 au
  premier écart) ; `lireImage`, `verifierImage` exportées.
- `tests/cible-spring-react.test.js` : 3 tests. Docs : `docs/cibles/spring-react.md`, section « Déployer »
  (image, replis, compose, santé, migrations au démarrage, deux instances, arrêt propre), Organisation,
  Fabriquer, Exploitation, Limites.

### Choix

- **Jib plutôt que le `Dockerfile`** comme voie de production : ni démon ni privilège, couches séparées (le
  modèle résolu change sans retoucher les 28 Mo de dépendances), image reproductible. Le `Dockerfile` reste
  pour qui a un démon Docker et pour le `war`.
- Disposition **éclatée** de Jib (`/app/libs`, `/app/resources`, `/app/classes`, `-cp @/app/jib-classpath-file`)
  plutôt que le jar Spring Boot : vérifiée par les 22 scénarios contre l'image.
- `war` exclu de l'image : il se dépose dans un Tomcat existant (son `Dockerfile` Tomcat reste fourni).
- Utilisateur **numérique** `10001:0` et `/fichiers` en `0770` du groupe 0 : un volume nommé hérite des droits
  du dossier de l'image ; convention des uid arbitraires d'OpenShift.
- Format **OCI** par défaut (demande du chantier) ; `Docker` en option pour un vieux `docker load`.
- Sonde du compose par **`bash`** et `/dev/tcp` : ne dépend pas de curl (présent aujourd'hui dans Temurin, sur
  Ubuntu 26.04, mais pas garanti) ; une base sans shell (distroless) demande de retirer la sonde.
- Essai d'intégration : un **seul émetteur** pour le navigateur et l'application (`--hostname` fixé,
  `--hostname-backchannel-dynamic`), les clés lues par le nom de service (`DEFAR_OIDC_JWK_SET_URI`) ; vérifié avec
  la distribution de Keycloak lancée avec les mêmes options (127.0.0.1 tenant le rôle de `keycloak`).
- Mot de passe d'administration de Keycloak **par défaut** (`admin`) et non obligatoire : compose interpole
  aussi les services d'un profil inactif, une variable obligatoire y bloquerait la production.
- Jib 3.5.2 (juillet 2026) plutôt que 3.5.3, publiée le 2 décembre.

### Pièges

- Une base **`tar://`** doit être une archive de `docker save` (`manifest.json`) : un layout OCI est refusé
  (« /tmp/…/manifest.json »).
- Jib remplace le point d'entrée de l'image Temurin (`/__cacert_entrypoint.sh`, qui importe des certificats
  d'autorité) : documenté (magasin de confiance monté et `JAVA_TOOL_OPTIONS`).
- L'étiquette `org.opencontainers.image.created` de la base (23 novembre) est héritée : fixée à 1970 comme la
  date de la configuration.
- `--` interdit dans un commentaire XML : le pom ne nomme pas l'option `--image` (un test le contrôle).
- Un volume nommé monté sur un dossier absent de l'image est créé `root` en `0755` : d'où `/fichiers` dans
  l'image.
- `eclipse-temurin:21-jre` est désormais sur Ubuntu 26.04 (curl et wget inclus).

### Non fait

- `docker load`, `podman load`, `docker compose up` (dont le service `keycloak/keycloak`) et `docker build` :
  aucun moteur de conteneurs ici. Le lancement par `chroot` n'éprouve ni l'isolement réseau, ni les limites de
  mémoire (`MaxRAMPercentage`), ni seccomp.
- Seulement `linux/amd64` : une image multi-architecture (`arm64`) demande de pousser vers un registre
  (`jib:build`), pas une archive.
- Pas de poussée vers un registre, de signature (cosign) ni de SBOM ; pas de `.dockerignore` (le contexte de
  `docker build` emporte `target/`, archive d'image comprise).
- Pas de job de CI ajouté (consigne). Proposition : un job « image » (Java 21, Node, PostgreSQL) qui lance
  `node cibles/spring-react/fabriquer.js examples/gestion-salles -c examples/catalogue --image` puis
  `node cibles/spring-react/outils/inspecter-image.mjs build/gestion-salles/target/gestion-salles-image.tar` ; sur
  un exécuteur GitHub, qui a Docker, ajouter `docker load -i …`, puis `docker compose --env-file integration.env
  --profile integration up -d --wait` dans `build/gestion-salles` et un `curl -f http://localhost:8080/sante` :
  ce serait la première exécution réelle du compose.

## Migrations d'une version du modèle à l'autre (7 décembre 2026)

Les migrations Flyway ont été mises à l'épreuve sur les évolutions réelles d'un analyste, base PostgreSQL
peuplée en version N puis migrée en N+1, et suivies de la vérification de la base au démarrage. Les manques
trouvés sont comblés : renommages tracés devenus `ALTER … RENAME`, migration non tranchée refusée, garde
d'unicité, données de référence installées en production, clés étrangères d'une colonne ou d'une table
retirée, suppression logique retirée. Référence : `docs/cibles/spring-react.md`, « Migrations » (tableau des
cas).

### Fait et vérifié

| Contrôle | Commande | Résultat |
|---|---|---|
| Cas d'évolution, un test par cas, sur PostgreSQL | `DEFAR_TEST_JDBC_URL=… mvn -q -f cibles/spring-react/pom.xml verify` (classe `MigrationTest`) | **27 tests** (7 avant), 0 échec, 0 ignoré : entité, attribut facultatif, attribut devenu obligatoire, énumération étendue puis réduite, relation, liste de référence, lignes de référence modifiées ou retirées, unicité avec et sans doublon, suppression logique activée puis retirée, entité renommée, attributs et relation renommés, relation (colonne, index, clé étrangère), composition (lien caché), plusieurs-plusieurs (table de liaison), renommage ambigu écarté, renommage sans trace, attribut retiré, table retirée, type changé, index ou codes manquants vus par la vérification, marque « À DÉCIDER » en NFD refusée par Flyway puis acceptée une fois « DÉCIDÉ » |
| Trois versions d'une vraie application démarrée sur la même base | même commande (classe `DemarrageApresMigrationTest`, Spring + Flyway + vérification + données de référence) | **1 test**, 4,1 s : V1, 3 lignes de référence installées ; une ligne modifiée et une supprimée par l'exploitation ne sont pas rétablies au redémarrage ; V2 (entité et attribut renommés par trace, attribut obligatoire, liste de référence ajoutée), données gardées sous les nouveaux noms, 3 nouvelles lignes installées, la ligne supprimée ne revient pas ; V3 (attribut retiré, type changé) refusée « n'est pas tranchée : 2 décision(s) » ; à moitié tranchée, refusée par la vérification (type) ; rattrapée par une V4 écrite à la main, l'application démarre, la colonne retirée garde ses valeurs |
| Socle complet, base comprise | `DEFAR_TEST_JDBC_URL='jdbc:postgresql://127.0.0.1:55432/postgres?user=defar' mvn -q -f cibles/spring-react/pom.xml verify` | sortie 0 en 49,3 s ; **940 tests, 0 échec, 0 erreur, 0 ignoré** (919 avant) |
| Trace des renommages côté fabrique | `node --test tests/renommages-fabrication.test.js` | 3/3 (propositions acceptées, refusées, brouillon abandonné ; fichier mal formé ; décisions en attente dans tout l'historique, NFC et NFD) |
| `npm test` | `npm test` | 1914 tests, 1913 réussis, 0 échec, 1 ignoré (navigateur du studio, `DEFAR_NAVIGATEUR` non demandé : préexistant) |
| Trois applications par la fabrication | `fabriquer.js examples/<app> -c examples/catalogue --essai --construire --demarrer --port 1831x` puis `npm run scenarios -- … --url …` | gestion-salles **22/22**, suivi-achats **45/45**, conges **26/26** |
| Parcours Keycloak (production, deux instances qui installent les données de référence ensemble) | `outils/keycloak-local.sh demarrer` puis `node cibles/spring-react/outils/parcours-keycloak.mjs` | **53 contrôles, 0 écart**, 19,6 s |
| Bout en bout, production, par la fabrication | copie de gestion-salles, jar de production, base `defar_migr_e2e`, jeton signé par un JWKS de fichier ; V1, puis renommages faits par une proposition de l'assistant acceptée (`TypeSalle` → `CategorieSalle`, `capacite` → `places`), puis `supprimerAttribut localisation` | V1 : « Base conforme … 0.1.0 (12 tables) », « 3 ligne(s) installée(s) » ; V2 : `RENAME TO`, index renommés, `RENAME COLUMN "capacite" TO "places"`, `UPDATE` des tables du système, démarrage, données gardées, « rien à installer » ; V3 : la fabrication affiche « À DÉCIDER : V3__version_0_3_0.sql : la colonne … », démarrage refusé « n'est pas tranchée » ; après `-- DÉCIDÉ (garder la colonne et ses valeurs)` et une nouvelle fabrication : appliquée, avertissement « colonne … en trop », démarrage, valeur « Bâtiment A » gardée |

### Ce qui a été ajouté ou changé

- `migrations/Renommages.java` (nouveau) : trace `defar-renommages/1` (genres `entite` et `membre` ; `role` et
  `regle` ignorés).
- `migrations/Correspondance.java` (nouveau) : rejoue la trace sur l'ancien modèle ; un renommage n'est retenu
  que sans ambiguïté (ancien nom absent du nouveau modèle, nouveau nom absent de l'ancien), sinon il est
  écarté avec sa raison ; liens cachés des compositions et tables de liaison dérivés ; correspondance des
  tables et des colonnes.
- `migrations/Migration.java` (réécrit) : `Migration(sql, automatiques, aDecider, renommages, aSavoir)` ; bloc
  des renommages (table, colonne, clé primaire, index `ux_`/`ix_`, contraintes `fk_`/`ck_`, colonne `entite`
  des tables du système) ; garde d'unicité `DO $defar$ … RAISE EXCEPTION` ; clés étrangères d'une colonne ou
  d'une table retirée supprimées d'office ; suppression logique retirée « À DÉCIDER » ; remarques « À SAVOIR »
  (attribut devenu obligatoire, lignes de référence ajoutées, modifiées, retirées) ; en-tête qui dit comment
  trancher ; textes de décision qui disent ce qui reste et ce qui bloque.
- `migrations/DecisionsEnAttente.java` (nouveau, callback Flyway `BEFORE_EACH_MIGRATE`) : refuse une
  migration qui garde une marque `-- À DÉCIDER :` (NFC ou NFD).
- `migrations/DonneesDeReferenceAuDemarrage.java` (nouveau) et `moteur/Chargement.installerManquantes` :
  installation des données de référence en production, au démarrage, sous verrou consultatif, ligne par ligne
  suivie dans `defar_donnee_initiale` ; propriété `defar.donnees-de-reference.installer` (vrai par défaut),
  hors profil essai.
- `donnees/Schema.java` : `VERSION_SYSTEME = 3`, table `defar_donnee_initiale` (`entite`, `identite`,
  `enregistrement`, `version`, `installee_le`, `creee`, clé (`entite`, `identite`)) ; `Nommage`
  (`TABLE_DONNEES_INITIALES`), `SchemaSql.litteral` public.
- `migrations/VerificationDeLaBase.java` : `_supprime` en trop avec des supprimés logiquement = écart ;
  `VerificationAuDemarrage` idempotente (appelée aussi par l'installation des données), message qui dit
  comment rattraper une décision oubliée.
- `migrations/OutilMigrations.java` : `--renommages <fichier>`, bilan avec `renommages` et `aSavoir`, sortie
  UTF-8. `SocleMoteurAutoConfiguration` : beans `DecisionsEnAttente` et `DonneesDeReferenceAuDemarrage`.
- Fabrique : `src/fabrication/renommages.js` (nouveau : trace recueillie dans les propositions acceptées de
  `<projet>/.defar/propositions`, plus un fichier facultatif). `cible.js` : trace passée à l'outil, copie
  `V<n>.renommages.json`, `decisionsEnAttente(historique)` exportée (tout l'historique, préfixé par le
  fichier), `fabrication.json` reçoit `renommages` et `aSavoir`. `fabriquer.js` : `--renommages`, affichage
  des renommages, des remarques et des décisions.
- Tests : `MigrationTest` (réécrit, 27), `DemarrageApresMigrationTest` (nouveau), `Versions` (nouveau :
  versions successives d'un modèle résolu, renommage fait comme l'outillage), `SchemaSqlTest` (table du
  système) ; `tests/renommages-fabrication.test.js` (nouveau, 3).
- Docs : `docs/cibles/spring-react.md` (« Migrations » réécrite : cas, décider, renommages, données de
  référence, tables du système ; « Base de données » ; « Fabriquer » ; « Migrations au démarrage »),
  `docs/modele-resolu.md` (la trace vit à côté du modèle résolu, inchangé ; `seed` en production),
  `docs/fabrication.md` (décisions de tout l'historique).

### Choix

- **La trace vient des propositions acceptées**, pas du modèle résolu : `defar-modele/1` décrit un état et reste
  inchangé ; la trace suit au format `defar-renommages/1` (et `--renommages` pour une trace écrite à part, par
  exemple quand `.defar/`, non versionné, n'est pas là). Un renommage ambigu (échange de deux noms, chaîne
  A → B → A, nom réutilisé) est écarté et retombe sur « À DÉCIDER » : jamais de renommage deviné.
- **Unicité ajoutée : garde automatique**, et non « À DÉCIDER » comme `dotnet-react` (D23) : sans doublon, il
  n'y a rien à décider et l'index se pose ; avec doublons, la migration s'arrête dans sa transaction (Flyway
  annule tout), l'application ne démarre pas et le message donne la requête des doublons. On corrige des
  données, pas la migration, et la somme de contrôle ne bouge pas. À aligner entre les deux cibles.
- **Attribut devenu obligatoire : la base ne change pas**, conformément à `docs/execution.md` (« Moment » : la
  valeur n'est exigée qu'à la création et quand l'attribut change) ; la remarque « À SAVOIR » compte les
  enregistrements sans valeur et propose l'`UPDATE` de la valeur par défaut, sans l'appliquer.
- **Migration non tranchée refusée** au démarrage (callback Flyway), comme `dotnet-react` : sinon Flyway
  l'applique sans effet et fige sa somme de contrôle, et la décision ne peut plus se prendre qu'à côté.
- **Données de référence suivies par une identité stable** (`cle:`, `ref:`, `rang:`) et non par l'identifiant
  de l'enregistrement : l'identifiant déterministe dépend du nom de l'entité et change à son renommage.
- Clés étrangères d'une colonne ou d'une table retirée **supprimées d'office** : les données restent, mais
  elles ne doivent plus empêcher de supprimer ce qu'elles désignaient (le modèle ne les connaît plus).

### Pièges

- Le test de bout en bout a trouvé un vrai défaut : après le renommage d'une entité, une ligne de référence
  supprimée par l'exploitation revenait (suivi par identifiant, qui change avec le nom de l'entité) ; d'où le
  suivi par identité stable.
- Une migration appliquée ne se modifie plus (somme de contrôle de Flyway) : une décision oubliée se rattrape
  par une migration de plus, écrite à la main.
- Une marque « À DÉCIDER » saisie dans un éditeur qui écrit en NFD (macOS) échappait à une recherche naïve :
  lecture en NFC, côté socle et côté fabrique.
- `java -cp … OutilMigrations` écrivait les accents en « ? » sous une locale POSIX : sortie UTF-8 explicite.
- Les lignes de `seed` lues par Jackson sont modifiables, celles des `Map.of` des tests non : copies.

### Non fait

- Échange de deux noms ou chaîne de renommages dans une même version : écartés (« À DÉCIDER »), pas résolus.
- Renommer une entité peut faire changer de côté la colonne d'une relation un-à-un ou la table de liaison
  d'une plusieurs-plusieurs portée des deux côtés (le côté porteur se décide par l'ordre des noms) : la
  migration le traite comme retrait et ajout, à décider.
- Les charges des événements déjà émis (`defar_evenement.charge`) et les noms de membres dans les étapes des
  approbations ne sont pas réécrits par un renommage.
- Une ligne de référence modifiée dans le modèle n'est pas propagée à une base en service (remarque seulement).
- `dotnet-react` : tables du système version 3 (`defar_donnee_initiale`), installation des données de
  référence en production, garde d'unicité (au lieu de « À DÉCIDER »), renommages tracés : à aligner.
- Pas de job de CI ajouté (consigne). Proposition : dans le job qui a déjà PostgreSQL, rien à ajouter (les deux
  classes tournent dans `mvn verify`) ; un job « migrations » de bout en bout pourrait fabriquer
  gestion-salles en production, démarrer, appliquer un renommage par le registre des propositions, refabriquer
  et redémarrer.

## Relecture adverse de la mise en production (7 décembre 2026)

Vingt défauts relevés par des relecteurs adverses sur la mise en production (OIDC, annuaire, recherche SQL,
conditionnement, migrations). Chacun a été reproduit avant d'être corrigé. Quand il était réel, un test qui
échouait avant la correction l'accompagne ; quand c'est un défaut de documentation, la documentation est
corrigée. Référence : `docs/cibles/spring-react.md` (« Sécurité », « Configuration », « Recherche simple »,
« Renommages », « Décider », « Revenir en arrière », « Artefact à déployer », « `compose.yaml` de
référence »), README du gabarit.

### Défauts

| # | Défaut | Réel ? | Correction | Preuve (rouge avant, vert après) |
|---|---|---|---|---|
| 1 | Approbateur rétrogradé qui approuve ou rejette encore | oui : désigné par rôle à l'ouverture de l'étape d'après l'annuaire, jamais revérifié | `MoteurDeWorkflow.attend` : une désignation par rôle (approbateur, ou escalade) exige que le **jeton de la requête** porte encore le rôle ; vaut pour `_allowed`, `canDecide`, `/api/tasks`, approuver, rejeter ; une désignation par règle ou par personne reste acquise | `AnnuairePersistantTest.unApprobateurRetrogradeAvantLOuvertureDeLEtapeNeDecidePas` (200 avant, 403 après) |
| 2 | Audience non vérifiée par défaut | oui | audience toujours exigée : `DEFAR_OIDC_AUDIENCES`, à défaut le nom de l'application (`ReglagesOidc.avecAudiencesParDefaut`) ; compose : `${DEFAR_OIDC_AUDIENCES:-<nom>}` | `SecuriteProductionTest.sansAudienceReglee…` ; parcours Keycloak (jeton sans l'audience : 401, sans `DEFAR_OIDC_AUDIENCES`) |
| 3 | Émetteur non vérifié avec `DEFAR_OIDC_JWK_SET_URI` seul | oui | émetteur obligatoire, démarrage refusé sans lui (message qui nomme `DEFAR_OIDC_ISSUER`) | `DecodeurDeJetonsTest` |
| 4 | Jeton sans `exp` accepté | oui | `JwtTimestampValidator.setAllowEmptyExpiryClaim(false)` ; « jeton sans date d'expiration » | `SecuriteProductionTest.unJetonSansDateDExpiration…` |
| 5, 14 | Trace des renommages rejouée depuis le début, à chaque version | oui : `remarque`→`note` en V3, `note` retiré et `remarque` neuf en V4, `remarque` retiré et `note` sans rapport en V5 donnait `RENAME COLUMN "remarque" TO "note"` en V5 | trace **consommée** : chaque migration écrite garde `V<n>.renommages.json` (trace connue alors) ; seules les lignes absentes de toutes ces traces sont rejouées (`renommagesNonConsommes`, `cible.js`) | `tests/renommages-fabrication.test.js` (nouveau cas) ; bout en bout ci-dessous |
| 6 | Personne sans rôle inscrite et gardée sans limite | oui | sans rôle de l'application : pas d'inscription (rôles vidés si elle y était) ; `DEFAR_ANNUAIRE_CONSERVATION` (facultatif) oublie les personnes absentes depuis (filtre des lectures, purge au plus une fois par période) | `AnnuairePersistantTest.unePersonneSansRole…`, `…uneConservation…`, `SecuriteProductionTest.unPorteurSansRole…` ; parcours Keycloak (l'intrus n'est plus dans `defar_utilisateur`) |
| 7 | Royaume : `firstName`/`lastName` modifiables par l'utilisateur (donc `name`, libellé des approbations et de `_audit`) | oui | profil d'utilisateur : édition réservée à `admin` | `tests/cible-spring-react.test.js` |
| 8 | Jetons `at+jwt` refusés, message en anglais | oui (Nimbus refuse `typ` ≠ `JWT` par défaut) | `typ` facultatif, sinon `JWT`, `at+jwt`, `application/at+jwt` ; vérificateur de type de Nimbus neutralisé, validation par `JwtTypeValidator` ; « type de jeton refusé » | `DecodeurDeJetonsTest`, `SecuriteProductionTest` |
| 9 | RFC 9728 : `resource` tiré de `Host`, `tls_client_certificate_bound_access_tokens` annoncé vrai | oui | `DEFAR_ADRESSE_PUBLIQUE` nomme la ressource et l'adresse des métadonnées dans `WWW-Authenticate` ; `tls_client_certificate_bound_access_tokens: false` | `SecuriteProductionTest` (métadonnées) ; parcours Keycloak (en-tête `Host` forgé sans effet) |
| 10 | Compte de l'application superutilisateur PostgreSQL dans le compose | oui (`POSTGRES_USER` de l'image) | `base/initdb/10-compte-application.sh` : compte NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS, propriétaire du schéma `public` ; `postgres` réservé à l'administration (`DEFAR_BASE_MOT_DE_PASSE_ADMIN`) | `tests/cible-spring-react.test.js` ; script joué sur la grappe locale ; parcours Keycloak avec ce compte (ci-dessous) |
| 11 | NUL dans `q` ou dans une constante de filtre : `500` | oui, et aussi à l'écriture et au dépôt de fichier | conforme à `docs/contrat-api.md` : `q` ne trouve rien ; `filter` qui en contient (clé ou valeur) → `400` à sa lecture ; texte écrit → `422 format` ; nom ou type de fichier → `400` ; filet : `22021` de la base → `400` | `CaractereNulTest` (4 tests, 3 rouges avant : 200 au lieu de 400, 500, 500) ; `TraducteurFiltresTest.unTexteAvecNulNEstJamaisLieEnParametre` (filtres internes) |
| 12 | Cache de l'annuaire propre à chaque instance : une instance ne réécrivait pas ce qu'une autre avait changé | oui | plus de mémoire partagée à tenir : `INSERT … ON CONFLICT DO UPDATE … WHERE` compare à la ligne de la base, dernière connexion par `GREATEST` | `AnnuairePersistantTest.unJetonQuiContredit…` |
| 13 | Équivalence avec `toLowerCase` dépendante des versions d'ICU et d'Unicode, non dite | oui (documentation) | « Recherche simple », « Versions d'Unicode » | — |
| 15 | Refabriquer écrase le jar en service | oui (documentation et usage) | « Artefact à déployer » : copie par version (`deploiement/<version>/`) ou image ; README | — |
| 16 | Retour en arrière non documenté, message de refus trompeur | oui | `VerificationAuDemarrage` repère les migrations « futures » (Flyway) : « la base a été migrée par une version plus récente… redéployez… ou restaurez la sauvegarde… n'écrivez pas de migration pour cela » ; simple avertissement si la base reste conforme ; section « Revenir en arrière » | `DemarrageApresMigrationTest.revenirALaVersionPrecedente` |
| 17 | Trace dans `.defar/`, écarté par `.gitignore` | oui (documentation) | versionner `.defar/propositions/` (`git add -f`) ou passer `--renommages` ; sans trace, retour à « À DÉCIDER » (rien de perdu) | — |
| 18 | README de l'application muet sur renommages et « DÉCIDÉ » | oui | section « Migrations » du README réécrite | — |
| 19 | `fabriquer` sort avec 0 malgré des décisions en attente | oui (choix) | avertissement « ⚠ n décision(s) « À DÉCIDER » en attente » ; `--strict` : sortie 3, rien de construit | bout en bout ci-dessous |
| 20 | Limite de débit de Docker Hub pour l'image de base | oui (documentation) | `~/.docker/config.json` ou `-Djib.from.auth.*`, miroir par `--image-base`, cache de Jib, `--hors-ligne` | non éprouvé (pas de Docker Hub ici) |

### Vérifié (commandes et résultats)

| Contrôle | Commande | Résultat |
|---|---|---|
| Socle et applications, base comprise | `DEFAR_TEST_JDBC_URL='jdbc:postgresql://127.0.0.1:55432/postgres?user=defar' mvn -q -f cibles/spring-react/pom.xml verify` | sortie 0 en 47 s ; **959 tests**, 0 échec, 0 erreur, **0 ignoré** (somme des rapports surefire et failsafe) |
| Scénarios contre le socle (essai) | `outils/essai-<app>.sh --sans-construire` puis `npm run scenarios -- examples/<app> --catalogue examples/catalogue --url …` | gestion-salles **22/22**, suivi-achats **45/45**, conges **26/26** |
| Comparaison différentielle | `outils/comparer-avec-reference.sh [--projet …]` | gestion-salles 5344 requêtes, aucun écart non expliqué ; conges 7232 requêtes, aucun écart non expliqué ; suivi-achats 13415 requêtes, 480 en écart (2044 différences), toutes sur `lignes.N.id` de `DemandeAchat` : **mêmes chiffres** que l'écart préexistant noté plus haut (« Recherche simple… »), sans rapport avec ces corrections |
| Production contre Keycloak 26.8.2 | `node cibles/spring-react/outils/parcours-keycloak.mjs` | **55 contrôles** en 25,3 s : audience par défaut, métadonnées avec `Host` forgé, l'intrus absent de l'annuaire ; base créée par le script d'initialisation, application connectée avec le compte restreint (ni superutilisateur, ni CREATEDB, ni CREATEROLE) : Flyway a appliqué les 3 migrations, « Base conforme au modèle » |
| Script d'initialisation du compose | joué à la main sur PostgreSQL 16.15 (`POSTGRES_USER=defar POSTGRES_DB=… DEFAR_BASE_UTILISATEUR=… bash base/initdb/10-compte-application.sh`) | `rolsuper`, `rolcreatedb`, `rolcreaterole` faux ; schéma `public` au compte |
| Renommages de bout en bout | script du bloc-notes : gestion-salles copié, fabriqué cinq fois, renommage `remarque`→`note` accepté par le registre des propositions (p1) | V3 : `RENAME COLUMN "remarque" TO "note"` ; V4 : aucune remarque parasite, `ADD COLUMN "remarque"` ; V5 : **pas de RENAME**, « À DÉCIDER … remarque », `--strict` sortie **3** ; même V4→V5 avec la trace entière (comportement d'avant) : `RENAME COLUMN "remarque" TO "note"` |
| Tests du dépôt | `npm test` | 1945 tests, 1943 réussis, 0 échec, 2 ignorés (CDN et navigateur, sur demande) ; `tests/renommages-fabrication.test.js` et `tests/cible-spring-react.test.js` : 9/9 |

### Choix

- Rôle d'approbateur relu dans le **jeton** (la session de la requête), pas dans l'annuaire : le jeton est la
  source fraîche ; l'annuaire peut garder d'anciens rôles jusqu'à la prochaine connexion.
- Audience par défaut = nom de l'application, celle que pose le royaume généré : sûr sans réglage, et rien à
  changer pour un royaume généré par `royaume-keycloak.mjs`.
- `DEFAR_ADRESSE_PUBLIQUE` recommandée, pas obligatoire (sans elle, comportement de Spring) ; le compose et
  le parcours la renseignent.
- NUL : le contrat (`contrat-api.md`, « Textes », « Lecture du paramètre filter ») tranche ; `dotnet-react`
  fait de même. Une première version décidait le filtre sans la base (`200`) : contraire au contrat, reprise.
  Le traitement sans la base reste pour les filtres que construit le socle lui-même (îlots, règles).
- Annuaire multi-instance : une instruction SQL par requête authentifiée (sans réécriture inutile grâce au
  `WHERE`) plutôt qu'un cache à invalider entre instances.
- Conservation de l'annuaire sans défaut (comportement inchangé tant qu'elle n'est pas réglée).

### Pièges

- `flyway.info()` rend de nouveaux objets à chaque appel : la liste des migrations futures se calcule une fois.
- Nimbus (`DefaultJWTProcessor`) refuse un `typ` autre que `JWT` avant les validateurs de Spring : il faut
  neutraliser son vérificateur de type et valider `typ` par `JwtTypeValidator`.
- Retirer à la main un attribut cité par un écran rend le projet invalide (« rien à assembler ») : le scénario
  de bout en bout ajoute un attribut neuf plutôt que de toucher à `capacite`.
- `npm test` lancé pendant qu'un autre chantier commitait (test du brouillon avant son implémentation) : un
  échec passager, vert au second passage.

### Non fait

- Pas de Docker ici : le compose, le script d'initialisation sous l'entrypoint de l'image `postgres:16` et la
  lecture de l'image de base avec des accès Docker Hub ne sont pas éprouvés ; `--hors-ligne` non joué.
- Un volume `donnees` créé par un compose antérieur garde son compte superutilisateur : migration manuelle
  documentée, pas d'outil.
- Le filet `22021` → `400` n'a pas de test dédié (plus aucun chemin connu n'y mène).
- `at+jwt` : `typ` admis, mais les revendications propres à RFC 9068 (`client_id`, `jti`) ne sont pas exigées.
- Le refus d'un filtre avec NUL n'est pas dans la comparaison différentielle : la référence ne le contrôle pas
  (elle sert `200`) ; il est éprouvé par `CaractereNulTest`.
- Retour en arrière : documenté et éprouvé (refus), pas outillé (sauvegarde et restauration restent à
  l'exploitation).
- Écart préexistant de suivi-achats (`lignes.N.id` des compositions du jeu d'essai) : non traité.
- Pas de job de CI ajouté (consigne). Propositions : (1) un job « keycloak » qui démarre PostgreSQL et lance
  `node cibles/spring-react/outils/parcours-keycloak.mjs` (télécharge Keycloak depuis Maven Central, environ
  30 s) ; (2) un job « migrations de bout en bout » qui fabrique gestion-salles cinq fois avec un renommage
  accepté et vérifie V3 (RENAME), V5 (pas de RENAME, « À DÉCIDER ») et `--strict` (sortie 3).

## Écarts relevés par la seconde cible, reportés sur le socle Java (8 décembre 2026)

`dotnet-react` est en pause (décision du porteur) : rien n'a été touché sous `cibles/dotnet-react/`, ses outils
n'ont pas été lancés ; son `AVANCEMENT.md` a seulement été lu (« Écarts de spécification », écarts 32, 42 à 47,
53 à 58, défauts D23 à D27, « Reste à faire »). Travail commencé dans deux commits intermédiaires (`4eec01c`,
`d7a9ef2`, coupés par une limite d'usage, non vérifiés), relu, vérifié et complété ici.

### Fait et vérifié

| Point | État avant | Correction | Preuve |
|---|---|---|---|
| `/favicon.ico` absent (écart 53) | `404` (Spring), qui fait échouer les parcours exigeant une console sans erreur | `204` sans contenu, sans authentification, si l'interface n'a pas d'icône ; sinon l'icône (`ControleurApi.icone`) ; tout autre fichier absent reste `404`, chemin sans extension → `index.html` | `ControleurApiTest.lIconeAbsenteRepond204SansContenu`, `SecuriteProductionTest.lIconeAbsenteRepond204SansJeton` |
| Corps illisible avant la résolution (écart 42) | corps fait de blancs tenu pour absent ; `HEAD`/`OPTIONS` lus | corps lu avant tout, blancs → `400` « corps JSON illisible », même sur un chemin inconnu ou sans authentification | `ControleurApiTest.unCorpsIllisibleOuBlancVaut400AvantLaResolution` ; 6 sondes de plus dans `comparer-reference.mjs` |
| Jeton sans `exp` (écart 56) | déjà refusé (défaut 4 de la relecture adverse de la mise en production) | — ; jetons forgés sondés comme `dotnet-react` (non signé, charge modifiée, signature vide, autre clé, confusion HMAC, `nbf` futur) | `DecodeurDeJetonsTest.unJetonSansDateDExpirationEstRefuse`, `SecuriteProductionTest.unJetonSansDateDExpirationEstRefuse`, `DecodeurDeJetonsTest.unJetonForgeOuPasEncoreValableEstRefuse` |
| Attribut devenu unique (écart 58, D23) | garde `DO $defar$` + `CREATE UNIQUE INDEX` appliqués d'office | « À DÉCIDER » si l'index peut être refusé par les lignes existantes (colonne qui existait, ou index unique qui perd son filtre des vivants) ; en commentaire : retrait de l'index remplacé, garde avec la requête des doublons, index. D'office sur une colonne nouvelle ou un index restreint aux vivants | `MigrationTest.uneUniciteAjouteeAUnAttributExistantEstADeciderEtGardeeUneFoisDecommentee`, `…lUniciteRendueAToutesLesLignesParLeRetraitDeLaSuppressionLogiqueEstADecider`, `…uneUniciteSurUneColonneNouvelleOuRestreinteAuxVivantsSAppliqueDOffice` ; `spring-react.md`, tableau des migrations |
| Décisions de tout l'historique au bon (écart 57, D27) | déjà fait (`decisionsEnAttente`, `cible.js`) ; réserve du bon par `chaine.js` ; `fabriquer.js --strict` sortie 3 | — | `tests/renommages-fabrication.test.js` (« les décisions en attente se lisent dans tout l'historique… ») ; `tests/fabrication.test.js` (réserve) |
| Refus d'une migration non tranchée | déjà fait (callback Flyway `DecisionsEnAttente`, NFC et NFD) | règle écrite pour toute cible dans `docs/fabrication.md` (contrat des cibles) | `MigrationTest` (marque en forme décomposée, Flyway refuse d'appliquer) |
| Mode essai sur un schéma de production (D25) | `DROP` du schéma à chaque démarrage, sans regarder | refus de démarrer si la base porte l'historique de Flyway (`spring.flyway.table`) ou `defar_migration` (`dotnet-react`) ; rien n'est effacé | `DemarrageEssaiTest` (3 tests) ; `spring-react.md`, « Migrations au démarrage » |
| Blancs Unicode, `LignesSansDoublon` | `\s`/`trim()`/`strip()` de Java : ni l'espace insécable ni U+FEFF | `json.Blancs` : exactement les blancs de JavaScript (`\s`, `trim()`), employés partout où la référence en ignore (listes `fields`/`measure`, `step`, clés entières, nombres, courriel, adresse web, gabarits de notification, taille de fichier) ; îlot `LignesSansDoublon` aligné (même classe de caractères) | `BlancsTest` (les 65 536 caractères du plan de base comparés à la liste de `/\s/` de Node), `LignesSansDoublonTest` (2 tests, application suivi-achats) |
| Échéances (écart 54) | une transaction pour tous les circuits : un circuit en échec annulait tout le passage | un circuit par transaction, pris `FOR UPDATE SKIP LOCKED` ; un échec est annulé seul et journalisé, les autres passent, la première erreur est relevée ensuite, le circuit est repris au passage suivant | `EcheancesConcurrentesTest.unCircuitEnEchecNEmpechePasLesEcheancesDesAutres` ; `docs/execution.md` et `spring-react.md` à jour |
| Somme d'un décimal arrondie (écart 32) | déjà conforme (aucun changement de code) | — | `AgregatsTest.laSommeDUnDecimalEstArrondieALEchelleDeSaColonne` (1,25 + 1,25 → `3` pour `duree`, moyenne `1.25`) |
| Sondes 42 à 47 | 43 à 47 déjà dans l'outil commun, 42 ajoutée | jouées sur les trois applications : aucun écart | voir ci-dessous |
| Écart préexistant `lignes.N.id` de suivi-achats | 480 requêtes en écart | **cause** : les lignes de composition d'un jeu de données recevaient un identifiant tiré au hasard à **chaque** réinitialisation, alors que l'outil garde l'appariement d'une réinitialisation à l'autre (la référence redonne les mêmes, son compteur repart de zéro). **Correction** : identifiant dérivé du parent, de la composition et du rang (`Chargement`), repris par `Ecriture.ecrireCompositions` pour un chargement seulement (un client de l'API ne choisit jamais l'identifiant d'une ligne) ; règle écrite dans `docs/execution.md`, « Données » | `EcartsDuContratTest.lesLignesDesDonneesDEssaiOntLeMemeIdentifiantAChaqueReinitialisation` (rouge avant : identifiants différents d'une réinitialisation à l'autre) ; comparaison suivi-achats sans écart |

### Contrôles

| Contrôle | Commande | Résultat |
|---|---|---|
| Socle et applications, base comprise | `DEFAR_TEST_JDBC_URL='jdbc:postgresql://127.0.0.1:55432/postgres?user=defar' mvn -q -f cibles/spring-react/pom.xml clean verify` | sortie 0 ; **975 tests** (959 avant), 0 échec, 0 erreur, 0 ignoré |
| Comparaison différentielle | `outils/comparer-avec-reference.sh --projet <app> --sans-construire` | gestion-salles 5350 requêtes (5344 avant, + 6 sondes), conges 7238 (7232), suivi-achats 13421 (13415) : **aucun écart non expliqué sur les trois** (suivi-achats : 480 requêtes en écart avant la correction des lignes, 0 après) |
| Scénarios contre le socle | `outils/essai-<app>.sh --sans-construire` puis `npm run scenarios -- examples/<app> --catalogue examples/catalogue --url …` | gestion-salles **22/22**, suivi-achats **45/45**, conges **26/26** |
| Tests du dépôt | `npm test` | 1946 tests, 1944 réussis, 0 échec, 2 ignorés (CDN et navigateur, sur demande) |

### Choix

- Favicon : route explicite plutôt qu'un réglage du gestionnaire de ressources, pour qu'elle réponde aussi sans
  interface jointe (mode essai, API seule).
- Mode essai : on détecte l'historique des migrations des **deux** cibles, puisque le schéma de base est le même.
- Identifiant des lignes d'un jeu de données : `Identifiants.deTexte("<parent>#<composition>:<rang>")` ; la
  forme n'est pas garantie (seule la stabilité l'est).

### À reporter sur dotnet-react à sa reprise

- **Mode essai** : refuser aussi un schéma qui porte l'historique de Flyway (`flyway_schema_history`), pas
  seulement `defar_migration` : une base menée par le socle Java a le même schéma.
- **Blancs** : `LignesSansDoublon` suit déjà la référence ; vérifier les autres endroits où la cible ignore des
  blancs (`step`, listes `fields`/`measure`/`group`, clés entières, nombres reçus, courriel, adresse web, gabarits
  de notification, taille de fichier) : `Trim()` et `char.IsWhiteSpace` de .NET comptent U+0085 et non U+FEFF, la
  référence l'inverse (`BlancsTest` côté Java donne la liste exacte).
- **Lignes de composition des jeux de données** (`docs/execution.md`, « Données », règle ajoutée) : identifiant
  stable d'une réinitialisation à l'autre, et identifiant reçu par l'API jamais repris pour créer une ligne ;
  vérifier la cible (aucun écart `lignes.N.id` n'avait été signalé par sa comparaison).
- **Règle commune des migrations non tranchées** désormais écrite dans `docs/fabrication.md` (déjà suivie par
  la cible).
- Six sondes « corps illisible avant la résolution » ajoutées à l'outil commun `comparer-reference.mjs`, et
  appariement des lignes sous un parent de même identifiant : rejouer sa comparaison.

### Non fait

- Parcours Playwright du client web contre le socle Java (l'écart 53 en était la cause attendue) : non joués.
- Écart 46 (membres d'une étape d'assistant) : aucun exemple ne porte ces cas ; pas de test dédié côté Java.
- ~~Pas de job de CI ajouté~~ : jobs `keycloak` et `migrations` ajoutés (section suivante).

## Intégration continue : Keycloak et migrations de bout en bout (8 décembre 2026)

Deux jobs ajoutés à `.github/workflows/ci.yml`, entre `spring-react` et `dotnet-react` (jobs existants non
modifiés ; `dotnet-react` est en pause, son job n'a pas été touché). Ils reprennent la base PostgreSQL 16 en
service et le cache Maven du job `spring-react`.

- **`keycloak`** : PostgreSQL 16, Java 21, Node 22 ; `npm ci`, construction du client web
  (`clients/web/dist`, servi par l'application et contrôlé par le parcours), `mvn install -DskipTests` du socle
  (les tests restent au job `spring-react`), `outils/keycloak-local.sh demarrer`,
  `node cibles/spring-react/outils/parcours-keycloak.mjs`, puis `keycloak-local.sh arreter` (`if: always()`).
  Keycloak épinglé par `DEFAR_KC_VERSION: 26.8.2` ; `~/.cache/defar/keycloak` en cache (`actions/cache`, clé
  `keycloak-<OS>-<version>`, sauvegardé seulement si le job réussit). Sur échec : journal de Keycloak et
  `build/keycloak/*/target/application.log` en artefact.
- **`migrations`** : PostgreSQL 16, Java 21, Node 22 ; `npm ci`, `mvn install -DskipTests` du socle (l'outil
  des migrations est dans le socle), `node cibles/spring-react/outils/renommages-bout-en-bout.mjs`.

### Fait et vérifié

| Contrôle | Commande | Résultat |
|---|---|---|
| Syntaxe du workflow | `python3 -c "import yaml; yaml.safe_load(open('.github/workflows/ci.yml'))"` + contrôle de structure (chaque job a `runs-on` et `steps`, chaque étape exactement un `run` ou un `uses`) | 7 jobs ; `keycloak` 12 étapes, `migrations` 7 ; actionlint non joué (téléchargement refusé ici) |
| Job `keycloak`, en local | `cd clients/web && npm ci && npm run build` ; `mvn -B -f cibles/spring-react/pom.xml install -DskipTests` ; `DEFAR_KC_VERSION=26.8.2 outils/keycloak-local.sh demarrer` ; `node cibles/spring-react/outils/parcours-keycloak.mjs` ; `keycloak-local.sh arreter` | client 14,3 s ; socle 6,5 s ; Keycloak démarré en 20 s (distribution déjà dépliée) ; **55 contrôles, 0 écart**, 28,9 s ; Keycloak arrêté, plus aucun processus ni port occupé |
| Job `migrations`, en local | `npm ci` ; `mvn -B … install -DskipTests` ; `node cibles/spring-react/outils/renommages-bout-en-bout.mjs` | **24 contrôles, 0 écart**, 13,9 s la première fois (installation du socle comprise), 6,4 s ensuite ; dossier temporaire et base `defar_renommages_bout_en_bout` supprimés |
| Sans base | `… renommages-bout-en-bout.mjs --sans-base` | 17 contrôles, 0 écart |
| Contre-épreuve | trace des renommages rejouée entière (filtre de `renommagesNonConsommes` neutralisé le temps d'un essai, `cible.js` rétabli ensuite) | **sortie 1** sur « V5 : pas de RENAME » après 20 contrôles (`RENAME COLUMN "remarque" TO "note"` en V5, le défaut 5/14 de la relecture adverse) |

### Ce qui a été ajouté

- `outils/renommages-bout-en-bout.mjs` (nouveau ; tiré du script du bloc-notes de la relecture adverse, rendu
  autonome) : dossier temporaire (`mkdtemp`), copie de gestion-salles sans `.defar/`, cinq fabrications par
  `fabriquer.js` sans construire, renommage `remarque` → `note` par `ouvrirSession(…).proposer/accepter`
  (registre des propositions du projet copié), base neuve recréée puis supprimée, V1 à V4 appliquées par
  `psql -1 -v ON_ERROR_STOP=1` ; une ligne écrite après V2 garde sa valeur sous `note` après V3. Contrôles :
  V1 initiale ; V2 `ADD COLUMN "remarque"` ; V3 `RENAME COLUMN "remarque" TO "note"`, ni `DROP` ni décision,
  renommage affiché par la fabrication ; V4 `ADD COLUMN "remarque"` sans renommage ; V5 sans `RENAME`,
  « À DÉCIDER » sur `remarque`, `--strict` sortie 3 et refus expliqué. Réglages comme `parcours-keycloak.mjs`
  (`DEFAR_PG_BIN`, `DEFAR_PG_PORT`, `DEFAR_PG_UTILISATEUR`) ; `--garder` laisse dossier et base.
- `docs/cibles/spring-react.md` : outil listé, paragraphe dans « Construire et vérifier ».

### Choix

- V5 n'est pas appliquée à la base : elle porte une décision en attente, et le refus d'une migration non
  tranchée par Flyway est déjà éprouvé par `MigrationTest` ; le script s'en tient à ce qu'il est seul à voir
  (la trace consommée d'une fabrication à l'autre, par le vrai registre des propositions).
- Migrations appliquées par `psql` plutôt qu'en démarrant l'application : pas de construction ni de jeton à
  fabriquer, une minute de moins ; les fichiers sont du SQL simple (aucun gabarit Flyway), une transaction par
  fichier (`psql -1`). ~~comme Flyway~~ : Flyway, avec le callback `DecisionsEnAttente`, s'arrêtait à V4 non
  tranchée, que le script appliquait quand même ; corrigé (section « Relecture des correctifs », plus bas).
- Keycloak épinglé dans le job (sinon `keycloak-local.sh` prend la dernière version publiée, et la clé du cache
  ne dirait pas laquelle) ; monter de version = changer `DEFAR_KC_VERSION`.

### Constaté, non corrigé

- **Colonne gardée puis rajoutée** : en V4, la colonne `note` retirée du modèle reste « À DÉCIDER » ; en V5,
  `note` revient (sans rapport) et la migration écrit `ALTER TABLE "reservations_salle" ADD COLUMN "note" text;`.
  Si V4 a été tranchée « -- DÉCIDÉ (garder la colonne) », V5 échoue : `psql` sur la base du script (V1 à V4
  appliquées) répond `column "note" of relation "reservations_salle" already exists`. La comparaison se fait
  de modèle à modèle, sans tenir compte des colonnes gardées par décision. Pistes : lire les décisions
  « DÉCIDÉ (garder) » de l'historique, ou faire de cet ajout un « À DÉCIDER ». Non tranché ici (hors du chantier
  CI).

### À reporter sur dotnet-react à sa reprise

- Le cas « colonne gardée par décision puis rajoutée par le modèle » ci-dessus vaut pour toute cible : vérifier
  la cible quand la règle sera tranchée dans `docs/fabrication.md`.
- Un job d'intégration continue équivalent aux migrations de bout en bout pourrait jouer le même scénario avec
  `--cible dotnet-react` (le script est propre à spring-react : `cibles/spring-react/fabriquer.js`).

### Non fait

- Les deux jobs n'ont pas tourné sur GitHub Actions (rien n'est poussé par ce chantier) : premier passage à
  surveiller (téléchargement de Keycloak depuis Maven Central, environ 180 Mo, à froid ; `unzip` présent sur
  `ubuntu-latest`).
- actionlint non joué.

## Relecture des correctifs : fins de texte, corps « formulaire », chiffres, marque « À DÉCIDER », migrations tranchées (8 décembre 2026)

Huit défauts relevés par la relecture des travaux intermédiaires (`4eec01c`, `d7a9ef2`, `8766005`) ; deux sont
le même (marque « À DÉCIDER » et blancs Unicode). Tous reproduits (test rouge) avant correction. dotnet-react
est en pause : rien n'a été touché sous `cibles/dotnet-react/`.

### Corrigé

- **Fin de texte des motifs et formats** (`Validation.java`) : `^(?:motif)$`, `COURRIEL`, `TELEPHONE` et
  `ADRESSE_WEB` étaient évalués par `find()` ; le `$` de Java (sans MULTILINE) correspond aussi avant un saut de
  ligne final. Ancrés sur `\z`. « F001\n » était enregistré à côté de « F001 » (clé unique) ; il est refusé en
  422 (`code` pattern, `email` format), comme la référence. Les autres `$` du socle sont lus par `matches()`
  (sans effet). Test : `EcartsDuContratTest.unSautDeLigneFinalNePassePasLesMotifsNiLesFormats` (`\n`, `\r\n`,
  `\r`, U+2028 ; pattern, email, url, phone ; création 422). Comparateur : sondes « validation, fin de ligne
  finale » pour chaque attribut email, phone et url de chaque entité.
- **Corps déclaré `application/x-www-form-urlencoded`** : le `FormContentFilter` de Spring Boot consommait le
  corps des PUT, PATCH et DELETE avant `ControleurApi`. Désactivé par `ReglagesDuSocle` (nouveau
  `EnvironmentPostProcessor`, tous profils, en dernier recours : `spring.mvc.formcontent.filter.enabled=false`).
  `docs/contrat-api.md` précise « quel que soit le type déclaré ». Test (filtres de Spring compris) :
  `SecuriteProductionTest.unCorpsDeclareCommeFormulaireSeLitCommeDuJsonEnPutEtPatch` (rouge : 405 au lieu de
  400). Comparateur : sondes POST, PATCH et PUT « formulaire » (corps illisible, chemin inconnu) et
  « modification vide déclarée formulaire » pour chaque enregistrement.
- **Pagination en chiffres non ASCII** (`Lecture.nombre`) : `BigDecimal` lisait « ١٢ », « ５ », « १० ». Seule
  l'écriture décimale ASCII de `Number()` est lue désormais ; le reste vaut la valeur par défaut.
  `docs/contrat-api.md` (« Paramètres d'une liste ») le dit. Tests : `NombreLuTest` (18 cas, dont `.5e1`, `4.`,
  `1E+1`, blancs Unicode), `EcartsDuContratTest.desChiffresNonAsciiNeSontPasUnNumeroDePageNiUneTaille`.
  Comparateur : deux sondes de pagination.
- **Marque « À DÉCIDER » et blancs Unicode** (`DecisionsEnAttente`, `cible.js`) : même expression des deux
  côtés, `/^\s*--\s*À\s+DÉCIDER\s*:(.*)$/gm` en JavaScript, et en Java les blancs de `Blancs.CLASSE` avec les
  fins de ligne de JavaScript (`\n`, `\r`, U+2028, U+2029 ; pas U+0085). Une espace insécable ou fine insécable
  avant le deux-points faisait signaler la migration par la fabrication mais l'appliquer par Flyway. Tests :
  `MigrationTest.lesMarquesADeciderSontReconnuesAvecLesBlancsUnicode` (7 marques, 4 non-marques) et
  `flywayNAppliquePasUneMigrationMarqueeAvecUneEspaceInsecable` (U+00A0, U+202F : Flyway refuse, V1 seule
  appliquée) ; mêmes cas côté fabrication dans `tests/renommages-fabrication.test.js`. `docs/fabrication.md` et
  `docs/cibles/spring-react.md` (« Décider ») le disent.
- **Suppression logique retirée et unicité étendue** (`Migration.java`) : les deux décisions, décommentées,
  échouaient (« index ux_reservations_salle_nom does not exist » : l'index partiel part avec `_supprime`). Le
  retrait de l'index remplacé est proposé `DROP INDEX IF EXISTS`, et la raison dit de le décommenter avec la
  garde et l'index. En reproduisant, un second défaut est apparu : avec un enregistrement supprimé
  logiquement, `DELETE … WHERE _supprime` puis `ALTER TABLE … DROP COLUMN` échouait dans la même transaction
  (« cannot ALTER TABLE … because it has pending trigger events » : clés étrangères `DEFERRABLE INITIALLY
  DEFERRED`). Même cas pour la reprise d'une relation renommée sans trace (`UPDATE … SET nouvelle = ancienne`
  puis `DROP COLUMN`). Ces propositions encadrent maintenant l'`ALTER TABLE` de `SET CONSTRAINTS ALL IMMEDIATE`
  et `SET CONSTRAINTS ALL DEFERRED`. Tests : `laSuppressionLogiqueRetireeEtLUniciteEtendueSAppliquentEntieresUneFoisTranchees`
  (migration entière, deux décisions décommentées, supprimé homonyme purgé, base conforme),
  `laSuppressionLogiqueRetireeColonneGardeeLUniciteEtendueSAppliqueUneFoisTranchee` (colonne gardée : l'index
  partiel est remplacé), `laRepriseDUneRelationRenommeeSansTraceSAppliqueEntiere` (rouge : « pending trigger
  events »). `docs/cibles/spring-react.md` (tableau des migrations et paragraphe qui le suit) mis à jour.
- **`renommages-bout-en-bout.mjs`** : V4 porte une décision (`note`) ; le script vérifie qu'elle est la seule,
  la tranche comme l'analyste (`-- DÉCIDÉ (garder la colonne) :`), puis l'applique. Avant chaque `psql`, il
  vérifie par `decisionsEnAttente` que le fichier ne porte plus de marque (règle du callback Flyway). Pour V5, il
  vérifie que la seule décision de l'historique est celle de V5 (sur `remarque`) et que la sortie de `--strict`
  nomme V5 et compte une décision. La phrase « comme Flyway » est corrigée dans l'en-tête du script, plus haut
  dans ce fichier, dans `docs/cibles/spring-react.md` et dans le commentaire du job `migrations` de `ci.yml`.
  Contre-épreuve : sans trancher V4, le contrôle de V5 sort en écart (V4 et V5 en attente).

### Vérifié

| Contrôle | Commande | Résultat |
|---|---|---|
| Tests rouges avant correction | `mvn -o -pl socle test -Dtest=…` (chaque test ci-dessus), `node --test tests/renommages-fabrication.test.js` | rouges : `[]` au lieu de `[[code, pattern]]` ; 405 au lieu de 400 ; page 12 et taille 1 au lieu de 1 et 20 ; `[]` au lieu de `[x]` et migration appliquée ; « index … does not exist » ; « pending trigger events » ; 1 échec JS |
| Tests du socle | `mvn -B -o -f cibles/spring-react/pom.xml verify` (`DEFAR_TEST_JDBC_URL` défini) | **984 tests, 0 échec, 0 erreur, 0 ignoré** (surefire-reports), BUILD SUCCESS en 1 min 23 |
| Tests du dépôt | `npm test` | **1947 tests, 1945 réussis, 0 échec, 2 ignorés** |
| Scénarios contre le socle (essai) | `outils/essai-<app>.sh --sans-construire` puis `npm run scenarios -- examples/<app> --catalogue examples/catalogue --url …` | gestion-salles **22/22**, suivi-achats **45/45**, conges **26/26** |
| Comparaison différentielle | `outils/comparer-avec-reference.sh --projet <app> --sans-construire` | gestion-salles **5453** requêtes (5350 avant), suivi-achats **13734** (13421), conges **7432** (7238) : **aucun écart non expliqué** sur les trois |
| Migrations de bout en bout | `DEFAR_PG_BIN=… node cibles/spring-react/outils/renommages-bout-en-bout.mjs` ; `… --sans-base` | **31 contrôles** (24 avant), sortie 0, 13,1 s ; sans base **20** (17 avant) |

### À reporter sur dotnet-react à sa reprise

- Motifs et formats ancrés sur la fin réelle du texte : vérifier que l'équivalent .NET (`$` de .NET correspond
  aussi avant un `\n` final) ancre sur `\z`.
- Corps déclaré `application/x-www-form-urlencoded` en PUT et PATCH : lu comme du JSON (`docs/contrat-api.md`
  le précise désormais) ; vérifier qu'aucun intergiciel ASP.NET ne lit le formulaire avant.
- `page`, `size`, `depuis` : écriture décimale ASCII seulement (`docs/contrat-api.md`) ; `decimal.Parse` et
  `char.IsDigit` acceptent d'autres chiffres selon la culture et l'API employée.
- Marque « À DÉCIDER » : blancs Unicode de `\s` en JavaScript (`docs/fabrication.md`) ; le `\s` de .NET couvre
  U+0085, que JavaScript exclut.
- Propositions de migration : `DROP INDEX IF EXISTS` pour l'index remplacé, et `SET CONSTRAINTS ALL IMMEDIATE`
  avant un `ALTER TABLE` qui suit une écriture dans la même transaction, si la cible reporte aussi ses clés
  étrangères.

### Non fait

- Le cas « colonne gardée par décision puis rajoutée par le modèle » (section précédente, `ADD COLUMN "note"`
  en V5) reste ouvert : le script n'applique toujours pas V5.
- Le défaut des propositions qui écrivent puis changent la structure a été corrigé pour les deux propositions
  qui le font (suppression logique retirée, reprise d'un renommage non tracé). Les autres propositions ne
  combinent pas d'écriture et de changement de structure ; une reprise écrite à la main par l'analyste peut
  encore rencontrer le refus de PostgreSQL. Le message de PostgreSQL le dit, mais ce n'est pas documenté au-delà
  de `docs/cibles/spring-react.md`.
- Parcours Playwright du client web et parcours Keycloak : non rejoués (aucun changement du client ni de
  l'authentification ; le filtre désactivé touche toutes les requêtes, couvertes par les scénarios et la
  comparaison).

## Primitives d'exécution : minuteurs, appels sortants, transitions système (8 décembre 2026)

Étape 6 de [`docs/conception-primitives.md`](../../docs/conception-primitives.md) (section 19), d'après
`docs/execution.md` (« Minuteurs », « Appels sortants », « Construction d'une requête sortante »,
« Simulateur », « Passage à l'essai », profondeur, livraison bornée, SQLSTATE transitoires) et
`docs/contrat-api.md` (routes d'essai). Décrit dans `docs/cibles/spring-react.md`, « Minuteurs et appels
sortants ».

### Fait et vérifié

- **Bibliothèque pure** `defar.socle.primitives` : `Echeances` (échéances quotidiennes, hebdomadaires,
  mensuelles en heure locale résolue comme `ZonedDateTime.of`, intervalles depuis l'époque en UTC ; état,
  passage, recalage), `RequeteSortante` (encodage RFC 3986, ordre des paramètres, omission des `null`,
  date-heure en UTC à la milliseconde, nombres sans exposant, dates contrôlées au calendrier), `Reponses`
  (simulateur, catégorie et issue, table des délais, pointeurs JSON, conversions, corps de plus de 1 Mo),
  `SchemaJson` (sous-ensemble de JSON Schema, motifs admis traduits pour `java.util.regex`). Rejouée par
  `VecteursMinuteursTest` (42 cas) et `VecteursServicesTest` (199 cas ; la famille `contrats`, propre à la
  résolution, n'a pas de sens pour le socle).
- **Chargeur** : `/1` et `/2` (`capabilities` obligatoire, capacité inconnue refusée, rubrique inconnue
  refusée, motifs hors sous-ensemble refusés) ; `ChargeurModeleTest`.
- **Tables du système, version 4** (`Schema.VERSION_SYSTEME`) : `defar_minuteur`, `defar_appel`,
  `defar_tentative`, `profondeur` sur `defar_evenement`, `defar_echec` aux colonnes `abonnement`, `evenement`,
  `evenement_id` facultatives et à colonne `minuteur`. `Migration.comparerTable` écrit d'office
  `ALTER COLUMN … DROP NOT NULL` pour une colonne devenue facultative au même défaut ;
  `VerificationDeLaBase` signale l'inverse pour les tables du système. Test de mise à niveau
  `MigrationTest.uneBaseEnVersion3EstMiseANiveauVersLesTablesDesPrimitives` (base en version 3 avec un
  événement et un échec existants, migration appliquée, base conforme, profondeur 0, échec de minuteur
  insérable).
- **Minuteurs** (`processus/Minuteurs.java`), **file des appels** (`Appels.java`), **expéditeur** sur son pool
  (`Expediteur.java`, `SmartLifecycle`), **client HTTP et OAuth** (`ClientHttp.java`), **configuration**
  (`ConfigurationDesServices.java`, bean de l'auto-configuration dans tous les modes : refus de démarrer avec
  une adresse à l'essai, variable obligatoire absente en production), installation des minuteurs au
  démarrage en production (`InstallationDesMinuteurs.java`), simulations (`JeuEtSimulations.java`).
- **Événements** : profondeur (32 au plus, `chaine-trop-longue`), réactions `callService` et `transition`,
  livraison bornée en production (émis du fil, descendants, plus anciens du même enregistrement d'abord),
  reprise une fois sur erreur transitoire (`ErreursTransitoires` : 40001, 40P01, 57P01, classe 08), boucle
  livraison/tentatives à l'essai (500 tentatives au plus par requête).
- **Transitions système** : refusées à toute session d'utilisateur, absentes de `_allowed` et de l'OpenAPI.
- **Routes d'essai** : `GET /api/essai/minuteurs`, `GET /api/essai/appels`, `services` de
  `POST /api/essai/reinitialiser` (validé, `400` sans rien réinitialiser), passage par `POST /api/essai/horloge`
  (`MoteurDeProcessus.echeances` : circuits, recalage, minuteurs, livraison avec tentatives).
- **Cible** : `capacites: ['services/1', 'systemTransitions/1', 'timers/1']`, `voiesDeConfiguration:
  ['environnement']`, `demarrer` accepte `configuration.environnement` (contrat de `src/fabrication/cibles.js`) ;
  gabarit : `DEFAR_APPELS_PARALLELES`, `DEFAR_APPELS_CONSERVATION` (propriétés et README). L'application
  d'épreuve entre dans le job `spring-react` de `.github/workflows/ci.yml`.

Tests du socle ajoutés :

| Test | Ce qu'il éprouve |
|---|---|
| `processus/PrimitivesEnProductionTest` | deux moteurs de production sur un schéma : initialisation simultanée puis une seule exécution par échéance (cinq tours, échéances manquées fusionnées) ; horloges des machines décalées de ±2 min (échéance passée d'1 min 30 selon la base exécutée une fois, échéance à venir non exécutée par l'instance en avance) ; bail expiré pendant la requête (serveur local qui retient la première réponse, seconde instance qui reprend et réussit, réponse tardive jetée : `CommandeConfirmee` une fois, même `Idempotency-Key`) ; aucun secret dans le journal (Logback au niveau DEBUG, messages et piles) ni dans les tables, pour un `503` puis un `401` ; minuteur `forEach` de 800 enregistrements puis une écriture sur l'autre instance qui livre ses propres événements et répond sans livrer les 800, livrés ensuite par la reprise (800 demandes classées) |
| `processus/ClientHttpTest` | jeton OAuth 2 gardé, renouvelé sur `401` dans la même tentative, second `401` définitif ; `client_secret_basic` et `client_secret_post`, portée ; point de jeton en `404` (définitif) ou injoignable (transitoire, aucune requête au service) ; redirection non suivie ; `https` exigé ; corps lu seulement pour un `2xx` et borné à 1 Mo ; corps illisible ; délai total |
| `processus/LivraisonTransitoireTest` | erreur transitoire pendant une réaction : livraison reprise une fois ; deux de suite : rien ne remonte, l'événement reste à la reprise périodique, aucun échec consigné |
| `api/PrimitivesALEssaiTest` | routes d'essai sur l'application d'épreuve : minuteurs initialisés sans exécution, passage, nuits fusionnées, recalage ; appel au simulateur (`503` puis `201` par `services`), journal et clé ; simulations mal formées refusées ; transitions système ni offertes, ni décrites, refusées |

### Contrôles

| Contrôle | Commande | Résultat |
|---|---|---|
| Tests du socle | `mvn -B -o -f cibles/spring-react/pom.xml verify` (`DEFAR_TEST_JDBC_URL` défini) | **1241 tests** du socle (982 au début de l'étape), 0 échec, 0 erreur, 0 ignoré ; 2 de l'application suivi-achats ; BUILD SUCCESS en 1 min 30 |
| Tests du dépôt | `npm test` | **2477 tests**, 2475 réussis, 0 échec, 2 ignorés |
| Fabrication | `npm run fabriquer -- examples/<app> --catalogue examples/catalogue --cible spring-react --sortie …` | gestion-salles, suivi-achats, conges, epreuve-primitives : rangs 0 à 5 réussis ; epreuve-primitives 11/11 scénarios, 165 contrôles dont `minuteurs` 20/20, `appels` 18/18, `reference` 20/20 |
| Comparaison différentielle | `outils/comparer-avec-reference.sh --projet <app>` ; épreuve : application fabriquée et `bin/essayer.js` puis `comparer-reference.mjs` | gestion-salles 5453 requêtes, suivi-achats 13734, conges 7432, epreuve-primitives 450 : aucun écart non expliqué |
| Modèles `/1` | `node bin/resoudre.js examples/<app> …` puis `cmp` avec le `modele.json` livré à spring-react | octet pour octet identiques (gestion-salles, suivi-achats, conges) |
| Après les corrections de la relecture | mêmes commandes | socle **1253 tests** (12 de plus), 0 échec, 0 ignoré ; `npm test` 2477 tests, 0 échec, 2 ignorés ; fabrication des quatre applications : rangs 0 à 5 réussis (scénarios 11/11, 22/22, 45/45, 26/26 ; épreuve : `minuteurs` 20/20, `appels` 18/18) ; comparaison différentielle sans écart non expliqué (450, 5453, 13734, 7432 requêtes) ; modèles `/1` identiques |

### Choix

- **Horloge de la base en production** (`SELECT now()`) pour les minuteurs, les baux et les prochaines
  tentatives : des machines aux horloges décalées s'accordent ; l'horloge de l'application reste celle des
  données (événements, journaux).
- **Table `defar_tentative`** à côté de `defar_appel` : le journal des tentatives (`GET /api/essai/appels`)
  est une ligne par tentative, l'appel une ligne par appel ; purgées ensemble.
- **Le passage des minuteurs en production** n'a lieu que dans la reprise périodique (verrou consultatif de
  l'application) ; le verrou de ligne (`FOR UPDATE SKIP LOCKED`) garantit seul une exécution par échéance, même
  sans ce verrou (c'est ce qu'éprouve le test à deux moteurs).
- **Expéditeur sans services** : il ne démarre pas de fil.
- **Point de jeton en `2xx` au corps illisible ou sans `access_token`** : traité comme un point de jeton en
  `502` (transitoire), la spécification ne le disant pas.

### Pièges

- Un jeton OAuth et le motif « injoignable » étaient tous deux des textes : un point de jeton injoignable
  faisait envoyer `Authorization: Bearer injoignable` au service. Trouvé par `ClientHttpTest`, corrigé par un
  type à part (`EchecDuJeton`).
- Une javadoc contenant `\u{…}` ne compile pas (échappement Unicode de Java lu avant l'analyse) : écrire `\\u{`.
- `emis` (événements émis sur le fil) doit être vidé quand une transaction de livraison est annulée : sinon la
  reprise livrerait des identifiants qui n'existent pas.
- `LivraisonConcurrenteTest` et `EcheancesConcurrentesTest` passent inchangés : le verrou consultatif de
  livraison reste pris par transaction, la livraison bornée l'emprunte comme la livraison complète.

### Corrections après la relecture de l'étape 6

Chaque défaut reproduit (bancs de la relecture), puis couvert par un test rouge avant la correction et vert
après (détail : `docs/conception-primitives.md`, section 19) :

- **À l'essai, tentative en double** sous deux requêtes simultanées : `Appels.tenterALEssai` relit l'appel
  `FOR UPDATE SKIP LOCKED` (dû, état et tentative lus) ; `AppelsALEssaiSimultanesTest`.
- **Appel d'un service retiré du modèle** qui bloquait la file, les baux et la purge : `failed`
  (`service-inconnu`), consigné, sans tentative ; reprise des baux appel par appel ; purge à part ;
  `PrimitivesEnProductionTest.appelDUnServiceRetireDuModeleNeBloquePasLaFile`.
- **Arrêt de l'expéditeur** : la tentative interrompue n'est plus conclue (l'appel reste `en_cours`, repris à
  l'expiration du bail comme interrompu) ; `…arretDeLExpediteurPendantUneRequeteLaTentativeEstAbandonnee`.
- **Filtre `forEach` à l'horloge de la machine** : exécution à l'instant du passage lu sur la base
  (`Moteur.aLInstant`) ; `…filtreForEachEvalueALInstantDuPassageSelonLaBase`.
- **Secret du client OAuth 2 vers un point de jeton en http** : refusé sans `…__HTTP_ADMIS=oui`, et refus au
  démarrage en production (adresse ou point de jeton en http) ; `ClientHttpTest`, `ConfigurationDesServicesTest`.
- **Secret à `\r` final journalisé** : requête construite à l'abri, motif fixe sans la valeur ; refus au
  démarrage d'une valeur à caractère de contrôle ; `ClientHttpTest`,
  `PrimitivesEnProductionTest.aucunSecretJournaliseMemeTermineParUnRetourChariot`.
- Commentaire de `ci.yml` corrigé.

### À reporter sur dotnet-react à sa reprise

- Tables du système en version 4 (`defar_minuteur`, `defar_appel`, `defar_tentative`, `profondeur`,
  `defar_echec` relâché et `minuteur`), et la migration automatique `DROP NOT NULL`.
- Bibliothèque pure rejouée par les vecteurs `minuteurs.json` et `services.json` (motifs admis traduits pour
  `System.Text.RegularExpressions` : `$` → `\z`, `\s` des blancs ECMAScript, `\v`, `\u{…}`).
- Profondeur 32 et `chaine-trop-longue` ; livraison bornée en production, reprise une fois sur erreur
  transitoire ; `IsTransient` aligné sur la liste fermée (40001, 40P01, 57P01, classe 08).
- Horloge de la base pour les minuteurs et les baux ; minuteurs dans la reprise, un par transaction, `SKIP
  LOCKED` ; initialisation `ON CONFLICT DO NOTHING`.
- Expéditeur : prise courte, requête hors transaction, issue conditionnelle ; jeton OAuth distinct d'une
  erreur du point de jeton ; corps lu seulement pour un `2xx`.
- Corrections de la relecture : tentative d'essai relue sous verrou ; appel au service inconnu `failed`
  (`service-inconnu`) sans bloquer la file ; tentative interrompue à l'arrêt non conclue ; minuteur exécuté à
  l'instant de la base ; https exigé pour le point de jeton ; en-têtes construits à l'abri (aucun secret dans
  un message d'exception) ; refus au démarrage des valeurs à caractère de contrôle et du http non admis.
- Refus de démarrer avec une adresse à l'essai ; passage spontané coupé à l'essai ; transitions système hors de
  `_allowed` et de l'OpenAPI ; les mêmes tests à deux moteurs.

### Non fait

- ~~`conges` ne reçoit ses primitives qu'à l'étape 7.~~ Fait à l'étape 7 (`docs/conception-primitives.md`, section 19) : `conges` passe en `defar-modele/2` (classement nocturne, déclaration au SIRH en OAuth 2, transition système) ; `modele.json` et `essai.json` de `applications/conges` et des ressources de test du socle régénérés par `outils/modeles-de-test.sh` ; aucune ligne du socle changée. Socle 1253 tests, 0 échec ; fabrication 33/33 scénarios, 1000 contrôles dérivés sur 1000 (`minuteurs` 10/10, `appels` 22/22, `reference` 106/106) ; comparaison différentielle 7606 requêtes, aucun écart non expliqué.
- Étape 8 des primitives (assistant et studio) : outillage seul, aucune ligne du socle ni des modèles livrés (`modele.json` des trois applications de référence identiques octet pour octet). Seul effet sur cette cible : après la relecture de l'étape 8, le bon des applications à primitives (`conges`, `epreuve-primitives`) dit les traitements planifiés et les services par les phrases du studio (section 9.4), chaîne de fabrication commune (`src/fabrication/`).
- Aucun écran d'exploitation de la file des appels en échec (lecture et traitement en SQL).
- Parcours Keycloak et migrations de bout en bout : non rejoués (ni l'authentification ni les migrations des
  tables du modèle n'ont changé ; la migration des tables du système est couverte par `MigrationTest`).

## Pièces jointes lues par un approbateur sans rôle (décision 15 du second pilote, 8 décembre 2026)

Décision 15 de `docs/analyse-pilote-formulaires.md` (constat 10 ter) : qui lit une fiche télécharge le fichier
que porte un de ses attributs `file` ou `image`, approbateur actuel ou ancien sans rôle sur l'entité compris,
et rien de plus.

### Fait et vérifié

- `moteur/Lecture.lireFichier` ne saute plus les entités sur lesquelles l'utilisateur n'a aucun rôle : le
  fichier se lit si un enregistrement vivant le porte dans un attribut que l'utilisateur lit sur cet
  enregistrement, selon `Moteur.acces` (rôles filtrés, ou approbateur désigné d'un circuit ouvert ou clos),
  c'est-à-dire la règle de `Lecture.visible`. Le déposant le lit toujours. Fichier d'un autre enregistrement,
  fichier orphelin, fichier inexistant : même `404` « fichier inconnu ».
- La lecture (`Lecture.visible`) n'a pas changé ici : elle laissait déjà lire et décider un approbateur sans
  rôle. C'est la référence qui le refusait (`403` avant la visibilité, lecture et transition comprises) ; elle
  suit désormais le socle (`visible`, `moteur.js`). Contrat et `execution.md` précisés.
- Le circuit doit porter sur l'entité (relecture) : `processus/Approbations.estApprobateur` et
  `conditionApprobateur` filtrent aussi sur la colonne `entite` (`MoteurDeWorkflow.estApprobateur` reçoit
  l'entité) ; la référence fait de même (`a.entity === ref`, `workflow.js`). Depuis la décision 15, ce test est
  la seule barrière d'un utilisateur sans rôle : il ne doit pas dépendre de l'unicité des identifiants entre
  entités (aucune collision possible aujourd'hui : UUID).
- Test : `api.FichiersDesApprobateursTest` (5 tests, suivi-achats retouché : moussa et fatou sans rôle sur
  `DemandeAchat`) — approbateur en attente lit et télécharge, évalue les conditions d'affichage, mais ne liste
  pas, ne déclenche pas `annuler` (`403 transition-forbidden`) et ne modifie pas (`403`) ; non-approbateur sans
  rôle `403` sur la fiche et sur les conditions (demande existante ou non), `404` identique à un fichier absent
  sur le fichier ; approbateur d'un autre enregistrement et fichier orphelin `404` ; fichier remplacé (`404`
  sur l'ancien, `200` sur le nouveau) puis demande supprimée (`404` pour l'approbateur, `200` pour la
  déposante) ; circuit d'une autre entité pour le même identifiant : pas approbateur ; ancien approbateur, après
  sa décision, lit et télécharge. Sans la correction des fichiers : 2 échecs sur les 3 premiers ; sans le filtre
  sur l'entité : 1 échec.

### Contrôles

| Contrôle | Commande | Résultat |
|---|---|---|
| Tests du socle, base comprise | `DEFAR_TEST_JDBC_URL=… mvn -q -o -f cibles/spring-react/pom.xml install` | sortie 0 ; socle : **1258 tests, 0 échec, 0 erreur, 0 ignoré** (1253 avant : +5 `FichiersDesApprobateursTest`), plus les 2 tests de l'application suivi-achats |
| Fabrication (commandes de la CI) | `npm run fabriquer -- examples/<app> --catalogue examples/catalogue --cible spring-react --sortie …` | gestion-salles, suivi-achats, conges, epreuve-primitives : rangs 0 à 5 verts, scénarios rejoués 22/22, 45/45, 33/33, 11/11 |
| Modèles livrés | `node bin/resoudre.js examples/<app> --catalogue examples/catalogue --sortie …` puis `cmp` | `modele.json` de gestion-salles, suivi-achats et conges identiques |

### À reporter sur dotnet-react à sa reprise

- `lireFichier` sans le saut des entités sans rôle ; lecture d'un enregistrement par un approbateur sans rôle
  (visibilité avant le refus `403`) ; circuit filtré sur l'entité dans `estApprobateur` ; les mêmes cinq tests.

### Non fait

- Un fichier porté par une **ligne de composition** ne se télécharge que par son déposant, dans les deux
  moteurs : la ligne n'a pas de rôle propre ni de circuit, et `lireFichier` ne remonte pas à son parent. Aucun
  exemple n'en a ; à traiter avec E14 (pièce jointe par ligne).
- Le client web ne saura pas montrer la fiche à un approbateur sans rôle : `/api/meta/app` lui sert les écrans
  de ses fonctionnalités mais retire l'entité sur laquelle il n'a aucun rôle (constaté sur la référence). Le
  serveur est prêt ; l'interface reste à faire (et à trancher : servir l'entité en lecture à qui est
  approbateur d'au moins un de ses circuits ?).

## Paramètres applicatifs (chantier 5, étape 3, 8 décembre 2026)

Étape 3 de `docs/conception-parametres.md` (section 14) : le socle exécute les paramètres applicatifs d'un
modèle résolu (`settings`, droits `settings` des rôles de module, capacité `settings/1`), comme la référence
(`src/execution/parametres.js`). Écarts consignés dans la note « Étape 3 réalisée » de la conception.

### Fait et vérifié

- **Modèle** : `Modele.parametres` (rubrique `settings`, admise en `defar-modele/2` seulement),
  `RoleModule.parametres` (droit `write` exigé), `settings/1` dans `Modele.CAPACITES` et dans les capacités
  déclarées par `cible.js`.
- **Tables du système, version 5** : `defar_parametre` (une ligne par paramètre changé au moins une fois :
  valeur `jsonb`, `est_defaut`, `version`, auteur, date) et `defar_parametre_journal` (avant, après, retour au
  défaut, auteur `NULL` pour « Système »). Créées pour toute application, à sa prochaine migration.
- **Opérateur `setting`** (`Operateurs`, `Evaluateur`, code `parametre-applicatif-inconnu`) ; dans un filtre
  traduit en SQL, la valeur est **liée** comme paramètre de la requête (`TraducteurFiltres`,
  `SousEnsembleTraduisible`). Lecture paresseuse par transaction (`Magasin.constante`) : aucune requête si
  aucun paramètre n'est consulté, puis la même valeur jusqu'à la fin de la transaction (une réaction d'un lot
  ne voit pas un changement fait entre-temps par une autre transaction).
- **Routes** (`moteur/ParametresApplicatifs`, `api/Routeur`), servies seulement si le modèle déclare des
  paramètres : `GET /api/settings`, `PUT` et `DELETE /api/settings/{module}/{nom}` (corps `DELETE`
  facultatif, `_version` facultatif), `GET …/history` paginé ; mêmes statuts et messages que la référence
  (`404`, `400`, `403`, `409`, `422 format|range`). Verrou par `INSERT … ON CONFLICT DO NOTHING` puis
  `SELECT … FOR UPDATE` : deux premiers `PUT` concurrents donnent `200` et `409`, jamais `500`.
  `/api/meta/app` sert `settings` (paramètres modifiables), l'OpenAPI par utilisateur les schémas
  `Parametre` et `ChangementDeParametre` ; `POST /api/essai/reinitialiser` accepte `settings` (contrôlés
  avant tout, `400` sinon ; posés après les données, avant les processus, en version 1 sans journal).
- **Migration** (`migrations/ParametresEnMigration`, `Migration.suivante`) : définition resserrée (bornes,
  codes, type) → les valeurs en service devenues invalides reviennent au défaut, journalisées « Système » ;
  défaut changé ou paramètre retiré → « À SAVOIR » ; renommage tracé (genre `parametre` de
  `defar-renommages/1`, `Correspondance.parametres`) → `UPDATE` de la valeur et du journal, renommage ambigu
  écarté.
- `ControleurApi` lit le corps de tout `DELETE` ; CORS admet `PUT`.

### Tests

| Classe | Tests | Ce qu'elle prouve |
|---|---|---|
| `expressions.VecteursParametresTest` | 28 | vecteurs `expressions` de `tests/vecteurs/parametres.json` (lecture, comparaisons, règle paramétrée, erreurs) |
| `expressions.VecteursFiltresSqlTest` | +5 | vecteurs `filtres` de `parametres.json` traduits en SQL, valeur liée |
| `migrations.MigrationDesParametresTest` | 9 | tables v4→v5, défaut changé, bornes resserrées / minimum relevé / type changé (journal « Système », rejeu idempotent), bornes élargies, code retiré, renommage tracé, sans trace, ambigu, lecture de la trace |
| `api.ParametresApplicatifsTest` | 11 | capacité et droits, méta et OpenAPI identiques à la référence par persona, application sans paramètre, refus dans l'ordre du contrat, modification / retour au défaut / journal, réinitialisation, filtre de liste avec valeur liée (0, 10, 41), deux instances, deux premiers `PUT` concurrents, valeur changée entre deux réactions d'un lot |

Modèle de test `parametres` (`socle/src/test/resources/defar/parametres/`) : gestion-salles avec les
paramètres de `tests/projets/parametres.js` (`avecParametresDuSocle`, dont `seuilPreparation` lu par le
`when` d'un abonnement), résolu par `outils/modele-parametres.mjs`, appelé par `outils/modeles-de-test.sh`.

### Contrôles

| Contrôle | Commande | Résultat |
|---|---|---|
| Tests du socle, base comprise | `DEFAR_TEST_JDBC_URL=… mvn -B -o -f cibles/spring-react/pom.xml install` | BUILD SUCCESS ; socle **1311 tests, 0 échec, 0 erreur, 0 ignoré** (1258 avant : +53), plus les 2 tests de l'application suivi-achats |
| Tests du dépôt | `npm test` | 2872 tests, 2870 réussis, 0 échec, 2 ignorés |
| Applications de référence | `npm run valider` et `npm run scenarios` | cinq applications sans anomalie ; scénarios 22/22, 45/45, 33/33, 11/11, 126/126 |
| Modèles embarqués | `outils/modeles-de-test.sh` puis `cmp` | aucun fichier existant changé ; identiques 19, différents 0 |
| Fabrication d'un projet à paramètres | `npm run fabriquer -- <gestion-salles + avecParametres> --cible spring-react` | rangs 0 à 5 verts, 22/22 scénarios, 797 contrôles ; famille `parametres-applicatifs` **206/206** avec l'oracle (170 sans oracle : 36 contrôles d'effet de plus) ; verdict « conforme avec réserves » |

### Relecture de l'étape 3

- **Migration** : un paramètre ajouté ramène au défaut (journal « Système ») une valeur laissée sous son nom par
  un paramètre retiré plus tôt ; un renommage tracé efface d'abord une telle ligne sous le nom d'arrivée (la
  clé primaire faisait échouer la migration). `MigrationDesParametresTest` : 11 tests (+2).
- **Nombre hors de la portée d'un double** (au-delà de `Double.MAX_VALUE` plus un demi-ulp, que `JSON.parse`
  lit `Infinity`) : refusé en `422 format`, écrit `null`, comme la référence (avant : `range`).
- **Date bornée et montant** : le modèle de test `parametres` gagne `ouverturePlanning` (date, lue par le filtre
  du planning, valeur liée en SQL) et `tarifParticipant` (montant, lu par une condition d'affichage) ;
  `outils/modele-parametres.mjs` écrit aussi `parite.json`, 40 requêtes jouées par la référence (refus `format`
  et `range`, bornes comprises, version, journal, filtre, réinitialisation), que
  `ParametresApplicatifsTest.dateBorneeEtMontantRendentCeQueRendLaReference` rejoue à l'identique.
  `ParametresApplicatifsTest` : 14 tests (+3, dont le journal d'un paramètre fixé à son défaut).

### Choix

- Pas de cache des valeurs entre transactions (point douteux de la conception, à mesurer au rang de charge,
  chantier 10) : la lecture paresseuse limite le coût à une requête par transaction qui lit un paramètre.
- Aucune lecture défensive d'une valeur stockée invalide : la migration est la seule garde, comme dans la
  référence.
- Journal paginé en mémoire, comme les tâches.

### À reporter sur dotnet-react à sa reprise

- Tables `defar_parametre` et `defar_parametre_journal` (version 5 des tables du système), opérateur `setting`
  avec valeur liée en SQL et lecture une fois par transaction, routes `/api/settings` (corps `DELETE` lu,
  verrou sans `500`), clés `settings` de la méta et de l'OpenAPI, `settings` de la réinitialisation, migration
  des paramètres (retour au défaut journalisé « Système », renommage tracé `parametre`), CORS `PUT`, et les
  mêmes tests.

### Démonstrateur `conges` (étape 4)

- `conges` déclare `seuilValidationDrh` (lu par l'étape de la DRH, modifié par la DRH) : `modele.json` et
  `essai.json` de `applications/conges` et de `socle/src/test/resources/defar/conges` régénérés par
  `outils/modeles-de-test.sh` (`settings/1` en plus) ; aucune ligne du socle changée.
- `migrations.DemarrageApresMigrationTest.uneValeurDeParametreChangeeSurvitAUneMonteeDeVersion` : application de
  production démarrée sur `conges` 0.1.0, seuil abaissé à 8 par la DRH, 0.2.0 livrée par une migration sans
  décision (attribut ajouté, défaut 12, maximum 90), valeur 8 relue après redémarrage avec sa version et son
  journal, condition de l'étape de la DRH vraie pour 9 jours ouvrés ; retour au défaut : 12.

| Contrôle | Commande | Résultat |
|---|---|---|
| Tests du socle, base comprise | `DEFAR_TEST_JDBC_URL=… mvn -B -o -f cibles/spring-react/pom.xml install` | BUILD SUCCESS ; socle **1317 tests, 0 échec** (+1), plus les 2 tests de l'application suivi-achats |
| Fabrication (commande de la CI) | `npm run fabriquer -- examples/conges --catalogue examples/catalogue --cible spring-react --sortie …` | rangs 0 à 5 verts, **35/35** scénarios, 1046 contrôles dont `parametres-applicatifs` 44/44 et `reference` 108/108 ; « conforme avec réserves », 29 réserves |
| Comparaison différentielle | `outils/comparer-avec-reference.sh --projet conges --sans-construire` | 7606 requêtes, aucun écart non expliqué (les routes `/api/settings` ne sont pas jouées par cet outil) |
| Modèles embarqués | `outils/modeles-de-test.sh` puis `cmp` | seuls ceux de `conges` changent ; identiques 19, différents 0 après régénération |

### Page du client (étape 5)

- `api.Meta` sert dans `enums`, après les énumérations citées par un membre servi, celles des paramètres de type
  `enum` (comme `src/execution/meta.js`) : la page `/parametres` du client écrit leurs libellés. Le modèle de
  test `parametres` gagne un neuvième paramètre, `niveauDAlerte`, d'une énumération qu'aucun membre ne cite
  (`tests/projets/parametres.js`) ; seul le dossier `socle/src/test/resources/defar/parametres` est régénéré.
  `ParametresApplicatifsTest` (méta identique à la référence, persona par persona, et énumération servie en
  dernier) échoue sans la ligne de `Meta`, passe avec. Maven : BUILD SUCCESS, socle **1317 tests, 0 échec**.

### Non fait

- ~~Le genre `parametre` de la trace des renommages est lu par le socle, mais la chaîne ne le produit pas encore~~
  Fait à l'étape 6 : la trace recueille le genre `parametre` (`src/fabrication/renommages.js`,
  `tests/edition-parametres.test.js`) ; un paramètre renommé par une proposition acceptée garde sa valeur en
  service. Seule une montée de version avec renommage jouée contre Keycloak reste à faire.
- Parcours Keycloak et migrations de bout en bout non rejoués avec un paramètre.

## Rôles réservés à une structure (cloisonnement, étape 3, 9 décembre 2026)

Capacité `organization/1` ([`docs/conception-cloisonnement.md`](../../docs/conception-cloisonnement.md),
décisions 5, 8 et 11 ; [`docs/cibles/spring-react.md`](../../docs/cibles/spring-react.md), « Rôles réservés à
une structure »), portage de `src/execution/organisation.js`.

### Fait et vérifié

- `modele.Organisation` (nouveau), `Modele.organisation` et `Modele.CAPACITES` (+ `organization/1`),
  `RoleModule.pour` (`RoleModule.Condition` : clé, `includeDescendants`). `ChargeurModele` : rubrique
  `organization` dans les rubriques de `/2` ; refuse un rôle qui porte `for` sans la capacité (`/1` comme `/2`),
  la rubrique sans la capacité, la capacité sans la rubrique.
- `moteur.Rattachements` (nouveau) : rôles réservés, rattachement d'une personne (fiche `auth.user`),
  structure par sa clé métier, filtre login × rôle calculé une fois par appel, rôles dont la clé ne désigne
  aucune structure, garde de la décision 5, détection d'une boucle de `parent`.
- `donnees.Magasin.descendants` : une structure et ses descendants en une requête `WITH RECURSIVE … UNION`
  (s'arrête sur une boucle ; `NOT _supprime` quand l'entité a la suppression logique).
- `Moteur.sessionDe` retire les rôles réservés qui ne valent pas, à chaque requête ; `membresDuRole` ne garde
  que les personnes pour qui le rôle vaut. Les personas du jeu d'essai sont inscrits sans calculer leur session
  (le constructeur ne lit plus la base). `api.Meta` n'a pas changé : `moduleRoles`, fonctionnalités, écrans,
  conditions et droits viennent de la session.
- `Ecriture.creer`, `modifier`, `supprimer` appellent la garde (`Moteur.garderOrganisation`) avec les rôles qui
  accordent l'opération ; `Validation` refuse une boucle (`422`, code `cycle` sur `parent`).
- Avertissement au démarrage (`Moteur.avertissementsDeDemarrage`, mêmes textes que `src/execution/demarrage.js`) :
  journalisé par `DemarrageEssai` après le jeu d'essai et par `DonneesDeReferenceAuDemarrage` après les données
  de référence.
- `cible.js` déclare `organization/1` ; projet d'épreuve `examples/epreuve-cloisonnement` (fictif) fabriqué en CI
  sur les deux cibles ; `outils/modeles-de-test.sh` résout aussi l'épreuve pour les tests du socle.

### Tests

| Classe | Tests | Ce qu'elle vérifie |
|---|---|---|
| `api.RolesReservesALEssaiTest` | 6 | rôles de chaque persona de l'épreuve (`includeDescendants`, rattachement au site même, rôles sans `for`), API refusée ou servie ; approbateurs d'un rôle réservé (`membresDuRole`, `awaiting`) ; rattachement changé puis structure déplacée, effet à la requête suivante ; propre rattachement refusé (`403 forbidden`), le reste de sa fiche modifiable ; boucle refusée (`422 cycle`), parent de soi-même compris ; clé changée : trois avertissements, le rôle ne vaut pour personne |
| `modele.ChargeurModeleTest` | +1 (et un test modifié) | refus de la rubrique sans la capacité, de la capacité sans la rubrique ; organisation et conditions lues de l'épreuve ; gestion-salles sans organisation |

### Contrôles

| Contrôle | Commande | Résultat |
|---|---|---|
| Tests du socle, base comprise | `DEFAR_TEST_JDBC_URL=… mvn -B -o -f cibles/spring-react/pom.xml install` | BUILD SUCCESS ; socle **1325 tests, 0 échec, 0 ignoré** (1318 avant), plus les 2 tests de l'application suivi-achats |
| Fabrication de l'épreuve | `npm run fabriquer -- examples/epreuve-cloisonnement --catalogue examples/catalogue --cible spring-react --sortie …` | rangs 0 à 5 verts, **5/5** scénarios, **551/551** contrôles dont `portee` 50/50 et `reference` 43/43 ; « conforme avec réserves », 3 réserves |
| Modèles embarqués | `outils/modeles-de-test.sh` puis `git status` et `cmp` | seul le nouveau dossier `socle/src/test/resources/defar/epreuve-cloisonnement` apparaît ; les trois `modele.json` des applications identiques aux modèles résolus |

### À reporter sur dotnet-react à sa reprise

- Capacité `organization/1` : chargeur, filtre de la session et des approbateurs, garde de la décision 5, code
  `cycle`, avertissement au démarrage, descendants en base.

### Non fait

- La comparaison différentielle (`outils/comparer-avec-reference.sh`) n'a pas été rejouée sur l'épreuve : la
  famille `reference` des contrôles dérivés compare déjà métadonnées, listes et actions permises par persona.
- Aucune entité cloisonnée (`dataScope`, `scope`) : étapes 4 à 6 du chantier.

### Relecture de l'étape 3 (9 décembre 2026)

Huit remarques ([`docs/conception-cloisonnement.md`](../../docs/conception-cloisonnement.md), note « Relecture de
l'étape 3 ») ; ce qui touche cette cible :

- `moteur.VecteursPorteeTest` (nouveau, 13 tests) : les ensembles `structure` et `descendants` de
  `tests/vecteurs/portee.json` rejoués en PostgreSQL. Les structures de chaque organisation sont insérées sans les
  clés étrangères de la table (boucle de deux structures, structure parente d'elle-même, orpheline), plus une fiche
  par structure ; `Magasin.descendants` doit rendre l'ensemble attendu, puis `Rattachements.filtre()` doit faire
  valoir un rôle réservé (`includeDescendants` vrai ou faux, réécrit sur le rattachement du vecteur) exactement aux
  fiches de cet ensemble, et jamais à une personne sans fiche.
- Garde de la décision 5 étendue (`Rattachements.garder`, comme `src/execution/organisation.js`) : l'identifiant
  de connexion (`auth.user.login`) d'une fiche rattachée compte comme le rattachement (ni changer celui de sa fiche,
  ni donner le sien à une autre ; un rôle sans `for` qui l'écrit pour les autres) ; personne ne déplace, ne renomme
  ni ne change de niveau une structure dont dépend son propre rattachement (`Magasin.descendants`), ou dont la clé,
  avant ou après, est celle du `for` d'un rôle qu'il porte (directement ou par les `includes` de ses rôles
  applicatifs).
- `migrations.AvertissementsAuDemarrage` (nouveau) : en production (profil autre que `essai`), l'avertissement
  des rôles réservés à une structure absente est journalisé à la fin du démarrage du contexte
  (`ContextRefreshedEvent`, une fois), que `defar.donnees-de-reference.installer` soit vrai ou faux ; une erreur de
  lecture est journalisée sans empêcher le démarrage. `DonneesDeReferenceAuDemarrage` ne le journalise plus.
  Tests : `migrations.AvertissementsAuDemarrageTest` (3).
- `api.RolesReservesALEssaiTest` : +3 tests (identifiant de connexion d'une fiche rattachée, structure dont dépend
  son rattachement ou que désigne un `for` porté, approbateur muté après l'ouverture du circuit qui ne décide plus :
  la règle `MoteurDeWorkflow.attend` existait déjà ici, le moteur de référence s'y aligne).
- Modèle de test de l'épreuve régénéré (`outils/modeles-de-test.sh`) : escalade vers un rôle réservé désigné par
  une règle `roleMembers`, notification d'une transition à un rôle réservé, persona `rita`, quatre scénarios de plus.

| Contrôle | Commande | Résultat |
|---|---|---|
| Tests du socle, base comprise | `DEFAR_TEST_JDBC_URL=… mvn -B -o -f cibles/spring-react/pom.xml install` | BUILD SUCCESS ; socle **1344 tests, 0 échec, 0 ignoré** (1325 avant), plus les 2 tests de l'application suivi-achats |
| Fabrication de l'épreuve | `npm run fabriquer -- examples/epreuve-cloisonnement --catalogue examples/catalogue --cible spring-react --sortie …` | rangs 0 à 5 verts, **9/9** scénarios, **642/642** contrôles dont `portee` 69/69 ; « conforme avec réserves », 3 réserves |
| Modèles embarqués | `outils/modeles-de-test.sh`, `git status`, `cmp` | seul `socle/src/test/resources/defar/epreuve-cloisonnement` change ; les trois `modele.json` des applications identiques aux modèles résolus |

### Cloisonnement, étape 4 du chantier (9 décembre 2026)

L'étape 4 ([`docs/conception-cloisonnement.md`](../../docs/conception-cloisonnement.md), note « Étape 4 réalisée »)
réalise `dataScope` et `scope` dans le moteur de référence ; cette cible ne les exécute qu'à l'étape 5. Ce qui la
touche dès maintenant :

- `ChargeurModele` refuse une entité cloisonnée (`behaviors.dataScope`) ou un rôle à portée (`scope`) sans la
  capacité `dataScope/1`, y compris dans un modèle `defar-modele/1` (avant : `dataScope` retiré en silence) ;
  `dataScope/1` n'entre pas dans `Modele.CAPACITES`, un modèle qui la requiert est donc refusé au chargement.
  Test : `modele.ChargeurModeleTest.cloisonnementSansLaCapacite` (+1).
- La chaîne refuse l'épreuve étendue sur cette cible au rang 2, avant d'assembler (« la cible spring-react ne sait
  pas exécuter dataScope/1 ») ; la CI vérifie ce refus au lieu de fabriquer l'épreuve, jusqu'à l'étape 5.
- Le modèle de test `socle/src/test/resources/defar/epreuve-cloisonnement` reste celui de l'étape 3 (figé) :
  `outils/modeles-de-test.sh` ne le régénère plus d'ici l'étape 5 ; les tests de `for` du socle s'y appuient.

| Contrôle | Commande | Résultat |
|---|---|---|
| Tests du socle, base comprise | `DEFAR_TEST_JDBC_URL=… mvn -B -f cibles/spring-react/pom.xml install` | BUILD SUCCESS ; socle **1345 tests, 0 échec, 0 ignoré** (1344 avant) |
| Fabrication de l'épreuve | `npm run fabriquer -- examples/epreuve-cloisonnement --catalogue examples/catalogue --cible spring-react --sortie …` | refusée au rang 2 : « ne sait pas exécuter dataScope/1 », rien n'est assemblé (attendu jusqu'à l'étape 5) |

### Cloisonnement des données, étape 5 du chantier (9 décembre 2026)

Capacité `dataScope/1` ([`docs/conception-cloisonnement.md`](../../docs/conception-cloisonnement.md), décision 10
et note « Étape 5 réalisée » ; [`docs/cibles/spring-react.md`](../../docs/cibles/spring-react.md), « Cloisonnement
des données par structure »). Ce qui change :

- `modele` : `Entite.cloisonnement()` (`Comportements` gagne le chemin `dataScope`), `RoleModule.Portee`
  (`structure`, `descendants`, `all`, `level` et son code), `Modele.CAPACITES` (+ `dataScope/1`) ; le chargeur lit
  `behaviors.dataScope` et `scope`, garde ses refus sans la capacité et refuse `dataScope/1` sans `organization/1`.
- `donnees.Magasin` : `sousArbre`, `dansLeSousArbre` (condition `IN (WITH RECURSIVE …)`) et `ancetreDeNiveau`
  (remontée récursive jusqu'au premier ancêtre d'un niveau).
- `moteur.Cloisonnement` (nouveau) : portée d'un rôle pour une personne (racine et ensemble gardés dans la mémoire
  de la transaction), structure d'une ligne le long du chemin, condition SQL des listes et agrégats jointe le long
  du chemin, chemins qui traversent une entité cloisonnée.
- `Moteur.acces`, `Lecture` (listes, liste d'une relation, `fields`, recherche, règles du filtre du client,
  plusieurs-plusieurs), `Agregation`, `Ecriture` (défaut de la relation directe, cibles cachées gardées, auteur
  transmis aux lignes de composition), `Validation` (9a), `Rattachements` (« transverse » : sans `for` et de portée
  absente ou `all`), `processus.MoteurDeWorkflow` (approbateurs et escalades réduits, approbateur hors portée,
  `set` qui sort de la portée), `Notifications` et `Evenements` (destinataires réduits par l'enregistrement).
- `api.Meta` sert `behaviors.dataScope` comme la référence (sans quoi la famille `reference` relevait dix écarts).
- `cible.js` déclare `dataScope/1` ; `outils/modeles-de-test.sh` régénère de nouveau l'épreuve ; la CI la fabrique.
- Tests : `api.CloisonnementALEssaiTest` (nouveau, 18), `moteur.VecteursPorteeTest` (+4 : tous les ensembles, les
  quatre formes, par l'ensemble et par la condition SQL sur deux chemins, et 28 appartenances),
  `modele.ChargeurModeleTest` (+1, et le refus de l'étape 4 devenu « requiert organization/1 ») ;
  `api.RolesReservesALEssaiTest` suit le modèle régénéré (rôles à portée dans la session).

| Contrôle | Commande | Résultat |
|---|---|---|
| Tests du socle, base comprise | `DEFAR_TEST_JDBC_URL=… mvn -B -f cibles/spring-react/pom.xml install` | BUILD SUCCESS ; socle **1368 tests, 0 échec, 0 ignoré** (1345 avant) |
| Fabrication de l'épreuve | `npm run fabriquer -- examples/epreuve-cloisonnement --catalogue examples/catalogue --cible spring-react --sortie …` | rangs 0 à 5 verts, **19/19** scénarios, **1803/1803** contrôles dont `reference` 109/109, `cloisonnement` 460/460, `portee` 89/89 ; « conforme avec réserves », 3 réserves (catalogue et parties à implémenter, comme sur la référence) |
| Fabrication des autres applications | même commande | gestion-salles 593/593, suivi-achats 1412/1412, conges 1048/1048, epreuve-primitives 165/165 ; toutes « conforme avec réserves » |
| Modèles embarqués | `outils/modeles-de-test.sh`, `git status`, `cmp` | seul `socle/src/test/resources/defar/epreuve-cloisonnement` change ; les trois `modele.json` des applications identiques aux modèles résolus |
| Coût (point douteux 9b) | programme de mesure hors dépôt, 10 000 demandes, 2 000 structures | chemin 9b vérifié en 150 à 200 ns ; page de 50 lignes +2 à +36 ms selon la portée (détail dans la conception) |

#### À reporter sur dotnet-react à sa reprise

- Capacité `dataScope/1` : chargeur (`behaviors.dataScope` en segments, `scope` de chaque rôle, refus sans la
  capacité en `/1` comme en `/2`, `dataScope/1` sans `organization/1` refusée), `Modele.CAPACITES` et descripteur
  de la cible.
- Portée calculée en base à chaque requête : sous-arbre en `WITH RECURSIVE` (`Magasin.sousArbre`,
  `dansLeSousArbre`), `{ level }` par la remontée au premier ancêtre du niveau (`ancetreDeNiveau`), ensemble gardé
  pour la requête ; condition jointe le long du chemin, composée par un « et » avec le filtre de chaque rôle, dans
  les listes, listes d'une relation, agrégats, fiche, pièces jointes et désignations ; rejouer les 30 ensembles et
  28 appartenances de `tests/vecteurs/portee.json` (comme `VecteursPorteeTest`).
- Écritures : création ou modification hors portée `403`, `set` d'une transition qui sort de la portée `403`,
  défaut de la relation directe (`/defaults` compris) ; « transverse » = sans `for` et de portée absente ou `all`.
- Canaux de la décision 9 : 9a (cible nouvelle cachée = identifiant inexistant, à l'écriture et aux trois
  validations à blanc), 9b (suite omise de `fields`, `403` filtre, tri, colonne d'agrégat, `400` pour la règle
  d'un filtre du client, pas de recherche `q` au-delà), 9c (approbateurs, escalades, destinataires, `roleMembers`
  réduits ; approbateur hors portée qui ne décide plus), 9d (plusieurs-plusieurs : cibles visibles seules, cibles
  cachées gardées à l'écriture).
- `Meta` sert `behaviors.dataScope`, comme la référence (sans quoi la famille `reference` relève des écarts).

### Cloisonnement : relecture de l'étape 6 (9 décembre 2026)

- **Migration** (`migrations/Migration.java`, `cloisonnements`) : une entité qui existait et devient cloisonnée
  (`behaviors.dataScope` ajouté), ou dont le chemin de cloisonnement change, donne une remarque « À SAVOIR » :
  les enregistrements sans structure au bout du chemin ne sont vus que des rôles `all` ; requête de décompte jointe
  le long du chemin (`LEFT JOIN`, vivants seulement) et, pour une relation directe portée par l'entité, un `UPDATE`
  à adapter (structure désignée par sa clé). La base ne change pas pour autant (section 11 de la conception).
- **Notification d'un abonnement par `roleMembers`** (`processus/Notifications.destinataires`,
  `Moteur.avecReferenceDeDesignation`) : l'enregistrement de l'événement sert de référence de désignation à
  l'évaluation de `notify.to` ; `roleMembers` le prend quand les données évaluées ne sont pas une vue (charge
  utile). Réduite à la portée comme `{ role }`.
- **Validation à blanc avec un `id`** (`moteur/Ecriture.verifier`) : toujours une modification ; un enregistrement
  caché et un identifiant inexistant reçoivent le même `404` (après le droit sur l'entité), `?transition=` compris
  (`400` seulement pour un enregistrement visible).
- Le refus (`400`) d'un filtre ou d'un tri du client qui traverse une relation vers plusieurs existait déjà ;
  la référence s'y aligne, et la famille `portee` le contrôle sur les deux cibles.

| Vérification | Commande | Résultat |
|---|---|---|
| Tests du socle, base comprise | `DEFAR_TEST_JDBC_URL=… mvn -B -f cibles/spring-react/pom.xml install` | BUILD SUCCESS ; socle **1374 tests, 0 échec** (`MigrationTest` +3, `CloisonnementALEssaiTest` +3) |
| Fabrication de l'épreuve | `npm run fabriquer -- examples/epreuve-cloisonnement … --cible spring-react` | rangs 0 à 5 verts, 19/19 scénarios, **2149/2149** contrôles (`portee` 320, `reference` 118) |
| Autres applications | même commande | gestion-salles 593, suivi-achats 1412, conges 1048, epreuve-primitives 165 : inchangés |

#### À reporter sur dotnet-react à sa reprise

- Remarque « À SAVOIR » d'une entité qui devient cloisonnée ou change de chemin (`Migration.cloisonnements`) :
  décompte joint le long du chemin, `UPDATE` à adapter pour une relation directe, chemin ancien rapporté aux noms
  nouveaux par les renommages tracés ; la migration est écrite même sans instruction (relecture de l'étape 8).
- Destinataires `roleMembers` d'un abonnement réduits par l'enregistrement de l'événement (référence de
  désignation).
- **Changement de comportement**, même sans cloisonnement : `POST …/validate` avec un `id` inexistant répond `404`
  (plus une création à blanc), comme un enregistrement caché ; `?transition=` avec un `id` : `400` si visible,
  `404` sinon.
- Refus `400` d'un filtre ou d'un tri du client à travers une relation vers plusieurs (s'il manque à la cible).

### Cloisonnement : relecture de l'étape 8 (9 décembre 2026)

- **Migration d'une entité cloisonnée par un chemin déjà présent** (`migrations/Migration.java`) : le schéma ne
  change pas (relation existante, `demandeur.structure` par exemple), mais la migration est désormais écrite :
  un fichier sans instruction, que Flyway applique, dont l'en-tête dit « Schéma inchangé » et qui garde la remarque
  « À SAVOIR » avec son décompte (et l'`UPDATE` d'une relation directe) en commentaire. Avant, aucun fichier
  n'était écrit et la requête se perdait (seul le texte restait, en console et dans `fabrication.json`).
  `Migration.vide()` veut dire « rien à écrire » (`sql` vide) ; les autres remarques « À SAVOIR » sans instruction
  (paramètres, données de référence, attribut devenu obligatoire) ne font toujours pas écrire de fichier.
  `fabriquer.js` dit « schéma inchangé, remarques « À SAVOIR » et leurs requêtes en commentaire ».
- Tests : `MigrationTest` (39) : le cas « relation existante » attend la migration de remarques, et un nouveau
  cas (`DemandeAcces` cloisonnée par `demandeur.structure`) écrit V1 et V2, les fait appliquer par Flyway, puis
  passe le décompte tel quel. Sans la correction : 2 échecs sur 39.

## Historique des actes (chantier 18, étape 2, 14 décembre 2026)

Portage de l'historique des actes du cycle de vie de la référence (`src/execution/historique.js`,
`docs/conception-documents.md`, section 4 et décision 13). Le contrat de la cible déclare `historique: true` : les
constats `history` des scénarios sont rejoués au rang 3 et la réserve « Historique » du bon disparaît.

### Fait et vérifié

- **Table `defar_historique`** (tables du système **version 6**, `Schema.VERSION_SYSTEME`) : `id`, `rang`
  (séquence `defar_ordre`), `entite`, `enregistrement` (uuid, indexé), `sorte`, `instant`, `par`, `par_libelle`,
  `transition`, `circuit`, `circuit_ouvert`, `etape`, `etape_rang`, `issue`, `etat_depart`, `etat_arrivee`,
  `etape_ouverte_le`, `libelles` (jsonb), `valeurs` (jsonb), `source`. Les trois colonnes `etat_depart`,
  `etat_arrivee` et `etape_ouverte_le` s'ajoutent à la liste de la conception : `from`, `to` et `openedAt` d'une
  entrée doivent être gardés. Jamais purgée.
- **Écriture dans la transaction de l'acte** (`processus.Historique`, appelé par `Ecriture.creer` et `supprimer`,
  `MoteurDeWorkflow.franchir`, `ouvrir`, `approuver`, `avancer`, `fermerCircuits`) : `created` après la
  validation ; `transition` avec ses libellés (transition, état de départ, d'arrivée), `from`, `to` et les valeurs
  exigées lues sur l'enregistrement ; `step` à chaque décision (valeurs exigées de la transition du circuit) et à
  chaque étape passée, au nom du système, `openedAt` à l'instant du passage ; `closed` avec le libellé du circuit
  et `closedBy` (la transition, ou `deleted` au nom de qui supprime). Ordre de la référence. Rien pendant un
  chargement : `Moteur.pendantUnChargement` (drapeau par fil) enveloppe `Chargement.charger` et l'installation des
  données de référence ; un acte refusé ou une validation à blanc annule la transaction, journal compris.
- **Route** `GET /api/data/{module}/{entité}/{id}/_history` (`Routeur`, déclarée avant `:relation`) : `404` pour
  une entité sans workflow (« « Salle » n'a pas de cycle de vie, donc pas d'historique »), règle de la fiche
  (`Lecture.visible`), valeurs filtrées par le niveau de lecture et liens `{ id, _display }` (plusieurs-plusieurs :
  cibles vivantes et visibles), ordre des clés de la référence, pagination 50/200. `POST /api/essai/observer`
  avec `history: true` sert le journal sans droits (liens `{ id, key, _display }`).
- **OpenAPI** : chemin `…/{id}/_history` (`historique.<n>`), schéma `EntreeHistorique` (`source` : `engine` ou
  `reconstitue`), paramètre `tailleHistorique` ; égal au document de la référence pour les cinq personas
  (`EcartsDuContratTest`, documents régénérés).
- **Migration 5 → 6** (`migrations.ReconstitutionDesCircuits`, appelée par `Migration.suivante` quand la base est
  en version 5 ou moins) : la table est créée, puis les circuits clos de `defar_approbation` sont reconstitués une
  fois, après les renommages (les entités y ont déjà leur nouveau nom) : une entrée `step` par étape décidée ou
  passée, une entrée `closed`, `source` « reconstitue », noms lus dans `defar_utilisateur` au moment de la
  migration (login à défaut, « Système » pour une étape passée), libellé du circuit, nom d'étape et transition de
  refus tirés du modèle migré ; ni création, ni transition, ni valeur. Remarque « À SAVOIR » avec la requête qui
  compte les entrées reconstituées.
- **Renommages tracés** (relecture de l'étape 2) : sur une base déjà en version 6, la migration met à jour
  `entite` de `defar_historique` comme des autres tables `defar_*`, puis renomme les clés de `valeurs` des
  membres renommés, une instruction par entité (`Migration.Renommage.clesDeLHistorique`). Une entrée `step`
  garde dans sa colonne `transition` la transition du circuit, qui ordonne les valeurs d'un accord (jamais servie).
- **Outils** : `outils/modeles-de-test.sh` se relance en entier (OpenAPI par persona et `parametres/` régénérés) ;
  la raison `historique` de `outils/comparer-reference.mjs` est retirée ; `--sans-historique` n'est plus utile
  contre le socle.

### Tests

- `api.HistoriqueTest` (8, base) : ordre d'un dernier accord (création, transition, deux accords, étape passée
  par le système, transition, clôture) et forme des entrées (ordre des clés) ; refus (motif, étape rejetée,
  clôture rejetée) ; acte refusé et validation à blanc sans écriture ; jeu d'essai sans journal ; suppression
  (`closed cancelled deleted` au nom du système, `404` ensuite, l'essai observe encore) ; lecture égale à celle de
  la fiche pour les cinq personas, ancien approbateur compris, avant et après le dernier accord (circuit clos :
  l'approbateur intermédiaire et l'auteur du dernier accord lisent encore) ; pagination ; entité sans cycle de vie (`404`,
  route absente de l'OpenAPI).
- `api.HistoriqueDuChargementTest` (1, base) : sur suivi-achats, le jeu d'essai ouvre des circuits dont une étape est
  passée à l'ouverture, et un `given` charge une demande soumise sous le seuil (contrôle budgétaire passé) ; le
  journal reste vide. Sans la garde du chargement (`Moteur.chargementEnCours`), il échoue : `HistoriqueTest` ne le
  voyait pas, le jeu d'essai de gestion-salles n'ouvrant aucun circuit avec une étape passée.
- `migrations.MigrationDeLHistoriqueTest` (3, base) : une base de version 5 avec des circuits approuvé (étape
  passée sans `openedAt`), rejeté (login absent de l'annuaire), annulé et ouvert reçoit la table et exactement
  huit entrées reconstituées, dans l'ordre, avec leurs instants, personnes, libellés et `closedBy` ; une base déjà
  en version 6 ne reconstitue rien ; un membre renommé par l'outillage (`commentaire` → `motif`, l'attribut exigé
  par `rejeter`) renomme la clé de `valeurs`, et le journal servi par le moteur du modèle nouveau garde le motif.
- `MigrationTest` et `MigrationDesParametresTest` : la table `defar_historique` s'ajoute aux écarts attendus
  d'une base de version 3 et 4.
  `MigrationTest` vérifie aussi que le renommage d'une entité met à jour `entite` dans `defar_historique`
  (instruction et donnée) et compte l'instruction des clés de l'historique quand deux membres sont renommés.
- Chaîne : famille de contrôles `historique` (`src/fabrication/controles/historique.js`) et constats `history`
  rejoués au rang 3 sur les cinq projets fabriqués en CI.
- Comparaison différentielle (`outils/comparer-avec-reference.sh`) sans écart non expliqué sur gestion-salles,
  suivi-achats et conges ; elle ne demande pas `…/_history` elle-même (les constats `history` et la famille
  `historique` le font). Migrations de bout en bout (`outils/renommages-bout-en-bout.mjs`) réussies.

### À reporter sur `dotnet-react` (à sa reprise)

Tout : la table (version 6 des tables du système de la cible), l'écriture dans la transaction de l'acte, la route
et l'OpenAPI, la reconstitution des circuits clos à la migration, `historique: true` dans son contrat.

### Non fait

- Les entrées reconstituées n'ont pas de `closedBy` pour un circuit annulé (ni la transition ni la suppression ne
  sont gardées dans `defar_approbation`), et l'`openedAt` d'une étape passée dès son ouverture est déduit.
- Le panneau « Historique » du client n'est pas rejoué contre le socle par Playwright (les parcours tournent sur la
  référence).

## Ressources transportées et fichiers d'essai (chantier des documents, étape 3, 15 décembre 2026)

Ressources non JSON d'un projet (`docs/conception-documents.md`, sections 8 et 9 ; `docs/modele-resolu.md`,
« Ressources »).

- `cible.js` copie les ressources du modèle résolu sous `src/main/resources/defar/ressources/<empreinte>.<extension>`
  (`ecrireRessourcesDuTransport` de `src/ressources.js` ; les fichiers d'essai avec `--essai` seulement) ; la fiche
  de l'application compte les ressources (`ressources`).
- `defar.socle.modele.Ressources` : vérifie, au démarrage, le nom (`<sha256>.<pdf|png|jpg|ttf|otf|csv|xlsx>`) et
  l'empreinte de chaque fichier ; bean de `SocleAutoConfiguration` (lecture `classpath*:defar/ressources/*` par le
  chargeur du contexte, `ResourcePatternUtils.getResourcePatternResolver`) : un fichier mal nommé ou altéré empêche
  l'application de démarrer (`ErreurModele`).
- `JeuDEssai` porte les ressources ; `JeuDEssai.charger(flux, ressources)` refuse un jeu d'essai qui cite un fichier
  d'essai absent (`charger(flux)` garde le comportement d'avant, sans ressource).
- `Chargement` dépose un fichier d'essai cité (`{ resource, name, mediaType }` d'un attribut `file` ou `image`) dans
  `defar_fichier`, sous l'identifiant `Identifiants.deTexte("fichier-d-essai:<empreinte>:<nom>")`, le même que la
  référence, une seule fois par fichier et par nom.

Tests : `essai.FichiersDEssaiTest` (4, dont 1 en base : deux salles citent la même photo, un seul dépôt, octets et
type servis, identifiant épinglé sur celui que calcule la référence) ; `configuration.SocleAutoConfigurationTest`
(`uneRessourceAltereeEmpecheLeDemarrage`, ajouté à la relecture : un contexte démarré par `ApplicationContextRunner`
sur un chargeur qui porte `defar/modele.json` et `defar/ressources/<empreinte>.png` refuse de démarrer, `ErreurModele`
« altérée », puis démarre avec le bon fichier, une ressource vérifiée ; la lecture par le chargeur de la classe, celle
d'avant, ne voyait pas les ressources de ce chargeur et fait échouer le test).

| Vérification | Commande | Résultat |
|---|---|---|
| Tests du socle, base comprise | `DEFAR_TEST_JDBC_URL=… mvn -B -o -f cibles/spring-react/pom.xml install` | sortie 0 ; 1391 + 2 tests, 0 échec, 0 ignoré |
| Cinq projets de la CI | `npm run fabriquer -- examples/<projet> --catalogue examples/catalogue --cible spring-react --sortie …` | conformes avec réserves (5, 4, 29, 5, 4) ; rang 3 entier (23, 45, 35, 11, 19) ; rang 4 entier (646, 1491, 1103, 177, 2275) ; aucune ressource (aucun exemple n'en cite) |
| Copie de gestion-salles avec une photo d'essai | même commande sur la copie | conforme avec réserves (5) ; « Ressources du modèle vérifiées : 1 » au démarrage ; 23/23 au rang 3 ; `GET /api/files/<id>` rend les octets du fichier (même SHA-256) sous l'identifiant que donne la référence |

Les modèles de test (`outils/modeles-de-test.sh`) ne changent pas : aucun projet d'exemple ne cite de fichier d'essai.

Après la relecture (15 décembre 2026) : bean `ressources` lu par le chargeur du contexte, test de contexte
`uneRessourceAltereeEmpecheLeDemarrage` ; `outils/modele-parametres.mjs` passe et écrit les ressources (sorties inchangées).
`DEFAR_TEST_JDBC_URL=… mvn -B -o -f cibles/spring-react/pom.xml install` : sortie 0, 1392 + 2 tests, 0 échec, 0 ignoré ;
les cinq projets de la CI fabriqués comme ci-dessus, mêmes verdicts et mêmes comptes.

### À reporter sur `dotnet-react` (à sa reprise)

La copie des ressources, leur vérification au démarrage et le chargement des fichiers d'essai.

## Documents d'un enregistrement (chantier des documents, étape 5, 15 décembre 2026)

Portage de `src/execution/documents.js` et de `src/pdf/pdf.js` (`docs/conception-documents.md`, décisions 6 à 10 et
17, section 12, étape 5 ; spécification : `docs/cibles/spring-react.md`, « Documents d'un enregistrement »). La
cible déclare `documents/1` (`cible.js`).

- **PDF** : `defar.socle.documents.Pdf` sur Apache PDFBox 3.0.8 (licence Apache 2.0, version exacte hors de la
  gestion de Spring Boot) : inventaire d'un gabarit (forme de la référence), remplissage (texte, cases, boutons radio,
  listes, image d'un bouton), champs en lecture seule sans aplatissement, mention en bas de chaque page, valeurs
  canoniques jointes `valeurs.json`. L'image d'un bouton posée par PDFBox, le marquage en lecture seule sans
  aplatissement et la relecture par la référence (`valeursJointes` de `src/pdf/pdf.js`) sont vérifiés, ce que la
  conception laissait à cette étape (« Image dans un bouton avec PDFBox »).
- **Police par défaut** : DejaVu Sans, copiée de `src/pdf/polices/` dans le jar par le `pom.xml` (`defar/socle/polices/`,
  avec `LICENCE-DejaVu.txt`), embarquée **entière** dans chaque PDF (environ 435 Ko) : PDFBox régénère l'apparence
  des champs avec la police de `/DR`, qu'un sous-ensemble laisserait sans glyphes.
- **Valeurs canoniques** : `defar.socle.processus.Documents` (sources `value`, `step`, `transition`, `show`,
  `status`, `verification`, `blank` ; dernier tour d'un circuit dans `defar_approbation`, entrées dans
  `defar_historique`) ; mise en forme des textes par `defar.socle.moteur.MiseEnForme`, tirée de `Notifications`
  (même rendu des notifications, `Notifications` n'en garde plus de copie).
- **Routes** : `…/{id}/_documents/{nom}` (PDF ou `?format=values`), `/api/documents/verification/{code}`,
  `_allowed.documents`, `documents` d'une entité dans `/api/meta/app`, OpenAPI, `document` de `POST /api/essai/observer`.
- **Production figée** : action `produce` dans la transaction de la transition (`MoteurDeWorkflow`), fichier déposé
  au nom du système, code `defar.socle.documents.CodeDeVerification`, échec de rendu en `422` sans rien écrire.
- **`defar_fichier`, version 7 des tables du système** : colonnes `produit_document`, `produit_enregistrement`,
  `produit_sha256`, `produit_code` (index `ix_defar_fichier_produit_code`) et `specimen` (`boolean NOT NULL DEFAULT
  false`) ; une base en version 6 les reçoit par `ALTER TABLE … ADD COLUMN`, sans décision à prendre.
- **Spécimens** : marque `specimen` posée par `Ecriture` (écriture et chargement du jeu d'essai, qui passe par elle),
  jamais retirée ; `Lecture.lireFichier` la teste avant toute autre règle (`404`) et ne compte jamais un attribut
  `renderOnly` parmi les porteurs ; un spécimen cité par un attribut ordinaire est refusé (`422`, « fichier
  inconnu ») ; seul un fichier que la personne vient de déposer devient spécimen (refusés : document figé, fichier
  d'une autre personne, fichier déjà porté par un autre attribut, `Ecriture.specimenAdmis`) ; le brouillon des
  conditions ignore `renderOnly` et s'évalue dans `Magasin.essayer` ; un dépôt pendant un essai ne touche pas au
  disque ; un attribut devenu `renderOnly` : `Migration.specimens` marque les fichiers qu'il porte déjà.
- **Chargement du modèle** : sans `documents/1`, `ChargeurModele` refuse la rubrique `documents`, la rubrique d'un rôle,
  `renderOnly` et `produce` ; un document dont le gabarit n'est pas parmi les ressources vérifiées empêche le
  démarrage.

Tests : `processus.VecteursDocumentsTest` (23 : les 19 vecteurs de `tests/vecteurs/documents.json` rejoués **en
base** — modèle du vecteur écrit par `outils/modeles-de-test.sh` sous `defar/documents/NN.json`, lignes, fichiers,
tours et entrées d'historique insérés en SQL, puis le calcul de `Documents` —, l'inventaire de `gabarits.json`, le
remplissage du gabarit fictif relu, la police et sa licence, le code de vérification) ;
`migrations.MigrationTest.uneBaseEnVersion6RecoitLesColonnesDesDocuments` ; écarts attendus de la version 7 dans
`MigrationTest`, `MigrationDeLHistoriqueTest` et `MigrationDesParametresTest` ;
`MigrationTest.unAttributImageDevenuRenderOnlyMarqueSesFichiersCommeSpecimens` ; `api.DocumentsALEssaiTest` (9, sur
`epreuve-documents` et ses variantes : rendu qui échoue sans rien écrire, validation à blanc et dépôt pendant un essai
sans fichier laissé, spécimen jamais servi même remplacé et refusé à un attribut ordinaire, spécimen réservé au
fichier que la personne vient de déposer, conditions d'affichage sans marque, gabarit absent qui empêche le démarrage,
persona à deux rôles, équipement hors de la portée vide dans l'aperçu). Le comportement de l'API est aussi vérifié de
bout en bout par le rang 3 (15 scénarios de `epreuve-documents`, constats `document`) et par la famille de contrôles
`documents` au rang 4, comparée à l'exécution de référence.

| Vérification | Commande | Résultat |
|---|---|---|
| Tests du socle, base comprise | `DEFAR_TEST_JDBC_URL=… mvn -B -o -f cibles/spring-react/pom.xml install` | sortie 0 ; 1426 + 2 tests, 0 échec, 0 ignoré (après la relecture ; 1416 à la réalisation) |
| Six projets de la CI | `npm run fabriquer -- examples/<projet> --catalogue examples/catalogue --cible spring-react --sortie …` | conformes avec réserves (5, 4, 29, 5, 4 et 2) ; rang 3 entier (23, 45, 35, 11, 19 et 15) ; rang 4 entier (646, 1491, 1103, 177, 2275 et 740) |
| `epreuve-documents`, famille `documents` | même commande | 302 contrôles sur 302 (177 sur la cible `reference`, sans oracle à comparer) |

`epreuve-documents` est fabriqué en CI sur `spring-react` (job `spring-react`, `.github/workflows/ci.yml`).

### À reporter sur `dotnet-react` (à sa reprise)

Tout : la couche PDF (une bibliothèque PDF .NET, police embarquée, valeurs jointes relues par la référence), les
valeurs canoniques et leurs vecteurs, les routes, `produce` dans la transaction, le code de vérification, les
colonnes de `defar_fichier` (version 7 des tables du système de la cible) et la marque `specimen`,
`documents/1` dans son contrat.

### Non fait

- Le PDF de `spring-react` n'est pas comparé octet à octet à celui de la référence (décision : seules les valeurs
  canoniques se comparent) ; sa mise en page (place de la mention, rendu des champs) n'est vérifiée que par la
  relecture des champs et des valeurs jointes.
- Le menu « Documents » du client n'est pas rejoué contre le socle par Playwright (les parcours tournent sur la
  référence).

## Jetons du thème (chantier des documents, étape 6, 15 décembre 2026)

Portage de la route et des métadonnées des jetons (`docs/conception-documents.md`, décision 10, section 7, étape 6 ;
spécification : `docs/cibles/spring-react.md`, « Ressources » et « Documents d'un enregistrement »).

- **Modèle** : `designSystem.logo` et `font` sont des `{ resource, mediaType }` ; `Moteur.ressourcesDuTheme` les
  relève, `Moteur.verifierRessourcesDuTheme` (appelée par `SocleMoteurAutoConfiguration`) refuse de démarrer si l'un
  manque aux ressources reçues avec le modèle.
- **Route** : `GET /api/meta/assets/{empreinte}` (`Routeur`, anonyme), ouverte sans jeton par
  `SecuriteAutoConfiguration` (`/api/meta/assets/*`, rien en dessous) ; seules les ressources citées par
  `designSystem` (`404` sinon), avec leur type et `Cache-Control: public, max-age=31536000, immutable`.
- **Métadonnées** : `Meta` sert `logo` et `font` sous le chemin `/api/meta/assets/<empreinte>` dans `/api/meta/public`
  et `/api/meta/app` ; `OpenApi` décrit la route (`ressourceDuTheme`, `security: []`) si le modèle en cite.
- **Documents** : `Moteur.policeDesDocuments` donne la police du projet à `Pdf.Remplissage` (`processus.Documents`),
  DejaVu Sans à défaut. PDFBox 3.0.8 n'embarque pas une OTF à contours CFF : le validateur la refuse dans un projet à
  documents (`police-non-embarquable`).
- **Modèles de test** : `outils/modeles-de-test.sh` relancé ; seul `epreuve-documents` change (`modele.json`, logo et
  police sous `ressources/`).

### Tests

| Vérification | Commande | Résultat |
|---|---|---|
| Tests du socle, base comprise | `DEFAR_TEST_JDBC_URL=… mvn -B -o -f cibles/spring-react/pom.xml clean install` | sortie 0 ; 1432 + 2 tests, 0 échec, 0 ignoré (dont `api.JetonsDuThemeTest` 5 et `SecuriteProductionTest` 20, un de plus) |
| Six projets de la CI | `npm run fabriquer -- examples/<projet> --catalogue examples/catalogue --cible spring-react --sortie …` | conformes avec réserves (5, 4, 29, 5, 4 et 2) ; rang 3 entier (23, 45, 35, 11, 19 et 15) ; rang 4 entier (646, 1491, 1103, 177, 2275 et 740) |

### Relecture (15 décembre 2026)

- **Caractères sans glyphe** : `Pdf.remplir` vérifie chaque caractère d'un texte, de l'option choisie d'une liste
  déroulante, des options d'une liste et de la mention (fins de ligne exceptées) avant PDFBox (`exigerGlyphes`), et
  refuse avec le message de la référence (« la police du document ne dessine pas « ç » (champ « reference ») ») ; un
  « No glyph » de PDFBox est reformulé de même. Avant, la référence rendait un glyphe vide et le socle un `422`.
- **Licence inscrite** : `Pdf.interditDEmbarquer` lit `fsType` (table OS/2) et refuse les bits `0x0002` et `0x0200`
  avec le message de la référence, avant que PDFBox ne lève « This font does not permit embedding ».
- **OpenAPI** : la réponse `200` de `ressourceDuTheme` déclare `image/png`, `image/jpeg`, `font/ttf`, `font/otf`
  (`format: binary`), dans l'ordre de la référence.
- **Tests** : `VecteursDocumentsTest.rendusDansUnePolice` rejoue les huit vecteurs « rendus » de
  `tests/vecteurs/documents.json` (polices `fichiers/police-reduite.ttf` et `police-restreinte.ttf`) ;
  `pdfboxRefuseLaPoliceRestreinte` vérifie que PDFBox refuse lui-même la police restreinte.

| Vérification | Commande | Résultat |
|---|---|---|
| Tests du socle, base comprise | `DEFAR_TEST_JDBC_URL=… mvn -B -o -f cibles/spring-react/pom.xml clean install` | sortie 0 ; 1441 + 2 tests, 0 échec, 0 ignoré (dont `VecteursDocumentsTest` 32) |
| Six projets de la CI | `npm run fabriquer -- examples/<projet> --catalogue examples/catalogue --cible spring-react --sortie …` | conformes avec réserves (5, 4, 29, 5, 4 et 2) ; rang 3 entier (23, 45, 35, 11, 19 et 15) ; rang 4 entier (647, 1492, 1104, 178, 2276 et 746 : la famille `anonyme` contrôle désormais `/api/meta/assets`) |

### À reporter sur `dotnet-react` (à sa reprise)

La route `/api/meta/assets`, les chemins dans les métadonnées, le refus de démarrer sans le logo ou la police, et la
police du projet dans les documents (vérifier ce que sa bibliothèque PDF embarque, CFF compris), la garde des
caractères sans glyphe et de la licence inscrite (vecteurs « rendus »), et le contenu binaire de `ressourceDuTheme`
dans l'OpenAPI.

## Documents, étape 7 (15 décembre 2026)

Outillage et approbation (`docs/conception-documents.md`, section 11, étape 7 ; amendement de la décision 8 ;
spécification : `docs/cibles/spring-react.md`, « Documents d'un enregistrement » et « Documents renommés »).

- **Dépôt seul d'un spécimen** : le formulaire du registre (seul `field` d'un attribut `renderOnly` dans un écran
  `form` de l'entité du registre) est servi par le socle ; `api.DocumentsALEssaiTest.leFormulaireDuRegistreSertLeChampDeDepotSeul`
  vérifie que l'écran est décrit, que le dépôt passe et que le spécimen reste illisible par `GET /api/files/{id}`.
- **Renommage d'un document** (relecture, remarque 15, voie a) : la trace `defar-renommages/1` accepte le genre
  `document` (`Renommages.surDocument`) ; `Correspondance` gagne `documents` (renommages sans ambiguïté, même aide
  `renommesSansAmbiguite` que les paramètres, textes des paramètres inchangés) ; `Migration` écrit, pour une base dont
  les tables du système sont en version 7 ou plus, `UPDATE "defar_fichier" SET "produit_document" = '<nouveau>' WHERE
  "produit_document" = '<ancien>'` dans une section « Documents renommés », comptée parmi les instructions
  automatiques. Côté outillage, `src/fabrication/renommages.js` recueille le genre `document` dans les propositions.
- **Tests** : `migrations.MigrationDesDocumentsTest` (2 : un document renommé emporte la marque de ses documents figés,
  rejoué en base ; sans trace la marque reste et un renommage ambigu est écarté). Rejoués avec la base :
  `MigrationDesParametresTest` 11, `MigrationTest` 41, `DemarrageApresMigrationTest` 3, `MigrationDeLHistoriqueTest` 3,
  0 échec.

### À reporter sur `dotnet-react` (à sa reprise)

Le formulaire de dépôt seul du registre, le genre `document` de la trace des renommages et la mise à jour de
`produit_document` à la migration.

## Références séquentielles (chantier des documents, étape 8, 15 décembre 2026)

`docs/conception-documents.md`, section 5 et étape 8 ; spécification : `docs/cibles/spring-react.md`, « Références
séquentielles » ; comportement : `docs/execution.md`, « Références séquentielles ». Capacité `sequences/1`.

### Fait et vérifié

- **Format** : `moteur.Numerotation`, portage de `src/numerotation.js` (analyse, période dans le fuseau de
  l'application, rendu `{n:k}` sans troncature, relecture stricte, clé `module:Entité.attribut`) ;
  `Membre.formatDeSequence()` ; `ChargeurModele.verifierSequences` refuse au démarrage un format invalide et un
  `sequence` sans `sequences/1` (mêmes messages que la référence) ; `Modele.CAPACITES` connaît `sequences/1`.
- **Compteur** : `defar_compteur (attribut, periode, valeur bigint)`, clé primaire `(attribut, periode)`, tables du
  système en **version 8** (`Schema.VERSION_SYSTEME`, `Nommage.TABLE_COMPTEURS`) ; `Magasin.avancerCompteur` (`INSERT …
  ON CONFLICT DO UPDATE SET valeur = valeur + 1 RETURNING valeur`, dans la transaction de l'acte, sans numéro perdu à
  l'annulation) et `Magasin.porterCompteur` (`GREATEST`).
- **Attribution** : à la création (`Ecriture.creer`, attributs de `Moteur.numerotesALaCreation`, ceux qu'aucune
  action `assign` ne cite) ; par l'action `assign` de `MoteurDeWorkflow.franchir`, à sa place parmi `onComplete`, si
  l'attribut est vide ; le chargement (`Chargement.chargerSansHistorique`, `installerLesManquantes`) porte les
  compteurs des lignes numérotées avant d'ouvrir les circuits.
- **Migrations** : `Migration.compteursRenommes` réécrit `defar_compteur.attribut` pour un attribut numéroté ou une
  entité renommés (ancienne base en version 8 ou plus) ; `Migration.periodesDeNumerotation` dit en « À SAVOIR » un
  changement de période du format.
- **Tenue du verrou** (point douteux de la section 16 de la conception) : mesurée sur `epreuve-documents`, 29 ms en
  médiane pour une soumission qui attribue, 75 ms quand la même transition produit aussi le bon (le rendu tient la
  ligne du compteur une cinquantaine de millisecondes) ; chiffres dans `docs/cibles/spring-react.md`.

### Tests

`moteur.VecteursNumerotationTest` (54 : vecteurs de `tests/vecteurs/numerotation.json` en mémoire et, pour les
compteurs, en base ; transaction annulée ; huit connexions simultanées, 200 numéros sans doublon ni trou),
`api.NumerotationALEssaiTest` (5, par l'API sur `epreuve-documents`), `migrations.MigrationDesCompteursTest` (5).
Attendus mis à jour pour la table nouvelle : `SchemaSqlTest`, `MigrationTest` (versions 3 et 6),
`MigrationDeLHistoriqueTest`, `MigrationDesParametresTest`. Modèles de test régénérés (`outils/modeles-de-test.sh` :
`business-lifecycle` 2.5.0 partout ; `epreuve-documents` numérote ses demandes et reçoit ses jetons du thème et
l'écran du registre de l'étape 7).

### Relecture de l'étape 8 (15 décembre 2026)

- **Écriture interne** : `Ecriture.creer` et `Ecriture.modifier` refusent d'écrire un attribut numéroté même avec
  l'option `interne` (enfant de composition, réaction, `creerParLeSysteme`, `modifierParLeSysteme`) ; un numéro
  attribué ne change jamais (`attribute-not-writable`).
- **Borne du rang** : `Numerotation.RANG_MAXIMAL` (2^53 - 1, commune avec la référence) ; une largeur écrite avec un
  zéro de tête (`{n:05}`) est refusée comme par `src/numerotation.js`.
- **Attribut existant devenu numéroté** : remarque « À SAVOIR » de `Migration.periodesDeNumerotation`
  (`devenuNumerote`, requête des valeurs ; renvoi à la décision « À DÉCIDER » de l'index unique s'il n'était pas
  unique) ; bean `moteur.CompteursAuDemarrage` (`SocleMoteurAutoConfiguration`, hors essai, après
  `VerificationAuDemarrage`) qui porte chaque compteur au plus grand numéro en base suivant le format, lignes
  supprimées comprises (`Magasin.porterCompteur` statique, `GREATEST`).
- **Tests** : `NumerotationALEssaiTest` passe à 13 (passage de l'année à Paris par l'horloge d'essai ; classes
  imbriquées `ALaCreation`, 4, sur `numerotation-creation`, et `DansUneComposition`, 3, sur
  `numerotation-composition`, modèles résolus par `outils/modeles-numerotation.mjs`, appelé par
  `outils/modeles-de-test.sh`) ; `VecteursNumerotationTest` à 57 (borne commune, rang au-delà, zéro de tête) ;
  `MigrationDesCompteursTest` à 6 (attribut existant devenu numéroté : un « À DÉCIDER », la remarque, script
  joué, compteur porté à 12 au démarrage, second démarrage sans effet). Mutant : les gardes d'`Ecriture`
  ramenées à `!interne` font échouer trois tests de `NumerotationALEssaiTest`.

### À reporter sur `dotnet-react` (à sa reprise)

La table des compteurs et ses deux instructions, l'attribution à la création et par `assign`, le portage des
compteurs au chargement et au démarrage, le refus d'une écriture interne d'un attribut numéroté, la borne du rang,
le renommage des compteurs et les remarques de période et d'attribut devenu numéroté à la migration, les vecteurs
`numerotation.json`.

## Reprise de données (chantier 3, étape 3, 17 décembre 2026)

Portage de `src/execution/reprise.js` et de `src/tableur/` ([`conception-reprise.md`](../../docs/conception-reprise.md),
section 0, qui l'emporte, et section 15, étape 3) ; spécification : [`docs/cibles/spring-react.md`](../../docs/cibles/spring-react.md),
« Reprise de données ». La cible déclare `import/1`. Point de départ : le code `spring-react` de la branche
`claude/keen-pasteur-kt351a` (jamais fusionnée), repris puis ramené au contrat de la référence et à la section 0.

### Fait et vérifié

- **V1 en CSV seul** (section 0.8) : commons-csv 1.14.1 derrière un décodage strict (`tableur.Csv`,
  `tableur.LectureDuLot`) ; ni xlsx ni Apache POI. 10 000 lignes et 10 Mio au plus.
- **Aucune valeur de cellule dans un message** : conversions (`tableur.Conversions`) aux messages fermés de la
  référence ; une valeur d'énumération est cherchée dans la table des valeurs, puis par code, puis par libellé ;
  une liste de clés vide ou à morceau vide est refusée sans citer la cellule.
- **Moteur des lots** (`moteur.Reprises`, portage de la référence) : fenêtre `{ open, until, reason }`
  (`DEFAR_REPRISE_DE_DONNEES_JUSQUA` et son motif `DEFAR_REPRISE_DE_DONNEES_MOTIF`), lot lié à l'opérateur
  (`import-not-yours`), au fichier, au modèle et au plan confirmé (`import-plan-changed` avec ses écarts), refus dans
  l'ordre de la référence, verrou consultatif sans attente (`409 import-busy`), identité par clé métier ou attribut
  unique, doublons, ordre d'une relation vers soi (`cycle`), `existe`, `modifie-depuis`, `etat-*`, `correctClosed`,
  `hors-de-toute-portee`, `unscoped`, exemptions nommées, prévision des circuits au contrôle
  (`circuit-sans-approbateur`, `circuit-franchi`), compteurs de références séquentielles, marque `_import`
  (`created`, `updated`, `corrected`), historique de source `import`, compte rendu CSV.
- **Ce que lit la page** : `GET /api/imports` donne pour chaque reprise ses colonnes attendues, ses exemptions,
  la fenêtre et son motif, le dernier lot appliqué ; `GET …/runs/{run}` filtre par `outcome` et `column` et compte
  les erreurs par colonne ; une ligne créée ne cite son enregistrement que dans un lot appliqué (la référence fait
  de même depuis cette étape).
- **Auteur déclaré des circuits** : écarté des approbateurs à l'ouverture comme aux étapes suivantes, gardé dans
  la colonne `auteur_declare` de `defar_approbation`.
- **Tables** `defar_reprise` et `defar_reprise_ligne` et colonne `defar_approbation.auteur_declare`, version 9 des
  tables du système ; la colonne `entite` suit un renommage d'entité.
- **OpenAPI** et `/api/meta/session` (`imports`) écrits comme ceux de la référence.
- **Fabrication** : `epreuve-reprise` conforme avec réserves sur `spring-react` (7 scénarios sur 7 au rang 3,
  rang 4 sans écart ; réserves des seuls modules du catalogue, comme sur la référence), fabriqué par le job
  `spring-react` de la CI.

### Tests

`tableur.VecteursImportTest` rejoue `tests/vecteurs/import.json` (CSV, lot trop grand, conversions ; les vecteurs
xlsx et les cellules à formule sont hors de la V1). `configuration.SocleAutoConfigurationTest` éprouve la fenêtre
et son motif. `outils/modeles-de-test.sh` résout `epreuve-reprise`. Les tests propres de la branche d'origine
(essai par HTTP, banc, migrations de la reprise) ne sont pas repris tels quels : ils supposaient un autre contrat ;
la conformité passe par la fabrication.

### À reporter sur `dotnet-react` (à sa reprise)

Lecteur CSV et vecteurs `import.json`, routes et ordre des refus, plan confirmé, jugement par point de reprise,
verrou sans attente, journal et ses deux tables, auteur déclaré, marque `_import`, historique de source `import`,
fenêtre et motif, OpenAPI et session.

### Non fait

- xlsx et compositions (différés par la section 0.8).
- Renommage d'une reprise (nom qualifié) dans les migrations : avec l'outillage, étape 5 du chantier.
- Famille de contrôles `reprise` et section du bon : étape 4.

## Personnes écartées des approbateurs (22 décembre 2026)

`excludeApprovers` d'un circuit (`docs/conception-exclusion-approbateurs.md`, capacité `excludedApprovers/1`) :
`Workflows.Circuit.ecartees`, `MoteurDeWorkflow.designer`, `exclus` et `attend`, refus de `ChargeurModele` sans la
capacité. Aucune table ni colonne nouvelle.

Écart corrigé au passage : l'escalade n'écartait que l'auteur de la soumission ; l'auteur déclaré d'une reprise
pouvait y devenir approbateur, contrairement à la référence et à `docs/conception-reprise.md`. Éprouvé par
`ExclusionDesApprobateursTest.uneRepriseEcarteLAuteurDeclareALEscaladeEtAppliqueLExclusion`, qui échoue sur l'ancienne
écriture.

À reporter sur `dotnet-react` (à sa reprise) : l'option et la capacité, qu'il refuse d'ici là.

## Export d'un tableau (22 décembre 2026)

Étape 1 de `docs/conception-rapports.md` (capacité `exports/1`) : `Exports`, `Tableaux`, `Classeur`, route de `Routeur`,
une seule image des données (`Magasin.lectureSurUneImage`). Aucune table ni colonne nouvelle. Exports égaux à ceux de
la référence sur trois projets (`ExportsTest`).

Écart corrigé au passage, dans les deux moteurs : `screen` désigne le premier tableau que l'utilisateur reçoit, et non
plus un tableau réservé à d'autres rôles (`Lecture.tableauDe`).

À reporter sur `dotnet-react` (à sa reprise) : la route, la capacité, la clé `exports` de `/api/meta/app` et la règle de
`screen`.

## Demandes en cours et mise à jour (22 décembre 2026)

Première part du lot L3 (`docs/conception-mise-a-jour.md`, M4) : `processus.CircuitsAuDemarrage` refuse de démarrer
quand un circuit ouvert ne retrouve plus sa définition dans le modèle. Aucune table ni colonne nouvelle. Éprouvé par
`DemarrageApresMigrationTest` : visa inséré, visas échangés ou retirés, transition renommée, sans circuit ou qui ne
part plus de l'état ; puis une version sans changement de circuit, où la demande finit avec ses trois visas.

À reporter sur `dotnet-react` (à sa reprise) : le même contrôle.

## Structure d'une tâche (22 décembre 2026)

`docs/conception-structure-des-taches.md` (D-H3) : `Moteur.structureLisible`, ajoutée aux tâches servies après la
pagination (`Routeur.paginer`, `MoteurDeWorkflow.avecStructures`). Aucune table ni colonne nouvelle. Éprouvé par
`CloisonnementALEssaiTest.uneTachePorteLaStructureDeSonEnregistrementAvecLesDroitsDeLaPersonne`.

À reporter sur `dotnet-react` (à sa reprise) : la clé `structure` d'une tâche.

## Actions métier (2 janvier 2027)

Étape 2 de `docs/conception-actions-metier.md` (capacité `actions/1`) : `processus.Actions`, abonnés `blocking` et réaction
`run` d'`Evenements`, `self` et `found` des expressions. Deux colonnes de plus à `defar_echec` (`rejeu_demande_le`,
`rejoue_le`), tables du système version 16, et `exploitation/rejouer.sh`.

Défauts anciens corrigés au passage : deux écritures simultanées de la même fiche s'écrasaient en silence
(`Magasin.remplacer` contrôle désormais la version, l'acte est rejoué) ; une décision prise sur un circuit clos entre-temps
répondait `500`.

À reporter sur `dotnet-react` (à sa reprise) : la capacité, qu'il refuse d'ici là, le contrôle de version et le rejeu.
