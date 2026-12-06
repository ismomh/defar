# Cible dotnet-react : avancement

Passage de témoin entre les étapes du chantier (plan et décision : [`docs/cibles/seconde-cible.md`](../../docs/cibles/seconde-cible.md)).
Chaque étape le lit d'abord et le tient à jour : ce qui est fait **et vérifié** (avec la commande), ce qui
reste, les pièges, et les écarts de spécification réglés.

**Règle du chantier.** On écrit depuis la spécification ([`modele-resolu.md`](../../docs/modele-resolu.md),
[`expressions.md`](../../docs/expressions.md), [`execution.md`](../../docs/execution.md),
[`contrat-api.md`](../../docs/contrat-api.md), vecteurs de `tests/vecteurs/`). On ne lit le code JS (`src/`) ou
Java (`cibles/spring-react`) qu'après un écart constaté, et on règle l'écart d'abord dans la documentation
(section « Écarts de spécification » ci-dessous), puis dans le code.

## Commandes

```sh
sudo apt-get install -y dotnet-sdk-10.0                      # SDK 10.0.115 (archive Ubuntu noble-updates)
cibles/dotnet-react/outils/tester.sh                         # tous les tests ; démarre la grappe PostgreSQL locale si besoin
cibles/dotnet-react/outils/tester.sh --filter Vecteur        # arguments passés à dotnet test
cibles/dotnet-react/outils/essai-gestion-salles.sh           # gestion-salles à l'essai sur http://127.0.0.1:18301
npm run scenarios -- examples/gestion-salles --catalogue examples/catalogue --url http://127.0.0.1:18301
```

- `outils/essai-gestion-salles.sh [--sans-construire]` résout le modèle dans `applications/gestion-salles/defar/`
  (ignoré par git), démarre la grappe PostgreSQL locale, crée la base `defar_dotnet_gestion_salles`, construit
  l'hôte en Release et le lance au premier plan (`ASPNETCORE_ENVIRONMENT=Essai`, schéma `essai` recréé et jeu
  d'essai chargé à chaque démarrage). Port : `DEFAR_ESSAI_PORT` (18301).
- Le même hôte sert une autre application : `Defar__Dossier=<dossier de modele.json et essai.json>`,
  `Defar__Schema=<schéma>`, `DEFAR_PG=<chaîne Npgsql>`, `--urls http://127.0.0.1:<port>` (c'est ainsi que
  `suivi-achats` et `conges` ont été comparés à la référence ; leurs îlots ne sont pas compilés).

- `outils/tester.sh` démarre la grappe PostgreSQL des essais (`cibles/spring-react/outils/postgres-local.sh`,
  port 55432) quand `DEFAR_TEST_PG` n'est pas définie, puis lance `dotnet test Defar.slnx`.
- `DEFAR_TEST_PG` : chaîne de connexion Npgsql (`Host=127.0.0.1;Port=55432;Username=defar;Database=postgres`).
  Sans elle, les tests qui demandent une base **échouent** en le disant (pas de test ignoré : le contrôle de
  sortie est « 0 échec, 0 ignoré »).
- Les modèles résolus des trois applications sont produits pendant les tests par
  `node bin/resoudre.js examples/<app> --catalogue examples/catalogue` (Node 20+), sauf si `DEFAR_MODELES`
  désigne un dossier qui contient déjà `<app>/modele.json`.
- Intégration continue : job « Cible dotnet-react » de `.github/workflows/ci.yml` (PostgreSQL 16 en service,
  `actions/setup-dotnet` 10.0.x, `dotnet test`).

## Organisation

| Emplacement | Contenu |
|---|---|
| `Defar.slnx`, `Directory.Build.props` | solution ; réglages communs (net10.0, nullable, avertissements bloquants) |
| `socle/Defar.Socle/` | le socle (bibliothèque) ; NodaTime 3.3.7, Npgsql 10.0.4 |
| `socle/Defar.Socle.Tests/` | tests xUnit ; vecteurs lus sur place dans `tests/vecteurs/` |
| `outils/tester.sh` | lance les tests (grappe PostgreSQL comprise) |
| `applications/gestion-salles/` | hôte d'essai minimal (`Program.cs` : `AddDefar()`, `MapDefar()`) ; compile les îlots `examples/…/implementations/dotnet-react/*.cs` (aucun encore) |
| `outils/essai-gestion-salles.sh` | lance l'hôte à l'essai sur le port 18301 |
| `cible.js` | contrat de cible minimal : nom, îlots (`<module>/implementations/dotnet-react/*.cs`, casse Pascal) ; assembler, construire, démarrer refusent jusqu'à l'étape 4 |

Espaces de noms du socle (homologues des paquetages du socle Java) :

| Espace de noms | Contenu aujourd'hui |
|---|---|
| `Defar.Socle.Json` | `Valeurs` : valeurs JSON (`null`, `bool`, `decimal`, `string`, liste, `Objet` qui garde l'ordre des clés), conversions depuis et vers `JsonNode`, égalité JSON des vecteurs, écriture des nombres, ordre des points de code ; `ErreurDepassement` |
| `Defar.Socle.Modele` | `ModeleResolu` et ses enregistrements immuables ; `ChargeurModele` (refuse un autre format que `defar-modele/1`, relève toute propriété que la spécification ne décrit pas) |
| `Defar.Socle.Expressions` | `Evaluateur` (contrôle d'ensemble puis évaluation), `Operateurs` (bibliothèque fermée, arités), `Temps` (natures et lecture des dates, instants, heures avec NodaTime/tzdb), `ContexteEvaluation`, `RegistreReglesModele` (règles `expr`, `call`, `currentUser` ; `roleMembers` et parties à implémenter par fonctions fournies) |
| `Defar.Socle.Donnees` | `NomsSql`, `SchemaSql` (schéma PostgreSQL déduit du modèle, tables du système comprises), `TraducteurFiltres` + `RequeteSql` (filtres en SQL paramétré, règles développées sur place, filtres de rôle), `Porteur` |
| `Defar.Socle.Donnees` (suite) | `Magasin` : magasin Npgsql (une transaction par opération, portée par `AsyncLocal` ; actions après validation ; annulation pour la validation à blanc), `EnregistrementStocke`, `ConversionsSql` |
| `Defar.Socle.Moteur` | `MoteurDonnees` (lecture, listes, écritures, validation, défauts, chargement, agrégats ; fichiers partiels par thème), `Session`/`Annuaire`/`Horloge`, `Droits` (droits cumulés par enregistrement, niveaux d'attribut), `Operation` + `Vue` (contexte d'une opération, vues paresseuses des enregistrements), `Comparaison`/`Cles` (tri, clés canoniques), `ErreurMoteur`/`Probleme` (RFC 9457), `IProcessus` (crochets du workflow, `SansProcessus` à l'étape 2) |
| `Defar.Socle.Api` | `Routeur` (table des routes indépendante d'ASP.NET, ordre `404 → 405 → 401`, erreurs → RFC 9457), `Requete`/`Reponse`/`EcritureJson`, `IAuthentification`/`SansAuthentification`, `ApiDefar` (toutes les routes du contrat hors workflow), `Meta` (`/api/meta/public`, `session`, `app`), `OpenApi` (+ `OpenApiCommun.json` embarqué : chemins et schémas communs relevés sur la référence) |
| `Defar.Socle.Essai` | `ModeEssai` : authentification Basic par persona (identifiant ou login), points `/api/essai/*` (personas, réinitialiser, resoudre, horloge, evenement, observer, journaux, non-implementes) |
| `Defar.Socle.Configuration` | `AddDefar()`/`MapDefar()` : `OptionsDefar` (section `Defar`, `ConnectionStrings:Defar` ou `DEFAR_PG`, `DEFAR_CORS_ORIGINES`), lecture de `defar/modele.json` (+ `essai.json`), garde du mode essai, en-têtes de sécurité, CORS, route attrape-tout `/api/{**reste}` et `/sante` vers le `Routeur` |
| `Defar.Socle.Ilots` | interfaces des parties à implémenter par usage (`IIlotValidation`, `IIlotCondition`, `IIlotCalcul`, `IIlotFiltre`, `IDonneesIlot`, `ContexteIlot`), attribut `[Ilot("module:chemin")]`, `RegistreIlots` (recensement par réflexion, défaut de l'usage à l'essai et consignation, `ErreurPartieAbsente` → `500 not-implemented` hors essai) |

## Étape 0 — Mise en place (terminée)

- SDK installé par apt : `dotnet --version` → `10.0.115`. NuGet joignable par le mandataire, sans réglage.
- Solution, deux projets, `AVANCEMENT.md`, `cible.js` minimal, `outils/tester.sh`, job CI.
- Non fait : l'installation du SDK dans le script de préparation de l'environnement cloud (hors du dépôt).

## Étape 1 — Fondations (terminée)

Contrôle de sortie : `cibles/dotnet-react/outils/tester.sh` → **742 tests, 0 échec, 0 ignoré** (741 avant la relecture) :

| Tests | Nombre | Ce qu'ils vérifient |
|---|---|---|
| `VecteursExpressionsTests` | 521 + 1 | **tous** les vecteurs de `expressions.json`, « (choix) » compris (le +1 vérifie qu'aucun n'est perdu) |
| `VecteursFiltresMemoireTests` | 95 | `filtres.json` évalué en mémoire |
| `VecteursFiltresSqlTests` | 95 | `filtres.json` traduit en SQL et exécuté sur PostgreSQL 16 (schéma du modèle des cas lu dans `tests/vecteurs/README.md`, une transaction annulée par cas) |
| `ModeleTests` | 11 | les trois modèles résolus se chargent ; **aucune propriété hors de `modele-resolu.md`** ; références résolues |
| `SchemaTests` | 5 | schéma des trois applications créé sur PostgreSQL ; `CHECK` des énumérations, clés étrangères au `COMMIT`, séquence d'ordre |
| `FiltresDuModeleTests` | 5 | toutes les règles de filtre et de condition et tous les filtres de rôle des trois applications traduits et exécutés sur leur schéma (refus prévus : attribut calculé, partie à implémenter) ; `mesReservations`, suppression logique d'une cible de relation |
| `ReglesEtNombresTests` | 9 | décimaux exacts (`0.1 + 0.2 = 0.3`), `depassement`, fuseau inconnu, appel des règles d'un modèle, écarts réglés |

Vérifié en plus, une fois, à la main : le script SQL du schéma (`SchemaSql.Script`) est **identique octet
pour octet** à celui du socle Java (`OutilMigrations initiale`, en-tête de commentaires mis à part) sur
`gestion-salles`, `suivi-achats` et `conges`.

Choix de la cible (écarts permis par le plan) :

- Nombres en `decimal` de bout en bout ; hors de portée (lecture d'un nombre JSON ou calcul), erreur
  `depassement`. Un quotient sans fin est arrondi à 28-29 chiffres (34 en Java) : la spécification ne le fixe pas.
- Sous-chaîne sans tenir compte de la casse : `ToLowerInvariant` en mémoire, `lower()` en base (grappe en
  `C.UTF-8`).
- Une relation comparée à un texte qui n'est pas un UUID : égalité fausse en base (seule l'opacité des
  identifiants est garantie, `execution.md`).
- En base, une relation vers un enregistrement supprimé logiquement vaut vide (jointure `AND NOT _supprime`),
  comme en mémoire (« il disparaît de toute lecture, liste, relation »).

## Étape 2 — Données, moteur, API (terminée)

Contrôle : `cibles/dotnet-react/outils/tester.sh` → **878 tests, 0 échec, 0 ignoré** (845 à la fin du moteur,
742 à la fin de l'étape 1) ; `npm test` → 1648 tests, 0 échec :

| Tests | Nombre | Ce qu'ils vérifient |
|---|---|---|
| `MoteurGestionSallesTests` | 38 | droits cumulés et cloisonnement (`404` invisible, `403` sans droit que l'enregistrement existe ou non), niveaux d'attribut, chemins contrôlés à travers les relations, forme d'un enregistrement, pagination (théories), tri, filtre, recherche simple, écran de liste, défauts, ordre `400 → 403 → 422`, `422` groupées dans l'ordre garanti, périmètre, `_version` → `409` avant le corps, état non modifiable, suppression logique et `in-use`, validation à blanc, fraction de seconde, partie absente à l'essai (défaut + consignation) et partie implémentée |
| `MoteurSuiviAchatsTests` | 10 | compositions (erreurs préfixées `lignes.i`, remplacement des lignes, cascade), relation vers plusieurs, `precision`, filtres de rôle, niveaux dans les listes, agrégats (`lisible partout`, résultat égal au JSON relevé sur la référence, SQL = mémoire, paramètres refusés) |
| `MoteurCongesTests` + `RegistreIlotsTests` | 4 + 1 | règle `call` vers un îlot de filtre avec paramètre, calcul par un îlot, agrégats égaux à la référence, clé métier date et rechargement, hors essai `500 not-implemented` ; recensement des îlots |
| `VecteursAgregatsTests` | 50 | les 25 vecteurs de `tests/vecteurs/agregats.json`, chacun par le `GROUP BY` paramétré **et** par le calcul en mémoire |
| `ApiGestionSallesTests` | 22 | par le `Routeur`, sans HTTP : sonde, ordre `404 → 405 → 401` et défi, persona par login, métadonnées publiques à l'essai et hors essai (pas de `/api/essai/`, `Bearer`), session, modèle servi selon les rôles, OpenAPI par utilisateur, entité inconnue → corps → droits, création/lecture/modification/conflit/suppression avec `_audit` `{ login, label }`, `422` groupées, validation à blanc, listes et pagination, défauts, agrégats, API déclarées, fichiers (`accept`, déposant seul, `Content-Disposition`), conditions, horloge d'essai, réinitialisation, observer, non-implémentés |
| `HoteEssaiTests` | 7 | l'hôte ASP.NET Core réel sur la boucle locale (port 0) : en-têtes de sécurité, document de problème et `WWW-Authenticate`, CORS ouvert à l'essai (`OPTIONS` → `204`), dépôt multipart, horloge, **refus du mode essai si `DEFAR_OIDC_ISSUER` est présent** |
| `RouteurTests` | 4 | sans base : segment littéral préféré, repli sur la route à variable, ordre des refus, erreur inattendue (détail seulement à l'essai) |

Scénarios (`npm run scenarios -- examples/gestion-salles --catalogue examples/catalogue --url http://127.0.0.1:18301`) :
**5 réussis sur 20** (`saisie-controlee`, `chacun-ses-reservations`, `administration-des-salles`,
`recherche-et-tri-des-salles`, `annuaire-en-lecture`). Les 15 échecs, classés un à un, sont tous attendus :

- **workflow (étape 3)**, 11 : transitions (`…/transitions/…` : chemin inconnu), `_allowed.transitions`
  (« devrait pouvoir : soumettre »), visibilité des approbateurs (`refus-du-chef-de-service`,
  `rejet-par-le-gestionnaire`, `reservations-a-valider`), relance (`approval-reminder`), événement
  `rh-socle:AgentParti` (`not-implemented`) ;
- **îlot absent** (`reservations:rules.pasDeChevauchement`, à porter par l'atelier, étape 4), 3 :
  `double-reservation-refusee`, `creneaux-qui-se-suivent`, `reservations-closes-ne-bloquent-pas` ; à l'essai, la
  règle absente laisse passer, comme le veut l'usage `validation`.

Aucun défaut hors workflow ne reste. Pour mémoire, sur les mêmes hôtes : `suivi-achats` 8 sur 41 et `conges`
2 sur 24, échecs tous dus au workflow ou aux îlots absents (`managerOf`, `sameStructureAs`, filtres `toImplement`,
`joursPris`, `joursOuvres`, `joursOuvresAvantBesoin`, `absencesDuMois`, `soldeSuffisant`).

Contrôles dérivés du modèle (rang 4 de la chaîne, `jouerControles` appelé par un script temporaire contre
l'hôte démarré, la référence pour oracle ; `npm run fabriquer -- … --cible ./cibles/dotnet-react/cible.js`
s'arrête au rang 2 tant que `cible.js` n'assemble pas, étape 4) :

| Famille | gestion-salles | suivi-achats | conges |
|---|---|---|---|
| `droits` | 301 / 301 | 755 / 755 | 358 / 358 |
| `cloisonnement` | 104 / 104 | 159 / 159 | 195 / 195 |
| `validation` (contraintes) | 17 / 17 | 49 / 49 | 17 / 17 |
| `agregats` | 8 / 8 | 18 / 18 | 66 / 66 |
| `anonyme` | 8 / 10 | 15 / 17 | 8 / 10 |
| `transitions` | 22 / 110 | 34 / 272 | 24 / 120 |
| `reference` | 31 / 41 | 67 / 76 | 37 / 73 |

Les manques d'`anonyme` sont `/api/tasks` et `/api/notifications` (étape 3) ; ceux de `transitions` et
`reference`, le workflow et les îlots absents.

Comparaison différentielle en boîte noire avec la référence (`npm run essayer`, ports 18300/18310/18320 contre
18301/18311/18321 ; script temporaire, non gardé), pour tous les personas des trois applications :

- `/api/meta/public`, `/api/meta/app` et **`/api/openapi.json` identiques**, ordre des clés compris ;
  `/api/meta/session` identique à l'identifiant de la fiche près (identifiants opaques, dérivés autrement) ;
- listes, lectures et défauts de toutes les entités : seules différences, le workflow (`_allowed.transitions`,
  `unavailable`, visibilité des approbateurs) et les îlots absents ;
- une cinquantaine de requêtes d'erreur (chemins, méthodes, corps, droits, paramètres, agrégats, fichiers,
  API déclarées, essai) : même statut et même `code` partout, sauf `POST /api/essai/observer` sans `entity`
  (la référence répond `404` « entité inconnue : undefined », la cible `400` « entity est attendu » : point
  d'essai, laissé ainsi).

Choix de la cible :

- Écriture : on range une copie **assainie** (code d'énumération inconnu, valeur unique en double → `null`)
  pour ne pas heurter les `CHECK` et index uniques ; la validation porte sur le brouillon en mémoire, et la
  transaction est annulée sur `422`. Clés étrangères `DEFERRABLE INITIALLY DEFERRED`.
- Agrégats : `GROUP BY` paramétré (granularités par `to_char(… AT TIME ZONE fuseau)`, `COALESCE(SUM)`,
  `ROUND(AVG, scale + 2)`, `COUNT(DISTINCT)`), tri final en C# (ordre des énumérations, collation française) ;
  calcul en mémoire quand un attribut calculé est cité ou que le filtre ne se traduit pas
  (`MoteurDonnees.AgregatsEnMemoire` force ce chemin pour les tests).
- Identifiants des jeux de données : v5 (SHA-1) dérivés de l'entité et du `_ref`, sinon de la clé, sinon du
  rang ; une ligne qui donne un UUID en `id` le garde.

## Écarts de spécification

Écarts constatés pendant les fondations, chacun réglé d'abord dans la documentation. Aucun vecteur n'a
échoué : les écarts viennent de la comparaison en boîte noire avec l'évaluateur de référence
(`src/evaluation.js` appelé sur une liste de cas limites hors vecteurs) et de la comparaison du schéma avec le
socle Java.

1. **Nature d'une heure.** `tests/vecteurs/README.md` (« Natures ») et la table de `expressions.md` disaient
   `HH:MM:SS` ; la référence lit aussi `HH:MM` comme une heure (`{"==": ["14:00", "14:00:00"]}` vaut vrai),
   et accepte un instant sans secondes. La cible rendait faux. Le motif a d'abord été aperçu en ouvrant par
   mégarde l'en-tête de `src/operateurs.js` en début de chantier, puis confirmé en boîte noire.
   **Correction** : `docs/expressions.md`, nouveau paragraphe « Nature d'une chaîne » (formes de la date, de
   l'instant, de l'heure ; en base, la nature vient du type de la colonne) ; cible alignée.
   `tests/vecteurs/README.md` (« Natures ») aligné à la relecture.
2. **`substr` : rang non entier et unité de comptage.** La spécification ne disait rien ; la référence refuse
   un rang décimal (`{"substr": ["abcdef", 1.5]}` : erreur) et compte des points de code (`"😀ab"`, rang 1 →
   `"ab"`). La cible tronquait le rang. **Correction** : `docs/expressions.md` (« rang et longueur entiers,
   sinon erreur ; points de code ») ; cible alignée.
3. **Côté porteur d'une relation.** `modele-resolu.md` comparait `"<entité>.<relation>"` sans dire si
   l'entité est qualifiée ni quel ordre s'applique. Lu dans `moteur.js` et `Modele.java` après le constat :
   référence qualifiée, ordre des unités de code. **Correction** : `docs/modele-resolu.md` (« Côté porteur »).
4. **Convention de la base.** `spring-react.md` (« Correspondance modèle → base ») ne donnait ni la règle
   exacte des noms (`_DemandeAchat_lignes`, noms longs), ni les noms des contraintes et des index, ni les
   index créés, ni la collation exacte (`<langue>-u-ks-level1`, non déterministe), ni les colonnes des
   tables du système, ni l'ordre des instructions : tout cela n'était que dans `Nommage.java`, `Schema.java`
   et `SchemaSql.java`. La première version de la cible divergeait (noms d'index, pas d'index sur `_ordre`
   ni sur les relations, collation déterministe, `defar_fichier` inventée). **Correction** :
   `docs/cibles/spring-react.md`, convention complète ajoutée à « Correspondance modèle → base » ; la cible
   produit maintenant le même script que le socle Java.

Écarts constatés à l'étape 2 (moteur), tous en boîte noire contre la référence (`npm run essayer`) :

5. **Documents d'erreur.** `contrat-api.md` (« Erreurs ») ne donnait qu'un exemple : ni la forme de `type`,
   ni le `title` de chaque code, ni le `detail` d'un `422`, ni la présence de `errors` hors `422`.
   **Correction** : `docs/contrat-api.md` (`type` = `…/problems/<code>`, table des titres, `detail` = message
   de l'erreur unique sinon « N erreurs », `errors` toujours présent).
6. **Date-heure servie.** Le contrat ne fixait que `…09:00:00Z`. La référence range et sert à la
   milliseconde : `10:00:00.5Z` → `10:00:00.500Z`, `.123456Z` → `.123Z` (tronqué), rien quand la fraction est
   nulle ; les calculs (`duree`) portent sur la valeur tronquée. La cible gardait les nanosecondes et
   écrivait `.5Z`. **Correction** : `docs/contrat-api.md` (« Principes », dates) ; cible alignée
   (`Temps.EcrireInstantServi`), test `Fraction_de_seconde_servie_en_millisecondes_tronquees`. Non vérifié sur
   le socle Java.
7. **Formats `email`, `phone`, `url`.** `execution.md` renvoyait aux « expressions de `moteur.js` ». Relevées
   en boîte noire (adresses, numéros et URL limites) : `^[^\s@]+@[^\s@]+\.[^\s@]+$`,
   `^\+?[0-9][0-9 \-]*[0-9]$`, `^https?://\S+$`. **Correction** : `docs/execution.md` (« Validation »).
8. **`precision` contrôlée ou non.** `execution.md` disait à la fois « plus de `precision` chiffres » (code
   `format`) et « Non contrôlés par la référence : `precision` ». La référence la contrôle (`suivi-achats` :
   un montant qui dépasse la précision est refusé, code `format`). **Correction** : `docs/execution.md`, mention périmée retirée.
9. **Défaut d'une relation vers plusieurs.** `…/defaults` : la référence sert `null` (pas de liste vide)
   pour une relation vers plusieurs sans défaut ; la cible servait `[]`. **Correction** : `docs/execution.md`
   (« Valeurs par défaut ») ; cible alignée.

Écarts constatés à l'étape 2 (API et mode essai), tous en boîte noire contre la référence, réglés dans
`docs/contrat-api.md` :

10. **Corps d'une écriture contrôlé avant les droits.** « Ordre des contrôles en écriture » commençait par
    le droit sur l'entité. La référence contrôle d'abord l'entité (`404` « entité inconnue ») puis que le corps
    est un objet JSON, absent compris (`400` « le corps de la requête est un objet JSON »), **avant** le `403`.
    **Correction** : étape 0 ajoutée ; cible alignée (`ApiDefar.Ref` puis `CorpsObjet`).
11. **Résolution d'une requête.** Le contrat ne disait ni l'ordre `404 → 405 → 401`, ni le défi
    `WWW-Authenticate`, ni que `PATCH …/aggregate` tombe sur la route `{id}` (la première version de la cible
    rendait `405`), ni la sonde `/sante` (toute méthode, `{ "status": "UP" }`), ni le CORS ouvert de l'essai
    (`OPTIONS` → `204`). **Correction** : « Authentification » ; cible alignée.
12. **Forme de `/api/meta/app` et de `/api/meta/session`.** Non écrites : `app` réduit à cinq clés (la cible
    servait `description`), ordre des entités (lignes de composition **à la suite**, en largeur ; la cible les
    rangeait dans l'ordre du modèle), ordre des énumérations (première citation ; la cible suivait le modèle),
    `referenceList` seulement vrai, pas de `workflows` sur une ligne de composition, `approval` absent s'il est
    nul, `reject: true`, `moduleRoles` non trié. **Correction** : « Métadonnées », paragraphe « Forme exacte ».
13. **OpenAPI.** Non écrits : `operationId` d'une API déclarée (`api.<module>.<id>` ; la cible gardait le
    `:` de la référence qualifiée), colonnes de regroupement de l'agrégat (membres **servis**, calculés
    compris, pas « lisibles partout » ; ni `phone` ni `url` ni texte multiligne ; une date et une date-heure ne
    s'écrivent pas de la même façon), `id` dans l'écriture d'une ligne de composition. Lu dans
    `src/execution/openapi.js` après le constat. **Correction** : « Document OpenAPI », « Précisions de forme ».
14. **Horloge d'essai.** `{}` libère l'horloge comme `{ "instant": null }` ; une durée à composante décimale
    (`PT1.5S`) est refusée (`400`). **Correction** : table du « Mode essai ».
15. **Fichier relu.** En-tête `Content-Disposition: inline; filename*=UTF-8''…` et `404` « fichier inconnu »
    pour qui n'a pas le droit de le lire. **Correction** : table « Notifications et fichiers ».

Points ouverts (non tranchés par la spécification, sans effet sur les vecteurs) :

- **Précision d'un instant sous la milliseconde** : la référence calcule en nombres binaires (deux instants à
  100 ns d'écart sont égaux), PostgreSQL garde la microseconde, la cible la nanoseconde (NodaTime).
- *Réglé à la relecture* — **écriture d'un instant calculé** (`now`) : la référence et le socle Java écrivent
  `2027-01-01T00:00:00.000Z` (UTC, à la milliseconde) ; `docs/expressions.md` le dit maintenant et la cible
  s'y range. *Réglé à l'étape 2* — écriture des dates-heures servies par l'API : écart 6.
- **Messages d'erreur** : seuls statut et `code` sont comparés ; certains `detail` diffèrent (ex. regroupement
  sur un texte multiligne : « texte long » dans la référence, « texte multiligne » ici).
- **Schéma de sécurité OpenAPI hors essai** (`bearer`) : invérifiable, la référence ne tourne qu'à l'essai.
- **Casse hors de l'ASCII courant** : `in` minuscule par `ToLowerInvariant`, qui laisse `İ` (U+0130) tel
  quel, alors que la référence (`toLowerCase`) en fait `i̇` : `{"in": ["i", "İstanbul"]}` vaut vrai en JS,
  faux ici. Non fixé par la spécification.

## Relecture (fin de l'étape 1)

Comparaison en boîte noire avec `src/evaluation.js` sur une centaine de cas limites hors vecteurs
(arithmétique, heure d'été et fin de mois, `substr`, `missing`, arités, codes d'erreur) et vérification du
script SQL contre `OutilMigrations initiale` (identique sur les trois applications). Corrigé :

- **Codes d'erreur** alignés sur la référence et le socle Java (`arite-operateur`, `type-operande`,
  `variable-invalide`, `regle-sans-registre`, `regle-en-echec`, `contexte-invalide` pour un fuseau inconnu) ;
  la cible avait ses propres noms (`arite`, `type`, `variable`, `fuseau`…). Ces codes ne sont écrits que dans
  le code des deux autres mises en œuvre (`src/evaluation.js`, en-tête) : à porter dans la spécification.
- **Décalage horaire** jusqu'à ±23:59 comme la référence (la cible s'arrêtait à ±18 h, limite de `Offset`).
- **Nom de variable numérique** : seul un rang entier positif ou nul est admis (`var`, `missing`), sinon
  `variable-invalide` ; la cible lisait `1.5` comme le chemin `1.5` et ignorait les noms non textuels de
  `missing`.
- **Nombre trop petit** : un nombre non nul que `decimal` lit comme zéro (`1e-40`) lève `depassement` au lieu
  de valoir 0 en silence.
- Test `ReglesEtNombresTests.Comme_la_reference_hors_vecteurs` pour ces cas.

## Pièges

- La collation `defar_tri` est ICU et non déterministe : la base doit avoir ICU (c'est le cas de l'image
  `postgres:16` et de la grappe locale).
- Npgsql 10.0.4 plutôt que 11.0.0 (paru le 20 novembre 2026) : branche alignée sur .NET 10 LTS.
- Une variable de motif de `switch` C# vit dans tout le `switch` : noms distincts d'un `case` à l'autre.
- `tests/vecteurs/agregats.json` (apparu pendant l'étape 1) est couvert depuis l'étape 2
  (`VecteursAgregatsTests`, SQL et mémoire).
- Moteur : `_version` se contrôle sur le JSON brut **avant** la lecture du corps (un conflit passe avant un
  attribut inconnu), mais après l'état non modifiable (`409 not-editable`).
- La transaction courante est portée par `AsyncLocal` (`Magasin.Executer`) : une opération imbriquée rejoint
  la transaction externe ; les actions « après validation » (livraison des événements) ne partent qu'au
  `COMMIT` externe. `Reinitialiser` vide les tables **dans** une transaction.
- `NpgsqlTransaction` n'a pas d'`IsCompleted` : l'annulation dans un `catch` attrape elle-même
  `NpgsqlException`/`InvalidOperationException`.
- Une valeur reçue pour un membre non modifiable est refusée (`403`) même mal formée, mais une valeur égale
  à celle lue (ou au défaut, à la création) est ignorée : comparer après conversion.
- Les erreurs `format` (lecture du corps) suivent l'ordre du **corps** ; les autres erreurs de membre l'ordre
  du **modèle** (comme la référence).
- `MapDefar` en essai **supprime et recrée** le schéma configuré (`Defar:Schema`) : ne jamais pointer l'essai
  sur le schéma d'une vraie base. La garde refuse le démarrage si `DEFAR_OIDC_ISSUER`, `DEFAR_OIDC_JWK_SET_URI`
  ou `Defar:Oidc:*` est présent.
- Le routeur s'exécute dans `Task.Run` (le moteur est synchrone, Npgsql synchrone) : ne pas l'appeler sur le
  fil de la requête.
- `OpenApiCommun.json` est une copie des parties constantes du document de la référence (chemins communs,
  schémas, paramètres, réponses) : si la référence les change, la recopier (la comparaison différentielle le
  signale).
- Hôte : un projet `Sdk.Web` qui inclut des `.cs` hors de son dossier (îlots) par `<Compile Include>` ; les
  fichiers `defar/` et `publication/` y sont ignorés par git.

## Reste à faire

- **Étape 3** — workflow, approbations, événements, notifications : implémenter `IProcessus` (crochets déjà
  appelés par le moteur : `Permissions`, `Approbation`, `ConditionApprobateur`, `FiltreIntegre`, `Cree`,
  `Modifie`, `Supprime`, `Charge`, `Livrer` ; et pour l'API et l'essai : `Attendus`, `Echeances`,
  `EmettreEssai`, `Journal`). Routes à ajouter : `…/{id}/transitions/{t}` et `…/validate`, `/api/tasks`,
  `/api/notifications` (+ `count`, `read`). Contrôle : les 15 scénarios restants de `gestion-salles` moins les 3
  de `pasDeChevauchement`, familles `transitions` et `anonyme` à 100 %.
- API déclarées : opérations `transition` et `custom` (`500 not-implemented` aujourd'hui) avec l'étape 3.
- Étape 4 : `cible.js` (assembler, construire, démarrer) pour que `npm run fabriquer -- … --cible
  ./cibles/dotnet-react/cible.js` aille au-delà du rang 2 ; îlots portés par l'atelier ; OIDC (le
  `securitySchemes` `bearer` de l'OpenAPI hors essai est à confronter au socle Java).
- Étape 5 : voir le plan.
