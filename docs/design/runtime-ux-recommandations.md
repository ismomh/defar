# Defar Runtime — expérience utilisateur des applications métier

> **Date :** 15 décembre 2026.
> **Statut :** recommandations de conception à instruire par Claude Code. Le porteur souhaite des applications modernes, fluides (« smooth »), agréables, et particulièrement une grille de données et des interfaces maître-détail inspirées de Linear et Notion. Les choix détaillés ci-dessous restent des propositions à qualifier et à valider, non une demande de réécriture immédiate.
> **Périmètre :** client Web générique des applications exécutées par defar (cible spring-react et aperçu utilisant le même client), distinct de l'UX du Studio Atelier.
> **Sources :** [client-web.md](../client-web.md), charte [ARCHITECTURE-PRINCIPLES.md](../../ARCHITECTURE-PRINCIPLES.md), recommandations consolidées V14 (notamment UX-16, UX-17 et EXT-05), échanges avec Ismaël sur l'UX du runtime. Revue documentaire ; pas d'audit du code ni de qualification visuelle exécutés par ChatGPT.

## 1. Ambition et direction visuelle

Une application defar doit paraître conçue pour son métier, et non être reconnaissable comme un CRUD généré à partir d'un schéma. Elle doit rester efficace pour des agents qui travaillent plusieurs heures par jour, y compris sur des écrans denses et de grands jeux de données.

- Linear : référence principale pour la sobriété, la rapidité, les filtres, actions contextuelles, raccourcis, sélection multiple et navigation entre dossiers.
- Notion : référence principale pour les vues de données, les propriétés visibles, tris, regroupements, et modes d'ouverture Side Peek, Center Peek et pleine page.
- Stripe Dashboard, Attio, shadcn/ui : références secondaires pour la lisibilité, les tableaux et les finitions. S'inspirer des interactions et non copier l'identité ou les actifs graphiques de ces produits.

Direction proposée : typographie lisible (Inter ou pile système, selon licence et ressources locales), surfaces neutres et accents institutionnels, bordures fines, ombres réservées aux éléments flottants, espaces réguliers (4/8/12/16/24/32 px), coins modérément arrondis, iconographie cohérente (Lucide à évaluer), animations discrètes. Éviter le décor excessif, les cartes imbriquées, les grands espaces inutiles et les boutons répétés. Modes clair, sombre et système ; densité compacte ou confortable, éventuellement spacieuse. Ces valeurs et l'identité visuelle doivent être validées dans Claude Design.

## 2. Préserver et améliorer l'existant

La documentation du client Web décrit React 19, TypeScript, Vite, Ant Design 6, TanStack Query, React Router, Vitest et Playwright ; un rendu générique wf ; la coquille, les formulaires et tableaux, la pagination, recherche, tri et filtres, les modales/drawers, le maître-détail, les workflows, tâches, historiques, documents, graphiques, calendriers, assistants multi-étapes et des jetons de thème. Vérifier dans le code les capacités réellement implémentées, les écarts à la documentation et leur qualité avant de planifier de nouveaux travaux.

Préférence : conserver Ant Design et TanStack Query, personnaliser les jetons et le rendu ; comparer avec des solutions headless, shadcn/ui ou composants spécialisés uniquement là où un besoin précis justifie une migration. Ne pas remplacer tout le client pour changer son apparence. Ne pas introduire un wrapper pour chaque composant sans valeur ajoutée. La cible doit rester un client unique, configurable, sans UI codée spécifiquement pour chacune des applications.

## 3. Architecture UI et système de design

Modèle déclaratif/wf → moteur de rendu générique → composants et patterns defar → jetons de design et bibliothèques techniques.

Formaliser un Defar Design System pour les applications, distinct visuellement d'Atelier si pertinent, sans multiplier les infrastructures. Définir les tokens sémantiques (surfaces, texte, bordures, accent, états, focus, espacements, typographie, élévation, motion, densité), les conventions de contenu, les interactions, les états et l'accessibilité. Configurer logo, couleurs, police, thèmes et variantes de navigation via les mécanismes déclaratifs existants, et enrichir seulement ce qui est justifié. Ressources locales, pas de dépendance à un CDN ni d'injection arbitraire de CSS/JS depuis le modèle.

Composants communs à consolider : AppShell, PageHeader, DataGrid, SmartForm, RecordDetail, TaskInbox, StatusBadge, Timeline, FileUpload, Dashboard, Calendar, Wizard, EmptyState, Skeleton, ErrorState. Ce sont des noms conceptuels, pas une obligation de renommer ou recréer les composants existants. Patterns de métier : listes, fiches, maître-détail, corbeilles, tableaux de bord, calendriers et assistants ; cartes/Kanban/Gantt selon besoins. Les composants spécialisés restent optionnels, qualifiés et chargés à la demande si utile. Une galerie interactive (Storybook ou équivalent) documente les composants, variantes, thèmes, états et scénarios d'accessibilité ; réutiliser un dispositif existant si suffisant.

## 4. Priorité : DataGrid inspiré de Linear et Notion

### 4.1. Composition et ergonomie

- En-tête de page clair : titre, contexte, action principale (ex. Nouvelle demande), actions secondaires dans un menu.
- Onglets de vues métier (Toutes, Mes demandes, À traiter, etc.) déclarés par l'analyste.
- Barre d'outils compacte : recherche, filtres, tri, affichage, éventuellement regroupement et export si autorisé. Ne pas imposer un grand formulaire de recherche.
- Filtres actifs visibles sous forme de conditions éditables, suppression individuelle et réinitialisation ; nombre de résultats explicite.
- Lignes lisibles : référence et désignation, statut iconographique et textuel, personne, dates et montants formatés, actions secondaires dans un menu. Densité cohérente, colonnes alignées et en-tête persistant si utile.
- Sélection multiple explicite (case de ligne, sélection de la page, indication du nombre sélectionné) ; barre contextuelle d'actions dès sélection. Une sélection de tous les résultats filtrés n'est possible que si l'API et les règles métier la supportent, avec confirmation explicite du périmètre. Ne pas confondre résultats filtrés et page visible.
- Affichage soigné des listes vides, absence de résultats, première lecture, actualisation, erreur, permissions insuffisantes et données partielles.
- Menu accessible au clavier, pas uniquement au survol ou au clic droit. Raccourcis documentés et non interceptés dans les champs de saisie.

### 4.2. Filtres : progressivité et exécution sûre

Trois niveaux : vues rapides prédéfinies ; filtres dynamiques champ/opérateur/valeur sous forme de chips modifiables ; filtres avancés avec groupes ET/OU bornés, si justifiés et supportés par le contrat serveur.

Opérateurs selon le type : texte (contient, commence par, égal), nombre/montant (égal, supérieur, inférieur, intervalle), dates (avant, après, entre, périodes relatives selon fuseau applicatif), énumérations/statuts (est, n'est pas, appartient à), relations (sélection distante autorisée), booléens, vide/non vide si applicable. L'analyste détermine les champs filtrables et les opérateurs admissibles ; ne jamais exposer de membres interdits ou d'opérateurs non exécutables. Les valeurs et suggestions d'un filtre relationnel restent cloisonnées.

Recherche, tri, filtres, pagination et agrégats sont exécutés côté serveur sur les données autorisées. Les filtres personnels ne peuvent que restreindre le périmètre métier et de sécurité ; les restrictions obligatoires sont appliquées avant pagination et agrégation. Ne pas charger toute la base dans le navigateur, ni proposer une expression SQL/JSON Logic arbitraire. Réutiliser les mécanismes de filtre et de règles existants ; toute extension du contrat doit être versionnée et testée sur référence et cible.

### 4.3. Affichage et vues

Séparer les conditions de sélection des données des préférences visuelles, comme dans Linear et Notion.

Options : colonnes visibles, largeur et ordre, épinglage si utile, tri simple puis multiple, densité, regroupement par attribut autorisé, éventuellement cartes/Kanban/calendrier lorsqu'un modèle le permet. Le regroupement doit annoncer clairement la portée des comptes (page ou tous les résultats), avec pagination et agrégats cohérents. Aucune action de déplacement Kanban ne modifie directement un état : elle appelle une transition réellement autorisée.

Prévoir trois niveaux : vue métier publiée par l'analyste (défaut) ; vue personnelle de l'utilisateur dans les limites autorisées ; vue partagée, publiée par un responsable habilité, ultérieurement si besoin. Une vue enregistrée contient des paramètres de présentation et filtres autorisés, jamais des droits supplémentaires. Préférences isolées par application, écran, vue et utilisateur ; restauration des défauts, compatibilité lors d'une évolution du modèle et suppression des références devenues invalides. Ne pas imposer une table de préférences serveur en V1 si une solution locale sûre suffit ; une préférence locale ne doit pas contenir de données sensibles ni être partagée entre sessions.

### 4.4. Actions

- Ouvrir, ouvrir en pleine page, modifier, copier la référence/le lien, consulter l'historique, dupliquer, réaffecter, exporter ou supprimer selon le modèle, les actions et droits existants. Aucun de ces exemples n'est automatiquement disponible pour toute entité.
- Une action principale peut rester visible ; les autres se trouvent dans un menu de ligne ou menu contextuel. Actions rapides au survol ET au focus.
- Actions de masse : vérifier chaque enregistrement et ses droits/états côté serveur ; définir précisément atomicité ou résultats individuels, gestion des erreurs et confirmation du nombre d'objets. Ne pas ajouter une API d'écriture de masse générique sans conception.
- Édition en cellule : ultérieurement, pour les champs déclarés éditables, avec validation, gestion de version, conflits et conservation de la saisie. Ni état, ni champ calculé, ni contournement de workflow. Les opérations critiques ne sont pas affichées comme réussies avant confirmation serveur.

## 5. Priorité : RecordDetail et modes maître-détail

Les deux modes principaux demandés sont Side Peek et Split View. Center Peek et Full Page sont des variantes complémentaires. Une seule fiche métier déclarative est interprétée par le runtime ; les conteneurs diffèrent, pas la sémantique ni les règles de sécurité.

### 5.1. Side Peek : panneau coulissant depuis la droite (inspiration Notion)

La liste demeure dans son espace ; le panneau de détail vient se superposer depuis la droite, contrairement au Split View qui redistribue l'espace. Pour une consultation non modale, la liste reste utilisable et l'utilisateur peut changer de ligne directement. Le panneau a une largeur adaptée, éventuellement redimensionnable et mémorisée, un défilement propre, fermer/Échap, précédent/suivant, agrandir en pleine page, menu des actions autorisées. Pas de faux backdrop bloquant dans le mode non modal. Sur mobile ou lorsqu'un formulaire exige un mode focalisé, pleine page ou modal accessible selon le cas. Si une saisie n'est pas enregistrée, protéger le changement de dossier ou la fermeture.

Usage : consultations rapides, référentiels, demandes, recherche, modifications simples.

### 5.2. Split View : maître-détail permanent (inspiration Linear)

Deux régions côte à côte, redimensionnables et avec défilements indépendants : liste à gauche (éventuellement format compact de corbeille) et fiche à droite. La liste occupe une part de l'espace et s'adapte à la largeur restante ; contrairement au panneau superposé, aucune fiche ne recouvre la liste. L'élément actif reste visible, la navigation précédente/suivante et clavier est rapide, la sélection et le focus sont maîtrisés. Sans sélection, un état vide guide l'utilisateur. Possibilité de fermer/agrandir le détail et de revenir à la liste. Pas de chargement de toute la fiche pour chaque ligne. Sur petite largeur : basculer vers liste puis fiche pleine page.

Usage : tâches à traiter, approbations successives, courrier, incidents, contrôle et qualification de dossiers.

### 5.3. Center Peek et Full Page

Center Peek : dialogue centré accessible pour une consultation ou édition courte, focus géré/restauré, fermeture contrôlée ; éviter les longs formulaires dans une modale étroite. Full Page : dossier complexe, grands formulaires, compositions, documents, historique et actions. Conserver un lien de retour à la liste et sa position. Le passage d'un conteneur à l'autre conserve l'identité du dossier, le contexte et la saisie si possible ; sinon confirmation explicite, jamais de perte silencieuse.

### 5.4. Fiche métier commune

En-tête avec référence, titre, état, actions contextuelles et métadonnées pertinentes ; sections/propriétés alignées, onglets si utiles, documents, compositions, historique et panneau d'approbation. Mise en page adaptable à la largeur du conteneur, sans dupliquer le modèle. Privilégier le vocabulaire métier, pas les noms techniques.

Déclarer le mode par défaut et les modes alternatifs autorisés par écran/vue, éventuellement une préférence utilisateur. Exemple conceptuel (ne pas imposer de schéma avant inventaire de wf) : presentation.detail.default = side, allowed = [side, split, full]. Réutiliser les notions existantes de drawer/modal/master-detail si suffisantes. Une préférence ne doit jamais rendre accessible une fiche ou une action interdite. Le client doit réévaluer les droits/états courants à l'ouverture et avant chaque écriture.

## 6. Fluidité et robustesse : exigences transversales

- Coquille stable, navigation client, actualisation du contenu sans clignotement. Sidebar rétractable, navigation claire, notifications/tâches, favoris/recherche globale et palette de commandes Ctrl/Cmd+K à terme, limités aux capacités autorisées.
- Recherche temporisée, requêtes obsolètes annulées, cache correctement partitionné par application/instance, utilisateur/session et contexte d'habilitation. Éviter l'affichage de données d'une ancienne session ou d'un périmètre révoqué ; purger/invalider au changement de session, droits ou modèle lorsque requis.
- Conserver les données précédentes lors d'une pagination si elles restent autorisées, indiquer l'actualisation et empêcher une action ambiguë sur des données périmées. Charger la fiche au besoin, précharger seulement dans le périmètre autorisé. Invalidation ciblée après mutation, avec mise à jour cohérente des compteurs et droits dépendants.
- Restaurer filtre, tri, pagination, vue, élément actif et défilement au retour. URL partageable pour écran/dossier, navigation navigateur (précédent/suivant), sans valeurs sensibles dans l'URL ; contrôles serveur à chaque accès.
- Skeletons proportionnés pour premier chargement, indicateurs locaux pour mutations, progression réelle si mesurable, gestion contextualisée des erreurs et réessai sûr. Aucun faux progrès ou faux succès.
- Animations courtes (100–250 ms, indicatif), sans retarder les actions ; respecter prefers-reduced-motion. Aucun mouvement décoratif obligatoire.
- Formulaires : sections/assistants, validations contextualisées, champs conditionnels sans sauts perturbants, sélection distante, pièces jointes et vraie progression, barre d'actions persistante pour longs formulaires. Les brouillons métier et l'autosave ne sont permis que si le modèle et le contrat les définissent ; ne pas déclencher de mutation à l'insu de l'utilisateur. Préserver la saisie sur 409/422 et afficher les conflits.
- Accessibilité WCAG 2.2 AA comme objectif : contrastes, focus visible, clavier, lecteurs d'écran, libellés/erreurs reliés aux champs, statut non indiqué par la couleur seule, cibles interactives, gestion du focus de dialogue. Adapter la sémantique table/grid au niveau réel d'interaction. Responsive desktop/tablette/mobile.
- Cibles initiales à mesurer sur environnement et volume documentés : retour visuel au clic <100 ms lorsque possible ; INP ≤200 ms, LCP ≤2,5 s, CLS ≤0,1 au 75e percentile sur usages représentatifs (si données terrain disponibles), compléter par mesures reproductibles en laboratoire. Ce sont des objectifs, non des performances constatées.

## 7. Brief à transmettre à Claude Design

**Objectif :** concevoir une identité UI moderne et un prototype interactif d'application de gestion des demandes d'achat, inspiré de Linear (interactions et rapidité) et Notion (vues et modes d'ouverture). N'utiliser que des données fictives. Réutiliser le même dossier entre tous les modes de détail. Il ne s'agit pas de développer une application réelle ni de reproduire fidèlement une marque tierce.

**Jeu de démonstration :** DEM-001 Acquisition de matériel, En attente, Amina Diallo, Dakar, 1 250 000 FCFA ; DEM-002 Fournitures de bureau, Validée, Moussa Ndiaye, Dakar, 350 000 FCFA ; DEM-003 Renouvellement licences, Brouillon, Fatou Sow, Abidjan, 850 000 FCFA ; DEM-004 Maintenance véhicules, En attente, Oumar Fall, Dakar, 475 000 FCFA ; ajouter des cas refusés, des listes longues et des résultats vides. Personae fictives : demandeur, valideur, gestionnaire. Adapter les actions réellement permises à chaque persona et état ; une approbation est un acte métier, pas un changement visuel d'état.

**Écrans et interactions à concevoir dans un prototype cohérent :**
1. DataGrid principal (vue compacte, vue confortable, recherche, onglets et actions).
2. Filtres rapides et dynamiques : champ, opérateur, valeur, multi-sélection, suppression ; variantes avancées ET/OU.
3. Options d'affichage : colonnes, ordre, taille, tri, regroupement, densité ; vues personnelles et restauration du défaut.
4. Menu de ligne et sélection multiple avec barre contextuelle ; confirmation et états de refus.
5. Side Peek non modal : vraie superposition depuis la droite sur une grille non redimensionnée, liste interactive, précédent/suivant, fermeture, pleine page.
6. Split View : grille/liste compacte à gauche et fiche permanente à droite, séparateur redimensionnable, sélection et navigation entre dossiers.
7. Center Peek puis Full Page : même fiche et même action principale ; retour au contexte.
8. Corbeille de tâches/approbations : traiter plusieurs dossiers successivement, historique et documents ; montrer l'état d'une action non autorisée.
9. Formulaire court et formulaire complexe, erreur de validation, saisie non enregistrée, conflit concurrent, pièces jointes.
10. États de chargement, actualisation discrète, liste vide, réseau en erreur, grande liste paginée, mobile/tablette, thème clair et sombre.

**Livrables :** direction visuelle (tokens, composants, variantes, densités, focus et états), écrans haute fidélité, prototype navigable, spécifications des interactions/motion et responsive, inventaire des composants réutilisables. Proposer des alternatives visuelles si nécessaire, puis demander validation à Ismaël. Les maquettes ne prouvent pas l'exécution du runtime ; identifier les capacités nouvelles nécessaires.

Après ce prototype, éprouver les patterns sur les congés (formulaires/workflow), réservations de salles (calendrier), missions (documents et calculs), projets (planification/Kanban/Gantt selon besoin) et achats (grilles/compositions). Utiliser les projets d'exemple existants plutôt que créer cinq applications spécifiques en code.

## 8. Suite pour Claude Code : conception et réalisation incrémentale

1. Faire l'inventaire de clients/web, du rendu wf, de la documentation et des travaux existants de design (notamment le chantier 16), des tests et exemples ; établir une matrice « déjà disponible / à améliorer / à concevoir / différé » pour chaque exigence. Mesurer et capturer quelques écrans représentatifs avant modification.
2. Rattacher cette revue à la feuille de route existante, sans créer un chantier parallèle redondant ni modifier l'ordre déjà validé sans arbitrage. Définir les décisions techniques nécessaires, alternatives et coûts ; respecter la grille EXT-02.
3. Préparer le brief Claude Design à partir du §7, avec captures de l'existant et contraintes réelles. Si Claude Design ne peut être appelé directement, transmettre à Ismaël le brief autonome et les références à importer. Faire valider les maquettes avant toute implémentation UX structurante.
4. Premier lot recommandé après validation : tokens essentiels + DataGrid de base modernisé et fiche commune + Side Peek ; consolider les filtres/tri/pagination déjà disponibles, états et restauration de contexte. Pas de refonte générale du runtime, pas de nouvelles API de masse par défaut.
5. Deuxième lot : Split View (corbeille), transitions entre conteneurs, préférences de colonnes/densité et options d'affichage ; généraliser les comportements fluides. Center Peek/Full Page selon ce qui existe et les maquettes validées.
6. Lots suivants : vues enregistrées, filtres avancés, regroupement serveur, édition en cellule, actions de masse, thèmes approfondis, autres patterns (calendrier, wizard, dashboard, Kanban, etc.) selon besoins et preuves. Chaque enrichissement de sémantique doit être conçu, versionné et exécuté dans la référence et la cible concernée, sans notion acceptée mais ignorée.
7. Maintenir une galerie de composants et des tests dès le premier lot : unitaires, Playwright, visuels, accessibilité, performances, sécurité et non-régression des applications existantes. Qualifier avec des jeux volumineux et des utilisateurs métier représentatifs ; mesurer temps de traitement d'un dossier, nombre de clics, erreurs et confort de navigation, pas seulement l'esthétique.

### Critères de sortie du premier prototype puis de la réalisation

- Prototype : même DataGrid et même fiche, distinction visible Side Peek/Split View, filtres et affichage séparés, actions contextualisées, états et responsive, validation humaine de la direction visuelle.
- Runtime : modèle générique inchangé ou évolution justifiée ; mêmes règles et permissions dans tous les conteneurs ; aucun contournement de cloisonnement par recherche, filtre, compte, relation, export, cache ou action de masse.
- Les tests couvrent notamment retour à la liste, changement de dossier avec saisie, annulation de requêtes, conflit 409, droits révoqués, sélection multiple, navigation clavier, focus, mobile et mode de mouvement réduit.
- Pas de duplication d'UI par application ; exemples et scénarios antérieurs conservés ; limites et performances réellement mesurées documentées. La charte P-01 à P-20 reste intacte.

**Instruction finale :** pour l'instant, instruire la conception, préparer les briefs et proposer un ordre de réalisation. Ne pas prendre cette revue comme autorisation de réécriture ou d'ajout massif de fonctionnalités. Claude Design conçoit, Ismaël valide, Claude Code implémente et vérifie. Le DataGrid et le RecordDetail doivent devenir les composants les plus aboutis du runtime.
