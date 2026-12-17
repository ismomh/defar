# defar — Revue architecturale, recommandations et plan de consolidation

> **Destinataire :** Claude Code, agent de développement du projet `ismomh/defar` ; Claude Design pour la conception UX/UI et le prototypage.
> **Document de référence :** `defar.md` — Principe d'exécution du modèle et performance, état décrit en décembre 2026.
> **Objet :** transformer les observations de la revue conceptuelle en recommandations exploitables, vérifiables et priorisées.
> **Version de la revue :** v14 — Connecteurs IA multi-fournisseurs, catalogue dynamique, profils et politiques de sélection ; conservation des recommandations v13.
> **Charte de référence :** [`ARCHITECTURE-PRINCIPLES.md`](ARCHITECTURE-PRINCIPLES.md) — v1.0, principes P-01 à P-20 validés par le porteur du projet.
> **Statut :** propositions de revue, à confronter au dépôt et à la feuille de route existante ; il ne s'agit ni d'une spécification déjà approuvée ni d'un audit du code.

## 0. Instructions à l'agent

Ce document doit être utilisé comme une entrée de travail pour consolider defar, et non comme une demande de réécriture générale du projet.

1. Lire d'abord les instructions du dépôt, la documentation d'architecture, la feuille de route, les schémas, le code et les tests concernés.
2. Pour chaque recommandation identifiée par un identifiant stable, déterminer son statut réel : `déjà couvert`, `partiellement couvert`, `à faire`, `à expérimenter`, `non pertinent` ou `à arbitrer`.
3. Étayer ce diagnostic avec des chemins de fichiers, des symboles, des tests, des résultats de mesure ou des décisions d'architecture. Ne pas supposer qu'un mécanisme est absent parce qu'il n'est pas mentionné dans la synthèse.
4. Rapprocher les recommandations des chantiers existants, notamment le chantier 8 sur les migrations et le point 10 sur le rang de charge, tels qu'ils sont mentionnés dans le document de référence. Vérifier leurs intitulés et leur état actuel avant de modifier la feuille de route.
5. Préserver les principes fondamentaux de defar. Privilégier les modifications incrémentales et rétrocompatibles, les composants existants et les solutions simples.
6. Transformer les recommandations pertinentes en actions avec critères d'acceptation, dépendances, risques et moyens de vérification. Présenter les décisions structurantes ou contradictoires pour arbitrage plutôt que les imposer silencieusement.
7. Ne pas créer une couche, une abstraction, un service ou un opérateur uniquement parce qu'il apparaît dans ce document. Une proposition doit répondre à un besoin démontré.
8. Ne pas considérer une fonctionnalité comme terminée sans preuve adaptée. Distinguer tests automatisés, inspection du code, mesure expérimentale et hypothèse.
9. Conserver la traçabilité des recommandations retenues, différées ou rejetées, ainsi que leur justification. Ne pas supprimer les tests, diminuer les exigences de sécurité ou affaiblir les critères de conformité pour faire passer une implémentation.

Ce document est un référentiel vivant de vision cible : distinguer les décisions à anticiper, les fondations nécessaires au pilote et les capacités différables. Les horizons ne sont pas des échéances ni un mandat de tout implémenter.

### 0.1. Articulation avec la charte architecturale validée

Lire `ARCHITECTURE-PRINCIPLES.md` avant toute proposition structurante. Les vingt principes P-01 à P-20 constituent les invariants validés de la vision de defar. Ils ne sont pas vingt nouveaux chantiers et leur validation ne prouve pas leur satisfaction dans le dépôt.

Pour chaque action retenue, identifier les principes concernés, les preuves applicables et les éventuelles contradictions. Consigner ces éléments dans le diagnostic ou la décision d'architecture associée, sans imposer de nouvelle procédure lourde. Ne pas modifier un principe ni accepter un écart exceptionnel sans arbitrage humain explicite ; signaler les mesures compensatoires et les conditions de sortie des écarts temporaires. Les exigences impératives de sécurité restent applicables.

La charte est stable ; la vision et les recommandations restent évolutives. Les technologies citées et le découpage en sept piliers sont des choix ou des repères révisables. Préserver la simplicité des petites applications et l'autonomie des livraisons. Un document `VISION.md` distinct pourra être constitué ultérieurement ; la vision demeure pour l'instant décrite dans cette revue.


### 0.2. Organisation du travail UX/UI — Claude Design puis Claude Code

**Consigne validée par le porteur du projet :** les nouveaux écrans et les évolutions UX/UI significatives doivent être conçus et présentés dans Claude Design avant leur implémentation dans le dépôt par Claude Code. L'objectif est de pouvoir examiner visuellement les écrans et les parcours, les comparer à l'existant et les ajuster avant d'engager le développement. Cette consigne concerne le processus de réalisation du projet, et non une dépendance du Studio ou des applications livrées à un fournisseur IA (P-05, P-06, P-07, P-20).

Claude Code commence par le diagnostic de l'existant, identifie les parcours concernés et prépare le brief destiné à Claude Design. Le porteur du projet examine les maquettes/prototypes, arbitre et approuve le lot UX/UI. Claude Code implémente ensuite le design approuvé de façon incrémentale dans le Studio existant, avec les composants, contrats, tests et principes applicables. Si une intégration directe entre outils n'est pas disponible, transmettre le brief et les livrables manuellement ; ne pas prétendre qu'une maquette a été créée, consultée ou approuvée sans preuve. Voir UX-17. Les travaux techniques sans impact UX/UI significatif ne sont pas soumis à une nouvelle phase de maquettage.

**Livrable attendu en premier lieu :** un diagnostic d'écart et une proposition de feuille de route consolidée. Les implémentations doivent ensuite être réalisées par lots cohérents selon le mandat de l'agent et les décisions validées.

---

## 1. Synthèse de la revue

### 1.1. Appréciation générale

Defar présente un potentiel important en tant que **fabrique d'applications de gestion internes pilotée par des modèles exécutables, assistée par l'IA et intégrant la vérification dès la conception**.

Sa valeur dépasse l'accélération de la création d'écrans et de CRUD. Il vise à réduire la complexité accidentelle du parc applicatif : duplication du code technique, divergence entre spécifications et implémentation, hétérogénéité des mécanismes de sécurité et de workflow, maintenance dispersée et difficulté à démontrer la conformité au besoin.

Au-delà de la fabrication d’applications, defar peut constituer un écosystème interopérable : applications autonomes à bases distinctes, identité commune, contrats publics déclaratifs et espace de travail transverse. La mutualisation des capacités métier à l’exécution doit éviter la duplication fonctionnelle sans créer de dépendance à une base métier centrale.

L’écosystème est ouvert aux applications non defar, directement ou via des adaptateurs respectant des contrats indépendants du runtime. La valorisation des données métier constitue une capacité transverse complémentaire : indicateurs opérationnels, publications analytiques gouvernées, analyses inter-domaines et intégration avec une plateforme décisionnelle existante. Elle ne remet pas en cause les bases autonomes ni la propriété des données sources.

La livraison et le déploiement gouvernés complètent cette vision : artefacts portables et immuables, responsabilités distinctes, promotion entre environnements isolés et retour des signaux d’exploitation vers les équipes responsables du modèle et du runtime. Le déploiement autonome reste possible sans infrastructure defar centralisée.

Le Studio Web centralisé est la cible privilégiée pour l’usage institutionnel : un navigateur et un compte habilité suffisent, les modèles restent sous forme de fichiers canoniques versionnables et les modes locaux sont préservés. La collaboration et la préparation des livraisons ne donnent pas de droit implicite sur les environnements de recette ou de production.

Les sept piliers reposent sur des fondations institutionnelles : référentiels autoritatifs, administration fonctionnelle et technique séparées, gouvernance du parc et du catalogue, cycle de vie des données, continuité d’activité et politiques IA. Ces responsabilités peuvent être assurées par les outils existants du SI ; elles ne supposent pas de nouveaux services obligatoires.

Le principal défi à long terme est de préserver un langage de modélisation suffisamment expressif pour couvrir des besoins réels, tout en restant assez simple pour être maîtrisé par un analyste-concepteur. La complexité ne doit pas être déplacée du code Java/TypeScript vers un DSL JSON difficile à comprendre.

### 1.2. Forces à préserver

- Le modèle comme source de vérité exécutable, versionnable et contrôlable.
- L'absence de génération de code applicatif systématique : un socle générique exécute les modèles.
- Le rôle de l'IA, qui propose principalement des opérations typées sur le modèle plutôt que du code libre.
- La décision humaine, la validation globale et la revue des propositions dans le studio.
- La séparation entre la sémantique du modèle et les technologies d'exécution.
- Le moteur JavaScript de référence, les vecteurs de conformité et les scénarios communs aux cibles.
- La mutualisation des capacités techniques par le socle et le catalogue de modules versionnés.
- Le bon de livraison et les rangs de vérification comme instruments de gouvernance.
- La bibliothèque fermée d'opérateurs JSON Logic, le rejet des opérateurs inconnus et la visibilité explicite entre modules.
- Le SQL paramétré, la délégation des traitements de données à PostgreSQL et l'application serveur des habilitations.
- Les points d'extension `toImplement` et les scénarios holdout, sous réserve d'un encadrement proportionné au risque.

### 1.3. Risques à traiter en priorité

| Risque | Impact potentiel | Références dans cette revue |
|---|---|---|
| Évolution des modèles et données persistantes | Perte de données, rupture de compatibilité, workflows bloqués | MIG-01 à MIG-04 |
| Défaut du moteur d'habilitation | Exposition systémique des données | SEC-01 à SEC-06 |
| Régression du socle commun | Impact simultané sur de nombreuses applications | ARCH-03, VER-02 |
| Explosion du langage de modélisation | Complexité, perte d'autonomie de l'analyste | EXT-01 à EXT-04 |
| Surcoûts SQL et concurrence | Dégradation des temps de réponse, saturation de la base | PERF-01 à PERF-06 |
| Événements perdus ou doublonnés | Incohérences métier et intégrations non fiables | ASYNC-01 à ASYNC-03 |
| Confiance excessive dans les scénarios ou l'IA | Défauts non couverts, validation trompeuse | IA-01, EXT-03, VER-01 à VER-05 |
| Couplage inter-applications et agrégation non autorisée | Duplication métier, pannes en cascade, fuites de données, incohérences entre bases | INT-01 à INT-07, SEC-05/06, ASYNC-01 à ASYNC-03 |
| Divergence des indicateurs, collecte analytique excessive ou contournement des droits | Décisions erronées, exposition de données, surcharge des applications | ANA-01 à ANA-06, INT-07, SEC-05/06 |
| Livraison non maîtrisée ou confusion des environnements | Déploiement non autorisé, version non qualifiée, fuite de données, perte de traçabilité | DEL-01 à DEL-06, VER-04, OPS-02, MIG-01 |
| Studio trop technique ou surchargé | Dépendance persistante aux développeurs, erreurs de conception et décisions mal comprises | UX-01 à UX-15 |
| Référentiels divergents ou obsolètes, conservation non maîtrisée | Droits erronés, incohérences historiques, perte ou exposition de données | DAT-01 à DAT-03, SEC-05/06 |
| Gouvernance insuffisante du parc et des services partagés | Responsabilités floues, changements non autorisés, dépendances critiques et retraits difficiles | GOV-01 à GOV-03, BUS-01/02, OPS-07, IA-02 à IA-04 |
| Centralisation du Studio mal maîtrisée | Fuite inter-projets, conflits de révisions, exécutions non isolées, perte de travail ou dépendance au service central | UX-04 à UX-08, IA-01, EXT-03, SEC-03 |
| Traçabilité insuffisante ou collecte excessive | Incidents difficiles à reproduire, usages mal compris, atteinte à la confidentialité | SEC-04, OPS-01, OPS-03 à OPS-06, VER-05 |

---

## 2. Positionnement et principes directeurs

### POS-01 — Définir un périmètre produit assumé (P0)

Positionner defar comme une plateforme d'industrialisation des applications de gestion internes, et non comme un outil universel de création logicielle ou un remplaçant systématique des développeurs.

| Domaine | Adéquation conceptuelle estimée |
|---|---|
| Demandes, autorisations, circuits de validation | Très forte |
| Référentiels, formulaires, applications administratives | Très forte |
| Gestion documentaire métier, gestion de dossiers | Forte, sous réserve des besoins spécialisés |
| Reporting opérationnel | Moyenne ; prévoir des intégrations si nécessaire |
| ERP généraliste, interfaces grand public très personnalisées | Faible à moyenne |
| Systèmes transactionnels critiques et temps réel | Faible ; qualification spécifique indispensable |

Ces appréciations sont qualitatives, et non des résultats de tests. Le périmètre doit être affiné par les pilotes réels.

Exemples de pilotes : réservation de salles, demandes d'habilitation, gestion de missions, suivi des recommandations, demandes administratives et gestion de dossiers. Éviter un premier pilote dont la criticité ou les contraintes externes rendraient impossible une expérimentation progressive.

**Acceptation :** documentation explicite des cas bien couverts, des limites, des critères de recours aux extensions et des cas où une application traditionnelle reste préférable.

### POS-02 — Mesurer la valeur, pas seulement le volume de code supprimé (P1)

Le succès n'est pas l'élimination de 100 % du code, mais l'élimination du code répétitif qui n'apporte pas de valeur métier particulière.

Mesurer sur des applications réelles : délai entre besoin et application validée, effort de conception, effort de développement spécifique, effort de vérification, effort de maintenance et migration, autonomie de l'analyste, défauts et régressions, proportion de besoins couverts par le modèle ou des modules réutilisables.

Compléter les mesures par des indicateurs d’adoption et de difficultés d’usage issus d’OPS-05, sans confondre fréquence d’utilisation, satisfaction et valeur métier. Comparer si possible à une réalisation traditionnelle équivalente, à périmètre et qualité comparables. Ne pas confondre vitesse de prototypage et coût total de possession.

**Acceptation :** quelques indicateurs reproductibles, avec méthodes de calcul et limites documentées ; pas de promesse de gain chiffré sans mesure.

### POS-03 — Clarifier les responsabilités humaines (P1)

Faire évoluer le rôle du développeur vers la conception et la maintenance des capacités de la fabrique, et celui de l'analyste vers celui d'analyste-concepteur d'applications. Le métier reste responsable de la validation du besoin et des règles ; la plateforme ne transfère pas automatiquement toutes les responsabilités de sécurité ou d'exploitation à l'analyste.

**Acceptation :** responsabilités identifiées pour la modélisation, les extensions, les contrôles, l'approbation et l'exploitation ; séparation des rôles proportionnée à la criticité.

### POS-04 — Positionner defar en complément des ERP et qualifier les domaines de gestion intégrés (P1)

Defar vise les applications de gestion internes, y compris les applications satellites et extensions de processus d'un ERP. Ne pas assimiler la capacité à modéliser des formulaires, des lignes de commande et des approbations à la maîtrise d'un ERP complet. Un ERP couvre notamment des règles transverses de comptabilité, fiscalité, stocks, valorisation, rapprochement, clôture et parfois paie, qui requièrent des garanties métier et transactionnelles spécialisées. Ces exigences varient selon le domaine et l'institution.

Privilégier les processus amont/aval, demandes, validations, dossiers, portails et traitements spécifiques, avec intégration aux API ou événements publics de l'ERP. Exemple : saisir et approuver une demande d'achat dans defar, transmettre la commande autorisée à l'ERP, conserver son identifiant externe et suivre son état ; l'ERP demeure source de vérité des écritures et engagements qui lui appartiennent. Définir autorisations, idempotence, états d'attente, rapprochement, correction et reprise, sans accès direct aux tables métier de l'ERP ni transaction distribuée implicite. Une extension d'ERP désigne ici une application satellite autonome, pas nécessairement un plugin exécuté dans le progiciel.

Un ensemble de modules defar peut constituer une suite de gestion intégrée de périmètre borné, voire un ERP spécialisé si les invariants, performances, obligations et responsabilités de ce périmètre sont effectivement qualifiés. Ne pas viser par défaut le remplacement d'un ERP généraliste, d'un moteur comptable ou d'un cœur bancaire. Préserver P-08 à P-12 et P-19/20.

**Acceptation :** délimitation des sources de vérité et responsabilités, démonstration d'un processus connecté à un ERP ou un simulateur contractuel puis qualification sur le fournisseur réel si retenu ; tests de refus, doublons, indisponibilité, rapprochement et reprise. Aucun domaine réglementé ou critique annoncé comme couvert sans qualification dédiée.

### POS-05 — Établir une matrice vivante de couverture applicative et de maturité (P0 pour le pilote ; P1 pour son extension)

La documentation de synthèse décrit domaine relationnel, CRUD et écrans, règles, habilitations organisationnelles, workflows, événements, jobs/services et extensions `toImplement` ; elle mentionne des applications de référence conformes à la cible spring-react, sans inventorier tous les cas ni démontrer leur aptitude à la production. Ne pas confondre les recommandations de cette revue avec des fonctionnalités déjà implémentées. Les exemples ci-dessous sont des hypothèses de couverture à vérifier, pas des applications certifiées.

| Famille | Adéquation au socle décrit | Points à qualifier selon le besoin |
|---|---|---|
| Référentiels et annuaires métier | Très forte | Droits, import, recherche, historique |
| Demandes administratives, autorisations, habilitations, visas | Très forte | Règles, circuits, tâches, notifications, sécurité |
| Réservation de ressources, salles, véhicules | Forte | Conflits concurrents, récurrence, calendrier, fuseaux |
| Suivi de dossiers, recommandations, réclamations, incidents | Forte | Pièces jointes, affectations, SLA, recherche |
| Missions, congés, formation, achats internes | Forte pour les processus ; variable pour les calculs spécialisés | Soldes, calendriers, indemnités, engagements, intégrations |
| Gestion de projets, contrats, inventaires simples | Forte pour registres et workflows ; variable pour fonctions avancées | Gantt, versionnement documentaire, stocks et mouvements |
| Reporting, enquêtes, tableaux de bord | Variable | Agrégations, exports, édition, collecte externe et volumes |
| ERP, paie, comptabilité, logistique avancée, cœur bancaire | Faible pour le cœur spécialisé ; forte pour certains satellites | Moteurs spécialisés, invariants et qualification métier dédiés |

Établir pour chaque application représentative un périmètre explicite, un inventaire des fonctionnalités et exigences non fonctionnelles, la part couverte par le modèle standard, les modules existants, les extensions spécifiques et les services externes. Distinguer : adéquation conceptuelle, démonstration dans le Studio, scénario conforme sur la cible, qualification technique et métier en environnement représentatif. Le dernier niveau seul peut justifier une revendication de couverture complète du périmètre convenu ; ne pas assimiler absence de code spécifique à aptitude à la production. Documenter les capacités requises, versions, preuves et réserves. Inclure les tests de sécurité, migrations, concurrence, exploitation et charge selon criticité.

**Acceptation :** matrice fondée sur l'inventaire réel du dépôt et des scénarios, avec références aux modèles et tests ; plusieurs applications représentatives qualifiées de bout en bout selon leurs exigences ; limitations explicites et décision modèle/module/extension/intégration/application traditionnelle pour les écarts. Réutiliser les preuves de VER-04, PILOT-01 et POS-02.

---

## 3. Architecture du modèle et du moteur

### ARCH-01 — Distinguer modèle déclaratif, modèle résolu et représentation d'exécution (P1)

Le principe de l'exécution d'un modèle à la demande est pertinent. La lecture de métadonnées en mémoire n'est pas, en soi, un motif pour revenir à la génération de code. En revanche, éviter de répéter à chaque requête les résolutions qui peuvent être faites une seule fois.

```text
Modèle source (JSON, schémas, modules, exigences)
    ↓ validation et résolution
Modèle résolu (defar-modele/1 ou /2, capacités)
    ↓ préparation au chargement, si nécessaire
Représentation interne d'exécution
    ↓ contexte utilisateur + paramètres + données courantes
Exécution par le socle de la cible
```

Vérifier si les structures suivantes sont déjà préparées : métadonnées typées, index par nom, chemins de relations, graphes de workflows, expressions analysées, politiques de sécurité, descriptions d'écrans, structures ou gabarits SQL.

La préparation interne n'implique pas de produire des sources Java ou TypeScript par application. Elle peut rester une transformation en structures mémoire. Ne pré-calculer que les éléments invariants ; les droits effectifs, paramètres et données courantes restent évalués dans le contexte approprié.

**Acceptation :** identifier les opérations répétées au profilage, supprimer les résolutions inutiles si elles sont significatives et vérifier que le comportement reste identique sur les scénarios de conformité. Mesurer le coût de démarrage et la mémoire avant/après.

### ARCH-02 — Maintenir une architecture modulaire simple (P1)

Conserver un monolithe modulaire pour la cible Spring Boot tant qu'aucune contrainte démontrée ne justifie une distribution en services indépendants.

Les responsabilités logiques suivantes peuvent guider la structuration, sans imposer de nouveaux modules physiques ou de nouvelles classes :

```mermaid
flowchart TD
  ST[Studio : conception, IA, simulation] --> M[Modèles versionnés]
  CAT[Catalogue de modules et extensions] --> R[Validation, résolution et préparation]
  M --> R
  R --> RT[Runtime générique]
  MIG[Migrations et évolution] --> RT
  RT --> DATA[Données et requêtes]
  RT --> SEC[Habilitations]
  RT --> RULE[Règles et workflows]
  RT --> UI[Métadonnées et opérations UI]
  RT --> EVT[Événements, jobs et intégrations]
  RT --> AUD[Audit et observabilité]
  RT --> V[Vérification et bon de livraison]
```

PostgreSQL, OIDC/IAM, observabilité et intégrations restent des dépendances techniques explicites. Le catalogue doit déclarer ses dépendances, exports, versions et points d'extension.

**Acceptation :** responsabilités, frontières et dépendances documentées ; pas de refactoring massif sans bénéfice démontré.

### ARCH-03 — Versionner le socle et maîtriser les régressions mutualisées (P0)

Une amélioration du socle peut bénéficier à toutes les applications ; inversement, une erreur peut les affecter toutes. Le socle commun ne signifie pas que toutes les applications doivent nécessairement partager un processus d'exécution ou une base. Pour l’écosystème interopérable proposé, retenir une base métier propre à chaque application et des contrats d’échange explicites (INT-01).

Prévoir des versions identifiables et reproductibles du socle, une matrice de compatibilité des modèles et modules, des tests sur un corpus d'applications représentatives, et un déploiement progressif avec possibilité de retour arrière lorsque le schéma de données le permet. Préférer des versions explicitement épinglées plutôt qu'une mise à jour implicite de toutes les applications.

**Acceptation :** une modification incompatible est détectée avant livraison ; la version exacte utilisée par chaque application est identifiable ; les modalités d'isolation et de mise à jour sont documentées.

### ARCH-04 — Consolider une cible avant de multiplier les moteurs (P0)

Conserver `spring-react` (Spring Boot 4, Java 21, PostgreSQL, OIDC, React/TypeScript/Ant Design) comme cible prioritaire de production et le moteur JavaScript en mémoire comme référence. Maintenir la pause de `dotnet-react` tant qu'un besoin réel ne justifie pas sa reprise.

Documenter la sémantique indépendante des technologies : types, valeurs nulles, dates et fuseaux, décimaux, comparaisons, relations, droits, transitions, erreurs et comportement des opérateurs. La portabilité concerne la sémantique et les capacités prises en charge, non une équivalence automatique de toutes les propriétés non fonctionnelles.

**Acceptation :** une capacité non prise en charge est refusée explicitement ; les vecteurs et scénarios communs passent sur les cibles actives ; les limites du moteur de référence sont explicites.

---

## 4. Performance et rang de charge

### 4.1. État des preuves

Le document de référence indique un chargement du modèle au démarrage, du SQL paramétré, des calculs de portée par `WITH RECURSIVE`, des agrégats et recherches en SQL, sans filtrage des données en Java. Ces choix sont favorables en principe, mais ils ne démontrent pas à eux seuls les performances de production.

La montée en charge, les gros volumes et les latences de production ne sont pas mesurés dans le document. Defar pourrait être compétitif face à une application traditionnelle ; seule une comparaison expérimentale permet de l'affirmer.

Le studio est, lui, mesuré sur `guichet-epreuve` (7 modules, 45 entités, 69 écrans, 30 workflows, 126 scénarios). Ne pas extrapoler ces résultats à la cible de production.

### PERF-01 — Mesurer le coût d'interprétation et de construction du SQL (P0)

- Identifier la part de la latence imputable à la résolution des métadonnées, à l'évaluation des règles, à la construction SQL, à l'exécution PostgreSQL, à la sérialisation et au réseau.
- Vérifier l'utilisation effective du paramétrage JDBC, des requêtes préparées et des éventuels caches. Distinguer cache de gabarits SQL côté application et réutilisation des plans par le pilote ou PostgreSQL ; l'un ne garantit pas l'autre.
- Si les mesures le justifient, mettre en cache des structures de requêtes invariantes par version du modèle et forme de requête. Garder les valeurs utilisateur et les paramètres de portée hors des gabarits partagés.
- Éviter les caches non bornés, les clés ambiguës ou l'inclusion de résultats d'autorisation dans un cache global. Valider les identifiants SQL contre le domaine ; le paramétrage des valeurs ne protège pas automatiquement les identifiants dynamiques.

**Acceptation :** profil et benchmark reproductibles, coût de l'interprétation quantifié, absence de régression fonctionnelle ou de fuite inter-utilisateur ; optimisation uniquement si justifiée.

### PERF-02 — Prévenir les requêtes N+1 (P0)

Examiner les listes comportant des relations et chemins tels que `salle.nom`, les droits par enregistrement, les conditions `when`, les agrégats et la résolution des approbateurs. Favoriser les jointures, projections, chargements groupés ou sous-requêtes appropriées. Éviter une requête par ligne lorsque le traitement peut être groupé.

**Acceptation :** instrumentation du nombre de requêtes par opération ; tests avec différentes tailles de page et cardinalités ; nombre de requêtes ne croissant pas linéairement avec le nombre de lignes pour les cas censés être groupés ; résultats et droits identiques.

### PERF-03 — Optimiser les portées organisationnelles, géographiques et les filtres de droits (P0)

Tester `WITH RECURSIVE` sur des organigrammes larges et profonds, avec rattachements, rôles réservés à une structure et filtres métier cumulés. Analyser les plans PostgreSQL et les index sur les relations utiles. Tester les cas d'arbres invalides, de changements de rattachement et de révocation de droits.

Étendre les mesures aux portées par site et pays, aux rattachements multiples, aux chemins de relations et aux règles de visibilité spécifiques (SEC-05, SEC-06). Vérifier les index sur les clés de rattachement et les jointures, les prédicats combinés (ET/OU), la sélectivité, les plans SQL et le filtrage avant pagination et agrégats ; tester aussi des profils aux périmètres très différents.

Envisager une table de fermeture (closure table), un chemin matérialisé ou un cache de portée uniquement si le profilage révèle un besoin ; prévoir la cohérence et l'invalidation de ces structures lors des changements organisationnels.

**Acceptation :** plans et latences documentés pour des organigrammes représentatifs ; aucun accès hors périmètre, y compris après une modification de rattachement ; solution de repli ou limites documentées.

### PERF-04 — Maîtriser le coût des conditions `when` (P1)

Séparer les conditions invariantes d'un écran, les conditions liées au contexte utilisateur et celles dépendant d'un enregistrement. Éviter l'évaluation répétée de la même expression et les accès SQL individuels inutiles. Préserver l'évaluation serveur et la fraîcheur des données requise par la sémantique.

**Acceptation :** mesures sur écrans riches et listes longues ; équivalence des conditions entre moteur de référence et cible ; aucune confusion entre visibilité UI et autorisation métier.

### PERF-05 — Construire un rang de charge reproductible (P0, avant production)

Utiliser le projet d'épreuve et au moins un pilote réaliste. Si possible, réaliser un sous-ensemble fonctionnel équivalent en Spring Boot traditionnel, avec le même schéma de données ou une conception comparable, la même sécurité, les mêmes scénarios, les mêmes index, la même infrastructure et des réglages documentés. Ne pas comparer un CRUD sans droits à une application defar complète.

#### Matrice de charge proposée (à calibrer)

Les valeurs ci-dessous sont des **points de départ expérimentaux**, non des engagements de service ni des résultats observés.

| Dimension | Exploration proposée |
|---|---|
| Enregistrements des entités principales | 10 000 / 100 000 / 1 000 000 selon le besoin métier |
| Utilisateurs simultanés actifs | 10 / 50 / 100 / 250, puis saturation si pertinent |
| Organigramme | 100 / 1 000 / 10 000 structures selon le cas ; varier profondeur et largeur |
| Portées de données | Sites et pays représentatifs du pilote, rattachements multiples, périmètres étroits et larges, règles de visibilité combinées |
| Opérations | CRUD, listes filtrées, recherche, agrégats, transitions, approbations, intégrations |
| Profil | Lecture dominante, écritures et validations mixtes, pics de concurrence, traitements de fond |
| Durée | Échauffement, charge stable, montée progressive, pic et test prolongé |
| Conditions | Cache froid et chaud, données réalistes, configuration HTTPS et déploiement Docker Compose éprouvés |
| Instrumentation | Collecte normale, pics d’événements, saturation ou indisponibilité de la destination, audit durable des opérations critiques |

Mesurer p50/p95/p99, débit et taux d'erreurs, nombre de requêtes SQL, plans et temps SQL, saturation du pool, CPU, mémoire, GC, verrous, temps de démarrage, files de jobs/événements et temps de récupération. Distinguer le temps HTTP serveur du temps perçu dans le navigateur. Utiliser un profil de charge reproductible (par exemple k6 ou Gatling, après inspection des outils déjà présents).

Inclure des tests de concurrence : modifications simultanées, double approbation, double soumission, intégrité transactionnelle et conservation des événements. Les tests doivent détecter les erreurs fonctionnelles, pas seulement les erreurs HTTP.

#### Seuils d'acceptation à définir avant l'exécution

Pour chaque profil et opération, définir le volume cible, le niveau de concurrence, un budget p95/p99, le taux d'erreurs toléré, les ressources allouées et les invariants métier. À titre d'exemple uniquement, un objectif initial de p95 inférieur à 500 ms pour une consultation paginée et inférieur à 1 s pour une mutation simple peut être discuté ; l'adapter au métier, à l'infrastructure et aux données. Les traitements asynchrones ont des objectifs distincts.

**Acceptation :** scripts, données de test, configuration, versions, résultats et seuils reproductibles ; aucune prétention de conformité pour des profils non testés. Intégrer les preuves du rang de charge au bon de livraison, sans inventer un nouveau numéro de rang avant arbitrage.

Pour les usages transverses activés, mesurer également les latences de bout en bout, le fan-out borné du portail, la disponibilité partielle, la fraîcheur des tâches et l’impact d’un fournisseur lent ou indisponible (INT-03 à INT-06).

### PERF-06 — Consolider les performances du studio (P1)

Préserver et suivre les mesures déjà présentes dans la CI :

| Mesure documentée | Résultat | Cible existante |
|---|---:|---:|
| Entrée vues Cycles / Écrans / Droits | 40–75 ms | 150 ms |
| Vue Objets gérés | 152 ms | 150 ms |
| Revue exportée d'un gros renommage | 0,8 s | 3 s |
| Mise à jour poussée après écriture | 600 ms | 500 ms |
| Scénarios depuis le studio | 1,5 s | 1,4 s |
| Contexte assistant IA | 89 Ko | 108 Ko |
| Enregistrement d'une saisie (prochain chantier) | Non mesuré dans la synthèse | ≤ 300 ms |

La CI ne bloque actuellement, selon la synthèse, qu'au-delà de trois fois la cible. Distinguer les objectifs de qualité, les alertes de dérive et les seuils bloquants. Ne pas durcir arbitrairement la CI sans caractériser la variabilité du banc.

**Acceptation :** banc reproductible, tendances visibles, écarts expliqués, cible de saisie mesurée sur le même projet d'épreuve ; aucun compromis sur la validation du modèle pour gagner du temps.

---
## 5. Expressivité, extensibilité et code spécifique

### EXT-01 — Assumer trois niveaux de réalisation (P1)

| Niveau | Modalité | Exemples |
|---|---|---|
| 1 | Modèle déclaratif standard | Domaine, CRUD, formulaires, droits, validations, workflows, règles simples |
| 2 | Modules et extensions réutilisables, versionnés | Composant d'écran, règle complexe partagée, intégration, capacité métier |
| 3 | Code spécifique explicitement déclaré | `toImplement`, traitement spécialisé, besoin exceptionnel |

Privilégier le niveau 1 lorsqu'il est naturel, le niveau 2 lorsqu'une capacité est réutilisable ou nécessite une frontière technique et le niveau 3 lorsqu'une logique spécifique serait plus lisible et maintenable en code. Ne pas transformer un besoin isolé en nouvelle primitive du langage.

**Acceptation :** guide de décision avec exemples, points d'extension autorisés et limites de chaque niveau ; aucune réimplémentation inutile de mécanismes déjà disponibles.

### EXT-02 — Gouverner l'évolution du DSL (P1)

Avant d'ajouter un concept, opérateur, type ou propriété, vérifier si un mécanisme existant suffit, si l'extension répond à un besoin récurrent, si elle est compréhensible par un analyste, si sa sémantique est portable et testable, et quel est son impact sur les migrations et la sécurité.

Maintenir une bibliothèque fermée d'opérateurs JSON Logic. Documenter types, erreurs, comportement des valeurs nulles, déterminisme, limites de complexité et effets autorisés. Éviter de faire du DSL un langage impératif généraliste. Garder une syntaxe déclarative plutôt que d'exposer des détails SQL, Java ou React au modèle métier.

**Acceptation :** chaque nouvelle capacité dispose d'une justification, d'un schéma, d'une sémantique documentée, de vecteurs de conformité, de tests, et d'une stratégie de compatibilité si nécessaire.

### EXT-03 — Encadrer `toImplement` sans renoncer à la philosophie du projet (P0)

Conserver `toImplement` comme échappatoire légitime et visible dans le modèle. Distinguer le code du socle, le code réutilisable du catalogue et le code spécifique à l'application. Le principe « éclairée sur le modèle, éteinte sur le code » ne doit pas être interprété comme une dispense générale de revue de sécurité ou de contrôle du code spécifique.

Pour chaque implémentation, prévoir selon la nature du traitement :

- contrat d'entrée et de sortie typé ; préconditions, erreurs et postconditions ;
- contexte autorisé, accès aux données et permissions explicites, en évitant le contournement des habilitations du socle ;
- distinction entre logique pure et effets de bord ; règles transactionnelles et comportement en cas d'échec ;
- limites de temps et de ressources, gestion des appels externes et journalisation adaptée ;
- tests fonctionnels, cas limites, tests négatifs, scénarios holdout et analyse de sécurité proportionnée au risque ;
- revue humaine du code lorsque la criticité, les effets de bord ou la sécurité le justifient ; revue systématique du code du moteur et des extensions techniques sensibles.

Un contrat d'interface Java ne constitue pas une sandbox de sécurité. Si l'exécution de code non fiable devient un besoin, définir séparément un modèle de confiance et d'isolation. Ne pas présenter des scénarios holdout comme une preuve d'absence de comportement malveillant ou de défauts non couverts.

**Acceptation :** extensions enregistrées et versionnées, contrats vérifiables, politique de confiance explicite, tests des échecs et effets de bord, contrôles adaptés à la criticité. Les réserves résiduelles doivent apparaître dans le bon de livraison.

### EXT-04 — Définir les contrats des composants d'écran personnalisés (P1)

Prévoir, si les pilotes le nécessitent, une extension contrôlée du rendu React générique : composants réutilisables enregistrés au catalogue, paramètres déclaratifs, liaisons de données typées, événements et opérations autorisés. Éviter l'injection de JavaScript arbitraire dans les modèles ou le contournement des API du socle.

**Acceptation :** composant de démonstration intégré sans fork du moteur, validation des paramètres, compatibilité de versions, accessibilité et respect des droits serveur ; capacité explicitement déclarée et limitations de simulation documentées.

### EXT-05 — Permettre les dépendances techniques propres à une application sans fork du runtime (P1 ; P0 pour la sécurité des extensions activées)

Compléter EXT-03/04 par une chaîne d'extension praticable de bout en bout. Lorsqu'une bibliothèque UI ou backend n'est nécessaire qu'à une application, ne pas l'ajouter automatiquement au runtime commun. Exemples : calendrier avancé, diagramme de Gantt, éditeur spécialisé, calcul d'indemnités, analyse d'un document ou moteur d'optimisation. Distinguer composant UI local, opération/règle backend spécifique, module réutilisable et service externe selon la fréquence du besoin, le couplage, la confiance, les ressources et les contraintes de déploiement.

Le modèle déclare l'extension par un contrat stable, des entrées/sorties et capacités requises ; le code et les dépendances sont enregistrés, versionnés et liés à la cible technique. Prévoir, si nécessaire, un mécanisme de contribution à la construction de l'artefact applicatif : enregistrement explicite des composants React, dépendances npm verrouillées ; module ou bibliothèque backend et dépendances Maven/Gradle verrouillées selon l'outillage réel ; éviter chargement dynamique arbitraire, injection de scripts et modification du socle par application. Une image applicative peut inclure les extensions propres à ce projet tout en consommant une version commune du runtime, sans générer ni maintenir un fork. Déclarer licences, compatibilité, SBOM, vulnérabilités et politiques de mise à jour. Une dépendance non prise en charge sur une cible est refusée ou signalée comme capacité manquante, jamais ignorée silencieusement. Documenter les écarts de simulation ; proposer un substitut de test lorsqu'il est pertinent, sans le confondre avec une preuve sur la cible réelle.

L'analyste choisit une capacité existante ou décrit le besoin et ses scénarios ; Claude Code réalise l'extension et ses tests après arbitrage, avec Claude Design pour les composants UX/UI significatifs (UX-17). Si une extension devient récurrente, évaluer sa promotion au catalogue ; ne pas généraliser par anticipation. Les extensions ne peuvent pas contourner droits, transactions, validation et audit ; du code exécuté dans le même processus est du code de confiance, non une sandbox. Isoler les dépendances non fiables ou lourdes dans un service/processus dédié si nécessaire. Appliquer les politiques de sécurité et de revue d'EXT-03, et l'isolation du Studio partagé d'UX-07.

**Acceptation :** deux applications consomment la même version du runtime, une seule ajoute une dépendance UI et/ou backend via un contrat déclaré ; construction autonome, tests du composant et du backend, tests de sécurité, compatibilité et inventaire de dépendances ; absence de fork et de dépendance imposée à l'autre application. Les limites de portabilité et de simulation sont explicites dans le bon de livraison.

---

## 6. Évolution, migrations et pérennité des applications

### MIG-01 — Faire des migrations un chantier de premier rang (P0)

Le passage d'un modèle neuf à une application exploitée depuis plusieurs années est un changement de difficulté. Le document indique des renommages tracés et des migrations de modèle, mais le chantier de migration des données reste à vérifier dans le dépôt.

Distinguer explicitement :

- version du format de modèle (`defar-modele/1`, `/2`, etc.) ;
- révision du modèle applicatif et de ses exigences ;
- version du moteur/runtime ;
- versions des modules du catalogue et des extensions ;
- version du schéma et état des migrations de données.

Le moteur de migration devrait, dans la mesure du possible, comparer les versions, classer les changements, produire un plan lisible, détecter les incompatibilités et pertes potentielles, permettre une simulation sur une copie de données, journaliser les opérations et valider les invariants avant/après.

| Évolution | Politique proposée |
|---|---|
| Libellé, champ facultatif | Automatisation si sans impact sur les données |
| Renommage tracé | Migration explicite, conservation des données et références |
| Champ obligatoire | Préconditions, stratégie de remplissage et contrôle des données existantes |
| Type ou contrainte modifiés | Détection des valeurs incompatibles, conversion explicite |
| Suppression, fusion ou découpage d'entités | Arbitrage humain, plan de transformation, sauvegarde et vérification |
| Workflow ou périmètre d'habilitation modifié | Analyse d'impact sur les instances et les accès existants |

Ne jamais assimiler un changement destructif à une opération automatique banale. Le retour arrière peut nécessiter une restauration ou une migration compensatoire et n'est pas toujours possible sans perte des nouvelles écritures. Prévoir des sauvegardes testées et des stratégies de déploiement adaptées.

**Acceptation :** scénarios de migration avec données réelles anonymisées ou synthétiques représentatives ; changements sûrs automatisables, changements destructifs bloqués sans décision explicite ; plan, état et résultats auditables ; récupération démontrée après échec.

### MIG-02 — Examiner l'identité stable des objets persistants (P1, arbitrage)

Le choix actuel des noms, sans identifiants cachés, est cohérent avec la lisibilité du modèle et les renommages tracés. Ne pas le remplacer sans preuve d'un problème.

Comparer deux options : conserver les noms avec un historique de renommage fiable et exhaustif, ou introduire une identité technique stable pour certains objets persistants (éventuellement une identité explicite, non cachée). Examiner renommages successifs, réutilisation d'un ancien nom, changements simultanés, fusion de branches, références historiques, import/export, versions de modules et mappings SQL.

Distinguer l'identité d'une définition de modèle et la clé primaire d'un enregistrement métier. Le besoin de stabilité des secondes n'implique pas automatiquement l'ajout d'identifiants cachés aux premières.

**Acceptation :** décision d'architecture documentée avec scénarios de renommage et migration qui démontrent le maintien de l'identité ; aucune introduction généralisée d'identifiants sans arbitrage.

### MIG-03 — Gérer les workflows déjà en cours (P0)

Une modification d'un cycle de vie ou circuit d'approbation ne doit pas bloquer ou réinterpréter silencieusement des dossiers existants. Étudier les stratégies suivantes : conserver la version du workflow pour les instances en cours, migrer explicitement les instances vers un nouvel état ou limiter les changements incompatibles en présence d'instances actives. Définir la politique relative aux tâches, approbateurs, délais, événements et historiques existants.

**Acceptation :** tests avec des instances à plusieurs étapes, approbations en attente et minuteurs programmés ; politique explicite et traçabilité de l'évolution ; aucun dossier orphelin ni transition illégitime.

### MIG-04 — Sécuriser les évolutions de modules partagés (P1)

Gérer les dépendances et exports avec versions reproductibles, vérifier les changements de contrat, identifier les applications consommatrices et analyser l'impact avant une montée de version. Les personnalisations restent dans les points d'extension prévus ; éviter les forks silencieux du catalogue.

**Acceptation :** mise à niveau d'un module sur plusieurs modèles avec scénarios de compatibilité ; refus lisible d'une version incompatible ; procédure de migration des données du module si nécessaire.

---

## 7. Sécurité, habilitations et cloisonnement

### SEC-01 — Centraliser et vérifier toutes les voies d'accès (P0)

L'autorisation doit être imposée par le serveur, indépendamment de la visibilité des écrans. Définir une matrice de couverture pour les opérations existantes :

| Surface | Contrôles attendus |
|---|---|
| CRUD et accès direct par identifiant | Droits d'opération, portée, droits sur entités et attributs lorsque définis |
| Listes, recherches et pagination | Filtrage avant pagination, absence de fuite par totaux ou métadonnées |
| Relations, chemins, champs calculés | Contrôles sur les objets liés et sur les informations dérivées |
| Agrégats, exports et téléchargements | Même périmètre que les données sources, pas de fuite indirecte |
| Écrans et `/api/meta/app` | Métadonnées adaptées aux droits si nécessaire, sans information sensible inutile |
| Transitions et opérations métier | Autorisation, état courant, validation, concurrence et intégrité |
| Jobs, événements, intégrations et `toImplement` | Identité d'exécution, permissions et contexte explicites |

Étendre cette matrice aux contrats publics, aux appels délégués et techniques, aux tâches transverses, aux compteurs et aux projections inter-applications dès qu’ils sont activés (INT-03/05). Les contrôles de l’application source restent obligatoires.

Les conditions `when` sont des conditions d'affichage, et non une frontière de sécurité. Une opération cachée ne doit jamais devenir accessible par un simple appel API direct si l'utilisateur n'a pas le droit de l'exécuter. Toute sémantique non prise en charge doit être refusée plutôt qu'interprétée de manière permissive.

**Acceptation :** matrice renseignée avec points d'enforcement réels, contrôles serveur indépendants de React, tests négatifs et absence de contournement identifié sur le périmètre testé.

### SEC-02 — Renforcer les tests dérivés des rôles et portées (P0)

Exploiter `roles.json`, les droits par entité, `scope`, `for`, l'organigramme et les règles de rattachement pour dériver des scénarios positifs et négatifs. Inclure utilisateurs sans rôle, rôles multiples, rôle réservé à une structure, accès hors périmètre, changement de rattachement, révocation, appels directs et relations indirectes.

Étendre cette couverture aux dimensions site/pays, à leurs combinaisons, aux rattachements multiples, aux restrictions obligatoires et aux droits conditionnels définis dans SEC-05 et SEC-06. Tester séparément les règles d’attribution des rôles et les règles d’accès aux enregistrements, ainsi que l’absence de combinaison indue entre des droits distincts.

Les tests dérivés du modèle vérifient surtout des propriétés cohérentes avec ce modèle. Ajouter des invariants indépendants et des scénarios métier pour détecter une politique d'habilitation erronée dans le modèle lui-même. Définir explicitement la composition des droits et les cas ambigus.

**Acceptation :** tests négatifs systématiques sur les opérations prises en charge, exécutés sur la référence lorsque pertinent et sur `spring-react`, avec résultats traçables par famille de contrôle.

### SEC-03 — Sécuriser le socle et les frontières techniques (P0)

Vérifier les mécanismes OIDC : validation des jetons, issuer, audience selon la configuration, expiration, association des identités et droits applicatifs, révocation selon les exigences. Vérifier également la validation des entrées, les identifiants SQL dynamiques, l'échappement du rendu, la gestion des secrets, les appels sortants, les paramètres de service, les dépendances et le déploiement HTTPS.

Définir les frontières de cloisonnement entre applications, entre modules et entre utilisateurs. Ne pas présumer que defar est multi-tenant : déterminer le mode de déploiement réel et les contrôles qu'il nécessite. Prévoir une analyse de menaces adaptée au périmètre et des tests indépendants sur la cible de production.

**Acceptation :** modèle de menaces, contrôles et limites documentés ; absence de vulnérabilité bloquante connue à la livraison selon une politique définie ; réserves explicites pour les sujets non vérifiés.

### SEC-04 — Rendre les décisions et opérations sensibles auditables (P0 pour les opérations critiques ; P1 pour les enrichissements)

Prévoir une piste d'audit adaptée pour les modifications du modèle et des paramètres sensibles, changements de droits et de périmètres (structures, sites, pays, affectations et règles de visibilité), transferts d’enregistrements, transitions, approbations, appels d'intégration et migrations. Conserver l'identité, l'action, l'objet, l'horodatage, le résultat et la corrélation utile, sans journaliser inutilement secrets ou données personnelles. Définir rétention, accès et protection des traces.

Distinguer la piste d’audit probante de la télémétrie d’usage (OPS-03 à OPS-06). L’audit des opérations sensibles doit être produit par le serveur à partir de l’identité authentifiée et du résultat réel de l’opération, et non à partir d’une déclaration du navigateur. Couvrir selon la criticité les créations, modifications, suppressions, consultations sensibles, exports, transitions, refus d’accès et changements d’habilitation. Pour les mutations, prévoir une sélection explicite des attributs dont les anciennes et nouvelles valeurs sont nécessaires ; exclure par défaut les secrets, jetons, contenus sensibles et données non indispensables. Distinguer une tentative, un refus, une transaction annulée et une mutation effectivement validée.

Privilégier, pour les mutations critiques, un enregistrement d’audit atomique avec la mutation ou une outbox transactionnelle (ASYNC-01) si une destination externe est requise. Prévoir un mécanisme distinct pour conserver les tentatives refusées ou échouées malgré le rollback. Définir la conduite à tenir en cas d’impossibilité de journaliser une opération critique ; aucune perte silencieuse. Les garanties de durabilité, d’intégrité, de rétention et de consultation doivent être adaptées au risque : accès en écriture restreints, protection contre la modification et suppression non autorisées, sauvegarde et vérification de l’intégrité, audit des accès aux journaux sensibles. Ne pas assimiler des logs techniques échantillonnés à une preuve d’audit.

Appliquer aux journaux les frontières inter-applications et les habilitations de consultation, notamment par site, pays, structure ou autre périmètre autorisé (SEC-05/06). Définir une politique explicite pour les événements historiques après changement de rattachement : conserver les attributs de contexte nécessaires au moment de l’action, mais évaluer les droits de consultation courants selon une politique approuvée. Un administrateur fonctionnel ne dispose pas automatiquement du droit de lire les parcours individuels ou le contenu des modifications. Prévoir des politiques de conservation distinctes par finalité, validées par les responsables métier, sécurité et protection des données ; contrôler également les exports, agrégats et purges.

**Acceptation :** reconstitution d’un scénario sensible et des changements de droits associés ; preuve des mutations réellement validées, des échecs et des refus ; tests de crash, rollback, indisponibilité, révocation, accès hors périmètre et absence de secrets ; protection et conservation des journaux démontrées selon le niveau de criticité.

### SEC-05 — Généraliser les portées de données au-delà de l'organigramme (P0 si requis par le pilote)

Conserver le RBAC existant (rôles, fonctionnalités, droits par entité, `scope`, `for`) et le compléter, si nécessaire, par des portées fondées sur les attributs du contexte utilisateur et des données (approche ABAC ciblée). Le cloisonnement fonctionnel par rôle doit être distingué du cloisonnement des enregistrements : le droit de consulter une entité ne signifie pas le droit d'en consulter tous les enregistrements.

#### Dimensions indépendantes et contexte de rattachement

Une structure représente une unité organisationnelle ; un site représente un lieu d'implantation ; un pays représente une dimension géographique. Le site et le pays sont des attributs ou relations de rattachement, et non des niveaux supplémentaires imposés à l'organigramme. Un site peut lui-même référencer son pays. Plusieurs structures peuvent partager un site, une structure peut intervenir sur plusieurs sites et un utilisateur peut disposer de rattachements ou d'habilitations sur plusieurs sites ou pays. Ne pas déduire systématiquement le site d'une structure ni le site d'un utilisateur à partir de son seul pays.

S'appuyer sur les référentiels et les relations du domaine, notamment ceux du catalogue lorsqu'ils existent (`rh-socle` ou autres modules), sans imposer un référentiel géographique universel dans le noyau ni dupliquer inutilement les attributs. Le contexte d'autorisation est résolu côté serveur à partir de l'identité, des rattachements et des habilitations effectifs ; il peut exposer, selon le modèle, l'agent, sa structure, ses sites et ses pays autorisés. Une sélection de site dans l'interface ne peut jamais élargir ce contexte.

Distinguer les rattachements ordinaires (par exemple, site principal de l'agent) des périmètres explicitement attribués dans le cadre d'une habilitation (par exemple, sites supervisés par un gestionnaire). Un utilisateur peut avoir des périmètres différents selon le rôle exercé ; ne pas fusionner indépendamment les sites, pays et structures de tous ses rôles pour fabriquer des combinaisons non autorisées.

| Portée proposée | Sémantique attendue |
|---|---|
| Personnelle | Enregistrements appartenant à l'utilisateur ou le concernant, selon la relation métier déclarée |
| Structure directe | Enregistrements rattachés à une structure autorisée |
| Hiérarchique | Enregistrements rattachés à une structure autorisée ou à ses descendants, selon la sémantique existante |
| Site | Enregistrements dont le site correspond à un site autorisé pour ce droit |
| Pays | Enregistrements dont le pays correspond à un pays autorisé pour ce droit |
| Personnalisée | Comparaison d'attributs ou de relations métier déclarés (voir SEC-06) |
| Globale | Absence de restriction de portée pour le droit explicitement accordé, sans neutraliser les restrictions obligatoires |

Ces dimensions doivent rester facultatives et utilisables par entité, rôle et opération, en réutilisant les mécanismes existants lorsque leur sémantique le permet. Une entité peut avoir des portées différentes pour la lecture, la création, la modification ou une transition. Les référentiels communs peuvent rester accessibles selon des droits explicites. Ne pas ajouter systématiquement des colonnes `site` et `pays` à toutes les entités.

#### Rattachement des données à leur périmètre

Le modèle doit identifier la relation pertinente pour chaque objet protégé : directe (`Demande.site`), indirecte (`Reservation.salle.site` ou `Reservation.salle.site.pays`), éventuellement issue d'une relation multiple lorsque le besoin le justifie. Le chemin est déclaré et validé contre le domaine ; aucun rattachement implicite au créateur ou à sa structure ne doit être supposé. Les noms ci-dessus sont illustratifs, non une syntaxe de schéma approuvée.

Définir si le rattachement de sécurité suit le référentiel courant ou doit être conservé à la création (par exemple, site de traitement d'un dossier historique). Pour les chemins traversant plusieurs relations, définir les cardinalités autorisées et le sens de correspondance (par exemple, au moins un site autorisé), sans exposer pour autant les autres objets liés. Si une portée requise ne peut être résolue, notamment en cas de valeur nulle ou de rattachement absent, refuser l'accès correspondant ; les données non rattachées ne sont accessibles que par une politique explicitement prévue. Une donnée commune n'est pas assimilée implicitement à une donnée sans site.

#### Composition des droits et des portées

Privilégier une sémantique déterministe : les conditions d'un même droit se combinent par ET par défaut ; une alternative métier doit être déclarée explicitement. Les droits indépendants accordés par plusieurs rôles se combinent par OU après évaluation complète de chaque droit, sous réserve des restrictions obligatoires. Le rôle doit être applicable au contexte considéré (`for` selon sa sémantique réelle) avant d'accorder l'opération. Préserver les éventuelles règles de refus existantes et arbitrer leur priorité avant toute évolution.

```text
Droit effectif pour une opération et un enregistrement =
    restrictions obligatoires applicables satisfaites
    ET
    au moins un droit applicable autorisant cette opération
    dont toutes les conditions de portée et de visibilité sont satisfaites
```

Exemples métier (non normatifs pour la syntaxe JSON) :

| Profil et opération | Périmètre |
|---|---|
| Agent — consulter les salles | Site de l'agent, indépendamment de la structure gestionnaire |
| Gestionnaire local — gérer les réservations | Sites qui lui sont attribués au titre de ce rôle |
| Responsable d'un service — consulter les demandes | Structure et descendants, indépendamment du site si aucun filtre géographique n'est requis |
| Responsable local d'un service — consulter les demandes | Structure et descendants ET site autorisé |
| Coordinateur national — consulter les demandes | Pays autorisé, tous sites et structures concernés |
| Superviseur multi-sites — consulter les dossiers | Site A OU site B, explicitement attribués |
| Administrateur métier — consulter les dossiers | Portée globale explicitement accordée, sous réserve des restrictions obligatoires |

Une portée locale sur un rôle ne constitue pas automatiquement une interdiction absolue pour les autres rôles. Si le métier exige qu'une frontière de site ou de pays ne puisse être franchie, même avec un autre rôle, la déclarer séparément comme restriction obligatoire applicable à l'entité et aux opérations concernées. Les conditions obligatoires ne sont pas contournables par un droit global ordinaire. Ne pas introduire un système général de priorités, de refus ou de délégations sans besoin établi.

#### Exécution, intégrité et évolution

Appliquer les prédicats de portée dans les requêtes SQL paramétrées avant pagination, agrégats, recherche, export et sélection des objets liés. Contrôler aussi l'accès direct, les écritures et les transitions : vérifier l'état initial et le périmètre résultant d'une modification, valider le rattachement d'une création, empêcher un utilisateur de déplacer un enregistrement vers un site ou un pays hors de ses droits. Un transfert inter-sites ou inter-pays légitime doit être autorisé comme opération métier explicite, avec les contrôles adaptés. Protéger les attributs qui déterminent le périmètre et les habilitations contre les modifications non autorisées, y compris lors des imports.

Évaluer les changements de rattachement, affectations multiples, révocations et caches de contexte. Définir les conditions de rafraîchissement et d'invalidation des droits ; aucun cache partagé ne doit mélanger les périmètres des utilisateurs. Vérifier la cohérence des relations site/pays lorsqu'elles coexistent et la politique de migration des objets déjà persistés. Déclarer les capacités nécessaires dans le modèle résolu si la cible ne les prend pas toutes en charge ; une portée non supportée doit être rejetée, jamais remplacée par une portée globale.

**Acceptation :** un même modèle permet des consultations par structure, site, pays et leurs combinaisons sans créer de structures artificielles ; les sites multi-structures et les rôles multi-sites sont testés ; les frontières obligatoires, les cas sans rattachement, les accès directs, les agrégats, les changements de périmètre et les combinaisons de rôles sont vérifiés sur la référence et `spring-react`. Vérifier que les anciens modèles conservent leur comportement documenté ou font l'objet d'une migration explicite et revue. Mesurer les plans SQL et la latence selon PERF-03.

### SEC-06 — Prévoir des règles de visibilité métier déclaratives (P0 si requises par le pilote)

Les portées standard couvrent les besoins fréquents, mais certaines applications nécessitent des conditions de visibilité propres à un objet ou à un processus. Évaluer d'abord les filtres de droits et les règles nommées existants, puis étendre leur usage de manière minimale. Une règle de visibilité de données est un prédicat d'autorisation évalué côté serveur, distinct d'une condition d'affichage `when`, d'une validation et d'une règle de désignation d'approbateur. Elle ne doit pas devenir un second moteur d'habilitation concurrent.

Distinguer trois usages, avec une composition explicite :

- **Restriction d'un droit** : préciser les conditions supplémentaires d'accès pour un rôle et une opération (ET avec la portée de ce droit).
- **Autorisation particulière** : accorder un droit sur les seuls enregistrements répondant à une relation métier explicite (par exemple, dossier affecté au gestionnaire ou tâche d'approbation active). C'est un droit conditionnel distinct, combiné par OU avec les autres droits applicables ; il ne donne aucun accès aux autres enregistrements et ne contourne pas les restrictions obligatoires.
- **Restriction obligatoire** : imposer un invariant métier de sécurité à tous les droits auxquels il s'applique (par exemple, frontière géographique stricte ou confidentialité). Elle reste applicable aux autorisations particulières. N'introduire cette distinction dans le DSL que si les mécanismes existants ne permettent pas de l'exprimer sans ambiguïté.

| Situation | Règle illustrative |
|---|---|
| Demandes publiées à l'ensemble d'un pays | Accès de lecture aux demandes publiées ET relevant du pays autorisé |
| Dossier personnel | Auteur de la demande OU bénéficiaire explicitement désigné, selon les droits prévus |
| Traitement transversal | Accès au dossier précisément affecté à l'utilisateur, indépendamment du site ordinaire si le modèle l'autorise |
| Circuit de validation | Approbateur d'une tâche active sur ce dossier ; accès aux seules données et opérations nécessaires à cette tâche |
| Dossier confidentiel | Restriction obligatoire aux personnes habilitées selon la politique métier, même si un droit de portée globale existe |
| Référentiel partagé | Droit de lecture explicite sur les enregistrements communs et sur ceux du site autorisé, sans traiter un site nul comme un partage implicite |

Exemple d'accès transversal : un agent à Dakar voit les dossiers de son site par son droit habituel ; un droit conditionnel de lecture lui permet aussi de consulter un dossier de Saint-Louis qui lui est personnellement affecté. Il ne voit pas les autres dossiers de Saint-Louis. Si l'application impose un cloisonnement inter-sites absolu, cette autorisation particulière reste sans effet hors de la frontière obligatoire. L'accès de lecture lié à une affectation n'implique ni modification ni validation ; ces opérations nécessitent leurs propres droits. La fin d'une affectation ou d'une tâche retire l'accès correspondant, sauf politique explicite de conservation d'un accès historique.

#### Langage et exécution

Privilégier les règles nommées et les opérateurs déclaratifs déjà disponibles, avec des entrées typées : contexte d'autorisation serveur, enregistrement courant, chemins de relations validés, paramètres de confiance si nécessaires. Le studio doit permettre de définir les cas courants sans écrire de JSON Logic à la main. Préférer une syntaxe métier lisible pour la portée standard et réserver les expressions aux conditions spécifiques. Les exemples ci-dessus spécifient une sémantique, pas de nouvelles clés JSON imposées à `roles.json` ou `rules.json` ; l'agent doit examiner les schémas et contrats existants avant de proposer une extension.

Limiter les règles de visibilité aux expressions déterministes, sans effet de bord, dont la sémantique peut être reproduite par le moteur de référence et traduite en prédicats SQL paramétrés sur la cible de production, notamment par jointures ou `EXISTS`. Documenter types, valeurs nulles, cardinalités, conditions de négation et dépendances ; empêcher les références circulaires et les fuites par relations ou attributs non autorisés. L'accès interne aux attributs strictement nécessaires à l'évaluation d'une politique ne doit pas autoriser leur restitution à l'utilisateur.

Ne pas filtrer en mémoire après lecture ou pagination pour contourner une expression non traduisible ; refuser au stade de validation/résolution les constructions non prises en charge. En cas d'erreur d'évaluation ou de contexte manquant, ne jamais accorder le droit concerné ; si l'erreur affecte une restriction obligatoire, refuser l'opération. Ne pas faire de `toImplement` arbitraire une voie ordinaire d'autorisation : toute extension exceptionnelle de ce domaine sensible nécessite un contrat, une revue et des preuves de conformité spécifiques (EXT-03), sans contourner les garanties SQL et serveur. Ne pas introduire un moteur externe de politiques par principe.

#### Studio, vérification et bon de livraison

Dans l'éditeur de droits, présenter séparément le rôle, l'entité, les opérations, les portées, les conditions métier et les restrictions obligatoires. Prévoir des simulations par persona et enregistrement avec explication du droit applicable, de la portée et du motif d'autorisation ou de refus, réservées aux concepteurs/administrateurs habilités. Les réponses ordinaires de l'API ne doivent pas révéler l'existence de dossiers invisibles.

Dériver des cas positifs et négatifs des politiques : même site mais autre structure, même structure mais autre site, sites différents dans un même pays, autre pays, utilisateur multi-sites, rôle global concurrent, affectation exceptionnelle, tâche achevée, relation absente, modification des attributs de portée et accès par relation ou agrégat. Ajouter des scénarios métier indépendants du modèle, des vecteurs de conformité inter-moteurs et une analyse d'impact lors d'une modification de politique. Tracer les capacités, contrôles effectués, réserves et hors champ dans le bon de livraison sans prétendre à une couverture absolue.

**Acceptation :** les cas métier spécifiques sont exprimables par le modèle sans code applicatif pour les cas courants ; une règle de visibilité ne crée pas implicitement un droit d'opération ; les autorisations conditionnelles n'élargissent pas le périmètre au-delà de leur objet ni des restrictions obligatoires ; aucun écart de résultats ou fuite indirecte n'est identifié sur les scénarios de conformité et de sécurité exécutés. Les politiques non supportées sont refusées explicitement et la simulation reste compréhensible pour un analyste.

### SEC-07 — Authentification renforcée et confirmation des opérations sensibles (P0 si exigée par le métier)

Prévoir une politique d'authentification par opération ou transition, éventuellement conditionnée par les données métier (montant, sensibilité, contexte). L'analyste exprime une exigence de niveau d'assurance et de fraîcheur, par exemple « confirmer chaque approbation au-dessus d'un seuil ». La configuration institutionnelle associe cette politique aux méthodes autorisées (TOTP, WebAuthn ou autres) et au fournisseur IAM. Ne pas réimplémenter le stockage des secrets OTP, l'enrôlement ou la validation des facteurs dans chaque application. Étudier les mécanismes OIDC d'authentification renforcée, notamment RFC 9470 et les niveaux d'authentification de Keycloak ; vérifier la capacité réelle du fournisseur, les claims de confiance et la fraîcheur du facteur requis, et non seulement la date d'ouverture de session.

Le serveur doit refuser l'opération tant que l'assurance requise n'est pas prouvée, y compris via appel API ou Workspace. Pour une confirmation par transaction, créer une intention temporaire liée à l'identité, à l'opération, aux données et à leur version, à la session et à une expiration ; valider la preuve côté serveur, recontrôler droits et données, empêcher le rejeu et consommer l'intention de manière atomique avec l'opération ou via un mécanisme équivalent éprouvé. Si les données changent, demander une nouvelle confirmation. Aucun code TOTP ni secret ne doit être enregistré dans les traces ; journaliser le résultat de la confirmation et la décision. Prévoir annulation, expiration, absence de facteur et indisponibilité IAM avec refus sûr. Ne pas confondre authentification renforcée, autorisation métier, approbation à plusieurs personnes et signature électronique d'un contenu. Un TOTP n'est pas une preuve cryptographique de signature du document ni un facteur résistant au phishing.

**Acceptation :** un cas pilote avec seuil métier ; tests sous/sur le seuil, absence de droit malgré MFA, preuve insuffisante ou ancienne, rejeu, double soumission, données modifiées pendant confirmation, API directe, annulation et indisponibilité IAM ; contrôle sur la cible réelle et audit sans secrets. En cas de capacité non prise en charge, refuser de livrer la politique comme satisfaite. Références : https://www.rfc-editor.org/rfc/rfc9470.html ; https://www.keycloak.org/docs/latest/server_admin/ (Step-up authentication).

---

## 8. Événements, jobs, minuteurs et intégrations inter-applications

### ASYNC-01 — Garantir la persistance et la reprise (P0 pour les fonctions critiques)

Le document indique l'émission d'événements après transaction ; cela ne prouve pas que l'événement est durablement enregistré. Vérifier le comportement entre validation de la transaction, émission, réception et traitement.

Étudier le pattern **Transactional Outbox** pour enregistrer, dans la même transaction que le changement métier, les événements qui doivent survivre à un arrêt du processus. Un mécanisme PostgreSQL et un worker peuvent suffire initialement ; ne pas introduire un broker distribué sans besoin établi.

```text
Transaction métier : données + événement durable
                 ↓ commit
Worker : récupération et traitement
                 ↓
Succès enregistré / nouvelle tentative / erreur à traiter
```

Préciser les garanties par type d'événement. Ne pas promettre une livraison exactement une fois de bout en bout sans mécanisme démontré. Privilégier les traitements idempotents, la déduplication appropriée et la conservation des erreurs.

**Acceptation :** tests de crash avant/après commit, avant/après effet externe et avant acquittement ; aucun événement métier critique perdu dans les scénarios couverts ; doublons gérés selon le contrat.

### ASYNC-02 — Fiabiliser `job`, `service` et minuteurs (P0 pour les fonctions critiques)

Persister l'état des tâches nécessitant une reprise, échéances, nombre de tentatives et erreurs. Définir les politiques de concurrence, verrouillage ou réclamation du travail, temporisation des retries, échéance maximale, traitement des tâches bloquées, idempotence des appels sortants et comportement lors d'une exécution en plusieurs instances.

Tenir compte des changements de paramètres, fuseaux horaires, redémarrages et versions du modèle. Prévoir une intervention opérateur contrôlée pour rejouer, annuler ou examiner une tâche.

**Acceptation :** tests de reprise et de concurrence, comportement documenté en cas d'indisponibilité externe, file d'erreurs consultable et opérations de reprise auditées.

### ASYNC-03 — Mesurer et exploiter les traitements asynchrones (P1)

Mesurer débit, âge des tâches, profondeur de file, taux d'échecs, nombre de retries et temps de reprise. Tester la saturation et définir les protections contre une accumulation incontrôlée, ainsi que les stratégies de rétention et purge.

**Acceptation :** scénario de charge asynchrone reproductible, indicateurs disponibles et procédure opérateur documentée.

### INT-01 — Préserver l'autonomie des applications et expliciter leurs contrats publics (P1)

Faire de l'interopérabilité une capacité native du socle, et non une raison de fusionner les applications. Chaque application métier possède sa propre base de données, son schéma, ses migrations, ses données de référence locales et son cycle de déploiement. Une même instance PostgreSQL peut héberger plusieurs bases si les exigences le permettent ; les comptes, accès, sauvegardes et restaurations doivent préserver l'isolation attendue. Le portail transverse est lui-même une application distincte, propriétaire uniquement de ses données (préférences, favoris, projections éventuelles).

Interdire par défaut les accès SQL directs inter-applications, les clés étrangères entre bases et les dépendances aux tables internes d'une autre application. Désigner pour chaque donnée ou capacité métier une application propriétaire (source de vérité). Une référence externe associe une identité d'application et un identifiant métier stable ou opaque ; son libellé et ses informations de présentation peuvent être récupérés via un contrat autorisé ou une projection explicitement non autoritative. Définir le comportement en cas de suppression, d'indisponibilité ou d'évolution de la référence.

Distinguer la réutilisation à la conception (module du catalogue, installé et exécuté localement) de la réutilisation à l'exécution (capacité fournie par une autre application). Les exports inter-modules du modèle ne valent pas automatiquement contrat réseau public. Conserver le monolithe modulaire à l'intérieur de chaque application ; ne pas confondre ce découpage du parc applicatif avec une obligation de microservices.

Prévoir un catalogue des applications déployées et de leurs capacités publiées : identifiant stable, nom, URL de base approuvée, version des contrats, état, catégories et informations de présentation. Séparer la définition dans le modèle des paramètres de déploiement (URL, secrets et identités techniques). Commencer avec une configuration administrée si elle suffit ; étudier un registre dynamique seulement si nécessaire. Une capacité absente, non compatible ou non autorisée ne doit pas être consommée silencieusement.

**Acceptation :** deux applications autonomes, chacune avec sa base et ses identifiants de connexion distincts, échangeant via un contrat explicite ; pas d'accès direct aux tables de l'autre ; évolution et indisponibilité d'une application testées ; manifeste et dépendances vérifiables.

### INT-02 — Exposer les points d'entrée et les actions rapides (P1)

Permettre à une application de déclarer les fonctionnalités et points d'entrée qu'elle souhaite publier au-delà de sa propre navigation, en réutilisant `feature.json`, les menus, les écrans, les opérations et les métadonnées existantes lorsque possible. Une action rapide désigne une intention métier stable (par exemple `conges.demander`, `reservations.creer`) et non une route React interne fragile. Le fournisseur résout cette intention en un écran ou parcours autorisé, avec paramètres typés, contexte initial facultatif, libellé, description et version. L'URL effective est déterminée à partir de la configuration de déploiement approuvée. Les paramètres sensibles ne doivent pas transiter dans les URL ; préférer si nécessaire un contexte temporaire opaque, lié à l'identité et à l'audience.

Un portail ou une application consommatrice peut afficher un raccourci vers le formulaire de congé, ouvrir un dossier précis ou ouvrir une création préremplie. Le préremplissage ne confère aucun droit et ses valeurs restent validées côté serveur. Les raccourcis n'exécutent jamais de mutation au simple chargement d'une URL. Prévoir navigation de retour sûre, contexte de provenance, accessibilité et comportement explicite lorsque la fonctionnalité n'est plus disponible. Ne pas autoriser une URL arbitraire fournie par l'utilisateur ou un jeton dans l'URL.

Les actions exposées sont sur liste positive ; le portail ne publie pas l'ensemble des CRUD, écrans ou métadonnées internes. L'accès à l'application et à la fonctionnalité est vérifié selon l'identité courante ; l'application cible applique systématiquement ses propres droits, portées et règles de visibilité (SEC-05/06), y compris lors d'un accès direct. Le catalogue des actions visibles est lui-même soumis à autorisation ; la visibilité d'un raccourci n'est pas une preuve d'autorisation d'exécuter l'opération.

**Acceptation :** une application publie une action de création de congé et une autre une réservation de salle ; le portail et une application tierce peuvent les ouvrir sans développement spécifique au consommateur pour ces cas standard ; paramètres non valides et accès non autorisés refusés ; changement de route interne sans rupture du contrat public compatible.

### INT-03 — Proposer une boîte de tâches et un espace de travail transverses (P1)

Étudier un portail de travail unifié, provisoirement nommé « Defar Workspace », déployé indépendamment des applications métier. Il offre une page d'accueil personnalisée, les applications accessibles, les actions rapides, une boîte de tâches transverse, le suivi des demandes de l'utilisateur, les notifications et les favoris. La recherche transverse est un enrichissement éventuel ; elle ne doit pas conduire à exposer ou indexer sans contrôle l'intégralité des données métier.

Réutiliser la sémantique des workflows et circuits d'approbation du socle pour publier automatiquement les tâches qui le permettent ; prévoir également des tâches déclarées hors workflow (dossier à examiner, action à réaliser). Définir un contrat minimal de tâche : identifiant unique dans l'application source, application, type, titre ou résumé minimisé, date de création, échéance si connue, état, priorité éventuelle, point d'entrée de traitement et version de révision. L'affectation (personne, groupe, rôle, périmètre, candidat ou délégation) reste résolue selon les règles de l'application source. La liste et les compteurs ne doivent inclure que les tâches effectivement visibles par l'utilisateur. Un contrat similaire mais distinct peut exposer les demandes initiées et les notifications.

Commencer par des API de lecture filtrées côté fournisseur et une agrégation à la demande, avec appels parallèles bornés, délais d'attente, pagination et affichage de disponibilité partielle. Si la volumétrie ou le nombre d'applications le justifie, envisager un index/projection du portail alimenté par événements durables (création, réaffectation, retrait, clôture), avec déduplication, réconciliation et contrôle de fraîcheur. Ne pas faire confiance à une projection obsolète pour l'autorisation : revérifier la visibilité auprès de la source avant exposition de données sensibles, ou masquer les résultats impossibles à autoriser ; les révocations doivent respecter les exigences définies. Les compteurs, notifications, favoris et résultats de recherche ne doivent pas fuir d'informations hors périmètre.

La première version ouvre l'écran de traitement dans l'application propriétaire. L'approbation, le rejet ou d'autres mutations directement depuis le portail sont un enrichissement réservé aux opérations explicitement exposées, dont les paramètres, confirmations, validations et effets de bord sont connus. Vérifier l'état et la révision de la tâche côté source au moment de l'action, traiter la concurrence et les doubles soumissions. Le portail n'héberge pas un moteur de workflow concurrent ni un second état métier autoritatif. Une application doit pouvoir continuer à fonctionner lorsque le portail est indisponible.

**Acceptation :** un utilisateur voit dans une interface unique les tâches de deux applications indépendantes et accède à leur traitement avec SSO ; retrait ou réaffectation pris en compte selon la fraîcheur contractualisée ; aucune fuite par résumé, compteur ou tâche hors site ; indisponibilité partielle explicite ; après traitement, état et historique restent détenus par l'application source.

### INT-04 — Réutiliser des capacités métier à l'exécution, par intégration déclarative (P1)

Permettre à l'analyste-concepteur de consommer une capacité publiée par une application sans réimplémenter son domaine, ses écrans, ses règles et ses workflows. Réexaminer les primitives `service`, les règles, événements et abonnements existants avant d'ajouter des concepts au DSL. Le studio doit permettre de découvrir les capacités autorisées, consulter leurs entrées/sorties et restrictions, déclarer une dépendance et associer les champs du contexte courant aux paramètres typés. L'intégration doit être validée et vérifiable par le modèle, sans exposer du SQL ni des URL arbitraires à l'analyste.

| Mode | Exemple | Contrat attendu |
|---|---|---|
| Navigation contextualisée | Depuis un projet, ouvrir le formulaire de réservation avec la référence du projet et les dates proposées | Point d'entrée, paramètres typés, retour facultatif |
| Consultation | Rechercher les salles disponibles pour un site et une période | API de lecture filtrée, pagination et résultats typés |
| Sélection d'une ressource | Choisir une salle, un agent ou un référentiel dans une autre application | API de recherche/sélection et référence externe stable ; composant générique si justifié |
| Commande métier | Demander une réservation depuis un workflow de projet | API métier explicite, validations source, autorisation, clé d'idempotence, résultat ou état de suivi |
| Réaction asynchrone | Mettre à jour la référence de réservation du projet après confirmation ou annulation | Événements versionnés, corrélation, reprise, déduplication |

Exemple : l'application Projets possède une réunion de projet et son contexte. Elle appelle la capacité `reservations.rechercherDisponibilites`, ou ouvre `reservations.creer` avec les données initiales autorisées ; Réservations vérifie les droits et la disponibilité, crée ou refuse la réservation, puis expose l'identifiant et l'état. La réunion conserve seulement la référence externe et, si utile, une projection de l'état. L'occupation effective de la salle et les règles de concurrence restent dans Réservations. Une création de réunion réussie ne signifie pas automatiquement que la salle est réservée. Prévoir un état « réservation en attente » ou « réservation échouée » si l'opération n'est pas atomique. Un résultat de redirection ou un événement de retour doit être validé ; le consommateur ne doit pas considérer une valeur transmise par le navigateur comme une preuve de réservation.

Pour les lectures, utiliser des interfaces stables, éventuellement HTTP/JSON décrites par un contrat machine-readable (OpenAPI si pertinent). Pour les mutations, publier des opérations métier intentionnelles plutôt que du CRUD générique, documenter erreurs, états, délais, idempotence, droits et garanties. Pour les processus à plusieurs applications, ne pas présumer d'une transaction ACID distribuée : définir états intermédiaires, reprises, compensations métier lorsque possibles et intervention humaine si nécessaire. Ne pas réessayer aveuglément une mutation à résultat inconnu. Les dépendances synchrones doivent être bornées ; éviter les chaînes d'appels et cycles qui rendent tout le SI indisponible.

**Acceptation :** démonstration Projets/Réservations avec bases indépendantes : ouverture contextualisée, recherche, création autorisée, référence de retour, gestion des conflits, refus hors périmètre et panne du fournisseur ; pas de réimplémentation de la réservation côté Projets ; tests de contrats et de compatibilité sur les versions retenues. Les modes non requis restent optionnels.

### INT-05 — Sécuriser et gouverner les échanges entre applications (P0 pour les intégrations en production)

S'appuyer sur l'identité institutionnelle commune (OIDC/SSO). Distinguer authentification commune et habilitations propres à chaque application. Pour un appel au nom d'un utilisateur, employer un mécanisme d'identité déléguée approuvé par l'IAM, avec jeton destiné à l'API cible et permissions minimales (échange de jeton si le fournisseur le permet). Ne jamais accepter un identifiant utilisateur, un site, un pays ou des rôles transmis par le consommateur comme preuve d'autorisation. Pour un traitement autonome, employer une identité technique dédiée avec permissions et périmètres explicites ; ne pas utiliser un compte omnipotent pour le portail. La cible revalide les droits fonctionnels, le cloisonnement et les règles métier, sans élargissement de privilèges via le consommateur. Examiner les cas de délégation, révocation, substitution d'identité, audience et expiration.

Prévoir une gouvernance proportionnée des contrats : fournisseur propriétaire, consommateurs connus, schémas d'entrée et de sortie, versions compatibles, politique de retrait, environnement cible et exigences de disponibilité. Vérifier les dépendances à la résolution quand possible et au déploiement pour celles qui dépendent d'une autre application. Le bon de livraison doit distinguer la conformité locale et la qualification d'un ensemble d'applications dans des versions identifiées. Les modèles résolus et le studio ne doivent pas contenir de secrets de connexion. Les destinations réseau et redirections sont administrées et validées pour prévenir les appels et accès non prévus.

Propager un identifiant de corrélation et, selon les besoins, le contexte de trace technique entre portail, application consommatrice et fournisseur (OPS-01/03). Auditer qui a demandé une action, quelle application l'a initiée, sous quelle identité elle a été exécutée, sur quel objet et avec quel résultat, sans dupliquer inutilement les données sensibles. Respecter SEC-04 à SEC-06 dans les tâches, notifications, projections et traces. Tester la concurrence, les pannes partielles, les délais, la limitation de débit, les doublons et les divergences de version. Une capacité non supportée ou une autorisation indéterminée doit être refusée explicitement.

**Acceptation :** tests positifs et négatifs inter-applications sur la cible réelle : accès direct interdit, jeton inadéquat, utilisateur hors site/pays, rôle révoqué, appel technique hors périmètre, double commande, délai et reprise ; corrélation de bout en bout ; version incompatible détectée ; responsabilité de chaque application démontrée.

### INT-06 — Qualifier progressivement l'expérience unifiée et l'écosystème (P1/P2)

Ordonnancer les travaux sans transformer le portail en prérequis de toutes les applications. Étape 1 : identité commune, isolation des bases et contrats publics d'applications, catalogue simple, raccourcis et navigation contextualisée. Étape 2 : boîte de tâches agrégée en lecture, suivi des demandes et notifications minimisées, ouverture des écrans sources. Étape 3 : consommation déclarative des consultations, sélecteurs et commandes métier, références externes, événements de résultat et reprise. Étape 4, si justifiée : traitement simple dans le portail, projections réconciliables, recherche transverse sécurisée et composants intégrables. Éviter les iframes, micro-frontends, bus d'entreprise ou orchestrateurs distribués imposés par principe ; les évaluer sur des besoins concrets. Prévoir dès la conception des contrats indépendants du runtime et l’intégration progressive des applications non defar (INT-07) ; ne pas imposer une compatibilité exhaustive au premier pilote.

Qualifier le portail par une application de congés et une de réservations exposant leurs raccourcis et tâches, puis un troisième consommateur (par exemple Projets) réutilisant la réservation. Mesurer l'effort de modélisation de l'intégration, les appels réseau, latences, disponibilité partielle, fraîcheur des tâches et le nombre d'opérations réutilisées sans code spécifique. L'analyste doit pouvoir configurer au moins une navigation et une consommation de capacité standard sans programmation, avec simulation ou fournisseur de test et erreurs intelligibles. Les parcours multi-applications doivent pouvoir être vérifiés par des scénarios de contrat et de bout en bout, sans remplacer les scénarios locaux. Documenter le niveau d'autonomie effectif, les restrictions et les cas nécessitant un développeur.

**Acceptation :** démonstration progressive sur les applications pilotes ; les capacités non réalisées restent hors champ ; aucun nouveau service central obligatoire sans justification ; les bases, les autorisations et les workflows locaux restent autonomes.

### INT-07 — Ouvrir les contrats de l’écosystème aux applications non defar (P1 ; sécurité P0 pour les capacités activées)

Faire de Workspace et du catalogue des capacités des composants ouverts à l’ensemble du SI interne : applications defar, développements traditionnels et progiciels, en tant que fournisseurs ou consommateurs. Ne pas exiger l’adoption du modèle, du runtime ou du format des entités internes de defar. Le socle expose nativement les contrats activés ; un tiers les implémente directement ou via un adaptateur gouverné. Les garanties sont vérifiées par contrat, et non déduites de la technologie employée.

Définir des profils indépendants et progressifs : référencement d’application et accès, actions rapides et navigation contextualisée, tâches, demandes, notifications, consultations/sélections/commandes métier, événements, publications de données et indicateurs (ANA-02/03). Un simple lien administré peut suffire au référencement initial ; l’accès aux capacités protégées exige une identité et une autorisation compatibles. Ne pas afficher une capacité non déclarée, non qualifiée ou non autorisée. Les applications externes peuvent aussi consommer les opérations defar par les mêmes contrats publics.

Privilégier des interfaces documentées et testables, par exemple HTTP/JSON avec descriptions OpenAPI et schémas d’événements versionnés ; adopter les mécanismes IAM institutionnels. Ces formats sont des options à confronter à l’existant, non une nouvelle dépendance imposée. Prévoir identifiants stables, erreurs, pagination, révisions, compatibilité, découverte administrée, tests de contrat et exemples indépendants du runtime. Un adaptateur peut traduire une API existante sans reproduire les règles métier ; il ne doit ni contourner la sécurité source ni obtenir un accès général à ses tables. Si une application ne sait pas garantir les droits d’une tâche ou d’un indicateur, ne pas publier cette capacité.

**Acceptation :** une application non defar intégrée au catalogue et à Workspace avec au moins un raccourci et, selon le pilote, une tâche ou capacité métier ; un consommateur externe appelle une capacité defar autorisée ; tests positifs/négatifs des contrats, absence d’obligation d’installer le runtime, de dépendance aux schémas internes ou d’élargissement de privilèges ; profils supportés et limites documentés.

---

## 9. IA, vérification, conformité et livraison

### IA-01 — Préserver l'IA comme assistant de modélisation contrôlé (P0)

Conserver les opérations typées du serveur MCP, le validateur comme point de contrôle et l'analyste comme décideur. Une opération valide au sens JSON Schema n'est pas nécessairement correcte au sens métier. Rendre les différences intelligibles, expliquer l'impact, permettre l'annulation et vérifier les dépendances affectées.

Ne pas permettre à l'IA de contourner les droits, d'introduire des opérateurs non déclarés, d'exécuter du code arbitraire depuis le modèle ou d'approuver seule une livraison. Les opérations doivent être contrôlées aussi lorsqu'elles proviennent d'un autre client que le studio.

Préserver l'indépendance du fournisseur de LLM et la séparation entre contexte envoyé à l'IA, secrets et données sensibles. Lorsque l'IA intervient sur `toImplement`, appliquer les contrôles de la section EXT-03.

**Acceptation :** propositions invalides rejetées sans effet partiel non prévu ; opérations et validations traçables ; approbation humaine identifiable pour les décisions engageantes ; tests d'erreurs et d'opérations hors périmètre.

### VER-01 — Renforcer la traçabilité de bout en bout (P1)

```text
Exigence métier (requirements.json)
    → éléments du modèle et capacités
    → scénarios et contrôles dérivés
    → résultats de vérification sur une version déterminée
    → bon de livraison (defar-bon/1)
```

Associer les exigences aux éléments pertinents et aux preuves disponibles. Identifier les exigences non couvertes, partiellement vérifiées ou hors champ. Une exigence peut nécessiter plusieurs tests et un test peut couvrir plusieurs exigences.

**Acceptation :** possibilité de naviguer de l'exigence à ses preuves et inversement ; couverture explicite sans confondre existence d'un scénario et réussite d'un contrôle.

### VER-02 — Consolider les tests de conformité inter-moteurs (P0)

Préserver les vecteurs de conformité, les scénarios communs et les contrôles dérivés. Étendre les cas limites là où le risque le justifie : valeurs nulles, dates, décimaux, droits combinés, relations, transitions, erreurs et extensions. Ajouter des invariants indépendants du moteur de référence : un défaut commun aux deux moteurs ne doit pas passer simplement parce que leurs résultats coïncident.

Le moteur en mémoire reste un oracle de sémantique fonctionnelle pour les capacités couvertes ; il ne peut pas remplacer les tests de transactions PostgreSQL, de concurrence, de sécurité d'intégration ou de performance.

**Acceptation :** comparaison reproductible sur les cibles actives, divergences expliquées ou bloquantes selon le contrat, corpus de régression représentatif et preuves enregistrées.

### VER-03 — Préserver le caractère probant des scénarios holdout (P1)

Séparer les scénarios disponibles pendant l'implémentation des scénarios tenus à l'écart. Prévenir les fuites indirectes, la suradaptation aux cas connus et la modification des assertions par l'agent qui implémente. Prévoir une rotation ou un enrichissement des cas selon les besoins, ainsi que des tests négatifs et des propriétés indépendantes.

**Acceptation :** procédure explicite de préparation, conservation et exécution des scénarios holdout ; résultats traçables ; limites de la couverture reconnues.

### VER-04 — Renforcer le bon de livraison existant (P0)

Préserver les rangs 0 à 5 et le format `defar-bon/1` tant qu'une évolution de format n'est pas nécessaire. Vérifier leur définition effective dans le dépôt. Envisager d'associer au bon les éléments suivants, directement ou par références vers des preuves immuables :

- identité et empreinte du modèle résolu, versions du socle, modules et extensions ;
- environnement et cible vérifiés, capacités requises et disponibles ;
- rangs effectivement atteints, contrôles exécutés, résultats, réserves et hors champ ;
- état des migrations, vérifications de sécurité et de cloisonnement, profil de charge qualifié ; politique et preuves de l’audit critique, réserves sur la collecte et le diagnostic si concernés ;
- éléments d'exploitation et limites connues ; identité et date de validation humaine.

Le bon de livraison doit être associé aux empreintes des artefacts distribués et à la qualification effectivement réalisée ; il ne vaut pas à lui seul autorisation de déployer dans un environnement. Les approbations et preuves d’installation sont conservées séparément et reliées au bon (DEL-01/03/05). La preuve doit correspondre à l'artefact réellement déployé. Une modification ultérieure du modèle, du socle ou d'une extension doit déclencher une nouvelle qualification adaptée. Une signature ou approbation n'est pas une garantie absolue d'absence de défauts.

**Acceptation :** bon reproductible à partir des preuves, impossibilité de présenter un contrôle non exécuté comme réussi, réserves bloquantes traitées selon une politique explicite, concordance vérifiable entre modèle testé et application livrée.

Pour les intégrations activées, associer au bon les contrats publics consommés et fournis, leurs versions, les preuves de conformité et de sécurité inter-applications et les réserves concernant les dépendances externes (INT-05/06).

### VER-05 — Transformer un incident en scénario de non-régression (P2)

Exploiter les parcours sémantiques d’OPS-04 pour assister la construction de scénarios exécutables compatibles avec les mécanismes existants (`trial.json`, personas, scénarios). Sélectionner les actions utiles, retrouver la version du modèle et des modules, établir les préconditions, générer ou préparer des données d’essai synthétiques/anonymisées et substituer aux intégrations réelles des doubles de test. L’analyste ou le développeur complète les assertions métier et valide le scénario ; une chronologie observée n’est pas une spécification de comportement attendu.

Distinguer reconstitution chronologique et reproduction exécutable : l’état des données, l’horloge, les droits, la concurrence et les effets externes peuvent empêcher une reproduction exacte. Ne jamais rejouer automatiquement des écritures ou des appels externes en production, ni réutiliser des identifiants d’authentification historiques. Identifier explicitement les informations manquantes et les limites de reproduction.

**Acceptation :** à partir d’un incident représentatif, produire un scénario vérifiable sur un environnement isolé, reproduire le défaut lorsque les préconditions le permettent puis vérifier sa correction ; aucun secret, dossier réel non autorisé ou effet externe réel ; intervention humaine sur les assertions et traçabilité vers l’incident.

---

## 10. Studio et autonomie de l'analyste

### UX-01 — Faire du studio l'interface principale de conception (P1)

Le JSON doit rester le format canonique, versionnable et échangeable. L'analyste ne devrait pas devoir le maîtriser pour accomplir les opérations courantes. Vérifier les fonctionnalités existantes avant d'en ajouter.

Pour les capacités analytiques activées, permettre la définition guidée des publications, grains, dimensions, KPI et règles de visibilité, avec aperçu sur données d’essai et validation métier (ANA-01 à ANA-05).

Pour les intégrations activées, proposer une découverte des contrats publics, une configuration guidée des points d’entrée, des paramètres et des mappings, ainsi qu’une simulation d’indisponibilité ou de refus (INT-02/04/06). Ne pas demander à l’analyste de saisir des secrets ou de construire des appels réseau arbitraires.

Prioriser la modélisation visuelle du domaine et des relations, l'édition des cycles et circuits, l'édition des écrans avec aperçu, la représentation intelligible des habilitations, les règles avec aide contextuelle et les paramètres. Présenter des erreurs localisées avec explication et correction proposée.

**Acceptation :** un analyste-concepteur peut réaliser un parcours représentatif sans modifier manuellement le JSON ; les fichiers restent cohérents et le validateur conserve son rôle.

### UX-02 — Renforcer la simulation et l'analyse d'impact (P1)

Permettre la simulation avec personas, données d'essai, états de workflow, portées organisationnelles et géographiques, rattachements multiples et règles de visibilité métier (SEC-05, SEC-06). Pour une modification, montrer les éléments affectés, les références à mettre à jour, les exigences et scénarios concernés, les changements de droits et les conséquences éventuelles sur les données persistantes.

Privilégier une comparaison métier des versions, complétée par le diff technique. Ne pas confondre l'aperçu du moteur de référence avec une qualification de production.

**Acceptation :** démonstration d'un renommage, d'une modification de droit et d'une évolution de workflow avec analyse d'impact, simulation et revue compréhensible avant validation.

### UX-03 — Vérifier l'autonomie réelle sur des tâches métier (P1)

Faire tester le studio à des analystes représentatifs : création d'une entité, formulaire, circuit d'approbation, règle de portée, règle de visibilité spécifique, modification d'une application existante, exécution des scénarios et revue d'une proposition IA. Mesurer les erreurs, le temps, le besoin d'assistance et la compréhension des conséquences. Prendre en compte l'accessibilité des interfaces générées et de conception.

**Acceptation :** résultats de tests utilisateurs, difficultés classées et améliorations priorisées ; autonomie démontrée sur des tâches délimitées et non seulement sur des démonstrations réalisées par les auteurs du moteur.

### UX-04 — Prévoir un Studio Web centralisé sans installation sur le poste (P1, cible institutionnelle)

Privilégier, pour les organisations, un Studio accessible par navigateur via HTTPS et SSO, hébergeable on-premise. L’analyste-concepteur ne devrait avoir à installer ni Node.js, ni Git, ni IDE, ni Docker, ni à conserver les fichiers du projet sur son poste. Ce mode est une orientation cible validée dans la réflexion produit, pas une description de l’implémentation actuelle : examiner d’abord le mode de lancement, les dépendances locales et les interfaces existantes.

Le serveur Studio prend en charge les projets, les opérations typées sur les modèles, la validation, la résolution, l’aperçu, les scénarios et l’accès contrôlé à l’assistant IA/MCP. Réutiliser le moteur de référence et les mécanismes existants ; éviter une réécriture du Studio pour le seul motif de sa centralisation. L'application livrée reste autonome et n'a pas besoin du Studio pour fonctionner.

```text
Navigateur de l’analyste → Studio Web (SSO, API, projets)
                              ├─ Espaces de travail serveur → fichiers canoniques / Git
                              ├─ Validation, simulation, scénarios
                              ├─ Assistant IA / MCP sous identité et permissions contrôlées
                              └─ Demande de fabrication → chaîne de livraison (DEL-01 à DEL-06)
```

Les métadonnées de gestion du Studio (membres, projets, préférences, travaux en cours) peuvent être persistées séparément des fichiers du modèle. Ne pas introduire deux sources de vérité concurrentes. Définir sauvegarde, restauration, disponibilité et limites de ressources du Studio lui-même. Le mode Web n'impose ni Kubernetes ni un accès aux environnements de production.

**Acceptation :** depuis un poste ne disposant que d’un navigateur compatible et d’un compte habilité, créer ou ouvrir un projet, le modifier, visualiser un aperçu, lancer des vérifications et préparer une livraison ; retrouver le travail après reconnexion ; démontrer l’autonomie de l’application livrée lorsque le Studio est indisponible.

### UX-05 — Organiser la gestion collaborative des projets (P1)

Prévoir un portefeuille de projets avec responsables, membres, historique, commentaires ou demandes de revue selon le besoin, versions et état de préparation des livraisons. Distinguer les permissions de consultation, modification, proposition IA, vérification, validation de révision et demande de livraison. Ces permissions de conception sont distinctes des rôles définis pour les utilisateurs de l’application produite et des approbations de déploiement (DEL-02/03).

Commencer par une collaboration asynchrone simple : espace de travail par projet ou contributeur selon la concurrence réelle, révisions de référence explicites, propositions de modifications et revue. Ne pas imposer l’édition simultanée en temps réel. Les écritures concurrentes doivent être détectées par un contrôle de version ou mécanisme équivalent ; aucune modification ne doit écraser silencieusement celle d’un autre contributeur. Un conflit de modèle doit être expliqué en termes métier et résolu avec validation des références, règles et schémas.

**Acceptation :** deux analystes modifient un projet selon des droits distincts ; leurs contributions sont attribuables, un conflit est détecté sans perte de travail, une révision est approuvée et un utilisateur non membre ne peut ni lire ni modifier le projet, y compris via API et assistant IA.

### UX-06 — Masquer la complexité Git sans perdre le versionnement (P1)

Conserver les fichiers JSON comme représentation canonique, exportable et versionnable. Privilégier Git comme support de versionnement des révisions et de collaboration avec les développeurs, sous réserve d’examen de l’existant. Le Studio présente des opérations métier intelligibles : enregistrer un brouillon, consulter les différences, proposer une modification, publier une révision, restaurer une version dans un nouvel espace de travail. Il gère les opérations Git techniques en arrière-plan, sans imposer la maîtrise de Git aux analystes.

Distinguer explicitement un brouillon éventuellement invalide, une révision validée, une version candidate à la livraison et un artefact approuvé. Si les brouillons sont stockés hors Git, documenter leur persistance, leur réconciliation avec la révision de base et leur récupération ; une révision de référence ne doit pas diverger silencieusement entre Git et une base Studio. Attribuer les changements à leur auteur réel, même si un compte de service effectue les écritures. Une restauration de modèle ne constitue pas un retour arrière des données de production (MIG-01/03).

**Acceptation :** créer un projet, enregistrer et reprendre un brouillon, publier une révision identifiable, examiner un diff compréhensible, traiter un conflit et exporter le projet sans commande Git ; prouver que les scénarios et la livraison se rapportent à la révision effectivement qualifiée.

### UX-07 — Isoler les espaces de conception et la simulation (P1 ; sécurité P0 pour le mode partagé)

Distinguer cinq contextes : Studio (édition), aperçu/sandbox (moteur de référence et données d’essai), test (runtime cible), recette (qualification d’une livraison) et production (exploitation autorisée). Un aperçu doit être rapide et ne nécessite pas la construction d’une image ou un déploiement Kubernetes à chaque modification. Le lancement d’un test sur la cible réelle est une opération distincte, liée à une révision identifiable et gouvernée par les droits de l’environnement.

Isoler fichiers de travail, données d’essai, exécutions, caches et identités entre projets et utilisateurs selon les permissions. L’assistant MCP, les composants d’extension et les éventuelles exécutions de code spécifique ne doivent jamais obtenir un accès implicite à d’autres projets, secrets, hôtes ou données de production. Les exécutions serveur de code potentiellement non fiable nécessitent une frontière d’isolation adaptée ; un processus ordinaire ou un contrat Java ne suffit pas à garantir une sandbox (EXT-03). Prévoir quotas, annulation, délais maximaux, nettoyage et comportement en cas d’échec ; utiliser des intégrations simulées ou des destinations de test explicitement autorisées.

**Acceptation :** deux projets et plusieurs sessions d’aperçu coexistent sans fuite ni interférence ; une simulation utilise des données d’essai isolées, une erreur ne compromet pas les autres projets, une tentative d’accès hors périmètre est refusée et le passage de l’aperçu au test réel conserve la traçabilité de la révision. Mesurer les temps interactifs sous charge partagée (PERF-06).

### UX-08 — Préserver les modes locaux et la portabilité des projets (P1)

Le Studio Web centralisé est le mode institutionnel privilégié, non une dépendance universelle. Préserver un mode local pour l’utilisation individuelle, les réseaux isolés et les développeurs, ainsi que l’accès direct aux fichiers et outils de validation pour les profils techniques autorisés. Le travail hors ligne dépend des modules et services réellement disponibles ; ne pas promettre une disponibilité hors ligne de l’IA ou des services externes.

Les modes doivent partager le format canonique, les schémas, la validation, la résolution et la sémantique, sans créer de formats incompatibles. Définir l’import/export d’un projet avec ses références, dépendances et versions nécessaires à la reproduction ; exclure secrets et données réelles par défaut. Une réimportation doit détecter les conflits de révision et les dépendances incompatibles, et non écraser silencieusement le travail centralisé.

**Acceptation :** exporter un projet du Studio Web, le rouvrir et le vérifier avec les outils locaux disponibles, puis réimporter une modification de façon contrôlée ; les mêmes entrées et versions produisent un modèle résolu sémantiquement équivalent et des résultats de vérification conformes. Documenter les dépendances externes et limites de chaque mode.

### UX-09 — Faciliter la création d’une application à partir du besoin (P1)

L’analyste commence par un projet applicatif et non par l’installation d’une chaîne de développement. Prévoir plusieurs points d’entrée : description du besoin avec l’assistant IA, création progressive à partir d’un projet minimal, démarrage à partir d’un modèle réutilisable ou import d’un projet existant. Le Studio peut initialiser les fichiers et l’espace de versionnement, suggérer des modules compatibles et guider l’analyste vers les exigences, le domaine, les écrans, les rôles, les règles, les workflows et les scénarios. Distinguer modèle de départ copié et module partagé versionné pour éviter les dépendances implicites.

Les hypothèses, éléments proposés par l’IA et capacités non couvertes doivent être visibles et révisables ; la création assistée ne vaut ni validation métier ni autorisation de livraison. Conserver les opérations typées, la revue humaine et la traçabilité des exigences (IA-01, VER-01). Privilégier les parcours déjà disponibles et mesurer l’effort réel de prise en main.

**Acceptation :** un analyste crée depuis le navigateur un projet minimal, utilise un module ou un modèle de départ, précise les exigences et hypothèses, produit un premier aperçu et lance les scénarios sans créer manuellement de fichiers ; les propositions IA sont révisables et les erreurs de compatibilité sont explicites.

### 10.1. État observable du Studio — captures communiquées le 15 décembre 2026

La série de 20 captures du Studio actuel complète `defar.md` par des preuves visuelles de parcours et de fonctionnalités présentées. Elle ne constitue ni un audit du code, ni une mesure d'utilisabilité, ni une preuve de couverture de tous les cas d'exécution. Ne pas recréer ce qui existe déjà ; examiner les implémentations et les tests avant de qualifier les écarts.

| Acquis observable | Orientation d'évolution |
|---|---|
| Vue d'ensemble par projet, compteurs du modèle, « Qui fait quoi », tableau des capacités et menu repliable (captures 1, 11) | Ajouter le niveau portefeuille de projets et rendre la navigation sensible au contexte, aux droits de conception et aux capacités |
| Assistant en modes Discuter et Proposer, ciblage d'un élément, historique des actions, coûts et moteur simulé ou Claude Code selon la capture (4, 8, 18, 19) | Conserver les modes et la revue humaine ; proposer un panneau contextuel persistant et une aide à la vérification |
| Revue ligne par ligne, hypothèses, hors périmètre, acceptation dans un brouillon ou dans le projet, avant/après métier et écran, thème sombre (2, 3, 5, 10, 12, 13) | Rendre les conséquences et dépendances plus immédiatement visibles ; consolider la preuve des changements |
| Brouillon, historique d'étapes, retour à un état antérieur, essai, scénarios, publication ou abandon (6, 9) | Réutiliser ces primitives pour la collaboration ; rendre la révision de base et les conflits explicites |
| Exigences, hypothèses, scénarios et liens vers les éléments qui les réalisent, résultats du moteur de référence et holdout (7, 20) | Distinguer couverture, preuve, validation métier et qualification ; compléter les vérifications de la nouveauté |
| Édition directe des objets et transitions, matrice des droits, aperçu par persona et explications des composants masqués (14 à 17) | Consolider les éditeurs spécialisés, l'exploration des relations, la simulation des droits effectifs et des cas métier |

Observations à vérifier : certains aperçus sont vides faute de données d'essai adéquates et le formulaire modifié n'est alors pas visible. Une aide « obligatoire si le motif est autre » n'est pas à elle seule une règle de validation conditionnelle ; vérifier l'enforcement réel si cette hypothèse est retenue. La conversation illustrant l'ajout d'un téléphone indique explicitement qu'aucun scénario propre à ce nouveau champ n'a été ajouté malgré les 18 scénarios existants réussis. Une transition dont aucun rôle n'est choisi est présentée comme ouverte aux rôles pouvant modifier l'objet : expliciter et tester cette sémantique, sans la changer silencieusement. Les différences apparentes entre libellés de rôles et compteurs peuvent provenir du niveau applicatif/module ou de versions différentes ; les clarifier avant de conclure à un défaut.

### UX-10 — Organiser le Studio autour des projets et d'une navigation contextuelle (P1)

Préserver la sobriété et le langage métier du Studio actuel. Ajouter au besoin un accueil multi-projets avec projets récents, travaux à reprendre, revues attendues, catalogue et liens vers les livraisons. Dans un projet, organiser la navigation en familles repliables : Projet (besoin, vue d'ensemble, anomalies, activité), Conception (objets, fonctionnalités, écrans, cycles, règles, droits), Capacités (intégrations, notifications, automatismes, audit, indicateurs, paramètres), Travail (assistant, propositions, brouillons, revues), Vérification et livraison (personas, jeux d'essai, scénarios, conformité, livraisons et retours d'exploitation). Cette arborescence est une piste, pas une obligation de multiplier les pages. Réutiliser les vues actuelles, les recherches et les actions transverses. Afficher les capacités pertinentes selon activation et permissions ; la découverte des capacités non activées reste possible depuis la vue existante des capacités. Ne pas masquer une anomalie bloquante sous prétexte que sa capacité est désactivée. Les permissions serveur restent indépendantes du menu.

Prévoir une barre de contexte commune : projet, révision/brouillon courant, état du modèle et accès rapide à Maquettes, Essayer et assistant ; conserver la sélection lors des déplacements. Éviter de confondre publication d'une révision, livraison d'une version et mise en production. Sur les petits écrans, rendre les panneaux repliables/redimensionnables et conserver le focus clavier. Le Studio n'est pas le portail Workspace des utilisateurs métier ni la console d'exploitation Delivery ; fournir des liens et résumés autorisés, pas une duplication de ces produits.

**Acceptation :** un analyste ouvre un projet, reprend son travail, retrouve un élément dans un projet de 45 objets/69 écrans et change de vue sans perdre le contexte ; un projet minimal conserve une navigation légère ; les capacités et actions non autorisées ne sont pas exécutables par accès direct. Comparer les parcours à l'interface actuelle (UX-03, PERF-06).

### UX-11 — Rendre l'assistant disponible dans le contexte de travail (P1)

Conserver la page Assistant pour l'historique et les conversations longues, les modes Discuter/Proposer, le ciblage explicite, les opérations typées et le principe de non-écriture avant décision humaine. Étudier un panneau latéral optionnel et redimensionnable, accessible depuis les objets, écrans, règles, cycles, droits et exigences. L'utilisateur voit le périmètre et la révision sur lesquels l'assistant travaille, peut les élargir explicitement, reprend une conversation et consulte les propositions sans perdre sa sélection ni son brouillon. Distinguer le contexte affiché du contexte effectivement transmis ; n'envoyer que les éléments autorisés et nécessaires. En mode partagé, isoler conversations, outils et quotas entre projets, et rendre visibles état, annulation, coût/temps selon disponibilité et éventuelle obsolescence d'une proposition.

Évaluer un usage explicite « Vérifier » (ou action contextuelle équivalente) pour suggérer anomalies métier, droits trop larges, exigences oubliées et scénarios négatifs. Le diagnostic IA est une suggestion distincte des résultats déterministes du validateur ; aucune nouvelle autorité de décision. Conserver la possibilité de concevoir sans IA, de consulter les détails d'exécution et de gérer un échec du fournisseur sans perdre les travaux.

**Acceptation :** depuis un objet, demander un changement ciblé, naviguer, retrouver la proposition et la relire ; une demande de discussion ne modifie rien ; une proposition fondée sur une ancienne révision est signalée et revalidée avant application ; l'utilisateur sait différencier suggestion, erreur constatée et preuve de test. Vérifier l'isolation et mesurer le temps/cout sur des tâches représentatives.

### UX-12 — Renforcer la revue métier et la preuve du changement (P1 ; P0 pour les garanties de sécurité activées)

Préserver la revue par ligne, les hypothèses à trancher, le hors-périmètre, les vues avant/après du modèle et de l'interface, les brouillons et leur historique, déjà visibles dans les captures. Faire ressortir les conséquences métier : exigences affectées, règles réellement ajoutées, opérations et rôles modifiés, périmètres de données, intégrations, migrations et scénarios. Prioriser les changements sensibles (élargissement des droits, suppression, modification de workflow ou contrat public) avec avertissement et approbation adaptée. Distinguer changement cosmétique et changement de comportement : un libellé ou texte d'aide ne démontre pas qu'une validation est imposée.

Lorsqu'une ligne est acceptée ou refusée, recalculer sur la sélection effective les dépendances, la validité et les conséquences, sans réutiliser abusivement un résultat d'une autre sélection. Signaler les lignes interdépendantes et permettre de résoudre les incohérences explicitement. Conserver l'attribution, les décisions et l'état figé à la revue, et revalider lors d'une publication concurrente. Favoriser l'acceptation dans un brouillon pour les changements complexes ; l'acceptation directe peut être réservée par politique aux cas autorisés. Une révision publiée n'est ni un artefact livré ni un déploiement approuvé.

Présenter séparément les scénarios existants réussis, les nouveaux scénarios nécessaires, les cas négatifs, les contrôles dérivés et les réserves. Proposer à l'analyste les scénarios positifs et négatifs correspondant à la modification, sans que l'IA puisse les approuver ou affaiblir les assertions existantes. Un modèle valide et des scénarios anciens verts ne prouvent pas que le nouveau besoin est couvert ; les preuves doivent être liées à la révision et au moteur exacts (VER-01/02/04).

**Acceptation :** le cas « motif de rejet obligatoire » permet d'identifier la règle exécutée, les transitions et écrans impactés, puis de vérifier rejet sans motif, rejet avec motif et condition « Autre » si retenue ; une proposition élargissant les droits est explicitement distinguée et testée ; le refus d'une ligne dépendante n'entraîne aucun changement implicite non approuvé.

### UX-13 — Améliorer les éditeurs visuels, la simulation et l'explication des droits (P1)

Étendre les éditeurs actuels plutôt que les remplacer. Domaine : liste filtrable par module, fiche détaillée, relations entrantes/sortantes et diagramme ciblé autour d'un objet lorsque utile, sans imposer un diagramme de toutes les entités. Cycles : graphe navigable synchronisé avec le formulaire des transitions, états, règles, approbateurs, déclencheurs et délais. Écrans : aperçu, arbre des composants et inspecteur de propriétés, édition guidée des liaisons et actions ; évaluer le glisser-déposer seulement si cela améliore l'édition déclarative et ne crée pas un deuxième format d'écran. Règles : constructeur guidé avec opérateurs typés, exemples et résultat sur des données d'essai ; détail JSON accessible selon profil.

Droits : conserver la matrice « Qui fait quoi » et proposer aussi une vue par persona, rôle, opération et objet. Distinguer accès fonctionnel, accès aux enregistrements, attributs et opérations. Montrer structure, site, pays, règles particulières, combinaison des rôles et restrictions obligatoires (SEC-05/06). Pour un exemple précis, expliquer pourquoi l'accès est permis ou refusé en s'appuyant sur le moteur de décision, pas sur une explication inventée par l'IA ; ne pas révéler de données hors périmètre. Clarifier les valeurs implicites, notamment une sélection vide de rôles sur une transition, et soumettre toute évolution de sémantique à analyse de compatibilité.

Améliorer les jeux d'essai réutilisables (personas, cas métier, états, date de référence, données synthétiques). Distinguer maquette statique, aperçu en contexte et essai interactif. Lorsqu'un écran est vide ou qu'un composant conditionnel n'apparaît pas, proposer un jeu d'essai pertinent ou sa création contrôlée plutôt que conclure que le changement est absent ; ne jamais contourner les droits du persona pour remplir l'aperçu. Permettre la comparaison de deux personas ou révisions sur le même cas d'essai. Préserver la fidélité entre référence et cible et afficher les limites du rendu.

**Acceptation :** sur un cas réaliste, configurer et tester une transition, modifier un écran, expliquer la visibilité d'un dossier du même site et hors site, puis visualiser un état de formulaire modifié avec une donnée d'essai pertinente ; vérifier les refus côté cible réelle indépendamment de l'aperçu. Aucun besoin de modifier le JSON pour les parcours courants retenus.

### UX-14 — Faire de la vue d'ensemble un tableau de bord de préparation et de suivi (P1/P2)

Enrichir la vue d'ensemble actuelle avec le travail réellement attendu : propositions à revoir, hypothèses à confirmer, exigences non couvertes, échecs de scénarios, anomalies et livraisons candidates. Distinguer clairement et sans indicateur global trompeur : validité structurelle du modèle, couverture déclarée du besoin, scénarios réellement exécutés, hypothèses approuvées, conformité sur cible réelle, qualification de la livraison et état de déploiement. Afficher moteur, révision, date de vérification et obsolescence des résultats ; ne pas présenter un ancien test réussi comme preuve d'une nouvelle révision. Aucune note arbitraire de maturité.

Relier les nouvelles capacités au modèle et non à une administration technique : publier une action rapide, une tâche ou une opération (INT), définir un indicateur ou produit de données (ANA), choisir les événements d'audit (SEC/OPS) dans leurs éditeurs métier et rendre leurs impacts consultables. Les secrets, infrastructures, droits de déploiement et consoles d'exploitation restent gérés séparément. Prévoir des liens vers les versions en test, recette et production, les incidents et signaux d'exploitation autorisés (DEL/OPS), avec indication de la fraîcheur et accès contrôlé. Un incident peut conduire à une proposition de correction et à un scénario de non-régression ; distinguer problème du runtime, du modèle, des intégrations ou de l'infrastructure, sans correction automatique de production.

**Acceptation :** depuis la vue d'ensemble, retrouver une exigence non vérifiée, la traiter, lancer les vérifications, préparer une livraison et consulter son état sans confondre brouillon, modèle publié et version déployée ; un analyste non habilité n'accède pas aux journaux bruts ni à la console de production. Le Studio reste utilisable sans Workspace, Analytics ni Delivery centralisés.

### UX-15 — Mesurer la qualité d'expérience et préserver une interface métier cohérente (P1)

Conserver l'identité visuelle sobre, les libellés métier, le thème sombre existant et les composants communs. Appliquer une divulgation progressive : informations essentielles visibles, détails techniques à la demande ; éviter les blocs de texte répétitifs, les messages exclusivement colorés, les grandes confirmations occupant inutilement l'espace et les tableaux impossibles à parcourir sur un projet large. Prévoir colonnes et panneaux redimensionnables, filtres par module, en-têtes persistants selon besoin, recherche contextualisée, états vides actionnables, raccourcis clavier documentés, focus, contraste et navigation accessible. Ne pas redessiner pour le seul motif esthétique.

Établir une référence sur les parcours visibles actuels : ajout d'un champ, modification d'une transition, revue d'une proposition, retour à une étape, vérification d'une exigence et simulation par persona. Mesurer avec des analystes de niveaux différents : réussite sans aide, erreurs, temps, compréhension de la portée et des preuves, récupération d'un travail et effort de navigation. Suivre aussi la latence interactive sur petits et grands projets (PERF-06), la consommation de l'assistant et la qualité des résultats. Si une télémétrie du Studio est introduite, la limiter aux finalités d'amélioration, avec confidentialité et accès gouvernés (OPS-03/05). Définir les objectifs après mesure de référence, sans inventer de résultats ni de seuils universels.

**Acceptation :** tests utilisateurs comparatifs sur les parcours choisis et vérifications d'accessibilité, résultats documentés et améliorations priorisées ; absence de régression des mécanismes de revue, de brouillon, de validation et des performances convenues. Les évolutions UX restent incrémentales et réversibles lorsque possible.

### UX-17 — Concevoir et valider les écrans dans Claude Design avant leur implémentation par Claude Code (P1, préalable aux lots UX/UI concernés)

La conception de la nouvelle UX/UI doit prendre appui sur les vingt captures fournies et le Studio réel, les recommandations UX-01 à UX-16, les sept piliers de la vision et la charte. Ne pas imposer une refonte intégrale ni inventer des capacités présentées comme déjà disponibles. Distinguer écran existant à préserver, écran à améliorer et écran nouveau ou prospectif. Réaliser les maquettes par lots cohérents, conformément au rythme de la feuille de route.

| Étape | Responsable / outil | Livrable et décision |
|---|---|---|
| 1. Diagnostic et brief | Claude Code | Inventaire des vues et composants existants, parcours, états, contraintes et recommandations concernées ; brief de design avec captures de référence |
| 2. Conception visuelle | Claude Design | Maquettes haute fidélité des écrans et variantes utiles ; prototype de navigation lorsque réalisable ; parcours cohérents, design system, composants et états d'interface |
| 3. Revue et arbitrage | Porteur du projet, avec analystes si possible | Revue des écrans, retours, itérations et validation explicite d'une version de référence |
| 4. Transmission | Claude Design / porteur du projet / Claude Code | Maquettes exportées ou références accessibles, règles d'interaction, états, composants, textes, critères d'acceptation et limites ; archivage versionné dans un emplacement approprié |
| 5. Implémentation | Claude Code | Intégration dans le code existant par lots, réutilisation des composants et mécanismes du modèle, tests et captures comparatives |
| 6. Vérification | Claude Code et porteur du projet | Vérification de la conformité visuelle et fonctionnelle, des parcours, de l'accessibilité et des performances ; écarts expliqués et soumis à arbitrage si significatifs |

**Périmètre de conception à préparer progressivement :** accueil multi-projets ; vue d'ensemble et navigation ; assistant contextuel ; revue de propositions et comparaison avant/après ; brouillons et collaboration ; besoin et traçabilité ; éditeurs d'objets, fonctionnalités, écrans, cycles de vie, règles, droits et simulation ; scénarios et jeux d'essai ; catalogue et intégrations ; configuration des capacités analytiques et d'audit ; préparation de livraison et retours d'exploitation. Les surfaces futures doivent être identifiées comme prospectives. Préserver le vocabulaire métier, les thèmes clair/sombre, les mécanismes de revue, la distinction entre conception et production et la divulgation progressive. Pour les parcours retenus, représenter aussi les états vide, chargement, erreur, accès refusé, succès et les écrans denses pertinents ; préciser les adaptations aux tailles d'écran ciblées.

Les prototypes sont des références d'expérience et non du code de production faisant autorité. Si Claude Design fournit du code ou des composants, Claude Code en évalue la réutilisabilité avant intégration ; aucune duplication du runtime, des opérations typées, des règles métier ou de la sécurité. Les données des prototypes sont fictives ou autorisées ; ne transmettre ni secrets ni données institutionnelles sensibles à des outils externes non approuvés (IA-02). L'intégration entre Claude Design et Claude Code peut être manuelle ou automatisée selon les capacités et autorisations réelles ; ne pas imposer un format ou une API non vérifiée.

**Acceptation :** pour chaque lot UX/UI significatif, disposer d'un brief référencé, d'écrans conçus dans Claude Design et examinables, d'une validation humaine explicite, d'un dossier de transmission versionné et d'une implémentation Claude Code vérifiée par rapport à la référence approuvée. Les écarts visuels et fonctionnels sont documentés ; les tests des parcours, de sécurité et d'accessibilité pertinents restent nécessaires. Une maquette n'est pas une preuve de fonctionnement, et une implémentation ne doit pas être annoncée conforme si les vérifications n'ont pas été exécutées. Si l'outil ou les livrables ne sont pas accessibles, signaler le blocage et demander leur transmission avant d'implémenter le lot UX/UI concerné.

### Progression indicative du Studio

Commencer par préserver et mesurer les parcours actuels, puis améliorer la revue, les données d’essai et la navigation contextuelle (UX-10 à UX-15), en parallèle de la centralisation selon les dépendances. Introduire les sections avancées au rythme de l’activation réelle des capacités.

| Étape | Capacité | À éviter |
|---|---|---|
| 1 | Adapter le Studio existant à un usage Web distant, avec un projet et un espace serveur isolé, authentification et export | Réécriture complète et duplication du moteur |
| 2 | Gestion de plusieurs projets, droits de conception, brouillons persistants et révisions Git guidées | Édition simultanée complexe avant besoin démontré |
| 3 | Collaboration, revue, création assistée et intégration avec la fabrication/livraison | Accès direct du Studio aux secrets ou aux zones de production |
| 4 | Qualification multi-utilisateurs, exploitation institutionnelle et amélioration des parcours | Dépendance obligatoire au service central pour exécuter les applications |

Les étapes sont à rapprocher des chantiers existants ; la priorité est de valider le parcours analyste et les frontières de sécurité, non de livrer toutes les fonctions collaboratives en une seule fois.

---

## 11. Exploitation et observabilité

### OPS-01 — Rendre le moteur observable par application et opération (P1)

Prévoir logs structurés, métriques et traces corrélées. Exploiter si possible les mécanismes déjà présents dans Spring Boot, Micrometer et OpenTelemetry plutôt que développer un système propriétaire.

Identifier les dimensions utiles : application, environnement, versions du modèle et du runtime, identité de livraison et de l’instance selon les besoins (DEL-06), opération, entité ou workflow, résultat, requêtes SQL et temps de traitement, événements, jobs et intégrations. Éviter les identifiants d'enregistrements ou utilisateurs comme labels de métriques à forte cardinalité ; protéger les données sensibles dans les traces et logs.

Relier les événements sémantiques aux traces techniques via `traceId` et, lorsque disponible, un identifiant de corrélation d’opération. Une session utilisateur peut couvrir plusieurs traces et onglets ; une trace ne représente pas une session. Propager le contexte utile aux traitements asynchrones sans réutiliser les secrets d’authentification. Réutiliser OpenTelemetry pour la télémétrie technique ; ne pas imposer le même échantillonnage ni la même rétention à l’audit probant (SEC-04).

**Acceptation :** diagnostic d'une requête lente, d'une transition échouée et d'un traitement asynchrone bloqué sans devoir analyser manuellement toutes les couches ; corrélation disponible et coût de collecte mesuré.

### OPS-02 — Définir un socle opérationnel de production (P0)

Vérifier les prérequis de déploiement : configuration externalisée, secrets, HTTPS, OIDC, sauvegardes PostgreSQL, restauration, health/readiness, arrêt propre, supervision, limites de ressources et procédures de mise à jour. Préserver Docker Compose comme moyen de qualification prévu ; n'ajouter une cible d'orchestration supplémentaire que si nécessaire. Prévoir la portabilité de la livraison et les profils facultatifs de déploiement (DEL-01/04), sans dépendance obligatoire à Kubernetes ou à Delivery.

**Acceptation :** déploiement reproductible de `spring-react`, vérification des configurations, test de restauration et de redémarrage, procédure d'exploitation et responsabilités documentées. Ne pas assimiler la réussite du démarrage Docker à l'aptitude à la production.

### OPS-03 — Instrumenter nativement les événements sémantiques des applications (P1)

Tirer parti de la connaissance du modèle par le client générique et le runtime : identifier automatiquement les écrans, fonctionnalités, opérations, entités, règles et transitions, sans code spécifique par application. Distinguer quatre finalités : audit métier et sécurité (SEC-04), parcours utilisateur (OPS-04), analyse des usages (OPS-05) et observabilité technique (OPS-01). Mutualiser la classification et la corrélation, mais séparer les garanties de fiabilité, les droits et la rétention. Ne pas confondre ces événements d’instrumentation avec les événements métier déclenchant des abonnements, et ne pas déclencher de workflow du seul fait d’une collecte de télémétrie.

| Événement sémantique | Origine privilégiée | Finalité principale |
|---|---|---|
| Authentification, déconnexion, refus d’accès | Serveur / IAM, selon événements réellement disponibles | Audit, diagnostic |
| Ouverture d’écran, accès à une fonctionnalité | Client générique | Parcours, usages |
| Ouverture ou soumission de formulaire | Client ; résultat confirmé par le serveur | Parcours, usages |
| Validation métier, opération, transition | Serveur | Diagnostic, usages, audit selon criticité |
| Création, modification, suppression, consultation ou export sensible | Serveur | Audit selon politique, diagnostic |
| Erreur client ou serveur, durée de traitement | Client ou serveur avec provenance | Diagnostic, observabilité |
| Temps d’activité ou abandon probable | Client, selon convention explicite | Usages, estimation |

Préférer une instrumentation par convention, configurable par application, module, fonctionnalité, entité ou opération lorsque le besoin le justifie. Imposer les événements d’audit obligatoires définis par la politique de sécurité ; les paramètres d’usage ne peuvent pas les désactiver. Ne collecter ni frappes clavier, ni contenu intégral des formulaires, ni corps de requête/réponse par défaut. Réutiliser les primitives et les schémas existants avant d’introduire une nouvelle syntaxe dans le modèle.

Le contrat commun, à préciser après inspection, devrait permettre de représenter : identifiant unique d’événement, version du contrat, horodatages d’occurrence et de réception, source et niveau de confiance, application et version exacte du modèle/runtime, type d’événement, identifiants des éléments du modèle, résultat et code d’erreur non sensible, durée, identifiant de session applicative opaque (distinct du jeton de session), identifiant de trace et d’opération, contexte de rattachement nécessaire à la finalité. Pour l’audit, enregistrer l’identité et l’objet lorsque requis ; pour les usages, privilégier des identifiants pseudonymisés ou des agrégats. Conserver la signification des noms historiques après renommage (MIG-02). Ne jamais faire confiance à un rôle, une identité ou un résultat d’opération déclaré par le navigateur ; les déterminer ou les vérifier côté serveur.

```text
Client générique (navigation, interactions) + Runtime (résultats attestés)
    → instrumentation commune : classification, minimisation, corrélation
        → audit durable (SEC-04)
        → parcours / diagnostic (OPS-04)
        → agrégats d’usage (OPS-05)
        → télémétrie technique / OpenTelemetry (OPS-01)
```

Ce découpage est logique, pas une obligation de créer quatre services ou bases. Examiner d’abord PostgreSQL et la chaîne d’observabilité existante. Pour la télémétrie non critique, privilégier une collecte asynchrone, éventuellement groupée, avec limites de taille, débit, files bornées, contrôle d’accès, déduplication selon les besoins et mesure des événements perdus. Une panne de cette collecte ne doit pas bloquer les opérations métier ; l’audit critique suit sa politique distincte. Mesurer surcoût, stockage et comportement sous saturation (PERF-05). Éviter de transformer des identifiants individuels en labels de métriques à forte cardinalité.

**Acceptation :** deux applications différentes instrumentées sans code spécifique ; événements attendus et résultats serveur vérifiés ; corrélation et filtrage des secrets testés ; événements client falsifiés, doublons, désordre, saturation et panne de collecte gérés selon le contrat ; coût mesuré et configuration lisible.

### OPS-04 — Reconstituer les parcours utilisateur pour le diagnostic (P1)

Prévoir un explorateur de parcours accessible aux personnes habilitées : recherche par application, période, référence d’incident ou utilisateur autorisé, chronologie des écrans et actions, résultats, erreurs, durées, version du modèle et liens vers les traces techniques. Permettre à l’utilisateur de communiquer une référence d’incident sans fournir de jeton ou de capture de données sensibles.

Exemple : ouverture de l’écran de réservation → soumission → refus de la règle de disponibilité → nouvelle soumission → timeout serveur → lien vers la trace de transaction. Le support peut examiner les événements sans imposer à l’utilisateur de reproduire toutes ses actions. Tenir compte des onglets parallèles, des événements retardés ou manquants, de la dérive des horloges et des sessions interrompues ; afficher les lacunes plutôt que prétendre à une chronologie exhaustive. La reconstitution est en lecture seule. La reproduction exécutable relève de VER-05, et non de l’explorateur.

Les parcours individuels sont des données sensibles : accès limité par finalité, application et périmètre autorisé (SEC-04/05/06), consultation et export tracés, rétention courte à arbitrer (par exemple 30 à 90 jours, sans engagement réglementaire). Séparer le rôle de support du rôle d’administration fonctionnelle ; ne pas donner automatiquement accès aux parcours de tous les agents.

**Acceptation :** retrouver un parcours fictif comportant une erreur client, un refus métier et un incident serveur, corréler les opérations aux traces, rendre visibles les événements incomplets et démontrer que les accès hors périmètre sont refusés. Aucun rejeu d’écriture ni collecte de secrets.

### OPS-05 — Mesurer les usages et l’adoption des fonctionnalités (P1)

Proposer des indicateurs standard mutualisés par application et, si utile, par module, fonctionnalité, écran et période : utilisateurs actifs, sessions, ouvertures d’écran, utilisateurs distincts par fonctionnalité, opérations tentées/réussies/échouées, temps de réponse, parcours et entonnoirs de conversion, règles de validation fréquemment refusées. Permettre de repérer les fonctionnalités peu utilisées, les étapes difficiles et les écrans à la fois lents et fortement sollicités. Distinguer une ouverture d’écran d’une opération métier effectivement exécutée ; ne pas assimiler le temps d’ouverture d’un écran au temps de travail ni une absence de soumission à un abandon certain.

Documenter les conventions de session, déduplication, utilisateur actif, tentative, succès, fenêtre de conversion, fuseau et données manquantes. Conserver les dénominateurs et distinguer les indicateurs exacts des estimations. Prévoir les comparaisons de versions et les agrégats par périmètre (site, pays, etc.) seulement si autorisés, avec protection contre la réidentification sur les petits effectifs. Privilégier des tableaux agrégés et non des classements individuels d’agents. Les statistiques servent à améliorer les applications et non, par défaut, à surveiller les personnes.

Réutiliser les capacités existantes de requête, agrégation ou visualisation avant de construire un produit analytics complet. Une rétention indicative de 90 jours pour les événements détaillés et de 1 à 3 ans pour les agrégats réellement anonymisés peut être examinée ; les durées effectives, finalités, informations aux utilisateurs et exigences applicables sont à valider. Les données pseudonymisées ne sont pas nécessairement anonymes. Définir et tester la purge, y compris les destinations et copies concernées.

**Acceptation :** tableau de bord standard alimenté par un jeu d’événements contrôlé ; comptages, taux, entonnoirs, doublons et changements de version vérifiés ; indicateurs limités aux périmètres autorisés ; coût de collecte et d’agrégation mesuré ; règles de confidentialité et de conservation documentées.

### OPS-06 — Évaluer le Session Replay visuel comme option (P2, à expérimenter)

Ne pas confondre les événements sémantiques d’OPS-04 avec une reconstruction visuelle du navigateur (DOM, interactions). Une telle capacité peut aider sur des défauts purement ergonomiques difficiles à diagnostiquer autrement, mais augmente fortement les risques de captation de données et le coût de collecte. Ne pas l’activer par défaut ; commencer par la chronologie sémantique et la corrélation technique.

Si un besoin résiduel est démontré, évaluer une solution réutilisable avec activation explicite et limitée aux écrans/environnements autorisés, masquage à la source par défaut de tous les contenus non autorisés, exclusion des écrans et champs sensibles, contrôle d’accès, conservation courte, purge et information des utilisateurs selon les exigences applicables. Tester également les champs dynamiques, composants personnalisés et messages d’erreur ; ne pas supposer qu’un masquage générique est suffisant. Exclure la captation des secrets et la reproduction automatique d’actions en production.

**Acceptation :** justification du besoin non couvert par OPS-04, preuve de non-captation des informations exclues sur des écrans représentatifs, mesure du coût, validation de la politique de confidentialité et mécanisme de désactivation. En l’absence de garanties suffisantes, différer ou rejeter la capacité.

---

## 11 bis. Valorisation analytique et décisionnel — Defar Analytics

Cette capacité est un pilier conceptuel, non l’obligation de créer un nouveau produit BI. Distinguer l’analyse des usages (OPS-05), l’audit probant (SEC-04), la supervision technique (OPS-01) et l’analyse des données métier. L’objectif est de faciliter le passage du modèle opérationnel à des données et indicateurs gouvernés, consommables par Workspace, les applications et une plateforme décisionnelle existante. Les applications restent propriétaires de leurs données ; l’entrepôt analytique, lorsqu’il existe, n’est jamais leur base opérationnelle commune.

### ANA-01 — Fournir des indicateurs et tableaux de bord opérationnels déclaratifs (P1)

Réutiliser les capacités existantes d’agrégation et de requête du runtime avant d’introduire de nouveaux types. Permettre à l’analyste de définir des mesures (nombre, somme, moyenne, ratio, durée), dimensions, filtres, période, objectifs éventuels et visualisations simples. Un tableau de bord local doit pouvoir utiliser les agrégats calculés dans la base de l’application, avec les mêmes droits que les données sous-jacentes, sans imposer un entrepôt. Limiter la complexité des requêtes et les volumes ; pagination des détails, index et budgets de latence ; déporter les analyses historiques lourdes.

Exemples : demandes en attente par structure et site, taux d’occupation des salles (temps réservé rapporté au temps disponible selon calendrier et règles métier), délais de traitement, demandes échues. La définition d’un KPI doit préciser unité, grain, population, numérateur/dénominateur, filtres, traitement des valeurs manquantes, fuseau et période. Un indicateur partagé possède un propriétaire, une définition versionnée, un périmètre et une date de fraîcheur. La publication dans Workspace est facultative ; le lien de détail vers la source est réautorisé.

**Acceptation :** un analyste construit un tableau de bord local à partir du modèle, sans code spécifique dans le cas standard ; calculs vérifiés sur un jeu d’essai indépendant, absence de fuite par agrégats et détails, performance mesurée ; accès à l’application maintenu sans infrastructure BI.

### ANA-02 — Déclarer des produits de données analytiques gouvernés (P1)

Permettre à chaque application de publier explicitement les jeux de données destinés à l’analyse : définition métier, propriétaire, grain (une ligne par fait), clés stables, dimensions, attributs autorisés, types, classification, fréquence, mode de livraison, qualité attendue, version et conditions d’accès. Les produits de données sont distincts des entités CRUD, des contrats d’opérations et des événements d’instrumentation. Ne jamais considérer toutes les entités ou tous les champs comme publiables par défaut. L’analyste choisit les faits et dimensions avec l’appui du responsable des données ; la plateforme peut suggérer des mappings à partir du domaine mais ne déduit pas automatiquement leur sens métier.

Exemple : Réservations publie une ligne par réservation, avec site, salle, période, état et durée ; Missions publie une ligne par mission et éventuellement une autre publication au grain des dépenses. Éviter les doubles comptages lors du rapprochement des grains. Identifier les référentiels communs (agent pseudonymisé si nécessaire, structure, site, pays, calendrier, projet) et leur propriétaire ; utiliser les clés institutionnelles ou une correspondance contrôlée, sans supposer qu’un identifiant local est universel. Préciser le traitement historique des réorganisations et rattachements : situation à la date du fait ou actuelle, selon l’indicateur.

**Acceptation :** deux applications à bases indépendantes publient des jeux de données documentés et versionnés, avec grain, classification, données exclues, contrôle de qualité et exemples ; une application externe peut publier le même contrat sans runtime defar ; évolution incompatible détectée avant consommation.

### ANA-03 — Alimenter une couche décisionnelle externe sans couplage aux bases métier (P1/P2)

Étudier l’intégration à l’infrastructure décisionnelle institutionnelle avant tout développement d’entrepôt, d’ETL ou de moteur BI spécifique. Chaîne cible facultative : applications defar et externes → publications autorisées → ingestion/transformations → entrepôt ou data marts → couche sémantique → outils BI et Workspace. Les données analytiques sont des copies gouvernées, en lecture du point de vue de la source, sans écritures de retour implicites. Pas de requêtes transverses directement sur les tables opérationnelles via le portail.

Commencer par export complet ou incrémental via API/fichiers sur un périmètre restreint ; définir curseur, instantané initial, mises à jour, suppressions, réconciliation, reprise et idempotence. Introduire événements métier durables ou CDC seulement si le besoin de fraîcheur/volume le justifie. Le CDC, s’il est retenu, passe par un connecteur technique approuvé, en lecture, limité aux données publiées et avec isolation de charge ; il ne constitue pas une API métier publique. Les transformations, contrôles, historisation et agrégations lourdes peuvent être confiés à des outils spécialisés. Afficher la fraîcheur réelle, retards et résultats partiels ; ne pas promettre le temps réel. La panne du décisionnel ne doit pas empêcher une opération métier.

**Acceptation :** ingestion reproductible depuis deux sources, reprise après panne, contrôles de totaux, mises à jour et suppressions propagées selon le contrat, retard mesuré, charge source acceptable et fonctionnement des applications sans BI ; pas de base métier partagée.

### ANA-04 — Mutualiser la sémantique des indicateurs et l’accès aux analyses (P1/P2)

Distinguer catalogue de produits de données, catalogue d’indicateurs et moteur de calcul. Publier pour les KPI partagés une définition canonique et son emplacement de calcul (application ou plateforme analytique), avec version, propriétaire, grain, dimensions compatibles, formule, règles temporelles, périmètre de visibilité, fraîcheur et lien vers les données détaillées si autorisé. Réutiliser une couche sémantique/BI existante quand elle suffit ; ne pas créer un langage de calcul généraliste. Un indicateur local peut être promu en indicateur institutionnel après validation de la définition et de sa comparabilité. Ne pas sommer naïvement des taux, moyennes ou totaux de populations chevauchantes.

Workspace peut présenter des cartes KPI autorisées, tableaux de bord personnels ou par responsabilité, et liens contextualisés vers les applications/rapports ; l’outil BI demeure responsable des analyses exploratoires, rapports complexes et pixel-perfect lorsque requis. Évaluer l’intégration par lien SSO puis embarquement sécurisé ou API d’indicateurs, sans jetons dans les URL ni contournement des autorisations. Pour les analyses transverses, par exemple missions, dépenses et projets par direction/site/pays, définir les clés et grains compatibles, les décalages de fraîcheur et les limites d’interprétation. L’accès en langage naturel assisté par IA reste facultatif et soumis aux mêmes droits, données et définitions approuvés.

**Acceptation :** un KPI partagé affiché dans Workspace et un tableau de bord BI restitue des résultats cohérents sur le même périmètre, version et instant de référence ; test de calcul indépendant, lien vers détail autorisé, absence d’obligation de construire un outil BI propriétaire.

### ANA-05 — Préserver le cloisonnement, la qualité et la gouvernance analytiques (P0 si activé)

L’autorisation opérationnelle (SEC-05/06) ne se propage pas automatiquement à une copie analytique. Distinguer identité d’ingestion et identité de consultation. Définir une politique explicite de publication, accès au jeu de données, lignes, colonnes, agrégats, export et détail ; reproduire ou traduire les règles pertinentes dans la couche analytique et refuser l’accès si une règle nécessaire n’est pas traduisible. Tout élargissement de périmètre pour un rôle décisionnel doit être autorisé et documenté, non implicite. Gérer les rattachements actuels/historiques et la révocation dans les délais approuvés ; éviter les caches, exports et tableaux de bord partagés qui contournent les droits. Prévenir les fuites par petits groupes, différences d’agrégats et rapprochements sensibles lorsque le risque l’exige.

Mettre en place minimisation, pseudonymisation lorsque pertinente, classification, rétention, purge et contrôle des accès. Ne pas confondre pseudonymisation et anonymisation. Documenter provenance, transformations, qualité (complétude, unicité, cohérence, fraîcheur), responsable, incidents et changements de définition. Auditer accès et exports sensibles. Les jeux d’audit et de parcours ne sont pas automatiquement des produits décisionnels ; leur usage transverse requiert une finalité et des permissions explicites. Les droits d’analyse ne confèrent aucun droit de mutation sur les applications.

**Acceptation :** tests par structure/site/pays et règles métier, utilisateur révoqué, attribut sensible, compteurs, drill-down, exports et caches ; rapprochement des totaux avec les sources, contrôle de qualité et procédure de correction/purge ; aucun accès non autorisé sur le périmètre testé ; politique de fraîcheur et réserves explicites.

### ANA-06 — Exploiter la connaissance des workflows pour le pilotage des processus (P2)

Étudier des indicateurs génériques de flux : dossiers entrants/sortis, stock, délai de bout en bout, temps par état, tâches en retard, taux de retour ou de rejet, reprises et respect des échéances. Distinguer temps d’attente, temps de traitement lorsque mesurable, pauses et calendriers métier. Les durées exigent un historique fiable des transitions, identifiants de dossier et d’activité, horodatage et version de workflow. Les événements de navigation ou un simple état courant ne suffisent pas. Réutiliser l’historique métier et des événements durables, avec une publication minimisée dédiée ; ne pas dupliquer les journaux d’audit sans justification. Le process mining avancé peut être délégué à un outil spécialisé ; éviter la surveillance individuelle par défaut.

**Acceptation :** sur un circuit pilote, reconstituer les passages d’état et calculer des durées vérifiées indépendamment, y compris retours, dossiers ouverts et changement de version ; identifier un goulot d’étranglement sur des données fictives ou autorisées ; accès et finalité contrôlés.

### Progression proposée

1. Indicateurs locaux, définitions testables et cartes Workspace en lecture autorisée.
2. Contrats de publication et pilote décisionnel avec deux applications, dont une externe si possible ; utiliser la plateforme BI institutionnelle existante.
3. Dimensions communes, catalogue d’indicateurs, tableaux de bord transverses et gouvernance ; intégrer les rapports BI dans Workspace par des mécanismes sécurisés.
4. Analyse avancée des processus, ingestion plus fraîche ou assistance IA seulement en réponse à des besoins qualifiés.

Ne pas bloquer un pilote opérationnel dépourvu de besoin décisionnel sur la réalisation de ces étapes. Les capacités analytiques non activées sont hors champ de sa qualification. Le bon de livraison indique les produits et indicateurs qualifiés, leurs versions, périmètres, qualité, fraîcheur, contrôles de sécurité et dépendances externes.

---

## 11 ter. Livraison, promotion et déploiement gouvernés — Defar Delivery

Cette capacité constitue un horizon de la vision cible, non une obligation de développer immédiatement une nouvelle plateforme DevOps. Séparer la fabrication et sa qualification, la livraison d'un artefact transférable, l'autorisation de déploiement, l'exécution technique du déploiement et son suivi. Une application doit pouvoir être exploitée sans accès au Studio ni dépendance à un plan de contrôle Delivery. Réutiliser les infrastructures de CI/CD, registres, IAM, gestion des secrets et observabilité de l'organisation.

### DEL-01 — Produire une livraison autonome, immuable et portable (P0 pour la livraison de production)

Construire une version applicative à partir du modèle résolu, du runtime épinglé, des modules, du client et des extensions nécessaires. Privilégier une ou plusieurs images OCI selon le conditionnement existant ; ne pas imposer une image unique si les composants sont séparés. Livrer un manifeste de version qui lie les empreintes des images et du modèle, versions des dépendances, bon de livraison `defar-bon/1`, preuves, prérequis, migrations, contrat de configuration et instructions d'exploitation. Les éventuelles images multiples forment un ensemble identifié. Produire si possible une nomenclature logicielle (SBOM), les résultats des contrôles de vulnérabilités et une provenance/signature vérifiable selon la politique institutionnelle. Distinguer le bon de livraison du manifeste de déploiement et de l'autorisation d'installer en production.

Appliquer « build once, deploy many » : promouvoir les mêmes digests vers test, recette et production ; une modification du modèle, du runtime ou du code impose une nouvelle livraison et une qualification adaptée. Externaliser la configuration et les secrets ; les paramètres métier modifiables en service restent gouvernés et audités. Identifier aussi la révision de configuration non secrète et l'état des migrations, car une même image ne garantit pas un comportement identique dans deux environnements. Ne jamais inclure les secrets, données réelles ou fichiers spécifiques à un environnement dans l'image. Permettre un transfert contrôlé vers un registre de destination ou un paquet hors ligne lorsque les zones réseau l'exigent, avec vérification d'intégrité à réception.

**Acceptation :** une équipe distincte installe la livraison sans Studio ni reconstruction ; les digests déployés concordent avec les preuves ; toute substitution est détectée ; le manifeste et les instructions suffisent à identifier et configurer l'ensemble applicatif sur une cible qualifiée.

### DEL-02 — Isoler les environnements et leurs responsabilités (P0 avant production)

Distinguer au minimum test d'intégration (équipe de fabrication), recette/qualification métier (équipes désignées) et production (exploitation). Prévoir éventuellement des environnements temporaires ou une préproduction représentative selon la criticité. L'organisation doit pouvoir confier chaque environnement à une structure différente, avec délégation explicite et séparation des fonctions. Le Studio et les comptes de CI de test ne reçoivent pas implicitement de privilèges de recette ou de production.

Chaque couple application/environnement possède une base et des identités techniques distinctes, des secrets, volumes, configurations, sauvegardes et destinations d'intégration propres. Séparer également registres ou droits de publication, accès réseau, IAM (clients/audiences et, selon la politique, realms), jobs, files, webhooks, courriels et données de télémétrie. Une application de test ne doit pas consommer par défaut les capacités métier de production. Utiliser des données synthétiques ou anonymisées en test/recette ; toute exception suit une procédure spécifique. Les namespaces Kubernetes seuls ne constituent pas une frontière suffisante pour tous les modèles de menace : préférer des clusters, réseaux et comptes distincts pour la production et le hors-production lorsque requis ; documenter les contrôles compensatoires pour une mutualisation autorisée. Aucun accès direct du Studio aux réseaux protégés ne doit être requis.

**Acceptation :** matrice des droits et flux par environnement, tests négatifs de franchissement des frontières, impossibilité de déployer en production avec les droits de test, absence de partage involontaire des bases, des secrets et des destinations métier ; restauration indépendante démontrée selon le besoin.

### DEL-03 — Gouverner la promotion et les approbations de déploiement (P0 pour les mises en production ; automatisation P1)

Prévoir un dossier de livraison puis une demande distincte pour chaque environnement : application, version et digests, environnement et instance cibles, révision de configuration, preuves et réserves, dépendances, plan de migration, risques, sauvegarde et stratégie de reprise, fenêtre et demandeur. Le circuit d'approbation est configurable par application, environnement et criticité ; distinguer approbation technique, recette métier, sécurité si nécessaire, autorisation de changement et exécution par une identité habilitée. Ne pas imposer le même circuit à toutes les institutions ni à chaque déploiement de test. Prévoir séparation demandeur/approbateur/exécutant lorsque requise, approbations explicites et journalisées, refus, retour pour correction, expiration, révocation, et procédure d'urgence contrôlée a posteriori.

Modèle indicatif d'états : préparée → livrée → demandée pour une cible → en approbation → autorisée → en déploiement → en vérification → déployée et vérifiée, ou refusée/annulée/échouée. Les résultats de recette et d'exploitation sont distincts des résultats de fabrication. Une approbation porte sur une version et une cible précises, avec une configuration identifiée ; toute modification matérielle exige une nouvelle décision. Un échec d'exécution ne peut être présenté comme un succès. L'autorisation doit être contrôlée au point d'exécution (pipeline, agent ou opérateur), pas seulement dans une interface. Pour un déploiement externe manuel, enregistrer l'autorisation et les preuves effectives ; ne pas prétendre empêcher techniquement un opérateur disposant de droits hors du périmètre Delivery.

**Acceptation :** une livraison est transférée entre deux équipes, une demande est refusée puis corrigée, une autre est approuvée et déployée ; tentative non autorisée, substitution de digest, approbation périmée et changement de cible rejetés dans le périmètre contrôlé ; historique vérifiable des décisions et des résultats.

### DEL-04 — Faciliter le déploiement sans imposer un orchestrateur (P1, facultatif)

Conserver Docker Compose comme premier profil simple et reproductible (OPS-02). Prévoir des profils de déploiement documentés, et éventuellement des gabarits Helm/manifeste Kubernetes pour une infrastructure compatible : K3s pour des installations légères, RKE2 ou une autre distribution Kubernetes selon la politique d'exploitation, les contraintes de sécurité et la charge. Il s'agit d'exemples et non d'une progression obligatoire ni d'une garantie de compatibilité avec toute infrastructure. Un conteneur OCI seul ne suffit pas : réseau, persistance, base, secrets, migrations, ressources, TLS et dépendances doivent être configurés sur la cible. La base peut être externe au cluster. Qualifier chaque profil annoncé ; vérifier les architectures CPU et les dépendances de plateforme.

Une interface Delivery peut inventorier les cibles autorisées, soumettre une demande et déclencher une CI/CD existante, un contrôleur GitOps (par exemple Argo CD ou Flux), ou un exécuteur local mandaté. Le mode manuel/Compose reste légitime. Séparer la politique d'autorisation du mécanisme de déploiement ; ne pas réimplémenter Kubernetes, Helm, GitOps, un registre OCI ou un gestionnaire de secrets. Préférer des agents à privilèges limités dans les zones cibles et des flux sortants approuvés si les frontières réseau interdisent les connexions entrantes ; pas de tunnel ou accès direct implicite à la production. Les configurations d'environnement appartiennent aux responsables de ces environnements, indépendamment du modèle applicatif.

**Acceptation :** le même artefact qualifié est installé via Compose et, si le profil Kubernetes est proposé, sur une cible Kubernetes représentative ; le mode autonome fonctionne sans Delivery ; le déclenchement automatisé respecte les autorisations et les limites réseau ; les opérations restent auditables.

### DEL-05 — Maîtriser les mises à jour, migrations et preuves de déploiement (P0 pour la production)

Tenir un inventaire des instances déployées (application, environnement, responsable, version du modèle/runtime, digests observés, révision de configuration, état des migrations, statut de santé et dernière vérification). Distinguer état désiré et état constaté. Prévoir contrôles préalables, compatibilité des contrats (INT-05), ressources disponibles, sauvegarde si nécessaire, migrations contrôlées une seule fois même avec plusieurs réplicas, vérification de démarrage, smoke tests, intégrité métier et traitement des erreurs. Examiner readiness, arrêt propre, sessions et jobs lors des mises à jour ; qualifier le fonctionnement multi-instance avant de proposer un déploiement répliqué.

Préférer les déploiements progressifs lorsque le risque le justifie ; n'imposer ni canary ni blue-green. Un retour à une image précédente n'annule pas une migration de données. Vérifier la compatibilité des schémas, prévoir migration compensatoire ou restauration testée et arbitrer l'impact sur les écritures intervenues entre-temps (MIG-01/03). Enregistrer l'acteur, l'autorisation, les empreintes effectivement déployées, les résultats, anomalies, éventuelles reprises et vérifications post-déploiement. Détecter les écarts avec la livraison autorisée lorsque l'infrastructure fournit les preuves nécessaires.

**Acceptation :** démonstration d'une mise à niveau réussie et d'un échec contrôlé sur données représentatives ; état final vérifiable, retour ou reprise démontré dans les limites documentées ; aucun déploiement ne peut être déclaré qualifié sur la seule base du lancement d'un conteneur.

### DEL-06 — Fermer la boucle entre exploitation, modèle et runtime (P1)

Relier Delivery à Assurance (OPS-01/03/04, VER-05) par l'identité de la livraison et de l'instance. Ajouter aux métadonnées de télémétrie l'application, l'environnement, la version du modèle, du runtime et si utile de la livraison ; éviter les labels à cardinalité non bornée. Rendre comparables les erreurs, latences p95/p99, saturation des ressources, requêtes lentes, échecs de règles et workflows, versions et changements de configuration. Distinguer test, recette et production et éviter d'agréger indistinctement leurs métriques. Un mécanisme externe d'observabilité peut agréger des signaux de plusieurs applications, avec cloisonnement et politiques de rétention adaptées ; les données brutes de production ne sont pas automatiquement accessibles aux équipes de fabrication ou envoyées au Studio ou à un LLM.

Proposer une boucle de triage : signal détecté → corrélation à la livraison et au contexte → classification (modèle applicatif, runtime commun, extension, infrastructure, données/configuration ou dépendance externe) → reproduction sécurisée en test → scénario de non-régression → nouvelle livraison → approbation et promotion → comparaison des métriques après correction. La corrélation temporelle ne prouve pas la causalité. Une correction du runtime doit être qualifiée sur le corpus d'applications concernées et livrée progressivement ; ne pas mettre automatiquement à jour toutes les applications. Réutiliser la plateforme institutionnelle d'observabilité et les outils de ticketing lorsque disponibles ; prévoir alertes et rapports agrégés ou expurgés vers les équipes responsables.

**Acceptation :** retrouver la version réellement exécutée à partir d'un incident, distinguer un défaut de modèle d'une régression du socle sur des cas de test, reproduire l'incident sans données sensibles, rattacher sa correction à une nouvelle livraison et comparer des métriques avant/après sous conditions comparables.

### Progression indicative (sans calendrier imposé)

1. Fondations : artefact versionné, manifeste et bon vérifiables, configuration externalisée, séparation des environnements, procédures manuelles d'approbation et de promotion, Compose et observabilité minimale.
2. Industrialisation : catalogue des livraisons/instances, demandes et circuits configurables, intégration CI/CD, preuves de déploiement et qualification des migrations.
3. Automatisation optionnelle : profils Kubernetes, GitOps ou exécuteurs adaptés aux zones, inventaire réconcilié et contrôles automatisés.
4. Amélioration continue : corrélation fine des métriques et versions, triage et scénarios issus d'incidents, déploiements progressifs si nécessaires.

Defar Delivery peut être une application transverse distincte, éventuellement elle-même conçue avec defar, pour la gouvernance des livraisons. Son exécution privilégiée doit cependant être confiée à des mécanismes techniques contrôlés et indépendants ; éviter toute dépendance circulaire empêchant le déploiement ou la restauration de Delivery lui-même. Le portail de déploiement et l'observabilité centralisée sont facultatifs : une livraison autonome doit rester exploitable sans eux.

---

## 11 quater. Fondations institutionnelles et gouvernance du parc

Cette section complète les sept piliers, sans en faire de nouveaux produits obligatoires. Elle identifie des besoins insuffisamment approfondis dans la vision v8, non des absences constatées dans le code. Prioriser les garanties nécessaires au pilote et anticiper les contrats, propriétaires et frontières ; différer les services transverses tant que leur nécessité n'est pas démontrée.

### GOV-01 — Gouverner le portefeuille des applications sur tout leur cycle de vie (P1)

Relier les projets Studio, applications déployées (INT-01), livraisons et instances (DEL-05), capacités publiées et produits de données à une identité applicative stable. Pour chaque application, identifier le propriétaire métier, les responsables techniques et d'exploitation, les contacts de support, la criticité, la classification des données, les dépendances, les versions et l'état du cycle de vie : projet, pilote, en service, en maintenance, en retrait ou retirée. Distinguer une application, ses révisions, ses instances par environnement et ses capacités ; ne pas confondre catalogue d'accès utilisateur et inventaire de gouvernance. Réutiliser la cartographie du SI ou le référentiel de portefeuille existant si disponible.

Prévoir l'analyse d'impact d'un retrait, d'une évolution d'API ou d'une version du socle vulnérable, ainsi que la recherche des doublons fonctionnels avant le lancement d'un projet. Un retrait implique le traitement des tâches actives, dépendances, intégrations, archives, identités techniques, sauvegardes et accès résiduels ; retirer une application de Workspace ne suffit pas. Prévoir un transfert de responsabilité et une stratégie de réversibilité.

**Acceptation :** sur un petit parc, retrouver les propriétaires et versions, identifier les consommateurs d'une capacité, évaluer une mise à jour et préparer un retrait contrôlé sans perdre les données à conserver.

### GOV-02 — Distinguer administration de la plateforme et autonomie des applications (P0 pour un service partagé ; enrichissements P1)

Clarifier les responsabilités de l'équipe de plateforme, de l'IAM, du gestionnaire de catalogue, des responsables d'environnements, des responsables d'applications et du support. Prévoir un plan d'administration logique (pas nécessairement un service unique) pour politiques communes, accès aux projets, profils de livraison, capacités autorisées, fournisseurs IA et intégrations, quotas et inventaire. Les politiques obligatoires doivent être distinctes des préférences et paramètres applicatifs. L'administrateur de plateforme n'obtient pas automatiquement les droits métier, les secrets ni les journaux bruts de toutes les applications ; prévoir accès d'urgence limité, justifié et audité selon le besoin.

Les applications livrées restent utilisables lorsque Studio, Delivery ou le catalogue de conception est indisponible, sous réserve de leurs dépendances d'exécution explicites. Aucune administration centrale ne doit permettre une modification silencieuse de toutes les instances de production. Distinguer configuration de conception, configuration de déploiement et configuration fonctionnelle en service. Examiner l'utilisation des outils institutionnels existants plutôt que créer une console universelle.

**Acceptation :** matrice des responsabilités et des flux, tests d'isolement et d'accès privilégiés, démonstration d'autonomie sans Studio/Delivery et contrôle de toute modification ayant un impact sur une instance.

### GOV-03 — Gouverner le catalogue de réutilisation et les standards communs (P1)

Compléter ARCH-03, EXT-01/02 et MIG-04 par des responsabilités éditoriales : propriétaire, maturité (expérimental, qualifié, déprécié, retiré), compatibilité, documentation, exemples, tests, maintenance et conditions de mise à jour des modules, modèles de départ, composants, capacités publiques et connecteurs. Distinguer modules embarqués, services métier distants et composants de présentation. Prévoir validation des contributions et politique de retrait, sans imposer une place de marché ou une forge supplémentaire. Les standards communs (sécurité, UX, nomenclatures) doivent être versionnés et leur adoption contrôlée, avec exceptions justifiées.

**Acceptation :** un analyste peut identifier un élément qualifié et ses limites ; une évolution incompatible ou un retrait est détectable pour les consommateurs ; les versions épinglées et la responsabilité de maintenance restent explicites.

### DAT-01 — Consommer des référentiels institutionnels autoritatifs et historisés (P0 si nécessaires au cloisonnement ; P1 sinon)

Identifier les sources de vérité existantes pour agents, structures, sites, pays, affectations, fonctions, calendriers et autres référentiels communs selon le métier. L'IAM atteste l'identité ; il n'est pas nécessairement le propriétaire des données RH et organisationnelles. Un référentiel peut être fourni par une application non defar. Le module `rh-socle` peut proposer le modèle et les mécanismes de consommation, sans devenir par défaut une nouvelle source autoritative. Conserver les bases distinctes et les identifiants institutionnels stables ; ne pas établir de clés étrangères entre bases.

Distinguer consultation distante, projection locale synchronisée et référence historique datée. Définir schémas, propriétaires, fraîcheur, reprise, réconciliation, désactivation et corrections. Pour le cloisonnement, les informations de rattachement doivent provenir de sources de confiance ; définir le comportement en cas de données absentes, obsolètes ou de révocation (refus si autorisation indéterminée). Pour les événements historiques, distinguer le rattachement à la date de l'opération de la politique d'accès courante : une mutation d'agent ne doit pas réécrire automatiquement le passé ni conserver un accès qui a été révoqué. La règle de lecture historique relève du métier et de SEC-05/06, avec arbitrage explicite. Prévoir les dates d'effet lorsque le besoin le justifie.

**Acceptation :** deux applications consomment les mêmes identités avec bases séparées ; une mutation inter-site et une désactivation sont réconciliées ; les droits courants et les rapports historiques produisent les résultats attendus même en présence d'une panne de synchronisation. Pas de MDM généraliste imposé.

### DAT-02 — Gouverner la conservation, l'archivage et le retrait des données (P0 pour les obligations applicables ; P1 pour l'automatisation)

Distinguer suppression logique, historique métier, sauvegarde, audit et archivage. Définir par catégorie de données la finalité, le responsable, les droits de consultation, la durée ou l'événement de fin de conservation, le traitement des dossiers clos, la purge/anonymisation et les exceptions approuvées (par exemple gel de conservation en cas de contentieux). Les règles sont validées par les responsables compétents ; aucune durée universelle ni conformité réglementaire présumée. La politique doit tenir compte des pièces jointes, exports, projections Workspace, entrepôts, journaux et copies de sauvegarde selon leurs contraintes. Éviter qu'une restauration ne réintroduise sans contrôle des données purgées.

Prévoir une consultation d'archives autorisée et, si requis, un transfert vers un système d'archivage institutionnel ; conserver la provenance et l'intégrité adaptées. Ne pas présenter un journal d'audit ou une sauvegarde comme un système d'archivage probant. Un retrait applicatif doit conserver les données requises dans un format lisible et documenté tout en supprimant les accès non nécessaires (GOV-01).

**Acceptation :** scénario de clôture, conservation, consultation autorisée, purge et gel ; contrôle des effets sur les copies pertinentes et des restaurations ; preuves de traitement et limites explicites.

### DAT-03 — Faciliter la reprise des données et les opérations d'import/export métier (P1 ; P0 si nécessaires au démarrage)

Compléter MIG-01 (évolution d'un modèle déjà exploité) par l'entrée de données provenant d'Excel, CSV, anciennes applications ou interfaces autorisées. Prévoir profils de correspondance typés, normalisation, références et identifiants externes, détection de doublons, contrôles de cohérence et prévisualisation sans écriture. Distinguer initialisation, import métier récurrent, correction en masse et export de réversibilité. Les règles de sécurité, validations, périmètres, audit et contraintes transactionnelles restent applicables ; une reprise historique exceptionnelle utilise un mode autorisé et explicite, sans déclencher silencieusement notifications ou workflows courants. Définir atomicité ou résultats par lot, idempotence, rapports d'erreurs, reprise et réconciliation des totaux. Borner volumes et traiter les fichiers non fiables avec les contrôles adaptés.

**Acceptation :** reprise d'un référentiel et de dossiers historiques avec données invalides, doublons et rattachements hors périmètre ; simulation, rejet/rapport, réexécution contrôlée et rapprochement des totaux ; export exploitable sans accès direct à la base.

### BUS-01 — Mutualiser l'administration fonctionnelle en service (P1 ; P0 pour les contrôles activés)

Distinguer l'administrateur fonctionnel de l'analyste, de l'administrateur technique et de l'exploitant. Réutiliser `settings.json`, référentiels, droits et capacités existants pour fournir des écrans standards de gestion des paramètres déclarés modifiables, référentiels métier, affectations et habilitations autorisées, modèles de notifications et autres options pertinentes. Les valeurs sont typées, validées, versionnées ou historisées selon le risque, cloisonnées et auditées. Prévoir des dates d'effet et approbations pour les changements sensibles ; définir leur effet sur les dossiers en cours et caches. La gestion d'une affectation dans un circuit prédéfini ne doit pas permettre de modifier arbitrairement la structure du workflow ou de s'octroyer des droits. Les secrets et paramètres techniques relèvent d'un autre périmètre.

Distinguer modifications de données, configuration fonctionnelle autorisée sans livraison, et évolution du modèle nécessitant vérification et nouvelle livraison. Prévoir un moyen de gérer les habilitations locales en cohérence avec l'IAM, sans imposer une administration centralisée des rôles métier ni une identité redondante.

**Acceptation :** un gestionnaire habilité modifie un horaire ou un référentiel sans livraison ; un changement non autorisé ou invalide est refusé ; l'historique et les effets sont vérifiables, y compris après révocation et sur les dossiers en cours.

### BUS-02 — Encadrer délégation, suppléance et continuité des tâches humaines (P1 ; P0 si requis par le processus)

Évaluer les capacités des cycles de vie et du catalogue avant d'introduire de nouvelles primitives : délégation temporaire, suppléance en cas d'absence, réaffectation, prise en charge par un groupe, escalade et relance. Distinguer délégation d'une tâche, délégation d'un rôle et identité technique. Définir périmètre par opération/dossier, dates de début et fin, motif, acceptation ou approbation si nécessaire, révocation, règles de séparation des fonctions, prévention de l'auto-approbation et des chaînes ou cycles non autorisés. Les restrictions obligatoires continuent de s'appliquer ; aucune délégation implicite du seul fait de l'absence ni transfert automatique de tous les droits. L'audit identifie le titulaire, l'acteur effectif et la justification. La source reste responsable de l'affectation et informe Workspace via le contrat Tasks.

**Acceptation :** un suppléant traite une tâche explicitement autorisée durant la période, ne voit pas les autres dossiers, perd l'accès à l'expiration ; tests de concurrence, révocation, séparation des fonctions et reprise après absence. Réutiliser les workflows existants.

### BUS-03 — Mutualiser les documents, éditions et communications métier (P1/P2 selon besoin)

Compléter la capacité fichiers et les notifications existantes par des contrats et conventions pour pièces jointes, modèles de documents et éditions (attestations, ordres de mission, décisions, rapports), modèles de notifications, canaux, préférences et suivi des envois. Un document généré peut être un instantané d'une décision : identifier la version du modèle de document, la provenance, la date, les données autorisées et le lien à l'objet métier. Contrôler droits, téléchargement, intégrité, analyse des fichiers, tailles, rétention et accès aux versions historiques. Les envois doivent respecter les destinataires autorisés, la confidentialité et l'idempotence ; distinguer notification, tâche et preuve d'envoi. Prévoir localisation des dates, langues et formats lorsque le besoin est établi.

Privilégier des modules ou adaptateurs vers la GED, les outils de reporting pixel-perfect, les services de signature ou de messagerie existants. Une signature ou un archivage à valeur probante exige une qualification distincte ; ne pas confondre validation workflow et signature électronique. Ne pas construire un traitement de texte, une GED ou un serveur de messagerie généraliste.

**Acceptation :** produire un document à partir d'une décision et le retrouver avec les droits corrects ; vérifier l'intégrité, les données et la version du modèle ; test d'envoi et d'échec sans doublon ni divulgation hors périmètre.

### IA-02 — Gouverner l'usage institutionnel de l'IA (P0 pour les usages activés ; enrichissements P1)

Compléter IA-01 et UX-07/11 par une politique de fournisseurs/modèles approuvés, classification et filtrage du contexte, destinations et conservation des données, accès aux outils, identités et secrets, budgets et quotas par projet, suivi des coûts et versions lorsque disponibles. Permettre un fournisseur local ou distant approuvé selon les contraintes ; ne pas présumer qu'un LLM hébergé localement suffit à assurer la confidentialité. Traiter les documents, messages et données externes comme des entrées non fiables, tester les tentatives d'injection d'instructions et d'accès hors projet, limiter les actions du MCP aux opérations autorisées et garder la décision humaine. Distinguer assistance de conception et éventuelles fonctions IA dans les applications en production, avec contrats, droits, évaluations et politiques propres. L'IA ne doit pas être indispensable à l'exécution d'une application qui n'en a pas explicitement besoin.

**Acceptation :** choix et changement de fournisseur contrôlés, budgets bornés, tests négatifs d'accès et de transfert de données, traçabilité adaptée sans journalisation intégrale par défaut, fonctionnement des fonctions non IA en cas d'indisponibilité du fournisseur.

### IA-03 — Mesurer, attribuer et maîtriser la consommation et les budgets IA (P0 pour les appels payants gérés ; P1 pour l'analyse avancée)

Compléter IA-02 et GOV-02 par une capacité de FinOps IA dans l'administration de la plateforme. Ne pas confondre consommation technique, coût estimé, coût effectivement facturé et allocation interne d'un abonnement. La politique couvre d'abord les assistants de conception du Studio, puis les agents de développement gérés et les fonctionnalités IA des applications en service lorsqu'elles sont activées. Identifier séparément ces usages, les environnements et les dépenses externes non attribuables ; ne pas faire dépendre les fonctions déterministes du runtime d'un service de comptage ou d'un budget IA.

**Mesure et attribution.** Pour chaque appel ou unité facturable disponible, relever l'identifiant de projet (ou centre de coût explicite de plateforme), la structure responsable, l'identité autorisée ou technique, la session et l'activité (discussion, proposition, vérification, extension, etc.), le fournisseur, modèle et version si disponible, date, environnement, résultat et identifiant de corrélation. Distinguer tokens entrants, sortants, lecture/écriture de cache et autres unités facturables selon le fournisseur ; comptabiliser les appels d'outils, sous-agents et retries facturables sans double comptage. Utiliser des identifiants d'événement idempotents, une source d'attribution de confiance et une politique pour les événements tardifs, manquants et non attribués. Ne pas enregistrer les prompts, réponses, secrets ni les fichiers par défaut pour le calcul du coût. Définir un registre de consommation durable ou réutiliser une capacité équivalente ; les métriques agrégées de supervision ne constituent pas seules un registre budgétaire fiable.

**Modes de consommation.** Pour les API payées à l'usage, enregistrer les unités retournées par le fournisseur et estimer le coût selon les tarifs/contrats datés (devise, cache, outils, remises applicables), puis rapprocher périodiquement les données des rapports ou factures disponibles ; afficher l'écart et la couverture. Pour les abonnements par siège ou quotas partagés, afficher les unités et limites réellement observables, le coût fixe séparément et, si souhaité, une clé d'allocation interne explicite ; ne jamais présenter une valorisation théorique au token comme une facture marginale. Pour un modèle local, suivre tokens, requêtes, durée de calcul ou GPU et éventuellement un coût interne conventionnel. Une absence de donnée n'est pas un coût nul. Les usages hors contrôle de defar sont identifiés comme tels et ne sont pas annoncés comme plafonnables.

**Politiques budgétaires.** Prévoir un plafond institutionnel, des plafonds facultatifs par structure/équipe et un budget projet hérité d'un défaut configurable, remplaçable par une politique particulière habilitée ; quotas utilisateur, limites par session/agent et période selon le besoin. Définir devise, période (mensuelle, durée totale du projet, enveloppe exceptionnelle), fuseau de réinitialisation, politique de report, date d'effet, seuils d'alerte et comportement en cas de dépassement. Une exception projet ne contourne pas les plafonds supérieurs obligatoires. Distinguer plafond d'autorisation et enveloppe effectivement réservée ; un défaut ne constitue pas une réservation de fonds. En cas de changement d'équipe, conserver l'attribution historique et expliciter les règles d'imputation. Les augmentations, dérogations temporaires et changements de politique sont habilités, motivés, audités, datés et révocables. L'analyste peut consulter son solde, demander une rallonge et continuer à concevoir manuellement ; la décision appartient à l'autorité budgétaire habilitée.

**Contrôle effectif.** Pour un plafond bloquant sur les appels gérés, contrôler côté serveur avant l'appel : identité, projet, modèle autorisé, limites de requête et budget disponible. Réserver atomiquement une enveloppe estimée sur les plafonds applicables pour les appels simultanés, puis rapprocher la réservation de la consommation réelle à la fin, y compris erreurs, annulations et sous-appels. Borner tokens de sortie, durée, nombre d'itérations et outils facturables selon les capacités réelles. Traiter explicitement les réservations orphelines et les réponses sans mesure, sans libérer prématurément un montant qui peut avoir été facturé. Prévoir alertes paramétrables (par exemple 50/80/95/100 %), seuil souple (notification) ou dur (refus des nouveaux appels payants), approbation d'une rallonge, et éventuellement proposition de modèle moins coûteux approuvé ; pas de basculement silencieux incompatible avec la qualité ou la politique de confidentialité. Un plafond strict de facture externe n'est garanti que si l'ensemble des usages, coûts et limites fournisseur est effectivement maîtrisable ; expliciter les appels en vol, la latence de comptage et le risque résiduel. Si le service de contrôle est indisponible, refuser les nouveaux appels payants soumis à un plafond dur ou appliquer une réserve bornée explicitement autorisée ; ne pas empêcher l'édition manuelle, les vérifications déterministes ni les applications sans IA.

**Intégration technique.** Réutiliser les adaptateurs IA/MCP, le service de lancement de sessions et l'observabilité existants ; un point de contrôle logique commun des appels gérés suffit au départ, sans imposer un microservice ou une passerelle LLM propriétaire. Claude Code propose une télémétrie OpenTelemetry de consommation et de coûts : vérifier la version, les attributs et le mode d'authentification, associer chaque session gérée à un identifiant projet fiable et corréler les exports. Une télémétrie asynchrone ne suffit pas à empêcher une dépense ; distinguer sessions supervisées, appels effectivement contrôlés et usages externes. Pour Claude API, examiner les rapports administratifs d'usage/coût par workspace et clé, les plafonds fournisseur disponibles et les conditions commerciales. Pour Claude Code/Agent SDK et les abonnements, respecter les modalités officielles d'authentification et de facturation applicables ; ne pas mutualiser des identifiants personnels ni détourner un abonnement individuel comme API. Les capacités et modalités varient avec le fournisseur, le plan et la configuration ; les vérifier avant implémentation.

Références techniques à revalider au moment de l'implémentation : [Claude Code — Monitoring](https://code.claude.com/docs/en/monitoring-usage), [Claude — Usage and Cost API](https://platform.claude.com/docs/en/manage-claude/usage-cost-api), [Claude Code — Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance).

**Expérience d'administration et de conception.** Dans Control Center (ou console existante), proposer une synthèse par période : consommation, coût estimé/rapproché, budget, solde, couverture, alertes, répartition par projet, structure, fournisseur, modèle, activité et environnement ; détail des tendances et export autorisé. Dans le Studio, afficher le budget applicable, son origine (hérité/spécifique), le solde estimé, les restrictions et demandes de rallonge. Restreindre les détails individuels aux personnes habilitées ; privilégier les agrégats, éviter d'assimiler le volume de tokens à la productivité individuelle. Concevoir les écrans significatifs dans Claude Design, puis les faire valider avant implémentation par Claude Code (UX-17).

**Progression :** (1) attribution et comptage fiables par projet, coûts estimés et alertes ; (2) budgets par défaut/spécifiques et contrôle serveur des appels gérés avec concurrence ; (3) rapprochement des coûts, enveloppes transverses, prévisions et optimisation du contexte si justifiés. Les usages non couverts restent explicitement hors champ ; ne pas imposer cette infrastructure aux applications dépourvues d'IA.

**Acceptation :** deux projets héritent d'une politique par défaut, l'un reçoit un budget spécifique et une exception temporaire ; démontrer l'isolement, la traçabilité et l'expiration des exceptions, les alertes, le refus à l'épuisement d'un plafond dur pour les appels contrôlés, le plafond parent non contournable et le maintien de la conception manuelle. Tester appels parallèles, retries, sous-agents, annulations, événements dupliqués/tardifs, changement de tarif, coût inconnu et panne de mesure. Comparer des consommations synthétiques attendues aux agrégats et, si disponible, au rapport fournisseur réel ; distinguer coût estimé/facturé/alloué et usage non attribuable. Vérifier les autorisations d'administration et l'absence de contenu sensible dans la télémétrie. Documenter les limites propres aux abonnements et aux agents externes. Principes P-05/06, P-07, P-11, P-13/15/16 et P-20.

### IA-04 — Connecteurs multi-fournisseurs, catalogue de modèles et politiques de sélection (P1 ; garanties P0 pour les usages activés)

Compléter IA-02/03 sans confondre fournisseur de modèle, route d'accès (connexion directe, agrégateur, passerelle, hébergement local), modèle et version, moteur agentique et profil métier d'utilisation. Préserver l'indépendance du modèle applicatif et la conception manuelle (P-03/05/06/07/13/20). Claude Code reste l'agent de développement du projet et Claude Design l'outil de conception UX/UI (UX-17) ; ce choix de réalisation n'impose ni Claude ni ces outils à tous les assistants du Studio ou aux applications livrées.

**Connecteurs prêts à configurer.** Viser en priorité OpenRouter, Anthropic Messages, OpenAI, Google Gemini et une connexion générique à un endpoint compatible OpenAI ; qualifier Ollama/vLLM et les déploiements locaux selon les besoins. Étendre par adaptateurs explicites à Mistral, DeepSeek, Azure/Foundry, AWS Bedrock, Google Cloud/Vertex et autres offres si nécessaire. Aucun fournisseur externe activé ni clé livrée par défaut. Plusieurs connexions d'un même type sont possibles (comptes, régions, contrats, environnements distincts). Secrets côté serveur dans un mécanisme approuvé ; droits d'administration, tests de connectivité, validation des endpoints et sorties réseau (notamment prévention SSRF), limites et rotation. Une API dite compatible ne garantit pas le support des outils, du streaming, des sorties structurées, de la vision, du raisonnement ni du comptage. Préférer réutiliser les adaptateurs existants ou une passerelle institutionnelle (par exemple LiteLLM à évaluer, sans dépendance obligatoire) ; ne pas multiplier des intégrations redondantes si une couche existante couvre les besoins avec garanties vérifiées.

**Catalogue dynamique.** Découvrir les modèles via les API fournisseurs lorsque disponibles, avec rafraîchissement, dernier état connu et ajout manuel pour les endpoints sans découverte. Un modèle découvert n'est pas autorisé automatiquement. Distinguer découvert, à qualifier, approuvé, suspendu et retiré. Pour chaque offre/route enregistrer identifiant exact, version ou alias et degré de mutabilité, fournisseur de service effectif lorsque connu, capacités (texte, images/documents, outils, JSON structuré, contexte, limites), tarifs datés et unités, région/destination, politique de conservation et classification autorisée, statut, limites de débit et résultats d'évaluation. Ne pas inférer une capacité ou un coût d'un nom commercial. Traiter les métadonnées manquantes explicitement. Gérer les retraits, changements de tarifs et versions sans remplacer silencieusement une configuration qualifiée. Pour OpenRouter, différencier le créateur du modèle, l'agrégateur et l'hébergeur effectif ; imposer les routes admissibles, les restrictions de données et la traçabilité disponibles ; refuser une route non maîtrisable pour un contexte qui l'exige.

**Choix et héritage.** Dans Control Center, l'administrateur approuve les connexions, modèles et routes, budgets, limites et profils (par exemple Rapide, Équilibré, Approfondi, Économique, Local uniquement). Un profil est une politique versionnée associant une ou plusieurs offres qualifiées et des limites ; Local uniquement est une restriction de destination, cumulable avec un profil de performance. Définir un profil/modèle par défaut institutionnel et des valeurs spécifiques par structure/projet et activité (discussion, proposition, vérification assistée, code spécifique, IA applicative). Le responsable habilité peut choisir un défaut projet dans le sous-ensemble autorisé, l'analyste peut sélectionner un profil ou un modèle exact dans la conversation si la politique le permet. L'héritage des défauts ne permet jamais d'élargir les autorisations des niveaux supérieurs, de contourner un budget, une classification ou une exigence de capacité. Un projet sensible peut n'autoriser que des routes locales approuvées. Prévoir une option modèle verrouillé et un mode automatique facultatif : sélectionner d'abord les offres compatibles avec les contraintes obligatoires et le moteur agentique, puis arbitrer coût, qualité évaluée, latence et disponibilité ; afficher le modèle réellement utilisé et la raison du choix. Par défaut, garder le modèle stable dans une session agentique ; un changement explicite ou un fallback ne doit ni perdre l'état des outils, ni répéter des effets de bord, ni envoyer de contexte à une destination non autorisée. Si aucun modèle éligible, expliquer le refus et préserver les opérations manuelles. Ne pas contourner un plafond dur via un fallback (IA-03).

**Séparer les moteurs agentiques des modèles.** Qualifier distinctement l'assistant de modélisation (contrats MCP et opérations typées), les agents de code (Claude Code ou autre moteur approuvé) et les fonctionnalités IA applicatives. Le support d'une API ne suffit pas à rendre un modèle compatible avec Claude Code. Les intégrations officielles et les passerelles ont des limites propres ; qualifier le couple moteur/modèle/route et les conditions d'usage. Ne pas annoncer de prise en charge universelle de modèles non-Claude dans Claude Code ; une autre implémentation d'assistant peut être nécessaire. Conserver les mêmes garde-fous, revue des propositions, validation et scénarios pour chaque moteur.

**Évaluation et UX.** Tester les modèles sur un corpus versionné représentatif (besoins, opérations typées, respect du périmètre, références, propositions, scénarios, refus d'accès, injections, coût et latence), avec contrôle déterministe et revue humaine ; pas de classement fondé seulement sur le prix ou le taux d'acceptation. Tracer par appel le profil demandé, la politique résolue, le modèle et la route effectifs lorsque disponibles, la version, les unités et le coût ; intégrer le registre IA-03 sans contenu sensible par défaut. Prévoir les vues Fournisseurs, Catalogue des modèles, Profils et politiques, configuration projet et sélecteur dans l'assistant avec défaut hérité, restrictions et visibilité du modèle effectif. Concevoir les écrans dans Claude Design, valider avant Claude Code (UX-17).

**Progression :** qualifier d'abord les connecteurs prioritaires et le catalogue administré, puis profils, choix par projet et par activité ; évaluation et routage automatique/fallback avancés après preuve du besoin. Références à revalider : [OpenRouter models](https://openrouter.ai/docs/api/api-reference/models/get-models), [OpenAI models](https://developers.openai.com/api/docs/models), [Anthropic models](https://platform.claude.com/docs/en/api/models/list), [Gemini models](https://ai.google.dev/gemini-api/docs/models), [Claude Code via OpenRouter](https://openrouter.ai/docs/guides/coding-agents/claude-code-integration), [LiteLLM](https://docs.litellm.ai/docs/).

**Acceptation :** au moins deux fournisseurs réellement qualifiés sur les mêmes opérations typées et cas négatifs, inventaire des autres connecteurs prioritaires avec preuves ou écarts ; découverte et ajout manuel, approbation distincte, retrait de modèle, choix hérité et spécifique, sélection limitée aux offres autorisées, absence de fuite des secrets, de transfert hors politique ou de contournement de budget. Tester incompatibilité d'outils, défaillance du fournisseur, changement de version, route de repli interdite, appels simultanés et attribution du coût au modèle réellement utilisé. Le mode local et la conception sans IA restent possibles selon les capacités activées. Documenter les limites par moteur, fournisseur et modèle.

### OPS-07 — Préparer la continuité d'activité de l'écosystème (P0 selon criticité ; P1 pour les exercices transverses)

Compléter OPS-02, DEL-05 et INT-05 par une analyse des dépendances et des modes dégradés : IAM, référentiels, base, stockage, messagerie, capacités métier distantes, Workspace, registre, Studio, Delivery, observabilité et BI. Pour les applications critiques, définir objectifs de reprise et de perte de données admissible (RTO/RPO), stratégies de restauration et responsabilités ; tester des restaurations cohérentes incluant fichiers, états de workflows et événements. Prévoir l'ordre de restauration et le démarrage des composants transverses, ainsi que l'accès direct aux applications lorsque Workspace est indisponible. Une dégradation ne doit pas se traduire par un contournement des droits ; une indisponibilité d'une capacité distante est visible et traitée selon le contrat. Tester l'indisponibilité de Studio/Delivery et de composants partagés ; prévoir les conditions d'un mode manuel métier lorsque légitime. Aucun cluster HA ni site de secours obligatoire par principe.

**Acceptation :** cartographie des dépendances et objectifs approuvés pour un pilote critique, exercice de panne et restauration mesurés, absence d'accès non autorisé en mode dégradé, réconciliation des opérations et limites documentées.

### UX-16 — Mutualiser l'expérience des applications, la documentation et le support (P1/P2)

Étendre les conventions UX du Studio aux applications produites sans imposer une interface identique à chaque métier : navigation, formulaires, messages d'erreur, tableaux, recherche, dates/fuseaux et langues selon besoin, accessibilité, responsive, thèmes et identité visuelle institutionnelle. Utiliser un système de composants et de conventions versionné, avec points d'extension et tests, en réutilisant le rendu générique actuel. Prévoir des guides utilisateur, descriptions fonctionnelles, aide contextuelle et notes de version dérivés du modèle et des scénarios lorsque possible, validés par les responsables métier et adaptés aux rôles ; ne pas publier les détails internes ou informations sensibles du modèle. Étudier un signalement d'incident depuis l'application avec référence de version, écran, identifiant de corrélation et description fournie par l'utilisateur, sans capture de données sensibles par défaut. Orienter vers l'outil de support institutionnel et le responsable approprié, puis relier l'incident à Assurance et Studio (VER-05).

**Acceptation :** un utilisateur retrouve les conventions communes sur deux applications, accède à une aide correspondant à ses droits et signale un incident traçable ; tests d'accessibilité et d'usage représentatifs ; documentation liée à la version livrée, sans fuite de métadonnées.

### Progression indicative des fondations

- Anticiper immédiatement les identités stables, propriétaires, sources autoritatives, frontières de confiance, séparation des configurations et contrats de conservation. La mise en œuvre de services transverses dépend du besoin réel et de l'existant institutionnel.
- Pour un premier pilote, qualifier les fonctions réellement nécessaires : référentiels et sécurité, administration fonctionnelle, reprise des données, délégation le cas échéant, archivage selon les obligations et restauration. Gouverner l'IA dès qu'elle est utilisée avec des données institutionnelles ; anticiper l’attribution par projet et les plafonds des appels payants gérés (IA-03).
- À l'échelle du parc, consolider portefeuille, standards communs, administration de plateforme, catalogue, support et exercices de continuité. Enrichir progressivement documents, communications et autres capacités de catalogue.
- Les sept piliers restent inchangés. Ces fondations ne constituent pas un mandat de tout construire dans defar : réutiliser IAM, référentiels, GED, ITSM, cartographie du SI, messagerie et infrastructures existants par contrats ouverts.

---

## 12. Feuille de route proposée

Les priorités ci-dessous sont relatives à la revue et doivent être conciliées avec la feuille de route actuelle. P0 désigne les sujets qui conditionnent la confiance, la pérennité ou une première mise en production ; P1 les consolidations importantes ; P2 les enrichissements ; P3 les diversifications différables. Elles ne constituent pas une estimation de charge.

| Lot | Priorité | Recommandations | Résultat attendu |
|---|---|---|---|
| A. Diagnostic et cadrage du pilote | P0 | POS-01, POS-05, ARCH-04, inventaire de toutes les recommandations | Périmètre, état réel du dépôt, écarts et application pilote |
| B. Sécurité et conformité | P0 | SEC-01 à SEC-03, SEC-04 (audit critique), SEC-05 à SEC-07 (selon le périmètre du pilote), EXT-03, IA-01, VER-02, VER-04 | Contrôles serveur, portées multidimensionnelles et règles de visibilité nécessaires, tests négatifs, preuves et politique de confiance |
| C. Évolution et versions | P0 | ARCH-03, MIG-01, MIG-03 ; arbitrage MIG-02 | Mise à niveau et migration démontrées avec données et workflows existants |
| D. Qualification de charge | P0 | PERF-01 à PERF-03, PERF-05, OPS-02 | Banc reproductible, limites connues et preuves du rang de charge |
| E. Fiabilité des traitements | P0/P1 | ASYNC-01 à ASYNC-03 | Durabilité, reprise et supervision adaptées à la criticité |
| F. Consolidation du moteur | P1 | ARCH-01, ARCH-02, PERF-04, EXT-01, EXT-02, EXT-04, EXT-05, MIG-04 | Extensibilité maîtrisée et optimisations démontrées |
| G. Studio et expérience de conception | P1 ; P0 pour la sécurité du mode partagé activé | PERF-06, UX-01 à UX-15, UX-17, POS-03, IA-01, EXT-03 | Maquettes Claude Design approuvées avant implémentation Claude Code ; autonomie et ergonomie mesurées, Studio Web et collaboration, navigation contextuelle, revue probante, simulation et suivi de livraison |
| H. Traçabilité et exploitation | P1 | VER-01, VER-03, SEC-04 (enrichissements), OPS-01, OPS-03 à OPS-05, POS-02 | Audit, instrumentation mutualisée, diagnostic des parcours et mesure des usages |
| I. Enrichissement du catalogue et du diagnostic | P2 | Besoins récurrents identifiés pendant le pilote, VER-05, OPS-06 si justifié | Modules réutilisables, scénarios issus d’incidents et évaluation du replay visuel, sans explosion du DSL |
| J. Autres cibles techniques | P3 | Réévaluation de `dotnet-react` | Diversification motivée par un besoin réel |
| K. Écosystème inter-applications et espace de travail | P1/P2 ; P0 pour la sécurité des échanges activés | INT-01 à INT-07, POS-04, ASYNC-01/02, SEC-01 à SEC-06, VER-02/04 | Bases autonomes, contrats publics, portail, tâches transverses et réutilisation métier qualifiée progressivement |
| L. Valorisation analytique et décisionnel | P1/P2 ; P0 pour la sécurité des publications activées | ANA-01 à ANA-06, INT-07, SEC-05/06, VER-04 | Indicateurs locaux, publications gouvernées, intégration BI ouverte et analyses transverses qualifiées progressivement |
| M. Livraison et déploiement gouvernés | P0 pour les fondations de production ; P1 pour l’automatisation et les retours avancés | DEL-01 à DEL-06, VER-04, OPS-01/02, MIG-01/03, ARCH-03 | Artefact autonome, isolation, approbations, promotion vérifiable, profils facultatifs et boucle de correction |
| N. Fondations institutionnelles et gouvernance du parc | P0 pour les garanties nécessaires au pilote ; P1/P2 pour les enrichissements | GOV-01 à GOV-03, DAT-01 à DAT-03, BUS-01 à BUS-03, IA-02 à IA-04, OPS-07, UX-16 | Sources autoritatives, administration, cycle de vie des données, continuité, IA et expérience commune |

Les lots peuvent avancer en parallèle si leurs dépendances et les ressources le permettent. Les fonctions asynchrones, d'extension ou d'intégration absentes d'un pilote peuvent être explicitement hors champ de sa qualification, mais ne doivent pas être présentées comme prêtes pour la production.

### PILOT-01 — Confronter le modèle à une application réelle (P0)

Choisir un pilote avec domaine relationnel, droits par rôle et périmètre (inclure si possible des structures et sites croisés, un pays ou plusieurs pays et une visibilité métier particulière), formulaires, au moins un circuit d'approbation, règles métier, recherche et historique. Ajouter des événements, minuteurs ou intégrations seulement si le besoin réel le justifie. Faire participer un analyste et des utilisateurs qui ne sont pas les auteurs du moteur. Lorsque l’instrumentation est disponible, qualifier un incident à partir d’un parcours et vérifier les indicateurs d’usage sur des événements connus, sans données sensibles.

Pour qualifier l’interopérabilité, compléter le pilote local par deux applications propriétaires de bases distinctes et, si pertinent, un troisième consommateur. Tester raccourcis, tâches transverses, navigation contextualisée et réservation réutilisée, selon les étapes INT-06. Inclure une application non defar dans le pilote d’ouverture (INT-07) et, si besoin décisionnel, vérifier un indicateur local puis un rapprochement analytique de deux sources (ANA-01 à ANA-06), avec droits, qualité et fraîcheur contrôlés. Une application seule peut être qualifiée sans portail ; les capacités inter-applications non testées restent hors champ.

Pour le pilote du Studio centralisé, faire réaliser à un analyste depuis un navigateur seul la création ou l’import d’un projet, la simulation, la reprise d’un brouillon, la revue d’une modification et la préparation d’une livraison. Vérifier les accès inter-projets et l’export/réouverture locale selon les capacités activées (UX-04 à UX-09).

Sur les parcours existants, comparer la réussite et la compréhension de la revue d’une proposition, de l’édition d’un objet, de la simulation des droits et de la vérification d’une exigence (UX-10 à UX-15). Ne pas considérer les captures comme preuve de réussite utilisateur. Pour les lots UX/UI significatifs, appliquer UX-17 et conserver les références de design approuvées et les résultats de comparaison.

Le pilote doit couvrir non seulement la création, mais une modification ultérieure du besoin avec données existantes, la montée de version, une exploitation représentative et les tests de sécurité. Classer les difficultés en limites du modèle, du studio, du runtime, des modules ou de la documentation. Ne pas généraliser une demande spécifique avant d'avoir étudié les options d'extension.

**Acceptation :** application utilisable sur un périmètre approuvé, exigences traçables, scénarios métier validés, qualification technique et migration démontrées, réserves connues, mesure de l'effort et retour utilisateur.

### Critères de passage avant une première mise en production

- [ ] Périmètre, criticité, exigences et capacités requises explicitement approuvés.
- [ ] Versions exactes du modèle, du runtime, des modules et des extensions identifiées.
- [ ] Scénarios et contrôles applicables exécutés avec résultats et réserves.
- [ ] Droits, portées, appels directs et cloisonnement vérifiés sur la cible réelle ; portées site/pays et règles de visibilité spécifiques qualifiées si requises, sinon explicitement hors champ.
- [ ] Audit critique qualifié : intégrité, persistance, refus et échecs, droits de consultation, confidentialité et rétention ; collecte d’usage et parcours qualifiés si activés, sinon limites explicites.
- [ ] Migrations, sauvegarde et restauration éprouvées selon le contexte.
- [ ] Selon le périmètre : sources autoritatives et révocations, import initial, administration fonctionnelle, délégation, conservation et continuité qualifiés ; politique IA approuvée pour les usages activés (DAT-01 à DAT-03, BUS-01/02, IA-02, OPS-07).
- [ ] Si l’IA est activée : fournisseurs, modèles, routes et moteur agentique qualifiés et autorisés ; sélection et fallback conformes aux politiques de sécurité, de capacités et de budget (IA-04).
- [ ] Si des appels IA payants sont gérés : attribution, politiques budgétaires, alertes et contrôle des appels soumis à plafond dur vérifiés ; limites de mesure et des usages externes explicites (IA-03).
- [ ] Profil de charge cible testé avec seuils définis et invariants métier vérifiés.
- [ ] Transactions, concurrence et traitements asynchrones pertinents qualifiés.
- [ ] Déploiement HTTPS/OIDC reproductible, observabilité et procédures opérateur disponibles.
- [ ] Livraison autonome et digests vérifiés, configuration et bases distinctes entre test, recette et production, approbation liée à la cible et à la version, exécution habilitée, migrations et vérification post-déploiement documentées ; profils optionnels déclarés uniquement s’ils sont qualifiés (DEL-01 à DEL-05).
- [ ] Télémétrie attribuable à la version et à l’environnement, accès aux données de production gouvernés ; boucle de triage et de correction qualifiée selon les capacités activées (DEL-06).
- [ ] Si le Studio partagé est utilisé : habilitations de conception, isolation des projets et exécutions, sauvegarde et récupération des brouillons, traçabilité des révisions et séparation des droits de livraison/déploiement vérifiées ; portabilité et limites des modes documentées (UX-04 à UX-09).
- [ ] Extensions spécifiques contrôlées selon leur criticité.
- [ ] Si des intégrations sont activées : autonomie des bases, contrats et versions, identités déléguées ou techniques, cloisonnement à la source, pannes partielles, idempotence et traçabilité inter-applications vérifiés ; portail et tâches transverses qualifiés selon les capacités utilisées.
- [ ] Si des publications ou analyses sont activées : contrats et versions, qualité, grain, définition des indicateurs, fraîcheur, cloisonnement analytique, droits d’export, reprise et absence de surcharge métier qualifiés ; profils externes testés si utilisés.
- [ ] Bon de livraison correspondant à l'artefact déployé et approuvé par les responsables compétents.

---

## 13. Format attendu du diagnostic et du suivi par l'agent

### 13.1. Tableau de couverture

Produire une ligne pour chaque identifiant de recommandation, y compris `PILOT-01`. Le tableau ci-dessous est un gabarit, pas un état constaté du dépôt.

| ID | Priorité revue | Statut réel | Preuve (fichier/symbole/test/mesure) | Écart et action proposée | Chantier existant ou nouveau | Décision |
|---|---|---|---|---|---|---|
| ARCH-01 | P1 | À vérifier | — | — | — | — |
| PERF-01 | P0 | À vérifier | — | — | — | — |
| MIG-01 | P0 | À vérifier | — | — | — | — |
| SEC-01 | P0 | À vérifier | — | — | — | — |

### 13.2. Fiche d'action réutilisable

```yaml
id: PERF-02
statut: a_verifier
priorite: P0
constat: null
preuves: []
ecart: null
objectif: null
solution_minimale: null
alternatives: []
dependances: []
risques: []
criteres_acceptation: []
tests_et_mesures: []
impact_compatibilite: null
chantier_feuille_de_route: null
decision: null
justification: null
```

Pour chaque lot mis en œuvre, rendre compte des modifications, tests exécutés, résultats, écarts restants, décisions prises et limites. Les critères non exécutés restent explicitement non vérifiés. Si une recommandation est déjà satisfaite, documenter la preuve et éviter de créer un travail redondant.

### 13.3. Décisions nécessitant une attention particulière

| Décision | Option privilégiée dans la revue | Réserve |
|---|---|---|
| Exécution du modèle | Interprétation avec préparation interne si utile | Aucun retour à la génération de code sans justification |
| Architecture de production | Monolithe modulaire `spring-react` | Distribution seulement si besoin démontré |
| Identité des éléments | Préserver les noms et évaluer les cas problématiques | Identité stable éventuelle à arbitrer |
| Extensions | Déclaratif → réutilisable → spécifique | Éviter l'inflation du DSL et contrôler le code sensible |
| Événements durables | Outbox transactionnelle si nécessaire | Pas de broker obligatoire ni promesse d'exactly-once |
| Qualification | Modèle, scénarios, contrôles, preuves, bon | Compléter par tests indépendants et revue selon criticité |
| Cibles | Consolider `spring-react` et la référence | Ne pas reprendre .NET par principe |
| Déploiement | Artefacts OCI immuables, promotion approuvée et séparation test/recette/production ; Compose ou Kubernetes facultatif | Topologie, rôles, outils CI/CD/GitOps et profils à arbitrer ; pas de dépendance obligatoire à Delivery |
| Studio et collaboration | Web centralisé privilégié en institution ; fichiers canoniques, Git guidé et modes locaux préservés | Examiner l’existant ; stockage des brouillons, concurrence, isolation et choix de forge à arbitrer ; aucune dépendance à la production |
| Expérience Studio | Évolution incrémentale des vues existantes, navigation adaptée aux capacités, assistant contextuel optionnel, revue métier probante et simulation expliquée | Maquettes et organisation à tester auprès d’analystes ; ne pas dupliquer Workspace, Delivery ou les outils d’exploitation |
| Processus de conception UX/UI | Claude Design pour les écrans et prototypes ; validation humaine avant implémentation par Claude Code (UX-17) | Transmission manuelle ou automatisée selon les capacités vérifiées ; choix d’outils de réalisation, non dépendances architecturales de defar |
| Retour d’exploitation | Corrélation environnement/version et triage modèle/runtime/infrastructure | Accès, collecte et critères de comparaison à gouverner |
| Instrumentation et audit | Événements sémantiques natifs, corrélation commune, garanties distinctes par finalité | Stockage, durées, accès, granularité et politique de panne à arbitrer ; replay visuel facultatif |
| Interopérabilité et portail | Bases distinctes, contrats publics déclaratifs, portail séparé et autorisation à la source | Noms, formats, registre, projection des tâches et mécanismes IAM à arbitrer ; pas de base métier commune ni de microservices imposés |
| Ouverture aux applications non defar | Contrats indépendants du runtime, profils optionnels et adaptateurs gouvernés | Formats exacts, IAM et niveaux d’intégration à arbitrer ; aucune sécurité présumée |
| Décisionnel | Indicateurs opérationnels natifs, publications explicites, intégration de la BI existante | Entrepôt, ingestion, sémantique et outils à choisir selon les besoins ; pas de moteur BI généraliste imposé |
| Cloisonnement des données | RBAC complété par des portées déclaratives par attributs (structure, site, pays, etc.) et des règles de visibilité métier | Composition des droits, frontières obligatoires, rattachements et compatibilité à arbitrer après examen de l’existant |
| Connecteurs et sélection IA | Fournisseurs activables, catalogue approuvé, profils hérités et choix autorisé par projet/activité | Routes, capacités par moteur, tarifs, tests de compatibilité et éventuelle passerelle à arbitrer (IA-04) |
| FinOps IA | Attribution par projet, budgets hérités/spécifiques, plafonds hiérarchiques et contrôle des appels gérés | Tarifs, modalités d’abonnement, sources de comptage, contrôle fournisseur et limites de garantie à qualifier (IA-03) |
| Fondations institutionnelles | Propriétaires et référentiels explicites, administration distincte, conservation et continuité gouvernées | Réutiliser les services du SI ; modalités de synchronisation, politiques de conservation et responsabilités à arbitrer |

---

## 14. Conclusion et limites de la revue

L'objectif de defar n'est pas de remplacer toute forme de développement logiciel par le JSON. Il est de faire du modèle exécutable, des capacités mutualisées et des preuves de vérification les éléments centraux de la fabrication des applications de gestion.

La combinaison modèle exécutable, IA contrôlée, moteur générique, catalogue, conformité et bon de livraison constitue le principal intérêt du projet. La priorité est désormais de démontrer sa pérennité et sa fiabilité en conditions réelles plutôt que d'élargir indéfiniment son expressivité.

La connaissance du modèle par le socle doit également servir à observer les applications en exploitation : audit probant, diagnostic des parcours, analyse agrégée des usages et amélioration continue par les scénarios, avec une collecte proportionnée.

La réutilisation des fonctionnalités entre applications doit compléter la mutualisation du socle et du catalogue : une capacité métier a un propriétaire, des contrats explicites et une autorisation locale ; le portail unifie les parcours sans reprendre la responsabilité des données ou des workflows.

La plateforme doit rester ouverte aux applications traditionnelles et progiciels, aussi bien pour Workspace que pour les échanges métier et les publications analytiques. Les données issues de ces applications peuvent alimenter une capacité décisionnelle gouvernée, distincte des bases opérationnelles, qui exploite les modèles defar sans imposer leur format aux tiers. Les piliers conceptuels Studio, Runtime, Catalog, Workspace, Assurance, Analytics et Delivery ne préjugent pas de sept produits ou services distincts. Delivery organise la livraison, les autorisations et la promotion sans imposer l’orchestrateur ; les retours d’exploitation alimentent Assurance et les nouvelles versions du modèle ou du runtime. La vision cible est à réaliser progressivement, en anticipant les contrats nécessaires sans surconcevoir le socle.

Le Studio doit offrir une expérience de conception accessible par navigateur, sans prérequis techniques sur le poste de l’analyste, tout en préservant la réversibilité et les modes locaux. La centralisation porte sur la conception et la collaboration, pas sur l’exécution obligatoire des applications livrées.

Les fondations institutionnelles complètent la vision sans multiplier les piliers : gouverner les référentiels, les données, les responsabilités en service, les dépendances et les usages de l’IA sur tout le cycle de vie.

Les évolutions UX/UI significatives suivent désormais le processus Claude Design → validation du porteur du projet → Claude Code (UX-17), sans modifier la charte ni rendre ces outils obligatoires pour l’exécution des applications.

**Principe à retenir :** mutualiser les mécanismes techniques, rendre les besoins métier explicites, permettre les extensions nécessaires et apporter des preuves adaptées au niveau de risque.

Cette revue est fondée sur le document `defar.md`, l'analyse conceptuelle associée et, depuis la version 8, les 20 captures du Studio fournies le 15 décembre 2026. Les captures établissent des acquis visuels, pas une preuve exhaustive de fonctionnement ou d’utilisabilité. Les ajouts v9 identifient des approfondissements conceptuels de la vision, sans conclure à l’absence des mécanismes dans le dépôt. Le dépôt `ismomh/defar` n'a pas été audité, les moteurs n'ont pas été exécutés et les chiffres fournis n'ont pas été vérifiés indépendamment. Les propositions d'architecture, priorités, seuils expérimentaux et critères sont des recommandations à évaluer, non des affirmations sur l'état effectif du code ni des engagements déjà validés. En cas de divergence, l'agent doit examiner le dépôt, les décisions existantes et les preuves avant de conclure.
