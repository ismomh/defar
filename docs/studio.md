# Studio de l'analyste : parcours

Proposition du 3 décembre 2026, à valider. Elle s'appuie sur le rapport [`reports/Parcours analyste fabrique applicative.md`](../reports/Parcours%20analyste%20fabrique%20applicative.md) (plateformes low-code, générateurs pilotés par l'IA, affichage des erreurs, versions, passation au développeur). Ce que les sources établissent y est distingué de ce qui est transposé pour defar ; ici, tout est proposition pour defar.

Le studio est l'interface web par laquelle un analyste décrit une application sans voir le JSON. Il lit et écrit les fichiers de métadonnées décrits dans [`metamodele.md`](metamodele.md), et s'appuie sur le [validateur global](validateur.md).

## Qui utilise le studio

| Personne | Ce qu'elle fait dans le studio |
|---|---|
| **Analyste** | Cadre le besoin, modélise, essaie, corrige, fait évoluer, soumet. C'est l'utilisateur principal. |
| **Relecteur** (responsable métier ou référent technique) | Examine une demande de revue, approuve ou demande des changements. |
| **Développeur** | Reçoit les éléments à implémenter, complète le code, signale les incompatibilités. Il travaille surtout hors du studio, dans le dépôt Git. |
| **Assistant IA** | Propose des changements ; ne décide jamais. Le modèle d'IA est remplaçable. |

## Principes

1. **Un seul studio, des vues progressives.** Pas d'outil « analyste » séparé de l'outil « développeur » : les deux profils partagent les mêmes fichiers. La frontière se nomme par la tâche (modéliser, implémenter), pas par le niveau.
2. **Jamais de JSON à l'écran.** Chaque fichier a sa vue métier ; les messages, les différences et les anomalies parlent le vocabulaire de ces vues.
3. **L'IA propose, l'analyste décide.** Toute proposition passe par le validateur et se présente comme une liste de changements acceptables un par un. L'édition directe reste toujours possible.
4. **Le studio, pas l'IA, calcule ce qu'il montre.** Le résumé de chaque changement est tiré du diff des métadonnées, de façon déterministe. C'est ce qui rend le moteur IA remplaçable et le résumé fiable.
5. **L'enregistrement n'est jamais bloqué ; la publication l'est par les erreurs.** Les avertissements ne bloquent rien, ils demandent seulement d'être lus avant publication.
6. **« À développer » est un chemin normal.** Une règle `toImplement` n'est pas un échec de l'analyste : c'est un contrat avec le développeur, suivi jusqu'au code.
7. **Git reste sous le capot.** L'analyste manipule des brouillons, des demandes de revue et des versions publiées.
8. **Demander des cas concrets plutôt que des confirmations.** Quand l'IA doit lever une ambiguïté, elle demande un exemple ; une question fermée (« c'est bien ça ? ») pousse à accepter des propositions fausses.

## Vue d'ensemble des parcours

| Parcours | Déclencheur | Résultat | Fichiers écrits |
|---|---|---|---|
| [1. Cadrer](#1-cadrer) | Nouveau projet | Premier jet validé par l'analyste | `app.json`, `module.json`, `domain.json`, `roles.json`, fonctionnalités |
| [2. Modéliser](#2-modéliser) | Compléter ou ajuster un bloc | Bloc modifié, validé en continu | Celui de la vue ouverte |
| [3. Essayer](#3-essayer) | « Voir ce que ça donne » | Application parcourue sur des données d'exemple | Aucun (cas d'essai éventuellement enregistrés) |
| [4. Corriger](#4-corriger) | Anomalies signalées | Zéro erreur, avertissements lus | Ceux des éléments corrigés |
| [5. Faire évoluer](#5-faire-évoluer) | Nouvelle demande métier sur une application existante | Changements acceptés dans un brouillon | Ceux touchés par les changements acceptés |
| [6. Soumettre](#6-soumettre) | Brouillon prêt | Version publiée | Aucun (fusion et étiquette de version) |
| [7. Passer la main](#7-passer-la-main) | Version publiée avec des éléments à développer | Tickets suivis, squelettes générés | Aucun côté métadonnées |

## Socle commun

Ces éléments sont présents dans tous les parcours.

**Tableau de bord du projet.** Une carte par bloc du métamodèle : domaine, fonctionnalités, écrans, règles, workflows, rôles, événements. Chaque carte montre son nombre d'erreurs, d'avertissements et d'éléments à développer, et ouvre la vue du bloc. En tête : le brouillon courant, les demandes de revue en cours, la dernière version publiée.

**Barre du studio.** Le nom du brouillon, un indicateur d'erreurs (qui ne compte que les erreurs, pas les avertissements), le bouton « Essayer » et le bouton « Demander une revue ».

**Panneau de l'assistant.** Toujours latéral, jamais un écran à part. Il a deux modes visibles :

- **Discuter** : questions, explications (« pourquoi cette erreur ? », « qui peut valider une réservation ? »). Aucune modification.
- **Proposer** : l'assistant prépare des changements, présentés selon la boucle décrite au [parcours 5](#5-faire-évoluer).

Sélectionner un élément dans une vue (entité, attribut, composant d'écran, transition, case de la matrice, phrase de règle) cible la conversation sur cet élément.

**Liste des anomalies.** Un panneau repliable qui reprend les anomalies du validateur, filtrables par gravité et par fonctionnalité. Chaque ligne mène à l'élément dans sa vue. Le même texte apparaît dans la liste et à côté de l'élément.

**Vocabulaire.** Les termes techniques sont traduits une fois pour toutes :

| Technique | Studio |
|---|---|
| commit | étape enregistrée |
| branche | brouillon |
| pull request | demande de revue |
| merge | intégrer |
| tag | version publiée |
| `toImplement` | à développer |
| anomalie de gravité `erreur` / `avertissement` | erreur / point d'attention |

## 1. Cadrer

**Objectif** : passer d'un besoin exprimé en langage naturel à un premier jet que l'analyste a relu, sans qu'aucun fichier n'existe avant sa validation.

**Déroulé**

1. L'analyste décrit le besoin et peut joindre des pièces : un fichier Excel existant, des captures d'une ancienne application, une note de cadrage.
2. Le studio demande les éléments qui conditionnent la suite, sous forme de cas concrets plutôt que de questions fermées : « Donnez un exemple de réservation qui doit être refusée. »
3. L'assistant rédige un **plan en langage métier**, présenté en trois paliers que l'analyste valide l'un après l'autre :
   - **Acteurs et besoins** : qui utilise l'application, pour quoi faire (« Un agent réserve une salle pour une réunion »).
   - **Objets gérés** : entités, attributs principaux, listes de référence, objets venant du catalogue (« Les agents et leurs chefs de service viennent de `rh-socle` »).
   - **Fonctionnalités** : écrans attendus, circuits d'approbation, règles, droits par rôle.

   À chaque palier, l'analyste valide, corrige en ligne ou demande une nouvelle proposition. Chaque élément ajouté par l'assistant sans appui dans la description est marqué **« ajouté par hypothèse »** et doit être confirmé explicitement.
4. La validation du dernier palier engendre les fichiers : `app.json`, `module.json`, `domain.json`, `roles.json`, les dossiers de fonctionnalités avec écrans, règles et workflow.
5. Le validateur passe. Le studio ouvre le **tableau de bord**, avec les anomalies éventuelles et la liste des éléments à développer.

**Exemple (gestion-salles).** « Les agents réservent des salles de réunion. Une réservation est validée par le chef de service, puis par le directeur au-delà de 50 participants. Les gestionnaires administrent les salles. » Le fichier Excel des salles donne l'entité *Salle* et la liste de référence *Type de salle*. Le plan propose un statut « Annulée » que la description ne mentionnait pas : il est marqué « ajouté par hypothèse », l'analyste le refuse.

**Ce qui existe déjà** : les schémas, l'exemple de référence, le validateur. **À construire** : le plan intermédiaire (format et écran), l'import de tableur, la génération du premier jet par outils typés.

## 2. Modéliser

**Objectif** : compléter ou ajuster un bloc dans sa vue dédiée, avec une validation continue.

Une vue par bloc, chacune avec sa propre surface de saisie.

**Domaine** (`domain.json`)

- Une **fiche par entité** : libellés, attribut d'affichage, attributs avec leur type métier en français (texte, montant, date…) et leurs options, relations, contraintes, comportements (audit, suppression logique, historique).
- Un **diagramme des relations** en lecture et navigation ; la saisie se fait sur les fiches.
- L'**import de tableur** propose des entités, des attributs typés et des listes de référence.
- Les listes de référence et les énumérations sont créées depuis l'attribut qui les utilise.
- La fiche affiche aussi les **règles de validation** de `rules.json` qui visent l'entité : elles s'appliquent d'office, à côté des contraintes du domaine.
- **Renommer** une entité, un attribut ou une relation met à jour toutes les références en une étape ; le studio montre auparavant la liste des éléments touchés.

**Écrans** (`screens/*.json`)

- L'analyste choisit un **gabarit** (liste, formulaire, maître-détail, tableau de bord, assistant, calendrier) et une entité ; le studio génère un écran par défaut au format wf.
- L'écran s'ajuste dans l'**éditeur de wireframes** : déplacer un champ, ajouter un onglet, relier un bouton à une transition ou à une opération, restreindre un composant à des rôles.
- Les champs `field` proposent les attributs de l'entité, y compris à travers les relations (`salle.nom`).

**Règles** (`rules.json`) : trois façons, de la plus guidée à la plus libre.

1. **Choisir dans la bibliothèque** : `currentUser`, `roleMembers`, et les règles exportées par les dépendances (`rh-socle:managerOf`), avec leurs paramètres présentés comme des champs.
2. **Écrire une condition ou un calcul** : une table de décision compacte et sans codage couleur, ou une formule de syntaxe familière (proche d'Excel). Le studio la traduit en JSON Logic et la relit en français : « Le nombre de participants ne dépasse pas la capacité de la salle. »
3. **Décrire ce que la règle doit faire** : texte libre, qui crée une règle à développer.

Chaque règle s'affiche comme une phrase, avec son usage (validation, calcul, condition, approbateur, filtre) et son niveau en badge.

**Workflow** (`workflow.json`, type fourni par `business-lifecycle`)

- Un **assistant de circuit d'approbation** : étapes, approbateur (rôle, personne ou règle), mode séquentiel ou parallèle, quorum, délai et relance, étape conditionnelle.
- L'assistant engendre les états et les transitions ; l'analyste les ajuste ensuite dans le **diagramme d'états** (glisser une transition, régler ses rôles, sa condition, les champs requis, les actions).
- Les cas délicats (N approbateurs désignés dynamiquement, retour en arrière) sont fournis comme motifs prêts à l'emploi.

**Rôles** (`roles.json`)

- Une **matrice rôles × fonctionnalités** sur un seul écran : cocher une case donne l'accès.
- Une vue secondaire par rôle pour les droits sur les entités et les attributs (lecture, modification, aucun) et le filtre sur les données (« ne voit que ses réservations »).

**Événements** (`events.json`, `subscriptions.json`) : des cartes « Quand *réservation validée*, si *plus de 20 participants*, alors *prévenir les gestionnaires* ».

**Pendant la saisie** : contrôles locaux à la sortie d'un champ, validation globale en arrière-plan après chaque modification enregistrée (voir [parcours 4](#4-corriger)).

## 3. Essayer

**Objectif** : parcourir l'application telle qu'elle est décrite, avant toute génération, pour vérifier qu'elle répond au besoin.

**Déroulé**

1. L'analyste clique sur « Essayer ». Le studio ouvre un **aperçu interprété** du modèle : les wireframes deviennent navigables, les formulaires sont reliés au domaine, les boutons déclenchent les transitions, les règles JSON Logic sont évaluées.
2. Des **données d'exemple** sont générées à partir des types, des listes de référence et des contraintes (une salle de 12 places, une réservation de 15 participants pour tester `capaciteMax`).
3. Un sélecteur **« voir en tant que »** change de rôle : menus, écrans, boutons et données visibles suivent la matrice et les filtres.
4. Une règle à développer est **simulée** : l'analyste choisit le résultat (« la salle est déjà réservée : oui / non »), et l'aperçu signale clairement qu'il s'agit d'une simulation.
5. Un essai peut être enregistré comme **cas d'essai** (données, rôle, actions, résultat attendu). Les réponses données à l'assistant lors du cadrage en fournissent une partie.

**Exemple.** En tant que *demandeur*, l'analyste crée une réservation de 15 participants dans une salle de 12 places : le bouton « Soumettre » reste inactif, avec le message de la condition. En tant que *directeur*, il ne voit que les réservations de plus de 50 participants à approuver.

**À construire** : l'interpréteur (wireframes, transitions, évaluation JSON Logic avec la bibliothèque d'opérateurs et l'opérateur `rule`), le générateur de données d'exemple, le format des cas d'essai.

## 4. Corriger

**Objectif** : amener le projet à zéro erreur et à des points d'attention lus, sans jamais bloquer l'analyste pendant qu'il travaille.

**Quand le studio valide**

| Moment | Ce qui est vérifié | Effet |
|---|---|---|
| Sortie d'un champ | Contrôles locaux (format, obligatoire, valeurs permises) | Message sous le champ |
| Après chaque modification enregistrée | Validation globale, en arrière-plan | Marqueurs et compteurs mis à jour, sans fenêtre |
| Demande de revue, publication | Validation complète | Bloquante sur les erreurs ; les points d'attention doivent être lus |

**Où les anomalies s'affichent.** Le validateur donne pour chaque anomalie un fichier et un pointeur JSON. Une table de correspondance les traduit en vue et en élément :

| Fichier et pointeur | Vue et élément |
|---|---|
| `domain.json` `/entities/E/attributes/a` | Fiche de l'entité E, attribut a |
| `domain.json` `/entities/E/relations/r` | Fiche de l'entité E, relation r ; lien sur le diagramme |
| `roles.json` `/roles/R/features/i` | Matrice, ligne R |
| `roles.json` `/roles/R/entities/E/filter` | Droits du rôle R sur E, filtre |
| `screens/S.json` `/content/…` | Éditeur de l'écran S, composant désigné |
| `workflow.json` `/transitions/i` | Diagramme d'états, transition i |
| `workflow.json` `/approvals/c/steps/i` | Assistant de circuit c, étape i |
| `rules.json` `/rules/n` | Phrase de la règle n |
| `events.json` `/events/N` | Carte de l'événement N |
| `subscriptions.json` `/subscriptions/i` | Carte « Quand… alors… » i |
| `module.json` `/exports/…`, `/dependsOn/…` | Paramètres du module |
| `app.json` `/menu/…`, `/roles/…`, `/customizations/…` | Paramètres du projet |

Les messages du validateur sont reformulés dans ce vocabulaire de vues : « Le bouton *Soumettre* de l'écran *Réservation* déclenche une transition que le workflow ne connaît pas » plutôt que le code et le chemin.

**Anomalies entre deux éléments.** Beaucoup d'anomalies relient deux éléments (un bouton et une transition, un abonnement et un événement). Elles s'affichent sur l'élément qui fait la référence, avec un lien vers l'élément visé.

**Ordre de présentation.** Les erreurs d'abord, groupées par fonctionnalité. Quand une seule cause produit plusieurs anomalies (un renommage, par exemple), elles sont regroupées sous cette cause.

**Aide et correctifs.** Le code stable de chaque anomalie donne accès à une aide « pourquoi » et « comment corriger », et parfois à un **correctif rapide** (« créer la transition *envoyer* », « ajouter *rules.managerOf* aux éléments utilisés »). Un correctif rapide suit la même boucle qu'une proposition de l'assistant.

**Points d'attention écartés.** Un point d'attention peut être écarté avec un **motif**. Ce choix est enregistré dans le projet, visible de toute l'équipe, et montré au relecteur.

**Exemple.** L'analyste renomme la transition *soumettre* en *envoyer* dans le diagramme d'états. La liste montre une seule cause, « transition renommée », qui regroupe deux erreurs : le bouton de l'écran *Réservation* et l'API *soumettre-reservation*. Le correctif rapide propose de mettre à jour les deux références.

**Ce qui existe déjà** : gravités, codes stables, pointeurs, messages en français, absence de cascades après un fichier invalide. **À construire** : la table de correspondance (première version : `src/lieux.js`, lieu lisible de chaque anomalie dans le studio et la console), la reformulation par vue, le regroupement par cause, l'aide par code, les correctifs rapides, les points d'attention écartés (format versionné).

## 5. Faire évoluer

**Objectif** : modifier une application existante à partir d'une demande métier, sans changements silencieux ni dérive. C'est le parcours le plus risqué : il faut le prototyper en premier.

**Déroulé**

1. **Brouillon.** À la première modification, le studio ouvre un brouillon nommé d'après la demande. L'application publiée n'est pas touchée.
2. **Demande.** L'analyste formule la demande dans le panneau, en mode Proposer, ou modifie directement une vue. Les deux voies produisent les mêmes changements.
3. **Proposition.** L'assistant prépare des changements par des **outils typés** (ajouter un attribut, créer une transition, cocher une case de la matrice), jamais par du JSON écrit en texte libre.
4. **Contrôle.** Le studio applique les changements sur une copie et lance le validateur. Si des anomalies apparaissent, elles sont renvoyées à l'assistant pour qu'il les corrige ; celles qui persistent sont montrées à l'analyste avec la proposition.
5. **Présentation.** Le studio calcule lui-même, à partir du diff, **un résumé par changement** (« Ajout de l'attribut *motif de rejet* à *Réservation*, obligatoire »). L'assistant ne fournit que la justification. Chaque changement s'affiche aussi dans sa vue (attribut surligné sur la fiche, transition colorée sur le diagramme, case modifiée dans la matrice).
6. **Signalements.**
   - Tout changement **hors du périmètre** de la demande est signalé (« la demande portait sur le rejet ; ce changement touche les droits du rôle *demandeur* »).
   - Tout élément **sans appui** dans la demande est marqué « ajouté par hypothèse ».
   - Toute **suppression** est isolée et confirmée à part.
7. **Décision.** L'analyste accepte ou rejette chaque changement. Les changements acceptés deviennent une étape enregistrée du brouillon ; les rejetés sont oubliés.
8. **Ambiguïté.** Si l'assistant doit trancher un point, il demande un cas concret, et la réponse peut devenir un cas d'essai.

**Exemple.** Demande : « Quand on rejette une réservation, on doit choisir un motif : salle indisponible, capacité insuffisante ou autre. » L'assistant propose :

| Changement (résumé calculé par le studio) | Vue | Signalement |
|---|---|---|
| Nouvelle liste de référence *Motif de rejet* avec trois valeurs | Domaine | — |
| Ajout de l'attribut *motif de rejet* à *Réservation* (liste *Motif de rejet*) | Domaine | — |
| La transition *rejeter* exige le *motif de rejet* | Workflow | — |
| Ajout du champ *motif de rejet* dans le détail de l'écran *Réservations à valider* | Écran | — |
| Le *commentaire* devient obligatoire si le motif est « autre » | Règles | Ajouté par hypothèse |
| Le rôle *demandeur* peut modifier la liste *Motif de rejet* | Rôles | Hors périmètre |

Avant de proposer la cinquième ligne, l'assistant a demandé : « Pour un rejet avec le motif *autre*, que doit-on saisir d'autre ? Donnez un exemple. » L'analyste accepte les quatre premières lignes et la cinquième, et rejette la sixième.

**À construire** : l'API d'édition (outils typés) partagée par les vues et l'assistant, le diff sémantique des métadonnées et ses résumés, la détection du périmètre et des hypothèses, le rendu des changements dans les vues.

## 6. Soumettre

*Fait en partie* (voir « Ce qui est fait », « Demander une revue ») : une page de revue autonome par proposition en attente, et les retours du relecteur notés par l'analyste ; pas de circuit à plusieurs, ni de revue d'un brouillon entier.

**Objectif** : faire relire un brouillon et le publier.

**Déroulé**

1. L'analyste clique sur « Demander une revue ». La validation complète passe : la demande reste impossible tant qu'il y a des erreurs, et les points d'attention doivent avoir été lus.
2. Le studio prépare la demande de revue :
   - les **changements par vue**, sous forme visuelle (entités ajoutées sur le diagramme, cases changées dans la matrice, transitions colorées, phrases de règles avant et après) ;
   - les **points d'attention écartés**, avec leur motif ;
   - les **éléments à développer** nouveaux ou modifiés ;
   - un lien vers l'**aperçu du brouillon**.
3. Le relecteur commente les éléments (les commentaires sont attachés à l'identifiant de l'élément et survivent aux intégrations), puis approuve ou demande des changements.
4. À l'approbation, le brouillon est intégré. L'intégration est **sémantique** : les éléments sont comparés par leur identifiant, et un conflit n'apparaît que si la même propriété du même élément a changé des deux côtés. Le validateur repasse après l'intégration ; une anomalie qu'elle introduit lui est attribuée.
5. Une **version publiée** est créée. Restaurer une version antérieure crée une nouvelle version et ne réécrit jamais l'historique.

**Travail à plusieurs.** Chaque analyste travaille dans son brouillon. Dans un même brouillon, un verrou léger par élément avec indicateur de présence (« Awa modifie *Salle* ») évite les modifications concurrentes ; la co-édition en temps réel n'est pas prévue.

## 7. Passer la main

**Objectif** : transmettre au développeur ce que l'analyste n'a pas pu exprimer, et suivre ce travail jusqu'au code.

**Déroulé**

1. Chaque élément à développer devient un **ticket** avec un identifiant stable. Il porte la description en langage naturel, l'usage, l'entité, les paramètres, la source, le message, et le fichier d'origine. Sont concernés : les règles `toImplement`, les attributs calculés `toImplement`, les contraintes `toImplement`, les réactions `toImplement` des abonnements.
2. Le ticket suit un statut : **à faire**, **en cours**, **implémentée**, **à revoir**. Il peut être exporté vers Jira ou Azure DevOps.
3. Le générateur produit pour chaque élément un **squelette** selon le motif Generation Gap : une classe ou une interface régénérée à chaque fois, et une classe d'implémentation créée une seule fois puis jamais écrasée.
4. Si l'analyste change la signature d'un élément (un paramètre ajouté à une règle, par exemple), la régénération détecte l'implémentation devenue incompatible et passe le ticket à **à revoir**, au lieu d'écraser le code.
5. Le nombre d'éléments à développer non couverts est un **critère de passage en production**, affiché sur le tableau de bord et dans la demande de revue.
6. Le studio génère un **dossier de spécification** à partir des métadonnées : dictionnaire de données, matrice des rôles, règles et usages, circuits d'approbation, catalogue d'événements, liste des éléments à développer.

Le flux va toujours **du modèle vers le code** : aucune synchronisation du code vers les métadonnées.

**Exemple.** Dans le module `reservations`, deux éléments sont à développer : la règle de validation *pasDeChevauchement*, appliquée d'office à chaque enregistrement d'une réservation, et la réaction *liberer-salles-agent-parti*. Côté `rh-socle`, les règles *managerOf* et *sameStructureAs* sont développées une fois, dans le module du catalogue.

## Ce que les parcours demandent au noyau

| Besoin | Parcours | État |
|---|---|---|
| Anomalies avec gravité, code stable, fichier, pointeur, message | 4, 6 | Existe |
| Désignation des éléments par leur nom, renommage comme opération tracée (commentaires, tickets, intégration) | 2, 5, 6, 7 | Renommage des entités, membres, rôles et règles fait ; rejeu à l'intégration à construire |
| API d'édition par outils typés, commune aux vues, à l'assistant et aux correctifs rapides | 1, 2, 4, 5 | Première version ([`edition.md`](edition.md)) |
| Diff sémantique des métadonnées et résumé par changement | 5, 6 | Première version ([`edition.md`](edition.md)) |
| Regroupement des anomalies par cause | 4 | À construire dans le validateur |
| Points d'attention écartés, versionnés avec le projet | 4, 6 | Format à définir |
| Interpréteur de modèle pour l'aperçu, données d'exemple | 3 | À construire (l'évaluation JSON Logic a des implémentations de référence pour les opérateurs de la plateforme) |
| Inventaire des éléments `toImplement` avec identifiant et statut | 7 | À construire |
| Générateur avec Generation Gap et contrôle de signature | 7 | À construire (générateur Jmix) |

## Questions ouvertes

1. **Plan de cadrage.** Faut-il un format de fichier pour le plan intermédiaire, conservé avec le projet, ou n'est-ce qu'un état temporaire du studio ?
2. **Formules.** Quelle syntaxe pour les conditions et calculs saisis à la main : proche d'Excel, phrases guidées par listes déroulantes, ou les deux ?
3. **Diagramme d'états ou constructeur d'étapes.** Aucune étude ne compare ces représentations chez des utilisateurs métier. L'assistant de circuit d'approbation suffit-il pour la plupart des cas, le diagramme servant aux ajustements ?
4. **Données d'exemple.** Faut-il pouvoir importer des données réelles anonymisées dans l'aperçu ?
5. **Relecteur.** Qui relit : le responsable métier, le référent technique, les deux ? Faut-il des règles d'approbation par type de changement (droits, règles) ?
6. **Hébergement du studio.** Application web multi-projets sur la plateforme (section 3 de la spec), avec quel modèle de comptes et de droits sur les projets ?

## Questions tranchées

- **Identifiants** (4 décembre 2026) : les éléments restent désignés par leur nom. « Renommer » est une opération de l'API d'édition qui met à jour toutes les références en une étape et laisse une trace dans l'historique du brouillon ; la trace est rejouée quand on intègre un autre brouillon, et les commentaires et tickets la suivent. Renommer un élément exporté est signalé comme changement cassant.
- **Règles de validation** (4 décembre 2026) : une règle `validation` qui porte sur une entité s'applique d'office ; les contraintes du domaine n'acceptent plus `toImplement`. La fiche d'entité affiche ensemble les contraintes du domaine et les règles de validation qui la visent.

## Maquettes

Les maquettes des parcours « Faire évoluer » et « Corriger » sont dans [`maquettes/studio/`](maquettes/studio/), au format wf (version 0.7.1 par le CDN ; ouvrir `index.html` dans un navigateur) :

| Page | Contenu |
|---|---|
| `index.html` | Tableau de bord : cartes par bloc avec compteurs, éléments à développer, brouillons et revues, versions, assistant replié, carte des parcours maquettés |
| `proposition.html` | Proposition de l'assistant : changements résumés à accepter un par un, signalements « ajouté par hypothèse » et « hors périmètre », contrôle de la proposition ; états « anomalie persistante » et « après acceptation » ; conversation en mode Proposer avec la question par cas concret |
| `fiche-entite.html` | Rendu d'un changement dans la fiche de *Réservation* : attribut proposé surligné, contraintes et règles de validation ensemble, relations en lecture |
| `workflow.html` | Rendu d'un changement dans le diagramme d'états : transition *rejeter* et champ requis proposé, circuit d'approbation |
| `anomalies.html` | Liste des anomalies regroupées par cause, correctifs rapides, erreur montrée sur l'écran concerné, aide liée au code, point d'attention écarté avec un motif |

Limites de wf relevées en maquettant (propositions détaillées dans [`propositions-wf.md`](propositions-wf.md), transmises pour mise en œuvre) : `wf-row` aligne ses colonnes en bas (les maquettes passent par `wf-columns cols="12"`) ; `wf-flow` ne permet pas de mettre en évidence une boîte ou une flèche (un état ou une transition « proposés »).

## Ce qui est fait

**Première page du studio** (5 décembre 2026) : prototype du parcours 5, branché sur la bibliothèque d'édition et sur l'assistant ([`assistant.md`](assistant.md)).

```
npm run studio -- <projet> [--catalogue <dossier>] [--port 8765] [--wf <clone de wf>]
```

lance un serveur local (`bin/studio.js`, `src/studio/`, `node:http` sans framework) et affiche l'adresse à ouvrir. La page n'a pas d'étape de construction : elle est dessinée avec les **composants wf** (`wf-layout`, `wf-nav`, `wf-sidebar`, `wf-card`, `wf-table`, `wf-alert`, `wf-badge`, `wf-checkbox`, `wf-kpi`…) chargés depuis le CDN à la version du registre (`src/wf-registre.json`), ou depuis une copie locale (`--wf` ou `DEFAR_WF`), plus un petit JavaScript sans dépendance (`src/studio/studio.js`). defar devient ainsi un utilisateur de wf, et le studio garde l'allure de ses maquettes.

| Vue | Contenu |
|---|---|
| Tableau de bord | Application, modules, entités, fonctionnalités (et rôles qui y ont accès), listes de valeurs ; état de validation ; propositions en attente avec leurs signalements |
| Anomalies | Erreurs puis points d'attention du validateur : message et élément concerné en termes du modèle (« Entité « Salle », attribut d'affichage », `src/lieux.js`) ; fichier, pointeur et code repliés (« Voir ») |
| Propositions | Toutes les propositions : origine (assistant ou studio), date, statut, nombre de lignes, signalements |
| Revue d'une proposition | Demande, périmètre déclaré, contrôle (anomalies introduites ou corrigées) ; une carte par ligne : résumés calculés par la plateforme (`src/comparaison.js`), en termes du modèle (« La transition « Rejeter » exige désormais « Motif de rejet » », « Champ « Motif de rejet » ajouté dans la carte « Détail » de l'écran « Réservations à valider » »), avec fichiers et pointeurs dans un « Détail technique » replié, pourquoi, hypothèse, badges **hors périmètre**, **ajouté par hypothèse**, **suppression** ; case « Accepter » par ligne ; « Accepter la sélection » et « Refuser » |
| Saisir une proposition | Demande, périmètre et opérations en JSON, pour essayer le studio sans IA |

Les lignes sans signalement sont cochées d'office ; une ligne signalée ne l'est jamais et doit être choisie explicitement (depuis le 7 décembre 2026, par « Garder » ou « Écarter » : voir [Direction visuelle Atelier](#direction-visuelle-atelier)). Accepter écrit seulement les lignes choisies, revalide le projet et montre le résultat ; ensuite, « Essayer » démarre l'aperçu du moteur de référence sur un port libre (comme `npm run essayer`) et « Maquettes » génère les maquettes wf (`src/maquettes/`) dans un dossier temporaire servi par le studio.

**Propositions partagées.** Le serveur MCP de l'assistant et le studio enregistrent chaque proposition dans `<projet>/.defar/propositions/<id>.json` (format `defar-proposition/1` : statut `en attente`, `acceptée`, `refusée` ou `périmée`, date, origine, demande, périmètre, opérations, lignes, anomalies introduites et corrigées, décision). Le dossier `.defar/` est ignoré par git et par l'espace de travail. Une proposition garde l'empreinte du projet sur lequel elle a été préparée : si le projet a changé depuis (une autre proposition acceptée, une modification à la main), elle est **périmée** et ne peut plus être acceptée.

**Sécurité minimale.** Écoute sur `127.0.0.1` seulement, en-tête `Host` vérifié, jeton aléatoire par lancement exigé par toute l'API (`X-Defar-Jeton` ou `?jeton=` ; le flux poussé n'accepte que l'en-tête ou un ticket à usage unique, voir « Flux poussé »), corps JSON obligatoire pour les appels qui écrivent. Une opération générique ne peut viser qu'un fichier `.json` du projet, sans `..` ni dossier caché (`cheminDeProjetValide` dans `src/espace.js`, contrôlé aussi à l'écriture).

**API** : `GET /api/projet`, `GET /api/propositions`, `GET /api/propositions/<id>`, `POST /api/propositions` (`{ demande, perimetre, operations }`), `POST /api/propositions/<id>/accepter` (`{ indices }`), `POST /api/propositions/<id>/refuser`, `POST /api/maquettes`, `POST /api/essayer`.

**Tests** : `tests/studio.test.js` (API sur une copie de `gestion-salles`, registre partagé avec une session de l'assistant, et un test Playwright qui ouvre la page et accepte une sélection, ignoré sans Playwright ou sans copie locale de wf). Captures : `node scripts/capturer-studio.mjs` → [`captures/studio/`](captures/studio/) (tableau de bord, revue d'une proposition, après acceptation).

![Revue d'une proposition](captures/studio/2-revue-proposition.png)

**Conversation, brouillons, vues métier, besoin** (6 décembre 2026). Le studio prend en charge la boucle entière du parcours 5 sans client MCP séparé.

```
npm run studio -- <projet> [--catalogue …] [--moteur claude-code|api|simule] [--modele …] [--duree-max 900] [--cout-max 3]
```

| Vue | Contenu |
|---|---|
| Conversation (`#/assistant`) | L'analyste écrit sa demande ; le studio la passe au **moteur d'IA** configuré, qui travaille par les outils de l'assistant (sans `accepter`) et enregistre ses propositions. Pendant le travail, la page suit en direct (flux poussé, voir plus bas) : outils appelés avec leur résultat abrégé (« Prépare une proposition → proposition p1 : 3 ligne(s), valide », « Joue des scénarios → 18 réussi(s) »), refus des outils, textes intermédiaires, temps écoulé ; à la fin, la réponse, les **questions** de l'IA (outil `questions_poser`), le coût, le nombre de tours et les liens vers les propositions. « Suite de la conversation précédente » rappelle au moteur la demande, la réponse et les questions précédentes : c'est ainsi qu'on lui répond. Bouton « Arrêter » |
| Revue d'une proposition | En plus des lignes : **« Ce que le changement donne »**, la fiche de chaque entité touchée (champs, type, obligatoire, badge Ajouté / Modifié / Supprimé avec le détail) et le **diagramme d'états** de chaque cycle de vie touché, après puis avant, avec les marques de wf-flow 0.8.0 (`+État` nouveau, `!État` final, `*État` touché, `~>` transition ajoutée, `=>` transition modifiée) ; chaque **écran** touché rendu en composants wf, après et avant, composants marqués ; les **droits** touchés (rôles × fonctionnalités, rôles × entité), cases changées marquées (voir plus bas). Deux boutons : « Accepter dans un brouillon » (par défaut) et « Accepter dans le projet » ; un seul, « Accepter dans le brouillon bN », quand un brouillon est ouvert |
| Brouillon (`#/brouillon`) | Brouillon ouvert : validation, changements par rapport au projet (résumés de la plateforme), propositions acceptées dedans, « Essayer l'application », « Voir les maquettes », « Jouer les scénarios » (tous portent sur le brouillon), « Publier dans le projet », « Abandonner » (avec motif) ; historique des brouillons publiés ou abandonnés |
| Besoin et hypothèses (`#/besoin`) | Énoncé de `requirements.json` ; exigences avec les éléments qui les réalisent (en termes du modèle) et la **couverture** : scénarios verts ou rouges sur le moteur de référence, verdict couverte / en échec / non couverte / non jouée (calcul partagé avec le bon de livraison, `src/tracabilite.js`), en une **ligne de traçabilité** par exigence ; hypothèses avec leur statut, « Confirmer » / « Rejeter » (motif facultatif) ; tous les scénarios, **y compris ceux tenus à l'écart** de l'IA, à jouer d'un coup ou un par un. Les résultats restent valables tant que le modèle ne change pas (décider d'une hypothèse ne les rend pas caducs) |

![Conversation avec le moteur claude-code](captures/studio/8-conversation-claude-code.png)

**Moteurs d'IA** (`src/assistant/moteurs/`, détail dans [`assistant.md`](assistant.md#moteurs)) : `claude-code` (défaut ; `claude -p` avec le serveur MCP de defar et lui seul), `api` (API Messages d'Anthropic par `fetch`, clé dans `ANTHROPIC_API_KEY`, indisponible sans elle), `simule` (script, pour les tests et les démonstrations). Choix par `--moteur`, sinon `DEFAR_MOTEUR`. Limites par conversation : durée (`--duree-max`, 900 s), coût (`--cout-max`, 3 USD, passé aussi au moteur), une conversation à la fois (409 sinon) ; arrêt par l'analyste. Chaque conversation est tracée dans `<projet>/.defar/conversations/<id>.json` (`defar-conversation/1` : demande, moteur, cible, événements, réponse, questions, coût, tours, propositions, statut `terminée`, `arrêtée` ou `échouée`).

**Brouillon** (`src/assistant/brouillon.js`) : une copie de travail sous `<projet>/.defar/brouillon/projet/`, un seul à la fois. Accepter « dans un brouillon » l'ouvre au besoin (nommé d'après la demande) et y écrit ; tant qu'il est ouvert, **tout suit le brouillon** : les propositions suivantes (studio, conversation, serveur MCP) se préparent sur lui, l'aperçu, les maquettes, les scénarios et la validation le lisent. Publier revalide (les erreurs bloquent), refuse si le projet a changé depuis l'ouverture, puis écrit les métadonnées dans le projet ; abandonner n'écrit rien. L'aperçu lancé sur un brouillon (sa commande hors du studio vise la copie de travail) est arrêté à la publication ou à l'abandon. Traces : fiche `brouillon.json` (`defar-brouillon/1`, base = empreinte du projet, propositions acceptées), puis `<projet>/.defar/brouillons/<id>.json` avec statut, changements, fichiers écrits ; chaque proposition note sur quoi elle a été préparée (`preparee`) et, à la publication, `decision.publication`.

**Étapes et retour en arrière dans un brouillon** (6 décembre 2026). Chaque proposition acceptée dans le brouillon y devient une **étape** numérotée : étape de départ, proposition, demande, source (assistant, studio, analyste), lignes retenues, date, résumés des changements par rapport à l'étape de départ (calculés par la plateforme), empreinte. L'état de la copie de travail après chaque étape est gardé tel quel sous `<projet>/.defar/brouillon/etapes/<n>/` ; l'étape 0 est le brouillon à son ouverture. La page du brouillon montre une carte **« Étapes du brouillon »** (`wf-timeline`) : ouverture, étapes (l'état actuel marqué), étapes annulées barrées avec la date et l'étape de retour, retours en arrière, et un bouton « Revenir à l'étape N » sur chaque étape active antérieure.

**Revenir à l'étape N** (`revenirAEtape` dans `brouillon.js`, `session.revenirBrouillon(n)`) :

- remet la copie de travail exactement dans l'état gardé après l'étape N, **octet pour octet** sur tous les fichiers du projet (préparée à côté, contrôlée par son empreinte, puis mise en place par deux renommages : un autre processus ne voit jamais un état partiel) ;
- passe les étapes suivantes au statut **« annulée »** (`annulee: { date, retour }`) : elles restent dans la fiche, consultables, avec leurs résumés ; l'état gardé d'une étape annulée est effacé ; le retour est noté dans `retours` (`{ date, etape, depuis, annulees, horsEtapes? }`) ; les numéros ne sont jamais réutilisés (la prochaine étape porte le numéro suivant et indique d'où elle part) ;
- garde la trace de ce qu'il écarte sans que ce soit une étape : si la copie de travail a été modifiée hors des étapes depuis l'étape courante (fichier retouché à la main), les résumés de ces modifications sont notés dans `horsEtapes` du retour et montrés dans la carte des étapes ;
- remet leurs propositions **« en attente »** dans le registre, la décision annulée étant gardée dans `annulations` (`{ date, brouillon, etape, retour, decision }`) : la proposition de l'étape N+1, préparée sur l'état N, s'applique de nouveau et peut être réacceptée (même état, octet pour octet) ou refusée ; les suivantes, préparées sur un état disparu, se lisent **« périmée »** ; la page de revue montre « Acceptée puis annulée » ;
- revalide le brouillon et rend le résultat ; les scénarios joués ne valent plus (ils suivent l'empreinte du modèle) ;
- est **refusé (409) pendant une conversation** de l'assistant, qui travaille sur le brouillon, y compris pendant son démarrage (le moteur vérifie sa disponibilité) : la vérification est refaite dans la file des décisions de la session, au moment où le retour passe (`revenirBrouillon(n, { garde })`) ; refusé aussi pour une étape annulée ou inconnue, ou pour l'étape courante. Une seule conversation à la fois : la place est prise dès la demande, et deux demandes simultanées n'en lancent qu'une (la seconde reçoit 409).

À la publication, seules les propositions des étapes actives sont notées publiées ; la fiche archivée garde toutes les étapes.

![Étapes d'un brouillon après un retour à l'étape 1](captures/studio/9-brouillon-etapes.png)

**Vues métier des écrans et des droits** (6 décembre 2026). La revue d'une proposition montre, sous les fiches d'entité et les cycles de vie, deux nouvelles vues, calculées par la plateforme à partir des fichiers avant et après (`vuesMetier` dans `src/studio/vues.js`), jamais fournies par l'IA. Une proposition qui ne touche ni écran ni droit n'en montre aucune.

- **Écran** (`src/studio/vues-ecrans.js`) : pour chaque fichier d'écran ajouté, retiré ou modifié, une carte avec l'écran **rendu en composants wf** dans un cadre `wf-device`, « Après le changement » et « Avant » au choix (`wf-states`). L'écran est rendu **tel qu'écrit**, sans moteur ni jeu d'essai, et même si le modèle est invalide : un `field` devient le composant de saisie que le domaine de la même version implique (libellé, obligatoire, lecture seule, type de saisie, liste de valeurs pour une énumération, liste pour une relation, interrupteur pour un booléen, aide) ; les colonnes d'un tableau prennent les libellés de leurs `bind` (à travers les relations, y compris vers un module du catalogue), ou de `group`/`measure` pour un agrégat ; tableaux, listes et graphiques montrent les rangées fictives de wf ; les attributs de la plateforme (`bind`, `transition`, `roles`, `when`…) disparaissent. Chaque composant **ajouté**, **modifié**, **déplacé** ou **retiré** (ce dernier dans la version « Avant ») est entouré d'une pastille numérotée (`wf-marker`, cadre vert, orange, bleu ou rouge en pointillés) que détaille la liste « Ce qui change dans l'écran » (`wf-specs`, résumés de la comparaison). L'appariement des composants est celui des résumés (`marquesEcran` dans `src/comparaison.js`) ; un texte modifié directement dans le contenu de l'écran, hors de tout composant, figure dans la liste sans pastille. Un onglet qui contient un changement est ouvert ; une fenêtre fermée (`modal`/`drawer` `closed`) est montrée comme une carte (qui ne garde que ses propres attributs).
- **Droits** (`src/studio/vues-droits.js`) : pour chaque module dont `roles.json` ou la liste des fonctionnalités change, la **matrice rôles × fonctionnalités** (case accordée ou retirée marquée, rôle ou fonctionnalité ajouté ou retiré signalé), puis, pour chaque entité dont les droits d'au moins un rôle changent, un tableau **rôle × entité** : accès (lecture, écriture, aucun), opérations permises (création, modification, suppression), données visibles (filtre de rôle : sa description, sinon la règle et ses paramètres), attributs masqués (`none`), autres exceptions. Les cases changées sont marquées « modifié » et rappellent la valeur d'avant ; un rôle retiré apparaît barré. La comparaison porte sur ce que les droits veulent dire, pas sur leur écriture : forme courte (`"read"`) ou longue (`{ "access": "read" }`), clés dans un autre ordre, rien n'est marqué.

**Sûreté du rendu** : le texte du modèle (écrit par l'analyste ou proposé par l'IA) n'entre jamais tel quel dans la page. Le HTML de l'écran est produit côté serveur par le sérialiseur des maquettes (`src/maquettes/html.js`) : chaînes échappées, seuls les composants et attributs du registre wf sont gardés (un composant inconnu devient un `wf-placeholder`), sans lien (`href`, et les entrées « Libellé@lien » d'un attribut de liste écrit en chaîne, `items`, `options`, `columns`, `steps`, `series`, sont neutralisées en « \@ »), style, identifiant, `opens` ni attribut d'événement. Les vues ne lisent que les fichiers des modules (domaine, workflows, écrans, rôles, descripteurs), jamais le jeu d'essai ni ses scénarios : les scénarios tenus à l'écart n'y apparaissent pas. Elles ne sont pas exposées à l'assistant.

![Vues « écran » et « droits » d'une proposition](captures/studio/10-vues-ecran-droits.png)

**Flux poussé** (6 décembre 2026). La page n'interroge plus le serveur : elle ouvre un flux **Server-Sent Events** (`GET /api/flux`, `text/event-stream`, `src/studio/flux.js`) et se met à jour sur événement. Au repos, elle ne fait plus aucun appel.

| Événement | Données | Quand |
|---|---|---|
| `bonjour` | `{ battement }` | à l'ouverture du flux |
| `battement` | `{}` | toutes les 15 s (la page sait que la liaison vit) |
| `conversation` | `{ type: 'debut' \| 'fin', conversation }` ; `{ type: 'progression', id, rang, evenement, cout, statut }` ; `{ type: 'propositions', id, propositions }` ; `{ type: 'questions', id, questions }` | à chaque pas du moteur d'IA ; `conversation` est la fiche que rend `GET /api/conversation`, `evenement` une entrée de ses `evenements`, `rang` son numéro depuis le début (un trou fait relire la conversation entière) |
| `propositions` | `{ type: 'nouvelle' \| 'decidee' \| 'perimee' \| 'reprise', id, statut, source? }` | proposition enregistrée, acceptée ou refusée, devenue périmée, remise en attente par un retour en arrière |
| `brouillon` | `{ type: 'ouvert' \| 'etape' \| 'retour' \| 'publie' \| 'abandonne', id, etape }` | ouverture, étape enregistrée, retour en arrière, publication, abandon |
| `projet` | `{ type: 'modifie', cible: 'projet' \| 'brouillon' }` | le modèle courant (projet ou copie de travail du brouillon) a changé |
| `fin` | `{ raison }` | arrêt du studio, juste avant la fin du flux |

Les événements de la conversation viennent du gestionnaire des conversations (`signaler` de `creerConversations`). Les autres viennent d'une **veille** (`creerVeille`) qui compare ce que la page peut lire (statuts des propositions, brouillon et ses étapes, empreinte du modèle courant) à son état précédent et pousse les différences ; elle est déclenchée après chaque écriture du studio et par une surveillance du dossier du projet (`fs.watch` récursif, regroupée sur 120 ms ; comparaison toutes les 2 s si la surveillance est impossible), et voit donc aussi ce qu'écrit un serveur MCP lancé à part ou l'analyste à la main. Elle ne tourne que tant qu'une page au moins écoute.

**Pas de fuite** : le flux ne porte que des identifiants, des statuts, des numéros d'étape et la fiche de la conversation, tous lisibles par la page par l'API ; ni contenu de fichier, ni scénario (un test vérifie que les scénarios tenus à l'écart n'y apparaissent pas, même après les avoir joués). Il ne s'adresse qu'à la page de l'analyste : l'assistant n'y a pas accès.

**Accès : ticket à usage unique plutôt que cookie.** `EventSource` n'envoie pas d'en-tête. La page échange donc son jeton (en-tête `X-Defar-Jeton`) contre un **ticket** (`POST /api/flux/ticket` → `{ ticket, expire }`), aléatoire, valable une seule fois et 30 s, au plus 8 en circulation, qu'elle met dans l'adresse du flux (`/api/flux?ticket=…`). Le flux accepte aussi l'en-tête (clients autres que le navigateur) mais **refuse `?jeton=`** : le jeton ne figure pas dans l'adresse d'une connexion durable. Un cookie `HttpOnly; SameSite=Strict` a été écarté : les cookies ne sont pas isolés par port, il serait donc envoyé à tout autre serveur local sur `127.0.0.1` (l'aperçu que lance le studio, un autre studio, n'importe quelle application locale), deux studios ouverts en même temps se l'écraseraient, et `SameSite` ne protège pas d'une page servie par un autre port de la même machine (même « site »). Le ticket garde le modèle d'autorité tel qu'il était : seul le détenteur du jeton ouvre un flux. Au-delà de 16 flux ouverts, ou pendant l'arrêt, le studio répond 503.

**Reconnexion et repli.** Le ticket ne valant qu'une fois, la reconnexion automatique d'`EventSource` est remplacée par celle de la page : à une erreur, à `fin`, ou après trois battements sans rien recevoir, elle ferme le flux, passe en **repli** (badge « Liaison interrompue : actualisation toutes les 5 s » dans l'en-tête, interrogation lente des mêmes `GET`) et retente avec un nouveau ticket après 1, 2, 4… jusqu'à 30 s ; une fois reconnectée, elle relit l'état pour rattraper ce qui a changé pendant la coupure, et le repli s'arrête. Si le jeton n'est plus reconnu (studio relancé), elle cesse et invite à ouvrir la nouvelle adresse. L'état de la liaison est lisible dans `<html data-flux="ouvert | repli | fermé">`.

**Mise à jour sans gêner l'analyste.** Sur événement, la page relit l'état de la vue courante (les événements rapprochés sont regroupés sur 150 ms) et ne redessine que si ce qu'elle montre a changé ; pendant une saisie (champ de texte qui a le focus), elle attend que le champ perde le focus ; pendant une action en cours, elle laisse l'action recharger. La zone de la conversation est mise à jour seule, sans redessiner la page ; le temps écoulé avance chaque seconde sans appel au serveur.

**Arrêt.** `studio.fermer()` arrête la conversation en cours (sa fin est poussée), envoie `fin` à chaque page, termine les flux, arrête la veille et sa surveillance, puis ferme le serveur : aucune connexion ne reste ouverte.

**Relecture adverse** (6 décembre 2026) des étapes, des vues métier et du flux poussé : sept défauts prouvés par un test qui échouait, puis corrigés (`tests/studio-relecture.test.js`) — liens « Libellé@javascript:… » gardés dans un attribut de liste d'un écran (un clic dans l'aperçu aurait exécuté un script dans la page qui détient le jeton, et pu accepter une proposition à la place de l'analyste), tiroir fermé rendu en carte avec des attributs inconnus, droits identiques écrits autrement marqués changés, texte de l'écran modifié non détaillé, deux conversations simultanées, retour en arrière accepté pendant le démarrage d'une conversation, modification hors des étapes écartée sans trace. Le flux (accès sans jeton, d'une autre origine, scénarios tenus à l'écart, connexions abandonnées) et l'échappement des pages n'ont pas montré de défaut ; le parcours complet est joué dans Chromium sur `conges`.

**Hypothèses** : confirmer ou rejeter passe par deux opérations de la bibliothèque d'édition, `confirmerHypothese` et `rejeterHypothese` ([`edition.md`](edition.md)), enregistrées comme une proposition d'origine **analyste**, acceptée aussitôt : la décision est tracée dans le registre comme les autres. L'assistant ne peut pas les utiliser. Une hypothèse rejetée **reste** dans `requirements.json` avec le statut `rejected` et son motif (`rejectionReason`) ; la page la montre, grisée, avec le motif et un bouton « Confirmer malgré tout ». Le validateur avertit si elle est encore reliée au modèle ou à des scénarios (`hypothese-rejetee-en-oeuvre`), et le bon de livraison en fait alors une réserve. L'assistant voit les hypothèses rejetées (il ne les repropose pas) mais ne peut ni changer leur statut ou leur motif, ni les retirer.

**API ajoutée** : `GET /api/moteur`, `GET /api/conversation` (en cours ou dernière), `GET /api/conversations`, `POST /api/conversation` (`{ demande, suite }`, 202 ; 409 si une conversation est en cours, 503 si le moteur est indisponible), `POST /api/conversation/arreter` ; `GET /api/propositions/<id>/vues` (`{ entites, workflows, ecrans, droits }` ; `ecrans` : `[{ fichier, module, fonctionnalite, fonctionnaliteLabel, ecran, titre, nature, avant, apres, composants: [{ n, nature, resume }], proprietes }]`, `avant` et `apres` étant le HTML wf de chaque version, ou `null` ; `droits` : `[{ module, label, fichier, fonctionnalites: { colonnes, lignes: [{ role, label, marque, cases: [{ avant, apres, marque }] }] } | null, entites: [{ entite, label, lignes: [{ role, label, marque, avant, apres, changees }] }] }]` ; figées dans la proposition à sa décision) ; `POST /api/propositions/<id>/accepter` accepte `{ indices, brouillon: true }` ; `GET /api/brouillon` (fiche, `etapes`, `etape` courante, changements, validation, historique), `POST /api/brouillon/ouvrir|publier|abandonner`, `POST /api/brouillon/revenir` (`{ etape }` ; rend `{ fiche, etape, annulees: [{ numero, proposition, statut }], validation }`, la fiche gardant le retour dans `retours` avec `depuis` et, le cas échéant, `horsEtapes` ; 400 pour une étape invalide, annulée ou courante, 409 pendant une conversation ou son démarrage) ; l'acceptation dans un brouillon rend aussi le numéro d'`etape` ; `POST /api/flux/ticket` (→ `{ ticket, expire }`), `GET /api/flux` (`text/event-stream` ; `?ticket=` ou en-tête `X-Defar-Jeton`, 401 sinon, 503 au-delà de 16 flux ; événements ci-dessus) ; `GET /api/besoin`, `POST /api/scenarios/jouer` (`{ scenario }` facultatif ; résultats gardés tant que le modèle ne change pas), `POST /api/hypotheses/<id>/confirmer|rejeter` (`{ motif }`).

**Tests** : `tests/studio-conversation.test.js` (choix et disponibilité des moteurs, arguments et lecture de la sortie de `claude -p`, de bout en bout avec le moteur simulé : demande → proposition → vues métier → acceptation dans un brouillon → scénarios joués sur le brouillon → seconde conversation sur le brouillon → publication ; abandon, publication refusée si le projet a changé, limites, moteur `api` contre un faux serveur, moteur `claude-code` contre une fausse commande), `tests/studio-besoin.test.js` (opérations sur les hypothèses, page Besoin sur `conges` : 14 exigences couvertes par 20 scénarios verts, décisions tracées ; vues métier), `tests/studio-pages.test.js` (Playwright : conversation, vues métier, brouillon publié ; étapes du brouillon et retour en arrière ; vues « écran » et « droits », absentes d'une proposition qui ne touche ni l'un ni l'autre ; page Besoin), `tests/studio-vues.test.js` (vue « écran » : composants numérotés comme leurs pastilles avant et après, champs et colonnes traduits d'après le domaine, onglet ouvert, fenêtre fermée, écran ajouté ou retiré, sûreté du rendu ; vue « droits » : matrice, droits par entité, rôle et fonctionnalité ajoutés ; rien sans écran ni droit touché ; API), `tests/studio-flux.test.js` (tickets à usage unique et expirés ; refus sans jeton, avec un ticket inventé ou déjà utilisé, avec `?jeton=` ; borne et battement ; conversation simulée poussée de bout en bout avec rangs consécutifs et fiche finale égale à celle de l'API ; propositions nouvelle, décidée, reprise, périmée ; brouillon ouvert, étape, retour, abandon, publication ; projet modifié ; écritures d'une autre session et d'un fichier à la main ; aucune clé inattendue ni scénario tenu à l'écart dans le flux ; arrêt : fin de la conversation puis `fin`, flux terminés, 0 connexion après `studio.fermer()` ; coupure puis réouverture ; Playwright dans `studio-pages.test.js` : aucun appel au repos, proposition d'un serveur MCP qui apparaît seule, saisie et focus gardés, repli et reconnexion avec rattrapage, repli à l'arrêt du studio), `tests/brouillon.test.js` (étapes, retour exact octet pour octet à l'étape N puis à l'ouverture, réacceptation d'une proposition annulée, statuts et traces du registre, publication après un retour ; API : étapes, retour, refus 400, 401 et 409 pendant une conversation), `tests/studio-relecture.test.js` (défauts trouvés en relecture adverse, chacun prouvé avant correction : liens « Libellé@javascript:… » d'un attribut de liste dans la vue « écran », tiroir fermé rendu en carte avec des attributs inconnus, droits identiques écrits autrement marqués changés, texte de l'écran modifié non détaillé, deux conversations lancées par deux demandes simultanées, retour en arrière accepté pendant le démarrage d'une conversation, modification hors des étapes écartée sans trace) ; Playwright dans `studio-pages.test.js` : **parcours complet sur une copie de `conges`** avec le moteur simulé (demande → proposition suivie par le flux → acceptation dans un brouillon → seconde demande → acceptation par une autre session que la page affiche d'elle-même → retour à l'étape 1 → publication ; aucun rechargement, demandes piégées affichées comme du texte : aucun script exécuté, aucun lien `javascript:` sur six vues). Captures 4 à 10 dans [`captures/studio/`](captures/studio/).

**Essai réel avec `claude-code`** (6 décembre 2026, copie de `gestion-salles`, Claude Code 2.1.337) : demande « Sur une réservation, on veut pouvoir saisir un numéro de téléphone de contact, facultatif, visible par le gestionnaire qui valide. » En **28,6 s, 10 tours, 0,39 USD** : lecture du résumé, de deux écrans, des rôles, du domaine et du schéma du domaine ; une première proposition refusée par la plateforme (chemin d'onglet erroné), corrigée aussitôt ; proposition p1 valide de 3 lignes (attribut de type téléphone avec aide, champ dans l'écran de saisie — signalé « ajouté par hypothèse » pour sa place —, champ dans l'écran de validation) ; 18 scénarios visibles rejoués verts ; réponse en français qui nomme l'hypothèse et signale qu'aucun scénario ne vérifie le nouveau champ.

**Constat de l'essai simulé** : la proposition d'exemple (motif de rejet exigé par la transition « Rejeter ») casse deux scénarios existants (`refus-du-chef-de-service`, `rejet-par-le-gestionnaire`), qui rejettent sans motif. Le brouillon l'a montré avant publication : c'est exactement son rôle.

**Limites.** Le retour en arrière ne se fait que vers une étape active (pas de « rétablir » d'une étape annulée, sinon en réacceptant sa proposition quand elle s'applique encore) ; il est refusé pendant une conversation du studio, mais pas protégé contre un serveur MCP lancé à part qui accepterait au même moment ; une modification du brouillon faite à la main entre deux étapes est comptée dans les résumés de l'étape suivante (attribuée à sa proposition), et un retour l'écarte en n'en gardant que les résumés (`horsEtapes`) ; une acceptation faite pendant une conversation reste permise (elle change le brouillon sous l'assistant, dont les propositions suivantes deviennent périmées) ; un brouillon ouvert avant l'enregistrement des étapes ne peut pas revenir en arrière ; l'aperçu déjà lancé n'est pas relancé (comme après une acceptation) ; le moteur ne garde pas de session d'une conversation à l'autre (la « suite » rappelle seulement la précédente) ; le flux poussé ne rejoue pas les événements manqués pendant une coupure (la page relit tout l'état à la reconnexion) et la surveillance du dossier dépend de `fs.watch` (sinon une comparaison toutes les 2 s) ; une page redessinée sur événement perd la position de défilement et les détails dépliés, comme après une action ; la vue « écran » rend l'écran tel qu'écrit, sans données du jeu d'essai, et ne montre que les écrans dont le fichier change (un attribut devenu obligatoire ne fait pas apparaître les écrans qui l'affichent) ; un changement dans une fenêtre ou un onglet imbriqué dans un autre onglet fermé n'ouvre que le premier niveau ; les conditions d'affichage (`when`) et les rôles d'un composant ne sont pas représentés dans le rendu (seulement dans les résumés) ; la vue « droits » ne couvre que `roles.json` et la liste des fonctionnalités (pas les droits sur les écrans, `roles` d'un écran, ni les approbateurs) ; un seul analyste à la fois, sans comptes.

### Direction visuelle Atelier

**Les vues du studio refaites** (7 décembre 2026) d'après la direction retenue, [`design/studio-atelier/`](design/studio-atelier/) (jetons du README, maquettes `Revue`, `Ensemble`, `Assistant`, `Besoin`, `Brouillon`). Rien n'a été ajouté côté métier : chaque compteur, chaque libellé vient de l'API existante ; ce que les maquettes montrent sans donnée derrière est listé plus bas comme écart.

- **Thème.** Un thème de projet wf, `atelier`, choisi d'office par la page (`<html data-wf-theme="atelier">`, `src/studio/page.js`). En tête de `src/studio/studio.css`, chaque jeton du système de design [defar Atelier](design/systeme-atelier/) (`tokens.json` : couleurs claires et sombres, typographie, espacements, rayons, ombres, tailles) est une variable `--atelier-<jeton>` ; les variables `--wf-*` en découlent, et les règles du studio n'emploient que les `--atelier-*` (aucune couleur écrite en dur). Le **thème sombre** suit la préférence du système (`prefers-color-scheme`). Texte et fonds respectent 4,5:1 dans les deux thèmes (vérifié par `tests/studio-interface.test.js` sur chaque paire employée, qui interdit aussi les paires sous le seuil (texte secondaire sur fond actif : le sous-titre de la ligne active passe en `ink-tertiary`), et contrôle que les valeurs du CSS sont celles de `tokens.json`) ; focus visible, et **rendu à l'élément logique** après un redessin : l'encart « Revue demandée » après « Demander une revue », le retour enregistré après « Enregistrer le retour », le titre de l'écran choisi dans la vue Écrans (amené à l'écran sur téléphone) ; titres hiérarchisés (`h1` de la vue, `h2` par entité, cycle de vie ou module, `h3` pour leurs sous-parties) ; boutons et liens réels, `aria-label` sur les boutons à icône seule et sur les liens du menu replié.
- **Barre du haut.** Fil d'Ariane (application › vue › élément), état du modèle ou du brouillon (lien vers les anomalies s'il y a des erreurs), « Maquettes » et « Essayer ». Le badge du flux en repli et « Assistant au travail… » y apparaissent quand il y a lieu.
- **Menu latéral.** `wf-sidebar` de wf 0.11 : icônes, trois groupes (« Projet » : Vue d'ensemble, Besoin, Anomalies ; « Modèle » : Objets gérés, Cycles de vie, Écrans, Droits ; « Travail » : Assistant, Propositions, Brouillon, Saisir une proposition), **compteurs réels** (hypothèses à confirmer, erreurs en pastille ou points d'attention, nombre d'entités, de cycles de vie, d'écrans et de rôles du modèle actuel (`comptesModele`), conversation en cours, propositions en attente en pastille, étapes du brouillon). **Repliable** (bouton en bas ou Ctrl/Cmd+\\), rail d'icônes de 60 px, état **mémorisé** (`remember="studio"`, `localStorage` « wf-sidebar:studio ») et gardé quand la page se redessine. Sous 900 px (règle du système de design), le menu est **replié d'office** sans toucher à l'état mémorisé, et se replie après le choix d'une vue ; sous 720 px, déplié, il passe par-dessus le contenu et se referme par Échap ou par un toucher à côté. Les entrées sont calculées par `itemsMenu` (`src/studio/interface.js`), libellés protégés (`|`, `@`, `{`).
- **Revue d'une proposition, en trois colonnes** (menu, lignes, détail). À gauche, l'en-tête (demande, contrôle, périmètre déclaré replié), puis les **lignes dans le périmètre**, chacune avec sa case cochée d'office, sa sorte (Objets, Cycle de vie, Écran, Droits…), son pourquoi et son détail technique replié ; puis les lignes **à trancher** (hypothèse de l'assistant, hors de la demande, suppression), qui ne sont ni gardées ni écartées d'office : un contrôle segmenté **Garder / Écarter** par ligne. Le pied, collant, dit « Tranchez les 2 points en attente » puis « 5 lignes retenues sur 6 » ; **« Accepter » reste inactif tant qu'un point attend** ou que rien n'est retenu. C'est une règle d'interface (`etatRevue` dans `src/studio/interface.js`) : l'API d'acceptation est inchangée et reçoit la liste des lignes retenues (cochées + gardées).
- **Colonne de détail, deux onglets.** **« Ce que verra l'utilisateur »** (ouvert d'office quand des écrans ou des entités sont touchés) : le modèle **après les lignes retenues** est exécuté par le moteur de référence avec le **jeu d'essai** (horloge de `trial.json`), et chaque écran touché est rendu comme dans les maquettes (`src/maquettes/`), pour un **persona choisi** (« Vu par », avec le nombre d'écrans touchés qu'il voit) : écrans modifiés d'abord, puis écrans qui montrent une entité modifiée (« Montre une entité modifiée »), avec sous chacun la liste des changements de la vue « écran ». Les liens sont retirés et les annotations des maquettes (pastilles, notes, specs) ôtées : on regarde ce que verrait l'utilisateur. Les écrans touchés que le persona ne voit pas sont nommés. Un écran maître-détail où le jeu d'essai ne donne aucune ligne à ce persona le dit sous l'écran (la fiche, et ce qui y change, n'y paraît pas) ; les titres des écrans rendus sont de niveau 3 (un seul `h1` dans la page). **« Modèle »** : les vues métier déjà en place (entités avant/après, cycles de vie, écrans avec leurs repères, droits), recalculées elles aussi sur les lignes retenues. Les deux se mettent à jour 300 ms après un changement de sélection.
- **Groupe « Modèle »** (`#/modele/objets`, `#/modele/cycles`, `#/modele/ecrans[/<module>/<fonctionnalité>/<écran>]`, `#/modele/droits`) : le **modèle actuel**, c'est-à-dire le projet, ou le brouillon ouvert (dit dans la barre du haut, « Modèle valide » ou « Brouillon b1 valide », et sous le titre de chaque vue, « Modèle actuel : brouillon b1 (« Essai ») »). Les vues sont celles d'une proposition, calculées par les mêmes fonctions de `src/studio/vues.js` en **mode « état seul »** (`vuesEtat(espace)` : l'espace est à la fois l'avant et l'après, option `tout` de `fichesEntites`, `diagrammesWorkflows`, `rendusEcrans`, `vuesDroits` ; rien n'est marqué, les rendus « avant » sont retirés), sans duplication. **Objets gérés** : par module, une carte par entité avec ses attributs (libellé, type lisible, obligatoire, valeurs possibles : les valeurs d'une liste ou la liste de référence visée), ses relations (nature, cible, obligatoire) et **ce qui la valide** (contraintes du domaine, règles nommées d'usage `validation` qui la visent, avec leur niveau : prédéfinie, expression, à implémenter). **Cycles de vie** : le diagramme d'états (wf-flow, sans marque), les états (l'initial nommé), et pour chaque transition **qui** la déclenche (rôles ; sans rôle, tout rôle qui modifie l'objet ; avec un circuit, ses approbateurs), sa **garde** (règle nommée par son libellé, sinon « condition (expression) »), les **champs exigés** et le **circuit d'approbation** (étapes, approbateur, condition, mode). **Écrans** : à gauche, les écrans rangés par fonctionnalité (modèle d'écran et objet) ; à droite, l'écran choisi **rendu comme dans l'aperçu** « Ce que verra l'utilisateur » (`apercuEcran` de `src/studio/apercu.js` : moteur de référence, jeu d'essai, liens retirés) pour un **persona choisi** (« Vu par », chaque persona dit s'il voit l'écran ; celui qui ne le voit pas est nommé) ; si le modèle ne s'exécute pas (erreurs), l'aperçu le dit et l'écran est rendu sans données, tel qu'écrit. **Droits** : par module, la matrice rôles × fonctionnalités, puis pour chaque entité du domaine les niveaux d'accès de chaque rôle (accès, opérations, données visibles, attributs masqués, autres exceptions). Les tableaux et diagrammes larges défilent dans leur carte (rien ne déborde à 390 px).
- **« Proposer un changement ».** Chaque élément (entité, cycle de vie, transition, écran, rôle, droits sur une entité) a son bouton (`aria-label` « Proposer un changement : Réservation » ; icône seule dans un tableau). Il ouvre l'assistant sur une **nouvelle demande**, en mode **Proposer**, avec l'élément pour **cible** : une puce « Ciblé sur Réservation » dans le compositeur, retirable (« Retirer la cible »), comme dans le composant *Saisie* du système de design ; le focus va dans la demande. À l'envoi, la page transmet l'élément (`{ sorte, module, nom, fonctionnalite?, cycle? }`) ; le serveur le **retrouve dans le modèle actuel** (`decrireElement`, `src/studio/modele.js` ; introuvable : 400, rien n'est lancé), en tire le libellé de la puce et un texte (« l'entité « Réservation » (module « Réservations », nom technique reservations:Reservation) ») **joint à la demande** transmise au moteur (« Élément visé par l'analyste : … »). La fiche de la conversation garde la demande telle qu'écrite et l'élément (`element`) ; le fil le rappelle sous la bulle de l'analyste. Limites : une expression JSON Logic (garde, condition d'une étape) est dite « expression », sans être paraphrasée ; une entité d'un module du catalogue (`rh-socle:Agent`) est nommée par sa référence ; l'écran est montré sur la page la plus remplie du jeu d'essai, comme l'aperçu d'une proposition (pas de choix de l'enregistrement) ; la cible porte sur un seul élément ; « Suite de la conversation » n'est pas proposé avec une cible (une demande ciblée est toujours nouvelle).
- **Vue d'ensemble.** « À traiter » (propositions en attente, erreurs, conversation en cours, brouillon ouvert, hypothèses à confirmer, chacun en lien), « Ce que décrit le modèle » (objets gérés, fonctionnalités, cycles de vie, rôles, en tuiles) et « Qui fait quoi » (fonctionnalités, écrans, rôles).
- **Besoin et hypothèses.** Tuiles (exigences couvertes, en échec, non couvertes, hypothèses à confirmer), puis onglets Exigences / Hypothèses / Scénarios. Une hypothèse se **confirme** d'un clic ou se **rejette** avec un **motif saisi dans la ligne même** (champ qui prend le focus, « Rejeter » ou « Annuler ») ; une hypothèse rejetée garde son motif et peut être confirmée malgré tout. Sous chaque exigence, une **ligne de traçabilité** en nombres, comme la maquette `Besoin` (à la place des pastilles de scénarios) : « Réalisée par 4 éléments · vérifiée par 6 scénarios, 6 verts · Détail ». Les scénarios viennent de `verifiedBy` et leurs résultats (verts, rouges, non joués, introuvables) ne sont comptés que s'ils ont été joués sur le modèle actuel, résultats que le studio garde tant que le modèle ne change pas ; sinon la ligne n'en donne que le nombre (« vérifiée par 2 scénarios, non joués »), sans résultat inventé. Les éléments sont ceux de `realizedBy`. Une exigence que rien ne couvre le dit en orange (« Aucun élément du modèle ne la réalise », « aucun scénario ne la vérifie »). **« Détail »**, ajout du studio (la maquette n'a que les nombres), déplie sous la ligne deux listes, un nom par puce : les éléments par leur libellé métier (Fonctionnalité « … », Écran « … »), puis les scénarios avec leur résultat (« (vert) », « (tenu à l'écart, vert) ») ; les libellés contiennent eux-mêmes des virgules, d'où une liste plutôt qu'un séparateur. Le bouton porte un nom distinctif (« Détail de E3 : 3 éléments et 2 scénarios ») et `aria-controls` vers son détail. Comme dans la maquette, la carte des exigences n'en montre que **sept**, et « Voir les 8 autres » en pied de carte (nom « Voir les 8 autres exigences », `aria-controls`) dévoile le reste, puis « Masquer ». L'un et l'autre s'ouvrent **sur place**, sans redessiner la page (défilement et focus gardés, `aria-expanded`), et le choix tient aux redessins suivants (flux poussé, actions). Le verdict est le même calcul que le bon de livraison (`couvertureExigence` de `src/tracabilite.js`, employé par `src/fabrication/chaine.js` et `src/studio/besoin.js`) ; ligne et liste sont des règles d'interface (`ligneTracabilite`, `listeExigences` dans `src/studio/interface.js`) ; l'API `GET /api/besoin` est inchangée. Les hypothèses gardent leurs pastilles de scénarios.
- **Assistant.** Fil de la conversation : la demande en bulle, sous elle le mode (« Mode Discuter » ou « Mode Proposer ») et la cible, les étapes repliées (« Ce qu'a fait l'assistant (5 étapes) »), la réponse, les questions, et pour chaque proposition une **carte** (lignes, contrôle, points à trancher) qui mène à sa revue. Compositeur en bas : au-dessus du champ, le contrôle segmenté **« Discuter / Proposer »** (mode de l'assistant, voir plus bas), puis la demande, dont le libellé dit ce que fait le mode ; sous le champ, un second contrôle segmenté **« Nouvelle demande / Suite de la conversation »** (le drapeau `suite` de l'API), la cible (projet ou brouillon), Arrêter / Envoyer.
- **Modes Discuter et Proposer** (composant *Saisie* du système de design, maquette `Assistant`). Le contrôle segmenté « Mode de l'assistant » (`wf-segmented`, groupe radio) est au-dessus du champ, dont le libellé dit ce que fait le mode : « Discuter : questions et explications, aucune modification » ou « Proposer : l'assistant prépare des changements que vous relirez » ; l'indication du champ change aussi (« Posez une question sur le modèle… », « Décrivez l'évolution souhaitée, avec un exemple concret si possible… »). Le paragraphe sous le compositeur et l'état vide suivent aussi le mode : en Discuter, « L'assistant lit le projet et répond ; il ne prépare aucune proposition et ne modifie rien. » et « Posez une question : … il ne prépare aucune proposition. Rien n'est modifié. » ; en Proposer, ce que deviendront les propositions. Changer de mode met à jour ces textes sur place : la saisie et le focus restent. **Discuter** : l'IA lit le projet, répond, peut poser des questions, mais **ne reçoit aucun outil qui écrit** (`proposer`, `refuser`, `accepter`) et un appel à l'un d'eux est refusé par le serveur, pour chacun des trois moteurs (voir [`assistant.md`](assistant.md#modes-discuter-et-proposer)) : ce n'est pas la consigne seule qui l'impose. **Proposer** : le comportement d'avant, d'office sans conversation. Le mode est **mémorisé par conversation** (champ `mode` de la fiche `defar-conversation/1`) : le compositeur reprend celui de la conversation affichée tant que l'analyste n'en choisit pas un autre, le fil le montre sous la bulle et dans la ligne de la conversation (« Conversation c1 · mode Discuter · … »). Une conversation ne compte que **ses propres propositions** : le studio passe son identifiant au moteur (`conversation`, et `--conversation c1` au serveur MCP pour `claude-code`), la proposition l'enregistre (champ `conversation` du registre), et une proposition écrite à côté pendant la conversation (serveur MCP lancé à part, plugin) ne lui est pas attribuée ; en Discuter, la fiche n'en compte aucune, et une conversation en Discuter dit « Mode Discuter : aucune proposition, rien n'a été modifié. » au lieu de compter les propositions ; une tentative de proposer y apparaît « Prépare une proposition (refusé) ». **Passer de Discuter à Proposer dans une conversation en cours est permis** : « Suite de la conversation » en Proposer rappelle au moteur la demande et la réponse précédentes, avec leur mode (« Conversation précédente (mode Discuter) »), et lui dit de préparer maintenant les propositions. « Proposer un changement » (groupe « Modèle ») remet le compositeur en Proposer. Les textes des modes viennent du serveur (`GET /api/moteur` → `modes: [{ mode, libelle, aide }]`, `AIDES_MODES` de `src/assistant/outils-mcp.js`) ; le choix d'affichage est une règle d'interface (`saisieAssistant` dans `src/studio/interface.js`). `POST /api/conversation` accepte `mode` (`discuter` ou `proposer`, défaut `proposer` ; autre valeur : 400, rien n'est lancé). Limites : le mode porte sur une conversation entière (il ne change pas pendant que le moteur travaille ; on change de mode pour la demande suivante) ; la maquette dit sous une réponse d'où elle est tirée (« Réponse tirée de Droits et de Cycles de vie ») : le studio ne le montre pas, faute de donnée qui relie une réponse de l'IA aux vues du modèle (les fichiers lus restent visibles dans « Ce qu'a fait l'assistant »).
- **Brouillon.** Étapes, de la plus récente à la plus ancienne (compte des étapes actives et annulées), changements par rapport au projet, validité, Essayer / Maquettes / Scénarios, Publier, Abandonner avec motif. **Revenir à une étape demande une confirmation explicite** qui dit combien d'étapes seront retirées et lesquelles (« Revenir à l'étape 1 retire la dernière étape : étape 2 (proposition p2)… ») ; le focus va sur « Revenir et retirer 1 étape », « Annuler » ne touche à rien (`confirmationRetour` dans `src/studio/interface.js`).
- **Demander une revue** (barre du haut de la maquette `Revue`). Sur une proposition en attente, le bouton noir « Demander une revue » prépare une **page de revue autonome** pour un relecteur qui n'a pas le studio, l'enregistre sous `<projet>/.defar/revues/<proposition>-<horodatage>.html` et la fait télécharger. Le studio reste local et mono-utilisateur : aucun circuit de relecture, la page se transmet à la main et l'analyste note le retour. La page reprend la **proposition entière** : demande, contrôle (anomalies introduites), périmètre déclaré, **lignes dans le périmètre** (résumé, sorte, pourquoi, détail technique replié), **points à trancher avec leur raison** (« touche autre chose que ce que la demande vise », « la demande ne le dit pas : à confirmer », « retire un élément du projet ») et le pourquoi de l'assistant, **« Ce que verra l'utilisateur » pour chaque persona du jeu d'essai qui voit un écran touché** (les autres sont nommés), avec la liste des changements de chaque écran, puis les **vues métier** (objets, cycles de vie en tableau des transitions, écrans, droits) et les retours déjà reçus. Elle est **autonome** : un seul fichier, styles en ligne repris des jetons `--atelier-*` de `studio.css` (clair et sombre, lus dans le fichier, une seule source), **aucun script**, aucun appel réseau, pas de CDN ; une politique de contenu (`default-src 'none'; style-src 'unsafe-inline'`) l'impose. Les composants wf de l'aperçu y sont **rendus en HTML statique** (`src/studio/wf-statique.js` : champs, listes déroulantes, cases, tableaux, listes, onglets avec l'onglet actif, assistant de saisie, chronologie, étapes, indicateurs, accordéon en `<details>` ; graphique et calendrier en tableau de leurs valeurs ; fenêtres fermées absentes comme dans wf). Les libellés de la revue (opérations, signalements, origines, sortes, périmètre) sont ceux du studio, déplacés dans `interface.js` et lus par la page exportée (`src/studio/revue.js`). La proposition est alors **« en revue »** : un attribut `revue` dans le registre (`{ demandes: [{ date, fichier }], retours: [{ date, auteur, texte }] }`), **pas un statut** : elle reste acceptable ou refusable, l'en-tête de la revue et la liste des propositions le disent seulement (pastille « en revue »). Dans la revue, un encart dit **« Revue demandée le … »** avec « Télécharger la page de revue » ; « Noter le retour du relecteur » ouvre deux champs (relecteur, retour en texte libre) et le retour s'affiche ensuite sous l'encart, tel qu'écrit. Une nouvelle demande produit un nouveau fichier, qui reprend les retours déjà reçus. **Sûreté** : tout texte du modèle, de la demande, des pourquoi et des retours est échappé (les contenus HTML des maquettes sont ramenés à leur texte), aucune balise active, aucun lien ; les lignes passent par `masquerProposition` (comme pour l'assistant) : **aucune donnée des scénarios tenus à l'écart** (ni nom, ni libellé, ni pointeur) n'entre dans la page ; vues et aperçu ne lisent pas les scénarios. La page se télécharge par l'API (en-tête du jeton, pièce jointe, même politique de contenu), jamais ouverte dans l'origine du studio. Limites : la page porte sur la proposition entière, pas sur les choix provisoires de l'analyste (cases décochées, Garder / Écarter) ; le diagramme d'un cycle de vie et la vue « écran » sans données à repères numérotés n'y sont pas repris (tableau des transitions, liste des changements de l'écran) ; un graphique ou un calendrier s'y lit en tableau ; le retour est saisi par l'analyste, sans compte ni signature du relecteur.
- **Téléphone.** Utilisable à 390 px : une colonne, menu en rail, aucun défilement horizontal de la page (vérifié par Playwright sur six vues), aperçus défilant dans leur cadre. Sous 720 px, l'en-tête d'une carte passe à la ligne : « Proposer un changement » se place sous le titre, entier dans sa carte. Les zones qui défilent en largeur (tableaux, diagrammes, aperçus) sont **atteignables au clavier** (`tabindex=0`, rôle `region`, nom « Tableau : Réservation, Transitions (défile en largeur) ») et défilent aux flèches.
- **Aperçus figés.** Dans la vue Écrans, « Ce que verra l'utilisateur » et l'onglet « Modèle » de la revue, le contenu d'un écran rendu est **inerte** (`inert` et `aria-hidden`) : aucun champ ni bouton atteignable ni annoncé, une phrase le dit aux lecteurs d'écran (« Aperçu figé de l'écran « … » : ses champs et ses boutons ne sont pas utilisables ici. »), et la légende dit « figé : champs, boutons et liens désactivés ».
- **Légendes des diagrammes.** Elles décrivent le rendu, pas la syntaxe de wf-flow : « double contour = état final » dans les cycles de vie du modèle ; dans une proposition, contour pointillé (état nouveau), contour épais sur fond teinté (état touché), double contour (état final), flèche épaisse (transition modifiée), flèche pointillée (transition ajoutée).
- **Nom du brouillon.** Un brouillon ouvert par une acceptation prend un nom court tiré de la demande, coupé au mot avec « … » (`nomCourt` de `src/assistant/outils.js`), que reprend « Modèle actuel : brouillon b1 (« … ») ».

**wf 0.11.** Le menu à compteurs, le repli mémorisé, le contrôle segmenté et les icônes `grid`, `list-check`, `message`, `git-branch`, `monitor`, `shield` viennent de wf 0.11.0 ; wf 0.11.1 nomme les cases à cocher et la pagination de `wf-table` et met `aria-current` sur l’élément choisi de `wf-list` (publiée ; registre `src/wf-registre.json` à 0.11.1 avec les empreintes sha384 de `wf.js` et `wf.css`, page servie par le CDN à cette version). Le mode dégradé pour wf 0.10 est retiré. **Chargement par le CDN vérifié en intégration continue** : `tests/studio-cdn.test.js` lance `bin/studio.js` sans copie locale de wf (ni `--wf` ni `DEFAR_WF`), ouvre la page dans Chromium et exige que `wf.js` et `wf.css` viennent de `https://cdn.jsdelivr.net/gh/ismomh/wf@<version du registre>/lib/` avec le statut 200, que `window.WF.version` soit la version du registre, que les composants dessinés à l'ouverture (dont `wf-segmented`) soient définis, que la grille de `wf.css` s'applique au squelette, sans requête en échec, sans autre adresse externe ni erreur dans la console. Il ne tourne qu'avec `DEFAR_CDN=obligatoire` (étape « Studio servi par le CDN » du job `studio` de `.github/workflows/ci.yml`) et s'ignore sinon, le CDN n'étant pas joignable partout (un proxy qui refuse jsdelivr le fait échouer sur `net::ERR_TUNNEL_CONNECTION_FAILED`). Une montée de version du registre sans étiquette publiée sur wf le fait donc échouer.

**Intégrité de wf et politique de contenu.** Le registre consigne les empreintes `sha384` de `wf.js` et `wf.css` de la version importée, calculées sur les fichiers de l'étiquette `v<version>` du dépôt wf (`node scripts/importer-wf.mjs <schéma> <version> --depot <clone de wf>`, champ `integrite`). Servis par le CDN, le studio et les maquettes les chargent avec `integrity=… crossorigin="anonymous"` : un fichier modifié (étiquette déplacée, CDN compromis) est refusé par le navigateur et ne s'exécute pas avec le jeton du studio. La page du studio part avec une politique de contenu (`default-src 'self'; script-src 'self' https://cdn.jsdelivr.net/gh/ismomh/wf@<version>/lib/; … object-src 'none'; base-uri 'none'; frame-ancestors 'none'`). `tests/studio-cdn.test.js` vérifie, sans réseau, attributs et politique, puis sert un faux CDN où le bon fichier se charge et un fichier altéré est refusé ; avec `DEFAR_CDN=obligatoire`, il vérifie en plus que les octets servis par jsdelivr ont les empreintes du registre. `tests/studio-interface.test.js` contrôle que les empreintes sont celles des fichiers de l'étiquette dans le clone local. Limite : une copie locale de wf (`--wf`) est servie par le studio sans empreinte, c'est le choix de celui qui la fournit.

**Écarts avec les maquettes, et pourquoi.**

| Maquette | Ce qui n'est pas repris | Raison |
|---|---|---|
| Assistant | « Réponse tirée de Droits et de Cycles de vie » sous une réponse en mode Discuter | Aucune donnée ne relie une réponse de l'IA aux vues du modèle ; le fil dit seulement « Mode Discuter » et « aucune proposition, rien n'a été modifié » |
| Vue d'ensemble | Encart « fabrication » et « À développer » | Pas de donnée servie au studio (bon de livraison, parties à implémenter) |
| Revue, aperçu | Choix de la situation (enregistrement, état) et repères numérotés sur l'aperçu | L'aperçu prend la page la plus remplie du jeu d'essai à son horloge ; les repères restent dans l'onglet « Modèle », sur la vue « écran » sans données |
| Menu replié | Pastille d'alerte réduite à un point | Rendu de wf 0.11 au rail de 60 px ; le nombre reste dans l'`aria-label` |
| Assistant | Bulle de l'analyste `#E9E9EE` | Couleur absente du système de design : jeton le plus proche, `surface-control` (`#EBEBEF`) |
| Champs | Contour `#8E8E93` (3:1) des champs de saisie, ajouté avant le système de design | Remplacé par le jeton `control-border` (`#D2D2D7`) : le système ne donne pas de contour plus contrasté (voir les points ouverts) |
| Alerte d'erreur | Fond | Pas de jeton : mélange de `removed` (8 %) et du fond, valable dans les deux thèmes |
| Assistant | Mode et cible sur une rangée, sous le champ | Le contrôle « Discuter / Proposer » est au-dessus du champ, dont le libellé dit ce que fait le mode ; sous le champ, un second contrôle « Nouvelle demande / Suite de la conversation » (drapeau `suite` de l'API, absent de la maquette), la cible et Arrêter / Envoyer |
| Barre du haut | « Demander une revue » dans toutes les vues (revue d'un brouillon) | Parcours 6 fait en partie : la revue porte sur une proposition en attente, le bouton n'apparaît que là ; pas de revue d'un brouillon entier |
| Besoin | Exigences et hypothèses en deux colonnes | Onglets Exigences / Hypothèses / Scénarios : les lignes de traçabilité et le motif de rejet saisi dans la ligne demandent la largeur |
| Besoin | Ligne de traçabilité en nombres seuls | Repris, avec en plus un bouton « Détail » par ligne qui nomme éléments et scénarios (résultat, tenu à l'écart) : ajout du studio, sans équivalent dans la maquette |

**API du groupe « Modèle »** : `GET /api/modele` (`{ cible: 'projet' | 'brouillon', brouillon: { id, nom } | null, entites, workflows, ecrans, droits }`, vues de l'état seul, gardées tant que l'espace ne change pas) ; `GET /api/modele/apercu?module=&fonctionnalite=&ecran=&persona=` (même forme que l'aperçu d'une proposition, ou `{ indisponible }` ; 400 si l'écran n'est pas désigné ; huit aperçus gardés) ; `POST /api/conversation` accepte `element` (400 s'il est introuvable). `GET /api/projet` donne pour chaque cycle de vie le nom de son fichier (`nom`) ; les cycles sont les fichiers de type `workflow` des fonctionnalités, comme dans les vues.

**API de la revue** : `POST /api/propositions/<id>/revue` (201 : `{ fichier, chemin, taille, revue, proposition }` ; 409 si la proposition n'est pas en attente) ; `GET /api/revues/<fichier>` (la page, en pièce jointe, avec la politique de contenu ; nom vérifié, 404 sinon) ; `POST /api/propositions/<id>/retours` (`{ auteur, texte }` ; 400 s'il en manque un, s'il est trop long (120 caractères pour l'auteur, 5 000 pour le texte), si la revue n'a pas été demandée, ou si la proposition a déjà **50 retours** (`RETOURS_MAX` de `src/assistant/outils.js` : la page de revue et le studio les reprennent tous) ; un retour arrivé **après la décision** (proposition acceptée, refusée ou périmée) s'enregistre encore : c'est une trace, il ne change rien à la proposition). La liste des propositions donne `revue: { demandee, demandes, retours } | null` ; le flux poussé publie `propositions` de type `revue` quand une revue est demandée ou un retour noté. L'option `noeuds` de `apercuUtilisateur` rend aussi l'arbre des nœuds wf de chaque écran (pour le rendu statique) ; `GET /api/propositions/<id>/apercu` est inchangé.

**API ajoutée** : `GET /api/propositions/<id>/vues?indices=0,2` (vues des seules lignes retenues ; sans `indices`, toutes les lignes comme avant ; `indices=` vide : aucune ; 400 si la liste est invalide ; une proposition décidée rend ses vues figées) ; `GET /api/propositions/<id>/apercu?indices=&persona=` (`{ personas: [{ id, label, roles, visibles }], persona, ecrans: [{ ref, module, ecran, titre, page, direct, nature, html }], touches, caches, horloge, avertissements }`, ou `{ indisponible }` si le modèle après les lignes retenues est invalide, sans persona, ou si la proposition est décidée ; huit aperçus gardés en mémoire, par empreinte du projet) ; `GET /interface.js`. `GET /api/projet` donne en plus `besoin: { exigences, hypotheses, aConfirmer }`, `brouillon.etapes` et, par module, `cycles`. La liste des propositions donne `aTrancher`.

**Corrigé en chemin** : les maquettes ignoraient l'aide d'un attribut (`help` du domaine) que le client web affiche ; elle s'affiche maintenant sous le champ (`src/maquettes/ecran.js`, test dans `tests/maquettes.test.js`).

**Relecture adverse** (7 décembre 2026) : la page manquait un changement fait entre son premier chargement et l'ouverture du flux (le rattrapage n'avait lieu qu'à une reconnexion) ; l'aperçu d'un maître-détail vide ne disait pas que le changement n'y paraissait pas ; sept `h1` dans la revue (titres des écrans rendus) ; boutons de confirmation rouge ou bleu au lieu du noir `primary` ; menu replié d'office sous 720 px au lieu de 900 ; colonne des lignes à 440 px au lieu de `size-column` (400) ; en-têtes de tableau et intitulés des tuiles plus gras que la maquette ; styles en ligne (retraits de 44 px non annulés sur téléphone). Chaque défaut a son test.

**Tests** : `tests/studio-interface.test.js` (sans navigateur : entrées du menu, compteurs, icônes (toutes présentes dans le registre wf) et libellés protégés ; lignes à trancher, « Accepter » inactif tant qu'un point attend, lignes retenues ; textes de la confirmation d'un retour ; jetons alignés sur `tokens.json`, contrastes des deux thèmes ; page et `interface.js` ; résumé du projet ; vues et aperçu des lignes retenues, persona, liens et annotations absents, proposition décidée, contrat d'acceptation inchangé), `tests/studio.test.js` (Playwright : Accepter inactif jusqu'à la décision des deux points, indices envoyés), `tests/studio-pages.test.js` (Playwright : menu replié, mémorisé, au clavier, replié d'office à 390 px sans défilement horizontal ; « Ce que verra l'utilisateur » par persona, suivant les décisions ; carte de proposition ; confirmation d'un retour ; rejet d'une hypothèse avec motif). `tests/studio-modele.test.js` (vues de l'état seul sur `gestion-salles` : entités, listes, règles de validation, transitions avec qui, garde, exigences et circuit, écrans sans marque ni lien, matrice et accès ; les vues d'un changement restent vides pour un espace comparé à lui-même ; élément visé retrouvé pour chaque sorte, refusé s'il est introuvable ou illisible ; message du moteur ; aperçu d'un écran par persona ; API : vues du projet puis du brouillon après une acceptation, compteurs du menu égaux aux vues, aperçu, paramètres refusés, modèle invalide, conversation avec un élément gardé dans la fiche et joint au message ; Playwright : menu et compteurs, quatre vues, écran choisi et persona changé, « Proposer un changement » depuis un écran puis une entité jusqu'à la conversation, brouillon nommé, aucun défilement horizontal à 390 px). Ligne de traçabilité : `tests/studio-interface.test.js` (`ligneTracabilite` : nombre seul sans résultat, noms et résultats une fois joués, tenus à l'écart, seuil de trois noms, « Voir les N autres » et « Voir l'autre », rien qui couvre, scénario introuvable), `tests/studio-besoin.test.js` (`couvertureExigence` ; API : scénarios de `verifiedBy` avec leur résultat, éléments de `realizedBy`, verdict égal au calcul partagé), `tests/studio-pages.test.js` (Playwright, page Besoin de `conges` : ligne avant de jouer avec le nombre seul et plus aucune pastille sous les exigences, puis E14 avec trois scénarios verts, « Voir les 7 autres » qui déplie sur place sans redessin, focus et défilement gardés, choix gardé après des redessins, « Masquer »). `tests/studio-conversation.test.js` (modes : outils servis et refus, consigne et message, API, moteur simulé avec une suite passée de Discuter à Proposer, moteur `api` contre un faux client qui tente `proposer` et `refuser`, moteur `claude-code` contre une fausse commande qui lance le vrai serveur MCP et y tente `proposer`), `tests/assistant.test.js` (serveur MCP `--mode discuter` : outils servis, refus, rien d'enregistré ; mode inconnu refusé), `tests/studio-interface.test.js` (`saisieAssistant`) et `tests/studio-pages.test.js` (Playwright : contrôle au-dessus du champ, libellé et indication changés sur place avec la saisie et le focus gardés, conversation en Discuter sans proposition, mode gardé, suite en Proposer, « Proposer un changement » qui ramène en Proposer). Demande de revue : `tests/studio-revue.test.js` (rendu statique de chaque composant wf, onglet et fenêtre fermés absents, liens retirés, texte piégé échappé partout ; page de revue sans serveur : document autonome et inerte (aucune balise active, aucun attribut d'événement, aucun lien, aucune adresse externe, aucun `<wf-*>`), politique de contenu, texte échappé, contenu attendu, jetons repris de `studio.css` et aucune couleur hors des jetons ; registre : attribut `revue`, statut inchangé, retours, acceptation possible, refus hors attente ; flux `propositions / revue` ; API : fichier sous `.defar/revues/`, un « Vu par » pour chaque persona qui voit un écran touché, téléchargement en pièce jointe avec la politique de contenu, jeton exigé, nom vérifié, retours validés, seconde demande, acceptation après la revue, 409 une fois décidée ; **scénarios tenus à l'écart** : renommage qui les met à jour et écriture directe dans l'un d'eux, ni identifiant, ni libellé, ni étape, ni pointeur dans la page (le test échoue sans `masquerProposition`) ; Playwright : bouton de la barre, téléchargement identique au fichier enregistré, « Revue demandée le … », pastille, retour noté et affiché comme du texte, liste, page téléchargée lue **sans JavaScript** à 1 280 et 390 px, sans aucune requête ni défilement horizontal). Captures 1 à 7, 9 à 18 refaites (4 et 18 de nouveau avec le contrôle des modes, 19 ajoutée : mode Discuter ; 7 refaite et 20 ajoutée : ligne de traçabilité, E14 dépliée ; 2 refaite et 21, 22 ajoutées : revue demandée avec le retour du relecteur, page de revue exportée) (`node scripts/capturer-studio.mjs --wf <clone de wf> [--echelle 1] [--sombre]`, `deviceScaleFactor` 2 par défaut) ; la capture 8 vient d'un essai réel et n'est pas refaite.

**Relecture de l'écart au design** (7 décembre 2026) : dix-huit défauts établis, chacun reproduit par un test qui échouait avant sa correction. Page de revue et IA : une anomalie qui cite un scénario tenu à l'écart (par exemple celle de `requirements.json` quand un tel scénario est supprimé) est masquée, d'après les identifiants et libellés des deux espaces (`masquerAnomalies(anomalies, espace, autres)` de `src/assistant/scenarios.js`) ; conversation qui ne s'attribue que ses propositions ; intégrité de wf et politique de contenu ; retours plafonnés à 50 ; traçabilité en nombres, détail nommé et liste tronquée ; « Proposer un changement » entier à 390 px et zones défilantes au clavier ; contraste de la ligne active ; aide et état vide selon le mode ; focus rendu ; légendes ; aperçus inertes ; nom court du brouillon ; titres hiérarchisés ; repli de `ecransTouches` sur la fonctionnalité qualifiée par le module (`src/studio/apercu.js`). Tests : `tests/studio-revue.test.js` (suppression d'un scénario tenu à l'écart cité par une exigence de `conges` : aucun identifiant ni libellé dans la page ; plafond ; retour après décision ; focus), `tests/studio-conversation.test.js` (proposition faite à côté pendant une conversation Discuter, puis Proposer : non attribuée ; `--conversation c1` passé au serveur MCP), `tests/studio-cdn.test.js` et `tests/maquettes.test.js` (intégrité, politique, faux CDN), `tests/studio-interface.test.js` (empreintes du registre, paires de contraste, `ligneTracabilite`, `listeExigences`, `saisieAssistant`), `tests/brouillon.test.js` (`nomCourt`), `tests/studio-pages.test.js` et `tests/studio-modele.test.js` (Playwright : page Besoin, aide et état vide selon le mode, boutons dans leur carte et zones défilantes à 390 px, contraste calculé dans les deux thèmes, focus sur le titre de l'écran choisi, légende, titres, aperçus inertes, repli de `ecransTouches`). Captures 2, 3, 5 à 7, 9, 10, 12, 15, 16, 19 à 22 refaites, et 13 (thème sombre) refaite avec le bouton « Demander une revue ».

![Revue d'une proposition : lignes à trancher et ce que verra l'utilisateur](captures/studio/2-revue-proposition.png)

![Ce que verra l'utilisateur, vu par un persona du jeu d'essai](captures/studio/12-ce-que-verra-l-utilisateur.png)

![Menu latéral replié](captures/studio/11-menu-replie.png)

![Revue demandée : encart, retour du relecteur](captures/studio/21-revue-demandee.png)

![Page de revue exportée, lue sans JavaScript](captures/studio/22-page-de-revue.png)

![Assistant en mode Discuter : une question, une réponse, aucune proposition](captures/studio/19-assistant-discuter.png)

![Groupe « Modèle » : objets gérés du modèle actuel](captures/studio/14-modele-objets.png)

![Cycles de vie : qui, garde, champs exigés, approbation](captures/studio/15-modele-cycles.png)

![Écrans du modèle, rendus pour un persona du jeu d'essai](captures/studio/16-modele-ecrans.png)

![Droits : matrice et niveaux d'accès](captures/studio/17-modele-droits.png)

![« Proposer un changement » : l'assistant avec sa cible](captures/studio/18-proposer-un-changement.png)

## Ordre de réalisation proposé

1. ~~**API d'édition et diff sémantique**, sans interface~~ : fait, voir [`edition.md`](edition.md) (opérations typées, renommage, comparaison et résumés, propositions validées).
2. ~~**Maquettes wf** des écrans du studio pour les parcours 5 et 4~~ : faites, voir [Maquettes](#maquettes) ; reste à les tester avec un ou deux analystes.
3. **Prototype du parcours 5** branché sur la bibliothèque et un modèle d'IA : première page faite, voir [Ce qui est fait](#ce-qui-est-fait) ; brouillons (avec étapes et retour en arrière), flux poussé, panneau de l'assistant (moteur remplaçable), vues métier (entités, cycles de vie, écrans, droits) et page Besoin faits le 6 décembre 2026 ; vues refaites selon la direction « Atelier » le 7 décembre 2026, puis groupe « Modèle » (objets gérés, cycles de vie, écrans, droits du modèle actuel) et cible de l'assistant.
4. Parcours 1, 3 et 7, puis 6.
