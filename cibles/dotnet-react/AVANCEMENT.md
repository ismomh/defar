# Cible dotnet-react : avancement

> **En pause depuis le 8 décembre 2026**, à la demande du porteur : on y reviendra quand plusieurs autres aspects
> auront avancé. L'état du dépôt est le dernier état vérifié (étapes 0 à 5 faites, 22/45/26 scénarios). Le portage
> commencé le 8 décembre (annuaire persistant, approbateur rétrogradé, audience et émetteur exigés, compte
> PostgreSQL restreint, trace des renommages consommée), coupé avant toute vérification, est rangé dans
> [`reprise/`](reprise/README.md) et n'est pas appliqué. À la reprise : relire ce patch contre la spécification du
> moment, puis le « Reste à faire » en fin de fichier. La spécification commune continue d'évoluer pendant la pause
> (`spring-react` reste la cible de référence) : chaque écart à rattraper y est écrit.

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
cibles/dotnet-react/outils/essai.sh gestion-salles          # à l'essai sur http://127.0.0.1:18301 (suivi-achats 18302, conges 18303)
npm run scenarios -- examples/gestion-salles --catalogue examples/catalogue --url http://127.0.0.1:18301
npm run fabriquer -- examples/gestion-salles --catalogue examples/catalogue \
  --cible dotnet-react --sortie /tmp/fab-gs                            # rangs 0 à 5 (assemble, publie, démarre)
npm run implementer -- examples/gestion-salles --catalogue examples/catalogue --cible dotnet-react \
  --element reservations:rules.pasDeChevauchement --agent "claude -p --permission-mode acceptEdits \
  --allowedTools 'Read,Write,Edit,Glob,Grep,Bash(node:*),Bash(npm:*),Bash(dotnet:*)' --output-format json"
npm run scenarios -- examples/conges --catalogue examples/catalogue --cible dotnet-react --ilot <fichier.cs>  # îlot seul
cibles/dotnet-react/outils/comparer-avec-reference.sh [<application>] [--sans-construire] [--details] [--sans-processus]
DEFAR_CHROMIUM=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome \
  cibles/dotnet-react/outils/parcours-client-web.sh [arguments de playwright test]   # parcours du client web contre .NET
```

- `outils/essai.sh <application> [--sans-construire]` (`gestion-salles`, `suivi-achats`, `conges`) résout le modèle
  dans `applications/<application>/defar/` (ignoré par git ; `DEFAR_MODELES` : dossier qui contient déjà
  `<application>/modele.json` et `essai.json`, la résolution est sautée), démarre la grappe PostgreSQL locale, crée
  la base `defar_dotnet_<application>`, construit l'hôte en Release et le lance au premier plan
  (`ASPNETCORE_ENVIRONMENT=Essai`, schéma `essai` recréé et jeu d'essai chargé à chaque démarrage). Ports 18301,
  18302, 18303 ; `DEFAR_ESSAI_PORT` les remplace. `outils/essai-gestion-salles.sh` n'en est plus qu'un raccourci.
- Chaque hôte compile les îlots de son application (et ceux de `rh-socle`) ; `RegistreIlots` refuse au démarrage
  un îlot que le modèle ne déclare pas.

- `npm run fabriquer -- … --cible dotnet-react --sortie <dossier>` (la cible se désigne par son nom depuis l'étape 4) :
  `cible.js` fait le paquet NuGet du socle s'il a changé (`paquets/`, version `0.1.0-local.h<empreinte>`), puis
  assemble l'application dans `<dossier>/application` depuis `gabarit/` (csproj qui référence le **paquet**
  `Defar.Socle`, `nuget.config` relatif vers `paquets/` copié à côté, `Program.cs`, `appsettings*.json`,
  `Dockerfile`, `compose.yaml`, `README.md`, `defar/modele.json` + `essai.json`, îlots dans `Ilots/<Module>/`,
  `wwwroot/` depuis `clients/web/dist` s'il est construit, migrations `migrations/V<n>__….sql`, `fabrication.json`
  avec les versions), le publie (`dotnet publish -c Release -o publication`), le démarre sur un port libre
  (`ASPNETCORE_ENVIRONMENT=Essai`, base `defar_dotnet_<application>` de la grappe locale créée si besoin, schéma
  `fabrication` recréé ; `DEFAR_PG` l'emporte) et attend `/sante`. 20 à 30 s par application.
- `outils/comparer-avec-reference.sh [<application>]` (`gestion-salles` par défaut, `suivi-achats`, `conges` ; ports
  `DEFAR_PORT_REFERENCE` et `DEFAR_ESSAI_PORT`) lance la référence (18300) et l'hôte d'essai (18301), puis
  `cibles/spring-react/outils/comparer-reference.mjs --messages-libres` (outil commun aux cibles, paramétré par
  `--reference` et `--socle`), et les arrête. Depuis l'étape 3, le processus est comparé par défaut
  (`_allowed.transitions`, `unavailable`, `_approval`, tâches, notifications, visibilité des approbateurs) ;
  `--sans-processus` le retire, `--avec-processus` est accepté et sans effet. Le « Terminated » final vient de l'arrêt de l'hôte.
- `outils/parcours-client-web.sh` (étape 5) résout les trois modèles, construit les trois hôtes d'essai, puis lance
  le Playwright de `clients/web` avec `outils/e2e/playwright.config.mjs` : mêmes parcours (`clients/web/e2e`), mêmes
  projets, mais chaque application est servie par l'hôte .NET (`outils/essai.sh --sans-construire`, ports 18381,
  18383, 18385, bases `defar_dotnet_e2e_<application>`, `DEFAR_INTERFACE=clients/web/dist` servi à la racine). Il ne
  modifie rien dans `clients/web` ; demande `clients/web/dist` construit et le Chromium de Playwright
  (`DEFAR_CHROMIUM`). Résultats dans `outils/e2e/resultats/` (ignoré) ou `DEFAR_E2E_SORTIE`. Une vingtaine de minutes.
- `outils/tester.sh` démarre la grappe PostgreSQL des essais (`cibles/spring-react/outils/postgres-local.sh`,
  port 55432) quand `DEFAR_TEST_PG` n'est pas définie, puis lance `dotnet test Defar.slnx`.
- `DEFAR_TEST_PG` : chaîne de connexion Npgsql (`Host=127.0.0.1;Port=55432;Username=defar;Database=postgres`).
  Sans elle, les tests qui demandent une base **échouent** en le disant (pas de test ignoré : le contrôle de
  sortie est « 0 échec, 0 ignoré »).
- Les modèles résolus des trois applications sont produits pendant les tests par
  `node bin/resoudre.js examples/<app> --catalogue examples/catalogue` (Node 20+), sauf si `DEFAR_MODELES`
  désigne un dossier qui contient déjà `<app>/modele.json`.
- Intégration continue : job « Cible dotnet-react » de `.github/workflows/ci.yml` (PostgreSQL 16 en service,
  `actions/setup-dotnet` 10.0.x, `outils/tester.sh`, fabrication des trois applications, bons de livraison en
  artefact `bons-de-livraison-dotnet-react`), sur le modèle du job `spring-react`.

## Organisation

| Emplacement | Contenu |
|---|---|
| `Defar.slnx`, `Directory.Build.props` | solution ; réglages communs (net10.0, nullable, avertissements bloquants) |
| `socle/Defar.Socle/` | le socle (bibliothèque) ; NodaTime 3.3.7, Npgsql 10.0.4 |
| `socle/Defar.Socle.Tests/` | tests xUnit ; vecteurs lus sur place dans `tests/vecteurs/` |
| `outils/tester.sh` | lance les tests (grappe PostgreSQL comprise) |
| `applications/gestion-salles/`, `suivi-achats/`, `conges/` | hôtes d'essai minimaux (`Program.cs` : `AddDefar()`, `MapDefar()`) ; chacun compile les îlots `examples/<app>/modules/*/implementations/dotnet-react/*.cs` et ceux de `rh-socle` |
| `socle/Defar.Ilots.Exemples/` | bibliothèque qui compile tous les îlots des exemples, pour les tests (`IlotsDesExemples.Pour(modele, sauf…)`) |
| `outils/essai.sh` | lance un hôte à l'essai (18301, 18302, 18303) ; `essai-gestion-salles.sh` en est un raccourci |
| `cible.js` | contrat de cible complet (étape 4) : nom, îlots (`<module>/implementations/dotnet-react/*.cs`, casse Pascal), contrat des îlots par usage, `ilotsIntegres`, `verifierIlot`, `assembler` (paquet du socle, gabarit, modèle, îlots, interface web, migrations), `construire`, `demarrer` ; exporte aussi `versionDuSocle`, `preparerSocle`, `rendre`, `classeDeLIlot` |
| `gabarit/` | projet d'une application fabriquée (`{{…}}` rendus par `cible.js`) : `Application.csproj`, `Program.cs`, `nuget.config`, `Directory.Build.props`, `appsettings*.json`, `Dockerfile`, `compose.yaml`, `gitignore`, `README.md` |
| `paquets/` | dépôt NuGet local du socle (`dotnet pack`, ignoré par git) ; `DEFAR_DOTNET_PAQUETS` le remplace |
| `outils/migrations/` | outil en ligne de commande qui écrit les migrations par `Defar.Socle.Migrations` (`initiale`, `suivante`) ; appelé par `cible.js` |
| `outils/verification-ilot/` | projet qui compile un îlot seul (et ses aides du même dossier) contre le socle : `verifierIlot` |
| `outils/comparer-avec-reference.sh` | comparaison différentielle avec la référence sur une application (`gestion-salles` par défaut, `suivi-achats`, `conges` ; 18300 contre 18301) |
| `outils/parcours-client-web.sh`, `outils/e2e/playwright.config.mjs` | parcours Playwright du client web (`clients/web/e2e`) joués contre les hôtes .NET (18381, 18383, 18385) |

Espaces de noms du socle (homologues des paquetages du socle Java) :

| Espace de noms | Contenu aujourd'hui |
|---|---|
| `Defar.Socle.Json` | `Valeurs` : valeurs JSON (`null`, `bool`, `decimal`, `string`, liste, `Objet` qui garde l'ordre des clés), conversions depuis et vers `JsonNode`, égalité JSON des vecteurs, écriture des nombres, ordre des points de code ; `ErreurDepassement` |
| `Defar.Socle.Modele` | `ModeleResolu` et ses enregistrements immuables ; `ChargeurModele` (refuse un autre format que `defar-modele/1`, relève toute propriété que la spécification ne décrit pas) |
| `Defar.Socle.Expressions` | `Evaluateur` (contrôle d'ensemble puis évaluation), `Operateurs` (bibliothèque fermée, arités), `Temps` (natures et lecture des dates, instants, heures avec NodaTime/tzdb), `ContexteEvaluation`, `RegistreReglesModele` (règles `expr`, `call`, `currentUser` ; `roleMembers` et parties à implémenter par fonctions fournies) |
| `Defar.Socle.Donnees` | `NomsSql`, `SchemaSql` (schéma PostgreSQL déduit du modèle, tables du système comprises), `TraducteurFiltres` + `RequeteSql` (filtres en SQL paramétré, règles développées sur place, filtres de rôle), `Porteur` |
| `Defar.Socle.Donnees` (suite) | `IdentifiantRecu` (identifiant reçu : forme canonique seule) ; `Magasin` : magasin Npgsql (une transaction par opération, portée par `AsyncLocal` ; actions après validation ; annulation pour la validation à blanc), `EnregistrementStocke`, `ConversionsSql` |
| `Defar.Socle.Moteur` | `MoteurDonnees` (lecture, listes, écritures, validation, défauts, chargement, agrégats ; fichiers partiels par thème), `Session`/`Annuaire`/`Horloge`, `Droits` (droits cumulés par enregistrement, niveaux d'attribut), `Operation` + `Vue` (contexte d'une opération, vues paresseuses des enregistrements), `Comparaison`/`Cles` (tri, clés canoniques), `Calendrier` (calculs d'un calendrier, vecteurs `calendrier.json`), assistant (`MoteurDonnees.Assistant.cs` : étapes, validation d'une étape, calendrier servi), `ErreurMoteur`/`Probleme` (RFC 9457), `IProcessus` (crochets du workflow et des événements ; `SansProcessus`, qui lève `NonImplemente`, tant qu'aucun processus n'est installé) |
| `Defar.Socle.Processus` | `MoteurProcessus` (installé par `AddDefar`) : `_allowed`, transitions et validation à blanc, circuits d'approbation (`Circuits.cs`, table `defar_approbation`, étapes en `jsonb`), échéances, relances, escalades ; événements (journal `defar_evenement`, livraison après validation sous verrou consultatif, un livreur à la fois, réactions, échecs `defar_echec`), échéances un circuit par transaction, notifications (`defar_notification`, formats fr-FR), tâches ; `ReprisePeriodique` (`BackgroundService`, chaque minute, inactive quand l'horloge est figée) |
| `Defar.Socle.Api` | `Routeur` (table des routes indépendante d'ASP.NET, ordre corps illisible `400` → `404 → 405 → 401`, erreurs → RFC 9457), `Requete`/`Reponse`/`EcritureJson`, `IAuthentification`/`SansAuthentification`, `ApiDefar` (toutes les routes du contrat hors workflow), `Meta` (`/api/meta/public`, `session`, `app`), `OpenApi` (+ `OpenApiCommun.json` embarqué : chemins et schémas communs relevés sur la référence) |
| `Defar.Socle.Essai` | `ModeEssai` : authentification Basic par persona (identifiant ou login), points `/api/essai/*` (personas, réinitialiser, resoudre, horloge, evenement, observer, journaux, non-implementes) |
| `Defar.Socle.Configuration` | `AddDefar()`/`MapDefar()` : `OptionsDefar` (section `Defar`, `ConnectionStrings:Defar` ou `DEFAR_PG`, `DEFAR_CORS_ORIGINES`), lecture de `defar/modele.json` (+ `essai.json`), garde du mode essai, en-têtes de sécurité, CORS, route attrape-tout `/api/{**reste}` et `/sante` vers le `Routeur` |
| `Defar.Socle.Migrations` | `Migration` (initiale, suivante : additions d'office, le reste « À DÉCIDER » en commentaire), `ExecutantMigrations` (table `defar_migration`, empreintes, verrou consultatif), `VerificationBase` (catalogue PostgreSQL comparé au schéma déduit du modèle) |
| `Defar.Socle.Securite` | `AuthentificationOidc` (`JwtBearer` : émetteur, JWKS `file:` ou `http(s):`, audiences ; rôles du jeton, annuaire), `OptionsOidc`, `PersonneConfiguree` |
| `Defar.Socle.Ilots` | interfaces des parties à implémenter par usage (`IIlotValidation`, `IIlotCondition`, `IIlotCalcul`, `IIlotFiltre`, `IIlotApprobateur`, `IIlotReaction`, `IIlotApi`, `IDonneesIlot` avec écritures, `ContexteIlot`), attribut `[Ilot("module:chemin")]`, `RegistreIlots` (recensement par réflexion, défaut de l'usage à l'essai et consignation, `ErreurPartieAbsente` → `500 not-implemented` hors essai) |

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

Contrôle : `cibles/dotnet-react/outils/tester.sh` → **884 tests, 0 échec, 0 ignoré** (910 après la relecture, voir
« Relecture (fin de l'étape 2) » ; 878 avant le contrôle de sortie, 845 à la fin du moteur, 742 à la fin de l'étape 1) ; `npm test` → 1648 tests, 0 échec :

| Tests | Nombre | Ce qu'ils vérifient |
|---|---|---|
| `MoteurGestionSallesTests` | 38 | droits cumulés et cloisonnement (`404` invisible, `403` sans droit que l'enregistrement existe ou non), niveaux d'attribut, chemins contrôlés à travers les relations, forme d'un enregistrement, pagination (théories), tri, filtre, recherche simple, écran de liste, défauts, ordre `400 → 403 → 422`, `422` groupées dans l'ordre garanti, périmètre, `_version` → `409` avant le corps, état non modifiable, suppression logique et `in-use`, validation à blanc, fraction de seconde, partie absente à l'essai (défaut + consignation) et partie implémentée |
| `MoteurSuiviAchatsTests` | 10 | compositions (erreurs préfixées `lignes.i`, remplacement des lignes, cascade), relation vers plusieurs, `precision`, filtres de rôle, niveaux dans les listes, agrégats (`lisible partout`, résultat égal au JSON relevé sur la référence, SQL = mémoire, paramètres refusés) |
| `MoteurCongesTests` + `RegistreIlotsTests` | 4 + 1 | règle `call` vers un îlot de filtre avec paramètre, calcul par un îlot, agrégats égaux à la référence, clé métier date et rechargement, hors essai `500 not-implemented` ; recensement des îlots |
| `VecteursAgregatsTests` | 50 | les 25 vecteurs de `tests/vecteurs/agregats.json`, chacun par le `GROUP BY` paramétré **et** par le calcul en mémoire |
| `ApiGestionSallesTests` | 28 | par le `Routeur`, sans HTTP : sonde, ordre `404 → 405 → 401` et défi, persona par login, métadonnées publiques à l'essai et hors essai (pas de `/api/essai/`, `Bearer`), session, modèle servi selon les rôles, OpenAPI par utilisateur, entité inconnue → corps → droits, création/lecture/modification/conflit/suppression avec `_audit` `{ login, label }`, `422` groupées, validation à blanc, listes et pagination, défauts, agrégats, API déclarées, fichiers (`accept`, déposant seul, `Content-Disposition`), conditions, horloge d'essai, réinitialisation, observer, non-implémentés ; contrôle de sortie : filtre hors du sous-ensemble traduisible refusé même constant (théorie, 3 cas), ordre de lecture du filtre (liste : `400` avant `403` ; agrégat : `403` avant `400`), échelle `0` d'une mesure sur un décimal sans `scale`, côté non porteur ignoré à la création et refusé à la modification |
| `HoteEssaiTests` | 7 | l'hôte ASP.NET Core réel sur la boucle locale (port 0) : en-têtes de sécurité, document de problème et `WWW-Authenticate`, CORS ouvert à l'essai (`OPTIONS` → `204`), dépôt multipart, horloge, **refus du mode essai si `DEFAR_OIDC_ISSUER` est présent** |
| `RouteurTests` | 4 | sans base : segment littéral préféré, repli sur la route à variable, ordre des refus, erreur inattendue (détail seulement à l'essai) |

Scénarios (`npm run scenarios -- examples/gestion-salles --catalogue examples/catalogue --url http://127.0.0.1:18301`,
hôte de `outils/essai-gestion-salles.sh`, qui compile désormais les îlots `PasDeChevauchement` et `SameStructureAs`) :
**7 réussis sur 20**, soit **tous les scénarios hors workflow** : `saisie-controlee`, `double-reservation-refusee`,
`creneaux-qui-se-suivent`, `chacun-ses-reservations`, `administration-des-salles`, `recherche-et-tri-des-salles`,
`annuaire-en-lecture`. Les **13 échecs touchent tous le workflow (étape 3)** :

| Scénario | Ce qui manque |
|---|---|
| `reservation-nominale` | `_allowed.transitions` (« devrait pouvoir : soumettre »), route de transition |
| `capacite-depassee` | route `…/transitions/…` |
| `reservations-closes-ne-bloquent-pas` | étapes 1 à 3 réussies (îlot de validation), étape 4 : transition |
| `brouillon-seul-modifiable` | `_allowed.transitions` |
| `annulation` | transition `annuler` |
| `agent-parti` | événement `rh-socle:AgentParti` (`not-implemented`), réaction `liberer-salles` |
| `grande-reunion`, `demande-du-directeur` | approbations (`rh-socle:managerOf`, étapes) |
| `refus-du-chef-de-service`, `rejet-par-le-gestionnaire` | visibilité de l'approbateur, décision, `_allowed` |
| `relance-de-l-approbateur` | relance (`approval-reminder`) |
| `reservations-a-valider` | liste `awaitingDecision` |
| `salle-a-preparer` | tâche et notification après transition |

Pour mémoire, mêmes hôtes : `suivi-achats` 9 sur 41 et `conges` 3 sur 24, échecs dus au workflow ou aux îlots
non portés (`managerOf`, filtres `toImplement`, `joursPris`, `joursOuvres`, `joursOuvresAvantBesoin`,
`absencesDuMois`, `soldeSuffisant`).

Contrôles dérivés du modèle : **par la chaîne de fabrication elle-même**, `npm run fabriquer -- examples/gestion-salles
--catalogue examples/catalogue --cible ./cibles/dotnet-react/cible.js --sortie <dossier>` (`cible.js` assemble,
publie et démarre l'application d'essai, base `defar_dotnet_<application>`, schéma `fabrication`, la référence pour
oracle). Rangs 0, 1, 2 réussis ; rang 3 = scénarios ci-dessus ; rang 4 :

| Famille | gestion-salles | suivi-achats | conges |
|---|---|---|---|
| `droits` | **301 / 301** | **755 / 755** | **358 / 358** |
| `cloisonnement` | **104 / 104** | **159 / 159** | **195 / 195** |
| `validation` (contraintes) | **17 / 17** | **49 / 49** | **17 / 17** |
| `agregats` | **8 / 8** | **18 / 18** | **66 / 66** |
| `anonyme` | 8 / 10 | 15 / 17 | 8 / 10 |
| `transitions` | 22 / 110 | 34 / 272 | 32 / 160 |
| `reference` | 31 / 41 | 67 / 76 | 39 / 73 |

Les quatre familles demandées sont à 100 % sur les trois applications. Manques restants, tous de l'étape 3 :
`anonyme` (`/api/tasks`, `/api/notifications`), `transitions`, `reference` (`_allowed`, tâches, visibilité des
approbateurs). Rang 5 (gestion-salles) : `pasDeChevauchement` « échouée » (son scénario tenu à l'écart passe par
une transition), `liberer-salles` et `managerOf` absentes, `sameStructureAs` « sans scénario ».

Comparaison différentielle en boîte noire avec la référence : `cibles/dotnet-react/outils/comparer-avec-reference.sh`
(référence 18300, hôte .NET 18301, `comparer-reference.mjs` commun aux deux cibles, options `--messages-libres
--sans-processus`). Gestion-salles, tous les personas : **4527 requêtes, aucun écart non expliqué** ; 19
identifiants de données d'essai appariés (par `_ref` ou clé métier, écart 16) ; écarts expliqués : 879 messages par
défaut (écart 21), 267 `_allowed.transitions`/`unavailable`/`_approval` (étape 3), 112 visibilité de l'approbateur
(étape 3), 15 tris sur l'identifiant (écart 22), 1 îlot de processus absent (étape 3). Même outil contre Java
(`cibles/spring-react/outils/comparer-avec-reference.sh --sans-construire`) : 4917 requêtes, aucun écart non
expliqué — pas de régression.

Comparaison des trois applications (contrôle de l'étape, avant la sortie, script temporaire non gardé) :

- `/api/meta/public`, `/api/meta/app` et **`/api/openapi.json` identiques**, ordre des clés compris ;
  `/api/meta/session` identique à l'identifiant de la fiche près (identifiants opaques, dérivés autrement) ;
- `POST /api/essai/observer` sans `entity` : la référence répond `404` « entité inconnue : undefined », la cible
  `400` « entity est attendu » (point d'essai, hors comparaison outillée, laissé ainsi).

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

## Étape 3 — Processus (terminée)

Contrôle : `cibles/dotnet-react/outils/tester.sh` → **918 tests, 0 échec, 0 ignoré** (910 à la fin de l'étape 2 ; 931 après la relecture, voir « Relecture (fin de l'étape 3) ») ;
`npm test` → **1788 tests, 0 échec**. Tests du processus (`ProcessusTests.cs`, fixtures gestion-salles et
suivi-achats, îlots des exemples compilés) : circuit séquentiel jusqu'à la validation (notifications, événement,
tâches), refus motivé et validation à blanc (ordre des contrôles, U+0000), relances par délai écoulé, notifications
lues et celles d'autrui, événement d'un tiers et réaction à implémenter, **visas simultanés : un seul
franchissement** (deux approbateurs en parallèle, cinq tours), réaction en échec consignée sans défaire l'action,
API `custom` par la partie à implémenter.

Scénarios, hôtes de `outils/essai.sh` (PostgreSQL de la grappe locale) :
`npm run scenarios -- examples/<app> --catalogue examples/catalogue --url http://127.0.0.1:<port>` →
**gestion-salles 20 / 20, suivi-achats 41 / 41, conges 24 / 24**.

Chaîne de fabrication : `npm run fabriquer -- examples/<app> --catalogue examples/catalogue --cible
./cibles/dotnet-react/cible.js --sortie <dossier>` :

| Application | Rang 4 | `transitions` | `anonyme` | `reference` | Rang 5 | Verdict |
|---|---|---|---|---|---|---|
| gestion-salles | **585 / 585** | **104 / 104** | **10 / 10** | **41 / 41** | 2 / 5 | conforme avec réserves (3) |
| suivi-achats | **1332 / 1332** | **262 / 262** | **17 / 17** | **76 / 76** | 6 / 8 | conforme avec réserves (2) |
| conges | **877 / 877** | **158 / 158** | **10 / 10** | **73 / 73** | 5 / 7 | conforme avec réserves (21) |

Les réserves tiennent aux modèles, non à la cible : îlots du catalogue sans scénario tenu à l'écart, hypothèses
H1 à H19 de `conges`, réaction sans holdout.

Comparaison différentielle avec processus (`outils/comparer-avec-reference.sh`, gestion-salles, tous les
personas) : **4942 requêtes, aucun écart non expliqué** ; expliqués : 913 messages par défaut (écart 21), 9 tris
sur l'identifiant (écart 22). Les trois écarts relevés au premier passage sont réglés (écarts 36 à 38).

Îlots portés depuis la référence, à la main, holdouts non cachés (consigné dans chaque `provenance.json`, avec
l'empreinte SHA-256 du fichier) : `rh-socle:managerOf` (approbateur), `reservations:liberer-salles` (réaction) ;
`conges` : `joursOuvres`, `joursPris`, `absencesDuMois`, `soldeSuffisant` (+ `Outils`) ; `suivi-achats` :
`achats` (`solderDemande`, `joursOuvresAvantBesoin`, `demandesDuPerimetre`, `lignesSansDoublon`), `budget`
(`engagerBudget`). L'atelier devra les reprendre (étape 4).

Choix de la cible :

- Circuits rangés dans `defar_approbation` (une ligne par circuit, étapes en `jsonb`) ; « l'approbateur voit
  l'enregistrement » se traduit en `EXISTS (… etapes @> [{"approbateurs":[login]}])`, dans le SQL des listes.
- Transition et décision : enregistrement relu `FOR UPDATE`, circuits ouverts `FOR UPDATE` : deux visas
  simultanés ne franchissent qu'une fois. Franchissements enchaînés bornés à 20.
- Événements : insérés dans `defar_evenement` dans la transaction de l'action ; livrés après le `COMMIT`, un par
  transaction, sous le verrou consultatif des livraisons (relecture, D20) (`SELECT … WHERE NOT livre ORDER BY rang LIMIT 1 FOR UPDATE SKIP LOCKED`), chaque réaction derrière
  un point de reprise (`SAVEPOINT`) : une réaction en échec est consignée dans `defar_echec` sans défaire les
  autres. La livraison est **synchrone** dans l'appel (les scénarios lisent l'effet aussitôt) ; `ReprisePeriodique`
  reprend ce qui n'a pas été livré (arrêt brutal).
- Notifications : `inApp` seul servi par `/api/notifications`, les plus récentes d'abord ; nombres
  `1 234,5` (espace fine insécable U+202F, virgule, trois décimales au plus), dates `jj/MM/aaaa`, instants
  `jj/MM/aaaa HH:mm` dans le fuseau de l'application.

## Étape 4 — Production et assemblage (terminée)

Écrite depuis `docs/fabrication.md` (« contrat des cibles »), `docs/cibles/spring-react.md` (« Migrations »,
« Sécurité », « Exploitation ») et `contrat-api.md` (« Authentification »), sur le modèle de
`cibles/spring-react/cible.js`.

- **`cible.js` complet** : la cible se désigne par son nom (`--cible dotnet-react`). `assembler` valide et résout le
  projet, fait le paquet du socle s'il a changé, réécrit la sortie en gardant `bin/`, `obj/`, `publication/` et
  `migrations/` (l'historique), rend le gabarit, copie le paquet dans `<sortie>/application/paquets/`, le modèle,
  les îlots (`Ilots/<Module>/`) et l'interface web (`clients/web/dist` → `wwwroot/`, si construite), écrit la
  migration de la version et `fabrication.json` (versions du socle, du SDK, du cadre et des dépendances du socle ;
  îlots ; migrations ; décisions en attente). `construire` publie en Release ; `demarrer` lance l'application à
  l'essai (schéma `fabrication`) ou en production (`ASPNETCORE_ENVIRONMENT=Production`, variables de
  `environnement`). `verifierIlot` contrôle l'espace de noms `Defar.Ilots…` et l'attribut `[Ilot("…")]`, puis
  compile l'îlot seul contre le socle (`outils/verification-ilot`, avec les fichiers d'aide du même dossier :
  `.cs` sans `[Ilot]`), en 2 s environ.
- **Conditionnement** : paquet NuGet local `Defar.Socle` (`dotnet pack` dans `paquets/`), version
  `0.1.0-local.h<12 premiers chiffres de l'empreinte SHA-256 des sources du socle et de Directory.Build.props>` :
  toute modification du socle change la version, le cache NuGet ne sert jamais un paquet périmé ; les anciens
  paquets locaux sont retirés. L'application fabriquée porte son `nuget.config` (source `paquets/` relative,
  `packageSourceMapping` : `Defar.*` depuis `paquets/`, le reste depuis nuget.org) : elle se construit hors du dépôt.
  Gabarit : `Application.csproj` (`Sdk.Web`, `StaticWebAssetsEnabled=false`, `defar/**` et `migrations/*.sql`
  publiés), `Program.cs` (`AddDefar()`, `MapDefar()`), `appsettings.json` (journaux JSON, schéma `{{schema}}`),
  `appsettings.Essai.json`, `Dockerfile` à deux étages (SDK 10 → `aspnet:10.0`, utilisateur `app`, port 8080),
  `compose.yaml` (PostgreSQL 16 + application, variables `DEFAR_PG` et `DEFAR_OIDC_*`), `README.md` (configuration,
  migrations, décisions en attente). Image et Compose **non vérifiés** (pas de démon Docker ici).
- **Migrations** (proposition, sur le principe du socle Java, `spring-react.md`, « Migrations ») : `V1__initiale.sql`
  (schéma complet), puis `V<n+1>__version_<x_y_z>.sql` à chaque modèle qui change le schéma, comparé au modèle de
  la dernière migration (`V<n>.modele.json`, gardé dans l'historique). Appliqué d'office : tables, colonnes
  facultatives ou à valeur par défaut, index, clés étrangères ajoutées ou retirées, codes d'énumération ajoutés,
  obligation retirée. Laissé en commentaire `-- À DÉCIDER : <raison>` avec le SQL proposé : table ou colonne
  retirée (avec l'indice d'un renommage quand une colonne du même type apparaît), type changé, colonne obligatoire
  sans défaut, obligation ajoutée, défaut changé, code retiré, cible d'une clé étrangère ou clé primaire changée,
  langue du tri changée. Exécution au démarrage (hors essai) par `ExecutantMigrations` : table `defar_migration`
  (version, nom, empreinte SHA-256, date), verrou consultatif, refus d'une migration modifiée après application,
  manquante ou hors d'ordre, et refus d'appliquer une migration **non tranchée** (une ligne `-- À DÉCIDER :`
  restante : appliquée telle quelle, elle ne ferait rien, et la trancher ensuite changerait son empreinte ; trancher,
  c'est remplacer la marque par le SQL retenu ou par `-- DÉCIDÉ : …`) ; puis `VerificationBase` compare le catalogue PostgreSQL au schéma déduit du modèle
  (tables, colonnes, types, obligation, codes, index uniques, clés étrangères, collation) et refuse de démarrer sur
  un écart (table ou colonne en trop, index non unique manquant : avertissements). `Defar:AppliquerMigrations`
  et `Defar:VerifierBase` (vrais par défaut) les désactivent.
- **OIDC** : `AuthentificationOidc` (`Microsoft.AspNetCore.Authentication.JwtBearer` 10.0.15) vérifie le jeton dans
  la couche HTTP et passe le verdict au routeur (`Requete.Jeton`), qui garde l'ordre `404 → 405 → 401`. Émetteur,
  JWKS (`file:` ou `http(s):`), audiences, client et portée par `Defar:Oidc:*` ou `DEFAR_OIDC_ISSUER`,
  `DEFAR_OIDC_JWK_SET_URI`, `DEFAR_OIDC_AUDIENCES`, `DEFAR_OIDC_CLIENT_ID`, `DEFAR_OIDC_SCOPE`. Identifiant :
  `auth.user.claim`, sinon `preferred_username` ; libellé : `name` ; rôles : écart 49 ; schéma OpenAPI `oidc` : écart 52. Refus en `401` avec la
  raison en français (expiré, pas encore valide, émetteur, audience, signature, illisible, clés indisponibles,
  identifiant absent). En production, sans émetteur, le démarrage est refusé (sauf `Defar:SansAuthentification`).
  **Annuaire** (approbateurs `{ role }`, `roleMembers`, destinataires par rôle, libellés) : personnes de
  `Defar:Annuaire` et utilisateurs déjà présentés avec un jeton valide (écart 50), **en mémoire** de l'instance
  (le socle Java l'a rendu persistant le même jour, table `defar_utilisateur` : voir « Reste à faire »).
  `/api/meta/public` sert `oidc: { mode, issuer, clientId, scope }`. Hors essai : CSP (avec l'origine de
  l'émetteur), HSTS en HTTPS, interface web servie depuis `wwwroot/` avec repli sur `index.html`. Tests avec clés
  RSA et JWKS en fichier, jetons signés (`HoteProductionTests`). OIDC contre un vrai fournisseur : **non vérifié**.
- **Îlots par l'atelier** : les 11 parties des trois applications réécrites par `npm run implementer -- … --cible
  dotnet-react --element … --agent "claude -p --permission-mode acceptEdits --allowedTools
  'Read,Write,Edit,Glob,Grep,Bash(node:*),Bash(npm:*),Bash(dotnet:*)' --output-format json"`, scénarios tenus à
  l'écart cachés à l'agent : chacune **écrite en 1 essai**, scénarios tenus à l'écart **tous réussis** (gestion-salles
  2/2 pour `pasDeChevauchement`, `liberer-salles-agent-parti` n'en a pas ; suivi-achats 1/1, 1/1, 2/2, 1/1, 1/1 ;
  conges 1/1, 1/1, 1/1, 2/2). `provenance.json` en garde la trace (commande, tentatives, empreinte). `roles.responsable.DemandeAchat`
  s'appelle désormais `DemandeAchat.cs` (nom donné par `fichierIlot`), l'ancien `DemandesDuPerimetre.cs` est retiré
  par l'atelier. Restent portés à la main, déclarés comme tels : `ManagerOf.cs` et `SameStructureAs.cs` de
  `rh-socle` (module du catalogue, sans scénario dans ces projets, note mise à jour dans leur `provenance.json`), et
  l'aide `Outils.cs` de `conges` (conversions de dates, nombres et identifiants, écrite à l'étape 3 holdouts
  visibles), que trois des quatre îlots réécrits emploient. Limites : l'isolement de l'atelier est logique
  (`fabrication.md`), et les portages précédents étaient dans l'historique git du dépôt que l'agent aurait pu lire.
- **Reprise de la livraison** : une livraison tuée par une erreur transitoire (`40P01`, `40001`, `IsTransient`) est
  reprise jusqu'à 4 fois (attente croissante) ; au-delà, elle est abandonnée sans erreur (`LivraisonInterrompue`,
  consigné par `ReprisePeriodique`) : l'action reste acquise, sa réponse n'en dépend pas, l'événement reste à
  livrer (écart 51).
- **Intégration continue** : job `dotnet-react` étendu (client PostgreSQL, `outils/tester.sh`, fabrication des
  trois applications par `--cible dotnet-react`, bons de livraison en artefact).

Vérifié (décembre 2026) :

- `cibles/dotnet-react/outils/tester.sh` → **1022 tests, 0 échec, 0 ignoré** (990 avant ; nouveaux :
  `MigrationsTests` 10, `HoteProductionTests` 19 dont `DemarrageProductionTests`, `RepriseLivraisonTests` 3).
- `npm run fabriquer -- examples/<app> --catalogue examples/catalogue --cible dotnet-react --sortie <dossier>` →
  **rangs 0 à 5 au vert, verdict « conforme avec réserves »** et bon de livraison pour les trois applications
  (socle `0.1.0-local.haf9d40613209`) :

  | Application | Rang 1 et 3 | Rang 4 | Rang 5 | Réserves | Durée |
  |---|---|---|---|---|---|
  | gestion-salles | 22 / 22 | 591 / 591 | 2 vérifiées sur 5 | 3 | 13 s |
  | suivi-achats | 45 / 45 | 1407 / 1407 | 6 vérifiées sur 8 | 2 | 27 s |
  | conges | 26 / 26 | 889 / 889 | 5 vérifiées sur 7 | 21 | 16 s |

  Les réserves sont celles du projet, pas de la cible : `liberer-salles-agent-parti` sans scénario tenu à l'écart,
  modules du catalogue (`rh-socle`, `business-lifecycle`) qui se vérifient à leur publication, hypothèses H1 à H19 de
  `conges` à confirmer par l'analyste.
- Migrations de bout en bout (script hors dépôt : `cible.js` `assembler` → `construire` → `demarrer` en production
  sur une base dédiée, `Defar__SansAuthentification=true`, même dossier de sortie) : 0.1.0 → `V1__initiale.sql`
  appliquée, `/sante` UP ; 0.2.0 (deux attributs ajoutés à `Salle`) → `V2__version_0_2_0.sql` = deux `ADD COLUMN`
  appliqués au redémarrage, `defar_migration` = 1, 2 ; 0.3.0 (`capacite` devient décimale) → `V3` « À DÉCIDER »
  (`ALTER COLUMN … TYPE numeric` en commentaire), démarrage refusé, base inchangée.
- Atelier : 11 parties écrites, 11 sur 11 en un essai, scénarios tenus à l'écart 13 / 13 (voir plus haut).
- `python3 -c "import yaml; yaml.safe_load(open('.github/workflows/ci.yml'))"` → YAML valide ; jobs `fabrique`,
  `client-web`, `spring-react`, `dotnet-react`. Le job n'a pas tourné sur GitHub (commits locaux).
- `npm test` → 1796 tests, 1789 réussis, **7 échecs, tous dans les parcours du studio** (`tests/studio*.test.js`,
  dans un navigateur) : ils viennent des modifications non commitées de l'autre chantier dans `src/studio/` ; sur
  la tête commitée (arbre de travail séparé, `DEFAR_WF=/home/user/wf`), `node --test tests/studio*.test.js` → 50 / 50.
- Serveurs arrêtés ; la base d'essai des migrations supprimée.

## Étape 5, partie 1 — Rattrapage du contrat du calendrier et de l'assistant (terminée)

Portage, depuis `contrat-api.md` et `execution.md` (commits 4fc55d2 et ab9b138), dans le socle :

- `GET …/defaults` porte `_allowed` (`create`, `transitions`, `unavailable`) : `IProcessus.PermissionsCreation`
  (transitions qui partent de l'état initial, sans approbation, permises par les rôles ; gardes non évaluées).
- `POST …?transition=t` et `…/validate?transition=t` : création puis transition dans la même transaction
  (`MoteurDonnees.Creer`, `IProcessus.DeclencherALaCreation` : 400 transition inconnue avant le droit de créer, 409
  hors de l'état initial, 403 approbation puis permission, 409 garde, 422 `requires`) ; réponse
  l'enregistrement ou `{ id }` ; validation à blanc dans `Executer(annuler: true)`, un `id` existant refusé (400).
- `POST /api/screens/{module}/{écran}/validate?step=n` (`MoteurDonnees.Assistant.cs`) : étapes du `wizard` servi
  à la session, membres cités portés par chaque erreur (`ErreurChamp.Cites`, `CitesInconnus` : contraintes,
  règles à expression, calculés développés ; règle appelée ou partie à implémenter : inconnus), filtre `step ≤ n`
  (+ `null` à la dernière étape).
- `/api/meta/app` : `calendar` retiré si `from`/`to` ne sont pas lisibles partout ou `lane` illisible
  (`CalendrierServi`) ; rang des écrans d'un enregistrement (form 0, masterDetail 1, wizard 2, list 3) déjà en place.
- Conditions d'affichage avec compositions : brouillon en mémoire (`Brouillon`, lignes reçues avec leurs valeurs par
  défaut, `Vue.Fixer`), dans une transaction annulée.
- OpenAPI : paramètre `transition` (création, validation), réponse `EnregistrementOuId`, `PermissionsCreation` des
  valeurs par défaut, chemin `validerEtape.{module}.{écran}` par assistant servi ; schémas `PermissionsCreation` et
  `ErreursEtape` dans `OpenApiCommun.json`.
- `Moteur/Calendrier.cs` : calculs d'un calendrier (fenêtre, filtre, requête, jours, ordre, empilement, lignes,
  couleurs), rejoués sur `tests/vecteurs/calendrier.json` (`VecteursCalendrierTests`, 45 vecteurs + un test qui
  vérifie qu'aucun n'est perdu). Le serveur ne s'en sert pas (le calendrier n'a pas d'appel propre).
- Écarts 42 à 47 (comparaison étendue à `suivi-achats` et `conges`), dont un défaut de la référence (45).

Vérifié (décembre 2026) :

- `cibles/dotnet-react/outils/tester.sh` → **990 tests, 0 échec, 0 ignoré** (931 avant ; nouveaux :
  `VecteursCalendrierTests` 46, `ContratCalendrierAssistantTests` 13).
- `npm run scenarios -- examples/<app> --catalogue examples/catalogue --url http://127.0.0.1:<port>` sur les hôtes
  de `outils/essai.sh` → **gestion-salles 22 / 22, suivi-achats 45 / 45, conges 26 / 26** (référence, même
  commande sans `--url` : 22, 45, 26).
- `DEFAR_PORT_REFERENCE=18347 DEFAR_ESSAI_PORT=18348 outils/comparer-avec-reference.sh <app> [--sans-processus]` →
  **aucun écart non expliqué** sur les six passes :

  | Application | Avec processus | Sans processus |
  |---|---|---|
  | gestion-salles | 4973 requêtes (921 messages, 9 tris sur l'identifiant) | 4561 |
  | suivi-achats | 12803 requêtes (2619 messages, 17 tris) | 12798 |
  | conges | 6784 requêtes (1230 messages, 6 tris) | 6784 |

  Outil commun (`cibles/spring-react/outils/comparer-reference.mjs`) : lignes de composition appariées par rang
  (sous les parents appariés, et à la création ou la modification d'un enregistrement), sondes de l'assistant de
  `suivi-achats` (étapes 1 à 4 pour chaque persona et six corps, contrôles de `step`, modification, conditions
  avec lignes, composition mal formée, création suivie de « soumettre »). Ces sondes n'ont pas été jouées contre
  le socle Java.
- `npm test` → **1792 tests, 0 échec**.

## Étape 5, partie 2 — Recette contradictoire (terminée)

Reprise, après une interruption, du travail commité dans 25142ee (configuration Playwright, `parcours-client-web.sh`,
`DEFAR_PG_BASE` et `DEFAR_INTERFACE` d'`essai.sh`, sonde de D20 sur le socle Java), vérifié puis complété.

- **Comparaison à l'oracle** sur les trois applications, avec et sans processus : six passes, **aucun écart non
  expliqué** (tableau ci-dessous).
- **Parcours du client web contre le serveur .NET** : les 143 parcours de `clients/web/e2e` (écrits à la main,
  scénarios des trois applications rejoués à l'écran, calendrier, assistant, robustesse) joués par
  `outils/parcours-client-web.sh` sur l'état courant de `clients/web` (tête 674ab61 pour `e2e/`, `dist/` construit à
  16 h 19). Premier passage : **111 réussis, 32 échoués, tous pour la même cause** : la page demande `/favicon.ico`,
  l'hôte .NET répond `404` (fichier absent), et les parcours exigent une console sans erreur ; la référence, elle, rend
  `index.html` pour tout chemin absent. Classement : **différence avec la référence**, réglée dans la spécification
  (écart 53), puis dans le socle (`/favicon.ico` → `204` quand l'interface n'a pas d'icône). Aucun défaut de la cible
  propre aux écrans, aucun parcours en cours d'écriture par l'autre chantier en échec. Second passage, socle
  corrigé : 142 / 143, le dernier étant un parcours instable côté client (voir « Vérifié »).
- **Sondes du socle Java sur D19 et D20** (« Reste à faire » de l'étape 3) :
  - **D20 (livraison hors d'ordre) : défaut avéré** sur le socle Java (`FOR UPDATE SKIP LOCKED` seul : un second
    livreur sautait l'événement en cours de livraison). Corrigé par le verrou consultatif de transaction, même clé que
    dotnet-react (`processus/Evenements.java`, commis dans 25142ee) ; test `api.LivraisonConcurrenteTest` (réaction qui
    attend un verrou tenu par une autre connexion, second événement émis pendant ce temps) : **vert avec la
    correction, rouge sans elle** (« le second événement a été livré pendant que le premier attendait », vérifié en
    retirant la ligne du verrou).
  - **D19 (interblocage des échéances) : pas de défaut.** Les échéances Java prennent les circuits ouverts par
    `FOR UPDATE SKIP LOCKED` : elles n'attendent jamais un circuit tenu ailleurs, le laissent au passage suivant, et
    l'autre transaction n'attend que leur fin. Test `api.EcheancesConcurrentesTest` (le scénario du test dotnet-react :
    une transaction verrouille le circuit le plus récent, les échéances passent, puis elle verrouille le plus ancien)
    : pas d'interblocage, la relance du circuit tenu part au passage suivant, une seule relance par circuit. Seule
    différence de conception, consignée sans correction : le socle Java traite tous les circuits d'un passage dans une
    transaction, qu'un échec annule entièrement (dotnet-react : un circuit par transaction). La spécification dit
    maintenant les deux conduites admises (écart 54).
- **Trous de la spécification reportés** : écarts 53 à 55 ci-dessous ; codes d'erreur de l'évaluateur (relevés à la
  relecture de l'étape 1, « à porter dans la spécification ») écrits dans `expressions.md`.
- **Documentation** : [`docs/cibles/dotnet-react.md`](../../docs/cibles/dotnet-react.md) (prérequis, commandes,
  organisation, fabrication, configuration, migrations, îlots C#, ce qui est vérifié et ce qui ne l'est pas,
  limites) ; [`docs/cibles/seconde-cible.md`](../../docs/cibles/seconde-cible.md), « Avancement réel ».

Vérifié (7 décembre 2026) :

- `DEFAR_PORT_REFERENCE=18347 DEFAR_ESSAI_PORT=18348 outils/comparer-avec-reference.sh <app> [--sans-processus]` →
  **aucun écart non expliqué** sur les six passes :

  | Application | Avec processus | Sans processus |
  |---|---|---|
  | gestion-salles | 4991 requêtes (933 messages, 9 tris sur l'identifiant) | 4579 (890 messages, 9 tris, 36 processus absent) |
  | suivi-achats | 12803 requêtes (2619 messages, 17 tris) | 12798 (2450 messages, 11 tris, 181 processus absent) |
  | conges | 6784 requêtes (1230 messages, 6 tris) | 6784 (1196 messages, 6 tris, 36 processus absent) |

- `DEFAR_CHROMIUM=… outils/parcours-client-web.sh` → premier passage 111 / 143 (32 échecs, tous `/favicon.ico`) ;
  après l'écart 53 : **142 / 143** en 16,6 min. Le seul échec (`planning.spec.ts`, « … s'ouvre sur la fiche au
  clavier » : après Entrée sur un élément du planning, l'adresse reste celle du planning) passait au premier passage
  et passe 5 fois sur 5 seul (`outils/parcours-client-web.sh --project gestion-salles -g "fiche au clavier"
  --repeat-each 5`) : instabilité du parcours côté client (navigation au clavier, sans appel au serveur), signalée au
  chantier du client web, sans lien avec la cible.
- `outils/tester.sh` → **1023 tests, 0 échec, 0 ignoré** (1022 avant ; nouveau : `HoteProductionTests.L_interface_web_est_servie_hors_de_l_api`,
  rouge sans la correction de `/favicon.ico`).
- Scénarios, socle corrigé (hôtes de `outils/essai.sh --sans-construire`, ports 18391 à 18393) :
  `npm run scenarios -- examples/<app> --catalogue examples/catalogue --url …` → **gestion-salles 22 / 22, suivi-achats
  45 / 45, conges 26 / 26**.
- `npm test` → **1883 tests, 0 échec** (1 ignoré : le contrôle « navigateur et wf exigés » du studio, sans
  `DEFAR_NAVIGATEUR=obligatoire`).
- Socle Java : `DEFAR_TEST_JDBC_URL=… mvn -q -o -f cibles/spring-react/pom.xml -pl socle test
  -Dtest='EcheancesConcurrentesTest,LivraisonConcurrenteTest'` → 2 / 2 ; suite complète (`-pl socle verify`) → **919
  tests, 0 échec, 0 ignoré** (un premier passage, pendant que le chantier spring-react avait des modifications non
  commises de la recherche sur un affichage calculé, avait 1 échec dans `TraducteurFiltresTest`, réglé par ce chantier).

## Relecture adverse (étapes 4 et 5)

Revue adverse du travail des étapes 4 et 5 (OIDC, migrations, mode essai, création suivie d'une transition,
`_allowed` des valeurs par défaut, validation d'une étape, calendrier servi, fabrication et bon de livraison, job CI,
affirmations de la documentation). Chaque défaut est prouvé par un test rouge avant la correction :

| | Défaut prouvé | Avant | Après | Test |
|---|---|---|---|---|
| D23 | **index unique posé d'office sur une colonne qui existait** (attribut devenu `unique`, ou filtre des vivants changé) : refusé dès que deux lignes portent la même valeur, comme un code retiré | `CREATE UNIQUE INDEX` appliqué d'office : la production refusait de démarrer sur une erreur PostgreSQL brute, sans décision proposée | « À DÉCIDER : « x » devient unique (refusé si des lignes portent la même valeur) », avec le retrait de l'index remplacé sous le même nom ; sur une colonne nouvelle (vide), toujours d'office | `MigrationsTests.Unique_ajoute_a_un_attribut_existant_reste_a_decider` |
| D24 | marque `-- À DÉCIDER :` réenregistrée en **forme Unicode décomposée** (NFD) par un éditeur | non reconnue : la migration non tranchée aurait été appliquée (sans effet) et son empreinte figée | reconnue quelle que soit la normalisation | `MigrationsTests.Une_marque_a_decider_en_forme_decomposee_reste_une_marque` |
| D25 | le **mode essai** recrée son schéma (`DROP SCHEMA … CASCADE`) à chaque démarrage, sans regarder ce qu'il efface | pointé par erreur (`Defar:Schema`) sur le schéma d'une base de production, il en supprimait toutes les données | refus de démarrer si le schéma porte `defar_migration` (base menée par les migrations) | `MigrationsTests.Le_mode_essai_ne_recree_pas_le_schema_d_une_base_de_production` |
| D26 | **bon de livraison** muet sur les migrations non tranchées : la chaîne ignorait `assembler → migration.aDecider` (les deux cibles le rendent) | « conforme avec réserves » sans un mot, alors que l'application livrée refuse de démarrer en production (dotnet-react) ou passerait une migration sans effet (Flyway) | une réserve par décision en attente (`src/fabrication/chaine.js`, contrat des cibles dans `docs/fabrication.md`) | `tests/fabrication.test.js`, « une migration de la base qui attend une décision est une réserve du bon » |
| D27 | `cible.js` ne rendait que les décisions de la migration **écrite à l'instant** | une migration d'une fabrication précédente, encore non tranchée, disparaissait du bilan (et du bon) dès la fabrication suivante sans changement de schéma | toutes les décisions en attente de l'historique (`decisionsEnAttente`, une ligne `<fichier> : <raison>`) | `tests/cible-dotnet-react.test.js` |
| D28 | **tolérance d'horloge OIDC** figée à 60 s, alors que les réglages se disent « les mêmes que pour la cible spring-react » (`DEFAR_OIDC_TOLERANCE`) | variable ignorée | `DEFAR_OIDC_TOLERANCE` / `Defar:Oidc:Tolerance` (`60s`, `2m`, `500ms`, `PT1M`, secondes ; illisible ou négative : démarrage refusé), appliquée par JwtBearer | `ToleranceOidcTests` (11 cas) |

Sondé sans défaut (tests gardés comme garde-fous) :

- **OIDC** : jeton `alg: none`, HMAC signé avec la clé publique du JWKS (confusion d'algorithme), charge utile modifiée
  après signature, signature vide, clé inconnue (autre `kid`), jeton sans `exp`, jeton sans `aud` alors qu'une audience
  est exigée : tous `401` (`HoteProductionTests.Un_jeton_forge_vaut_401`, 7 cas). Le socle Java, lui, admet un jeton
  sans `exp` (`JwtTimestampValidator` seul) : la spécification exige maintenant `exp` (écart 56), à porter côté Java.
- **Création suivie d'une transition** sur une variante de `suivi-achats` (« soumettre » réservée au directeur,
  « viser », à approbation, possible dès le brouillon) : approbation `403`, permission `403` avant la garde, validation
  à blanc identique, rien de créé, aucun événement ; `_allowed` des valeurs par défaut dit `forbidden`
  (`RelectureEtapes4Et5Tests`, 2 tests). Les exemples n'atteignent pas ces refus (leur seule transition au départ de
  l'état initial est permise au demandeur, sans approbation).
- **Migrations** : relation et attribut obligatoires (et unique) ajoutés à une table qui a des lignes : d'office, les
  colonnes du modèle restant facultatives en base ; migration tranchée dont les commentaires portent des apostrophes
  (« l'ajout ») : appliquée d'une seule commande Npgsql (2 tests de `MigrationsTests`).
- **Validation d'une étape** : les membres cités viennent du contenu servi et des erreurs de `…/validate`, rien de plus ;
  **calendrier** : `from`/`to` « lisibles partout », `lane` selon la règle des listes, conformes au contrat ;
  **job CI** : `npm run fabriquer` sort en erreur sur « non conforme » (« incomplet » n'arrive qu'avec `--jusqu-a` ou
  après un rang échoué), la grappe locale est remplacée par le service PostgreSQL (`pg_isready` répond), bons en
  artefact : il teste ce qu'il dit.
- **Îlots** : `ManagerOf` identique à son homologue Java ; `LignesSansDoublon` suit la référence (`\s` Unicode,
  espace insécable compris) ; l'îlot Java, lui, ne réduit que les blancs ASCII (`\s` de Java) : « Ramette A4 » écrit
  avec une espace insécable n'est pas un doublon pour lui (signalé, non corrigé : chantier spring-react).

Vérifié (7 décembre 2026, après corrections) :

- `cibles/dotnet-react/outils/tester.sh` → **1048 tests, 0 échec, 0 ignoré** (1023 avant ; nouveaux : `HoteProductionTests`
  7 jetons forgés, `ToleranceOidcTests` 11, `MigrationsTests` 5, `RelectureEtapes4Et5Tests` 2).
- Scénarios sur les hôtes de `outils/essai.sh` (ports 18461 à 18463, bases `defar_dotnet_relecture_*`) :
  `npm run scenarios -- examples/<app> --catalogue examples/catalogue --url http://127.0.0.1:<port>` →
  **gestion-salles 22 / 22, suivi-achats 45 / 45, conges 26 / 26**.
- `npm run fabriquer -- examples/<app> --catalogue examples/catalogue --cible dotnet-react --sortie <dossier>` →
  **rangs 0 à 5 au vert, « conforme avec réserves »** sur les trois : rangs 1 et 3 22/22, 45/45, 26/26 ; rang 4
  591/591, 1407/1407, 889/889 ; rang 5 2 vérifiées sur 5, 6 sur 8, 5 sur 7 ; réserves 3, 2, 21 (celles des projets).
  De bout en bout sur la vraie cible, même dossier de sortie, `gestion-salles` retouchée (`capacite` décimale, version
  0.9.0), `--jusqu-a 2` deux fois de suite : `V2__version_0_9_0.sql` « À DÉCIDER » et la réserve « Migration de la base
  de production : décision « À DÉCIDER » en attente… » au bon, **les deux fois** (la seconde n'écrit pas de migration).
- `npm test` → 1885 tests, 1881 réussis, 1 ignoré, **3 échecs, tous dans le studio** (`tests/studio-interface.test.js`,
  menu latéral, et `tests/studio-pages.test.js`) : ils viennent des modifications non commitées de l'autre chantier
  dans `src/studio/` (menu « Modèle ») ; sur la tête commitée (arbre de travail séparé),
  `node --test tests/studio-interface.test.js` → 77 / 77. Les deux nouveaux tests JS passent.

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

Écarts constatés au contrôle de sortie de l'étape 2 (scénarios, contrôles dérivés, comparaison outillée), tous
observés en boîte noire avant d'ouvrir le code de la référence ou du socle Java :

16. **Identifiants des données d'essai.** L'outil de comparaison supposait des identifiants égaux d'une mise en
    œuvre à l'autre ; `docs/execution.md` ne garantit que leur opacité, et la cible les dérive autrement (2478
    requêtes en écart au premier passage). **Correction de l'outil**, pas de la spécification :
    `comparer-reference.mjs` apparie les identifiants (refs rendues par `/api/essai/reinitialiser`, puis clé
    métier par `observer` côté référence et `resoudre` côté cible) et compare à cette substitution près.
17. **Filtre hors du sous-ensemble traduisible, même constant.** La référence refuse (`400`) `{"+": [1]}` ou
    `map` dans le paramètre `filter` ; la cible les évaluait. Contrôle syntaxique à l'exécution non écrit.
    **Correction** : `docs/expressions.md`, « Sous-ensemble traduisible en requête » (dernier paragraphe) ;
    défaut de la cible corrigé (`Expressions/SousEnsembleTraduisible.cs`).
18. **Ordre de lecture du paramètre `filter`.** Liste : `404` entité, puis filtre illisible (JSON) `400`, puis
    droits `403` ; liste d'une relation : `403`, `404`, relation inconnue `404`, relation non lisible `403`
    (contrôle absent de la cible), filtre `400` ; agrégat : `403` d'abord. **Correction** : `docs/contrat-api.md`,
    « Lecture du paramètre filter ».
19. **Échelle d'un agrégat.** `scale` sur toutes les colonnes `decimal`/`amount` : `0` pour un décimal sans
    `scale` déclarée (la cible omettait la clé), `2` par défaut pour un montant, `+2` pour `avg`.
    **Correction** : `docs/contrat-api.md` (agrégats), `docs/conception-agregats.md`.
20. **Côté non porteur d'une relation à la création.** La référence l'ignore (une valeur mal formée donne
    `format`) ; la cible le refusait (`400`). À la modification, `400` des deux côtés. **Correction** :
    `docs/execution.md`, création, étape 2.
21. **Messages par défaut.** 879 réponses d'erreur ne diffèrent que par le texte (`vous ne pouvez pas modifier
    <affichage>` contre « cet enregistrement de … », « dépasse N caractères » contre « ne doit pas dépasser »,
    « la valeur « X » » d'un unique, préfixe « filtre : », messages d'agrégats). **Correction** :
    `docs/contrat-api.md`, « Erreurs » : seuls statut, `code`, et pour chaque erreur `path`, `code`, `rule`
    sont garantis ; option `--messages-libres` de l'outil.
22. **Tri sur l'identifiant.** `sort=id` (ou `….id`) donne un ordre différent : écart permis (identifiants
    opaques), classé par l'outil (raison `triIdentifiant`).

Écarts constatés à la relecture de fin d'étape 2 (revue adverse en boîte noire, référence `npm run essayer` sur
18300/18310, hôte .NET sur 18301/18311), réglés d'abord dans `docs/contrat-api.md` et `docs/execution.md` :

23. **Concurrence sur `_version`.** Ni le contrat ni `execution.md` ne disaient comment une cible à base garde
    l'égalité de `_version` vraie jusqu'à l'écriture. **Correction** : `contrat-api.md`, ordre des écritures,
    point 3 (lecture de l'enregistrement par `SELECT … FOR UPDATE`) ; cible alignée (défaut D1).
24. **Clé JSON répétée** (corps, `filter`) : la dernière valeur l'emporte, comme `JSON.parse`. **Correction** :
    `contrat-api.md`, « Principes » (défaut D2).
25. **Caractère U+0000 et entier hors de 64 bits.** La référence (en mémoire) les accepte ; PostgreSQL ne peut
    ranger ni l'un ni l'autre. **Correction** : `contrat-api.md`, « Principes », et `execution.md` (lecture du
    corps) : `format` à l'écriture, `q` qui le contient ne trouve rien, tout autre texte qui le contient → `400` ;
    précisé comme propre aux cibles de production (défauts D3, D5).
26. **Pagination.** Grammaire décimale ; valeurs non finies illisibles (la référence servait `page: null` pour
    `page=Infinity`) ; paramètre répété : sa dernière valeur ; notations hexadécimale ou binaire et pages
    au-delà de 2⁵³ non garanties. **Correction** : `contrat-api.md`, « Paramètres d'une liste » ; **défaut de la
    référence corrigé** (`src/execution/commun.js` `entierLu`, appelé par `moteur.js` et `api.js` ; test dans
    `tests/execution-ecarts.test.js`) (défaut D4).
27. **`fields` au-delà d'une relation.** Un chemin vers plusieurs enregistrements est **omis** (sinon la liste
    citerait des enregistrements invisibles) ; un membre inconnu vaut `null` ; `id` et `_display` restent servis ;
    `fields` est un paramètre de liste, ignoré par la lecture d'un enregistrement. **Correction** :
    `contrat-api.md`, « Paramètres d'une liste », `execution.md` ; **défaut de la référence corrigé** :
    `fields=salle.reservations` faisait tomber le serveur de référence (structure circulaire, puis
    `ERR_HTTP_HEADERS_SENT`) ; `moteur.js` omet maintenant une suite qui rend une liste (test dans
    `tests/execution-ecarts.test.js`) (défauts D7, D10).
28. **`filter=null`** vaut l'absence de filtre (la référence sert tout) ; un filtre qui contient U+0000 → `400`.
    **Correction** : `contrat-api.md`, « Paramètres d'une liste » (défaut D9).
29. **Conditions d'affichage d'un enregistrement.** Un `id` non nul doit désigner un enregistrement visible,
    sinon `404` (comme une lecture) ; un écran sans `when` ne lit rien. **Correction** : `contrat-api.md`
    (conditions), `execution.md` (défaut D6).
30. **Unicité sous concurrence.** Rien ne disait ce que reçoit la perdante de deux créations simultanées d'une
    même valeur `unique` (la cible rendait `500`, l'index l'arrêtant à l'écriture). **Correction** :
    `contrat-api.md`, ordre des écritures, point 5 : `422` avec l'erreur `unique`, jamais `500` (défaut D13).
31. **Identifiants comparés tels quels.** La cible acceptait toute écriture du même UUID (majuscules, sans
    tirets, accolades : `Guid.TryParse`), la référence compare les chaînes. **Correction** : `contrat-api.md`,
    « Principes » (défaut D14).
32. **Somme d'un décimal.** La référence arrondit `sum` d'un `decimal`/`amount` à l'échelle `s` de sa colonne
    (1,25 + 1,25 → 3 pour `duree`, calculée, sans échelle), ce que la spécification ne disait pas (seule la
    moyenne était arrondie) ; relevé dans `src/execution/agregats.js` après l'écart constaté. **Correction** :
    `contrat-api.md` (« Agrégat », point 3) et `conception-agregats.md` (6.1, point 5) ; cible alignée (défaut
    D15). **Non vérifié sur le socle Java.**
33. **Relation à plusieurs-plusieurs : un ensemble.** La référence gardait un identifiant répété
    (`categories: [a, a]` servi deux fois), alors qu'une table de liaison a pour clé (`source_id`, `cible_id`).
    **Correction** : `contrat-api.md` (écriture), `execution.md` (lecture du corps) ; **défaut de la référence
    corrigé** (`moteur.js`, `convertir` ; test dans `tests/execution-ecarts.test.js`) ; la cible retirait déjà
    les doublons.
34. **Dépôt d'un fichier.** Nom vide (référence `400`, cible `201`) ; `accept` comparé tel quel par la référence
    (`IMAGE/PNG`, `image/png; charset=x` refusés), sans casse ni paramètres par la cible. **Correction** :
    `execution.md`, « Fichiers et conditions d'affichage » (défauts D16, D17).
35. **Profondeur d'un JSON reçu.** La cible lisait un corps jusqu'à 256 niveaux mais un `filter` jusqu'à 64
    seulement (`400` dès 32 négations imbriquées) ; la référence ne borne rien. **Correction** :
    `contrat-api.md`, « Principes » : une cible de production borne à 256 niveaux, corps et `filter` (défaut
    D18).
36. **Corps d'une transition.** Rien ne disait ce que vaut un corps absent, `null` ou qui n'est pas un objet
    (relevé par la comparaison différentielle). La référence : absent ou `null` vaut `{}`, autre chose qu'un objet
    `400`, après l'entité inconnue (`404`) et avant les droits. **Correction** : `contrat-api.md`, « Workflow »
    (corps d'une transition), `execution.md` (« Déclencher une transition », point 7).
37. **Événement émis à l'essai.** `POST /api/essai/evenement` : rien ne fixait la forme de `payload` (relevé par la
    comparaison différentielle). La référence : événement inconnu ou absent `404` d'abord ;
    `payload` absent vaut `{}`, `null` ou non objet `400`, champ non déclaré `400` ; `record` texte ou absent.
    **Correction** : `contrat-api.md`, table du mode essai.
38. **Valeurs d'une transition mal formées.** La cible refusait d'abord un attribut hors de `requires` (`400`)
    même mal formé ; la référence rend d'abord la `422 format` des valeurs mal formées, seule, puis le `400` pour
    un attribut bien formé non attendu, puis les attributs exigés. **Correction** : `execution.md`, « Déclencher
    une transition », point 7.

Écarts constatés à la relecture de fin d'étape 3 (sondes en boîte noire, référence `npm run essayer` contre l'hôte
.NET, sur les trois applications et deux variantes construites pour l'occasion : `gestion-salles` au fuseau
`Europe/Paris`, `suivi-achats` avec une garde et un attribut exigé sur `approuver`) :

39. **Rendu d'une valeur dans une notification.** `execution.md` disait « date → date courte ; instant → date et
    heure courtes » sans dire comment on reconnaît une date. La référence juge sur la **nature de la valeur**, quel
    que soit le type déclaré : un attribut texte `2027-01-05` est rendu `05/01/2027`, un champ `datetime` qui reçoit
    `2027-01-05` aussi ; la cible suivait le type déclaré (texte rendu tel quel, champ `datetime` non lu), et ne
    retombait pas sur `id` pour un objet sans `_display` ni `name`. **Correction** : `execution.md`,
    « Notifications » ; cible alignée (défaut D21).
40. **Corps de `POST /api/essai/horloge`.** Rien ne disait ce que valent un corps absent ou `null`, `{ "avancer":
    null }`, un `instant` qui n'est pas un texte, des chiffres non ASCII, une durée hors de portée. La référence :
    corps objet sinon `400`, `avancer` présent (même `null`) l'emporte et doit être une durée lisible, `instant` texte
    ou `null` ; la cible libérait l'horloge dans ces cas, et rendait `500` sur `P١D` (chiffres arabes-indiens, que le
    `\d` de .NET admet) ou une durée hors de la portée de NodaTime. Une durée qui porte l'horloge au-delà de l'an
    9999 faisait tomber **la référence** (`500`, `RangeError: Invalid time value`) : **défaut de la référence
    corrigé** (`src/execution/api.js`, `400` ; test dans `tests/execution-ecarts.test.js`). **Correction** :
    `contrat-api.md`, table du mode essai ; cible alignée (défaut D22).
41. **Livraison par plusieurs livreurs.** « Dans l'ordre d'émission » ne disait pas ce que doit faire une cible où
    plusieurs livreurs travaillent à la fois (appels simultanés, instances, reprise) ; la cible les laissait livrer en
    parallèle, hors d'ordre (défaut D20). **Correction** : `execution.md`, « Événements » : un seul livreur à la
    fois.

Écarts de l'étape 5, partie 1 (rattrapage du contrat du calendrier et de l'assistant), relevés par la comparaison
différentielle étendue à `suivi-achats` et `conges` :

42. **Corps illisible avant la résolution.** La référence lit le corps JSON avant de résoudre la requête (sous
    `/api/`, méthode autre que `GET`/`DELETE`, corps non vide hors `multipart/form-data`) : un corps illisible
    vaut `400` même sur un chemin inconnu ou sans authentification ; un corps fait de blancs est illisible. La
    cible rendait `404`/`405`/`401`, et tenait un corps blanc pour absent. **Correction** : `contrat-api.md`,
    « Authentification », résolution d'une requête : corps illisible en premier ; cible alignée (`Routeur.Traiter`,
    `Requete.Json`).
43. **Recherche `q` faite de blancs.** Rien ne disait ce que vaut `q=%20` ; la référence cherche l'espace, la cible
    l'ignorait. **Correction** : `contrat-api.md`, « Paramètres d'une liste » : `q` vide vaut l'absence de
    recherche, tout autre texte (blancs compris) est cherché tel quel.
44. **Regroupement sur un téléphone ou une adresse web.** La cible les acceptait ; `metamodele.md` (« Agrégats »)
    ne les compte pas parmi les types regroupables, et la référence les refuse (`400`). Défaut de la cible, sans
    changement de la spécification.
45. **Composition mal formée à la modification.** `PATCH` avec `"lignes": "x"` : la référence rendait `400`
    (« se renseigne depuis… », la branche du côté non porteur d'une relation), alors que la création rend `422`
    `format`. Défaut de la **référence**. **Correction** : `execution.md`, « Compositions » (une composition reçue
    sous une forme qui n'est pas la sienne est une erreur `format`, à la création comme à la modification) ;
    `src/execution/moteur.js` (la branche exclut les compositions) ; test dans `tests/execution-ecarts.test.js`.
    Non vérifié sur le socle Java.
46. **Membres d'une étape d'assistant.** La spécification disait « un composant qui porte `entity` ne lie rien »
    sans dire si son contenu se parcourt, ni si le contenu d'un tableau à `relation` compte, ni quel nœud fait un
    assistant. La cible sautait ces contenus. **Correction** (alignée sur la référence) : `contrat-api.md`,
    « Validation d'une étape » : les `bind` propres d'un composant à `entity` ne lient rien, le contenu et les
    emplacements de tout composant se parcourent ; l'écran est un assistant par son `template` `wizard`, ses étapes
    sont les `step` (ou `wf-step`) de son `wizard` (ou `wf-wizard`). Aucun exemple n'a ces cas : sans effet sur la
    comparaison.
47. **`step` entouré de blancs.** La référence ignore les blancs autour (`step=%201` vaut 1) ; la cible refusait
    (`400`). **Correction** : `contrat-api.md`, « Validation d'une étape », contrôles.

Choix de la cible pour ces points (dans la lettre de la spécification) : message d'indisponibilité d'une transition
à approbation dans `_allowed.unavailable` des valeurs par défaut, « Vous ne pouvez pas déclencher « L » » ; résumé
OpenAPI de la validation d'une étape, « Validation d'une étape : <titre de l'écran> ».

Écarts de l'étape 4 (production et assemblage) :

48. **Revendication de l'identifiant de connexion.** `contrat-api.md` dit « la revendication configurée,
    `preferred_username` par défaut » sans dire où elle se configure ; le manifeste admet `auth.user.claim`, mais
    `modele-resolu.md` ne disait pas s'il passe au modèle résolu. **Correction** : `modele-resolu.md` (`auth.user`
    est recopié tel quel du manifeste et peut porter `claim`). Le chargeur du socle lit `UtilisateurAuth.Claim`.
49. **Rôles et vérification du jeton.** « Les rôles applicatifs sont lus dans le jeton » ne disait ni dans quelle
    revendication, ni ce que devient un rôle que l'application ne déclare pas, ni ce que vérifie le serveur.
    **Correction** : `contrat-api.md`, « Authentification » : revendication `auth.rolesClaim` (chemin pointé
    admis), à défaut `roles`, sinon `realm_access.roles` (Keycloak) ; liste de textes ou texte seul ; rôles non
    déclarés ignorés ; signature, émetteur, dates et audience (si configurée) vérifiés ; jeton refusé ou sans
    identifiant de connexion : `401` avec la raison dans `detail`.
50. **Annuaire de la production.** Rien ne disait qui sont les membres d'un rôle hors essai (approbateurs
    `{ role }`, `roleMembers`, destinataires par rôle) ni le libellé d'un identifiant sans fiche. **Correction** :
    `contrat-api.md`, « Authentification » : les utilisateurs déclarés par la configuration et ceux qui se sont
    déjà présentés avec un jeton valide (libellé : revendication `name` ; rôles : ceux du dernier jeton). La cible
    le tient en mémoire ; le chantier spring-react, en parallèle, l'a rendu persistant (`spring-react.md`,
    « Sécurité » et « Tables du système », version 2) : à aligner.
51. **Livraison tuée par une erreur transitoire.** `execution.md` ne disait rien d'une livraison qui échoue pour
    une raison qui ne tient pas à l'événement (interblocage entre deux livreurs, échec de sérialisation, connexion
    perdue), alors que l'action est déjà validée. **Correction** : `execution.md`, « Événements » : une cible qui
    livre après la validation reprend la livraison ; si elle échoue encore, l'action reste acquise, sa réponse
    n'en dépend pas (jamais de `500` pour une action enregistrée) et l'événement reste à livrer.
52. **Schéma de sécurité de l'OpenAPI hors essai** (point ouvert depuis l'étape 1). `contrat-api.md` disait « le
    jeton porteur sinon » sans nommer le schéma : la cible servait `bearer`, le socle Java (lu après le constat)
    `oidc`, avec une autre description. **Correction** : `contrat-api.md`, « Document OpenAPI » : schéma `essai`
    (Basic) à l'essai, `oidc` (`http`, `bearer`, `bearerFormat` `JWT`, « Jeton porteur OIDC ») sinon, avec leur
    forme exacte ; la cible s'y range.

Écarts de l'étape 5, partie 2 (recette contradictoire) :

53. **Fichiers de l'interface web.** Rien ne disait ce que sert un serveur hors de `/api/` : `spring-react.md` et
    l'étape 4 disaient « tout chemin sans extension rend `index.html` », la référence rend `index.html` pour **tout**
    chemin absent. Les parcours du client web exigent une console sans erreur : la demande d'office de
    `/favicon.ico`, `404` chez la cible, faisait échouer 32 parcours sur 143. **Correction** : `contrat-api.md`,
    « Authentification » (fichier présent servi, chemin sans extension → `index.html`, fichier absent → `404`, sauf
    `/favicon.ico` → `204` sans contenu quand l'interface n'a pas d'icône ; la conduite de la référence n'est pas
    garantie) ; socle aligné (`MapDefar`), test `HoteProductionTests.L_interface_web_est_servie_hors_de_l_api`. **À
    porter dans le socle Java** (Spring répond `404` à `/favicon.ico` : mêmes échecs attendus si l'on y joue les
    parcours) ; une icône dans `clients/web/index.html` réglerait aussi la question côté client.
54. **Échéances sous concurrence** (suite de D19). `execution.md` ne disait pas comment des échéances qui modifient
    des circuits cohabitent avec des transactions qui en tiennent. **Correction** : `execution.md`, « Échéances » :
    pas d'interblocage ; un circuit à la fois, ou jamais d'attente sur un circuit tenu ailleurs (laissé au passage
    suivant, ses relances dues partent alors sans perte ni doublon) ; recommandation qu'un circuit en échec n'arrête
    pas les autres.
55. **Codes d'erreur de l'évaluateur** (relecture de l'étape 1). **Correction** : `expressions.md`, « Erreurs
    d'évaluation » : les huit codes communs aux trois mises en œuvre, non comparés par les vecteurs ni par le contrat.
56. **Dates du jeton** (relecture adverse des étapes 4 et 5). « Ses dates » ne disait pas si un jeton sans `exp` est
    admis : la cible le refusait (JwtBearer, `RequireExpirationTime`), le socle Java l'admet. **Correction** :
    `contrat-api.md`, « Authentification » : `exp` exigée, `nbf` contrôlé s'il est présent, jeton non signé refusé,
    tolérance d'horloge réglable (60 s). Socle Java à aligner (point ouvert).
57. **Décisions de migration et bon de livraison** (D26, D27). `fabrication.md` ne disait rien des migrations de la
    base. **Correction** : contrat des cibles, `assembler` peut rendre `migration: { fichier, aDecider }` ; chaque
    décision en attente est une réserve du bon. La chaîne est commune : `spring-react` (qui rend déjà ce bilan) en
    bénéficie, mais ne compte que les décisions de la migration qu'il vient d'écrire (D27, côté Java).
58. **Attribut devenu unique** (D23). `spring-react.md`, « Migrations », range « nouveaux index » parmi ce qui
    s'applique d'office, sans distinguer l'index unique posé sur une colonne qui a déjà des lignes, refusé s'il y a
    des doublons (comme un code retiré, lui « À DÉCIDER »). **Proposition** (dotnet-react, `dotnet-react.md`) : « À
    DÉCIDER ». `spring-react.md` n'est pas modifié ici (chantier spring-react en cours) : à reprendre dans la
    spécification et le socle Java.

Choix de la cible (dans la lettre de `spring-react.md`, « Migrations », repris pour dotnet-react) : historique des
migrations dans la table `defar_migration` du schéma de l'application (le socle Java emploie celle de Flyway) ;
une base ne passe donc pas d'une cible à l'autre sans reprise de cette table. Le reste du schéma est le même
(`SchemaSql`, comparé au socle Java à l'étape 1). Proposition propre à dotnet-react : une migration non tranchée n'est pas
appliquée (voir « Reste à faire »).

Points ouverts (non tranchés par la spécification, sans effet sur les vecteurs) :

- **Précision d'un instant sous la milliseconde** : la référence calcule en nombres binaires (deux instants à
  100 ns d'écart sont égaux), PostgreSQL garde la microseconde, la cible la nanoseconde (NodaTime).
- *Réglé à la relecture* — **écriture d'un instant calculé** (`now`) : la référence et le socle Java écrivent
  `2027-01-01T00:00:00.000Z` (UTC, à la milliseconde) ; `docs/expressions.md` le dit maintenant et la cible
  s'y range. *Réglé à l'étape 2* — écriture des dates-heures servies par l'API : écart 6.
- *Réglé au contrôle de sortie de l'étape 2* — **messages d'erreur** : écart 21.
- *Réglé à l'étape 4* — **schéma de sécurité OpenAPI hors essai** : écart 52.
- **Casse hors de l'ASCII courant** : `in` minuscule par `ToLowerInvariant`, qui laisse `İ` (U+0130) tel
  quel, alors que la référence (`toLowerCase`) en fait `i̇` : `{"in": ["i", "İstanbul"]}` vaut vrai en JS,
  faux ici. Non fixé par la spécification.

- **Référence plus laxiste que la cible** (relevé à la relecture de fin d'étape 2, non tranché, laissé ainsi) :
  tri au-delà du premier membre sur un membre inconnu, `_display`, un attribut ou un chemin vers plusieurs
  (référence `200`, cible `400`) ; filtre sur un chemin vers plusieurs ou au-delà d'un attribut (non traduisible
  selon `expressions.md` ; référence `200`, cible `400`) ; filtre qui appelle une règle d'un autre usage ou d'une
  autre entité (`managerOf`, `roleMembers`, `montantAuMoins` ; référence `200`, cible `400`) ; `sameStructureAs`
  avec `field: "email"` (référence `200`, cible `400`) ; dépôt de fichier en base64 invalide (référence `201`,
  cible `400`) ou avec un `contentType` numérique (référence l'accepte, cible `400`).
- **Paramètre `field` d'une règle** (`currentUser`, `sameStructureAs`) dans un filtre : sa lisibilité n'est pas
  contrôlée, ni par la référence ni par la cible.
- **Filtre et tri d'une API déclarée** peuvent citer des attributs hors de ses `fields` (même comportement des
  deux côtés).
- **Oracle d'existence de la validation à blanc** : `…/validate` avec l'`id` d'un enregistrement invisible rend
  `404`, un `id` inexistant `200` (identique des deux côtés ; atténué par des identifiants v4 imprévisibles).
- **Corps lu avant l'authentification**, borné à 30 Mo par Kestrel.
- **`pasDeChevauchement` (et toute règle qui lit d'autres enregistrements) sous concurrence** : deux créations
  simultanées peuvent passer toutes deux le contrôle (*write skew* en `READ COMMITTED`). L'unicité, elle, est
  tenue par l'index (écart 30, D13 : la perdante reçoit `422 unique`). Non reproduit en boîte noire pour le
  chevauchement ; à trancher (verrou de prédicat ou `SERIALIZABLE`).
- Les messages de l'API des fichiers diffèrent (écart 21, non garantis).
- **Filtre et tri d'une liste sur un membre lisible par un seul des rôles** de l'utilisateur : la spécification
  admet « au moins un rôle » (la recherche `q`, elle, se juge par enregistrement). Un utilisateur dont un rôle lit
  le membre sur certains enregistrements et un autre ne le lit pas sur d'autres apprend, par le filtre ou le tri,
  quelque chose du membre caché. Aucun des trois exemples n'a ce cas (vérifié sur leurs rôles) ; à trancher.
- **Relation vers un enregistrement invisible** : la validation n'exige que l'existence (`reference`), et le
  `_display` de la cible est servi ensuite (limite connue, `conception-agregats.md`, section 10).
- **`accept` par extension (`.docx`) ou générique (`image/*`)** : admis par le schéma, mais la référence compare
  le `contentType` à la liste mot pour mot et ne les reconnaît pas ; la cible admet `image/*` (tout `image/…`
  sans paramètre), pas les extensions. Aucun exemple ne les emploie.
- **Somme arrondie de la référence** : elle arrondit d'abord chaque valeur à `s + 3` décimales ; la cible fait la
  somme exacte. Identiques sauf valeurs plus fines encore dont les arrondis franchissent une demie.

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

## Relecture (fin de l'étape 2)

Revue adverse en boîte noire (fuites, injection, paramètres non bornés, mode essai, écarts à la référence sur
cas limites, concurrence). Chaque défaut est prouvé par une requête, réglé d'abord dans la spécification
(écarts 23 à 29), puis corrigé et couvert par un test :

| | Défaut prouvé | Avant | Après | Test |
|---|---|---|---|---|
| D1 | mise à jour perdue : `PATCH` concurrents avec le même `_version` | 10 requêtes → 3 × `200` (référence : 1) | 1 × `200`, 11 × `409` (`FOR UPDATE` dans `Existant`) | `RelectureEtape2Tests` (12 en parallèle ; modification contre suppression) — échoue sans le verrou (12 × `200`) |
| D2 | clé JSON répétée dans un corps ou un `filter` | `500` | la dernière l'emporte (`Valeurs.LireNoeud`) | `ApiGestionSallesTests` |
| D3 | U+0000 dans un texte écrit, `q`, `filter` | `500` | `422 format` ; `q` ne trouve rien ; `400` ; filet `ErreurCaractereNul` du `Magasin` → `400` | `ApiGestionSallesTests` |
| D4 | pagination : paramètre répété ; `page=Infinity` à la référence | premier ; `page: null` | dernier ; illisible | `HoteEssaiTests`, `tests/execution-ecarts.test.js` |
| D5 | entier au-delà de `bigint` | rangé `NULL` en silence, même requis (`201`) | `422 format` | `ApiGestionSallesTests` |
| D6 | **fuite** : conditions d'affichage sur un enregistrement invisible | awa lisait `devisManquant` des demandes de Mariama | `404` comme la référence | `MoteurSuiviAchatsTests` |
| D7 | **fuite** : `fields=salle.reservations` | listait les réservations invisibles (« Entretien confidentiel RH » vu par awa) ; la référence tombait | omis | `ApiGestionSallesTests`, `tests/execution-ecarts.test.js` |
| D8 | filtre illisible d'une API déclarée | `500` | `400` | `ApiGestionSallesTests` |
| D9 | `filter=null` | 0 élément (référence : tous) | pas de filtre | `ApiGestionSallesTests` |
| D10 | lecture d'un enregistrement avec `fields` | appliqué (référence : ignoré) | ignoré | `ApiGestionSallesTests` |
| D11 | dépôt de fichier JSON aux champs mal typés | `500` | `400` (nom, contenu, type) ou `404` (entité, attribut) | `ApiGestionSallesTests` |

Vérifié sans défaut : SQL entièrement paramétré (identifiants tirés du modèle et cités, valeurs en paramètres,
`q` compris) ; hors `Essai`, pas de `/api/essai/`, `Basic` refusé (`401` + défi `Bearer`), refus de démarrer
l'essai si une configuration OIDC est présente ; `403`/`404` des listes de relation, agrégats, OpenAPI et
métadonnées alignés sur la référence (comparaison outillée).

Seconde passe (reprise après interruption), sondes différentielles en boîte noire sur `gestion-salles`
(référence 18300, hôte .NET 18301) et `suivi-achats` (référence 18310 ; hôte .NET 18311 assemblé à part, sans
les îlots de `gestion-salles`) : environ 400 requêtes d'écriture et de lecture aux cas limites (nombres, dates,
clés métier, compositions, lignes d'autrui, API déclarées, agrégats, fichiers, imbrication, charge). Écarts 30
à 35 :

| | Défaut prouvé | Avant | Après | Test |
|---|---|---|---|---|
| D12 | `sort=+nom` (grammaire : seul `-` préfixe) | `200`, trié par `nom` (référence : `400`) | `400`, attribut inconnu | `ApiGestionSallesTests` |
| D13 | 12 créations simultanées d'une salle au même `nom` | 1 × `201`, 5 × `422`, **6 × `500`** (`23505`, trace en essai) | 1 × `201`, 11 × `422 unique` (`PostgresException` 23505 → erreur `unique` sur l'attribut de l'index) | `RelectureEtape2Tests` — échoue sans la correction |
| D14 | identifiant en majuscules, sans tirets, entre accolades | désignait l'enregistrement (`200`, relation acceptée) | `404`, `reference` (`IdentifiantRecu.Lire`, forme canonique seule) | `ApiGestionSallesTests` |
| D15 | `sum:duree` (calculé, décimal sans échelle, colonne `scale: 0`) | `2.5` (référence : `3`) | arrondi à l'échelle, SQL (`ROUND`) et mémoire | `ApiGestionSallesTests` |
| D16 | fichier au nom vide | `201` (référence : `400`) | `400` | `ApiGestionSallesTests` |
| D17 | `accept [image/png]` et `IMAGE/PNG`, `image/png; charset=x` | admis (référence : `422 format`) | refusés | `ApiGestionSallesTests` |
| D18 | filtre de plus de 31 négations imbriquées | `400` illisible (référence : `200`) | lu jusqu'à 256 niveaux, comme un corps (`Valeurs.ProfondeurMax`) | `ApiGestionSallesTests` |

Vérifié sans défaut à la seconde passe : décimaux (`1e2`, `5.0`, `-0`, échelle et `precision` des lignes),
dates et date-heures (décalages, sans décalage, fractions, 30 février, 24:00, 23:59:60, années bissextiles),
clés uniques (casse, espaces), ordre et codes des `422` groupées (lignes `lignes.i.…` comprises), `409` sans
contenu de l'enregistrement, `404` avant `409` pour un enregistrement invisible (lecture, modification,
suppression, liste liée, transition, validation à blanc, conditions), ligne de composition d'autrui désignée par
son `id` (jamais modifiée : traitée comme une nouvelle ligne, comme la référence), API déclarées (champs hors
`fields` refusés, cloisonnement), agrégats (grammaire, `limit`, lisibilité partout), injection par `sort`,
`filter` (`var` aux guillemets), `measure`, `group`, `q` (`%`, `_`, `\`) ; charge : 1 200 lectures et 1 400
écritures concurrentes (erreurs comprises) sans `500` ni connexion perdue (28 connexions au repos dans le pool).

Défauts de la **référence** corrigés dans `src/execution/` (avec tests, `tests/execution-ecarts.test.js`,
« relecture de la cible dotnet-react ») : chute du serveur sur `fields` vers plusieurs (écart 27), pagination
non finie (écart 26), doublons d'une relation à plusieurs-plusieurs (écart 33).

Contrôle : `cibles/dotnet-react/outils/tester.sh` → **910 tests, 0 échec, 0 ignoré** ; `npm test` → **1784 tests,
0 échec** ; scénarios `gestion-salles` contre l'hôte .NET : **9 / 22** (les deux scénarios du planning, ajoutés
par le chantier du calendrier, passent ; les 13 échecs sont ceux du workflow, étape 3) ;
`comparer-avec-reference.sh` : **4552 requêtes**, écarts expliqués (messages 879, processus 269 + 112 + 1, tri
sur l'identifiant 15) et **12 requêtes en écart, toutes dues aux évolutions du contrat en cours dans le chantier
du calendrier et de l'assistant** (non commises au moment de la relecture : `_allowed` des valeurs par défaut,
`POST …?transition=`, OpenAPI correspondante), à reprendre à l'étape 3.

## Relecture (fin de l'étape 3)

Revue adverse du moteur de processus (commit f6826dd) : droits et gardes des transitions, motifs d'indisponibilité,
approbations (non-approbateur, deux fois, même approbateur à deux étapes, auto-approbation, escalade, `quorum: any`,
`onNoApprover: block`), événements (charge utile des tiers, réactions en échec, ordre, concurrence), notifications
(destinataires, lecture par autrui, rendu des valeurs), horloge d'essai, échéances (bornes exactes du délai, fuseau à
heure d'été). Sondes différentielles en boîte noire (environ 400 requêtes, référence contre hôte .NET ; outil de
sonde temporaire, non gardé) et tests de concurrence. Chaque défaut est prouvé (le test échoue sans la correction),
réglé dans la spécification quand elle se taisait (écarts 39 à 41), puis corrigé :

| | Défaut prouvé | Avant | Après | Test |
|---|---|---|---|---|
| D19 | **interblocage** des échéances avec une transaction qui verrouille plusieurs circuits à la suite (réaction qui annule plusieurs réservations, dans un autre ordre que les rangs) | `40P01 deadlock detected`, l'une des deux transactions tuée (les échéances verrouillaient tous les circuits ouverts d'un coup) ; un circuit en échec bloquait toutes les relances | un circuit par transaction, relu `FOR UPDATE` s'il est toujours ouvert : les échéances ne tiennent jamais qu'un verrou ; un circuit en échec n'arrête plus les autres (erreur relevée après eux) | `RelectureEtape3Tests.Echeances_sans_interblocage_…` |
| D20 | **livraison hors d'ordre** : un second livreur (appel simultané, autre instance, reprise) sautait l'événement en cours de livraison (`FOR UPDATE SKIP LOCKED`) et livrait le suivant avant lui | le second événement livré pendant que le premier attendait | verrou consultatif de transaction par schéma (`pg_advisory_xact_lock`) : un livreur à la fois, celui qui attend reprend au premier événement non livré | `RelectureEtape3Tests.Livraison_dans_l_ordre_…` |
| D21 | rendu d'un texte qui a la forme d'une date, d'un champ `datetime` qui reçoit une date, d'un objet sans `_display` ni `name` (écart 39) | `2027-01-05`, `2027-01-05T10:00:00Z` tels quels ; `""` | `05/01/2027`, `05/01/2027 10:00` ; son `id` | `RelectureEtape3Tests.Notification_rendue_…` |
| D22 | `POST /api/essai/horloge` : corps vide ou `null`, `{ "avancer": null }`, `{ "instant": 5 }` ; `P١D`, `P999999999999D`, `PT9223372036854775807S` (écart 40) | horloge libérée (`200`) ; `500` | `400`, horloge inchangée | `ApiGestionSallesTests.L_horloge_d_essai_refuse_un_corps_mal_forme` (10 cas) |

Défaut de la **référence** corrigé : avancer l'horloge au-delà de l'an 9999 la faisait tomber (`500`) et la laissait
sur une date invalide (`src/execution/api.js`, test « relecture de la cible dotnet-react (fin de l'étape 3) » de
`tests/execution-ecarts.test.js`).

Vérifié sans défaut (identique à la référence, messages compris) : transition par un non-approbateur, par
l'auteur, par un approbateur d'une étape pas encore ouverte, deuxième accord du même, refus (`onReject`) après son
accord, `values` `null`, tableau, mal formées, hors de `requires`, `_version` texte, `null` ou faux ; transition sur
une autre entité, inconnue, encodée, enregistrement supprimé ou invisible ; même approbateur à deux étapes
séquentielles (deux accords) ; auto-approbation retirée (`block` : étape `pending` sans approbateur) ; escalade au
délai exact, relances au délai exact (borne `≥`) et par délai écoulé, `late` au délai exact ; `quorum: any` (le
second approbateur reçoit `409`) ; circuit complet dès l'ouverture ; garde et `requires` d'une transition à
approbation (variante) ; notifications d'autrui (`404`), relues, `count` ; journaux d'essai ; charges utiles de tiers
mal typées (texte, liste, objet, nombre) et réactions en échec consignées ; horloge et instants sans décalage dans un
trou ou un doublon d'heure d'été (`Europe/Paris`), rendu des instants dans ce fuseau, `{{_since}}`. Concurrence en
boîte noire : six `soumettre` simultanés → un `200` et cinq `409` ; `valider`, `annuler`, `rejeter`, `valider`
simultanés → une seule suite cohérente d'états, événements et notifications sans doublon (10 essais).

Contrôle : `cibles/dotnet-react/outils/tester.sh` → **931 tests, 0 échec, 0 ignoré** (918 avant) ; `npm test` →
**1789 tests, 0 échec** ; scénarios contre les hôtes .NET (tête 6138ab6 et ce commit) : **gestion-salles 22 / 22**,
**conges 26 / 26** (calendrier compris), **suivi-achats 41 / 45** : les 4 échecs sont les scénarios de l'assistant
(`assistant-etapes`, `assistant-soumission`, `assistant-limites`, `assistant-doublon-a-la-fin`) ajoutés par le
chantier du calendrier et de l'assistant, qui demandent `POST …?transition=` et `POST /api/screens/…/validate`
(étape 5). Comparaison différentielle (`DEFAR_PORT_REFERENCE=18360 DEFAR_ESSAI_PORT=18361
outils/comparer-avec-reference.sh --sans-construire`) : **4973 requêtes**, expliqués 914 messages (écart 21) et 9 tris
sur l'identifiant (écart 22) ; **30 requêtes en écart, toutes de l'étape 5** (`_allowed` de `…/defaults`, création
suivie d'une transition, `validate?transition`, `validate?step`, OpenAPI correspondante, et une liste qui en découle).
Sondés sur le socle Java à l'étape 5 : D20 y était (corrigé, `LivraisonConcurrenteTest`), D19 non
(`EcheancesConcurrentesTest`) ; voir « Étape 5, partie 2 ».

Points ouverts laissés par la relecture :

- **Transition à approbation franchie par un circuit complet dès son ouverture** (toutes ses étapes passées) : ni sa
  garde `when` ni ses `requires` ne sont contrôlés, par la référence comme par la cible (vérifié sur la variante) ;
  `execution.md` (« Un circuit complet franchit sa transition ») ne le dit pas expressément. À trancher.
- **Ordre d'émission** : c'est l'ordre des rangs parmi les événements **validés** au moment de la livraison ; un
  événement d'une transaction longue validée après une plus récente est livré après elle (inhérent à un journal).
- **Livraison synchrone et erreur transitoire** : si la livraison, faite après le `COMMIT` de l'action, est tuée
  (`40P01`, `40001`), l'appel rend `500` alors que l'action est enregistrée ; l'événement reste à livrer (reprise
  périodique, prochain appel). Nouvelle tentative à prévoir (étape 4). Une livraison longue fait aussi attendre les
  appels qui livrent après elle (D20).
- **Approbateurs `{ role }` hors essai** : « les utilisateurs qui ont ce rôle » vient de l'annuaire, qui ne connaît
  en production que les utilisateurs déjà vus (OIDC, étape 4).
- **Étape `block` sans approbateur et relances** : ses délais écoulés sont comptés même sans destinataire (pas de
  rafale de relances à l'arrivée d'un approbateur) ; aucun exemple ne le montre, non comparé à la référence.
- **Dates avant l'an 1000 dans une notification** : la référence écrit `01/01/1` (`Intl`, et 1901 pour les années 0
  à 99), la cible `01/01/0001`. Sans portée métier, laissé ainsi.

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
- `cible.js` assemble un `.csproj` qui référence le **paquet** `Defar.Socle` (dépôt local `paquets/`, version tirée
  de l'empreinte des sources) : ne jamais réutiliser un numéro de version local pour un socle modifié (le cache
  NuGet garderait l'ancien). Il garde `bin/`, `obj/`, `publication/` et **`migrations/`** d'un assemblage à l'autre :
  vider la sortie efface l'historique des migrations (la suivante redevient une `V1__initiale.sql`).
- Migrations : `V<n>.modele.json` est le modèle que sert `V<n>__….sql` ; ne pas l'éditer. Une migration appliquée
  ne se modifie plus (empreinte contrôlée au démarrage) : trancher les « À DÉCIDER » **avant** de livrer.
- `IAuthentification.Authentifier(Requete)` reçoit la requête entière (verdict du jeton dans `Requete.Jeton`,
  posé par `AuthentificationOidc.Verifier` dans la couche HTTP) : le routeur seul décide du `401`, après `404` et
  `405`.
- En production (`ASPNETCORE_ENVIRONMENT` autre qu'`Essai`), l'application refuse de démarrer sans émetteur OIDC,
  et sur une base qui s'écarte du modèle : pour un essai local hors mode essai, `Defar__SansAuthentification=true`.
- `demarrer` (chaîne de fabrication) lance l'hôte en `Essai` sur le schéma `fabrication` (et non `essai`) d'une
  base `defar_dotnet_<application>` créée au besoin dans la grappe locale (`postgres-local.sh`) : il recrée ce
  schéma à chaque démarrage. `DEFAR_PG` et `Defar__Schema` le remplacent.
- `comparer-avec-reference.sh` : le « Terminated » en fin de sortie vient de l'arrêt des deux serveurs (trap),
  pas d'un échec. L'outil commun est `cibles/spring-react/outils/comparer-reference.mjs` : toute nouvelle option
  doit garder le comportement par défaut de la cible Java (`--messages-libres`, `--sans-processus` sont
  facultatives).
- `--sans-processus` retire `_allowed.transitions`, `_allowed.unavailable` et `_approval`, et classe les
  réponses sur un enregistrement attendu par un approbateur : depuis l'étape 3, le script ne le passe plus que sur
  demande.
- Les îlots des trois applications sont réécrits par l'atelier (étape 4) ; ceux de `rh-socle` (`ManagerOf`,
  `SameStructureAs`) et l'aide `Outils.cs` de `conges` restent portés à la main (consigné dans `provenance.json`).
  Après modification d'un îlot, régénérer l'empreinte de son `provenance.json` (le bon de livraison la contrôle).
- Dans `suivi-achats` et `conges`, les identifiants de connexion des personas sont des matricules (`A001`…), pas
  leurs noms : dans les tests, `P("fatou").Login`, jamais `"fatou"`.
- `ReprisePeriodique` ne fait rien quand l'horloge est figée (essai, tests) : les échéances s'y traitent par
  `POST /api/essai/horloge` (avancer), qui appelle `Echeances`. La livraison des événements, elle, est synchrone
  dans l'appel, après le `COMMIT` externe (`Magasin.ApresValidation`).
- Une opération qui lit des circuits doit tourner dans une opération ouverte (`MoteurDonnees.Executer`) : les
  circuits sont mémorisés dans `Operation.Memo` et oubliés à chaque écriture de circuit.
- Un enregistrement lié à un événement se désigne par sa clé métier dans la charge utile s'il en a une, sinon par
  son identifiant ; `record` de `POST /api/essai/evenement` est un texte.

- Un identifiant reçu se lit par `IdentifiantRecu.Lire` (forme canonique en minuscules seule), jamais par
  `Guid.TryParse`, qui accepte majuscules, accolades et l'écriture sans tirets (D14).
- Une violation d'index unique (`23505`) se rend en `422 unique` dans `MoteurDonnees.Executer` ; un index unique
  ajouté au schéma sans attribut `unique` correspondant y retomberait en `500`.
- Toute écriture relit l'enregistrement **verrouillé** (`Magasin.Lire(…, verrouiller: true)` dans `Existant`) :
  sans lui, `_version` ne protège rien sous concurrence (D1). L'étape 3 doit faire de même pour les transitions
  et décisions.
- Tout JSON reçu (corps, `filter`, paramètres JSON) se lit par `Valeurs.LireNoeud` : `JsonNode.Parse` lève à la
  lecture d'un objet à clé répétée (`500`).
- `Magasin.Commande` lève `ErreurCaractereNul` sur un paramètre texte qui contient U+0000 (PostgreSQL le refuse) ;
  `MoteurDonnees.Executer` la rend en `400`. C'est un filet : les contrôles explicites (`format`, `q`, `filter`)
  passent avant.
- `Presenter`, suites de `fields` : `SuiteIllisible` rend `400` pour `_display` et `id` (ce ne sont pas des
  membres) ; ne pas écraser les valeurs déjà portées par le lien (`TryAdd`).
- Un autre agent travaille dans le même arbre (exemples, schémas, `src/ecrans-wf.js`, calendrier…) : ne commettre
  que ses propres fichiers (`git add` nommé).
- Échéances : un circuit par transaction (`StockCircuits.IdentifiantsOuverts`, puis `OuvertVerrouille`) ; ne jamais y
  verrouiller plusieurs circuits à la fois (D19). Livraison : `LivrerUn` prend d'abord le verrou consultatif
  `pg_advisory_xact_lock(hashtext('defar_evenement'), hashtext(current_schema()))` (D20) ; `Livrer` ne s'appelle
  jamais dans une transaction ouverte (sinon il la rejoindrait et livrerait avant son `COMMIT`).
- Notifications : le rendu suit la nature de la valeur (`Temps.NatureDe`), pas le type déclaré (écart 39).
- Parcours du client web : `outils/parcours-client-web.sh` occupe 18381, 18383, 18385 et les bases
  `defar_dotnet_e2e_<application>` (recréées à chaque démarrage) ; il ne touche ni `clients/web` ni les bases des hôtes
  d'essai. Les parcours exigent une console sans erreur : toute ressource en `404` (icône comprise) les fait échouer.
- Ports : l'autre chantier lance aussi des serveurs de référence (18101 à 18105, 18303, 18305, 18311) ; si un hôte
  d'essai ne démarre pas (« address already in use » au bas du journal), le lancer avec `DEFAR_ESSAI_PORT`.
- Un hôte lancé avec `DEFAR_MODELES` (variante) écrit le modèle dans `applications/<app>/defar/` : relancer
  `outils/essai.sh <app>` sans elle pour revenir aux exemples.
- `outils/comparer-avec-reference.sh <app>` passe par `outils/essai.sh <app>`, qui recrée le schéma de la base
  `defar_dotnet_<app>` : ne pas le lancer pendant qu'un hôte d'essai de la même application tourne (même base).
- `node bin/essayer.js` ne lit pas `DEFAR_ESSAI_PORT` : sans `--port`, il écoute sur 8080.
- Validation d'une étape : un membre est cité par une erreur via `ErreurChamp.Cites` (posé par la validation) ; une
  erreur préfixée d'une ligne (`Prefixee`) perd ses citations et retombe sur le premier segment de son chemin. Une
  nouvelle source d'erreur de validation doit poser `Cites` ou `CitesInconnus`, sinon son étape vient de son chemin.
- `Requete.Json()` refuse un corps fait de blancs (écart 42) ; `Routeur.Traiter` lit le corps avant la résolution.

## Reste à faire

- **Étape 3** : faite et relue (voir « Relecture (fin de l'étape 3) »).
- **Étape 5** : faite (parties 1 et 2). Le client mobile est la troisième cible (`seconde-cible.md`, section 6), non
  engagée. Reste : jouer contre le socle Java
  les sondes ajoutées à l'outil commun (assistant de `suivi-achats`, composition mal formée à la modification,
  `step` entouré de blancs, corps blanc avant la résolution, `q` fait de blancs, regroupement sur `phone`/`url`) et
  y reporter les écarts 42 à 47 s'il en a (la fabrication a été rejouée à l'étape 4).
- **Étape 4** : faite (voir la section). Reste, non vérifiable ici ou hors du périmètre : OIDC contre un vrai
  fournisseur (Keycloak : `cibles/spring-react/outils/keycloak-local.sh` existe côté Java), image de conteneur et
  Compose (pas de démon Docker), hébergement IIS ou Windows ; reprise par l'atelier des îlots de `rh-socle` à la
  publication du catalogue ; migrations : renommage d'un attribut (aujourd'hui « À DÉCIDER », alors que le
  renommage est une opération tracée de l'outillage, `docs/edition.md`, qui pourrait le dire à la migration) ;
  **annuaire persistant** : le socle Java est passé le 7 décembre 2026, pendant cette étape, à un annuaire en base
  (table `defar_utilisateur`, « tables du système » en version 2, écrites dans l'en-tête des migrations, délai de
  rafraîchissement, membres d'un rôle lus dans la transaction ; `spring-react.md`) ; dotnet-react le tient encore
  en mémoire, ses scripts de schéma diffèrent donc de cette table. À porter (table, version des tables du système
  dans `Migration`, `VerificationBase`, annuaire lu en base), une fois la spécification stabilisée par l'autre
  chantier.
- **Relecture adverse des étapes 4 et 5, à porter côté Java** (chantier spring-react) : exiger `exp` (écart 56) ;
  attribut devenu unique « À DÉCIDER » (écart 58) ; décisions en attente de tout l'historique dans le bilan de
  `cible.js` (D27) ; `LignesSansDoublon` et les blancs Unicode ; garde du mode essai sur un schéma de production
  (D25, si Flyway coupé recrée le schéma de même).
- **À porter dans la spécification et le socle Java** (proposition de l'étape 4, non tranchée) : refuser d'appliquer
  une migration qui porte encore `-- À DÉCIDER :` (dotnet-react le fait ; Flyway l'appliquerait, sans effet, et la
  trancher ensuite ferait échouer son empreinte). `spring-react.md`, « Migrations », n'est pas modifié ici (chantier
  de mise en production de spring-react en cours).
- ~~Sonder le socle Java sur D19 et D20~~ : fait (étape 5, partie 2). Reste, côté Java, à isoler un circuit en échec
  dans les échéances (recommandation de l'écart 54) et à servir `/favicon.ico` en `204` (écart 53).
- Points ouverts à trancher dans la spécification : ceux de la relecture de l'étape 2 (*write skew* sur
  `pasDeChevauchement`, oracle d'existence de `…/validate`, lisibilité du `field` d'une règle dans un filtre, filtre
  et tri sur un membre lisible par un seul rôle, `accept` par extension ou générique, laxisme de la référence) et de
  l'étape 3 (garde et `requires` d'une transition franchie par un circuit complet dès l'ouverture). Somme arrondie à
  l'échelle (écart 32) à vérifier sur le socle Java.
- Point d'essai laissé : `POST /api/essai/observer` sans `entity` (`404` référence, `400` cible).
- Parcours du client web : signaler au chantier `clients/web` l'instabilité de `planning.spec.ts` (« … s'ouvre sur la
  fiche au clavier ») et l'intérêt d'une icône déclarée dans `index.html` ; jouer les mêmes parcours contre le socle
  Java (l'outil `outils/e2e/playwright.config.mjs` se transpose : il suffit d'y lancer ses hôtes d'essai avec
  l'interface servie).
- **Primitives d'exécution et `conges`** (`docs/conception-primitives.md`, section 19, étape 7, 8 décembre 2026) : `conges` est passé en `defar-modele/2` (traitement planifié, appel sortant au SIRH, transition système) et ne se fabrique plus sur dotnet-react dans l'intégration continue, dont les tests du socle jouent le `conges` d'avant l'étape 7, encore en `defar-modele/1` (`scripts/modeles-dotnet-react.sh`, par `DEFAR_MODELES`) ; il y revient quand le socle déclare `timers/1`, `services/1` et `systemTransitions/1` (même liste qu'à l'étape 6 : `cibles/spring-react/AVANCEMENT.md`, « À reporter sur dotnet-react à sa reprise »), avec ses 33 scénarios.
- **Suivi du contrat, E3, E5 et E6** (`docs/conception-suivi-contrat.md`, décembre 2026) : à la reprise, servir `dueAt` et `late` sur l'étape attendue de `_approval` quand elle déclare un délai, et `dueAt` dans `GET /api/tasks` ; `run` et `round` dans `_approval` et `round` après `run` dans les entrées `step` et `closed` de l'historique (calculé à la lecture, jamais stocké) ; `order=asc|desc` et `kind` sur `GET …/_history`, avant la pagination, `400` avant le contrôle d'accès pour une valeur inconnue ; paramètres `ordreHistorique` et `sortesHistorique` et schémas de l'OpenAPI. Ce n'est pas une capacité : seules la famille de contrôles `historique` (rang 3) et les comparaisons d'OpenAPI le verront.
