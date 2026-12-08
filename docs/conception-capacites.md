# Conception : capacités activables par projet

Document de conception du 8 décembre 2026, **à valider avant tout code**. Il traite le chantier 15 de la note « Vers une première version utilisable : seize chantiers ». L'ordre et les six décisions de [`programme-version-utilisable.md`](programme-version-utilisable.md) ont été validés le même jour. Ce chantier se **réalise après l'étape 8** des primitives d'exécution ([`conception-primitives.md`](conception-primitives.md), section 19), qui modifie les mêmes fichiers (`src/validateur.js`, `src/edition.js`, `src/assistant/outils.js`, le studio).

Les numéros de ligne datent du 8 décembre 2026. `src/fabrication/chaine.js`, `cibles.js`, `controles.js` et `bon.js` sont en cours de modification par les étapes 4 et 5, et `bon-primitives.js` n'est pas encore suivi par git : pour eux, les lignes citées sont celles de l'arbre de travail et peuvent bouger.

## 1. Décisions qui reviennent à Ismaël

1. **Vocabulaire : un mot par sens.** Une **capacité** est ce que le projet active. Une **capacité d'exécution** est une entrée versionnée de `capabilities` du modèle résolu (`timers/1`) ; celle-ci ne change pas. Le projet déclare ses activations sous une clé distincte, `activations`, de forme `{ "<capacité>": true | false }`, qui n'est jamais recopiée dans le modèle résolu.
   Raison : `capabilities` est déjà lu au sens « requis » par `moteur.js`:46-49 et par `chaine.js`:139 et 166-171. La forme de la note (`capabilities.enabled`) mettrait `planification` à l'endroit où un socle attend `timers/1`. Un objet de booléens rend impossible l'état « activée et désactivée à la fois ».
2. **Granularité : une notion du noyau, ou un module du catalogue qui se déclare capacité.** Une capacité du catalogue s'active par sa seule présence dans `modules.catalog`, comme aujourd'hui. `activations` ne porte que les capacités du noyau.
   Raison : une capacité par module ferait doublon avec `modules.catalog` et `dependsOn`, et ne couvrirait ni les notifications, ni les agrégats, ni `dataScope`. De plus, un module de contenu comme `rh-socle` n'est pas une capacité : il ajoute ses entités et ses écrans même quand rien ne s'en sert.
3. **Classement (section 5) : le cycle de vie est « par défaut », pas « cœur ».** Cœur : domaine, écrans, rôles, règles, événements et abonnements. Par défaut : `business-lifecycle`, notifications, agrégats, fichiers, API externes. Au besoin : `planification`, `integrations`, puis les capacités des chantiers suivants.
   Raison : `CLAUDE.md` fait du workflow un type fourni par un module du catalogue. Le classer au cœur entérinerait son câblage dans le noyau (`resolution.js`:329). Les trois applications le déclarent déjà, donc ce classement ne leur coûte rien.
4. **Un relevé, à côté des anomalies.** Une capacité activée mais inutilisée, et une notion sans effet, ne sont **pas** des avertissements. Le validateur rend un relevé (`releve`), que le studio affiche comme information et que le bon reprend.
   Raison : tout avertissement devient une réserve du bon (`chaine.js`:125), et l'exemple de référence doit rester à zéro anomalie (`tests/validateur.test.js`:59-63). C'est cette même impasse qui a empêché d'émettre `option-sans-effet` (`docs/validateur.md`:216).
5. **Signaler le différé, sans tolérer le silence (section 8).** Une table fermée de la plateforme liste les notions acceptées mais non exécutées. Si la notion promet une restriction (`dataScope`), le validateur émet l'**erreur** `notion-differee`. Sinon, elle va au relevé et devient une réserve du bon. Une entrée est retirée quand la référence exécute la notion, avec une capacité d'exécution versionnée (`dataScope/1`) si la notion vit dans un objet déjà présent dans `/1`.
   Raison : une entité « cloisonnée » servie sans cloisonnement est une fuite de données. Les socles ignorent les clés inconnues à l'intérieur des objets (`moteur.js`:41-53 ne contrôle que le premier niveau ; `Meta.java`:164-165), donc seule une capacité d'exécution fait refuser un socle qui ne sait pas faire.
6. **L'assistant propose toujours une activation comme une ligne soumise à l'analyste** (point 4 de la note), avec ce qu'elle implique. En revanche, et contrairement à la note, son schéma d'opérations **n'est pas filtré** : sa consigne nomme les capacités activées et disponibles, et le validateur refuse l'usage d'une capacité non activée sur l'état cumulé. Le studio, lui, masque les vues et les opérations concernées.
   Raison : le schéma est calculé une fois (`outils.js`:107-113), et le serveur MCP sert une liste fixe (`bin/assistant-mcp.js`:44, 50). Un schéma filtré serait périmé dès la première activation acceptée, et il empêcherait d'activer et d'utiliser dans une même proposition.
7. **Pas de politique d'organisation pour l'instant** (point 2 de la note). Est « disponible » une capacité du catalogue présente dans le dossier du catalogue. Toutes les capacités du noyau sont disponibles.
   Raison : il n'existe ni index du catalogue ni fichier propre à une organisation (`projet.js`:12, 278-282). Pour interdire une capacité, une organisation retire le module de son catalogue, ce qui suffit au pilote.
8. **Le descripteur vit chez son fournisseur.** Pour le catalogue, c'est un bloc `activation` du `module.json`. Pour le noyau, c'est une table de la plateforme dans un nouveau `src/capacites.js`. Le descripteur ne porte pas de version propre.
   Raison : c'est le fournisseur qui sait ce que sa capacité exige, comme pour `elementTypes`. Une version de plus ferait double emploi avec la version du module (ou de la plateforme) et avec celles des capacités d'exécution.

## 2. Contradictions et affirmations de la note à corriger

> **Affirmations fausses de la note (chantier 15 et règles communes).**
> - « Le validateur signale l'usage d'une notion différée » : c'est faux. Aucun code ne le fait, et `option-sans-effet` n'est pas émis (`docs/validateur.md`:216). `docs/orientation.md`:121 le reconnaît. Il n'y a donc rien à « retirer » aujourd'hui, et ce chantier crée le mécanisme.
> - « Un module l'utilise en déclarant une dépendance avec `uses` » : c'est `dependsOn` qui donne l'accès. Sans dépendance, l'usage est une erreur (`dependance-non-declaree`, `validateur.js`:341, 855, 996 ; `type-element-inconnu`, `validateur.js`:701). `uses` ne fait qu'avertir (`absent-de-uses`, `validateur.js`:346, 706), et seulement si la dépendance déclare un `uses`.
> - « Export de liste », capacité activée par défaut : cette notion n'existe pas dans le modèle. On a seulement la valeur `export` d'un bouton (`schemas/screen.schema.json`:97), exécutée par le client (`clients/web/src/rendu/Bouton.tsx`:184-200 ; `Tableau.tsx`:26, 225), sans route ni scénario. Le validateur ne peut pas en faire une capacité. Le sujet appartient au chantier 2.
> - « Capacité activée et inutilisée : point d'attention, pas une erreur » : dans le code, un point d'attention **est** un avertissement (`src/studio/studio.js`:279 ; `revue.js`:84), et il devient une réserve. D'où la décision 4.
> - « L'assistant ne voit pas leurs opérations » : ce n'est pas tenable techniquement (décision 6).
>
> **Contradictions avec `CLAUDE.md` ou un document existant.**
> - Le double sens de `capabilities` (décision 1). Le mot désigne déjà autre chose : les capacités MCP dans `bin/assistant-mcp.js`:44.
> - Le workflow est « fourni par un module du catalogue » (`CLAUDE.md`), mais il est câblé dans le noyau : aiguillage par nom (`validateur.js`:644 ; `resolution.js`:329), rubrique `workflows` de `/1`, schéma par défaut (`edition.js`:78), notifications intégrées ajoutées à tout modèle (`resolution.js`:18-30, 106-108). Ce chantier ne lève pas ce câblage (`conception-primitives.md`, section 17) ; il range le cycle de vie en « par défaut » (décision 3).
> - `docs/conception-agregats.md`:371 écrit « le cloisonnement par `dataScope` reste différé et signalé ». C'est faux : il n'est pas signalé (`validateur.js`:448-450 ne contrôle que la référence).
> - `docs/orientation.md`:121 range les « API externes » parmi les notions à différer. Elles sont exécutées (`src/execution/api.js`:181-182).
> - `conception-primitives.md`, section 16, retient `option-sans-effet` ⚠ pour `retries` et `deadLetter`, mais il n'est pas émis. La décision 4 le remplace par une entrée au relevé et une réserve. C'est déjà ce que fait l'étape 5 (`bon-primitives.js`:89-94).
> - « Ce qui dit qu'une cible exécute un type est le socle, pas le module » (`schemas/module.schema.json`:175). Le descripteur (décision 8) le respecte : il dit ce que la capacité **requiert**, et la cible dit ce qu'elle **sait** faire (`cibles.js`:13).

## 3. Point de départ

- **Activation.** La racine d'`app.json` est fermée (`schemas/app.schema.json`:140) ; `modules.catalog` est une liste `{ name, version }` (l. 56-68). Seuls les modules déclarés sont chargés (`projet.js`:261-264, 278-282), puis un usage exige `dependsOn` (section 2). Un module du catalogue dont personne ne dépend n'est pas signalé. `ajouterDependance` écrit aussi `modules.catalog` (`edition.js`:356-357) : c'est déjà une activation implicite par opération typée.
- **Usage.** `capacitesRequises` déduit les capacités d'exécution du modèle résolu (`primitives.js`:284-292), et `formatMinimal` passe en `defar-modele/2` dès qu'il y en a une (`resolution.js`:445-455). La résolution échoue sur un projet invalide : le validateur a besoin de son propre relevé, sur le projet chargé.
- **Pas de correspondance un pour un.** `services/1` vient du type `service` **et** de la réaction `callService` du noyau ; `systemTransitions/1` de la réaction `transition` **et** du champ `system` du workflow ; le workflow lui-même est dans `/1`.
- **Moteurs.** `spring-react` ne lit que `/1` (`Modele.java`:43 ; `ChargeurModele.java`:55-56) et ne lit pas `dataScope` (`ChargeurModele.java`:117-118), alors que la référence sert `behaviors` tel quel (`src/execution/meta.js`:120) : leurs métadonnées divergent déjà.

## 4. Disponible, activée, utilisée

| Notion | Qui la fixe | Où | Comment on la connaît |
|---|---|---|---|
| **Disponible** | la plateforme ; le dossier du catalogue | `src/capacites.js` ; les `module.json` qui portent `activation` | le chargement indexe tout le dossier du catalogue sans charger les modules (comme `resumerCatalogue`, `outils.js`:265-279) |
| **Activée** | le projet | `activations` (noyau) ; `modules.catalog` (catalogue) | l'état d'`app.json` fait foi ; pas d'historique, la trace n'est pas versionnée (`.gitignore`:11) |
| **Utilisée** | le modèle | relevé sur le projet chargé ; `capabilities` du modèle résolu pour la cible | `releverCapacites(projet)`, recoupé par un test avec `capacitesRequises` |

| Capacité | Fournie par | Capacités d'exécution que son usage peut requérir |
|---|---|---|
| `business-lifecycle` (cycle de vie, approbations) | catalogue | aucune (`/1`) ; `systemTransitions/1` si une transition porte `system` ou qu'une réaction `transition` l'appelle |
| `planification` (traitements planifiés) | catalogue | `timers/1` |
| `integrations` (appels sortants) | catalogue | `services/1` (type `service`, réaction `callService`) |
| module fournissant un type sans traducteur | catalogue | `element:<module>:<type>/<version>` |
| `notifications`, `aggregates`, `files`, `externalApi` | noyau | aucune (`/1`) |

Une réaction du noyau compte comme usage de la capacité dont elle vise l'élément (`callService` → `integrations`, `transition` → `business-lifecycle`). **Cohérence**, vérifiée par un test sur les quatre applications : toute capacité d'exécution requise est couverte par le descripteur d'une capacité utilisée ; sinon c'est un défaut de la plateforme.

**Noms dans le code** : `CAPACITES_DU_NOYAU`, `releverCapacites` ; `CAPACITES` de `primitives.js`:278 devient `CAPACITES_D_EXECUTION` (renommage mécanique, une fois l'étape 8 faite).

## 5. Classement

**Principe.**
- **Cœur** : sans quoi aucune application de gestion n'existe ; jamais désactivable (le schéma refuse son nom dans `activations`).
- **Par défaut** : fréquente, exécutée dans `/1` par toutes les cibles, sans exigence d'exploitation **hors de l'application** (ni réseau, ni secret, ni tiers). Activée si le projet ne dit rien ; désactivable si rien ne l'utilise.
- **Au besoin** : exigence d'exploitation hors de l'application (réseau, secrets, ponctualité, instance unique, tiers), restriction sensible, ou usage rare.

Pour une capacité du catalogue, « par défaut » ne peut pas signifier « activée sans rien écrire », puisque le module doit être déclaré pour être chargé. Cela signifie : proposée d'office à la création d'un projet, comme ligne d'une proposition (décision 6).

| Notion | Preuve | Niveau | Pourquoi |
|---|---|---|---|
| Domaine (entités, relations, énumérations, clés, contraintes, calculés, `audit`/`softDelete`/`optimisticLock`), `referenceList` | `domain.schema.json`:111-115 ; `resolution.js`:184 | cœur | pas d'application sans objets |
| Fonctionnalités, menu, écrans (six gabarits dont `calendar` et `wizard`), `field`, `button`, `table`, `kpi` compté, `export`, `print` | `screen.schema.json`:14, 97 | cœur | vocabulaire d'écran, sans exigence d'exploitation |
| Rôles, filtres de rôle, règles nommées, opérateurs, règles de la plateforme | `src/regles.js`:9-20 | cœur | partout |
| Événements (`emit`, `lifecycle`, `external`), abonnements (`create`, `callApi`, `toImplement`), personnalisation `hide` | `subscriptions.schema.json`:35-78 ; `resolution.js`:113-114 | cœur | la colle des traitements ; `external` n'est qu'une visibilité |
| **Cycle de vie et approbations** | `business-lifecycle` | **par défaut** (catalogue) | décision 3 |
| **Notifications** : `notifications.json`, réaction `notify`, `notify` d'un workflow | `subscriptions.schema.json`:41 | **par défaut** (noyau) | les trois applications ; les modèles intégrés des approbations (`resolution.js`:18-30) relèvent de `business-lifecycle` |
| **Agrégats** : `measure`, `group`, `chart` | `screen.schema.json`:129, 136 | **par défaut** (noyau) | bloc de vocabulaire avec sa route ; seule `conges` |
| **Fichiers** : `file`, `image` | `domain.schema.json`:144 | **par défaut** (noyau) | exigence **dans** l'application, à dire au bon : stockage, `DEFAR_FICHIERS_*`, volume (`docs/cibles/spring-react.md`:571, 666) ; gestion-salles, suivi-achats |
| **API externes** (`visibility: "external"`) | `src/execution/api.js`:181-182 | **par défaut** (noyau) | exposition à des tiers, à dire au bon ; gestion-salles, suivi-achats |
| **Traitements planifiés** | `planification` | **au besoin** (catalogue) | ponctualité, instance unique, `timers/1` |
| **Appels sortants** | `integrations` | **au besoin** (catalogue) | réseau, secrets, `services/1` |
| `dataScope` | `domain.schema.json`:445 | pas encore une capacité : différé bloquant (section 8) | le chantier 4 en fera une capacité au besoin |

`rh-socle` ne porte pas de descripteur : c'est un module de contenu.

## 6. Déclaration et descripteurs

**`app.json`** (facultatif) : `"activations": { "notifications": false }`.
- Clés : les capacités du noyau hors cœur, en énumération fermée (`propertyNames`) ; valeurs booléennes.
- Clé absente : la capacité suit son niveau. `false` sur une capacité au besoin est redondant, mais permis.
- Jamais de module du catalogue : son activation reste `modules.catalog`.

**`module.json` d'un module du catalogue** (facultatif) :

```json
"activation": {
  "label": "Traitements planifiés", "level": "onDemand",
  "description": "Exécuter à heure fixe un traitement qui émet un événement.",
  "execution": ["timers/1"],
  "exploitation": ["Une seule instance exécute les échéances, ou un verrou partagé."],
  "requires": []
}
```

- `level` : `default` ou `onDemand` (`core` est réservé au noyau).
- `execution` : ce que l'usage **peut** requérir ; le requis réel reste calculé par `capacitesRequises`.
- `exploitation` : des phrases pour le bon et l'assistant, non interprétées.
- `requires` : d'autres capacités, par leur nom.
- Refusé dans un module local, comme le code (`types.js`:101-109).

**Plateforme** : `src/capacites.js` porte `CAPACITES_DU_NOYAU` (mêmes champs, plus les chemins qui détectent un usage), `NOTIONS_DIFFEREES` (section 8) et `releverCapacites`. C'est du JavaScript, comme `REGLES_PLATEFORME`, parce que détecter un usage demande du code. `business-lifecycle` (`default`), `planification` et `integrations` (`onDemand`) reçoivent leur descripteur.

## 7. Règles de validation

| Code | Gravité | Lieu | Quand |
|---|---|---|---|
| (schéma) | erreur | `/activations/<c>` | capacité inconnue ou du cœur, valeur non booléenne |
| `capacite-non-activee` | erreur | premier usage | capacité du noyau utilisée sans être activée ; une anomalie par capacité, qui liste jusqu'à cinq usages et nomme `activerCapacite` |
| `type-element-inconnu` (existant) | erreur | élément, `/type` | inchangé ; message enrichi quand le type vient d'un module disponible au catalogue mais non déclaré (« capacité « Traitements planifiés », non activée ») |
| `dependance-de-capacite` | erreur | `/activations/<c>` ou `/modules/catalog/<i>` | une capacité **utilisée** en requiert (`requires`) une non activée |
| `activation-hors-catalogue` | erreur | `module.json` `/activation` | bloc `activation` dans un module local |
| `notion-differee` | erreur | lieu de la notion | différé bloquant (section 8) ; pas de cascade : la mutation de `tests/validateur.test.js`:96 garde sa seule erreur |

Pour le catalogue, les codes existants suffisent : on ne change que leur message, ce qui épargne les tests par mutation. Une capacité désactivée mais utilisée retombe dans ces mêmes codes ; `desactiverCapacite` refuse avant (section 9).

**Relevé** (décision 4), rendu par `verifierProjet` à côté de `{ valide, anomalies }` (`validateur.js`:51) :

```json
"releve": {
  "capacites": [ { "capacite": "notifications", "level": "default", "origine": "noyau", "activee": true,
                   "source": "niveau", "usages": [ { "fichier": "…", "chemin": "…" } ] } ],
  "differees": [ { "notion": "events.delivery.retries", "fichier": "…", "chemin": "…", "chantier": null } ]
}
```

`source` vaut `niveau`, `activations` ou `modules.catalog`. « Activée et inutilisée » se lit ici (`usages` vide). Le studio ne le montre que pour une activation **écrite** (un `true` explicite, ou un module déclaré dont personne ne dépend) ; un défaut implicite ne produit rien. `npm run valider` affiche le relevé comme « Information ».

**Insertion.** La forme d'`activations` va dans `verifierManifeste` (`validateur.js`:122-197). Le relevé et les codes vont dans un nouveau `src/validateur-capacites.js`, appelé après les modules à côté de `verifierBesoin` (`validateur.js`:111). Il s'appuie sur ce que `resoudreType` a déjà résolu (`validateur.js`:688-709).

## 8. Le signalement du différé

**Définition.** Une notion est différée quand le schéma l'accepte et que le **moteur de référence** ne l'exécute pas. La référence est l'oracle. L'écart entre la référence et une cible relève des capacités d'exécution : refus au rang 2 (`chaine.js`:166-171) ou au démarrage.

**Effets.** Une notion bloquante (elle promet une restriction ou une garantie) donne l'erreur `notion-differee`. Une notion sans effet donne une entrée au relevé, puis une réserve du bon, par notion et par lieu, qui cite le chantier qui l'exécutera.

| Notion (`NOTIONS_DIFFEREES`) | Preuve | Effet | Exécutée par |
|---|---|---|---|
| `behaviors.dataScope` | absente de `src/execution/` ; retirée par `Meta.java`:164-165 | **bloquante** | chantier 4 |
| `behaviors.history: true` | `docs/execution.md`:57 | sans effet | non planifié |
| `delegation` d'une approbation | `workflow.schema.json`:156 ; absente de `src/execution/` | sans effet | non planifié |
| `delivery.retries`, `deadLetter` d'un événement | `conception-primitives.md`, section 16 | sans effet | remplace le texte de `bon-primitives.js`:89-94 |
| personnalisations autres que `hide` | `resolution.js`:113-114 | sans effet | non planifié |
| `delivery` du manifeste | non recopié (`docs/modele-resolu.md`:112), lu par personne | sans effet | chantier 10 |
| `designSystem` hors `primaryColor` | seul `primaryColor` est lu (`clients/web/src/App.tsx`:44-45) | sans effet | chantier 16 |

Le canal `email` reste couvert par la ligne fixe de « Hors du champ » (`chaine.js`:35). Il entrera dans la table quand cette ligne dépendra du modèle.

**Règle de retrait.** Une entrée se retire **dans le commit où la référence exécute la notion**. Si la notion vit dans un objet de `/1`, ce commit ajoute une capacité d'exécution versionnée (`dataScope/1`) à `capacitesRequises`, sans quoi un socle qui l'ignore la retirerait en silence. Un test vérifie que chaque entrée est bien absente de la référence ; il force le retrait. Une notion **nouvelle** acceptée par le schéma avant d'être exécutée s'inscrit dans la table dans le même commit.

**Applications de référence.** Aucune n'utilise `dataScope`. gestion-salles et suivi-achats gagnent au relevé `retries`/`deadLetter` (réserve déjà présente depuis l'étape 5), `delivery` et `designSystem.theme`. Leurs verdicts restent « conformes avec réserves », ce qu'ils sont déjà par la réserve des modules du catalogue (`chaine.js`:293).

## 9. Outillage

**Opérations typées** (`src/edition.js`, à côté d'`ajouterDependance`, l. 340-358) :
- `activerCapacite { capacite, module?, version? }`.
  - Noyau : pour une capacité par défaut mise à `false`, retire la clé ; pour une capacité au besoin, écrit `true`.
  - Catalogue : déclare le module dans `modules.catalog` (`version` obligatoire s'il n'y est pas) et ajoute à `module` la dépendance `uses: ["elementTypes.<t>"…]`, par le code d'`ajouterDependance`.
  - Échoue si la capacité est déjà active, ou si elle est du cœur.
- `desactiverCapacite { capacite }`.
  - Noyau : écrit `false`, ou retire la clé.
  - Catalogue : retire le module de `modules.catalog` et les dépendances qui le visent.
  - **Refuse** s'il reste des usages et les liste ; elle les trouve par la fonction de relevé du validateur, appliquée à l'espace.
- Les effets sont rendus au journal, comme pour `renommer` (`edition.js`:315).
- **Garde** : `ajouter`, `remplacer` et `supprimer` refusent d'écrire `/activations` d'`app.json`, sur le modèle de `refuserTypesDElements` (`edition.js`:212-224).

**Assistant** (l'étape 8 rend la table des opérations dynamique) :
- Les deux opérations entrent dans `PARAMETRES`/`OBLIGATOIRES` (`outils.js`:29, 80, contrôlés l. 104) et dans `OPERATIONS_MANIFESTE` (l. 119).
- `catalogue_resume` montre le bloc `activation` ; le résumé du projet donne le relevé.
- La consigne demande de n'activer une capacité au besoin qu'en citant le besoin.
- La revue d'une ligne d'activation montre les capacités d'exécution, les phrases `exploitation`, et ce que le bon dira.

**Studio** :
- Masque les entrées et les vues d'une capacité non activée (« Cycles de vie », `src/studio/interface.js`:57) et filtre les opérations offertes : il recalcule à chaque page, il n'a donc pas le problème de l'assistant.
- Ajoute une carte « Capacités du projet » à la vue d'ensemble. Le relevé n'entre pas dans la table des anomalies.

**Comparaison métier** :
- `phrasesManifeste` (`comparaison.js`:910) dit « capacité « Notifications » désactivée » ; `activations` rejoint `ignorer` (l. 963).
- Pour un module qui porte `activation`, un ajout dans `modules.catalog` se dit « capacité « Traitements planifiés » activée », et non plus « modules modifiés ».
- `decrireLieu` (`src/lieux.js`:242) nomme la capacité.

**Renommage** : rien à ajouter à `REFERENCES_NOYAU` (`references.js`:38-43). La règle de `CLAUDE.md` vise les références vers des éléments nommés par l'analyste. Un nom de capacité, lui, est un identifiant de la plateforme ou un nom de module, et aucun genre ne renomme un module (`edition.js`:291-316).

## 10. Chaîne et bon

- **Rang 0** : le relevé passe au bon (`bon.capacites`, `bon.differees`). Les réserves du différé sont tirées de la table. Une notion bloquante fait déjà échouer le rang.
- **Rang 2** : rien de nouveau. La cible se fie à `capabilities` du modèle résolu (`chaine.js`:166-171). Une activation inutilisée n'y change rien, puisque `activations` n'est pas recopié (`resolution.js`:72-85).
- **`bon.js`** : chaque bon reçoit une section « Capacités du projet ». Elle donne, pour chaque capacité activée, son niveau, son origine, son usage et les capacités d'exécution requises, puis les phrases `exploitation` des capacités utilisées. La section « Services et traitements planifiés » de l'étape 5 ne change pas.
- **Contrôles dérivés, scénarios** : pas de famille nouvelle. Une capacité n'a pas de comportement propre. Ses règles sont vérifiées par mutation du validateur, son innocuité par « résolution identique avec ou sans activation inutilisée ». Chaque notion garde ses contrôles (`agregats`, `minuteurs`, `appels`).

## 11. Compatibilité

- Les trois applications de référence, `examples/gestion-salles` et `epreuve-primitives` restent valides **sans modification**, avec zéro anomalie. Elles ne déclarent pas `activations`, leurs modules du catalogue sont déjà déclarés, et aucune n'utilise `dataScope`.
- `defar-modele/1` reste identique octet pour octet, puisque rien de ce chantier n'entre dans le modèle résolu. `tests/primitives-resolution.test.js` le vérifie déjà.
- `defar-modele/2` ne change pas : ce chantier n'ajoute aucune capacité d'exécution (`dataScope/1` viendra avec le chantier 4). Les moteurs et `spring-react` ne changent pas non plus.
- Les bons gagnent une section et des réserves, mais leurs verdicts ne changent pas.

## 12. Ordre de réalisation, après l'étape 8

1. **Spécification et schémas** : `docs/metamodele.md`, `schemas.md`, `validateur.md` ; `activations` et `activation` avec leurs cas valides et invalides ; descripteurs du catalogue d'exemple ; `CAPACITES_D_EXECUTION`. Sortie : `npm test` vert, résolutions inchangées.
2. **Relevé et validation** : `src/capacites.js`, `src/validateur-capacites.js`, index du catalogue dans `projet.js`, messages enrichis. Sortie : tests par mutation, zéro anomalie sur les quatre applications, cohérence avec `capacitesRequises`.
3. **Différé** : `NOTIONS_DIFFEREES`, `notion-differee`, test de retrait. Sortie : `dataScope` donne une erreur ; le relevé de gestion-salles est celui de la section 8.
4. **Chaîne et bon**, `docs/fabrication.md`. Sortie : verdicts inchangés.
5. **Édition et comparaison**, `docs/edition.md`.
6. **Assistant et studio**, `docs/assistant.md`, `docs/studio.md`. Sortie : le moteur `simule` active `planification` puis ajoute un `job` dans la même proposition.
7. **Documents** : `CLAUDE.md` ; `orientation.md`:121 ; corrections de `conception-agregats.md`:371 et de la section 16 de `conception-primitives.md`.

**Chaque chantier suivant déclare** sa capacité (nom, niveau, `execution`, `exploitation`, `requires`), son entrée au différé tant que la référence ne l'exécute pas, et une capacité d'exécution versionnée s'il loge dans un objet de `/1`.

| Chantier | Capacité | Niveau | Remarque |
|---|---|---|---|
| 5 paramètres | `parameters` (noyau) | par défaut | `parameters/1` |
| 4 cloisonnement | `dataScope` (noyau) | au besoin | retire l'entrée bloquante ; `dataScope/1` |
| 2 rapports | module `rapports` ou noyau, à trancher par le 2 | au besoin | `requires: ["planification"]` pour un rapport périodique |
| 3 reprise | `import` | au besoin | rôle de reprise, audit |
| 6, 12 | `customComponents`, `usageMetrics` | au besoin | — |
| envoi des courriels | `emailDelivery` | au besoin | SMTP, secrets ; retire la ligne fixe de « Hors du champ » |

## 13. Tests attendus

- **Schéma** : `tests/valides/app/` (`activations` vide ; `notifications: false`) ; `tests/invalides/app/` (capacité inconnue, du cœur, valeur non booléenne) ; `tests/invalides/module/` (`level: core`, champ inconnu) ; attendus dans `attendus.json`.
- **Validateur, par mutation de gestion-salles** (`attendre` exige une seule anomalie, `tests/validateur.test.js`:48-56) : `notifications: false`, `files: false`, ou `aggregates: false` avec une mesure → `capacite-non-activee` ; `dataScope` valide → `notion-differee` ; sur un membre inconnu → la seule `reference-inconnue` ; `activation` dans un module local → `activation-hors-catalogue` ; `job` d'un module disponible non déclaré (`tests/projets/primitives`) → message enrichi ; `dependance-de-capacite` sur un catalogue de test.
- **Relevé** : usages des quatre applications ; `true` explicite inutilisé sans anomalie ; cohérence avec `capacitesRequises` ; différé absent de la référence.
- **Résolution** : identique avec et sans activation inutilisée ; `/1` inchangé.
- **Édition** : activer puis désactiver ; refus de désactiver une capacité utilisée ; activation du catalogue ; garde des génériques ; phrases (`tests/comparaison.test.js`).
- **Chaîne** : section et réserves du bon de gestion-salles. **Assistant** : `tests/assistant.test.js`:35-36 ; « activer puis utiliser » dans une proposition.

## 14. Points douteux

- « Par défaut » pour une capacité du catalogue ne change ni `creerApplication` (`edition.js`:318-327, qui ne déclare aucun module du catalogue), ni `ajouterWorkflow` (`edition.js`:497-507, qui n'ajoute pas la dépendance). Les y faire changer serait commode, mais sort du chantier.
- Les modèles intégrés des approbations sont rattachés à `business-lifecycle`, ce qui permet de désactiver `notifications` dans un projet à approbations. Si l'on veut que les approbations supposent les notifications, il suffit d'un `requires`.
- `files` et `externalApi` ne viennent pas de la note. Sans eux, le noyau n'aurait que `notifications` et `aggregates`.
- Garder aussi `modules.catalog` interdirait d'écrire un `app.json` entier par une opération générique. Or les opérations génériques ont couvert, au pilote, ce que les typées ne savaient pas faire (`docs/pilote-conges.md`:64, 129-131).
- Les réserves sur `designSystem` et `delivery` sont honnêtes, mais bavardes. Une variante les range dans « Hors du champ ».
- Le relevé reste hors des anomalies, ce qui laisse intacts les endroits qui lisent `gravite`. En contrepartie, il n'apparaît pas dans les « anomalies introduites » d'une proposition : la revue doit le lire à part.

## 15. Hors champ

- Politique d'organisation, index du catalogue, plusieurs versions d'un même module.
- Activation par module local, ou partielle (`uses` reste un avertissement).
- Historique des activations (`.gitignore`:11).
- Bascules à l'exécution : l'activation est une décision de conception, figée à la fabrication.
- Validation de `target.options` (`app.schema.json`:20).
- Traduction du workflow par `business-lifecycle` (`conception-primitives.md`, section 17).
- `dotnet-react`, en pause.
