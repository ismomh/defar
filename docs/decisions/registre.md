# Registre des décisions d'architecture

> **Statut :** créé le 15 décembre 2026. Il **indexe** les décisions ; il ne les recopie pas. La décision complète reste dans sa conception (`docs/conception-*.md`) ou dans `CLAUDE.md`.
> **Règle (charte, section 9) :** une décision structurante cite les principes concernés, les options étudiées, ses conséquences et ses preuves. Un agent ne modifie pas un principe ; il ne prend pas seul une décision qui engage fortement l'avenir.

> **Revue externe à examiner :** [recommandations de ChatGPT sur DA-01 à DA-14 et les décisions par délégation](revue-chatgpt-registre.md), 15 décembre 2026. Propositions à arbitrer par Ismaël ; les statuts ci-dessous restent inchangés. Synthèse et arbitrages proposés par Claude Code : [arbitrage-revue-registre.md](arbitrage-revue-registre.md) (même date, à valider).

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
| Cloisonnement par structure | 9 déc. 2026 | `docs/conception-cloisonnement.md` | P-13 |
| Studio à l'échelle | 9 déc. 2026 | `docs/conception-studio-echelle.md` | P-07 |
| Charte des principes P-01 à P-20 | 15 déc. 2026 | `ARCHITECTURE-PRINCIPLES.md` | — |
| Reprise de données, 21 décisions arbitrées (9 sans changement, 8 renforcées ou précisées, 4 amendées : 4, 5, 9, 17 ; première version en CSV seul) | 15 déc. 2026 | `docs/conception-reprise.md`, section 0 | P-05, P-13, P-14 |

### 3.2 Par délégation, à revoir par Ismaël (DA-13)

| Décision | Date | Source | Ce qu'Ismaël doit trancher |
|---|---|---|---|
| Édition directe, seize décisions | 9 déc. 2026 (réalisée le 14) | `docs/conception-edition-directe.md` | confirmer ; points douteux de la section 20 à éprouver au pilote |
| Défaut `includeDescendants: false` | 9 déc. 2026 | `docs/conception-cloisonnement.md` | confirmé par délégation, à confronter à l'organigramme réel. *Correction proposée (revue du 15 déc.) : la clé `includeDescendants` (décision 8) est validée le 9 déc. ; seule sa valeur par défaut, écart de réalisation (remarque 6), reste à confirmer.* |
| Antennes sous leur site (décision 3) | 9 déc. 2026 | `docs/conception-cloisonnement.md` | à confirmer sur l'organigramme réel du pilote. *Correction proposée : décision validée le 9 déc. avec les quatorze autres ; à classer en 3.1 avec sa réserve (organigramme réel).* |
| Documents, historique, référence séquentielle, 21 décisions | 14 déc. 2026 (réalisées le 15) | `docs/conception-documents.md` | confirmer, en particulier la décision 15 (ressources non JSON, qui amende « métadonnées en JSON ») |
| Décision 8 amendée (spécimen déposé par un `field` d'un écran `form`) | 15 déc. 2026 | `docs/conception-documents.md` | confirmer |
| Reprise de données, 21 décisions | 14 déc. 2026, **validées avec amendements par Ismaël le 15 déc. 2026** | `docs/conception-reprise.md`, section 0 | tranché (voir 3.1) ; restent à valider les maquettes UX-R1 et UX-R2. *Correction proposée : retirer cette ligne au profit du renvoi vers 3.1.* |

## 4. Décisions proposées par cette mission

Chaque fiche : contexte, options, recommandation, conséquences, principes. Les décisions **DA-02, DA-04, DA-06 et DA-13** engagent fortement l'avenir.

### DA-01 — Identité stable de chaque application
- **Contexte :** GOV-01, INT-01, OPS-01, DEL-05 supposent qu'une application soit désignée de la même façon dans le bon, les journaux, les catalogues et les inventaires.
- **Options :** (a) le `name` de `app.json`, déjà unique et utilisé comme audience OIDC et clé des verrous ; (b) un identifiant opaque en plus.
- **Recommandation :** (a), sans rien ajouter au schéma ; écrire la règle « le `name` d'une application ne change pas » et la faire vérifier par le validateur au moment du chantier 8.
- **Principes :** P-08, P-17. **Coût :** nul aujourd'hui.

### DA-02 — Versionner la trace des renommages dans le projet
- **Contexte :** la trace vit dans `<projet>/.defar/propositions/`, exclu par `.gitignore` ; un projet cloné, exporté ou modifié à la main la perd, et la migration suivante transforme un renommage en suppression plus ajout (`À DÉCIDER`). Contradiction avec P-04 (projet exportable, historisé) et P-18.
- **Options :** (a) un fichier `renames.json` (ou une rubrique du manifeste) écrit par l'outillage à la publication d'un brouillon, versionné avec le projet, lu par `src/fabrication/renommages.js` ; (b) garder `.defar/` et le versionner en entier (il contient aussi verrous, dépôts et brouillons) ; (c) ne rien changer et documenter.
- **Recommandation :** (a), conçu au chantier 8 (L3), avant la première mise à jour d'une application en service.
- **Conséquences :** un nouveau fichier du projet (schéma, validateur, renommage des renommages) ; compatibilité : lire aussi l'ancienne trace.
- **Principes :** P-04, P-18.

### DA-03 — Lier le bon de livraison à l'artefact
- **Contexte :** le bon porte l'empreinte du modèle et la version de la fabrique, pas la version du socle (dépendance `SNAPSHOT`), ni celle du client, ni le digest de l'image. P-17 exige qu'une livraison soit identifiable et reproductible.
- **Options :** (a) champs facultatifs ajoutés à `defar-bon/1` (`socle`, `client`, `artefacts[]` avec digest) et un manifeste de livraison séparé ; (b) un format `defar-bon/2`.
- **Recommandation :** (a), compatible ; publier des versions du socle et du client (fin du `SNAPSHOT` pour une livraison de production).
- **Principes :** P-16, P-17. **Lot :** L4.

### DA-04 — Site, pays et dimensions du cloisonnement
- **Contexte :** SEC-05 demande des dimensions indépendantes (structure, site, pays, rattachements multiples). La décision 6 du pilote, validée, et la décision 3 du cloisonnement font du site un niveau de l'arbre, sur un seul axe.
- **Options :** (a) garder un seul axe, confronté au pilote ; ajouter une dimension seulement si un cas réel l'exige ; (b) concevoir dès maintenant des portées par attribut (ABAC ciblé).
- **Recommandation :** (a). Le noyau ne connaît ni « site » ni « pays » (`{ level }` est générique) : la porte reste ouverte sans coût. Si le pilote montre une structure à plusieurs sites ou un agent multi-sites, ouvrir une conception dédiée.
- **Principes :** P-13, P-20. **Lot :** L2.

### DA-05 — Journal probant des mutations
- **Contexte :** SEC-04 ; aujourd'hui `_audit` (dernier auteur), historique du cycle de vie, journal des paramètres.
- **Options :** (a) une table en ajout seul écrite dans la transaction de la mutation, attributs journalisés choisis par le modèle, refus journalisés hors transaction ; (b) déléguer à la base (journalisation PostgreSQL) ; (c) événements vers un système externe.
- **Recommandation :** concevoir (a) au L4 pour les opérations critiques du pilote, avec la conservation du chantier 23. Ne pas confondre avec la télémétrie.
- **Principes :** P-15, P-13.

### DA-06 — Chemin vers le Studio Web
- **Contexte :** UX-04 à UX-08 ; le studio est un serveur Node local (`127.0.0.1`, jeton par lancement), un projet, un brouillon.
- **Options :** (a) faire évoluer ce serveur (OIDC, espaces par projet, Git géré côté serveur, isolation des aperçus et de l'assistant) ; (b) réécrire un studio sur la pile de production ; (c) un studio local distribué sans installation (application de bureau).
- **Recommandation :** (a). Le client en modules ES, l'API découpée et le verrou d'écriture existent déjà ; la réécriture dupliquerait le moteur (contraire à P-20).
- **Conséquences :** sécurité d'un service partagé (P0) ; modèle de comptes et de droits sur les projets (question ouverte 6 de `docs/studio.md`).
- **Principes :** P-04, P-07, P-11, P-14. **Lot :** L7, conception après L4.

### DA-07 — CI d'une cible en pause
- **Contexte :** le job `dotnet-react` échoue (NU1903, dépendance vulnérable) alors que la cible est en pause.
- **Options :** (a) déclencher ce job seulement à la main ou quand `cibles/dotnet-react/` change ; (b) mettre à jour la dépendance (touche une cible en pause) ; (c) laisser rouge.
- **Recommandation :** (a), avec une ligne dans `docs/cibles/seconde-cible.md` ; (b) à la reprise de la cible.
- **Principes :** P-16 (un rouge permanent masque un vrai échec). **Lot :** L0.
- **Statut :** appliquée le 15 décembre 2026 dans le lot L0, choisi par Ismaël comme premier lot : job déplacé dans `.github/workflows/ci-dotnet-react.yml`, déclenché à la main ou par un changement de `cibles/dotnet-react/`. Réversible : remettre le job dans `ci.yml`.

### DA-08 — Base des contrats publics
- **Contexte :** INT-01, INT-07.
- **Recommandation :** partir de `/api/external/v{n}` et de l'OpenAPI existants ; pas de nouveau format avant L9.
- **Principes :** P-10, P-20.

### DA-09 — Observabilité
- **Recommandation :** Micrometer et OpenTelemetry (déjà disponibles avec Spring Boot) quand le chantier 12 viendra ; dès L4, seulement la version du modèle, du socle et de l'application dans la santé et les journaux.
- **Principes :** P-15, P-20.

### DA-10 — Politique minimale d'usage de l'IA
- **Contexte :** le second pilote porte un besoin réel (dépôt privé) ; IA-02 est P0 dès que l'IA touche des données institutionnelles.
- **Recommandation :** une page courte avant le temps 2 : quelles données peuvent aller au fournisseur (modèle, pas de données de production), fournisseur et contrat utilisés, ce qui est conservé, qui peut lancer l'assistant. Le reste d'IA-02 à IA-04 au L11.
- **Principes :** P-05, P-06, P-15.

### DA-11 — Livraison des événements
- **Recommandation :** constater que `defar_evenement` est une boîte d'envoi transactionnelle et l'écrire (au moins une fois, ordre par enregistrement, profondeur bornée) ; aucun broker.
- **Principes :** P-11, P-20.

### DA-12 — Fournisseurs d'IA
- **Contexte :** IA-04 propose cinq connecteurs, un catalogue dynamique et des profils.
- **Recommandation :** garder l'interface des moteurs ; ajouter un adaptateur « compatible OpenAI » seulement sur besoin réel, qualifié sur le corpus des opérations typées et leurs refus. Pas de catalogue dynamique avant le Studio Web partagé.
- **Principes :** P-06, P-20.

### DA-13 — Revue des décisions prises par délégation
- **Contexte :** voir 3.2. P-05 et P-14 : une décision engageante est humaine et explicite.
- **Recommandation :** Ismaël confirme ou amende chaque ligne ; à l'avenir, une conception retenue par délégation n'est réalisée qu'après une relecture, sauf urgence notée.

### DA-14 — Exigence d'assurance sur une transition (SEC-07)
- **Recommandation :** ne rien concevoir avant une exigence métier ; noter qu'elle prendrait la forme d'une exigence d'assurance sur une transition, vérifiée côté serveur avec l'IAM (RFC 9470), jamais d'un code saisi dans l'application.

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
