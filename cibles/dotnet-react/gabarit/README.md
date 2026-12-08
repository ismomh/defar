# {{libelle}}

Application **{{nom}}** version {{version}}, fabriquée par defar pour la cible `dotnet-react` : le socle defar
(.NET 10, ASP.NET Core, Npgsql, NodaTime ; paquet `Defar.Socle` {{versionSocle}}) **exécute** le modèle résolu de
l'application ; il n'y a pas de code par entité ni par écran. Ce dossier est écrit par la fabrication
(`npm run fabriquer -- <projet> --cible dotnet-react --sortie …`) : on le refabrique, on ne le modifie pas, sauf le
dossier `migrations/` (voir plus bas).

| Contenu | Où |
|---|---|
| Modèle résolu (`defar-modele/1`) | `defar/modele.json` |
{{#essai}}| Jeu d'essai (personas, horloge, données) | `defar/essai.json` |
{{/essai}}| Parties à implémenter (îlots C#, `[Ilot]`) | `Ilots/<Module>/` |
| Migrations de la base, et le modèle de chacune | `migrations/V<n>__….sql`, `migrations/V<n>.modele.json` |
| Interface web construite | `wwwroot/` |
| Socle (paquet NuGet local) | `paquets/Defar.Socle.{{versionSocle}}.nupkg` (`nuget.config`) |
| Ce que la fabrication y a mis (versions, îlots, migrations) | `fabrication.json` |

## Construire

```sh
dotnet publish {{assemblage}}.csproj -c Release -o publication      # SDK .NET 10
docker build -t {{nom}}:{{version}} .                               # ou l'image, qui se construit seule
```

## Démarrer

Production (base PostgreSQL 16 migrée au démarrage, jetons OIDC) :

```sh
export DEFAR_PG='Host=serveur;Port=5432;Database={{nomBase}};Username=…;Password=…'
export DEFAR_OIDC_ISSUER=https://identite.exemple.org/realms/defar DEFAR_OIDC_CLIENT_ID={{nom}}
dotnet publication/{{assemblage}}.dll --urls http://0.0.0.0:8080
```

Ou, avec la base fournie : `DEFAR_BASE_MOT_DE_PASSE=… DEFAR_BASE_MOT_DE_PASSE_ADMIN=… DEFAR_OIDC_ISSUER=… DEFAR_OIDC_CLIENT_ID=…
docker compose up --build` (variables détaillées en tête de `compose.yaml`).

{{#essai}}Essai (personas du jeu d'essai sans mot de passe, horloge figée, schéma `essai` recréé et données rechargées
à chaque démarrage ; **jamais sur un serveur réel**, et refusé si une configuration OIDC est présente) :

```sh
ASPNETCORE_ENVIRONMENT=Essai DEFAR_PG='Host=127.0.0.1;Port=55432;Username=defar;Database={{baseEssai}}' \
  dotnet publication/{{assemblage}}.dll --contentRoot publication --urls http://127.0.0.1:8080
```

{{/essai}}## Configuration

Variables d'environnement (ou `appsettings.json`, section `Defar`) :

| Variable | Défaut | Rôle |
|---|---|---|
| `DEFAR_PG` (ou `ConnectionStrings__Defar`) | — (obligatoire) | Chaîne de connexion Npgsql de la base PostgreSQL 16 (UTF-8, ICU) |
| `Defar__Schema` | `{{schema}}` | Schéma des tables de l'application |
| `ASPNETCORE_URLS`, `ASPNETCORE_HTTP_PORTS` | `8080` dans l'image | Adresse d'écoute |
| `DEFAR_OIDC_ISSUER` | — (obligatoire hors essai, même avec `DEFAR_OIDC_JWK_SET_URI`) | Émetteur des jetons ; l'interface web s'y connecte (code d'autorisation avec PKCE) |
| `DEFAR_OIDC_CLIENT_ID` | — | Client public de l'interface web |
| `DEFAR_OIDC_SCOPE` | `openid profile` | Portée demandée par l'interface web |
| `DEFAR_OIDC_JWK_SET_URI` | découverte OIDC | Clés de l'émetteur (`https:`, ou fichier JWKS `file:`) |
| `DEFAR_OIDC_AUDIENCES` | `{{nom}}` | Audiences admises (séparées par des virgules) ; l'audience est toujours exigée |
| `DEFAR_ADRESSE_PUBLIQUE` | — (recommandée) | Adresse publique (`https://…`) : ressource des métadonnées RFC 9728 annoncées par `WWW-Authenticate` |
| `DEFAR_OIDC_TOLERANCE` | `60s` | Écart d'horloge toléré sur les dates des jetons (`90s`, `2m`, `PT1M`) |
| `DEFAR_CORS_ORIGINES` | — | Origines admises par CORS ; vide : aucune |
| `Defar__AppliquerMigrations` | `true` | Appliquer les migrations en attente au démarrage |
| `Defar__VerifierBase` | `true` | Comparer la base au modèle au démarrage (un écart l'arrête) |
| `Defar__Annuaire__0__Login`, `…__Libelle`, `…__Roles__0` | — | Personnes connues de l'annuaire avant leur premier appel (approbateurs par rôle) |
| `DEFAR_ANNUAIRE_RAFRAICHISSEMENT` | `5m` | Délai avant de réécrire dans l'annuaire une personne inchangée |
| `DEFAR_ANNUAIRE_CONSERVATION` | sans limite | Durée après la dernière connexion au-delà de laquelle l'annuaire oublie une personne (`90d`) |
| `Logging__Console__FormatterName` | `json` | Journaux (`json` en production, `simple` à l'essai) |

Identité : l'identifiant de connexion est lu dans la revendication {{revendicationLogin}} du jeton, les rôles
applicatifs dans {{revendicationRoles}}. Rôles applicatifs du modèle : {{rolesApplicatifs}}.

## Migrations

`migrations/` est l'historique de la base : la fabrication y écrit `V1__initiale.sql` puis, à chaque modèle qui change
le schéma, `V<n>__version_<x_y_z>.sql`, avec le modèle résolu qu'elle sert (`V<n>.modele.json`). Gardez ce dossier
sous gestion de versions avec le projet (ou passez-le à la fabrication par `migrations`). Ce qui ajoute ou relâche
(tables, colonnes, index, clés étrangères, codes d'énumération ajoutés) est appliqué d'office ; ce qui pourrait
détruire ou refuser des données reste en commentaire `-- À DÉCIDER : …`, avec le SQL proposé : tranchez-le en
éditant la migration **avant** de la livrer, en remplaçant chaque ligne `-- À DÉCIDER :` par le SQL retenu (le
proposé, décommenté, ou un autre), ou par `-- DÉCIDÉ : …` pour ne rien faire. Une migration qui porte encore une
ligne `-- À DÉCIDER :` n'est pas appliquée : le démarrage est refusé.{{#aDecider}} Décisions en attente : voir `fabrication.json`
(`aDecider`).{{/aDecider}} Au démarrage, les migrations en attente sont appliquées dans l'ordre (table
`defar_migration`, une instance à la fois ; une migration déjà appliquée ne doit plus changer), puis la base est
comparée au modèle : un écart arrête le démarrage avec sa liste.

Les migrations disent aussi la version des **tables du système** qu'elles laissent dans la base (`-- Tables du système :
version N.`) : une base créée par un socle plus ancien reçoit les tables qui lui manquent (l'annuaire
`defar_utilisateur`, version 2) dans la migration suivante, même si le modèle n'a pas changé.

## Exploitation

- **Annuaire** (approbateurs `{ role }`, `roleMembers`, destinataires par rôle, libellés des auteurs) : table
  `defar_utilisateur`, partagée par les instances et gardée d'un démarrage à l'autre. Une personne y entre à sa première
  requête avec au moins un rôle de l'application ; ses rôles et son nom sont ceux de son dernier jeton. Un approbateur
  désigné par rôle doit encore porter ce rôle dans son jeton pour décider.
- **Déployer une version** : `dotnet publish` réécrit `publication/` ; pour garder la version en service intacte,
  publiez dans un dossier par version (`-o deploiement/{{version}}`) ou déployez l'image.
- **Revenir en arrière** : une version plus ancienne démarrée sur une base migrée par une plus récente le dit
  (« la base a été migrée par une version plus récente… ») ; elle démarre si la base lui reste conforme (colonnes ou
  tables en trop), sinon redéployez la version récente ou restaurez la sauvegarde prise avant la migration. N'écrivez
  pas de migration pour cela.
- **Compte de la base** (compose) : le compte de l'application n'est ni superutilisateur, ni créateur de bases ou de
  rôles ; il est créé par `base/initdb/10-compte-application.sh` à la **première** initialisation du volume. Un volume
  créé par un compose antérieur garde son ancien compte `{{nomBase}}`, superutilisateur : connecté avec lui, créez le
  superutilisateur d'administration (`CREATE ROLE postgres LOGIN SUPERUSER PASSWORD '…'`, celui de
  `DEFAR_BASE_MOT_DE_PASSE_ADMIN`), puis, connecté en `postgres`, retirez ses droits au compte de l'application
  (`ALTER ROLE "{{nomBase}}" NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`) ; il reste propriétaire de
  ses tables.
