# defar — Charte des principes architecturaux

> **Version :** 1.0 — 15 décembre 2026  
> **Statut :** principes fondateurs validés par le porteur du projet lors de la revue conceptuelle ; intégration au dépôt et vérification de l'existant à effectuer.  
> **Périmètre :** conception, exécution, intégration, livraison, exploitation et évolution de defar.  
> **Devise :** « éclairée sur le modèle, éteinte sur le code ».

## 1. Rôle de la charte

La vision produit décrit ce que defar ambitionne de devenir. La charte définit ce qu'il ne doit pas sacrifier pour y parvenir. Les recommandations et la feuille de route décrivent les actions à étudier et à réaliser progressivement.

Defar est une plateforme ouverte d'industrialisation des applications de gestion internes, fondée sur des modèles exécutables, une maîtrise humaine de la conception, des applications autonomes, des contrats d'intégration explicites et des preuves de vérification.

La présente charte s'applique aux décisions d'architecture, au métamodèle, aux moteurs, au Studio, aux modules, aux extensions et aux contrats de l'écosystème. Elle constitue une référence pour les contributeurs humains et les agents de développement. Elle ne signifie pas que toutes les capacités évoquées sont déjà disponibles ni qu'elles doivent être réalisées immédiatement.

Les sept piliers actuels — Studio, Runtime, Catalog, Workspace, Assurance, Analytics et Delivery — représentent des domaines de capacités évolutifs, et non sept services ou produits imposés.

## 2. Fondation A — Primauté du modèle

### P-01 — Le modèle est la source de vérité

Le modèle est la description canonique du comportement applicatif déclaré : domaine, fonctionnalités, écrans, règles, habilitations, workflows, intégrations et exigences. Aucune logique métier cachée ne doit contredire le modèle. Les extensions spécifiques sont explicitement déclarées, contractuelles et vérifiables. Les données métier et les paramètres modifiables en service demeurent distincts du modèle ; leurs effets autorisés sont définis par celui-ci.

**Contrôle :** une application peut être comprise à partir de son modèle et des contrats des extensions déclarées ; les comportements non modélisés ou non vérifiés sont identifiables.

### P-02 — Exécuter le modèle plutôt que générer du code applicatif

Un runtime générique exécute les modèles. Defar ne génère pas systématiquement une nouvelle base de code métier à maintenir pour chaque application. La préparation et l'optimisation du modèle, la construction de SQL, les artefacts de livraison, les configurations techniques et la documentation restent compatibles avec ce principe. Les extensions spécifiques sont admises dans le cadre de P-19.

**Contrôle :** un changement déclaratif ordinaire est exécuté par le socle sans nécessiter la maintenance d'un nouveau code métier généré.

### P-03 — La sémantique du modèle est indépendante des technologies

La signification des concepts et règles métier ne dépend pas des particularités d'un langage, d'un framework ou d'une base de données. Les moteurs déclarent leurs capacités et refusent explicitement les sémantiques non prises en charge. La portabilité sémantique n'impose pas de maintenir plusieurs moteurs simultanément ni d'assurer une équivalence non fonctionnelle automatique.

**Contrôle :** contrats sémantiques documentés, vecteurs de conformité et scénarios communs pour les cibles actives.

### P-04 — Les modèles sont ouverts, versionnables et portables

Le projet applicatif doit rester intégralement exportable, lisible, documenté, historisé et validable indépendamment du Studio. Une installation compatible doit pouvoir le réimporter avec ses dépendances déclarées. Le Studio centralisé ne doit pas enfermer le modèle dans un stockage propriétaire inaccessible. Les modes locaux et la réversibilité sont préservés.

**Contrôle :** export, validation et réimportation d'un projet représentatif, sans perte sémantique ni dépendance cachée.

## 3. Fondation B — Maîtrise humaine et autonomie de l'analyste

### P-05 — L'IA propose, l'humain décide

L'IA analyse, explique et prépare des propositions. Elle ne confirme pas seule ses hypothèses métier, n'approuve pas ses propres modifications engageantes, ne contourne ni le validateur ni les habilitations, n'élargit pas silencieusement le périmètre d'une demande et n'autorise pas de sa propre initiative une mise en production. Les décisions et leur périmètre sont explicites et traçables.

**Contrôle :** permissions des outils et de l'assistant, revue des propositions, tests de refus des actions non autorisées et historique des décisions humaines.

### P-06 — L'IA est une capacité, jamais une dépendance fondamentale

Le socle et les fonctions métier déterministes ne dépendent pas d'un fournisseur d'IA particulier. La conception manuelle demeure possible pour les capacités prises en charge. Les fonctionnalités IA intégrées aux applications sont facultatives, déclarées et gouvernées ; leur indisponibilité fait l'objet d'un comportement explicite. Le changement de fournisseur ne doit pas imposer une réécriture du modèle.

**Contrôle :** fonctionnement des opérations déterministes et de l'édition manuelle lorsque l'assistant est indisponible ; dépendances IA optionnelles identifiées.

### P-07 — La plateforme absorbe la complexité technique

L'analyste-concepteur travaille principalement avec des concepts métier, sans être obligé de maîtriser le code, SQL, Git, les conteneurs ou l'infrastructure. La cible institutionnelle privilégie une expérience Web, collaborative, avec édition directe, assistance IA et vérification continue. Les détails techniques restent disponibles aux personnes habilitées. L'interface expose progressivement la complexité selon le besoin et le rôle.

**Contrôle :** parcours utilisateurs représentatifs accomplis sans manipulation technique imposée ; compréhension des décisions et de leurs conséquences évaluée auprès d'analystes.

## 4. Fondation C — Autonomie et ouverture

### P-08 — Chaque application est une unité autonome

Chaque application defar possède son modèle, ses versions, sa base de données dédiée, ses habilitations, ses processus, ses contrats publics et son cycle de livraison. Elle peut évoluer et être déployée sans mise à jour simultanée du parc. Des infrastructures physiques peuvent être mutualisées sans supprimer l'isolation logique, les permissions et les responsabilités propres à chaque application.

**Contrôle :** déploiement et évolution indépendante de deux applications, isolation effective de leurs bases et absence de mise à niveau globale implicite.

### P-09 — Une donnée métier possède une source de vérité désignée

Une autorité métier est désignée pour chaque donnée ou référentiel partagé. Les autres applications utilisent des références stables, des API, des événements ou des projections gouvernées, sans accès opérationnel direct aux tables internes d'une autre application. Les copies historiques, caches et données analytiques autorisées ont une finalité, une provenance et une politique de fraîcheur explicites ; elles ne deviennent pas des sources concurrentes non maîtrisées.

**Contrôle :** propriété des données et contrats documentés, tests d'isolation et de synchronisation, gestion des changements de rattachement et des références historiques.

### P-10 — L'interopérabilité repose sur des contrats publics

Les échanges reposent sur des contrats documentés, explicites, versionnés, sécurisés et indépendants des technologies internes. Une application non-defar peut rejoindre Workspace, exposer ou consommer des capacités métier et publier des données analytiques en respectant les contrats utiles, directement ou par adaptateur. Aucun format de modèle interne defar ne lui est imposé.

**Contrôle :** conformité des fournisseurs et consommateurs, compatibilité des versions et, lorsque la capacité existe, intégration d'une application indépendante de defar.

### P-11 — Les services transverses ne sont pas des dépendances systématiques

L'indisponibilité du Studio, de Delivery, de Workspace, d'Analytics, du catalogue de conception ou de l'assistant IA ne doit pas interrompre les applications qui n'en dépendent pas fonctionnellement. L'accès direct aux applications demeure possible indépendamment du portail. Les dépendances réellement nécessaires, notamment l'IAM et les services métier consommés, sont explicites et traitées selon leur criticité ; aucun mécanisme de continuité ne doit affaiblir les autorisations.

**Contrôle :** tests de dégradation et d'indisponibilité, inventaire des dépendances et comportement attendu par application.

### P-12 — Toute application livrée reste déployable indépendamment

Une livraison fournit des artefacts portables, leurs prérequis, configurations et instructions de déploiement. Aucun orchestrateur particulier ni adoption obligatoire des services transverses n'est imposé. L'automatisation du déploiement est facultative et gouvernée ; elle complète la livraison autonome sans la remplacer.

**Contrôle :** déploiement d'une livraison sur un profil autonome documenté, sans Studio ni service de déploiement central obligatoire.

## 5. Fondation D — Sécurité et confiance

### P-13 — La sécurité est native, mutualisée dans ses mécanismes et appliquée localement

Les mécanismes communs d'authentification, d'autorisation et de cloisonnement sont fournis par le socle. Chaque application applique effectivement ses politiques côté serveur : moindre privilège, refus par défaut, droits par opération et attribut lorsque définis, portées organisationnelles, géographiques et métier, restrictions obligatoires non contournables. L'affichage n'est pas une frontière de sécurité. Les API, intégrations, extensions, agrégats, exports et traitements de fond respectent les mêmes exigences applicables.

**Contrôle :** tests négatifs, appels directs, vérification de la composition des rôles et portées, révocation, contrôles sur toutes les voies d'accès et sur les données analytiques concernées.

### P-14 — La séparation des responsabilités et des environnements est préservée

Concevoir, vérifier, approuver et déployer sont des responsabilités distinctes. Leur répartition dépend de l'organisation et de la criticité, mais leurs actes restent identifiables et contrôlés. Simulation, test, recette et production sont isolés lorsqu'ils sont utilisés, y compris les données, identités techniques, secrets et intégrations. Une modification dans le Studio ne change jamais implicitement une application en production.

**Contrôle :** habilitations et approbations par environnement, tests de séparation des accès et impossibilité de promouvoir une livraison sans satisfaire les contrôles requis.

### P-15 — La traçabilité est native et proportionnée

Les actions et décisions significatives sont explicables et retraçables : modifications du modèle, interventions IA, décisions humaines, habilitations, opérations sensibles, déploiements et incidents. Les garanties et durées de conservation sont adaptées aux finalités distinctes de l'audit probant, du diagnostic des parcours, de l'analyse des usages et de l'observabilité. Les données sensibles sont minimisées et les journaux protégés.

**Contrôle :** reconstitution autorisée d'une décision ou opération sensible ; contrôle de l'intégrité, de l'accès et de la conservation des traces selon leur catégorie.

## 6. Fondation E — Pérennité, vérification et évolution

### P-16 — La confiance repose sur des preuves, pas sur des affirmations

Un modèle structurellement valide, un comportement vérifié et une version autorisée en production sont des états différents. Les exigences sont reliées au modèle, aux scénarios et aux contrôles. Les preuves sont rattachées à la version et à la cible réellement vérifiées. Les réserves, hypothèses et contrôles non exécutés restent explicites. La décision de livraison s'appuie sur le bon de livraison et une approbation humaine adaptée au risque.

**Contrôle :** traçabilité de bout en bout, contrôles négatifs et indépendants, impossibilité de déclarer réussi un contrôle non exécuté.

### P-17 — Toute livraison est identifiable et reproductible

Une livraison identifie précisément le modèle, le runtime, les modules, les extensions, les artefacts, les migrations, la configuration applicable et les preuves. Le même artefact immuable est promu entre environnements, sans reconstruction silencieuse (*build once, deploy many*). Les différences de configuration sont externalisées, contrôlées et qualifiées ; les secrets ne figurent pas dans le paquet livré.

**Contrôle :** comparaison des empreintes entre environnements, concordance du bon avec l'artefact déployé et capacité de reconstituer la composition exacte d'une livraison.

### P-18 — L'évolution ne doit jamais sacrifier les données existantes

Les évolutions prennent en compte les données persistantes, les workflows en cours, les intégrations, les habilitations et les historiques. Les transformations destructives ou incompatibles nécessitent un plan explicite, une analyse d'impact et une décision humaine. Les sauvegardes, migrations et stratégies de récupération sont éprouvées selon le risque. Le retour arrière n'est pas présenté comme automatique lorsque les données ne le permettent pas. Les purges et anonymisations légitimes relèvent de politiques de conservation approuvées, et non de suppressions accidentelles.

**Contrôle :** scénarios de migration et de reprise sur données représentatives, détection des pertes potentielles et contrôle des instances métier actives.

## 7. Fondation F — Simplicité et mutualisation

### P-19 — Mutualiser ce qui est commun, isoler ce qui est spécifique

Privilégier le modèle déclaratif lorsqu'il est naturel ; recourir aux modules et extensions réutilisables pour les besoins communs ; déclarer explicitement le code spécifique lorsque la logique serait plus simple et maintenable en code. L'objectif est de réduire la duplication et la complexité accidentelle, pas d'éliminer tout code. Les extensions disposent de contrats, permissions, versions et vérifications adaptés à leurs risques.

**Contrôle :** justification du niveau choisi, analyse de réutilisabilité et tests des extensions, sans contournement des mécanismes de sécurité du socle.

### P-20 — Privilégier la simplicité, l'optionalité et l'intégration

Toute nouvelle capacité répond à un besoin démontré et justifie sa complexité. Réutiliser l'existant avant d'ajouter des abstractions, préférer une architecture simple avant une architecture distribuée, activer les capacités selon le besoin et intégrer les outils spécialisés plutôt que les réimplémenter systématiquement. Anticiper les frontières et contrats utiles sans implémenter prématurément toute la vision. Une petite application doit rester simple à concevoir, livrer et exploiter à mesure que l'écosystème grandit.

**Contrôle :** revue des nouvelles abstractions et dépendances, qualification d'une petite application avec les seules capacités nécessaires, mesures de complexité et de performance adaptées au besoin.

## 8. Principes durables et choix révisables

| Invariant | Choix technique actuel ou envisagé, révisable |
|---|---|
| Modèle ouvert et portable | JSON, JSON Schema |
| Exécution générique | Spring Boot, moteur de référence JavaScript |
| Rendu piloté par le modèle | React, Ant Design |
| Persistance transactionnelle | PostgreSQL |
| Versionnement | Git |
| Authentification fédérée | Keycloak, OIDC |
| Livraison autonome | Images OCI, Docker Compose, Helm |
| Orchestration facultative | K3s, RKE2, autres plateformes |
| Observabilité corrélée | OpenTelemetry, Elastic |
| Intégration décisionnelle | ClickHouse, Superset, dbt, autres outils compatibles |
| Assistance IA interchangeable | Claude Code, autres moteurs et fournisseurs |
| Architecture simple et modulaire | Monolithe modulaire actuel |

Aucun de ces choix techniques n'est rendu obligatoire par la charte en tant que produit ou technologie particulière. Leur évolution doit néanmoins préserver les invariants, la compatibilité nécessaire et la sécurité.

## 9. Gouvernance et application de la charte

- Avant une évolution structurante, identifier les principes concernés et examiner les mécanismes existants avant de proposer un changement.
- Documenter les décisions importantes, les options étudiées, leurs conséquences et les preuves attendues (par exemple dans un ADR).
- Transformer progressivement les contrôles de la charte en vérifications automatisées lorsqu'elles sont pertinentes ; conserver des revues humaines et des tests utilisateurs pour ce qui ne se réduit pas à un test automatique.
- Signaler explicitement les écarts constatés, sans les assimiler à des défauts prouvés en l'absence d'inspection. Proposer une remédiation proportionnée et la rattacher à la feuille de route.
- Ne pas contourner un principe pour satisfaire un objectif de délai ou de fonctionnalité. Tout écart exceptionnel nécessite un arbitrage architectural humain explicite, documentant la portée, le risque, les mesures compensatoires et, s'il est temporaire, la sortie prévue. Une modification durable d'un principe nécessite une révision formelle de la charte ; un agent ne la décide pas seul. Les exigences impératives de sécurité restent applicables.
- Distinguer les contrôles immédiatement applicables des preuves qui ne peuvent être produites qu'une fois une capacité effectivement réalisée. Une capacité différée ne dispense pas de respecter les invariants applicables dès aujourd'hui.

### Articulation documentaire

| Document | Rôle |
|---|---|
| `ARCHITECTURE-PRINCIPLES.md` | Charte stable des invariants P-01 à P-20 |
| `VISION.md` (document distinct envisagé) | Vision produit et architecture cible évolutives |
| `defar-revue-architecturale-recommandations.md` (versions successives) | Recommandations, écarts à diagnostiquer, priorités et feuille de route |
| Décisions d'architecture du dépôt | Arbitrages concrets et justification des choix techniques |

La charte ne remplace ni les instructions du dépôt ni les décisions existantes sans examen. Les contradictions éventuelles doivent être soumises au porteur du projet.

## 10. Manifeste

1. Le métier avant la technologie.
2. Le modèle avant le code applicatif.
3. La décision humaine avant l'autonomie de l'IA.
4. Les preuves avant les affirmations.
5. La mutualisation avant la duplication.
6. Les contrats avant le couplage.
7. L'autonomie avant la dépendance centralisée.
8. La sécurité par construction avant les corrections tardives.
9. La pérennité avant la facilité immédiate.
10. La simplicité avant la sophistication.

**Éclairée sur le modèle, éteinte sur le code.**
