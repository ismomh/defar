# Maquette UX-RT : le runtime des applications fabriquées

Maquette du client générique des applications fabriquées par defar (cible `spring-react`, client React et Ant Design 6). Elle répond au brief `docs/design/ux-rt/brief-UX-RT-claude-design.txt`, qui fait référence. Elle s'appuie aussi sur `docs/design/runtime-ux-analyse.md`, la charte `ARCHITECTURE-PRINCIPLES.md` et `VISION.md`.

C'est une **maquette, pas le produit**. Les données sont fictives et en mémoire, et le serveur est simulé. Rien ici ne change le client web (`clients/web/`) ni le modèle. Ce que le runtime ne fait pas encore porte le repère **« nouveau »** (contour pointillé). L'infobulle de ce repère nomme le chantier ou la fiche à instruire.

## Ouvrir la maquette

- **`maquette-UX-RT.html`** : un seul fichier autonome (police Inter embarquée, aucun accès réseau). Il s'ouvre directement dans un navigateur.
- La **barre de maquette** en haut de l'écran permet de choisir la persona (Fatou Sow, demandeuse ; Moussa Ndiaye, valideur ; Oumar Fall, gestionnaire des achats), le thème (clair, sombre, système), l'organisation (standard ou BCEAO), la densité (compacte, confortable), l'état simulé du serveur et le projet. Le projet change la couleur d'accent : bleu #1F4E79 ou vert #1E6B3A.
- Paramètres d'adresse, utiles pour revenir à un écran précis : `persona`, `theme`, `densite`, `accent`, `organisation`, `ecran` (`demandes`, `fournisseurs`, `taches`, `direction`, `suivi`), `peek`, `mode` (`split`, `centre`, `page`), `vue`, `filtres=demo` et `simuler`. `simuler` vaut `normal`, `chargement`, `vide`, `reseau`, `session`, `refuse` ou `partiel`.
- Pour reconstruire : dans `prototype/`, lancer `npm install` puis `npm run build`, et copier `dist/index.html` vers `maquette-UX-RT.html`. Pour le mode développement : `npm run dev`.

## Écrans et captures

Les captures sont à l'échelle 2, à 1440 × 900 sauf mention contraire.

### Étape 1 : direction visuelle, DataGrid, Side Peek (`captures/etape-1/`)

| Capture | Écran |
|---|---|
| 01 | Direction visuelle : jetons clair et sombre, contrastes vérifiés, densités, pastilles d'état |
| 02, 03, 04 | Liste « Demandes d'achat » en compact clair, en confortable clair et en compact sombre |
| 05, 06, 07 | Pastilles de filtres, éditeur d'un filtre, menu « Filtrer » |
| 08 | Options d'affichage |
| 09 | Menu de ligne au clic droit |
| 10, 11 | Side Peek en clair et en sombre confortable |
| 12, 13 | Side Peek : approbation, puis historique d'une demande refusée |
| 14, 15 | Action refusée et expliquée ; refus avec motif obligatoire |
| 16 | Pleine page |
| 17 | Fournisseurs, projet vert |
| 18, 19 | Aucun résultat ; premier chargement |
| 20 | Menu replié et menu de la personne |

### Étape 2 : Split View, Center Peek, conteneurs, Mes tâches (`captures/etape-2/`)

| Capture | Écran |
|---|---|
| 01 à 04 | Split View : sans sélection, avec une fiche, en sombre confortable, avec une approbation |
| 05, 06 | Approuver : confirmation, puis la demande suivante s'ouvre |
| 07 | Demande traitée par quelqu'un d'autre pendant la lecture |
| 08, 09 | Center Peek en clair et en sombre |
| 10, 11 | Passage d'un conteneur à l'autre (sélecteur du panneau, menu de ligne) |
| 12, 13 | Mes tâches, côté demandeuse et côté gestionnaire |
| 14, 15 | Saisie gardée en passant en Split View, puis en pleine page |
| 16 | Split View des fournisseurs, projet vert |

### Étape 3 : formulaires (`captures/etape-3/`)

| Capture | Écran |
|---|---|
| 01, 02 | Nouvelle demande au centre, puis ses erreurs |
| 03 | Garde de sortie d'une saisie non enregistrée |
| 04, 05 | Nouvelle demande en pleine page ; « Soumettre » avec résumé des erreurs en tête |
| 06 | Lignes saisissables et erreurs de ligne |
| 07 | Pièces jointes avec une vraie progression |
| 08 | Justification requise au-delà d'un seuil |
| 09, 10 | Soumission en cours (aucun faux succès), puis demande soumise |
| 11 | Refus par une règle du serveur (422), rendu sur le champ |
| 12 | Modifier dans le panneau, lignes comprises |
| 13 | Conflit (409) : la saisie est gardée, choix champ par champ |
| 14, 15 | Modifier en pleine page ; pleine page sombre avec erreurs |
| 16 | Nouvelle demande, projet vert, densité confortable |
| 17 à 19 | Lignes dans « Modifier » du panneau : une carte par ligne, « Ajouter une ligne », erreur sur la ligne, total à jour ; en sombre confortable |

### Étape 4 : sélection, masse, filtres ET/OU, affichage, vue personnelle (`captures/etape-4/`)

| Capture | Écran |
|---|---|
| 01, 02 | Sélection et barre d'actions de masse ; action possible pour une partie seulement |
| 03 | Page sélectionnée : bannière « sélectionner les N de la vue » |
| 04 à 06 | Approbation en masse : confirmation au nombre exact, traitement, compte rendu avec un échec |
| 07 | Refus en masse avec motif |
| 08, 09 | Filtre avancé ET/OU, lu « en clair », puis appliqué |
| 10, 11 | Enregistrer une vue personnelle, puis vue personnelle active |
| 12, 13 | Colonnes et regroupement ; liste groupée par état |
| 14 | Sélection en sombre |

### Étape 5 : états, tablette et téléphone (`captures/etape-5/`)

| Capture | Écran |
|---|---|
| 01 à 03 | Premier chargement (squelettes) ; liste vide ; aucun résultat |
| 04, 05 | Erreur réseau sur la liste ; « Réessayer » en cours, avec les données précédentes gardées |
| 06, 07 | Action échouée faute de réseau ; session expirée (l'action est renvoyée après reconnexion) |
| 08, 09 | Accès refusé ; données partielles |
| 10 | Action en attente de la réponse du serveur |
| 11, 12 | Tablette 1024 px : liste, puis fiche avec ses actions en bas |
| 13 à 18 | Téléphone 390 px : liste en cartes, filtres dans une feuille, fiche avec ses actions en bas, menu, formulaire avec erreurs, thème sombre |

### Étape 6 : suivi des approbations et historique (`captures/etape-6/`)

Décision UX validée (DA-15) : situation, circuit et historique en trois composants distincts. Conception : [`docs/design/ux-rt/conception-suivi-approbations.md`](../../ux-rt/conception-suivi-approbations.md). L'écran « Suivi des approbations » de la maquette (menu Maquette, adresse `?ecran=suivi&cas=…&largeur=page|panneau|telephone&persona=…`) présente quinze cas sur une fiche fictive, vus par chaque personne concernée.

| N° | Écran |
|---|---|
| 01 | Panneau : « Votre décision est attendue », en retard (DEM-004, Moussa Ndiaye) |
| 02, 03 | Circuit déplié, deux tours ; tour 1 « Retourné pour correction » consultable |
| 04 | « Voir dans l'historique » : l'entrée est chargée, dépliée et surlignée |
| 05 | Historique : modification dépliée (avant, après, lignes ajoutées et retirées) |
| 06 | Pleine page : situation en tête, circuit en colonne de droite, historique |
| 07 | La même demande vue par son demandeur |
| 08 | Tablette |
| 09 à 11 | Téléphone : situation, circuit déplié, historique |
| 12 à 25 | Cas limites : brouillon et circuit prévu, attente vue du demandeur, valideur ayant statué, étapes parallèles, plusieurs tâches, délégation, refus définitif, modification après approbation, étapes automatique et ignorée, bloquée (téléphone), annulée, circuit modifié, sans circuit, historique vu par l'auditrice |
| 26 | Panneau en sombre |

### Étape 7 : thème d'organisation BCEAO, liste et en-tête de fiche (`captures/etape-7/`)

Conception : [`docs/design/ux-rt/conception-theme-bceao.md`](../../ux-rt/conception-theme-bceao.md) (DA-16, validée le 21 décembre 2026 : V1 à V5). Réglage « Organisation » de la barre de maquette, adresse `?organisation=bceao` : il simule le thème choisi par l'application parmi ceux de l'organisation (V2, 21 décembre 2026). Palette retenue (V1), non présentée comme la charte officielle ; aucun logo officiel. Les changements de la liste et de la fiche valent pour les deux thèmes (les captures des étapes 1 à 5 montrent l'état antérieur).

| N° | Écran (standard 01 à 08, BCEAO 09 à 16, mêmes données) |
|---|---|
| 01, 09 | Liste : compteur de filtres actifs sur « Filtrer », « Effacer les filtres » |
| 02, 10 | Vue « À traiter » : « Traiter à la suite », deux lignes cochées ; plus d'entrée « À traiter » dans le menu |
| 03, 11 | Détail latéral : ligne ouverte (« Ouverte ») distincte des lignes cochées ; en-tête déclaré (sous-titre, valeurs prioritaires) |
| 04, 12 | Historique volumineux (105 entrées) d'une demande à valider |
| 05, 13 | Vue partagée |
| 06, 14 | Pleine page avec le circuit |
| 07, 15 | Téléphone : liste |
| 08, 16 | Téléphone : fiche |
| 17 | BCEAO en sombre (non exigé : accent éclairci, surfaces standard) |
| 18 à 21 | Planches de comparaison côte à côte : liste, détail latéral, pleine page, téléphone |

## Choix faits

- **Une fiche, quatre conteneurs.** La fiche (`RecordDetail`) est la même dans le Side Peek, la Split View, le Center Peek et la pleine page. Le passage de l'un à l'autre garde le dossier, la liste (filtres, ligne active, défilement) et la saisie en cours.
- **Side Peek superposé, sans voile.** La liste reste utilisable : cliquer une autre ligne change la fiche. La largeur est réglable et mémorisée. On navigue avec J/K, et Échap ferme.
- **Split View redimensionnée.** La liste rétrécit et rien ne la recouvre. Sans sélection, un état vide guide l'utilisateur. Après « Approuver », la demande suivante s'ouvre.
- **Une seule action d'accent par vue.** Pendant une saisie, l'action principale de la fiche est rétrogradée et désactivée, avec une explication (« Enregistrez ou annulez d'abord vos modifications »).
- **Aucun faux succès.** Un bouton reste en chargement jusqu'à la réponse du serveur. Une erreur 422 se rend sur le champ et dans le résumé en tête. Une erreur 409 garde la saisie et montre les valeurs de l'autre personne. Une erreur réseau propose « Réessayer ». Une session expirée renvoie l'action après reconnexion. Les actions de masse rendent un compte individuel.
- **Page ou tous les résultats.** La sélection n'est jamais confondue avec la vue entière. Le regroupement annonce sur quoi portent ses comptes.
- **Vue métier ou vue personnelle.** Les vues de l'analyste viennent du modèle. La vue personnelle est enregistrée dans le navigateur et marquée « nouveau ». Une vue modifiée se signale et peut être rétablie.
- **Un état ne se lit jamais à la couleur seule.** Chaque pastille porte une icône et un texte. Le focus est visible partout et le mouvement réduit est respecté.
- **Réalisable en Ant Design 6 par jetons.** Un seul `ConfigProvider` (`themeAntd` de `jetons.ts`). Aucun composant d'Ant Design n'est réécrit. Les variables CSS `--df-*` couvrent ce qu'Ant Design ne prévoit pas.
- **Rien de technique à l'écran.** Pas de nom de clé ni de JSON. Les dates (« 12 décembre à 10 h 05 ») et les montants (« 850 000 FCFA ») sont écrits à la française.
- **Responsive.**
  - Tablette (jusqu'à 1024 px) : le menu est replié en icônes, ouvrir une fiche l'affiche en pleine page, et les actions sont fixées en bas.
  - Téléphone (jusqu'à 600 px) : la liste passe en cartes, les filtres s'ouvrent dans une feuille, le menu dans un tiroir, la création se fait par un bouton rond, et la Split View devient « liste puis fiche ».

## Inventaire des composants et correspondance Ant Design 6

| Composant | Fichier | Bâti sur | Variantes et états |
|---|---|---|---|
| AppShell | `App.tsx` | `Layout`, `Menu`, `Drawer` | menu ouvert, replié, en tiroir (téléphone) ; Mes tâches avec compteur ; notifications ; menu de la personne |
| PageHeader | `DataGrid.tsx` | `Button`, `Dropdown` | action principale, menu « … » (Exporter), bouton rond sur téléphone |
| ViewTabs | `DataGrid.tsx` | `Tabs` | vues de l'analyste avec compteurs, vue personnelle, « Vue modifiée » |
| Toolbar | `DataGrid.tsx` | `Input`, `Button` | recherche, Filtrer, Trier, Affichage ; feuille de filtres sur téléphone |
| FilterChip et éditeur | `filtres.tsx` | `Popover`, `Dropdown`, `Select`, `DatePicker`, `InputNumber` | pastille simple, pastille « avancé » ET/OU avec lecture en clair |
| ViewOptions | `DataGrid.tsx` | `Popover`, `Checkbox`, `Segmented` | colonnes, ordre, épinglage, tri multiple, regroupement, densité, rétablir |
| DataGrid | `DataGrid.tsx` | `Table`, `Pagination` | compact, confortable, groupé, cartes, chargement, vide, aucun résultat, erreur |
| RowActions | `DataGrid.tsx` | `Dropdown` | au survol, au focus, au clic droit, touche Menu |
| BulkBar | `DataGrid.tsx` | `Button`, `Modal` | partiellement possible, en cours, compte rendu, motif |
| StatusBadge | `petits.tsx` | élément propre aux jetons (style d'un `Tag`) | une icône et un texte par état |
| RecordDetail | `RecordDetail.tsx`, `Conteneurs.tsx`, `App.tsx` | panneau propre sans voile (Side Peek), `Splitter`, `Modal`, page | SidePeek, SplitView, CenterPeek, FullPage ; lecture, saisie, chargement |
| SituationDuDossier (WorkflowSummary) | `composants/Suivi.tsx` | élément propre, `Button` | tons attendu, info, succès, refus, retour, bloqué, neutre, brouillon ; progression ; circuit dépliable sur écran étroit |
| CircuitDApprobation (ApprovalFlow) | `composants/Suivi.tsx` | liste ordonnée propre, `Segmented` | tours, séquence, parallèle, condition, délégation, échéance, étape invalidée ; « Voir dans l'historique » |
| JournalDActivite (ActivityTimeline) | `composants/Suivi.tsx` | `Segmented`, `Select`, `Button` | par jour, du plus récent au plus ancien, filtres, pas de 20, modifications dépliables, entrée ciblée |
| FileUpload | `Formulaires.tsx` | `Upload`, `Progress` | progression, refus (taille, type), retrait |
| EmptyState | `DataGrid.tsx`, `Conteneurs.tsx` | élément propre (icône, phrase, action) | liste vide, aucun résultat, Split View sans sélection |
| Skeleton | `DataGrid.tsx`, `Etats.tsx` | `Skeleton` | lignes, cartes, fiche |
| ErrorState | `Etats.tsx` | `Alert`, `Button` | réseau avec « Réessayer », accès refusé, données partielles |
| ConflictNotice | `Formulaires.tsx` | `Alert` | valeurs de l'autre personne, choix par champ, abandon |

## Raccourcis

| Touche | Effet |
|---|---|
| J / K (ou ↓ / ↑ dans la fiche) | Fiche suivante ou précédente |
| Entrée | Ouvrir la ligne qui a le focus |
| Échap | Fermer le panneau ou vider la sélection |
| X ou Espace | Sélectionner la ligne (Maj pour une plage) |
| Ctrl/Cmd + A | Sélectionner les lignes affichées |
| Maj + clic, Ctrl/Cmd + clic | Sélection par plage, ligne à ligne |
| Menu ou Maj + F10 | Menu de la ligne |
| Ctrl/Cmd + K | Palette de commandes (cible future, marquée « nouveau ») |

## Mouvement

Trois durées : 100 ms (survol, focus), 180 ms (panneaux, menus) et 240 ms (conteneurs, feuilles). La courbe est `cubic-bezier(.2, .8, .2, 1)`. Avec « réduire les animations », les transitions sont retirées et seuls les changements d'état restent.

## Structure

- `prototype/` : sources (React 19, antd 6.7.2, Vite).
  - `src/jetons.ts` : jetons, densités, mouvement et projection vers Ant Design.
  - `src/donnees.ts` et `src/modele.ts` : données fictives et description des entités.
  - `src/composants/` : composants listés plus haut.
- `captures/etape-1/` à `captures/etape-5/` : captures de chaque écran.
- `maquette-UX-RT.html` : export autonome.
