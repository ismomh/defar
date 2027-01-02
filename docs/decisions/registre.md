# Registre des décisions d'architecture

> **Statut :** créé le 15 décembre 2026. Il **indexe** les décisions ; il ne les recopie pas. La décision complète reste dans sa conception (`docs/conception-*.md`) ou dans `CLAUDE.md`.
> **Règle (charte, section 9) :** une décision structurante cite les principes concernés, les options étudiées, ses conséquences et ses preuves. Un agent ne modifie pas un principe ; il ne prend pas seul une décision qui engage fortement l'avenir.

> **Revue externe à examiner :** [recommandations de ChatGPT sur DA-01 à DA-14 et les décisions par délégation](revue-chatgpt-registre.md), 15 décembre 2026. Synthèse de Claude Code : [arbitrage-revue-registre.md](arbitrage-revue-registre.md), **adoptée par Ismaël le 15 décembre 2026 (16 h 07 UTC)** : DA-01 à DA-14 validées avec ses amendements, DA-12 sur la cible des connecteurs, `accepter` du serveur MCP sur option seulement.

> **UX des applications exécutées par le runtime — proposition à instruire :** [Design System, DataGrid et Master-Detail inspirés de Linear et Notion](../design/runtime-ux-recommandations.md), 15 décembre 2026. À rapprocher du chantier de design existant ; maquettes Claude Design à valider avant implémentation structurante.

## 1. Statuts

| Statut | Sens |
|---|---|
| **Validée** | prise par Ismaël, explicitement |
| **Par délégation** | retenue par un agent sur délégation, réalisée, **à revoir par Ismaël** |
| **Proposée** | soumise par cette mission, en attente |
| **Remplacée** | supersédée ; le lien vers la décision qui la remplace est donné |

## 2. Grille pour toute nouvelle notion ou décision (EXT-02)

Avant d'ajouter un concept, un opérateur, un type ou une propriété, la conception répond :

1. Un mécanisme existant suffit-il ? (lequel a été examiné)
2. Le besoin est-il récurrent ? (au moins deux cas, ou un pilote)
3. Un analyste le comprend-il sans code ?
4. Sa sémantique est-elle portable (référence et cible) et testable (vecteurs, scénarios) ?
5. Quel impact sur les migrations, la sécurité, les petites applications (capacité activable ?) ?
6. Quels principes de la charte sont touchés, et comment sont-ils respectés ?

## 3. Décisions existantes

### 3.1 Fondations (validées)

| Décision | Date | Source | Principes |
|---|---|---|---|
| Métadonnées JSON validées par JSON Schema 2020-12, fichiers séparés, manifeste `app.json` | origine | `CLAUDE.md` | P-04 |
| Exécuter le modèle par un socle, pas de génération par application | 4 déc. 2026 | `docs/orientation.md` | P-02 |
| Première cible `spring-react` ; référence JavaScript comme oracle | 4 déc. 2026 | `docs/orientation.md` | P-03 |
| Éléments désignés par leur nom, renommage tracé | 4 déc. 2026 | `docs/studio.md`, « Questions tranchées » | P-04, P-18 |
| JSON Logic + bibliothèque fermée d'opérateurs | origine | `docs/expressions.md` | P-03, P-13 |
| Accès aux fonctionnalités dans `roles.json` seulement ; visibilité par `exports` seulement | origine | `CLAUDE.md` | P-13 |
| Bon de livraison `defar-bon/1`, rangs 0 à 5 | 4 déc. 2026 | `docs/fabrication.md` | P-16 |
| Parties « à implémenter », scénarios tenus à l'écart, provenance | 4 déc. 2026 | `docs/fabrication.md` | P-19, P-16 |
| Moteur IA remplaçable | origine | `docs/assistant.md` | P-06 |
| Direction visuelle « Atelier » du studio, choisie dans Claude Design | 7 déc. 2026 | `docs/design/studio-atelier/README.md` | P-07 |
| Ordre des chantiers et six décisions du programme | 8 déc. 2026 | `docs/programme-version-utilisable.md` | — |
| `dotnet-react` en pause | 8 déc. 2026 | `docs/cibles/seconde-cible.md` | P-20 |
| Second pilote, décisions 2 à 18 (dont site = niveau de l'arbre, décision 6) | 8 déc. 2026 | `docs/analyse-pilote-formulaires.md` | P-13, P-20 |
| Primitives d'exécution | 8 déc. 2026 | `docs/conception-primitives.md` | P-11, P-18 |
| Capacités activables | 8 déc. 2026 | `docs/conception-capacites.md` | P-20 |
| Paramètres applicatifs | 8 déc. 2026 | `docs/conception-parametres.md` | P-01 |
| Cloisonnement par structure, quatorze décisions (dont antennes sous leur site, décision 3, avec la réserve de l'organigramme réel ; clé `includeDescendants`, décision 8) | 9 déc. 2026 | `docs/conception-cloisonnement.md` | P-13 |
| Studio à l'échelle | 9 déc. 2026 | `docs/conception-studio-echelle.md` | P-07 |
| Charte des principes P-01 à P-20 | 15 déc. 2026 | `ARCHITECTURE-PRINCIPLES.md` | — |
| Reprise de données, 21 décisions arbitrées (9 sans changement, 8 renforcées ou précisées, 4 amendées : 4, 5, 9, 17 ; première version en CSV seul) | 15 déc. 2026 | `docs/conception-reprise.md`, section 0 | P-05, P-13, P-14 |

### 3.2 Par délégation, revues par Ismaël le 15 décembre 2026 (DA-13)

| Décision | Date | Source | Revue |
|---|---|---|---|
| Édition directe, seize décisions | 9 déc. 2026 (réalisée le 14) | `docs/conception-edition-directe.md` | **confirmée le 15 déc. 2026** (synthèse adoptée) ; points douteux de la section 20 à éprouver au pilote ; `accepter` du serveur MCP lancé à part servi seulement sur option |
| Défaut `includeDescendants: false` | 9 déc. 2026 | `docs/conception-cloisonnement.md` | clé `includeDescendants` (décision 8) validée le 9 déc. ; **valeur par défaut `false` confirmée le 15 déc. 2026** (synthèse adoptée) ; à confronter à l'organigramme réel |
| Documents, historique, référence séquentielle, 21 décisions | 14 déc. 2026 (réalisées le 15) | `docs/conception-documents.md` | **confirmées le 15 déc. 2026** (synthèse adoptée), décision 15 comprise ; précisions : numérotation sans numéro perdu mais trou après suppression et saut après reprise ; un PDF figé n'est pas une protection cryptographique |
| Décision 8 amendée (spécimen déposé par un `field` d'un écran `form`) | 15 déc. 2026 | `docs/conception-documents.md` | **confirmée le 15 déc. 2026** comme reproduction visuelle seulement, jamais signature ni preuve de consentement ; réserve avant usage réel : frontière de confiance des parties à implémenter |

### 3.3 Points de relecture tranchés sur recommandation, à la demande d'Ismaël (18 décembre 2026)

Ismaël a demandé, le 18 décembre 2026, une recommandation pour chacune des deux règles de la reprise restées à relire, et son application. Les deux sont retenues ; aucun principe n'est modifié.

| Décision | Statut | Source | Principes |
|---|---|---|---|
| Une règle `validation` s'applique d'office, sauf exemption nommée par une reprise (`notInPast` d'un membre repris, règles `validation` de l'entité du module), en réserve au bon ; **précisé** : l'exemption ne vaut que pour l'écriture par la reprise, une modification ultérieure rejuge les contrôles touchés | **confirmée le 18 déc. 2026** | `docs/conception-reprise.md`, section 0.9 | P-01, P-13, P-16, P-18 |
| L'entité d'une dépendance ne se reprend que si son module l'exporte en `write`, sans exemption possible ; **précisé** : `write` est le consentement du fournisseur pour une écriture par un mécanisme du noyau (aujourd'hui la seule reprise), il n'accorde aucun droit ; tout autre usage demandera sa décision | **confirmée le 18 déc. 2026** ; écart corrigé : `rh-socle` 1.6.0 annoncé mais jamais livré, chemin éprouvé au validateur, puis à l'exécution le 22 déc. 2026 (`rh-socle` 1.6.0, DA-20) | `docs/conception-reprise.md`, section 0.9 | P-09, P-13, P-19, P-20 |

### 3.4 Validation de la feuille de route et délégation (22 décembre 2026)

- **Feuille de route validée** par Ismaël telle que proposée : [`feuille-de-route.md`](../feuille-de-route.md) devient la seule feuille de route.
- **Délégation** d'Ismaël, le même jour, pour mener L5-1, `rh-socle`, les deux temps du pilote, puis L3 et L4 sans attendre une réponse à chaque question, avec un point court aux étapes clés. Elle nomme aussi deux sujets dont les recommandations sont à retenir sans lui : les règles d'usage de l'IA (DA-10) et la conception des rapports. Toute décision prise ainsi porte le statut « par délégation ». La charte ne change toujours que par une décision explicite d'Ismaël.

### 3.5 Ordre des travaux et conduite (décisions d'Ismaël du 22 décembre 2026, après-midi)

| Décision | Ce qu'elle change |
|---|---|
| **Maquettes faites par Claude**, avec le système de design Atelier et les écrans de référence ; plus de passage par Claude Design | remplace la règle « maquettes Claude Design » du plan UX/UI ([F-plan-ux-ui.md](../consolidation/F-plan-ux-ui.md)) ; Ismaël valide toujours une maquette avant le code (lecture retenue de sa consigne, qui ne le dit pas) |
| **Cible de charge du L4 : 10 personnes en même temps, 100 000 demandes par an et par application** | donne les seuils du banc de charge, attendus jusque-là |

### DA-24 — Le pilote passe après le produit fini
- **Statut :** **décidée par Ismaël le 22 déc. 2026** pour le principe : laisser le pilote de côté, terminer le produit, faire en parallèle ce qui peut l'être, puis piloter avec un produit fini. Les modalités ci-dessous sont retenues par délégation (section 3.4).
- **Contexte :** Ismaël relève que le pilote n'a pas de sens sans outil centralisé, et précise qu'il parle du **Studio Web centralisé** (L7), pas du portail des applications (L10).
- **Conséquences :**
  - le L2 passe après L3, L4, L5 et les compléments retenus du L6 (courriels, délégation et intérim, actions sur plusieurs lignes) ;
  - ce qui attendait un retour du pilote pour être réalisé avance sur les projets fictifs du dépôt : code de DA-23, étapes 2 et 3 de DA-19, L5-2 et L5-3 de DA-18 ;
  - restent après le pilote : contexte de travail (D-H2), interface d'entités (22), dimensions du cloisonnement (DA-04) ; la confrontation au réel de DA-22 suit le pilote ;
  - le studio doit devenir utilisable sans IA ;
  - **le L7 passe avant le pilote** : conception lancée tout de suite, réalisation des étapes 1 et 2 avant le pilote (découpage retenu par délégation), étapes 3 et 4 après. Cela avance le calendrier de DA-06 sans rien changer à ses choix ;
  - le portail reste au L10.
- **Compromis accepté :** les retours d'un analyste arrivent plus tard, sur un produit plus gros à corriger.
- **Principes :** P-04, P-07, P-20 (les chantiers sans besoin constaté restent en attente) ; aucun principe modifié.

## 4. Décisions de la mission (validées le 15 décembre 2026, avec amendements)

Chaque fiche : contexte, options, recommandation, conséquences, principes. Les décisions **DA-02, DA-04, DA-06 et DA-13** engagent fortement l'avenir.

### DA-01 — Identité stable de chaque application
- **Statut :** validée le 15 déc. 2026, amendée : `name` identifiant logique immuable, espace d'unicité = installation de gouvernance, copie devenant nouvelle application = nouveau `name`, identifiant / révision / instance / environnement distingués ; contrôle d'immuabilité contre la version précédente au chantier 8 ([l'arbitrage du 15 décembre](arbitrage-revue-registre.md)).
- **Contexte :** GOV-01, INT-01, OPS-01, DEL-05 supposent qu'une application soit désignée de la même façon dans le bon, les journaux, les catalogues et les inventaires.
- **Options :** (a) le `name` de `app.json`, déjà unique et utilisé comme audience OIDC et clé des verrous ; (b) un identifiant opaque en plus.
- **Recommandation :** (a), sans rien ajouter au schéma ; écrire la règle « le `name` d'une application ne change pas » et la faire vérifier par le validateur au moment du chantier 8.
- **Principes :** P-08, P-17. **Coût :** nul aujourd'hui.

### DA-02 — Versionner la trace des renommages dans le projet
- **Statut :** validée le 15 déc. 2026 : (a), seulement les changements publiés, une seule source de vérité après lecture transitoire, jamais de renommage deviné ([l'arbitrage du 15 décembre](arbitrage-revue-registre.md)).
- **Contexte :** la trace vit dans `<projet>/.defar/propositions/`, exclu par `.gitignore` ; un projet cloné, exporté ou modifié à la main la perd, et la migration suivante transforme un renommage en suppression plus ajout (`À DÉCIDER`). Contradiction avec P-04 (projet exportable, historisé) et P-18.
- **Options :** (a) un fichier `renames.json` (ou une rubrique du manifeste) écrit par l'outillage à la publication d'un brouillon, versionné avec le projet, lu par `src/fabrication/renommages.js` ; (b) garder `.defar/` et le versionner en entier (il contient aussi verrous, dépôts et brouillons) ; (c) ne rien changer et documenter.
- **Recommandation :** (a), conçu au chantier 8 (L3), avant la première mise à jour d'une application en service.
- **Conséquences :** un nouveau fichier du projet (schéma, validateur, renommage des renommages) ; compatibilité : lire aussi l'ancienne trace.
- **Principes :** P-04, P-18.

### DA-03 — Lier le bon de livraison à l'artefact
- **Statut :** validée le 15 déc. 2026, amendée : champs obligatoires pour une livraison de production selon un profil, bon final ou attestation détaché de l'artefact ([l'arbitrage du 15 décembre](arbitrage-revue-registre.md)).
- **Contexte :** le bon porte l'empreinte du modèle et la version de la fabrique, pas la version du socle (dépendance `SNAPSHOT`), ni celle du client, ni le digest de l'image. P-17 exige qu'une livraison soit identifiable et reproductible.
- **Options :** (a) champs facultatifs ajoutés à `defar-bon/1` (`socle`, `client`, `artefacts[]` avec digest) et un manifeste de livraison séparé ; (b) un format `defar-bon/2`.
- **Recommandation :** (a), compatible ; publier des versions du socle et du client (fin du `SNAPSHOT` pour une livraison de production).
- **Principes :** P-16, P-17. **Lot :** L4.

### DA-04 — Site, pays et dimensions du cloisonnement
- **Statut :** validée le 15 déc. 2026, amendée : un seul axe **pour le pilote**, pas un invariant de defar ; cible : intersection des contraintes, union des seules autorisations accordées, refus par défaut ; conception dédiée sur cas réel ([l'arbitrage du 15 décembre](arbitrage-revue-registre.md)).
- **Contexte :** SEC-05 demande des dimensions indépendantes (structure, site, pays, rattachements multiples). La décision 6 du pilote, validée, et la décision 3 du cloisonnement font du site un niveau de l'arbre, sur un seul axe.
- **Options :** (a) garder un seul axe, confronté au pilote ; ajouter une dimension seulement si un cas réel l'exige ; (b) concevoir dès maintenant des portées par attribut (ABAC ciblé).
- **Recommandation :** (a). Le noyau ne connaît ni « site » ni « pays » (`{ level }` est générique) : la porte reste ouverte sans coût. Si le pilote montre une structure à plusieurs sites ou un agent multi-sites, ouvrir une conception dédiée.
- **Principes :** P-13, P-20. **Lot :** L2.

### DA-05 — Journal probant des mutations
- **Statut :** validée le 15 déc. 2026 : niveau de preuve écrit (ajout seul applicatif, pas d'inviolabilité face à un administrateur de base), mutualisé avec le lot de reprise ([l'arbitrage du 15 décembre](arbitrage-revue-registre.md)). Conçu le 22 déc. 2026 : DA-33.
- **Contexte :** SEC-04 ; aujourd'hui `_audit` (dernier auteur), historique du cycle de vie, journal des paramètres.
- **Options :** (a) une table en ajout seul écrite dans la transaction de la mutation, attributs journalisés choisis par le modèle, refus journalisés hors transaction ; (b) déléguer à la base (journalisation PostgreSQL) ; (c) événements vers un système externe.
- **Recommandation :** concevoir (a) au L4 pour les opérations critiques du pilote, avec la conservation du chantier 23. Ne pas confondre avec la télémétrie.
- **Principes :** P-15, P-13.

### DA-33 — Journal des modifications et rôle exercé
- **Statut :** **par délégation le 22 déc. 2026** (décisions J1 à J9 de [conception-journal-probant.md](../conception-journal-probant.md)). Étapes 1 à 3 réalisées le même jour : rôle exercé dans l'historique, journal des modifications dans les deux moteurs. Maquette UX-J validée par Ismaël le 24 déc. 2026, écrans réalisés, et `rh-socle` 1.7.0 suit `Agent` et `Structure`. Ismaël peut revenir sur chacune (section 9 de la conception).
- **Contexte :** suite de DA-05 et de D-H4 (DA-17). L'historique dit les actes, pas les valeurs changées ni le rôle exercé.
- **Options :** (a) un journal par objet, activé par `behaviors.history`, déjà au schéma ; (b) tout suivre d'office ; (c) la journalisation de PostgreSQL.
- **Recommandation et raison :** (a). (b) garderait des données personnelles sans raison ; (c) ne connaît ni la personne ni son rôle.
- **Autres choix :** valeurs avant et après des seuls attributs changés ; certaines valeurs jamais copiées ; lecture par un droit à part ; rôles exercés en liste, dans l'historique et le journal ; refus au journal technique ; export inscrit en base.
- **Conséquences :** capacité `changes/1`, une table du système, deux routes, une propriété et un droit facultatifs ; seul `rh-socle` 1.7.0 change les modèles existants, qui requièrent `changes/1`.
- **Principes :** P-13, P-14, P-15, P-18, P-20 ; aucun n'est modifié.
- **Preuves attendues :** section 7 de la conception ; maquette validée avant les écrans.

### DA-06 — Chemin vers le Studio Web
- **Statut :** validée le 15 déc. 2026, amendée : stratégie de migration, pas obligation de garder la pile ; serveur local jamais exposé tel quel ; un seul écrivain par projet au départ ; pas d'édition simultanée promise ([l'arbitrage du 15 décembre](arbitrage-revue-registre.md)).
- **Contexte :** UX-04 à UX-08 ; le studio est un serveur Node local (`127.0.0.1`, jeton par lancement), un projet, un brouillon.
- **Options :** (a) faire évoluer ce serveur (OIDC, espaces par projet, Git géré côté serveur, isolation des aperçus et de l'assistant) ; (b) réécrire un studio sur la pile de production ; (c) un studio local distribué sans installation (application de bureau).
- **Recommandation :** (a). Le client en modules ES, l'API découpée et le verrou d'écriture existent déjà ; la réécriture dupliquerait le moteur (contraire à P-20).
- **Conséquences :** sécurité d'un service partagé (P0) ; modèle de comptes et de droits sur les projets (question ouverte 6 de `docs/studio.md`).
- **Principes :** P-04, P-07, P-11, P-14. **Lot :** L7, conception après L4.

### DA-07 — CI d'une cible en pause
- **Statut :** validée (appliquée en L0) ; ligne de statut « non qualifiée, NU1903 » ajoutée ([l'arbitrage du 15 décembre](arbitrage-revue-registre.md)).
- **Contexte :** le job `dotnet-react` échoue (NU1903, dépendance vulnérable) alors que la cible est en pause.
- **Options :** (a) déclencher ce job seulement à la main ou quand `cibles/dotnet-react/` change ; (b) mettre à jour la dépendance (touche une cible en pause) ; (c) laisser rouge.
- **Recommandation :** (a), avec une ligne dans `docs/cibles/seconde-cible.md` ; (b) à la reprise de la cible.
- **Principes :** P-16 (un rouge permanent masque un vrai échec). **Lot :** L0.
- **Statut :** appliquée le 15 décembre 2026 dans le lot L0, choisi par Ismaël comme premier lot : job déplacé dans `.github/workflows/ci-dotnet-react.yml`, déclenché à la main ou par un changement de `cibles/dotnet-react/`. Réversible : remettre le job dans `ci.yml`.

### DA-08 — Base des contrats publics
- **Statut :** validée le 15 déc. 2026 avec les invariants de la revue ([l'arbitrage du 15 décembre](arbitrage-revue-registre.md)).
- **Contexte :** INT-01, INT-07.
- **Recommandation :** partir de `/api/external/v{n}` et de l'OpenAPI existants ; pas de nouveau format avant L9.
- **Principes :** P-10, P-20.

### DA-09 — Observabilité
- **Statut :** validée le 15 déc. 2026, amendée : socle minimal en L4 (identité, versions, corrélation, journaux structurés), sans secret ni donnée métier brute ([l'arbitrage du 15 décembre](arbitrage-revue-registre.md)).
- **Recommandation :** Micrometer et OpenTelemetry (déjà disponibles avec Spring Boot) quand le chantier 12 viendra ; dès L4, seulement la version du modèle, du socle et de l'application dans la santé et les journaux.
- **Principes :** P-15, P-20.

### DA-10 — Politique minimale d'usage de l'IA
- **Statut :** validée le 15 déc. 2026, amendée : **préalable bloquant** au temps 2 du pilote et à toute donnée réelle ([l'arbitrage du 15 décembre](arbitrage-revue-registre.md)).
- **Contexte :** le second pilote porte un besoin réel (dépôt privé) ; IA-02 est P0 dès que l'IA touche des données institutionnelles.
- **Recommandation :** une page courte avant le temps 2 : quelles données peuvent aller au fournisseur (modèle, pas de données de production), fournisseur et contrat utilisés, ce qui est conservé, qui peut lancer l'assistant. Le reste d'IA-02 à IA-04 au L11.
- **Principes :** P-05, P-06, P-15.
- **Suite (22 déc. 2026), par délégation d'Ismaël :** la page est écrite, [`usage-ia.md`](../usage-ia.md). Anthropic est le seul fournisseur activé ; le modèle réel d'un projet demande un compte commercial et l'accord écrit de la structure propriétaire ; aucune donnée de production, personne réelle ni secret, quel que soit le compte ; l'analyste et le porteur nommés au journal lancent l'assistant. Options écartées : un compte personnel pour un projet réel (entraînement selon un réglage, conditions grand public) ; attendre un second fournisseur qualifié (le pilote n'en a pas besoin). Limite : règles d'usage, defar ne détecte pas une donnée interdite. Le temps 2 reste bloqué tant que la liste de la section 5 n'est pas cochée pour le projet.

### DA-11 — Livraison des événements
- **Statut :** validée le 15 déc. 2026, amendée : décrire la garantie telle que le code la donne ; « au moins une fois » seulement après les tests de panne (L4) ([l'arbitrage du 15 décembre](arbitrage-revue-registre.md)). **Tests de panne réalisés le 22 déc. 2026** : la garantie de `docs/execution.md`, « Événements », est qualifiée pour `spring-react`.
- **Recommandation :** constater que `defar_evenement` est une boîte d'envoi transactionnelle et l'écrire (au moins une fois, ordre par enregistrement, profondeur bornée) ; aucun broker.
- **Principes :** P-11, P-20.

### DA-12 — Fournisseurs d'IA
- **Statut :** validée le 15 déc. 2026, **amendée par Ismaël** : la cible est une offre de connecteurs prêts à configurer (OpenRouter, Anthropic, OpenAI, Gemini, API compatible OpenAI), livrés connecteur par connecteur et chacun qualifié sur le corpus des opérations typées ; disponible ne veut pas dire activé ; catalogue, budgets et profils en L11 ([l'arbitrage du 15 décembre](arbitrage-revue-registre.md)).
- **Contexte :** IA-04 propose cinq connecteurs, un catalogue dynamique et des profils.
- **Recommandation :** garder l'interface des moteurs ; ajouter un adaptateur « compatible OpenAI » seulement sur besoin réel, qualifié sur le corpus des opérations typées et leurs refus. Pas de catalogue dynamique avant le Studio Web partagé.
- **Principes :** P-06, P-20.

### DA-13 — Revue des décisions prises par délégation
- **Statut :** validée le 15 déc. 2026 ; lignes de la section 3.2 traitées par la synthèse adoptée ([l'arbitrage du 15 décembre](arbitrage-revue-registre.md)).
- **Contexte :** voir 3.2. P-05 et P-14 : une décision engageante est humaine et explicite.
- **Recommandation :** Ismaël confirme ou amende chaque ligne ; à l'avenir, une conception retenue par délégation n'est réalisée qu'après une relecture, sauf urgence notée.

### DA-14 — Exigence d'assurance sur une transition (SEC-07)
- **Statut :** validée le 15 déc. 2026, amendée : exigence abstraite sur une opération sensible (pas seulement une transition), point d'extension conceptuel seulement ([l'arbitrage du 15 décembre](arbitrage-revue-registre.md)).
- **Recommandation :** ne rien concevoir avant une exigence métier ; noter qu'elle prendrait la forme d'une exigence d'assurance sur une transition, vérifiée côté serveur avec l'IAM (RFC 9470), jamais d'un code saisi dans l'application.

## 4 bis. Décisions UX du runtime

### DA-15 — Suivi d'un dossier : situation, circuit et historique distincts
- **Statut :** décision UX validée le 21 déc. 2026 (trois composants, pas de fusion du circuit et de l'historique) ; décisions complémentaires D-S1 à D-S6 **validées par Ismaël le 21 déc. 2026** ([conception-suivi-approbations.md](../design/ux-rt/conception-suivi-approbations.md), section 9) :
  - D-S1 : la situation est toujours en tête de fiche, dans tous les conteneurs, et ne porte pas l'action d'accent ;
  - D-S2 : le circuit ne figure jamais dans l'historique, l'historique ne contient jamais d'étape à venir ;
  - D-S3 : « n sur N » seulement pour un circuit linéaire sans condition en suspens ;
  - D-S4 : historique par pas de 20, sans défilement infini, du plus récent au plus ancien ;
  - D-S5 : refus définitif et retour pour correction se distinguent par l'état cible de `onReject`, sans propriété nouvelle ;
  - D-S6 : les ajouts au contrat (E1 à E9) sont additifs et passent chacun par la référence avant `spring-react` ; ordre conseillé : E3, E5, E6.
- **Contexte :** la fiche d'un enregistrement à cycle de vie mêlait un panneau d'approbation (`Steps`) et un historique repliable ; le circuit contient du futur, l'historique est un constat en ajout seul (décisions 1 et 2 de `conception-documents.md`).
- **Options :** (a) un seul fil chronologique avec les étapes à venir ; (b) circuit et historique fusionnés en onglets ; (c) trois composants : situation propre à la personne, circuit (passé, présent, futur), historique (passé seul).
- **Recommandation et raison :** (c), retenue. Le journal reste probant, le futur reste lisible, la situation dit à chacun ce qu'on attend de lui.
- **Conséquences :** aucune notion nouvelle au métamodèle ; ajouts additifs au contrat (E1 à E9 de la conception : plusieurs circuits, échéance, raison d'une étape ignorée, tour, ordre et filtre de `_history`, relances et escalades, version décidée) ; modifications de champs à l'historique par DA-05 ; délégation au chantier 20 ; la décision 2 (pas de droit propre à l'historique) est gardée (contradiction C2).
- **Principes :** client sans règle métier (le serveur dit qui décide) ; accessibilité (état jamais à la couleur seule) ; grille EXT-02 : mécanismes existants suffisants (question 1), quorum « k parmi n » écarté faute de besoin récurrent (question 2).
- **Preuves attendues :** maquette UX-RT étape 6 (quinze cas, 26 captures) ; au lot UX, tests de bout en bout du client sur `suivi-achats` et `epreuve-documents` ; chaque ajout au contrat avec ses vecteurs et sa famille de contrôles.
- **Suite (21 déc. 2026) :** E3, E5 et E6 servis par la référence et `spring-react` ([conception-suivi-contrat.md](../conception-suivi-contrat.md), validée et réalisée le même jour) : `dueAt` et `late` d'une étape attendue, `run` et `round` d'un circuit, `order` et `kind` de `_history` ; famille `historique` étendue. Restent E1, E2, E4, E7 à E9 et les composants du client.

### DA-16 — Thème d'organisation distinct du thème standard
- **Statut :** **validée par Ismaël le 21 déc. 2026**, décisions V1 à V5 et points P1, P2 ([conception-theme-bceao.md](../design/ux-rt/conception-theme-bceao.md), sections 2, 3 et 8) :
  - V1 : la palette actuelle est retenue pour le thème BCEAO (avec les deux ajustements d'accessibilité) ; elle n'est pas présentée comme la charte officielle certifiée ;
  - V2 : les thèmes sont définis par l'organisation, qui en désigne un par défaut ; chaque application peut avoir un thème différent, pris parmi ceux de l'organisation, sinon elle reçoit le thème par défaut ;
  - P1 : l'application ne porte que le nom de son thème (`designSystem.theme`) ; les valeurs restent chez l'organisation ; un nom inconnu au démarrage donne le thème par défaut et une remarque à l'exploitant, jamais un échec ;
  - P2 : un thème qui fixe une marque l'emporte sur `designSystem.primaryColor`, relevé par le validateur ; le thème standard laisse le projet choisir son accent ;
  - V3 : attention en orangé brûlé #B54708 dans le thème BCEAO, distinct de la marque (1,61:1) et conforme partout ;
  - V4 : propriété facultative `entete` d'un écran `form` ou `detail`, à concevoir au métamodèle (grille EXT-02 en section 5 de la conception) ;
  - V5 : logo neutre tant qu'aucun logo autorisé n'est fourni, jamais redessiné ; un logo reçu passe par `designSystem.logo`.
- **Contexte :** une organisation (BCEAO) veut ses couleurs dans les applications fabriquées, sans les imposer au cœur ni aux autres organisations ; seule une palette de travail non officielle est disponible, aucun logo autorisé.
- **Options :** (a) couleurs dans `app.json` de chaque projet ; (b) thème d'organisation fixé par l'exploitant, au-dessus des jetons standard ; (c) thème codé dans le client.
- **Recommandation et raison :** (b), précisée par V2 : thèmes définis par l'organisation, un thème par défaut, choix possible d'un thème par application. Les valeurs des thèmes restent hors du modèle ; les jetons minimaux du projet (décision 10 des documents) ne changent pas.
- **Conséquences :** lecture d'un thème d'exploitation par le socle, servi par `/api/meta/public` ; contrastes vérifiés (deux ajustements de la palette de travail) ; aucune bibliothèque nouvelle ; logo neutre tant qu'aucun asset n'est autorisé.
- **Principes :** modèle indépendant de la cible et de l'exploitation ; accessibilité (WCAG 2.2 AA, état jamais à la couleur seule) ; grille EXT-02 : mécanisme existant examiné (jetons du thème, décision 10), insuffisant pour un niveau organisation.
- **Réalisée le 22 déc. 2026**, choix dans le studio compris ([conception](../conception-themes-organisation.md)) : fichier `defar-themes/1` nommé par `DEFAR_THEMES`, commande `npm run themes` pour les contrastes ; V4 est réalisée par DA-34.
- **Preuves attendues :** maquette UX-RT étape 7 (comparaison à composition identique, 21 captures) ; au lot, contrôle des contrastes en CI sur les deux thèmes.

### DA-17 — Habilitations contextualisées et expérience multi-rôles
- **Statut :** **validée par Ismaël le 22 déc. 2026**, décisions D-H1 à D-H7 ([analyse-habilitations-multi-roles.md](../design/ux-rt/analyse-habilitations-multi-roles.md), section 9) :
  - D-H1 : pas de changement de profil ; les rôles d'une personne restent actifs ensemble, chacun dans sa portée ;
  - D-H2 : le contexte de travail est un filtre de navigation, jamais une frontière de sécurité ; réalisation après le temps 1 du pilote ;
  - D-H3 : « Mes tâches » montre la structure du dossier et l'échéance **quand l'étape en déclare une** ; l'échéance reste facultative (précision d'Ismaël) ; libellé « Étape qui vous attend », jamais « Vous intervenez comme » ;
  - D-H4 : le rôle exercé entre dans l'historique, conçu avec le journal probant (DA-05, L4) ; plusieurs rôles pouvant permettre un même acte, on note une liste ;
  - D-H5 : une option de circuit qui écarte des approbateurs la personne désignée par un champ (le bénéficiaire) est à concevoir maintenant ; le cumul de deux étapes par une même personne attend le pilote ;
  - D-H6 : DA-04 maintenue, ni rattachements multiples ni affectations rôle × structure sans cas réel du pilote ;
  - D-H7 : délégation et intérim restent au chantier 20 (rang 12) ; la place de « pour le compte de » est réservée dans les maquettes seulement, sans champ au contrat.
- **Contexte :** une même personne exerce plusieurs responsabilités dans des périmètres différents ; il fallait dire ce que defar couvre déjà, et comment le montrer.
- **Options :** (a) un profil actif à choisir ; (b) les rôles actifs ensemble et un contexte de travail qui filtre l'affichage ; (c) des affectations rôle × structure.
- **Recommandation et raison :** (b). Le serveur calcule déjà les droits fiche par fiche ; un profil doublerait `scope` et `for` ; (c) n'est demandée par aucun cas réel.
- **Conséquences :** aucun changement du modèle ni du code par cette décision. À venir, chacun avec sa conception : la structure d'une tâche (ajout additif au contrat) et l'option de circuit de D-H5 (`business-lifecycle`), sans effet sur les circuits existants. « Mes tâches » étant paginée par le serveur, le filtre de contexte de D-H2 y demandera un paramètre du serveur.
- **Suite du 22 déc. 2026 :** l'option de D-H5 est conçue, validée par Ismaël (questions Q1 à Q4) et réalisée dans la référence, `spring-react` et le studio : `excludeApprovers` d'un circuit, `business-lifecycle` 2.6.0, capacité `excludedApprovers/1` ([conception-exclusion-approbateurs.md](../conception-exclusion-approbateurs.md)). Le même document porte le refus, par le validateur, des filtres qu'une base ne sait pas exécuter (`filtre-non-traduisible`, `champ-sans-personne`).
- **Suite du 22 déc. 2026 (D-H3) :** `GET /api/tasks` sert la structure d'une demande cloisonnée, avec les droits de la fiche ([conception-structure-des-taches.md](../conception-structure-des-taches.md)), dans la référence et `spring-react` ; l'écran « Mes tâches » suit, avec **une colonne « Structure »**, présentation choisie par Ismaël sur maquette le même jour.
- **Limite constatée :** un filtre de rôle `currentUser` sur une relation plusieurs-plusieurs (comité saisi comme liste de membres) était accepté par le validateur mais ne montrait rien dans la référence. Un comité s'exprime aujourd'hui par un rôle applicatif. **Levée le 22 déc. 2026 :** le validateur refuse désormais ce filtre (`filtre-non-traduisible`), voir la suite ci-dessus.
- **Principes :** P-13, P-14, P-15, P-20 ; grille EXT-02 : mécanismes existants suffisants pour D-H1, D-H2 et D-H6 (question 1).
- **Preuves :** essais du 22 déc. 2026 sur le moteur de référence (section 10 de l'analyse) ; attendues : vecteurs ou scénarios et famille de contrôles pour chaque ajout.

### DA-18 — Écrans des applications : choix techniques du lot L5-1
- **Statut :** **validée par Ismaël le 22 déc. 2026** (DT-1 à DT-11 de [runtime-ux-analyse.md](../design/runtime-ux-analyse.md), et lancement du lot L5-1) :
  - DT-1 : Ant Design 6 est gardé, réglé par ses jetons ;
  - DT-2 : les listes utilisent son `Table` ;
  - DT-3 : filtres, tri, page et fiche ouverte vivent dans l'adresse ; la recherche libre reste dans l'état de l'historique, aucune saisie libre n'entre dans l'adresse ;
  - DT-4 : `views` et `open` attendent le lot L5-2 et une fiche EXT-02 ; au lot L5-1, la fiche s'ouvre à côté quand une ligne mène à un écran `form` de la même entité ;
  - DT-5 : préférences d'affichage dans le navigateur, par application et utilisateur, jamais une valeur de donnée ;
  - DT-6 : `selectable` reste réservé au maître-détail ;
  - DT-7 : icônes `@ant-design/icons` ;
  - DT-8 : Inter embarquée (OFL) par défaut, `designSystem.font` prioritaire ;
  - DT-9 : la galerie est une page interne, en développement seulement ;
  - DT-10 : `@axe-core/playwright` en dépendance de développement ;
  - DT-11 : opérateurs de filtre par type, limités à ce que le serveur traduit en requête ; pas de « commence par ».
- **Contexte :** les écrans actuels fonctionnent mais sont datés ; la maquette UX-RT est validée (PR #4) et de vrais utilisateurs arrivent au temps 1 du pilote.
- **Options :** (a) réécrire le client sur une autre bibliothèque ; (b) mieux dessiner le client générique existant ; (c) attendre l'après-pilote.
- **Recommandation et raison :** (b) : un seul client, aucun changement du modèle ni du contrat, les scénarios existants servent de preuve.
- **Conséquences :** réalisé le 22 déc. 2026 dans `clients/web` ([client-web.md](../client-web.md), « Listes » et « Fiche à côté de la liste »). Toute application fabriquée en profite à sa prochaine fabrication. Écart assumé : le menu d'une ligne ne montre que les transitions permises ; celles que leur condition empêche se lisent dans la fiche, avec leur motif.
- **Principes :** modèle indépendant de la cible ; droits calculés par le serveur ; accessibilité (WCAG 2.2 AA) ; EXT-02 : mécanismes existants suffisants pour ce lot.
- **Preuves :** scénarios de `gestion-salles`, `suivi-achats` et `conges` rejoués à l'écran sans changement de modèle, `e2e/listes.spec.ts`, `e2e/galerie.spec.ts`, axe dans les deux thèmes, captures `l5-1-*` de [captures/client-web](../captures/client-web/).

### DA-29 — Vues d'une liste et mode d'ouverture d'une fiche
- **Statut :** **par délégation le 22 déc. 2026** (carte blanche rappelée par Ismaël le même jour ; [conception-vues-et-ouverture.md](../conception-vues-et-ouverture.md)). **Réalisée le même jour** dans le modèle, les applications et le studio. Ismaël peut y revenir.
- **Contexte :** suite de DT-4 (DA-18), qui renvoyait `views` et `open` au lot L5-2 et à une fiche EXT-02. L'analyste écrit aujourd'hui un écran par usage d'une même liste, et ne peut pas proposer où s'ouvre une fiche.
- **Options :** (a) deux attributs facultatifs sur `table` et `list` ; (b) un écran par usage, comme aujourd'hui ; (c) attendre les vues enregistrées par l'utilisateur (L5-3).
- **Recommandation et raison :** (a). (b) répète colonnes, droits et boutons, et perd la recherche en changeant d'écran ; (c) répond à un autre besoin, celui d'une personne et non du métier.
- **Conséquences :** aucun changement du contrat d'API ni des serveurs, aucun modèle à migrer. Une vue restreint l'affichage et ne donne ni ne retire aucun droit. Le choix de l'utilisateur l'emporte sur `open`. Réalisation après l'export Excel et les colonnes de la liste, qui touchent les mêmes fichiers.
- **Principes :** P-02, P-03, P-13 ; aucun n'est modifié ; grille EXT-02 en section 4 de la conception.
- **Preuves attendues :** exemples valides et invalides, renommage d'une règle citée par une vue, scénario qui désigne une vue, parcours du client.

### DA-19 — Rapports : le tableau d'un écran est le rapport
- **Statut :** **par délégation le 22 déc. 2026** (section 3.4 ; décisions R1 à R9 de [conception-rapports.md](../conception-rapports.md)). **Étapes 1 (export, R1 à R5), 2 (délais par étape, R6) et 3 (lignes répétées, R7) réalisées le 22 déc. 2026** (sections 11 à 13 de la conception). Ismaël peut revenir sur chacune (section 10 de la conception) :
  - R1 à R5 : export Excel ou CSV fait par le serveur, depuis une liste ou une synthèse déjà dessinée, avec les droits et les filtres de l'écran ; 20 000 lignes au plus, refus au-delà, jamais un fichier coupé ; aucune formule ; écrivain fait maison, moteurs comparés sur les valeurs ;
  - R6 : délais par étape par un tableau agrégé sur les étapes décidées, jamais par personne en première version ;
  - R7 : lignes répétées d'un gabarit en nombre fixe, composition bornée à la saisie par `maxItems` ;
  - R8 : rapport périodique différé ; principe fixé : fichier dans une entité du module, contenu calculé pour un rôle nommé, jamais comme le système ;
  - R9 : document sans gabarit différé, gabarit `.docx` écarté.
- **Contexte :** troisième document du chantier 2 (décision 12 de `conception-documents.md`), fin du lot L1. Le pilote n'en dépend pas ; aucun utilisateur n'a encore demandé un rapport précis.
- **Options :** (a) un élément « rapport » au métamodèle ; (b) exporter les tableaux existants ; (c) un outil décisionnel externe.
- **Recommandation et raison :** (b) : l'écran porte déjà colonnes, filtre et droits ; (a) les redirait ; (c) relève du lot L10.
- **Conséquences :** l'export (étape 1) ne change aucun modèle existant et peut se faire pendant le pilote ; les étapes 2 et 3 attendent un cas du pilote.
- **Principes :** P-02, P-03, P-13, P-15, P-20 ; grille EXT-02 en section 9 de la conception.
- **Preuves attendues :** vecteurs `tableau.json`, famille de contrôles `exports` et ses mutants, scénarios d'export sur les deux moteurs.

## 4 ter. Catalogue

### DA-20 — `rh-socle` 1.6.0 : données du personnel et annuaire exporté en écriture
- **Statut :** par délégation (22 déc. 2026, feuille de route validée par Ismaël le même jour) ; le besoin est la décision 17 du second pilote, validée le 8 déc. 2026.
- **Contexte :** le temps 1 du pilote préremplit des formulaires avec la fonction, le poste, la date d'embauche et la prise de service, et doit faire entrer l'organigramme et les fiches dans l'annuaire.
- **Options :** (a) une entité propre au projet, comme `FicheAgent` de `guichet-epreuve` ; (b) des champs facultatifs sur `rh-socle:Agent`, et l'export en `write` ; (c) les mêmes champs, obligatoires.
- **Recommandation et raison :** (b) : une seule fiche par agent, reprise par fichier ou tenue à la main, et aucun projet existant rendu invalide.
- **Conséquences :** version mineure ; quatre colonnes facultatives à la prochaine mise à jour d'une base ; règle `myStructure` et deux écrans de fiche ajoutés ; les dates sont cachées au lecteur RH ; `dotnet-react`, en pause, devra implémenter `myStructure` à sa reprise.
- **Principes :** P-09, P-13, P-19 ; grille EXT-02 : aucun concept nouveau, mécanismes existants suffisants (question 1).
- **Preuves :** [conception-rh-socle-1-6.md](../conception-rh-socle-1-6.md), section 5.

### DA-21 — Temps 1 du pilote : répétition fictive et contrôle local de l'organigramme
- **Statut :** par délégation (22 déc. 2026), **amendée par DA-22** : le contrôle de l'organigramme et le dépôt privé ne sont plus des préalables ; le périmètre du pilote est validé depuis le 8 déc. 2026.
- **Contexte :** le temps 1 commence par vérifier l'organigramme réel, que seul Ismaël détient et qu'aucune IA ne doit lire (DA-10, niveau 3). Le dépôt privé, l'analyste et la structure qui valide ne sont pas encore désignés.
- **Options :** (a) attendre ; (b) recevoir un organigramme anonymisé ; (c) une commande jouée sur le poste d'Ismaël, qui ne rend que des nombres et des numéros de ligne, et une répétition fictive des trois formulaires.
- **Recommandation et raison :** (c) : la vérification se fait sans qu'aucune donnée sorte, et les défauts de la chaîne se découvrent avant l'arrivée de l'analyste.
- **Conséquences :** `scripts/verifier-annuaire.mjs`, `examples/pilote-formulaires` fabriqué en CI sur les deux cibles ; l'analyste part d'un projet vide, pour que la mesure du troisième formulaire garde son sens ; ni schéma, ni contrat, ni moteur modifiés. La famille de contrôles `exclusions` attend `404`, et non `403`, quand l'enregistrement n'est pas visible de la personne écartée.
- **Principes :** P-13, P-20 ; aucun concept nouveau (question 1 de la grille).
- **Preuves :** [pilote-temps-1.md](../pilote-temps-1.md), `tests/pilote-formulaires.test.js`, `tests/fabrication-exclusions.test.js`.

### DA-22 — Le pilote se fait sur du contenu fictif
- **Statut :** validée par Ismaël (22 déc. 2026) pour le principe, ses mots : pas de compte commercial, « basons nous sur des donnés fictifs ». Les modalités ci-dessous sont retenues par délégation.
- **Contexte :** le studio ne permet pas à un analyste de créer sans l'assistant un écran, le menu, un scénario ou une personne d'essai ; or le modèle réel d'un projet demande un compte commercial et l'accord écrit de sa structure (DA-10).
- **Options :** (a) compte commercial et accord ; (b) compléter le studio, puis travailler sans IA ; (c) le porteur écrit ces parties à la main ; (d) assistant avec un compte personnel, sur un contenu entièrement fictif.
- **Raison du choix :** (d) ne coûte rien, commence dès qu'un analyste est disponible et garde la mesure principale, F3 comparé à F1.
- **Conséquences :** les formulaires et circuits sont inventés, pas seulement les personnes ; Ismaël joue la structure qui valide ; ni organigramme réel ni dépôt privé au L2. Le pilote ne prouve plus que defar couvre un besoin réel : l'organigramme (DA-04), un formulaire confirmé par sa structure et la reprise du vrai annuaire passent au L4, bloquants avant tout utilisateur réel.
- **Principes :** P-13, P-20 ; aucun concept nouveau (question 1 de la grille).
- **Preuves :** [pilote-temps-1.md](../pilote-temps-1.md), sections 3 et 4 ; dossier [`pilote/`](../../pilote), `tests/pilote-formulaires.test.js`.

## 4 quater. Évolution en service

### DA-23 — Mise à jour d'une application en service
- **Statut :** **par délégation le 22 déc. 2026** (section 3.4 ; décisions M1 à M13 de [conception-mise-a-jour.md](../conception-mise-a-jour.md)) ; réalisation commencée le même jour, le pilote étant reporté par Ismaël après la fin du produit : M4 faite dans `spring-react`. Ismaël peut revenir sur chacune (section 11 de la conception).
- **Contexte :** lot L3, chantier 8 ; suite de DA-01 et DA-02, et de la décision 4 du second pilote, validée le 8 déc. 2026 (« les demandes en cours finissent sous l'ancienne version »). Un essai du 22 déc. 2026 montre qu'un circuit modifié fait valider une étape par la mauvaise personne sur `spring-react`, sans migration ni avertissement.
- **Options pour les circuits ouverts :** (a) ils finissent avec les étapes prévues à leur ouverture ; (b) ils sont fondus dans le nouveau circuit ; (c) ils recommencent ; (d) toute l'ancienne version de l'application reste à côté.
- **Recommandation et raison :** (a) par défaut, (c) sur décision explicite. (b) suppose que deux étapes se valent ; (d) double les écrans et les droits pour quelques semaines de demandes.
- **Autres choix :** modèle livré archivé dans le projet et `renames.json` versionné ; un plan unique, indépendant de la cible ; décisions de l'analyste dans une liste fermée, jamais du SQL ; répétition obligatoire sur une copie restaurée, dont le compte rendu ne donne que des nombres ; arrêt court, retour arrière par la sauvegarde.
- **Conséquences :** nouveaux fichiers du projet (`renames.json`, `releases/`), capacité `formerCircuits/1`, entrée d'historique `migrated` ; rien à activer, aucun modèle existant ne change. D'ici M7, une version qui change un circuit attend la fin des demandes ouvertes : l'application refuse de démarrer (M4).
- **Principes :** P-18, P-03, P-04, P-05, P-07, P-14, P-16, P-17 ; aucun n'est modifié ; grille EXT-02 en section 11 de la conception.
- **Preuves attendues :** section 10 de la conception (vecteurs du plan, quatre cas de circuit sur PostgreSQL, projet cloné, reprise après échec, montée de `rh-socle`).

## 4 quinquies. Studio

### DA-25 — Studio Web centralisé : une passerelle devant le studio actuel
- **Statut :** **par délégation le 22 déc. 2026** (décisions W1 à W10, S1 et S2 de [conception-studio-web.md](../conception-studio-web.md)), sans code. Le lot est avancé avant le pilote par Ismaël le même jour. Hébergement, assistant partagé et maquettes restent à lui (section 10 de la conception).
- **Contexte :** suite de DA-06. L'analyste doit concevoir depuis un navigateur, sur plusieurs projets, sans rien installer ; et le studio ne permet pas de créer sans l'IA un écran, le menu, un scénario ou une personne d'essai.
- **Options :** (a) une passerelle (connexion, droits, projets) devant le serveur actuel, un processus par projet ; (b) rendre le serveur actuel multi-projets de l'intérieur ; (c) réécrire sur la pile de production.
- **Recommandation et raison :** (a). Un essai avec trois projets montre que le serveur actuel s'y prête sans modification, et qu'un projet occupé ne ralentit pas les autres ; (b) mêlerait les données de tous dans un processus qui se bloque pendant les scénarios ; (c) est contraire à P-20.
- **Autres choix :** le studio a sa propre page de connexion et ses comptes, un fournisseur d'identité (Keycloak) restant une option (**choix d'Ismaël du 22 déc. 2026**) ; une personne à la fois écrit dans un projet ; publier crée une révision Git au nom de la personne ; un projet qui contient du code n'entre pas par l'import ; l'IA est éteinte tant qu'aucune clé n'est posée, et son usage partagé, avec 20 USD par mois au plus, est **validé par Ismaël le 22 déc. 2026** ([usage-ia.md](../usage-ia.md)) ; le studio est complété pour s'en passer avant d'être ouvert à un analyste.
- **Conséquences :** le mode local et le format des projets ne changent pas ; opérations typées à ajouter pour le menu, les scénarios et le jeu d'essai ; l'assistant partagé modifie [usage-ia.md](../usage-ia.md). Un processus par projet ne protège pas d'un code hostile : limite écrite.
- **Principes :** P-04, P-05, P-06, P-07, P-11, P-13, P-14, P-15, P-17, P-20 ; aucun n'est modifié ; grille EXT-02 : aucun concept nouveau au métamodèle.
- **Preuves attendues :** matrice des routes par droit, deux personnes et deux projets sans fuite, arrêt brutal sans perte, projet exporté puis rejoué en local, restauration jouée en CI.

### DA-26 — Le studio se suffit sans l'assistant, sauf pour créer un écran ou un scénario
- **Statut :** **par délégation le 22 déc. 2026** ; première moitié réalisée le même jour, seconde moitié par DA-28. Ismaël peut revenir dessus.
- **Contexte :** l'édition directe (chantier 13) laissait à l'assistant les modules, les capacités, le menu, le jeu d'essai, les écrans nouveaux et les scénarios ; sur un module sans rôle, le premier ne pouvait pas se créer. Sans IA, un projet vide ne menait à rien.
- **Options :** (a) des formulaires pour tout, d'un coup ; (b) d'abord ce qui n'est qu'une saisie, puis les écrans et les scénarios après une maquette ; (c) laisser l'assistant obligatoire.
- **Recommandation et raison :** (b). Créer un écran ou un scénario est un geste de conception, pas une fiche à remplir : la règle « maquette validée avant le code » s'y applique. (c) rend un projet dépendant d'une IA que les règles d'usage (`docs/usage-ia.md`) n'admettent pas toujours.
- **Choix associés :** deux pages (« Application », « Jeu d'essai ») plutôt que des gestes dispersés ; toute saisie reste une opération typée, gardée par l'empreinte de sa fiche et rangée au brouillon ; ce que livre le catalogue se lit seulement ; pas de dépôt de fichier d'essai dans ces formulaires.
- **Conséquences :** sept opérations typées de plus (`docs/edition.md`), trois sortes de fiches ; ni le modèle ni le contrat ne changent.
- **Preuves :** `tests/studio-application.test.js` part d'un projet sans module et finit sur une personne d'essai, sans anomalie ; brief [UX-S](../design/ux-s/README.md).

### DA-28 — Créer un écran et un scénario dans le studio, sans l'assistant
- **Statut :** **validée par Ismaël le 22 déc. 2026**, en deux temps : la disposition de la création d'un écran avec la maquette, puis la conception [`conception-ecrans-scenarios.md`](../conception-ecrans-scenarios.md) (sa section 12), le même jour. Réalisation en neuf étapes et deux livraisons ; les deux livraisons (écrans, puis scénarios ; étapes 1 à 9) réalisées le 22 déc. 2026.
- **Contexte :** l'analyste modifie déjà un écran par des formulaires, mais passe par l'assistant pour en créer un ou pour écrire un scénario ; brief UX-S et [maquette](../design/maquettes/UX-S/README.md).
- **Options :** (a) disposition A : objet, forme, titre et contenu sur une page, rendu à côté ; (b) disposition B : trois pas successifs.
- **Recommandation et raison :** (a) : le rendu change à chaque choix, l'analyste voit tout de suite ce qu'il obtient ; (b) le montre trop tard.
- **Numéro :** écrite DA-24 sur la branche de la maquette, renumérotée le même jour (DA-24 est prise par la feuille de route).
- **Autres choix validés :** les scénarios en vue du groupe « Modèle », la page Besoin gardant le lien avec les exigences ; deux composants nouveaux du système Atelier (rendu sélectionnable, étape de scénario) ; fond `surface-control` pour la ligne choisie d'une liste ; douze corrections à la maquette (R1 à R12) ; cinq opérations typées de scénario, ouvertes aussi à l'assistant avec signalement d'une attente modifiée ; gestes rares et situation de départ en lecture seule ; chantier mené tout de suite, avant d'ouvrir le Studio Web à un analyste.
- **Conséquences :** aucune sur le modèle, le contrat ni les cibles. Avant toute surface de scénario, le journal des saisies joint à l'assistant doit taire les scénarios tenus à l'écart.
- **Preuves attendues :** section 10 de la conception ; au moins le parcours de la maquette rejoué dans un navigateur, clavier et glisser-déposer compris.

## 4 sexies. Exploitation

### DA-27 — Installer, sauvegarder, superviser et livrer une application
- **Statut :** par délégation (22 déc. 2026), réalisée pour l'installation, la sauvegarde, la restauration, la supervision et la livraison d'une version.
- **Contexte :** OPS-02 et OPS-07 : compose jamais lancé, HTTPS non éprouvé, sauvegarde documentée mais jamais restaurée. Le premier essai réel a montré deux défauts : l'image livrée restait introuvable sous Docker 29, et l'application refusait de démarrer quand le fournisseur d'identité était arrêté.
- **Choix :**
  - HTTPS par un mandataire fourni (Caddy), facultatif : certificat de l'organisation par défaut, ACME ou interne sinon ; l'application n'est plus publiée que sur l'hôte lui-même ;
  - des scripts courts livrés avec l'application, plutôt qu'un outil de sauvegarde imposé ; chiffrement et copie hors du serveur restent à l'exploitant ;
  - restauration à côté puis échange, l'ancienne base gardée ; l'exercice suit le même chemin que la vraie restauration ;
  - fournisseur d'identité arrêté : l'application démarre et répond `503`, sans jamais accepter un jeton non vérifié.
  - supervision minimale (DA-09) par une commande qui rend un code de sortie, `etat.sh`, lisible par cron comme par tout outil ; chaque requête a une référence, de l'écran de la personne à la ligne de journal ; les journaux des requêtes ne disent ni la personne, ni ce qu'elle cherche, ni une valeur métier ;
  - livraison (DA-03) : un dossier qui se suffit, lié par un manifeste détaché `defar-livraison/1` ; la version publiée du socle et du client est leur version suivie du commit, sans dépôt Maven à tenir ; le bon `defar-bon/1` ne change pas ;
  - promotion manuelle : même livraison en recette et en production, approuvée sur son empreinte, installée après sauvegarde, avec retour en une commande ;
- **Options écartées :** publier le socle dans un registre Maven (un service et des accès de plus, pour un seul consommateur) ; signer par une clé (à décider avec l'organisation, L8) ; Prometheus et tableaux de bord dès maintenant (une seule application, pas encore d'équipe pour les regarder ; les métriques restent sur le port de gestion) ; archivage continu de PostgreSQL (perte réduite à quelques minutes, mais exploitation bien plus lourde ; à reprendre si une journée perdue n'est pas acceptable) ; terminer HTTPS dans l'application.
- **Conséquences :** `.env` et `local/` appartiennent à l'exploitant et survivent à une fabrication ; effacer un fichier déposé demanderait de revoir l'ordre de la sauvegarde ; un code d'erreur de plus au contrat (`identity-unavailable`). Aucun modèle ne change.
- **Principes :** P-16, P-17, P-20 ; aucun n'est modifié.
- **Preuves :** `cibles/spring-react/outils/essai-exploitation.mjs`, job « Exploitation » de la CI ; [cibles/spring-react.md](../cibles/spring-react.md), « Superviser » et « Sauvegarder et restaurer » ; [livraison.md](../livraison.md).

### DA-31 — Tenue en charge : cible, seuils et réglages de la base
- **Statut :** cible donnée par Ismaël le 22 déc. 2026 (10 personnes en même temps, 100 000 demandes par an et par application) ; seuils et corrections **par délégation** le même jour, réalisés ([tenue-en-charge.md](../tenue-en-charge.md)).
- **Contexte :** chantier 10, PERF-01 à PERF-05. Sur trois ans de demandes fictives, les compteurs, les tâches et les listes dépassaient les seuils.
- **Options :** (a) corriger les requêtes, ajouter des index et régler la connexion ; (b) un cache dans l'application ; (c) des tables de synthèse tenues à chaque écriture.
- **Recommandation et raison :** (a). Il suffit, et rien n'est recopié : (b) risque de mêler les droits de deux personnes et ment entre deux instances ; (c) a été essayé pour les approbateurs, sans gain mesurable.
- **Conséquences :** tables du système en version 10 (index seuls) ; `plan_cache_mode` et `random_page_cost` fixés par connexion ; contrat inchangé. Le banc se lance à la main, hors de l'intégration continue ; `TenueEnChargeTest` y garde le nombre de requêtes par page.
- **Limite connue :** la liste d'une personne qui a signé près de 150 000 demandes prend environ 0,6 s (p95), pour un seuil de 0,5 s.
- **Principes :** P-02, P-13, P-16, P-20 ; aucun n'est modifié.
- **Preuves attendues :** banc rejoué sur le serveur réel avant la première mise en service.

## 4 septies. Compléments (L6)

### DA-30 — Envoi des courriels : la copie d'une notification
- **Statut :** **par délégation le 22 déc. 2026** (décisions C1 à C9 de [conception-courriels.md](../conception-courriels.md)), réalisée le même jour (étapes 1 à 3). Ismaël peut revenir sur chacune (section 11 de la conception).
- **Contexte :** chantier 17, retenu dans le produit fini par DA-24. Le modèle déclare déjà le canal `email` ; aucun moteur n'envoyait.
- **Options :** (a) envoyer la notification existante par un second canal ; (b) une action `sendEmail` avec ses propres destinataires ; (c) un appel sortant vers l'API d'un fournisseur.
- **Recommandation et raison :** (a), en SMTP. Un seul endroit décide à qui l'on écrit, délégation comprise ; (b) ferait diverger deux listes ; (c) lierait l'application à un fournisseur.
- **Autres choix :** texte simple avec un lien, jamais de décision par courriel ; adresse lue sur la fiche à l'envoi ; contenu réductible à un simple avis pour toute l'application (`email.content`) ; abandon après 24 heures ; rien ne part sans serveur configuré.
- **Conséquences :** une table du système, deux routes ajoutées au contrat, une propriété facultative du modèle ; aucune capacité nouvelle. `emailDelivery`, prévue par `conception-capacites.md`, est abandonnée.
- **Principes :** P-03, P-09, P-11, P-13, P-14, P-15, P-16, P-20 ; aucun n'est modifié ; grille EXT-02 en section 12 de la conception.
- **Preuves attendues :** vecteurs communs, famille de contrôles `courriels` et ses trois mutants, essais contre un serveur SMTP local, parcours du courriel à la demande ouverte.

## 4 octies. Processus

### DA-32 — Remplacer un approbateur absent
- **Statut :** **par délégation le 22 déc. 2026** (décisions D1 à D14 de [conception-remplacements.md](../conception-remplacements.md)), réalisée le même jour (étapes 1 à 5). Ismaël peut revenir sur chacune (section 10 de la conception). Il a **validé la maquette [UX-I](../design/maquettes/UX-I/README.md) le 22 déc. 2026**, sans remarque.
- **Contexte :** chantier 20, retenu dans le produit fini (DA-24) ; suite de D-H7 (DA-17). `delegation` est accepté par le schéma d'un circuit sans être exécuté.
- **Options :** (a) prêter tous les rôles de la personne absente ; (b) ajouter le remplaçant à la liste figée des approbateurs ; (c) calculer à chaque requête qui remplace qui, pour les seules approbations.
- **Recommandation et raison :** (c). (a) donne bien plus que ce qui attend une décision ; (b) oblige à corriger les circuits ouverts au début, à la fin et à chaque arrêt.
- **Autres choix :** le remplaçant s'ajoute, il n'y a pas de chaîne ; une personne qui décide en remplacement ne décide qu'une étape par tour ; `by` reste la personne qui a décidé, `onBehalfOf` dit pour qui ; dates obligatoires, aucun motif enregistré ; un intérim long se fait en changeant le titulaire, pas par un remplacement.
- **Conséquences :** `business-lifecycle` 2.7.0, capacité `delegation/1`, une table du système, quatre routes, ajouts additifs au contrat ; aucun modèle existant ne change. `dotnet-react`, en pause, refusera ces modèles.
- **Principes :** P-13, P-14, P-15, P-20 ; aucun n'est modifié ; grille EXT-02 en section 10 de la conception.
- **Preuves :** essais du 22 déc. 2026 sur une copie jetable de la référence (section 8) ; attendues : section 11.

### DA-34 — En-tête déclaré d'une fiche
- **Statut :** principe **validé par Ismaël le 21 déc. 2026** (V4 de la [conception du thème](../design/ux-rt/conception-theme-bceao.md)), détail par délégation le 22 déc. 2026 ([conception](../conception-en-tete-de-fiche.md)), réalisée le même jour hors saisie dans le studio. Ismaël peut revenir dessus.
- **Contexte :** principal écart restant avec la maquette UX-RT, validée (`docs/design/ux-rt/comparaison-l5-2.md`) ; suite de DA-16, plan de la conception du thème, point 3.
- **Options :** (a) déduire les valeurs importantes de leur type ; (b) un composant de plus dans le contenu ; (c) une propriété `header` de l'écran `form`, écrite par l'analyste.
- **Recommandation et raison :** (c). (a) se trompe dès que l'objet a deux dates ; (b) sort du vocabulaire de wf.
- **Conséquences :** propriété facultative et de pur affichage ; ni le contrat, ni les serveurs, ni les droits ne changent.
- **Principes :** P-04, P-20 ; aucun n'est modifié.
- **Preuves :** `tests/en-tete.test.js`, tests et parcours du client web.

### DA-35 — Listes : filtre avancé, vues personnelles, regroupement
- **Statut :** **par délégation le 22 déc. 2026** ([conception](../conception-listes-avancees.md)), d'après la maquette UX-RT validée ; suite de DA-18 et DA-29. Fenêtre « Aller à » (Ctrl + K) : maquette UX-K **validée par Ismaël le 24 déc. 2026**.
- **Contexte :** lot L5-3 ; les filtres d'une liste ne se combinent que par « et », et se reposent à chaque visite.
- **Options :** (a) langage de requête saisi ; (b) groupes imbriqués sans limite ; (c) un groupe racine et un seul niveau de sous-groupes. Vues : (a) navigateur ; (b) serveur.
- **Recommandation et raison :** (c), qui se lit encore en une phrase ; vues dans le navigateur (DT-5), dites comme telles à la personne ; (b) viendra avec les vues partagées.
- **Conséquences :** client seulement ; ni le contrat, ni le modèle, ni les droits ne changent. Un texte saisi librement ne va jamais dans l'adresse.
- **Principes :** P-13, P-20 ; aucun n'est modifié.
- **Preuves :** tests et parcours du client web, axe compris.

### DA-36 — Agir sur plusieurs lignes à la fois
- **Statut :** **validée** le 24 déc. 2026 ([conception](../conception-actions-groupees.md), M1 à M10) : maquette [UX-M](../design/maquettes/UX-M/README.md) validée telle quelle par Ismaël ; réalisée le même jour.
- **Contexte :** chantier 21, retenu dans le produit fini (DA-24) ; écrans de la liste déjà montrés par la maquette UX-RT, validée.
- **Options :** quelles actions : (a) toutes d'office ; (b) celles que l'analyste déclare. Comment : (a) une route de lot, tout ou rien ; (b) une route de lot au résultat partiel ; (c) une requête par dossier.
- **Recommandation et raison :** (b), parce qu'approuver sans ouvrir chaque dossier est un choix de l'organisation ; (c), qui garde contrôles, transaction et historique dossier par dossier.
- **Conséquences :** propriété `bulk` d'une transition (`business-lifecycle` 2.8.0), additive au contrat ; aucune route ni aucun droit de plus ; 200 dossiers au plus.
- **Principes :** P-13, P-14, P-20 ; aucun n'est modifié.
- **Preuves attendues :** section 6 de la conception.

### DA-37 — Revue d'ensemble du studio
- **Statut :** **demandée par Ismaël le 26 déc. 2026** (analyser, recommander, appliquer, mettre en ligne) ; choix de détail **par délégation**, réalisée le même jour ([studio](../studio.md#revue-densemble-26-décembre-2026)).
- **Contexte :** écrans ajoutés chantier après chantier ; fonctions en double (maquettes, capacités), fonctionnalités sans entrée de menu, projet vide sans guide hors du Studio Web.
- **Options :** pour les maquettes : (a) les garder dans la barre ; (b) les retirer ; (c) les ranger avec les écrans. Pour le menu : (a) ajouter des entrées ; (b) le regrouper selon le travail.
- **Recommandation et raison :** (c), « Essayer » et l'aperçu « Vu par » couvrant la vérification, les maquettes servant encore à montrer ou à imprimer ; (b), qui suit l'ordre décrire, vérifier, changer, livrer.
- **Conséquences :** studio seulement ; ni le modèle, ni le contrat des applications, ni les droits ne changent ; aucune opération typée nouvelle.
- **Principes :** aucun n'est modifié.
- **Preuves :** tests du studio et du Studio Web, cibles du studio à l'échelle tenues.

### DA-38 — Fabriquer et télécharger une application depuis le Studio Web
- **Statut :** **demandée par Ismaël le 26 déc. 2026**, maquette UX-T **validée** le même jour ; choix de détail **par délégation**, réalisée ([conception](../conception-telechargement.md)).
- **Contexte :** livrer une application demandait un poste de développeur (Java, Maven, PostgreSQL) ; un membre d'un projet en ligne ne pouvait obtenir que le modèle.
- **Options :** (a) fabriquer dans le processus du studio ; (b) un service à part, sans réseau, qui échange des fichiers ; (c) un service extérieur d'intégration continue. Pour le fichier : la livraison de production, ou une version d'essai allégée.
- **Recommandation et raison :** (b) : la fabrique exécute l'application, elle ne doit atteindre ni les secrets ni les autres projets ; (c) sortirait les modèles du serveur. La livraison de production seule, pour qu'un fichier sans bon conforme ne circule jamais.
- **Conséquences :** une seconde image sur le serveur ; l'historique de la base de la version en service est gardé dans `releases/<version>/migrations/` ; dans un studio qui a une fabrique, « Préparer » et « Rouvrir » disparaissent, compris dans « Fabriquer ». Rien ne change dans le studio local ni dans les applications.
- **Principes :** aucun n'est modifié.
- **Preuves :** section 5 de la conception.

### DA-39 — Agents extérieurs dans le Studio Web, par MCP
- **Statut :** **demandée par Ismaël le 27 déc. 2026**, mise en ligne comprise ; choix de détail **par délégation**, réalisée ([conception](../conception-agents-mcp.md), G1 à G9). Créer un projet depuis l'agent (G10) : **demandé par Ismaël le 28 déc. 2026**. Élargit DA-10 et DA-12 pour le seul contenu fictif ou public.
- **Contexte :** l'assistant du studio demande une clé payée par le studio et n'admet qu'Anthropic ; chacun a déjà un agent (Claude, ChatGPT…).
- **Options :** (a) un connecteur par fournisseur dans le studio ; (b) un serveur MCP à lancer sur chaque poste ; (c) une adresse MCP dans le studio en ligne. Pour l'écriture : l'agent accepte, ou propose seulement.
- **Recommandation et raison :** (c), un standard commun à tous les agents, sans rien installer ni payer côté studio ; proposer seulement, pour que la relecture par une personne reste la règle.
- **Conséquences :** le studio devient serveur d'autorisation OAuth pour ces agents ; routes `/mcp`, `/oauth/*`, `/.well-known/oauth-*` et page `/agents` ; aucun changement du modèle, des applications ni du studio local.
- **Principes :** aucun n'est modifié.
- **Preuves :** section 7 de la conception.

### DA-40 — Studio refait en React, avec des schémas React Flow
- **Statut :** **demandée par Ismaël le 27 déc. 2026**, réalisation et mises en ligne comprises ; choix de détail **par délégation** ([conception](../refonte-studio-defar.md), R1 à R11). Lève l'exclusion du « diagramme d'états éditable » de l'édition directe. Le menu de DA-37 sera remplacé par celui de la section 4.7.
- **Contexte :** un client de 64 modules écrit du HTML en texte sur wf ; on s'y perd (formulaire avant le contenu, ajout jamais au même endroit, liens qui font quitter sa page) et ses schémas se regardent sans permettre d'agir.
- **Options :** (a) continuer sur wf ; (b) React avec Ant Design, comme les applications ; (c) React avec des composants Atelier propres au studio. Pour les schémas : (a) React Flow et Dagre ; (b) React Flow et ELK ; (c) BPMN.
- **Recommandation et raison :** (c), pour garder le design Atelier ; (a), assez pour des graphes de 40 blocs, plus léger et sans question de licence ; pas de BPMN, choix d'Ismaël.
- **Conséquences :** nouveau client `clients/studio/`, avec une étape de construction ; l'ancien reste servi jusqu'à la parité, puis il est retiré (lot S10). Ni le modèle, ni les opérations, ni les droits, ni les applications ne changent ; l'API reçoit les ajouts de la section 7.3. wf reste pour les maquettes et l'échange avec son éditeur.
- **Maquettes :** Ismaël lève la validation préalable (section 3.5) pour les lots S0 à S10 ; la galerie et les captures en tiennent lieu. Elle reste pour la section 6.2.
- **Principes :** aucun n'est modifié.
- **Preuves attendues :** table de parité entièrement verte, un test par ligne ; cinq parcours sans clic de plus qu'aujourd'hui ; cibles de la section 7.4.

### DA-41 — Agir depuis les schémas, et supprimer un état ou un cycle de vie
- **Statut :** **validée par Ismaël le 27 déc. 2026** (« Tout, suppressions comprises »), sur la maquette [UX-G](../design/maquettes/UX-G/README.md) ; réalisée le même jour.
- **Contexte :** dans les schémas des objets et des cycles, on créait et reliait, mais le reste passait par le panneau, et un état ou un cycle ne se supprimait nulle part.
- **Options :** (a) les gestes seuls ; (b) les gestes et les deux suppressions ; (c) ne rien changer.
- **Recommandation et raison :** (b) : la mise à jour d'une application en service sait déjà demander quoi faire des enregistrements d'un état ou d'un cycle retiré (`etat-retire`, `cycle-retire`).
- **Conséquences :** deux opérations typées de plus, `supprimerEtat` et `supprimerCycle`, avec confirmation dans le studio et signalement à la revue ; l'état de départ ne se supprime pas. Ni le métamodèle, ni les droits, ni les applications ne changent.
- **Principes :** aucun n'est modifié.
- **Preuves attendues :** `tests/edition-liste-fermee.test.js`, `clients/studio/e2e/gestes.spec.ts`.

### DA-42 — Composer un écran sur l'écran lui-même
- **Statut :** **validée par Ismaël le 28 déc. 2026** (« Tout coder »), sur la maquette [UX-EC](../design/maquettes/UX-EC/README.md) ; réalisée le même jour.
- **Contexte :** un écran se réglait à côté de son aperçu, bloc par bloc ; la place d'un champ se décidait dans un plan en liste, et rien ne montrait tous les écrans ni ce qui change d'une personne à l'autre.
- **Options :** (a) l'atelier seul ; (b) l'atelier, la galerie et la comparaison ; (c) en rester aux réglages.
- **Recommandation et raison :** (b) : les trois lisent le même rendu, déjà calculé pour l'aperçu.
- **Conséquences :** la galerie devient la première page des écrans ; deux routes de lecture de plus (`/api/ecrans/galerie`, `/api/ecrans/vignette`). Aucune opération, aucun droit, aucune notion de modèle ; les applications ne changent pas.
- **Principes :** aucun n'est modifié.
- **Preuves attendues :** `tests/agencement-ecran.test.js`, `tests/studio-galerie-ecrans.test.js`, `clients/studio/e2e/atelier.spec.ts`.

### DA-43 — Le besoin s'écrit, se range et se corrige en entier dans le studio
- **Statut :** réalisée le 28 déc. 2026, à la demande d'Ismaël (« analyse détaillée, allons le plus loin possible ») ; à revoir par lui avec la demande de fusion. La maquette [UX-BE](../design/maquettes/UX-BE/README.md) est validée par lui le même jour pour le texte en face des exigences et la matrice, réalisés ; l'option (c) n'est pas retenue. (DA-42 : l'atelier des écrans.)
- **Contexte :** une exigence ne se supprimait ni ne se déplaçait, le texte du besoin et celui d'une hypothèse ne se corrigeaient pas, et l'anomalie d'une hypothèse rejetée mais encore appliquée ne pouvait pas se lever dans le studio.
- **Options :** (a) la page seule ; (b) la page et les opérations qui manquent ; (c) changer aussi le format du besoin (thèmes, priorités, exemples).
- **Recommandation et raison :** (b) maintenant ; (c) se décide sur maquette, car le format du besoin est lu par le bon de livraison et par les projets existants.
- **Conséquences :** cinq opérations typées de plus (`supprimerExigence`, `deplacerExigence`, `modifierEnonce`, `modifierHypothese`, `supprimerHypothese`), offertes aussi à l'assistant ; `lierExigence` et `delierExigence` portent aussi sur une hypothèse. Une hypothèse tranchée garde son texte et ne s'efface pas. Ni le schéma, ni les droits, ni les applications ne changent. Un document Word déposé est lu en mémoire, jamais gardé.
- **Principes :** aucun n'est modifié.
- **Preuves attendues :** `tests/edition-liste-fermee.test.js`, `tests/suggestions-besoin.test.js`, `clients/studio/e2e/{besoin-outils,besoin-lire}.spec.ts`.

### DA-44 — Générer depuis un objet, et modèles de cycle de vie
- **Statut :** validée par Ismaël le 28 déc. 2026 (« Tout coder »), avec la maquette [UX-GO](../design/maquettes/UX-GO/README.md) ; réalisée. Décisions G1 à G8 de [`docs/conception-generer-depuis-un-objet.md`](../conception-generer-depuis-un-objet.md).
- **Contexte :** après avoir décrit un objet, il fallait créer un à un ses écrans, son cycle, son menu et ses droits, et réécrire le même circuit de validation d'un projet à l'autre.
- **Options :** (a) la génération seule ; (b) avec des modèles propres au projet ; (c) avec aussi ceux de l'organisation.
- **Recommandation et raison :** (c), choix d'Ismaël. Un modèle est **copié, jamais lié** : une application en service ne change pas sans qu'on le décide.
- **Conséquences :** un fichier facultatif de plus à la racine d'un projet (`lifecycle-templates.json`), absent du modèle résolu : aucune application ne change. Deux opérations typées (`enregistrerModeleCycle`, `supprimerModeleCycle`). Les modèles de l'organisation vivent hors des projets, écrits par les seuls administrateurs du Studio Web, sans brouillon ni relecture.
- **Principes :** aucun n'est modifié.
- **Preuves attendues :** `tests/generation-objet.test.js`, `tests/studio-generation.test.js`, `clients/studio/e2e/{generer,modeles-organisation}.spec.ts`.

### DA-45 — Choisir toute icône, et importer les siennes
- **Statut :** **validée par Ismaël le 28 déc. 2026** (« Tout coder »), sur la maquette [UX-IC](../design/maquettes/UX-IC/README.md) ; réalisée ensuite. (DA-44 : génération depuis un objet, autre chantier.)
- **Contexte :** le studio proposait 20 icônes au menu et 35 aux boutons, d'après leur nom ; deux d'entre elles n'avaient aucun dessin dans les applications.
- **Options :** (a) un sélecteur sur la bibliothèque seule ; (b) le sélecteur, l'import d'un SVG et les icônes du projet dans le modèle ; (c) en rester à une liste.
- **Recommandation et raison :** (b) : le modèle porte le dessin des seules icônes employées, donc les deux moteurs et le client n'ont plus de liste à tenir.
- **Conséquences :** `icons.json` et son schéma, rubrique `icons` du modèle résolu et de `/api/meta/app`, trois opérations réservées à l'analyste. Un SVG n'est jamais envoyé, gardé ni servi : ses formes sont recopiées dans une liste fermée, que le serveur rejuge. Certaines icônes des applications existantes changent un peu de dessin à leur prochaine version. Bibliothèque Tabler (MIT), committée.
- **Principes :** aucun n'est modifié.
- **Preuves attendues :** `tests/icones.test.js`, `clients/web/src/rendu/icones.test.tsx`, `clients/studio/e2e/icones.spec.ts`.

### DA-46 — Composer des règles avancées sans code
- **Statut :** **validée par Ismaël le 28 déc. 2026** (« Tout, avec les mots nouveaux »), sur la maquette [UX-RG](../design/maquettes/UX-RG/README.md). Réalisée le 29 déc. 2026 : composeur, essai et tableau de décision, puis les huit mots nouveaux dans les deux moteurs et le composeur.
- **Contexte :** la phrase guidée disait 13 des 99 règles à expression des exemples ; les autres ne se modifiaient que par l'assistant, et rien ne montrait ce que donne une règle.
- **Options :** (a) le composeur et l'essai seuls ; (b) les mêmes, et huit mots de plus dans le langage du modèle ; (c) aussi des réactions sur plusieurs enregistrements.
- **Recommandation et raison :** (b) : sept des onze parties codées à la main dans les exemples se disent alors sans développeur ; (c) demande sa propre conception.
- **Conséquences :** trois routes du studio qui n'écrivent rien (`/api/regles/vocabulaire`, `/essai`, `/scenario`) ; l'enregistrement passe par les opérations existantes. Les huit mots changent le métamodèle ([`conception-regles-avancees.md`](../conception-regles-avancees.md), section 6) ; `dotnet-react`, en pause, les refuse.
- **Principes :** aucun n'est modifié ; la bibliothèque d'opérateurs reste fermée.
- **Preuves attendues :** `tests/composeur-regle.test.js`, `tests/studio-essai-regle.test.js`, `clients/studio/e2e/composer-regle.spec.ts`, `tests/vecteurs/mesures.json` dans les deux moteurs, `examples/epreuve-regles` conforme sur les deux cibles, `clients/studio/e2e/composer-mots.spec.ts`.

### DA-47 — Appliquer d'office au brouillon, et annuler une proposition
- **Statut :** demandée par Ismaël le 29 déc. 2026 ; détail par délégation, à revoir par lui avec la demande de fusion. Décisions O1 à O8 de [`docs/conception-application-d-office.md`](../conception-application-d-office.md).
- **Contexte :** relire une à une des propositions sans risque freine le travail avec un agent, et une proposition acceptée ne se retirait qu'en perdant toute la suite.
- **Options :** (a) tout appliquer sans distinction ; (b) appliquer au brouillon, sauf une liste fermée ; (c) appliquer et publier.
- **Recommandation et raison :** (b). La personne donne l'autorisation, ce qui engage reste relu, et la publication aussi.
- **Conséquences :** ni le métamodèle, ni les applications ne changent. Un droit de plus pour un agent, un outil `annuler`, deux routes du studio. Une proposition publiée ne s'annule pas.
- **Principes :** P-05 est respecté, sans changement : l'autorisation est donnée d'avance par la personne, son périmètre est explicite et tracé, et les modifications engageantes attendent sa relecture. G3 de DA-39 est amendée.
- **Preuves attendues :** `tests/application-d-office.test.js`, `tests/studio-web-agents.test.js`, `clients/studio/e2e/office.spec.ts`.

### DA-48 — Décider des changements : une page, des questions, des blocs, des retouches
- **Statut :** **validée par Ismaël le 29 déc. 2026** (« Tout coder »), sur la maquette [UX-PR](../design/maquettes/UX-PR/README.md) ; réalisée ensuite. Décisions C1 à C8 de [`docs/conception-decider-des-changements.md`](../conception-decider-des-changements.md).
- **Contexte :** le trajet d'une demande ne se voyait nulle part, chaque ligne demandait un choix, « Garder » une suppression supprimait, et on ne pouvait pas demander une correction.
- **Options :** (a) en rester aux corrections de mots ; (b) la page unique, les questions et les blocs ; (c) avec aussi les retouches.
- **Recommandation et raison :** (c), choix d'Ismaël : la retouche évite de tout redire pour un détail.
- **Conséquences :** les changements ordinaires sont inclus d'avance, ce qui amende « rien n'est choisi d'avance » de la revue ; ce qui engage reste une question sans réponse d'avance. Trois champs facultatifs à l'outil `proposer`, deux routes de lecture et de demande. Ni le métamodèle, ni les opérations, ni les applications ne changent.
- **Principes :** P-05 est respecté : la personne décide, et seule elle répond aux questions.
- **Preuves attendues :** `tests/blocs-revue.test.js`, `tests/studio-interface.test.js`, `clients/studio/e2e/revue.spec.ts`.

### DA-49 — Corriger ce que l'essai d'un analyste a montré
- **Statut :** demandée par Ismaël le 1er janv. 2027 (« Applique tout les recommandations »), après l'essai du studio de bout en bout ; détail par délégation, à revoir par lui avec la demande de fusion.
- **Contexte :** en créant une application de zéro, sept gestes ordinaires du studio laissaient un modèle faux, ou une règle sans effet et sans message : une règle créée depuis un bouton du cycle était toujours vraie ; rendre un état modifiable verrouillait le départ ; modifier un calcul effaçait sa description ; un rappel était refusé ; la lecture des objets liés n'était pas donnée ; une donnée de référence demandait une clé que l'analyste ne pouvait pas poser ; un calcul pouvait se lire lui-même.
- **Options :** (a) corriger les pages seulement ; (b) corriger aussi ce que le validateur laissait passer, et rejouer l'essai en test.
- **Recommandation et raison :** (b) : une page corrigée ne protège ni l'assistant ni un agent extérieur.
- **Conséquences :** deux anomalies nouvelles, `condition-constante` et `cycle-de-calculs` : un projet qui portait déjà l'un de ces défauts devient invalide, avec la phrase qui dit quoi écrire. `modifierEntite` accepte `key` quand l'objet n'a pas de clé. « Générer… » donne la lecture des objets liés, au besoin par le rôle le moins puissant qu'exporte le module du catalogue. Ni les applications livrées, ni le langage ne changent.
- **Principes :** aucun n'est modifié.
- **Preuves attendues :** `tests/defauts-de-l-essai.test.js`, `clients/studio/src/tests/defauts-de-l-essai.test.ts`, `clients/studio/e2e/analyste.spec.ts`.

### DA-50 — Appliquer les recommandations de l'essai d'un analyste
- **Statut :** demandée par Ismaël le 1er janv. 2027 (« Applique tout les recommandations ») ; détail par délégation, à revoir par lui avec la demande de fusion. Les quatre idées qu'il a retenues en plus sont DA-51.
- **Contexte :** les sept défauts corrigés (DA-49), restaient les frictions : des mots de développeur, des gestes à refaire ailleurs (le bouton d'une transition, l'accès à un objet relié, le ménage après une suppression), un rappel « quinze jours après » impossible à écrire, et un message qui ne pouvait pas partir vers la personne concernée.
- **Options :** (a) ajouter des opérations et des notions au modèle ; (b) composer ce qui existe dans une même saisie, et n'étendre le langage que là où le besoin ne s'écrivait pas.
- **Recommandation et raison :** (b) : le modèle reste petit, et l'assistant comme les agents gardent les mêmes opérations.
- **Conséquences :** `daysBetween` est admis dans un filtre ([conception](../conception-delais-et-destinataires.md), D1 à D8) ; une exigence peut citer un cycle de vie, une transition ou un circuit ; au contrat des applications, deux ajouts : `computed` dans la réponse des conditions d'un écran, `expected: false` sur une étape de circuit qui ne sera pas demandée. Aucun modèle existant ne change de sens. Une application déjà livrée n'en profite qu'à sa prochaine fabrication.
- **Principes :** aucun n'est modifié ; rien ne s'écrit sans que la personne l'ait vu.
- **Preuves attendues :** `tests/vecteurs/filtres.json` rejoué par les deux moteurs, `tests/etape-scenario.test.js`, `tests/execution-ecrans-modeles.test.js`, `tests/execution-cloisonnement.test.js`, `clients/studio/e2e/{confort,lignes-collees,messages,responsable}.spec.ts`, `clients/web/e2e/conges.spec.ts`.

### DA-51 — Aider l'analyste : pourquoi, et maintenant, l'application à côté, une condition en une phrase
- **Statut :** **validée par Ismaël le 1er janv. 2027** (« Je prends les 4 premiers », puis « Valider les quatre »), sur la maquette [UX-AN](../design/maquettes/UX-AN/README.md) ; réalisée ensuite. Détail P1 à P5, S1 à S4, C1 à C4 et Q1 à Q6 de [`docs/conception-aider-l-analyste.md`](../conception-aider-l-analyste.md). Les applications de départ, cinquième idée, ne sont pas retenues.
- **Contexte :** les défauts et les frictions corrigés (DA-49, DA-50), l'analyste restait seul devant un champ vide ou un bouton absent, ne savait pas quoi faire après un geste, quittait sa page pour voir l'effet, et écrivait une condition de cinq façons.
- **Options :** (a) des pages d'aide ; (b) des réponses calculées dans le modèle, là où la question se pose.
- **Recommandation et raison :** (b) : rien à tenir à jour, et la réponse est celle du moteur qui vient de décider.
- **Conséquences :** ni le métamodèle, ni les opérations, ni une application livrée ne changent. Le studio gagne trois routes : `GET /api/suites`, `POST /api/essai/corriger` et `/annuler`. L'essai peut désormais demander une écriture, prise dans une liste fermée, recalculée par le studio, avec l'origine, le droit et la main vérifiés ; il s'affiche dans un cadre du studio, et de lui seul.
- **Principes :** P-05 est respecté : la personne clique, la correction entre au brouillon et s'annule.
- **Preuves attendues :** `tests/{phrase-condition,suites,essai-suivi,pourquoi,studio-web-pourquoi}.test.js`, `clients/studio/e2e/{condition,suites,volet,pourquoi}.spec.ts`.

### DA-52 — Des actions métier en phrases, pour agir sur d'autres fiches
- **Statut :** **validée par Ismaël le 2 janv. 2027** (« Valider et coder »), sur la maquette [UX-AM](../design/maquettes/UX-AM/README.md), changement du métamodèle compris. Cinq étapes, chacune soumise à son accord avant fusion. Étape 1 réalisée (modèle, validateur, moteur de référence, outillage), étape 2 aussi (`spring-react`). Détail A1 à A14 de [`docs/conception-actions-metier.md`](../conception-actions-metier.md).
- **Contexte :** une condition, un calcul, un circuit se règlent sans code ; créer, modifier ou faire avancer d'autres fiches demandait un développeur.
- **Options :** (a) un langage de formules ou de scripts ; (b) six étapes fermées, écrites en phrases, avec les conditions qui existent déjà.
- **Recommandation et raison :** (b) : tout se relit, s'essaie et se traduit en requête. Ce que les six étapes ne savent pas dire reste une partie à implémenter.
- **Conséquences :** nouveau fichier `actions.json`, mot `found`, réaction `run`, abonnement `blocking`, `exports.blockingEvents`, `business-lifecycle` 2.9.0, capacité de projet `actions` et d'exécution `actions/1`, deux opérations, refus `409 action-refused`. Un modèle sans action ne change pas. Dans `spring-react`, deux modifications simultanées de la même fiche ne s'écrasent plus : la seconde est rejouée ou refusée.
- **Principes :** P-05 : une action écrit au nom de l'application ; la relecture pose donc toujours la question, et rien ne s'applique d'office.
- **Preuves attendues :** `tests/{execution,validateur,edition}-actions.test.js`, `tests/vecteurs/actions.json` ; les deux réactions codées des exemples remplacées sur des copies, tous leurs scénarios passants, aussi dans `spring-react` ; `ActionsALEssaiTest` (égal à la référence), `ActionsSimultaneesTest`, `RejeuDesEchecsTest`.

### DA-53 — Règles et actions appelables, capacités manquantes, le code en dernier
- **Statut :** **validée par Ismaël le 2 janv. 2027** (« Valider pour la suite »), sur la maquette [UX-FN](../design/maquettes/UX-FN/README.md). À coder après les étapes 1 et 2 de DA-52. Détail F1 à F10 de [`docs/conception-regles-appelables.md`](../conception-regles-appelables.md).
- **Contexte :** Ismaël veut le code en tout dernier ressort, une notion que l'analyste crée et qu'une règle ou autre chose appelle, et un studio qui propose la capacité qui manque au lieu de faire développer.
- **Options :** (a) un espace où un développeur écrit le code d'une application ; (b) des règles qui reçoivent et rendent des valeurs typées, des actions en phrases, et une demande de capacité générale quand il manque un mot à defar.
- **Recommandation et raison :** (b) : ce qui manque à une application manque souvent aux autres. L'espace de développement ([`docs/conception-espace-developpeur.md`](../conception-espace-developpeur.md)) est mis de côté.
- **Conséquences :** une règle répond, une action agit ; chacune appartient à un module, et se partage par un export. Le métamodèle gagne les types de ce qu'une règle reçoit et rend.
- **Preuves attendues :** définies à sa réalisation.

## 5. Modèle de fiche pour une décision future

```markdown
### DA-nn — Titre
- **Statut :** proposée | validée (date) | par délégation (date) | remplacée par DA-mm
- **Contexte :** besoin, constat, recommandations de la revue liées
- **Options :** (a) … (b) … (c) …
- **Recommandation et raison :**
- **Conséquences :** compatibilité, migrations, sécurité, coût
- **Principes :** P-xx ; réponses à la grille de la section 2
- **Preuves attendues :** tests, mesures, scénarios
```
