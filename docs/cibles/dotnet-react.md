# Cible `dotnet-react`

La cible `dotnet-react` est un **socle** qui exécute le modèle résolu d'une application (format
« defar-modele/1 ») sur .NET 10 LTS (ASP.NET Core), PostgreSQL 16, Npgsql et NodaTime. Comme `spring-react`,
elle ne génère pas de code par application : une application fabriquée est un petit projet .NET qui dépend du
paquet NuGet `Defar.Socle` et lui apporte son modèle, ses migrations, ses parties « à implémenter » (îlots C#) et
l'interface web construite (`clients/web`, la même que pour `spring-react`). Elle sert le
[contrat d'API](../contrat-api.md) ; son comportement est celui de [`execution.md`](../execution.md).

Elle a été **écrite depuis la spécification seule** ([`modele-resolu.md`](../modele-resolu.md),
[`execution.md`](../execution.md), [`contrat-api.md`](../contrat-api.md), [`expressions.md`](../expressions.md),
vecteurs de `tests/vecteurs/`), sans reprendre le code du moteur de référence ni du socle Java : c'est la preuve
que le modèle est indépendant de la pile (décision et plan : [`seconde-cible.md`](seconde-cible.md)). Chaque trou
de la spécification trouvé en route a été réglé d'abord dans la documentation de référence ; la liste est dans
[`cibles/dotnet-react/AVANCEMENT.md`](../../cibles/dotnet-react/AVANCEMENT.md) (« Écarts de spécification »), qui
tient aussi l'état du chantier étape par étape.

## Prérequis

| Outil | Version | Pour |
|---|---|---|
| SDK .NET | 10.0 (`sudo apt-get install -y dotnet-sdk-10.0` sur Ubuntu 24.04 : 10.0.115) | construire le socle, les applications, les tests |
| PostgreSQL | 16, avec ICU (collation `defar_tri` non déterministe) | la base ; en local, la grappe de `cibles/spring-react/outils/postgres-local.sh` (port 55432) |
| Node.js | 20 ou plus | résoudre le modèle (`bin/resoudre.js`), fabriquer, jouer les scénarios |
| Accès à `api.nuget.org` | — | restaurer les dépendances (NodaTime 3.3.7, Npgsql 10.0.4, JwtBearer 10.0.x) |
| Chromium de Playwright | 1.63 | parcours du client web seulement |

Aucune dépendance au socle Java : les deux cibles partagent seulement la grappe PostgreSQL locale et l'outil de
comparaison différentielle (`cibles/spring-react/outils/comparer-reference.mjs`, paramétré par l'adresse des deux
serveurs).

## Démarrage rapide

```sh
cibles/spring-react/outils/postgres-local.sh demarrer                   # grappe PostgreSQL locale (55432)
cibles/dotnet-react/outils/essai.sh gestion-salles                      # à l'essai sur http://127.0.0.1:18301
npm run scenarios -- examples/gestion-salles --catalogue examples/catalogue --url http://127.0.0.1:18301
npm run fabriquer -- examples/gestion-salles --catalogue examples/catalogue \
  --cible dotnet-react --sortie /tmp/fab-gs                             # application fabriquée, rangs 0 à 5, bon de livraison
```

`outils/essai.sh <application> [--sans-construire]` (`gestion-salles`, `suivi-achats`, `conges` ; ports 18301,
18302, 18303, ou `DEFAR_ESSAI_PORT`) résout le modèle de `examples/<application>`, crée la base
`defar_dotnet_<application>` (`DEFAR_PG_BASE` la remplace), construit l'hôte d'essai en Release et le lance au
premier plan en mode essai : personas du jeu d'essai en authentification Basic, horloge figée, schéma `essai`
recréé et données rechargées à chaque démarrage. Avec `DEFAR_INTERFACE=clients/web/dist`, il sert aussi
l'interface web à la racine.

## Organisation

| Emplacement | Contenu |
|---|---|
| `cibles/dotnet-react/Defar.slnx`, `Directory.Build.props` | solution ; réglages communs (net10.0, nullable, avertissements bloquants) |
| `socle/Defar.Socle/` | le socle, bibliothèque de classes (`Microsoft.AspNetCore.App`), empaquetée en `Defar.Socle` |
| `socle/Defar.Socle.Tests/` | tests xUnit (vecteurs lus sur place dans `tests/vecteurs/`, base par `DEFAR_TEST_PG`) |
| `socle/Defar.Ilots.Exemples/` | compile tous les îlots C# des exemples, pour les tests |
| `applications/<application>/` | hôtes d'essai minimaux des trois exemples (`AddDefar()`, `MapDefar()`, îlots compilés depuis `examples/`) |
| `gabarit/` | projet d'une application fabriquée : `Application.csproj`, `Program.cs`, `nuget.config`, `appsettings*.json`, `Dockerfile`, `compose.yaml`, `README.md` |
| `cible.js` | contrat de cible de [`fabrication.md`](../fabrication.md) : `assembler`, `construire`, `demarrer`, `verifierIlot`, contrat des îlots par usage |
| `paquets/` | dépôt NuGet local du socle (ignoré par git ; `DEFAR_DOTNET_PAQUETS` le remplace) |
| `outils/tester.sh` | tous les tests, grappe PostgreSQL comprise |
| `outils/essai.sh` | un hôte d'essai (voir plus haut) |
| `outils/comparer-avec-reference.sh` | comparaison différentielle avec le moteur de référence |
| `outils/parcours-client-web.sh`, `outils/e2e/` | parcours Playwright du client web joués contre le socle .NET |
| `outils/migrations/`, `outils/verification-ilot/` | outil d'écriture des migrations ; compilation d'un îlot seul contre le socle |
| `<module>/implementations/dotnet-react/*.cs` | îlots C# d'un module, à côté de `reference/*.js` et `spring-react/*.java` |

Espaces de noms du socle (homologues des paquetages du socle Java, sans code commun) :

| Espace de noms | Rôle |
|---|---|
| `Defar.Socle.Json` | valeurs JSON : nombres en `decimal` exact (hors de portée : erreur `depassement`), objets qui gardent l'ordre des clés |
| `Defar.Socle.Modele` | chargement de `defar-modele/1` en enregistrements immuables ; refuse toute propriété que `modele-resolu.md` ne décrit pas |
| `Defar.Socle.Expressions` | évaluateur et bibliothèque fermée d'opérateurs, temps avec NodaTime (tzdb), sous-ensemble traduisible en requête |
| `Defar.Socle.Donnees` | schéma PostgreSQL déduit du modèle, filtres traduits en SQL paramétré, magasin Npgsql (une transaction par opération) |
| `Defar.Socle.Moteur` | sessions, droits cumulés et cloisonnement (`403`/`404`), écritures et ordre des contrôles, `422` groupées, défauts, validation à blanc, listes, agrégats, assistant (validation d'une étape) |
| `Defar.Socle.Processus` | transitions et motifs d'indisponibilité, circuits d'approbation, échéances, tâches, événements (journal transactionnel, livraison après validation), notifications, reprise périodique |
| `Defar.Socle.Api` | routeur indépendant d'ASP.NET (ordre de résolution du contrat), métadonnées `defar-meta/1`, OpenAPI par utilisateur produit depuis le modèle, sonde `/sante` |
| `Defar.Socle.Essai` | mode essai : Basic par persona, jeu d'essai, points `/api/essai/*` |
| `Defar.Socle.Securite` | serveur de ressources OIDC (`JwtBearer`), rôles du jeton, annuaire de la production |
| `Defar.Socle.Migrations` | migrations SQL écrites depuis le modèle, exécutant maison (table `defar_migration`), vérification de la base au démarrage |
| `Defar.Socle.Ilots` | interfaces des parties à implémenter, attribut `[Ilot]`, recensement par réflexion |
| `Defar.Socle.Configuration` | `AddDefar()` et `MapDefar()` : options, services, en-têtes de sécurité, CORS, interface web |

La base est celle de `spring-react` : même convention de noms, mêmes types, mêmes index et contraintes
([`spring-react.md`](spring-react.md), « Correspondance modèle → base » ; script de schéma identique octet pour
octet sur les trois exemples), à une exception près, en cours d'alignement : l'annuaire persistant
(`defar_utilisateur`, voir « Limites connues »).

## Fabriquer une application

```sh
npm run fabriquer -- <projet> --catalogue examples/catalogue --cible dotnet-react --sortie <dossier> [--essai]
```

`cible.js` :

1. valide et résout le projet ; fait le paquet NuGet du socle s'il a changé (`dotnet pack` dans `paquets/`,
   version `0.1.0-local.h<empreinte des sources>` : un socle modifié change toujours de version, le cache NuGet
   ne sert jamais un paquet périmé) ;
2. réécrit `<dossier>/application` depuis `gabarit/`, en gardant `bin/`, `obj/`, `publication/` et
   `migrations/` ; copie le paquet dans `paquets/` (le `nuget.config` relatif permet de construire hors du dépôt) ;
3. range `defar/modele.json` (et `essai.json` à l'essai), les îlots dans `Ilots/<Module>/`, l'interface web
   (`clients/web/dist` → `wwwroot/`, si elle est construite) ;
4. écrit la migration de la version (voir « Migrations ») et `fabrication.json` (versions du socle, du SDK, du
   cadre et des dépendances ; îlots ; migrations ; décisions en attente) ;
5. `construire` : `dotnet publish -c Release -o publication` ; `demarrer` : lance l'application publiée à l'essai
   (schéma `fabrication` de la base `defar_dotnet_<application>`) ou en production, et attend `/sante`.

La chaîne joue ensuite les rangs 3 à 5 par l'API seule (scénarios, contrôles dérivés du modèle, comparaison à
l'oracle, parties à implémenter) et écrit le bon de livraison ([`fabrication.md`](../fabrication.md)). Compter 15 à
30 s par application.

Construire et lancer l'application fabriquée (son `README.md` le redit, avec les décisions en attente) :

```sh
cd <dossier>/application
dotnet publish Defar.Applications.<Application>.csproj -c Release -o publication    # <Application> en casse Pascal
export DEFAR_PG='Host=serveur;Port=5432;Database=…;Username=…;Password=…'
export DEFAR_OIDC_ISSUER=https://identite.exemple.org/realms/defar DEFAR_OIDC_CLIENT_ID=<application>
dotnet publication/Defar.Applications.<Application>.dll --urls http://0.0.0.0:8080
```

Ou par l'image : `docker build`, puis `docker compose up --build` (PostgreSQL 16 fourni). Image et Compose sont
écrits mais **non éprouvés** (pas de démon Docker dans l'environnement du chantier).

## Configuration

Variables d'environnement, ou section `Defar` de `appsettings.json` :

| Variable | Défaut | Rôle |
|---|---|---|
| `DEFAR_PG` (ou `ConnectionStrings__Defar`) | — (obligatoire) | chaîne de connexion Npgsql |
| `Defar__Schema` | nom de l'application | schéma des tables |
| `DEFAR_OIDC_ISSUER` | — (obligatoire hors essai) | émetteur des jetons ; sans lui, la production refuse de démarrer |
| `DEFAR_OIDC_CLIENT_ID`, `DEFAR_OIDC_SCOPE` | —, `openid profile` | client public et portée de l'interface web (servis par `/api/meta/public`) |
| `DEFAR_OIDC_JWK_SET_URI` | découverte OIDC | clés de l'émetteur (`https:` ou fichier JWKS `file:`) |
| `DEFAR_OIDC_AUDIENCES` | — | audiences admises ; vide : non contrôlée |
| `DEFAR_OIDC_TOLERANCE` | `60s` | écart d'horloge toléré sur les dates des jetons (`90s`, `2m`, `PT1M`), comme `spring-react` |
| `DEFAR_CORS_ORIGINES` | — | origines admises hors essai |
| `Defar__AppliquerMigrations`, `Defar__VerifierBase` | `true`, `true` | migrations au démarrage, comparaison de la base au modèle |
| `Defar__Annuaire__<n>__Login`, `…__Libelle`, `…__Roles__<m>` | — | personnes connues de l'annuaire avant leur premier appel |
| `Defar__SansAuthentification` | `false` | démarrer hors essai sans émetteur OIDC : toute route authentifiée répond `401` (contrôle d'une base ou des migrations, jamais pour servir) |
| `ASPNETCORE_ENVIRONMENT` | `Production` | `Essai` : mode essai (refusé si une configuration OIDC est présente) |

Identité : identifiant de connexion lu dans la revendication `auth.user.claim` du modèle, à défaut
`preferred_username` ; libellé dans `name` ; rôles dans `auth.rolesClaim` (chemin pointé admis), à défaut `roles`,
sinon `realm_access.roles` ; seuls les rôles déclarés par l'application sont retenus. Jeton absent ou refusé :
`401` avec la raison en français. Hors essai : politique de contenu (CSP, avec l'origine de l'émetteur), HSTS en
HTTPS, interface web servie depuis `wwwroot/` avec repli sur `index.html` hors de `/api/`.

## Migrations

`<dossier>/application/migrations/` est l'historique de la base, à garder sous gestion de versions avec le
projet : `V1__initiale.sql`, puis `V<n+1>__version_<x_y_z>.sql` à chaque modèle qui change le schéma, chacune avec
le modèle qu'elle sert (`V<n>.modele.json`, à ne pas éditer).

- Ce qui ajoute ou relâche est appliqué d'office : tables, colonnes facultatives ou à défaut, index, clés
  étrangères, codes d'énumération ajoutés, obligation retirée.
- Ce qui pourrait détruire ou refuser des données reste en commentaire `-- À DÉCIDER : <raison>`, avec le SQL
  proposé : colonne ou table retirée (avec l'indice d'un renommage), type changé, code retiré, attribut existant
  devenu unique (refusé si des lignes portent la même valeur ; un index unique sur une colonne nouvelle s'applique
  d'office), défaut ou collation changés, obligation ajoutée à une table du système (les colonnes du modèle restent
  facultatives en base : l'obligation est jugée par le moteur). On tranche **avant** de livrer, en remplaçant
  chaque ligne par le SQL retenu ou par `-- DÉCIDÉ : …`. Une migration qui porte encore une ligne `-- À DÉCIDER :`
  n'est pas appliquée : le démarrage est refusé (proposition de cette cible, pas encore reprise par `spring-react`,
  voir `AVANCEMENT.md`).
- Au démarrage (hors essai), l'exécutant applique les migrations en attente dans l'ordre, sous verrou
  consultatif, dans la table `defar_migration` (empreinte SHA-256) : une migration modifiée après application,
  manquante ou hors d'ordre arrête le démarrage. Puis la base est comparée au modèle (tables, colonnes, types,
  obligation, codes, index uniques, clés étrangères, collation) ; un écart arrête le démarrage avec sa liste.
- La fabrication liste les décisions en attente de tout l'historique (`fabrication.json`, `aDecider`) et le bon de
  livraison en fait des réserves (`docs/fabrication.md`, « Cibles »).
- Le mode essai, qui recrée son schéma à chaque démarrage, refuse un schéma qui porte la table `defar_migration`
  (celui d'une base de production).

L'historique tient dans `defar_migration` (le socle Java emploie la table de Flyway) : une base ne passe donc pas
d'une cible à l'autre sans reprise de cette table ; le reste du schéma est le même.

## Îlots C#

Une partie « à implémenter » (`toImplement`) est une classe C# d'un fichier
`<module>/implementations/dotnet-react/<Classe>.cs`, dans l'espace de noms `Defar.Ilots.<Module>`, marquée par
l'attribut `[Ilot("<module>:<élément>")]` et qui met en œuvre l'interface de son usage. Le nom du fichier vient du
dernier segment de l'élément en casse Pascal (`fichierIlot` de `cible.js`).

```csharp
namespace Defar.Ilots.Reservations;

[Ilot("reservations:rules.pasDeChevauchement")]
public sealed class PasDeChevauchement : IIlotValidation
{
    public bool Valider(ContexteIlot contexte) =>
        contexte.Donnees.Compter("Reservation", /* filtre JSON Logic traduisible */ …) == 0;
}
```

| Usage | Interface | Rend | Défaut à l'essai si l'îlot manque |
|---|---|---|---|
| `validation` | `IIlotValidation.Valider` | vrai si l'enregistrement respecte la règle | respectée |
| `condition` | `IIlotCondition.Evaluer` | vrai si la condition est remplie | vraie |
| `computation` | `IIlotCalcul.Calculer` | la valeur, dans le type de l'attribut | vide |
| `filter` | `IIlotFiltre.Filtre` | une expression traduisible en requête | rien n'est visible |
| `approver` | `IIlotApprobateur.Approbateurs` | un ou plusieurs utilisateurs (enregistrements ou identifiants de connexion) | personne |
| `reaction` | `IIlotReaction.Reagir` | — (écrit par le contexte, au nom du système) | rien |
| `api` | `IIlotApi.Appeler` | la réponse de l'opération `custom` | — |

`ContexteIlot` porte l'enregistrement (vue paresseuse : attributs, calculés, relations lues à la demande), les
paramètres de la règle, l'horloge, l'utilisateur, la charge utile et l'événement d'une réaction, l'entrée d'une
API. `contexte.Donnees` (`IDonneesIlot`) lit sans droits (`Lire`, `Chercher`, `Compter`) ; une réaction ou une API
peut aussi `Creer`, `Modifier`, `Supprimer` et franchir une `Transition`, validées comme toute écriture, dans la
transaction de la partie. Pas d'état partagé entre deux appels.

Hors essai, une partie absente fait échouer l'appel (`500`, `not-implemented`) ; à l'essai, son défaut s'applique
et elle est consignée (`GET /api/essai/non-implementes`). Au démarrage, un îlot que le modèle ne déclare pas, qui
n'a pas la bonne interface ou qui double un autre est refusé.

Les îlots s'écrivent par l'atelier, scénarios tenus à l'écart cachés à l'agent :

```sh
npm run implementer -- examples/gestion-salles --catalogue examples/catalogue --cible dotnet-react \
  --element reservations:rules.pasDeChevauchement --agent "<commande de l'agent>"
npm run scenarios -- examples/conges --catalogue examples/catalogue --cible dotnet-react --ilot <fichier.cs>
```

`verifierIlot` compile l'îlot seul contre le socle en 2 s environ (`outils/verification-ilot`, avec les fichiers
d'aide sans `[Ilot]` du même dossier). La provenance (commande, tentatives, empreinte) est consignée dans
`provenance.json` à côté des fichiers ; le bon de livraison contrôle l'empreinte.

## Ce qui est vérifié

Chiffres du 7 décembre 2026 (détail et commandes : `AVANCEMENT.md`) :

| Vérification | Commande | Résultat |
|---|---|---|
| Tests du socle (vecteurs d'expressions, de filtres en mémoire et sur PostgreSQL, d'agrégats, de calendrier ; moteur, API, processus, migrations, hôte de production OIDC dont jetons forgés, concurrence) | `cibles/dotnet-react/outils/tester.sh` | 1048 tests, 0 échec, 0 ignoré |
| Scénarios des trois exemples | `npm run scenarios -- examples/<app> --catalogue examples/catalogue --url …` | gestion-salles 22/22, suivi-achats 45/45, conges 26/26 |
| Chaîne de fabrication, rangs 0 à 5 | `npm run fabriquer -- examples/<app> --catalogue examples/catalogue --cible dotnet-react --sortie …` | « conforme avec réserves » sur les trois ; rang 4 : 591/591, 1407/1407, 889/889 ; réserves venues des projets (catalogue, hypothèses de `conges`) |
| Comparaison différentielle avec l'oracle, avec et sans processus | `outils/comparer-avec-reference.sh <app> [--sans-processus]` | aucun écart non expliqué sur les six passes : 4991, 12803 et 6784 requêtes avec processus ; écarts expliqués : messages par défaut (non garantis mot pour mot), tris sur l'identifiant (opaque) |
| Parcours Playwright du client web (`clients/web/e2e`) contre le socle .NET | `outils/parcours-client-web.sh` | 142 / 143 ; le dernier, un parcours de planning instable côté client, passe seul 5 fois sur 5 |
| Atelier | `npm run implementer -- … --cible dotnet-react` | 11 parties écrites en un essai chacune, scénarios tenus à l'écart 13/13 |
| Migrations de bout en bout (0.1.0 → 0.2.0 → 0.3.0) | script hors dépôt (`assembler`, `construire`, `demarrer` en production) | ajouts appliqués ; changement de type « À DÉCIDER » : démarrage refusé, base inchangée |

## Ce qui ne l'est pas

- OIDC contre un vrai fournisseur (seulement des jetons signés par des clés de test, JWKS en fichier) ;
  `spring-react` a été éprouvé contre Keycloak, pas cette cible.
- Image de conteneur et `compose.yaml`, hébergement IIS ou Windows, performances sous charge réelle.
- Le job `dotnet-react` de l'intégration continue vit depuis le 15 décembre 2026 dans `.github/workflows/ci-dotnet-react.yml` (décision DA-07 proposée, lot L0) : il ne tourne qu'à la main ou quand `cibles/dotnet-react/` change, puisque la cible est en pause et que l'alerte NU1903 (`Microsoft.Bcl.Cryptography` 10.0.2) le laisserait rouge ; il revient dans `ci.yml` à la reprise, avec la mise à jour de la dépendance.
- Îlots de `rh-socle` (`ManagerOf`, `SameStructureAs`) et l'aide `Outils.cs` de `conges` : portés à la main,
  déclarés comme tels dans `provenance.json` ; à reprendre par l'atelier à la publication du catalogue.

## Limites connues

- **Annuaire en mémoire** : les membres d'un rôle hors essai sont les personnes déclarées par la configuration et
  celles qui se sont présentées depuis le démarrage de l'instance. Le socle Java le range désormais en base
  (`defar_utilisateur`, tables du système en version 2) ; à aligner (`AVANCEMENT.md`, « Reste à faire »).
- Décimaux sur 28 à 29 chiffres (`decimal`) : un quotient sans fin est arrondi plus tôt qu'en Java (34 chiffres) ;
  au-delà de la portée, erreur `depassement`.
- Casse hors de l'ASCII courant (`in` sans tenir compte de la casse) : `ToLowerInvariant`, qui diffère de
  `toLowerCase` de la référence sur quelques caractères (`İ`).
- Renommage d'un attribut : il reste « À DÉCIDER » dans la migration, bien que l'outillage trace les renommages.
- Points laissés ouverts par la spécification (concurrence d'une règle qui lit d'autres enregistrements, oracle
  d'existence de la validation à blanc…) : `AVANCEMENT.md`, « Points ouverts ».
