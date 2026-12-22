# B. Matrice de couverture des 96 recommandations (revue v14)

> **Statut :** diagnostic du 15 décembre 2026, à relire par Ismaël. Aucune recommandation n'est implémentée par ce document.
> **Sources :** [`defar-revue-architecturale-recommandations-v14.md`](../../defar-revue-architecturale-recommandations-v14.md) (la revue), [`ARCHITECTURE-PRINCIPLES.md`](../../ARCHITECTURE-PRINCIPLES.md) (la charte), le dépôt sur la branche `claude/keen-pasteur-kt351a` (commit `41b46b7`).
> **Vérifications exécutées le 15 décembre 2026 :** `npm test` (3 931 tests : 3 926 réussis, 5 ignorés, 0 échec, 3 min 40 s) ; `npm run valider` et `npm run scenarios` sur les sept projets d'exemple (0 anomalie ; 23, 45, 35, 11, 19, 20 et 126 scénarios, tous réussis) ; lecture des résultats de CI des commits `3a239ee` et `41b46b7` (six jobs verts, `dotnet-react` rouge). La suite Maven de `spring-react` n'a pas été rejouée ici : sa preuve est le job de CI vert.

## Comment lire cette matrice

**Statuts.** *Couverte* : le dépôt la satisfait, preuve à l'appui ; il ne faut rien reconstruire. *Partielle* : une part existe, l'écart est nommé. *À faire* : rien d'équivalent n'existe, et le besoin est confirmé. *À expérimenter* : l'intérêt dépend d'une mesure ou d'un essai. *À arbitrer* : elle contredit une décision existante ou engage fortement l'avenir. *Non pertinente* : elle ne s'applique pas à ce stade, avec une alternative.

**Rattachement.** Les lots `L0` à `L12` sont ceux de la feuille de route consolidée ([`docs/feuille-de-route.md`](../feuille-de-route.md)) ; les numéros de « chantier » sont ceux de [`docs/programme-version-utilisable.md`](../programme-version-utilisable.md) et de `CLAUDE.md`, que la feuille de route conserve.

**Preuve.** Un chemin de fichier, un symbole, un test ou un résultat. « Inspection » signale une lecture du code sans mesure ; « déclaré » signale ce que la documentation affirme sans que je l'aie rejoué.

## Synthèse

| Statut | Nombre | Identifiants |
|---|---:|---|
| Couverte | 14 | ARCH-02, ARCH-04, PERF-06, MIG-02, ASYNC-01, IA-01, VER-01, VER-03, UX-08, SEC-02, VER-02, UX-12, PERF-02, PERF-05 |
| Partielle | 52 | POS-01, POS-03, POS-04, POS-05, ARCH-01, ARCH-03, PERF-01, PERF-03, PERF-04, EXT-01, EXT-02, EXT-03, MIG-01, MIG-04, SEC-01, SEC-03, SEC-04, SEC-06, ASYNC-02, INT-01, INT-03, INT-04, INT-05, VER-04, UX-01, UX-02, UX-06, UX-09, UX-10, UX-11, UX-13, UX-14, UX-15, UX-16, UX-17, OPS-01, OPS-02, ANA-01, ANA-06, DEL-01, DEL-02, DEL-04, DEL-05, GOV-03, DAT-01, DAT-03, BUS-01, BUS-03, IA-02, IA-03, IA-04, PILOT-01 |
| À faire | 22 | POS-02, EXT-04, MIG-03, ASYNC-03, INT-02, INT-06, INT-07, VER-05, UX-03, UX-04, UX-05, UX-07, OPS-03, OPS-04, OPS-05, DEL-03, DEL-06, GOV-01, GOV-02, DAT-02, BUS-02, OPS-07 |
| À expérimenter | 2 | EXT-05, OPS-06 |
| À arbitrer | 6 | SEC-05, SEC-07, ANA-02, ANA-03, ANA-04, ANA-05 |
| Non pertinente à ce stade | 0 | — |

Total : 96. Les quatre recommandations ANA-02 à ANA-05 sont traitées dans une seule fiche (différables, voir « ANA-02 à ANA-05 »), de même qu'OPS-03 à OPS-05. Aucune recommandation n'est jugée sans objet : plusieurs sont **différables** (la vision les garde, la feuille de route ne les planifie pas avant un besoin démontré, conformément à P-20).

### Ce que la revue ignorait et qui change la priorité

- **Les événements sont déjà durables** (ASYNC-01) : `defar_evenement` est écrit dans la transaction de l'acte et livré après elle, repris par `ReprisePeriodique`, un seul livreur sous verrou consultatif (`docs/cibles/spring-react.md`, « Processus » ; `LivraisonConcurrenteTest`). C'est une boîte d'envoi transactionnelle ; il n'y a rien à construire, seulement à documenter comme telle.
- **Les minuteurs et appels sortants sont repris et idempotents** (ASYNC-02) : `FOR UPDATE SKIP LOCKED`, bail, `Idempotency-Key`, file d'erreurs (`docs/cibles/spring-react.md`, « Minuteurs et appels sortants »).
- **L'OIDC est strict** (SEC-03) : émetteur obligatoire, audience toujours exigée, `exp` obligatoire, `typ` contrôlé, RFC 9728, CSP (`docs/cibles/spring-react.md`, « Sécurité »), éprouvé contre un vrai Keycloak en CI (55 contrôles, job vert).
- **Les migrations sont déjà prudentes** (MIG-01) : déduites des modèles, `-- À DÉCIDER` bloquant au démarrage (`DecisionsEnAttente`), refus d'une version antérieure, procédure de retour documentée (`docs/cibles/spring-react.md`, « Migrations », « Revenir en arrière »).
- **Le studio est déjà mesuré en CI** (PERF-06) et conçu dans Claude Design (UX-17, `docs/design/studio-atelier/README.md`).

### Contradictions relevées entre la revue et l'existant

1. **Site et pays** (SEC-05) : la revue veut des dimensions indépendantes de l'organigramme ; l'analyse du pilote (décision 6, validée le 8 décembre 2026) et `docs/conception-cloisonnement.md` (décision 3) ont fait du site un **niveau** de l'arbre, sur un seul axe. Voir le registre, décision **DA-04**.
2. **Rangs du bon** : la revue parle des rangs 0 à 5 ; `docs/orientation.md` (« Vérification ») liste un rang 6 « Bon de livraison », que le code n'a pas (`RANGS` de `src/fabrication/chaine.js`). Écart documentaire mineur, à corriger dans `orientation.md`.
3. **Traçabilité des renommages et portabilité** (MIG-02, P-04) : la trace des renommages vit dans `<projet>/.defar/propositions/`, que `.gitignore` exclut ; un projet exporté ou cloné perd la trace, et une migration suivante traite le renommage comme suppression plus ajout (`À DÉCIDER`). C'est un écart à P-04 et P-18 que ni la revue ni la feuille de route ne priorisent. Voir **DA-02**.
4. **CI rouge sur une cible en pause** : le job `dotnet-react` échoue depuis au moins `b12ecc0` (NU1903, `Microsoft.Bcl.Cryptography` 10.0.2, vulnérabilité de gravité haute). La cible est en pause par décision du porteur ; la CI ne le dit pas. Voir **DA-07**.
5. **Décisions retenues « par délégation »** : édition directe (16 décisions), documents (21), reprise (21), décision 8 amendée le 15 décembre, défaut `includeDescendants: false`. P-05 et P-14 demandent qu'une décision engageante soit humaine et explicite ; elles sont réalisées mais restent « à revoir par Ismaël ». Voir **DA-13**.

---

## 1. Positionnement

### POS-01 — Définir un périmètre produit assumé (P0)
- **Objectif :** dire ce que defar couvre bien, ses limites, quand recourir à une extension ou à une application traditionnelle.
- **Statut :** partielle.
- **Preuves :** `docs/orientation.md` (« Objectif », « Positionnement ») ; `docs/analyse-pilote-formulaires.md` (périmètre du second pilote, section 5, « Ce qui ne sera pas fait », section 8) ; `docs/pilote-conges.md`.
- **Écarts et actions :** aucun document ne dit « quand ne pas utiliser defar ». Section « Périmètre » de [`VISION.md`](../../VISION.md) (faite par cette mission), à confronter au second pilote.
- **Dépendances et risques :** dépend des pilotes ; risque de promesse excessive (ERP, temps réel).
- **Principes :** P-19, P-20.
- **Acceptation :** VISION.md liste cas couverts, limites et critères de recours, relus par Ismaël ; mis à jour à la fin du second pilote.
- **Rattachement :** L0 (cette mission), puis L2 (bilan du pilote).

### POS-02 — Mesurer la valeur, pas seulement le code supprimé (P1)
- **Objectif :** indicateurs reproductibles de délai, d'effort et d'autonomie.
- **Statut :** à faire.
- **Preuves :** seul critère existant, qualitatif : « le troisième formulaire a coûté nettement moins que le premier » (`docs/analyse-pilote-formulaires.md`, section 5, « Réussite ») ; coût IA par conversation mesuré (`src/assistant/moteurs/api.js`, `coutUsage`).
- **Écarts et actions :** définir trois ou quatre mesures (temps du besoin à l'application vérifiée, temps d'analyste, coût IA, nombre de parties à implémenter) et les relever pendant le pilote.
- **Dépendances et risques :** pilote réel (dépôt privé) ; risque de chiffres non comparables sans référence traditionnelle.
- **Principes :** P-16, P-20.
- **Acceptation :** méthode écrite avant le temps 2 du pilote, relevé à sa fin, limites dites.
- **Rattachement :** L2.

### POS-03 — Clarifier les responsabilités humaines (P1)
- **Objectif :** qui modélise, implémente, approuve, exploite.
- **Statut :** partielle.
- **Preuves :** `docs/studio.md` (« Qui utilise le studio ») ; `docs/orientation.md` (« Choix qui restent au porteur » : l'analyste approuve le modèle, un responsable applicatif signe le bon) ; `signoffs.json` (approbation du rendu par l'analyste seul, refus `reserve-a-l-analyste`).
- **Écarts et actions :** pas de matrice de responsabilités couvrant l'exploitation et le déploiement. Tableau des rôles dans VISION.md (fait), à compléter en L4 (environnements).
- **Dépendances et risques :** organisation réelle ; risque de transférer la sécurité à l'analyste.
- **Principes :** P-05, P-07, P-14.
- **Acceptation :** rôles et actes nommés pour modéliser, implémenter, vérifier, approuver, déployer, exploiter.
- **Rattachement :** L0, L4.

### POS-04 — Compléter les ERP, qualifier les domaines intégrés (P1)
- **Objectif :** positionner defar en satellite d'ERP par contrats, sans accès aux tables.
- **Statut :** partielle.
- **Preuves :** type `service` et appels sortants avec `Idempotency-Key`, file d'erreurs, `onFailure.emit` (`docs/conception-primitives.md` ; `docs/cibles/spring-react.md`) ; API entrantes `/api/external/v{n}` (`docs/contrat-api.md`, l. 449).
- **Écarts et actions :** aucune démonstration avec un ERP ou un simulateur contractuel ; pas d'état d'attente ni de rapprochement modélisés comme patron.
- **Dépendances et risques :** INT-04/05 ; risque de transaction distribuée implicite.
- **Principes :** P-09, P-10, P-12.
- **Acceptation :** celle de la revue, sur un simulateur d'abord.
- **Rattachement :** L9 (différable).

### POS-05 — Matrice vivante de couverture applicative (P0 pilote, P1 ensuite)
- **Objectif :** inventaire réel de ce que les applications couvrent, par niveau de preuve.
- **Statut :** partielle.
- **Preuves :** sept projets valides et leurs scénarios (vérifiés ce jour) ; bons de livraison en artefacts de CI ; `docs/programme-version-utilisable.md` (constats vérifiés).
- **Écarts et actions :** pas de matrice « famille d'application × niveau de preuve » ; le diagnostic A en donne une première version, à tenir au bilan de chaque pilote.
- **Dépendances et risques :** PILOT-01, VER-04 ; risque de confondre démonstration et qualification.
- **Principes :** P-16.
- **Acceptation :** matrice qui cite projets, scénarios et rangs atteints, sans « couvert » sans qualification.
- **Rattachement :** L0 (amorce), L2.

## 2. Architecture du modèle et du moteur

### ARCH-01 — Distinguer modèle déclaratif, résolu et représentation d'exécution (P1)
- **Objectif :** ne pas refaire à chaque requête ce qui peut l'être une fois.
- **Statut :** partielle.
- **Preuves :** modèle résolu `defar-modele/1` et `/2` (`src/resolution.js`, `docs/modele-resolu.md`) ; chargé en objets immuables au démarrage (`defar.socle.modele.ChargeurModele`, `Modele`) ; expressions analysées au chargement (`defar.socle.expressions`).
- **Écarts et actions :** pas de profilage ; le SQL est reconstruit à chaque requête (inspection de `donnees/Requete.java`, `Magasin.java`). Ne rien optimiser avant PERF-01.
- **Dépendances et risques :** PERF-01 ; risque de cache mêlant des droits.
- **Principes :** P-02, P-20.
- **Acceptation :** profil avant et après, comportement identique sur les scénarios et vecteurs.
- **Rattachement :** L4 (chantier 10).

### ARCH-02 — Maintenir un monolithe modulaire simple (P1)
- **Statut :** couverte.
- **Preuves :** un seul socle Spring Boot découpé en paquetages documentés (`docs/cibles/spring-react.md`, « Ce que fait le socle aujourd'hui ») ; aucun service distribué ; décision « Architecture simple et modulaire » de la charte (section 8).
- **Écarts et actions :** aucun ; ARCH-02 entre dans VISION.md comme invariant technique révisable.
- **Principes :** P-20.
- **Acceptation :** atteinte (responsabilités et frontières documentées).
- **Rattachement :** aucun travail.

### ARCH-03 — Versionner le socle et maîtriser les régressions mutualisées (P0)
- **Objectif :** version identifiable du socle, compatibilité des modèles, corpus de régression, montée de version épinglée.
- **Statut :** partielle.
- **Preuves :** corpus de régression rejoué en CI sur `reference` et `spring-react` (sept projets, bons en artefacts) ; capacités d'exécution refusées explicitement par le chargeur (`ChargeurModele` : « le socle ne sait pas exécuter … ») ; version de la fabrique au bon (`fabrique.version` de `src/fabrication/chaine.js`).
- **Écarts et actions :** le socle Java est une dépendance `SNAPSHOT` (`docs/cibles/spring-react.md`, « Image OCI », couche « dont le socle, couche à part car SNAPSHOT ») ; le bon ne nomme pas la version du socle ; `package.json` reste en `0.1.0`. Action : publier des versions du socle et du client, les inscrire au bon et dans l'image (DA-03).
- **Dépendances et risques :** DEL-01 ; risque de régression silencieuse sur tout le parc dès qu'il y aura plusieurs applications en service.
- **Principes :** P-08, P-17.
- **Acceptation :** chaque bon nomme les versions exactes de la fabrique, du socle et du client ; une application se refabrique à l'identique avec ces versions.
- **Rattachement :** L4.

### ARCH-04 — Consolider une cible avant d'en multiplier (P0)
- **Statut :** couverte.
- **Preuves :** `spring-react` cible de production, `dotnet-react` en pause (décision du 8 décembre 2026, `docs/cibles/seconde-cible.md`) ; sémantique indépendante écrite (`docs/execution.md`, `docs/expressions.md`, `docs/contrat-api.md`) ; vecteurs rejoués par les deux moteurs (`tests/vecteurs/`, `Vecteurs*Test`) ; capacités non prises en charge refusées.
- **Écarts et actions :** la CI exécute toujours `dotnet-react` et elle est rouge (voir contradiction 4) : décider de la retirer du déclenchement par défaut pendant la pause, ou de mettre à jour la dépendance (DA-07).
- **Principes :** P-03, P-20.
- **Acceptation :** atteinte, sous réserve d'une CI qui reflète la pause.
- **Rattachement :** L0 (CI).

## 3. Performance et rang de charge

### PERF-01 — Mesurer le coût d'interprétation et de construction du SQL (P0)
- **Statut :** partielle.
- **Preuves :** « Performances et tenue en charge » dans `HORS_CHAMP` (`src/fabrication/chaine.js`) ; chantier 10 au rang 10.
- **Écarts et actions :** profil par couche (métadonnées, règles, SQL, base, sérialisation) sur `guichet-epreuve` chargé ; cache de gabarits seulement si la mesure le justifie.
- **Dépendances et risques :** PERF-05 ; risque de cache non borné ou mêlant des portées.
- **Réalisé le 22 décembre 2026** ([`tenue-en-charge.md`](../tenue-en-charge.md)) : coût mesuré par opération et par requête SQL sur trois ans de demandes ; l'essentiel du temps est dans la base, pas dans la construction du SQL. Aucun cache de gabarits : rien ne le justifie. Pas de profil séparé des règles et de la sérialisation.
- **Principes :** P-02, P-13, P-16.
- **Acceptation :** celle de la revue.
- **Rattachement :** L4 (chantier 10).

### PERF-02 — Prévenir les requêtes N+1 (P0)
- **Statut :** couverte.
- **Preuves :** `Moteur.vue` (`cibles/spring-react/socle/.../moteur/Moteur.java`, l. 700-720) charge chaque relation d'un enregistrement de façon paresseuse par `magasin.lire` ; `Lecture.presenter` est appelé par ligne. Une liste qui affiche `salle.nom` fait donc probablement une lecture par ligne. Les filtres et tris par chemin passent, eux, par des jointures (`docs/cibles/spring-react.md`, « Filtres »).
- **Écarts et actions :** compter les requêtes par opération (instrumentation), puis grouper les lectures de liens d'une page.
- **Dépendances et risques :** PERF-01 ; risque de divergence des droits si le groupement contourne `visible`.
- **Réalisé le 22 décembre 2026** ([`tenue-en-charge.md`](../tenue-en-charge.md)) : liens, circuits et tours d'une page lus ensemble, droits jugés ensuite ligne par ligne ; `TenueEnChargeTest` vérifie que le nombre de requêtes ne dépend pas de la taille de la page et qu'une ligne dit la même chose que la fiche.
- **Principes :** P-13, P-16.
- **Acceptation :** nombre de requêtes indépendant de la taille de page pour les liens, résultats identiques sur les scénarios.
- **Rattachement :** L4 (chantier 10).

### PERF-03 — Optimiser les portées et filtres de droits (P0)
- **Statut :** partielle.
- **Preuves :** coût mesuré à l'étape 5 du cloisonnement : 10 000 demandes, 4 000 agents, 2 000 structures ; fiche +6 ms au plus (`docs/conception-cloisonnement.md`, l. 410-427) ; portée en une condition SQL `WITH RECURSIVE` avant pagination (`docs/cibles/spring-react.md`, « Cloisonnement des données par structure »).
- **Écarts et actions :** plans PostgreSQL non archivés ; pas d'essai à 10 000 structures ni sous concurrence. Site et pays : voir SEC-05.
- **Dépendances et risques :** PERF-05.
- **Réalisé le 22 décembre 2026** ([`tenue-en-charge.md`](../tenue-en-charge.md)) : les quatre formes de portée mesurées à dix personnes sur 294 000 demandes, 3 000 agents et 107 structures. Reste un organigramme de 10 000 structures.
- **Principes :** P-13.
- **Acceptation :** plans et latences sur organigrammes larges et profonds, aucun accès hors portée après mutation.
- **Rattachement :** L4.

### PERF-04 — Maîtriser le coût des conditions `when` (P1)
- **Statut :** partielle.
- **Preuves :** `when` évalué par le serveur (`CLAUDE.md`, « Décisions déjà prises ») ; équivalence entre moteurs par les scénarios ; `when` étiqueté dans l'aperçu du studio (`src/studio/etiquettes.js`).
- **Écarts et actions :** aucune mesure sur écran riche ; à inclure au banc de charge.
- **Principes :** P-13.
- **Acceptation :** mesure sur un écran à nombreux `when` et une liste longue.
- **Rattachement :** L4.

### PERF-05 — Construire un rang de charge reproductible (P0 avant production)
- **Statut :** couverte.
- **Preuves :** chantier 10 au rang 10 (`docs/programme-version-utilisable.md`) ; constats 10 (repli en mémoire borné à 10 000 candidats, `/api/tasks` sans plafond, index manquants sur l'état).
- **Écarts et actions :** banc k6 ou Gatling (aucun outil présent) sur `guichet-epreuve` et le pilote, seuils fixés avant exécution, preuves jointes au bon sans nouveau numéro de rang avant arbitrage.
- **Dépendances et risques :** OPS-02 (Compose éprouvé) ; risque de comparer à une application traditionnelle sans droits.
- **Réalisé le 22 décembre 2026** ([`tenue-en-charge.md`](../tenue-en-charge.md)) : banc `cibles/spring-react/outils/banc-charge` en Node, sans k6 ni Gatling, sur `pilote-formulaires` et `epreuve-cloisonnement`, seuils fixés avant la première mesure. Preuves dans le document, pas encore jointes au bon.
- **Principes :** P-16, P-20.
- **Acceptation :** celle de la revue.
- **Rattachement :** L4 (chantier 10).

### PERF-06 — Consolider les performances du studio (P1)
- **Statut :** couverte, avec deux écarts connus.
- **Preuves :** banc `tests/studio-echelle/` rejoué en CI, artefact `mesures-studio-echelle` ; mesure de ce jour (`npm test`) : vue objets 159 ms pour une cible de 150 (plafond 450), redessin poussé 724 ms pour 500 (plafond 1 500), saisie 130 ms pour 300 (mesurée, contrairement à ce que dit la revue).
- **Écarts et actions :** pas de série temporelle des mesures ; les deux dépassements sont consignés, non bloquants. Ne pas durcir la CI sans caractériser la variabilité.
- **Principes :** P-07, P-16.
- **Acceptation :** atteinte ; tendance à ajouter si l'artefact ne suffit pas.
- **Rattachement :** L7 (si le Studio Web change la donne).

## 4. Expressivité et extensions

### EXT-01 — Assumer trois niveaux de réalisation (P1)
- **Statut :** partielle.
- **Preuves :** niveau 1 (métamodèle), niveau 2 (modules du catalogue et leurs types : `business-lifecycle`, `planification`, `integrations`, `rh-socle` ; `docs/types-elements.md`), niveau 3 (`toImplement`, îlots, `docs/fabrication.md`).
- **Écarts et actions :** pas de guide de décision écrit pour l'analyste ; section « Trois niveaux » de VISION.md (faite), puis une page de guide avec exemples au L5.
- **Principes :** P-19.
- **Acceptation :** guide avec exemples tirés des projets d'exemple.
- **Rattachement :** L0, L5.

### EXT-02 — Gouverner l'évolution du DSL (P1)
- **Statut :** partielle.
- **Preuves :** bibliothèque fermée d'opérateurs (`src/operateurs.js`) ; chaque notion passe par une conception validée avant tout code (règle de `CLAUDE.md`) ; vecteurs inter-moteurs ; capacités activables qui gardent les petites applications simples (`docs/conception-capacites.md`).
- **Écarts et actions :** la grille « besoin récurrent, compréhensible, portable, testable, impact migration et sécurité » n'est pas écrite ; l'inscrire au modèle de décision d'architecture (registre E).
- **Principes :** P-03, P-20.
- **Acceptation :** chaque conception future remplit la grille.
- **Rattachement :** L0.

### EXT-03 — Encadrer `toImplement` (P0)
- **Statut :** partielle ; règles et contrôle réalisés le 22 décembre 2026 ([`code-specifique.md`](../code-specifique.md)) : politique écrite, code hors contrat refusé avant chargement, test qu'un filtre écrit à la main n'élargit pas la portée dans les deux moteurs. Reste la réserve au bon pour une partie sensible non relue (après L3).
- **Preuves :** contrat d'usage par îlot (`docs/cibles/spring-react.md`, « Contrat d'un îlot Java ») ; agent sans accès aux scénarios tenus à l'écart (`docs/fabrication.md`, l. 300) ; `provenance.json` ; empreintes des îlots au bon (`src/fabrication/bon.js`) ; relecture humaine au-dessus d'un seuil de risque, signalée au bon (`docs/orientation.md`, choix par défaut).
- **Écarts et actions :** pas de politique de confiance écrite (un îlot s'exécute dans le processus du socle, avec accès aux données par le contexte) ; pas d'analyse de sécurité outillée du code d'îlot. Écrire la politique, ajouter une analyse statique au rang 5.
- **Dépendances et risques :** risque qu'un îlot contourne les droits par `contexte.donnees()`.
- **Principes :** P-13, P-16, P-19.
- **Acceptation :** politique écrite, réserves au bon, test qu'un îlot ne lit pas hors portée.
- **Rattachement :** L4.

### EXT-04 — Contrats des composants d'écran personnalisés (P1)
- **Statut :** à faire.
- **Preuves :** chantier 6 au rang 12 ; repli pour un composant inconnu (`clients/web/src/rendu/Rendu.tsx`) ; vocabulaire d'extension de wf (`src/wf-extensions.json`).
- **Écarts et actions :** à concevoir si le pilote le demande.
- **Principes :** P-19, P-13.
- **Acceptation :** celle de la revue.
- **Rattachement :** L6 (chantier 6).

### EXT-05 — Dépendances propres à une application sans fork (P1)
- **Statut :** à expérimenter.
- **Preuves :** le client web est construit une fois et copié (`cibles/spring-react/cible.js`) ; un îlot Java peut déjà apporter ses classes, pas de dépendance Maven propre.
- **Écarts et actions :** ne pas concevoir avant un cas réel ; l'essayer avec le chantier 6 sur un composant de démonstration.
- **Principes :** P-08, P-19, P-20.
- **Acceptation :** celle de la revue, sur un seul cas.
- **Rattachement :** L6.

## 5. Évolution et migrations

### MIG-01 — Les migrations, chantier de premier rang (P0)
- **Statut :** partielle.
- **Preuves :** Flyway déduit des modèles successifs, `À DÉCIDER` et `À SAVOIR`, refus de démarrer (`DecisionsEnAttente`), refus d'une version antérieure (`DemarrageApresMigrationTest.revenirALaVersionPrecedente`), un test par cas d'évolution (`MigrationTest`), job de CI « migrations de bout en bout (renommages) » vert.
- **Écarts et actions :** chantier 8 : renommages de codes, états, transitions, `job`, `service` ; plan lisible dans le studio ; simulation sur une copie ; données transformées ; trace versionnée (DA-02).
- **Dépendances et risques :** MIG-02, MIG-03 ; risque majeur dès la première mise à jour d'une application en service.
- **Principes :** P-18, P-17.
- **Acceptation :** celle de la revue, plus : un projet cloné migre ses renommages sans `À DÉCIDER`.
- **Rattachement :** L3 (chantier 8).

### MIG-02 — Identité stable des objets persistants (P1, arbitrage)
- **Statut :** couverte par décision (noms, renommage tracé), avec un écart.
- **Preuves :** décision « Éléments désignés par leur nom, sans identifiant caché » (`CLAUDE.md`) ; `src/fabrication/renommages.js` ; `Correspondance.java`.
- **Écarts et actions :** la trace vit sous `.defar/`, ignoré par Git (contradiction 3). Garder les noms ; versionner la trace dans le projet (DA-02).
- **Principes :** P-04, P-18.
- **Acceptation :** renommer, cloner, refabriquer : la migration renomme sans décision.
- **Rattachement :** L3.

### MIG-03 — Gérer les workflows en cours (P0)
- **Statut :** à faire.
- **Preuves :** seuls les circuits **clos** sont reconstitués à la migration (`ReconstitutionDesCircuits`) ; « les demandes en cours finissent sous l'ancienne version (gabarits versionnés au 2, décision de reprise au 8) » (`docs/programme-version-utilisable.md`).
- **Écarts et actions :** politique d'instances en cours (état retiré, étape retirée, approbateurs, minuteurs) à concevoir au chantier 8.
- **Principes :** P-18.
- **Acceptation :** celle de la revue.
- **Rattachement :** L3.

### MIG-04 — Évolutions des modules partagés (P1)
- **Statut :** partielle.
- **Preuves :** version obligatoire d'une dépendance du catalogue, `version-non-satisfaite` (`src/versions.js`) ; versions successives de `rh-socle` et `business-lifecycle` avec projets de test (`tests/projets/catalogue-sans-organisation/`).
- **Écarts et actions :** pas d'inventaire des applications consommatrices ni d'analyse d'impact d'une montée de version.
- **Principes :** P-08, P-19.
- **Acceptation :** montée de version d'un module sur deux projets, refus lisible d'une version incompatible.
- **Rattachement :** L3, puis L9 (catalogue gouverné).

## 6. Sécurité

### SEC-01 — Centraliser et vérifier toutes les voies d'accès (P0)
- **Statut :** couverte depuis le 22 décembre 2026 ([`matrice-acces.md`](../matrice-acces.md), table fermée `src/fabrication/voies-acces.js`, familles `voies`, `fichiers` et `personnel`).
- **Preuves :** droits appliqués par le serveur (`403`/`404`, visibilité traduite en SQL) ; canaux 9a à 9d du cloisonnement (identifiant invisible = identifiant inexistant, chemins, agrégats, désignations) ; familles de contrôles `droits`, `portee`, `anonyme`, `documents` au rang 4 ; `when` n'est jamais une frontière (`docs/execution.md`).
- **Écarts et actions :** (constat d'origine) pas de matrice unique « surface × point d'application × contrôle » ; l'établir à partir des familles existantes (document seulement), puis combler les trous qu'elle révèle.
- **Principes :** P-13, P-16.
- **Acceptation :** matrice renseignée avec symboles et contrôles, aucune surface sans test négatif.
- **Rattachement :** L4 (amorce possible en L0).

### SEC-02 — Tests dérivés des rôles et portées (P0)
- **Statut :** couverte pour les notions existantes.
- **Preuves :** famille `droits` (deux utilisateurs par rôle, cases refusées comprises, `docs/orientation.md`) ; famille `portee` avec attendus calculés sur le jeu d'essai et mutants par canal et par forme (`tests/fabrication-portee.test.js`) ; `jeu-essai-insuffisant`.
- **Écarts et actions :** invariants indépendants du modèle (une politique fausse dans le modèle passe) ; à ajouter par scénarios métier du pilote. Site et pays : voir SEC-05.
- **Principes :** P-13, P-16.
- **Acceptation :** atteinte sur `reference` et `spring-react` pour `structure`, `descendants`, `{ level }`, `all`, `for`.
- **Rattachement :** L2 (scénarios métier).

### SEC-03 — Sécuriser le socle et ses frontières (P0)
- **Statut :** partielle ; modèle de menace écrit et audit des dépendances Java et du client en CI le 22 décembre 2026 ([`modele-de-menace.md`](../modele-de-menace.md)), HTTPS derrière un mandataire éprouvé en CI. Reste le test indépendant, qui dépend de l'organisation.
- **Preuves :** OIDC strict et parcours Keycloak en CI ; CSP, CORS fermé, `X-Frame-Options` ; client HTTP sans redirection, `https` exigé, secrets jamais journalisés (`PrimitivesEnProductionTest.aucunSecretJournalise`) ; refus de démarrer en essai avec une configuration OIDC ; `npm audit --audit-level=high` en CI ; neutralisation des formules CSV.
- **Écarts et actions :** aucun modèle de menace écrit ; HTTPS derrière un mandataire non éprouvé ; pas d'audit des dépendances Maven ni de test indépendant. Écrire le modèle de menace, ajouter l'audit Maven.
- **Principes :** P-13, P-14.
- **Acceptation :** celle de la revue.
- **Rattachement :** L4.

### SEC-04 — Rendre les opérations sensibles auditables (P0 critique, P1 enrichissements)
- **Statut :** partielle.
- **Preuves :** `_audit` (dernier auteur) ; historique en ajout seul des actes du cycle de vie, écrit dans la transaction (`defar_historique`, chantier 18) ; journal des paramètres (`_settings_journal`) ; échecs (`defar_echec`) ; lots de reprise journalisés (conçus, `docs/conception-reprise.md`).
- **Écarts et actions :** aucune trace des créations, modifications et suppressions avec valeurs, ni des refus d'accès, consultations sensibles et exports ; l'historique n'est jamais purgé (conservation : chantier 23). Concevoir un journal probant minimal des mutations, distinct de la télémétrie.
- **Dépendances et risques :** DAT-02 ; risque de journaliser des données personnelles.
- **Principes :** P-15, P-13.
- **Acceptation :** celle de la revue pour les opérations critiques du pilote.
- **Rattachement :** L4 (critique), L6 (chantier 23).

### SEC-05 — Généraliser les portées au-delà de l'organigramme (P0 si requis)
- **Statut :** à arbitrer.
- **Preuves :** portées `structure`, `descendants`, `{ level }`, `all`, rôles `for`, `behaviors.dataScope` par relation ou chemin (`docs/conception-cloisonnement.md`) ; le site est un niveau de l'arbre (décision 6 du pilote, décision 3 du cloisonnement).
- **Écarts et actions :** pays et site comme dimensions indépendantes, rattachements multiples, restrictions obligatoires : absents. La revue contredit la décision 6. Recommandation : garder un seul axe tant que le pilote n'exige pas mieux ; ne rien coder de « site » ou « pays » dans le noyau (déjà le cas : `{ level }` est générique). Voir DA-04.
- **Principes :** P-13, P-20.
- **Acceptation :** si retenu, celle de la revue.
- **Rattachement :** décision DA-04, puis L2 (confrontation au pilote).

### SEC-06 — Règles de visibilité métier déclaratives (P0 si requises)
- **Statut :** partielle.
- **Preuves :** `filter` d'un rôle en sous-ensemble traduisible en SQL (`SousEnsembleTraduisible`, `TraducteurFiltres`) ; règles nommées d'usage filtre (`rh-socle:sameStructureAs`) ; lecture par l'approbateur d'une étape ; composition « et » de la portée et du filtre (`dansLaPortee`).
- **Écarts et actions :** pas d'autorisation particulière combinée par « ou » distincte d'un droit, ni de restriction obligatoire. N'ajouter qu'à partir d'un cas du pilote.
- **Principes :** P-13, P-20.
- **Acceptation :** celle de la revue sur le cas retenu.
- **Rattachement :** L2 (besoin), L6 (chantier 23).

### SEC-07 — Authentification renforcée par opération (P0 si exigée)
- **Statut :** à arbitrer (différable).
- **Preuves :** aucune trace de `acr`, step-up ou RFC 9470 dans le dépôt.
- **Écarts et actions :** ne pas concevoir sans exigence métier ; réserver dans le modèle la possibilité d'une exigence d'assurance sur une transition (DA-14).
- **Principes :** P-13, P-20.
- **Acceptation :** celle de la revue si le pilote l'exige.
- **Rattachement :** L6 ou au besoin.

## 7. Traitements asynchrones et intégrations

### ASYNC-01 — Persistance et reprise des événements (P0 critique)
- **Statut :** couverte.
- **Preuves :** `defar_evenement` écrit dans la transaction de l'acte, livré après elle ; erreur transitoire = reprise ; réaction derrière un point de reprise, échec consigné ; profondeur bornée à 32 ; un livreur à la fois (`pg_advisory_xact_lock`), ordre gardé (`LivraisonConcurrenteTest`) (`docs/cibles/spring-react.md`, « Processus »).
- **Écarts et actions :** écrire la garantie (au moins une fois, ordre par enregistrement) dans `docs/execution.md` et VISION.md ; pas de broker.
- **Principes :** P-11, P-16.
- **Acceptation :** atteinte ; un test d'arrêt brutal entre commit et livraison serait une preuve de plus.
- **Rattachement :** L0 (documentation).

### ASYNC-02 — Fiabiliser jobs, services et minuteurs (P0 critique)
- **Statut :** partielle (moteur couvert, exploitation non).
- **Preuves :** minuteurs `FOR UPDATE SKIP LOCKED`, échéances fusionnées, horloge de la base ; appels avec bail, délais 1 min à 4 h, `Idempotency-Key`, échec définitif en file (`docs/cibles/spring-react.md`, « Minuteurs et appels sortants »).
- **Écarts et actions :** « Les appels en échec définitif restent dans `defar_appel` sans écran d'exploitation : on les lit et les traite en SQL » (« Limites connues »). Écran ou commande d'exploitation auditée.
- **Principes :** P-15, P-18.
- **Acceptation :** rejouer ou abandonner un appel en échec sans SQL, action journalisée.
- **Rattachement :** L6 (chantier 12).

### ASYNC-03 — Mesurer les traitements asynchrones (P1)
- **Statut :** à faire.
- **Preuves :** aucun `MeterRegistry` ni `@Timed` (constat 12 de `docs/programme-version-utilisable.md`, vérifié par recherche).
- **Rattachement :** L6 (chantier 12), avec OPS-01.
- **Principes :** P-16. **Acceptation :** celle de la revue.

### INT-01 — Autonomie des applications et contrats publics (P1)
- **Statut :** partielle.
- **Preuves :** une application = sa base, son modèle, son image (`docs/cibles/spring-react.md`) ; API `/api/external/v{version}/…` et événements `external` (`docs/contrat-api.md`, l. 449 ; `exports.events`) ; OpenAPI par utilisateur.
- **Écarts et actions :** pas de catalogue des applications déployées ni de démonstration à deux applications.
- **Principes :** P-08, P-09, P-10.
- **Acceptation :** celle de la revue.
- **Rattachement :** L9.

### INT-02 — Points d'entrée et actions rapides (P1)
- **Statut :** à faire.
- **Preuves :** menus et points d'entrée internes (`feature.json`, `menu` de `docs/metamodele.md`) ; aucune intention publique.
- **Rattachement :** L9. **Principes :** P-10. **Acceptation :** celle de la revue.

### INT-03 — Boîte de tâches et espace de travail transverses (P1)
- **Statut :** partielle (côté source).
- **Preuves :** `GET /api/tasks` et `/count` filtrés par les droits et la portée (décision 9c) ; notifications par application.
- **Écarts et actions :** pas de Workspace ; le contrat minimal de tâche reste à écrire. `/api/tasks` sans plafond en mémoire (constat 10) à corriger d'abord.
- **Principes :** P-10, P-11.
- **Rattachement :** L10.

### INT-04 — Réutiliser des capacités métier à l'exécution (P1)
- **Statut :** partielle.
- **Preuves :** type `service` et `callService` (`examples/catalogue/integrations`) ; opérations déclarées exposées.
- **Écarts et actions :** pas de découverte dans le studio, pas de démonstration Projets/Réservations.
- **Rattachement :** L9. **Principes :** P-09, P-10.

### INT-05 — Sécuriser et gouverner les échanges (P0 pour les intégrations en production)
- **Statut :** partielle.
- **Preuves :** audience exigée par application ; authentification des services sortants (`bearer`, `basic`, `apiKey`, `oauth2ClientCredentials`) ; secrets par variables d'environnement, jamais dans le modèle.
- **Écarts et actions :** pas d'identité déléguée (échange de jeton), pas de corrélation de bout en bout.
- **Rattachement :** L9. **Principes :** P-10, P-13, P-15.

### INT-06 — Qualifier progressivement l'écosystème (P1/P2)
- **Statut :** à faire. **Rattachement :** L9, L10. **Principes :** P-11, P-20.

### INT-07 — Ouvrir les contrats aux applications non defar (P1)
- **Statut :** à faire.
- **Preuves :** l'OpenAPI et l'API `/api/external` sont indépendantes du runtime : base possible.
- **Rattachement :** L9. **Principes :** P-10.

## 8. IA, vérification et livraison

### IA-01 — L'IA, assistant de modélisation contrôlé (P0)
- **Statut :** couverte.
- **Preuves :** opérations typées seulement (`src/assistant/outils.js`) ; serveur MCP lancé `--sans-decision` (l'IA n'a pas l'outil accepter) et `--mode discuter` sans outil qui écrit (`src/assistant/moteurs/claude-code.js`) ; refus `reserve-a-l-analyste` ; scénarios tenus à l'écart masqués ; acceptation sur la seule version relue (péremption, rejeu) ; tests `tests/propositions-peremption.test.js`, `tests/edition-liste-fermee.test.js`.
- **Écarts et actions :** aucun.
- **Principes :** P-05, P-06.
- **Rattachement :** aucun travail.

### VER-01 — Traçabilité de bout en bout (P1)
- **Statut :** couverte.
- **Preuves :** `requirements.json`, `src/tracabilite.js` (`couvertureExigence`), section du bon (« une exigence est couverte quand au moins un scénario qui la vérifie réussit sur la cible »), page Besoin du studio.
- **Écarts et actions :** navigation inverse preuve → exigence dans le studio à vérifier en L7.
- **Principes :** P-16.

### VER-02 — Conformité inter-moteurs (P0)
- **Statut :** couverte, enrichissement possible.
- **Preuves :** vecteurs `tests/vecteurs/*.json` rejoués par la référence et le socle (`Vecteurs*Test`) ; famille `reference` comparant la cible à l'oracle ; contrôles vérifiés par mutation.
- **Écarts et actions :** invariants indépendants de l'oracle (cas où les deux moteurs ont le même défaut) ; à ajouter par cas métier.
- **Principes :** P-03, P-16.
- **Rattachement :** L4 (chantier 9).

### VER-03 — Caractère probant des scénarios tenus à l'écart (P1)
- **Statut :** couverte.
- **Preuves :** `docs/fabrication.md` (atelier sans holdouts ni leurs noms) ; ressource citée par les seuls holdouts masquée à l'assistant ; `422 scenario-non-propose` dans l'aperçu.
- **Écarts et actions :** rotation des cas non prévue ; à décider au besoin.

### VER-04 — Renforcer le bon de livraison (P0)
- **Statut :** partielle.
- **Preuves :** `defar-bon/1`, rangs 0 à 5, réserves, hors champ (`src/fabrication/chaine.js`) ; empreinte du modèle, version de la fabrique, empreintes des îlots (`src/fabrication/bon.js`) ; sections capacités, paramètres, cloisonnement, historique, documents.
- **Écarts et actions :** manquent la version du socle et du client, l'empreinte (digest) de l'image produite, l'identité et la date de l'approbation humaine du bon. Ajouts compatibles à `defar-bon/1` (DA-03).
- **Principes :** P-16, P-17.
- **Acceptation :** celle de la revue.
- **Rattachement :** L4.

### VER-05 — Un incident devient un scénario (P2)
- **Statut :** à faire (différable). **Dépendance :** OPS-04. **Rattachement :** L12.

## 9. Studio

### UX-01 — Le studio, interface principale de conception (P1)
- **Statut :** partielle (largement avancée).
- **Preuves :** édition directe sans JSON sur les fiches du groupe « Modèle » : 29 opérations typées du chantier 13 et 24 du chantier des documents (`docs/conception-edition-directe.md`, `docs/edition.md`) ; « Saisir une proposition » (JSON) hors du menu.
- **Écarts et actions :** pas encore de surface pour les automatismes et la numérotation (reste du 13) ; les capacités analytiques et d'intégration n'existent pas.
- **Rattachement :** L5 (reste du 13), L7.

### UX-02 — Simulation et analyse d'impact (P1)
- **Statut :** partielle.
- **Preuves :** écrans touchés indirectement (`src/studio/touches.js`), « voir en tant que » (`structures.js`), revue d'un brouillon entier, comparaison métier (`src/comparaison.js`), « Utilisé par » (`src/utilisations.js`).
- **Écarts et actions :** l'impact sur les données en service (migration) n'apparaît pas dans le studio.
- **Rattachement :** L3 (avec le chantier 8), L7.

### UX-03 — Vérifier l'autonomie réelle (P1)
- **Statut :** à faire.
- **Preuves :** seul l'essai `conges` (`docs/pilote-conges.md`), mené par le porteur.
- **Rattachement :** L2 (tests avec des analystes pendant le pilote).

### UX-04 — Studio Web centralisé (P1, cible)
- **Statut :** à faire.
- **Preuves :** studio local : écoute sur `127.0.0.1`, jeton par lancement, un projet (`src/studio/serveur.js`, en-tête et l. 1327).
- **Écarts et actions :** décision d'architecture DA-06 (faire évoluer ce serveur, pas le réécrire).
- **Rattachement :** L7.

### UX-05 — Collaboration (P1)
- **Statut :** à faire.
- **Preuves :** un brouillon à la fois, verrou entre processus `.defar/ecriture.verrou`, demande de revue exportée en page HTML.
- **Rattachement :** L7.

### UX-06 — Masquer Git sans perdre le versionnement (P1)
- **Statut :** partielle.
- **Preuves :** principe 7 de `docs/studio.md` ; brouillons par étapes, retour à une étape, publication.
- **Écarts et actions :** le studio ne fait aucune opération Git ; brouillons et trace sous `.defar/`, hors Git (DA-02).
- **Rattachement :** L3 (trace), L7.

### UX-07 — Isoler les espaces et la simulation (P1 ; sécurité P0 en mode partagé)
- **Statut :** à faire (mode partagé). En local, l'aperçu tourne en mémoire et le serveur MCP est limité au projet.
- **Rattachement :** L7.

### UX-08 — Préserver les modes locaux et la portabilité (P1)
- **Statut :** couverte (le mode local est le seul mode ; le projet est un dossier de JSON validable en ligne de commande).
- **Écarts et actions :** à garder comme invariant quand le Studio Web viendra.

### UX-09 — Créer une application à partir du besoin (P1)
- **Statut :** partielle.
- **Preuves :** cadrage par l'assistant éprouvé sur `conges` ; pas de « nouveau projet » dans le studio (aucune occurrence dans `src/studio`).
- **Rattachement :** L7.

### UX-10 — Navigation par projet et contextuelle (P1)
- **Statut :** partielle.
- **Preuves :** menu repliable à icônes, groupe « Modèle » en liste et fiche, adresses, recherche « / » (chantier 14) ; banc : 45e entité en 3 clics.
- **Écarts et actions :** pas d'accueil multi-projets ni de barre de contexte (révision, brouillon, état).
- **Rattachement :** L7 (brief UX-E).

### UX-11 — Assistant dans le contexte de travail (P1)
- **Statut :** partielle.
- **Preuves :** conversation ciblée sur un élément (`element`), modes Discuter et Proposer, coût affiché, « Proposer un changement » depuis une fiche.
- **Écarts et actions :** pas de panneau latéral persistant ; pas d'usage « Vérifier ».
- **Rattachement :** L7 (brief UX-F).

### UX-12 — Revue métier et preuve du changement (P1)
- **Statut :** couverte, enrichissement possible.
- **Preuves :** revue ligne par ligne, « Garder » ou « Écarter » obligatoire, aperçu « Ce que verra l'utilisateur », écrans touchés, étiquettes `when`, péremption et recalcul sans IA.
- **Écarts et actions :** distinguer « scénarios anciens verts » et « scénarios nouveaux nécessaires », signaler les élargissements de droits.
- **Rattachement :** L4 (brief UX-C).

### UX-13 — Éditeurs visuels, simulation et explication des droits (P1)
- **Statut :** partielle.
- **Preuves :** matrice des rôles applicatifs et colonne « Portée », « voir en tant que », chemin du cloisonnement sur la fiche d'une entité.
- **Écarts et actions :** pas d'explication « pourquoi ce dossier est visible ou non » ; cycles de vie en formulaires, diagramme en lecture.
- **Rattachement :** L4 (brief UX-B).

### UX-14 — Vue d'ensemble, tableau de préparation et de suivi (P1/P2)
- **Statut :** partielle.
- **Preuves :** tableau de bord « À traiter » (capture 1) ; vue du bon dans le studio renvoyée au rang 10 (décision 15 de `docs/conception-studio-echelle.md`).
- **Rattachement :** L4 (brief UX-A).

### UX-15 — Qualité d'expérience et cohérence (P1)
- **Statut :** partielle.
- **Preuves :** système de design « Atelier » (`docs/design/systeme-atelier/`), contraste 3:1 des champs testé, thème sombre, absence de défilement horizontal à 390 et 1 360 px mesurée en CI.
- **Écarts et actions :** aucune mesure avec des analystes (UX-03).
- **Rattachement :** L2, L7.

### UX-16 — Expérience commune des applications, documentation et support (P1/P2)
- **Statut :** partielle.
- **Preuves :** un client web générique pour toutes les applications ; jetons minimaux du thème (`designSystem.logo`, `font`).
- **Écarts et actions :** chantier 16 (thème), 11 (documents dérivés), signalement d'incident.
- **Rattachement :** L5, L6.

### UX-17 — Claude Design avant Claude Code (P1)
- **Statut :** partielle (pratique déjà en place, processus à écrire).
- **Preuves :** direction « Atelier » choisie parmi trois pistes dessinées dans Claude Design (`docs/design/studio-atelier/README.md`) ; système de design publié pour Claude Design ; maquettes `.dc.html` versionnées.
- **Écarts et actions :** processus de brief, revue et transmission formalisé dans le plan F.
- **Rattachement :** L0.

## 10. Exploitation

### OPS-01 — Observabilité par application et opération (P1)
- **Statut :** partielle.
- **Preuves :** Actuator sur un port à part, journaux JSON (ECS) (`docs/cibles/spring-react.md`, « Exploitation »).
- **Écarts et actions :** pas de métrique métier ni de trace corrélée.
- **Rattachement :** L4 (minimum), L6 (chantier 12).

### OPS-02 — Socle opérationnel de production (P0)
- **Statut :** partielle.
- **Preuves :** configuration par variables, sondes, arrêt en douceur, image OCI reproductible, compose de référence validé contre le schéma, procédure de retour arrière.
- **Écarts et actions :** « Non éprouvés ici : `docker compose up`, le `Dockerfile` ; Keycloak en HTTPS derrière un mandataire » (« Limites connues ») ; pas d'exercice de restauration.
- **Rattachement :** L4.

### OPS-03, OPS-04, OPS-05 — Événements sémantiques, parcours, usages (P1)
- **Statut :** à faire.
- **Preuves :** l'ouverture d'un écran est invisible du serveur (constat 12).
- **Rattachement :** L6 (chantier 12). **Principes :** P-15, P-13.

### OPS-06 — Session Replay (P2)
- **Statut :** à expérimenter, et seulement après OPS-04. Recommandation : différer, le risque de captation est élevé.

### OPS-07 — Continuité d'activité (P0 selon criticité)
- **Statut :** à faire.
- **Preuves :** sauvegarde `pg_dump` avant mise à jour documentée, pas d'exercice.
- **Rattachement :** L4 (restauration éprouvée), L8.

## 11. Analytics

### ANA-01 — Indicateurs opérationnels déclaratifs (P1)
- **Statut :** partielle.
- **Preuves :** agrégats dans les écrans, mêmes droits que les données, au plus 2 regroupements, 8 mesures, 500 groupes (`docs/execution.md`, l. 111-123).
- **Écarts et actions :** pas de définition de KPI (unité, population, période).
- **Rattachement :** L10 ; le troisième document `conception-rapports.md` (synthèses) peut en amorcer une part.

### ANA-02 à ANA-05 — Produits de données, BI externe, sémantique des KPI, gouvernance analytique
- **Statut :** à arbitrer (différables).
- **Preuves :** rien d'équivalent ; aucune demande du pilote.
- **Écarts et actions :** ne rien construire ; garder la frontière (pas d'accès aux tables, publications explicites) dans VISION.md.
- **Rattachement :** L10.

### ANA-06 — Pilotage des processus (P2)
- **Statut :** partielle (fondation).
- **Preuves :** historique en ajout seul des transitions et étapes, horodatées, avec libellés figés (`defar_historique`).
- **Rattachement :** L10.

## 12. Delivery

### DEL-01 — Livraison autonome, immuable et portable (P0 production)
- **Statut :** partielle.
- **Preuves :** image OCI par Jib, reproductible (date fixée), utilisateur non root, sans secret, inspection `outils/inspecter-image.mjs` ; artefact copié par version.
- **Écarts et actions :** pas de manifeste qui lie le digest de l'image, le bon et les versions ; pas de SBOM ni de signature (DA-03).
- **Rattachement :** L4.

### DEL-02 — Isoler les environnements (P0 avant production)
- **Statut :** partielle.
- **Preuves :** mode essai et production étanches (refus de démarrer en essai avec une configuration OIDC, adresse de service interdite à l'essai) ; audience par application ; configuration par environnement.
- **Écarts et actions :** pas de matrice test / recette / production.
- **Rattachement :** L4.

### DEL-03 — Gouverner la promotion et les approbations (P0 production)
- **Statut :** à faire. Commencer par une procédure manuelle écrite (L4), outiller en L8.

### DEL-04 — Déployer sans imposer d'orchestrateur (P1)
- **Statut :** partielle.
- **Preuves :** compose de référence ; image compatible `runAsNonRoot`, `terminationGracePeriodSeconds` documenté.
- **Rattachement :** L4 (Compose éprouvé), L8.

### DEL-05 — Mises à jour, migrations, preuves de déploiement (P0 production)
- **Statut :** partielle.
- **Preuves :** migrations au démarrage, vérification de la base, refus d'une version antérieure, plusieurs instances sûres (verrous).
- **Écarts et actions :** pas d'inventaire des instances.
- **Rattachement :** L3, L8.

### DEL-06 — Boucle exploitation, modèle, runtime (P1)
- **Statut :** à faire. **Rattachement :** L6 (chantier 12), L8.

## 13. Fondations institutionnelles

### GOV-01 — Portefeuille des applications (P1)
- **Statut :** à faire. Anticiper seulement une identité applicative stable (DA-01). **Rattachement :** L8.

### GOV-02 — Administration de la plateforme et autonomie (P0 service partagé)
- **Statut :** à faire, sans objet tant qu'il n'y a pas de service partagé. **Rattachement :** L7, L8.

### GOV-03 — Catalogue et standards communs (P1)
- **Statut :** partielle.
- **Preuves :** catalogue versionné, types d'éléments, blocs `activation` ; aucun état de maturité.
- **Rattachement :** L9.

### DAT-01 — Référentiels autoritatifs et historisés (P0 si nécessaires au cloisonnement)
- **Statut :** partielle.
- **Preuves :** `rh-socle` (structures, agents, organisation) ; annuaire persistant alimenté par le jeton ; libellés figés dans l'historique.
- **Écarts et actions :** pas de synchronisation (SCIM, API d'administration), « Limites connues » ; référentiel tenu à la main pendant le pilote.
- **Rattachement :** L2 (besoin réel), L9.

### DAT-02 — Conservation, archivage, retrait (P0 obligations)
- **Statut :** à faire.
- **Preuves :** historique jamais purgé (« conservation : chantier 23 ») ; `DEFAR_ANNUAIRE_CONSERVATION`, `DEFAR_APPELS_CONSERVATION`.
- **Rattachement :** L6 (chantier 23).

### DAT-03 — Reprise de données et import/export (P1 ; P0 au démarrage)
- **Statut :** partielle (conçue, non réalisée).
- **Preuves :** `docs/conception-reprise.md` (21 décisions, six étapes, retenues par délégation) : contrôle à blanc, tout ou rien par lot, identité par clé métier, lots journalisés, fenêtre fixée par l'exploitant, famille `reprise`.
- **Écarts et actions :** réaliser ; l'export de réversibilité n'y est pas.
- **Rattachement :** **L1** (premier lot recommandé).

### BUS-01 — Administration fonctionnelle en service (P1)
- **Statut :** partielle.
- **Preuves :** page `/parametres`, droits d'écriture des paramètres, valeur journalisée ; listes de référence éditables ; écriture de l'organisation réservée.
- **Écarts et actions :** pas de date d'effet ni d'approbation d'un changement sensible.
- **Rattachement :** L6.

### BUS-02 — Délégation et suppléance (P1)
- **Statut :** à faire (chantier 20 ; `delegation` acceptée sans effet, relevée au bon).
- **Rattachement :** L6.

### BUS-03 — Documents, éditions, communications (P1/P2)
- **Statut :** partielle (largement avancée).
- **Preuves :** document d'un enregistrement depuis un gabarit PDF, figé par `produce`, code de vérification, signature par le rendu seul (jamais une preuve, dit au bon) ; notifications dans l'application.
- **Écarts et actions :** aucun courriel n'est envoyé (chantier 17) ; rapports et exports (`conception-rapports.md`).
- **Rattachement :** L1 (après la reprise), L6.

### IA-02 — Gouverner l'usage institutionnel de l'IA (P0 usages activés)
- **Statut :** partielle.
- **Preuves :** moteurs remplaçables (`src/assistant/moteurs/index.js`) ; outils limités au projet ; scénarios tenus à l'écart masqués.
- **Écarts et actions :** aucune politique écrite sur les données envoyées au fournisseur. Le pilote travaille sur un besoin réel (dépôt privé) : une politique minimale est due avant d'y utiliser l'assistant avec des données institutionnelles (DA-10).
- **Rattachement :** L2.

### IA-03 — Mesurer et maîtriser la consommation IA (P0 appels payants gérés)
- **Statut :** partielle.
- **Preuves :** coût par conversation (tarifs dans `src/assistant/moteurs/api.js`, flux `stream-json` de Claude Code), plafond par session (`--max-budget-usd`, `limites.coutMax`).
- **Écarts et actions :** pas de registre, d'attribution par projet ni de budget hérité. La console « Control Center » de la revue n'existe pas : ne pas la construire avant le Studio Web partagé.
- **Rattachement :** L11.

### IA-04 — Connecteurs multi-fournisseurs et politiques de sélection (P1)
- **Statut :** partielle.
- **Preuves :** trois moteurs (`claude-code`, `api` Anthropic avec `DEFAR_API_URL` pour un relais, `simule`) derrière une même interface.
- **Écarts et actions :** la revue propose cinq connecteurs, un catalogue dynamique et des profils : disproportionné aujourd'hui (P-20). Alternative : un seul adaptateur « compatible OpenAI » quand un besoin réel apparaît, qualifié sur le corpus d'opérations typées.
- **Rattachement :** L11.

### PILOT-01 — Confronter le modèle à une application réelle (P0)
- **Statut :** partielle.
- **Preuves :** premier pilote `conges` (`docs/pilote-conges.md`) ; second pilote validé (`docs/analyse-pilote-formulaires.md`), temps 2 ouvert depuis le 15 décembre 2026, projet dans un dépôt privé.
- **Écarts et actions :** aucune application en service, donc ni modification avec données existantes ni exploitation représentative.
- **Rattachement :** L2.
