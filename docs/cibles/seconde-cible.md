# Seconde cible : décision et plan

> **Statut (15 décembre 2026, DA-07) :** `dotnet-react` est **en pause** depuis le 8 décembre 2026 et **non qualifiée** : elle ne se présente pas comme prête pour la production. Une vulnérabilité connue de ses dépendances (NU1903, `Microsoft.Bcl.Cryptography`) fait échouer son job, déplacé dans `.github/workflows/ci-dotnet-react.yml` (déclenché à la main ou par un changement de `cibles/dotnet-react/`). À sa reprise : corriger les dépendances, puis remettre les tests de conformité et les contrôles de sécurité au niveau exigé avant toute livraison.

*Décision du 6 décembre 2026, prise sur trois études faites le même jour (client mobile, second socle serveur, plateformes existantes). Ces études ne sont pas versionnées ; leurs conclusions et leurs chiffres sont repris ici. Le dépôt n'a pas été modifié par elles.*

## 1. Décision

**La seconde cible est `dotnet-react` : un socle serveur en .NET 10 LTS (ASP.NET Core, Npgsql, NodaTime) qui exécute le modèle résolu `defar-modele/1` et sert le même [contrat d'API](../contrat-api.md) et le même client web générique que `spring-react`.** C'est la seule cible engagée maintenant.

**Troisième cible, ensuite : un client mobile React Native + Expo**, qui partage avec `clients/web` un noyau TypeScript. On l'engagera quand les conditions de la section 6 seront réunies.

Pourquoi `dotnet-react`, critère par critère :

| Critère | Ce qui fait pencher vers `dotnet-react` |
|---|---|
| Preuve d'indépendance du modèle | C'est la meilleure preuve disponible. Le langage, le runtime, les types de nombres et de dates et la bibliothèque JSON sont tous différents, et aucun code n'est partagé avec l'oracle JS ni avec le socle Java. Un écart que relèvent les scénarios ou la famille `reference` désigne donc un trou de la spécification (`execution.md`, `contrat-api.md`, `modele-resolu.md`, `expressions.md`). C'est ce que la feuille de route attend d'une seconde cible. |
| Valeur pour le porteur | Dans les annonces relevées à Dakar et à Abidjan, .NET/C# est la deuxième pile des banques et des institutions, juste après Java. Une cible .NET permet de livrer aux organisations « Microsoft », que `spring-react` ne couvre pas, sans changer une ligne du modèle. Le client web reste le même. |
| Effort | 10 à 14 jours-agent, plus une demi-journée de mise en place (section 4). Pour comparer : client mobile 25 à 33, Jmix 25 à 40, Odoo 30 à 45. |
| Vérifiable ici | Oui, sur tous les rangs de 0 à 5. Le SDK (`dotnet-sdk-10.0`, 10.0.115) est dans l'archive Ubuntu noble-updates, `api.nuget.org` répond, et PostgreSQL 16 et Chromium sont déjà là. Le bon de livraison d'une application `dotnet-react` aura donc aussi peu de « non vérifié » que celui de `spring-react`. |

Pourquoi le mobile passe en troisième et non en second, alors que l'objectif le cite :

- **Ce n'est pas une cible au sens du contrat** ([`fabrication.md`](../fabrication.md), « Cibles »). Un client mobile n'exécute pas le modèle : il consomme l'API d'un socle. Il ne prouve donc rien sur l'indépendance de l'exécution. Côté client, la preuve est faible elle aussi, puisqu'il reprend le noyau TypeScript du client web. En revanche, il servira toutes les cibles serveur à la fois : `spring-react`, `dotnet-react` et les suivantes.
- **Il demande des décisions qui reviennent au porteur.** Il faut étendre le contrat : clé d'idempotence, synchronisation par différence, enregistrement des appareils et canal `push`, client OIDC mobile. Il faut aussi trancher dans le métamodèle les écritures hors ligne et les indices de présentation mobile. Aucune de ces décisions n'est prise.
- **Une grande part du travail n'est pas vérifiable ici** : Hermes, SQLite et SecureStore natifs, la redirection OIDC native, la réception FCM/APNs, les constructions Android (`dl.google.com` est bloqué) et iOS (il faut macOS), le MDM, les stores. Le bon de livraison porterait beaucoup de réserves.
- **Il demande du temps humain hors fabrique** : comptes Apple Developer, Google Play et Apple Business Manager, signature, revue Apple.

## 2. Options écartées

| Option | Verdict | Raison |
|---|---|---|
| **Client mobile React Native + Expo** | Reporté en troisième (section 6) | Voir plus haut. Parmi les clients mobiles, c'est le meilleur choix : environ 2 000 lignes et 171 tests Vitest repris du client web, tests de composants sous Node, export web joué par Playwright avec le joueur de scénarios. |
| PWA installable (`clients/web` étendu) | Pas une cible | Bon marché et utile sur Android, mais limitée sur iOS : pas de Background Sync, push seulement après ajout à l'écran d'accueil, éviction du stockage. Ni MDM ni configuration gérée. L'enveloppe et le cache de lecture peuvent se faire au fil de l'eau dans le chantier du client web (priorité 6), sans rien décider sur le mobile. |
| Flutter, Kotlin / Compose Multiplatform | Écartés | Il faudrait réécrire en Dart ou en Kotlin la logique du client : formats, valeurs, formulaire. Cela fait deux surfaces de conformité côté client. Peu vérifiables ici : sémantique web fragile, canevas, artefacts AndroidX inaccessibles. Coût de 36 à 51 jours-agent. |
| Quarkus 4 | Écarté comme seconde cible | Il reprendrait environ 80 % du socle Java, donc ses défauts aussi : la preuve d'indépendance serait faible. Il reste une option bon marché (3 à 5 jours-agent) comme **variante de conditionnement** de la pile Java (natif, empreinte mémoire), mais non vérifiable ici en natif (GraalVM inaccessible). |
| Node / TypeScript en reprenant `src/execution` | Écarté | La comparaison à l'oracle deviendrait en partie tautologique, et l'oracle lui-même deviendrait du code de production, ce qu'exclut `orientation.md`. |
| Node / TypeScript en portage séparé | Écarté | Il éprouverait l'indépendance, mais garderait les nombres flottants et `Intl` du même runtime que l'oracle, donc un risque de défaut commun. Il vaut moins que .NET dans les SI bancaires de la zone. 9 à 12 jours-agent. |
| Go (net/http, pgx) | Écarté | Il éprouverait l'indépendance, mais la demande régionale est faible. `encoding/json` perd l'ordre des clés, que la famille `reference` compare. 12 à 17 jours-agent. |
| Jmix 3, Odoo 19, Directus 12 | Écartés comme cibles de production | Ces plateformes n'exécutent le modèle qu'au prix d'une façade qui recode la sémantique de `execution.md` : droits cumulés par enregistrement, niveau d'attribut par enregistrement, `404` sur un enregistrement invisible, décimaux exacts, horloge figée. Elles créent aussi deux sources de vérité pour les droits, l'interface native et l'API, alors que le rang 4 ne voit que l'API. Licences instables (Directus MSCL, BPM Jmix payant, Approvals Odoo réservé à Enterprise). Seul Directus est vérifiable ici. Le sujet ne se rouvre que si une organisation impose l'une d'elles, après une étude « porte d'entrée » de 3 à 5 jours-agent (100 % des familles `droits` et `cloisonnement` avec les droits natifs de la plateforme, sinon abandon). |
| Appsmith, ToolJet, Camunda, Flowable, Operaton | Pas des cibles | Ce sont des constructeurs d'interfaces ou des moteurs BPMN, sans couche de données propre à l'application. Option d'interopérabilité indépendante, non engagée : un export BPMN déterministe des workflows, vérifié en embarquant Flowable 8 ou Operaton (2 à 4 jours-agent). |

## 3. Architecture de `dotnet-react`

### Principes

1. **Même architecture que `spring-react`, aucun code commun.** Le socle charge le modèle résolu au démarrage et construit le SQL paramétré depuis le modèle. Il n'y a ni classe d'entité ni EF Core : EF Core suppose des classes connues à la compilation. Une application fabriquée = le socle (paquet NuGet) + `modele.json` + ses migrations + ses îlots C# + le client web construit.
2. **Écrit depuis la spécification, pas depuis le code.** Le portage s'appuie sur [`modele-resolu.md`](../modele-resolu.md), [`execution.md`](../execution.md), [`contrat-api.md`](../contrat-api.md), [`expressions.md`](../expressions.md) et les vecteurs. On ne consulte le code de `src/execution/` ou du socle Java qu'**après** avoir constaté un écart. On règle alors l'écart dans la documentation, puis dans le code. Chaque écart réglé est consigné dans `cibles/dotnet-react/AVANCEMENT.md` (« Trous de la spécification »). C'est le livrable qui donne sa valeur à l'exercice.
3. **Conventions** : espace de noms racine `Defar`, l'équivalent C# du paquetage Java `defar`. Identifiants en français sans accents, comme dans `src/` et le socle Java. Interfaces préfixées par `I`, selon l'usage .NET.

### Organisation

| Emplacement | Contenu |
|---|---|
| `cibles/dotnet-react/Defar.slnx` | solution |
| `cibles/dotnet-react/socle/Defar.Socle/` | le socle, bibliothèque de classes (`Microsoft.AspNetCore.App`), publiée dans un dépôt NuGet local (`cibles/dotnet-react/paquets/`) |
| `cibles/dotnet-react/socle/Defar.Socle.Tests/` | tests xUnit : vecteurs lus sur place dans `tests/vecteurs/`, base PostgreSQL par `DEFAR_TEST_PG` |
| `cibles/dotnet-react/gabarit/` | projet d'une application fabriquée : `<Nom>.csproj` (`Microsoft.NET.Sdk.Web`, référence au paquet `Defar.Socle`), `Program.cs` (`AddDefar()`, `MapDefar()`), `appsettings.json`, `appsettings.Essai.json`, `nuget.config`, `Dockerfile`, `compose.yaml`, `README.md` |
| `cibles/dotnet-react/outils/` | `essai.sh <application>` (ports 18301 à 18303), `tester.sh`, `comparer-avec-reference.sh`, `parcours-client-web.sh`, `migrations/`, `verification-ilot/` (projet de compilation d'un îlot seul) ; la grappe PostgreSQL reprend `cibles/spring-react/outils/postgres-local.sh`, à déplacer dans un `outils/` commun si besoin |
| `cibles/dotnet-react/cible.js` | contrat de cible ; la fabrication passe par `npm run fabriquer -- … --cible dotnet-react` (pas de `fabriquer.js` propre) |
| `<module>/implementations/dotnet-react/*.cs` | îlots C# d'un module, à côté de `reference/*.js` et `spring-react/*.java` |

### Modules du socle

Chaque espace de noms a son homologue dans le socle Java. On garde ce parallèle pour que la matrice de correspondance reste lisible, pas pour partager du code.

| Espace de noms | Rôle | Spécification qui fait foi |
|---|---|---|
| `Defar.Socle.Json` | Valeurs JSON (`JsonNode`, qui garde l'ordre des clés). Les nombres sont en `decimal`. Au-delà de sa portée, on lève l'erreur `depassement`, comme la référence JS. | `expressions.md` |
| `Defar.Socle.Modele` | Chargement de `defar-modele/1` en enregistrements immuables (`record`) | `modele-resolu.md` |
| `Defar.Socle.Expressions` | Évaluateur et bibliothèque fermée d'opérateurs. Analyse du sous-ensemble traduisible. Temps avec NodaTime (`Instant`, `LocalDate`, fuseaux IANA). Tri par `string.CompareOrdinal`. | `expressions.md`, `tests/vecteurs/` |
| `Defar.Socle.Donnees` | Schéma PostgreSQL déduit du modèle, traduction des filtres en SQL paramétré, magasin (Npgsql seul, sans Dapper, qui n'apporte rien sans classes) | `execution.md` (« Données », « Listes »), `spring-react.md` (« Correspondance modèle → base », repris pour que la base se lise de la même façon) |
| `Defar.Socle.Moteur` | Sessions, droits et cloisonnement (`403` ou `404`), écritures et ordre des contrôles, `422` groupées, valeurs par défaut, validation à blanc, listes, erreurs RFC 9457 | `execution.md`, `contrat-api.md` (« Enregistrement », « Données », « Erreurs ») |
| `Defar.Socle.Api` | Table de routes indépendante d'ASP.NET (un `Routeur`), habillée par une route attrape-tout de Minimal API. Méta `defar-meta/1`, conditions `when`, OpenAPI par utilisateur produit depuis le modèle (pas par `Microsoft.AspNetCore.OpenApi`, qui part des types), sonde `/sante` | `contrat-api.md` (« Métadonnées », « Document OpenAPI ») |
| `Defar.Socle.Processus` | Transitions et motifs `unavailable`, circuits d'approbation, échéances, tâches. Événements par journal transactionnel, livrés après la transaction par un seul livreur à la fois (verrou consultatif). Notifications. Reprise périodique (`BackgroundService`). | `execution.md` (« Workflow », « Événements », « Notifications »), schéma du type `workflow` |
| `Defar.Socle.Ilots` | Interfaces des parties à implémenter, attribut `[Ilot("<module>:<élément>")]`, recensement par réflexion dans l'assemblage de l'application | `execution.md` (« Parties à implémenter ») |
| `Defar.Socle.Securite` | Serveur de ressources OIDC (`JwtBearer`), rôles lus dans le jeton, `401`, CORS, en-têtes de sécurité, garde du mode essai | `contrat-api.md` (« Authentification »), `spring-react.md` (« Sécurité ») |
| `Defar.Socle.Migrations` | Migrations SQL écrites depuis le modèle, appliquées par un exécutant maison (table de suivi), vérification de la base au démarrage. Pas de Flyway : DbUp n'apporterait que l'exécution. | `spring-react.md` (« Migrations ») |
| `Defar.Socle.Essai` | Environnement `Essai` : authentification Basic par persona, jeu d'essai, horloge figée, points d'entrée `/api/essai/*` | `contrat-api.md` (« Mode essai »), `scenarios.md` |
| `Defar.Socle.Configuration` | `AddDefar()` et `MapDefar()` : lecture de `defar/modele.json`, options, services | |

### Correspondance avec le contrat d'API et le modèle résolu

Le socle sert exactement les routes de `contrat-api.md` : `/api/meta/public`, `/api/meta/app`, `/api/openapi.json`, `/api/data/…` (lecture, liste, création, modification, suppression, `validate`, `defaults`, `transitions/…`), `/api/tasks`, notifications et fichiers, API d'opération `custom`, `/api/essai/*`. Avec les agrégats, il servira aussi `…/aggregate` (`conception-agregats.md`). Il lit tout le reste dans le modèle résolu : entités, clés, valeurs par défaut, règles nommées et leurs usages, rôles et filtres, écrans et menu, workflows et circuits, événements et abonnements, notifications, `locale`, `auth`. Rien n'est engendré par entité ni par écran.

Écarts permis, à consigner comme pour `spring-react` :

- `decimal` (28 à 29 chiffres) au lieu de `BigDecimal` (34) en Java et de `double` en JS. Hors de portée, on lève `depassement`. Les vecteurs actuels restent dans cette portée.
- Formats français des notifications produits par `CultureInfo("fr-FR")` (ICU présent). Une différence typographique (espace fine insécable, par exemple) se règle dans la spécification, pas au cas par cas.

### Îlots C#

Un fichier par partie, `<module>/implementations/dotnet-react/<Classe>.cs`. Le nom de la classe vient du dernier segment de l'élément en casse « Pascal », comme en Java. Espace de noms `Defar.Ilots.<Module>`. Interfaces `IIlotValidation`, `IIlotCondition`, `IIlotCalcul`, `IIlotFiltre`, `IIlotApprobateur`, `IIlotReaction`, `IIlotApi`, homologues de celles du socle Java. On accède aux données par le contexte seulement, sans état partagé.

```csharp
namespace Defar.Ilots.Reservations;

[Ilot("reservations:rules.pasDeChevauchement")]
public sealed class PasDeChevauchement : IIlotValidation
{
    public bool Valider(ContexteIlot contexte) { /* contexte.Enregistrement, contexte.Donnees.Compter(…) */ }
}
```

En mode essai, une partie absente prend le comportement par défaut de son usage et elle est consignée (`/api/essai/non-implementes`), comme dans la référence. Les 13 îlots Java des exemples sont portés par l'atelier (`npm run implementer -- <projet> --cible dotnet-react --agent "…"`), qui les vérifie avec les mêmes scénarios, y compris ceux tenus à l'écart. La provenance est consignée dans `provenance.json`.

### Ce qui est réutilisé tel quel

Tout ce qui est déjà en boîte noire :

- les vecteurs de conformité : 521 expressions et 95 filtres (`tests/vecteurs/`) ;
- les scénarios des trois applications : `gestion-salles` 20, `suivi-achats` 41, `conges` 20 ;
- la chaîne `fabriquer` : rangs 0 à 5, contrôles dérivés (496 sur `gestion-salles`), famille `reference` (comparaison à l'oracle), bon de livraison ;
- l'atelier des parties à implémenter ;
- la comparaison différentielle (`comparer-reference.mjs`, à paramétrer par l'adresse du serveur) ;
- le client web construit (`clients/web/dist`) et ses 98 parcours Playwright. La configuration Playwright doit accepter l'adresse d'un serveur déjà démarré (par exemple `DEFAR_E2E_URL`), ce qui est une petite retouche.

Le métamodèle, les schémas, le validateur et la résolution ne changent pas. Ajouter cette cible ne doit rien leur demander. Si c'était le cas, ce serait un défaut de l'indépendance, à signaler.

### `npm run fabriquer -- <projet> --cible dotnet-react`

La chaîne charge `cibles/dotnet-react/cible.js`, qui exporte le contrat de `src/fabrication/cibles.js` :

| Membre | Ce qu'il fait |
|---|---|
| `nom`, `description` | `dotnet-react` |
| `ilots` | `{ dossier: 'dotnet-react', extensions: ['cs'] }`, avec `contratIlot(usage)` et `fichierIlot` (casse Pascal) |
| `ilotsIntegres` | les parties fournies par le socle, comme `business-lifecycle:rules.awaitingDecision` |
| `verifierIlot({ fichier })` | `dotnet build --no-restore` du projet `outils/verification-ilot/`, qui compile ce seul fichier contre le socle (quelques secondes, restauration faite une fois) |
| `assembler({ dossierProjet, catalogue, sortie, essai })` | 1. Valide et résout le projet ; publie le paquet `Defar.Socle` dans le dépôt NuGet local s'il a changé. 2. Réécrit la sortie depuis `gabarit/`, sauf `migrations/`, `bin/` et `obj/`. 3. Range `defar/modele.json`, et `essai.json` avec `--essai` seulement. 4. Copie les îlots `.cs` dans `Ilots/<Module>/`. 5. Joint `clients/web/dist` dans `wwwroot/`, servi à la racine, avec repli sur `index.html` hors de `/api/`. 6. Écrit la migration de la version par l'outil du socle. 7. Écrit `fabrication.json` : version du socle, îlots, migration, décisions en attente. |
| `construire({ dossier })` | `dotnet publish -c Release -o publication`. L'artefact est le dossier publié, qui dépend du runtime .NET. |
| `demarrer({ dossier, port, essai })` | `dotnet publication/<Nom>.dll --urls http://127.0.0.1:<port>`, avec `ASPNETCORE_ENVIRONMENT=Essai` et la chaîne de connexion de la grappe locale. Attend `/sante`, puis rend `{ url, journal, arreter }`. |

Le rang 2 vient de l'assemblage, de la construction et du démarrage. Les rangs 3 à 5 se jouent par l'API, sans rien savoir de .NET. Les rangs 0 et 1 ne dépendent pas de la cible.

## 4. Plan par étapes vérifiables

Le chantier tient `cibles/dotnet-react/AVANCEMENT.md` sur le modèle de celui de `spring-react` : ce qui est fait **et vérifié** (avec la commande), ce qui reste, les pièges, et les trous de la spécification réglés.

| Étape | Contenu | Contrôle de sortie | Jours-agent |
|---|---|---|---|
| 0. Mise en place | Installer `dotnet-sdk-10.0` (apt). Créer la solution, les deux projets, `AVANCEMENT.md`, un `cible.js` minimal. Ajouter l'installation au script de préparation de l'environnement. | `dotnet --version` (10.0.x), `dotnet build` et `dotnet test` vides au vert | 0,5 |
| 1. Fondations | `Json`, `Modele`, `Expressions`, traduction des filtres en SQL, schéma PostgreSQL | `dotnet test` avec `DEFAR_TEST_PG` : 521 + 95 vecteurs en mémoire, les 95 filtres traduits et exécutés sur PostgreSQL 16, le schéma de `gestion-salles` créé. **0 échec, 0 ignoré.** | 2 à 3 |
| 2. Données, moteur, API | `Moteur`, `Api`, `Essai`, interfaces d'îlots ; application d'essai lancée par `outils/essai-gestion-salles.sh` | Les scénarios de `gestion-salles` qui ne touchent pas au workflow passent (`npm run scenarios -- … --url http://127.0.0.1:18301`). `npm run fabriquer -- … --cible ./cibles/dotnet-react/cible.js` : familles `droits`, `cloisonnement` et `contraintes` à 100 %. Comparaison différentielle sans écart non classé sur les lectures et les écritures. | 3 à 4 |
| 3. Processus | Transitions et motifs, circuits, échéances par l'horloge d'essai, événements après la transaction, notifications, reprise | Les 20 + 41 + 20 scénarios passent sur PostgreSQL ; contrôles dérivés des transitions à 100 % | 2 à 3 |
| 4. Production et assemblage | `cible.js` complet, gabarit, migrations, OIDC (`JwtBearer`, JWKS local et jetons signés en test), port des 13 îlots par l'atelier, job `dotnet-react` de l'intégration continue | `npm run fabriquer -- examples/<app> --catalogue examples/catalogue --cible dotnet-react` : rangs 0 à 5 au vert et bon de livraison pour les trois applications ; job CI au vert | 2 à 3 |
| 5. Recette contradictoire | Comparaison à l'oracle sur les trois applications, 98 parcours Playwright du client web contre le serveur .NET, rattrapage des agrégats et de la clé date (tâches 11 à 14), `docs/cibles/dotnet-react.md` | Comparaison sans écart non classé, 98 parcours au vert, trous de la spécification reportés dans les documents de référence | 1 à 2 |
| **Total** | | | **10,5 à 15,5** |

### Avancement réel (7 décembre 2026)

Le chantier a suivi le plan ; sa documentation d'usage est [`dotnet-react.md`](dotnet-react.md), son journal
[`cibles/dotnet-react/AVANCEMENT.md`](../../cibles/dotnet-react/AVANCEMENT.md).

| Étape | État | Contrôle de sortie constaté |
|---|---|---|
| 0. Mise en place | faite | SDK 10.0.115 par apt ; l'installation dans le script de préparation de l'environnement cloud n'est pas faite (hors du dépôt) |
| 1. Fondations | faite et relue | 742 tests, 0 échec, 0 ignoré ; script de schéma identique octet pour octet à celui du socle Java |
| 2. Données, moteur, API | faite et relue | scénarios hors workflow au vert, familles `droits`, `cloisonnement`, `validation`, `agregats` à 100 %, comparaison sans écart non expliqué ; agrégats et clé date déjà fixés, pas de rattrapage |
| 3. Processus | faite et relue | scénarios 20/20, 41/41, 24/24 à l'époque ; contrôles dérivés des transitions à 100 % |
| 4. Production et assemblage | faite | rangs 0 à 5 au vert et bon de livraison « conforme avec réserves » pour les trois applications ; 11 îlots écrits par l'atelier (13 scénarios tenus à l'écart sur 13) ; job CI écrit, **pas encore joué sur GitHub** |
| 5. Recette contradictoire | faite | contrat du calendrier et de l'assistant rattrapé (scénarios 22/22, 45/45, 26/26) ; comparaison à l'oracle sans écart non expliqué sur les trois applications, avec et sans processus ; 143 parcours Playwright du client web contre le serveur .NET (le plan en comptait 98) : 142 au vert après l'écart 53 (icône `/favicon.ico`), le dernier instable côté client et vert seul ; `dotnet-react.md` écrit. La configuration Playwright du client web n'a pas été retouchée : la cible a sa propre configuration (`outils/e2e/`) qui lance ses hôtes |

Bilan : 55 écarts de spécification réglés dans les documents de référence (dont 5 défauts du moteur de référence
corrigés), 22 défauts de la cible prouvés et corrigés par les relectures adverses, dont deux de concurrence (D19,
D20) sondés ensuite sur le socle Java : D20 (livraison hors d'ordre) y était présent et y est corrigé, D19
(interblocage des échéances) n'y existe pas (`FOR UPDATE SKIP LOCKED`). Le métamodèle, les schémas, le
validateur et la résolution n'ont rien eu à changer pour accueillir la cible ; seuls `modele-resolu.md` (recopie
de `auth.user.claim`) et le contrat ont été précisés.

Reste, hors de ce qui est vérifiable ici : OIDC contre un vrai fournisseur, image de conteneur et Compose,
hébergement Windows ; annuaire persistant à aligner sur le socle Java (`defar_utilisateur`) ; reprise des îlots
de `rh-socle` par l'atelier, et écriture de `rh-socle:rules.myStructure`, ajoutée au catalogue le 22 décembre 2026
pendant la pause (sans elle, le rang 5 échoue). Le client mobile (section 6) n'est pas engagé.

Ordre de démarrage : les étapes 0 et 1 peuvent commencer tout de suite, car les expressions et les filtres sont stables. L'étape 2 attend que les agrégats et la clé date soient fixés dans la référence (`conception-agregats.md`, tâches 11 et 12). Sinon, prévoir le rattrapage de l'étape 5.

## 5. Risques

| Risque | Parade |
|---|---|
| **Spécification implicite.** Une part du comportement n'existe que dans le code JS ou Java : ordre des contrôles, libellés des erreurs, formats des notifications. | C'est ce que l'exercice cherche. Chaque écart se règle d'abord dans le document de référence. Il faut compter une décision par écart et l'inscrire dans `AVANCEMENT.md`. |
| **Trois moteurs à maintenir** (JS, Java, C#). Toute évolution du métamodèle coûte trois fois. | Les vecteurs et les scénarios rendent la parité vérifiable. À trancher par le porteur : faut-il qu'une évolution du métamodèle passe sur toutes les cibles pour être « faite », ou une cible peut-elle déclarer la version du modèle qu'elle accepte, la chaîne refusant alors un modèle plus récent ? |
| **Cible mouvante** : agrégats et clé date en cours. | Démarrer par les fondations ; rattrapage prévu à l'étape 5. |
| **Arithmétique et dates** : portée de `decimal`, fuseaux, formats `fr-FR`. | Erreur `depassement` comme en JS ; NodaTime et tzdb ; écarts typographiques réglés dans la spécification. |
| **Îlots en double** : chaque partie à implémenter existe en Java **et** en C#, ce qui double la surface non déterministe. | Atelier et scénarios tenus à l'écart identiques ; provenance par cible ; relecture humaine au-dessus du seuil de risque, comme aujourd'hui. |
| **Extensions du contrat pour le mobile** : à porter dans trois moteurs au lieu de deux. | Faire décider les extensions (a) à (d) de la section 6 par le porteur avant l'étape 3 si le mobile doit suivre de près. Sinon, compter environ 1 jour-agent de rattrapage par extension dans `dotnet-react`. |
| **Non vérifiable ici** : OIDC contre un vrai fournisseur, image de conteneur et Compose (pas de démon Docker), hébergement IIS ou Windows, performances. | Déclarés « non vérifié » au bon de livraison, comme pour `spring-react`. |
| **Cycle de support** : .NET 10 est supporté jusqu'au 14 novembre 2028. | Passage à .NET 12 LTS (novembre 2027) à planifier en 2028. Montées de version d'Npgsql et de NodaTime suivies par l'intégration continue. |
| **Environnement** : le SDK s'installe par apt, et les téléchargements directs de Microsoft sont refusés. | Archive Ubuntu (noble-updates) et `api.nuget.org`, tous deux joignables. |

## 6. Troisième cible : client mobile Expo

Architecture visée, reprise de l'étude :

- `clients/noyau` est extrait de `clients/web` : client API, modèle, formats, nœuds wf, logique de formulaire, et leurs tests Vitest.
- Le client Expo (SDK 58, React Native 0.88, React 19.3) se construit entièrement depuis `/api/meta/app`. Il ne couvre qu'un sous-ensemble mobile du vocabulaire wf : liste en cartes, formulaire et onglets, transitions et motifs, approbation, tâches, notifications.
- Un seul binaire générique, configuré par l'adresse du serveur (configuration gérée par le MDM, ou code QR). Distribution privée par Apple Business Manager et Google Play privé.
- Vérifiable ici : Vitest, jest-expo et RNTL, export web joué par Playwright avec le joueur de scénarios contre la référence, `spring-react` et `dotnet-react`.
- 25 à 33 jours-agent.

Conditions pour l'engager :

1. `dotnet-react` a passé son étape 2, donc le contrat est éprouvé par un second serveur indépendant.
2. Le porteur a tranché les extensions du contrat : (a) `Idempotency-Key` sur les écritures et les transitions ; (b) synchronisation par différence (`updatedSince` ou ETag) ; (c) enregistrement des appareils et canal `push` dans `notifications.json`, avec une charge minimale ; (d) client OIDC public, redirection RFC 8252. Il a aussi tranché, dans le métamodèle, (e) les écritures hors ligne : brouillons validés au retour du réseau, refusés sans `_version`. Faut-il enfin un indice de présentation mobile pour les écrans ? À trancher, pas à inventer.
3. Les moyens sont disponibles : hôtes `expo.dev` et `dl.google.com` autorisés, ou une CI avec émulateur et Mac ; comptes Apple et Google ouverts.

## Sources

- Études du 6 décembre 2026 (client mobile, second socle serveur, plateformes existantes), avec leurs sources : versions npm, NuGet et Maven relevées dans les registres le jour même, annonces d'emploi de Dakar et d'Abidjan, cycles de support .NET, documentation des éditeurs. Plusieurs pages d'éditeurs n'étaient pas joignables depuis la session (`expo.dev`, `quarkus.io`, `docs.jmix.io`, `odoo.com`, `directus.io`) : les points qui en viennent reposent sur des extraits de recherche.
- Dans le dépôt : [`orientation.md`](../orientation.md), [`fabrication.md`](../fabrication.md) (« Cibles »), [`spring-react.md`](spring-react.md), [`contrat-api.md`](../contrat-api.md), [`execution.md`](../execution.md), [`conception-agregats.md`](../conception-agregats.md), `cibles/spring-react/AVANCEMENT.md`, `clients/web/AVANCEMENT.md`.
