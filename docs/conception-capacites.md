# Conception : capacités activables par projet

Document de conception du 8 décembre 2026. **Validé par Ismaël le 8 décembre 2026 : les neuf décisions de la section 1 sont retenues telles que recommandées.** Il traite le chantier 15 de la note « seize chantiers », dont l'ordre et les six décisions de [`programme-version-utilisable.md`](programme-version-utilisable.md) ont été validés le même jour. Il se **réalise après l'étape 8** des primitives ([`conception-primitives.md`](conception-primitives.md), section 19), qui touche les mêmes fichiers ; la section 3 dit l'état attendu alors. Les numéros de ligne datent du 8 décembre 2026 (commit `6bc6471`).

## 1. Décisions qui reviennent à Ismaël

Décision du 8 décembre 2026 : les neuf recommandations sont retenues.

1. **Vocabulaire : un mot par sens.** Une **capacité** est ce que le projet active ; une **capacité d'exécution** est une entrée versionnée de `capabilities` du modèle résolu (`timers/1`), inchangée. Le projet écrit ses activations sous une clé distincte, `activations: { "<capacité>": true | false }`, jamais recopiée dans le modèle résolu.
   Raison : sinon le même mot désignerait dans `app.json` un choix du projet et dans le modèle résolu une exigence envers la cible (`moteur.js`:46-49, `chaine.js`:166-171) ; la séparation évite la confusion à la relecture et dans l'outillage (aucun socle ne lit `app.json`, `resolution.js`:72-85). Écarté : `capabilities.enabled` (note).
2. **Granularité : une notion du noyau, ou un module du catalogue qui porte un bloc `activation`.** Celle du catalogue s'active par sa présence dans `modules.catalog`, comme aujourd'hui ; `activations` ne porte que le noyau.
   Raison : couvre notifications, agrégats et `dataScope` sans doubler `modules.catalog`. Écarté : une capacité par module (note), qui ferait d'un module de contenu comme `rh-socle` une capacité.
3. **Effet de « par défaut », et classement (section 5).** Noyau : activée si le projet ne dit rien. Catalogue : deux états seulement, déclarée ou non ; le niveau ne règle que la consigne de l'assistant et l'affichage. Cycle de vie : catalogue, `default`. Fichiers et API externes : noyau, par défaut, car le critère porte sur les ressources à fournir, non sur ce qui est exposé.
   Raison : aucune autre lecture n'évite de changer `creerApplication` (`edition.js`:318-327) ou de câbler le workflow au noyau (`resolution.js`:329). Écarté : `creerApplication` ou l'assistant déclarent d'office les capacités du catalogue ; `externalApi` au besoin, qui forcerait `activations.externalApi: true` dans gestion-salles et suivi-achats.
4. **Un relevé, à côté des anomalies.** Une capacité activée et inutilisée, ou une notion sans effet, ne sont **pas** des avertissements : `verifierProjet` rend un `releve`, que le studio affiche comme information et que le bon reprend.
   Raison : tout avertissement autre qu'`exigence-sans-scenario` devient une réserve (`chaine.js`:122-125), et l'exemple de référence reste à zéro anomalie (`tests/validateur.test.js`:59-63). Écarté : une gravité `information`, que le code compte partout comme avertissement (`chaine.js`:122 ; `outils.js`:473).
5. **Signaler le différé (section 8).** Une table fermée liste les notions acceptées sans effet observable dans l'application de référence. Si la notion promet une restriction (`dataScope`) : erreur `notion-differee` ; sinon : relevé, puis réserve.
   Raison : un cloisonnement accepté mais non appliqué est une fuite. Écarté : tout en erreur (casse gestion-salles et suivi-achats, qui déclarent `retries`) ; tout en « Hors du champ » (ligne fixe, qui ne dit pas où).
6. **Assistant : l'activation est toujours une ligne soumise à l'analyste, et le schéma des opérations n'est pas filtré par l'activation.** Il offre les opérations des types de toute capacité **disponible**. Une telle opération échoue, en nommant `activerCapacite`, si son module n'est pas déclaré dans l'état cumulé. Le studio masque les vues et opérations d'une capacité non activée.
   Raison : seul moyen d'« activer puis utiliser » dans une proposition sans `ajouter` générique (`conception-primitives.md`:812), puisque le chargement ne lit le code que des modules déclarés (`projet.js`:278-284). Écarté : schéma filtré (note), soit deux propositions successives.
7. **Pas de politique d'organisation.** Est disponible une capacité du catalogue présente dans le dossier du catalogue, et toute capacité du noyau. Une organisation interdit en retirant le module ; un projet qui s'en sert tombe alors sur `module-catalogue-introuvable` (`projet.js`:88-95), sans mention de capacité.
   Raison : il n'existe aucun fichier propre à une organisation, et ce message suffit au pilote. Écarté : un fichier de politique à côté du catalogue.
8. **Le descripteur vit chez son fournisseur, sans version propre, et ne se durcit pas en silence.** Catalogue : bloc `activation` du `module.json`. Noyau : `CAPACITES_DU_NOYAU` (`src/capacites.js`). Une capacité du noyau ne devient jamais plus stricte (niveau, `requires`) ; pour un module, c'est un changement majeur.
   Raison : le fournisseur sait ce qu'il exige, comme pour `elementTypes`, et les contraintes de `modules.catalog` protègent alors les projets (`validateur.js`:138-140). Écarté : un registre central, séparé des modules.
9. **Désactiver est un interdit de conception.** Le modèle ne peut plus se servir de la capacité, mais l'application fabriquée garde ses routes (`POST /files`, `/notifications` : `api.js`:169-177) et sa page des notifications (`App.tsx`:162). Le bon le dit en toutes lettres.
   Raison : retirer des routes demanderait une information ou une capacité d'exécution dans `/1`, contraire à la décision 1. Écarté : « désactivée = retirée de l'application », à reprendre si un pilote le demande.

## 2. Contradictions et corrections

Les constats validés (`dependsOn` et non `uses`, export de liste, différé non signalé, double sens de `capabilities`, granularité) sont dans [`programme-version-utilisable.md`](programme-version-utilisable.md), section 15, « Affirmations de la note à corriger » et « Contradictions ». Ce document ne les répète pas. S'y ajoutent :

> - **`CLAUDE.md`** : le workflow est « fourni par un module du catalogue », mais il est câblé dans le noyau : aiguillage par nom (`validateur.js`:644 ; `resolution.js`:329), schéma par défaut (`edition.js`:78), notifications intégrées ajoutées à tout modèle (`resolution.js`:18-30, 106-108). Ce chantier ne lève pas ce câblage (`conception-primitives.md`, section 17).
> - **`CLAUDE.md`** fait d'`external` une visibilité, et la section 16 des primitives le confirme. Pourtant, `schemas/events.schema.json`:32 promet « Publié vers des systèmes tiers ».
> - `docs/conception-agregats.md`:371 : le cloisonnement par `dataScope` y est dit « signalé », ce qui est faux (`validateur.js`:448-450 ne contrôle que la référence).
> - `docs/orientation.md`:121 range les API externes parmi les notions à différer. Elles sont exécutées (`src/execution/api.js`:181-182).
> - `option-sans-effet` (`retries`, `deadLetter`) est annoncé par `metamodele.md`:667, dit à décider par `validateur.md`:216 et retenu par la section 16 des primitives (l. 645), mais aucun code ne l'émet. La décision 4 le remplace par le relevé ; la section 8 garde le retrait de ces options « au prochain changement du schéma `events` ».

## 3. Point de départ, et état attendu après l'étape 8

- **Activation.** La racine d'`app.json` est fermée (`app.schema.json`:140). Seuls les modules de `modules.catalog` sont chargés, types fournis compris (`projet.js`:278-284), et un usage exige `dependsOn`. `ajouterDependance` écrit aussi `modules.catalog` (`edition.js`:356-357) : c'est déjà une activation implicite.
- **Usage.** `capacitesRequises` déduit les capacités d'exécution du modèle résolu (`primitives.js`:284-292), sans correspondance un pour un avec les capacités (section 4) ; `formatMinimal` passe en `/2` dès qu'il y en a une (`resolution.js`:445-455). La résolution échoue sur un projet invalide : le validateur a besoin de son propre relevé.
- **Après l'étape 8**, quand ce chantier commence :
  - `spring-react` lit `/2` (chargeur « v2 », étape 6, `conception-primitives.md`:808). Aucune étape ne lui fait lire `dataScope`, qu'il ignore aujourd'hui (`ChargeurModele.java`:117-118).
  - `conges` passe en `/2` (étape 7, l. 126 et 810) et déclare `planification` et `integrations` (l. 483) : deux capacités au besoin, activées sans rien changer. L'argument de la note (« ce qu'elles utilisent est du cœur ou par défaut ») ne vaut donc plus pour `conges`, ni pour `epreuve-primitives`.
  - L'invariance octet pour octet de `/1` (`tests/primitives-resolution.test.js`:187-193) ne vaut plus que pour gestion-salles et suivi-achats, à la version de `business-lifecycle` près (section 6). Pour `conges`, c'est son `/2` de l'étape 7 qui sert de référence.

## 4. Disponible, activée, utilisée

| Notion | Qui la fixe | Où | Comment on la connaît |
|---|---|---|---|
| **Disponible** | plateforme ; dossier du catalogue | `src/capacites.js` ; `module.json` portant `activation` | **lecture des descripteurs** du dossier du catalogue, comme `resumerCatalogue` (`outils.js`:265-279) ; seul code lu : les opérations de types (décision 6) |
| **Activée** | le projet | `activations` (noyau) ; `modules.catalog` (catalogue) | l'état d'`app.json` fait foi ; pas d'historique (`.gitignore`:11) |
| **Utilisée** | le modèle | relevé sur le projet chargé ; `capabilities` du résolu pour la cible | `releverCapacites(projet)` |

| Capacité | Fournie par | Capacités d'exécution que son usage peut requérir |
|---|---|---|
| `business-lifecycle` (cycle de vie, approbations) | catalogue | aucune ; `systemTransitions/1` pour une transition `system` ou une réaction `transition` |
| `planification` | catalogue | `timers/1` |
| `integrations` | catalogue | `services/1` (type `service`, réaction `callService`) |
| `notifications`, `aggregates`, `files`, `externalApi` | noyau | aucune |

Une réaction du noyau compte comme usage de la capacité de l'élément visé (`callService` → `integrations`, `transition` → `business-lifecycle`). **Cohérence**, testée sur les quatre projets : toute capacité d'exécution requise est couverte par le descripteur d'une capacité utilisée, sauf `element:<module>:<type>/<version>` (`primitives.js`:290), qui naît d'un type sans traducteur de n'importe quel module.

**Noms dans le code** : `CAPACITES_DU_NOYAU`, `releverCapacites` ; `CAPACITES` (`primitives.js`:278) devient `CAPACITES_D_EXECUTION`.

## 5. Classement

**Principe.**
- **Cœur** : sans quoi aucune application de gestion n'existe ; jamais désactivable (le schéma refuse son nom dans `activations`).
- **Par défaut** : fréquente, et son usage ordinaire s'exécute dans `/1` sur les cibles en service. Aucune ressource à fournir hors de l'application (hôte à joindre, secret, ponctualité, instance unique). Ce qu'elle expose ou stocke est dit au bon.
- **Au besoin** : une telle ressource à fournir, une restriction sensible, ou un usage rare.

Exceptions dites : `systemTransitions/1` de `business-lifecycle` est une capacité d'exécution, pas une ressource. Les fichiers vont en base par défaut (`application.properties`:33 du gabarit), le dossier partagé (`spring-react.md`:666) n'est qu'une option. `externalApi` s'expose sans rien demander à l'exploitation.

| Notion | Preuve | Niveau | Pourquoi |
|---|---|---|---|
| Domaine (entités, relations, énumérations, clés, contraintes, calculés, comportements sauf `history` et `dataScope`), `referenceList` | `domain.schema.json`:111-115 | cœur | pas d'application sans objets |
| Fonctionnalités, menu, écrans, `kpi` compté, `export`, `print` | `screen.schema.json`:14, 97 | cœur | vocabulaire d'écran |
| Rôles, filtres, règles nommées, opérateurs, règles de la plateforme | `src/regles.js`:9-20 | cœur | partout |
| Événements (`emit`, `lifecycle`, `external`), abonnements (`create`, `callApi`, `toImplement`), `hide` | `subscriptions.schema.json`:35-78 | cœur | `external` est une visibilité (`CLAUDE.md` ; primitives, section 16) |
| **Cycle de vie et approbations** | `business-lifecycle` | **par défaut** (catalogue) | décision 3 ; `requires: ["notifications"]` (section 6) |
| **Notifications** : `notifications.json`, `notify` | `subscriptions.schema.json`:41 | **par défaut** (noyau) | les trois applications |
| **Agrégats** : `measure`, `group`, `chart` | `screen.schema.json`:129, 136 | **par défaut** (noyau) | seule `conges` |
| **Fichiers** : `file`, `image` | `domain.schema.json`:144 | **par défaut** (noyau) | stockage au bon ; gestion-salles, suivi-achats |
| **API externes** (`visibility: "external"`) | `api.js`:181-182 | **par défaut** (noyau) | exposition au bon ; gestion-salles, suivi-achats |
| **Traitements planifiés** | `planification` | **au besoin** (catalogue) | ponctualité, instance unique |
| **Appels sortants** | `integrations` | **au besoin** (catalogue) | réseau, secrets |
| `dataScope` | `domain.schema.json`:445 | différé bloquant (section 8) | le chantier 4 en fera une capacité au besoin |

`rh-socle` ne porte pas de descripteur : c'est un module de contenu.

## 6. Déclaration et descripteurs

**`app.json`** (facultatif) : `"activations": { "notifications": false }`. Les clés sont les capacités du noyau hors cœur, en énumération fermée (`propertyNames`), et les valeurs des booléens. Une clé absente laisse la capacité à son niveau. `false` sur une capacité au besoin est redondant, mais permis. Jamais de module du catalogue.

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
- `execution` : ce que l'usage **peut** requérir (le requis réel vient de `capacitesRequises`) ; `exploitation` : des phrases pour le bon et l'assistant, non interprétées.
- `requires` : d'autres capacités, **sans condition**. Un besoin conditionnel passe par l'usage : un rapport périodique suppose `planification` s'il s'écrit avec un `job`, non par un `requires` du module des rapports.
- Refusé dans un module local, comme le code (`types.js`:101-109).

**Versions.** Le descripteur s'ajoute en version mineure : `business-lifecycle` 2.2.0 (`requires: ["notifications"]`), `planification` et `integrations` 1.1.0. Les contraintes `^2.0` et `^1.0` des exemples restent satisfaites. Une version antérieure, sans bloc, est un module de contenu. La version du module entre dans le modèle résolu (`resolution.js`:119). Le commit régénère donc les modèles embarqués par `spring-react`, dont le test exige l'égalité (`tests/primitives-resolution.test.js`:197-198).

**Plateforme** : `src/capacites.js` porte `CAPACITES_DU_NOYAU` (mêmes champs, plus les chemins qui détectent un usage), `NOTIONS_DIFFEREES` et `releverCapacites`, en JavaScript comme `REGLES_PLATEFORME`.

## 7. Règles de validation

| Code | Gravité | Lieu | Quand |
|---|---|---|---|
| (schéma) | erreur | `/activations/<c>` | capacité inconnue ou du cœur, valeur non booléenne |
| `capacite-non-activee` | erreur | premier usage dans le projet ; `/activations/<c>` d'`app.json` si l'usage est dans un module du catalogue, qu'il nomme | capacité du noyau utilisée sans être activée ; une anomalie par capacité, jusqu'à cinq usages cités, `activerCapacite` nommée |
| `type-element-inconnu` (existant) | erreur | élément, `/type` | inchangé ; message enrichi quand le type vient d'une capacité disponible non déclarée |
| `dependance-de-capacite` | erreur | `/activations/<c>` ou `/modules/catalog/<i>` | une capacité **activée** en requiert une qui ne l'est pas |
| `activation-hors-catalogue` | erreur | `module.json` `/activation` | bloc `activation` dans un module local |
| `notion-differee` | erreur | lieu de la notion | différé bloquant ; pas de cascade (la mutation de `tests/validateur.test.js`:96 garde sa seule erreur) |

Les usages d'un module du catalogue comptent : il ne se vérifie pas dans le projet (`chaine.js`:267), et l'analyste ne peut pas le modifier. L'anomalie va donc sur ce que l'analyste a écrit. Pour le catalogue, les codes existants suffisent ; seul leur message change.

**Sans catalogue** (`catalogue-non-verifie`, `validateur.js`:114-117) : les modules du catalogue ne sont pas chargés (`projet.js`:85). Le relevé marque leurs capacités `verifiee: false`, et aucune anomalie de capacité ne porte sur ce qui n'a pas été chargé.

**Relevé** (décision 4), rendu par `verifierProjet` à côté de `{ valide, anomalies }` (`validateur.js`:51) :

```json
"releve": {
  "capacites": [ { "capacite": "notifications", "level": "default", "origine": "noyau", "activee": true,
                   "source": "niveau", "verifiee": true, "usages": [ { "fichier": "…", "chemin": "…" } ] } ],
  "differees": [ { "notion": "events.delivery.retries", "fichier": "…", "chemin": "…" } ]
}
```

`source` vaut `niveau`, `activations` ou `modules.catalog`. « Activée et inutilisée » (`usages` vide) n'est montrée que pour une activation **écrite**. `npm run valider` affiche le relevé comme « Information ».

**Insertion.** La forme d'`activations` va dans `verifierManifeste` (`validateur.js`:123). Le relevé et les codes vont dans un nouveau `src/validateur-capacites.js`, appelé après les modules à côté de `verifierBesoin` (`validateur.js`:111), qui s'appuie sur `resoudreType` (`validateur.js`:688-709).

## 8. Le signalement du différé

**Définition.** Une notion est différée quand le schéma l'accepte et que l'application de référence (moteur et client générique) n'en tire **aucun effet observable**. Servir une clé telle quelle (`behaviors`, `meta.js`:120) n'est pas un effet. L'écart entre la référence et une cible relève des capacités d'exécution.

**Effets.** Une notion bloquante (elle promet une restriction) donne l'erreur `notion-differee`. Une notion sans effet donne une entrée au relevé puis une réserve du bon, par notion et par lieu.

| Notion (`NOTIONS_DIFFEREES`) | Preuve | Effet | Sonde (constate l'absence d'effet) | Exécutée par |
|---|---|---|---|---|
| `behaviors.dataScope` | absente de `src/execution/` ; ignorée par `ChargeurModele.java`:117-118 | **bloquante** | un utilisateur lit un enregistrement hors de son périmètre | chantier 4 |
| `behaviors.history: true` | `docs/execution.md`:57 | sans effet | aucun historique servi | non planifié |
| `delegation` d'une approbation | `workflow.schema.json`:156 | sans effet | aucune délégation possible | non planifié |
| `delivery.retries`, `deadLetter` d'un événement | primitives, section 16 | sans effet | une réaction en échec est consignée une fois | jamais : l'option quitte le schéma au prochain changement d'`events` |
| personnalisations autres que `hide` | `resolution.js`:113-114 | sans effet | résolution identique avec et sans | non planifié |

**Hors de la table.** `orderedByEntity` est tenu par la livraison aux abonnés (`metamodele.md`:667) ; le bon signale déjà qu'il ne s'étend pas aux appels (`bon-primitives.js`:111). `external` est une visibilité (section 2). `designSystem` (au-delà de `primaryColor`, `App.tsx`:44-45) et `delivery` du manifeste (non recopié, `modele-resolu.md`:112) ne sont pas des notions d'exécution. Le rang 0 leur ajoute une ligne à « Hors du champ » quand le manifeste les porte (chantiers 16 et 10), à côté de la ligne fixe du courriel (`chaine.js`:35).

**Règle de retrait.** Chaque entrée a sa sonde : un test qui constate l'absence d'effet. Quand la notion devient exécutée, la sonde échoue : ce commit retire l'entrée et inverse la sonde. Si la notion vit dans un objet de `/1`, ce commit ajoute aussi une capacité d'exécution versionnée (`dataScope/1`), sans quoi un socle qui l'ignore la retirerait en silence. Une entrée se retire aussi quand le schéma cesse d'accepter la notion (`retries`). Une notion **nouvelle**, acceptée avant d'être exécutée, s'inscrit dans le même commit que son schéma. Un test vérifie que chaque entrée a sa sonde.

**Applications de référence.** Aucune n'utilise `dataScope`. gestion-salles et suivi-achats ont au relevé `retries`/`deadLetter`, dont la réserve existe depuis l'étape 5 : la table remplace le texte de `bon-primitives.js`:90-94. Ils ont aussi au « Hors du champ » `designSystem.theme` et `delivery`. Leurs verdicts restent « conformes avec réserves », ce qu'ils sont déjà (`chaine.js`:293).

## 9. Outillage

**Opérations typées** (`src/edition.js`, à côté d'`ajouterDependance`, l. 340) :
- `activerCapacite { capacite, module?, version? }`.
  - Noyau : retire un `false`, ou écrit `true` pour une capacité au besoin.
  - Catalogue : déclare le module (`version` obligatoire s'il ne l'est pas) et ajoute à `module` la dépendance `uses: ["elementTypes.<t>"…]`, par le code d'`ajouterDependance`.
  - Échoue si la capacité est déjà active ou du cœur, ou si un `requires` n'est pas actif. Le message nomme la capacité à activer d'abord ; il n'y a pas de cascade.
- `desactiverCapacite { capacite }` : écrit `false`, ou retire le module et les dépendances qui le visent. Elle ne cherche pas les usages : une opération est synchrone (`edition.js`:739), charger un projet ne l'est pas (`projet.js`:32 ; `espace.js`:91). Les usages restants sortent en `capacite-non-activee` parmi les `introduites` de `proposer` (`edition.js`:761-773). Écarté : un second relevé, synchrone, à tenir d'accord avec le premier.
- **Garde** : `ajouter`, `remplacer` et `supprimer` refusent d'écrire `/activations` d'`app.json` et d'ajouter à `modules.catalog` un module qui porte `activation`, y compris en écrivant `app.json` entier, sur le modèle de `refuserTypesDElements` (`edition.js`:212-224). Écrire `app.json` entier reste permis quand ces deux parties ne changent pas (`pilote-conges.md`:64).
- **Acceptation partielle.** `accepter` (`outils.js`:544-566) écrit aujourd'hui l'état choisi même invalide. Il refusera une sélection qui introduit un `capacite-non-activee` ou un `dependance-de-capacite` absent de la proposition entière, en nommant la ligne d'activation ; le studio coche ces lignes ensemble.

**Assistant** (l'étape 8 rend la table des opérations dynamique) :
- Les deux opérations entrent dans `PARAMETRES`/`OBLIGATOIRES` (`outils.js`:29, 80) et dans `OPERATIONS_MANIFESTE` (l. 119). Les opérations de types viennent des capacités disponibles (décision 6).
- `catalogue_resume` montre le bloc `activation` ; le résumé du projet donne le relevé.
- La consigne : une capacité au besoin ne s'active qu'en citant le besoin.

**Revue et comparaison**, tirées de la différence d'état, quelle que soit l'opération (`ajouterDependance` compris) :
- Un ajout dans `modules.catalog` d'un module qui porte `activation` se dit « capacité « Traitements planifiés » activée ». `phrasesManifeste` (`comparaison.js`:910) dit « capacité « Notifications » désactivée ». `activations` rejoint `ignorer` (l. 963), et `decrireLieu` (`src/lieux.js`:242) nomme la capacité.
- La ligne montre les capacités d'exécution, les phrases `exploitation` et ce que dira le bon.

**Studio** : il masque les vues (« Cycles de vie », `interface.js`:57) et les opérations d'une capacité non activée, puisqu'il recalcule à chaque page, et ajoute une carte « Capacités du projet ».

**Renommage** : rien à ajouter à `REFERENCES_NOYAU`. Un nom de capacité est un identifiant de la plateforme ou un nom de module, et aucun genre ne renomme un module (`edition.js`:291-316).

## 10. Chaîne et bon

- **Rang 0** : le relevé passe au bon (`bon.capacites`, `bon.differees`) ; une notion bloquante fait échouer le rang.
- **Rang 2** : rien de nouveau ; la cible se fie à `capabilities` (`chaine.js`:166-171).
- **`bon.js`** : une section « Capacités du projet ». Elle donne l'état, le niveau, l'origine, l'usage et les capacités d'exécution de chaque capacité, puis les phrases `exploitation` des capacités utilisées. Une capacité désactivée y est dite « interdite dans le modèle ; l'application garde ses routes » (décision 9). La section « Services et traitements planifiés » de l'étape 5 ne change pas.
- **Contrôles dérivés, scénarios** : pas de famille nouvelle.

## 11. Compatibilité

- Les trois applications de référence et `epreuve-primitives` (quatre projets) restent valides **sans modification**, avec zéro anomalie. Aucune ne déclare `activations`, leurs modules du catalogue sont déclarés, et aucune n'utilise `dataScope`.
- Les modèles résolus ne changent que par la version des trois modules qui reçoivent un descripteur (section 6). Ce chantier n'ajoute rien d'autre au modèle résolu : ni rubrique, ni capacité d'exécution (`dataScope/1` viendra avec le chantier 4). Les moteurs ne changent pas.
- Les bons gagnent une section, des réserves et des lignes « Hors du champ » ; leurs verdicts ne changent pas.

## 12. Ordre de réalisation, après l'étape 8

1. **Spécification et schémas** : `metamodele.md`, `schemas.md`, `validateur.md` ; `activations`, `activation` et leurs cas ; description d'`external` (`events.schema.json`:32) ; descripteurs et versions du catalogue d'exemple, modèles embarqués régénérés ; `CAPACITES_D_EXECUTION`. Sortie : `npm test` vert.
2. **Relevé et validation** : `src/capacites.js`, `src/validateur-capacites.js`, lecture des descripteurs du catalogue dans `projet.js`, messages enrichis. Sortie : mutations, zéro anomalie sur les quatre projets, cohérence avec `capacitesRequises`.
3. **Différé** : `NOTIONS_DIFFEREES`, sondes, `notion-differee`. Sortie : `dataScope` donne une erreur ; le relevé de gestion-salles est celui de la section 8.
4. **Chaîne et bon**, `docs/fabrication.md`. Sortie : verdicts inchangés.
5. **Édition, garde, comparaison**, `docs/edition.md`.
6. **Assistant et studio**, acceptation partielle, `docs/assistant.md`, `docs/studio.md`. Sortie : le moteur `simule` active `planification` puis planifie un `job` par l'opération du type, dans la même proposition.
7. **Documents** : `CLAUDE.md` ; `orientation.md`:121 ; `conception-agregats.md`:371 ; `metamodele.md`:667 ; `validateur.md`:216 ; section 16 de `conception-primitives.md`.

**Chaque chantier suivant déclare** sa capacité (descripteur complet), son entrée au différé avec sa sonde tant que la référence ne l'exécute pas, et une capacité d'exécution versionnée s'il loge dans un objet de `/1`.

| Chantier | Capacité | Niveau | Remarque |
|---|---|---|---|
| 5 paramètres | `settings` (noyau) | par défaut | `settings/1` |
| 4 cloisonnement | `dataScope` (noyau) | au besoin | retire l'entrée bloquante ; `dataScope/1` |
| 2 rapports | module ou noyau, à trancher par le 2 | au besoin | un rapport périodique passe par un `job`, pas par `requires` |
| 3 reprise | `import` | au besoin | rôle de reprise, audit |
| 6, 12, courriels | `customComponents`, `usageMetrics`, `emailDelivery` | au besoin | le dernier retire la ligne fixe du courriel |

Amendement du 8 décembre 2026 (`conception-paramètres`, décision 8, validée) : la capacité des paramètres applicatifs s'appelle `settings` (capacité d'exécution `settings/1`), et non `parameters`.

*Étape 1 réalisée le 8 décembre 2026.* Schémas : `activations` dans `schemas/app.schema.json` (énumération fermée `notifications`, `aggregates`, `files`, `externalApi` ; valeurs booléennes), bloc `activation` et `$defs/activation`, `$defs/capabilityName` dans `schemas/module.schema.json`, description d'`external` dans `schemas/events.schema.json` (une visibilité, pas une publication). Cas : `tests/valides/app/` `activations-vide`, `notifications-desactivees` ; `tests/invalides/app/` `activation-capacite-inconnue`, `activation-capacite-du-coeur`, `activation-module-du-catalogue`, `activation-non-booleenne` ; `tests/valides/module/` `capacite-du-catalogue`, `capacite-minimale` ; `tests/invalides/module/` `activation-niveau-coeur`, `activation-champ-inconnu`, `activation-sans-niveau`, `activation-capacite-d-execution-inconnue` (douze cas, erreurs attendues dans `tests/invalides/attendus.json`). Catalogue d'exemple : `business-lifecycle` 2.2.0 (`default`, `systemTransitions/1`, `requires: ["notifications"]`), `planification` 1.1.0 (`onDemand`, `timers/1`) et `integrations` 1.1.0 (`onDemand`, `services/1`). `CAPACITES` devient `CAPACITES_D_EXECUTION` (`src/primitives.js`, importé par `src/execution/moteur.js` et `src/fabrication/cibles.js`). Modèles embarqués par `spring-react` régénérés par `cibles/spring-react/outils/modeles-de-test.sh` : ils ne diffèrent des précédents que par la version des trois modules (gestion-salles et suivi-achats : `business-lifecycle` ; conges et epreuve-primitives : les trois). Spécification : [`metamodele.md`](metamodele.md) (« Capacités activables », manifeste, descripteur, catalogue), [`schemas.md`](schemas.md) (« Capacités activables »), [`validateur.md`](validateur.md) (« Capacités », codes et relevé spécifiés, émis à partir de l'étape 2), [`modele-resolu.md`](modele-resolu.md) (`activations` et `activation` jamais recopiés). Les quatre projets et `guichet-epreuve` restent valides sans modification, à zéro anomalie. **Écarts de réalisation** :

- **Lieu de l'erreur de schéma.** La section 7 place l'erreur d'une capacité inconnue ou du cœur sur `/activations/<c>` ; Ajv la place sur `/activations` (mot-clé `propertyNames`), son message cite les noms admis. Seule la valeur non booléenne est sur `/activations/<c>` (mot-clé `type`). Le code de `src/schemas.js` n'est pas changé pour si peu.
- **Champs obligatoires du descripteur.** La section 6 ne les fixait pas : `label` et `level` le sont ; `description`, `execution`, `exploitation` et `requires` sont facultatifs (listes vides par défaut). `execution` reprend le motif de `capabilities` du modèle résolu (`$ref` vers `primitives/v1.json#/$defs/capability`), si bien qu'une capacité d'exécution nouvelle (`settings/1`, `dataScope/1`) s'inscrit à un seul endroit. `requires` admet un nom de capacité du noyau (camelCase) ou de module (kebab-case) ; son existence relève du validateur (étape 2).
- **Phrases `exploitation`.** Celles de `planification` (instance unique ou verrou, horloge à l'heure) et d'`integrations` (hôtes joignables, adresse et secrets par la configuration) reprennent la colonne « Pourquoi » de la section 5 ; `business-lifecycle` n'en a aucune (sa capacité d'exécution n'est pas une ressource, section 5).
- **`CAPACITES_DU_NOYAU` à l'étape 2.** `src/capacites.js` naît avec le relevé ; d'ici là, l'énumération d'`activations` est la seule liste des capacités du noyau. L'étape 2 ajoute le test qui les garde d'accord.
- **Message de `module-du-type-non-declare`.** Il nomme encore `ajouterDependance` (`src/operations-types.js`) : `activerCapacite` n'existe qu'à l'étape 5, qui changera le message (décision 6).
- **Test de version du catalogue.** `tests/primitives-outillage.test.js` exigeait `planification` en 1.0.0 ; il exige 1.1.0 (version majeure et version du type inchangées), ce que veut la section 6.
- **`dotnet-react`** (en pause) : ses `modele.json` embarqués ne sont pas régénérés ; aucun test ne les compare.

## 13. Tests attendus

- **Schéma** : valides (`activations` vide ; `notifications: false`) ; invalides (capacité inconnue ou du cœur, valeur non booléenne ; `level: core`, champ inconnu).
- **Validateur, par mutation de gestion-salles** (`attendre` : une seule anomalie de la gravité attendue, `tests/validateur.test.js`:48-56) : `files: false`, ou `aggregates: false` avec une mesure → `capacite-non-activee` ; `dataScope` → `notion-differee`, ou seule `reference-inconnue` sur un membre inconnu ; `activation-hors-catalogue` ; capacité désactivée utilisée par un module du catalogue de test → `/activations/<c>` ; `job` d'un module non déclaré → message enrichi ; sans catalogue → seule `catalogue-non-verifie` ; `dependance-de-capacite` sur un catalogue de test.
- **Relevé et résolution** : usages des quatre projets ; `true` inutilisé sans anomalie ; cohérence avec `capacitesRequises` ; sondes ; résolution identique avec ou sans activation inutilisée.
- **Édition** : activer, désactiver ; refus faute d'un `requires` ; désactivation d'une capacité utilisée → `capacite-non-activee` introduite ; garde des génériques (chemin et fichier entier) ; phrases (`tests/comparaison.test.js`).
- **Assistant** : « activer puis utiliser » dans une proposition ; opération d'un type non déclaré refusée ; acceptation partielle sans la ligne d'activation refusée.
- **Chaîne** : section, réserves et « Hors du champ » du bon de gestion-salles.

## 14. Points douteux

- La décision 6 suppose que la table des opérations de l'étape 8 charge celles des types de modules disponibles non déclarés ; noms et coût de chargement à fixer avec elle.
- Le relevé, hors des anomalies, laisse intacts les lecteurs de `gravite`, mais la revue doit le lire à part.
- La garde de l'acceptation partielle ne vise que les codes de capacité. Le cas général existe déjà : une ligne qui cite un élément créé par une ligne refusée est écrite invalide (`outils.js`:563-566). Il sort de ce chantier.
- Une capacité du noyau retirée de la plateforme, ou une capacité au besoin qui deviendrait par défaut, n'est pas traitée : la décision 8 n'interdit que le durcissement.

## 15. Hors champ

- Politique d'organisation, **fichier d'index du catalogue publié**, plusieurs versions d'un même module.
- Activation par module local, ou partielle (`uses` reste un avertissement).
- Historique des activations (`.gitignore`:11).
- Bascules à l'exécution ; retrait des routes d'une capacité désactivée (décision 9) ; validation de `target.options`.
- Traduction du workflow par `business-lifecycle` (primitives, section 17).
- `dotnet-react`, en pause.
