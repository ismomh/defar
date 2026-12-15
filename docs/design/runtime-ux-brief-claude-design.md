# Brief UX-RT pour Claude Design (copie)

> Copie du fichier `/mnt/project-files/runtime-ux/brief-UX-RT-claude-design.txt`, prêt à coller. Analyse : [`runtime-ux-analyse.md`](runtime-ux-analyse.md).

```text
BRIEF UX-RT — Expérience des applications defar (DataGrid, fiches, peek, thèmes)
Version du 15 décembre 2026. À coller tel quel dans Claude Design, avec les pièces jointes listées en fin de fichier.

==================================================================
PIÈCES À JOINDRE (dans cet ordre)
==================================================================
Captures de l'existant (dossier runtime-ux/captures/ du projet) :
 1. existant-01-liste-demandes.png      liste actuelle (filtres en listes déroulantes, en-tête vert)
 2. existant-02-fiche-demande.png       fiche pleine page actuelle
 3. existant-03-maitre-detail-approbation.png  maître-détail actuel (liste vide, fiche vide pleine de tirets)
 4. existant-04-liste-commandes.png     autre liste
 5. existant-05-liste-telephone.png     liste à 390 px
 6. existant-06-taches.png              corbeille « Mes tâches »
 7. achats-02-demande-et-lignes.png, achats-03-circuit-a-plusieurs-etapes.png  fiche avec lignes et circuit d'approbation
 8. achats-05-assistant-etape-refusee.png, salles-03-erreurs-de-saisie.png     erreurs de saisie
 9. salles-05-circuit-d-approbation.png, conges-01-tableau-de-bord.png, salles-07-telephone.png
Documents (dépôt defar, branche claude/project-thread-dzya0j) :
10. docs/design/runtime-ux-recommandations.md  (recommandations complètes, sections 4 à 7)
11. docs/design/runtime-ux-analyse.md          (écarts avec l'existant, sections 2 et 7)
Référence de forme (pas d'identité à copier) :
12. Lien du système de design Atelier du studio : https://claude.ai/artifact/Ey9kyvygnhvuV35GQzNsZY
    (pour la forme du fichier de jetons clair/sombre et le niveau de finition ; l'identité des applications doit rester distincte)

==================================================================
PROMPT
==================================================================

Contexte
Je conçois l'interface des applications de gestion interne produites par defar, une plateforme qui exécute un modèle déclaratif : chaque application (demandes d'achat, congés, réservations de salles, missions…) est dessinée par UN SEUL client web générique, React + Ant Design 6 + TanStack Query, à partir de son modèle (entités, écrans, workflows, droits). Il n'y a aucune interface codée pour une application particulière. Les captures jointes montrent le client actuel : fonctionnel et sûr, mais visuellement « CRUD généré ». Je veux qu'une application defar paraisse conçue pour son métier, sobre, rapide et agréable pour des agents qui y travaillent plusieurs heures par jour.

Références d'inspiration : Linear (sobriété, rapidité, filtres en pastilles, menus contextuels, raccourcis, sélection multiple, navigation d'un dossier à l'autre, Split View) et Notion (vues de base de données, propriétés visibles, tri, regroupement, modes d'ouverture Side Peek, Center Peek et pleine page). Références secondaires : Stripe Dashboard, Attio, shadcn/ui pour la lisibilité des tableaux et les finitions. S'inspirer des interactions, ne copier ni identité, ni logo, ni actif graphique d'aucun de ces produits.

Ce que je te demande
Une direction visuelle et UN prototype interactif et navigable, sur une application fictive de gestion des demandes d'achat, qui démontre des COMPOSANTS ET PATTERNS GÉNÉRIQUES du runtime. Le support est l'achat, mais rien ne doit être propre à l'achat : chaque composant doit pouvoir afficher n'importe quelle entité décrite par un modèle (libellés, colonnes, états, actions viennent du modèle). Pour le prouver, montre aussi les mêmes composants sur une seconde entité, « Fournisseurs » (sans workflow).

Direction visuelle à proposer (puis à faire valider par moi)
- Surfaces neutres, bordures fines, ombres réservées aux éléments flottants (peek, menus, dialogues), coins modérément arrondis, espacements réguliers 4/8/12/16/24/32 px, typographie lisible (Inter ou pile système), animations discrètes de 100 à 250 ms, rien de décoratif.
- L'accent est la couleur principale du projet (ici un bleu institutionnel #1F4E79 ; montre aussi un second projet en vert #1E6B3A pour prouver que l'accent change sans casser les contrastes). Logo et police du projet sont configurables.
- Thèmes clair, sombre, et « système ». Densités compacte et confortable.
- Livre les jetons sémantiques : surfaces (fond, panneau, élevé), texte (principal, discret, désactivé), bordures, accent, états (succès, attention, erreur, information), focus, espacements, typographie, élévation, mouvement, densité. Valeurs pour clair ET sombre, contrastes WCAG 2.2 AA (texte 4,5:1, contours des champs 3:1).
- Propose deux variantes de direction si tu hésites, puis développe celle que je choisis.

Données fictives (à reprendre telles quelles, compléter dans le même esprit)
Demandes d'achat :
- DEM-001 Acquisition de matériel informatique · En attente · Amina Diallo · Dakar · 1 250 000 FCFA · urgente
- DEM-002 Fournitures de bureau · Validée · Moussa Ndiaye · Dakar · 350 000 FCFA
- DEM-003 Renouvellement de licences · Brouillon · Fatou Sow · Abidjan · 850 000 FCFA
- DEM-004 Maintenance des véhicules · En attente · Oumar Fall · Dakar · 475 000 FCFA
- DEM-005 Mobilier de la salle de réunion · Refusée (motif : budget épuisé) · Awa Diop · Bamako · 2 100 000 FCFA
- ajouter de quoi faire une liste longue (environ 240 demandes, pagination à 50), et un cas de liste vide.
Une demande a : référence, objet, catégorie, demandeur, site, date de la demande, date du besoin, urgence, montant total, état, justification, lignes (désignation, quantité, prix unitaire, montant), pièces jointes, circuit d'approbation (chef de service, contrôle budgétaire, direction), historique des actes.
États : Brouillon → Soumise / En attente → Validée ou Refusée → Commandée → Réceptionnée.
Personae fictives : Fatou Sow, demandeuse (voit ses demandes, crée, soumet) ; Moussa Ndiaye, valideur (approuve ou refuse les demandes qui l'attendent) ; Oumar Fall, gestionnaire des achats (voit tout, commande). Les actions affichées dépendent de la persona ET de l'état : une approbation est un acte métier tracé, pas un changement de couleur. Montre au moins une action non permise (masquée, ou désactivée avec son motif).

Écrans et interactions, dans un même prototype cohérent
1. Coquille applicative : menu latéral groupé et rétractable en icônes, en-tête léger (pas une bande colorée pleine), fil d'Ariane, « Mes tâches » avec compteur, notifications, menu de la personne (thème, densité, déconnexion). Ébauche d'une palette de commandes Ctrl/Cmd+K (cible future).
2. DataGrid principal « Demandes d'achat » : en-tête de page (titre, nombre de résultats, action principale « Nouvelle demande », actions secondaires dans un menu « … », dont Exporter) ; onglets de vues métier déclarées par l'analyste (Toutes, Mes demandes, À traiter, Refusées) ; barre d'outils compacte : recherche, Filtrer, Trier, Affichage ; lignes lisibles (référence et objet, pastille d'état avec icône ET texte, personne avec avatar, dates et montants formatés à la française, montants alignés à droite) ; en-tête de colonnes collant ; menu de ligne « … » au survol ET au focus clavier, et au clic droit. Densité compacte et confortable côte à côte.
3. Filtres, trois niveaux, sans grand formulaire de recherche :
   a) vues rapides (les onglets ci-dessus) ;
   b) filtres dynamiques en pastilles éditables « Champ · opérateur · valeur » (ex. « État est En attente, Validée », « Montant ≥ 500 000 FCFA », « Date du besoin avant 31/01/2027 », « Site est Dakar », « Demandeur est vide ») ; ajout par un menu de champs avec recherche, suppression individuelle, « Réinitialiser », nombre de résultats mis à jour ;
   c) filtres avancés avec groupes ET / OU bornés (deux niveaux au plus).
   Opérateurs selon le type, et SEULEMENT ceux-ci : texte (contient, est, n'est pas, est vide, n'est pas vide) ; nombre, montant, date (=, ≠, <, ≤, >, ≥, entre, vide) ; dates relatives (aujourd'hui, 7 derniers jours, ce mois-ci) ; liste de valeurs / état (est, n'est pas, parmi) ; relation (est, parmi, avec recherche distante) ; oui/non. PAS de « commence par ». Seuls les champs déclarés filtrables par l'analyste sont proposés.
4. Options d'affichage, séparées des filtres (comme Linear et Notion) : colonnes visibles, ordre par glisser, largeur, colonne épinglée, tri simple puis multiple, regroupement par un attribut (en annonçant si les comptes portent sur la page ou sur tous les résultats), densité, « Rétablir l'affichage par défaut ». Une vue personnelle enregistrée (« Mes urgentes ») distincte de la vue métier publiée par l'analyste.
5. Sélection multiple et actions de masse : case par ligne, « sélectionner la page », compteur « 3 sélectionnées » ; barre d'actions contextuelle (Exporter la sélection, Approuver, Réaffecter) ; confirmation qui annonce le nombre exact d'objets ; résultat individuel (2 approuvées, 1 refusée parce qu'elle n'est plus En attente). Ne jamais confondre « la page visible » et « tous les résultats filtrés ».
6. Side Peek (inspiration Notion), le point le plus important : un VRAI panneau qui coulisse depuis la droite et se SUPERPOSE à la grille, sans la redimensionner ni l'obscurcir (pas de voile bloquant). La liste reste utilisable : cliquer une autre ligne change la fiche du panneau ; la ligne active est surlignée. Panneau : largeur réglable et mémorisée, défilement propre, précédent / suivant (et touches J / K ou flèches), Échap pour fermer, « Ouvrir en pleine page », « Ouvrir en Split View », menu des actions permises. Si une saisie n'est pas enregistrée, le changement de ligne ou la fermeture demande confirmation.
7. Split View (inspiration Linear) : DEUX RÉGIONS CÔTE À CÔTE, liste compacte à gauche (une ligne riche par dossier : référence, objet, pastille, montant, personne) et fiche permanente à droite ; séparateur redimensionnable ; défilements indépendants ; ici la liste se REDIMENSIONNE, rien ne la recouvre. Sans sélection : état vide qui guide (« Choisissez une demande à gauche »), jamais une fiche vide pleine de tirets. Usage typique : « À approuver », traiter plusieurs dossiers à la suite (Approuver → la suivante s'ouvre).
8. Center Peek puis pleine page : la MÊME fiche dans un dialogue centré (consultation, courte modification, focus géré), puis en pleine page (grand formulaire, lignes, pièces jointes, historique), avec un lien de retour qui rend la liste dans son état (filtres, page, ligne active, défilement).
9. Passage fluide entre les modes : montre explicitement Side Peek → pleine page → retour, Side Peek → Split View, Split View → pleine page, en gardant le dossier, le contexte et la saisie en cours. Une seule fiche métier, quatre conteneurs.
10. Fiche commune (dans chaque conteneur) : en-tête (référence, titre, pastille d'état, action principale, menu « … »), métadonnées clés en propriétés alignées (style Notion), sections ou onglets (Détails, Lignes, Pièces jointes, Approbation, Historique), panneau d'approbation (étapes, qui, quand, motif), historique en frise lisible (« Soumettre : Brouillon → En attente, par Fatou Sow, 12 décembre à 10 h 05 »). La mise en page s'adapte à la largeur du conteneur (panneau 480 px, demi-écran, pleine page).
11. Formulaires : formulaire court (dans le peek) et formulaire long en pleine page avec barre d'actions collante ; lignes saisissables ; pièce jointe avec vraie progression ; erreur de validation sur le champ et en tête ; saisie non enregistrée (confirmation en quittant) ; conflit : quelqu'un a modifié la demande entre-temps (409) → la saisie est gardée, les valeurs de l'autre sont montrées, je choisis.
12. Approbations : corbeille « Mes tâches » ; approuver, refuser avec motif obligatoire ; état d'une action non autorisée ; ce qui se passe quand la demande a été traitée par quelqu'un d'autre pendant que je la lisais.
13. États : premier chargement (squelettes proportionnés de lignes et de fiche, jamais de pourcentage inventé), actualisation discrète (données précédentes gardées, petit indicateur), liste vide (« Aucune demande. Créez la première »), aucun résultat pour ces filtres (avec « Réinitialiser »), erreur réseau avec « Réessayer », accès refusé, session expirée, données partielles. Aucun faux succès : une action critique n'est montrée réussie qu'après confirmation du serveur.
14. Thèmes et densités : les écrans 2, 6, 7 et 10 en clair et sombre, en compact et confortable.
15. Tablette (1024 px) et téléphone (390 px) : liste en cartes ou lignes compactes, filtres dans une feuille, Side Peek et Split View deviennent liste puis fiche en pleine page, barre d'actions en bas.

Règles à respecter
- Aucun nom technique ni JSON à l'écran ; vocabulaire métier en français ; dates et montants à la française (1 250 000 FCFA, 31/01/2027).
- Une seule action d'accent par vue.
- Clavier partout (menus, peek, filtres, sélection) ; focus visible ; un état ne se lit jamais à la couleur seule ; respect de « mouvement réduit ».
- Les composants doivent rester réalisables avec Ant Design 6 personnalisé par jetons (Table, Drawer non modal, Splitter, Modal, Dropdown, Tag, Segmented) : pas de bibliothèque d'animation, pas de CDN, pas d'effet qui exigerait un composant exotique.
- Ces maquettes ne prouvent pas que le runtime sait déjà le faire : marque d'un repère discret ce qui est nouveau (vues enregistrées, ET/OU, actions de masse, regroupement, Ctrl/Cmd+K).

Livrables attendus
1. Direction visuelle et jetons (clair, sombre, densités), avec contrastes vérifiés.
2. Inventaire des composants réutilisables et de leurs variantes et états : AppShell, PageHeader, ViewTabs, Toolbar, FilterChip et éditeur de filtre, ViewOptions, DataGrid, RowActions, BulkBar, StatusBadge, RecordDetail et ses quatre conteneurs (SidePeek, SplitView, CenterPeek, FullPage), ApprovalPanel, Timeline, FileUpload, EmptyState, Skeleton, ErrorState, ConflictNotice.
3. Écrans haute fidélité des points 1 à 15.
4. Un prototype navigable unique où l'on passe d'un mode à l'autre sur les mêmes données.
5. Spécifications courtes : interactions, raccourcis, mouvement (durées, courbes), comportements responsive.
Commence par la direction visuelle et le DataGrid avec le Side Peek ; je validerai avant que tu ne développes le reste.

==================================================================
CRITÈRES DE VALIDATION (pour Ismaël, ne pas coller)
==================================================================
- Même DataGrid et même fiche dans tout le prototype, et aussi sur « Fournisseurs ».
- Side Peek superposé sans voile vs Split View qui redimensionne : la différence se voit au premier coup d'œil.
- Filtres (sélection des données) et Affichage (présentation) clairement séparés.
- Actions dépendantes de la persona et de l'état ; action refusée expliquée.
- Tous les états présents ; aucun faux progrès ; clair / sombre / compact / confortable ; 1024 et 390 px.
- Tout est faisable en Ant Design 6 personnalisé (sinon, le signaler et le justifier).
Une fois validé : déposer le lien de l'artefact (ou les fichiers .dc.html) dans le fil ; Claude Code les range sous docs/design/runtime-applications/ et en tire tokens.json avant tout code.
```
