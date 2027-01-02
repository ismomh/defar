# {{libelle}}

Application **{{nom}}** version {{version}}, fabriquée par defar pour la cible `spring-react` : le socle
defar (Spring Boot {{versionSpringBoot}}, Java 21, PostgreSQL 16) **exécute** le modèle résolu de
l'application ; il n'y a pas de code par entité ni par écran. Ce dossier est écrit par la fabrication
(`node cibles/spring-react/fabriquer.js`) : on le refabrique, on ne le modifie pas, sauf le dossier
`migrations/` (voir plus bas), et ce qui appartient à l'exploitant, `.env` et `local/` (certificats, sites du
mandataire, sauvegardes), que la fabrication ne touche jamais.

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
{{/war}}docker build -t {{imageNom}} .   # ou image par le Dockerfile, avec un démon Docker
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

Ou en conteneurs, avec la base et le mandataire HTTPS fournis : voir « Installer ».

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

{{/essai}}## Installer

Sur un serveur Linux avec Docker et compose, `flock` et `sha256sum`. Il faut dans un même dossier `compose.yaml`,
`production.env.exemple`, `base/`, `mandataire/`, `exploitation/` et l'image de l'application.

1. `docker load -i {{artifactId}}-image.tar` (ou `DEFAR_IMAGE` vers votre registre).
2. `cp production.env.exemple .env && chmod 600 .env`, puis le remplir : nom public, deux mots de passe de base tirés au
   hasard (`openssl rand -hex 24`), fournisseur d'identité.
3. Le certificat : `local/certificats/serveur.crt` (chaîne complète) et `serveur.key`. Ou `DEFAR_CERTIFICAT=acme` pour
   un nom public (Let's Encrypt), `interne` pour un essai.
4. Autorité interne : si le fournisseur d'identité, ou un service appelé, a un certificat signé par l'autorité de
   l'organisation, `exploitation/admettre-autorite.sh autorite.crt`, puis décommenter `DEFAR_JAVA_OPTIONS` dans `.env`.
5. `docker compose up -d --wait` : rend la main quand la base, l'application et le mandataire sont en bonne santé.
6. Programmer la sauvegarde (ci-dessous) et jouer une fois l'exercice de restauration, avant d'ouvrir aux utilisateurs.

Seul le mandataire est joignable de l'extérieur (443, et 80 qui y renvoie). L'application n'est publiée que sur
`127.0.0.1` (`DEFAR_ADRESSE_ECOUTE`) : elle croit les en-têtes du mandataire, on ne doit donc pas pouvoir le contourner.
Avec votre propre mandataire sur le même serveur, retirer `COMPOSE_PROFILES=https` et le diriger vers `127.0.0.1:8080` ;
il doit poser `X-Forwarded-For`, `-Proto` et `-Host` en écrasant ceux du client. L'application se connecte à la base
avec un compte sans droit de superutilisateur ni de création de rôles.

L'application démarre même si le fournisseur d'identité est arrêté : personne ne peut se connecter (`503`, le journal
dit pourquoi), et elle le retrouve seule.

## Installer une nouvelle version

Une version arrive dans un dossier de livraison (`npm run livrer` dans le dépôt defar ; `docs/livraison.md` dit qui
l'approuve). Pour la première installation, copier son dossier `installation/` sur le serveur, charger `image.tar` par
`docker load -i`, puis suivre « Installer ». Ensuite :

| Commande | Effet |
|---|---|
| `exploitation/installer-version.sh <livraison> --controler` | Vérifie la livraison et `.env`, sans rien changer, et affiche l'empreinte à comparer à celle de la fiche d'approbation |
| `exploitation/repeter.sh <sauvegarde> <livraison>` | Démarre la nouvelle version sur une copie de la base reconstruite depuis cette sauvegarde, sans rien envoyer, compte, relit, puis efface la copie ; l'application n'est pas touchée |
| `exploitation/installer-version.sh <livraison> --confirmer` | Sauvegarde, puis met la version en service ; l'interruption dure ce qu'annonce la répétition, plus la sauvegarde |
| `exploitation/installer-version.sh --revenir --confirmer` | Remet la version d'avant et les données de cette sauvegarde ; **ce qui a été saisi depuis est perdu** |

Répéter sur une sauvegarde du jour, après `--controler` et avant `--confirmer`, et rendre `local/repetition.json` à
l'analyste : ce compte rendu ne porte que des nombres et des noms du modèle. La sauvegarde, elle, ne quitte jamais
l'exploitation. Avec un écart, ne pas installer. Avant de rouvrir, se connecter et ouvrir un dossier en cours : passé ce
moment, revenir en arrière perd des saisies. Si la migration échoue, elle est annulée en entier.

Seule la version d'avant est gardée pour le retour. `local/versions/journal.log` garde une ligne par installation : date,
personne, version, empreintes, sauvegarde. Les images des versions passées restent dans Docker : garder celle de la
version d'avant, effacer les plus anciennes (`docker image rm`).

## Sauvegarder et restaurer

| Commande | Effet |
|---|---|
| `exploitation/sauvegarder.sh` | Sauvegarde la base et les fichiers déposés dans `local/sauvegardes/`, sans arrêter l'application, et garde les 14 dernières |
| `exploitation/restaurer.sh <dossier> --essai` | Exercice : reconstruit la base à côté, contrôle empreintes et fichiers, efface sa copie ; l'application n'est pas touchée |
| `exploitation/restaurer.sh <dossier> --confirmer` | Remplace les données en service ; l'ancienne base reste sous un autre nom |

Chaque nuit, et un exercice chaque semaine sur la dernière sauvegarde (`crontab -e`, dossier à adapter) :

```cron
15 2 * * *  cd /srv/{{nom}} && exploitation/sauvegarder.sh >>local/sauvegardes.log 2>&1
45 3 * * 0  cd /srv/{{nom}} && exploitation/restaurer.sh "$(ls -d local/sauvegardes/{{nom}}-*Z | tail -1)" --essai >>local/sauvegardes.log 2>&1
```

- **Copier les sauvegardes ailleurs** : sur le serveur, elles se perdent avec lui. Elles contiennent toutes les données
  en clair ; le lieu de copie doit être chiffré et d'accès restreint. Garder `.env` et les certificats à part.
- Ce qui est saisi après une sauvegarde n'y est pas : une par nuit admet jusqu'à une journée perdue. En faire plus
  souvent si ce n'est pas acceptable.
- `--a-garder` soustrait une sauvegarde au ménage ; `DEFAR_SAUVEGARDES_GARDEES` et `DEFAR_SAUVEGARDES` règlent leur
  nombre et leur dossier.
- **Serveur perdu** : installer sur un serveur neuf avec la même version, le même `.env`, puis `--confirmer`.
- Après une restauration, les événements, échéances et appels sortants qui attendaient au moment de la sauvegarde
  repartent : un service appelé peut recevoir une seconde fois un appel (même clé `Idempotency-Key`).
- Effacer l'ancienne base (`…_avant_<instant>`) une fois la restauration vérifiée : elle contient encore les données.

Ces scripts servent l'installation par compose. Avec une base gérée ailleurs, sauvegarder la base d'abord, le dossier
des fichiers ensuite, dans cet ordre.

## Superviser

`exploitation/etat.sh` dit en une fois ce qui tourne et ce qui demande une intervention : conteneurs, version et modèle en
service, connexion des utilisateurs, certificat, dernière sauvegarde, place sur les disques, traitements et appels sortants
en échec. Il ne lit aucune donnée de l'application et ne modifie rien. Sortie `0` : tout va bien ; `1` : à surveiller (⚠) ;
`2` : à traiter maintenant (✘).

Toutes les quinze minutes, avec un courriel seulement s'il y a quelque chose à faire (le serveur doit savoir en envoyer) :

```cron
MAILTO=exploitation@exemple.org
*/15 * * * *  cd /srv/{{nom}} && exploitation/etat.sh --silencieux
```

Un outil de supervision peut appeler la même commande et lire son code de sortie. Un serveur éteint n'envoie rien : faire
aussi surveiller l'adresse publique (`/sante`) depuis une autre machine.

| Variable | Défaut | Seuil |
|---|---|---|
| `DEFAR_ALERTE_CERTIFICAT` | `21` | Jours avant l'expiration du certificat |
| `DEFAR_ALERTE_SAUVEGARDE` | `26` | Âge de la dernière sauvegarde, en heures |
| `DEFAR_ALERTE_DISQUE` | `80` | Occupation d'un disque, en % (✘ à 95) |

**Rejouer ce qui a échoué.** Ce qui suit un acte (une action métier, une création) peut échouer : aucune ligne budgétaire
ouverte, par exemple. L'acte reste acquis, et la suite n'a rien laissé derrière elle. Une fois la cause corrigée dans
l'application :

```bash
exploitation/rejouer.sh                  # les échecs et leur raison
exploitation/rejouer.sh <identifiant>    # en rejouer un ; --tous pour tous
```

L'application rejoue dans la minute, sur les données du jour. Un nouvel échec revient dans la liste avec sa raison.

**Savoir qui s'est vu refuser un accès.** Chaque refus d'une personne connectée laisse une ligne « Accès refusé à », avec son
identifiant, la page demandée et la raison, sans aucune valeur. Ces lignes vivent dans les journaux des conteneurs, pas dans
la base : les garder plus longtemps est à votre charge, selon la durée que fixe votre organisation.

```bash
docker compose logs --no-log-prefix application | grep "Accès refusé"
```

**Une personne signale une panne.** Le message d'erreur porte une « référence à communiquer ». Elle mène aux lignes de
journal de sa requête :

```bash
docker compose logs --no-log-prefix application | grep 9f3c51d2a07be846
```

Les réponses en erreur du serveur (`5xx`) et les requêtes de plus de deux secondes (`DEFAR_REQUETE_LENTE`) sont
journalisées, sans la personne, ni ce qu'elle a cherché, ni valeur métier. Chaque ligne porte la version de l'application et
le nom de l'installation (`DEFAR_ENVIRONNEMENT`).

## Configuration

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
| `DEFAR_COURRIEL_…` | — (aucun envoi) | Serveur de messagerie des notifications : voir « Courriels », ci-dessous |
| `DEFAR_THEMES` | — (thème standard) | Fichier des thèmes de l'organisation : voir « Thèmes », ci-dessous |
| `DEFAR_REPRISE_DE_DONNEES_JUSQUA` | — (fermée) | Si l'application déclare une reprise de données : instant jusqu'auquel elle est ouverte, date-heure ISO 8601 avec fuseau (`2027-03-31T18:00:00+00:00`) ; absente, sans fuseau ou passée, la reprise est fermée (les lots restent lisibles). Lue au démarrage et journalisée : l'ouvrir ou la fermer demande un redémarrage |
| `DEFAR_REPRISE_DE_DONNEES_MOTIF` | — | Motif de la fenêtre de reprise, servi tel quel à la page de reprise (`window.reason`) ; texte libre de l'exploitant, sans donnée de personne |
| `DEFAR_ANNUAIRE_RAFRAICHISSEMENT` | `5m` | Délai avant de réécrire dans l'annuaire une personne dont le jeton n'a changé ni de nom ni de rôles (précision de la dernière connexion) |
| `DEFAR_ANNUAIRE_PERSONNES_0_LOGIN`, `…_LIBELLE`, `…_ROLES` | — | Personnes connues de l'annuaire avant de s'être présentées (`0`, `1`… ; rôles séparés par des virgules) |
| `DEFAR_ANNUAIRE_CONSERVATION` | — (sans limite) | Durée au-delà de laquelle une personne qui ne s'est plus connectée est oubliée (ex. `90d`) : plus approbatrice ni destinataire, ligne supprimée |
| `DEFAR_GESTION_PORT` | `8081` | Port de gestion (santé, métriques) ; à ne pas exposer publiquement |
| `DEFAR_GESTION_DETAILS` | `never` | Détail de la santé (`always` sur un réseau d'exploitation) |
| `DEFAR_JOURNAUX_FORMAT` | `ecs` | Journaux JSON (`ecs`, `logstash`, `gelf`) |
| `DEFAR_ENVIRONNEMENT` | `production` | Nom de l'installation dans chaque ligne de journal |
| `DEFAR_REQUETE_LENTE` | `2s` | Durée au-delà de laquelle une requête est journalisée (`0` : jamais) |
| `DEFAR_DELAI_ARRET` | `30s` | Délai laissé aux requêtes en cours à l'arrêt |
| `DEFAR_EN_TETES_MANDATAIRE` | `none` | `native` derrière un mandataire inverse qui pose `X-Forwarded-*` |

### Thèmes

Les couleurs des applications de votre organisation tiennent dans un seul fichier `themes.json`, le même pour toutes. Il
nomme un ou plusieurs thèmes et, avec `default`, celui des applications qui n'en demandent aucun. Déposez-le sous
`local/themes/themes.json`, posez `DEFAR_THEMES=/themes/themes.json` dans `.env`, puis redémarrez l'application.

Un fichier fautif, ou un thème demandé par l'application et absent du fichier, n'empêche jamais de démarrer : l'application
prend le thème par défaut, ou le thème standard, et l'écrit dans ses journaux (« Thème : … »). La forme du fichier et le
contrôle des contrastes à faire avant de le livrer sont décrits dans `docs/conception-themes-organisation.md` du dépôt defar.

### Courriels

Une notification qui porte le canal courriel part aussi à l'adresse inscrite sur la fiche de la personne, avec un lien
vers l'application. Rien ne part tant que `DEFAR_COURRIEL_SERVEUR` est vide, et les notifications émises avant
l'activation ne sont pas envoyées après coup.

| Variable | Défaut | Rôle |
|---|---|---|
| `DEFAR_COURRIEL_SERVEUR` | — (aucun envoi) | Nom du serveur SMTP |
| `DEFAR_COURRIEL_PORT` | `587` | Port |
| `DEFAR_COURRIEL_CHIFFREMENT` | `starttls` | `starttls` (exigé du serveur), `tls`, ou `aucun` (relais interne, refusé avec un mot de passe) ; le nom du certificat est vérifié |
| `DEFAR_COURRIEL_UTILISATEUR`, `DEFAR_COURRIEL_MOT_DE_PASSE` | — | Compte d'envoi, s'il en faut un |
| `DEFAR_COURRIEL_EXPEDITEUR` | — (obligatoire avec un serveur) | Adresse d'envoi ; quelqu'un doit relever les retours d'erreur qui y arrivent |
| `DEFAR_COURRIEL_DEBIT` | `30` | Messages par minute et par instance |
| `DEFAR_COURRIEL_DETOURNER_VERS` | — | Envoie tout à cette seule adresse : en recette, ou sur une copie de la production, dont les adresses sont réelles |

`DEFAR_ADRESSE_PUBLIQUE` devient obligatoire : c'est la base des liens. Un réglage fautif arrête le démarrage en le
nommant. Un message que le serveur ne prend pas est retenté pendant 24 heures, puis abandonné ; une adresse refusée ne
l'est pas. Le suivi est sur le port de gestion : `/actuator/metrics/defar.courriels` (nombre par état : `envoye`,
`a_reprendre`, `echec`, `expire`, `sans-adresse`…) et `/actuator/metrics/defar.courriels.attente` (âge, en secondes, du
plus ancien message en attente). Les journaux nomment la personne par son identifiant de connexion, jamais son adresse.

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
- les entités et attributs **renommés dans le studio** (`renames.json`, à la racine du projet, ou
  une trace donnée par `--renommages <fichier>`) deviennent `ALTER … RENAME` : données gardées. Un renommage déjà
  consommé par une migration précédente n'est jamais rejoué. Versionnez `renames.json` avec le projet :
  sans lui, un renommage retombe sur « À DÉCIDER » ;
- les suppressions, les renommages sans trace et les changements de type sont **en commentaire**, marqués
  `-- À DÉCIDER : …`. Relisez la migration, jouez ou non l'instruction proposée, et remplacez la marque par
  `-- DÉCIDÉ (votre décision) : …`, puis refabriquez. Une migration qui garde une marque « À DÉCIDER » est
  **refusée au démarrage** (« n'est pas tranchée ») ; `fabriquer.js --strict` refuse même de construire.

Au démarrage, Flyway applique les migrations, puis le socle vérifie que la base correspond au modèle et
**refuse de démarrer** sinon, en disant ce qui manque. Ne modifiez jamais une migration déjà appliquée : écrivez
la suivante.

Revenir en arrière : sauvegardez (`exploitation/sauvegarder.sh --a-garder`) avant de déployer une version qui la migre. L'ancienne version démarre
encore sur une base migrée si la nouvelle n'a fait qu'ajouter (avertissement « la base est en version … ») ;
après un renommage, une suppression ou un changement de type, elle refuse de démarrer et le dit : redéployez la
version récente, ou restaurez la sauvegarde.

## Exploitation

- Santé : `http://hôte:8081/actuator/health` (`/liveness`, `/readiness`, et `/connexion` : le fournisseur
  d'identité répond) ; métriques : `/actuator/metrics` ; versions et empreinte du modèle : `/actuator/info`. Sonde simple sur le port public : `/sante`.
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
