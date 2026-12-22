# Écarter le bénéficiaire des approbateurs, et refuser les filtres qu'une base ne sait pas exécuter

> **Statut :** proposée le 22 décembre 2026, **validée par Ismaël le 22 décembre 2026** (questions Q1 à Q4 de la section 8 tranchées comme recommandé). Réalisation : section 9.
> **Origine :** décision D-H5 (DA-17, [`docs/decisions/registre.md`](decisions/registre.md)), pour la partie A ; limite constatée sous D-H6, pour la partie B. Essais du 22 décembre 2026 sur une copie jetable, avec le moteur de référence.
> **Périmètre :** partie A, une option de circuit dans `business-lifecycle` ; partie B, un contrôle du validateur. Les deux sont indépendantes et peuvent être validées séparément. Le cumul de deux étapes par une même personne reste hors champ (D-H5 : attendre le pilote), comme la délégation (chantier 20).

## 1. Le besoin

**A. Approuver une demande faite pour soi.** Awa soumet une réservation dont Fatou est le demandeur. Fatou est aussi gestionnaire : elle l'approuve, et la demande est validée. Le moteur n'écarte que l'auteur de la soumission (`openedBy`) et, pour une reprise, l'auteur déclaré. Le second pilote prévoit des demandes pour un tiers (E12 de [`analyse-pilote-formulaires.md`](analyse-pilote-formulaires.md)) : le cas se présentera.

**B. Un filtre accepté qui ne montre rien.** Un comité saisi comme liste de membres (relation plusieurs-plusieurs), avec un rôle filtré par `currentUser` sur cette liste : le validateur ne dit rien, et les membres ne voient aucun dossier. D'après le code, `spring-react` refuse ce filtre à l'exécution (`TraducteurFiltres`). L'analyste l'apprend donc trop tard.

En cherchant où placer ce refus, j'ai constaté que [`expressions.md`](expressions.md) annonce déjà une erreur du validateur, `filtre-non-traduisible`, pour tout filtre hors du sous-ensemble traduisible. **Ce contrôle n'existe pas dans `src/`** : un filtre avec `some` passe, lui aussi, sans remarque. La fonction qui analyse les opérateurs existe (`operateursNonTraduisibles`, `src/evaluation.js`), mais seuls les filtres reçus par l'API l'emploient.

## 2. Partie A : l'option `excludeApprovers`

```json
"approvals": {
  "validation": {
    "label": "Validation de la demande",
    "excludeApprovers": ["beneficiaire"],
    "steps": [ … ]
  }
}
```

1. **Une liste de relations de l'entité, sur le circuit.** Chaque nom désigne une relation vers une personne (`manyToOne` ou `oneToOne` vers l'entité de `auth.user`). La personne désignée par l'enregistrement n'est approbatrice d'aucune étape de ce circuit. L'option est facultative ; sans elle, rien ne change.
   - Écarté : la mettre sur chaque étape. Une étape oubliée rouvrirait la faille.
   - Écarté : écarter d'office toute personne citée par l'enregistrement. Un responsable de projet est cité et doit pouvoir approuver.
   - Écarté : un chemin (`dossier.beneficiaire`) ou une liste de personnes. Aucun cas connu ; l'ajout resterait possible sans rupture.
2. **Toutes les désignations sont concernées** : par rôle, par personne, par règle, et par l'escalade (`escalateTo`).
3. **Indépendante d'`allowSelfApproval`.** Celle-ci ne lève que l'écart de l'auteur. Si l'auteur est aussi le bénéficiaire et que l'option le cite, il reste écarté : la règle écrite l'emporte.
4. **Vérifiée à l'ouverture de l'étape, à l'escalade et à chaque décision.** Le champ peut changer pendant l'attente, si l'état est modifiable. La liste des approbateurs reste figée, mais la personne devenue bénéficiaire ne décide plus : `canDecide` est faux, sa tâche disparaît, son accord répond `403`. C'est la règle déjà suivie pour un rôle perdu ([`execution.md`](execution.md), « Approbateur désigné par rôle »).
   - Une personne qui cesse d'être bénéficiaire n'est pas ajoutée à une étape déjà ouverte.
   - Le filtre `awaitingDecision` et `awaiting` de l'essai gardent la liste figée, comme pour un rôle perdu.
5. **Une étape vidée par l'exclusion attend ; elle n'est jamais passée.** Avec `onNoApprover: "skip"`, l'essai montre le danger : Fatou écartée, seule gestionnaire, son étape est passée et la demande est **validée sans l'accord du gestionnaire**. Proposition : `skip` ne joue que si personne n'était désigné avant cette exclusion. Sinon l'étape reste en attente, comme avec `block`.
   - L'étape repart seule quand un autre approbateur existe : la recherche est déjà relancée à chaque passage des échéances.
   - Une étape sans approbateur n'est pas escaladée aujourd'hui. Cela ne change pas : l'analyste prévoit un second porteur du rôle, ou une transition d'annulation.
   - L'écart de l'auteur garde son comportement actuel (`skip` passe l'étape), pour ne changer aucun circuit existant. Voir Q2.
6. **Un champ vide n'écarte personne.** L'auteur, lui, reste écarté par la règle existante. Le validateur ne rend pas la relation obligatoire.
7. **Le refus n'est pas fermé.** Si la transition `onReject` donne un rôle que le bénéficiaire porte, il peut encore refuser sa propre demande. C'est sans danger : l'option empêche de s'accorder quelque chose, pas d'y renoncer.
8. **La lecture n'est pas touchée.** La personne écartée n'obtient pas la lecture accordée aux approbateurs désignés ; elle lit selon ses rôles.
9. **Reprise de données.** La prévision des circuits (`previsionDesCircuits`) applique l'exclusion : une étape d'emblée sans approbateur refuse la ligne (`circuit-sans-approbateur`), comme aujourd'hui.

### Modèle résolu et capacité

10. **`business-lifecycle` 2.6.0**, propriété additive. Le modèle résolu ne porte `excludeApprovers` que si elle est déclarée : les modèles existants restent identiques à l'octet.
11. **Capacité d'exécution `excludedApprovers/1`**, requise seulement quand un circuit emploie l'option, donc `defar-modele/2`. Un socle qui ne connaît pas l'option doit **refuser de démarrer**, jamais l'ignorer : une séparation des tâches promise et non tenue serait pire qu'absente. `dotnet-react`, en pause, refusera donc ces modèles.
    - Pas de capacité de projet à activer : l'option appartient à une capacité déjà activée.
12. **Aucun changement du contrat d'API.** `_approval`, `canDecide`, `_allowed` et les tâches reflètent déjà la liste et le droit de décider.

### Validateur et outillage

13. Validateur du type : `reference-inconnue` si la relation n'existe pas ; `exclusion-invalide` si elle mène à plusieurs personnes ou à une autre entité que celle des utilisateurs, ou si `auth.user` manque.
14. Descripteur de référence `/approvals/*/excludeApprovers/*`, de genre `membre` : renommage et « Utilisé par » suivent d'eux-mêmes.
15. `modifierCircuit` accepte `excludeApprovers`. Studio : dans la surface d'un circuit, un champ « N'approuvent jamais » qui propose les seules relations vers une personne. Comparaison : « le bénéficiaire ne peut plus approuver ». L'assistant reçoit la même propriété.
16. Bon de livraison : pas de section nouvelle. Les contrôles ci-dessous suffisent.

### Grille EXT-02

| Question | Réponse |
|---|---|
| Un mécanisme existant suffit-il ? | Non. Une règle `approver` à implémenter pourrait retirer la personne, mais demande du code, étape par étape, et n'est pas revérifiée à la décision. Une garde `when` sur la transition ne connaît pas l'approbateur parmi d'autres et bloquerait après coup. |
| Besoin récurrent ? | Oui : les demandes pour un tiers du pilote (E12). |
| Compris sans code ? | Oui : « le bénéficiaire n'approuve jamais ». |
| Portable et testable ? | Oui : même règle dans les deux moteurs, scénarios et contrôles dérivés. |
| Migrations, sécurité, petites applications ? | Aucune table modifiée ; option absente, aucun effet. |
| Principes | P-13 (contrôle côté serveur), P-14 (séparation des responsabilités), P-20 (pas de notion générale d'incompatibilité). |

## 3. Partie B : le validateur refuse un filtre non traduisible

1. **Le contrôle documenté est réalisé.** Erreur `filtre-non-traduisible` quand un filtre du modèle emploie un opérateur, ou une forme, hors du sous-ensemble d'[`expressions.md`](expressions.md) (`operateursNonTraduisibles`).
2. **Il refuse aussi une relation vers plusieurs**, sous le même code, dans une expression (`{ "var": "membres" }`, `membres.matricule`) comme dans l'argument `field` de `currentUser`. Message proposé : « « membres » désigne plusieurs enregistrements : un filtre ne suit que les relations vers un seul ; pour un comité, donner un rôle à ses membres ».
3. **Lieux** : filtres de rôle (`roles.json`), règles d'usage `filter`, et règles `condition` quand un filtre les appelle, de proche en proche. Une condition employée ailleurs garde toutes ses possibilités.
4. **Pas une prise en charge des comités.** Filtrer sur une liste de membres demanderait une requête d'existence dans les deux moteurs, et ne se conçoit que sur un cas réel (D-H6). Un comité s'exprime aujourd'hui par un rôle applicatif.
5. **Même trou à l'API de la référence.** Le filtre d'un client `{ "rule": ["currentUser", { "field": "membres" }] }` y répond `200` et une liste vide, alors que le même chemin écrit en `var` est refusé en `400`. Il sera refusé de même.
6. **Aucun exemple n'est touché.** Les huit projets d'exemple comptent 97 filtres à expression ou par `currentUser` ; aucun ne sort du sous-ensemble.

Hors de cette partie : `currentUser` sur un champ qui ne désigne pas une personne (`objet`, `salle`) est lui aussi accepté sans remarque. Voir Q4.

## 4. Écart relevé dans `spring-react`

À l'escalade, la référence écarte l'auteur et l'auteur déclaré d'une reprise. `MoteurDeWorkflow` n'écarte que l'auteur : lu dans le code, pas exécuté. Un auteur déclaré pourrait donc y devenir approbateur par escalade, contrairement à [`conception-reprise.md`](conception-reprise.md). L'étape 3 réécrit cette ligne ; elle corrigera l'écart et l'éprouvera.

## 5. Ce que les essais ont montré

Prototype de la partie A dans la référence, sur une copie jetable de `gestion-salles` ; les 23 scénarios existants y passent toujours.

| Cas | Résultat |
|---|---|
| Sans l'option, Fatou approuve la demande faite pour elle | `200`, demande validée |
| Avec l'option et `block` | étape en attente sans approbateur ; accord de Fatou `403` |
| Avec l'option et `skip`, sans la décision 5 | étape passée, demande **validée sans l'accord du gestionnaire** |
| Avec l'option et `skip`, avec la décision 5 | étape en attente ; accord de Fatou `403` |
| Fatou devient bénéficiaire après l'ouverture | `canDecide` faux, accord `403` |
| Demande faite pour quelqu'un d'autre (témoin) | Fatou approuve normalement |
| Escalade vers le rôle de Fatou, demande faite pour elle | Fatou n'est pas ajoutée (elle l'est sans l'option) |

## 6. Preuves attendues

- **Scénarios** : le cas d'Awa et Fatou, dans `epreuve-documents` ou `gestion-salles`, joué sur la référence et `spring-react`, avec son témoin.
- **Tests de la référence** : les cas de la section 5, plus parallèle, désignation par personne et par règle, `allowSelfApproval` combinée, champ vide, reprise.
- **`spring-react`** : les mêmes cas dans `ProcessusTest`, dont l'auteur déclaré à l'escalade ; refus de démarrer sans la capacité.
- **Contrôles dérivés** : la personne désignée par le champ n'est jamais parmi les approbateurs et son accord répond `403` ; un mutant ignore l'option, un autre passe l'étape vidée.
- **Validateur** : un cas par anomalie, par mutation de l'exemple de référence ; les projets d'exemple restent valides.

## 7. Étapes

1. **Partie B** : contrôle du validateur, refus à l'API de la référence, tests, `docs/validateur.md`. Courte et indépendante.
2. **Option dans le modèle et la référence** : schéma, validateur du type, résolution, capacité, moteur, tests, documentation.
3. **`spring-react`** : chargeur, moteur, écart de la section 4, tests.
4. **Fabrication et outillage** : contrôles et mutants, scénario d'exemple, opération typée, studio, comparaison, assistant ; documents de fin.

## 8. Questions à valider

1. **Q1.** L'option se pose sur le circuit entier, pas sur chaque étape (décision 1). *Recommandation : oui.*
2. **Q2.** Une étape vidée par l'exclusion attend, même avec `skip` (décision 5). Le même risque existe déjà pour l'auteur : avec `skip`, une étape dont il est le seul approbateur est passée. *Recommandation : oui pour l'option, et ne pas changer le cas de l'auteur ici, car des circuits existants peuvent s'y appuyer.*
3. **Q3.** Le validateur refuse tous les filtres non traduisibles, comme le dit déjà la documentation, et pas seulement ceux sur une liste (partie B, décision 1). *Recommandation : oui.*
4. **Q4.** Refuser aussi `currentUser` sur un champ qui ne mène pas à une personne ? *Recommandation : oui, en erreur. Un attribut texte qui porte l'identifiant de connexion ne retient rien (essayé) ; aucun projet d'exemple n'emploie cette forme.*

## 9. Réalisation

1. **Partie B (22 décembre 2026)** : `src/validateur-filtres.js` (codes `filtre-non-traduisible` et `champ-sans-personne`), appelé après les paramètres ; refus à l'API de la référence d'une relation vers plusieurs désignée par `currentUser` ou lue par une règle du filtre (`controlerReglesDuFiltre`). Précision trouvée en réalisant : `spring-react` évalue en mémoire le filtre d'une **liste** qui lit un attribut calculé, et `suivi-achats` s'en sert (`enDepassement`). Cette forme reste admise ; elle est refusée dans le filtre d'un rôle et d'un minuteur, qui n'ont pas ce repli. Tests `tests/validateur-filtres.test.js`.
2. **Partie A, modèle et référence (22 décembre 2026)** : `business-lifecycle` 2.6.0 (`excludeApprovers`, descripteur, `verifierPersonne` du contexte des validateurs de type), capacité `excludedApprovers/1`, `designer`, `exclus` et `attend` de `src/execution/workflow.js`. Tests `tests/exclusion-approbateurs.test.js`.
3. **`spring-react` (22 décembre 2026)** : `MoteurDeWorkflow`, `Workflows`, `ChargeurModele`. L'écart de la section 4 était réel : le test de l'auteur déclaré à l'escalade échoue sur l'ancienne écriture, et passe désormais. Tests `ExclusionDesApprobateursTest`, sur PostgreSQL.
4. **Fabrication et outillage (22 décembre 2026)** : famille de contrôles `exclusions` et deux mutants (`tests/fabrication-exclusions.test.js`), la famille `portee` tenant compte de l'option ; `modifierCircuit`, assistant, comparaison, maquettes ; cases « N'approuvent jamais » du circuit dans le studio. Le scénario témoin est dans `epreuve-documents` (`beneficiaire-jamais-approbateur`), qui reçoit une relation `beneficiaire`, et non dans `gestion-salles`, qui reste en `defar-modele/1`. La comparaison dit « personnes écartées des approbateurs « Bénéficiaire » ajoutées », comme pour les autres propriétés d'un circuit.

**Précision apportée en réalisant.** Une personne à la fois auteur, bénéficiaire et seule approbatrice : l'écart de l'auteur, appliqué d'abord, aurait laissé `skip` passer l'étape et valider sa demande sans accord. L'option l'emporte (décisions 3 et 5) : l'étape attend. Un auteur que l'option n'écarte pas garde le comportement d'avant.

**Limites.** La famille `exclusions` ne contrôle que les approbateurs attendus dès l'ouverture du circuit ; les étapes suivantes, l'escalade et le changement du champ pendant l'attente sont éprouvés par les tests des deux moteurs. Une étape vidée n'est pas escaladée : l'analyste prévoit un second porteur du rôle ou une transition d'annulation.
