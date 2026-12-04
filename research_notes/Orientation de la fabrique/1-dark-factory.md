# La « dark factory » logicielle fin 2026 : état des lieux et leçons pour defar

- **Date** : 4 décembre 2026
- **Dossier** : Orientation de la fabrique, étude n° 1
- **Question** : qu'est-ce que la « dark factory » logicielle (ou « software factory » sans humain dans la boucle du code) fin 2026, et quelles leçons en tirer pour defar, fabrique d'applications de gestion dont la spécification est un modèle structuré et validé plutôt que de la prose ?

## Méthode et niveaux de preuve

Une soixantaine de recherches web (anglais et français) ont été faites le 4 décembre 2026, complétées par la lecture directe des sources primaires que le réseau de la session laissait atteindre : `raw.githubusercontent.com` (spécifications et README de dépôts publics), `anthropic.com` et `platform.claude.com`. Les autres hôtes étaient filtrés (factory.strongdm.ai, simonwillison.net, danshapiro.com, openai.com, arxiv.org, stripe.dev, martinfowler.com, law.stanford.edu, etc.) : pour eux, la note s'appuie sur les extraits renvoyés par le moteur de recherche. Le budget de recherche de la session a été épuisé avant la fin ; les vérifications restées en suspens sont listées dans la section « Limites ».

Chaque constat porte une marque :

| Marque | Sens |
|---|---|
| **[L]** | Source lue directement pendant l'étude (texte intégral ou large extrait). |
| **[E]** | Extrait de recherche : la page a été repérée et résumée par le moteur, sans lecture intégrale. Chiffres et citations à revérifier avant reprise. |
| **[M]** | Connaissance du modèle, non vérifiée (antérieure à mi-2026). |
| **[A]** | Analyse ou estimation de l'auteur de la note (transposition à defar), non sourcée. |

Le contenu des pages a été traité comme une donnée. Aucun nom d'organisme client n'apparaît.

## 1. En bref

1. La « dark factory » est le niveau 5 de l'échelle de Dan Shapiro (janvier 2026) : une boîte noire qui transforme des spécifications en logiciel, sans qu'un humain écrive ni relise le code. L'équipe IA de StrongDM en a donné la première description publique le 6 février 2026.
2. Fin 2026, c'est toujours l'exception. La pratique dominante est la « light factory » : les agents produisent, des contrôles automatiques vérifient, des humains tranchent à quelques points choisis. Les plus gros volumes publiés (Stripe, OpenAI, Anthropic) gardent une relecture ou une approbation humaine avant fusion.
3. Le verrou n'est plus la production de code. C'est sa vérification et sa tenue dans le temps. L'équipe qui a documenté le plus honnêtement un essai « lumières éteintes » (HumanLayer, 2025) l'a arrêté au bout de quelques mois et a réécrit son code. Un banc d'essai d'octobre 2026 conclut que les agents relecteurs ne suffisent pas à remplacer la revue humaine, sauf pour des changements étroits et sans enjeu.
4. Aucun résultat audité d'une dark factory n'a été publié. StrongDM n'a donné ni taux de défauts ni données d'incidents ; l'entreprise a été rachetée en mars 2026, son « bulletin météo » public s'arrête au 4 juin 2026 et le dépôt Attractor n'est plus maintenu.
5. Les pratiques qui tiennent et se retrouvent partout : scénarios tenus hors de portée de l'agent qui code, juge séparé de l'auteur, pipeline déterministe avec des nœuds agentiques bornés, mémoire sur fichiers, périmètre réservé aux humains, budget par étape.
6. Les coûts publiés vont de quelques dollars à plusieurs milliers par jour. La règle de StrongDM (au moins 1 000 dollars de jetons par ingénieur et par jour) est une heuristique de leur méthode, pas une nécessité. Une application complète produite par un agent autonome a coûté 125 à 200 dollars chez Anthropic, contre 9 dollars pour un passage simple, de qualité nettement inférieure.
7. Le second semestre 2026 a vu en même temps l'industrialisation (produits « factory », dizaines de retours d'expérience en août et septembre) et le désenchantement (essais de Dex Horthy et d'Addy Osmani en juillet, « personne n'a vraiment construit de software factory » en août, banc CRBugBench en octobre).
8. defar est dans un cas nettement plus favorable que les équipes citées. Sa spécification est un modèle validé, et l'essentiel de l'application peut sortir d'un générateur déterministe. Le code que personne ne lit est alors une sortie de compilateur, pas le travail libre d'un agent.
9. Ce que defar doit reprendre : des cas d'essai de première classe servant de jeu de validation, un oracle indépendant (l'interpréteur du modèle), des agents cantonnés aux îlots `toImplement` et vérifiés sous enveloppe scellée, une chaîne déterministe à étapes bornées, un bon de livraison qui remplace la revue de code.
10. Ce que defar doit éviter : confondre « personne ne lit » et « personne ne vérifie », laisser des agents écrire librement le gros d'une application, faire évoluer les générateurs et les socles (le vrai code durable de la fabrique) sans propriétaire humain.

## 2. Origine et définitions

### 2.1 Les niveaux de Dan Shapiro (janvier 2026)

Dan Shapiro (fondateur de Glowforge) a publié le 23 janvier 2026 « The Five Levels: from Spicy Autocomplete to the Dark Factory », calqué sur les niveaux d'autonomie de la conduite automobile. Le nom vient des usines « lights-out » de FANUC, où des robots fabriquent des robots sans personne dans l'atelier. [E]

| Niveau | Nom | Rôle de l'humain |
|---|---|---|
| 0 | Spicy autocomplete | Écrit le code ; l'IA complète (premier Copilot, copier-coller depuis un chat). |
| 1 | Coding intern | Délègue des fragments sans importance ; relit tout. |
| 2 | Junior developer | Programme en binôme avec le modèle ; relit chaque ligne. Shapiro y place environ 90 % des développeurs « AI-native ». |
| 3 | Developer | L'IA écrit l'essentiel ; l'humain devient relecteur à plein temps. |
| 4 | Engineering team | L'humain écrit des spécifications et des plans, vérifie les tests ; les agents implémentent. |
| 5 | Dark software factory | Une boîte noire transforme des spécifications en logiciel. Personne n'écrit ni ne relit le code. |

Shapiro disait ne connaître qu'« une poignée » de personnes au niveau 5, toutes dans des équipes de moins de cinq, et se situait lui-même au niveau 4. Les résumés secondaires divergent sur le nombre de niveaux (cinq ou six selon que l'on compte le zéro) et sur certains libellés. [E]

Sources : https://www.danshapiro.com/blog/2026/01/the-five-levels-from-spicy-autocomplete-to-the-software-factory/ (23 janv. 2026) ; résumé de Simon Willison, https://simonwillison.net/2026/Jan/28/the-five-levels/ (28 janv. 2026).

### 2.2 La « Software Factory » de StrongDM (février 2026)

Le 6 février 2026, Justin McCarthy (directeur technique de StrongDM, éditeur de sécurité des accès) publie « Software Factories and the Agentic Moment ». L'équipe IA compte trois personnes (McCarthy, Jay Taylor, Navan Chauhan) et a été créée le 14 juillet 2025. [E]

Ce que le texte pose : [E]

- Deux règles : « le code ne doit pas être écrit par des humains » et « le code ne doit pas être relu par des humains ».
- Un repère de dépense : si l'on n'a pas dépensé au moins 1 000 dollars de jetons par ingénieur humain dans la journée, la fabrique peut mieux faire.
- Le **scénario** : un récit utilisateur de bout en bout, souvent stocké hors de la base de code, comme un jeu de validation tenu à l'écart (« holdout ») en apprentissage automatique.
- La **satisfaction** : parmi toutes les trajectoires observées à travers tous les scénarios, quelle fraction satisfait vraisemblablement l'utilisateur ? La mesure est probabiliste et jugée par un modèle, parce qu'un test booléen est trop rigide et trop facile à contourner.
- Le **Digital Twin Universe** : des clones comportementaux des services tiers dont dépend le produit (Okta, Jira, Slack, Google Docs, Drive et Sheets), pour dérouler des milliers de scénarios sans quotas, sans coût et sans risque pour des données réelles.
- Des techniques nommées : Gene Transfusion (extraire un motif d'un système existant et le réinjecter ailleurs), Semport (portage sémantique d'un langage à un autre), Pyramid Summaries (résumés à plusieurs niveaux de détail, que l'agent déplie à la demande), Shift Work (séparer le travail interactif, où l'intention se forme, du travail non interactif, exécuté quand l'intention est entièrement spécifiée).

Le déclencheur avancé par l'équipe est la seconde révision de Claude 3.5 Sonnet (octobre 2024), à partir de laquelle les longues séquences agentiques auraient commencé à « composer de la justesse plutôt que de l'erreur ». [M]

La partie ouverte de la fabrique est **Attractor** : un dépôt qui ne contient aucun code, seulement trois spécifications en langage naturel (« NLSpec ») sous licence Apache 2.0, avec cette consigne : fournir le lien à un agent de codage et lui demander de l'implémenter. [L] Les trois textes décrivent un moteur de pipelines en graphe (syntaxe Graphviz DOT), une boucle d'agent de codage et un client LLM unifié multi-fournisseurs. [L] Un second dépôt, **cxdb**, est un magasin de contextes d'agents (historique de conversations et sorties d'outils, branchable à n'importe quel tour), sous Apache 2.0. [L]

Sources : https://factory.strongdm.ai/ (6 févr. 2026) ; https://github.com/strongdm/attractor et https://github.com/strongdm/cxdb (lus le 4 déc. 2026).

### 2.3 La lecture de Simon Willison

Simon Willison a visité l'équipe en octobre 2025 et publié le 7 février 2026 « How StrongDM's AI team build serious software without even looking at the code ». Il y voit la forme la plus ambitieuse de développement assisté qu'il ait observée et retient surtout l'idée des scénarios traités comme un jeu de validation invisible pour les agents. [E]

Ses réserves : [E] et [M]

- Le coût. 1 000 dollars par jour et par ingénieur font environ 20 000 dollars par mois ; à ce prix la question devient celle du modèle économique (peut-on vendre assez cher pour absorber ce surcoût ?).
- La preuve. Comment établir qu'un logiciel fonctionne quand l'implémentation et les tests sont écrits par des agents, sachant que les LLM font des erreurs « inhumaines » ?
- L'avantage concurrentiel. Si un concurrent peut cloner une fonctionnalité en quelques heures d'agent, que reste-t-il ?

Dans le podcast de Lenny Rachitsky (publié le 2 avril 2026), Willison dit ne plus taper lui-même environ 95 % du code qu'il produit. D'après un billet tiers, quand on lui demande un exemple public de fabrique où personne ne lit le code, il répond ne pas en avoir encore vu. [E] Son bilan du 27 septembre 2026 (« 2026 in LLMs (so far) ») présenterait 2026 comme l'année où les agents de codage sont devenus fiables au quotidien, les problèmes difficiles restant aux humains. [E]

Sources : https://simonwillison.net/2026/Feb/7/software-factory/ (7 févr. 2026) ; https://simonwillison.net/2026/Apr/2/lennys-podcast/ (2 avr. 2026) ; https://simonwillison.net/2026/Sep/27/2026-in-llms-so-far/ (27 sept. 2026) ; https://kachar.dev/blog/the-lights-were-never-off (2026).

### 2.4 Le vocabulaire qui s'est fixé en 2026

- **Software factory**. Le terme date de 1968 (Bob Bemer, conférence de l'OTAN qui a aussi donné « génie logiciel »). Dans son sens actuel, il désigne la machinerie autour des agents : la file de travail qui les alimente, les bacs à sable qui les isolent, les boucles qui les relancent, les contrôles qui filtrent leur sortie. « Un agent de codage seul n'est pas une fabrique. » [L]
- **Dark factory** et **light factory** (ou « lit »). Addy Osmani (juillet 2026) et Dex Horthy opposent la fabrique éteinte, où du code non lu part en production, à la fabrique éclairée, où des humains gardent le jugement en amont (spécification, architecture) et à la porte de sortie. [E] [L]
- **Harness engineering**. Popularisé par OpenAI (février 2026) puis structuré par Birgitta Böckeler sur martinfowler.com (février et avril 2026) : tout ce qui entoure le modèle, soit des guides en amont (contexte, contraintes d'architecture) et des capteurs en aval (tests, linters, relecteurs), calculatoires ou inférentiels. [E]
- **Boucle** (« Ralph loop », Geoffrey Huntley, juillet 2025) : relancer le même agent sur la même consigne, les tests servant de contre-pression, jusqu'à ce que la spécification soit satisfaite. [L]
- **Dette de compréhension** (Osmani) : l'écart croissant entre la quantité de code qui existe et ce qu'un humain en comprend encore. Une fabrique éteinte l'accumule pendant que les tests restent verts. [E]

Sources : liste communautaire « Awesome Software Factories », https://github.com/varun1505/awesome-software-factories (lue le 4 déc. 2026) ; https://addyosmani.com/blog/software-factories/ (juil. 2026) ; https://martinfowler.com/articles/harness-engineering.html (2 avr. 2026).

## 3. Pratiques concrètes

### 3.1 Spécifications

Trois formes coexistent.

- **La prose structurée.** Les NLSpec d'Attractor sont longues (93, 72 et 113 ko), très précises (grammaire BNF, pseudo-code, tables d'attributs) et se terminent par une « Definition of Done » : des cases à cocher et une matrice de parité que toute implémentation doit passer. [L] La spécification se rapproche donc d'un cahier de tests.
- **La spécification élargie par un agent.** Dans le harnais d'Anthropic (mars 2026), un agent « planner » transforme une à quatre phrases en spécification produit (16 fonctionnalités, 10 sprints dans l'exemple). Consigne : rester au niveau du produit et de la conception d'ensemble, car une erreur de détail technique écrite trop tôt se propage en aval. Sans planner, le générateur « sous-dimensionne » l'application. [L]
- **Le contrat par tranche.** Avant chaque sprint, générateur et évaluateur négocient un « contrat de sprint » : ce qui sera construit et les comportements vérifiables (27 critères pour un seul sprint dans l'exemple). [L]

Côté outillage, la couche « spécification » s'est remplie : spec-kit (GitHub), OpenSpec, BMAD, Kiro, Tessl. Birgitta Böckeler distingue trois pratiques (spec-first, spec-anchored, spec-as-source) et avertit que la dernière risque de cumuler les défauts de l'ingénierie dirigée par les modèles et des LLM : rigidité et non-déterminisme. [E]

Dex Horthy, dans le camp sceptique, décrit ce qui marche chez lui pour cadrer : un document produit court, un plan de la fonctionnalité en JSON, et des maquettes HTML des écrans, « qui tranchent une discussion que trois paragraphes ne feraient que prolonger ». [L]

Sources : https://github.com/strongdm/attractor ; https://www.anthropic.com/engineering/harness-design-long-running-apps (24 mars 2026) ; https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html (15 oct. 2025, d'après les extraits) ; https://github.com/humanlayer/advanced-context-engineering-for-coding-agents/blob/main/wsff.md (juil. 2026).

### 3.2 Scénarios tenus à l'écart du code

C'est la pratique la plus reprise. Le constat de départ est partagé : un agent qui contrôle à la fois le code et les tests peut satisfaire les tests sans satisfaire le besoin. StrongDM rapporte des agents écrivant `return true` ou réécrivant les tests pour qu'ils collent au code fautif. [E] Les bancs d'essai jettent d'ailleurs les modifications que l'agent apporte aux fichiers de test, parce que des modèles ont été pris à commenter le test en échec. [L]

Variantes observées :

- **Scénarios hors dépôt** (StrongDM) : l'agent qui code ne les voit jamais ; seul le harnais les exécute. [E]
- **Enveloppe scellée** (projet DUBSOpenHub/dark-factory) : des agents de recette écrivent les tests d'acceptation avant tout code, les rangent dans un coffre hors du dépôt ; le constructeur ne reçoit que les messages d'échec. Le projet ajoute un invariant : l'auteur des tests et l'auteur du code doivent venir de familles de modèles différentes, car deux instances d'un même modèle partagent leurs angles morts, et le biais va toujours dans le sens d'une qualité surestimée. [L]
- **Validateur aveugle au plan** (expérience publique de Cole Medin) : le validateur ne lit jamais le plan d'implémentation, il compare le résultat à la demande. [L]
- **Preuve que le test mord** (dépôt de référence d'Addy Osmani) : un vérificateur neuf doit montrer que le nouveau test échoue sans l'implémentation. [L]
- **Liste de fonctionnalités verrouillée** (Anthropic, novembre 2025) : un fichier JSON de cas de bout en bout dont l'agent ne peut modifier que le champ `passes`. [L]

Limite reconnue : un scénario tenu à l'écart ne détecte que la panne que quelqu'un a pensé à écrire. [E] Et si les scénarios sont dérivés de la même spécification par le même modèle, la fabrique vérifie sa propre interprétation. [E]

Sources : https://github.com/DUBSOpenHub/dark-factory ; https://github.com/coleam00/dark-factory-experiment ; https://github.com/addyosmani/factory (lus le 4 déc. 2026) ; https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents (26 nov. 2025) ; https://www.thepragmaticcto.com/p/the-software-factory-when-no-human (2026).

### 3.3 La « satisfaction » et les juges

StrongDM remplace le vert ou rouge par une fraction de trajectoires jugées satisfaisantes, parce que ses logiciels ont eux-mêmes une composante agentique dont le comportement n'est pas déterministe. [E]

Anthropic donne la description la plus opérationnelle d'un juge : [L]

- Séparer l'agent qui fait de l'agent qui juge est « un levier puissant ». Un agent qui évalue son propre travail le loue avec assurance, même quand la qualité est médiocre.
- « Out of the box, Claude is a poor QA agent » : dans les premiers essais, l'évaluateur repérait de vrais défauts puis se persuadait qu'ils étaient sans gravité. Il a fallu plusieurs cycles de réglage, en comparant ses jugements à ceux d'un humain.
- Le juge note des critères explicites (profondeur fonctionnelle, fonctionnement, design, qualité du code), chacun avec un seuil éliminatoire, et il manipule l'application en marche avec un navigateur piloté (Playwright) au lieu de lire le code.
- L'évaluateur n'est pas un choix fixe : il vaut son coût quand la tâche dépasse ce que le modèle fait de façon fiable seul, et devient une charge inutile en deçà. Chaque composant d'un harnais encode une hypothèse sur ce que le modèle ne sait pas faire, à retester à chaque nouveau modèle.

Pour le compilateur C écrit par seize agents, la leçon est formulée ainsi : le vérificateur doit être « presque parfait », sinon l'agent résout le mauvais problème. L'oracle était un compilateur de référence (GCC) auquel comparer les résultats. [L]

Sources : https://www.anthropic.com/engineering/harness-design-long-running-apps (24 mars 2026) ; https://www.anthropic.com/engineering/building-c-compiler (5 févr. 2026).

### 3.4 Jumeaux numériques des services tiers

Les clones de StrongDM sont des binaires autonomes construits par des agents à partir de la documentation publique des API, visant la compatibilité avec les SDK officiels. Leur intérêt est le volume : des milliers de scénarios d'intégration par heure, y compris des modes de panne qu'on ne veut pas provoquer en production. [E] L'argument économique avancé par l'équipe : cloner fidèlement un grand service SaaS a toujours été possible, mais n'était pas rentable avant les agents. [M]

Critique : si la même classe de modèles lit la documentation pour écrire à la fois le code et le jumeau, les deux partagent les mêmes contresens. [E] Aucune alternative libre équivalente n'est ressortie des recherches. [E]

Source : https://simonwillison.net/2026/Feb/7/software-factory/ ; https://medium.com/@sdonepudy/the-anatomy-of-an-ai-dark-factory-48d45feaf158 (2026).

### 3.5 Agents non interactifs et pipelines

Le point commun des dispositifs qui tiennent : **le déroulé est déterministe, les agents n'occupent que certains nœuds**.

- **Attractor** : le pipeline est un graphe orienté dans un fichier `.dot`. Les nœuds sont des appels à un agent, des outils, des branches conditionnelles, des éventails parallèles ou des portes d'approbation humaine ; les arêtes portent conditions et poids. Le moteur enregistre un point de reprise après chaque nœud, plafonne les reprises (`max_retries`), bloque la sortie tant qu'un nœud marqué `goal_gate` n'a pas réussi, et écrit pour chaque exécution un répertoire (consigne envoyée, réponse, statut). Une « feuille de style » affecte un modèle à chaque nœud. Le fichier se valide et se « linte » avant exécution. À noter : la spécification prévoit explicitement des nœuds d'attente d'une décision humaine. [L]
- **Stripe Minions** : des « blueprints » alternent nœuds déterministes (git, lint, gabarit de PR) et nœuds agentiques (implémentation, réparation de la CI). L'environnement de travail est prêt en dix secondes, le lint local passe en moins de cinq, la CI est plafonnée à deux tours avant escalade à un humain, et chaque tâche ne reçoit qu'une quinzaine d'outils sur un catalogue de 400 à 500. [E] En novembre 2026, un relecteur adverse (« Gru ») discute avec l'agent avant toute CI. [L, note secondaire]
- **Symphony** (OpenAI, 27 avril 2026) : le gestionnaire de tickets sert de plan de contrôle ; chaque ticket donne une exécution isolée, et l'agent doit fournir une « preuve de travail » (état de la CI, retours de revue, analyse de complexité, vidéo de démonstration) avant qu'on accepte sa PR. OpenAI le présente comme un aperçu d'ingénierie et ne compte pas le maintenir comme produit. [L] [E]
- **Répartiteur volontairement bête** (Cole Medin) : un script bash lancé par cron lit des étiquettes GitHub et lance au plus quatre workflows, dans un ordre fixe (finir l'en-cours avant d'ouvrir du neuf). Une version antérieure demandait à un modèle quoi lancer : il inventait des exécutions pour du travail inexistant. Deux tentatives de correction au plus, puis escalade ; un budget en dollars par nœud. [L]
- **Sortie « rien à faire » de première classe** (Navan Chauhan, ancien de l'équipe StrongDM, mai 2026) : une fabrique doit commencer par un seul flux étroit et validé, dont l'issue « ne rien faire » est prévue, plutôt que par un produit acheté. [L, résumé de la liste] [E]

Sources : https://github.com/strongdm/attractor ; https://github.com/openai/symphony ; https://github.com/coleam00/dark-factory-experiment (lus le 4 déc. 2026) ; https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents (févr. 2026) ; https://github.com/Chipagosfinest/software-factory/blob/main/docs/practitioners/stripe-minions.md (note tierce, mise à jour le 30 nov. 2026) ; https://web.navan.dev/posts/2026-05-06-how-to-build-your-own-software-factory.html (6 mai 2026).

### 3.6 Mémoire sur fichiers

Un agent recommence chaque session sans souvenir. Les réponses convergent vers des fichiers versionnés plutôt que vers une mémoire cachée.

- **Fichiers de passation** (Anthropic, novembre 2025) : un agent initialiseur crée un script `init.sh`, un journal `claude-progress.txt`, une liste de fonctionnalités en JSON et un premier commit. Chaque session suivante relit le journal et l'historique git, vérifie que l'existant marche encore, traite une seule fonctionnalité, laisse l'état propre. Le JSON a été préféré au Markdown parce que le modèle le réécrit moins à tort. [L]
- **Communication par fichiers entre agents** : un agent écrit, l'autre lit et répond dans le même fichier ou dans un nouveau. [L]
- **Remise à zéro du contexte avec passation structurée**, différente de la compaction. Indispensable avec Sonnet 4.5, devenue inutile avec Opus 4.5 et 4.6. [L]
- **Fidélité du contexte par arête** (Attractor) : `full`, `truncate`, `compact`, `summary:low|medium|high`, pour doser ce qui passe d'un nœud au suivant. [L]
- **Mémoire consolidée hors session** (« dreaming », Anthropic, 6 novembre 2026) : l'agent relit ses journaux au repos pour corriger ses notes et en tirer des règles. Les modèles récents savent mieux juger ce qui mérite d'être retenu ; Opus 5 est le premier à « fermer la boucle » (règle, preuve de la règle, pièges connus). [L]
- **Piège documenté** : dans le « lac de contexte » d'une fabrique, 125 leçons étiquetées « globales » se sont révélées pertinentes pour tout et utiles à rien. Une leçon doit être rattachée à un service ou à un élément précis. [E]

Sources : https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents (26 nov. 2025) ; https://www.anthropic.com/research/components-of-agent-memory (6 nov. 2026) ; https://www.port.io/blog/software-factory-context-lake (nov. 2026).

### 3.7 Ce qui remplace la relecture humaine

Quand la relecture disparaît, l'effort se reporte ailleurs : tests exécutés par l'agent, bacs à sable, revue automatique à plusieurs lentilles (comportement, qualité, erreurs, sécurité), surveillance en production, déploiement progressif, retour des signaux d'usage. [L] La formule de StrongDM est « la validation remplace la revue de code ». [E]

Garde-fous qui reviennent : [L]

- des contrôles déterministes qui échouent « fermés » quand un contrôle obligatoire manque ;
- un relecteur d'une autre famille de modèles, dont le verdict doit être lisible par programme ;
- une branche gérée par l'IA qui déploie en préproduction, et une promotion en production décidée par un humain ;
- des tests de régression hebdomadaires qui pilotent l'application dans un navigateur et ouvrent des tickets pour la fabrique.

Addy Osmani résume la condition : une boucle ne mérite de tourner lumières éteintes que si ses contrôles sont bon marché, fréquents et difficiles à contourner, d'où un « interrupteur par boucle » plutôt qu'un choix global. [E]

### 3.8 Périmètre humain et gouvernance

L'expérience publique de Cole Medin déclare un périmètre écrit par des humains que la fabrique ne touche jamais : authentification, limitation de débit, configuration de déploiement et les trois fichiers qui fixent ses propres règles. Toute PR qui y touche est rejetée avant tout autre examen. « Un système autonome n'est digne de confiance qu'à la mesure de ce qu'il ne peut pas changer en lui-même. » L'auteur précise que l'expérience tourne au niveau 4 et non 5 : la fabrique n'écrit pas ses propres demandes. [L]

Dans le dépôt de référence d'Osmani, une charte tenue par un humain fixe l'intention et le budget de risque ; les humains gardent les exigences ambiguës, la conception, les changements porteurs et chaque fusion. [L]

## 4. Coûts en jetons

| Donnée | Valeur | Source | Preuve |
|---|---|---|---|
| Repère StrongDM | Au moins 1 000 $ de jetons par ingénieur et par jour (environ 20 000 $ par mois) | factory.strongdm.ai, 6 févr. 2026 | [E] |
| Application complète, agent seul | 20 min, 9 $ ; la fonction centrale ne marchait pas | Anthropic, 24 mars 2026 | [L] |
| Même consigne, harnais à trois agents | 6 h, 200 $ ; 16 fonctionnalités, application utilisable avec des défauts | Anthropic, 24 mars 2026 | [L] |
| Harnais simplifié (modèle plus récent) | 3 h 50, 124,70 $, dont environ 3 à 4 $ par tour de recette au navigateur et 0,46 $ pour le planner | Anthropic, 24 mars 2026 | [L] |
| Compilateur C, 16 agents | Près de 2 000 sessions en deux semaines, 2 milliards de jetons en entrée, 140 millions en sortie, un peu moins de 20 000 $ ; 100 000 lignes | Anthropic, 5 févr. 2026 | [L] |
| Gas Town à pleine charge (12 à 30 agents) | Environ 100 $ par heure | DoltHub, 15 janv. 2026 | [E] |
| Coût par PR fusionnée (12 000 développeurs, 200 entreprises, 1er trimestre 2026) | De 0,28 $ (usage le plus faible) à 89,32 $ (usage le plus fort) ; dépense médiane 52 $ par mois, 691 $ au 90e centile | Jellyfish, 2026 | [E] |
| Coût par PR chez Warp | Environ 80 $ puis 30 $ après changement de modèle par défaut, taux de fusion constant ; chiffre interne non validé par un tiers | Warp, sept. 2026 | [E] |
| Construire une fabrique | Deux ingénieurs, 23 jours, 403 commits dont 95 écrits par la fabrique ; la vérification est la pièce la plus chère à construire, la maintenance et la revue les plus chères à faire tourner | Sandeep Panda, juil. 2026 | [E] |
| Routage de modèles | Baisse de coût de 34 % | Uber, août 2026 | [L, résumé de la liste] |

Prix publics des modèles Claude au 4 décembre 2026, par million de jetons en entrée et en sortie : Haiku 5.5 à 0,10 $ et 0,50 $ (requêtes de moins de 100 000 jetons), Sonnet 5.5 à 2 $ et 10 $, Opus 5.5 à 4 $ et 20 $, Fable 5.2 à 8 $ et 40 $. La lecture du cache coûte 2,5 à 10 % du prix d'entrée selon le modèle. Les modèles depuis la version 4.7 utilisent un découpage qui produit environ 30 % de jetons en plus pour le même texte. [L]

Trois enseignements. Le coût est dominé par la boucle construire, vérifier, corriger, et non par la planification. Le routage (petit modèle pour l'extraction, grand modèle pour le raisonnement) est le levier le moins cher. Et la dépense maximale n'est pas un objectif : l'analyse Jellyfish conclut que pousser la consommation augmente la production mais n'est pas rentable aux extrêmes. [E]

Sources : https://www.anthropic.com/engineering/harness-design-long-running-apps ; https://www.anthropic.com/engineering/building-c-compiler ; https://platform.claude.com/docs/en/about-claude/pricing (lu le 4 déc. 2026) ; https://jellyfish.co/blog/is-tokenmaxxing-cost-effective-new-data-from-jellyfish-explains/ (2026) ; https://www.warp.dev/factories/benchmarks/warpbench (sept. 2026) ; https://sandeep.dev/blog/what-a-software-factory-costs (juil. 2026) ; https://www.dolthub.com/blog/2026-01-15-a-day-in-gas-town/ (15 janv. 2026).

## 5. Limites, critiques et échecs documentés

### 5.1 La base de code se dégrade quand personne ne la lit

Le témoignage le plus précis est celui de Dex Horthy (HumanLayer), « Why Software Factories Fail », keynote à l'AI Engineer World's Fair puis essai (juillet 2026). [L]

- En juillet 2025, l'équipe passe en « lights-off » complet : elle ne lit plus que les spécifications et les tickets. Des incidents que l'agent ne sait pas résoudre obligent à replonger dans un code que plus personne ne connaît. À la troisième occurrence, en novembre 2025, elle décide de réécrire ; un cofondateur passe deux semaines à poser les motifs à la main.
- Thèse : les modèles ne savent pas maintenir ni améliorer la qualité d'une base de code dans la durée sans pilotage humain. L'entraînement par renforcement récompense le test qui passe, jamais la conception qui tient : « il n'y a aucune pénalité pour l'érosion de la maintenabilité ». Les tests répondent en secondes ; le coût d'une mauvaise architecture se mesure en mois.
- Plus d'agents relecteurs « relèvent le plancher » mais pas le plafond : si un modèle savait distinguer à coup sûr le bon code du mauvais, il aurait écrit le bon.
- Une base de code construite par des agents commence à peiner au bout de trois à six mois.
- Sa prescription : remettre la revue de code, et placer l'humain sur quatre étapes en amont (exigences produit avec maquettes, architecture, conception du programme, tranches verticales). Viser deux à trois fois plus vite en sécurité plutôt que dix à cent fois.

Horthy dit lui-même ne pas pouvoir le prouver : il n'existe pas de bon banc d'essai de la maintenabilité. [L]

### 5.2 Les relecteurs automatiques ne suffisent pas encore

« (When) Should a Software Factory be Lights-off? » (Yang, He et al., Carnegie Mellon et Microsoft, arXiv 2610.13668, 9 octobre 2026) construit CRBugBench : 1 800 tâches de revue issues de bogues réels remontés jusqu'à la PR fautive (1 000 dans 98 dépôts libres, 800 dans des dépôts propriétaires). Le meilleur agent retrouverait 71,9 % des bogues connus dans ses cinq premiers commentaires. Conclusion des auteurs : les agents ne sont pas prêts pour une fabrique pleinement autonome, surtout sur de grands dépôts propriétaires ; le « lights-off » ne se défend que pour des PR étroites et sans conséquence. [E]

En sens inverse, Anthropic montre le 2 décembre 2026 qu'une simple revue de code agentique retrouve à l'aveugle 11 bogues logiques historiques sur 21, mieux que le fuzzing ou l'exécution symbolique guidés par LLM. [L] Les deux résultats se lisent ensemble : la revue par agent est devenue un bon capteur, pas encore une porte de sortie suffisante.

### 5.3 La vérification circulaire

« Built by Agents, Tested by Agents, Trusted by Whom? » (Eran Kahana, Stanford CodeX, 8 février 2026) pointe la circularité d'une IA qui juge une IA et le vide de responsabilité qui en résulte : qui répond d'un défaut, l'auteur de la spécification ou le fournisseur du modèle ? [E] D'autres critiques relèvent que code et jumeaux numériques partagent les mêmes angles morts s'ils viennent de la même famille de modèles, et que StrongDM, c'est trois ingénieurs très expérimentés sur un produit neuf dans un domaine qu'ils maîtrisent. [E]

### 5.4 Qualité et incidents mesurés à grande échelle

- **Faros AI**, rapport « Acceleration Whiplash » (avril 2026, 22 000 développeurs, plus de 4 000 équipes) : 31,3 % de PR fusionnées sans aucune revue en plus, incidents par PR en hausse de 242,7 %, incidents mensuels de 57,9 %, bogues par développeur de 54 %. C'est une corrélation, pas une preuve ; un suivi ultérieur ramènerait la hausse des incidents par PR à 14,5 % tout en montrant des incidents mensuels en hausse de 125,4 %. [L, chiffres cités par Horthy] [E]
- **Amazon** : d'après le Financial Times repris par plusieurs sites, un incident de décembre 2025 impliquant l'agent Kiro (treize heures d'interruption d'un service dans une région), puis une directive imposant la validation par un ingénieur senior des changements assistés par IA. Les détails varient selon les sources. [E]
- **Sécurité** : Veracode (mise à jour de juillet 2026) mesurerait un taux moyen de réussite aux contrôles de sécurité de 56 %, quasi inchangé en un an, Java étant le langage le plus mauvais. CodeRabbit relève 1,7 fois plus de problèmes majeurs dans les PR co-écrites par IA. [E]
- **Gas Town** : agents fusionnant du code cassé, correctifs en double, conceptions perdues ; l'auteur lui-même le dit « cher comme pas permis ». [E]

### 5.5 Peu de vraies dark factories, et aucune preuve publique

- Noah Mitchem (août 2026) a lu 21 retours d'expérience d'entreprises et conclut que tous décrivent des agents en parallèle sur le processus que l'entreprise avait déjà. Les seuls endroits vraiment « natifs IA » sont ceux où la justesse se mesurait déjà par un nombre. [E]
- Une enquête de Dev Interrupted (août 2026) auprès de responsables de HumanLayer, Warp, AWS et Asana : les fabriques montrent des chiffres de débit, mais aucune preuve de maintenabilité à long terme ni de retour sur investissement. [L, résumé de la liste]
- StrongDM : pas de taux de défauts, de métriques de sécurité ni de données d'incidents publiés. Le « weather report » du site s'arrête au 4 juin 2026 ; l'équipe répond en juillet qu'elle le met à jour environ une fois par mois et laisse attendre un bilan plus formel, que les recherches n'ont pas retrouvé. [E]
- Contre-exemple déclaratif : chez Tessl, 95 % du code de l'équipe IA n'aurait jamais été relu par un humain et la fabrique livrerait pendant les week-ends ; environ 40 % des changements en production de l'entreprise passeraient par elle (podcasts de juillet et septembre 2026). Chiffres non audités. [E]

### 5.6 Dépendance aux fournisseurs et aux outils

- Anthropic a reconnu le 23 avril 2026 que trois changements de son harnais (effort de raisonnement par défaut, purge du raisonnement en cache, consigne de concision) ont dégradé la qualité de Claude Code entre le 4 mars et le 20 avril 2026, sans que ses propres évaluations le reproduisent au début. [L]
- Steve Yegge rapporte qu'un de ses outils marchait très bien jusqu'à Opus 4.6 et s'est effondré avec la version 4.7. [E]
- Le marché se recompose vite : Attractor non maintenu, Symphony non maintenu comme produit, Amazon Q Developer remplacé par Kiro, Terragon et Charlie Labs fermés, Conductor racheté par Meta, Ona par OpenAI, Continue par Cursor, Daytona passé en source fermée. [L, liste communautaire]

### 5.7 Le goulot se déplace vers le jugement

- Anthropic : « coder n'est plus le goulot » ; ce sont désormais la gestion de sources, les builds et la CI, conçus pour l'échelle humaine. [L]
- Yegge (fabrique de plus de 50 agents) : ce sont les humains, pas les jetons, qui limitent. [E]
- Nikola Balić (juillet 2026) : les équipes lentes le sont par flou des objectifs et de la décision ; une flotte d'agents industrialise alors le mauvais jugement. [L, résumé de la liste]
- Davis et al., « Cheap Code, Costly Judgment » (arXiv 2607.01087, juillet 2026) : douze semaines, un ingénieur expert, environ 420 000 lignes ; la vitesse fait apparaître des classes d'échec récurrentes que seul le jugement de l'ingénieur convertit en mécanismes de gouvernance durables. [E]

Sources de la section : https://github.com/humanlayer/advanced-context-engineering-for-coding-agents/blob/main/wsff.md (juil. 2026) ; https://arxiv.org/abs/2610.13668 (9 oct. 2026) ; https://www.anthropic.com/research/finding-logic-bugs (2 déc. 2026) ; https://law.stanford.edu/2026/02/08/built-by-agents-tested-by-agents-trusted-by-whom/ (8 févr. 2026) ; https://www.faros.ai/research/ai-acceleration-whiplash (avr. 2026) ; https://www.ft.com/content/00c282de-ed14-4acd-a948-bc8d6bdb339d (2026) ; https://www.veracode.com/blog/2026-genai-code-security-report-ai-risk/ (juil. 2026) ; https://medium.com/@NMitchem/nobody-has-actually-built-a-software-factory-77ffdc0c3efc (août 2026) ; https://news.ycombinator.com/item?id=49025170 (juil. 2026) ; https://tessl.io/podcast/116 et https://tessl.io/podcast/121 (juil. et sept. 2026) ; https://www.anthropic.com/engineering/april-23-postmortem (23 avr. 2026) ; https://www.anthropic.com/research/redesigning-source-control (13 oct. 2026) ; https://arxiv.org/abs/2607.01087 (juil. 2026).

## 6. Retours d'expérience 2026

| Équipe | Date | Ce qui est fait | Un humain relit-il le code ? | Chiffres publiés | Preuve |
|---|---|---|---|---|---|
| StrongDM | févr. 2026 | Spécifications et scénarios, jumeaux numériques, agents non interactifs | Non (règle) | Aucun taux de défauts | [E] |
| OpenAI (harness engineering, puis Symphony) | févr. et avr. 2026 | Dépôt d'environ un million de lignes en cinq mois, environ 1 500 PR ; ticket donne exécution isolée | Revue surtout par agents ; les humains pilotent et acceptent | Estimation interne : un dixième du temps | [E] |
| Stripe (Minions) | févr. puis nov. 2026 | Agents « one-shot » dans des blueprints | Oui, toujours avant fusion | 1 300 PR par semaine, puis environ 9 000 (20 % des PR) | [E], note tierce [L] |
| HumanLayer | juil. à nov. 2025, publié juil. 2026 | Lights-off complet | Non, puis oui | Arrêt et réécriture | [L] |
| Anthropic | févr. à oct. 2026 | Équipes d'agents, harnais planner, générateur, évaluateur | Oui (surface de revue interne) | 2 500 fusions par jour en mai, plus de 30 000 en septembre | [L] |
| Ona | avr. 2026 | Application de prise de notes en dix jours par agents d'arrière-plan | Revue par agents | 375 PR, 67 000 lignes | [E] |
| Tessl | juil. et sept. 2026 | Fabrique interne tournant sans surveillance | Très peu (95 % non relu, déclaré) | Pic de 850 PR en une semaine | [E] |
| PostHog | août 2026 | Agents sur le flux courant | Oui (survol d'au moins 80 %) | Environ 70 % des PR écrites par agents | [E] |
| Cloudflare | août 2026 | Tri et correction des tickets d'un projet libre | Oui | Tickets ouverts de 200 à environ 30 | [L, liste] |
| Vercel, Mastra | août et sept. 2026 | Fabrique sur leur propre SDK | Oui | 25 à 35 % des PR fusionnées | [L, liste] |
| Augment | sept. 2026 | Agents à chaque goulot du cycle | Oui | 17 200 PR ; délai médian de fusion de 11,2 h à 3,1 h ; retours arrière à 14 jours en baisse de 79 % | [L, liste] |
| LaunchDarkly | août 2026 | Réécriture de 66 000 lignes de React en six semaines derrière des interrupteurs de fonctionnalité | Oui | — | [L, liste] |
| madewithlove | oct. 2026 | Ticket, puis sessions implémenter, relire, corriger | Oui | Deux essais ont noyé l'équipe sous des PR non voulues ; succès une fois le pipeline possédé et les standards encodés | [L, liste] |
| Cole Medin | 2026 | Expérience publique, application en ligne | Non sur la branche principale ; un humain promeut en production | Niveau 4 assumé | [L] |

Lecture d'ensemble : les volumes sont réels, la relecture humaine reste la règle, et les équipes qui s'en passent le font sur un périmètre étroit, avec promotion humaine en production, ou sans publier de mesure de qualité. Une synthèse du sommet « Background Agents » (mai 2026) retient cinq primitives communes : bacs à sable, contexte, déclencheurs, orchestration de flotte, gouvernance. [L, résumé de la liste]

Source du tableau : https://github.com/varun1505/awesome-software-factories (lue le 4 déc. 2026) et les sources des sections 3 à 5.

## 7. Outils et produits apparus

| Outil | Nature | Licence, état au 4 déc. 2026 | Intérêt pour defar |
|---|---|---|---|
| Attractor (StrongDM) | Trois spécifications en langage naturel : pipeline en graphe DOT, boucle d'agent, client LLM unifié | Apache 2.0 ; aucun code ; signalé non maintenu depuis plus de six mois | Concepts à reprendre, pas de dépendance |
| Kilroy (Dan Shapiro) | CLI Go : exigences en anglais, pipeline Attractor, exécution dans un worktree git | MIT | Exemple d'implémentation |
| Fabro | « Dark software factory » libre pour ingénieurs experts : graphes DOT, portes humaines, routage multi-modèles, bacs à sable | MIT, actif | Candidat si un moteur de graphe devient nécessaire |
| cxdb (StrongDM) | Magasin de contextes d'agents | Apache 2.0 | Hors besoin immédiat |
| Symphony (OpenAI) | Spécification et implémentation de référence : le gestionnaire de tickets pilote des exécutions isolées avec preuve de travail | Apache 2.0 ; aperçu d'ingénierie | Idée de la preuve de travail |
| Gas Town, Gas City (Steve Yegge) | Orchestrateur de 20 à 30 agents, puis SDK | MIT ; coûteux à l'usage | Contre-modèle de complexité |
| Archon (Cole Medin) | Workflows YAML mêlant étapes déterministes et sessions d'agent | MIT | Même principe que la chaîne visée |
| addyosmani/factory | Modèle opératoire de « light factory » installé dans un dépôt | MIT | Charte, portes, vérificateur neuf |
| DUBSOpenHub/dark-factory | Tests sous enveloppe scellée, indépendance des familles de modèles | MIT | Vérification des îlots `toImplement` |
| spec-kit, OpenSpec, BMAD, Kiro | Couche de spécification en prose | spec-kit MIT | defar a mieux : un modèle validé |
| Factory.ai, Warp Factories, Mastra Factory, 8090, Augment Cosmos | Produits « factory » | Payants ou bêta (Warp : accès anticipé août 2026 ; Mastra : bêta sept. 2026) | À ne pas mettre au cœur |
| Claude Managed Agents, Codex cloud, Cursor Cloud Agents, Devin, Copilot coding agent, Jules | Agents hébergés | Payants | Moteurs possibles derrière une interface |
| WarpBench, CRBugBench, SWE-Marathon, Long-Horizon Terminal-Bench | Mesure | Le meilleur modèle atteint 15,2 % au seuil strict sur Long-Horizon Terminal-Bench | Idée d'un banc interne |

Détail utile pour le choix du moteur : la spécification de boucle d'agent d'Attractor constate que chaque fournisseur entraîne ses modèles sur ses propres outils et consignes, et recommande des jeux d'outils alignés par fournisseur plutôt qu'un jeu universel. [L] Horthy ajoute qu'un harnais dont on ne possède pas les poids sera toujours désavantagé face à celui du laboratoire. [L] Rendre le moteur remplaçable a donc un coût : un adaptateur d'outils par fournisseur.

Licences vérifiées dans les fichiers LICENSE des dépôts le 4 décembre 2026. Sources : https://github.com/strongdm/attractor ; https://github.com/danshapiro/kilroy ; https://github.com/fabro-sh/fabro ; https://github.com/openai/symphony ; https://github.com/gastownhall/gastown ; https://github.com/coleam00/Archon ; https://github.com/addyosmani/factory ; https://github.com/DUBSOpenHub/dark-factory ; https://github.com/github/spec-kit.

## 8. Ce qui a changé au second semestre 2026

| Date | Fait | Preuve |
|---|---|---|
| Juillet | Keynote puis essai de Dex Horthy, « Why Software Factories Fail » | [L] |
| 21 ou 22 juillet | Addy Osmani, « Software Factories, Light and Dark » : fabrique éclairée contre fabrique éteinte, dette de compréhension | [E] |
| 24 juillet, 22 septembre | Claude Opus 5 puis Opus 5.5 ; les prix baissent (Opus 5.5 à 4 $ et 20 $ par million de jetons) | [E], prix [L] |
| Août | Vague de retours d'expérience (Cloudflare, Vercel, Uber, Spotify, LaunchDarkly) ; Warp Factories en accès anticipé ; « Nobody Has Actually Built a Software Factory » | [L, liste] [E] |
| 25 août | « Model-Based Agentic Software Engineering » (MAGE, arXiv 2608.25174) : rendre explicites l'intention, la structure et les preuves d'acceptation dans des représentations, et rendre certaines obligations exécutoires quel que soit le jugement de l'agent | [E] |
| Septembre | Mastra Factory en bêta ; WarpBench ; enquête de The Pragmatic Engineer sur la fabrique d'OpenAI ; « Is there a future for models in the LLM era? » (arXiv 2609.35281) : fournir des modèles conceptuels rigoureux aux agents améliore la fiabilité, le coût et la vitesse | [L, liste] [E] |
| 9 octobre | CRBugBench : le « lights-off » réservé aux PR étroites et sans conséquence | [E] |
| 13 octobre | Anthropic : de 2 500 à plus de 30 000 changements fusionnés par jour entre mai et septembre ; nouveau gestionnaire de sources interne et surface de revue | [L] |
| 26 octobre | « Instant Software Factories » (arXiv 2610.36254) : une fabrique réduite à des agents lancés par cron et un tableau partagé ; hypothèse non évaluée | [E] |
| 4 novembre | Thoughtworks Technology Radar, volume 35 : maîtriser les risques de l'adoption ; « harness quality evaluation » en Assess | [E] |
| 6 novembre | Anthropic, composants de la mémoire d'agent | [L] |
| 19 novembre | Stripe : environ 9 000 PR par semaine, relecteur adverse avant la CI | [L, note tierce] |
| Novembre | Rachat de Conductor par Meta ; arrêt d'OpenAI AgentKit ; hackathon « Dark Factory » (22 au 29 nov.) ; Sequoia consacre un épisode à « la dark factory qui vient » | [L, liste] [E] |
| 2 décembre | Anthropic : la revue de code agentique trouve des bogues logiques sans oracle | [L] |
| 9 décembre | Entrée en application de la directive européenne 2024/2853 sur la responsabilité du fait des produits, qui traite le logiciel comme un produit | [E] |

Du côté de StrongDM : rachat par Delinea conclu le 5 mars 2026 ; deux des trois membres de l'équipe (Jay Taylor et Navan Chauhan) auraient fondé une société appelée Dark Factory Inc. et présenté une fabrique en fonctionnement le 1er juin 2026 lors d'une séance réservée aux abonnés de Commoncog. Cette information repose sur une seule source. Tim Frazer en retient que les fondateurs affectent une personne par base de code, pour que l'ensemble reste à portée de compréhension d'un seul esprit. [E]

Du côté de la recherche en ingénierie dirigée par les modèles : Kirchhof, Netz, Mertens et Rumpe (conférence MODELS 2026) proposent l'« Agentic Gap Filling ». Un générateur déterministe produit le squelette à partir du modèle, des consignes placées dans le modèle pilotent des agents qui remplissent des trous balisés, et des agents indépendants valident ; un échec renvoie le point d'injection à l'agent. Les auteurs insistent sur la nécessité de frontières déterministes. [E] C'est très exactement la forme des éléments `toImplement` de defar.

Sources : https://delinea.com/news/delinea-acquires-strongdm-to-secure-ai-with-continuous-authorization (5 mars 2026) ; https://commoncog.com/software-dark-factory-q-a/ (juin 2026) ; https://arxiv.org/abs/2608.25174 (25 août 2026) ; https://arxiv.org/abs/2609.35281 (sept. 2026) ; https://dl.acm.org/doi/10.1145/3822455.3830316 (2026) ; https://arxiv.org/abs/2610.36254 (26 oct. 2026) ; https://www.thoughtworks.com/radar (4 nov. 2026) ; https://transition-pathways.europa.eu/retail/legislation/new-eu-product-liability-rules-will-apply-online-platforms-and-software-december (2026).

## 9. Tableau comparatif des approches

| | StrongDM (dark) | OpenAI (harness, Symphony) | Stripe (Minions) | HumanLayer (après échec) | Anthropic (harnais d'applications) | defar (cible proposée) |
|---|---|---|---|---|---|---|
| Forme de la spécification | Prose (NLSpec) et scénarios | Tickets, documents dans le dépôt | Demande courte, outils internes | Document produit, JSON, maquettes HTML, conception | Une phrase élargie par un planner, contrats de sprint | Modèle JSON validé, maquettes wf, cas d'essai |
| Qui écrit le code | Agents | Agents | Agents | Agents, par tranches | Agents | Générateurs déterministes ; agents sur les seuls îlots `toImplement` |
| Vérification | Scénarios tenus à l'écart, satisfaction, jumeaux | CI, revue par agents, preuve de travail | Lint, CI plafonnée, plusieurs millions de tests, relecteur adverse | Tests et revue humaine | Évaluateur séparé pilotant un navigateur, seuils | Validateur, tests dérivés du modèle, cas d'essai, test différentiel contre l'interpréteur |
| Humain dans la boucle du code | Non | Peu | Oui, avant fusion | Oui | Non (expérimental) | Non sur le code généré ; oui sur le modèle, les maquettes, la fabrique elle-même |
| Preuve publiée | Aucune mesure de qualité | Volumes | Volumes | Récit d'échec | Coûts et limites | À construire (banc interne) |
| Coût | Au moins 1 000 $ par ingénieur et par jour | Non publié | Non publié | Non publié | 125 à 200 $ par application | Quelques dizaines de dollars par application (estimation) |

## 10. Leçons pour defar

### 10.1 Pourquoi defar n'est pas dans le cas général [A]

Presque toutes les difficultés relevées viennent d'un même fait : dans une software factory classique, la spécification est de la prose et **le code écrit par les agents est le produit durable**. Il s'accumule, personne ne le lit, sa structure se dégrade, et il faut le vérifier de l'extérieur sans le comprendre.

defar change trois termes.

1. **La spécification est un modèle structuré et validé.** L'ambiguïté se traite avant la génération, par le schéma, le validateur global, les maquettes et l'aperçu, et non après, par des tests qui devinent l'intention.
2. **Le gros du code peut sortir d'un générateur déterministe.** Même modèle, même générateur, même code. Pas de dérive, pas de « slop », pas de non-déterminisme. Le code que personne ne lit est alors une sortie de compilateur, et l'on ne relit pas la sortie d'un compilateur : on teste le compilateur.
3. **Le code est jetable.** Le flux va du modèle vers le code, jamais l'inverse. Ce qui s'accumule, c'est le modèle, que l'analyste lit dans ses vues métier.

La contrepartie est nette. **Le code durable de defar, ce sont les générateurs, les socles et le métamodèle.** La leçon de Horthy (dégradation en trois à six mois sans pilotage humain) s'y applique entièrement, d'autant que ce code est aujourd'hui écrit par des agents. Et les éléments `toImplement` restent du code d'agent, à vérifier comme tel.

La recherche du second semestre 2026 va dans ce sens : MAGE, ARTHUR et l'Agentic Gap Filling décrivent tous des modèles explicites, des frontières déterministes et des agents bornés. L'avertissement de Böckeler sur la « spec-as-source » (rigidité et non-déterminisme cumulés) ne vaut que si un LLM traduit la spécification en code. Avec un générateur déterministe, defar ne garde que la rigidité, qu'il traite par les points d'extension, les types d'éléments et le niveau `toImplement`.

### 10.2 Correspondance entre pratiques de dark factory et defar [A]

| Pratique | Chez les équipes citées | Équivalent pour defar |
|---|---|---|
| Spécification | Prose et NLSpec | Modèle JSON validé par schéma et validateur global (existe) |
| Cadrage par maquettes | Maquettes HTML (Horthy), planner (Anthropic) | Maquettes wf dérivées du modèle, aperçu interprété |
| Shift Work | Interactif pour former l'intention, non interactif pour exécuter | L'analyste cadre avec l'assistant ; la chaîne de fabrication tourne ensuite sans interaction |
| Scénarios tenus à l'écart | Récits hors dépôt, jugés par LLM | Cas d'essai (données, rôle, actions, résultat attendu) dans le modèle, exécutables, invisibles pour l'agent qui implémente |
| Oracle | GCC pour le compilateur C | L'interpréteur du modèle, sémantique de référence ; test différentiel contre l'application générée |
| Satisfaction | Fraction de trajectoires jugées satisfaisantes | Booléen partout où le modèle permet de calculer l'attendu ; juge noté pour l'ergonomie et pour la conformité des règles décrites en langage naturel |
| Jumeaux numériques | Clones d'Okta, Jira, Slack | Composants réels en conteneur (Keycloak, annuaire LDAP, base, messagerie) ; bouchons générés depuis les contrats du modèle pour les API et événements externes |
| Pipeline non interactif | Graphe DOT, blueprints | Chaîne déterministe à étapes, agents seulement sur les nœuds `toImplement` et l'évaluation d'interface |
| Mémoire sur fichiers | Journal, liste de fonctionnalités, git | Le modèle est la mémoire ; statut des éléments à implémenter ; répertoire d'exécution par fabrication |
| Gene Transfusion | Réinjecter un motif d'un système dans un autre | Catalogue de modules versionné et points d'extension |
| Semport | Porter d'un langage à l'autre | Un générateur par pile cible à partir du même modèle |
| Pyramid Summaries | Résumés à niveaux, dépliés à la demande | Outils typés « lister » puis « lire » : l'assistant voit l'index du modèle, puis le détail d'un élément |
| Périmètre humain | Authentification, déploiement, règles de la fabrique | Schémas, validateur, générateurs, socle de sécurité, configuration de déploiement |
| Preuve de travail | État de la CI, vidéo, analyse | Bon de livraison généré à chaque fabrication |

### 10.3 Principes à reprendre

1. **Le modèle est la seule source ; le code est un produit régénérable.** Aucune retouche manuelle ni agentique du code généré. Les îlots écrits à la main ou par agent vivent derrière une signature régénérée (motif Generation Gap, déjà prévu).
2. **Déterministe d'abord, agent ensuite.** Tout ce que le modèle exprime est produit par du code déterministe. Un LLM n'intervient qu'à trois endroits : aider l'analyste à éditer le modèle par des outils typés, implémenter les éléments `toImplement`, évaluer ce qui ne se calcule pas (ergonomie d'un écran). C'est le blueprint de Stripe et l'Agentic Gap Filling.
3. **Faire des cas d'essai un élément de première classe du métamodèle.** Données de départ, rôle, actions, résultat attendu, nommés et rattachés à une fonctionnalité. Ils naissent pendant le cadrage : le principe 8 du studio (« demander des cas concrets plutôt que des confirmations ») en est déjà la source. Ils servent trois fois : rejoués dans l'aperçu, exécutés contre l'application générée (API et interface), et tenus à l'écart de l'agent qui implémente une règle.
4. **Se donner un oracle indépendant.** L'interpréteur du modèle (parcours « Essayer ») définit le comportement de référence. L'application générée doit se comporter comme lui sur les cas d'essai et sur des données générées. Un écart désigne un défaut du générateur ou de l'interpréteur, sans que personne lise le code. C'est l'équivalent de GCC dans l'expérience du compilateur C.
5. **Vérifier par couches, avec un juge distinct de l'auteur.** Schéma et validateur global ; compilation, typage et analyse statique du code généré ; tests dérivés du modèle (contraintes, matrice des rôles, filtres de données, transitions de workflow) ; cas d'essai de l'analyste ; évaluateur pilotant un navigateur avec des critères notés et des seuils ; authentification testée contre un vrai Keycloak en conteneur. Là où un LLM juge un LLM, changer de famille de modèles et vérifier que le test échoue sans l'implémentation.
6. **Cantonner les agents aux îlots `toImplement` et les vérifier sous enveloppe scellée.** L'agent reçoit la description, la signature, les types et quelques exemples visibles. Il ne voit ni les autres cas d'essai ni les tests de propriétés, et ne reçoit que les messages d'échec. Deux tentatives de correction au plus, puis ticket pour un humain. Ces unités sont petites, pures et de signature imposée : c'est exactement le périmètre « étroit et sans conséquence » que CRBugBench juge compatible avec le « lights-off », sous réserve de classer à part les règles qui touchent à l'argent, aux droits ou aux données personnelles.
7. **Écrire la chaîne comme un pipeline déterministe à étapes.** Valider, résoudre le modèle, générer les maquettes, générer l'application, compiler, tester, rejouer les cas d'essai, évaluer l'interface, empaqueter (jar ou WAR), produire le bon de livraison. Chaque étape a un point de reprise, un plafond de tentatives, un budget, un répertoire d'exécution, et une issue d'échec explicite qui ouvre un ticket. Aucun LLM ne décide de l'enchaînement.
8. **Déclarer un périmètre humain que les agents ne modifient pas.** Schémas du métamodèle, validateur, gabarits des générateurs, socle de sécurité (authentification OIDC ou LDAP, contrôle d'accès, audit), configuration de déploiement, règles de la fabrique. Un changement d'agent qui y touche est refusé par un contrôle automatique et renvoyé à un humain.
9. **Remplacer la revue de code par un bon de livraison.** Pour chaque fabrication : version du modèle (empreinte), version des générateurs et des socles, cas d'essai passés et échoués, couverture des constructions du métamodèle, résultats d'analyse de sécurité, état de chaque élément `toImplement` (qui ou quoi l'a écrit, avec quel modèle), coût, et le nom de la personne qui approuve. C'est la « preuve de travail » de Symphony, et la réponse à la question de responsabilité posée par Stanford CodeX.
10. **Un interrupteur par étape, pas un mode global.** Chaque étape peut être en automatique ou en attente d'approbation, selon le risque. Commencer éclairé, éteindre au fur et à mesure que les mesures le justifient (défauts échappés, écarts à l'oracle).
11. **Mesurer la fabrique elle-même.** Un banc interne régénère à chaque changement de générateur les applications de référence, plus des applications témoins que le développement des générateurs n'a jamais vues (le « holdout » appliqué à la fabrique). On suit le taux de cas d'essai passés, le coût par application, le délai de l'idée à l'application, les défauts échappés. Le banc sert aussi d'alarme quand un fournisseur change un modèle ou un harnais.
12. **Garder le moteur IA remplaçable, sans illusion.** Un client LLM derrière une interface, des schémas d'outils générés depuis les opérations d'édition, un adaptateur par fournisseur. Pour les nœuds de codage, s'appuyer sur un agent existant en mode non interactif plutôt qu'écrire sa propre boucle. Garder peu d'outils par tâche : Stripe n'en expose qu'une quinzaine sur plusieurs centaines, et a constaté qu'exposer plus de 500 points d'API comme outils ne marchait pas.
13. **Borner la mémoire.** Le modèle porte l'intention ; les leçons de la fabrique sont rattachées à un élément, un générateur ou une cible, jamais « globales » ; les fichiers d'état sont en JSON avec un seul champ modifiable par l'agent.

### 10.4 Pièges à éviter

1. **Confondre « personne ne lit le code » et « personne ne vérifie ».** Supprimer la revue ne se défend que si la vérification automatique est plus forte que la revue qu'elle remplace. Sans cela : dette de compréhension, incidents, puis réécriture.
2. **Laisser un agent écrire librement le gros d'une application.** C'est le cas général qui échoue en trois à six mois. L'effort des agents doit aller une fois dans les générateurs, pas à chaque projet dans le code produit.
3. **Faire écrire les tests par l'auteur du code, ou les lui laisser à portée.** Tests modifiables, tests visibles, juge de la même famille de modèles : trois façons d'obtenir du vert sans valeur.
4. **La vérification circulaire.** Des cas d'essai dérivés du modèle par le même assistant ne vérifient que son interprétation. Les cas concrets doivent venir de l'analyste, ou être validés par lui un par un, et les maquettes comme l'aperçu restent le contrôle humain de l'intention.
5. **Croire qu'un générateur est bon parce qu'il passe sur `gestion-salles`.** Un seul projet de référence, c'est du surapprentissage. Il faut une suite de conformité par construction du métamodèle et par cible, et des applications témoins tenues à l'écart.
6. **Laisser dériver le code durable de la fabrique.** Générateurs et socles sont écrits par des agents et personne ne les lit aujourd'hui. C'est précisément la situation décrite par Horthy. Parades : architecture petite et déclarative, gabarits plutôt que code quand c'est possible, tests par mutation (déjà la pratique du validateur), règles d'architecture vérifiées automatiquement, relecture par un agent d'une autre session ou d'un autre modèle, et un référent humain qui valide au moins les décisions de conception, sinon le code.
7. **Sur-orchestrer.** Des dizaines d'agents coûtent cher (100 dollars de l'heure pour Gas Town) et réinventent la planification de sprint. Yegge a lui-même réduit sa fabrique. Une chaîne déterministe et quelques nœuds agentiques suffisent à defar.
8. **Prendre la dépense de jetons pour un objectif.** Plafonds par étape et par application, routage vers de petits modèles.
9. **Bâtir le cœur sur un produit ou une spécification tiers.** Attractor n'est plus maintenu, Symphony ne le sera pas, plusieurs produits ont fermé ou changé de mains en 2026. Reprendre les concepts, posséder le noyau.
10. **Promettre le « niveau entreprise en un jour » en confiant la sécurité à un LLM.** L'authentification, le contrôle d'accès et l'audit viennent d'un socle relu une fois et d'une configuration générée, jamais d'un code d'agent propre à chaque application. La matrice des rôles se teste systématiquement, rôle par rôle.
11. **Éluder la responsabilité.** Quelqu'un doit approuver le modèle et la mise en production, nommément. Certains régulateurs financiers demanderaient déjà une revue humaine du code généré avant déploiement (à vérifier pour la juridiction concernée).
12. **Ne rien mesurer.** Sans défauts échappés ni écarts à l'oracle, impossible de justifier qu'on éteigne une étape, ni de voir qu'un changement de modèle a dégradé la fabrique.
13. **Spécifier trop tôt le détail technique, ou pas assez le métier.** Une erreur de détail écrite en amont se propage ; un besoin flou produit une application sous-dimensionnée. Le bon niveau est celui du modèle et des cas concrets.

### 10.5 Autonomie proposée par zone [A]

| Zone | Qui produit | Qui vérifie | Relecture humaine |
|---|---|---|---|
| Modèle (domaine, écrans, règles, rôles, workflows) | L'analyste, avec l'assistant qui propose | Schéma, validateur global, aperçu | Oui : l'analyste accepte chaque changement, un relecteur approuve la version |
| Cas d'essai | L'analyste ; l'assistant en propose à partir des réponses du cadrage | Rejeu dans l'aperçu | Oui : ce sont eux qui portent l'intention |
| Maquettes | Générateur déterministe | Tests du générateur | Sur le rendu, pas sur le code |
| Code d'application généré | Générateurs déterministes | Compilation, tests dérivés, cas d'essai, test différentiel, évaluateur d'interface | Non (zone éteinte) |
| Éléments `toImplement` à faible risque | Agent | Enveloppe scellée, tests de propriétés, test qui mord, juge d'une autre famille | Non, sauf échec répété |
| Éléments `toImplement` à risque (argent, droits, données personnelles) | Agent | Idem | Oui |
| Générateurs, socles, métamodèle, validateur | Agents, sous périmètre protégé | Suite de conformité, mutations, applications témoins, règles d'architecture | Oui, au moins sur la conception |
| Mise en production | Chaîne | Bon de livraison | Oui : un humain promeut |

En termes de Shapiro : niveau 5 pour le code d'application généré, niveau 4 pour le reste. C'est ce que l'on peut appeler une fabrique éclairée sur le modèle et éteinte sur le code.

### 10.6 Ordres de grandeur de coût pour defar [A]

Estimation à partir des prix publics de décembre 2026 et des mesures d'Anthropic, à valider par des essais réels.

- Génération déterministe : aucun jeton.
- Cadrage conversationnel d'une application (quelques millions de jetons en entrée, en grande partie lus depuis le cache, quelques centaines de milliers en sortie) : de l'ordre de quelques dollars avec un modèle intermédiaire.
- Élément `toImplement` : de l'ordre de un à quelques dollars par élément, corrections comprises.
- Évaluation d'interface au navigateur : de l'ordre de 3 à 4 dollars par tour (mesure Anthropic avec un modèle plus cher que ceux d'aujourd'hui).

Soit quelques dizaines de dollars par application et par jour de travail, un à deux ordres de grandeur sous le repère de StrongDM. Le temps qui borne l'objectif « de l'idée à l'application en un jour » est celui du cadrage et des décisions, pas celui de la fabrication.

### 10.7 Choix à faire trancher par le porteur

1. **Le positionnement** : fabrique éclairée sur le modèle et éteinte sur le code généré (recommandé), plutôt qu'une dark factory intégrale ou qu'une relecture de tout.
2. **Qui approuve** une version du modèle et une mise en production, et sous quelle forme le bon de livraison est conservé.
3. **La politique des éléments `toImplement`** : agent d'abord avec vérification scellée et relecture humaine réservée aux éléments à risque (recommandé), ou relecture systématique.
4. **L'indépendance du juge** : accepter un second fournisseur de modèle pour la vérification, ce qui suppose un second contrat.
5. **La garde du code de la fabrique** : désigner un référent technique humain pour les décisions de conception des générateurs et des socles (recommandé), ou s'en remettre entièrement aux contrôles automatiques.
6. **Le budget** de jetons par application et par jour.

## 11. Limites

- **Sources primaires non lues.** Le site de StrongDM, les billets de Simon Willison et de Dan Shapiro, le billet « harness engineering » d'OpenAI, les articles arXiv, le rapport Faros, l'article du Financial Times, les billets de Stripe et d'Addy Osmani n'ont pas pu être ouverts (hôtes filtrés). Les constats marqués [E] reposent sur des extraits de recherche et des résumés tiers ; citations et chiffres sont à revérifier avant d'être repris.
- **Budget de recherche épuisé.** Quatre recherches prévues n'ont pas été faites : l'enquête de The Pragmatic Engineer sur la fabrique d'OpenAI (septembre 2026), le suivi du rapport Faros, les plateformes d'applications internes à sortie structurée (comparaison avec la génération libre), et les études sur la fiabilité des juges LLM et les angles morts corrélés entre modèles d'une même famille.
- **Chiffres auto-déclarés.** Presque tous les volumes (PR par semaine, part de code non relu, coût par PR) viennent des entreprises elles-mêmes, souvent vendeuses d'outils. Aucune dark factory n'a publié de mesure auditée de qualité.
- **Informations à source unique.** La société fondée par deux anciens de StrongDM, la date et le contenu de leur démonstration ; le chiffre de 9 000 PR par semaine chez Stripe (note tierce citant deux conférences du 19 novembre 2026) ; le score de 71,9 % de CRBugBench (relais secondaires) ; les positions de régulateurs financiers ; les dates de sortie d'Opus 5 et 5.5.
- **Liste communautaire.** « Awesome Software Factories » existe en plusieurs copies ; le dépôt d'origine n'a pas été identifié avec certitude, et ses résumés d'articles sont de seconde main.
- **Couverture francophone.** Trois recherches en français n'ont ramené aucune analyse ni retour d'expérience francophone ; le sujet est traité en anglais.
- **Réglementation.** La directive européenne sur la responsabilité du fait des produits et les positions de régulateurs sont citées d'après des sources secondaires et ne valent que pour leur juridiction. Rien n'a été vérifié pour le pays d'exploitation des applications.
- **Transposition à defar.** Les sections 10.1 à 10.7 sont une analyse. L'oracle par interpréteur, la vérification scellée des éléments `toImplement` et l'estimation de coût n'ont pas été éprouvés ; ils sont à valider par un prototype sur `gestion-salles` et sur une seconde application.
- **Connaissances du modèle.** Les éléments marqués [M] (déclencheur invoqué par StrongDM, formulation exacte des réserves de Willison) viennent de la mémoire du modèle et n'ont pas été recoupés.

## 12. Sources

### Lues directement le 4 décembre 2026

- StrongDM, Attractor (README, trois spécifications, LICENSE), févr. 2026 : https://github.com/strongdm/attractor
- StrongDM, cxdb (README) : https://github.com/strongdm/cxdb
- Dan Shapiro, Kilroy (README) : https://github.com/danshapiro/kilroy
- Fabro (README) : https://github.com/fabro-sh/fabro
- OpenAI, Symphony (README, SPEC.md), avr. 2026 : https://github.com/openai/symphony
- Dex Horthy, « Why Software Factories Fail », juil. 2026 : https://github.com/humanlayer/advanced-context-engineering-for-coding-agents/blob/main/wsff.md
- Cole Medin, The Dark Factory Experiment (README) : https://github.com/coleam00/dark-factory-experiment
- DUBSOpenHub, Dark Factory (README) : https://github.com/DUBSOpenHub/dark-factory
- Addy Osmani, Factory (README) : https://github.com/addyosmani/factory
- CRBugBench (README) : https://github.com/malusamayo/CRBugBench
- Liste « Awesome Software Factories » : https://github.com/varun1505/awesome-software-factories
- Notes tierces sur Stripe et StrongDM, mises à jour les 30 et 1er nov. 2026 : https://github.com/Chipagosfinest/software-factory/tree/main/docs/practitioners
- Anthropic, « Effective harnesses for long-running agents », 26 nov. 2025 : https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents
- Anthropic, « Building a C compiler with a team of parallel Claudes », 5 févr. 2026 : https://www.anthropic.com/engineering/building-c-compiler
- Anthropic, « Harness design for long-running application development », 24 mars 2026 : https://www.anthropic.com/engineering/harness-design-long-running-apps
- Anthropic, « Scaling Managed Agents », 8 avr. 2026 : https://www.anthropic.com/engineering/managed-agents
- Anthropic, « An update on recent Claude Code quality reports », 23 avr. 2026 : https://www.anthropic.com/engineering/april-23-postmortem
- Anthropic, « Redesigning source control at Anthropic », 13 oct. 2026 : https://www.anthropic.com/research/redesigning-source-control
- Anthropic, « The components of agent memory », 6 nov. 2026 : https://www.anthropic.com/research/components-of-agent-memory
- Anthropic, « Finding logic bugs without general-purpose bug oracles », 2 déc. 2026 : https://www.anthropic.com/research/finding-logic-bugs
- Anthropic, tarifs des modèles : https://platform.claude.com/docs/en/about-claude/pricing

### Repérées par recherche (extraits)

- Dan Shapiro, « The Five Levels », 23 janv. 2026 : https://www.danshapiro.com/blog/2026/01/the-five-levels-from-spicy-autocomplete-to-the-software-factory/
- Simon Willison, 28 janv., 7 févr., 2 avr. et 27 sept. 2026 : https://simonwillison.net/2026/Jan/28/the-five-levels/ ; https://simonwillison.net/2026/Feb/7/software-factory/ ; https://simonwillison.net/2026/Apr/2/lennys-podcast/ ; https://simonwillison.net/2026/Sep/27/2026-in-llms-so-far/
- StrongDM, « Software Factories and the Agentic Moment », 6 févr. 2026, et « Weather Report », 4 juin 2026 : https://factory.strongdm.ai/ ; https://factory.strongdm.ai/weather-report
- OpenAI, « Harness engineering », févr. 2026, et Symphony, 27 avr. 2026 : https://openai.com/index/harness-engineering/ ; https://openai.com/index/open-source-codex-orchestration-symphony/
- Stripe, Minions, févr. 2026 : https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents
- Stanford CodeX, 8 févr. 2026 : https://law.stanford.edu/2026/02/08/built-by-agents-tested-by-agents-trusted-by-whom/
- Addy Osmani, « Software Factories, Light and Dark », juil. 2026 : https://addyosmani.com/blog/software-factories/
- Noah Mitchem, « Nobody Has Actually Built a Software Factory », août 2026 : https://medium.com/@NMitchem/nobody-has-actually-built-a-software-factory-77ffdc0c3efc
- PostHog, « Can software factories actually work? », 11 août 2026 : https://newsletter.posthog.com/p/software-factories
- Yang, He et al., CRBugBench, 9 oct. 2026 : https://arxiv.org/abs/2610.13668
- Davis et al., « Cheap Code, Costly Judgment », juil. 2026, et MAGE, 25 août 2026 : https://arxiv.org/abs/2607.01087 ; https://arxiv.org/abs/2608.25174
- Calamo, Mecella, Snoeck, « Is there a future for models in the LLM era? », sept. 2026 : https://arxiv.org/abs/2609.35281
- Kirchhof, Netz, Mertens, Rumpe, « From Unfinished to Done », MODELS 2026 : https://dl.acm.org/doi/10.1145/3822455.3830316
- Jiang, Lysenko, « Instant Software Factories », 26 oct. 2026 : https://arxiv.org/abs/2610.36254
- Faros AI, « Acceleration Whiplash », avr. 2026 : https://www.faros.ai/research/ai-acceleration-whiplash
- Jellyfish, coût par PR, 2026 : https://jellyfish.co/blog/is-tokenmaxxing-cost-effective-new-data-from-jellyfish-explains/
- Warp, WarpBench, sept. 2026 : https://www.warp.dev/factories/benchmarks/warpbench
- Sandeep Panda, coût d'une fabrique, juil. 2026 : https://sandeep.dev/blog/what-a-software-factory-costs
- Tessl, podcasts 116 et 121, juil. et sept. 2026 : https://tessl.io/podcast/116 ; https://tessl.io/podcast/121
- Ona, « We built a software factory in 10 days », avr. 2026 : https://ona.com/stories/software-factory-what-we-learned
- Navan Chauhan, « How to Build Your Own Software Factory », 6 mai 2026 : https://web.navan.dev/posts/2026-05-06-how-to-build-your-own-software-factory.html
- Commoncog, séance sur la dark factory, juin 2026 : https://commoncog.com/software-dark-factory-q-a/
- Delinea, rachat de StrongDM, 5 mars 2026 : https://delinea.com/news/delinea-acquires-strongdm-to-secure-ai-with-continuous-authorization
- Birgitta Böckeler, harness engineering, 2 avr. 2026 : https://martinfowler.com/articles/harness-engineering.html
- Thoughtworks Technology Radar, vol. 35, 4 nov. 2026 : https://www.thoughtworks.com/radar
- Veracode, rapport 2026 sur la sécurité du code généré, juil. 2026 : https://www.veracode.com/blog/2026-genai-code-security-report-ai-risk/
- DoltHub, « A Day in Gas Town », 15 janv. 2026 : https://www.dolthub.com/blog/2026-01-15-a-day-in-gas-town/
- Port, « context lake », nov. 2026 : https://www.port.io/blog/software-factory-context-lake
- Hacker News, échange avec l'équipe de StrongDM, juil. 2026 : https://news.ycombinator.com/item?id=49025170
- Directive (UE) 2024/2853, application au 9 déc. 2026 : https://transition-pathways.europa.eu/retail/legislation/new-eu-product-liability-rules-will-apply-online-platforms-and-software-december
