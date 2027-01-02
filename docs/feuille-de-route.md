# Feuille de route consolidée

> **Statut :** proposée le 15 décembre 2026, **validée par Ismaël le 22 décembre 2026 telle que proposée**. C'est désormais **la seule feuille de route** : elle fixe l'ordre des travaux. `CLAUDE.md` et [`orientation.md`](orientation.md) y renvoient ; ils gardent le détail de ce qui a été réalisé rang par rang.
> **Origine :** elle prolonge l'ordre validé le 8 décembre 2026 ([`programme-version-utilisable.md`](programme-version-utilisable.md)) ; elle n'en crée pas un autre. Les rangs 0 à 13 et les numéros de chantier (1 à 23) sont conservés tels quels. Les recommandations de la revue v14 y sont rattachées, et ce qu'elles ajoutent forme des lots nouveaux, placés **après** les rangs existants sauf justification. Compléments du 15 décembre 2026 après la revue du registre ([arbitrage](decisions/arbitrage-revue-registre.md)) : DA-01 à DA-14 validées avec amendements.
> **Conduite :** le 22 décembre 2026, Ismaël a aussi donné délégation pour mener L5-1, `rh-socle`, les deux temps du pilote, puis L3 et L4 sans attendre une réponse à chaque question, avec un point court aux étapes clés. Une décision prise ainsi est notée « par délégation » au [registre](decisions/registre.md).
> **Changement d'ordre, 22 décembre 2026 :** Ismaël reporte le pilote après la fin du produit et demande de mener en parallèle tout ce qui peut l'être ([DA-24](decisions/registre.md)). Les numéros de lots ne changent pas ; leur ordre, oui. Quand un document plus ancien dit « pendant le pilote » ou « selon le pilote », c'est la présente page qui fait foi.

## 0. Où en est-on (22 décembre 2026)

**Ordre :** finir le produit (L3, L4, L5, compléments retenus de L6, et le Studio Web centralisé, L7) → pilote (L2) → confrontation au réel → première mise en production.

### Ce qui sépare `main` d'un produit fini

| Lot | État | Ce qui reste avant de dire « fini » |
|---|---|---|
| **L0** Gouvernance | **Fait** | — |
| **L1** Reprise et rapports | Reprise **faite** en CSV ; rapports conçus (DA-19), **export Excel, délais par étape et lignes répétées d'un PDF faits** | xlsx et compositions de la reprise restent différés |
| **L3** Évolution en service | **Fait le 22 décembre 2026** (DA-23, [`conception-mise-a-jour.md`](conception-mise-a-jour.md), étapes 1 à 6) : décisions dans le studio, demandes en cours, répétition sur une copie, scénarios de mise à jour, montée d'un module du catalogue | l'étape 7 attend un cas : gabarit d'un document changé avec des demandes en cours, renommage d'un `job`, d'un `service` ou d'un événement |
| **L4** Maturité pour la production | En cours ; installation, sauvegarde, supervision et livraison d'une version **faites** (DA-27, [`livraison.md`](livraison.md)) ; charge **faite** (DA-31, [`tenue-en-charge.md`](tenue-en-charge.md)) ; trois vues du studio **faites** (UX-A, UX-B, UX-C) ; matrice des voies d'accès **faite** ([`matrice-acces.md`](matrice-acces.md)) ; contrôles plus larges **faits** ; modèle de menace, audit des dépendances et règles du code écrit à la main **faits** ([`modele-de-menace.md`](modele-de-menace.md), [`code-specifique.md`](code-specifique.md)) ; tests de panne des événements **faits** (DA-11) ; journal probant **fait** dans les deux moteurs (DA-33, [`conception-journal-probant.md`](conception-journal-probant.md)), écrans et suivi de l'annuaire (`rh-socle` 1.7.0) compris ; coût mesuré au banc de charge | essais sur un vrai serveur, choisi par Ismaël |
| **L5** Écrans des applications et studio complet | L5-1 **fait** (DA-18) ; L5-2 **fait** : conteneurs de la fiche, vue partagée, colonnes réglables, vues d'une liste (DA-29) et leur saisie dans le studio, comparé à la maquette et corrigé ([`comparaison-l5-2.md`](design/ux-rt/comparaison-l5-2.md)) ; **studio utilisable sans IA fait** (DA-26, DA-28) ; automatismes et numérotation dans le studio **faits** (UX-L5) ; revue d'ensemble du studio **faite** (DA-37) ; thème d'organisation et valeurs mises en avant dans l'en-tête d'une fiche **faits** (DA-16, DA-34) ; L5-3 **fait** : filtre ET / OU, vues personnelles, regroupement et fenêtre « Rechercher ou aller à… » (DA-35) | Rien dans ce lot |
| **Refonte du studio** (DA-40) | **Faite** le 27 décembre 2026, sauf la mesure payante de l'assistant, demandée par Ismaël : React, schémas React Flow, une seule logique d'écran ([`refonte-studio-defar.md`](refonte-studio-defar.md)) | lots S0 à S11 : S0 (inventaire, mesures), S1 (socle du nouveau client), S2 (objets, relations, listes de valeurs), S3 (cycles de vie, circuits, choix « Essayer le nouveau studio »), S4 (écrans, fonctionnalités, règles), S5 (droits, structures, paramètres, application, schéma d'impact), S6 (automatismes, documents, reprises), S7 (besoin, scénarios, jeu d'essai, anomalies, transitions non vérifiées), S8 (assistant, propositions, revue avec schémas avant et après, brouillon, publication, versions, lot D) et S9 (accueil, carte du projet, bon, mise en service, membres ; table de parité entièrement verte) faits ; S10 fait : le nouveau studio s'ouvre par défaut, l'ancien est retiré avec ses tests ; S11 fait (schéma « Besoin couvert », dupliquer une fonctionnalité, corriger une anomalie d'un clic, faire un scénario de son essai, créer un objet depuis un tableau ou un PDF à champs, dossier à imprimer, questions à choix de l'assistant, réglage de plusieurs attributs ou rôles, notes sur les schémas d'une relecture : la section 6.2 est faite) ; l'atelier, la galerie et la comparaison des écrans faits le 28 décembre 2026 (DA-42) ; « Générer… » depuis un objet et les modèles de cycle de vie faits les 28 et 29 décembre 2026 (DA-44) ; choix et import des icônes **faits** (DA-45) ; règles avancées sans code, composeur, essai et tableau de décision faits le 29 décembre 2026 (DA-46), avec huit mots de plus dans le langage du modèle (autres enregistrements, jours ouvrés, doublons) ; un complément qui ajoute une page ou une opération demande une maquette validée ; lots A à C de l'assistant faits, première mesure payante remise à plus tard |
| **Logique métier sans code** (DA-52, DA-53) | En cours, demandé par Ismaël le 2 janvier 2027 : actions en phrases, **étapes 1 et 2 sur 5 réalisées** (modèle, contrôle, moteur de référence, outillage, puis `spring-react`) ; puis règles appelables et capacités manquantes | [`conception-actions-metier.md`](conception-actions-metier.md), [`conception-regles-appelables.md`](conception-regles-appelables.md) ; accord d'Ismaël à chaque étape |
| **L6** Compléments | En cours ; **envoi des courriels (17) fait** (DA-30), sans compte d'envoi réel ; **remplacement d'un approbateur absent (20) fait** (DA-32) ; **actions sur plusieurs lignes (21) fait** (DA-36) | Les autres attendent un cas |
| **L7** Studio Web centralisé | **Avancé avant le pilote** par Ismaël (DA-24), **conçu** ([`conception-studio-web.md`](conception-studio-web.md), DA-25), **étapes 1 et 2 faites** : connexion et comptes du studio, plusieurs projets, droits de conception, versions Git, export et import, écrans de la maquette UX-E, installation par Docker éprouvée en CI ([`studio-web.md`](studio-web.md)), en ligne derrière un tunnel Cloudflare depuis le 26 décembre 2026 ; application fabriquée et téléchargée depuis le studio **faite** (DA-38, [`conception-telechargement.md`](conception-telechargement.md)) ; agents extérieurs par MCP (Claude, ChatGPT…) **faits** (DA-39, [`conception-agents-mcp.md`](conception-agents-mcp.md)) | une restauration essayée sur le serveur, et une copie des sauvegardes hors de lui ; la connexion par Keycloak n'est éprouvée que contre un fournisseur simulé ; étapes 3 et 4 après le pilote |
| **L2** Pilote | **Reporté**, dossier prêt et gardé ([`pilote/`](../pilote), DA-21, DA-22) | se fait avec le produit fini |
| **L8 à L12** | Après le produit | portail des applications (L10) compris |

### Ce qui peut avancer en même temps

Deux travaux d'une même ligne se suivent ; deux lignes différentes avancent ensemble.

| Ligne | Travaux, dans l'ordre | Code touché |
|---|---|---|
| **A. Mise à jour** | L3, étapes 1 à 6 (**fait**) | `src/fabrication/`, `src/execution/workflow.js`, `socle/migrations`, `socle/processus` |
| **B. Rapports et tâches** | export Excel (**fait**) → structure dans « Mes tâches » (D-H3, **fait**) → délais par étape (**fait**) → lignes répétées (**fait**) | `src/execution/` (`api.js`, `agregats.js`, `documents.js`), `src/tableur/`, `socle/api`, `socle/moteur`, `socle/tableur`, `Agregat.tsx`, `Taches.tsx` |
| **C. Écrans des applications** | L5-2 (**fait**) → thème d'organisation (**fait**) → L5-3 (**fait**) → actions sur plusieurs lignes (21, **fait**, [`conception-actions-groupees.md`](conception-actions-groupees.md), DA-36) | `clients/web/src/rendu/`, `ecrans/`, `theme/` |
| **D. Studio sans IA** (**fait**) | rôle d'un module vide, module, menu, personne d'essai → écrans et scénarios | `src/edition.js`, `src/assistant/outils.js`, `src/studio/` |
| **E. Exploitation et livraison** | **fait** : versions du socle et du client, manifeste, Compose et HTTPS, restauration, supervision (DA-27) → tests de panne des événements (DA-11), **après A** | `cibles/spring-react/gabarit/`, `fabriquer.js`, `.github/workflows/` |
| **F. Charge** | **fait** (DA-31) | dossier neuf, puis `socle/donnees`, une fois A et B calmes sur ces fichiers |
| **G. Contrôles et sécurité** | matrice des voies d'accès (**faite**), contrôles plus larges (9, **fait**), modèle de menace, audit des dépendances Java et règles du code écrit à la main (**faits**) → journal probant avec rôle exercé (D-H4, DA-33, **fait**) → ses écrans (**faits**) | `src/fabrication/controles/` (un fichier par famille), puis `src/execution/historique.js` et `socle/processus`, **après A** |
| **I. Studio Web (L7)** | **faite** (22 décembre 2026) ; en ligne depuis le 26 décembre 2026, contenu fictif seulement | `src/studio-web/`, `deploiement/studio-web/` |
| **H. Conceptions, sans code** | délégation et intérim (20, **conçu et codé**, DA-32), courriels (17, **conçu et codé**, DA-30), briefs de maquettes | `docs/` |

**Points de contact à surveiller :** B et C se croisent dans `clients/web/src/rendu/` (l'export est passé) ; A et G dans les circuits et l'historique (A d'abord) ; D et I dans `src/assistant/` (I y ajoute l'auteur d'abord, par une petite PR) et dans le serveur du studio (D d'abord) ; les versions des tables du système et des capacités se prennent une par une, au moment de fusionner.

### Ce qui attend Ismaël

Depuis le 22 décembre 2026, **Claude dessine les maquettes**, avec le système de design Atelier et les écrans de référence ; Ismaël les valide avant le code ([registre](decisions/registre.md), section 3.5). Il n'a donc plus de maquette à produire, seulement à regarder.

**Validées le 24 décembre 2026 :** **UX-J**, les écrans du journal des modifications ([`design/maquettes/UX-J/`](design/maquettes/UX-J/README.md) ; écrans de l'application et du studio faits), et **UX-K**, la fenêtre « Rechercher ou aller à… » des applications, faite ([`design/maquettes/UX-K/`](design/maquettes/UX-K/README.md)). Validées le 22 décembre 2026 : UX-D (effet d'une mise à jour sur les données), UX-A, UX-B et UX-C (vue du bon, explication des droits, changements sensibles), UX-L5 (automatismes et numérotation), UX-S (écrans et scénarios sans IA), UX-E (accueil et projets du Studio Web).

| Sujet | Attendu | Bloque |
|---|---|---|
| Studio Web (L7) | la clé de sa console Claude s'il veut l'assistant partagé, posée sur le serveur, jamais dans un message | l'assistant partagé seulement |

L5-2, L5-3, la sélection de lignes et le thème d'organisation ont déjà leur maquette, UX-RT ([`design/maquettes/UX-RT/`](design/maquettes/UX-RT/README.md)). UX-M la complète pour la sélection de lignes ([`design/maquettes/UX-M/`](design/maquettes/UX-M/README.md), validée).

Faits hors lot, à la suite des décisions UX : échéance d'une étape, tour d'un circuit, ordre et filtre de l'historique ([`conception-suivi-contrat.md`](conception-suivi-contrat.md), DA-15) ; personnes écartées des approbateurs et filtres non traduisibles ([`conception-exclusion-approbateurs.md`](conception-exclusion-approbateurs.md), DA-17).

## 1. Rapprochement : rangs validés et lots

| Lot | Rangs et chantiers repris | Recommandations rattachées | Thème de la consigne |
|---|---|---|---|
| **L0** Gouvernance et hygiène | — (nouveau, petit) | POS-01, POS-03, EXT-01, EXT-02, UX-17, ASYNC-01 (documentation), ARCH-04 (CI) | Fondations et prérequis |
| **L1** Fin du rang 7 | rang 7 : reprise de données (3), puis `conception-rapports.md` (reste du 2) | DAT-03, BUS-03, SEC-04 (lots journalisés) | Consolidation de l'existant |
| **L2** Second pilote | rang 8 : temps 1 et 2, conception du 22 | PILOT-01, POS-02, POS-05, UX-03, UX-15, SEC-02 (cas métier), SEC-05 et SEC-06 (confrontation), DAT-01, IA-02 | Consolidation de l'existant |
| **L3** Évolution en service | rang 9 : migration des données (8), trous du 7 | MIG-01 à MIG-04, UX-02 (impact données), UX-06 (trace), DEL-05 (en partie) | Maturité pour la production |
| **L4** Maturité pour la production | rang 10 : contrôles dérivés plus larges (9), rang de charge (10), HTTPS et Compose, vue du bon dans le studio | PERF-01 à PERF-05, ARCH-01, ARCH-03, SEC-01, SEC-03, SEC-04 (critique), EXT-03, VER-02, VER-04, OPS-01 (minimum), OPS-02, OPS-07 (restauration), DEL-01, DEL-02, DEL-03 (procédure manuelle), DEL-04 (Compose), UX-12, UX-13, UX-14 | Maturité pour la production |
| **L5** Thème et expérience des applications | rang 11 : thème et design des cibles (16), reste du 13 (automatismes, numérotation) | UX-16, UX-01, EXT-01 (guide) | Consolidation |
| **L6** Compléments | rang 12 : 6, 11, 12, 20, 21, 23, et 17 (courriels) | EXT-04, EXT-05, OPS-03 à OPS-05, ASYNC-02 (exploitation), ASYNC-03, DEL-06, BUS-01, BUS-02, DAT-02, SEC-04 (enrichi), SEC-07 (si exigée) | Enrichissements |
| **L7** Studio Web centralisé et collaboratif | nouveau | UX-04 à UX-11, UX-15, PERF-06, GOV-02 (studio) | Studio Web |
| **L8** Industrialisation de la livraison | nouveau | DEL-03 à DEL-06, GOV-01, GOV-02, OPS-07 | Delivery |
| **L9** Écosystème ouvert | nouveau | INT-01, INT-02, INT-04, INT-05, INT-07, POS-04, MIG-04, GOV-03, DAT-01 | Interopérabilité |
| **L10** Workspace et Analytics | nouveau | INT-03, INT-06, ANA-01 à ANA-06 | Capacités transverses |
| **L11** IA institutionnelle | nouveau | IA-02 (complet), IA-03, IA-04 | Transverse |
| **L12** Plus tard | rang 13 : `dotnet-react`, client mobile Expo | VER-05, OPS-06 | Enrichissements ultérieurs |

Rien de ce qui est fait ou engagé n'est retiré : les chantiers 1, 4, 5, 13, 14, 15, 18, 19, 2 (documents) restent faits ; leurs « restes » sont rangés aux lots L5 et L6 comme aujourd'hui.

## 2. Les lots

Pour chaque lot : objectif, contenu, dépendances, critères de sortie, décisions d'Ismaël. Un chantier garde sa règle : **conception validée avant tout code**, et pour une évolution UX/UI importante, **maquettes validées par Ismaël avant l'implémentation** ([`consolidation/F-plan-ux-ui.md`](consolidation/F-plan-ux-ui.md)).

### L0 — Gouvernance et hygiène (quelques jours)

**Fait le 15 décembre 2026.**

- **Objectif :** que les documents de référence, la CI et les décisions soient à jour avant d'engager la suite.
- **Contenu :** livrables A à G de cette mission ; registre des décisions ; renvois de `CLAUDE.md` ; CI `dotnet-react` (DA-07) ; corrections documentaires (rang 6 de `orientation.md`, mention de Jmix et de « `dotnet-react` ensuite » dans `CLAUDE.md`) ; écrire la garantie de livraison des événements dans `docs/execution.md`, telle que le code la donne (boîte d'envoi transactionnelle ; réaction en échec consignée sans nouvel essai ; « au moins une fois » seulement après les tests de panne de L4, DA-11 amendée) ; statut « non qualifiée, vulnérabilité NU1903 connue » de `dotnet-react` (DA-07).
- **Dépendances :** aucune.
- **Sortie :** documents validés ou amendés par Ismaël ; CI verte ou explicitement non bloquante pour la cible en pause.
- **Arbitrages :** DA-07, DA-13, organisation documentaire.

### L1 — Fin du rang 7 : reprise de données, puis conception des rapports

**Reprise de données faite du 15 au 17 décembre 2026** (six étapes, première version en CSV seul ; maquettes UX-R1 et UX-R2 validées). **Rapports conçus le 22 décembre 2026** ([`conception-rapports.md`](conception-rapports.md), DA-19, par délégation). Leur première étape, l'export Excel ou CSV fait par le serveur, la deuxième, les délais par étape, et la troisième, les lignes répétées d'un document, sont **réalisées** le même jour, éprouvées sur les projets fictifs du dépôt puisque le pilote vient après (DA-24).

- **Objectif :** permettre de démarrer une application avec ses données existantes (DAT-03), puis concevoir le reste des rapports.
- **Contenu :** les six étapes de [`conception-reprise.md`](conception-reprise.md) ; brief Claude Design de la page `/reprise` avant l'étape qui la dessine ; ensuite `conception-rapports.md` (export Excel, synthèses, rapports périodiques, `.docx`).
- **Dépendances :** revue par Ismaël des 21 décisions de la reprise, faite le 15 décembre 2026 (validées avec amendements, `conception-reprise.md`, section 0).
- **Sortie :** voir [`consolidation/G-premier-lot.md`](consolidation/G-premier-lot.md).
- **Arbitrages :** maquettes Claude Design de la page `/reprise` (UX-R1, avant la page définitive) et de l'éditeur de reprises du studio (UX-R2, avant l'étape 5).

### L2 — Second pilote (rang 8), après le produit fini

**Reporté le 22 décembre 2026** (DA-24) : il se fait quand L3, L4, L5 et les compléments retenus sont réalisés. Le dossier préparé est gardé tel quel et sera relu à ce moment. Rien n'est attendu d'Ismaël d'ici là, pas même un analyste.

**Préalable levé.** `rh-socle` 1.6.0, livré le 22 décembre 2026, porte les données du personnel (fonction, poste, date d'embauche, prise de service) et la règle « structure désignée = la mienne » (`myStructure`), comme le demandait la décision 17 de [`analyse-pilote-formulaires.md`](analyse-pilote-formulaires.md). Il ouvre `Agent` et `Structure` à la reprise (`write`), éprouvée à l'exécution dans les deux moteurs ([`conception-rh-socle-1-6.md`](conception-rh-socle-1-6.md), DA-20). Le temps 1 est préparé : mode d'emploi, contrôle local de l'organigramme et répétition fictive des trois formulaires ([`pilote-temps-1.md`](pilote-temps-1.md), DA-21). **Le pilote est fictif depuis le 22 décembre 2026** (DA-22, choix d'Ismaël : pas de compte commercial) : besoins inventés, dossier de départ [`pilote/`](../pilote), un seul attendu, l'analyste.

- **Objectif :** éprouver defar avec un analyste qui n'est pas l'auteur du moteur, sur un besoin fictif. La confrontation à un besoin réel vient ensuite, avant tout utilisateur réel (DA-22, DA-24).
- **Contenu :** temps 1 et 2 sur du contenu fictif, sans dépôt privé ; conception du chantier 22 ; mesures de valeur (POS-02) ; tests d'autonomie avec un ou deux analystes sur six parcours (UX-03) ; politique minimale d'usage de l'IA ([`usage-ia.md`](usage-ia.md)), appliquée dès le temps 1 : compte personnel, contenu fictif seulement (DA-10) ; conception dédiée des dimensions seulement sur un cas réel multi-sites ou multi-rattachements (DA-04 amendée).
- **Dépendances :** le produit fini (section 0). La conception du chantier 22 et le contexte de travail (D-H2) restent après le pilote.
- **Sortie :** trois formulaires de la saisie au document signé sur `spring-react`, bon sans réserve cachée ; bilan classant les difficultés (modèle, studio, runtime, modules, documentation) ; matrice de couverture (POS-05) mise à jour.
- **Arbitrages :** ce qu'on généralise du pilote.

### L3 — Évolution d'une application en service (rang 9, chantier 8)

**Conçu le 22 décembre 2026, par délégation** ([`conception-mise-a-jour.md`](conception-mise-a-jour.md), DA-23) ; la réalisation est lancée sans attendre le pilote (DA-24). Un essai y a montré un défaut de `spring-react` : modifier un circuit alors que des demandes y sont en cours peut faire valider une étape par la mauvaise personne, sans avertissement. **Fermé le même jour** (M4) : l'application refuse désormais de démarrer si un circuit ouvert ne retrouve plus sa définition.

- **Objectif :** mettre à jour une application qui a des données et des dossiers en cours sans rien perdre (P-18).
- **Contenu :** conception du chantier 8 ; trace des renommages versionnée dans le projet (DA-02) ; contrôle d'immuabilité du `name` contre la version précédente (DA-01) ; renommage des codes d'énumération, états, transitions, `job`, `service` ; politique des workflows en cours (MIG-03) ; plan de migration lisible et simulation sur une copie ; impact sur les données montré dans la revue du studio (UX-02, brief UX-D) ; montée de version d'un module du catalogue (MIG-04).
- **Dépendances :** aucune depuis le report du pilote (DA-24). Les cas de mise à jour viennent des projets fictifs du dépôt en deux versions (`epreuve-documents`, `pilote-formulaires`), comme le prévoit la section 10 de la conception. Les points de sa section 9 (« Ce que le pilote peut remettre en cause ») restent des risques acceptés, à relire au pilote.
- **Sortie :** un projet cloné migre ses renommages sans décision ; une base avec circuits ouverts migre selon une politique écrite et testée ; un changement destructif reste bloqué sans décision explicite ; reprise après échec démontrée.
- **Arbitrages :** politique des instances en cours, retenue par délégation dans le sens de la décision du 8 décembre 2026 : un circuit ouvert finit comme prévu à son ouverture (DA-23, M7).

### L4 — Maturité pour une première mise en production (rang 10)

- **Objectif :** remplir les critères de passage de la revue (section 12) qui concernent une application seule, sans Workspace ni Analytics.
- **Contenu :**
  - charge (**réalisé le 22 décembre 2026**, [`tenue-en-charge.md`](tenue-en-charge.md), DA-31) : profil par couche, N+1, plans de la portée, banc reproductible, seuils fixés avant exécution pour **10 personnes en même temps et 100 000 demandes par an et par application** (cible donnée par Ismaël le 22 décembre 2026 ; chantier 10) ;
  - contrôles dérivés plus larges (chantier 9) ; invariants indépendants de l'oracle ;
  - sécurité : matrice des voies d'accès (SEC-01), modèle de menace et audit des dépendances Maven (SEC-03, **réalisés le 22 décembre 2026**, [`modele-de-menace.md`](modele-de-menace.md)), journal probant (SEC-04, **réalisé le 24 décembre 2026**, écrans et suivi de `rh-socle` compris, DA-33), politique de confiance des îlots (EXT-03, **réalisée**, [`code-specifique.md`](code-specifique.md), réserve au bon comprise) ;
  - livraison : socle et client versionnés, bon lié à l'image par un manifeste détaché, profil obligatoire pour la production (DA-03), SBOM ; socle minimal d'observabilité (identité, versions, corrélation, journaux structurés, DA-09) ; tests de panne de la livraison des événements (DA-11, **réalisés**) ; environnements test / recette / production décrits (DEL-02) ; procédure manuelle d'approbation et de promotion (DEL-03) ;
  - exploitation : Compose éprouvé avec un vrai moteur de conteneurs, HTTPS derrière un mandataire, restauration exercée, observabilité minimale (version du modèle et du socle dans les journaux et la santé) ;
  - studio : vue du bon, explication des droits, revue sensible et scénarios **faites** (UX-A, UX-B, UX-C).
- **Dépendances :** L3 pour les migrations seulement ; charge, exploitation et matrice des accès peuvent commencer tout de suite. Pour le modèle réel avec l'assistant, un compte commercial et l'accord écrit de la structure (DA-10).
- **Sortie :** liste de contrôle de la revue (section 12, « Critères de passage ») cochée sur une application fictive du dépôt, chaque case avec sa preuve, ou explicitement hors champ ou renvoyée à la confrontation au réel.
- **Arbitrages :** politique d'audit et de conservation ; contenu du manifeste ; maquettes des trois vues.

**Après le pilote, bloquant avant tout utilisateur réel** (DA-22, DA-24) : organigramme réel contrôlé (réserve de la décision 3, `includeDescendants`) et décision sur site et pays (DA-04) ; au moins un formulaire réel confirmé par sa structure propriétaire ; annuaire réel repris sur un serveur de l'organisation. Cela ne retient pas les travaux du L4.

### L5 — Thème et expérience des applications (rang 11)

- **Objectif :** applications présentables à leurs utilisateurs ; fin des surfaces du studio prévues au 13.
- **Contenu :** chantier 16 (tous les jetons, maquettes et aperçu, mode sombre), étendu par la recommandation [UX du runtime](design/runtime-ux-recommandations.md) (DataGrid, fiche et ses conteneurs, thèmes et densités ; découpage L5-0 à L5-3 proposé dans [`design/runtime-ux-analyse.md`](design/runtime-ux-analyse.md), section 6 ; **L5-1 validé et réalisé le 22 décembre 2026**, DA-18 ; L5-2 puis L5-3 avant le pilote désormais (DA-24), chacun avec sa conception courte et la maquette UX-RT déjà validée ; thème d'organisation et en-tête de fiche, DA-16, après L5-1) ; surfaces des automatismes et de la numérotation ; guide « trois niveaux » pour l'analyste.
- **Tâches (D-H3), fait le 22 décembre 2026 :** « Mes tâches » montre la structure du dossier et, si l'étape en déclare une, l'échéance ; ajout additif au contrat, déjà décidé (DA-17).
- **Studio utilisable sans IA** (ajouté et **réalisé le 22 décembre 2026**, DA-26 et DA-28, [`conception-ecrans-scenarios.md`](conception-ecrans-scenarios.md)) : un analyste part d'un projet vide et crée par formulaires, sans l'assistant, ses modules, le menu, les capacités, les rôles, les personnes et données d'essai, les écrans et les scénarios, jusqu'à un scénario vert. Restent en lecture seule dans la page « Scénarios » les gestes rares d'un scénario et sa situation de départ ([`studio.md`](studio.md)).
- **Sortie :** deux applications aux conventions communes ; parcours d'analyste sans JSON sur ces sujets.
- **Arbitrages :** maquettes du thème des applications et des surfaces.

### L6 — Compléments (rang 12)

- Chantiers 6 (composant d'écran), 11 (documents dérivés), 12 (retour de la production : événements sémantiques, mesures, exploitation des files), 20 (délégation et intérim), 21 (actions sur plusieurs lignes), 23 (données sensibles et conservation), 17 (envoi des courriels).
- **Retenus dans le produit fini** (DA-24), chacun après sa conception : **17**, parce que rien n'est envoyé hors de l'application aujourd'hui et qu'un approbateur absent de l'application n'est pas prévenu ; **20**, parce que tout circuit d'approbation rencontre des absences ; **21**, dont la maquette est validée (UX-RT, étape 4).
- **En attente d'un cas :** 6, 11, 12 et 23, ainsi que l'interface d'entités (22). La règle d'origine leur reste applicable : un chantier n'entre que si le pilote ou une application en service l'exige. Le 23 redevient obligatoire avant toute donnée sensible réelle.

### L7 — Studio Web centralisé et collaboratif

- **Objectif :** un analyste travaille depuis un navigateur seul, sur plusieurs projets, avec d'autres, sans installer Node.js ni Git (UX-04 à UX-09).
- **Approche :** faire évoluer le serveur du studio actuel (DA-06) : authentification OIDC, espaces de travail par projet côté serveur, fichiers canoniques sous Git géré par le serveur, droits de conception distincts des droits des applications, isolation des aperçus et de l'assistant par projet ; mode local conservé.
- **Étapes :** (1) un projet à distance, SSO, export ; (2) plusieurs projets, droits de conception, brouillons persistants, révisions Git guidées ; (3) collaboration asynchrone et revue, création assistée, demande de fabrication ; (4) qualification multi-utilisateurs.
- **Dépendances :** aucune pour commencer (DA-24, qui avance le calendrier de DA-06 ; conception DA-25). Réalisation des étapes 1 et 2 avant le pilote, sur décision d'Ismaël : faite le 22 décembre 2026, mise en ligne le 26 décembre 2026. Étapes 3 et 4 après le pilote.
- **Sortie :** critères d'UX-04, UX-05 et UX-08 de la revue.
- **Arbitrages :** stockage des brouillons, forge Git, hébergement ; maquettes (briefs UX-E et UX-F).

### L8 — Industrialisation de la livraison

- Demandes de déploiement et circuits d'approbation par environnement, inventaire des instances (état désiré et constaté), intégration à la CI/CD de l'organisation, profils Kubernetes facultatifs, boucle incident → scénario (DEL-03 à DEL-06, GOV-01, GOV-02, OPS-07).
- **Règle :** réutiliser les outils de l'organisation ; Delivery peut être une application defar, sans dépendance circulaire.

### L9 — Écosystème ouvert

- Contrats publics versionnés à partir de `/api/external` et de l'OpenAPI ; actions rapides ; références externes ; identité déléguée ; démonstration à deux applications à bases distinctes, puis une application non defar (INT-01, INT-02, INT-04, INT-05, INT-07) ; catalogue gouverné (GOV-03).

### L10 — Workspace et Analytics

- Contrat de tâche en lecture, portail qui agrège à la demande, indicateurs locaux définis, publications vers la plateforme décisionnelle existante (INT-03, INT-06, ANA-01 à ANA-06).
- **Règle :** aucune application n'en dépend ; rien n'est lancé sans une seconde application en service, ni avant le pilote (DA-24).

### L11 — IA institutionnelle

- Politique complète (fournisseurs approuvés, données transmises, conservation), registre de consommation par projet, budgets, adaptateur supplémentaire sur besoin réel, corpus d'évaluation des moteurs (IA-02 à IA-04).
- La politique **minimale** d'IA-02 est avancée au L2 (DA-10).

### L12 — Plus tard

- Reprise de `dotnet-react` (rang 13), client mobile Expo, incident → scénario automatisé (VER-05), rejeu visuel (OPS-06, seulement si un besoin résiduel est démontré).

## 3. Enchaînement

```text
L0, L1 (reprise), L5-1 et conception de L3 : faits
      │
      ├─ A. L3 (fait) ► G. journal probant (moteurs faits) ► ses écrans
      ├─ B. export Excel (fait) ► tâches ► reste des rapports
      ├─ C. L5-2 et thème (faits) ► L5-3 (fait) ► sélection de lignes
      ├─ D. studio sans IA (fait)
      ├─ I. Studio Web (L7), étapes 1 et 2
      ├─ E. exploitation et livraison (L4, fait)
      ├─ F. charge (L4, fait)
      ├─ G. matrice des accès, contrôles (L4, fait)
      └─ H. conceptions 20, 17 ► leur réalisation
      │
      ▼
produit fini ─► L2 pilote ─► confrontation au réel ─► première mise en production
Ensuite : L7 (étapes 3 et 4) ─► L8 ; avec une seconde application en service : L9 ─► L10
L11 : minimum fait (DA-10), le reste avec L7
```

## 4. Ce qui reste adaptable

- Le contenu du « produit fini » (section 0) est retenu par délégation : Ismaël peut en retirer ou y ajouter un lot sans remettre en cause les travaux en parallèle.
- Finir avant le pilote repousse le moment où un analyste montre ce qui le bloque. Les défauts trouvés alors coûteront plus cher ; c'est le prix accepté du report.
- Les priorités P0 à P3 de la revue ne sont pas un ordre de réalisation : elles servent à juger ce qui est **requis** avant la production (L4) et ce qui ne l'est pas.
- Chaque lot se clôt par un bilan court (ce qui est fait, preuves, écarts, décisions) et une relecture de [`VISION.md`](../VISION.md).

## 5. Engagements antérieurs conservés

- Ordre validé le 8 décembre 2026 et ses six décisions (`programme-version-utilisable.md`).
- `dotnet-react` en pause ; ne pas y toucher hors de la décision DA-07 sur la CI.
- Un projet réel vit dans un dépôt privé ; rien de réel dans ce dépôt. Le pilote, fictif, n'en a pas besoin (DA-22).
- Restent ouverts du chantier 14 : regroupement des champs homonymes dans la recherche, « Utilisé par » abrégé pour l'assistant, cible de 150 ms de `GET /api/projet` après une écriture, entrée de menu de la vue « Fonctionnalités et règles ».
- Gabarits versionnés au chantier 8 ; `upsert/1` et l'émission par élément en addendum des primitives.
