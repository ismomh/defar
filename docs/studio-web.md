# Studio Web : ce qui est fait

Le Studio Web sert le studio de l'analyste à plusieurs personnes et sur plusieurs projets, dans un navigateur. Raisons et suite : [`conception-studio-web.md`](conception-studio-web.md) (DA-25). Le studio local (`npm run studio`) ne change pas.

**Fait :** la passerelle (page de connexion et comptes du studio, fournisseur d'identité en option, droits, main, projets, un processus par projet, essai sur sa propre adresse, journal), les versions et le nom de la personne sur chaque acte, l'export et l'import, la fabrication d'une application à télécharger (DA-38), l'assistant partagé (éteint sans clé), les agents extérieurs par MCP (DA-39).
**Pas encore :** accueil et écrans des membres, des versions et de l'import (maquette UX-E) ; d'ici là, ils passent par l'API ci-dessous. **Contenu fictif seulement** tant que le studio n'est pas chez l'organisation.

## Lancer

```bash
npm ci
(cd clients/web && npm ci && npm run build)   # interface de « Essayer »
npm run studio-web -- inviter oumar@exemple.test    # premier accès de l'administrateur
npm run studio-web                                  # réglé par l'environnement
npm run studio-web -- admettre awa@exemple.test
npm run studio-web -- installer examples/conges "Gestion des congés" --responsable awa@exemple.test
```

`inviter` et `admettre` affichent un lien à transmettre soi-même à la personne : elle y choisit son mot de passe.

`installer` copie un projet existant, code compris : c'est un acte de l'exploitant, qui répond de ce code. Les fichiers cachés (`.defar`, `.git`) ne sont pas copiés.

## Installer sur un serveur

Il faut un serveur Linux (4 processeurs, 8 Go de mémoire et 50 Go de disque ; la première construction des images prend une dizaine de minutes), les ports 80 et 443 ouverts, et **deux noms** qui mènent à son adresse. Rien d'autre : ni base de données, ni Keycloak, ni service payant. Fichiers : [`deploiement/studio-web/`](../deploiement/studio-web/).

```bash
curl -fsSL https://get.docker.com | sh
git clone https://github.com/ismomh/defar.git && cd defar/deploiement/studio-web
cp reglages.env.exemple .env && chmod 600 .env    # les deux noms, votre identifiant, la mémoire
docker compose up -d --build --wait
docker compose exec studio node bin/studio-web.js inviter vous@exemple.org   # le lien pour choisir votre mot de passe
```

Les certificats sont demandés et renouvelés tout seuls. Sans nom de domaine, pour un essai, `studio.203-0-113-7.sslip.io` et `essai-studio.203-0-113-7.sslip.io` mènent à l'adresse `203.0.113.7` (service gratuit d'un tiers).

- **Mettre à jour :** `./sauvegarder.sh`, puis `git pull` et `docker compose up -d --build --wait`. Les sessions sont fermées ; les brouillons restent. Une fabrication en cours reprend. Les anciennes images prennent de la place : `docker image prune` les retire.
- **Sauvegarder :** `./sauvegarder.sh`, sans arrêt, 14 gardées. Tous les jours par `crontab -e` : `0 3 * * * /chemin/defar/deploiement/studio-web/sauvegarder.sh`. **Copier ces fichiers ailleurs** : sur le même disque, ils se perdent avec lui. Ils contiennent les empreintes des mots de passe et les conversations. Les applications fabriquées n'y sont pas : garder à part le fichier d'une version installée.
- **Restaurer :** `./restaurer.sh <fichier> --remplacer`.
- **Autres commandes :** `docker compose exec studio node bin/studio-web.js admettre|inviter|installer …`.

`deploiement/studio-web/essai.mjs` joue tout cela dans de vrais conteneurs et un navigateur : premier accès, projet, publication, essai, export, application fabriquée et téléchargée, sauvegarde, perte des données, restauration. L'intégration continue le rejoue. Il ne publie ses ports que sur 127.0.0.1 (`compose.essai.yaml`).

### Derrière Cloudflare

Quand le domaine est géré par Cloudflare, un **tunnel** (`compose.cloudflare.yaml`, service `cloudflared`) relie le serveur à Cloudflare par une liaison sortante. Cloudflare porte HTTPS pour les visiteurs ; le serveur ne publie aucun port web et n'a aucun certificat à gérer.

1. Dans Cloudflare, **Networking > Tunnels > Create Tunnel**, puis copier le jeton de la commande proposée. Dans `.env`, sur le serveur seulement : `COMPOSE_FILE=compose.yaml:compose.cloudflare.yaml` et `DEFAR_CLOUDFLARE_JETON=<jeton>`.
2. Dans le tunnel, **Routes > Add route > Published application**, une fois pour chacun des deux noms, avec la même adresse de service : `http://mandataire:80`.
3. `docker compose up -d --build --wait` : la commande échoue si le tunnel ne joint pas Cloudflare. Pour mettre le tunnel à jour : `docker compose pull tunnel mandataire`, puis la même commande.

- **Noms.** Le certificat gratuit de Cloudflare couvre `studio.exemple.org`, pas `studio.interne.exemple.org` : garder les deux noms au premier niveau.
- **Limites de Cloudflare** (offre gratuite) : 100 Mo par envoi, plus que les 60 Mo admis ici ; 125 secondes sans aucune réponse, quand le studio en admet 60 et que son flux envoie un signe toutes les 15 secondes.
- **Pages.** Caddy interdit à Cloudflare de garder ou de réécrire quoi que ce soit (`no-transform`, `CDN-Cache-Control`) : il masquerait sinon les adresses de courriel des pages. Un studio arrêté répond 503, car Cloudflare remplace par sa propre page les réponses 502 et 504.
- **Ce que Cloudflare voit.** Il déchiffre le trafic, mots de passe compris, comme tout frontal qui porte HTTPS. À peser avant toute donnée réelle.
- L'adresse du visiteur n'est ni lue ni gardée par le studio.

`essai.mjs --cloudflare` rejoue l'essai d'installation dans cette forme, Cloudflare simulé ; le vrai tunnel demande un compte et n'est pas joué par l'intégration continue. Il a servi à la première mise en ligne, le 26 décembre 2026 (connexion et « Essayer » vérifiés).

### Donner un accès à Claude

Facultatif, et **décidé par l'exploitant seul** : [`deploiement/studio-web/acces/`](../deploiement/studio-web/acces/) laisse Claude agir sur le serveur depuis une session dans le cloud, où SSH est bloqué, sans passer par le poste de l'exploitant.

**La clé vaut un accès complet** : tout lire, tout changer, tout effacer, secrets et sauvegardes compris. Toute session Claude de l'environnement où elle est rangée peut s'en servir, y compris pour un autre projet. À proscrire dès qu'un serveur porte une donnée réelle ([`usage-ia.md`](usage-ia.md)).

Deux serrures, vérifiées par deux programmes : **Cloudflare Access** arrête toute requête sans son jeton de service avant qu'elle n'atteigne le serveur, puis `acces.py` exige sa propre clé. Un défaut de l'un, ou la perte d'un seul des deux secrets, ne suffit pas à entrer. Rangés au même endroit, ils se perdraient ensemble : fermer alors l'accès.

1. Dans Cloudflare, **Zero Trust > Access controls > Service credentials > Service Tokens** : créer un jeton de service et garder son « Client ID » et son « Client Secret ».
2. **Access controls > Applications** : créer une application « self-hosted » sur un troisième nom, avec une seule règle, d'action **Service Auth**, qui inclut ce jeton (sélecteur « Service Token »). À faire **avant** la route, pour que le nom ne soit jamais ouvert sans elle.
3. Créer un **second tunnel**, à part de celui du studio (relancer le studio ne coupe donc pas l'accès), avec une route vers ce troisième nom et l'adresse de service `http://127.0.0.1:8790`.
4. Sur le serveur, dans son propre terminal : `deploiement/studio-web/acces/installer.sh`. Il demande le jeton du tunnel, installe le service système `defar-acces`, puis montre la clé une seule fois ; le disque n'en garde que l'empreinte.
5. Dans les réglages de l'environnement Claude, **Network secrets > Add secret** : le troisième nom dans « Allowed websites », puis trois en-têtes dans « Custom headers », `Authorization` (préfixe `Bearer`, la clé), `CF-Access-Client-Id` et `CF-Access-Client-Secret` (sans préfixe). Le réseau les ajoute à la requête ; la session ne les voit pas.
6. Vérifier depuis un autre poste que `curl -i https://<nom>/commandes` est refusé par Cloudflare, et non par « clé absente ou refusée », la réponse du serveur.

- **Utiliser :** `DEFAR_ACCES=https://<nom> python3 deploiement/studio-web/acces/executer.py '<commande>'`. Une coupure n'arrête pas la commande.
- **Relire ce qui a été fait :** `journalctl -u defar-acces`.
- **Changer la clé :** `installer.sh --nouvelle-cle`. **Fermer l'accès :** `installer.sh --couper`, ou retirer le jeton de service chez Cloudflare.

## Réglages

| Variable | Sens |
|---|---|
| `DEFAR_STUDIO_DONNEES` | dossier des données (projets, registre, journal) ; à sauvegarder |
| `DEFAR_STUDIO_ADRESSE` | adresse publique du studio, sans chemin |
| `DEFAR_STUDIO_ADRESSE_ESSAI` | adresse publique de l'essai ; un **autre nom**, car un cookie ne distingue pas les ports |
| `DEFAR_STUDIO_OIDC_EMETTEUR`, `_CLIENT`, `_SECRET` | **facultatif** : fournisseur d'identité (Keycloak…), proposé sur la page de connexion en plus des comptes du studio ; retour à déclarer chez lui : `<adresse>/connexion/retour` |
| `DEFAR_STUDIO_COMPTES` | `non` : seul le fournisseur d'identité ouvre le studio |
| `DEFAR_STUDIO_OIDC_IDENTIFIANT` | information comparée à l'identifiant d'une personne admise (défaut `email`, qui doit être vérifié par le fournisseur) |
| `DEFAR_STUDIO_OIDC_PORTEE` | portée demandée (défaut `openid profile email`) |
| `DEFAR_STUDIO_ADMINISTRATEUR` | identifiant admis comme administrateur au premier lancement |
| `DEFAR_STUDIO_IA_CLE` | clé d'un compte commercial Anthropic ; absente, l'assistant est éteint (voir plus bas avant de la poser) |
| `DEFAR_STUDIO_IA_PLAFOND_MOIS`, `_PLAFOND_PROJET` | dépense mensuelle maximale en USD, pour le studio (obligatoire avec une clé) et par projet (la même à défaut) |
| `DEFAR_STUDIO_IA_MODELE` | modèle, parmi ceux dont le tarif est connu (`src/assistant/moteurs/api.js`) |
| `DEFAR_STUDIO_FABRIQUE` | dossier partagé avec la fabrique ; absent, le studio ne fabrique pas (`compose.yaml` le règle) |
| `DEFAR_THEMES` | fichier des thèmes d'organisation proposés dans « Application », « Apparence » ([conception](conception-themes-organisation.md)). L'image en porte un, `deploiement/studio-web/themes.json`, sans thème par défaut : aucun n'est imposé aux projets |
| `DEFAR_STUDIO_HOTE`, `_PORT`, `_PORT_ESSAI` | écoute (défaut `127.0.0.1`, 8780 et 8781) |
| `DEFAR_STUDIO_CATALOGUE`, `DEFAR_WF` | catalogue des modules ; copie locale de wf, pour les maquettes (sinon le CDN) |

`https` est obligatoire hors de la machine ; un mandataire porte les certificats et transmet l'en-tête `Host` tel quel. Un réglage absent ou dangereux arrête le lancement. Dans un réseau de conteneurs fermé, `DEFAR_STUDIO_OIDC_SANS_TLS=oui` admet un fournisseur en `http`.

## Ce que la passerelle garantit

- **Comptes du studio.** L'administrateur admet une personne et lui transmet un lien, valable sept jours et une fois. Elle choisit son mot de passe : 12 caractères au moins, sans son nom. Seule une empreinte scrypt salée est gardée, dans `studio/comptes.json`. Au cinquième essai manqué, l'attente commence à une minute et double jusqu'à quinze ; la réponse ne dit jamais si un compte existe. Mot de passe oublié : un nouveau lien. Changer de mot de passe ferme les autres sessions. Il n'y a pas de second facteur : pour l'exiger, brancher un fournisseur d'identité et poser `DEFAR_STUDIO_COMPTES=non`.
- **Fournisseur d'identité, en option.** Code OIDC avec PKCE. Une personne admise est liée à son compte à sa première venue ; ensuite, un autre compte au même courriel n'entre pas.
- **Session.** Le navigateur ne reçoit qu'un cookie illisible par la page. Session : 12 heures, ou 2 heures sans activité. Un redémarrage déconnecte tout le monde, sans perte de travail. Expirée pendant un travail, elle se redonne sur place : la page garde la saisie en cours et ne la remet qu'à la même personne. Un lien ou un rechargement ramène à la page interne où l'on était.
- **Droits.** Lecteur, concepteur, responsable, vérifiés à chaque requête par la table fermée de `src/studio-web/droits.js`. Une route nouvelle du studio fait échouer un test tant qu'elle n'y est pas classée. Un non-membre, administrateur compris, reçoit « introuvable ».
- **Le projet publié ne change qu'à la publication.** Accepter une proposition, décider d'une hypothèse ou approuver un rendu sans brouillon ouvre d'abord un brouillon.
- **Une version par publication**, au nom de qui publie, avec une phrase. Repartir d'une version antérieure ouvre un brouillon avec son contenu : on le relit, puis on le publie comme une version de plus. L'historique n'est jamais réécrit. Les parties à implémenter ne reculent pas : leur code se reprend par un développeur.
- **Qui a fait quoi.** Brouillon, étape, saisie, proposition et décision portent la personne connectée. Son nom vient de la session, jamais de la page.
- **Une personne à la fois écrit.** La première écriture prend la main ; 30 minutes sans écriture la libèrent. Un responsable peut la reprendre ; le brouillon est gardé.
- **Corriger depuis l'essai** (« Pourquoi ? », [`conception-aider-l-analyste.md`](conception-aider-l-analyste.md), section 4) : `POST /api/essai/corriger` et `/annuler` sur l'adresse d'essai. La passerelle exige que la demande vienne de la page d'essai, que la personne puisse modifier le projet et qu'elle ait la main ; elle ne transmet qu'une question, et le studio recalcule la correction. L'essai ne s'affiche dans un cadre que sur sa propre page et dans le studio.
- **Essai et maquettes** sur leur adresse, par un lien valable une minute et une fois. Chaque membre a le sien, gardé en mémoire (dix au plus par projet, le plus ancien cède sa place) : il montre le modèle tel qu'il était au clic sur « Essayer », et une publication ne l'interrompt pas. L'en-tête de la page choisit la personne du jeu d'essai, remet les données au départ et ramène à la page du projet d'où l'on venait. Un navigateur n'essaie qu'un projet à la fois.
- **Isolement.** Un processus par projet, sans aucun secret dans son environnement. Une requête de plus de 60 secondes arrête le processus de ce projet seul ; le brouillon est sur le disque. Ce n'est pas une barrière contre du code hostile (section 6 de la conception).
- **Arrêt en pleine publication.** Le projet est écrit en entier ou pas du tout. S'il l'est, la version est faite à la relance, avec sa phrase et son auteur.
- **Journal** `studio/journal.ndjson`, en ajout seul : connexions, projets, membres, main, publications, reprises d'une version, exports, imports, conversations. Jamais le contenu d'une saisie.

## API de la passerelle

Toute écriture exige l'origine du studio et l'en-tête `x-defar-jeton` (vide), qu'un formulaire d'un autre site ne peut pas envoyer.

| Route | Qui |
|---|---|
| `GET /studio/moi`, `POST /studio/deconnexion` | toute personne admise |
| `GET`, `POST /studio/projets` (`{ libelle, depart, modele }` ; `depart` : `vide` ou `modele`) | toute personne admise ; 20 projets au plus par responsable |
| `GET /studio/projets/<p>` ; `POST …/position` (`{ ancre, ou }`), la page où l'on était | membre |
| `GET`, `POST /studio/projets/<p>/membres` (`{ personne, droit, assistant }` : `personne` est l'identifiant interne, ou `identifiant` le nom de connexion ; `droit` ou `assistant` seul change une chose à la fois), `DELETE …/membres/<personne>` | lire : membre ; changer : responsable ; se retirer : chacun |
| `GET`, `POST /studio/projets/<p>/main` (`{ action }` : `prendre`, `rendre`, `reprendre`) | lire : membre ; prendre : concepteur ; reprendre : responsable |
| `GET /studio/projets/<p>/versions`, `GET …/versions/<id>/changements[?depuis=<id>]` | membre |
| `POST /studio/projets/<p>/versions/<id>/repartir` | responsable ; refusé si un brouillon est ouvert |
| `GET /studio/projets/<p>/assistant` ; `GET /studio/assistant` (dépense de tous les projets) | membre ; administrateur |
| `GET /studio/projets/<p>/archive[?version=<id>]` | membre |
| `GET /studio/projets/<p>/fabrication`, `GET …/fabrication/fichier?version=<v>` | membre |
| `POST /studio/projets/<p>/fabrication` (`{ version }`), `POST …/fabrication/arreter`, `POST …/fabrication/en-service` (`{ version }`) | responsable |
| `POST /studio/projets/controler`, `POST /studio/projets/<p>/controler` (corps `application/zip`) | comme l'import ; dit le contenu du fichier et, dans un projet, ce qui changerait, sans rien créer |
| `POST /studio/projets/importer?libelle=<nom>` (corps `application/zip`) | toute personne admise ; projet neuf |
| `POST /studio/projets/<p>/importer` (corps `application/zip`) | responsable ; brouillon à relire, refusé si un brouillon est ouvert |
| `POST /p/<projet>/api/brouillon/publier` (`{ phrase }`, obligatoire, 120 caractères au plus) | responsable |
| `GET /studio/projets/<p>/publication` | membre |
| `POST`, `DELETE /studio/projets/<p>/demande` (`{ phrase }`) | demander : concepteur ; retirer : son auteur ou un responsable |
| `POST /studio/projets/<p>/reglages` (`{ autrePersonne }`) | responsable ; inscrit au journal |
| `POST /studio/projets/<p>/nom` (`{ libelle }`) | responsable ; change le nom affiché, jamais l'adresse ; inscrit au journal |
| `POST /studio/mot-de-passe` (`{ actuel, nouveau }`) ; page `/mot-de-passe` | toute personne admise |
| `POST /studio/reconnexion` (`{ identifiant, motDePasse }`) : session expirée, sans quitter la page ouverte ; `429` avec `attente` (secondes) après trop d'essais | sans session, depuis une page du studio |
| `GET`, `POST /studio/personnes`, `DELETE /studio/personnes/<id>`, `POST …/<id>/invitation` | administrateur ; le lien d'invitation n'est rendu qu'une fois |
| `GET`, `POST /administration/<onglet>` (`personnes`, `projets`, `limites`, `assistant`, `journal`) : page et formulaires | administrateur |
| `/p/<projet>/api/…` | le studio du projet, selon la table des droits |

## Accueil et création d'un projet

`/` montre à chacun ses seuls projets : son droit, le brouillon, la dernière version, les erreurs à corriger, et la page où il était. Ces résumés sont gardés dans `studio/resumes/`, refaits après chaque écriture et à chaque ouverture ; ceux en retard sont refaits à la visite, qui attend une seconde et demie au plus. La dernière page de chacun est dans `studio/positions/`, lue par lui seul.

`/nouveau` crée un projet vide ou à partir d'un modèle de départ (`src/studio-web/modeles/`, projets complets et fictifs, copiés sans lien ensuite). Un projet vide reçoit un module à son nom et un rôle « Utilisateur », à renommer librement : un modèle sans module ni rôle serait en erreur. Un projet neuf n'est pas publié : il s'ouvre sur « Premier brouillon », avec la main à son auteur, et sa première publication fait la version 1.

## Barre de contexte et prise en main

Dans un projet, la barre du haut (`clients/studio/src/cadre/`) dit quel brouillon ou quelle version on regarde et qui modifie. Elle permet de changer de projet, de prendre, rendre ou reprendre la main, et de choisir le thème. Le studio local garde la sienne.

- Quand la main change, la passerelle ajoute un événement `main` (`{ cause, main, de }`, cause `prise`, `rendue`, `reprise` ou `liberee`) au flux de chaque page ouverte sur le projet. Les champs se ferment ou se rouvrent sans rechargement.
- Une saisie en cours au moment d'une reprise est gardée dans l'onglet (`sessionStorage`), jamais envoyée. Elle peut être copiée, puis remise d'un clic quand la main est libre, à condition que son champ n'ait pas changé.
- Un lecteur, ou toute personne qui n'a pas la main, voit les fiches en lecture avec la raison ; publier est réservé au responsable. Ce sont des aides : la passerelle refuse de toute façon (table de `droits.js`).
- L'assistant n'apparaît que pour une personne autorisée. Le thème choisi (`src/studio-web/client/theme.js`) reste dans le navigateur.

## Publier et versions

Dans le Studio Web, « Publier » est une page (`clients/studio/src/vues/changements/Publier.tsx`) : ce qui change depuis la version de référence, l'état du modèle et des scénarios, puis la phrase de la version. Une erreur du modèle bloque ; un scénario en échec ne bloque pas, mais la version en garde la mention.

- **Demander.** Un concepteur demande la publication avec une phrase, et rend la main. Le responsable voit la demande sur l'accueil et dans le projet. Une saisie ou une prise de main l'annule.
- **Publier** rend aussi la main et clôt la demande.
- **Faire publier par une autre personne** : réglage du projet, éteint au départ. Allumé, qui a modifié le brouillon ne peut pas le publier, responsable compris ; il demande.
- **Versions** compare une version à une autre ou au brouillon, l'exporte, ou en repart. Les renommages faits depuis ne sont pas oubliés : leurs inverses s'ajoutent à `renames.json`.

## Membres

La page « Membres » (`clients/studio/src/vues/membres/`) montre à chacun qui voit le projet. Un responsable y ajoute une personne admise, change son droit, l'autorise à utiliser l'assistant, la retire, et règle « Faire publier par une autre personne ». Un changement vaut aussitôt, dans les pages déjà ouvertes aussi. Les membres se voient par leur nom ; l'identifiant n'est montré qu'à un responsable, et seulement pour distinguer deux personnes du même nom.

## Administration

`/administration` (`src/studio-web/administration.js` et `pages-administration.js`) est réservée à l'administrateur, et se trouve dans le menu de son compte. Il règle les accès et les limites. Il ne lit un projet que si un responsable l'y ajoute.

- **Personnes.** Ajouter une personne prépare son lien, montré une seule fois. Retirer un accès ferme la session aussitôt. Si la personne est seule responsable d'un projet, il faut nommer qui prend la suite dans le même geste ; l'administrateur qui agit ne peut pas se choisir lui-même.
- **Projets.** Nom, responsables, taille (brouillon et fichiers joints, sans l'historique des versions) et état. Archivé, un projet se lit, s'essaie et s'exporte ; toute écriture est refusée (`projet-archive`), son brouillon est gardé, et une conversation en cours s'arrête.
- **Limites.** Elles valent dès l'enregistrement et restent dans `studio/registre.json`. Au départ : 20 projets ouverts, 10 essais, 50 Mo par projet ou fichier importé (60 au plus), 30 personnes. Quand la place manque, un essai laissé dix minutes sans usage cède la sienne. Un projet à sa taille maximale refuse un nouveau fichier joint, et son modèle reste modifiable. Baisser une limite ne retire rien à personne.
- **Assistant.** L'autoriser ou le retirer pour tout le studio, voir la dépense du mois par projet, baisser le plafond. Le réglage du serveur (`DEFAR_STUDIO_IA_PLAFOND_MOIS`) reste le maximum.
- **Journal.** `studio/journal.ndjson` en mots, cent actes par page : « A publié la version 3 », jamais la phrase d'une version ni le contenu d'une saisie. Un acte fait en ligne de commande n'a pas de nom.

## États du studio

- **Attente.** Au-delà de 400 ms, l'accueil envoie d'abord son en-tête et un squelette, et un projet qui démarre montre son nom et « Ouverture du projet… », au centre d'un écran de chargement ; la page se redemande et attend alors la réponse. La page du studio garde le même écran jusqu'à son premier dessin (`src/studio/chargement.css`).
- **Refus.** Projet introuvable (même page qu'il n'existe pas ou qu'on n'en soit pas membre), trop de projets ouverts, projet qui n'a pas pu s'ouvrir : chaque page dit ce qui est gardé et quoi faire.
- **Studio arrêté.** Caddy sert `deploiement/studio-web/indisponible.html`, qui réessaie toutes les 10 secondes, à la même adresse.
- **Panne pendant un travail.** La page d'un projet garde ce qui s'écrit et réessaie toutes les 10 secondes (`/sante`). Au retour, la saisie part d'elle-même, après le mot de passe si le studio a été relancé, puisque les sessions ne survivent pas à une relance. Seules sont refaites les lectures et les saisies, qu'une empreinte empêche de s'appliquer deux fois. Tout autre geste resté sans réponse est signalé, jamais refait.
- **Taille atteinte.** L'avis nomme le fichier refusé et la limite.
- **Retrait d'un projet ouvert.** La page passe en lecture et montre la saisie en cours, à recopier.

## Versions et Git

Chaque projet est un dépôt Git ordinaire (`projets/<p>/.git`, branche `main`), que le serveur seul écrit. L'auteur d'une révision est `<nom> <<id>@studio.invalid>` : le courriel n'y figure pas. Les dossiers cachés (`.defar`) n'y entrent pas. Une modification faite hors du studio reçoit sa propre version, « Modifications faites hors du studio », avant la publication suivante. Git 2.28 ou plus récent est nécessaire.

## Modèles de cycle de vie de l'organisation

Proposés dans tous les projets, ils vivent dans `<données>/studio/modeles-de-cycle.json`, que la sauvegarde du dossier des données emporte. La passerelle seule l'écrit, pour un **administrateur** du studio membre du projet d'où il agit ; chaque geste va au journal. Un changement vaut tout de suite, sans brouillon. Chaque studio de projet le lit (`DEFAR_MODELES_DE_CYCLE`, posé par la passerelle) ; absent ou illisible, les modèles fournis restent proposés. Voir [`docs/studio.md`](studio.md), « Générer depuis un objet ».

## Agents extérieurs

Conception : [`conception-agents-mcp.md`](conception-agents-mcp.md) (DA-39). Une personne travaille sur ses projets depuis Claude, ChatGPT ou un autre agent : il lit et propose, elle accepte dans le studio.

1. Menu du compte, **Agents connectés** : copier l'adresse, `<adresse du studio>/mcp`.
2. La donner à l'agent. Claude : réglages, « Connecteurs », connecteur personnalisé. Claude Code : `claude mcp add --transport http defar <adresse>/mcp`, puis `/mcp`. ChatGPT : mode développeur, nouvelle application avec OAuth.
3. L'agent ramène au studio : se connecter, cocher les projets, choisir « Lire et proposer », « Lire, proposer et appliquer » ou « Lire seulement ».

- **Qui peut :** le responsable d'un projet, et les membres qu'il autorise (« Membres », colonne « Assistant et agents »).
- **Nouveau projet :** avec « Mes prochains projets » cochée (page « Agents connectés », « Changer »), un projet que la personne crée s'ouvre aussitôt à son agent, et l'agent peut en créer un à sa demande, vide ou depuis un modèle de départ. Sans la case, la personne coche chaque nouveau projet elle-même.
- **Demander une retouche :** sur une partie d'une proposition, elle est notée dans le studio et copiée pour l'agent, qui renvoie une version corrigée sous le même numéro.
- **Appliquer sans relire une à une :** avec « Lire, proposer et appliquer », les changements de l'agent vont aussitôt dans le brouillon, et il peut annuler les siens. Ce qui touche un droit, une règle ou un circuit, supprime, ou fait échouer un scénario attend toujours une personne ; publier aussi. Si une autre personne a la main, tout attend. Détail : [`conception-application-d-office.md`](conception-application-d-office.md).
- **Agent sans page de connexion :** créer une clé sur la même page ; l'agent l'envoie dans `Authorization: Bearer <clé>`.
- **Retirer :** la personne sur sa page, ou l'administrateur dans « Assistant et agents », où il peut aussi couper tous les agents. L'effet est immédiat. Perdre le droit sur un projet le ferme aussi à l'agent.
- **Trace :** le journal garde les connexions, les propositions, ce qui est appliqué ou annulé par un agent et, une fois par jour et par projet, les lectures.
- **Serveur :** rien à régler. Le studio doit pouvoir sortir en https, pour lire la fiche d'un agent. Un pare-feu ou une protection contre les robots placés devant le studio doivent laisser passer `/mcp`, `/oauth/` et `/.well-known/`, que l'agent appelle sans navigateur.

| Route | Qui |
|---|---|
| `POST /mcp` | un agent connecté, par son jeton ou sa clé |
| `GET /.well-known/oauth-protected-resource[/mcp]`, `/.well-known/oauth-authorization-server` ; `POST /oauth/enregistrer`, `/oauth/jeton`, `/oauth/revoquer` | un agent, sans session |
| `GET`, `POST /oauth/autoriser` ; `GET`, `POST /agents` | toute personne admise |

## Assistant partagé

Règles : [`usage-ia.md`](usage-ia.md), validées pour l'usage partagé le 22 décembre 2026, avec **20 USD par mois**. Créer dans la console Claude une clé pour ce seul usage, avec la même limite de dépense, puis poser `DEFAR_STUDIO_IA_CLE` et `DEFAR_STUDIO_IA_PLAFOND_MOIS=20`. Le reste du studio se passe de l'assistant.

- La clé reste dans la passerelle. Un processus de projet reçoit un jeton qui ne vaut que pour lui, sur un relais local ; il ne peut choisir ni le modèle, ni un outil payant du fournisseur.
- Un responsable autorise chaque personne, projet par projet. Personne ne l'est au départ, pas même lui. Il faut aussi pouvoir modifier le projet.
- Plafonds : 3 USD par conversation, puis par projet et par mois. Le coût le plus haut possible d'un appel est réservé avant l'envoi : un appel qui pourrait dépasser n'est pas envoyé. L'assistant peut donc s'arrêter un peu avant le plafond.
- Un appel interrompu est compté au plus haut. Le compte exact est celui de la console du fournisseur, où il faut poser aussi une limite de dépense.
- `studio/depenses.ndjson` garde date, projet, personne, modèle et coût. Les conversations restent dans le dossier du projet, hors des versions et des exports.

## Exporter et importer

**Exporter** donne un `.zip` de la version publiée, ou d'une autre : modèle, ressources, parties à implémenter, versions des modules (dans `app.json`). Ni brouillon, ni conversation, ni historique, ni fichier caché. Le fichier porte la date de la version (`salles-2026-12-19.zip`), et `VERSION.txt` dit sa date et sa phrase, sans nom de personne. Décompressé, il s'ouvre en local par `npm run studio -- <dossier>`.

**Importer** (« Nouveau projet », ou « Importer dans ce projet » sur la page Versions) contrôle d'abord le fichier et montre ce qu'il contient, sans rien créer. Avec l'accord de la personne, il crée un projet neuf, jamais publié, dont le contenu est un premier brouillon, ou un brouillon du projet présent, montré en différences. Rien n'est jamais remplacé sans publication.

- La taille permise par les limites du studio (50 Mo au départ), ouvert ou non, et 3 000 fichiers ; seulement des fichiers du modèle et des ressources à leur place (`src/ressources.js`), vérifiés par leur contenu. Un chemin qui sort, un fichier caché, un lien ou un fichier de code fait refuser l'archive entière, avec les raisons.
- Une archive qui contient des parties à implémenter est refusée, vers un projet neuf comme vers un projet existant : l'exploitant l'installe (`installer`). Dans un projet existant, seul un responsable importe, et le code déjà présent reste.
- Un module partagé absent du studio, ou à une autre version, fait refuser l'archive en le nommant. Les codes de refus sont `contient-du-code`, `module-absent`, `pas-un-projet` et `archive-refusee`.
- Les fichiers `.md` et `.txt`, et les versions livrées (`releases/`), sont laissés de côté. Un modèle incomplet est admis, et le nombre d'erreurs est rendu.
- Le contrôle se fait dans un processus à part, borné en temps et en mémoire.

## Fabriquer et télécharger une application

Conception : [`conception-telechargement.md`](conception-telechargement.md) (DA-38). Page « Mise en service » d'un projet :

1. **Fabriquer la version.** Un responsable choisit un numéro. Le studio prend la dernière version publiée, joue toutes les vérifications du bon de livraison sur la vraie application, puis réunit le fichier. Compter quelques minutes ; on peut fermer la page. Une seule fabrication à la fois pour tout le studio, les autres attendent leur tour.
2. **Télécharger.** Tout membre obtient `<application>-<version>.zip` : l'image de l'application, de quoi l'installer, la sauvegarder et la mettre à jour, un mode d'emploi, le bon de livraison et les empreintes ([`livraison.md`](livraison.md)). Une vérification en échec ne donne aucun fichier ; la page dit ce qui a échoué.
3. **Mise en service.** L'exploitant installe le fichier sur son serveur, puis un responsable le déclare. La version ne change plus, et la suivante se fabrique comme une mise à jour, qui part de sa base. Elle demande en plus un essai sans écart sur une copie des données.

La fabrique est un conteneur à part (`Dockerfile.fabrique`), sans réseau ni secret, qui ne voit que les copies qu'on lui confie. Arrêtée, le reste du studio fonctionne, et la page le dit. Son état : `docker compose ps fabrique`, ses erreurs : `docker compose logs fabrique`. Hors de Docker : `DEFAR_STUDIO_FABRIQUE=<dossier> npm run fabrique`, avec Java 21, Maven, PostgreSQL 16, `zip` et l'interface web construite.

## Code et tests

`src/studio-web/` : `passerelle.js` (HTTP), `comptes.js` (mots de passe et invitations), `connexion.js` (OIDC, `openid-client`), `droits.js` (table), `registre.js` (personnes, projets, journal), `main.js`, `sessions.js`, `processus.js` et `ouvrier.js`, `revisions.js` (versions), `extraire.js` (archive reçue), `relais-ia.js` (assistant), `pages.js` (connexion) et `pages-projets.js` (accueil, création), `administration.js` et `pages-administration.js` (administration), `file-fabrique.js`, `fabrications.js`, `fabrique.js` et `fabrique-travailleur.js` (applications à télécharger), `resumes.js`, `positions.js`, `modeles.js`, `configuration.js`. L'archive elle-même est dans `src/archive.js`, testée par `tests/archive.test.js`. L'auteur d'un acte vient de `src/acteur.js`, que le studio local laisse vide. Le client du studio trouve son API par `adresseApi` (`clients/studio/src/api/client.ts`), à la racine en local et sous `/p/<projet>/` ici. La reconnexion sur place est dans `clients/studio/src/cadre/seance.ts`, sans effet en local ; `src/studio-web/client/entree.js` complète ces pages, qui marchent sans lui.

`tests/studio-web-droits.test.js` joue chaque route avec chaque droit ;
`tests/studio-web-comptes.test.js` la page de connexion et les comptes ; `tests/studio-web-assistant.test.js` le relais et ses plafonds, contre un service simulé ; `tests/studio-web-essai.test.js` la page d'essai dans un navigateur (demande `clients/web/dist`) ; `tests/studio-web-main.test.js` les annonces de la main et le parcours à deux navigateurs ; `tests/studio-web-publication.test.js` la demande, la publication, la règle de l'autre personne, les versions et leur parcours à deux navigateurs ; `tests/studio-web-membres.test.js` les membres, de même ; `tests/studio-web-fabrication.test.js` la fabrication et le téléchargement, avec un travailleur d'essai, et leur parcours à deux navigateurs ; `tests/studio-web-administration.test.js` l'administration, les projets archivés et les limites ; `tests/studio-web-etats.test.js` les attentes, les refus, la panne et le retrait ; `tests/studio-web-import.test.js` l'import dans un navigateur ; `tests/studio-web.test.js` la connexion par l'organisation, les retours falsifiés, la main, les versions, l'arrêt en pleine publication, l'essai, l'isolement l'accueil, la création et les parcours dans un navigateur. Le fournisseur d'identité y est simulé : l'essai contre un vrai Keycloak reste à faire.
