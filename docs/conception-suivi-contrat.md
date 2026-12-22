# Suivi des approbations : échéance d'une étape, tour d'un circuit, ordre et filtre de l'historique

> **Statut :** proposée le 21 décembre 2026, **validée par Ismaël le 21 décembre 2026** (« Valider et réaliser » : questions Q1 à Q4 de la section 7 tranchées comme recommandé : `dueAt` aussi dans les tâches, `round` aussi dans les entrées de l'historique, `400` pour un `kind` inconnu, durées fixes sans jours ouvrés) ; **réalisée le 21 décembre 2026, étapes 1 à 3** (note « Réalisation » en fin de document).
> **Origine :** écarts E3, E5 et E6 de [`docs/design/ux-rt/conception-suivi-approbations.md`](design/ux-rt/conception-suivi-approbations.md) (section 6). Décision D-S6 (DA-15) : ajouts **additifs** au contrat, d'abord dans la référence, puis dans `spring-react`.
> **Périmètre :** le contrat (`docs/contrat-api.md`), le moteur de référence (`src/execution/`), `spring-react` et leurs OpenAPI. Il ne touche ni au métamodèle, ni au modèle résolu, ni au client web : les trois composants du suivi viendront à un lot UX à part.

## 1. Le besoin

La maquette UX-RT (étape 6) montre trois choses que le runtime ne sert pas.

| Écart | Ce que la maquette affiche | Ce que le runtime sert aujourd'hui |
|---|---|---|
| **E3** Échéance | « En retard : échéance dépassée le 15 décembre » sur l'étape attendue | `_approval` ne sert que `since`. `GET /api/tasks` sert `late` (un booléen), sans date. |
| **E5** Tour | « Tour 2 · ouvert le 12 décembre », et les tours précédents dans un sélecteur | `_approval` ne dit pas quel circuit ouvert il montre. L'historique porte `run` (un identifiant), mais aucun numéro de tour. |
| **E6** Ordre et filtre | L'historique du plus récent au plus ancien, par pas de 20, filtré par catégorie | `_history` est servi du plus ancien au plus récent, sans filtre. Lire les 20 derniers actes demande de connaître `total`, puis de lire la dernière page. |

Le client pourrait contourner E5 et E6 en lisant tout l'historique. Mais l'historique n'a pas de borne (DEM-004 de la maquette compte 105 entrées), et 200 au plus par page obligent à plusieurs appels. Et le client calculerait alors l'échéance à partir du modèle, ce qui place une règle métier dans le client et contredit la charte.

## 2. Ce que l'on garde

- **Pas de notion nouvelle au modèle.** `timeout` existe déjà sur une étape (`business-lifecycle`), et `run` existe déjà dans l'historique.
- **Mêmes droits.** `_approval` reste lisible par qui lit l'enregistrement. `_history` aussi, par la même règle (décision 2 de `conception-documents.md` : pas de droit propre à l'historique).
- **Aucun changement pour un client existant.** Sans les nouveaux paramètres, les réponses sont identiques, au champ près, à aujourd'hui. Les nouveaux champs ne font qu'**ajouter** des clés.
- **L'historique reste en ajout seul.** Rien n'est réécrit. Un champ calculé au moment de servir (le numéro de tour) n'est jamais stocké.

## 3. Décisions proposées

### E3 : échéance d'une étape

1. **`dueAt` et `late` sur une étape `pending` de `_approval`**, seulement si son étape du modèle déclare `timeout` :
   - `dueAt` vaut `since` plus la durée de `timeout`, en ISO 8601 UTC ;
   - `late` vaut vrai quand l'horloge du serveur atteint `dueAt`.

   L'arithmétique est celle des relances et de `late` dans `GET /api/tasks` : des durées fixes (un jour vaut 24 heures, un mois 30 jours), sans jours ouvrés (`dureeEnMs` de `src/execution/commun.js`). Une étape sans `timeout` ne porte aucune des deux clés. Une étape `waiting` non plus : on ne peut pas annoncer l'échéance d'une étape pas encore ouverte, et ce serait une projection.
2. **`dueAt` aussi dans `GET /api/tasks`**, à côté de `late`, qui ne change pas. « Mes tâches » pourra afficher la date et trier sur elle, sans second appel.
3. **Rien sur les relances ni sur l'escalade.** Ce sont les écarts E7 et E8 : la relance n'est pas une donnée de l'étape servie. Une étape escaladée garde son échéance d'origine.

### E5 : tour d'un circuit

4. **`run` dans `_approval`**, avec la même valeur que le `run` des entrées `step` et `closed` de l'historique. Le client relie ainsi le circuit en cours à ses actes.
5. **`round`, le numéro du tour** (à partir de 1) : le rang de ce circuit ouvert parmi tous ceux du **même circuit** (même `circuit`) ouverts sur l'enregistrement, dans l'ordre d'ouverture. Les circuits clos comptent, qu'ils soient approuvés, refusés ou annulés. Il est servi :
   - dans `_approval` ;
   - dans les entrées `step` et `closed` de l'historique. Il y est **calculé au moment de servir**, depuis les circuits connus du moteur, jamais stocké, ce qui garde l'historique en ajout seul. Une entrée dont le circuit est inconnu du moteur, cas possible d'une entrée reconstituée, ne porte pas `round`.

   Le « tour » de la maquette est ce `round`. Deux circuits différents d'un même enregistrement (deux transitions à approbation) ont chacun leur numérotation.

### E6 : ordre et filtre de l'historique

6. **`order=asc|desc`** sur `GET …/{id}/_history`. Le défaut reste `asc`, comme aujourd'hui. Avec `desc`, la liste est inversée **avant** la pagination : la page 1 contient les actes les plus récents. Toute autre valeur est refusée en `400`.
7. **`kind=`**, une liste séparée par des virgules parmi `created`, `transition`, `step` et `closed`. Le filtre s'applique avant la pagination, et `total` compte les entrées retenues. Une valeur inconnue est refusée en `400` : un filtre mal écrit qui rendrait silencieusement une liste vide ferait croire qu'il ne s'est rien passé. Le filtre réduit ce que l'on voit, jamais ce que l'on a le droit de voir.
8. **Pas de filtre par auteur ni par tour côté serveur pour l'instant.** La maquette les propose, mais sur la page chargée. On les ajoutera sur un besoin mesuré (grille EXT-02, question 2).

### Commun

9. **OpenAPI** dans les deux moteurs :
   - `dueAt` (date-heure), `late`, `run` et `round` dans le schéma `Approbation` ;
   - `dueAt` dans `Tache` ;
   - `round` dans `EntreeHistorique` ;
   - paramètres `order` (énumération) et `kind` (chaîne) sur l'opération `historique.<n>`.
10. **Pas de capacité nouvelle.** Ce ne sont pas des notions du modèle : ce sont des précisions du contrat d'une capacité déjà servie (`historique` pour la cible, et le workflow).
    - `spring-react` les reçoit dans le même chantier.
    - `dotnet-react`, en pause, les rattrapera à sa reprise, comme le reste. Une ligne est ajoutée à son `AVANCEMENT.md`.

## 4. Exemple

```json
"_approval": {
  "transition": "valider", "transitionLabel": "Valider",
  "circuit": "circuit-validation", "label": "Validation d'une demande d'achat",
  "run": "7f3c…", "round": 2,
  "since": "2026-12-12T16:45:00Z",
  "steps": [
    { "label": "Chef de service", "status": "pending", "since": "2026-12-12T16:45:00Z",
      "dueAt": "2026-12-15T16:45:00Z", "late": true, "approvers": [{ "login": "A002", "label": "Moussa Ndiaye" }] },
    { "label": "Contrôle budgétaire", "status": "waiting" },
    { "label": "Direction", "status": "waiting" }
  ],
  "canDecide": true
}
```

`GET …/DEM-004/_history?order=desc&kind=step,closed&size=20` renvoie les décisions d'étape et les clôtures, les plus récentes d'abord. Chacune porte son `round` (1 pour le tour retourné pour correction, 2 pour le tour en cours).

## 5. Preuves attendues

- **Référence** : tests de `src/execution/` :
  - `dueAt` et `late` avant, à et après l'échéance, par `POST /api/essai/horloge` ;
  - une étape sans `timeout` ;
  - `round` sur deux tours d'un même circuit et sur deux circuits différents ;
  - `order` et `kind`, avec pagination, `total` et refus en `400` ;
  - réponses sans paramètres identiques à celles d'avant.
- **`spring-react`** : les mêmes cas dans `HistoriqueTest` et `ProcessusTest`, et les deux OpenAPI comparés.
- **Fabrication** :
  - famille `historique` étendue : `order=desc` rend exactement l'inverse de `asc`, `kind` un sous-ensemble ordonné, `round` égal à celui de l'oracle ;
  - mutants dans `tests/fabrication-documents.test.js`, à côté des mutants existants de la famille.
- **Documentation** : `docs/contrat-api.md` (« `_approval` », « Tâches », « Historique »), `docs/execution.md` et `docs/cibles/spring-react.md`.

## 6. Étapes

1. Contrat et référence : E3, E5 et E6 dans `src/execution/`, OpenAPI, tests, `docs/contrat-api.md`.
2. `spring-react` : `MoteurDeWorkflow`, `Historique` (`ORDER BY "rang" DESC` et filtre en SQL), `OpenApi`, tests.
3. Fabrication : famille `historique` étendue, mutants. Documents de fin de chantier, registre.

## 7. Questions à valider

1. **Q1.** `dueAt` aussi dans `GET /api/tasks` (décision 2) : oui, ou seulement dans `_approval` ?
2. **Q2.** `round` dans les entrées de l'historique, calculé au moment de servir (décision 5) : oui, ou seulement dans `_approval`, le client reconstituant les tours précédents par `run` ?
3. **Q3.** Refus en `400` d'un `kind` inconnu (décision 7), plutôt qu'une valeur ignorée : d'accord ?
4. **Q4.** Durées fixes, sans jours ouvrés (décision 1) : on garde pour l'instant ? Un calendrier des jours ouvrés serait une notion nouvelle, à concevoir à part.

## 8. Réalisation (21 décembre 2026)

1. **Référence** : `echeanceDe` et `toursDe` (`src/execution/workflow.js`) ; `parametresDeLecture`, `round` à la lecture et `order`, `kind` avant la pagination (`src/execution/historique.js`) ; schémas `Approbation`, `Tache`, `EntreeHistorique` et paramètres `ordreHistorique`, `sortesHistorique` (`src/execution/openapi.js`) ; tests `tests/execution-suivi-contrat.test.js`. `dueAt` s'écrit comme `since` (`isoDe` : sans millisecondes nulles).
2. **`spring-react`** : `MoteurDeWorkflow.echeance`, `Approbations.tours` (lecture de `defar_approbation`, sans colonne nouvelle), `Historique.lire` (contrôle des paramètres avant l'accès, filtre et inversion en mémoire sur les lignes déjà lues, comme la pagination ; l'étape 2 prévoyait `ORDER BY "rang" DESC` et le filtre en SQL : la lecture de tout le journal d'un enregistrement reste nécessaire pour `total`, et un journal par enregistrement est court), `OpenApi` ; tests `HistoriqueTest`, `ProcessusTest`, OpenAPI par persona régénérées par `outils/modeles-de-test.sh` et comparées par `EcartsDuContratTest` et `ParametresApplicatifsTest`.
3. **Fabrication** : famille `historique` étendue (après chaque acte : `asc` par défaut, `desc` inverse exact, `kind=step,closed` sous-ensemble ordonné et `total`, `400`, `round` des entrées et de `_approval`), attendus déduits du journal lu et jamais du moteur de référence (le « round égal à celui de l'oracle » de la section 5 devient « round déduit de l'ordre des `run` », plus strict et sans oracle) ; trois mutants dans `tests/fabrication-documents.test.js` (order ignoré, kind ignoré, tours comptés à partir de 0). `dotnet-react`, en pause : une ligne à son `AVANCEMENT.md`.

Pas de capacité nouvelle, pas de changement du métamodèle ni du modèle résolu. Les composants du suivi dans le client web restent au lot UX.

