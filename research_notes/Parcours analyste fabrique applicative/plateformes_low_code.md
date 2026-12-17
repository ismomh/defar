# Parcours analyste dans les plateformes low-code orientées modèle (état fin 2026)

> Note de méthode : WebFetch était bloqué dans cette session (hôtes mendix.com, servicenow.com, learn.microsoft.com, arxiv.org non résolus). Toutes les constatations ci-dessous viennent des résultats de WebSearch (titres, URL et extraits résumés des pages). Les URL citées sont les pages d'origine, mais le contenu n'a pas pu être relu en entier : les détails fins (libellés exacts d'écrans, ordre précis des étapes) sont à revérifier avant d'être repris tels quels dans un document de conception. Les éléments datés d'avant 2026 sont signalés « [historique] ».

## 1. Parcours pas à pas et ordre (données d'abord, écrans d'abord, processus d'abord, modèle d'abord)

### Takeaway
Les plateformes classiques imposent un ordre **données → écrans → logique/processus → sécurité → test/déploiement** (Power Apps model-driven, ServiceNow App Engine Studio, Appian, Jmix). Depuis 2024-2026, toutes ajoutent en amont une étape **« décrire le besoin en langage naturel »** (Power Apps Plan designer, OutSystems Mentor, Mendix « Start with Maia ») qui produit un premier jet complet (exigences, modèle de données, écrans, rôles) que l'utilisateur relit et corrige avant génération : l'ordre devient **besoin → revue d'une proposition → affinage par blocs**.

### Cited Findings

**Microsoft Power Apps / Power Platform**
- Parcours officiel d'une app model-driven : modéliser les données métier, définir les processus métier, composer l'app, configurer les rôles de sécurité, partager — [Microsoft Learn, Steps to building a model-driven app](https://learn.microsoft.com/en-us/power-apps/maker/model-driven-apps/app-building-steps)
- Les tables viennent en premier : une app model-driven ne peut pas être créée sans tables Dataverse (sauf page personnalisée) ; l'interface générée suit le modèle de données — [Microsoft Learn](https://learn.microsoft.com/en-us/power-apps/maker/model-driven-apps/app-building-steps) ; [m365.fm](https://m365.fm/model-driven-apps-the-unsung-power-platform-hero)
- **Plan designer** (GA en 2025) : le maker décrit le problème métier en langage naturel et peut joindre diagrammes de processus, modèles de données ou captures d'anciennes applications ; des « agents » successifs produisent : exigences/user stories (Requirement Agent), tables (Data Agent), apps/flows/agents recommandés (Experience Agent, Solution Agent) — [Microsoft Learn, Plan designer](https://learn.microsoft.com/en-gb/power-apps/maker/plan-designer/plan-designer) ; [Release plan 2025 wave 1](https://learn.microsoft.com/power-platform/release-plan/2025wave1/power-apps/copilot-helps-plan-out-solutions-business-problems) ; [Blog Power Platform, Introducing the plan designer](https://www.microsoft.com/en-us/power-platform/blog/power-apps/introducing-the-plan-designer-in-power-apps-preview)
- Après validation du plan, génération des points de départ (canvas apps, model-driven apps, flows, agents Copilot Studio) dans une solution ; les dashboards Power BI peuvent être recommandés mais pas encore générés avec le contexte du plan (divergence entre pages Microsoft sur le périmètre) — [Microsoft Learn, Build solution](https://learn.microsoft.com/en-my/power-apps/maker/plan-designer/build-solution) ; [FAQ Plan designer](https://learn.microsoft.com/en-us/power-apps/maker/common/faq-plan-designer)
- On peut aussi créer un plan à partir d'une solution existante — [Blog Power Platform](https://www.microsoft.com/en-us/power-platform/blog/?p=132821)
- Prérequis : licence Power Apps adaptée et activation éventuelle par l'administrateur ; en préversion, les fonctions Copilot étaient désactivées par défaut — [FAQ Plan designer](https://learn.microsoft.com/en-us/power-apps/maker/common/faq-plan-designer)

**ServiceNow App Engine Studio (AES)**
- Une app AES s'articule autour de quatre zones : tables de données, experiences, logique et automatisation, rôles de sécurité ; aucune n'est obligatoire — [ServiceNow Docs, Building apps in AES](https://docs.servicenow.com/bundle/tokyo-application-development/page/build/app-engine-studio/concept/aes-app-creation.html)
- Tutoriel officiel en six étapes : 1 planifier l'application, 2 créer l'app, 3 construire le modèle de données, 4 créer les experiences, 5 ajouter logique et automatisation, 6 tester — [ServiceNow Docs, App creation tutorial](https://www.servicenow.com/docs/r/application-development/app-engine-studio/app-creation-example.html)
- En fin d'assistant, un écran récapitulatif mène au **tableau de bord de l'app** qui affiche chaque partie : Data, Experience, Logic and automation, Security — [ServiceNow Docs, Exploring AES](https://www.servicenow.com/docs/r/zurich/application-development/app-engine-studio/exploring-aes.html)
- [historique] Le **Guided Application Creator** (assistant plus ancien : enregistrements, rôles, tables, experiences) est marqué « legacy », supporté jusqu'au T1 2026 — [ServiceNow Docs, Guided Application Creator](https://www.servicenow.com/docs/r/a3E8xg0zsiQLBPKbKO15Mg/igQp2tcWMqHzXO~Spt_MjA)

**OutSystems (ODC, Mentor)**
- Création d'une app par prompt via **Mentor Web** dans l'ODC Portal (Create app > Web app > Generate with Mentor) ; affinage via **Mentor Studio** dans ODC Studio — [ODC Docs, AI development in Mentor Studio](https://success.outsystems.com/documentation/outsystems_developer_cloud/agentic_development/ai_development_in_mentor_studio/) ; [ODC Docs, Getting started](https://success.outsystems.com/documentation/outsystems_developer_cloud/getting_started/)
- Mentor propose les entités (y compris issues d'applications ou systèmes existants), les rôles, les attributs, les enregistrements et les workflows ; l'utilisateur les ajuste puis lance la génération (données, écrans, permissions, app publiée) — [Blog OutSystems, Mentor is here!](https://www.outsystems.com/blog/posts/app-dev-mentor)
- Le « App Editor » de Mentor analyse la structure et le modèle de données de l'app et propose des améliorations (description de haut niveau, source presse) — [InfoWorld](https://www.infoworld.com/article/4012931/outsystems-mentor-an-ai-powered-digital-assistant-for-the-entire-sdlc.html)
- Parcours « classique » sans IA documenté dans le tutoriel « Build a basic Web app » — [ODC Docs](https://success.outsystems.com/documentation/outsystems_developer_cloud/getting_started/build_a_basic_web_app/) (contenu non relu, voir Gaps)

**Mendix (Studio Pro 11, Maia)**
- « **Start with Maia** » : point de départ dans Studio Pro qui, à partir d'une description textuelle et d'une image ou d'un PDF facultatifs, génère une app avec modèle de domaine, pages de gestion des données (overview), données de test et page d'accueil — [Mendix Docs, Maia Make](https://docs.mendix.com/refguide/maia-make/) ; [Release notes 11.8](https://docs.mendix.com/releasenotes/studio-pro/11.8/)
- Studio Pro 11.8 regroupe Maia for Domain Model, Maia for Pages, Maia Chat, Maia Explain et Maia for Microflows dans une interface conversationnelle unique « Maia Make » ; workflows ajoutés en 11.9, navigation/menus en 11.11, files de tâches en 11.15 — [Mendix Docs, Maia Make](https://docs.mendix.com/refguide/maia-make/) ; [Blog Mendix 11.8](https://www.mendix.com/blog/mendix-release-11-8/)

**Appian**
- Création d'un record type : Build > NEW > Record Type, nom + nom pluriel (vu par les utilisateurs métier dans Tempo, listes, insights) ; source : base de données, web service ou process model, avec synchronisation possible ; si aucune source n'existe, le record type peut la générer — [Appian Docs 25.2, Create a Record Type](https://docs.appian.com/suite/help/25.2/Create_a_Record_Type.html)
- Appian génère les record actions create/update/delete et leurs interfaces à partir du modèle de données d'un record type — [Appian Docs 26.10, Configure Record Actions](https://docs.appian.com/suite/help/26.10/record-actions.html)
- **Appian Composer** aide à planifier et générer de nouvelles tables et record types — [Appian Docs 26.6, Generate Record Types](https://docs.appian.com/suite/help/26.6/generate-record-types.html)

**Jmix Studio** (outil développeur, IntelliJ)
- Entity Designer puis **View Creation Wizard** qui crée les vues à partir de modèles (accès depuis l'action Views de l'Entity Designer ou New > View) ; génère descripteur XML + contrôleur, affinés ensuite dans le View Designer — [Jmix Docs, View Creation Wizard](https://docs.jmix.io/2.x/jmix/2.2/studio/view-wizard.html)
- Les processus se créent à part, depuis le nœud BPM de la fenêtre Jmix — [Jmix Docs, Creating Process in Studio](https://docs.jmix.io/2.x/jmix/2.4/bpm/creating-process-in-studio.html)

### Inferences
- Deux familles d'ordre coexistent : l'ordre « constructeur » (données d'abord, imposé techniquement par Dataverse, AES, Appian, Jmix) et l'ordre « besoin d'abord » piloté par l'IA (Plan designer, Mentor, Start with Maia), où l'analyste valide une proposition multi-blocs avant d'entrer dans chaque éditeur. Pour defar, le manifeste + modules + fonctionnalités se prête bien à ce second ordre : une étape « description du besoin » qui produit un premier jet de `domain.json`, écrans, `roles.json`, puis revue bloc par bloc.
- Le « tableau de bord de l'app » d'AES (Data / Experience / Logic / Security) est un bon patron d'écran d'accueil d'un projet : une carte par bloc du métamodèle avec son état d'avancement.
- Le Plan designer produit des **user stories** et des **rôles utilisateurs** avant le modèle de données : c'est le seul à formaliser explicitement l'étape « besoin » comme artefact relisible, ce qui correspond au profil d'analyste de defar.

### Gaps
- Libellés exacts des écrans du Plan designer et d'AES non relus (WebFetch bloqué).
- Parcours OutSystems « Experience Builder » [historique, O11] et devenir dans ODC : rien trouvé dans les résultats ; à vérifier si Experience Builder existe encore fin 2026.
- Parcours Salesforce de bout en bout (Object Manager → Lightning App Builder → Flow) : les recherches n'ont rien remonté de structuré ; seule la partie sécurité est documentée ci-dessous.
- « Build Agent » de ServiceNow (release Zurich) : cité comme axe de la release mais rôle exact dans le parcours AES non établi — [jitendrazaa.com](https://www.jitendrazaa.com/blog/servicenow/servicenow-release-timeline-upgrade-guide-complete-2025/).

## 2. Modélisation des données par un non-développeur (diagramme, formulaires, tableur, import Excel, listes de référence)

### Takeaway
Le mode dominant n'est pas le diagramme ER mais **le formulaire/table de champs** (Dataverse table designer, AES, Appian record type), complété par un **import de tableur** qui crée la structure et les données, et désormais par la **génération depuis une description**. Le diagramme ER existe surtout comme vue de contrôle (Plan designer, Mendix domain model) plutôt que comme surface de saisie principale pour les analystes.

### Cited Findings
- Power Apps : le table designer regroupe relations, vues, règles métier, formulaires et dashboards d'une table ; le designer de business process flow est séparé — [Microsoft Learn, Model-driven designers](https://learn.microsoft.com/en-us/power-apps/maker/model-driven-apps/model-driven-designers)
- Plan designer : le Data Agent propose les tables ; on les modifie via Copilot ou dans un « data workspace » qui permet de créer des tables, définir des relations et afficher un diagramme ; le schéma complet (tables, colonnes, types, relations) est généré depuis les exigences — [Microsoft Learn, Create plan](https://learn.microsoft.com/en-us/power-apps/maker/plan-designer/create-plan) ; [Microsoft Learn Training, Plan Designer](https://learn.microsoft.com/en-us/training/modules/describe-business-value-microsoft-power-platform/9-describe-value-plan-designer)
- ServiceNow AES : les modèles d'app incluent des tables par défaut, et l'on peut importer des données existantes depuis des tableurs — [ServiceNow Docs, Create app from scratch](https://docs.servicenow.com/bundle/tokyo-application-development/page/build/app-engine-studio/task/create-app-scratch.html) ; [ServiceNow Docs, AES app creation](https://www.servicenow.com/docs/r/de-DE/application-development/app-engine-studio/aes-app-creation.html)
- OutSystems ODC : bootstrap d'une entité depuis un fichier Excel (ODC Studio > onglet Data > clic droit sur l'entité > Advanced > « Create Action to Bootstrap data from an Excel… ») ; la doc recommande de décrire l'entité dans Mentor Studio et de vérifier que noms de feuille et d'en-têtes correspondent — [ODC Docs, Bootstrap an Entity Using an Excel File](https://success.outsystems.com/documentation/outsystems_developer_cloud/building_apps/data_management/data_modeling/bootstrap_an_entity_using_an_excel_file/)
- Mendix : Maia Make crée entités et associations à partir d'une description en langage clair de la structure de données — [Blog Mendix 11.8](https://www.mendix.com/blog/mendix-release-11-8/) ; [Mendix Docs, Maia for Domain Model](https://docs.mendix.com/refguide/maia-for-domain-model/)
- Appian : assistant « NEW > Record Type » qui part de tables/vues d'une source connectée, puis étapes de revue des record types, revue de la sécurité, génération — [Appian Docs 26.6](https://docs.appian.com/suite/help/26.6/generate-record-types.html) ; pour un web service, l'assistant « Create Record Data Source » suggère les types de champs d'après les données sources (synchro par lots de 1 000 lignes par défaut) — [Appian Docs 26.9](https://docs.appian.com/suite/help/26.9/configure-record-data-source.html)
- Jmix : Entity Designer (outil développeur) ; aucun diagramme reliant modèle de données et processus n'a été trouvé — [Jmix Docs, Studio Features](https://docs.jmix.io/jmix/studio/studio-features.html)

### Inferences
- L'import de tableur et la génération depuis description sont les deux « rampes d'accès » communes : pour un analyste, partir d'un fichier Excel existant (listes de salles, d'agents) et en déduire entités + `referenceList` est un parcours à prévoir dans le studio defar.
- Le diagramme est plutôt un moyen de **vérifier** les relations qu'un moyen de les saisir ; un studio defar pourrait offrir une saisie par formulaire (entité → attributs → relations) et un diagramme en lecture/navigation.
- Les « review » explicites (Appian : revue des record types puis de la sécurité avant génération) rejoignent la validation bloquante de defar : l'analyste voit les anomalies avant de « générer ».

### Gaps
- Pas de source trouvée sur la façon dont chaque plateforme présente les **listes de référence / choice lists** (ex. Dataverse choices, ServiceNow choice lists, Salesforce picklists / global value sets) aux non-développeurs.
- Salesforce Schema Builder (diagramme ER éditable) : aucune information à jour trouvée (statut fin 2026 inconnu).
- [historique] Le modèle de domaine simplifié de l'ancien Mendix Studio (navigateur) : non documenté dans les résultats.

## 3. Présentation des permissions (matrice rôles × apps/fonctionnalités, sécurité par champ)

### Takeaway
Aucune des plateformes trouvées ne présente nativement une **matrice unique rôles × fonctionnalités** pour le citoyen développeur : la sécurité est éclatée en couches (accès à l'app, privilèges par table/objet, sécurité par champ, accès par enregistrement), souvent configurées dans des écrans d'administration différents et parfois réservées à un administrateur. Les outils simplifiés (AES) réduisent cela à une liste de rôles avec admin/user par défaut.

### Cited Findings
- AES fournit par défaut les rôles admin et user ; on en ajoute via « Add a role » (nom + description) ; les rôles contrôlent qui accède à l'app — [ServiceNow Docs, Building apps in AES](https://www.servicenow.com/docs/r/guL1zqmJkV9eywMq_6qu~w/2B2ZXtP0ffeOHzcX3fonvg)
- Power Apps : deux couches — un rôle de sécurité affecté à l'app elle-même (sinon la tuile n'apparaît pas et les URL directes échouent) **et** les privilèges par table ; System Administrator et System Customizer accèdent à toutes les apps — [Open Exam Prep, PL-200](https://open-exam-prep.com/study-guides/azure-pl-200/ch4-model-driven-apps/model-driven-design-sitemap) ; [Microsoft Learn, Share a model-driven app](https://learn.microsoft.com/en-us/power-apps/maker/model-driven-apps/share-model-driven-app)
- Les rôles doivent être configurés avant d'être affectés au moment du partage ; les makers au rôle Environment Maker ne peuvent pas gérer les tables Dataverse et les privilèges des tables personnalisées nécessitent souvent un administrateur — [Microsoft Learn, App building steps](https://learn.microsoft.com/en-us/power-apps/maker/model-driven-apps/app-building-steps) ; [Microsoft Learn, Security roles](https://learn.microsoft.com/en-us/power-platform/admin/database-security)
- Salesforce : permission sets et profils contrôlent l'accès aux objets et aux champs, les rôles contrôlent l'accès aux enregistrements ; Salesforce recommande de gérer la sécurité par champ (FLS) via permission sets plutôt que profils, réglable dès la création du champ (option « Field-Level Security for Permission Sets during Field Creation ») — [Salesforce Help, Control Who Sees What](https://help.salesforce.com/s/articleView?language=en_US&id=platform.security_data_access.htm&type=5) ; [Salesforce Help, FLS on permission sets](https://help.salesforce.com/s/articleView?language=en_US&id=platform.users_fields_fls_permsets.htm&type=5) ; [Release notes](https://help.salesforce.com/s/articleView?language=en_US&id=release-notes.rn_permissions_field_security_perm_set.htm&release=244&type=5)
- Un flow Salesforce exécuté en contexte utilisateur applique les permissions de l'utilisateur, mais un flow appelé depuis Apex ignore toujours les permissions objet et champ — [Salesforce Help, Flow Run Context](https://help.salesforce.com/s/articleView?id=platform.flow_distribute_context.htm&language=en_US&type=5)
- Une idée Salesforce demande une FLS conditionnelle (« criteria based ») — signe que la FLS statique ne couvre pas tous les besoins métier — [Salesforce IdeaExchange](https://ideas.salesforce.com/s/idea/a0B8W00000Gdb9SUAR/criteria-based-field-level-security)
- Appian : l'assistant de génération de record types inclut une étape « review security » — [Appian Docs 26.6](https://docs.appian.com/suite/help/26.6/generate-record-types.html)
- OutSystems Mentor génère les permissions/rôles en même temps que les données et écrans — [Blog OutSystems](https://www.outsystems.com/blog/posts/app-dev-mentor)

### Inferences
- La décision defar « accès aux fonctionnalités déclaré uniquement dans `roles.json` » permet une vraie **matrice rôles × fonctionnalités** en un seul écran, ce que les plateformes étudiées n'offrent pas directement au citoyen développeur : c'est un différenciateur plausible, à condition de garder les détails (champ, enregistrement) dans des vues secondaires.
- Le piège Power Apps (rôle sur l'app + privilèges table, sinon l'app est invisible) illustre le coût cognitif de couches multiples ; le validateur defar pourrait signaler « fonctionnalité sans rôle » comme anomalie lisible.

### Gaps
- Pas de source sur l'écran de sécurité de Mendix (module roles / user roles) ni sur son ergonomie pour non-développeurs.
- Pas d'étude d'usage sur la compréhension des matrices de permissions par des analystes.

## 4. Conception des workflows / approbations (BPMN, diagramme d'états, flow builder) et accessibilité

### Takeaway
Les plateformes séparent généralement : (a) un **guide d'étapes** simple pour l'utilisateur final (business process flow Dataverse), (b) un **flow builder** séquentiel pour l'automatisation et les approbations (Salesforce Flow, ServiceNow Flow Designer, Power Automate), (c) un **BPMN** complet pour les processus longs (Jmix BPM, Appian process modeler). Les approbations migrent vers les flow builders (Salesforce Flow Approvals), avec des limites fonctionnelles par rapport aux anciens circuits. L'IA (Maia for Workflows, Mentor) commence à générer ces processus depuis du texte.

### Cited Findings
- Power Apps : les business process flows guident l'utilisateur à travers les étapes d'un processus ; configurés dans un designer dédié, pas dans l'app — [Microsoft Learn, App building steps](https://learn.microsoft.com/en-us/power-apps/maker/model-driven-apps/app-building-steps) ; [Microsoft Learn, Model-driven designers](https://learn.microsoft.com/en-us/power-apps/maker/model-driven-apps/model-driven-designers)
- Salesforce : Flow Approval Processes (Flow Approval Orchestration) présentés depuis Spring '25 comme alternative moderne aux « Classic Approval Processes » ; aucune date de retrait officielle des approbations classiques n'a été trouvée (sources en désaccord : certains blogs annoncent un retrait) — [CLD Partners](https://www.cldpartners.com/approval-processes-chronicle-of-a-death-foretold/) ; [Salesforce Break](https://salesforcebreak.com/2025/08/12/why-is-everyone-talking-about-salesforce-flow-approvals/) ; contredit par [BOTECH](https://botechllc.org/blog/salesforce-new-flow-approval-processes)
- Limites rapportées des Flow Approvals : le soumetteur ne peut pas choisir manuellement l'approbateur suivant ; les rapports construits sur les objets d'approbation classiques n'affichent pas les approbations Flow — [CLD Partners](https://www.cldpartners.com/approval-processes-chronicle-of-a-death-foretold/) ; [Valintry360](https://valintry360.com/blogs/salesforce-approval-processes-in-flow/)
- [historique, 2021] Salesforce a convergé Workflow Rules et Process Builder vers Flow (un seul outil d'automatisation) et disait alors que Flow Orchestration ne remplaçait pas encore toutes les capacités des approval processes — [Salesforce Admins blog](https://admin.salesforce.com/blog/2021/go-with-the-flow-whats-happening-with-workflow-rules-and-process-builder)
- Mendix : Maia for Workflows génère des workflows depuis des prompts texte et image (Studio Pro 11.0) ; un « Workflow Recommender » suggère l'activité suivante dans l'éditeur ; workflows dans Maia Make depuis 11.9 — [Mendix Docs, Maia](https://docs.mendix.com/refguide/mendix-ai-assistance/) ; [Release notes 11.0](https://docs.mendix.com/releasenotes/studio-pro/11.0/) ; [Maia Make](https://docs.mendix.com/refguide/maia-make/)
- Jmix : designer BPMN 2.0 basé sur bpmn-js dans Studio ; assistant de formulaires pour tâches utilisateur et événements de début, y compris « process form for entity instance » qui affiche les attributs d'une entité comme une vue détail (formulaires de début + entités au lieu de variables depuis Jmix 2.2) ; Entity Data Task pour créer/modifier/charger des entités ; modeler web à l'exécution avec import/export `.bpmn20.xml` — [Jmix Docs, Creating Process in Studio](https://docs.jmix.io/2.x/jmix/2.4/bpm/creating-process-in-studio.html) ; [Jmix Docs, Jmix View Process Forms](https://docs.jmix.io/2.x/jmix/2.4/bpm/bpmn/jmix-view-forms.html) ; [What's New 2.2](https://docs.jmix.io/2.x/jmix/2.2/whats-new/index.html) ; [Jmix Docs, Modeler](https://docs.jmix.io/jmix/bpm/menu-views/modeler-web.html)
- Appian : un record type peut avoir un process model comme source de données — [Appian Docs 25.2](https://docs.appian.com/suite/help/25.2/Create_a_Record_Type.html)
- ServiceNow AES : zone « Logic and automation » distincte dans le parcours — [ServiceNow Docs, AES app creation](https://docs.servicenow.com/bundle/tokyo-application-development/page/build/app-engine-studio/concept/aes-app-creation.html)

### Inferences
- Le choix defar d'un **workflow à états** (type fourni par `business-lifecycle`) se rapproche du « business process flow » Dataverse (étapes visibles par l'utilisateur) plus que du BPMN ; c'est la forme la plus lisible pour un analyste, le BPMN complet restant côté développeur (cohérent avec la cible Jmix BPM pour la génération).
- Les limites des Flow Approvals (choix de l'approbateur, reporting) montrent que les circuits d'approbation ont des besoins propres (désignation de l'approbateur, historique) qu'un flow builder générique couvre mal : à modéliser explicitement dans le type `workflow` (approbateur par règle `rh-socle:managerOf`, `roleMembers`, etc.).

### Gaps
- Aucune étude trouvée mesurant l'accessibilité du BPMN vs diagramme d'états vs flow builder pour des utilisateurs métier.
- Appian process modeler et ServiceNow Flow Designer / Playbooks : pas de détail ergonomique remonté.

## 5. Outil simplifié séparé pour « utilisateur métier » : succès ou échec ? (problème des deux outils / deux personas)

### Takeaway
Le cas le mieux documenté est un **échec assumé** : Mendix a fusionné son IDE no-code navigateur (Mendix Studio) dans Studio Pro avec Mendix 10 (2023), en invoquant un socle technique commun, les données d'usage et la simplification du choix pour les équipes. ServiceNow, à l'inverse, maintient en 2025-2026 deux environnements (App Engine Studio pour citoyens, ServiceNow Studio pour pros) et a retiré son ancien assistant guidé. La tendance 2024-2026 remplace l'« outil simplifié » par **une génération IA en amont d'un outil unique**.

### Cited Findings
- [historique, 2023] Mendix : 9.20 est la dernière version mineure où Studio et Studio Pro fonctionnent ensemble ; l'IDE fusionné arrive avec Mendix 10 — [Blog Mendix, Coming in 2023: The Merging of Studio and Studio Pro](https://www.mendix.com/blog/coming-in-2023-the-merging-of-studio-and-studio-pro/) ; [Mendix Docs, Release notes 10.0](https://docs.mendix.com/releasenotes/studio-pro/10.0) ; [Upgrading from 9 to 10](https://docs.mendix.com/refguide/upgrading-from-9-to-10)
- Raisons avancées par Mendix : les deux IDE reposaient déjà sur le même langage de modélisation et le même dépôt de modèle ; revue des retours clients, analytics et tendances d'usage ; décision de réunir no-code et low-code en un seul IDE pour servir les grandes entreprises ; les équipes n'ont plus à choisir entre Studio et Studio Pro ; les apps Studio continuent de fonctionner (maintenance en 9.20 ou migration en 10) — [Blog Mendix](https://www.mendix.com/blog/coming-in-2023-the-merging-of-studio-and-studio-pro/) ; [studio.mendix.com](https://studio.mendix.com/)
- ServiceNow : « ServiceNow Studio » présenté comme successeur de l'ancien Studio et comme expérience de développement unifiée (Yokohama) ; App Engine Studio apparaît encore séparément dans les notes de version Zurich — [ServiceNow Community, What's new Yokohama](https://www.servicenow.com/community/app-engine-blog/what-s-new-for-app-development-in-the-yokohama-release/ba-p/3162800) ; [Zurich Release Notes](https://downloads.docs.servicenow.com/pdf/enus/servicenow-zurich-release-notes-enus.pdf) ; [ServiceNow Community, curmudgeon's guide](https://www.servicenow.com/community/servicenow-ai-platform-blog/a-curmudgeon-s-guide-to-switching-to-servicenow-studio-the-new/ba-p/3222237)
- Répartition par persona selon la communauté : citoyens → Creator Studio / App Engine Studio, pros → ServiceNow Studio / IDE + SDK ; la confusion entre « Studio », « ServiceNow Studio », AES et UI Builder revient dans les forums — [ServiceNow Community, différence Studio/AES/UI Builder](https://www.servicenow.com/community/developer-forum/can-anyone-please-tell-what-is-difference-between-studio/td-p/3519099) ; [ServiceNow Community, Servicenow Studio](https://www.servicenow.com/community/developer-forum/servicenow-studio/td-p/3383125)
- Signalement communautaire d'AES ne fonctionnant pas sur des instances de développement personnelles (PDI) Yokohama/Zurich — [ServiceNow Community](https://www.servicenow.com/community/instance-help-forum/app-engine-studio-is-not-working-in-pdis-yokohama-and-zurich/m-p/3371940)
- Salesforce : convergence de Workflow Rules + Process Builder vers Flow (un seul outil) [historique, 2021] — [Salesforce Admins blog](https://admin.salesforce.com/blog/2021/go-with-the-flow-whats-happening-with-workflow-rules-and-process-builder)
- Power Apps : séparation persistante model-driven (UI générée depuis les données) vs canvas (UI libre) ; le Plan designer recommande l'un ou l'autre et peut générer les deux depuis un même plan — [Microsoft Learn, Plan designer](https://learn.microsoft.com/en-gb/power-apps/maker/plan-designer/plan-designer) ; [Officepro Consulting, When to use model-driven](https://officeproconsulting.com.au/model-driven-apps-power-apps/)
- Gartner (résumé, avril 2025) : peu de citoyens développeurs savent utiliser efficacement et sûrement les outils low-code — [Gartner, How to Support and Govern Low-Code Applications for Citizen Development](https://www.gartner.com/en/documents/6370411)
- Modèle de gouvernance par zones attribué à Gartner : zones « vertes » (citoyens autonomes sur workflows/automatisation), « jaunes » (citoyens + développeurs pros), « rouges » (IT seul) — [CIO.com, 8 tips for managing low-code citizen developers](https://www.cio.com/article/189651/8-tips-for-managing-low-code-citizen-developers.html) (article ancien, environ 5 ans)

### Inferences
- L'argument décisif de Mendix est le **même modèle sous-jacent** : séparer l'outil ne se justifie pas si le modèle est commun, et deux outils créent des allers-retours et un choix d'outil inutile. Pour defar, cela plaide pour **un seul jeu de métadonnées** (déjà acquis) et un studio qui expose des **vues progressives** (analyste) plutôt qu'un second outil, le développeur intervenant sur les mêmes fichiers (`toImplement`, règles JS).
- La confusion ServiceNow (noms d'outils proches, frontières floues) montre le coût d'avoir plusieurs « studios » ; si defar a un studio analyste et un poste développeur, la frontière doit être nette et nommée par la tâche, pas par le niveau de compétence.
- Le passage de relais citoyen → développeur (zones « jaunes ») correspond exactement aux règles `toImplement` de defar : rendre cet état visible (liste des éléments à implémenter) est le point de couture entre personas.

### Gaps
- Pas de chiffres d'adoption publics de Mendix Studio avant son retrait, ni d'analyse indépendante de l'échec.
- [historique] OutSystems Experience Builder / App Editor (O11) : aucun résultat sur leur retrait ou leur remplacement par Mentor.
- Statut officiel d'App Engine Studio fin 2026 (déprécié ou non) non établi ; sources en conflit sur « Studio » vs « ServiceNow Studio ».

## 6. Modèles et points de départ (templates d'apps et d'écrans)

### Takeaway
Les points de départ sont de trois types : **modèles d'application** avec tables pré-remplies (AES), **assistants d'écran par modèle** (Jmix View Creation Wizard ; génération des record actions et interfaces chez Appian ; pages overview générées par Mendix), et désormais **prompt / document / capture** (Plan designer, Mentor, Start with Maia). Les gabarits d'écran récurrents sont liste/overview, formulaire de création/édition et formulaire de tâche de processus.

### Cited Findings
- AES : les modèles d'app incluent des tables par défaut ; types d'experience disponibles : workspaces configurables, portails, catalog items, mobile — [ServiceNow Docs, Exploring AES](https://www.servicenow.com/docs/r/zurich/application-development/app-engine-studio/exploring-aes.html) ; [ServiceNow Docs, Building apps in AES](https://www.servicenow.com/docs/r/vAF6lp8vm2~kKTU5ernM8g/pqaRavIEctxiBYOMLfH30A)
- Jmix : View Creation Wizard à partir de modèles de vues ; formulaires de processus générés depuis une entité — [Jmix Docs, View Creation Wizard](https://docs.jmix.io/2.x/jmix/2.2/studio/view-wizard.html) ; [Jmix Docs, Jmix View forms](https://docs.jmix.io/jmix/bpm/bpmn/jmix-view-forms.html)
- Appian : interfaces de création/modification générées depuis le modèle de données avec une section ou une étape d'assistant par record type inclus — [Appian Docs 25.4, Configure Record Actions](https://docs.appian.com/suite/help/25.4/record-actions.html)
- Mendix : Start with Maia génère pages overview de gestion des données, données de test et page d'accueil ; Maia for Pages génère des pages overview depuis une description — [Mendix Docs, Maia Make](https://docs.mendix.com/refguide/maia-make/) ; [Release notes 11.8](https://docs.mendix.com/releasenotes/studio-pro/11.8/)
- Plan designer : peut partir de diagrammes de processus, de modèles de données ou de captures d'écran d'anciennes applications — [Microsoft Learn, Create plan](https://learn.microsoft.com/en-us/power-apps/maker/plan-designer/create-plan)
- Mendix accepte une image ou un PDF en entrée de Start with Maia — [Mendix Docs, Maia Make](https://docs.mendix.com/refguide/maia-make/)

### Inferences
- La **génération de données de test** (Mendix) et l'aperçu immédiat sont des accélérateurs de compréhension pour l'analyste : voir l'écran rempli valide le modèle mieux qu'un schéma.
- Pour defar (écrans au format wf), un jeu de gabarits « liste / formulaire / maître-détail / tâche de workflow » générés depuis une entité du domaine reproduirait le patron Jmix/Appian ; l'analyste ajuste ensuite le wireframe.
- Accepter en entrée une capture ou un fichier de l'outil existant (Excel, ancien écran) est devenu standard chez les grands éditeurs.

### Gaps
- Pas de liste officielle trouvée des gabarits d'écran (dashboard, wizard, calendrier, master-detail) par plateforme ; à vérifier dans les docs Mendix (page templates) et OutSystems (screen templates / accelerators).

## 7. Points de douleur rapportés par les citoyens développeurs (forums, analystes, études)

### Takeaway
Les études empiriques (Stack Overflow, Reddit) montrent que la difficulté principale est la **personnalisation au-delà de ce que l'outil prévoit** (≈40 % des questions), puis les phases de développement, le test automatisé et l'intégration ; Gartner note que peu de citoyens développeurs utilisent ces outils efficacement et sûrement ; la **maintenance** des applications créées par des citoyens reste un angle mort de gouvernance.

### Cited Findings
- Alamin et al. (MSR 2021) : environ 4 600 posts Stack Overflow sur neuf plateformes ; la personnalisation est la plus grande catégorie (~40 % des questions) ; la plupart des questions portent sur la phase de développement ; le test automatisé est une autre difficulté — [IEEE Xplore](https://ieeexplore.ieee.org/document/9463132) ; [arXiv 2103.11429](https://arxiv.org/pdf/2103.11429)
- Alamin et al. (Empirical Software Engineering, 2022) : ~33,7 k posts sur 38 plateformes, modélisation de sujets rattachés aux phases agiles — [Springer](https://link.springer.com/article/10.1007/s10664-022-10244-0)
- Luo et al. (ESEM 2021) : analyse Stack Overflow + Reddit des caractéristiques et défis du low-code du point de vue des praticiens ; prémisse : ces plateformes permettent à des profils métier sans expérience de code de créer des applications — [arXiv 2107.07482](https://arxiv.org/pdf/2107.07482)
- Étude sur l'adoption et les barrières des plateformes low-code (discussions développeurs) — [arXiv 2209.00844](https://arxiv.org/pdf/2209.00844) ; synthèse IEEE Computer Society — [computer.org](https://www.computer.org/publications/tech-news/research/survey-of-low-code-challenges/)
- MIS Quarterly Executive (étude de cas « EnergyCo », équipes fusion) : des citoyens développeurs ne se sentaient pas responsables de la maintenance de leurs solutions et se reposaient sur des « low-code champions » quand ils manquaient d'idées d'amélioration ; l'étude distingue citoyens et experts plateforme, aux besoins de connaissance différents — [MISQE, Making Citizen Development Work Across Low-Code Maturity Levels](https://aisel.aisnet.org/cgi/viewcontent.cgi?article=1661&context=misqe) ; [MISQE vol. 23 n° 3](https://alexandria.unisg.ch/server/api/core/bitstreams/a7709e15-e952-4379-9143-6c0fc4afe8d0/content)
- Gartner (2025) : peu de citoyens développeurs utilisent efficacement et sûrement les outils low-code — [Gartner](https://www.gartner.com/en/documents/6370411)
- Power Apps : les makers « Environment Maker » ne peuvent pas gérer les tables Dataverse ; les privilèges des tables personnalisées requièrent souvent un administrateur (dépendance à l'IT dès la sécurité) — [Microsoft Learn, Security roles](https://learn.microsoft.com/en-us/power-platform/admin/database-security)
- Chiffres de marché souvent repris (75 % des nouvelles apps en low-code d'ici 2026, 80 % d'utilisateurs hors IT) : relayés par des vendeurs, incohérents entre sources (la prévision « 75 % » est aussi attribuée à 2024) — à ne pas reprendre sans la source Gartner primaire — [Kissflow](https://kissflow.com/low-code/gartners-magic-quadrant-about-low-code-vs-no-code-2025/) ; contredit par [KPMG / Compact](https://www.compact.nl/pdf/C-2022-4-Kumar.pdf)

### Inferences
- La douleur n° 1 (personnalisation hors cadre) valide l'approche defar : prévoir une sortie explicite (`toImplement`, règles JS, points d'extension) plutôt que de bloquer l'analyste ; le studio doit rendre cette sortie naturelle (« décrire ce que la règle doit faire ») au lieu de la vivre comme un échec.
- La faiblesse « test » suggère de fournir à l'analyste un moyen de vérifier son modèle sans coder : validation globale lisible (déjà dans defar), aperçu avec données de test, simulation de workflow.
- Le problème de maintenance/propriété (MISQE) plaide pour que le studio affiche clairement qui possède quoi (analyste vs développeur) et l'état de chaque élément.

### Gaps
- Pas d'étude académique trouvée ciblant spécifiquement des **analystes métier** (et non des développeurs) dans des plateformes model-driven ; les études Stack Overflow captent surtout des profils techniques.
- Rapports Gartner/Forrester (Magic Quadrant / Wave 2025-2026) : seuls des résumés ou des reprises de vendeurs accessibles ; aucune donnée d'usabilité primaire.
- Aucune étude trouvée évaluant l'effet des assistants IA (Plan designer, Mentor, Maia) sur la réussite des non-développeurs ; affirmations des éditeurs uniquement.
