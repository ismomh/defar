# A. Diagnostic architectural de l'existant

> **Statut :** diagnostic du 15 décembre 2026, à relire par Ismaël. Il s'appuie sur le dépôt (commit `41b46b7`), sur les vérifications exécutées ce jour et sur la CI. Ce n'est pas un audit de sécurité ni un essai de charge.

## 1. En une phrase

defar est **mûr pour concevoir, exécuter et vérifier** une application de gestion sur la référence JavaScript et sur `spring-react`, avec des preuves rares dans ce genre d'outil ; il n'est **pas encore qualifié pour l'exploitation** (évolution d'une application en service, charge, audit probant, livraison gouvernée), et ses piliers « transverses » (Workspace, Analytics, Delivery outillé, Studio partagé) sont aujourd'hui des intentions.

## 2. Ce qui a été vérifié

| Vérification | Résultat |
|---|---|
| `npm test` (fabrique, validateur, moteur de référence, chaîne, assistant, studio, banc) | 3 931 tests : 3 926 réussis, 5 ignorés, 0 échec, 3 min 40 s |
| `npm run valider` sur les sept projets d'exemple, avec `examples/catalogue` | 0 erreur, 0 avertissement pour chacun |
| `npm run scenarios` (référence) | `gestion-salles` 23/23, `suivi-achats` 45/45, `conges` 35/35, `epreuve-primitives` 11/11, `epreuve-cloisonnement` 19/19, `epreuve-documents` 20/20, `guichet-epreuve` 126/126 |
| Banc du studio sur `guichet-epreuve` (dans `npm test`) | toutes les cibles tenues sauf deux consignées : vue objets 159 ms (cible 150), redessin poussé 724 ms (cible 500) |
| CI du commit `3a239ee` (dernier commit de code) | six jobs verts, dont `spring-react` avec PostgreSQL, Keycloak réel et migrations de bout en bout ; `dotnet-react` **rouge** (NU1903 : dépendance vulnérable `Microsoft.Bcl.Cryptography` 10.0.2) |
| Suite Maven de `spring-react` | non rejouée ici ; preuve par la CI verte |

## 3. Cartographie réelle

| Couche | Ce qui existe | Où |
|---|---|---|
| Métamodèle | JSON en fichiers séparés, JSON Schema 2020-12, ressources non JSON à emplacements fermés | `schemas/`, `docs/metamodele.md` |
| Validation | validateur global, anomalies codées en français, capacités activables, différé signalé | `src/validateur*.js`, `src/capacites.js` |
| Résolution | modèle résolu `defar-modele/1` et `/2` avec capacités d'exécution | `src/resolution.js`, `docs/modele-resolu.md` |
| Exécution de référence | moteur en mémoire, même API que la cible, oracle | `src/execution/` |
| Cible de production | socle Spring Boot (26 600 lignes, 68 classes de test), PostgreSQL, OIDC, Flyway, image OCI | `cibles/spring-react/` |
| Client des applications | client générique React + Ant Design, recetté par Playwright | `clients/web/` |
| Vérification | rangs 0 à 5, contrôles dérivés par famille avec mutants, vecteurs inter-moteurs, scénarios tenus à l'écart, bon `defar-bon/1` | `src/fabrication/`, `tests/vecteurs/` |
| Catalogue | `rh-socle`, `business-lifecycle`, `planification`, `integrations`, types d'éléments | `examples/catalogue/` |
| Outillage d'édition | opérations typées (liste fermée), renommage tracé, comparaison métier, verrou d'écriture | `src/edition.js`, `src/ecriture.js` |
| Assistant | outils typés, serveur MCP, trois moteurs (`claude-code`, `api`, `simule`) | `src/assistant/`, `bin/assistant-mcp.js` |
| Studio | serveur local, client en modules ES sur wf, direction « Atelier », édition directe | `src/studio/`, `docs/studio.md` |
| Maquettes et écrans | maquettes wf, aller-retour avec l'éditeur de wf | `src/maquettes/`, `src/ecrans-wf.js`, dépôt `ismomh/wf` |

## 4. Forces à préserver

1. **Le modèle exécuté, pas généré** (P-01, P-02) : une application = socle + modèle résolu + îlots. Rien ne contredit le principe dans le code.
2. **Une sémantique écrite et rejouée par deux moteurs** (P-03) : `docs/execution.md`, `docs/expressions.md`, vecteurs communs ; la référence est l'oracle de la cible.
3. **La preuve avant l'affirmation** (P-16) : contrôle non exécuté = non vérifié ; mutants pour chaque famille de contrôles ; hors champ écrit au bon.
4. **L'IA bornée** (P-05, P-06) : opérations typées, pas d'outil « accepter » pour l'IA, mode Discuter sans écriture, holdouts masqués, péremption et rejeu.
5. **Sécurité serveur sérieuse** (P-13) : OIDC strict, canaux de fuite du cloisonnement traités un par un (9a à 9d), `403`/`404` indiscernables pour un enregistrement invisible.
6. **Fiabilité transactionnelle** (P-18) : événements écrits dans la transaction, verrous, `SKIP LOCKED`, migrations qui refusent plutôt qu'elles ne perdent.
7. **Discipline de conception** : chaque chantier commence par un document de conception validé, chaque étape se clôt par des preuves (nombre de tests, contrôles, bons).
8. **Un studio mesuré** : banc rejoué en CI, cibles chiffrées.

## 5. Limites et risques

Classés par impact sur la charte. « Preuve » renvoie à la matrice B.

| # | Limite ou risque | Principes | Gravité | Où c'est traité |
|---|---|---|---|---|
| R1 | **Évolution d'une application en service non couverte** : renommage de codes, états et transitions, workflows en cours, données transformées (chantier 8) | P-18 | Haute, dès la première mise à jour en service | L3 |
| R2 | **Trace des renommages hors Git** (`.defar/` ignoré) : un projet cloné ou exporté perd ses renommages, la migration suivante les voit comme suppression plus ajout | P-04, P-18 | Haute, silencieuse | DA-02, L3 |
| R3 | **Aucune mesure de charge**, N+1 probable sur l'affichage des liens d'une liste (`Moteur.vue`) | P-16 | Haute avant production | L4 |
| R4 | **Audit probant absent** pour les mutations ordinaires, refus et exports ; historique jamais purgé | P-15 | Haute pour un domaine sensible | L4, L6 (23) |
| R5 | **Livraison non liée à l'artefact** : le bon ne porte ni le digest de l'image ni la version du socle (dépendance `SNAPSHOT`) | P-17 | Moyenne, haute à plusieurs applications | DA-03, L4 |
| R6 | **Exploitation non éprouvée** : Compose et HTTPS derrière un mandataire jamais lancés, restauration non exercée | P-12, P-18 | Moyenne | L4 |
| R7 | **Décisions réalisées « par délégation »** (édition directe, documents, reprise, `includeDescendants`) sans revue humaine explicite | P-05, P-14 | Moyenne (gouvernance) | DA-13 |
| R8 | **CI rouge sur une cible en pause** : le signal rouge devient normal, un vrai échec passerait inaperçu | P-16 | Moyenne | DA-07, L0 |
| R9 | **Usage de l'IA sur un besoin réel sans politique écrite** (pilote en dépôt privé) | P-05, P-06, P-15 | Moyenne | DA-10, L2 |
| R10 | **Studio mono-poste, mono-projet** : pas de collaboration, pas d'accès sans Node.js | P-07 | Moyenne pour l'adoption, faible pour le pilote | L7 |
| R11 | **Documentation d'entrée trop dense** : `CLAUDE.md` pèse 65 Ko et mêle décisions, organisation du code et feuille de route ; trois documents tiennent une feuille de route | — | Moyenne (coût de chaque session, risque d'oubli) | organisation documentaire |
| R12 | Écarts entre documents : rang 6 « Bon » dans `orientation.md` absent du code ; mention de Jmix dans les décisions de `CLAUDE.md` ; `dotnet-react` annoncée « ensuite » | — | Faible | L0 |

## 6. Maturité par pilier

Échelle : **0** absent, **1** intention écrite, **2** conçu, **3** réalisé et vérifié en essai, **4** qualifié pour la production, **5** éprouvé en service. Aucun pilier n'atteint 4 aujourd'hui, faute d'application en service.

| Pilier | Niveau | Ce qui le justifie | Ce qui manque pour le niveau suivant |
|---|---|---|---|
| Studio | 3 | édition directe, revue, assistant, banc en CI | tests avec des analystes ; mode partagé (L7) |
| Runtime | 3 | référence + `spring-react` conformes sur sept projets, Keycloak réel | charge, migration en service, exploitation éprouvée (L3, L4) |
| Catalog | 2-3 | quatre modules, types, activations, versions exigées | gouvernance (maturité, consommateurs), synchronisation des référentiels |
| Assurance | 3 | rangs 0 à 5, mutants, bon, traçabilité des exigences | audit probant, observabilité, preuves liées à l'artefact (L4) |
| Delivery | 2 | image OCI reproductible, compose, procédure de retour | manifeste, environnements, approbation de déploiement (L4, L8) |
| Workspace | 1 | `/api/tasks` par application, API externes | contrat de tâche, portail (L10) |
| Analytics | 1 | agrégats dans les écrans, historique horodaté | définitions de KPI, publications (L10) |

## 7. Matrice de couverture applicative (amorce de POS-05)

Niveaux de la revue : **C** adéquation conceptuelle, **D** démontré dans le studio ou la référence, **S** scénario conforme sur `spring-react`, **Q** qualifié en environnement représentatif.

| Famille | Niveau atteint | Preuve |
|---|---|---|
| Référentiels et annuaires | S | `rh-socle`, listes de référence, reprise conçue |
| Demandes, autorisations, circuits | S | `conges`, `suivi-achats`, `epreuve-cloisonnement` |
| Réservation de ressources | S | `gestion-salles` (conflits par îlot `PasDeChevauchement`) |
| Dossiers et documents signés | S | `epreuve-documents` (gabarit PDF, visas, code de vérification) |
| Formulaires internes en nombre | D | `guichet-epreuve` (référence seulement), second pilote en cours |
| Traitements planifiés et appels sortants | S | `epreuve-primitives` |
| Reporting, tableaux de bord | C | agrégats ; rapports à concevoir |
| Satellite d'ERP | C | services sortants ; aucune démonstration |
| Aucune famille | Q | aucune application qualifiée en production |

## 8. Décisions à prendre maintenant pour ne pas compromettre l'avenir

Détaillées dans le registre E ([`docs/decisions/registre.md`](../decisions/registre.md)). Les plus engageantes :

- **DA-02** versionner la trace des renommages dans le projet (avant toute application en service) ;
- **DA-03** lier le bon à l'artefact et aux versions du socle (avant la première livraison de production) ;
- **DA-04** garder un seul axe d'organisation tant que le pilote n'exige pas mieux ;
- **DA-06** faire évoluer le studio actuel vers le Studio Web, sans réécriture ;
- **DA-13** revoir les décisions prises par délégation.
