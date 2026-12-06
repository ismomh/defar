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
```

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

## Étape 2 — Moteur de données (moteur fait ; API, essai et scénarios restent)

Contrôle : `cibles/dotnet-react/outils/tester.sh` → **845 tests, 0 échec, 0 ignoré** (742 à la fin de l'étape 1) :

| Tests | Nombre | Ce qu'ils vérifient |
|---|---|---|
| `MoteurGestionSallesTests` | 38 | droits cumulés et cloisonnement (`404` invisible, `403` sans droit que l'enregistrement existe ou non), niveaux d'attribut, chemins contrôlés à travers les relations, forme d'un enregistrement, pagination (théories), tri, filtre, recherche simple, écran de liste, défauts, ordre `400 → 403 → 422`, `422` groupées dans l'ordre garanti, périmètre, `_version` → `409` avant le corps, état non modifiable, suppression logique et `in-use`, validation à blanc, fraction de seconde, partie absente à l'essai (défaut + consignation) et partie implémentée |
| `MoteurSuiviAchatsTests` | 10 | compositions (erreurs préfixées `lignes.i`, remplacement des lignes, cascade), relation vers plusieurs, `precision`, filtres de rôle, niveaux dans les listes, agrégats (`lisible partout`, résultat égal au JSON relevé sur la référence, SQL = mémoire, paramètres refusés) |
| `MoteurCongesTests` + `RegistreIlotsTests` | 4 + 1 | règle `call` vers un îlot de filtre avec paramètre, calcul par un îlot, agrégats égaux à la référence, clé métier date et rechargement, hors essai `500 not-implemented` ; recensement des îlots |
| `VecteursAgregatsTests` | 50 | les 25 vecteurs de `tests/vecteurs/agregats.json`, chacun par le `GROUP BY` paramétré **et** par le calcul en mémoire |

Vérifié en plus, en boîte noire, par une comparaison différentielle temporaire (non gardée) avec la référence
(`npm run essayer`) sur les listes, lectures et défauts de toutes les entités pour tous les personas de
`gestion-salles` et `suivi-achats` : seules différences restantes, le workflow (`_allowed.transitions`,
`unavailable`, `_approval`, visibilité des approbateurs : étape 3) et les îlots que la référence implémente
et pas les tests (`joursOuvresAvantBesoin`, filtre `responsable`).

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

Points ouverts (non tranchés par la spécification, sans effet sur les vecteurs) :

- **Précision d'un instant sous la milliseconde** : la référence calcule en nombres binaires (deux instants à
  100 ns d'écart sont égaux), PostgreSQL garde la microseconde, la cible la nanoseconde (NodaTime).
- *Réglé à la relecture* — **écriture d'un instant calculé** (`now`) : la référence et le socle Java écrivent
  `2027-01-01T00:00:00.000Z` (UTC, à la milliseconde) ; `docs/expressions.md` le dit maintenant et la cible
  s'y range. *Réglé à l'étape 2* — écriture des dates-heures servies par l'API : écart 6.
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

## Reste à faire

- **Étape 2 (suite)** — `Api` (routeur HTTP, `/api/meta/*`, conditions `when`, OpenAPI, fichiers, API
  déclarées), `Essai` (routes `essai/…` : réinitialisation, horloge, non-implémentés, chargement), serveur
  d'essai et `outils/essai-gestion-salles.sh` (port 18301). Contrôle : scénarios de `gestion-salles` hors
  workflow, familles `droits`, `cloisonnement`, `contraintes` à 100 %. Le moteur de données expose déjà tout
  ce qu'il faut (`MoteurDonnees`, `ChargerEssai`, `SessionDe`, `RegistreIlots.NonImplementees`).
- **Étape 3** — workflow, approbations, événements, notifications : implémenter `IProcessus` (crochets déjà
  appelés par le moteur : `Permissions`, `Approbation`, `ConditionApprobateur`, `FiltreIntegre`, `Cree`,
  `Modifie`, `Supprime`, `Charge`, `Livrer`).
- Étapes 4 et 5 : voir le plan.
