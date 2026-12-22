# Suivi des approbations et historique d'un dossier : standard UX du runtime

> **Statut :** décision UX **validée par Ismaël le 21 décembre 2026** (trois composants distincts : pas de fusion du circuit et de l'historique). Décisions complémentaires D-S1 à D-S6 **validées par Ismaël le 21 décembre 2026** (section 9). La spécification des composants et les ajouts au contrat restent à instruire chantier par chantier. Registre : [DA-15](../../decisions/registre.md#da-15--suivi-dun-dossier--situation-circuit-et-historique-distincts).
> **Maquette :** `docs/design/maquettes/UX-RT/`, étape 6 (fiche des demandes d'achat et écran « Suivi des approbations » de la maquette, quinze cas). Captures : `docs/design/maquettes/UX-RT/captures/etape-6/`.
> **Ce document ne change rien au runtime de production.** Les écarts relevés (section 6) sont des propositions additives, à instruire chantier par chantier.

## 1. Décision

Une fiche à cycle de vie montre son suivi en **trois composants distincts**, chacun avec sa question :

| Composant (nom de la décision) | Nom dans la maquette | Question à laquelle il répond | Temps |
|---|---|---|---|
| WorkflowSummary | `SituationDuDossier` | « Où en est ce dossier, et qu'attend-on de **moi** ? » | présent |
| ApprovalFlow | `CircuitDApprobation` | « Par où passe-t-il, qui décide, que reste-t-il ? » | passé, présent, **futur** |
| ActivityTimeline | `JournalDActivite` | « Que s'est-il passé, qui l'a fait, quand ? » | passé seulement |

Raisons : le circuit est une **projection** (il contient des étapes qui n'ont pas eu lieu, des conditions en suspens) ; l'historique est un **constat** en ajout seul. Les fusionner obligeait soit à mettre du futur dans un journal probant, soit à perdre les étapes à venir. La situation, elle, dépend de la personne connectée et ne se lit dans aucun des deux.

## 2. Analyse de l'existant

| Lieu | Ce qui existe | Limite au regard de la décision |
|---|---|---|
| Client web, `clients/web/src/ecrans/Approbation.tsx` | `PanneauDApprobation` : `Steps` d'Ant Design sur `_approval`, boutons Approuver et Refuser selon `canDecide` | pas de situation propre à la personne ; un seul circuit ; pas de tour précédent ; un `Steps` horizontal ne tient pas le parallèle ni les conditions |
| Client web, `clients/web/src/ecrans/Historique.tsx` | `PanneauDHistorique` : phrases par entrée (`phraseDeLEntree`), pagination de `_history` | le plus ancien d'abord ; pas de groupement par jour ni de filtre ; pas de modifications de champs (elles ne sont pas journalisées) |
| Client web, `PageEcran.tsx` | panneau d'approbation, documents, historique repliable | mise en page propre à l'écran ; pas d'en-tête normalisé (`runtime-ux-analyse.md`, « Fiche commune ») |
| Moteur de référence, `approbationEnCours` (`src/execution/workflow.js`) | `_approval` : `transition`, `circuit`, `label`, `since`, `steps[] { label, status, by, at, since, approvers }`, `canDecide`, `declaredAuthor` | **premier** circuit ouvert seulement ; ni nom d'étape, ni condition, ni échéance, ni raison d'un `skipped`, ni tour (`run`), ni mode ou quorum, ni escalade (le drapeau interne `escalated` n'est pas servi) |
| Moteur, `_history` (`src/execution/historique.js`) | en ajout seul, lisible par qui lit l'enregistrement, `created`, `transition` (avec les `values` des `requires`, donc le motif), `step` (`circuit`, `run`, `step`, `rank`, `outcome`), `closed` ; paginé 50 par défaut, 200 au plus, **le plus ancien d'abord** | ni relances ni escalades ; aucune modification de champ (ce sera le journal probant des mutations, DA-05) ; 404 pour une entité sans cycle de vie |
| Métamodèle, `business-lifecycle` | circuit : `mode` (`sequential`, `parallel`), `quorum` (`all`, `any`), `delegation` (accepté **sans effet**, chantier 20), `onReject`, `onNoApprover` (`block`, `skip`), `allowSelfApproval` ; étape : `name`, `label`, `approver` (`role`, `user`, `rule`), `when`, `timeout`, `onTimeout` (`remind`, `escalate`), `escalateTo` | pas de quorum « k parmi n » dans une étape ; pas de mélange séquence et parallèle dans un circuit |
| Maquette UX-RT (étapes 1 à 5) | `Steps` dans un onglet « Approbation », `Timeline` dans un onglet « Historique », Alert de refus | remplacés à l'étape 6 par les trois composants |

## 3. Compatibilité

- **Métamodèle.** Aucune notion nouvelle n'est requise pour l'affichage : séquence, parallèle, quorum `all` ou `any`, condition `when`, `onNoApprover`, `timeout`, `escalateTo`, `onReject`, `final` et `editableStates` suffisent aux cas de la section 5. Le **refus définitif** et le **retour pour correction** se distinguent par l'état cible de la transition `onReject` (état `final` ou état modifiable) : c'est une lecture du modèle, pas une notion nouvelle. Le quorum « 2 sur 3 » de la maquette (cas `quorum`) est montré **en repère « nouveau »** : le métamodèle ne le permet pas (écart E10).
- **Moteur.** La situation se calcule depuis `_approval` (`canDecide`, `approvers`, `since`) et l'état de l'enregistrement. Le circuit futur se lit dans le modèle résolu (`/api/meta/app`) ; les tours passés se reconstruisent depuis les entrées `step` et `closed` de `_history`, groupées par `run`. Ce qui manque est listé à la section 6.
- **Audit.** L'historique reste un constat : aucune entrée n'est créée par le client, aucune étape à venir n'y figure. Les entrées reconstituées (`source: "reconstitue"`, migration de `spring-react`) restent marquées comme telles.
- **Design system.** Jetons `--df-*` de la maquette (succès, attention, erreur, info, neutre et leurs fonds doux), un seul accent par vue (l'action « Approuver » de la barre de la fiche ; la situation n'en porte pas). Chaque état d'étape a **une icône et un mot** (jamais la couleur seule). Composants Ant Design 6 : `Segmented`, `Select`, `Button`, `Tooltip` ; le circuit est une liste ordonnée propre (un `Steps` ne rend ni le parallèle ni les conditions).
- **Charte.** Aucune règle métier dans le client : le client n'**infère** pas qui peut décider (il lit `canDecide`), ne calcule pas une échéance que le serveur ne sert pas (repère « nouveau » tant que E3 n'est pas comblé), et n'affiche que ce que la personne peut lire (P-sécurité : même filtrage que la fiche).

## 4. Spécification des composants

### 4.1 `SituationDuDossier` (WorkflowSummary)

**Place.** Sous le titre de la fiche, avant tout onglet, dans tous les conteneurs (panneau, Split View, centre, pleine page, téléphone). Elle reste visible quand on change d'onglet.

**Contenu, dans l'ordre.**
1. Icône et **titre selon la personne** : « Votre décision est attendue », « En attente de Moussa Ndiaye », « Approuvée le 12 décembre », « Retournée pour correction », « Refusée », « Bloquée : aucun approbateur », « Annulée », « Brouillon : pas encore soumis ».
2. Détails séparés par « · » : étape, demandeur, durée (« depuis 5 jours »).
3. Échéance ou retard (« En retard : échéance dépassée le 15 décembre »), avec une icône, jamais la couleur seule.
4. Progression : une puce par étape ; « n sur N » **seulement** si le circuit est linéaire et sans condition en suspens, sinon « n étapes franchies » ou rien.
5. Motif (citation) et liste « À faire » pour un retour ou un refus.
6. Actions que la personne peut faire, rappelées en clair (« Vous pouvez approuver ou refuser ») ; les boutons restent dans la barre d'actions de la fiche (un seul accent).
7. Sur un écran étroit : bouton « Circuit » (`aria-expanded`) qui déplie le circuit sur place.

**Forme.** Un encadré plat, sans bordure ni barre latérale colorée (choix d'Ismaël du 21 décembre 2026) : fond neutre discret, ou fond d'accent doux quand une décision est attendue ; le ton se lit à l'icône dans sa pastille ronde et au titre, jamais à un filet de couleur.

**Variantes (ton).** `attendu` (accent), `info`, `succes`, `erreur`, `retour`, `bloque`, `neutre`, `brouillon`. La personne qui a déjà statué lit « Vous avez approuvé le … » sans appel à agir ; plusieurs tâches actives sont annoncées (« 2 décisions vous attendent »).

**Accessibilité.** Titre en `role="status"` quand une décision est attendue (annoncé une fois à l'ouverture, pas à chaque rendu) ; icônes `aria-hidden` doublées d'un texte.

### 4.2 `CircuitDApprobation` (ApprovalFlow)

**Place.** En pleine page : colonne de droite « Circuit d'approbation ». En panneau et sur téléphone : dépliable depuis la situation. Jamais dans l'historique.

**Contenu.**
- En-tête : libellé du circuit, tour (« Tour 2 · ouvert le 12 décembre par Oumar Fall · en cours »), forme (« 3 étapes en séquence », « en parallèle », « avec condition »).
- Sélecteur des tours (`Segmented`) quand il y en a plusieurs : le tour en cours d'abord, les précédents avec leur issue (« Tour 1 · retourné pour correction »).
- Liste ordonnée des étapes ; une étape = puce (icône et mot), libellé, statut, personne ou responsable, date. Dépliée : Responsable (rôle, règle), Désignés, Décision (avec délégation : « par Ibrahima Sarr pour Moussa Ndiaye »), Version décidée, Commentaire ou Motif, Attendue depuis, Échéance, Condition, Pourquoi (étape ignorée, automatique), « Voir dans l'historique ».
- Groupe parallèle : cadre unique, règle (« tous doivent approuver », « un seul suffit »), accords obtenus, passage.

**Statuts d'étape** (icône + mot) : approuvée, en attente, à venir, refusée, retournée, ignorée, annulée, bloquée, automatique, conditionnelle, invalidée (décision rendue caduque par une modification).

**Interactions.** Flèches haut et bas entre étapes, Entrée ou Espace pour déplier ; « Voir dans l'historique » ouvre l'onglet Historique, charge jusqu'à l'entrée, la déplie, la surligne et lui donne le focus.

### 4.3 `JournalDActivite` (ActivityTimeline)

**Contenu.** Seulement ce qui a eu lieu, **du plus récent au plus ancien**, groupé par jour (« Aujourd'hui », « Hier », « jeudi 10 décembre »). Une entrée = icône de catégorie, phrase (« Moussa Ndiaye a approuvé l'étape Chef de service »), heure, tour, marque « reconstitué » le cas échéant.

**Modifications.** Résumé synthétique (« a modifié 1 champ et 2 lignes ») ; « Voir les n changements » déplie un tableau Champ, Avant, Après (ancienne valeur barrée **et** libellée) et la liste des lignes ajoutées ou retirées (mot « Ajoutée » ou « Retirée », pas seulement la couleur). Les champs que la personne ne peut pas lire sont comptés (« 1 changement masqué »), jamais montrés.

**Filtres.** Catégories présentes (Tout, Approbations, Modifications, Cycle de vie, Système, Commentaires), Auteur, Tour. Compteur visible.

**Volume.** 20 entrées, puis « Afficher les 20 précédents (n restants) » ; « Début de l'historique » à la fin. Pas de défilement infini (le clavier et les lecteurs d'écran s'y perdent).

### 4.4 Disposition par conteneur

| Conteneur | Situation | Circuit | Historique |
|---|---|---|---|
| Side Peek (480 px) | en tête | déplié sous la situation | onglet |
| Split View, Center Peek | en tête | déplié sous la situation | onglet |
| Pleine page (≥ 1024 px) | en tête | colonne de droite | section sous les détails |
| Tablette | en tête | déplié sous la situation | onglet |
| Téléphone (390 px) | en tête | dépliable (« Circuit ») | section en fin de page |

### 4.5 Mouvement et clavier

Dépliages en `grid-template-rows` (durée `--df-moyen`), surlignage bref d'une entrée ciblée ; tout est coupé sous `prefers-reduced-motion`. Focus visible sur chaque bouton d'étape, filtre et entrée ciblée.

## 5. Cas limites (section 7 du brief) et où les voir

| Cas | Rendu | Cas de la galerie, capture |
|---|---|---|
| Brouillon, circuit prévu | « Brouillon : pas encore soumis », circuit prévu avec ce qui manque | `brouillon`, 12 |
| Vue du demandeur | « En attente de Moussa Ndiaye » | `attente-demandeur`, 07, 13 |
| Décision attendue, en retard | ton accent, retard en clair | `attendu`, 01, 06 |
| Valideur ayant déjà statué | rappel sans appel à agir | `deja-statue`, 14 |
| Parallèle (tous) | groupe, règle, accords | `parallele`, 15 |
| Quorum, plusieurs tâches | « 2 décisions vous attendent » | `quorum`, 16 |
| Délégation, réaffectation | « par X pour Y », « réaffectée de … » | `delegation`, 17 |
| Refus puis nouvelle soumission | tours, issue du tour 1, motif | `retour`, 02, 03 |
| Refus définitif | « Refusée », motif | `refus`, 18 |
| Modification après approbation | décision invalidée, version décidée | `approuvee`, 19 |
| Étape automatique, ignorée | « Automatique », « Ignorée : condition non remplie » | `auto`, 20 |
| Aucun responsable | « Bloquée : aucun approbateur », qui peut débloquer | `bloquee`, 21 |
| Annulation | « Annulée », circuit précédent consultable | `annulee`, 22 |
| Circuit modifié depuis l'ouverture | note « circuit figé à l'ouverture » | `modifie`, 23 |
| Sans circuit | aucun composant d'approbation ; historique seul | `sans-circuit`, 24 |
| Historique volumineux | 105 entrées, chargement par 20, filtres | DEM-004, 05, 25 |
| Version antérieure | « Version décidée : n » dans l'étape | `approuvee`, 19 |

## 6. Écarts du runtime (propositions additives)

Le repère « nouveau » de la maquette marque chacun de ces points.

| N° | Écart | Proposition | Chantier |
|---|---|---|---|
| E1 | `_approval` ne sert que le premier circuit ouvert | servir `_approvals` (liste) en gardant `_approval` | 8 (migration) ou lot UX |
| E2 | ni `name`, ni `when`, ni forme (`mode`, `quorum`) dans `_approval` | ajouter `name`, `mode`, `quorum` au circuit, `condition` (phrase) à l'étape | lot UX |
| E3 | échéance non servie | `dueAt` et `late` par étape, depuis `openedAt` et `timeout` (déjà calculés pour `GET /api/tasks`) | **servi le 21 déc. 2026** ([`conception-suivi-contrat.md`](../../conception-suivi-contrat.md)) ; composant au lot UX |
| E4 | raison d'un `skipped` absente | `reason` : `condition`, `noApprover`, `quorumReached` | lot UX |
| E5 | tour (`run`) et circuits clos non servis | `run` dans `_approval` ; tours passés reconstruits depuis `_history` (aucune route nouvelle) | **servi le 21 déc. 2026** : `run` et `round` dans `_approval`, `round` dans les entrées `step` et `closed` ; composant au lot UX |
| E6 | `_history` le plus ancien d'abord, sans filtre | paramètres additifs `order=desc` et `kind=` | **servi le 21 déc. 2026** ; composant au lot UX |
| E7 | relances et escalades absentes de l'historique | entrées `reminder` et `escalated` de source `system` | lot UX, avec la référence et `spring-react` |
| E8 | escalade non servie | `escalated` et `escalatedTo` sur l'étape | lot UX |
| E9 | version décidée inconnue | `_version` de l'enregistrement dans l'entrée `step` | chantier 8 |
| E10 | quorum « k parmi n » dans une étape | hors métamodèle : à n'ajouter que sur un besoin récurrent (grille EXT-02) | à instruire |
| E11 | délégation sans effet | chantier 20 (délégation et intérim) | 20 |
| E12 | modifications de champs absentes de l'historique | entrées groupées par opération, produites par le journal probant des mutations | DA-05 (L4) |
| E13 | décision invalidée par une modification | aujourd'hui une modification hors `editableStates` est refusée : la maquette le montre pour un état modifiable ; règle à décider | à instruire |

Tous ces ajouts sont **additifs** au contrat (`docs/contrat-api.md`) : un client qui les ignore continue de fonctionner. Chacun demande la référence, `spring-react`, un vecteur ou un scénario et une ligne de famille de contrôles avant d'être servi.

## 7. Contradictions relevées et résolutions proposées

| N° | Contradiction | Résolution proposée |
|---|---|---|
| C1 | Le brief nomme les composants en anglais ; la convention du dépôt veut des identifiants français | garder les noms anglais dans la décision et le registre, les noms français dans le code (`SituationDuDossier`, `CircuitDApprobation`, `JournalDActivite`) |
| C2 | Section 8 du brief : droits distincts sur les commentaires, les événements sensibles, les circuits antérieurs ; décision 2 de `conception-documents.md` : **pas de droit propre à l'historique** | garder la décision 2 ; filtrer les valeurs comme la fiche (champ par champ) ; un besoin de confidentialité plus fin va au chantier 23 (données sensibles) |
| C3 | Le plus récent d'abord à l'écran ; l'API sert le plus ancien d'abord | paramètre additif `order=desc` (E6) ; d'ici là, le client lit la dernière page |
| C4 | Modifications de champs dans l'historique ; l'historique ne tient que le cycle de vie | DA-05 produit les entrées ; d'ici là, repère « nouveau » et aucun faux journal côté client |
| C5 | Le brief prévoit un historique pour tout objet ; `_history` répond 404 hors cycle de vie | une fiche sans cycle de vie n'affiche que la situation neutre (ou rien) et l'historique quand DA-05 le produira |
| C6 | Entrées reconstituées par la migration | compatibles si elles restent marquées « reconstitué » ; aucune n'est présentée comme une décision probante |

## 8. Sécurité (section 8 du brief)

- Le client n'affiche que ce que le serveur sert à la personne ; aucun calcul de droit côté client (`canDecide` fait foi).
- Les noms des approbateurs désignés ne sont servis que pour l'étape en attente (comme aujourd'hui) ; les étapes à venir montrent un **responsable** (rôle ou règle), pas des personnes.
- Les valeurs avant et après d'une modification passent par le même filtre que la fiche ; un champ illisible est compté, jamais montré.
- Les commentaires et motifs sont du texte : affichés échappés, jamais interprétés.

## 9. Décisions complémentaires (validées le 21 décembre 2026)

1. **D-S1.** La situation est toujours en tête de fiche, dans tous les conteneurs, et ne porte pas l'action d'accent.
2. **D-S2.** Le circuit ne figure jamais dans l'historique ; l'historique ne contient jamais d'étape à venir.
3. **D-S3.** « n sur N » seulement pour un circuit linéaire sans condition en suspens.
4. **D-S4.** Historique par pas de 20, sans défilement infini, du plus récent au plus ancien.
5. **D-S5.** Refus et retour se distinguent par l'état cible de `onReject`, sans propriété nouvelle.
6. **D-S6.** Les ajouts au contrat de la section 6 sont additifs et passent chacun par la référence avant `spring-react` ; on commence par E3 (échéance), E5 (tour) et E6 (ordre et filtre de l'historique).

## 10. Prochaines étapes

1. ~~Validation des décisions D-S1 à D-S6~~ : faite le 21 décembre 2026.
2. Lot UX du client web : remplacer `PanneauDApprobation` et `PanneauDHistorique` par les trois composants, sur le contrat actuel (sans E1 à E13 : repères absents plutôt que simulés).
3. Ajouts au contrat E2 à E8, dans la référence, puis `spring-react`, avec vecteurs et famille de contrôles.
4. E9, E12 et E1 avec le chantier 8 et DA-05 ; E11 avec le chantier 20 ; E10 et E13 à instruire sur un besoin.
