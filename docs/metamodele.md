# Fabrique applicative — Synthèse du métamodèle

Réflexion du 30 novembre et du 1er décembre 2026. Document de travail, à relire et affiner. Mis à jour le 1er décembre avec les décisions prises lors de l'écriture des premiers schémas.

Source : [doc Claude](https://claude.ai/artifact/TLqQx5Rag5DxbxB9hyisZD). Ce fichier en est l'export ; en cas de divergence, c'est le dépôt qui fait foi pour le développement.

## 1. Rappel de l'idée

Une plateforme web pour créer rapidement des applications de gestion interne. L'application est décrite par des métadonnées (modèle de données, écrans, règles de gestion, workflows), puis générée à partir de templates (Jmix/Vaadin aujourd'hui). Les métadonnées forment un langage de haut niveau, indépendant de la stack, réutilisable pour régénérer l'application sur une autre technologie.

L'utilisateur principal est un **analyste** (non développeur) qui spécifie l'application par la discussion et l'interface graphique, avant qu'elle passe entre les mains d'un développeur.

## 2. Format des métadonnées

- Format : JSON, validé par JSON Schema.
- Intérêts : validation automatique, autocomplétion dans les éditeurs, production fiable par les LLM.
- L'humain édite peu le JSON directement : la saisie passe par la discussion et l'interface graphique.
- Organisation en fichiers séparés par bloc, pour des diffs Git lisibles et un travail ciblé des agents.
- Une étape de validation globale vérifie la cohérence entre fichiers (ex. un écran référence une entité existante).

## 3. Structure générale

### Plateforme et projets

- La plateforme héberge plusieurs projets.
- Chaque projet possède un **manifeste** à la racine : nom, version, cible de génération, design system, liste des modules, assemblage du menu.

### Modules

- Une application est composée d'un ou plusieurs modules. Une petite application = un seul module.
- Chaque module a son dossier et déclare ce qu'il **expose** et ce dont il **dépend**.
- Liens entre modules : références directes autorisées uniquement vers les éléments déclarés publics par le module cible, avec dépendance déclarée. Le validateur refuse tout le reste.
- Bénéfice : simplicité pour les applis internes, frontières claires si un module doit un jour devenir un service séparé.

### Désignation des éléments

Décidé le 4 décembre 2026 : les éléments sont désignés par leur **nom** (entité, attribut, règle, transition, écran…), sans identifiant technique caché, pour que les fichiers restent lisibles par un développeur, dans un diff ou par l'IA. **Renommer** est une opération à part entière de l'outillage : elle met à jour d'un bloc toutes les références (y compris dans les autres modules du projet) et laisse une trace dans `renames.json`, à la racine du projet, pour les noms dont dépend une base en service (entité, attribut ou relation, paramètre applicatif, document). Ce fichier n'est écrit que par le renommage et se versionne avec le projet ; une cible y lit quelles données garder sous leur nouveau nom. Le journal de l'opération, plus complet, permet de rejouer le renommage lors d'une intégration et de faire suivre commentaires et tickets. Renommer un élément exporté est un changement cassant pour les modules qui en dépendent. Un renommage fait à la main dans les fichiers est vu comme une suppression suivie d'un ajout ; le validateur signale alors les références cassées.

### Modèles de cycle de vie

Un projet peut garder ses **modèles de cycle de vie** dans `lifecycle-templates.json`, à la racine (DA-44) : des points de départ copiés à la création d'un cycle, jamais liés à lui. Ils ne décrivent pas l'application et n'entrent pas dans le modèle résolu. Voir [`schemas.md`](schemas.md), « Modèles de cycle de vie ».

### Organisation interne d'un module

- Le **domaine** (entités, attributs, relations, contraintes) est partagé au niveau du module.
- Chaque **fonctionnalité** (ex. « Réserver une salle », « Valider une réservation ») regroupe : ses écrans, ses règles de gestion, son workflow, ses points d'entrée. Les rôles qui y ont accès sont déclarés une seule fois, dans `roles.json` du module (voir Sécurité).

## 4. Points d'entrée d'une fonctionnalité

### Menus

- Chaque fonctionnalité déclare ses entrées de menu : identifiant (unique dans le module, cité par le manifeste sous la forme `module:id`), libellé, icône, catégorie suggérée, écran ouvert.
- **Icônes** : un nom de la bibliothèque Tabler, ou une icône du projet (`projet-…`) dessinée dans `icons.json`, à la racine, facultatif ; [`icones.md`](icones.md).
- Le manifeste assemble le menu final : ordre des modules, regroupements, surcharges.
- Les droits s'appliquent automatiquement : sans accès à la fonctionnalité, l'entrée disparaît.

### API

- Une API est un point d'entrée au même titre qu'un écran ; écran et API partagent les mêmes règles et le même workflow.
- Description abstraite : opération, entrées, sorties, entité concernée, rôles ou clients autorisés.
- Génération d'un contrat OpenAPI et de l'implémentation (REST Jmix).
- Visibilité : **interne** (entre applications) ou **externe** (partenaires).
- Authentification déclarée (ex. OAuth2 via Keycloak pour l'externe).
- Versionnage obligatoire pour les API externes.
- À distinguer des éléments exposés aux autres modules en interne.

### Événements

- Échanges asynchrones du type « réservation validée » : voir section 10.

## 5. Extensibilité par types d'éléments

- Chaque élément d'une fonctionnalité a un **type** : écran, API, rapport, job, etc.
- Chaque type est défini par son propre JSON Schema, un validateur facultatif (vérification des références) et un **traducteur** facultatif qui le ramène aux **primitives d'exécution** du noyau (minuteurs, services, abonnements) : voir [`types-elements.md`](types-elements.md) et [`conception-primitives.md`](conception-primitives.md). Il n'y a pas de générateur : le socle d'une cible exécute le modèle résolu (« éteinte sur le code », [`orientation.md`](orientation.md)).
- Ajouter une notion nouvelle = ajouter un schéma, un validateur et un traducteur, sans toucher au noyau ni aux socles, tant qu'elle se ramène aux primitives. Un type sans traducteur reste possible : ses éléments demandent une capacité que la cible déclare et réalise par une extension de socle, relue par un humain.
- Un type a une version (entière, portée par le `$schema` de l'élément) et, au besoin, des migrations appliquées par une opération tracée de l'outillage.
- Un module du catalogue peut **apporter ses propres types d'éléments** (ex. le module moteur de workflow fournit le type `workflow`). Plugins et catalogue sont donc un seul mécanisme ; le noyau reste minimal (projets, modules, domaine).
- Atout pour une publication open source : la communauté peut ajouter ses propres types.

Types candidats à prévoir :

- Traitements planifiés (batchs) : type `job` du module `planification` (minuteurs)
- Appels de services externes : type `service` du module `integrations` (appels sortants) ; la synchronisation vers une table locale reste hors champ
- Notifications (mails, alertes)
- Rapports et exports (PDF, Excel)
- Imports de données : ce n'est pas un type d'élément. La reprise de données depuis un ancien outil est un bloc du noyau (`imports.json` à la racine du module, capacité `import`, au besoin ; `docs/conception-reprise.md`, décision 1), réalisée le 17 décembre 2026 ; voir « Reprise de données ». La synchronisation avec un autre outil reste hors champ
- Audit et historique
- Paramètres de l'application
- Données de référence initiales
- Événements

## 6. Catalogue de modules partagés

- Des modules transverses, spécifiés une fois via le même processus, sont publiés dans un **catalogue** avec une version.
- Un module du catalogue est fait de métadonnées (et, pour un module qui apporte des types d'éléments, du code de l'outillage : validateurs, traducteurs, opérations, migrations) ; il n'a pas d'artefact compilé : le socle d'une cible l'exécute comme le reste du modèle résolu.
- Un projet les référence dans son manifeste par nom et version, comme une dépendance Maven.
- Le module apparaît dans le projet, ses entités publiques sont utilisables, ses entrées de menu s'intègrent. Il n'est pas modifié par le projet.
- Seuls les modules du catalogue fournissent du code ; un module local ne déclare ni validateur, ni traducteur, ni opérations, ni migrations.
- Un module du catalogue peut être une **capacité** (bloc `activation` de son `module.json`) : le projet l'active en le déclarant. Un module sans ce bloc (`rh-socle`) est un module de contenu. Voir « Capacités activables », section 9.

### Personnalisation

- Possible uniquement si le module la prévoit.
- Le module déclare ses **points d'extension** : ajout d'attributs à une entité, masquage d'un écran, surcharge d'une règle, etc.
- Le validateur refuse toute modification hors de ces points.
- Des points d'extension stables entre versions permettent les montées de version sans casse.

## 7. Schéma du domaine

Le domaine est défini au niveau du module, dans `domain.json`. Il décrit le métier, jamais la technique : ce sont les générateurs qui traduisent.

### Entité

Chaque entité comporte :

- **Identité** : nom technique, libellé (singulier et pluriel), description, attribut d'affichage (ex. le nom d'une salle). L'attribut d'affichage peut être calculé (ex. « agent et période » d'une demande) ; une relation ou un fichier ne peut pas servir (avertissement `affichage-non-servi`), et l'enregistrement est alors désigné par son libellé suivi de la fin de son identifiant.
- **Attributs** : liste typée (voir ci-dessous).
- **Clé métier** (`key`, facultative) : un attribut **obligatoire et unique** de type `text`, `integer` ou `date`, qui désigne un enregistrement dans les jeux de données, le jeu d'essai, les scénarios et les charges utiles d'événements (`"key": "date"` sur les jours fériés de `conges`). Une clé se compare sous sa **forme canonique** (`src/cles.js`, `cleCanonique`) : un entier par son écriture décimale (`5`, `5.0` et `"5"` désignent la même ligne), une date par `AAAA-MM-JJ` d'une date du calendrier (`2027-02-30` est refusée). Une date-heure, un nombre décimal, un booléen, une énumération ou une relation ne peuvent pas être clé (`cle-invalide`) : pour désigner autrement les lignes d'un jeu de données, on leur donne un nom `_ref`. Des données de référence (`seed`) exigent une clé.
- **Relations** vers d'autres entités du module ou vers les entités publiques d'un module dépendant.
- **Contraintes** portant sur plusieurs attributs.
- **Comportements** transverses.
- **Visibilité** : elle ne se déclare pas dans le domaine. Une entité est privée au module, sauf si le descripteur du module l'exporte (`exports.entities`, en lecture ou en écriture) : c'est la seule source de vérité.

### Types métier des attributs

| Type | Options principales | Traduction Jmix indicative |
|---|---|---|
| `text` | longueur max, multiligne, motif | String |
| `integer` / `decimal` | min, max, précision | Integer / BigDecimal |
| `amount` | devise, précision | BigDecimal |
| `date` / `datetime` / `time` | min, max, « pas dans le passé » | LocalDate / LocalDateTime / LocalTime |
| `boolean` | valeur par défaut | Boolean |
| `email` / `phone` / `url` | format | String + validateur |
| `file` / `image` | types acceptés, taille max | FileRef |
| `enum` | référence à une énumération | EnumClass |
| `reference` | référence à une liste de référence | Entité de référence |

Options communes à tous les types : obligatoire, unique, valeur par défaut, lecture seule, libellé, aide à la saisie. Un attribut `text` peut aussi être une référence séquentielle (`sequence`, voir « Références séquentielles »).

### Relations

- Cardinalités : `manyToOne`, `oneToMany`, `manyToMany`, `oneToOne`.
- Indicateur de **composition** : les éléments liés sont créés, modifiés et supprimés avec le parent (ex. une commande et ses lignes).
- **Nombre de lignes au plus** d'une composition : `maxItems` (1 à 1 000), contrôlé à chaque écriture de la liste, et quand une ligne s'écrit pour elle-même. Une liste plus longue écrite avant la borne se lit toujours ; elle ne s'enregistre plus sans en retirer. Capacité d'exécution : `maxItems/1`. Exigé pour montrer la liste dans un document (« Documents d'un enregistrement »).
- Relation inverse optionnelle, nommée.

### Énumérations et listes de référence

- **Énumération** : liste figée dans le modèle, pour ce qui pilote la logique (ex. statuts d'un workflow). Non modifiable par les utilisateurs. Deux écritures : forme courte (liste de codes) ou forme longue avec un libellé par code, à préférer pour l'analyste.
- **Liste de référence** : entité marquée `"referenceList": true`, modifiable par les utilisateurs qui en ont le droit (ex. types de salle). Un attribut de type `reference` y renvoie. Son écran d'administration n'est pas généré : il se déclare dans une fonctionnalité comme tout autre écran (`type-salle-list`, point d'entrée « Types de salle » de `gerer-salles/feature.json`).
- **Nomenclature** : pas dans le noyau. Si le besoin d'un type générique (code, libellé, ordre, actif) se confirme, il sera apporté par un module du catalogue « nomenclatures ».

### Comportements

Activés par défaut, désactivables entité par entité (ex. table de logs volumineuse) :

- Audit (créé par, créé le, modifié par, modifié le)
- Suppression logique
- Verrouillage optimiste

Optionnels :

- **Trace des modifications** (`"history": true`, [`conception-journal-probant.md`](conception-journal-probant.md)) : chaque création, modification et suppression laisse une entrée, avec les valeurs d'avant et d'après, la personne et le rôle exercé ; un export aussi. Les objets contenus (les lignes d'une demande) se suivent avec le leur. Rien n'est suivi tant que l'analyste ne le demande pas.
  - Un attribut ou une relation qui porte `"historyValues": false` est tu : le journal dit qu'il a changé, sans garder ce qui était écrit. À poser sur un motif ou un commentaire qui peut dire une raison personnelle.
  - Lire le journal est un droit à part : `"history": true` sur l'entité, dans `roles.json`. Sans lui, un rôle lit la fiche, pas ses anciennes valeurs.
- **Cloisonnement des données** par structure (`dataScope`, voir « Organisation »).

### Contraintes et attributs calculés

Trois niveaux, du plus simple au plus libre :

1. **Contraintes prédéfinies** paramétrées : `after`, `greaterThan`, `requiredIf`, `between`…
2. **Expressions structurées** en JSON Logic, interprétables sur toutes les stacks.
3. **Règle à développer** : décrite en langage naturel, marquée `toImplement`. Le générateur crée le squelette, le développeur l'implémente.

Décidé le 4 décembre 2026 : les **contraintes** du domaine (`constraints`) se limitent aux deux premiers niveaux. Une validation qu'on ne sait pas exprimer devient une **règle nommée** de type `validation` dans `rules.json`, portant sur l'entité : elle s'applique d'office et gagne un nom (donc un suivi jusqu'au code, un export, une surcharge possible). Un **attribut calculé** garde les trois niveaux (`expr` ou `toImplement`).

L'analyste ne voit jamais le format technique : il formule la règle en français ou la choisit dans une liste, l'agent la traduit puis la reformule pour confirmation.

### Opérateurs des expressions

Les expressions utilisent JSON Logic standard, complété par une **bibliothèque fermée d'opérateurs de la plateforme** (ex. `hoursBetween`, `daysBetween`, `today`, `now`) :

- chaque opérateur est déclaré avec sa définition, une implémentation de référence et des tests ;
- chaque générateur fournit sa traduction de chaque opérateur ;
- le validateur global refuse tout opérateur inconnu, pour que les expressions fonctionnent sur toutes les stacks ;
- un besoin qui ne rentre pas dans la bibliothèque passe par `toImplement`, pas par un nouvel opérateur ad hoc.

Une règle peut regarder **d'autres enregistrements** que celui qu'elle juge : `measure` en rend le nombre, la somme, la plus petite ou la plus grande valeur, ou la liste ; dans sa condition, `self` désigne l'enregistrement jugé. « Ce véhicule est-il déjà réservé ces jours-là ? » se dit donc sans développeur. `workingDays`, `startOf`, `endOf`, `datePart`, `unique` et `normalize` complètent la bibliothèque ([`expressions.md`](expressions.md), « Opérateurs de la plateforme » ; décision DA-46). Exemple : `examples/epreuve-regles`.

À côté de `rule`, l'opérateur spécial `setting` lit la valeur courante d'un **paramètre applicatif** (`{ "setting": "seuilValidationDrh" }`, voir « Paramètres applicatifs » plus bas).

### Exemple

```json
{
  "$schema": "https://fabrique.local/schemas/domain/v1.json",
  "enums": {
    "StatutReservation": ["BROUILLON", "SOUMISE", "VALIDEE", "REJETEE"]
  },
  "entities": {
    "Salle": {
      "label": { "singular": "Salle", "plural": "Salles" },
      "display": "nom",
      "attributes": {
        "nom": { "type": "text", "required": true, "unique": true, "maxLength": 100 },
        "type": { "type": "reference", "reference": "TypeSalle", "required": true },
        "capacite": { "type": "integer", "required": true, "min": 1 }
      }
    },
    "Reservation": {
      "label": { "singular": "Réservation", "plural": "Réservations" },
      "display": "objet",
      "attributes": {
        "objet": { "type": "text", "required": true, "maxLength": 200 },
        "debut": { "type": "datetime", "required": true },
        "fin": { "type": "datetime", "required": true },
        "participants": { "type": "integer", "min": 1 },
        "statut": { "type": "enum", "enum": "StatutReservation", "default": "BROUILLON", "readOnly": true },
        "duree": {
          "type": "decimal",
          "computed": { "description": "Durée en heures entre début et fin", "expr": { "hoursBetween": [{ "var": "debut" }, { "var": "fin" }] } }
        }
      },
      "relations": {
        "salle": { "kind": "manyToOne", "target": "Salle", "required": true },
        "demandeur": { "kind": "manyToOne", "target": "rh-socle:Agent" }
      },
      "constraints": [
        { "rule": "after", "field": "fin", "than": "debut", "message": "La fin doit être après le début" }
      ],
      "behaviors": { "audit": true, "softDelete": true, "optimisticLock": true }
    }
  }
}
```

Le préfixe `rh-socle:` désigne une entité exportée par le module `rh-socle`, dont `reservations` dépend : le préfixe est toujours le nom du module, sans alias. Le contrôle des chevauchements de réservations, qu'on ne sait pas exprimer en JSON Logic, est la règle de validation `pasDeChevauchement` de `rules.json` (voir section 8). L'exemple complet (avec la liste de référence `TypeSalle`) est dans [`examples/gestion-salles`](../examples/gestion-salles/modules/reservations/domain.json).

## 8. Écrans, règles, workflows et sécurité

Ces éléments vivent dans le dossier de chaque fonctionnalité. Chacun est un **élément typé** (section 5) : son schéma, son validateur et son traducteur peuvent être fournis par un module.

### Écrans

- Le vocabulaire des écrans **reprend le format JSON de la librairie de wireframes** (générique, maintenue en interne : `ismomh/wf`). Une seule source : le wireframe est la vue éditable de l'écran, pas un simple dessin.
- La librairie évolue si besoin pour couvrir le vocabulaire de la plateforme.
- L'analyste part d'un **modèle d'écran** : liste, formulaire, maître-détail, tableau de bord, assistant multi-étapes, calendrier.
- Choix d'un modèle + d'une entité → écran par défaut généré depuis le domaine, puis ajustement par la discussion ou directement sur le wireframe (aller-retour vers les métadonnées).
- Un écran est un fichier `features/<fonctionnalité>/screens/<id>.json` : identité (`id`, `title`), modèle (`template`), entité (`entity`, facultative pour un tableau de bord) et contenu (`content`) **au format JSON de wf** : un nœud est une chaîne (HTML) ou un objet à une seule clé, le nom du composant (`heading`, `tabs`, `tab`, `row`, `columns`, `card`, `table`, `button`…), avec ses attributs, `content` et `slots`.
- Ajouts propres à la plateforme par-dessus le format wireframe :
  - composant `field` : champ dont le composant de saisie, le libellé et le caractère obligatoire se déduisent du domaine ;
  - `bind` : lien d'un champ, d'une colonne ou d'un composant vers un attribut de l'entité, éventuellement à travers des relations (`salle.nom`) ; une liste pour les colonnes d'un tableau ou d'une liste ;
  - `transition` ou `operation` (`create`, `save`, `delete`, `cancel`, `export`, `print`) sur un bouton ;
  - `target` sur un bouton `"operation": "export"` : l'`id` du tableau à exporter, liste ou synthèse de l'écran. Sans lui, le bouton exporte la première liste, à défaut la première synthèse ; un tableau de lignes liées (`relation`) ne s'exporte pas. L'utilisateur choisit Excel ou CSV et reçoit les lignes qu'il voit, avec ses filtres ;
  - `roles` : rôles **du module** qui voient le composant.
  - `views` sur `table` ou `list` : de deux à huit **vues** de la liste, en onglets au-dessus d'elle ; la première est ouverte d'office. Une vue a un `name` (kebab-case, unique dans la liste, repris dans l'adresse et par un scénario), un `label`, un `filter` facultatif (règle `filter` de l'entité, ajoutée par « et » à celle du composant) et un `sort` facultatif, qui remplace le tri du composant. Elle restreint ce que la personne lit déjà et ne donne ni ne retire aucun droit : une restriction de sécurité reste dans `roles.json`. Pas de vues sur des lignes liées (`relation`), un tableau agrégé (`measure`) ou `selectable` ;
  - `open` sur `table` ou `list` : où s'ouvre une ligne tant que la personne n'a rien choisi pour cet écran, `side` (à côté, par défaut), `split` (vue partagée), `center` ou `page`. La ligne doit mener à un écran `form` de la même entité ou à la fiche générée. Sur un petit écran, la fiche prend toujours la page. Conception : [`conception-vues-et-ouverture.md`](conception-vues-et-ouverture.md) ;
  - `header`, à la racine d'un écran `form` (pas dans `content`) : **en-tête de la fiche**, c'est-à-dire `reference`, `marks`, `subtitle` et `values`, des chemins d'attributs montrés autour du titre. De l'affichage seulement, sans effet sur les droits ([`conception-en-tete-de-fiche.md`](conception-en-tete-de-fiche.md)) ;
  - `group`, `measure`, `limit`, `source` sur `table`, `kpi` et `chart` : **agrégats** (ci-dessous) ;
  - `from`, `to`, `lane`, `color` sur `calendar` : **calendrier** (ci-dessous) ;
  - `id` (attribut global de wf) : nom d'un composant, unique dans l'écran, par lequel un scénario désigne un agrégat ou un calendrier.
- Le modèle d'écran (`template`) dit quel est le composant principal : `calendar` pour un écran calendrier, `wizard` (et ses `step`) pour un assistant ; les autres modèles n'imposent pas de composant.
- L'icône et le groupe de menu ne figurent pas dans l'écran : ils appartiennent à l'entrée de menu de `feature.json`.
- `wf` devra accepter ces ajouts (ses composants refusent aujourd'hui les attributs inconnus) ; en attendant, defar vérifie les composants contre une copie de son registre.
- Le générateur Jmix fait la correspondance composant générique → composant Vaadin/Jmix.

```json
{
  "$schema": "https://fabrique.local/schemas/screen/v1.json",
  "id": "reservation-detail",
  "title": "Réservation",
  "template": "form",
  "entity": "Reservation",
  "content": [
    { "heading": { "title": "Réservation" } },
    { "tabs": { "content": [
      { "tab": { "label": "Général", "active": true, "content": [
        { "field": { "bind": "objet" } },
        { "field": { "bind": "salle" } },
        { "row": { "content": [{ "field": { "bind": "debut" } }, { "field": { "bind": "fin" } }] } }
      ] } },
      { "tab": { "label": "Participants", "content": [{ "field": { "bind": "participants" } }] } }
    ] } },
    { "row": { "align": "end", "content": [
      { "button": { "content": "Soumettre", "transition": "soumettre" } },
      { "button": { "primary": true, "content": "Valider", "transition": "valider", "roles": ["gestionnaire"] } }
    ] } }
  ]
}
```

### Agrégats

Un tableau (`table`), un indicateur (`kpi`) ou un graphique (`chart`, composant `wf-chart` de wf 0.9.0) passe en **mode agrégé** dès qu'il porte `measure` : il affiche des valeurs calculées par groupe d'enregistrements au lieu des enregistrements. Conception et justifications : [`conception-agregats.md`](conception-agregats.md).

| Attribut | Valeur | Rôle |
|---|---|---|
| `entity` | entité du module | Entité agrégée, quand ce n'est pas celle de l'écran |
| `filter` | nom d'une règle `filter` de cette entité | Enregistrements retenus avant le regroupement |
| `group` | colonne de regroupement, ou liste de 1 ou 2 | Regroupements, le premier le plus large |
| `measure` | colonne de mesure, ou liste | Valeurs calculées pour chaque groupe |
| `sort` | liste de colonnes de `group` ou `measure`, `-` devant pour décroissant | Ordre des groupes (par défaut : les regroupements, croissants) |
| `limit` | entier de 1 à 500 | Nombre de groupes rendus, après le tri |
| `filters` | liste de chemins | Filtres proposés à l'utilisateur au-dessus du composant |

Grammaire des colonnes (la chaîne entière est la **clé** de la colonne, reprise dans le tri, la réponse de l'API et les scénarios) :

```
regroupement := chemin | ("day" | "month" | "year") ":" chemin
mesure       := "count" | ("countDistinct" | "sum" | "avg" | "min" | "max") ":" chemin
chemin       := membre ("." membre)*
```

- **Mesures.** `count` compte les enregistrements du groupe ; `countDistinct` les valeurs distinctes non vides (tout attribut sauf fichier, image et texte multiligne ; relation vers un enregistrement) ; `sum` et `avg` portent sur un `integer`, `decimal` ou `amount` ; `min` et `max` sur un nombre, une date, une date-heure ou une heure (pas sur un texte). Les valeurs vides sont ignorées, sauf par `count`.
- **Regroupements.** Un chemin qui ne traverse que des relations vers un enregistrement, et finit sur un texte non multiligne, un e-mail, une énumération, un booléen, un entier, une date, une date-heure ou une relation vers un enregistrement (groupée par identifiant, affichée par `_display`). `day`, `month`, `year` ne s'appliquent qu'à une date ou une date-heure ; une date-heure exige une granularité, prise dans le fuseau de l'application. Refusés : décimal, montant, heure, fichier, image, texte multiligne, relation vers plusieurs.
- **Composants.** `table` : 0 à 2 regroupements, 1 à 8 mesures ; ses colonnes sont les regroupements puis les mesures, `columns` en remplace les en-têtes (autant de libellés que de colonnes). `kpi` : aucun regroupement, une mesure ; `label` en est le libellé (`value` est ignoré). Un `kpi` avec `entity` sans `measure` garde son sens : le nombre d'enregistrements. `chart` : 1 ou 2 regroupements, une mesure ; avec deux regroupements, le second donne les séries (`kind="pie"` : un seul regroupement ; `limit` interdit). `bind`, `search`, `relation` et `screen` sont refusés en mode agrégé.
- **Droits.** Un agrégat porte sur les enregistrements qu'une liste montrerait à l'utilisateur. Un attribut cité (regroupement, mesure, filtre) doit être lisible par **chacun** des rôles de l'utilisateur qui donnent accès à l'entité (« lisible partout »), et de même sur chaque entité traversée par un chemin (sans rôle sur elle : seulement une relation ou son attribut d'affichage) ; sinon le serveur retire le composant de `/api/meta/app` et refuse le calcul (`403`). Le validateur le signale (`agregat-illisible`).

```json
{ "table": {
    "id": "absences-par-service",
    "entity": "DemandeConge",
    "filter": "absencesDuMois",
    "group": "agent.structure",
    "measure": ["count", "countDistinct:agent", "sum:joursOuvres"],
    "columns": ["Service", "Demandes", "Agents absents", "Jours ouvrés"],
    "filters": ["type"]
} }
```

```json
{ "chart": { "id": "jours-par-annee", "kind": "bar", "stacked": true, "label": "Jours pris par année",
             "entity": "DemandeConge", "filter": "demandesValidees",
             "group": ["year:dateDebut", "type"], "measure": "sum:joursOuvres" } }
```

Le tableau de bord complet est celui de `conges` (`features/tableau-de-bord/screens/tableau-absences.json`) ; le comportement garanti (tri, groupes vides, moyennes, fuseau) est décrit dans [`contrat-api.md`](contrat-api.md#agrégat).

#### Délais par étape

`"source": "steps"` sur un composant agrégé compte les **étapes décidées** des circuits d'approbation de l'entité, au lieu de ses enregistrements. `group`, `measure` et `filters` citent alors aussi les membres d'une étape : `step`, `circuit`, `outcome`, `round`, `openedAt`, `decidedAt`, `duration`.

```json
{ "table": {
    "id": "delais-d-approbation", "source": "steps", "entity": "DemandeAchat",
    "group": ["circuit", "step"],
    "measure": ["count", "avg:duration", "max:duration"],
    "columns": ["Circuit", "Étape", "Décisions", "Délai moyen", "Délai le plus long"],
    "filters": ["decidedAt", "categorie"]
} }
```

- La règle `filter` du composant reste une règle de l'entité : elle ne lit pas les membres d'une étape. Pour choisir une période, proposer `decidedAt` dans `filters`.
- Une durée se compte en heures écoulées et s'affiche « 45 min », « 5 h 30 » ou « 3 j 4 h ». Il n'y a pas de délai par personne.
- L'entité a un circuit (`source-sans-circuit`), et aucun de ses membres ne porte le nom d'un membre d'une étape (`source-ambigue`).
- Capacité d'exécution : `stepDurations/1`. Sémantique : [`contrat-api.md`](contrat-api.md#délais-par-étape). Exemple : `pilotage-achats` de `suivi-achats`.

### Calendrier

Un calendrier (`calendar`, composant `wf-calendar` de wf 0.10.0) place les enregistrements d'une entité sur des jours : vue mois, semaine ou liste ; avec `lane`, il devient un **planning** (une ligne par valeur, les jours en colonnes). C'est le composant principal d'un écran `"template": "calendar"` (exactement un) ; il peut aussi figurer dans un tableau de bord. Conception et justifications : [`conception-calendrier-assistant.md`](conception-calendrier-assistant.md).

| Attribut | Valeur | Rôle |
|---|---|---|
| `from` (obligatoire) | attribut **direct** `date` ou `datetime`, stocké ou calculé | Début de l'élément |
| `to` | attribut direct, du même type que `from` | Fin : incluse pour une date, exclue pour une date-heure. Absente ou vide : un jour (date) ou un instant (date-heure) |
| `lane` | chemin, à travers des relations vers un enregistrement, jusqu'à un texte non multiligne, un e-mail, une énumération, un booléen, un entier, une relation vers un enregistrement ou une `reference` | Une ligne par valeur : planning |
| `color` | chemin vers une énumération | Couleur de l'élément (rang de la valeur dans la déclaration), légende |
| `bind` | chemin, ou liste de 1 à 3 chemins | Texte de l'élément (valeurs jointes par « · », vides omises) ; absent : `_display` |
| `entity`, `filter`, `filters` | comme pour un tableau | Entité (obligatoire dans un tableau de bord sans entité), règle `filter`, filtres proposés au-dessus |
| `screen` | écran du module | Ouvert par un clic sur un élément |
| `view` (wf) | `month` (défaut), `week`, `list` | Vue initiale |
| `label`, `empty` (wf) | texte | Titre et nom accessible ; message si la période est vide |

Refusés sur un calendrier : `group`, `measure`, `limit`, `sort` (l'ordre est celui de `from`), `search`, `relation`, `operation`. `from`, `to`, `lane`, `color` ne s'appliquent qu'à un calendrier. Les attributs de maquette de wf (`date`, `today`, `lanes`, `series`) sont ignorés à l'exécution (avertissement).

- **Période affichée** : un mois civil, ou une semaine du lundi au dimanche ; la vue liste garde la période de la dernière vue mois ou semaine. Au plus **200** éléments par période (la borne d'une liste), avec un bandeau au-delà.
- **Droits.** Le calendrier montre exactement les enregistrements de la liste : il n'élargit rien. `from` et `to` doivent être lisibles par **chacun** des rôles de l'utilisateur qui donnent accès à l'entité (le niveau d'un membre se juge enregistrement par enregistrement : sans cette règle, des éléments arriveraient sans date) ; `lane` doit être lisible par au moins un de ses rôles. Sinon le serveur retire le composant de `/api/meta/app` ; le validateur le signale (`calendrier-illisible`). `bind`, `color` et `lane` se lisent enregistrement par enregistrement : illisibles, ils donnent le texte `_display`, la couleur neutre, la ligne « Non renseigné ».
- **Lignes** : les valeurs de `lane` présentes dans les éléments chargés, rangées comme les groupes d'un agrégat, « Non renseigné » en dernier. Pas de ligne vide : pour qui ne voit qu'une partie des enregistrements, une ligne vide dirait « libre » à tort.
- **Sémantique d'affichage** (jours d'un élément, empilement, ordre, couleurs, texte) : [`contrat-api.md`, « Calendrier »](contrat-api.md#calendrier), figée par les vecteurs `tests/vecteurs/calendrier.json`.

```json
{ "calendar": {
    "id": "planning", "label": "Planning des salles",
    "from": "debut", "to": "fin", "lane": "salle", "color": "statut",
    "filter": "reservationsPlanifiees", "filters": ["salle", "statut"],
    "screen": "reservation-detail", "view": "week", "empty": "Aucune réservation sur la période"
} }
```

Exemples complets : `planning-salles` (`gestion-salles`, fonctionnalité `valider-reservation`), `calendrier-absences` (`conges`, `tableau-de-bord`).

### Assistant

Un assistant découpe la saisie d'un enregistrement en étapes : composant **`wizard`** (wf 0.10.0), seul composant principal d'un écran `"template": "wizard"` et seulement là, dont les enfants sont des **`step`**, sur le modèle de `tabs` et `tab`.

- **`wizard`** : attributs wf `label`, `previous`, `next` (libellés des boutons, par défaut « Précédent » et « Suivant ») ; contenu : de 2 à 10 `step`, rien d'autre ; slot `actions` : les boutons de fin. `current` (attribut de maquette) est ignoré à l'exécution.
- **`step`** : toujours enfant direct d'un `wizard`. `label` obligatoire, `description` facultative, `when` permis (règle `condition` de l'entité de l'écran : l'étape est sautée si elle est fausse), `roles` **interdit** (les numéros d'étape sont les mêmes pour tous). Une étape a un contenu.
- **Boutons** : ceux qui écrivent (`operation: save`, `transition`) se placent dans le slot `actions` du `wizard` et n'apparaissent qu'à la **dernière étape visible**, à la place de « Suivant » ; les autres (`cancel`, bouton de navigation `screen`) à chaque étape. Ailleurs dans l'écran, aucun bouton n'écrit ; `delete` est interdit. Le slot a au moins un bouton `save` ou `transition`.
- **Étape d'un membre** : la première étape qui le lie (premier segment d'un `bind`, `relation` d'un tableau). Lié à nouveau dans une étape suivante, il s'y affiche **en lecture** : un récapitulatif s'écrit en reliant à nouveau les membres, sans attribut à apprendre. Hors des étapes, aucun composant n'est lié au domaine.
- **Rien n'est écrit avant un bouton de fin.** « Suivant » fait valider l'étape par le serveur (erreurs jugeables à cette étape seulement : [`contrat-api.md`, « Assistant »](contrat-api.md#assistant)). `save` crée l'enregistrement dans l'état initial du workflow ; une `transition` le crée et la déclenche **dans une seule transaction**. Ouvert sur un enregistrement existant, l'assistant est un formulaire découpé (navigation libre, `save` modifie).

```json
{ "wizard": {
    "label": "Nouvelle demande d'achat",
    "content": [
      { "step": { "label": "Besoin", "content": [{ "field": { "bind": "objet" } }, { "field": { "bind": "categorie" } }] } },
      { "step": { "label": "Lignes", "content": [{ "table": { "relation": "lignes", "bind": ["designation", "quantite", "prixUnitaire"] } }] } },
      { "step": { "label": "Devis", "when": "devisExige", "content": [{ "field": { "bind": "devis" } }] } },
      { "step": { "label": "Récapitulatif", "content": [{ "field": { "bind": "objet" } }, { "field": { "bind": "total" } }] } }
    ],
    "slots": { "actions": [
      { "button": { "ghost": true, "content": "Abandonner", "operation": "cancel" } },
      { "button": { "content": "Enregistrer en brouillon", "operation": "save" } },
      { "button": { "primary": true, "content": "Soumettre la demande", "transition": "soumettre" } }
    ] }
} }
```

Exemple complet : `demande-assistant` (`suivi-achats`, fonctionnalité `demander-achat`). `stepper` reste un indicateur d'état (les états du workflow d'une fiche), sans contenu à saisir.

### Règles de gestion

Un seul mécanisme pour toutes les règles, quel que soit l'endroit où elles servent :

| Usage | Exemple |
|---|---|
| Validation | La fin est après le début |
| Calcul | Durée = fin − début |
| Condition de transition | Le nombre de participants ≤ capacité de la salle |
| Désignation d'un approbateur | Le responsable de la structure du demandeur |
| Filtre d'accès aux données | Un agent ne voit que ses réservations |

Mêmes trois niveaux que pour le domaine : prédéfinie, expression JSON Logic, ou `toImplement` décrite en langage naturel.

Les règles prédéfinies les plus courantes forment une bibliothèque extensible (ex. `currentUser`, `managerOf`, `roleMembers`, `sameStructureAs`). Elles s'appuient sur des **sources** déclarées (SIRH, annuaire, table locale) sans que la règle connaisse l'implémentation.

Mise en œuvre (décisions du 1er décembre 2026) :

- Les règles nommées vivent dans `features/<nom>/rules.json` ; leur nom est unique dans le module. Chacune déclare son **usage** (`validation`, `computation`, `condition`, `approver`, `filter`), ce qui permet de vérifier qu'elle est employée au bon endroit, et éventuellement une **entité** et des **paramètres**.
- Trois niveaux : appel d'une autre règle avec ses paramètres (`rule` + `with`), expression JSON Logic (`expr`), ou `toImplement` avec une description (et la `source` dont elle dépend).
- **Application** (décidé le 4 décembre 2026) : une règle de type `validation` qui déclare une `entity` s'applique **d'office** à chaque création ou modification de cette entité ; toutes les autres règles ne s'appliquent que là où on les appelle. Une règle du module que rien n'applique est signalée (avertissement).
- **Bibliothèque** : la plateforme ne fournit que les règles sans source de données, `currentUser` (filtre) et `roleMembers` (approbateurs). Les règles qui s'appuient sur une source sont fournies et exportées par des modules du catalogue : `rh-socle:managerOf`, `rh-socle:sameStructureAs`, `rh-socle:myStructure` (1.6.0 : le champ désigne la structure de l'utilisateur). Depuis le cloisonnement par structure (9 décembre 2026, voir « Organisation ») : le noyau sait restreindre par un arbre de structures déclaré par un module du catalogue (bloc `organization`), sans connaître aucune source ; `roleMembers` reste fournie par la plateforme, mais elle dépend désormais des données : elle ne rend que les porteurs pour qui le rôle vaut (condition `for`, rattachement de la personne) et, pour un enregistrement d'une entité cloisonnée, dont la portée le couvre.
- **Appel** : partout la même forme `{ "rule": "<règle>", <paramètre>: … }` (approbateur d'un workflow, filtre d'un rôle) ; dans une expression JSON Logic, l'opérateur `rule` : `{ "rule": "capaciteMax" }` ou `{ "rule": ["nom", { paramètres }] }`. Une règle d'un autre module est préfixée et doit être exportée.

```json
{
  "$schema": "https://fabrique.local/schemas/rules/v1.json",
  "rules": {
    "capaciteMax": {
      "label": "Capacité de la salle respectée",
      "usage": "condition",
      "entity": "Reservation",
      "expr": { "<=": [{ "var": "participants" }, { "var": "salle.capacite" }] }
    },
    "pasDeChevauchement": {
      "usage": "validation",
      "entity": "Reservation",
      "toImplement": true,
      "description": "Une salle ne peut pas être réservée deux fois sur des créneaux qui se chevauchent.",
      "message": "La salle est déjà réservée sur ce créneau"
    },
    "chefDuDemandeur": {
      "usage": "approver",
      "entity": "Reservation",
      "rule": "rh-socle:managerOf",
      "with": { "of": { "var": "demandeur" } }
    }
  }
}
```

Le workflow s'en sert : `"when": { "rule": "capaciteMax" }` sur la transition `soumettre`, `"approver": { "rule": "chefDuDemandeur" }` sur la première étape du circuit.

### Workflows

- Le **moteur** n'appartient pas à l'application : il est apporté par un module du catalogue (ex. BusinessLifecycle, qui pourra évoluer pour suivre le modèle générique). Ce module fournit aussi le type d'élément `workflow` et son éditeur.
- L'application ne fait que **déclarer** son workflow :
  - une **machine à états** attachée à une entité (états, état initial, états finaux) ;
  - des **transitions** : rôle autorisé, conditions, actions déclenchées (notification, mise à jour d'un champ, événement) ;
  - des **circuits d'approbation** sur certains états.
- Circuit d'approbation :
  - une liste d'**étapes**, chacune avec son approbateur : rôle, personne, ou **règle** (approbateur dynamique) ;
  - mode séquentiel ou parallèle ; quorum « tous » ou « un seul » ;
  - délai avec relance ou escalade ; approbateur absent remplacé, si le circuit l'admet ;
  - étapes **conditionnelles** (ex. directeur au-delà d'un montant).
- **Personnes écartées** (`business-lifecycle` 2.6.0, déclaré en `^2.6`) : l'auteur d'une demande n'en est jamais approbateur (sauf `allowSelfApproval`). Quand une demande se fait pour un tiers, le circuit écarte aussi ce tiers en nommant la relation qui le désigne : `"excludeApprovers": ["beneficiaire"]`. Chaque nom est une relation vers une seule personne (`exclusion-invalide` sinon). L'exclusion vaut pour toutes les étapes, l'escalade comprise, et se revérifie à chaque décision ; `allowSelfApproval` ne la lève pas. Une étape qui n'a plus d'approbateur à cause d'elle attend, même avec `onNoApprover: "skip"`. Le refus (`onReject`) reste ouvert aux rôles de sa transition ([`conception-exclusion-approbateurs.md`](conception-exclusion-approbateurs.md), [`execution.md`](execution.md)).
- **Action sur plusieurs enregistrements** (`business-lifecycle` 2.8.0, déclarée en `^2.8`) : `"bulk": true` sur une transition permet, dans les listes et « Mes tâches », de cocher plusieurs enregistrements puis de les traiter ensemble, un par un et sous les mêmes contrôles. Sans elle, l'action se fait enregistrement par enregistrement. Ce n'est pas un droit. À réserver aux actions où la même saisie a un sens pour tous : refuser avec un même motif, oui ; commander avec une référence de commande, non ([`conception-actions-groupees.md`](conception-actions-groupees.md)).
- **Approbateur absent** (`business-lifecycle` 2.7.0, déclaré en `^2.7`) : un circuit admet qu'une personne absente soit remplacée pendant une période, par tout utilisateur (`"delegation": true`) ou par un porteur d'un rôle du module (`"delegation": { "role": "chef-de-service" }`) ; sans l'option, personne ne la remplace. Chacun nomme son remplaçant dans l'application ; un rôle dont la rubrique `"replacements": "write"` de `roles.json` est posée le fait pour les autres, dans les circuits de son module (rôle sans `for`, de portée `all` ou sans portée : `remplacement-role-restreint` sinon). L'auteur et les personnes écartées le restent, il n'y a pas de chaîne, et qui a décidé en remplacement ne décide aucune autre étape du même tour ([`conception-remplacements.md`](conception-remplacements.md), [`execution.md`](execution.md), « Remplacements »).
- Pour l'analyste, le workflow se dessine comme un diagramme d'états.
- **Nom d'étape** (`business-lifecycle` 2.3.0) : une étape peut porter un `name` (identifiant en minuscules et tirets : `chef`, `controle-budget`), unique dans son circuit (`etape-en-double`) ; elle se désigne alors par `<circuit>.<nom>`, stable si l'on réordonne les étapes ou change leur libellé, et l'historique le garde (`step`). Facultatif : une étape sans nom se désigne par son rang ; un document qui cite une étape exige ce nom (« Documents d'un enregistrement » ci-dessous). Deux workflows d'une même entité qui déclarent le même identifiant de circuit rendent cette désignation ambiguë dès que l'un d'eux nomme ses étapes : erreur `etape-ambigue` (noyau, [`validateur.md`](validateur.md)). Le projet qui s'en sert déclare `business-lifecycle` en `^2.3`.
- **Historique** : toute entité qui a un workflow a, sans rien déclarer, un journal en ajout seul des actes de son cycle de vie (création, transitions, décisions d'étape, clôtures de circuit), personnes et libellés figés, lisible par qui lit l'enregistrement ([`execution.md`](execution.md), « Historique » ; [`contrat-api.md`](contrat-api.md), « Historique »). Ce n'est pas la trace des modifications (`behaviors.history`), qui garde les valeurs changées des entités que l'analyste choisit.

- Un workflow est un fichier de fonctionnalité (`workflow.json`) avec `"type": "workflow"` ; le type est résolu par la dépendance déclarée vers le module qui le fournit (pas de champ `provider`). Les rôles cités sont des rôles du module ; une règle d'approbateur venant d'un autre module est préfixée (`rh-socle:managerOf`). Détails : [`types-elements.md`](types-elements.md).

```json
{
  "$schema": "https://fabrique.local/catalogue/business-lifecycle/schemas/workflow/v1.json",
  "type": "workflow",
  "entity": "Reservation",
  "stateField": "statut",
  "initial": "BROUILLON",
  "final": ["VALIDEE", "REJETEE"],
  "transitions": [
    { "id": "soumettre", "from": "BROUILLON", "to": "SOUMISE", "roles": ["demandeur"] },
    { "id": "valider", "from": "SOUMISE", "to": "VALIDEE", "approval": "circuit-validation",
      "onComplete": [{ "notify": { "to": { "var": "demandeur" }, "template": "reservation-validee" } }] },
    { "id": "rejeter", "from": "SOUMISE", "to": "REJETEE", "roles": ["gestionnaire"], "requires": ["commentaire"] }
  ],
  "approvals": {
    "circuit-validation": {
      "steps": [
        { "name": "chef", "label": "Chef de service", "approver": { "rule": "rh-socle:managerOf", "of": { "var": "demandeur" } }, "timeout": "P2D", "onTimeout": "remind" },
        { "name": "directeur", "label": "Directeur", "approver": { "role": "directeur" },
          "when": { ">": [{ "var": "participants" }, 50] } }
      ],
      "mode": "sequential"
    }
  }
}
```

### Actions en phrases

Une **action** agit sur d'autres fiches, à partir d'une fiche de départ : approuver une demande engage un budget, le départ d'un agent annule ses réservations ([`conception-actions-metier.md`](conception-actions-metier.md), DA-52). Elle vit dans `features/<f>/actions.json`, a un nom (minuscules et tirets) unique dans son module, et se compose de six étapes au choix :

| Étape | Ce qu'elle fait |
|---|---|
| `check` | Si une fiche existe (`exists`, `where`), ou si une condition est vraie (`if`) : s'arrêter là (`"stop"`) ou refuser (`{ "refuse": "message" }`) |
| `find` | Trouver une fiche, et une seule (`entity`, `where`), et la nommer (`as`) ; aucune : `orElse` s'arrête ou refuse ; plusieurs : refus. `upward` cherche pour une structure, sinon pour celle du dessus |
| `create` | Créer une fiche (`entity`, `set`) |
| `update` | Modifier une fiche connue (`on` : `self` ou un nom donné par `find`), ou toutes celles qui remplissent une condition (`entity`, `where`) |
| `advance` | Faire avancer : franchir une `transition`, sur les mêmes cibles ; `set` donne les champs que la transition exige |
| `delete` | Supprimer, sur les mêmes cibles |

```json
{
  "$schema": "https://fabrique.local/schemas/actions/v1.json",
  "actions": {
    "engager-budget": {
      "label": "Engager le budget",
      "entity": "achats:DemandeAchat",
      "steps": [
        { "find": { "entity": "LigneBudgetaire", "as": "ligne",
            "where": { "==": [{ "var": "categorie" }, { "self": "categorie" }] },
            "upward": { "field": "structure", "from": "demandeur.structure" },
            "orElse": { "refuse": "Aucune ligne budgétaire ouverte pour cette catégorie" } } },
        { "create": { "entity": "Engagement", "set": {
            "montant": { "self": "total" }, "ligne": { "found": "ligne" }, "demande": { "self": "id" } } } }
      ]
    }
  }
}
```

- **Lire** : `var` la fiche cherchée ou modifiée, `self` la fiche de départ, `found` une fiche trouvée ([`expressions.md`](expressions.md), « Dans une action »).
- **Lancer** : par une transition (`"onComplete": [{ "run": "engager-budget" }]`, `business-lifecycle` 2.9.0, déclaré en `^2.9`), ou par un événement (réaction `{ "run": "engager-budget" }` d'un abonnement). Une action ne se lance que dans son module : un autre module émet un événement.
- **Tout ou rien.** Une action s'exécute en entier ou pas du tout. Lancée par une transition, son refus refuse la transition. Lancée par un événement, elle agit après coup, sauf si l'abonnement porte `"blocking": true` : elle se fait alors avec ce qui émet l'événement, et son refus l'annule. Si l'événement vient d'un autre module, celui-ci doit l'admettre, en le nommant dans `exports.blockingEvents`.
- **Au nom de l'application** : une action écrit sans regarder les droits de la personne, comme une réaction. C'est pourquoi la relecture pose toujours la question, et qu'une action n'est jamais appliquée d'office. Les contrôles des objets s'appliquent. Écrire sur un objet d'un autre module demande qu'il soit exporté en `write`.
- **Bornes** : 1 000 fiches touchées par lancement, 20 actions qui s'enchaînent.

Capacité d'exécution `actions/1`, que savent la référence et `spring-react` ; une cible qui ne l'a pas refuse un modèle qui en porte.

### Sécurité

- **Droits fonctionnels** : chaque module déclare ses rôles ; pour chaque rôle, les fonctionnalités accessibles, puis plus finement les entités et attributs en lecture ou écriture. Présentation analyste : une matrice rôles × fonctionnalités à cocher. Ces droits vivent dans `roles.json`, seule source : `feature.json` ne liste pas ses rôles.
- Une API hérite des droits de sa fonctionnalité ; les clients techniques des API externes (partenaires) restent à modéliser.
- **Droits sur les données** : filtres exprimés comme des règles de gestion (ex. « ne voit que les réservations de son service »).
- **Rôles des modules importés** = briques. Le projet compose ses rôles applicatifs à partir d'elles :
  - **désactiver** : ne pas exposer un rôle du module ;
  - **restreindre** : dériver un rôle en retirant des droits (toujours permis) ;
  - **étendre** : ajouter des droits, uniquement via les points d'extension du module.
- Principe : un projet peut toujours être plus strict qu'un module, jamais ouvrir ce que le module n'a pas prévu.
- L'**authentification** (Keycloak, LDAP…) ne fait pas partie du modèle métier : elle se configure dans le manifeste.
- **Cloisonnement par structure** : le noyau calcule la portée d'un rôle sur l'arbre des structures que déclare un module du catalogue (bloc `organization`, voir « Organisation ») ; décidé et réalisé le 9 décembre 2026. Un rôle peut être **réservé à une structure** (`for`, voir « Organisation ») : l'accès reste déclaré dans `roles.json`, mais il dépend alors d'une donnée, le rattachement de la personne.
- **Paramètres applicatifs** : un rôle du module reçoit le droit de les modifier par une rubrique `settings` de `roles.json` (`"settings": { "seuilValidationDrh": "write" }`) ; leurs valeurs sont lisibles par tout utilisateur connecté.

### Paramètres applicatifs

Décidé le 8 décembre 2026 ([`conception-parametres.md`](conception-parametres.md), dix décisions validées). Un **paramètre applicatif** est une valeur unique et typée pour toute l'application, déclarée avec un défaut et des bornes, changée en service par un rôle sans refabrication, et lue par une expression sans parcourir de relation. Ce n'est jamais un secret : tout utilisateur connecté le lit. Il ne remplace pas une règle, il en devient l'argument : `{ "rule": ["plusDeJoursQue", { "seuil": { "setting": "seuilValidationDrh" } }] }`.

| Nature | Où | Changée par |
|---|---|---|
| Constante du modèle (`capacite` ≥ 1) | modèle | refabrication |
| **Paramètre applicatif** (seuil de 10 jours) | `settings.json`, valeur en base | un rôle, en service |
| Donnée par enregistrement (`CategorieAchat.plafond`) | entité | droits d'entité |
| Liste de référence (`TypeSalle`) | `referenceList` | droits d'entité |
| Configuration d'exploitation (secret, adresse) | variable d'environnement | l'exploitant |

**Déclaration** : `settings.json` à la racine du module, facultatif.

```json
{
  "$schema": "https://fabrique.local/schemas/settings/v1.json",
  "settings": {
    "seuilValidationDrh": {
      "label": "Jours ouvrés au-delà desquels la DRH valide",
      "description": "Une demande plus longue passe par la DRH après le chef de service.",
      "type": "integer", "default": 10, "min": 1, "max": 60, "unit": "jours ouvrés"
    }
  }
}
```

- Le nom suit `^[a-z][A-Za-z0-9]*$`. `label`, `type` et `default` sont obligatoires ; `description` s'adresse à l'administrateur ; `unit` est un libellé.
- Types bornés : `integer`, `decimal`, `amount` (avec `min` et `max` obligatoires), `boolean`, `date` (`min` et `max` facultatifs), `enum` (`enum` nomme une énumération du module, le défaut est l'un de ses codes). Ni texte, ni durée, ni référence à un enregistrement.
- Depuis un autre module : `conges:seuilValidationDrh`, avec la dépendance déclarée, `uses: ["settings.seuilValidationDrh"]` et l'export `exports.settings` du module fournisseur, contrôlés comme une règle.
- Droit d'écriture : rubrique `settings` d'un rôle de `roles.json` du **même** module, valeur `write` seule ; un rôle d'application en hérite par `includes`.

**Lecture.** `{ "setting": "nom" | "module:nom" }`, l'argument écrit en clair. La valeur est lue **au moment de l'action** (garde, ouverture d'une étape, livraison d'une réaction, écriture validée), jamais figée dans un enregistrement : un changement a un effet immédiat. Admis partout où une expression est évaluée en service (conditions d'affichage et de transition, règles `condition`, `validation`, `computation`, `filter`, `defaultExpr`, contraintes `expr`, `with`) ; **interdit** dans les filtres de rôle et les règles qu'ils appellent (des droits se lisent dans le modèle seul), et sans objet dans une périodicité de `job`, un délai d'étape, une borne d'attribut ou un modèle de notification (ces champs n'admettent pas d'expression).

**Exécution.** Une valeur pour toute l'application ; une ligne par paramètre, créée au premier changement ; chaque changement effectif est **journalisé** (qui, quand, ancienne et nouvelle valeur, retour au défaut). Page générique `/parametres` du client, routes `/api/settings` ([`contrat-api.md`](contrat-api.md), « Paramètres applicatifs ») ; comportement dans [`execution.md`](execution.md). Une valeur devenue invalide après une mise à jour du modèle revient au défaut, et c'est annoncé.

**Capacité.** `settings`, du noyau, niveau par défaut ; son usage (un `settings.json` non vide, ou l'opérateur `setting`) requiert la capacité d'exécution `settings/1` (modèle résolu en `defar-modele/2`). Sans paramètre, rien ne change : modèle résolu, routes, métadonnées et OpenAPI sont identiques.

### Documents d'un enregistrement

Retenu par délégation le 14 décembre 2026, réalisé dans la référence le 15 décembre 2026 ([`conception-documents.md`](conception-documents.md), décisions 6 à 9, section 6 ; étape 4). Un **document** est un PDF tiré d'un **gabarit à champs** (AcroForm) fourni par l'analyste : chaque champ du gabarit reçoit une valeur de l'enregistrement, d'un acte de son historique, ou une mention fixe. Il s'obtient **à la demande** (aperçu marqué « Document non définitif ») ou se **produit, figé**, par une transition.

**Déclaration** : `documents.json` à la racine du module, facultatif ; le gabarit est une ressource du module (`templates/`, « Ressources » ci-dessus).

```json
{
  "$schema": "https://fabrique.local/schemas/documents/v1.json",
  "documents": {
    "bon-de-sortie": {
      "label": "Bon de sortie de matériel",
      "entity": "DemandeSortie",
      "template": "templates/bon-de-sortie.pdf",
      "specimens": "Specimen.image",
      "fields": {
        "reference": { "value": "reference" },
        "service": { "value": "demandeur.structure" },
        "priorite": { "value": "priorite", "options": { "HAUTE": "Haute", "NORMALE": "Normale", "BASSE": "Basse" } },
        "signature_demandeur": { "transition": "soumettre", "show": "signature" },
        "visa_chef": { "step": "visas.chef", "show": "by" },
        "issue_magasin": { "step": "visas.magasin", "show": "outcome" },
        "statut_document": { "status": true },
        "code": { "verification": true }
      },
      "blank": ["cadre_reserve_magasin"]
    }
  }
}
```

- Le nom d'un document suit le nom d'un module (minuscules et tirets) ; `label`, `entity` (une entité du module) et `template` sont obligatoires. Un document ne s'exporte pas.
- **Correspondance** (`fields`) : la clé est le nom complet d'un champ du gabarit, tel que l'inventaire le lit (ce n'est pas un nom du modèle : il ne se renomme pas) ; la source est l'une de cinq, liste fermée :
  - `value` : chemin d'attribut de l'entité, à travers des relations vers un enregistrement (`demandeur.structure`), mis en forme comme dans une notification (dates, nombres, libellés d'énumération et de relation) ; `options` donne, pour une énumération placée dans des boutons radio ou une liste, la valeur d'export du gabarit de chaque code (sans elle, le code). Un booléen remplit une case à cocher ; une image (non `renderOnly`) remplit un bouton ;
  - `step` : une étape **nommée** d'un circuit (`<circuit>.<nom>`, `business-lifecycle` 2.3.0), dans le **dernier tour** du circuit, et `show` : `by` (nom de la personne, figé à l'historique), `onBehalfOf` (nom de la personne remplacée, vide si la décision a été prise en son propre nom ; à lier dès que le circuit porte `delegation`), `at` (instant), `outcome` (« Accord », « Refus », « Étape passée »), `signature` (son spécimen) ;
  - `transition` : la dernière fois que la transition a été franchie, `show` : `by`, `at` ou `signature` ;
  - `status: true` : « Document définitif » ou « Document non définitif » ;
  - `verification: true` : le code de vérification d'un document figé, vide à la demande.
- `blank` déclare les champs du gabarit laissés vides ; un champ ni lié ni déclaré vide est signalé (`champ-de-gabarit-libre`, avertissement). Les sortes de champ admises dépendent de la source (`source-incompatible`) ; le validateur lit l'inventaire du gabarit ([`validateur.md`](validateur.md), « Documents »).
- **Lignes répétées** (`rows`, [`conception-rapports.md`](conception-rapports.md), R7) : le gabarit porte des rangées de champs numérotés, `complements.1.quantite`, `complements.2.quantite`… Le document les déclare une fois, sous leur préfixe :

  ```json
  "rows": { "complements": { "relation": "complements", "count": 10,
    "fields": { "equipement": { "value": "equipement.libelle" }, "quantite": { "value": "quantite" } } } }
  ```

  La clé est le préfixe des champs du gabarit : comme eux, elle ne se renomme pas. `relation` est une composition de l'entité, `count` le nombre de rangées, et chaque colonne de `fields` une source `value` lue **depuis la ligne**. Une ligne par rangée, dans l'ordre de l'écran ; une rangée sans ligne reste vide. La composition porte un `maxItems` qui ne dépasse pas `count` (`composition-non-bornee`). Un enregistrement qui a tout de même plus de lignes que de rangées n'a pas de document : il est refusé avec le nombre de lignes, rien n'est omis. Capacité d'exécution : `documentRows/1`.
- **Spécimens de signature** : un attribut `image` déclaré `"renderOnly": { "holder": "<relation>" }` (relation `oneToOne`, ou `manyToOne` couverte par une contrainte unique sur elle seule, vers l'entité des utilisateurs) forme un registre de spécimens. Une fois attaché, le spécimen n'est servi à personne, déposant et titulaire compris ; seul le rendu d'un document le lit, d'après la personne consignée à l'historique (`specimens` du document : `<Entité>.<attribut>`). Il ne se cite ni dans une règle, ni dans une étape de scénario, ni dans un écran (`specimen-lu-hors-rendu`), sauf le seul `field` lié à l'attribut dans un écran `form` de l'entité du registre, qui sert à déposer son spécimen sans le montrer (décision 8 amendée le 15 décembre 2026, retenue par délégation, à revoir par Ismaël). **Ce n'est ni une signature électronique ni une preuve** : c'est le rendu d'une image.
- **À la demande** : la rubrique `documents` d'un rôle de `roles.json` du même module cite les documents qu'il obtient (`"documents": ["bon-de-sortie"]`) ; il faut en plus que ce rôle voie lui-même l'enregistrement, par son filtre et sa portée. Le PDF porte la mention « Document non définitif » sur chaque page, sans code de vérification.
- **Figé** : l'action `{ "produce": { "document": "bon-de-sortie", "attachTo": "bonSigne" } }` d'une transition (`onComplete`, `business-lifecycle` 2.4.0, déclaré en `^2.4`) produit le document dans la transaction, l'attache à un attribut `file` en lecture seule de l'entité et lui donne un **code de vérification** ; un échec de rendu fait échouer la transition. Le document figé se lit ensuite comme le fichier de son attribut, avec les droits de cet attribut.
- **Capacité** : `documents`, du noyau, au besoin (`activations.documents`) ; son usage (un `documents.json` non vide, un `renderOnly`, une action `produce`) requiert la capacité d'exécution `documents/1`. Exécution : [`execution.md`](execution.md), « Documents » ; API : [`contrat-api.md`](contrat-api.md), « Documents ».
- Le besoin cite un document par `module:documents.<nom>` (`realizedBy`).
- **Approbation du rendu** : `signoffs.json`, à la racine du projet, versionné, garde par document (`module:nom`) l'approbation de l'analyste sur le rendu de la référence : `scenario` (`module:identifiant`, non tenu à l'écart), `record` (enregistrement nommé par une étape `create`), `persona`, empreintes du gabarit, de l'élément et de la police (`template`, `element`, `font`, `null` sans police), valeurs placées dans chaque champ (`values`), `by` et `at`. Il ne s'écrit que par l'opération `approuverDocument`, depuis la fiche du document dans le studio ([`studio.md`](studio.md), « Documents ») ; le bon de livraison recalcule les empreintes et rejoue le scénario ([`fabrication.md`](fabrication.md), « Documents »).

```json
{
  "$schema": "https://fabrique.local/schemas/signoffs/v1.json",
  "documents": {
    "materiel:bon-de-sortie": {
      "scenario": "materiel:bon-produit-a-la-validation", "record": "sortie", "persona": "awa",
      "template": "<sha256>", "element": "<sha256>", "font": null,
      "values": { "reference": "S-0001", "statut": "Document non définitif" },
      "by": "Analyste fictif", "at": "2026-12-15T10:00:00Z"
    }
  }
}
```

### Références séquentielles

Décidé le 14 décembre 2026 ([`conception-documents.md`](conception-documents.md), section 5, chantier 19 ; retenu par délégation, à revoir par Ismaël ; réalisé le 15 décembre 2026, étape 8). Un attribut `text` porte un **numéro attribué par le moteur**, sans numéro perdu ni réattribué, un compteur par période :

```json
"numero": { "type": "text", "label": "Numéro de sortie", "sequence": { "format": "DS-{year}-{n:4}" } }
```

```json
{ "id": "soumettre", "from": "BROUILLON", "to": "SOUMISE", "onComplete": [{ "assign": "numero" }] }
```

- **Format** : du texte littéral, `{year}` (quatre chiffres), `{month}` (deux chiffres, avec `{year}` seulement) et `{n}` ou `{n:k}` (compteur complété par des zéros jusqu'à `k` chiffres, `k` de 1 à 12, jamais tronqué au-delà). `{n}` figure une fois exactement, `{year}` et `{month}` au plus une fois ; aucune autre accolade. La **période** est annuelle avec `{year}` (« 2027 »), mensuelle avec `{year}` et `{month}` (« 2027-03 »), unique sans l'un ni l'autre. Elle se calcule à l'instant de l'attribution (l'horloge de l'essai à l'essai), dans le fuseau de l'application (`locale.timezone`), comme `today`.
- **Quand** : l'action `{ "assign": "<attribut>" }` d'une transition (`onComplete`, `business-lifecycle` 2.5.0, déclaré en `^2.5`) attribue le numéro dans la transaction de l'acte, et **seulement si l'attribut est vide** : un enregistrement refusé puis soumis à nouveau garde son numéro. Un attribut que n'attribue aucune action `assign` d'un workflow de son entité est numéroté **à la création**. Une validation à blanc, un refus, une transaction annulée ne consomment aucun numéro.
- **Ce qui est refusé** (`sequence-incompatible`) : un attribut numéroté ne peut être ni la clé métier, ni obligatoire, ni avoir de valeur par défaut, ni être calculé, ni porter de motif (`pattern`) ou de longueur maximale (`maxLength`) : le numéro est validé comme toute valeur, l'utilisateur ne pourrait pas corriger un champ qu'il ne saisit pas, et le compteur n'est jamais tronqué ; aucun rôle ne reçoit de droit d'écriture explicite sur lui, aucune transition ne l'exige (`requires`) ni ne l'écrit par une action `set`, aucune réaction d'abonnement ne le pose (`reaction.create.set`) ; le format est contrôlé (`format-de-sequence-invalide`), et `assign` ne cite qu'un attribut numéroté de l'entité du workflow (`attribution-invalide`). La résolution le pose `readOnly` et `unique`. Il est servi comme un texte.
- **Chargement** : le jeu d'essai, les données de référence et le `given` d'un scénario n'attribuent jamais de numéro ; une ligne chargée qui en porte un, relu au format, porte le compteur de sa période à son rang s'il est plus grand (`valeur = max(valeur, n)`). Une valeur qui ne suit pas le format n'avance rien.
- **Renommage** : l'attribut est un membre ; `assign` est une référence de genre `membre` des `references` du type `workflow`. Changer le format ne change que le rendu des numéros futurs ; changer de période fait partir de nouveaux compteurs (la migration le dit).
- **Capacité** : `sequences`, du noyau, par défaut (`activations.sequences`) ; son usage (un `sequence`) requiert la capacité d'exécution `sequences/1`. Exécution : [`execution.md`](execution.md), « Références séquentielles ».

### Reprise de données

Une **reprise** fait entrer une fois, dans une application neuve, des enregistrements venus d'un ancien outil, depuis un fichier déposé par un opérateur ([`conception-reprise.md`](conception-reprise.md), validée avec amendements par Ismaël le 15 décembre 2026 ; sa section 0 l'emporte sur le reste). Ce n'est jamais un ETL ni une synchronisation : un lot est contrôlé à blanc, relu, puis appliqué tout ou rien. **Première version : CSV seul** (section 0.8) ; le lecteur xlsx existe dans la référence mais aucune reprise ne le déclare encore.

**Déclaration.** `imports.json` à la racine du module (capacité de projet `import`, au besoin, du noyau ; capacité d'exécution `import/1`) :

```json
{
  "imports": {
    "demandes": {
      "label": "Demandes de l'ancien registre",
      "entity": "Demande",
      "source": { "format": "csv", "encoding": "utf-8", "separator": ";" },
      "match": ["numeroAncien"],
      "onExisting": "update",
      "columns": {
        "N° registre": { "member": "numeroAncien" },
        "Date du besoin": { "member": "dateBesoin", "dateFormat": "DD/MM/YYYY" },
        "Statut": { "member": "statut", "values": { "Validée": "VALIDEE", "En attente": "SOUMISE" } }
      },
      "constants": { "origine": "ANCIEN_REGISTRE" },
      "states": { "statut": ["VALIDEE", "SOUMISE"] },
      "openCircuits": { "author": "demandeur" },
      "exempt": { "notInPast": ["dateBesoin"] }
    }
  }
}
```

- `entity` : une entité du module, ou d'une dépendance qui l'**exporte en `write`** (premier effet du niveau d'un export : consentement du module fournisseur, qui n'accorde aucun droit ; `rh-socle` exporte `Agent` et `Structure` en `write` depuis sa version 1.6.0, [`conception-rh-socle-1-6.md`](conception-rh-socle-1-6.md)).
- `source` : format, encodage (`utf-8` par défaut), séparateur (`,` par défaut), ligne d'en-tête (`headerRow`, 1 par défaut), déclarés et jamais devinés.
- `match` : identité d'une ligne ; par défaut la clé métier, sinon un attribut unique ou exactement les champs d'une contrainte unique.
- `columns` (par texte d'en-tête) et `constants` : les membres remplis, avec leur conversion (tableau ci-dessous). Un attribut calculé, un fichier, une relation inverse, un membre caché au rôle qui écrit l'entité ne se reprennent pas.
- `onExisting` : `reject` (défaut) ou `update`, qui ne modifie que les enregistrements que cette reprise a écrits et que rien n'a touchés depuis.
- `states` : les états admis de chaque membre d'état repris, **écrits sans transition**, sans action ni événement. Un état qui attend une approbation demande `openCircuits`, dont `author` (une relation reprise vers les utilisateurs) est écarté des approbateurs comme l'ouvreur.
- `exempt` : exemptions nommées, chacune en réserve au bon : `notInPast` d'un membre repris, règles `validation` nommées de l'entité du module. Cela déroge, pour la reprise seule, à l'application d'office des règles `validation` : une modification ultérieure de l'enregistrement rejuge les contrôles des membres qu'elle change (et toujours une règle à implémenter). Aucune exemption sur l'entité d'une dépendance.
- `unscoped: "allow"` : admet, sur une entité cloisonnée, une ligne dont la structure est vide (sinon refusée, `hors-de-toute-portee`). La structure n'est jamais prise de l'opérateur.
- `correctClosed: { reason }` : avec `update`, corrige des enregistrements clos que cette reprise a écrits (réserve au bon).

**Droits.** La rubrique `imports` d'un rôle de `roles.json` cite les reprises qu'il lance ; ce rôle n'a pas de `for`, a la portée `all` (ou aucune) et pas de `filter` sur l'entité visée, et porte `write` (création, et modification pour `update`). Une fenêtre fixée par l'exploitant (`DEFAR_REPRISE_DE_DONNEES_JUSQUA`) borne la reprise dans le temps ; fermée, tout contrôle et toute application sont refusés (`import-closed`), le journal reste lisible.

**Jugement d'une ligne** (contrôle à blanc et application, mêmes règles) : conversions, identité (deux lignes de même identité : `doublon`), relations par clé métier (cible absente : `reference`, une ligne du même lot pouvant désigner une autre ligne du lot), existant (`unchanged` si les valeurs reprises sont égales ; sinon `existe` sans `update`, `modifie-depuis` si l'enregistrement a changé depuis la reprise, `etat-modifie` si l'état diffère, `etat-clos` s'il est clos sans `correctClosed`), état non admis (`etat-non-admis`), contraintes et règles de l'entité comme une écriture (`unique`, `required`…), portée (`hors-de-toute-portee`), droit de création ou membre non modifiable (`forbidden`), circuit (`circuit-sans-approbateur`, `circuit-franchi`), cycle entre lignes (`cycle`). Une référence séquentielle vide reçoit un numéro ; un numéro fourni est gardé et avance le compteur. Les messages ne citent jamais la valeur d'une cellule.

**Effets.** Un enregistrement repris porte la marque `_import` (reprise, lot, date, opérateur), son `_audit` dit l'opérateur, son historique s'ouvre par une entrée `created` de source `import`. Aucun événement, aucune notification, aucun appel sortant, aucune action de transition.

La lecture des fichiers et les conversions sont du code de defar, identique dans les deux moteurs (`src/tableur/` dans la référence), fixé par les vecteurs [`tests/vecteurs/import.json`](../tests/vecteurs/import.json).

**Lecture.** Le format, l'encodage, le séparateur, la feuille et la ligne d'en-tête sont déclarés, jamais devinés ; le fichier est lu en entier, en mémoire.

- **CSV** : encodage `utf-8` (marque d'ordre des octets retirée) ou `windows-1252` ; décodage strict, et en `windows-1252` les cinq octets que ce jeu ne définit pas (0x81, 0x8D, 0x8F, 0x90, 0x9D) rendent eux aussi le fichier illisible ; séparateur `;`, `,` ou tabulation ; guillemets doublés, un champ entre guillemets pouvant porter séparateurs et fins de ligne ; un guillemet au milieu d'un champ sans guillemets est un caractère ordinaire ; un caractère après un guillemet fermant, ou un guillemet jamais fermé, rendent le fichier illisible ; fins de ligne CRLF, LF ou CR seul. Une ligne entièrement vide (rien, des blancs ou des séparateurs seuls) est ignorée ; une ligne dont le nombre de cellules diffère de l'en-tête est refusée (code de ligne `colonnes`).
- **xlsx** : une feuille nommée (nom comparé exactement) ; chaîne partagée (texte enrichi compris, lecture phonétique ignorée), chaîne en ligne et formule texte (`t="str"`) lues comme texte, échappements `_xHHHH_` décodés ; nombre lu brut, jamais par un format d'affichage ; booléen ; cellule en erreur (`#N/A`…), refusée à la conversion ; formule : la valeur en cache seule, rien sans valeur en cache ; cellule fusionnée : la valeur de sa première cellule seule ; feuille ou rangée masquée : lue comme les autres ; système de dates 1900 ou 1904 du classeur. L'archive décompressée ne dépasse pas 100 Mio.
- **Lignes** : le numéro d'une ligne est celui que voit l'opérateur, la ligne physique où elle commence dans un CSV (1 pour la première ligne du fichier), le numéro de rangée dans une feuille. Les lignes qui précèdent la ligne d'en-tête déclarée sont ignorées, comme une rangée dont toutes les cellules sont vides. Un lot compte au plus 10 000 lignes de données.
- **Texte** : forme NFC, blancs de début et de fin retirés ; une cellule vide vaut `null`.
- **Colonnes** : désignées par le texte de leur en-tête. Deux en-têtes identiques rendent le fichier illisible ; une colonne déclarée absente aussi ; une colonne non déclarée est ignorée et nommée au compte rendu.

Erreurs de lot (aucune ligne n'est jugée) : `fichier-illisible`, `encodage`, `feuille-absente`, `colonne-absente`, `colonne-en-double`, `lot-trop-grand`, `decompression`.

**Conversions** d'une cellule vers la valeur du membre qu'elle remplit (une cellule vide vaut `null` ; une cellule non convertible refuse la ligne, code `conversion`, avec la colonne) :

| Type du membre | Cellule texte (CSV, ou texte d'un classeur) | Cellule d'un classeur |
|---|---|---|
| `text`, `email`, `phone`, `url` | le texte | un nombre, écrit sans exposant ni séparateur (1E+21 → `1000000000000000000000`) |
| `integer` | chiffres, signe, séparateur de milliers déclaré (`thousands`), groupes de trois chiffres | nombre entier, au plus 2^53 - 1 |
| `decimal`, `amount` | séparateur décimal (`decimal`, `.` par défaut) et de milliers (`thousands` : rien par défaut, `" "`, espace insécable, `.` ou `,`) ; pas d'exposant | nombre brut, sans arrondi |
| `date` | `dateFormat` : `YYYY-MM-DD` (défaut), `DD/MM/YYYY`, `DD-MM-YYYY`, `DD.MM.YYYY`, `MM/DD/YYYY`, deux chiffres pour le jour et le mois ; date du calendrier | numéro de série entier (système 1900 : 1 est le 1er janvier 1900, 60 le 29 février 1900, refusé ; système 1904 : 0 est le 1er janvier 1904) |
| `datetime` | `dateFormat`, une espace, puis `HH:mm` ou `HH:mm:ss`, lu dans le fuseau de l'application (`locale.timezone`), une heure qui existe deux fois désignant son premier passage et une heure qui n'existe pas étant décalée de la durée du saut (comme partout dans defar) | numéro de série avec fraction, arrondi à la seconde la plus proche, dans le fuseau de l'application |
| `time` | `HH:mm` ou `HH:mm:ss` (00 à 23) | fraction de jour dans [0, 1[, arrondie à la seconde la plus proche |
| `boolean` | textes de vrai et de faux déclarés (`true`, `false`), comparés exactement ; par défaut `true` et `false` | booléen |
| `enum`, membre d'état | table `values` de la colonne, puis le code exact, puis le libellé exact | idem, un nombre lu comme texte |
| relation vers un | clé métier de la cible en forme canonique ([`src/cles.js`](../src/cles.js)) | idem |
| relation vers plusieurs | clés séparées par `split`, blancs retirés, clé vide refusée, doublons retirés | idem |

## 9. Manifeste et descripteur de module

### Arborescence d'un projet

```
gestion-salles/
├── app.json                      # manifeste du projet
└── modules/
    └── reservations/
        ├── module.json           # descripteur du module
        ├── domain.json           # entités, énumérations
        ├── roles.json            # rôles du module et leurs droits
        ├── settings.json         # paramètres applicatifs (facultatif)
        ├── imports.json          # reprises de données (facultatif)
        ├── data/                 # jeux de données ; data/files/ : fichiers d'essai (ressources)
        ├── templates/            # gabarits PDF des documents (ressources)
        ├── imports/              # fichiers d'import d'essai (ressources, chantier 3)
        └── features/
            ├── reserver-salle/
            │   ├── feature.json  # libellé, points d'entrée (menus, API)
            │   ├── screens/
            │   ├── rules.json
            │   ├── actions.json  # actions en phrases (facultatif)
            │   └── workflow.json
            └── valider-reservation/
                └── …
```

Les modules du catalogue n'apparaissent pas dans `modules/` : ils sont seulement référencés dans le manifeste.

À la racine, `assets/` (logo, et polices sous `assets/polices/`) porte les ressources du thème. Les fichiers non JSON ne sont lus qu'à ces emplacements (« Ressources », ci-dessous).

À la racine, à côté de `app.json`, deux fichiers facultatifs, trouvés par leur nom (le manifeste ne les cite pas) : `trial.json` (jeu d'essai : horloge, personas, annuaire et données propres au projet) et `requirements.json` (besoin et traçabilité, ci-dessous).

### Ressources

Les métadonnées sont en JSON ; quelques fichiers d'un projet ne le sont pas : ce sont des **ressources**, opaques pour le modèle, rangées à des **emplacements fermés** et désignées par leur chemin. La table des sortes (`src/ressources.js`, `SORTES_DE_RESSOURCES`) :

| Sorte | Emplacement | Formats (reconnus par leurs octets de tête) | Taille au plus | Cité par |
|---|---|---|---|---|
| gabarit | `modules/<m>/templates/` | PDF, sans chiffrement ni XFA | 5 Mio | `documents.json` (`template`), étape 4 du chantier des documents |
| logo | `assets/` | PNG, JPEG | 512 Kio | `designSystem.logo` (« Système de design ») |
| police | `assets/polices/` | TTF, OTF | 2 Mio | `designSystem.font` (« Système de design ») |
| fichier d'essai | `modules/<m>/data/files/` | PNG, JPEG, PDF | 1 Mio | une ligne d'un jeu de données (ci-dessous) |
| fichier d'import d'essai | `modules/<m>/imports/` | CSV (UTF-8 ou windows-1252), xlsx lisible ; 2 000 lignes non vides au plus, par feuille d'un classeur | 1 Mio | une étape `import` d'un scénario (« Reprise de données », chantier 3) |

- **Rien d'autre.** Hors de ces emplacements, un fichier non JSON est ignoré, comme aujourd'hui ; dans l'un d'eux, son format est contrôlé : le SVG est refusé (il peut porter des scripts), un PDF qui contient du JavaScript ou des actions aussi (toute action, liens `URI` et `GoTo` compris, noms écrits avec l'échappement `#xx` compris), l'extension doit répondre au format reconnu (`ressource-invalide`). Une ressource rangée par module l'est sous un module local déclaré par `app.json`, sinon `ressource-invalide`. Un fichier dont le nom commence par un point est ignoré, comme partout dans le projet : il n'est ni lu, ni cité, ni transporté. Une ressource ne se renomme pas : on la remplace.
- **Empreinte.** Une ressource est désignée hors du projet par l'empreinte SHA-256 de ses octets : c'est sous ce nom qu'elle voyage à côté du modèle résolu (`ressources/<empreinte>.<extension>`, [modele-resolu.md](modele-resolu.md), « Ressources ») et qu'elle entre dans les empreintes de l'outillage.
- **Validation** ([validateur.md](validateur.md), « Ressources ») : citée et absente, `ressource-introuvable` (erreur) ; présente et citée par rien, `ressource-orpheline` (avertissement) ; illisible, hors format ou trop grande, `ressource-invalide` (erreur).
- **Fichiers d'essai.** Une ligne d'un jeu de données d'essai (`kind: "sample"`) donne à un attribut `file` ou `image` la valeur `{ "resource": "data/files/plan-baobab.png" }`, chemin relatif au module ; dans `trial.json`, le chemin part de la racine du projet (`modules/reservations/data/files/plan-baobab.png`). Le fichier est chargé avec le jeu d'essai, comme s'il avait été déposé, sous son nom de fichier ; les règles de l'attribut s'appliquent (`accept`, `maxSize`, pas de PDF pour une `image`), sans quoi `valeur-invalide`. Les données de référence (`seed`) et la situation de départ d'un scénario (`given`) ne citent pas de fichier d'essai, ni les données d'un module du catalogue. Un fichier d'essai ne va jamais dans une application livrée : seul `essai.json` le cite.
- **Dépôt.** Une ressource entre dans le projet par un dépôt (`.defar/depots/<empreinte>`, studio ou `npm run deposer`), qu'une opération typée place ensuite à son emplacement ([edition.md](edition.md), « Ressources »).

### Besoin et traçabilité (`requirements.json`)

Des scénarios verts prouvent que le modèle tient ce qu'il dit, pas qu'il dit tout ce que le besoin demande (voir [`pilote-conges.md`](pilote-conges.md), « Relecture critique »). `requirements.json` garde le besoin tel que le métier l'a écrit, découpé en **exigences** numérotées, chacune reliée aux éléments du modèle qui la réalisent et aux scénarios qui la vérifient, et les **hypothèses** prises pendant le cadrage.

```json
{
  "statement": "Une direction veut gérer les demandes de congés de ses agents. …",
  "requirements": [
    {
      "id": "E5",
      "text": "Le solde de congé annuel de l'agent ne peut pas devenir négatif.",
      "realizedBy": ["conges:rules.soldeSuffisant", "conges:entities.SoldeConge"],
      "verifiedBy": ["conges:solde-insuffisant", "conges:tenir-les-soldes"],
      "note": "Deux opérations peuvent casser l'invariant : une demande, et une baisse des droits par la DRH."
    }
  ],
  "assumptions": [
    {
      "id": "H6", "text": "La DRH peut refuser une demande à toute étape.",
      "origin": "assistant", "status": "toConfirm",
      "requirements": ["E6"], "verifiedBy": ["conges:refus-motive"]
    }
  ]
}
```

- `realizedBy` : éléments au format des `covers` d'un scénario, précédés du nom du module (`conges:entities.DemandeConge.attributes.joursOuvres`, `conges:features.tableau-de-bord`, `rh-socle:rules.sameStructureAs`). Catégories : `entities`, `enums`, `rules`, `roles`, `screens`, `events`, `features`, `subscriptions`, `api`, `settings` (paramètre applicatif, `conges:settings.seuilValidationDrh`), `documents` (document d'un enregistrement, `materiel:documents.bon-de-sortie`). Un cycle de vie, sa transition ou son circuit se citent sous la fonctionnalité qui les porte (`conges:features.saisir-demandes.workflow`, `….workflow.transitions.valider`, `….workflow.approvals.visa`).
- `verifiedBy` : scénarios désignés par `module:identifiant`.
- `origin` : `assistant` ou `analyst` ; `status` : `toConfirm`, `confirmed` ou `rejected`. Une hypothèse rejetée reste dans le fichier, pour mémoire de la décision, avec son motif facultatif `rejectionReason` (refusé pour un autre statut). Seul l'analyste confirme ou rejette (page « Besoin » du studio).
- Le validateur relève une référence morte (`reference-inconnue`), un scénario cité qui n'existe pas (`scenario-inconnu`), un numéro en double, et signale une exigence sans scénario ou sans élément. Le renommage d'un élément met à jour `realizedBy`.
- Le bon de livraison reprend chaque exigence (couverte par N scénarios verts, ou non couverte) et chaque hypothèse (statut, scénario qui la tient) ; une exigence sans scénario vert ou une hypothèse non confirmée y est une réserve ([`fabrication.md`](fabrication.md)).

### Manifeste du projet (`app.json`)

Contenu :

- **Identité** : nom, libellé, version, description.
- **Cible de génération** : générateur (ex. `jmix`) et sa version, template de projet.
- **Design system** : thème, couleurs principale et secondaire, logo et police (voir « Système de design » ci-dessous).
- **Modules locaux** : liste des dossiers de `modules/`.
- **Modules du catalogue** : nom + version (contrainte de version comme Maven).
- **Capacités du noyau** activées ou désactivées (`activations`, facultatif ; voir « Capacités activables » plus bas).
- **Personnalisations** des modules importés, limitées à leurs points d'extension.
- **Rôles applicatifs** composés à partir des rôles des modules.
- **Menu** : ordre des modules, regroupements, surcharges.
- **Authentification** : fournisseur et paramètres.
- **Livraison** : cible de déploiement (Compose, Kubernetes, Helm), observabilité.

```json
{
  "$schema": "https://fabrique.local/schemas/app/v1.json",
  "name": "gestion-salles",
  "label": "Gestion des salles",
  "version": "0.1.0",
  "target": { "generator": "jmix", "generatorVersion": "2.x", "template": "jmix-standard" },
  "designSystem": { "theme": "institutionnel", "primaryColor": "#0B3D6E" },
  "modules": {
    "local": ["reservations"],
    "catalog": [
      { "name": "rh-socle", "version": "^1.4" },
      { "name": "business-lifecycle", "version": "^2.0" }
    ]
  },
  "customizations": {
    "rh-socle": { "hide": ["screens.agent-carriere"] }
  },
  "roles": {
    "gestionnaire-salles": { "includes": ["reservations:gestionnaire", "rh-socle:lecteur"] },
    "agent": { "includes": ["reservations:demandeur"] }
  },
  "menu": [
    { "group": "Réservations", "from": "reservations" },
    { "group": "Administration", "items": ["reservations:types-salle", "rh-socle:structures"] }
  ],
  "auth": { "provider": "keycloak" },
  "delivery": { "targets": ["compose", "helm"], "observability": "opentelemetry" }
}
```

### Système de design

`email` (facultatif) règle ce que disent les **courriels**, copies des notifications qui portent le canal `email` ([`conception-courriels.md`](conception-courriels.md)) : `{ "content": "full" }`, par défaut, reprend l'objet et le texte de la notification ; `{ "content": "notice" }` dit seulement qu'une notification attend, avec le lien, pour une application dont les demandes sont sensibles.

`designSystem` porte les **jetons minimaux du thème** ([`conception-documents.md`](conception-documents.md), décision 10 et section 7) : deux couleurs, un logo et une police, tous facultatifs. `theme` nomme en plus un thème de l'organisation, dont les couleurs vivent hors du modèle, dans l'installation ([`conception-themes-organisation.md`](conception-themes-organisation.md)) ; s'il fixe une marque, elle l'emporte sur `primaryColor`.

```json
"designSystem": { "theme": "institutionnel", "primaryColor": "#0B3D6E", "secondaryColor": "#5A6B7D", "logo": "assets/logo.png", "font": "assets/polices/texte.ttf" }
```

| Jeton | Valeur | Effet |
|---|---|---|
| `primaryColor` | couleur hexadécimale | couleur principale du client générique (en-tête, liens, sélection) |
| `secondaryColor` | couleur hexadécimale | réservée à la mise en forme standard des documents, qui n'existe pas encore : sans effet aujourd'hui, le bon le dit |
| `logo` | fichier du projet directement sous `assets/` (PNG, JPEG ; extension en minuscules ou en majuscules) | affiché dans la coquille du client, avant le nom de l'application |
| `font` | fichier du projet directement sous `assets/polices/` (TTF, OTF ; extension en minuscules ou en majuscules) | police du client (corps de page et composants) et police **embarquée dans les documents** |
| `theme` | nom libre | ni appliqué ni vérifié (thème et design des cibles, chantier 16) ; le bon le dit |

- **Pas d'URL.** Le logo et la police sont des ressources du projet (« Ressources », ci-dessus) : le schéma refuse une URL, qui supposerait une lecture réseau au moment du rendu (requêtes forgées vers d'autres serveurs, pas de rendu hors ligne). Le validateur les compte comme citées ; cités et absents, `ressource-introuvable` sur `app.json`.
- **Police par défaut.** Sans `font`, le client garde la pile système et les documents s'écrivent en DejaVu Sans, fournie avec chaque socle (licence Bitstream Vera, qui en permet l'embarquement). Les polices du système hôte ne servent jamais.
- **Licence.** Déposer une police vaut déclaration de l'analyste que sa licence en permet l'embarquement ; la phrase d'exploitation de la capacité `documents` du bon la reprend, avec le nom du fichier et la famille de la police.
- **Police d'un projet à documents.** Quand un module local déclare des documents, la police doit pouvoir être embarquée par les deux moteurs et écrire le français : sinon `police-non-embarquable` (erreur), pour une police à contours CFF (OTF `OTTO`, que PDFBox ne sait pas embarquer), une police dont la licence, inscrite dans le fichier (champ `fsType` de la table OS/2), interdit l'embarquement (« Restricted License », ou en image seulement ; PDFBox la refuse), une police que la bibliothèque PDF ne sait pas lire, ou une police à laquelle manque l'un des caractères d'un jeu fermé du français : ASCII imprimable, lettres accentuées minuscules et majuscules, ç, œ, æ et leurs majuscules, apostrophe typographique, guillemets, euro, espace insécable et espace fine insécable (la mention « Document non définitif » y est comprise). Une licence qui interdit seulement le sous-ensemble est admise : la police est alors embarquée entière. Au rendu, un caractère d'une valeur que la police ne dessine pas (hors fins de ligne) fait échouer le document dans les deux moteurs, avec le même message (« la police du document ne dessine pas « ŋ » (champ « reference ») ») : jamais un glyphe vide. Un projet sans document peut déclarer une police OTF à contours CFF : seul le client s'en sert.
- **Aucune capacité.** Les jetons sont du noyau et n'ont pas de capacité à activer (décision 19 de la conception).
- **Exécution.** Le modèle résolu remplace `logo` et `font` par `{ "resource": "<empreinte>", "mediaType": "…" }` ([modele-resolu.md](modele-resolu.md)) ; le serveur les sert sans authentification par `GET /api/meta/assets/<empreinte>` et les cite sous ce chemin dans `/api/meta/public` et `/api/meta/app` ([contrat-api.md](contrat-api.md), « Métadonnées »).

### Descripteur de module (`module.json`)

Contenu :

- **Identité** : nom (sert de préfixe, ex. `rh-socle:`), libellé, version.
- **Dépendances** : modules dont il utilise les éléments publics. La contrainte de version est facultative pour un module local (le manifeste fixe les versions) et obligatoire pour un module publié au catalogue (contrôlé à la publication). Quand elle est déclarée, le validateur vérifie que la version retenue par le manifeste la respecte.
- **Exports** : entités, rôles, API, événements, paramètres applicatifs (`settings`) mis à disposition des autres modules.
- **Types d'éléments fournis** (optionnel, modules du catalogue) : schéma, version, validateur, traducteur, opérations typées et migrations (ex. `workflow`, `job`, `service`) ; voir [`types-elements.md`](types-elements.md).
- **Descripteur de capacité** (optionnel, modules du catalogue) : bloc `activation`, qui fait du module une capacité que le projet active en le déclarant (voir « Capacités activables » plus bas).
- **Organisation** (optionnel, modules du catalogue, un seul par projet) : bloc `organization`, qui déclare l'arbre des structures et le rattachement des personnes (voir « Organisation » plus bas).
- **Points d'extension** : ce qu'un projet consommateur peut ajouter, masquer ou surcharger.
- **Fonctionnalités** : liste des dossiers de `features/`.

```json
{
  "$schema": "https://fabrique.local/schemas/module/v1.json",
  "name": "reservations",
  "label": "Réservations",
  "version": "0.1.0",
  "dependsOn": [
    { "module": "rh-socle", "uses": ["entities.Agent", "rules.managerOf"] },
    { "module": "business-lifecycle", "uses": ["elementTypes.workflow"] }
  ],
  "exports": {
    "entities": { "Salle": "read", "Reservation": "read" },
    "roles": ["demandeur", "gestionnaire"],
    "events": ["ReservationValidee"]
  },
  "extensionPoints": {
    "entities.Salle.attributes": "add",
    "screens.reservation-detail": ["hide", "addFields"],
    "rules.capaciteMax": "override"
  },
  "features": ["reserver-salle", "valider-reservation"]
}
```

### Capacités activables

Décidé le 8 décembre 2026 ([`conception-capacites.md`](conception-capacites.md), neuf décisions validées). Une **capacité** est une notion que le projet active : une notion du noyau, ou un module du catalogue qui porte un bloc `activation`. Elle ne se confond pas avec une **capacité d'exécution** (`timers/1`), entrée versionnée de `capabilities` du modèle résolu, qui dit ce que le modèle exige de la cible.

- **Disponible** : toute capacité du noyau, et toute capacité du catalogue présente dans le dossier du catalogue (pas de politique d'organisation : une organisation interdit un module en le retirant du catalogue).
- **Activée** : par le projet. Une capacité du noyau l'est selon son niveau, sauf avis contraire dans `activations` ; une capacité du catalogue l'est si et seulement si son module est déclaré dans `modules.catalog`.
- **Utilisée** : par le modèle. Le validateur relève les usages ; la résolution en déduit les capacités d'exécution requises.

**Niveaux.** **Cœur** : sans quoi aucune application de gestion n'existe (domaine, fonctionnalités, écrans, rôles, règles, événements, abonnements) ; jamais désactivable, sans nom dans `activations`. **Par défaut** : fréquente, et son usage ordinaire s'exécute sans rien demander à l'exploitation ; une capacité du noyau par défaut est activée si le projet ne dit rien. **Au besoin** : elle demande une ressource hors de l'application (hôte à joindre, secret, ponctualité, instance unique), porte une restriction sensible ou sert rarement ; l'assistant ne l'active qu'en citant le besoin. Pour une capacité du catalogue, le niveau ne règle que la consigne de l'assistant et l'affichage.

| Capacité | Fournie par | Niveau | Capacités d'exécution que son usage peut requérir |
|---|---|---|---|
| `notifications` (`notifications.json`, réaction `notify`) | noyau | par défaut | aucune |
| `aggregates` (`measure`, `group` : tableau, `kpi` ou graphique agrégés) | noyau | par défaut | `stepDurations/1`, pour les seuls délais par étape (`source`) |
| `files` (types `file`, `image`) | noyau | par défaut | aucune |
| `externalApi` (API `visibility: "external"`) | noyau | par défaut | aucune |
| `settings` (`settings.json`, opérateur `setting`) | noyau | par défaut | `settings/1` |
| `organization` (`for` et `scope` d'un rôle, `behaviors.dataScope` d'une entité) | noyau | au besoin | `organization/1`, `dataScope/1` |
| `documents` (`documents.json`, `renderOnly`, action `produce`) | noyau | au besoin, `requires: ["files"]` | `documents/1`, et `documentRows/1` pour des lignes répétées |
| `sequences` (propriété `sequence` d'un attribut, action `assign`) | noyau | par défaut | `sequences/1` |
| `changes` (`behaviors.history` d'une entité) | noyau | par défaut | `changes/1` |
| `actions` (`actions.json`, `run`, `blocking`) | noyau | par défaut | `actions/1`, et `organization/1` si une recherche remonte les structures (`upward`) |
| `business-lifecycle` (cycle de vie, approbations) | catalogue | par défaut, `requires: ["notifications"]` | `systemTransitions/1`, `excludedApprovers/1`, `delegation/1`, `actions/1` |
| `planification` (type `job`) | catalogue | au besoin | `timers/1` |
| `integrations` (type `service`, réaction `callService`) | catalogue | au besoin | `services/1` |

**Déclaration dans `app.json`** (facultative) : `"activations": { "notifications": false }`. Les clés sont les capacités du noyau hors cœur, en liste fermée ; les valeurs des booléens. Une clé absente laisse la capacité à son niveau. Jamais de module du catalogue. `activations` n'est jamais recopiée dans le modèle résolu.

**Descripteur d'un module du catalogue** (bloc `activation` de `module.json`, refusé dans un module local) :

```json
"activation": {
  "label": "Traitements planifiés", "level": "onDemand",
  "description": "Exécuter à heure fixe un traitement qui émet un événement.",
  "execution": ["timers/1"],
  "exploitation": ["Une seule instance exécute les échéances, ou un verrou partagé."],
  "requires": []
}
```

`level` vaut `default` ou `onDemand` (`core` est réservé au noyau) ; `execution` dit ce que l'usage **peut** requérir ; `exploitation` porte des phrases pour le bon de livraison et l'assistant, non interprétées ; `requires` nomme d'autres capacités, sans condition. Le descripteur vit chez son fournisseur, sans version propre : il s'ajoute en version mineure du module, et le durcir (niveau plus strict, `requires` de plus) est un changement majeur. Les capacités du noyau sont décrites par la plateforme (`CAPACITES_DU_NOYAU`, `src/capacites.js`), qui ne les durcit jamais.

**Contrôles** ([`validateur.md`](validateur.md), « Capacités ») : une capacité du noyau utilisée sans être activée est une erreur (`capacite-non-activee`), comme une capacité activée qui en requiert une qui ne l'est pas (`dependance-de-capacite`). Une capacité activée et inutilisée, ou une notion acceptée sans effet dans l'application de référence (`delivery.retries`, `history`…), n'est **pas** une anomalie : `verifierProjet` la rend dans un **relevé**, repris par le studio et le bon de livraison. Une notion acceptée sans effet qui promettrait une restriction serait une erreur (`notion-differee`) ; aucune ne l'est plus depuis que `dataScope` est exécuté (étape 4 du cloisonnement).

**Désactiver** une capacité est un interdit de conception : le modèle ne peut plus s'en servir, mais l'application fabriquée garde ses routes (`POST /files`, `/notifications`) ; le bon le dit.

### Organisation

Décidé le 9 décembre 2026 ([`conception-cloisonnement.md`](conception-cloisonnement.md), quatorze décisions validées ; réalisé le 9 décembre 2026, étapes 1 à 8). Le **noyau connaît une forme, l'arbre de structures, et sait calculer la portée d'un rôle sur cet arbre ; il ne connaît aucune source**. C'est un module du catalogue qui décrit son organisation, dans un bloc `organization` de son `module.json` (décision 4) ; `rh-socle` le porte depuis sa version 1.5.0 :

```json
"organization": { "entity": "Structure", "parent": "parent", "level": "niveau",
                  "members": { "entity": "Agent", "structure": "structure" } }
```

- `entity` : l'entité des structures, désignée par sa clé (`key`, de texte : `Structure.code`) ; `parent` : sa relation vers-un, **facultative**, vers elle-même (la structure parente ; vide pour une racine) ; `level` (facultatif) : un attribut d'énumération qui porte le niveau, dont les codes sont les niveaux de l'organisation (`rh-socle:NiveauStructure` : `DIRECTION`, `SERVICE`, `SITE`, `ANTENNE`, `UNITE`) ; `members` : l'entité des personnes, qui doit être celle d'`auth.user` du projet, et sa relation vers-un de rattachement vers l'entité des structures. **Une seule structure de rattachement par personne.**
- Le bloc est refusé dans un module local ; un projet en a un au plus ; il ne nomme que des éléments de son module, **exportés** (les deux entités, l'énumération des niveaux). Un niveau propre à une organisation demande une nouvelle version du module : le point d'extension `add` n'est pas exécuté.
- Le site est un niveau de l'arbre (décision 3) : un site dépend de la direction générale, ses antennes dépendent de lui. Organisation fictive d'exemple (`tests/vecteurs/portee.json`) : `DG` ; ses directions et leurs services ; `SITE-NORD` et `SITE-SUD` (niveau `SITE`) et leurs antennes (`ANT-SEC-N`…).
- Écrire l'organisation (structures, leur `parent`, leur niveau, leur clé, le rattachement des personnes) est une fonction de confiance, réservée aux rôles transverses (décision 5) ; `Structure` et `Agent` portent `audit`.

**Portée d'un rôle** (décision 2). Pour une personne rattachée à une structure S :

| Forme | Ensemble des structures |
|---|---|
| `"structure"` | S seule |
| `"descendants"` | S et tout ce qui en dépend (fermeture par `parent`) |
| `{ "level": "SITE" }` | le sous-arbre de S si S est de ce niveau, sinon celui de son premier ancêtre de ce niveau ; rien s'il n'y en a pas |
| `"all"` | tout, y compris ce qui n'a pas de structure |

Une personne sans fiche ou sans structure n'a rien dans une portée restreinte ; un enregistrement sans structure n'appartient qu'à la portée `all`. Le calcul (sémantique commune à la référence et aux cibles) est dans [`execution.md`](execution.md), « Portée d'un rôle », fixé par les vecteurs `tests/vecteurs/portee.json`.

**Rôle réservé à une structure** (`for`, décision 8 ; réalisé dans la référence à l'étape 2 du chantier, `spring-react` à l'étape 3). Dans `roles.json` :

```json
"gestionnaire-nord": { "label": "Gestionnaire du site Nord", "for": { "structure": "SITE-NORD", "includeDescendants": true },
                       "features": ["gerer-salles"], "entities": { "Salle": "write" } }
```

- Le rôle ne vaut que pour les personnes rattachées à la structure dont la clé est `structure` (`Structure.code`), ou, avec `includeDescendants: true`, à une structure qui en dépend ; `includeDescendants` vaut `false` par défaut. Hors de là, il n'existe pas pour la personne : ni fonctionnalités, ni droits, ni transitions, ni désignation (`roleMembers`, approbateurs, destinataires), ni droit d'écrire un paramètre. Le filtre se recalcule à chaque requête : un changement de rattachement vaut dès la requête suivante.
- Il demande la capacité du noyau `organization` (au besoin : `"activations": { "organization": true }`), un module du catalogue qui déclare l'organisation, une dépendance vers ce module, un `auth.user` ; la clé est contrôlée contre le jeu d'essai (`structure-inconnue`). Un rôle réservé n'écrit pas l'organisation.
- **Écrire l'organisation** (structures, leur `parent`, leur niveau, leur clé, et le rattachement des personnes) est réservé aux rôles sans `for` et, s'ils portent une portée, de portée `all` ; personne ne modifie son propre rattachement ; une boucle dans `parent` est refusée (erreur de validation `cycle`).

**Cloisonnement des données** (`dataScope` et `scope`, décisions 1, 2, 6, 7 et 9 ; réalisé dans la référence à l'étape 4 du chantier, `spring-react` à l'étape 5). Une entité se cloisonne dans `domain.json` :

```json
"DemandeMateriel": { "...": "...", "behaviors": { "dataScope": "demandeur.structure" } },
"Equipement":      { "...": "...", "behaviors": { "dataScope": "structure" } }
```

- `behaviors.dataScope` nomme une relation vers-un, ou un chemin de relations vers-un (`demandeur.structure`), qui aboutit à l'entité des structures de l'organisation. Avec un chemin, l'historique suit la personne réaffectée (l'ancien responsable perd la vue de ses anciennes demandes, le nouveau voit le passé) ; une relation directe fige la structure, et prend par défaut, à la création, la structure de l'utilisateur. Un enregistrement dont un maillon du chemin est vide n'a pas de structure : seule la portée `all` le voit.
- L'enfant d'une composition d'une entité cloisonnée est cloisonné d'office par `<inverse>.<chemin du parent>` (`demande.demandeur.structure`), accès direct compris : la composition doit déclarer son `inverse`.
- Chaque rôle qui touche une entité cloisonnée porte une **portée** `scope` (décision 7) : il la lit ou l'écrit, il écrit une relation vers elle, ou il est désigné (approbateur, escalade, destinataire d'un `notify`, `roleMembers`) dans un circuit ou une réaction qui la touche. Les formes sont celles du tableau ci-dessus :

```json
"gestionnaire-materiel": { "label": "Gestionnaire des moyens du site", "scope": { "level": "SITE" },
                           "entities": { "DemandeMateriel": "read", "Equipement": "write" } }
```

- La portée se compose par un « et » avec le filtre du rôle, à l'intérieur de chaque rôle ; les rôles s'additionnent comme avant (un rôle `all` n'est pas annulé par un rôle restreint). Elle ne fait que restreindre ; le système et les approbateurs d'un circuit ouvert ne changent pas.
- Elle ferme aussi les canaux de la décision 9 : une relation n'admet qu'une cible visible (sinon, même réponse qu'un identifiant inexistant) ; un chemin qui traverse une relation vers une entité cloisonnée est omis ou refusé, et le validateur le refuse dans le `search` d'un écran ; les désignations par rôle sont réduites aux porteurs dont la portée couvre l'enregistrement ; une relation plusieurs-plusieurs ne sert que ses cibles visibles. Le détail est dans [`execution.md`](execution.md), « Cloisonnement par structure ».
- Elle demande la capacité `organization` activée, un module qui déclare l'organisation et une dépendance vers lui ; le modèle résolu requiert alors `dataScope/1` et `organization/1`. Contrôles : [`validateur.md`](validateur.md), « Organisation et rôles réservés ».

Ce qui reste ouvert (libellé `_display` d'un lien, calculs, unicité et refus `in-use`, parties à implémenter, conditions `when`…) est écrit au bon dans « Hors du champ » ([`conception-cloisonnement.md`](conception-cloisonnement.md), section 6).

### Validation globale

Avant toute résolution, un validateur vérifie :

- chaque fichier contre son JSON Schema ;
- les références : un `bind` pointe vers un attribut existant, une transition vers des états existants, une entité d'un autre module vers un export déclaré ;
- les dépendances : pas de cycle, versions compatibles ;
- les personnalisations : uniquement sur des points d'extension déclarés ;
- les rôles : aucune extension de droits hors points d'extension.

## 10. Événements asynchrones

Les événements complètent les API synchrones : un module signale qu'un fait métier s'est produit, sans savoir qui s'y intéresse.

### Modèle

- Un événement est nommé au passé (ex. `ReservationValidee`), rattaché à une entité (ou à aucune, quand il est émis par un traitement planifié qui ne porte sur aucun enregistrement), avec une **charge utile** décrite comme une liste d'attributs typés (mêmes types que le domaine).
- Il est **versionné**, comme une API externe, pour ne pas casser les consommateurs quand le modèle évolue.
- Visibilité : `module` (interne au module), `app` (autres modules du projet, déclaré dans `exports`), ou `external` (systèmes tiers). À aligner lors de l'écriture du schéma `event` sur la règle retenue pour les entités : `exports.events` seule source pour la visibilité `app`, sans la redéclarer dans l'événement.

### Publication

Un événement peut être émis :

- par une **transition de workflow** (`onComplete`) ;
- par un **cycle de vie d'entité** (création, modification d'un champ, suppression) ;
- par un **traitement planifié** (élément `job`, une fois ou une fois par enregistrement retenu par une règle `filter`) ;
- par le **résultat d'un appel sortant** (`onSuccess`, `onFailure` d'une réaction `callService`).

### Abonnement

- Une fonctionnalité déclare les événements qu'elle écoute et la réaction : notification, création d'une instance (démarrage d'un workflow), appel d'une API, transition réservée au système sur l'enregistrement de l'événement, appel sortant vers un service (`callService`), action en phrases (`run`), ou réaction `toImplement`.
- Un module ne peut s'abonner qu'aux événements exportés par ses dépendances.

### Livraison

- Les événements sont livrés aux abonnés après la transaction qui les émet, depuis une file durable écrite dans cette transaction (patron *outbox*), par le socle de la cible ([`execution.md`](execution.md)). Il n'y a pas de transport configurable : publier vers un tiers s'écrit par un abonnement `callService`.
- Options déclaratives : garantie (au moins une fois), ordre par entité (garanti pour la livraison aux abonnés, pas pour les appels sortants qui en découlent) ; `retries` et `deadLetter` sont sans effet pour les réactions : ce sont des notions acceptées sans effet, rendues au relevé du validateur et mises en réserve au bon de livraison, une par lieu, sans avertissement ([`validateur.md`](validateur.md), « Capacités » ; elles quitteront le schéma au prochain changement d'`events`) ; la reprise et la file d'erreurs sont celles des appels sortants ([`conception-primitives.md`](conception-primitives.md), section 16).

### Mise en œuvre (décisions du 1er décembre 2026)

- Les événements font partie du **noyau** (et non d'un module « messagerie ») : ils sont cités par `exports.events`, par l'action `emit` des workflows et par les abonnements entre modules, qui sont des notions de modularité. Un module « messagerie » pourra fournir les adaptateurs de transport, pas le modèle.
- `events.json` à la racine du module déclare ses événements : `version`, `entity` (facultative depuis le 8 décembre 2026), charge utile typée (`payload`, chaque champ pouvant être alimenté par un attribut de l'entité via `from`), émission sur le cycle de vie (`lifecycle`), options de livraison (`delivery`).
- **Visibilité** : du seul module par défaut ; des autres modules du projet si l'événement figure dans `exports.events` (seule source, pas de `visibility: app` dans l'événement) ; des systèmes tiers avec `"external": true`.
- **Émission** : par l'action `emit` d'une transition de workflow, par `lifecycle`, par un traitement planifié (`job`) ou par le résultat d'un appel sortant. Pas de `emittedBy` : l'émetteur le déclare, une seule fois.
- `subscriptions.json` dans une fonctionnalité déclare les événements écoutés (du module, ou `module:Nom` exportés par une dépendance), une condition `when` sur la charge utile et une réaction : `notify`, `create` (crée une instance, ce qui démarre son workflow), `callApi` (API du module), `transition` (transition `system: true` franchie sur l'enregistrement de l'événement), `callService` (appel sortant mis en file, résultat émis par `onSuccess` / `onFailure`) ou `toImplement`.

### Exemple

```json
{
  "$schema": "https://fabrique.local/schemas/events/v1.json",
  "events": {
    "ReservationValidee": {
      "version": 1,
      "entity": "Reservation",
      "payload": {
        "objet": { "type": "text", "from": "objet" },
        "salle": { "type": "text", "from": "salle.nom" },
        "debut": { "type": "datetime", "from": "debut", "required": true },
        "fin": { "type": "datetime", "from": "fin", "required": true },
        "participants": { "type": "integer", "from": "participants" }
      },
      "delivery": { "orderedByEntity": true, "retries": 5, "deadLetter": true }
    }
  }
}
```

Émis par le workflow : `"onComplete": [{ "emit": "ReservationValidee" }]` sur la transition `valider`. Écouté dans la fonctionnalité `gerer-salles` :

```json
{
  "$schema": "https://fabrique.local/schemas/subscriptions/v1.json",
  "subscriptions": [
    {
      "id": "preparer-salle",
      "event": "ReservationValidee",
      "when": { ">": [{ "var": "participants" }, 20] },
      "reaction": { "notify": { "to": { "role": "gestionnaire" }, "template": "preparer-salle" } }
    }
  ]
}
```

Un autre module qui dépend de `reservations` s'abonnerait à `reservations:ReservationValidee`. L'exemple montre aussi l'inverse : `reservations` écoute `rh-socle:AgentParti`, exporté par `rh-socle`.

## 11. Prochaines étapes

- Relire et valider les sections 7 à 10.
- ~~Trancher sur le type générique « nomenclature »~~ : hors noyau, module du catalogue si besoin.
- ~~Rédiger les premiers JSON Schema (`app`, `module`, `domain`)~~ : fait, voir [`schemas.md`](schemas.md).
- ~~Écrire le validateur global, avec le contrôle des opérateurs JSON Logic~~ : fait, voir [`validateur.md`](validateur.md).
- Définir la bibliothèque initiale d'opérateurs JSON Logic de la plateforme (faite ; huit mots de plus le 29 décembre 2026, DA-46).
- ~~Rédiger les JSON Schema `feature` et `roles`~~ : fait, voir [`schemas.md`](schemas.md).
- ~~Modéliser les événements et les abonnements~~ : noyau, voir section 10.
- ~~Configurer le transport des événements dans le manifeste (mémoire, Kafka, RabbitMQ, webhooks)~~ : abandonné, publier vers un tiers passe par un abonnement `callService` ([`conception-primitives.md`](conception-primitives.md), section 16).
- ~~Trancher la double déclaration `visibility` (domaine) / `exports.entities` (module)~~ : `exports` seule source, `visibility` retirée du domaine.
- ~~Aligner le format JSON de la librairie de wireframes avec le vocabulaire des écrans~~ : écrans en nœuds wf + ajouts de la plateforme, voir [`schemas.md`](schemas.md).
- Faire accepter par `wf` les ajouts de la plateforme (`field`, `bind`, `transition`, `operation`, `roles`).
- ~~Définir la bibliothèque initiale de règles prédéfinies~~ : `currentUser`, `roleMembers` (plateforme), `managerOf`, `sameStructureAs`, puis `myStructure` (rh-socle).
- Définir les sources (SIRH, annuaire) : aujourd'hui simple libellé `source` sur une règle.
- Faire évoluer BusinessLifecycle vers le modèle générique de workflow et d'approbation (schéma et validateur du type `workflow` amorcés dans `examples/catalogue/business-lifecycle`).
- ~~Prototyper le générateur Jmix sur un cas réel simple~~ : abandonné, les cibles exécutent le modèle sans génération de code ([`orientation.md`](orientation.md)).
