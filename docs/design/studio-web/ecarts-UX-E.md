# Écarts entre la maquette UX-E et la passerelle

> **Au 22 décembre 2026, avant le travail P7.** Maquette : [UX-E](../maquettes/UX-E/README.md), validée. Code comparé : `src/studio-web/` (PR #27) et la suite déjà écrite (export, import, assistant partagé). Lecture du code, sans essai dans un navigateur. Rien n'est codé avant l'accord d'Ismaël.

**Déjà là** : la route existe, il reste l'écran. **À compléter** : la route existe, il lui manque une information ou une règle. **Absent** : rien côté serveur.

## 1. À trancher par Ismaël

| N° | La maquette | La conception ou le code | Recommandation |
|---|---|---|---|
| **T1** | L'administrateur n'entre dans un projet que si un responsable l'ajoute | Conception, section 4 : il peut s'y ajouter lui-même ; c'est inscrit au journal et montré aux membres | Suivre la maquette. Exception : un projet dont le seul responsable est retiré (T2) |
| **T2** | Retirer l'accès du seul responsable d'un projet : un avertissement, puis c'est permis | Le code refuse. Un compte à couper d'urgence resterait donc ouvert | Permettre, à condition de nommer dans le même geste un autre responsable parmi les personnes admises |
| **T3** | Le journal de l'administrateur montre la phrase de chaque version | Conception : l'administrateur ne lit pas un projet dont il n'est pas membre ; le code n'écrit pas la phrase | Écrire « A publié la version 3 », sans la phrase |
| **T4** | L'administrateur change le plafond mensuel de l'assistant | Règles d'IA validées : changer les 20 USD est une décision du porteur ; le code lit un réglage du serveur | Le réglage du serveur est le maximum ; l'administrateur peut seulement descendre en dessous |

## 2. Écart par écart, dans l'ordre de P7

### Connexion et mots de passe

> **Étape faite le 22 décembre 2026** (captures `docs/captures/studio-web/`, `node scripts/capturer-studio-web.mjs`). L'heure du prochain essai est écrite par le navigateur, à l'heure de la personne. La session expirée ne retire plus la page : les requêtes refusées repartent après la reconnexion (`src/studio/client/seance.js`). Le menu du compte, qui mène à « Changer mon mot de passe », vient avec la barre ; d'ici là le lien est sur « Mes projets ».

| Sujet | État avant P7 | Ce qui manquait côté serveur |
|---|---|---|
| Connexion, message unique, lien d'invitation, lien expiré, compte non admis | Déjà là | — |
| Trop d'essais | À compléter | l'heure du prochain essai ; la page rend les champs inactifs jusque-là |
| Reconnexion sur place | À compléter | une réponse lisible par la page, au lieu d'une page entière ou d'un renvoi. Elle n'accepte que la même personne : une autre ne doit pas envoyer la saisie en cours |
| Retour où l'on était | À compléter | seul le projet est retenu ; la page interne (Objets gérés › Demande de congé) est perdue |
| Changement du mot de passe | Déjà là | l'écran seulement. Un lien demandé laisse bien l'ancien mot de passe valable |

### Accueil et création

> **Étape faite le 22 décembre 2026** (captures 8 à 13). Différences avec la maquette : les scénarios en échec et la demande de publication n'y sont pas encore (étape « Publication et versions »), ni les projets archivés (« Administration »), ni l'import ; la bascule de thème vient avec la barre. Le modèle « Registre à tenir » a deux rôles, et non un : gestionnaire et lecteurs. Un projet vide naît avec un module à son nom et un rôle « Utilisateur », sans quoi il s'ouvrirait sur une erreur. À l'arrivée, le reste de la Vue d'ensemble demeure sous « Par où commencer ».

| Sujet | État avant P7 | Ce qui manquait côté serveur |
|---|---|---|
| Liste des projets | À compléter | la route donne le nom, mon droit et qui a la main. Manquent : brouillon (étapes, auteurs), dernière version, erreurs du modèle, scénarios en échec, demande de publication. À garder en résumé : calculer 40 projets à chaque visite serait trop lent |
| « Reprendre où vous en étiez » | Absent | le dernier projet et la dernière page, par personne |
| Projet vide | À compléter | le code crée d'office une version 1 ; la maquette attend « jamais publié » et un premier brouillon |
| Modèle de départ | Absent | la copie, et les deux modèles eux-mêmes (leur contenu est à écrire) |

### Barre de contexte et prise en main

| Sujet | État | Ce qui manque côté serveur |
|---|---|---|
| Prendre, rendre, reprendre, libération après 30 minutes | Déjà là | — |
| « Dernière saisie à 10 h 44 » | À compléter | l'heure est connue, elle n'est pas donnée |
| Avis « la main est libre » ou « reprise par Moussa » | Absent | l'avis en direct aux pages ouvertes |
| Saisie en cours gardée, puis remise | Déjà là | l'écran seulement : le texte reste dans la page, et le serveur refuse déjà une remise si l'élément a changé |
| Essai | À compléter | un essai par personne (il est commun au projet), « Remettre au départ », « Quitter l'essai » |

> **Étape faite le 22 décembre 2026** (captures 14 à 22, et 23 à 25 pour l'essai). Différences avec la maquette : les pages « Membres » et « Versions » et les scénarios en échec arrivent avec leurs étapes ; les champs en lecture gardent le cadenas du studio ; un bouton « Ne pas la garder » permet d'oublier une saisie gardée ; sur un téléphone, « Essayer » se réduit à son icône pour laisser place au nom du projet ; sur une tablette, le menu reste déplié tant que la personne ne le replie pas, comme dans le studio. Une saisie dont le champ a changé entre-temps n'est jamais remise : le texte reste affiché, à recopier. L'essai montre la vraie application, sur toute la largeur, sous l'en-tête de la maquette ; elle garde sa barre « Mode essai » pour l'horloge et les parties à développer, sans le choix de la personne ni la remise au départ, qui sont dans l'en-tête. Un projet sans écran n'offre ni l'un ni l'autre.

### Publication et versions

> **Étape faite le 22 décembre 2026** (captures 26 à 33). Différences avec la maquette : la barre du haut ne dit pas « 1 scénario en échec » (la page Publier et la liste des versions le disent) ; l'icône du menu « Versions » est une horloge ; deux versions du même jour se distinguent par leur heure ; la phrase « Version publiée » s'affiche en bandeau au-dessus du titre. La case « Faire publier par une autre personne » est dans l'écran « Membres ». « Importer dans ce projet » est venu avec l'import.

| Sujet | État | Ce qui manque côté serveur |
|---|---|---|
| Demande de publication | Absent | demander avec une phrase, retirer, voir. Demander rend la main ; une saisie ou une reprise de la main annule la demande |
| « Faire publier par une autre personne » | Absent | le réglage du projet et le refus à la publication, d'après les auteurs du brouillon (déjà enregistrés). Le changement du réglage va au journal |
| Erreur du modèle bloquante | Déjà là | — |
| Phrase obligatoire | À compléter | sans phrase, le code prend le nom du brouillon |
| Scénario en échec | Absent | les scénarios ne sont pas joués à la publication, et la version ne porte pas la mention |
| La main après une publication | À compléter | elle n'est pas rendue |
| Liste, différences entre deux versions, repartir | Déjà là | — |
| Comparer au brouillon en cours | Absent | la comparaison ne connaît que des versions |

### Membres

> **Étape faite le 22 décembre 2026** (captures 34 à 38). Différences avec la maquette : la case de l'assistant est fermée pour un lecteur (« Pas pour un lecteur »), qui ne pourrait pas s'en servir ; deux personnes du même nom se distinguent par leur identifiant, montré au seul responsable ; quand la règle « Faire publier par une autre personne » est cochée dans un projet à un seul responsable, la page prévient qu'il pourrait ne plus pouvoir publier. Sur un téléphone, le tableau se lit personne par personne.

| Sujet | État | Ce qui manque côté serveur |
|---|---|---|
| Changer un droit, retirer, dernier responsable protégé | Déjà là | un concepteur qui devient lecteur perd aussi la main (étape 3) |
| Ajouter en choisissant dans une liste | Absent | la liste des personnes admises est réservée à l'administrateur ; il en faut une, réduite aux noms, pour les responsables |
| Assistant autorisé par personne | Déjà là | écrit, dans la suite de la PR #27 |

### Administration

> **Étape faite le 22 décembre 2026** (captures 39 à 47). Différences avec la maquette : retirer la seule personne responsable d'un projet fait nommer son remplaçant dans la même carte (T2), jamais l'administrateur qui agit (T1) ; le journal dit le numéro d'une version (T3) et montre aussi les connexions ; le plafond a son bouton « Enregistrer le plafond » et rappelle le maximum du serveur (T4) ; les personnes sont rangées par nom. Sur un téléphone, chaque tableau se lit fiche par fiche. Un projet archivé se voit déjà dans l'accueil et dans le projet, ce que la maquette rangeait dans les états.

| Sujet | État | Ce qui manque côté serveur |
|---|---|---|
| Ajouter une personne, lien montré une fois, nouveau lien, retirer l'accès | Déjà là | voir T2 |
| Dernière connexion, invitation en attente | Absent | — |
| Projets sans leur contenu | Absent | nom, responsables, taille, état |
| Archiver, rouvrir | Absent | l'état du projet, et le refus de toute écriture tant qu'il est archivé |
| Limites | Absent | projets ouverts : fixé dans le code. Essais, taille d'un projet, personnes admises : aucune limite. Rien ne se règle depuis l'écran |
| Autoriser ou couper l'assistant | À compléter | aujourd'hui, seul le réglage du serveur le fait |
| Dépense par projet | Déjà là | il manque le nombre de personnes autorisées par projet |
| Journal | À compléter | il est écrit, mais aucune route ne le lit |

### États

> **Étape faite le 22 décembre 2026** (captures 48 à 56). Différences avec la maquette : une place se libère dès qu'un projet n'est plus ouvert chez personne, et non après 30 minutes, parce qu'un projet au repos cède déjà sa place ; l'avis de taille atteinte se ferme ; une page de plus, « Vous n'êtes plus membre de ce projet », quand on est retiré pendant qu'on y travaille, avec la saisie en cours à recopier. Quand le studio est arrêté, c'est le mandataire (Caddy) qui sert la page d'attente.

| Sujet | État | Ce qui manque côté serveur |
|---|---|---|
| Introuvable, service indisponible, trop de projets ouverts | Déjà là | — |
| Projet archivé, taille atteinte | Absent | voir Administration |

### Export et import

> **Étape faite le 22 décembre 2026** (captures 57 à 67). Différences avec la maquette : le module absent est nommé par son nom technique, le seul que porte le fichier ; un projet neuf naît « Jamais publié », son contenu dans un premier brouillon ; un message de plus quand une autre personne a la main, et quand le fichier est identique au projet. L'import demande JavaScript ; sans lui, l'option ne s'affiche pas.

**La partie serveur est déjà écrite**, avec l'export et l'import de `docs/studio-web.md`. L'import n'a donc pas à attendre, une fois ces points repris :

| Sujet | État | Ce qui manque côté serveur |
|---|---|---|
| Exporter une version | Déjà là | le nom du fichier porte un numéro au lieu de la date |
| Contrôler, montrer, puis créer | À compléter | tout se fait en un seul appel ; il faut un contrôle qui ne crée rien, avec le contenu du fichier et les différences |
| Import dans un projet existant, réservé au responsable | Déjà là | corrigé avec l'export et l'import |
| Fichier qui contient du code, refusé dans les deux cas | Déjà là | corrigé avec l'export et l'import |
| Module absent du studio | À compléter | compté parmi les erreurs, au lieu d'un refus qui le nomme |
| Archive d'un projet déjà mis en service (`releases/`) | Déjà là | ce dossier est laissé de côté |

## 3. Suite du lot L3 à reprendre

« Repartir de cette version » ramène aussi l'ancienne liste des renommages (`renames.json`). À la mise à jour d'une application en service, des données pourraient ne plus suivre leur nouveau nom. Le brouillon le signalait déjà en clair. **Corrigé le 22 décembre 2026** : la reprise garde les renommages déjà faits et ajoute les renommages inverses.

## 4. Remplissage, pas des écarts

Les nombres affichés (50 Mo, 10 essais, 30 personnes, 50 USD) ne sont pas des décisions, comme le dit la maquette. Les trois premiers sont les valeurs de départ, réglables dans l'administration ; le plafond validé est de 20 USD par mois.

## 5. Projet qui s'ouvre (26 décembre 2026)

Demande d'Ismaël : un écran de chargement moderne à la place d'un texte en haut à gauche. L'ouverture d'un projet quitte donc la maquette (en-tête, titre et barre) : la marque du studio, animée, avec le nom du projet, au centre de la page, dans la page d'ouverture puis dans celle du studio (`src/studio/chargement.css`).
