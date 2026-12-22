# Studio Web centralisé : conception (lot L7)

> **Statut :** conception du 22 décembre 2026, **par délégation** (DA-25 du [registre](decisions/registre.md)). Travaux P1, P2, P4, P5 et P9 (éteint) réalisés le même jour : [`studio-web.md`](studio-web.md) dit ce qui est fait. Ismaël a avancé ce lot avant le pilote le même jour. Il précise DA-06, validée le 15 décembre 2026, sans la changer. Aucun principe de la charte n'est modifié.
> **Restent à Ismaël :** les quatre points de la section 10. Aucun ne bloque les premiers travaux.
> **Maquettes :** [UX-E](design/maquettes/UX-E/README.md) (connexion, accueil, membres, versions, administration) **validée par Ismaël le 22 décembre 2026** ; ce qui manque à la passerelle : [écarts](design/studio-web/ecarts-UX-E.md). UX-S (écrans et scénarios sans IA) : `docs/design/ux-s/`.

## 1. Ce que l'analyste pourra faire

Depuis un poste qui n'a qu'un navigateur et un compte :

1. se connecter avec le compte de son organisation ;
2. voir les projets dont il est membre, en créer un ou en importer un ;
3. concevoir entièrement une application, **avec ou sans assistant IA** ;
4. l'essayer comme chacune des personnes du jeu d'essai, jouer les scénarios ;
5. publier une version nommée, revenir à une ancienne, exporter le projet ;
6. retrouver son travail en cours sur un autre poste.

Le studio local (`npm run studio`) reste et donne les mêmes résultats sur le même projet (P-04). Une application livrée ne dépend jamais du Studio Web (P-11).

**Hors du lot :** édition à plusieurs en même temps dans un projet, portail des applications (L10), déploiement (L8), accès à une base ou à une application en production.

## 2. Ce qui se réutilise, ce qui manque

| Partie actuelle | Verdict |
|---|---|
| Serveur d'un projet (`creerStudio`, `src/studio/serveur.js`) | **repris presque tel quel** : un par projet, derrière une passerelle |
| Client, fiches, revue, aperçu, vues, recherche | repris ; les appels à l'API reçoivent un préfixe de projet |
| Opérations typées, validateur, moteur de référence, scénarios, propositions | repris sans changement de sens |
| Brouillon, étapes, annuler et refaire, péremption | repris ; il manque **qui** a fait chaque acte |
| Verrou et journal d'intention (`src/ecriture.js`) | repris, valable tant qu'une seule machine écrit |
| Moteur d'IA `api` | repris : `DEFAR_API_URL` permet de passer par la passerelle |
| Moteur `claude-code` | **réservé au mode local** : il utilise le compte de la personne sur son poste |
| Jeton d'adresse, écoute sur `127.0.0.1` | gardés entre passerelle et projet, **jamais exposés** |
| « Essayer » (un port au hasard sur la machine) | à servir par une adresse publique séparée |
| Bibliothèque wf depuis un CDN | à servir par le studio lui-même (l'option existe) |
| Connexion, membres, droits de conception, plusieurs projets, Git, import, export, sauvegarde | **à faire** |

### Essai de faisabilité (22 décembre 2026)

Un prototype jetable a lancé le serveur actuel, **sans le modifier**, dans un processus par projet, derrière une petite passerelle qui filtrait par personne. Trois projets du dépôt : `gestion-salles`, `conges`, `guichet-epreuve` (45 objets, 69 écrans).

| Mesure | Résultat |
|---|---|
| Ouverture d'un projet fermé | 0,4 à 0,6 s, puis 0,3 à 0,4 s pour la première page |
| Lecture suivante | 7 à 23 ms |
| Mémoire par projet ouvert | 125 à 133 Mo ; 196 Mo après les 126 scénarios du guichet |
| Projet d'un autre, demandé par une personne non membre | refusé (404) |
| Pendant les 126 scénarios du guichet (1,7 s) | le **même** projet attend 1,7 s ; un **autre** projet répond en 15 ms au plus |

Une mesure par cas, sur une machine de développement : ce sont des ordres de grandeur, pas une qualification. Conclusion : un processus par projet isole les attentes et suffit ; huit gigaoctets de mémoire laissent de la marge pour une vingtaine de projets ouverts.

L'essai a aussi écarté une piste. Le mode de permissions de Node.js interdit `fsync`, dont l'écriture sûre du studio a besoin : ouvrir un brouillon échoue. Sa documentation dit d'ailleurs qu'il [ne protège pas d'un code malveillant](https://nodejs.org/download/release/v24.18.1/docs/api/permissions.html).

## 3. Architecture

```text
Navigateur ──HTTPS──► mandataire (certificat)
                        │
        studio.exemple  │  essai-studio.exemple
                        ▼
                  PASSERELLE (src/studio-web/)
     connexion · membres et droits · registre des projets
     prise en main · révisions Git · relais IA · journal
          │                 │                  │
   processus projet A  processus projet B   applications à l'essai
   (creerStudio)       (creerStudio)        (moteur de référence)
          │                 │
   /donnees/projets/A   /donnees/projets/B    modèle, .git, .defar
```

Un seul conteneur, un volume de données, un mandataire. Ni Kubernetes, ni broker, ni base de données pour le studio (P-20).

| N° | Décision | Raison |
|---|---|---|
| **W1** | Une **passerelle** neuve devant le serveur actuel, un processus par projet ouvert, arrêté après 30 minutes sans activité | évite la réécriture (DA-06) ; un projet lent ou en panne n'arrête pas les autres |
| **W2** | **Page de connexion du studio**, avec ses propres comptes : mot de passe choisi sur un lien d'invitation. **Keycloak ou un autre fournisseur OIDC en option** (code avec PKCE, `openid-client`), en plus ou à la place. Session dans un cookie illisible par la page | demandé par Ismaël le 22 décembre 2026 ; le studio s'installe sans autre service, et l'organisation garde sa connexion unique si elle la veut |
| **W3** | Les droits se vérifient dans la passerelle, par une **table fermée des routes** ; une route absente de la table est refusée | un oubli ferme un accès au lieu d'en ouvrir un (P-13) |
| **W4** | Le modèle reste en fichiers. Membres, projets et journal sont des fichiers à part, hors du projet | une seule source de vérité ; une base viendra si plusieurs machines servent le studio |
| **W5** | **Une personne à la fois** écrit dans un projet ; les autres lisent et essaient | DA-06 ; un seul brouillon existe aujourd'hui |
| **W6** | Publier crée une **révision Git** faite par le serveur, au nom de la personne | historique lisible par un développeur, invisible pour l'analyste |
| **W7** | L'application à l'essai a **sa propre adresse**, distincte de celle du studio | une page à l'essai ne doit pas porter la session du studio |
| **W8** | Un projet qui contient du **code** (parties à développer) n'entre pas par l'import d'un analyste | ce code s'exécute sur le serveur ; un processus n'est pas une barrière (section 6) |
| **W9** | L'IA est **facultative et éteinte par défaut** ; la clé reste dans la passerelle | P-06 ; une dépense et une autorisation séparées |
| **W10** | Le studio devient utilisable **sans IA** avant d'être ouvert à un analyste | sinon le Studio Web exigerait un compte commercial dès le premier jour |

## 4. Personnes et droits

Ces droits portent sur la conception. Ils n'ont aucun lien avec les rôles de l'application conçue.

| Droit sur un projet | Lire, essayer, jouer les scénarios | Modifier, proposer | Publier, restaurer, importer | Gérer les membres |
|---|---|---|---|---|
| **Lecteur** | oui | — | — | — |
| **Concepteur** | oui | oui | — | — |
| **Responsable** | oui | oui | oui | oui |

- Tout membre peut exporter le projet : c'est la garantie de réversibilité (P-04).
- Un seul **administrateur du studio** au départ : il crée les comptes admis, archive un projet, règle les quotas et l'IA. Il **ne lit pas** un projet dont il n'est pas membre ; s'il s'y ajoute, c'est inscrit au journal et montré aux membres.
- Lancer l'assistant est une autorisation **à part**, donnée par personne et par projet ([`usage-ia.md`](usage-ia.md)).
- Une personne peut cumuler concevoir et publier. Un projet peut exiger que la publication soit faite par quelqu'un d'autre (P-14) ; réglage éteint par défaut.
- Une personne non membre reçoit « introuvable », jamais « interdit ».
- Retirer un membre prend effet à sa requête suivante, flux compris.

**Prise en main (W5).** La première saisie prend la main ; un bandeau le montre aux autres : « Awa modifie ce projet depuis 10 h 12 ». Elle se rend par un bouton, à la déconnexion, ou après 30 minutes sans saisie. Un responsable peut la reprendre ; **le brouillon est gardé**, avec ses étapes et leurs auteurs. Le contrôle se fait sur chaque écriture, côté serveur.

**Auteur des actes.** Étapes, saisies, propositions, décisions, retours et approbations d'un rendu portent la personne (identifiant stable et nom affiché). En local, ce champ reste absent et rien ne change.

## 5. Projets, brouillons et versions

| Ce que voit l'analyste | Ce que fait le serveur |
|---|---|
| **Créer un projet** : nom, puis « vide » ou « à partir d'un modèle de départ » | `creerApplication`, `ajouterModule` ; un modèle de départ est **copié**, sans lien ensuite |
| **Brouillon** : enregistré à chaque saisie | `.defar/brouillon/`, comme aujourd'hui ; sur le volume, donc retrouvé partout |
| **Publier** avec une phrase | brouillon validé, écrit dans le projet, puis révision Git |
| **Versions** : date, personne, phrase, changements | liste des révisions, comparées par `src/comparaison.js` |
| **Repartir de cette version** | ouvre un **brouillon** avec l'ancien contenu ; l'historique n'est jamais réécrit |
| **Exporter** | archive : modèle, ressources, versions des modules ; ni brouillon, ni conversation, ni secret |
| **Importer** | archive contrôlée, brouillon montré en différences ; un projet existant n'est jamais écrasé |

- La révision est créée sous le verrou d'écriture. Si le serveur s'arrête entre l'écriture et la révision, la reprise termine la révision avant toute autre écriture.
- Git est appelé sans interpréteur de commandes et sans crochets ; une archive importée n'apporte jamais son dossier `.git`.
- Un **dépôt distant privé** par projet est facultatif : simple copie poussée après chaque publication. S'il a divergé, le studio le signale et ne force rien.
- L'essai et la demande de fabrication citent la révision exacte (P-17).
- Suites du lot L3 : `renames.json` et `releases/` (DA-23) sont des fichiers du projet ; ils entrent donc dans les révisions et l'export.
- **Sauvegarde :** copie quotidienne du volume entier, brouillons compris. La restauration se joue en CI, pas seulement sur le papier.

## 6. Sécurité

| Risque | Réponse | Preuve attendue |
|---|---|---|
| Lire le projet d'un autre | contrôle d'appartenance avant d'atteindre le processus | chaque route, avec chaque droit, jouée par une matrice de tests |
| Route nouvelle oubliée | table fermée (W3) | un test échoue si le serveur sert une route absente de la table |
| Action déclenchée depuis un autre site | cookie `SameSite`, en-tête obligatoire, origine vérifiée | requêtes hostiles jouées en CI |
| Code exécuté par un projet importé | W8 : dossiers `implementations/` refusés à l'import. Un tel projet est installé par l'administrateur, qui en répond | archive piégée refusée |
| Archive piégée | tailles et nombre bornés, chemins confinés, ni lien ni fichier caché, emplacements fermés de `src/ressources.js` | archives hostiles en test |
| Calcul sans fin | délai par requête ; processus tué puis relancé, brouillon intact | scénario qui boucle, arrêt mesuré |
| Fuite d'un secret vers un projet | la passerelle retire ses secrets de l'environnement des processus | environnement d'un processus inspecté |
| Page à l'essai hostile | adresse séparée (W7), entrée par un billet à usage unique | cookie du studio absent de l'autre adresse |
| Assistant qui lit ailleurs | session d'outils liée à un projet, comme aujourd'hui ; scénarios tenus à l'écart toujours masqués | deux projets, tentative croisée refusée |
| Saturation | plafonds : projets ouverts, essais, taille d'un projet, conversations | refus clair, pas de panne |

**Limite assumée.** Sans code importé, un processus par projet suffit à séparer des collègues qui se connaissent. Il ne suffirait pas à recevoir du code d'inconnus : il faudrait un conteneur par projet. L'étape 4 le rouvre si le besoin existe.

**Journal du studio.** En ajout seul : connexion, membre ajouté ou retiré, prise en main reprise, publication, restauration, import, export, conversation lancée et son coût. Jamais le contenu d'une saisie.

**Données.** Le jeu d'essai reste fictif, quel que soit l'hébergement. Un studio hébergé **hors** de l'organisation ne reçoit que du contenu fictif, avec ou sans IA.

## 7. Assistant IA en mode partagé

- Éteint par défaut. Le reste du studio fonctionne à l'identique ; les boutons de l'assistant disparaissent au lieu d'échouer.
- Une fois autorisé : moteur `api`, clé d'un compte commercial gardée par la passerelle, qui relaie les appels et compte la dépense. Un processus de projet ne voit jamais la clé.
- Plafonds : par conversation (3 USD aujourd'hui), par projet et par mois. Au plafond, l'assistant s'arrête et le dit.
- Repère : le cadrage complet de `conges` a coûté 6,22 USD, une petite demande 0,39 USD.
- [`usage-ia.md`](usage-ia.md) dit que chacun lance l'assistant sur son poste avec son propre accès. L'usage partagé demande donc de modifier cette règle. Texte proposé : [`usage-ia-partage.md`](usage-ia-partage.md), **à valider par Ismaël avant de poser une clé**.

## 8. Le studio sans IA

L'assistant est aujourd'hui le seul moyen de créer certaines parties. Vérifié dans le code du client :

| À créer sans IA | Opération existante | Ce qui manque | Maquette |
|---|---|---|---|
| Module, premier rôle d'un module vide | oui | formulaire | non |
| Capacité du projet | oui | bouton sur la carte « Capacités » | non |
| Menu de l'application | ajouter seulement | formulaire ; **modifier, déplacer, retirer** | non |
| Personne d'essai, horloge | ajouter, modifier | formulaire ; **supprimer** | non |
| Données d'essai et de référence | ajouter seulement | tableau de saisie ; **modifier, supprimer** | non |
| **Écran** | ajouter | création guidée, onglets, colonnes, tableau | **UX-S** |
| **Scénario** | ajouter, ajouter une étape | éditeur en phrases ; **modifier, déplacer, supprimer** | **UX-S** |

Deux points de conception :

- **S1. Un écran naît complet.** L'analyste choisit une forme (liste, fiche, liste et fiche, assistant de saisie, planning, tableau de bord) et un objet. Le studio en déduit un premier contenu : champs dans l'ordre de l'objet, boutons des transitions, colonnes. Cette déduction est une fonction pure et testée, dans l'outillage ; le résultat est une opération `ajouterEcran` ordinaire, à retoucher ensuite. Le contenu reste du format wf.
- **S2. Un scénario se lit comme il s'écrit** : « En tant qu'Awa, créer une Demande de congé avec… ; attendu : réussi ». Les formes rares (historique, document, reprise, agrégat) restent lisibles mais ne se saisissent pas en première version.

Les opérations manquantes sont typées et s'ajoutent à la liste fermée, avec leurs résumés et leurs schémas. La saisie directe doit aussi apprendre à garder trois fiches nouvelles : l'application, le jeu d'essai et un scénario. Aujourd'hui, une saisie appartient toujours à un module ou au besoin.

**Hors de cette liste :** événements, abonnements, notifications, API et automatismes. Les automatismes sont au L5 ; le reste attend un cas. La première version sans IA couvre donc un formulaire avec circuit d'approbation, pas tout le métamodèle, et l'écran le dit.

## 9. Réalisation

### Étapes livrables

| Étape | Livré | Preuve de sortie |
|---|---|---|
| **1. Un projet à distance** | connexion, un projet, conception, essai, publication en révision, export ; image et Compose, sans autre service | un parcours complet dans un navigateur, joué en CI contre le conteneur ; projet exporté, rouvert en local, même résultat de scénarios |
| **2. Plusieurs projets** | accueil, création, import, membres et droits, prise en main, versions, sauvegarde restaurée | deux personnes et deux projets : aucune fuite sur aucune route ; reprise sur un autre poste ; arrêt brutal sans perte |
| **Fin du produit** : pilote possible ici, avec le studio sans IA | | |
| **3. Travailler à plusieurs** | un brouillon par personne, revue par un collègue, retours en ligne, demande de fabrication | deux brouillons concurrents réunis sans écrasement silencieux |
| **4. Qualification** | charge à plusieurs, conteneur par projet si nécessaire, assistant partagé à grande échelle | seuils fixés avant la mesure |

L'étape 3 s'appuiera sur ce qui existe : les opérations typées d'un brouillon peuvent être rejouées sur une base plus récente, comme pour une proposition périmée. Elle aura sa propre conception, après le pilote.

L'assistant partagé (section 7) peut se faire dès l'étape 2, si Ismaël l'autorise. Il n'en est pas une condition.

### Ce qui se code en parallèle

| Travail | Dossiers | Attend |
|---|---|---|
| **P1. Passerelle** : connexion, table des routes, processus, session, journal | `src/studio-web/` (neuf), `bin/studio-web.js` | rien |
| **P2. Révisions et auteurs** : Git, qui a fait quoi, reprise après arrêt | `src/studio-web/revisions.js` et `src/acteur.js` (neufs), `src/assistant/brouillon.js`, `saisies.js`, `propositions.js` | rien |
| **P3. Studio sans IA, première moitié** : module, rôle, menu, personnes, données, capacités | `src/edition.js`, `src/assistant/outils.js`, `src/studio/client/` | rien ; **en cours** depuis le 22 décembre 2026 (« Rendre le studio utilisable sans IA ») |
| **P4. Archive** : export et import contrôlés | `src/archive.js` (neuf) | rien ; l'écriture du zip de l'export Excel (DA-19) est à reprendre si elle convient |
| **P5. Image, Compose, sauvegarde, CI** | `deploiement/studio-web/` (neuf), `.github/workflows/` | P1 pour le parcours complet |
| **P6. Client sous un préfixe, essai séparé** | `src/studio/client/api.js`, `flux.js`, `src/studio/serveur.js` | P1 ; à faire quand P3 ne touche pas ces fichiers |
| **P7. Accueil, membres, versions, prise en main** | `src/studio-web/client/` (neuf) | maquette UX-E **validée le 22 décembre 2026** ; accord d'Ismaël sur les [écarts](design/studio-web/ecarts-UX-E.md) |
| **P8. Studio sans IA, seconde moitié** : écrans, scénarios | `src/studio/client/`, `src/edition.js` | **maquette UX-S**, P3 |
| **P9. Assistant partagé** | `src/studio-web/relais-ia.js` (neuf) | code : rien ; allumage : **règles validées et clé** |

**P1, P2, P3 et P4 avancent ensemble**, sans maquette ni dépense ; P3 est déjà lancé. P2 et P3 se croisent dans `src/assistant/` : P2 y ajoute l'auteur en premier, par une petite PR. P8 garde pour lui la déduction d'un écran (S1), qui peut se coder et se tester avant la maquette.

Rien ici ne touche L3, l'export Excel ni `clients/web/`.

**Avant l'accueil définitif :** l'étape 1 se contente de la page de connexion et du studio actuel. La page de connexion, demandée par Ismaël, est faite avec les jetons du système « Atelier » et reprise dans la maquette UX-E. Aucun autre écran n'est dessiné sans maquette ; une simple liste de liens mène aux projets.

## 10. Ce que seul Ismaël peut décider ou fournir

| N° | Sujet | Recommandation | Coût | Bloque |
|---|---|---|---|---|
| **1** | **Maquettes** UX-S et UX-E dans Claude Design | UX-S d'abord : utile aussi au studio local, et condition d'un studio sans IA | aucun | P7 et P8 |
| **2** | **Hébergement** (Ismaël cherche une offre peu chère, 22 décembre 2026 ; contenu fictif seulement hors de l'organisation) | construire et vérifier sans serveur (CI et Docker) ; demander dès maintenant un serveur à l'organisation, seule cible pour du réel ; ne louer que pour montrer le studio avant | rien, puis environ 9 € hors taxes par mois en location | la mise en ligne seulement |
| **3** | **Connexion** | **tranché le 22 décembre 2026** : page et comptes du studio ; Keycloak ou le fournisseur de l'organisation en option | aucun | rien |
| **4** | **Assistant partagé** | souhaité par Ismaël (22 décembre 2026), avec des crédits dans sa console Claude ; le code est prêt et éteint. Valider [`usage-ia-partage.md`](usage-ia-partage.md), puis poser la clé | à l'usage ; plafond mensuel à fixer | l'allumage seulement |

**À demander à l'organisation (points 2 et 3)**, en une fois :

- une machine Linux avec Docker : 4 processeurs, 8 Go de mémoire, 50 Go de disque ;
- deux noms d'adresse, par exemple `studio.…` et `essai-studio.…`, et leurs certificats ;
- facultatif, pour la connexion unique, la déclaration d'un client OIDC : adresse de l'émetteur, identifiant, secret ; en retour, l'adresse `https://studio.…/connexion/retour` ;
- un groupe ou une liste de personnes admises ;
- la sauvegarde quotidienne d'un dossier et le nom de qui la restaure ;
- facultatif : un espace privé sur la forge Git interne.

**Prix de location**, relevés les 21 et 22 décembre 2026 pour 4 processeurs et 8 Go : [Hetzner CX33](https://trackvps.com/hetzner-cloud-pricing) à 8,49 € hors taxes par mois, plus 0,50 € d'adresse IPv4 ; le modèle était [signalé indisponible](https://www.vpnsmith.com/en/blog/vps-prices-after-2026-price-increases) le 8 décembre. OVH VPS-2 à partir de 7,21 € avec engagement (même source). Un nom de domaine s'ajoute. À revérifier avant d'acheter.

## 11. Contradictions et points ouverts

- **C1.** La feuille de route plaçait la conception du L7 après L4 et sa réalisation après une première application en service. Ismaël l'a avancé le 22 décembre 2026.
- **C2.** La feuille de route en cours de révision fait suivre le studio sans IA par L7, pour ne pas changer le serveur et ses surfaces en même temps. Le découpage ci-dessus l'évite : la passerelle est un dossier neuf. Seul P6 attend.
- **C3.** Des documents plus anciens rattachent la sauvegarde et les manifestes à L4. Le studio a les siens ; ils ne préjugent pas de ceux des applications.
- **O1.** Application de bureau sans installation (DA-06, option c) : écartée, elle ne centralise rien.
- **O2.** Nombre d'analystes simultanés : inconnu. Les plafonds se règlent par configuration.
- **O3.** Un essai par personne plutôt que par projet : à l'étape 2. À l'étape 1, l'essai du projet est commun, comme aujourd'hui.

**Grille EXT-02 :** aucun concept n'entre au métamodèle. Les mécanismes existants suffisent pour le modèle ; ce qui s'ajoute est autour de lui.

**Principes :** P-04 (export, mode local), P-05 et P-06 (IA facultative, l'humain publie), P-07 (navigateur seul), P-11 (applications indépendantes), P-13 et P-14 (droits de conception), P-15 (auteurs et journal), P-17 (révision citée), P-20 (un conteneur, un volume).
