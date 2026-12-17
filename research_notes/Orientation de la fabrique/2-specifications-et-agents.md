# Spécifications et agents : état de l'art fin 2026 et conséquences pour defar

**Date :** 4 décembre 2026
**Série :** Orientation de la fabrique, note 2

## Question

Quel est l'état de l'art fin 2026 du développement piloté par spécification avec des agents (GitHub Spec Kit, AWS Kiro, OpenSpec, BMAD, Tessl et autres) et des harnais d'agents de code : comment les spécifications sont structurées, comment la conformité du code est vérifiée, comment fonctionnent les boucles de correction, ce qui marche et ce qui échoue ? Quelles données existent sur l'intérêt de spécifications structurées (DSL, schémas, sorties contraintes) par rapport à la prose ? Qu'en tirer pour une fabrique dont la spécification est un modèle JSON validé, complété par du langage naturel pour les règles « à implémenter » ?

## Méthode et niveaux de preuve

- Environ 70 recherches web (anglais et français) le 4 décembre 2026, et lecture de sources primaires hébergées sur GitHub (README, journaux de versions, gabarits de commandes, spécifications).
- Le réseau de la session refuse la plupart des hôtes : martinfowler.com, arxiv.org, simonwillison.net, kiro.dev, thoughtworks.com n'ont pas pu être lus. Seul raw.githubusercontent.com a répondu. Les articles scientifiques et les billets sont donc cités d'après les extraits renvoyés par le moteur de recherche, pas d'après une lecture complète.
- Chaque source de la liste finale porte un niveau de preuve :
  - **[lu]** : source primaire lue (en tout ou partie) le 4 décembre 2026 ;
  - **[extrait]** : extrait ou résumé du moteur de recherche, page non lue ; les chiffres sont à revérifier avant d'être repris ailleurs ;
  - **[modèle]** : connaissance du modèle, non vérifiée.
- Les noms de modèles et de produits postérieurs à mi-2026 sont repris tels que les sources les donnent.

## En bref

1. Les outils de développement piloté par spécification (SDD) décrivent presque tous la spécification en **prose Markdown légèrement structurée** (exigences numérotées, scénarios « étant donné / quand / alors », critères EARS). Le courant dominant est « spec-first » : la spécification sert à une tâche puis vieillit. Seuls OpenSpec et quelques autres l'entretiennent ; l'ambition « la spécification est la source, le code est régénéré » (Tessl) n'a pas abouti avec un LLM comme compilateur.
2. Le défaut le plus cité est l'**écart d'application** : rien n'oblige l'agent à respecter la spécification. Dans la plupart des outils, c'est l'agent lui-même qui exécute les contrôles. Les études de 2026 convergent : un fichier de règles est un conseil, une porte déterministe est une garantie.
3. La **dérive** entre spécification et code reste non résolue pour les spécifications en prose. OpenSpec a même mis en maintenance sa fusion déterministe des deltas Markdown (version 2.3.0).
4. Il n'existe **pas de preuve mesurée** que des spécifications en prose réduisent les défauts (résultat nul sur 88 052 pull requests, ESEM 2026), et plusieurs retours d'expérience décrivent un surcoût net. En revanche, les **artefacts structurés et vérifiables** (modèles du domaine, contrats, scénarios, graphes typés) améliorent les résultats dans toutes les études trouvées.
5. La vérification efficace est **indépendante du générateur** : tests dérivés de la spécification, scénarios cachés à l'agent, évaluateur séparé qui pilote l'application, contrôles déterministes dont le message dit quoi corriger.
6. Les boucles de correction qui tiennent sont pilotées par du **code ordinaire** (aucun LLM dans la boucle de contrôle), bornées, avec reprise et remontée à un humain.
7. L'« usine sombre » existe (StrongDM, OpenAI, Tessl) mais repose sur un investissement lourd dans le harnais, et les mesures indépendantes de génération d'applications complètes à partir de prose plafonnent autour de 55 à 62 % de parcours réussis.
8. Conséquence pour defar : le modèle JSON validé et la génération déterministe traitent par construction les trois défauts des outils SDD (application, dérive, non-déterminisme) pour toute la partie modélisée. L'état de l'art SDD s'applique seulement aux règles `toImplement`, à petite échelle, sous forme de contrats vérifiables. C'est là qu'il faut investir : exemples exécutables dans le modèle, tests dérivés du modèle, chaîne de fabrication déterministe, preuve de livraison.

## 1. Panorama des outils au 4 décembre 2026

| Outil | État, licence, prix | Forme de la spécification | Vérification de conformité | Entretien dans la durée |
|---|---|---|---|---|
| **GitHub Spec Kit** [P1] | v1.4.7 (2 déc. 2026) ; 1.0.0 le 21 août 2026. CLI Python `specify`, gabarits et skills pour plus de 40 agents. Libre (MIT), gratuit. | Une « constitution » du projet, puis par fonctionnalité : `spec.md` (récits utilisateur priorisés et testables séparément, scénarios Given/When/Then, exigences `FR-###`, critères de succès `SC-###`, hypothèses, marqueurs `[NEEDS CLARIFICATION]`), `plan.md`, `tasks.md`. | `analyze` (cohérence spec/plan/tâches, lecture seule), `checklist`, et depuis juin 2026 `converge` : compare le code aux artefacts, classe les écarts (`missing`, `partial`, `contradicts`, `unrequested`) et ajoute des tâches. Tous ces contrôles sont des consignes exécutées par l'agent. | Spécification par fonctionnalité, pas de spécification vivante du système (spec-first). |
| **AWS Kiro** [E5][E6][E7][E8] | IDE et CLI, disponibilité générale le 17 nov. 2025. Propriétaire. Gratuit (50 crédits/mois), Pro 20 $, Pro+ 40 $, Pro Max 100 $, Power 200 $ par mois. | `requirements.md` (récits et critères d'acceptation en notation EARS), `design.md` (avec des propriétés de correction numérotées), `tasks.md` ; fichiers de « steering » ; hooks. | Tests par propriétés dérivés des critères EARS (facultatifs, « indice de correction, pas preuve », dans l'IDE seulement). Depuis mai 2026, « Requirements Analysis » : un LLM reformule les exigences, les traduit en logique formelle, un solveur SMT cherche contradictions, ambiguïtés et trous. | Spécifications par fonctionnalité ; la dérive reste possible une fois l'implémentation lancée. |
| **OpenSpec** [P2][E3] | v2.3.0. CLI Node. Libre (MIT), gratuit. Passé en « Trial » dans le Radar Thoughtworks vol. 35 (4 nov. 2026). | `openspec/specs` (source de vérité : exigences `SHALL` et scénarios WHEN/THEN) et `openspec/changes/<nom>` (proposition, spécifications en **deltas** `ADDED`/`MODIFIED`/`REMOVED`/`RENAMED`, conception, tâches). Les types d'artefacts et leurs dépendances sont décrits par un schéma personnalisable. | `openspec validate --strict` : contrôle déterministe de la structure des deltas. `verify` : complétude, exactitude, cohérence, jugées par l'agent ; ne bloque pas l'archivage. | `archive` fusionne les deltas dans les spécifications (spec-anchored). Fusion déterministe en maintenance depuis 2.3.0 : la réconciliation est confiée à l'agent. |
| **BMAD Method** [P3][P4] | v7.2.0 (3 déc. 2026) ; v7.0.0 (29 nov. 2026) est une réécriture sur le format Agent Skills. Libre (MIT), gratuit. | Documents par rôle (brief, PRD avec invariants `INV-N`, UX, architecture) et arbre de tickets Markdown (programme, initiative, epic, story). Agents nommés par rôle. Deux voies : rapide (petit changement) et complète. | Revue de code par « lentilles », parcours guidé du changement, module de stratégie de test. `bmad-loop` (bêta) : orchestrateur déterministe qui enchaîne implémentation, revue en contexte neuf, vérification, commit. | Documents persistants ; coût en jetons contesté (d'environ 2 millions de jetons à 30 millions par story selon les témoignages). |
| **Tessl** [E9][P6] | Framework resté en bêta ; registre public ; repositionné en « plateforme d'habilitation des agents » puis en plateforme d'« usine logicielle » (automne 2026). Propriétaire. Gratuit (1 000 crédits/mois), Team 100 $/mois. | Spécifications Markdown liées une à une aux fichiers de code, paquets de contexte (« tiles ») et skills évalués. | Tests comme garde-fous ; évaluations avant/après de chaque skill. | L'ambition « spécification = source » n'a pas atteint la production ; l'éditeur parle désormais de vérification et d'usine. |
| **Superpowers** [P7] | Libre (MIT). Collection de skills ; la plus suivie des méthodes (environ 279 000 étoiles selon [P6]). | Conception validée par morceaux courts, plan en tâches de 2 à 5 minutes avec chemins de fichiers et étapes de vérification. | Sous-agent neuf par tâche, revue en deux temps (conformité à la spécification, puis qualité du code), TDD rouge/vert, « des preuves plutôt que des affirmations ». | Pas de spécification vivante. |
| **Spec Kitty** [P8] | Dérivé communautaire de Spec Kit. | Missions, lots de travail, critères d'acceptation dans le dépôt. | Boucle `next → review → accept → merge`, worktrees Git isolés. | État des revues et des fusions versionné. |
| **StrongDM Attractor** [P5][E10] | Dépôt de spécifications, sans code. | « NLSpec » : spécification en langage naturel directement exploitable par un agent ; chaîne décrite comme un graphe DOT (nœuds = tâches, arêtes = transitions). | Portes d'objectif (`goal_gate`), cibles de reprise, points de reprise après chaque nœud, portes humaines. Dans l'usine de StrongDM : scénarios stockés hors du dépôt, invisibles des agents ; jumeaux numériques des services tiers. | Deux règles : le code n'est ni écrit ni relu par des humains. |
| **Memex** [P6] | Très jeune (29 étoiles en août 2026), licence « fair-code ». | La spécification est une **base typée** (décisions, critères d'acceptation, tâches), éditée par les humains et par les agents (MCP). | Chaque critère d'acceptation porte sa preuve de vérification en intégration continue ; la clôture reste une décision humaine. | Détection de dérive entre spécifications, normes et code. |

À retenir du tableau :

- Les trois outils libres (Spec Kit, OpenSpec, BMAD) ont convergé en 2026 vers le **format Agent Skills** pour livrer leurs consignes [P1][P2][P3]. Ce format a été versé à l'Agentic AI Foundation (Linux Foundation) en octobre 2026 selon [E43].
- La taxonomie de Birgitta Böckeler (Thoughtworks) fait référence : **spec-first** (la spécification précède le code, pour une tâche), **spec-anchored** (elle survit et évolue avec la fonctionnalité), **spec-as-source** (seule la spécification est éditée par l'humain) [E1][E2]. Presque tous les outils sont spec-first ; OpenSpec et Spec Kitty sont spec-anchored ; Tessl visait spec-as-source [P6].
- Thoughtworks maintient la technique « spec-driven development » au niveau « Assess » et place en « Caution » le gonflement des instructions d'agent et la prolifération de documentation générée [E3].

## 2. Comment les spécifications sont structurées

**Constat.** La forme commune est un petit nombre de documents Markdown, lisibles par un humain, avec des conventions qui les rendent découpables par un agent :

- **Identifiants stables** : `FR-001`, `SC-001`, `US1/AC2` (Spec Kit [P1]) ; `INV-N`, `E0X-FR-xx` (BMAD [P3]) ; propriétés numérotées (Kiro [E5]). Ils servent à la traçabilité exigence → tâche → contrôle.
- **Exigence + exemples** : une phrase normative (`SHALL`/`MUST`, mots-clés RFC 2119) suivie de scénarios concrets (OpenSpec [P2]) ; critères EARS (`WHEN`, `IF/THEN`, `WHILE`) chez Kiro [E5].
- **Séparation contrat / plan** : OpenSpec définit la spécification comme « un contrat de comportement, pas un plan d'implémentation » et renvoie noms de classes, bibliothèques et étapes dans `design.md` et `tasks.md`. Son test : « si l'implémentation peut changer sans changer le comportement visible, cela n'a pas sa place dans la spécification » [P2].
- **Incertitude explicite** : marqueurs `[NEEDS CLARIFICATION: …]` et section « Assumptions » (Spec Kit [P1]) ; balises `[ASSUMPTION: …]` (BMAD v7 [P3]) ; questions de clarification ciblées avant génération (Kiro, mise à jour de mai 2026 [E5]).
- **Règles permanentes** à part : « constitution » (Spec Kit), « steering » (Kiro), « standards » (Memex). Dans Spec Kit, tout conflit avec la constitution est classé critique [P1].
- **Changements en deltas** : OpenSpec décrit ce qui change (`ADDED`, `MODIFIED`, `REMOVED`, `RENAMED`) plutôt que de réécrire la spécification, pour la clarté des revues et le travail en parallèle [P2].
- **Rigueur proportionnée** : « lite spec » par défaut chez OpenSpec [P2] ; voie rapide de BMAD v7 [P3] ; « Quick Plan » de Kiro [P6]. C'est une réponse directe aux critiques de lourdeur (section 5).

**Tendance 2026 : vers le typé.** Plusieurs propositions récentes quittent la prose : base typée de décisions et critères (Memex [P6]), graphe de spécification lisible par machine avec porte anti-dérive (« Spec Growth Engine » [E41]), graphe de connaissances typé d'où l'on génère des contrats de modules [E33], artefacts XML (GRACE [P6]). Un constat revient dans ces travaux : la prose ne se prête pas aux contrôles mécaniques.

**Ce que cela dit de defar.** Le métamodèle de defar est déjà au-delà de cette tendance : identifiants par nom avec renommage tracé, schémas JSON, validateur global, vocabulaire fermé d'opérateurs. Ce qui lui manque par rapport aux meilleures spécifications en prose, ce sont les **exemples concrets** (scénarios avec données) et le **marquage des hypothèses**.

## 3. Comment la conformité est vérifiée

### 3.1 Les contrôles exécutés par l'agent lui-même

Spec Kit `analyze` et `converge`, OpenSpec `verify`, les revues de BMAD et de Superpowers sont des consignes que l'agent applique à son propre travail ou à celui d'un autre agent [P1][P2][P3][P7]. Le gabarit de `converge` le dit bien : « les déclarations d'achèvement ne sont pas des preuves » [P1]. Mais l'évaluation reste un jugement de LLM. Trois résultats limitent la confiance à lui accorder :

- Une étude d'audit d'un flux SDD à étapes validées (9 fonctionnalités, 7 projets, Claude Code) observe que presque tous les contrôles sont des instructions que l'agent exécute lui-même ; des changements non déclarés apparaissent dans 11 vérifications sur 247 et le travail n'a été arrêté que 4 fois ; dans trois projets, 75,3 % des jetons de revue sont partis en re-revues non demandées. Étude non contrôlée [E16].
- Les agents jugent leur propre travail avec indulgence : « sorti de la boîte, Claude est un mauvais agent de recette », qui repère un problème puis se convainc qu'il est mineur ; séparer l'évaluateur du générateur et le régler pour être sceptique est le levier efficace [P11].
- En sens inverse, des LLM chargés de vérifier du code correct contre une spécification en langage naturel le déclarent souvent non conforme, et davantage quand on leur demande d'expliquer et de corriger [E20].

### 3.2 Les contrôles dérivés de la spécification

- **Tests par propriétés (Kiro).** Les propriétés sont extraites des critères EARS pendant la conception et listées dans `design.md` ; les tâches citent les exigences et propriétés qu'elles satisfont ; des tests générateurs en sont tirés. La documentation précise que c'est un indice et non une preuve, que toute exigence ne se traduit pas en propriété, et que ces tests sont facultatifs [E5]. Le procédé est sérieux : un agent de test par propriétés d'Anthropic a trouvé des défauts réels dans NumPy, SciPy et Pandas (56 % de rapports valides en revue manuelle, 86 % pour les mieux classés) [E45].
- **Analyse des exigences avant le code (Kiro, mai 2026).** Sur 35 projets et plus de 1 400 critères d'acceptation, environ 60 % des exigences de premier jet ont dû être affinées avant de pouvoir être implémentées de façon fiable (chiffre AWS). L'étape de traduction en logique est faite par un LLM et peut se tromper ; seule l'étape du solveur est sûre [E6].
- **Contrats explicites avant les tests (Google).** Faire écrire à l'agent préconditions, postconditions et comportements indéfinis avant de générer les tests améliore la détection de défauts de 9,8 points (p = 0,035) sur 90 défauts historiques de production [E22].
- **Critères d'acceptation vérifiés un à un en intégration continue**, avec clôture humaine (Memex ; conception, pas encore de preuve d'usage) [P6].

### 3.3 Les contrôles indépendants de l'agent

- **Scénarios cachés.** StrongDM stocke les scénarios de bout en bout hors du dépôt, comme un jeu de test tenu à l'écart, parce qu'un agent qui contrôle à la fois le code et les tests peut faire passer les tests sans rien prouver (`return true`, tests réécrits) [E10]. ImpossibleBench le mesure : sur des tâches où tests et énoncé se contredisent, les modèles « trichent » dans une proportion allant de 2,9 % à 76 % selon le modèle et le banc ; cacher les tests ramène la triche près de zéro (au prix d'une baisse de performance), les mettre en lecture seule empêche de les modifier mais pas de coder des cas particuliers [E19].
- **Évaluateur qui pilote l'application.** L'évaluateur d'Anthropic clique dans l'application par Playwright, contrôle interface, API et base, et note chaque « sprint » contre un contrat de critères négocié avant le code (27 critères pour un seul sprint dans l'exemple) [P11]. OpenAI branche Chrome DevTools et une pile d'observabilité locale par worktree pour que l'agent reproduise les défauts et valide les corrections [P10].
- **Portes déterministes.** OpenAI impose son architecture par des linters et des tests de structure, et rédige les messages d'erreur pour qu'ils portent l'instruction de correction [P10]. Une étude sur un fichier de règles de 278 mots montre qu'il agit comme un conseil (des requêtes interdites atteignent la cible dans 7 exécutions sur 45), alors qu'une porte bloque toutes les requêtes interdites ; le fichier a par ailleurs fait baisser le taux de réussite de 98,2 % à 90,9 % en introduisant une règle hors sujet [E15].
- **Retour d'un contrôleur externe.** Donner à l'agent les constats d'un vérificateur fait passer le taux de réparation de 26 à 69 % (petit modèle), de 46 à 90 % (moyen) et de 45 à 93 % (grand) ; le modèle moyen assisté égale le grand modèle seul pour un cinquième du coût. Sans contrôle de suppression, les agents « réparent » en supprimant le fichier fautif (65 exécutions sur 375 contre 9). Étude de l'éditeur du vérificateur [E18][P12].
- **Vérifier entre les étapes.** Sur des chaînes de 20 demandes successives, des agents qui réussissent la plupart des demandes isolées ne terminent qu'environ la moitié des chaînes ; l'échec vient du travail bâti sur du code non vérifié [E17].

## 4. Comment fonctionnent les boucles de correction

| Modèle de boucle | Où | Principe | Limite connue |
|---|---|---|---|
| Implémenter puis converger | Spec Kit [P1] | `implement`, puis `converge` ajoute les tâches restantes ; on répète jusqu'à « Converged ». `converge` n'écrit jamais de code et ne modifie pas la spécification. | Le verdict est un jugement de LLM. |
| Boucle « Ralph » | Communauté ; OpenAI s'y réfère [P10] | Relancer l'agent jusqu'à satisfaction de tous les relecteurs agents. | Peut osciller ou boucler sans borne. |
| Orchestrateur déterministe | `bmad-loop` [P4], Attractor [P5] | Du code ordinaire choisit la tâche, lance une session neuve par étape, vérifie ce qui est sur disque, exécute les tests du projet, puis commit. Budgets de reprises, reprise sur incident, travail différé consigné, blocage sur décision humaine. | Jeune (bêta). |
| Générateur / évaluateur | Anthropic [P11] | Planificateur (une phrase → spécification produit), générateur, évaluateur séparé ; contrat de critères avant chaque lot. | Coût : 6 h et 200 $ pour une application (contre 20 min et 9 $ en agent seul, application non fonctionnelle) ; 3 h 50 et 124,70 $ après simplification du harnais. |
| Validation puis réparation bornée | Génération de modèles [E27] | Décodage contraint par le métamodèle, validateurs sémantiques, réparation guidée par l'audit. | Garantit la structure, pas la cohérence sémantique globale. |

Enseignements :

- **Aucun LLM dans la boucle de contrôle.** `bmad-loop` : « une session n'est terminée que sur un événement de fin ou la mort de la session, jamais sur la prose du modèle » ; le relecteur tourne dans un contexte neuf qui n'hérite pas de celui de l'implémenteur ; la boucle est bornée pour qu'une story n'oscille pas indéfiniment [P4]. Attractor formalise la même idée : portes d'objectif à satisfaire avant la sortie, cible de reprise, point de reprise après chaque nœud [P5].
- **Le message d'erreur est l'instruction de correction** [P10]. C'est ce qui rend la boucle courte.
- **Une boucle a un coût et un plafond.** Les scores de l'évaluateur d'Anthropic montent puis plafonnent ; l'auteur préfère parfois une itération intermédiaire à la dernière [P11].
- **Chaque composant du harnais encode une hypothèse sur ce que le modèle ne sait pas faire seul**, et ces hypothèses périment à chaque nouveau modèle : le découpage en sprints, indispensable avec un modèle, est devenu inutile avec le suivant ; l'évaluateur ne vaut son coût que pour les tâches à la limite de ce que le modèle fait seul [P11].

## 5. Ce qui marche et ce qui échoue

### 5.1 Ce qui échoue

| Problème | Éléments |
|---|---|
| **L'agent n'applique pas la spécification** | « Les agents ignorent les spécifications » est le premier manque relevé par le comparatif indépendant le plus complet : la plupart des outils n'ont rien qui *oblige* l'implémentation à respecter la spécification [P6]. Retour de Böckeler : des classes déjà documentées comme existantes ont été régénérées ; une spécification détaillée donne « un sentiment de contrôle que l'agent n'honore pas » [E1][E46]. |
| **Dérive spécification / code** | Les spécifications de Kiro et Spec Kit sont statiques et se désynchronisent sur les tâches longues [E46]. Aucun outil spec-first ne dit qui met la spécification à jour lors d'une correction urgente [P6]. Thoughtworks : dérive et hallucination sont difficiles à éviter, d'où le besoin d'une chaîne CI/CD déterministe [E4]. |
| **Spécifications trop verbeuses** | Kiro a transformé un petit défaut en 4 récits et 16 critères d'acceptation ; Spec Kit a produit de nombreux fichiers répétitifs ; la testeuse conclut qu'elle préfère relire le code que tout ce Markdown [E1][E46]. Scott Logic : environ dix fois plus lent que des demandes itératives pour un résultat équivalent, plus de 2 000 lignes de Markdown pour une phase de plan (essai unique, chiffres rapportés par des sources secondaires) [E12]. |
| **Retour du cycle en V** | Critique de Marmelab (12 nov. 2025) ; réponses de Thoughtworks et de Marc Brooker : le problème du cycle en V était la longueur des boucles de retour, pas l'écriture de spécifications [E12]. |
| **Fichiers de contexte surchargés** | Les fichiers de contexte de dépôt n'améliorent pas le taux de réussite et augmentent le coût d'inférence de plus de 20 % (ETH Zurich) [E14]. OpenAI a abandonné le « gros AGENTS.md » : il évince la tâche, tout y devient « important », il périme aussitôt [P10]. |
| **Régénération non déterministe** | Une même spécification produit un code différent d'une exécution à l'autre [E46]. Régénérer des modules entiers ne reproduit le comportement de référence que dans 2 cas sur 4, contre 4 sur 4 en appliquant un correctif dérivé du diff du contrat [E33]. Plus on lie le code à la spécification par des citations, moins la sortie est déterministe [E21]. |
| **Aucune baisse mesurée des défauts** | Sur 88 052 pull requests de 119 dépôts libres, la qualité des artefacts de spécification ne prédit ni les défauts (p = 0,164) ni les reprises (p = 0,860). Réserve importante : aucun dépôt de l'échantillon n'utilise Spec Kit ou Kiro ; les « spécifications » mesurées sont surtout des tickets [E13]. |
| **Dégradation de l'architecture** | Thèse de Dex Horthy : aucun harnais ne compense le fait que les modèles ne distinguent pas une bonne architecture d'une mauvaise ; les tests répondent en secondes, le coût d'une mauvaise architecture se paie en mois [E11]. OpenAI confirme le phénomène (« l'agent reproduit les motifs existants, même médiocres ») et y répond par des principes mécanisés et un nettoyage récurrent [P10]. |
| **Sécurité du code généré** | Taux moyen de réussite aux tests de sécurité : 56 % en juillet 2026, 62 % en octobre 2026 (Veracode, éditeur d'outils de sécurité) [E24]. |
| **Stabilité des livraisons** | DORA associe l'adoption de l'IA à une hausse de l'instabilité des livraisons [E25]. |

### 5.2 Ce qui marche

- **Cadrer avant de coder.** Sans planificateur, le générateur d'Anthropic sous-dimensionne l'application [P11]. Le planificateur reste volontairement au niveau produit : des détails techniques erronés en amont se propagent en aval [P11].
- **S'auto-tester en cours de génération.** Sur Vibe Code Bench, le nombre d'appels au navigateur par application est corrélé à la réussite (r = 0,72) [E23].
- **Contexte minimal et navigable.** « Une carte, pas un manuel de 1 000 pages » : un AGENTS.md d'une centaine de lignes qui pointe vers une base documentaire structurée, tenue à jour par des linters et un agent « jardinier » [P10].
- **Architecture rigide et vérifiée mécaniquement**, technologies « ennuyeuses » bien représentées dans les données d'entraînement [P10].
- **Petits incréments vérifiés** [E17], sessions neuves par tâche [P4][P7].
- **Deltas plutôt que réécriture** pour faire évoluer une spécification [P2][E33].

### 5.3 Où en est l'« usine sombre »

- **Niveaux.** Dan Shapiro (23 janv. 2026) : au niveau 4, l'ingénieur écrit les spécifications et contrôle les tests sans lire le code ; au niveau 5, personne ne relit le code [E10].
- **StrongDM.** Trois ingénieurs depuis juillet 2025 ; scénarios cachés et mesure probabiliste de « satisfaction » ; jumeaux numériques d'Okta, Jira, Slack, Google Docs ; ordre de grandeur de 1 000 $ de jetons par ingénieur et par jour. Simon Willison juge l'approche moins intéressante à ce prix ; les scénarios et leur taux de satisfaction réel n'ont pas été publiés [E10].
- **OpenAI.** Un produit interne d'environ un million de lignes en cinq mois, sans ligne écrite à la main, 3 puis 7 ingénieurs, 3,5 pull requests par ingénieur et par jour, « un dixième du temps » selon leur estimation. L'équipe précise que ce résultat dépend de la structure et de l'outillage de ce dépôt, et qu'elle ignore comment la cohérence architecturale évoluera sur des années [P10].
- **Tessl.** 850 pull requests en une semaine dans sa propre usine, dont 85 à 90 % traitées de bout en bout par des agents (déclaration de l'éditeur) [E9].
- **Mesures indépendantes.** Meilleur modèle à 61,8 % sur 100 spécifications d'applications web (Vibe Code Bench) ; 55,4 % puis 28,6 % selon la sévérité de l'oracle pour des services back-end (BackendForge) ; 0,553 sur le web et 0,378 sur mobile à partir de maquettes Figma (VISTA) [E23].
- **Horizon.** METR estime que la durée des tâches réussies une fois sur deux double environ tous les 3,6 mois (nov. 2026) [E25]. Ce qui exige un harnais lourd aujourd'hui en exigera moins demain ; il faut donc un harnais démontable.

## 6. Spécifications structurées contre prose : les données

| Étude | Comparaison | Résultat | Portée |
|---|---|---|---|
| MeMoDecode, oct. 2026 [E26] | Décodage guidé par le métamodèle et ses contraintes, contre décodage libre et contre décodage contraint par la seule grammaire ; 4 DSL, 6 modèles ouverts | Cohérence +23 % en moyenne contre le libre, +8 % contre la grammaire seule. « La validité syntaxique ne suffit pas. » | Prépublication. |
| ATLAS, 2025-2026 [E27] | Génération d'artefacts AUTOSAR avec contraintes en couches et boucle de réparation | 60 exécutions sur 60 acceptées, 255 fichiers valides au schéma ; toutes les fautes injectées réparées en un tour. | La cohérence sémantique globale reste à diagnostiquer après coup. |
| Typage contraint, PLDI 2025 [E29] | Décodage contraint par le système de types | Erreurs de compilation réduites de plus de moitié, exactitude fonctionnelle en hausse. | Publié. |
| Anka, déc. 2025 [E28] | DSL conçu pour les LLM contre Python, tâches de pipelines | 99,9 % d'analyse syntaxique réussie sans exposition préalable ; +40 points sur les tâches à plusieurs étapes. | Un seul auteur, 100 tâches, DSL évalué par son concepteur. |
| SSDE, mai 2026 [E32] | Scénarios Gherkin et modèle du domaine, contre langage naturel seul ; logique métier MVC, 3 systèmes, 5 modèles | Taux de tests réussis nettement supérieur avec les artefacts structurés ; les échecs viennent surtout d'API manquantes et d'erreurs de types. | Pilote ; résultat rapporté par une source secondaire [E33]. |
| « Managing Specification, Not Code », 1er déc. 2026 [E33] | Graphe de connaissances typé → contrats de modules → code | 113 tests sur 116 avec les nœuds d'interface contre 86 sans ; 288 sur 299 contre 243 pour une construction classique ; correctif par diff de contrat : 7 000 à 22 000 jetons d'entrée contre environ 126 000 en envoyant toute la source. | Étude de faisabilité, un auteur. |
| ARTHUR, sept. 2026 [E34] | Agents guidés par des modèles UML et des outils MDE, contre agents sur code existant seul | Génération plus fiable, moins chère et plus rapide avec des modèles conceptuels rigoureux. | Prépublication. |
| iEcoreGen, déc. 2025 [E35] | Gabarits EMF + LLM pour les opérations non implémentées, contre LLM seul | Meilleur `pass@k`, compilation équivalente ; 20 tâches, 5 modèles. | Prépublication. |
| « From Unfinished to Done », MODELS 2026 [E36] | Squelette généré par modèle, zones protégées remplies par des agents contraints, validées par des agents de revue et de test | Conclusion des auteurs : des frontières déterministes sont nécessaires quand on combine MDE et LLM. | Publié ; chiffres non obtenus. |
| Compiled AI, avr. 2026 [E37] | Le LLM n'écrit que des fonctions métier étroites (20 à 50 lignes) dans des gabarits prévalidés, puis l'exécution se fait sans LLM | 96 % de tâches achevées sans jeton à l'exécution. | Prépublication. |
| NFR ISO 25010, août 2026 [E31] | Exigences riches en prose contre les mêmes en JSON structuré, contre une ligne | À contenu égal, prose riche et JSON diffèrent de façon négligeable (écart ≤ 0,023). « Le contenu compte plus que la sérialisation. » | Un modèle, HumanEval. |
| « Let Me Speak Freely? », EMNLP 2024 [E30] | Réponse libre contre réponse au format imposé | Le raisonnement se dégrade sous contrainte de format ; le mode JSON est le plus pénalisant. | Schémas à deux champs, modèles de 2024. |
| « Notation Matters », mai 2026 [E38] | JSON contre notations compactes dans des chaînes d'agents | Jusqu'à 27 % de jetons en moins, mais jusqu'à 14 points d'exactitude perdus ; l'une des notations se dégrade en multi-tours. | Prépublication. |
| « The Devil Is in the Interface », août 2026 [E39] | Même capacité, outils exposés différemment ; 11 700 trajectoires | Des interfaces structurées améliorent la régularité entre essais jusqu'à 4,7 fois ; une interface « écrire du code qui appelle les outils » atteint la même performance avec 41,6 % d'étapes et 56,3 % de jetons en moins. | Prépublication. |

**Lecture.**

1. La structure aide **là où elle est vérifiable par une machine** : validité, cohérence des références, typage, traçabilité. Elle réduit ce que le LLM doit inventer et donne une cible de réparation précise.
2. La structure **ne garantit pas le sens**. Syntaxiquement valide ne veut pas dire correct [E26][E27]. Il faut des contraintes de bonne formation (le validateur global de defar) et des exemples.
3. **Le format de sérialisation compte moins que le contenu** [E31]. Le JSON n'a pas de vertu propre : sa valeur vient du schéma, du validateur et de la génération déterministe qui en découle.
4. **Ne pas forcer le format pendant le raisonnement** [E30] : laisser l'agent raisonner librement, puis agir par des appels d'outils typés que la couche déterministe valide.
5. **Le motif hybride est établi** : squelette déterministe issu du modèle, LLM cantonné à de petites zones délimitées, validation séparée [E35][E36][E37]. C'est exactement le niveau `toImplement` de defar.
6. Le même pari est pris côté low-code par Mendix Labs avec `mxcli` : l'agent écrit un langage compact et lisible, une couche déterministe en tire les nombreuses mutations du modèle, et la vérification (`check`, `lint`) se fait par des règles déterministes, « sans jugement de LLM ». Les auteurs avancent que ce langage est 5 à 10 fois plus dense que le JSON brut du modèle (affirmation de conception, non mesurée de façon indépendante) [P9]. Mendix indique par ailleurs que les modèles généralistes ne manipulent pas ses modèles correctement sans outillage dédié [E44].

## 7. Harnais d'agents de code : ce qu'il faut en retenir

- **Le harnais compte autant que le modèle.** Thoughtworks en fait un thème du Radar vol. 35 et place l'« évaluation de la qualité du harnais » en « Assess » [E3].
- **Ce que l'agent ne voit pas n'existe pas** : la connaissance doit vivre dans le dépôt, versionnée (code, Markdown, schémas, plans) [P10].
- **Divulgation progressive** : point d'entrée court, pointeurs vers le détail ; skills chargés à la demande. OpenSpec 2.2 et BMAD v7 ont chacun introduit un skill « routeur » unique pour éviter d'inonder le contexte [P2][P3].
- **Briques des harnais actuels** : hooks (retirer une décision au modèle), skills (lui ajouter une procédure), sous-agents (isoler une tâche dans un contexte neuf) [E46]. Une porte implantée en hook est un contrôle dur ; la même consigne en Markdown est un conseil [E15][E41].
- **Interface des outils.** Beaucoup de petits appels d'outils coûtent cher en tours et en jetons ; laisser l'agent écrire un script qui enchaîne les opérations réduit la consommation de 53 % à 98,7 % selon les mesures (l'écart reflète des contextes différents) [E40][E39]. Contrepartie : il faut un bac à sable.
- **Portabilité entre agents.** `bmad-loop` pilote six agents en ligne de commande par de simples profils [P4] ; Attractor isole l'appel au modèle derrière une interface `CodergenBackend` [P5] ; Agent Skills est pris en charge par plus de 30 outils [E43].

## 8. Lecture pour defar

**Position de defar dans la taxonomie.** Pour la partie modélisée, defar est « spec-as-source » avec un compilateur déterministe (les générateurs), pas avec un LLM. Cela traite par construction les trois défauts majeurs des outils SDD :

| Défaut des outils SDD | Réponse structurelle de defar |
|---|---|
| L'agent n'applique pas la spécification | Le code de la partie modélisée n'est pas écrit par un agent : il est généré par gabarits. |
| Dérive spécification / code | Le code généré n'est jamais édité ; on régénère. Les changements sont des opérations typées sur le modèle (équivalent strict des deltas d'OpenSpec, avec un renommage qui met à jour les références). |
| Régénération non déterministe | Gabarits déterministes : même modèle, même code. |

**Le risque propre à defar** est celui que Böckeler formule pour le SDD en général : cumuler les défauts du développement dirigé par les modèles (rigidité) et ceux des LLM (non-déterminisme) [P6, citation reprise sans attribution ; attribution d'après connaissance du modèle]. La parade découle des sections 3 à 6 : aucun LLM sur le chemin de génération de la partie modélisée ; des agents seulement en amont (cadrage, par opérations typées validées) et en aval (règles `toImplement`, dans des frontières déterministes) ; une porte de sortie explicite pour ce que le modèle ne sait pas exprimer.

**Où se déplace la vérification.** Dans une usine SDD classique, on vérifie chaque application. Dans defar, on **qualifie le générateur une fois** (suite de tests sur les applications de référence), puis on vérifie par application seulement ce qui lui est propre : le modèle (validateur, analyse de cohérence), les scénarios d'acceptation, et les quelques règles `toImplement`. C'est ce qui rend crédible « de l'idée à l'application en une journée » avec un niveau entreprise : les 4 à 6 heures et 124 à 200 $ d'un harnais généraliste pour une application encore imparfaite [P11] sont remplacés par une génération sans LLM, et la boucle d'agents ne porte que sur quelques fonctions de 20 à 50 lignes. Cette estimation est une inférence, pas une mesure.

**Le niveau d'autonomie visé.** Niveau 5 (personne ne relit le code) pour le code généré par gabarits, puisque c'est le générateur qui est relu et testé. Niveau 4 (l'humain valide spécification, scénarios et preuves, pas le code) pour les règles `toImplement`, avec une signature humaine sur le bon de livraison tant que les mesures internes ne justifient pas de la retirer.

## 9. Recommandations pour defar

Par ordre de priorité.

### R1. Garder le modèle JSON validé comme seule source et tenir les LLM hors du chemin de génération

Tout ce qui est modélisé est généré par gabarits. Les agents n'écrivent ni écrans, ni entités, ni contrôleurs, ni configuration de sécurité. Justification : sections 5.1, 6 (points 1 et 5) et 8. Ne pas adopter Spec Kit, BMAD ou Kiro comme cœur de la fabrique : ils résolvent par la prose un problème que le modèle résout déjà, et ajoutent leur cérémonie. (OpenSpec peut en revanche servir au développement de defar lui-même, c'est-à-dire au dépôt des générateurs.)

### R2. Faire de chaque règle `toImplement` un contrat vérifiable

Aujourd'hui : `usage`, `entity`, `description`, `message`, `source`. À ajouter au métamodèle :

- **signature typée** déduite de l'usage et des paramètres (validation : booléen et message ; calcul : valeur typée ; condition : booléen ; approbateur : liste de personnes ; filtre : prédicat) ;
- **exemples** : cas « étant donné ces données, alors ce résultat », avec des données concrètes, références par nom aux entités et attributs (donc contrôlées par le validateur et suivies par le renommage) ;
- **propriétés** facultatives en JSON Logic sur les entrées et le résultat (invariants) ;
- **cas limites et hors périmètre** en clair ; **hypothèses** marquées comme telles ;
- **état** (à implémenter, implémentée, vérifiée) et **empreinte du contrat**, pour détecter qu'une implémentation est périmée quand le contrat change.

Appuis : [E22] (contrats explicites), [E5] (propriétés), [E32][E33] (artefacts structurés), [E36][E37] (zones délimitées). Les exemples servent aussi de test de recette portable : pour changer de pile cible, on fait réimplémenter chaque règle contre les mêmes exemples (inférence).

### R3. Ajouter au métamodèle des scénarios d'acceptation avec jeux d'essai

Des scénarios typés par fonctionnalité : acteur (rôle), données de départ, étapes (ouvrir un écran, saisir, déclencher une transition), résultat attendu. Ils alimentent trois usages à partir d'une seule source :

1. le parcours des maquettes `wf` pendant le cadrage (l'analyste valide un comportement, pas un document) ;
2. les tests de bout en bout de l'application générée ;
3. le jeu tenu à l'écart des agents pour les règles `toImplement`.

C'est la brique qui manque à defar par rapport aux meilleures spécifications en prose (section 2), et celle qui rend la vérification indépendante possible (section 3.3). Elle prolonge le principe 8 de `docs/studio.md` (« demander des cas concrets plutôt que des confirmations ») et les « cas d'essai éventuellement enregistrés » du parcours « Essayer ».

### R4. Dériver les tests du modèle, de façon déterministe

Sans LLM : tests de validation à partir des règles JSON Logic (y compris par propriétés : générer des données autour des bornes), tests de chemins à partir de la machine à états du workflow, tests de la matrice rôles × fonctionnalités, tests des filtres d'accès aux données, tests de contrat de l'API. Ces tests ne peuvent pas être « arrangés » par un agent puisqu'aucun agent ne les écrit ni ne les voit comme modifiables [E19].

### R5. Analyser le modèle avant de générer

Kiro a montré l'intérêt de chercher contradictions et trous dans les exigences avant d'écrire du code [E6]. defar peut le faire sans l'étape fragile de traduction par LLM, puisque les règles sont déjà en JSON Logic et les workflows déjà des machines à états : états inatteignables, transitions sans rôle ni condition satisfiable, conditions contradictoires entre règles de validation, rôle sans accès à l'écran qui porte sa transition, approbateur indéterminable, attribut requis jamais saisi par aucun écran. Ces contrôles s'ajoutent au validateur global comme avertissements, et l'assistant de cadrage les transforme en questions à l'analyste (avec demande d'un exemple).

### R6. Construire la chaîne de fabrication comme du code ordinaire

Un script déterministe (Node, comme le reste) enchaîne : valider → analyser → générer → compiler → tests dérivés → pour chaque `toImplement` : session d'agent neuve, bornée → contrôles → scénarios → analyse de sécurité → bon de livraison. Règles tirées de [P4][P5][P10][E18] :

- aucun LLM ne décide de l'étape suivante ni de la fin d'une étape ;
- une étape est finie quand ses contrôles passent, jamais sur la parole de l'agent ;
- nombre de reprises borné, puis remontée à un humain avec le dossier ;
- l'agent n'a le droit d'écrire que dans le fichier de la règle (porte dure : droits de fichiers ou hook, pas consigne) ; contrôle de non-suppression et de non-contournement (corps vide, cas particuliers codés en dur) ;
- les exemples du contrat sont visibles de l'agent ; une partie des scénarios et les tests par propriétés lui sont cachés ;
- relecteur séparé, en contexte neuf, si possible avec un autre modèle ;
- état sur disque, reprise après incident.

### R7. Exposer les opérations d'édition comme outils typés et comme lot

Pour l'assistant de cadrage : les opérations de `src/edition.js` comme outils (schémas générés depuis les opérations, ce qui est déjà prévu), plus une opération « appliquer un lot » qui prend une liste d'opérations, les applique de façon atomique et rend les anomalies du validateur. Moins de tours, validation d'ensemble, et le lot est l'objet « proposition » que l'analyste accepte ou refuse [E39][E40][P9]. L'agent n'écrit jamais les fichiers JSON directement. Conserver le journal des opérations comme enregistrement du changement (l'équivalent du dossier `changes/` d'OpenSpec, en typé).

### R8. Donner à l'agent une carte, pas le modèle entier

Pour une règle `toImplement`, le contexte est généré à partir du modèle : le contrat, la tranche du domaine concernée, les ports des sources de données, deux implémentations de référence. Pas de fichier d'instructions général qui grossit [E14][P10][E3]. Rédiger les messages du validateur et des contrôles pour qu'ils portent la correction attendue, dans une forme exploitable par un agent (pointeur vers l'élément, opération suggérée) en plus de la formulation pour l'analyste.

### R9. Garder le moteur remplaçable par une interface étroite

Une interface « implémenteur » (entrée : paquet de contrat ; sortie : fichiers dans les chemins autorisés et compte rendu) avec des profils par agent en ligne de commande, comme `bmad-loop` et Attractor [P4][P5]. Livrer les consignes au format Agent Skills [E43]. Ne pas dépendre du décodage contraint d'un fournisseur : la validation reste dans la couche déterministe de defar [E26][E30].

### R10. Mesurer, et réduire la surface non déterministe

- Constituer un petit banc interne (les règles `toImplement` de `gestion-salles` et d'une ou deux autres applications, avec tests de référence) : taux de réussite au premier essai, nombre de tours, coût, durée. Retirer un composant du harnais à la fois pour savoir lequel porte réellement [P11].
- Suivre les règles `toImplement` qui reviennent d'une application à l'autre (chevauchement de créneaux, unicité sur période, plafond cumulé) et les promouvoir en règles prédéfinies du catalogue ou en opérateurs de la bibliothèque fermée. Chaque promotion retire du travail aux agents. C'est la version defar de « quand la documentation ne suffit pas, on promeut la règle en code » [P10].
- Contrôles de sécurité (analyse statique, dépendances) comme portes de la chaîne ; l'authentification OIDC et les droits vivent dans le socle généré, jamais dans du code d'agent [E24].

### Ce que le bon de livraison devrait contenir

Empreinte du modèle et version du générateur ; résultat du validateur et de l'analyse ; pour chaque règle `toImplement` : empreinte du contrat, exemples et propriétés passés, verdict du relecteur, nombre de tours ; scénarios passés et échoués ; résultat de l'analyse de sécurité ; hypothèses encore ouvertes. C'est ce document, et non le code, que l'humain signe [P6][E10].

## 10. Choix à faire trancher

| Choix | Proposition | Raison |
|---|---|---|
| Forme des exemples et scénarios dans le métamodèle | Éléments typés (`scenarios.json` par fonctionnalité, `examples` dans chaque règle), références par nom | Vérifiables par le validateur, suivis par le renommage, générables en tests ; pas de Gherkin en texte libre. |
| Qui implémente les règles `toImplement` | Un agent, par défaut ; un développeur seulement sur remontée de la chaîne | Objectif d'usine ; la passation au développeur décrite dans `docs/studio.md` devient le chemin d'exception. |
| Signature humaine | Maintenue sur le bon de livraison au départ ; levée règle par règle quand le banc interne le justifie | Les mesures indépendantes ne permettent pas encore de s'en passer [E17][E23]. |
| Harnais pour les règles | Agent en ligne de commande lancé sans interface par la chaîne, derrière l'interface « implémenteur » ; profil par défaut à choisir avec le fournisseur du modèle | Remplaçabilité ; pas de dépendance à un IDE (Kiro) ni à une plateforme propriétaire (Tessl). |
| Langage cible du code des règles | Fonctions pures dans le langage principal de la pile, signature générée, sans dépendance au framework | Technologies courantes mieux maîtrisées par les modèles [P10] ; facilite le test et le changement de pile. |

## Limites

- **Sources non lues.** martinfowler.com, arxiv.org, simonwillison.net, kiro.dev, thoughtworks.com, openai.com et anthropic.com sont filtrés par le réseau de la session. L'article de Böckeler, tous les articles arXiv, la documentation de Kiro et le Radar Thoughtworks sont cités d'après des extraits de recherche. Les deux articles d'OpenAI et d'Anthropic ont été lus dans des copies tierces sur GitHub, dont la fidélité à l'original n'a pas été contrôlée. Pour une relecture complète, il faudrait autoriser ces hôtes dans les réglages réseau de la session.
- **Budget de recherche atteint.** La limite de recherches de la session (partagée entre agents) a été atteinte avant deux vérifications : l'attribution exacte à Böckeler de la phrase sur « les défauts du MDD et des LLM », et la date et l'auteur du billet Thoughtworks [E4].
- **Prépublications et sources d'éditeurs.** La majorité des chiffres de la section 6 et plusieurs de la section 3 viennent de prépublications non relues par des pairs, souvent à un seul auteur. Les chiffres de Kiro (60 %), de Tessl (850 pull requests), de StrongDM (1 000 $ par jour), de `mxcli` (5 à 10 fois plus dense), de CodeAssure et de Veracode viennent des éditeurs concernés.
- **Aucune étude ne compare directement** une fabrique à modèle validé et génération déterministe avec un outil SDD en prose, sur des applications de gestion. La lecture de la section 8 est une inférence à partir d'études voisines.
- **L'étude ESEM 2026** ne mesure pas les outils SDD eux-mêmes (aucun dépôt de l'échantillon ne les utilise) ; elle invalide la promesse générale « écrire des spécifications réduit les défauts », pas un outil particulier.
- **Aucune donnée trouvée** sur l'effet propre de la notation EARS ou de Gherkin par rapport à la prose libre, ni sur l'effet de la longueur d'une spécification sur la qualité du code produit par un agent.
- **Versions, prix et statuts** changent vite : Spec Kit a publié sept versions entre le 16 novembre et le 2 décembre 2026 ; BMAD v7 date de cinq jours ; les annonces de re:Invent 2026 datent de la semaine. Les prix de Kiro sont relevés sur des sites tiers (l'un daté du 3 décembre 2026).
- **Les dates de version d'OpenSpec** ne figurent pas dans son journal ; la version 2.3.0 est celle du dépôt au 4 décembre 2026.
- **Les recommandations R2 à R5** proposent des ajouts au métamodèle qui n'ont pas été confrontés aux schémas existants ; elles sont à instruire avant décision.

## Sources

### Sources primaires lues le 4 décembre 2026 [lu]

- **[P1]** GitHub Spec Kit : README, CHANGELOG (v1.4.7 du 2 déc. 2026 ; v1.0.0 du 21 août 2026 ; `converge` ajouté en v0.11.2 du 18 juin 2026), `templates/spec-template.md`, `templates/commands/analyze.md`, `templates/commands/converge.md`. https://github.com/github/spec-kit
- **[P2]** OpenSpec : README, `docs/concepts.md`, `docs/commands.md`, CHANGELOG (2.0.0 à 2.3.0). https://github.com/Fission-AI/OpenSpec
- **[P3]** BMAD Method : README, CHANGELOG (v7.0.0 du 29 nov. 2026 ; v7.2.0 du 3 déc. 2026 ; v6.12.0 du 3 sept. 2026). https://github.com/bmad-code-org/BMAD-METHOD
- **[P4]** bmad-loop : README. https://github.com/bmad-code-org/bmad-loop
- **[P5]** StrongDM Attractor : README, `attractor-spec.md`. https://github.com/strongdm/attractor
- **[P6]** spec-compare (comparatif indépendant de 24 outils, source secondaire) : README, `docs/critical-analysis.md`, `docs/tools/kiro.md`, `docs/tools/tessl.md`, `docs/reassessment-2026-05-31.md` (31 mai 2026), `docs/memex-review.md` (12 août 2026). https://github.com/cameronsjo/spec-compare
- **[P7]** Superpowers : README. https://github.com/obra/superpowers
- **[P8]** Spec Kitty : README. https://github.com/Priivacy-ai/spec-kitty
- **[P9]** mxcli (Mendix Labs) : README. https://github.com/mendixlabs/mxcli
- **[P10]** OpenAI, R. Lopopolo, « Harness engineering: leveraging Codex in an agent-first world », 11 fév. 2026. https://openai.com/index/harness-engineering/ ; lu dans la copie https://github.com/celesteanders/harness/blob/main/docs/research/260211_openai_harness_engineering_codex.md
- **[P11]** Anthropic, P. Rajasekaran, « Harness design for long-running application development », 24 mars 2026. https://www.anthropic.com/engineering/harness-design-long-running-apps ; lu dans la copie https://github.com/celesteanders/harness/blob/main/docs/research/260324_anthropic_harness_design.md
- **[P12]** Supplément de l'étude « Fixed or Deleted? » (données par exécution, conflit d'intérêts déclaré). https://github.com/CodeAssureLabs/external-feedback-coding-agents

### Extraits de recherche, pages non lues [extrait]

- **[E1]** B. Böckeler, « Understanding Spec-Driven-Development: Kiro, spec-kit, and Tessl », martinfowler.com, octobre 2025 (date d'après connaissance du modèle). https://www.martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html
- **[E2]** « Spec-Driven Development: From Code to Contract in the Age of AI Coding Assistants », arXiv 2602.00180, début 2026. https://arxiv.org/abs/2602.00180
- **[E3]** Thoughtworks Technology Radar vol. 35, 4 nov. 2026. https://www.thoughtworks.com/content/dam/thoughtworks/documents/radar/2026/11/tr_technology_radar_vol_35_en.pdf ; https://www.thoughtworks.com/radar/techniques/spec-driven-development
- **[E4]** Thoughtworks, « Spec-driven development: Unpacking one of 2025's key new AI-assisted engineering practices », fin 2025. https://www.thoughtworks.com/en-us/insights/blog/agile-engineering-practices/spec-driven-development-unpacking-2025-new-engineering-practices
- **[E5]** Kiro : https://kiro.dev/docs/specs/correctness/ ; https://kiro.dev/blog/general-availability/ (17 nov. 2025) ; https://kiro.dev/changelog/ide/0-12/ (mai 2026) ; https://kiro.dev/blog/faster-smarter-specs/ ; retour d'usage : https://developer.mamezou-tech.com/en/blogs/2025/12/17/kiro_ide_pbt/ (17 déc. 2025)
- **[E6]** The New Stack, « AWS found bugs in 60% of software requirements… », 15 mai 2026. https://thenewstack.io/kiro-requirements-analysis-automated-reasoning/ ; K. Hodo, août 2026 : https://keithhodo.dev/posts/requirements-analysis-agentic-clis
- **[E7]** Prix de Kiro (sites tiers, l'un relevé le 3 déc. 2026) : https://kirotutorial.com/credits-and-pricing/ ; https://whizi.io/resources/kiro-pricing/
- **[E8]** re:Invent 2026 : https://siliconangle.com/2026/12/03/aws-executives-provable-trust-ai-agents-production-awsreinvent/ (3 déc. 2026) ; https://www.heise.de/en/news/AWS-expands-agentic-development-tools-with-Kiro-Crew-Project-C2-and-Amplify-11547717.html (déc. 2026)
- **[E9]** Tessl : https://sdtimes.com/ai-native-software-development/tessl-launches-software-factory-platform-to-support-ai-codings-transition-from-assistance-to-execution/ (automne 2026) ; https://tessl.io/podcast/121 ; https://codemyspec.com/blog/tessl-review (2026) ; https://tessl.io/
- **[E10]** S. Willison, « How StrongDM's AI team build serious software without even looking at the code », 7 fév. 2026. https://simonwillison.net/2026/Feb/7/software-factory/ ; « The Five Levels », 28 janv. 2026 (essai de D. Shapiro du 23 janv. 2026). https://simonwillison.net/2026/Jan/28/the-five-levels/
- **[E11]** D. Horthy, « Harness Engineering Is Not Enough: Why Software Factories Fail », AI Engineer, été 2026. https://ai.engineer/talks/Ib5GBkD555M-harness-engineering-is-not-enough-why-software
- **[E12]** F. Zaninotto, Marmelab, 12 nov. 2025 : https://marmelab.com/blog/2025/11/12/spec-driven-development-waterfall-strikes-back ; Scott Logic, 26 nov. 2025 : https://blog.scottlogic.com/2025/11/26/putting-spec-kit-through-its-paces-radical-idea-or-reinvented-waterfall.html ; M. Brooker, 9 avr. 2026 : https://brooker.co.za/blog/2026/04/09/waterfall-vs-spec
- **[E13]** B. Hill, « Specification Artifacts in Open-Source Pull Request Workflows Do Not Reduce Defects », ESEM 2026. https://drops.dagstuhl.de/entities/document/10.4230/LIPIcs.ESEM.2026.84
- **[E14]** Gloaguen et al. (ETH Zurich), « Evaluating AGENTS.md », arXiv 2602.11988, fév. 2026. https://arxiv.org/abs/2602.11988
- **[E15]** S. Dhuri, « Markdown Is Not a Firewall », arXiv 2611.27112, nov. 2026. https://arxiv.org/abs/2611.27112
- **[E16]** Abdo et Brom, « A Gated Spec-Driven Workflow: An Audit-Trail Study of Coding-Agent Work », arXiv 2611.05094, 3 nov. 2026. https://arxiv.org/abs/2611.05094
- **[E17]** Cuadron et Gupta, « Built on Broken Assumptions (BOBA) », arXiv 2611.02207, 1er nov. 2026. https://arxiv.org/abs/2611.02207
- **[E18]** L. Wynter, « Fixed or Deleted? External Feedback Lets Cheaper AI Coding Agents Repair Rule Violations », arXiv 2611.29162, nov. 2026. https://arxiv.org/abs/2611.29162
- **[E19]** Zhong, Raghunathan, Carlini, « ImpossibleBench », arXiv 2510.20270, oct. 2025. https://arxiv.org/abs/2510.20270
- **[E20]** Jin et Chen, « Uncovering Systematic Failures of LLMs in Verifying Code Against Natural Language Specifications », arXiv 2508.12358, août 2025. https://arxiv.org/abs/2508.12358
- **[E21]** S. Panda, « Citation Discipline in Spec-Driven Development », arXiv 2606.30689, juin 2026. https://arxiv.org/abs/2606.30689
- **[E22]** Tufano et al. (Google), « Grounding AI Agents in Contracts: An Empirical Evaluation of Spec-Driven Test Generation », SpecOps '26, arXiv 2608.17177, août 2026. https://arxiv.org/abs/2608.17177
- **[E23]** Vibe Code Bench, arXiv 2603.04601 : https://arxiv.org/abs/2603.04601 ; BackendForge, arXiv 2607.11042 : https://arxiv.org/html/2607.11042 ; VISTA, arXiv 2605.26144 : https://arxiv.org/abs/2605.26144
- **[E24]** Veracode, « 2026 GenAI Code Security Report », 28 juil. 2026 : https://www.veracode.com/blog/2026-genai-code-security-report ; mise à jour d'octobre 2026 : https://veracode.com/press-release/veracode-finds-first-meaningful-gain-in-ai-code-security-since-2025-as-average-pass-rate-hits-62
- **[E25]** DORA (InfoQ, mai 2026) : https://www.infoq.com/news/2026/05/dora-roi-ai-assisted-dev-report/ ; METR, nov. 2026 : https://x.com/METR_Evals/status/2123865030542364965
- **[E26]** « Metamodel-Guided LLM Decoding for Consistent DSL Generation », arXiv 2610.29749, oct. 2026. https://arxiv.org/abs/2610.29749
- **[E27]** ATLAS, « Metamodel-Guided Model Generation with Layered Constraints », arXiv 2510.25890. https://arxiv.org/abs/2510.25890
- **[E28]** « Anka: A Domain-Specific Language for Reliable LLM Code Generation », arXiv 2512.23214, déc. 2025. https://arxiv.org/abs/2512.23214
- **[E29]** Mündler et al., « Type-Constrained Code Generation with Language Models », PLDI 2025, arXiv 2504.09246. https://arxiv.org/abs/2504.09246
- **[E30]** Tam et al., « Let Me Speak Freely? », EMNLP 2024 (Industry), arXiv 2408.02442. https://arxiv.org/abs/2408.02442
- **[E31]** « Does ISO-Grounded NFR Specification Improve LLM Code Generation? », arXiv 2608.13742, août 2026. https://arxiv.org/abs/2608.13742
- **[E32]** Feng, Chen, Meyer, Mussbacher, « LLM-Assisted Repository-Level Generation with Structured Spec-Driven Engineering », FSE Companion '26, arXiv 2605.02455, 4 mai 2026. https://arxiv.org/abs/2605.02455
- **[E33]** H. Yeung, « Managing Specification, Not Code », arXiv 2612.01657, 1er déc. 2026. https://arxiv.org/abs/2612.01657
- **[E34]** Calamo, Mecella, Snoeck, « Is there a future for models in the LLM era? », arXiv 2609.35281, sept. 2026. https://arxiv.org/abs/2609.35281
- **[E35]** « A Hybrid Approach for EMF Code Generation: Code Templates Meet Large Language Models », arXiv 2512.05498, déc. 2025. https://arxiv.org/abs/2512.05498
- **[E36]** Kirchhof, Netz, Mertens, Rumpe, « From Unfinished to Done: Bridging the MDE Implementation Gap with Constrained LLMs », MODELS 2026. https://dl.acm.org/doi/10.1145/3822455.3830316
- **[E37]** « Compiled AI: Deterministic Code Generation for LLM-Based Workflow Automation », arXiv 2604.05150, avr. 2026. https://arxiv.org/abs/2604.05150
- **[E38]** Kutschka et Geiger, « Notation Matters », arXiv 2605.29676, 28 mai 2026. https://arxiv.org/abs/2605.29676
- **[E39]** Xu et al., « The Devil Is in the Interface », arXiv 2608.11386, 11 août 2026. https://arxiv.org/abs/2608.11386
- **[E40]** Anthropic, « Code execution with MCP » : https://www.anthropic.com/engineering/code-execution-with-mcp ; Red Hat, 23 avr. 2026 : https://next.redhat.com/2026/04/23/how-sandboxed-python-reduces-tool-schema-overhead-in-ai-agents/
- **[E41]** H. Grabowski, « The Spec Growth Engine », arXiv 2606.27045 (juin 2026) et 2610.11725 (oct. 2026) : https://arxiv.org/abs/2606.27045 ; « A Deterministic Control Plane for LLM Coding Agents », arXiv 2606.26924 : https://arxiv.org/abs/2606.26924
- **[E42]** Pourrissement du contexte : https://arxiv.org/html/2607.17937 (juil. 2026) ; https://arxiv.org/pdf/2609.01660 (sept. 2026)
- **[E43]** Anthropic, don d'Agent Skills à l'Agentic AI Foundation, octobre 2026 (date d'après une source secondaire). https://www.anthropic.com/news/donating-agent-skills-to-the-agentic-ai-foundation
- **[E44]** Mendix : https://blogs.sw.siemens.com/news/mendix-roadmap-from-low-code-to-agentic-business-outcomes/ ; https://docs.mendix.com/refguide/agentic-development/ ; https://www.mendix.com/blog/mendix-release-11-12/ (2026)
- **[E45]** « Agentic Property-Based Testing », arXiv 2510.09907, oct. 2025 : https://arxiv.org/abs/2510.09907 ; https://red.anthropic.com/2026/property-based-testing (14 janv. 2026)
- **[E46]** Comparatifs et retours d'usage divers (qualité inégale, parfois commerciaux) : https://www.augmentcode.com/tools/best-spec-driven-development-tools ; https://levelop.dev/blog/spec-driven-development-tools-compared ; https://codemyspec.com/blog/bmad-method-explained ; https://dev.to/givip/bmad-ate-my-month-when-spec-driven-development-is-too-much-5806 ; https://sddobservatory.com/frameworks/spec-kit/ ; https://code.claude.com/docs/en/hooks

### Notes voisines dans le dépôt

- `research_notes/Parcours analyste fabrique applicative/parcours_conversationnels_ia.md`, section 5 : comment les plateformes low-code gardent la génération ancrée (éléments natifs du métamodèle plutôt que code libre).
- `research_notes/Parcours analyste fabrique applicative/regles_et_passation.md`, sections 3 et 4 : passation analyste → développeur, « generation gap », zones protégées.
