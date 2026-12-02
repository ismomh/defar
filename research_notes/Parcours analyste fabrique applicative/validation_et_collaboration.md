# Validation, versionnement et collaboration dans le studio analyste

> Note de méthode : dans cette session, la récupération directe des pages (WebFetch) a échoué pour tous les domaines visés (docs.mendix.com, success.outsystems.com, learn.microsoft.com, design-system.service.gov.uk, nngroup.com, help.figma.com) : ils ne sont pas autorisés dans le réseau de la session. Les constats ci-dessous viennent donc des **extraits renvoyés par la recherche web** (WebSearch), qui pointent vers les pages officielles citées. Les formulations exactes sont à revérifier sur les pages en direct avant toute citation littérale. Les informations datées sont signalées. État visé : fin 2026.

## 1. Comment les outils pilotés par modèle affichent les erreurs (marqueurs en ligne ou liste centrale, navigation, blocage, correctifs)

### Takeaway
Les outils les plus mûrs (Mendix, OutSystems, Power Apps, Salesforce Flow) combinent tous une **liste centrale filtrable par gravité** et une **navigation directe vers l'élément fautif**. La règle dominante : les erreurs **bloquent le déploiement ou la publication, pas l'enregistrement**, et les avertissements ne bloquent jamais. Les correctifs automatiques existent, mais seulement pour une partie des problèmes.

### Cited Findings
**Mendix Studio Pro (10/11)**
- Le volet Errors pane regroupe trois catégories de vérifications de cohérence : erreurs, avertissements et dépréciations. Les erreurs (consistency errors) « bloquent le bon fonctionnement et le déploiement » ; elles doivent être corrigées avant de déployer — [Mendix Errors Pane (Studio Pro 10)](https://docs.mendix.com/refguide10/errors-pane/) ; [Errors Pane (actuel)](https://docs.mendix.com/refguide/errors-pane/) ; [Model Consistency (evaluation guide)](https://www.mendix.com/evaluation-guide/app-lifecycle/model-consistency/)
- Des boutons-bascules Errors / Deprecations / Warnings filtrent les types affichés. L'option « Limit to Current Tab » restreint la liste au document ouvert — [Mendix Errors Pane](https://docs.mendix.com/refguide/errors-pane/)
- Chaque erreur porte un **code unique** et un message. Quand le code est documenté, Studio Pro renvoie vers la page de documentation correspondante — [Mendix Errors Pane](https://docs.mendix.com/refguide/errors-pane/) ; [Consistency Errors](https://docs.mendix.com/refguide/consistency-errors/)
- La documentation contient des pages de catalogue d'erreurs par éditeur (pages, navigation…), chaque erreur étant accompagnée de sa cause et de la façon de la corriger — [Page Editor Consistency Errors](https://docs.mendix.com/refguide/consistency-errors-pages/) ; [Consistency errors navigation](https://docs.mendix.com/refguide9/consistency-errors-navigation/)
- On peut **masquer des avertissements** avec des règles de suppression (Suppression rules), stockées dans un fichier local qui n'est pas commité sur le Team Server : chaque développeur garde donc ses propres filtres — [Mendix suppression rules (SP 9)](https://docs.mendix.com/refguide9/suppression-rules/) ; [Errors Pane](https://docs.mendix.com/refguide/errors-pane/)
- La navigation se fait par double-clic, qui ouvre l'éditeur concerné. Les notes de version 10.19 corrigent le cas d'une erreur sur une règle d'accès, qui ouvre désormais l'éditeur de règles d'accès (éditeur bêta) — [Studio Pro 10.19 release notes](https://docs.mendix.com/releasenotes/studio-pro/10.19/)
- Le volet est **extensible** : l'API web d'extensibilité (Studio Pro 11) permet à une extension de valider ses propres documents (custom blob documents) et d'afficher erreurs, avertissements et dépréciations dans le même volet — [Consistency Checks for Custom Blob Documents](https://docs.mendix.com/apidocs-mxsdk/apidocs/web-extensibility-api-11/consistency-checks/)
- Le **Best Practice Recommender**, distinct des erreurs de cohérence, détecte des anti-patterns et, pour certains d'entre eux, les corrige « en un clic ». Une fenêtre liste ensuite les changements, avec un bouton « Show the fix ». Il est activé par défaut, peut être désactivé (Preferences > Maia) et s'exécute aussi en ligne de commande (mx). Il s'appelait MxAssist Best Practice Bot avant Studio Pro 10.12 — [Best Practice Recommender](https://docs.mendix.com/refguide/best-practice-recommender/) ; [SP 10](https://docs.mendix.com/refguide10/best-practice-recommender/)
- Depuis Studio Pro 11.8, Maia Make remplace Maia Chat (assistance IA) — [Maia / Best Practice Recommender docs](https://docs.mendix.com/refguide/best-practice-recommender/) ; [Maia Across the Development Lifecycle](https://docs.mendix.com/refguide/maia-development-lifecycle/)

**OutSystems (TrueChange, Service Studio)**
- Le moteur TrueChange assure la validation à la conception : erreurs potentielles, problèmes de montée en charge et de sécurité, goulets de performance, incohérences de dépendances — [OutSystems evaluation guide](https://www.outsystems.com/de-de/evaluation-guide/performance/dev-efficiency/)
- TrueChange réagit immédiatement à chaque modification. Il **corrige automatiquement quand c'est possible** et, sinon, renvoie vers la source de l'erreur avec des suggestions de correction — [OutSystems — Technical debt](https://www.outsystems.com/fr-fr/1/technical-debt/)
- Erreurs (rouge) bloquantes pour la publication, avertissements (jaune) non bloquants : cette règle ne vient que d'un guide de préparation tiers, à confirmer dans la documentation officielle — [open-exam-prep (tiers)](https://open-exam-prep.com/study-guides/outsystems-associate-developer/platform-reactive-fundamentals/platform-architecture-service-studio)
- Une mise à jour produit a refondu les messages TrueChange (nouvelles icônes, suggestions plus claires) ; la date n'apparaît pas dans les extraits — [OutSystems product update](https://www.outsystems.com/de-de/product-updates/service-studio-true-changes-valid-source)
- Sur le forum OutSystems, des développeurs demandent depuis longtemps des avertissements TrueChange personnalisés, ainsi qu'un « TrueChange 2.0 » à réparation automatique par IA. Ce ne sont que des idées, pas des fonctionnalités — [Custom TrueChange actions](https://www.outsystems.com/ideas/2584/custom-truechange-actions/) ; [TrueChange 2.0 idea](https://www.outsystems.com/ideas/15348/truechange-2-0-the-case-for-ai-auto-healing-dependencies-and-semantic-refactorin/)

**Power Apps (App checker, canvas)**
- L'App checker s'ouvre en haut à droite du Studio. Il liste les erreurs de formule, avertissements et conseils, les problèmes d'accessibilité (lecteur d'écran, clavier) et des optimisations de performance (ex. mettre DelayOutput à true) — [Power Apps blog — New App checker](https://powerapps.microsoft.com/en-us/blog/new-app-checker-helps-you-fix-errors-and-make-accessible-apps/) ; [Accessibility checker (Learn)](https://learn.microsoft.com/en-my/%20power-apps/maker/canvas-apps/accessibility-checker)
- Un **point rouge** apparaît sur le bouton App checker en présence d'erreurs de formule, pas pour les avertissements, conseils ou problèmes d'accessibilité. C'est un indicateur global discret qui ne signale que le bloquant — [Power Apps blog](https://powerapps.microsoft.com/en-us/blog/new-app-checker-helps-you-fix-errors-and-make-accessible-apps/)
- La documentation officielle indique que l'App checker ne détecte pas les problèmes de contraste ; une source tierce (DataCamp) affirme le contraire — [Learn](https://learn.microsoft.com/en-my/%20power-apps/maker/canvas-apps/accessibility-checker) ; contredit par [DataCamp](https://campus.datacamp.com/courses/introduction-to-power-apps/building-your-app?ex=13)
- Au niveau des solutions, le Power Apps checker intègre les résultats de l'App checker pour les canvas apps : c'est le contrôle de qualité côté ALM — [PowerApps checker now includes App checker results](https://powerapps.microsoft.com/blog/powerapps-checker-now-includes-app-checker-results-for-canvas-apps-in-solutions/)

**Salesforce Flow Builder (depuis Winter '25)**
- À l'enregistrement, le flow est validé et les résultats s'affichent dans un nouveau panneau **Errors and Warnings** : nombre d'erreurs et d'avertissements, instructions de correction et, dans certains cas, un lien qui ouvre l'élément fautif dans l'éditeur de propriétés — [Salesforce Admins — Flow features Winter '25](https://admin.salesforce.com/?p=190952)
- Dans le Flow Builder d'un autre éditeur (TrackVia), les icônes rouges doivent être corrigées avant d'enregistrer, les jaunes non. Cet exemple ne vaut pas pour Salesforce — [TrackVia — Potential errors when saving a flow](https://help.trackvia.com/hc/en-us/articles/8701487000347)

**IDE (VS Code et extensions)**
- Les extensions (ex. SonarQube for VS Code) proposent leur ampoule de correctif rapide dans l'éditeur **et** depuis le panneau PROBLEMS. Selon la documentation Sonar, le menu complet n'est disponible que depuis l'éditeur — [SonarQube for VS Code — Fixing issues](https://docs.sonarsource.com/sonarqube-for-ide/vs-code/using/fixing-issues)
- VS Code envoie des requêtes de code actions distinctes pour l'ampoule de l'éditeur (automatique) et pour celle du panneau Problems (invoquée), qui peuvent donner des résultats différents — [golang issue 65167](https://golang.org/issue/65167)
- Le panneau Problems liste les problèmes en temps réel et se filtre (par gravité, entre autres) — [Microsoft Edge DevTools extension — Inline and live issue analysis](https://learn.microsoft.com/en-IE/microsoft-edge/visual-studio-code/microsoft-edge-devtools-extension/inline-live-issue-analysis)

### Inferences
- Le schéma commun est à deux niveaux : (a) un marqueur local sur l'élément (squiggle, icône rouge ou jaune sur le nœud) et (b) une liste centrale filtrable par gravité et par portée (« document courant » ou « tout le projet »), où un double-clic mène à l'élément. Pour defar, le pointeur JSON renvoyé par le validateur sert de clé de navigation : il faut une table de correspondance « fichier + pointeur → vue + élément visuel » (une carte d'entité, une case de la matrice rôles × fonctionnalités, une transition dans le diagramme d'états, un composant du wireframe, une phrase de règle).
- Le **code stable** d'anomalie joue le même rôle que les codes d'erreur Mendix : il permet un lien vers une aide (« pourquoi / comment corriger »), une suppression ciblée des avertissements et des correctifs rapides associés à un code.
- Le modèle Mendix (enregistrer et commiter avec des erreurs, mais ne pas déployer) convient à un analyste qui travaille par étapes : un modèle incomplet est normal en cours de conception. Bloquer l'enregistrement serait hostile (voir section 2).
- Mendix montre que le volet d'erreurs peut être alimenté par des extensions. C'est l'analogue direct des validateurs JS fournis par les modules du catalogue via `elementTypes` : leurs anomalies doivent arriver dans la même liste, avec le même format.
- Le « point rouge » de Power Apps, qui ne signale que le bloquant, est un bon modèle pour un indicateur global dans la barre du studio ; les avertissements n'y figurent pas.
- Il faut distinguer les **anomalies de cohérence** (erreurs ou avertissements du validateur) des **recommandations** (bonnes pratiques, comme le Best Practice Recommender). Les mélanger noie le bloquant.

### Gaps
- Pas de confirmation officielle pour OutSystems (« errors block publish ») ni pour l'interface actuelle d'ODC : seuls des extraits tiers ou d'anciennes pages O11 ont été trouvés.
- Pas de source trouvée sur l'affichage des erreurs de schéma ou de formule dans Airtable/Notion (champ en erreur, formule invalide) ni sur les vérifications intégrées de Figma ou de ses plugins (lint de design) : non recherché faute de budget.
- Pas de documentation officielle VS Code récupérée sur les filtres du panneau Problems (le site n'était pas accessible).
- Salesforce : impossible de confirmer depuis la documentation officielle si un flow avec erreurs peut être enregistré (ou seulement activé).

## 2. Quand valider, comment hiérarchiser et comment rédiger les messages

### Takeaway
Le consensus des guides (NN/g, GOV.UK, Baymard, Microsoft) : ne pas valider **prématurément**, afficher l'erreur **à côté de l'élément** et dans un **récapitulatif** qui renvoie vers chacune, laisser l'utilisateur soumettre puis le guider plutôt que désactiver le bouton, et rédiger des messages qui disent **ce qui ne va pas et comment corriger**, sans jargon ni reproche.

### Cited Findings
**Moment de la validation**
- Pour NN/g, beaucoup de déclencheurs de validation sont « trop impulsifs » : ils affichent l'erreur avant que l'utilisateur ait fini de remplir le champ. Pire encore, l'erreur qui apparaît avant même qu'il commence à taper — [NN/g — Hostile error messages](https://www.nngroup.com/articles/hostile-error-messages/)
- NN/g : « éviter d'afficher les erreurs prématurément » ; le moment d'affichage est un aspect crucial — [NN/g — Error message guidelines](https://www.nngroup.com/articles/error-message-guidelines/)
- NN/g recommande la validation en ligne autant que possible, le message étant affiché à côté du champ fautif — [NN/g — Errors in forms](https://www.nngroup.com/articles/errors-forms-design-guidelines/)
- Délais chiffrés : un guide du gouvernement du Yukon attribue à NN/g un délai de 500 ms après l'arrêt de la frappe (non confirmé dans une source NN/g). Un blog tiers suggère de valider à la sortie du champ ou après 300 à 500 ms — [Yukon guide](https://guide.yukon.ca/en/content-and-design/forms/user-experience-ux-standards-forms/how-help-people-recover-form-error) ; [reform.app](https://reform.app/blog/error-messaging-impact-form-completion-rates)
- Baymard publie une recherche sur la validation en ligne, qui met en garde contre la validation prématurée — [Baymard — Inline form validation](https://baymard.com/blog/inline-form-validation)
- Les outils de modélisation valident en continu à la conception (TrueChange réagit à chaque modification) ou à l'enregistrement (Salesforce Flow depuis Winter '25), et bloquent au déploiement (Mendix) — [OutSystems — Technical debt](https://www.outsystems.com/fr-fr/1/technical-debt/) ; [Salesforce Winter '25](https://admin.salesforce.com/?p=190952) ; [Mendix Errors Pane](https://docs.mendix.com/refguide/errors-pane/)

**Récapitulatif et navigation (GOV.UK)**
- En cas d'erreur, il faut afficher **à la fois** un récapitulatif (error summary) en haut de page et un message à côté de chaque réponse en erreur — [GOV.UK — Error summary](https://design-system.service.gov.uk/components/error-summary) ; [GOV.UK — Error message](https://design-system.service.gov.uk/components/error-message)
- Le motif de validation GOV.UK recommande de laisser soumettre puis de guider via le récapitulatif et les messages, plutôt que de désactiver le bouton d'envoi ; le focus clavier va au récapitulatif — [GOV.UK — Validation pattern](https://design-system.service.gov.uk/patterns/validation) ; [CMS.gov — Error validation](https://design.cms.gov/patterns/Forms/error-validation/)
- Les liens du récapitulatif mènent aux champs correspondants, avec le même texte dans le récapitulatif et à côté du champ — [DfE accessibility — Error messages](https://accessibility.education.gov.uk/knowledge-hub/common-issues/error-messages) ; [DfE design history — consistent error messages](https://design-histories.education.gov.uk/record-concerns-and-support-for-trusts/making-error-messages-more-consistent)

**Rédaction des messages**
- Dire ce qui s'est mal passé et comment corriger, ne pas répéter le texte d'aide, éviter « valide », « invalide » et « s'il vous plaît » — [Parliament design system — Writing error messages](https://designsystem.parliament.uk/how-tos/writing-error-messages/) ; [GOV.UK — Error message](https://design-system.service.gov.uk/components/error-message)
- Microsoft (guides Windows et Visual Studio, anciens mais toujours en ligne) : identifier le problème, en donner la cause si c'est utile, proposer une solution si possible ; un message par cause connue plutôt qu'un message générique ; ne pas blâmer l'utilisateur, éviter le mot « error » ; les messages doivent être actionnables ; un avertissement signale une condition qui pourrait poser problème plus tard — [Windows UX guide — Error messages](https://learn.microsoft.com/windows/win32/uxguide/mess-error) ; [Error message guidelines (Win32)](https://learn.microsoft.com/en-us/windows/win32/debug/error-message-guidelines) ; [UI text for Visual Studio](https://learn.microsoft.com/en-us/visualstudio/extensibility/ux-guidelines/ui-text-and-help-for-visual-studio?view=vs-2022)
- NN/g regroupe ses recommandations sur les messages d'erreur en trois axes (visibilité, communication, efficacité) — [NN/g — Error message guidelines](https://www.nngroup.com/articles/error-message-guidelines/) *(axes connus mais non revérifiés en direct ; page inaccessible dans la session)*

**Ne pas submerger l'utilisateur**
- Mendix permet de filtrer par type et par onglet courant et de supprimer des avertissements (fichier local non partagé) — [Mendix Errors Pane](https://docs.mendix.com/refguide/errors-pane/) ; [suppression rules](https://docs.mendix.com/refguide9/suppression-rules/)
- Power Apps ne signale par un point rouge que les erreurs de formule, pas les avertissements, conseils ou problèmes d'accessibilité — [Power Apps blog](https://powerapps.microsoft.com/en-us/blog/new-app-checker-helps-you-fix-errors-and-make-accessible-apps/)
- Côté OutSystems, des utilisateurs du forum se plaignent d'avertissements TrueChange erronés (« incomplete upgrade »), que l'éditeur a ensuite reconnus comme incorrects : les faux positifs coûtent la confiance — [OutSystems forum — warning when publishing](https://www.outsystems.com/forums/discussion/69436/warning-when-publishing-deploying-the-application/)

### Inferences
- Calendrier de validation proposé pour defar, déduit des pratiques ci-dessus :
  1. **Pendant l'édition d'un élément** : seulement les contrôles locaux et syntaxiques du champ en cours (format d'identifiant, champ obligatoire), affichés à la sortie du champ et jamais pendant la frappe.
  2. **Après chaque modification validée** (fin d'action, enregistrement automatique) : validation globale incrémentale en arrière-plan, puis mise à jour des marqueurs dans les vues et du compteur global. Pas de fenêtre modale.
  3. **Avant la demande de revue ou de publication** : validation complète bloquante sur les erreurs. Les avertissements sont affichés, demandent un accusé de lecture, mais ne bloquent pas.
- Les anomalies **inter-fichiers** (« la transition 'envoyer' n'est déclarée par aucun workflow pour 'Reservation' ») ont deux extrémités. Il faut les afficher sur l'élément qui référence (le bouton de l'écran), avec un lien secondaire vers l'élément visé (le workflow). Les outils étudiés n'en montrent qu'une, ce qui en fait un point de conception propre à defar.
- Hiérarchiser : erreurs d'abord, puis regroupement par fonctionnalité ou par vue, puis par code. Une même cause (entité renommée) produit souvent N anomalies : il faut regrouper par cause probable. C'est un point ouvert, le validateur n'exposant pas de lien de causalité.
- Les messages du validateur sont déjà en français et précis ; ils restent à vérifier contre la grille « quoi + comment corriger ». Par exemple : « La transition 'envoyer' n'existe dans aucun workflow de Réservation. Ajoutez-la au workflow ou choisissez une transition existante. » Ils doivent aussi être formulés dans le vocabulaire des vues (« carte », « case », « transition ») plutôt qu'en termes de fichiers ou de pointeurs.
- Mode débutant : masquer par défaut les avertissements de style et de bonnes pratiques, n'afficher que les erreurs et les avertissements à risque. La « suppression » d'un avertissement doit être partagée (versionnée avec le projet, motif à l'appui), contrairement au fichier local de Mendix, pour que la revue la voie.

### Gaps
- Aucune étude chiffrée trouvée sur la charge cognitive d'un panneau d'erreurs dans un outil de modélisation pour non-développeurs ; les recherches NN/g et Baymard portent sur les formulaires.
- Les pages actuelles du Microsoft Writing Style Guide et de Fluent 2 sur les messages n'ont pas été trouvées ; seules d'anciennes pages Windows et Visual Studio l'ont été.
- Les guides Material et Atlassian sur les erreurs n'ont pas été couverts.

## 3. Versionnement pour non-développeurs : masquer ou exposer Git

### Takeaway
Deux familles se dessinent. (a) Les outils qui **gardent Git mais l'enveloppent** dans leurs propres dialogues et leur propre fusion sémantique : Mendix (branch lines, fusion dans Studio Pro uniquement), Power Platform (intégration Git native liée aux solutions), Retool (« Protect app », branches, PR dans GitHub). (b) Les outils **sans Git**, qui offrent historique, versions nommées et branches internes : Figma, Webflow, Airtable, OutSystems avec ses versions de module à chaque publication. Partout, la fusion se fait **au niveau des objets du modèle** et non des lignes de texte. Les retours terrain pointent la difficulté de comprendre un conflit.

### Cited Findings
**Mendix**
- Studio Pro propose deux façons d'intégrer les changements distants : **rebase** ou **merge commit**. Le merge commit résout les conflits une seule fois, au prix d'un historique plus chargé — [Mendix — Combining Changes and Conflict Resolution](https://docs.mendix.com/refguide/merge-algorithm)
- Pour les conflits, Studio Pro offre une fusion interactive ou le choix d'un document entier. Les conflits résolus automatiquement ajoutent un tag `#Conflicts` au message de commit — [Mendix — Resolving conflicts](https://docs.mendix.com/refguide/resolving-conflicts/)
- Les branch lines se créent dans le Branch Line Manager et se fusionnent via « Merge Changes Here ». Depuis MPRv2, fusionner avec Git en ligne de commande ou un outil tiers **n'est pas supporté** : ces outils ne savent pas fusionner les fichiers .mpr/.mxunit, au risque de corrompre la branche — [Mendix — Managing Branches](https://docs.mendix.com/refguide/managing-branches/) ; [Version Control (SP 10)](https://docs.mendix.com/refguide10/version-control/)
- Mendix documente un merge driver Git personnalisé (`mx merge`) pour les .mpr, à vérifier selon la version — [Mendix — Merging and Diffing Commands](https://docs.mendix.com/refguide10/mx-command-line-tool/merge/)
- La fusion peut introduire des erreurs (de cohérence) même sans conflit détecté ; Mendix recommande de résoudre dans Studio Pro — [Mendix — Resolving conflicts](https://docs.mendix.com/refguide/resolving-conflicts/) ; [Medium — Git for Mendix](https://medium.com/mendix/everything-you-need-to-know-about-git-for-mendix-beb14baec7f5)
- Un algorithme de fusion plus fin (« new merge algorithm ») était activable dans les préférences (SP 9, historique) — [Mendix — new merge algorithm (SP 9)](https://docs.mendix.com/refguide9/new-merge-algorithm/)

**OutSystems (Service Studio, O11 ; ODC non confirmé)**
- À la publication, si une autre version a été publiée entre-temps, Service Studio propose de fusionner automatiquement, de comparer ou d'écraser. La fusion est automatique sans conflit, sinon la fenêtre Compare and Merge s'ouvre : éléments modifiés des deux côtés en rouge, compteur de conflits, option « accepter tout le local » — [OutSystems merge concepts (miroir de doc)](https://testsssssss.readthedocs.io/en/latest/develop/merge/concepts/) ; [Compare and Merge window (miroir)](https://testsssssss.readthedocs.io/en/latest/develop/merge/intro/) ; [Merge accelerator update](https://www.outsystems.com/product-updates/merge-accelerator/)
- Chaque publication crée une **version de module** stockée côté serveur. File > « Compare and Merge with another Version » permet de comparer avec n'importe quelle version publiée — mêmes sources ; [Xebia — OutSystems versioning control](https://xebia.com/blog/outsystems-versioning-control/)
- Idée du forum : afficher un résumé automatique des changements à l'ouverture d'une version antérieure, signe que ce résumé manque aujourd'hui — [OutSystems idea 15540](https://www.outsystems.com/ideas/15540/add-an-automatic-view-changes-summary-when-opening-previous-versions/)
- *Source de documentation : miroir readthedocs non officiel, à vérifier.*

**Power Platform**
- L'**intégration Git native** de Dataverse synchronise les solutions et leurs composants avec Azure DevOps ou GitHub. Les makers commitent depuis leur solution non managée, Git devient la source de vérité, et la plupart des composants sont couverts (apps canvas et model-driven, tables, flows, PCF) — [Learn — Git integration overview](https://learn.microsoft.com/en-us/power-platform/alm/git-integration/overview)
- Microsoft la présente comme permettant aux makers de travailler dans Power Apps, Copilot Studio, Power Automate ou Power Pages pendant que les développeurs travaillent directement dans le dépôt — [Learn — Git integration overview](https://learn.microsoft.com/en-us/power-platform/alm/git-integration/overview) ; [Blog — preview (nov. 2024, historique)](https://www.microsoft.com/en-us/power-platform/blog/2024/11/11/introducing-git-integration-in-power-platform-preview/)
- Elle est réservée aux environnements de **développement** (Managed Environments). Le déploiement vers test et production passe par les Pipelines ou par un build depuis le dépôt. La liaison demande le rôle d'administrateur système — [Learn — Git integration overview](https://learn.microsoft.com/en-us/power-platform/alm/git-integration/overview) ; [Connecting to Git](https://learn.microsoft.com/en-us/power-platform/alm/git-integration/connecting-to-git)
- Statut : annoncée en preview en novembre 2024, puis déclarée **généralement disponible** par un billet Microsoft (date non visible dans les extraits) — [Blog — Git integration is generally available](https://www.microsoft.com/en-us/power-platform/blog/power-apps/git-integration-is-generally-available/)

**Retool**
- « Protect app » crée une branche avec un commit initial, puis une pull request à fusionner dans le gestionnaire de sources. Ensuite, **toute modification passe par une branche** créée depuis main. La revue se fait dans GitHub/GitLab, et Retool déploie automatiquement après fusion — [Retool — Protect apps with Source Control](https://docs.retool.com/build/apps/guides/source-control/protect-app) ; [Retool — Edit and publish protected apps](https://docs.retool.com/build/apps/guides/source-control/edit-publish)
- Par défaut, seul le propriétaire d'une branche peut y commiter. Les **collaborative branches** (plan Enterprise) l'ouvrent à plusieurs. Une même branche peut regrouper apps, modules et requêtes (multi-element branching) — [Retool — Collaborative branches](https://docs.retool.com/source-control/concepts/collaborative-branches) ; [Manage branches](https://docs.retool.com/source-control/guides/manage-branches)
- La variable `VERSION_CONTROL_LOCKED=true` interdit l'édition des éléments protégés sur l'instance de production — [Retool — Protect apps](https://docs.retool.com/docs/protected-applications)
- Fournisseurs : GitHub, GitLab, AWS CodeCommit. Retool recommande désormais son AI app builder, l'éditeur « classique » restant disponible — [Retool — Source Control quickstart](https://docs.retool.com/source-control/quickstart) ; [Use Source Control with apps](https://docs.retool.com/build/apps/guides/source-control)

**Figma**
- Branches : n'importe quel lecteur ou éditeur du fichier principal peut demander une revue ; les relecteurs approuvent ou demandent des changements. La **revue n'est pas obligatoire** pour fusionner, et un lecteur doit demander à un éditeur de fusionner — [Figma — Review branch changes](https://help.figma.com/hc/en-us/articles/5693123873687) ; [Merge branch into main file](https://help.figma.com/hc/en-us/articles/5691189138839/)
- Pas de cherry-pick : on fusionne toute la branche. Les conflits se résolvent avant la fusion (« Resolve conflicts ») — [Figma — Merge branch into main file](https://help.figma.com/hc/en-us/articles/5691189138839/)
- Une branche fusionnée est archivée avec ses commentaires et ne peut plus être restaurée. Pour annuler une fusion, on restaure une version antérieure depuis l'historique — [Figma — Branching in Figma (best practices)](https://www.figma.com/best-practices/branching-in-figma/)
- Les versions peuvent être nommées et décrites ; une version automatique est créée après 30 minutes d'inactivité (source tierce) — [Digidop (tiers)](https://www.digidop.com/blog/history-figma-how-to-restore-an-older-version)
- Retours terrain : les détails des conflits sont jugés trop pauvres pour comprendre ce qui a changé et où. Des utilisateurs demandent une granularité plus fine que le composant entier lors de la mise à jour depuis main — [Figma forum — conflicts at layer level](https://forum.figma.com/ask-the-community-7/figma-branching-how-can-we-identify-and-resolve-conflicts-at-the-layer-level-59421) ; [Figma forum — finer grained review](https://forum.figma.com/suggest-a-feature-11/branching-finer-grained-review-and-conflict-handling-when-updating-from-main-53122)

**Webflow**
- Page branching (plans Team et Enterprise) : on branche une page, puis la fusion **écrase** la page d'origine. Pour récupérer l'ancienne, il faut passer par une sauvegarde du site (backup). Le branch staging publie une branche sur un domaine de staging pour la tester — [Webflow — Page branching](https://help.webflow.com/hc/en-us/articles/33961355506195) ; [Webflow — Branch staging](https://webflow.com/updates/branch-staging) ; [Webflow API — Branches](https://developers.webflow.com/data/v2.0.0-beta/reference/enterprise/branches/overview)
- Un blog tiers affirme une récupération via un « page history » sur 30 jours, ce que contredit la documentation officielle (backups) — [pravinkumar.co (tiers)](https://www.pravinkumar.co/blog/webflow-page-branching-homepage-redesign-seo-2026) ; contredit par [Webflow help](https://help.webflow.com/hc/en-us/articles/33961355506195)

**Airtable**
- Les snapshots de base : restaurer **crée une nouvelle base** sans toucher l'existante (nouvel identifiant de base, identifiants d'enregistrements conservés, historique de révision non repris). Rétention selon le plan : 2 semaines (Free), 1 an (Team), 2 ans (Business), 3 ans (Enterprise Scale) — [Airtable — Taking and restoring snapshots](https://support.airtable.com/docs/taking-and-restoring-base-snapshots)
- L'historique de révision par enregistrement se consulte sans pouvoir être exporté — [Airtable — Record-level revision history](https://support.airtable.com/v1/docs/record-level-revision-history-overview)

### Inferences
- Pour defar, la leçon Mendix est centrale. Le studio doit faire **sa propre fusion sémantique** sur les fichiers JSON : clés stables, éléments identifiés par leur nom ou identifiant, tableaux d'éléments traités comme des ensembles indexés par clé. Il doit ensuite **relancer le validateur après chaque fusion**, car une fusion sans conflit textuel peut produire des anomalies de cohérence (renommage d'une entité d'un côté, nouvelle référence de l'autre).
- Avantage par rapport à Mendix : les fichiers defar sont du JSON texte, découpé par bloc. Les développeurs gardent un Git standard et lisible, tandis que l'analyste voit un vocabulaire traduit. Correspondance proposée :
  - commit → « enregistrer une étape » ou version nommée ;
  - branche → « brouillon » ou « espace de travail » ;
  - pull request → « demande de revue » ;
  - merge → « intégrer » ;
  - tag → « version publiée ».
  Power Platform (makers dans l'outil, développeurs dans le dépôt) et Retool (PR revues dans GitHub) illustrent ce partage des rôles.
- Le diff doit être **visuel et par vue** : entités ajoutées ou supprimées sur le diagramme, cases changées dans la matrice, transitions colorées dans le diagramme d'états, phrases de règles avant et après. Un diff JSON n'est pas lisible par un analyste. Les plaintes Figma et l'idée OutSystems (résumé des changements) montrent que l'absence d'un résumé lisible des changements est un point de douleur récurrent.
- Restaurer une version : l'approche Airtable (restaurer dans une copie, ne jamais écraser) et l'approche Figma (restaurer une version = nouvelle version) sont plus sûres qu'un retour arrière destructif. En termes Git, c'est un commit de « revert » plutôt qu'un reset.
- Le modèle Retool (une branche par modification, revue avant publication, production verrouillée) correspond bien à « l'analyste propose, un responsable valide » ; il est cependant lourd pour un analyste seul. Proposition : une branche implicite par analyste et par sujet, ouverte automatiquement à la première modification.

### Gaps
- Notion (historique de page, versions) : la recherche n'a rien renvoyé d'exploitable.
- OutSystems Developer Cloud (ODC) : modèle de versions et de fusion actuel non documenté dans les résultats ; seul O11 est couvert, en partie via un miroir non officiel.
- Mendix fin 2026 : rien de confirmé sur une éventuelle évolution vers un éditeur web collaboratif ; seul Studio Pro est couvert.
- Date exacte de disponibilité générale de l'intégration Git Power Platform non visible dans les extraits.

## 4. Collaboration : temps réel, verrous ou branches ; revue et approbation ; commentaires

### Takeaway
Pour les modèles structurés, l'état de l'art est le **co-édition temps réel par propriété** avec dernier écrivain gagnant, arbitré par un serveur central (Figma). Power Apps a suivi avec le coauthoring des canvas apps, limité à environ 10 makers. Mais ce modèle **ne garantit pas la validité du schéma ni la cohérence globale**. Les CRDT génériques (Yjs, Automerge) sont sans schéma. Les plateformes low-code d'entreprise restent majoritairement sur branches et fusion (Mendix, Retool) avec revue et approbation avant déploiement (Power Platform Pipelines).

### Cited Findings
**Temps réel**
- Figma (billet de 2019, historique mais toujours la référence) : registre « last-writer-wins » par **propriété** d'objet. Deux utilisateurs qui modifient des propriétés différentes d'un même objet voient leurs deux changements réussir ; sur la même propriété, le dernier arrivé au serveur gagne. Ce n'est pas un vrai CRDT, puisque le serveur central ordonne les événements. Figma n'a pas retenu l'OT, jugée inutile hors édition de texte — [Figma blog — How Figma's multiplayer technology works (résumé par l'auteur, Evan Wallace)](https://madebyevan.com/figma/how-figmas-multiplayer-technology-works/) ; [Liveblocks — Understanding sync engines](https://www.liveblocks.io/blog/understanding-sync-engines-how-figma-linear-and-google-docs-work) ; [Figma blog — Multiplayer editing](https://www.figma.com/blog/multiplayer-editing-in-figma/)
- Certaines sources secondaires évoquent des horloges de Lamport comme critère de départage, ce qui contredit la source primaire (ordre défini par le serveur) — [Hello Interview (secondaire)](https://www.hellointerview.com/learn/system-design/in-the-wild/figma-multiplayer) ; contredit par [madebyevan.com](https://madebyevan.com/figma/how-figmas-multiplayer-technology-works/)
- Power Apps distingue la **coprésence** (voir qui a l'app ouverte, un seul éditeur à la fois) du **coauthoring** (plusieurs makers éditent simultanément et voient les changements en direct). Le coauthoring est GA pour le Canvas designer et le Modern app designer, à activer dans les paramètres de l'app, avec jusqu'à 10 makers simultanés et des indicateurs de présence sur le canevas, la barre de commandes et l'arborescence — [Learn — Collaborate on canvas apps](https://learn.microsoft.com/en-us/power-apps/maker/canvas-apps/copresence-power-apps-studio) ; [Power Platform blog — GA coauthoring](https://microsoft.com/en-us/power-platform/blog/?p=122341) ; [Release plan 2024 wave 2](https://learn.microsoft.com/en-us/power-platform/release-plan/2024wave2/power-apps/makers-work-together-real-time-building-canvas-apps)
- Model-driven apps : les modifications faites dans d'autres concepteurs (vues, formulaires) ne sont pas synchronisées en temps réel dans le modern app designer. La collaboration temps réel reste donc partielle — [Learn — Coauthoring in model-driven apps](https://learn.microsoft.com/en-us/power-apps/maker/model-driven-apps/coauthoring)
- Notion a publié un billet sur sa gestion de l'édition concurrente par CRDT — [Notion blog — concurrent editing with CRDTs](https://www.notion.com/blog/how-notion-handles-concurrent-editing-with-crdts) *(contenu non consulté)*

**CRDT et schéma**
- Yjs est sans schéma : n'importe quel client peut ajouter des données arbitraires, que le serveur stocke et diffuse sans contrôle. Ses types partagés (Map, Array) fusionnent sans conflit et se convertissent en JSON — [Yjs (GitHub)](https://github.com/yjs/yjs/) ; [Yjs forum — Enforcing a data structure](https://discuss.yjs.dev/t/enforcing-a-data-structure/1723)
- Un brouillon de vocabulaire JSON Schema pour Automerge montre que des insertions concurrentes peuvent violer des contraintes comme `maxContains`. Il ne valide que la valeur gagnante déterministe à chaque chemin — [automerge-jsonschema spec (brouillon)](https://alexjg.github.io/automerge-jsonschema/spec)
- Côté ProseMirror, maintenir un schéma sous CRDT demande une comptabilité considérable, car la logique de fusion est liée au schéma — [ProseMirror forum — CRDTs](https://discuss.prosemirror.net/t/prosemirror-crdts/1190)
- Hex (notebooks de données) décrit une approche « pragmatique » de la collaboration en direct — [Hex blog](https://hex.tech/blog/a-pragmatic-approach-to-live-collaboration/) *(contenu non consulté)*

**Revue, approbation, verrouillage**
- Power Platform Pipelines : une étape **pre-export** retient l'export depuis le développement, une étape **pre-deployment** peut arrêter le déploiement avant l'import en cible (approbation finale). Les **delegated deployments** (GA) laissent un maker déployer sans droits élevés en production, approbation obligatoire (automatique ou manuelle, par ex. Power Automate Approvals). Les pipelines de l'hôte par défaut ne supportent pas les approbations : il faut un hôte personnalisé — [Learn — Extend pipelines](https://learn.microsoft.com/en-us/power-platform/alm/extend-pipelines) ; [Learn — Delegated deployments](https://learn.microsoft.com/power-platform/alm/delegated-deployments-setup) ; [Learn training — approval stage](https://learn.microsoft.com/en-us/training/modules/extend-pipeline/exercise-add-approval-stage-pipeline)
- Figma : demande de revue avec approbation ou demande de changements, mais revue facultative avant fusion — [Figma — Review branch changes](https://help.figma.com/hc/en-us/articles/5693123873687)
- Retool : revue dans GitHub ou GitLab, édition en production verrouillable (`VERSION_CONTROL_LOCKED`) — [Retool — Protect apps](https://docs.retool.com/docs/protected-applications)
- Mendix : la fusion peut créer des erreurs de cohérence sans conflit, et la résolution passe par Studio Pro — [Mendix — Resolving conflicts](https://docs.mendix.com/refguide/resolving-conflicts/)

### Inferences
- Pour defar, l'unité naturelle de concurrence est **l'élément** (une entité, un écran, une règle, un rôle) dans un fichier par bloc. Trois options :
  1. **Verrou doux par élément** (« Awa modifie l'entité Salle »), avec coprésence façon Power Apps : simple, compatible avec Git, sans conflit sur le même élément.
  2. **Branches par analyste** avec fusion sémantique par élément et propriété : conflit seulement si la même propriété du même élément change des deux côtés.
  3. **Co-édition temps réel** façon Figma : LWW par propriété sur un modèle normalisé côté serveur, puis sérialisation vers les fichiers JSON et commit périodique.
  L'option 3 est la plus fluide mais la plus coûteuse, et elle impose un serveur faisant autorité au-dessus de Git.
- Quelle que soit l'option, la cohérence globale (références entre fichiers) ne vient pas de la fusion. Il faut revalider le modèle après chaque fusion ou synchronisation et afficher les anomalies nouvellement introduites, en les attribuant à la fusion.
- Revue avant publication : s'inspirer de Power Platform. L'analyste soumet une « demande de publication » qui bloque si erreurs. Le relecteur (responsable métier ou développeur) voit le diff visuel, les avertissements acceptés et les règles `toImplement` en attente, puis approuve ou demande des changements.
- Commentaires sur éléments : Figma archive les commentaires d'une branche fusionnée, un défaut à éviter. Les commentaires defar devraient être ancrés sur l'identifiant stable de l'élément (fichier + clé), pas sur une branche, pour survivre aux fusions. C'est une inférence ; aucune source n'a été trouvée sur l'ancrage des commentaires dans les outils low-code.

### Gaps
- Pas de source trouvée sur un verrouillage par élément dans Mendix, OutSystems ou d'autres outils de modélisation ; sur les commentaires ancrés aux éléments dans Mendix ou OutSystems ; sur Linear et tldraw (non couverts faute de budget).
- Pas de retour d'expérience chiffré sur les conflits de fusion dans des fichiers de modèle JSON (taux, coût).
- Le billet primaire de Figma n'a pas pu être ouvert ; les constats viennent du miroir de l'auteur et de sources secondaires.

## 5. Environnements et aperçu : bac à sable, données d'exemple, « essayer avant de livrer »

### Takeaway
Les plateformes séparent nettement un environnement de développement (où Git et l'édition vivent) des environnements de test et de production alimentés par pipeline (Power Platform), avec parfois un aperçu publié par branche (Webflow branch staging) et une production verrouillée contre l'édition (Retool). Peu de sources précises ont été trouvées sur les données d'exemple.

### Cited Findings
- Power Platform : l'intégration Git est prévue pour les environnements de développement, pas pour test et production. La promotion se fait par Pipelines ou par build depuis le dépôt — [Learn — Git integration overview](https://learn.microsoft.com/en-us/power-platform/alm/git-integration/overview) ; [Learn — Pipelines](https://learn.microsoft.com/en-us/power-platform/alm/pipelines)
- Power Platform : les makers suivent les déploiements en attente et peuvent les annuler jusqu'à l'étape finale. Après un déploiement délégué, l'administrateur doit attribuer les rôles et partager les apps et flows déployés — [Learn — Extend pipelines](https://learn.microsoft.com/en-us/power-platform/alm/extend-pipelines) ; [Delegated deployments](https://learn.microsoft.com/power-platform/alm/delegated-deployments-setup)
- Webflow branch staging : une branche peut être publiée sur un domaine de staging pour être testée avant fusion — [Webflow — Branch staging](https://webflow.com/updates/branch-staging) ; [Webflow API — Branches](https://developers.webflow.com/data/v2.0.0-beta/reference/enterprise/branches/overview)
- Retool : production verrouillée contre l'édition, avec déploiement automatique à la fusion de la PR — [Retool — Protect apps](https://docs.retool.com/docs/protected-applications) ; [Edit and publish](https://docs.retool.com/build/apps/guides/source-control/edit-publish)
- Power Apps : Monitor sert à diagnostiquer les problèmes des applications en exécution (flux d'événements des sessions) — [Learn — Monitoring and testing](https://learn.microsoft.com/en-us/power-apps/guidance/coding-guidelines/monitoring-testing)

### Inferences
- Pour defar, l'aperçu le plus utile à l'analyste, avant tout générateur Jmix, est un **aperçu interprété** du modèle : wireframes navigables, formulaires liés au domaine, transitions du workflow cliquables, règles JSON Logic évaluées. Il tourne sur des **données d'exemple générées depuis le domaine** (types, listes de référence `referenceList`) et permet de **changer de rôle** pour vérifier la matrice rôles × fonctionnalités. Cette approche découle du modèle indépendant de la stack ; aucune source ne la documente telle quelle.
- Vient ensuite un aperçu par branche (façon Webflow branch staging) de l'application générée, partagé dans la demande de revue, pour que le relecteur « essaie » avant d'approuver.
- Les règles `toImplement` ne peuvent pas s'exécuter dans l'aperçu. Il faut les simuler (valeur choisie par l'analyste) et le signaler clairement, ce qui est cohérent avec l'avertissement non bloquant.

### Gaps
- Pas de source trouvée sur les données d'exemple ou de démonstration dans Mendix, OutSystems et Power Apps (génération automatique, jeux de données de test), ni sur l'aperçu dans Mendix (environnement local ou Free App, fin 2026).
- Pas de source sur la pratique des « sandbox » par branche dans les plateformes low-code d'entreprise hors Webflow et Retool.
