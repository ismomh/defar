# G. Premier lot de réalisation recommandé

> Livrable G de la consolidation du 15 décembre 2026. Statut : **recommandation à valider par Ismaël**. Rien n'est engagé avant sa réponse.

## 1. Recommandation

**Un L0 court (gouvernance et hygiène), puis L1 : la reprise de données (chantier 3), telle que conçue dans [`docs/conception-reprise.md`](../conception-reprise.md).**

Pourquoi ce choix plutôt qu'un lot tiré des priorités de la revue v14 :

1. **C'est la suite déjà validée.** L'ordre du 8 décembre 2026 place la reprise au rang 7, juste après les documents, réalisés les 14 et 15 décembre. La conception existe (21 décisions, six étapes, tests attendus) ; changer d'ordre maintenant coûterait une conception à refaire.
2. **C'est un manque réel pour le pilote.** Sans reprise, une application démarre vide ; le second pilote (rang 8) et toute mise en service en ont besoin (recommandation DAT-03, couverte « à faire » dans la matrice B).
3. **Elle exerce la chaîne entière sans la changer** : schéma, validateur, référence, `spring-react`, famille de contrôles, bon, outillage, Studio. C'est un bon test de la méthode « éclairée sur le modèle, éteinte sur le code ».
4. **Les priorités hautes de la revue** (identité d'application, trace de renommage versionnée, bon lié aux artefacts, journal des mutations) relèvent du chantier 8 (L3) et du rang 10 (L4) : elles gagnent à être conçues ensemble, après la reprise, plutôt qu'en pièces détachées maintenant. Les décisions qui les cadrent (DA-01 à DA-05) peuvent être **prises dès maintenant** sans code.

## 2. L0 — Gouvernance et hygiène

| # | Travail | Critère d'acceptation |
|---|---|---|
| L0.1 | Relecture des livrables A à G par Ismaël | chaque livrable validé, amendé ou rejeté ; statut noté dans `docs/consolidation/README.md` |
| L0.2 | Feuille de route : [`docs/feuille-de-route.md`](../feuille-de-route.md) devient la seule feuille de route, ou est rejetée | une seule source citée par `CLAUDE.md` et `orientation.md` |
| L0.3 | CI de `dotnet-react` (DA-07) | la CI des cibles actives est verte ; l'échec NU1903 de la cible en pause ne bloque plus (job manuel ou déclenché par chemin), sans toucher au code de la cible |
| L0.4 | Corrections documentaires | `orientation.md` à jour sur le rang 6 ; mention de Jmix et « `dotnet-react` ensuite » de `CLAUDE.md` alignées sur la pause ; garantie de livraison des événements (au moins une fois, après la transaction, idempotence attendue des abonnés) écrite dans `docs/execution.md` |
| L0.5 | Décisions DA-01 à DA-05 et DA-13 tranchées | chaque décision a un statut dans `docs/decisions/registre.md` |

Aucun changement d'exécution dans L0, hormis le fichier de CI (L0.3), qui ne touche ni le modèle ni les moteurs.

## 3. L1 — Reprise de données

### Préalable

- Ismaël confirme ou amende les **21 décisions** de `conception-reprise.md`, retenues par délégation le 14 décembre 2026 (DA-13). En particulier : l'exemption nommée qui déroge à l'application d'office des règles `validation` (décision qui amende une décision de `CLAUDE.md`), le tout ou rien d'un lot, la fenêtre fixée par l'exploitant, `rh-socle` 1.6.0 avec export en `write`. *Fait le 15 décembre 2026 : validées avec amendements (`conception-reprise.md`, section 0).*
- Le brief **UX-R1** (page « Reprise de données ») est validé dans Claude Design **avant** la partie client de l'étape 2 ; le brief **UX-R2** (vue « Reprises » du Studio) **avant** l'étape 5. Les étapes 1, 3 et 4 n'ont pas d'interface et peuvent avancer pendant ce temps.

### Étapes et critères d'acceptation

Ce sont les six étapes de la section 15 de la conception, avec des critères vérifiables :

| Étape | Contenu | Critères d'acceptation |
|---|---|---|
| 1 | Lecteurs CSV et xlsx, conversions | vecteurs `tests/vecteurs/import.json` passés par la référence ; borne de décompression et octets Windows-1252 non définis refusés par test ; aucun changement de modèle |
| 2 | Déclaration, validateur, exécution de référence, client | `imports.schema.json` avec exemples valides et invalides ; codes de la section 5 couverts par mutation ; descripteurs ajoutés à `REFERENCES_NOYAU` **et** `utilisations.js` (test « Utilisé par » d'une reprise) ; routes et ordre des contrôles de la section 7 vérifiés un par un ; `_import` et entrée d'historique ; projet `examples/epreuve-reprise/` valide avec ses scénarios verts ; page client conforme à la maquette UX-R1 validée |
| 3 | `spring-react` | scénarios de `epreuve-reprise` au rang 3 ; `VecteursImportTest` ; verrou sans attente (`409 import-busy`) testé ; projet fabriqué en CI ; mesures de la section 10 consignées |
| 4 | Chaîne | famille `reprise` avec modèles altérés détectés ; section « Reprise de données » du bon avec réserves des exemptions |
| 5 | Outillage | 19 opérations typées avec refus codés ; `renommer` de sorte `reprise` ; vue et fiche du Studio conformes à UX-R2 ; assistant sans accès aux octets ni au dépôt |
| 6 | Documents de fin | `orientation.md`, `programme-version-utilisable.md`, `CLAUDE.md` proposés à jour |

### Critères communs à chaque étape

- `npm test` vert (référence actuelle : 3 931 tests, 3 926 réussis, 5 ignorés, 0 échec) ;
- job « Studio dans un navigateur » et banc du studio dans leurs cibles (écarts existants consignés : vue objets 159 ms pour 150, redessin poussé 724 ms pour 500) ;
- les sept projets d'exemple valides, sans changement de leurs scénarios ;
- CI des cibles actives verte ;
- aucune notion acceptée par un schéma avant d'être exécutée par la référence.

### Sortie de L1

Une application peut être démarrée avec les données de l'ancien outil, dans la référence et dans `spring-react`, et le bon de livraison dit ce qui a été repris et sous quelles réserves. Ensuite seulement : `conception-rapports.md`.

## 4. Alternatives écartées (à reconsidérer si Ismaël le souhaite)

| Alternative | Gain | Coût |
|---|---|---|
| Chantier 8 (migration des données) d'abord | sécurise la mise à jour d'une application en service, adresse les recommandations MIG-01 à MIG-04 et DA-01/02 | la reprise attend ; aucune application n'est encore en service, le risque n'est pas encore présent |
| Lot « maturité production » (L4) d'abord | mise en production plus tôt | sans reprise ni migration, une mise en production resterait sans données et sans évolution sûre |
| Studio Web (L7) d'abord | collaboration | décision DA-06 non prise ; change l'architecture de l'outillage ; hors de l'ordre validé |
