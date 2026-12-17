# {{libelle}}

Application **{{nom}}** version {{version}}, fabriquée par defar pour la cible `spring-react` : le socle
defar (Spring Boot {{versionSpringBoot}}, Java 21, PostgreSQL 16) **exécute** le modèle résolu de
l'application ; il n'y a pas de code par entité ni par écran. Ce dossier est écrit par la fabrication
(`node cibles/spring-react/fabriquer.js`) : on le refabrique, on ne le modifie pas, sauf le dossier
`migrations/` (voir plus bas).

| Contenu | Où |
|---|---|
| Modèle résolu (`defar-modele/1`) | `src/main/resources/defar/modele.json` |
{{#essai}}| Jeu d'essai (personas, horloge, données) | `src/main/resources/defar/essai.json` |
{{/essai}}| Parties à implémenter (îlots Java, `@Ilot`) | `src/main/java/defar/ilots/` |
| Migrations Flyway | `src/main/resources/db/migration/` (copiées de `migrations/`) |
| Interface web construite | `src/main/resources/static/` |
| Classe de lancement | `src/main/java/{{cheminPaquetage}}/Application.java` |

Conditionnement : **{{packaging}}**{{#war}} (à déposer dans un Tomcat 11, ou à lancer par `java -jar`){{/war}}.

## Construire

Le socle (`defar:defar-socle:{{versionSocle}}`) doit être dans le dépôt Maven local
(`mvn -f cibles/spring-react/pom.xml -pl socle -am install` dans le dépôt defar ; la fabrication le fait).

```sh
mvn package                     # target/{{artifactId}}.{{packaging}}
{{^war}}mvn package jib:buildTar        # + target/{{artifactId}}-image.tar : image OCI, sans démon Docker
{{/war}}docker build -t {{artifactId}}:{{version}} .   # ou image par le Dockerfile, avec un démon Docker
```
{{^war}}

Image OCI (Jib) : base `{{imageBase}}` (`-Ddefar.image.base=…` ; une archive locale : `tar:///chemin/base.tar`),
nom `{{imageNom}}` (`-Ddefar.image.nom=…`), format OCI (`-Ddefar.image.format=Docker` pour l'archive de
`docker save`). Utilisateur `10001:0`, ports 8080 et 8081, volume `/fichiers`. Charger : `docker load -i
target/{{artifactId}}-image.tar` (Docker 25 et suivants) ou `podman load -i …` ; pousser :
`skopeo copy oci-archive:target/{{artifactId}}-image.tar docker://<registre>/{{artifactId}}:{{version}}`.
{{/war}}

## Démarrer

Production (PostgreSQL migré par Flyway au démarrage, jetons OIDC) :

```sh
export DEFAR_BASE_URL=jdbc:postgresql://serveur:5432/{{nomBase}} DEFAR_BASE_UTILISATEUR=… DEFAR_BASE_MOT_DE_PASSE=…
export DEFAR_OIDC_ISSUER=https://identite.exemple.org/realms/defar DEFAR_OIDC_CLIENT_ID={{nom}}
mkdir -p deploiement/{{version}} && cp target/{{artifactId}}.{{packaging}} deploiement/{{version}}/
java -jar deploiement/{{version}}/{{artifactId}}.{{packaging}}
```

Lancez toujours une **copie** de l'artefact (ou l'image), jamais `target/` d'un dossier qu'on refabrique : une
fabrication réécrit `target/{{artifactId}}.{{packaging}}` sous l'instance en marche, dont l'arrêt en douceur échoue
alors (`EOFException` du chargeur de Spring Boot, « Graceful shutdown » jamais atteint).

Ou, avec la base fournie (`compose.yaml`, variables documentées en tête du fichier) :
`DEFAR_BASE_MOT_DE_PASSE=… DEFAR_BASE_MOT_DE_PASSE_ADMIN=… DEFAR_OIDC_ISSUER=… DEFAR_OIDC_CLIENT_ID=… docker compose up -d`.
L'application s'y connecte avec un compte propriétaire du schéma, sans droit de superutilisateur ni de création
de rôles (`base/initdb/10-compte-application.sh`, joué à la première initialisation du volume).

Essai d'intégration avec Keycloak en mode dev (royaume `keycloak/{{nom}}.json` : un utilisateur par persona,
mot de passe `defar-essai` ; **jamais sur un serveur réel**) :
`docker compose --env-file integration.env --profile integration up -d`, puis
http://localhost:{{portIntegration}} (application) et http://localhost:{{portKeycloakIntegration}} (Keycloak).

{{#essai}}Essai (personas du jeu d'essai sans mot de passe, horloge figée, données rechargées à chaque démarrage ;
**jamais sur un serveur réel**) :

```sh
DEFAR_ESSAI_JDBC_URL='jdbc:postgresql://127.0.0.1:55432/{{baseEssai}}?user=defar' \
  java -jar target/{{artifactId}}.{{packaging}} --spring.profiles.active=essai
```

{{/essai}}## Configuration

Tout se règle par variables d'environnement (`src/main/resources/application.properties`).

| Variable | Défaut | Rôle |
|---|---|---|
| `DEFAR_PORT` | `8080` | Port HTTP de l'application et de son interface web |
| `DEFAR_BASE_URL` | — (obligatoire) | Adresse JDBC de la base PostgreSQL 16 (UTF-8, `LC_CTYPE` UTF-8) |
| `DEFAR_BASE_UTILISATEUR`, `DEFAR_BASE_MOT_DE_PASSE` | — | Compte de la base |
| `DEFAR_BASE_CONNEXIONS` | `10` | Taille du réservoir de connexions |
| `DEFAR_OIDC_ISSUER` | — (obligatoire) | Émetteur des jetons ; l'interface web s'y connecte (code d'autorisation avec PKCE) |
| `DEFAR_OIDC_CLIENT_ID` | — | Client public de l'interface web |
| `DEFAR_OIDC_SCOPE` | `openid profile` | Portée demandée par l'interface web |
| `DEFAR_OIDC_JWK_SET_URI` | découverte OIDC | Clés de l'émetteur (`https:`, ou fichier JWKS `file:`) |
| `DEFAR_OIDC_AUDIENCES` | `{{nom}}` | Audiences admises (séparées par des virgules) ; toujours contrôlée : vide, le nom de l'application, que pose le royaume Keycloak généré |
| `DEFAR_ADRESSE_PUBLIQUE` | — | Adresse publique de l'application : nomme la ressource dans ses métadonnées (RFC 9728) et dans `WWW-Authenticate` ; sans elle, déduite de l'en-tête `Host` |
| `DEFAR_OIDC_TOLERANCE` | `60s` | Écart d'horloge toléré sur l'expiration des jetons |
| `DEFAR_CORS_ORIGINES` | — | Origines admises par CORS ; vide : aucune |
| `DEFAR_FICHIERS_STOCKAGE` | `base` | `base` ou `disque` |
| `DEFAR_FICHIERS_DOSSIER` | — | Dossier du stockage `disque` (partagé par les instances) |
| `DEFAR_FICHIERS_TAILLE_MAXIMALE` | `12MB` | Taille maximale d'un fichier déposé |
| `DEFAR_REPRISE` | `PT1M` | Intervalle du traitement des échéances, des minuteurs et des événements en attente |
| `DEFAR_APPELS_PARALLELES` | `4` | Appels sortants envoyés en même temps par une instance (fils de l'expéditeur) |
| `DEFAR_APPELS_CONSERVATION` | `P30D` | Durée de conservation des appels sortants réussis (les appels en échec restent jusqu'à leur traitement) |
| `DEFAR_SERVICE__<MODULE>__<SERVICE>__…` | — | Adresse (`__URL`) et secrets de chaque service appelé par l'application : la liste est dans le bon de livraison (« Services et traitements planifiés ») ; une variable obligatoire absente arrête le démarrage en la nommant. `__HTTP_ADMIS=oui` admet une adresse `http:` |
| `DEFAR_REPRISE_DE_DONNEES_JUSQUA` | — (fermée) | Si l'application déclare une reprise de données : instant jusqu'auquel elle est ouverte, date-heure ISO 8601 avec fuseau (`2027-03-31T18:00:00+00:00`) ; absente, sans fuseau ou passée, la reprise est fermée (les lots restent lisibles). Lue au démarrage et journalisée : l'ouvrir ou la fermer demande un redémarrage |
| `DEFAR_REPRISE_DE_DONNEES_MOTIF` | — | Motif de la fenêtre de reprise, servi tel quel à la page de reprise (`window.reason`) ; texte libre de l'exploitant, sans donnée de personne |
| `DEFAR_ANNUAIRE_RAFRAICHISSEMENT` | `5m` | Délai avant de réécrire dans l'annuaire une personne dont le jeton n'a changé ni de nom ni de rôles (précision de la dernière connexion) |
| `DEFAR_ANNUAIRE_PERSONNES_0_LOGIN`, `…_LIBELLE`, `…_ROLES` | — | Personnes connues de l'annuaire avant de s'être présentées (`0`, `1`… ; rôles séparés par des virgules) |
| `DEFAR_ANNUAIRE_CONSERVATION` | — (sans limite) | Durée au-delà de laquelle une personne qui ne s'est plus connectée est oubliée (ex. `90d`) : plus approbatrice ni destinataire, ligne supprimée |
| `DEFAR_GESTION_PORT` | `8081` | Port de gestion (santé, métriques) ; à ne pas exposer publiquement |
| `DEFAR_GESTION_DETAILS` | `never` | Détail de la santé (`always` sur un réseau d'exploitation) |
| `DEFAR_JOURNAUX_FORMAT` | `ecs` | Journaux JSON (`ecs`, `logstash`, `gelf`) |
| `DEFAR_DELAI_ARRET` | `30s` | Délai laissé aux requêtes en cours à l'arrêt |
| `DEFAR_EN_TETES_MANDATAIRE` | `none` | `native` derrière un mandataire inverse qui pose `X-Forwarded-*` |

Identité : l'identifiant de connexion est lu dans la revendication {{revendicationLogin}} du jeton, les
rôles applicatifs dans {{revendicationRoles}}. Rôles applicatifs du modèle : {{rolesApplicatifs}}.
Le jeton doit porter `exp`, l'émetteur `DEFAR_OIDC_ISSUER` (exigé même avec `DEFAR_OIDC_JWK_SET_URI`) et l'une
des audiences admises ; son type (`typ`) est `JWT`, `at+jwt` (RFC 9068) ou absent. Le nom affiché d'un
utilisateur sans fiche vient de la revendication `name` : réservez sa modification à l'administrateur du
fournisseur (le royaume généré le fait).

Fournisseur d'identité : déclarer pour l'interface web un client public (code d'autorisation avec PKCE),
dont l'adresse de retour est `<adresse de l'application>/oidc/retour`, le retour après déconnexion
`<adresse de l'application>/`, et l'origine web `<adresse de l'application>` (appels CORS au point de jetons).
Keycloak range les noms d'utilisateur en minuscules : si les identifiants de connexion ont des majuscules,
les porter par un attribut rendu dans la revendication ci-dessus (exemple : `cibles/spring-react/outils/royaume-keycloak.mjs` du dépôt defar).

## Migrations

`migrations/` garde l'historique (à versionner avec le projet) : `V<n>__….sql`, le modèle résolu que chacune sert
(`V<n>.modele.json`) et la trace des renommages connue quand elle a été écrite (`V<n>.renommages.json`). À chaque
fabrication, le nouveau modèle est comparé au dernier :

- les ajouts (tables, colonnes, index, clés, codes, unicité sans doublon) sont écrits dans la nouvelle migration et
  appliqués d'office ;
- les entités et attributs **renommés dans le studio** (propositions acceptées, `<projet>/.defar/propositions/`, ou
  une trace donnée par `--renommages <fichier>`) deviennent `ALTER … RENAME` : données gardées. Un renommage déjà
  consommé par une migration précédente n'est jamais rejoué. Versionnez `.defar/propositions/` (ou passez la trace
  par `--renommages`) : sans elle, un renommage retombe sur « À DÉCIDER » ;
- les suppressions, les renommages sans trace et les changements de type sont **en commentaire**, marqués
  `-- À DÉCIDER : …`. Relisez la migration, jouez ou non l'instruction proposée, et remplacez la marque par
  `-- DÉCIDÉ (votre décision) : …`, puis refabriquez. Une migration qui garde une marque « À DÉCIDER » est
  **refusée au démarrage** (« n'est pas tranchée ») ; `fabriquer.js --strict` refuse même de construire.

Au démarrage, Flyway applique les migrations, puis le socle vérifie que la base correspond au modèle et
**refuse de démarrer** sinon, en disant ce qui manque. Ne modifiez jamais une migration déjà appliquée : écrivez
la suivante.

Revenir en arrière : sauvegardez la base avant de déployer une version qui la migre. L'ancienne version démarre
encore sur une base migrée si la nouvelle n'a fait qu'ajouter (avertissement « la base est en version … ») ;
après un renommage, une suppression ou un changement de type, elle refuse de démarrer et le dit : redéployez la
version récente, ou restaurez la sauvegarde.

## Exploitation

- Santé : `http://hôte:8081/actuator/health` (`/liveness`, `/readiness`) ; métriques :
  `/actuator/metrics` ; informations : `/actuator/info`. Sonde simple sur le port public : `/sante`.
- Journaux : JSON sur la sortie standard (un objet par ligne).
- Arrêt propre (`SIGTERM`) : les requêtes en cours se terminent, puis le traitement périodique.
- Plusieurs instances : possible derrière un répartiteur, sans session collante (l'API est sans état).
  Le traitement périodique ne tourne que sur une instance à la fois (verrou consultatif PostgreSQL) ;
  la livraison des événements prend chaque événement sous verrou. Avec `DEFAR_FICHIERS_STOCKAGE=disque`,
  le dossier doit être partagé.
- Annuaire : table `defar_utilisateur` (identifiant de connexion, nom, rôles applicatifs du dernier jeton,
  première et dernière connexion), alimentée à chaque requête authentifiée et partagée par les instances.
  Elle sert aux membres d'un rôle (approbateurs, destinataires) et au nom affiché d'un utilisateur sans fiche.
  Une personne qui ne s'est jamais connectée n'y est pas (sauf si elle est déclarée par
  `DEFAR_ANNUAIRE_PERSONNES_*`), ni un porteur de jeton sans aucun rôle de l'application ; supprimer une ligne fait
  oublier la personne jusqu'à sa prochaine connexion, et `DEFAR_ANNUAIRE_CONSERVATION` le fait d'office (données
  personnelles). Une personne qui a perdu un rôle dans le fournisseur le garde dans la table jusqu'à sa prochaine
  connexion, mais ne décide pas d'une approbation sans porter le rôle dans son jeton du moment.
