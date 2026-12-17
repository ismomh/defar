# Conception : regroupements et agrégats, date comme clé métier

Document de conception du 6 décembre 2026, à valider avant tout code. Il traite la priorité 2 de la feuille de route (`CLAUDE.md`, « À faire ») : les deux manques du métamodèle relevés par l'essai pilote ([`pilote-conges.md`](pilote-conges.md), manque 9 et « Ce que l'essai enseigne », point 3).

- **A. Regroupements et agrégats** : le tableau de bord « absences du mois par service » n'a pas pu être fait. Le métamodèle sait compter les enregistrements d'un indicateur (`kpi` avec `entity` et `filter`), mais il ne sait ni regrouper, ni sommer, ni tracer un graphique (le graphique est resté un `placeholder`).
- **B. Date comme clé métier** : `JourFerie.date` a été refusée comme clé (`cle-invalide`, proposition p2), si bien que les jours fériés ne peuvent pas être livrés en données de référence (`cle-absente`, p9). Ils sont livrés en données d'essai.

Rien n'est codé ici. Chaque choix est justifié ; les points douteux sont rassemblés à la fin (section 10).

> **Mis en œuvre le 6 décembre 2026.** La référence est désormais dans [`metamodele.md`](metamodele.md) (« Agrégats », « Clé métier »), [`contrat-api.md`](contrat-api.md#agrégat), [`execution.md`](execution.md), [`scenarios.md`](scenarios.md) et [`cibles/spring-react.md`](cibles/spring-react.md) ; ce document garde les justifications. Écarts avec ce qui est écrit ici : le socle Java trie et coupe les groupes en Java après le `GROUP BY` (pas d'`ORDER BY`, de `LIMIT` ni de `COUNT(*) OVER ()` en SQL, pas de classe `RequeteAgregee` : `Magasin.grouper`) ; le client web lit encore un indicateur compté sans `measure` par la liste (`size=1`) ; le joueur Playwright des scénarios ne joue pas l'action `aggregate` (parcours écrits à la main pour le tableau de bord de `conges`) ; `wf-chart` est dans la PR `claude/wf-chart` de wf (0.9.0), non fusionnée à cette date.

## 1. Résumé des décisions

| Sujet | Décision |
|---|---|
| Où vivent les agrégats | Sur les composants d'écran existants (`table`, `kpi`) et sur un nouveau composant wf `chart`, par trois attributs de la plateforme : `group`, `measure`, `limit`. `entity`, `filter`, `filters` et `sort` gardent leur rôle. Pas de nouveau fichier ni de nouveau bloc du modèle. |
| Forme des valeurs | Chaînes et listes de chaînes, comme tous les ajouts de la plateforme (décision du 4 décembre : valeurs scalaires ou listes). Une colonne d'agrégat s'écrit `fonction:chemin` (`sum:joursOuvres`, `month:dateDebut`) ; `count` seul compte les enregistrements. |
| Fonctions | Mesures : `count`, `countDistinct`, `sum`, `avg`, `min`, `max`. Regroupements : un chemin (attribut, relation vers un enregistrement, ou attribut à travers de telles relations) ; pour une date ou une date-heure, `day`, `month`, `year`. Un ou deux regroupements. |
| Filtre | Le filtre d'un composant reste le **nom d'une règle** `filter` (comme aujourd'hui pour `table` et `kpi`). L'API accepte en plus le paramètre `filter` en JSON Logic, limité au sous-ensemble traduisible, comme pour une liste. |
| Droits | Mêmes enregistrements qu'une liste (filtres de rôle, approbateurs). Plus strict pour les attributs : un attribut ne se regroupe, ne s'agrège ni ne se filtre que s'il est lisible pour **chacun** des rôles de l'utilisateur qui donnent accès à l'entité (« lisible partout »). Sinon `403`. |
| API | `GET /api/data/{module}/{Entité}/aggregate?group=…&measure=…&filter=…&sort=…&limit=…`. Réponse `{ entity, columns, rows, total, truncated }`. Aucun paramètre `screen`. |
| Sémantique de référence | Groupes vides (`null`) gardés et rangés à la fin ; `sum` d'aucune valeur vaut `0`, `avg`, `min`, `max` valent `null` ; `avg` arrondie à l'échelle de l'attribut plus deux décimales ; granularités calculées dans le fuseau de l'application ; énumérations rangées dans l'ordre de leur déclaration. |
| SQL (`spring-react`) | Une requête `GROUP BY` paramétrée, construite depuis le modèle par le socle, dans une sous-requête ; tri, limite et nombre de groupes (`COUNT(*) OVER ()`) dans la requête englobante. Un attribut calculé (sans colonne) fait passer l'agrégat **en mémoire**, borné à 10 000 enregistrements candidats, comme les listes. |
| Graphique | Nouveau composant wf **`wf-chart`** (barres, courbe, secteurs), dessiné en SVG sans dépendance, lisible figé, données dans le contenu comme `wf-table`. Le client web dessine le même graphique en React et SVG, sans bibliothèque de graphiques. |
| Date comme clé | Une clé métier peut être `text`, `integer` **ou `date`**. `datetime`, `time`, `decimal` et les autres types restent refusés. Une fonction unique `cleCanonique` donne la forme de comparaison d'une clé, partout où une clé sert. |

## 2. Point de départ

Ce qui existe déjà et que la conception réutilise :

- **Indicateur compté** : `{ "kpi": { "entity": "DemandeConge", "filter": "absencesDuMois" } }` affiche le nombre d'enregistrements que l'utilisateur voit avec ce filtre. Le client l'obtient par `GET /api/data/…?size=1&filter={"rule":…}` (champ `total`) ; les maquettes font de même (`src/maquettes/ecran.js`, `indicateur`).
- **Liste** (`docs/contrat-api.md`, « Paramètres d'une liste ») : visibilité par les filtres de rôle et les circuits d'approbation, filtre de l'appelant combiné par ET, tri avec les valeurs vides à la fin, textes comparés à la française.
- **Filtres traduisibles** (`docs/expressions.md`) : un filtre se traduit en SQL ; une règle « à implémenter » d'usage `filter` fournit son expression avant la requête (`absencesDuMois`).
- **Repli en mémoire** (`docs/cibles/spring-react.md`, « Filtres ») : un filtre ou un tri qui lit un attribut calculé est évalué en mémoire, sur au plus 10 000 candidats.
- **wf 0.8.0** n'a aucun composant de graphique : `wf-placeholder kind="chart"` dessine une zone réservée barrée, et `wf-progress` une seule valeur.

Le tableau de bord du pilote compense comme il peut : un tableau trié par service puis par date, trois indicateurs globaux et un emplacement réservé.

## 3. Partie A : syntaxe dans les écrans

### 3.1 Les attributs

Un composant passe en **mode agrégé** dès qu'il porte `measure`. Les attributs, tous des ajouts de la plateforme, valables sur `table`, `kpi` et `chart` seulement :

| Attribut | Valeur | Rôle |
|---|---|---|
| `entity` | nom d'entité du module | Entité agrégée, quand ce n'est pas celle de l'écran (existant) |
| `filter` | nom d'une règle `filter` | Enregistrements retenus avant le regroupement (existant) |
| `group` | colonne de regroupement, ou liste de 1 ou 2 | Regroupements, dans l'ordre (le premier est le plus large) |
| `measure` | colonne de mesure, ou liste | Valeurs calculées pour chaque groupe |
| `sort` | liste de colonnes, `-` devant pour décroissant | Ordre des groupes ; uniquement des colonnes de `group` ou de `measure` (existant, étendu) |
| `limit` | entier de 1 à 500 | Nombre de groupes rendus, après le tri |
| `filters` | liste de chemins | Filtres proposés à l'utilisateur au-dessus du tableau ou du graphique (existant) |

Restent interdits en mode agrégé : `bind` (une liste de membres d'un enregistrement n'a pas de sens pour un groupe), `search`, `relation` et `screen` (l'exploration d'un groupe est hors champ, section 11).

**Pourquoi pas `bind` pour les colonnes du tableau.** On aurait pu écrire `"bind": ["agent.structure", "count", "sum:joursOuvres"]`. C'est rejeté : `bind` désigne partout des membres d'un enregistrement, le validateur, le renommage (`REFERENCES_NOYAU`), le lookup de l'éditeur wf et le client le lisent ainsi. Mélanger chemins et mesures dans la même liste obligerait chaque lecteur de `bind` à distinguer les deux. Les colonnes d'un tableau agrégé sont donc **les regroupements puis les mesures, dans l'ordre déclaré**. Leurs en-têtes se déduisent du domaine et se remplacent par l'attribut wf `columns`, qui existe déjà sur `wf-table`.

**Pourquoi pas un objet `aggregate`.** Une seule valeur structurée (`{ "group": …, "measures": … }`) aurait été plus compacte, mais elle romprait la règle « valeurs scalaires ou listes » qui rend les écrans éditables dans wf sans perte (`docs/ecrans-wf.md`).

### 3.2 Colonnes : grammaire

```
colonne de regroupement := chemin | granularité ":" chemin
granularité             := "day" | "month" | "year"
colonne de mesure       := "count" | fonction ":" chemin
fonction                := "countDistinct" | "sum" | "avg" | "min" | "max"
chemin                  := membre ("." membre)*          (membre en camelCase)
colonne de tri          := ["-"] (colonne de regroupement | colonne de mesure)
```

Expressions régulières pour le schéma :

- regroupement : `^((day|month|year):)?[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)*$`
- mesure : `^(count|(countDistinct|sum|avg|min|max):[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)*)$`

La fonction vient **avant** le chemin, pour les deux sortes de colonnes. « `month:dateDebut` » se lit « mois de la date de début », « `sum:joursOuvres` » « somme des jours ouvrés ». La chaîne entière est la **clé** de la colonne : c'est elle qu'on trie, qu'on retrouve dans la réponse de l'API et dans les constats d'un scénario.

### 3.3 Mesures

| Fonction | S'applique à | Résultat | Groupe sans valeur |
|---|---|---|---|
| `count` | — (enregistrements) | `integer` : nombre d'enregistrements du groupe | (un groupe a au moins un enregistrement) |
| `countDistinct:c` | attribut stocké ou calculé de tout type sauf `file`, `image` et texte multiligne ; relation vers un enregistrement ; `reference` | `integer` : nombre de valeurs distinctes non vides | `0` |
| `sum:c` | `integer`, `decimal`, `amount` | même type (et même devise) que l'attribut | `0` |
| `avg:c` | `integer`, `decimal`, `amount` | `decimal` (ou `amount`), arrondi (6.1, point 5) | `null` |
| `min:c`, `max:c` | `integer`, `decimal`, `amount`, `date`, `datetime`, `time` | même type que l'attribut | `null` |

Les valeurs vides sont ignorées par toutes les mesures sauf `count`. `min` et `max` refusent le texte : le classement à la française diffère d'une base à l'autre et rien ne le demande. `countDistinct` n'était pas demandé, mais « nombre d'agents absents » en a besoin (deux demandes du même agent ne font qu'un absent), et il ne coûte rien en SQL ni en mémoire.

### 3.4 Regroupements

Un regroupement est un chemin qui ne traverse que des relations **vers un enregistrement** (`manyToOne`, `oneToOne`, `reference`), comme une variable de filtre traduisible. Son dernier membre est :

| Dernier membre | Valeur d'un groupe | Granularité |
|---|---|---|
| `text` (non multiligne), `email` | la chaîne | interdite |
| `enum` | le code | interdite |
| `boolean` | `true` ou `false` | interdite |
| `integer` | le nombre | interdite |
| `date` | `AAAA-MM-JJ` sans granularité ou avec `day` ; `AAAA-MM` avec `month` ; `AAAA` avec `year` | facultative |
| `datetime` | idem, la date étant prise **dans le fuseau de l'application** | **obligatoire** |
| relation vers un enregistrement, `reference` | `{ "id", "_display" }` | interdite |

Refusés : `decimal`, `amount`, `time`, `file`, `image`, texte multiligne, relation vers plusieurs enregistrements (elle multiplierait les enregistrements). Une date-heure sans granularité ferait un groupe par instant : c'est presque toujours une erreur, d'où l'obligation.

Les valeurs de granularité sont des chaînes, même l'année : toutes se trient dans l'ordre chronologique en ordre alphabétique, et le client les met en forme (« février 2027 »). Les périodes sans enregistrement ne sont **pas** complétées (section 10, point 6).

### 3.5 Les trois composants

| Composant | `group` | `measure` | Autres règles |
|---|---|---|---|
| `table` | 0, 1 ou 2 | au moins 1, au plus 8 | Colonnes : regroupements puis mesures. `columns` (liste de libellés, autant que de colonnes) remplace les en-têtes. `empty` : message si aucun groupe |
| `kpi` | aucun | exactement 1 | `label` est le libellé ; `value` est ignoré (avertissement). Un `kpi` avec `entity` sans `measure` garde son sens actuel (`count`) |
| `chart` | 1 ou 2 | exactement 1 | Avec deux regroupements, le second donne les **séries** (barres groupées ou empilées, une courbe par valeur). `kind="pie"` : un seul regroupement. `limit` interdit avec deux regroupements |

Un graphique ne porte qu'**une** mesure : deux mesures d'unités différentes (des demandes et des jours) demanderaient deux échelles, ce qu'un graphique lisible ne fait pas. On fait deux graphiques, ou un tableau.

### 3.6 Libellés

Le serveur rend un libellé par colonne (section 5.2), dans la langue de l'application. Règles, en français :

| Colonne | Libellé |
|---|---|
| chemin | le libellé du dernier membre (`agent.structure` → « Structure ») |
| `month:dateDebut` | « Date de début (mois) » ; `day` → « (jour) », `year` → « (année) » |
| `count` | « Nombre » |
| `countDistinct:agent` | « Agent (valeurs distinctes) » |
| `sum:joursOuvres` | « Jours ouvrés (total) » ; `avg` → « (moyenne) », `min` → « (minimum) », `max` → « (maximum) » |

Ces libellés sont volontairement neutres : l'écran donne les vrais (`columns`, `label`, `series`), et l'assistant les écrit toujours. Le libellé suffixé évite de construire des phrases (« Nombre de demandes de congé », « Somme des jours ») dont l'accord dépend de la langue.

## 4. Exemples tirés de `conges`

Horloge du jeu d'essai : 4 janvier 2027. Les demandes validées qui touchent janvier sont `formation-awa` (service des études, 2 jours ouvrés), `maladie-mariama` (logistique, 3 jours) et `fetes-fatou` (logistique, du 28 décembre au 5 janvier, 6 jours ouvrés, le 1er janvier étant férié).

### 4.1 Absences du mois par service

```json
{
  "table": {
    "id": "absences-par-service",
    "entity": "DemandeConge",
    "filter": "absencesDuMois",
    "group": "agent.structure",
    "measure": ["count", "countDistinct:agent", "sum:joursOuvres"],
    "columns": ["Service", "Demandes", "Agents absents", "Jours ouvrés"],
    "filters": ["type"],
    "empty": "Aucune absence ce mois-ci"
  }
}
```

| Persona | Rangées attendues |
|---|---|
| Khady Sarr (DRH) | Service des études : 1, 1, 2 · Service logistique : 2, 2, 9 |
| Moussa Fall (chef des études) | Service des études : 1, 1, 2 |
| Fatou Ndiaye (cheffe de la logistique) | Service logistique : 2, 2, 9 |
| Awa Diop (agent) | aucun accès à l'écran |

Tri par défaut : le regroupement, donc l'ordre alphabétique des services. Le même regroupement en graphique :

```json
{
  "chart": {
    "id": "jours-par-service",
    "kind": "bar",
    "label": "Jours ouvrés d'absence par service",
    "entity": "DemandeConge",
    "filter": "absencesDuMois",
    "group": "agent.structure",
    "measure": "sum:joursOuvres",
    "height": 240
  }
}
```

Attention au sens de « jours ouvrés » ici : c'est la somme des jours ouvrés **des demandes** qui touchent le mois, pas des jours d'absence **dans** le mois. `fetes-fatou` compte 6 jours, dont 4 en décembre. Voir section 10, point 1.

### 4.2 Nombre de demandes par état

```json
{
  "chart": {
    "id": "demandes-par-etat",
    "kind": "bar",
    "horizontal": true,
    "label": "Demandes par état",
    "entity": "DemandeConge",
    "group": "statut",
    "measure": "count",
    "values": true
  }
}
```

Pour la DRH (les 7 demandes du jeu d'essai), dans l'ordre de l'énumération `StatutDemande` : Brouillon 1, Soumise 1, Validée 4, Refusée 1. « Annulée » n'apparaît pas : aucun enregistrement. Pour Moussa, ses demandes et celles de son service. Le même agrégat en secteurs (`"kind": "pie"`) est permis ; les barres restent préférables au-delà de quatre ou cinq parts.

### 4.3 Jours pris par type et par année

Une nouvelle règle de filtre, dans `features/tableau-de-bord/rules.json` :

```json
"demandesValidees": {
  "label": "Demandes validées",
  "usage": "filter",
  "entity": "DemandeConge",
  "expr": { "==": [{ "var": "statut" }, "VALIDEE"] }
}
```

```json
{
  "table": {
    "id": "jours-par-type",
    "entity": "DemandeConge",
    "filter": "demandesValidees",
    "group": ["year:dateDebut", "type"],
    "measure": "sum:joursOuvres",
    "sort": ["-year:dateDebut", "type"],
    "columns": ["Année", "Type de congé", "Jours ouvrés"]
  }
}
```

Rangées pour la DRH : 2027 Congé annuel 5 · 2027 Maladie 3 · 2027 Congé exceptionnel 2 · 2026 Congé annuel 6. Le regroupement par année évite un filtre « année en cours », qu'aucun opérateur ne sait écrire (section 10, point 7). En graphique, barres empilées par année avec une série par type :

```json
{ "chart": { "id": "jours-par-annee", "kind": "bar", "stacked": true, "entity": "DemandeConge",
             "filter": "demandesValidees", "group": ["year:dateDebut", "type"], "measure": "sum:joursOuvres" } }
```

### 4.4 Le tableau de bord complet

`features/tableau-de-bord/screens/tableau-absences.json` après le chantier :

```json
{
  "$schema": "https://fabrique.local/schemas/screen/v1.json",
  "id": "tableau-absences",
  "title": "Absences du mois",
  "template": "dashboard",
  "content": [
    { "heading": { "title": "Absences du mois", "subtitle": "Demandes validées qui touchent le mois en cours, par service" } },
    { "columns": { "cols": 4, "content": [
      { "kpi": { "label": "Demandes", "icon": "inbox", "entity": "DemandeConge", "filter": "absencesDuMois" } },
      { "kpi": { "label": "Agents absents", "icon": "users", "entity": "DemandeConge", "filter": "absencesDuMois", "measure": "countDistinct:agent" } },
      { "kpi": { "label": "Jours ouvrés", "icon": "calendar", "entity": "DemandeConge", "filter": "absencesDuMois", "measure": "sum:joursOuvres" } },
      { "kpi": { "label": "En attente de validation", "icon": "clock", "entity": "DemandeConge", "filter": "enAttenteDeValidation" } }
    ] } },
    { "columns": { "cols": 2, "content": [
      { "card": { "title": "Par service", "content": [
        { "table": { "id": "absences-par-service", "entity": "DemandeConge", "filter": "absencesDuMois",
                     "group": "agent.structure", "measure": ["count", "countDistinct:agent", "sum:joursOuvres"],
                     "columns": ["Service", "Demandes", "Agents absents", "Jours ouvrés"],
                     "filters": ["type"], "empty": "Aucune absence ce mois-ci" } }
      ] } },
      { "card": { "title": "Jours ouvrés par service", "content": [
        { "chart": { "id": "jours-par-service", "kind": "bar", "entity": "DemandeConge", "filter": "absencesDuMois",
                     "group": "agent.structure", "measure": "sum:joursOuvres", "values": true, "height": 240 } }
      ] } }
    ] } },
    { "card": { "title": "Détail des absences du mois", "content": [
      { "table": { "entity": "DemandeConge",
                   "bind": ["agent.structure.libelle", "agent.nomComplet", "type", "dateDebut", "dateFin", "joursOuvres"],
                   "filter": "absencesDuMois", "sort": ["agent.structure.libelle", "dateDebut"], "filters": ["type"],
                   "screen": "demande-fiche", "empty": "Aucune absence ce mois-ci" } }
    ] } },
    { "columns": { "cols": 2, "content": [
      { "card": { "title": "Demandes par état", "content": [
        { "chart": { "id": "demandes-par-etat", "kind": "bar", "horizontal": true, "entity": "DemandeConge",
                     "group": "statut", "measure": "count", "values": true } }
      ] } },
      { "card": { "title": "Jours pris par type et par année", "content": [
        { "table": { "id": "jours-par-type", "entity": "DemandeConge", "filter": "demandesValidees",
                     "group": ["year:dateDebut", "type"], "measure": "sum:joursOuvres",
                     "sort": ["-year:dateDebut", "type"], "columns": ["Année", "Type de congé", "Jours ouvrés"] } }
      ] } }
    ] } }
  ]
}
```

L'exigence du besoin « un tableau de bord montre les absences du mois par service » (`requirements.json`) gagne `conges:screens.tableau-absences` dans `realizedBy` (déjà présent) et les scénarios de la section 7.1 dans `verifiedBy`.

## 5. Contrat d'API

### 5.1 Requête

```
GET /api/data/{module}/{Entité}/aggregate
```

| Paramètre | Rôle |
|---|---|
| `group` | Colonnes de regroupement, séparées par des virgules (0 à 2) |
| `measure` | Colonnes de mesure, séparées par des virgules (au moins 1, au plus 8) |
| `filter` | Expression JSON Logic encodée dans l'URL, sous-ensemble traduisible ; une règle `filter` s'y appelle par `{"rule":"module:nom"}`. Combinée par ET avec les droits |
| `sort` | Colonnes de tri, séparées par des virgules, `-` devant pour décroissant ; chaque colonne figure dans `group` ou `measure`. Par défaut : les regroupements, dans l'ordre, croissants |
| `limit` | Nombre de groupes rendus, de 1 à 500 (défaut et maximum : 500) |

Exemple (le client encode les valeurs) :

```
GET /api/data/conges/DemandeConge/aggregate
    ?group=agent.structure
    &measure=count,countDistinct:agent,sum:joursOuvres
    &filter={"and":[{"rule":"conges:absencesDuMois"},{"==":[{"var":"type"},"ANNUEL"]}]}
```

Le filtre d'un composant (`"filter": "absencesDuMois"`) et le choix de l'utilisateur dans `filters` se combinent ainsi dans un seul `filter`.

**Pourquoi pas de paramètre `screen`.** Pour une liste, `screen` reprend le filtre, le tri et la recherche d'un tableau et contrôle l'accès à l'écran. Ici tout l'agrégat tient dans ses paramètres, et l'écran ne protège rien : quiconque lit l'entité peut déjà agréger ce qu'il voit. Désigner un composant d'écran depuis l'API demanderait un identifiant stable de composant que le client puisse envoyer ; les positions dans le contenu ne le sont pas (le serveur retire des composants de `/api/meta/app` selon les rôles). L'accès à l'écran reste vérifié là où il compte : dans `/api/meta/app` (section 5.4) et dans les scénarios (section 7.1).

### 5.2 Réponse

```json
{
  "entity": "conges:DemandeConge",
  "columns": [
    { "key": "agent.structure", "kind": "group", "path": "agent.structure", "label": "Structure", "type": "relation", "target": "rh-socle:Structure" },
    { "key": "count", "kind": "measure", "function": "count", "label": "Nombre", "type": "integer" },
    { "key": "countDistinct:agent", "kind": "measure", "function": "countDistinct", "path": "agent", "label": "Agent (valeurs distinctes)", "type": "integer" },
    { "key": "sum:joursOuvres", "kind": "measure", "function": "sum", "path": "joursOuvres", "label": "Jours ouvrés (total)", "type": "integer" }
  ],
  "rows": [
    { "agent.structure": { "id": "5b0c…", "_display": "Service des études" }, "count": 1, "countDistinct:agent": 1, "sum:joursOuvres": 2 },
    { "agent.structure": { "id": "8e41…", "_display": "Service logistique" }, "count": 2, "countDistinct:agent": 2, "sum:joursOuvres": 9 }
  ],
  "total": 2,
  "truncated": false
}
```

| Champ | Contenu |
|---|---|
| `entity` | référence qualifiée de l'entité |
| `columns` | les regroupements puis les mesures, dans l'ordre demandé. `key` : la colonne telle qu'écrite ; `kind` : `group` ou `measure` ; `function` (mesure), `granularity` (regroupement avec granularité), `path` ; `label` ; `type` du résultat (types du domaine, plus `relation` avec `target`) ; selon le type, `enum` (référence qualifiée), `currency`, `scale` |
| `rows` | un objet par groupe, indexé par `key`. Valeurs : comme dans un enregistrement (code d'énumération, `{ id, _display }` pour une relation, date `AAAA-MM-JJ`, instant en temps universel), granularités en chaînes (section 3.4), groupe vide `null` |
| `total` | nombre de groupes avant `limit` |
| `truncated` | `total` dépasse le nombre de rangées rendues |

Sans regroupement, `rows` contient exactement une rangée, même s'il n'y a aucun enregistrement (`{ "count": 0, "sum:joursOuvres": 0 }`), et `total` vaut 1.

### 5.3 Erreurs

Forme RFC 9457 du contrat. Contrôles, dans l'ordre :

| Contrôle | Statut, `code` |
|---|---|
| Entité inconnue | `404`, `not-found` |
| Aucun rôle sur l'entité | `403`, `forbidden` |
| Paramètres mal formés : colonne hors grammaire, plus de 2 regroupements, aucune mesure, plus de 8 mesures, colonne en double, `limit` hors de 1 à 500 | `400`, `bad-request` |
| Premier membre d'un chemin inconnu, chemin qui traverse une relation vers plusieurs, type incompatible avec la fonction ou la granularité, colonne de tri absente de `group` et `measure` | `400`, `bad-request` |
| Attribut cité (regroupement, mesure, filtre de l'appelant) non « lisible partout » (5.5) | `403`, `forbidden` |
| Filtre non traduisible, attribut inconnu dans le filtre | `400`, `bad-request` |
| Repli en mémoire au-delà de 10 000 enregistrements candidats (cible de production) | `400`, `bad-request`, avec un message qui invite à filtrer davantage |
| Partie « à implémenter » absente (calcul mesuré, règle de filtre), hors mode essai | `500`, `not-implemented` |

Les messages sont en français et nomment la colonne en cause (« mesure « sum:statut » : une somme porte sur un nombre, « Statut » est une énumération »).

### 5.4 Métadonnées et OpenAPI

- `/api/meta/app` sert les composants agrégés tels quels, dans la forme du modèle résolu (`entity` et `filter` qualifiés, `group`, `measure`, `sort` en noms courts relatifs à l'entité). Le serveur **retire** un composant agrégé que l'utilisateur ne pourrait pas calculer : entité sans accès, ou attribut d'un regroupement ou d'une mesure qui n'est pas lisible partout. C'est la règle déjà appliquée aux composants réservés à des rôles (`roles`) : l'interface ne montre pas un composant qui répondrait `403`.
- `/api/openapi.json` décrit `GET …/aggregate` pour chaque entité lisible, avec les paramètres, le schéma commun `Agregat` (et `ColonneDAgregat`) et l'énumération des colonnes admises pour cette entité et cet utilisateur dans la description du paramètre (pas d'énumération stricte : les chemins à travers les relations la rendraient immense).

### 5.5 Droits

Garanti :

1. **Enregistrements** : exactement ceux d'une liste de l'entité, sans paramètre : non supprimés, visibles par au moins un rôle (son filtre les montre) ou par un circuit d'approbation dont l'utilisateur est approbateur. Le cloisonnement par service (`rh-socle:sameStructureAs`) s'applique donc comme dans les listes. Le cloisonnement par `dataScope` reste différé, comme ailleurs : depuis le 8 décembre 2026, le validateur le refuse (erreur `notion-differee`, [`conception-capacites.md`](conception-capacites.md), section 8) jusqu'au chantier 4 du cloisonnement ; il était dit ici « signalé », ce qu'il n'était pas. Depuis le 9 décembre 2026 ([`conception-cloisonnement.md`](conception-cloisonnement.md), étapes 1 à 8), il est exécuté par la référence et `spring-react` : la portée de chaque rôle se compose par un « et » avec son filtre, si bien qu'un agrégat compte exactement les enregistrements de la liste, et une colonne d'agrégat qui traverse une relation vers une entité cloisonnée est refusée (`403`, décision 9b) ; les approbateurs ne changent pas (décision 1).
2. **Attributs, « lisible partout »** : un chemin cité par un regroupement, une mesure ou le filtre de l'appelant n'est permis que si son **premier membre** a un niveau autre que `none` pour **chacun** des rôles de l'utilisateur qui donnent accès à l'entité. Sinon `403`.
3. Le filtre d'une règle appelée (`{"rule": …}`) n'est pas contrôlé : une règle voit tout, comme dans les listes.
4. ~~Les membres au-delà du premier segment d'un chemin (`agent.structure`) ne sont pas contrôlés.~~ **Corrigé à la relecture (6 décembre 2026)** : ce trou laissait lire un attribut fermé par un chemin (preuve sur les deux socles, `suivi-achats`, Mariama : `group=fournisseur&measure=max:fournisseur.evaluation` rendait l'évaluation interne de chaque fournisseur, que `Fournisseur/aggregate?measure=max:evaluation` lui refuse ; `fields=fournisseur.evaluation` le servait aussi dans une liste). Désormais chaque entité traversée est contrôlée : avec des rôles sur elle, le membre doit y être lisible (partout pour un agrégat, par un rôle pour une liste) ; sans rôle, seuls une relation et l'attribut d'affichage passent, ce qui garde `agent.structure` et `agent.structure.libelle` au chef de service. Même règle pour les filtres, tris et `fields` des listes (`docs/contrat-api.md`, « Chemins à travers les relations »), dans `moteur.suiteIllisible` et `Moteur.suiteIllisible`.

**Pourquoi plus strict que les listes.** Pour un filtre ou un tri, une liste exige seulement que l'attribut soit lisible par **un** des rôles de l'utilisateur (`niveauEntite`, le plus haut niveau). Un agrégat combine des valeurs de nombreux enregistrements sans dire d'où elles viennent : si l'attribut est illisible sur certains enregistrements (vus par un rôle qui le déclare `none`), sa somme les révélerait. Contrôler enregistrement par enregistrement (ignorer les valeurs illisibles) changerait silencieusement le résultat, et ne se traduit pas en SQL simple. La règle « lisible partout » se décide une fois par requête, sans parcourir les données, et ne refuse rien dans les trois applications de référence. Les approbateurs lisent tous les membres de ce qu'ils approuvent : les enregistrements vus à ce titre ne posent pas de problème. L'écart avec les listes est signalé en section 10, point 2.

## 6. Comportement

### 6.1 Sémantique (garantie, toute cible)

Pour une requête valide :

1. **Enregistrements retenus** : ceux de 5.5.1, puis le filtre de l'appelant (avec ses règles), évalué comme dans une liste.
2. **Vue** : chaque enregistrement est lu par sa vue (attributs calculés compris), comme une expression le voit (`docs/execution.md`, « Calculs, valeurs par défaut et vues »).
3. **Clé de groupe** : pour chaque regroupement, la valeur du chemin (`null` si une étape est vide), mise en forme selon 3.4. Une relation se groupe par identifiant. Deux enregistrements sont dans le même groupe si toutes leurs clés sont égales ; `null` égale `null`.
4. **Mesures** par groupe, selon 3.3. Les valeurs vides sont ignorées sauf par `count`. Une partie « à implémenter » absente, en mode essai, rend `null` pour le calcul, qui est donc ignoré par la mesure.
5. **Moyenne** : quotient exact, arrondi au plus proche à `s + 2` décimales, où `s` est l'échelle (`scale`) de l'attribut (`0` pour un entier ou un décimal sans échelle déclarée, `2` pour un montant sans échelle déclarée) ; à égale distance, loin de zéro (`round` de PostgreSQL, `RoundingMode.HALF_UP` en Java). **Somme** d'un `decimal` ou d'un `amount` : somme exacte arrondie de même à `s` décimales, l'échelle annoncée par sa colonne (des valeurs rangées la respectent déjà ; un attribut calculé sans échelle déclarée peut la dépasser : 1,25 + 1,25 → 3). La référence arrondit d'abord chaque valeur à `s + 3` décimales (6.2), ce qui ne change le résultat que pour des valeurs plus fines encore.
6. **Granularités d'une date-heure** : la date de l'instant dans le fuseau de l'application (`app.locale.timezone`), puis tronquée.
7. **Tri** : selon `sort`, colonne par colonne, stable. Valeurs vides **toujours à la fin**, quel que soit le sens. Textes à la française, insensibles à la casse et aux accents, à égalité par code de caractère (même comparaison que les listes) ; relation par son `_display` avec la même comparaison ; énumération dans l'**ordre de déclaration** de ses codes ; booléen `false` avant `true` ; nombres, dates, instants, chaînes de granularité dans leur ordre naturel. À égalité complète, l'ordre suit les clés de regroupement croissantes.
8. **Limite** : les `limit` premiers groupes après le tri ; `total` compte tous les groupes.

Le tri d'une énumération diffère volontairement de celui des listes (qui trient sur le code) : un graphique « par état » doit suivre le workflow (Brouillon, Soumise, Validée…), pas l'alphabet. Voir section 10, point 3.

### 6.2 Exécution de référence (`src/execution/`)

Une méthode `agreger(session, ref, params)` du moteur, dans un nouveau fichier `src/execution/agregats.js` appelé par `moteur.js` :

1. analyse des paramètres (`analyserColonne`, grammaire de 3.2) et contrôles de 5.3, en réutilisant `rolesSur`, `niveauEntite` et le contrôle de filtre de `lister` ;
2. enregistrements visibles et vues, exactement comme `lister` (le code commun est extrait dans une fonction `lignesVisibles`) ;
3. regroupement dans une `Map` indexée par `JSON.stringify` des clés ; mesures accumulées en un passage ;
4. `sum` et `avg` en décimal exact : la référence calcule sur des entiers `BigInt` mis à l'échelle (`s + 3` décimales) pour que l'arrondi de la moyenne ne dépende pas des nombres binaires de JavaScript (les vecteurs l'exigent, section 8.3) ;
5. tri (le comparateur de `trier`, étendu aux énumérations et aux colonnes de mesure), limite, `columns` et libellés.

`api.js` ajoute la route `['GET', 'data/:module/:entite/aggregate', …]` **avant** `data/:module/:entite/:id` ; `meta.js` retire les composants non calculables ; `openapi.js` décrit le chemin.

### 6.3 Correspondance SQL (`spring-react`)

Nouvelles classes : `donnees/RequeteAgregee` (construction du SQL, à côté de `Requete`), `moteur/Agregation` (analyse, contrôles, repli en mémoire, mise en forme), et la route dans `api/Routeur`.

**Cas SQL** (aucun attribut calculé dans les regroupements, les mesures, le filtre et le tri). Exemple « demandes par état » puis « absences du mois par service » sans la somme des jours :

```sql
-- group=statut & measure=count
SELECT g0, m0, COUNT(*) OVER () AS _total
FROM (
  SELECT t.statut AS g0, COUNT(*) AS m0
  FROM conges_demande_conge t
  WHERE NOT t._supprime
    AND ( <filtre du rôle demandeur> OR <filtre du rôle responsable> OR <approbateur> )
  GROUP BY t.statut
) a
ORDER BY array_position(CAST(? AS text[]), a.g0) NULLS LAST    -- ordre de déclaration de StatutDemande
LIMIT ?
```

```sql
-- group=agent.structure & measure=count,countDistinct:agent & filter={"rule":"conges:absencesDuMois"}
SELECT g0, g0_tri, m0, m1, COUNT(*) OVER () AS _total
FROM (
  SELECT j2.id AS g0, j2.libelle AS g0_tri,          -- libelle : display stocké de Structure
         COUNT(*) AS m0, COUNT(DISTINCT t.agent_id) AS m1
  FROM conges_demande_conge t
  LEFT JOIN rh_socle_agent j1 ON j1.id = t.agent_id
  LEFT JOIN rh_socle_structure j2 ON j2.id = j1.structure_id
  WHERE NOT t._supprime
    AND ( <visibilité> )
    AND ( t.statut = CAST(? AS text) AND t.date_debut <= CAST(? AS date) AND t.date_fin >= CAST(? AS date) )
  GROUP BY j2.id                                      -- libelle dépend fonctionnellement de la clé primaire
) a
ORDER BY a.g0_tri COLLATE "defar_tri" NULLS LAST, a.g0_tri COLLATE "C"
LIMIT ?
```

Règles de traduction :

| Élément | SQL |
|---|---|
| Visibilité, filtres | ceux de `Lecture.lister` (`TraducteurFiltres`, `conditionApprobateur`), sans changement |
| Chemin | jointures externes de `Jointures`, comme un filtre |
| Regroupement sur une relation | l'identifiant de la cible ; son texte d'affichage est lu après la requête, par lot, par `Moteur.affichage` (qui sait servir un `display` calculé) ; si le `display` est stocké, sa colonne est sélectionnée pour trier en SQL |
| `day:`, `month:`, `year:` sur une date | `t.c`, `to_char(t.c, 'YYYY-MM')`, `to_char(t.c, 'YYYY')` |
| idem sur une date-heure | `to_char(t.c AT TIME ZONE CAST(? AS text), 'YYYY-MM-DD')` (resp. `'YYYY-MM'`, `'YYYY'`), avec **`GROUP BY` par position** (`GROUP BY 1`) : la même expression avec un paramètre lié, répétée dans `GROUP BY`, ne serait pas reconnue comme identique par PostgreSQL |
| `count` | `COUNT(*)` |
| `countDistinct:c` | `COUNT(DISTINCT c)` |
| `sum:c` | `COALESCE(SUM(c), 0)` |
| `avg:c` | `ROUND(AVG(c), s + 2)` (numeric) |
| `min:c`, `max:c` | `MIN(c)`, `MAX(c)` |
| Tri d'un texte, d'un affichage | `COLLATE "defar_tri"` puis `COLLATE "C"`, comme les listes |
| Tri d'une énumération | `array_position(CAST(? AS text[]), g)` avec les codes dans l'ordre du modèle |
| Valeurs vides | `NULLS LAST` dans les deux sens |
| Nombre de groupes | `COUNT(*) OVER ()` dans la requête englobante (une seule requête) |
| Valeurs | toujours des paramètres liés ; les noms de tables et colonnes viennent du modèle (`Nommage`), jamais de la requête HTTP |

Si le tri porte sur un affichage **calculé**, la requête rend tous les groupes (borne : 10 000 groupes, sinon `400`), puis le socle trie et coupe en mémoire.

**Repli en mémoire.** Dès qu'un regroupement, une mesure, le filtre ou le tri lit un attribut calculé (ici `sum:joursOuvres`, calcul « à implémenter »), le socle fait comme pour une liste (`Lecture.enMemoire`) : il compte les candidats retenus par la partie traduisible (droits et filtres traduisibles compris), refuse au-delà de 10 000 (`400`), charge les vues, applique le reste du filtre, puis regroupe, mesure, trie et coupe avec le même algorithme que la référence (6.1), en `BigDecimal`. Pour le tableau de bord de `conges`, le filtre `absencesDuMois` (traduisible : son îlot rend une expression) ramène les candidats aux absences du mois : quelques dizaines au plus.

### 6.4 Performances

Une requête agrégée par composant : quatre indicateurs, deux tableaux et deux graphiques font huit requêtes à l'ouverture du tableau de bord. C'est acceptable (une liste par tableau aujourd'hui) ; aucun cache n'est prévu. Les indicateurs comptés passent de `GET …?size=1` (qui lit une page et compte) à `GET …/aggregate?measure=count` (un seul `COUNT`).

## 7. Interfaces

### 7.1 Scénarios

Nouvelle action `aggregate`, deux formes :

```json
{ "as": "khady", "aggregate": { "screen": "tableau-absences", "component": "absences-par-service" },
  "expect": {
    "rows": [
      { "agent.structure": "ETU", "count": 1, "countDistinct:agent": 1, "sum:joursOuvres": 2 },
      { "agent.structure": "LOG", "count": 2, "countDistinct:agent": 2, "sum:joursOuvres": 9 }
    ],
    "total": 2
  }
}
```

```json
{ "as": "khady", "aggregate": { "entity": "DemandeConge", "group": "statut", "measure": "count" },
  "expect": { "rows": [ { "statut": "BROUILLON", "count": 1 }, { "statut": "SOUMISE", "count": 1 },
                        { "statut": "VALIDEE", "count": 4 }, { "statut": "REFUSEE", "count": 1 } ] } }
```

- **Forme écran** : l'exécuteur lit `/api/meta/app` **au nom du persona**, y cherche l'écran puis le composant d'`id` donné. Absent (pas d'accès à la fonctionnalité, composant retiré par `roles` ou parce qu'il n'est pas calculable) : l'action est refusée avec le code `forbidden`. Sinon il construit la requête depuis le composant servi (`filter` de la règle, `group`, `measure`, `sort`, `limit`). C'est ce que voit l'utilisateur. `{ "as": "awa", "aggregate": { "screen": "tableau-absences", "component": "absences-par-service" }, "expect": { "refused": "forbidden" } }` vérifie qu'un agent n'a pas le tableau de bord.
- **Forme libre** : `entity`, `group`, `measure`, `filter` (nom de règle, comme l'action `list`), `sort`, `limit`.
- Constats : `rows` (liste ordonnée, même nombre de rangées ; chaque rangée attendue ne compare que les colonnes qu'elle cite), `total`, `truncated`, `refused`. Une valeur de relation attendue s'écrit par **clé métier** ou `{ "ref": nom }`, comme partout : l'exécuteur la résout (`/api/essai/resoudre`) et compare les identifiants.
- Le composant cité doit avoir un `id` (attribut global de wf). Le validateur vérifie que l'écran et le composant existent et que le composant est agrégé (`composant-introuvable`).

Scénarios à ajouter à `conges` (`features/tableau-de-bord/scenarios.json`) : `absences-par-service` (les quatre personas de 4.1, avec un filtre `type`), `demandes-par-etat` (DRH et un chef), `jours-par-type`, et un scénario **tenu à l'écart** `agregats-limites` : demande à cheval sur deux mois, demande sans structure d'agent (groupe vide), demande refusée exclue.

### 7.2 Client web (`clients/web/`)

| Élément | Rendu |
|---|---|
| `useAgregat(entité, paramètres)` (`rendu/Agregat.tsx`) | appel `GET …/aggregate` (TanStack Query, clé par utilisateur, invalidée après écriture comme les listes) ; le `filter` combine la règle du composant et les filtres choisis par l'utilisateur |
| `table` agrégée | `Table` Ant Design : une colonne par entrée de `columns` de la réponse (en-têtes de l'attribut `columns` s'il est donné) ; valeurs mises en forme selon `type` (libellé d'énumération, `_display`, « février 2027 », nombres et montants à la française) ; groupe vide « Non renseigné » ; avec deux regroupements, la première colonne fusionnée sur ses rangées ; `truncated` : « 500 premiers groupes sur 812 » ; export CSV par `export` comme une liste |
| `kpi` + `measure` | la valeur de l'unique rangée, mise en forme selon son type ; `null` → « — » |
| `kpi` sans `measure` | passe aussi par `aggregate?measure=count` (même nombre, une requête plus légère) |
| `chart` | composant `Graphique` (`rendu/Graphique.tsx`) : SVG dessiné en React, même géométrie et mêmes règles que `wf-chart` (7.4), couleurs des variables du thème Ant Design ; infobulle par barre, part ou point ; légende dès deux séries ; à 390 px, barres horizontales si les libellés ne tiennent pas |
| `filters` | même rangée de filtres qu'au-dessus d'une liste |

**Pas de bibliothèque de graphiques.** `@ant-design/charts` (G2) ou Recharts apporteraient beaucoup plus que trois formes, pour un paquet déjà unique et lourd (`docs/client-web.md`, « Limites ») ; un graphique SVG maison est déterministe (testable par instantané et par Vitest), suit la même spécification que `wf-chart`, et garde le client et les maquettes d'accord. Si des formes plus riches deviennent nécessaires, on chargera une bibliothèque à la demande, pour cette page seulement.

### 7.3 Maquettes et éditeur wf

- **Maquettes** (`src/maquettes/ecran.js`) : la source de données (`ctx.source`, le moteur de référence) gagne `agreger`. Une `table` agrégée devient un `wf-table` (`columns` et rangées remplies pour le persona), un `kpi` reçoit `value`, un `chart` devient un `wf-chart` dont le contenu porte les rangées (`Service des études | 2`). Annotations (`wf-specs`) : « Agrégat : jours ouvrés (total) par service, filtre « Absences du mois en cours », sur les demandes que voit ce persona » ; composant non calculable pour ce persona : absent et annoté, comme un indicateur sur une entité illisible aujourd'hui.
- **Écrans dans wf** (`src/ecrans-wf.js`, `src/wf-extensions.json`) : le vocabulaire d'extension déclare `group`, `measure`, `limit` (et le motif étendu de `sort`). Le lookup de chaque écran ajoute une entrée par colonne d'agrégat (`lookup.group["agent.structure"].label`, `lookup.measure["sum:joursOuvres"].label`). Rendu de repli : `chart` → `series` d'après `{measure|label}` quand il y a deux regroupements ; `table` agrégée → `columns` d'après `{group|label}`. Le gabarit de wf ne sait pas concaténer deux listes en une liste `|` : sans `columns` explicite, l'éditeur ne montre que les en-têtes des regroupements (section 10, point 8).

### 7.4 Évolution de wf : `wf-chart`

wf 0.8.0 n'avait pas de graphique. **Fait dans wf 0.9.0** (`wf-chart`, registre importé dans `src/wf-registre.json`) ; la proposition d'origine :

```html
<wf-chart kind="bar" label="Jours ouvrés d'absence par service" values>
  Service des études | 2
  Service logistique | 9
</wf-chart>

<wf-chart kind="bar" stacked series="Congé annuel|Maladie|Congé exceptionnel" label="Jours pris par année">
  2026 | 6 | 0 | 0
  2027 | 5 | 3 | 2
</wf-chart>

<wf-chart kind="line" label="Demandes par mois"></wf-chart>   <!-- sans contenu : données fictives -->
```

```js
WF.define('wf-chart', {
  description: 'Graphique simple dessiné en SVG : barres, courbe ou secteurs. Contenu : une ligne par catégorie, '
    + '« Libellé | valeur [| valeur…] » (une valeur par série). Sans contenu : données fictives.',
  attrs: {
    kind: 'bar (défaut), line, pie',
    label: 'Titre du graphique (aussi son nom accessible)',
    series: 'Noms des séries, séparés par | (une colonne de valeurs chacune)',
    height: 'Hauteur en px (défaut 200)',
    horizontal: 'Barres horizontales (libellés longs)',
    stacked: 'Barres empilées (plusieurs séries)',
    values: 'Affiche les valeurs sur les barres, les points ou les parts',
    unit: 'Unité ajoutée aux valeurs affichées (ex. j, %)',
    empty: 'Message d\'état vide (affiché si le contenu n\'a aucune ligne)',
  },
  example: '…',
  render(el) { /* … */ },
});
```

Règles de dessin, dans l'esprit de wf (sans dépendance, light DOM, lisible figé, variables du thème uniquement) et des règles usuelles de visualisation :

- `<figure class="wf-chart">` avec un `<svg viewBox>` à largeur fixe, `width: 100%`, et une légende HTML en dessous (elle passe à la ligne sur petit écran) ; `role="img"` et `aria-label` (titre et résumé), un `<title>` par marque (« Service logistique : 9 ») pour l'infobulle native.
- Barres : axe de valeurs partant de **zéro**, quatre lignes de grille discrètes sur des valeurs rondes, barres fines à extrémité arrondie (4 px) ancrées sur l'axe, 2 px d'écart entre barres voisines et entre segments empilés ; valeurs négatives sous l'axe.
- Courbe : trait de 2 px, points de 8 px au moins, pas de lissage (la courbe ne doit pas inventer de valeurs entre deux périodes).
- Secteurs : anneau (donut), parts dans l'ordre du contenu ; les valeurs nulles ou négatives sont ignorées.
- Couleurs : variables `--wf-chart-1` à `--wf-chart-6`, **attribuées dans l'ordre des séries, jamais par rang de valeur**. Au-delà de six séries ou parts, wf réutilise la dernière couleur avec un motif hachuré et le signale dans le catalogue ; c'est à l'appelant de regrouper les petites parts en « Autres ». Thème `clean` : `--wf-chart-1: var(--wf-primary)` (#2563eb), puis #f47230, #00b894, #f2a600, #ee7fac, #008a17. Cette suite a été passée au validateur de palette (`validate_palette.js`, mode clair, fond blanc) : bande de luminosité, saturation, séparation pour les daltonismes (pire paire voisine ΔE 11,8) et vision normale (ΔE 20,5) **réussies** ; contraste inférieur à 3:1 pour quatre teintes, ce qui oblige à des valeurs lisibles (`values`) ou à un tableau à côté. Thème `sketch` : niveaux de gris et hachures à 45° et 135° (le thème est monochrome).
- Texte (libellés, valeurs, légende) dans les couleurs de texte du thème, jamais dans la couleur d'une série ; une légende dès deux séries et pour les secteurs, aucune pour une seule série (le titre la nomme).
- Nombres du contenu : point ou virgule décimale, espaces (y compris insécables) ignorés ; une cellule illisible vaut zéro et marque le composant `.wf-broken` en mode vérification.
- Échappement de tout libellé injecté par `WF.esc()` ; `\|` dans un libellé comme dans `wf-table`.

Vérifications attendues dans wf : `npm test`, `npm run check` sans erreur ni `.wf-broken`, captures `sketch` et `clean` regardées (libellés qui se chevauchent, débordements), `wf-reference.md` et `wf-app.schema.json` régénérés, exemple dans `catalog.html`, page générée d'exemple `examples/json/`. Côté defar ensuite : `node scripts/importer-wf.mjs <wf-app.schema.json> 0.9.0`, et le CDN des maquettes et du studio suit la version du registre.

**Pas de période transitoire.** On aurait pu accepter `placeholder kind="chart"` avec `measure` en attendant wf. C'est rejeté : ce serait un second vocabulaire à retirer ensuite, et `wf-chart` est petit. Le chantier wf passe en premier (section 8.2).

## 8. Validation, tests, chantiers

### 8.1 Règles de validation

Schéma `screen` (forme) :

- `group` : colonne de regroupement ou liste de 1 à 2, sans doublon ; `measure` : colonne de mesure ou liste de 1 à 8, sans doublon ; `limit` : entier de 1 à 500 ; ajoutés aux propriétés et à la liste d'exclusion de `patternProperties`.
- `sort` : motif élargi à `^-?(count|((countDistinct|sum|avg|min|max|day|month|year):)?chemin)$`.
- `dependentRequired` : `group` et `limit` exigent `measure` ; `not: { required: [bind, measure] }` avec le message « un composant affiche soit des enregistrements (bind), soit des agrégats (measure), pas les deux ».

Validateur global (`src/validateur-execution.js`, ou un `src/validateur-agregats.js` appelé par lui) :

| Code | Fichier | Vérifie |
|---|---|---|
| `agregat-composant` | screens/*.json | `group`, `measure`, `limit` seulement sur `table`, `kpi`, `chart` ; nombre de regroupements et de mesures selon le composant (3.5) ; `kind="pie"` à un regroupement ; `limit` pas sur un graphique à deux regroupements ; `search`, `relation`, `screen` interdits en mode agrégé |
| `agregat-sans-entite` | screens/*.json | Un composant agrégé a une entité (la sienne ou celle de l'écran) |
| `reference-inconnue` | screens/*.json | Chaque membre des chemins de `group` et `measure` existe (code existant, nouvelles positions) |
| `chemin-vers-plusieurs` | screens/*.json | Un chemin de regroupement ou de mesure ne traverse que des relations vers un enregistrement |
| `regroupement-invalide` | screens/*.json | Type du dernier membre admis pour un regroupement ; granularité seulement sur une date ou une date-heure ; date-heure sans granularité refusée (3.4) |
| `mesure-invalide` | screens/*.json | Fonction compatible avec le type (3.3) |
| `tri-hors-agregat` | screens/*.json | En mode agrégé, chaque colonne de `sort` figure dans `group` ou `measure` ; hors mode agrégé, aucune colonne préfixée |
| `id-composant-en-double` | screens/*.json | Les `id` des composants d'un écran sont uniques |
| `valeur-ignoree` ⚠ | screens/*.json | `value` sur un `kpi` agrégé, `columns` qui n'a pas autant de libellés que de colonnes |
| `agregat-illisible` ⚠ | screens/*.json | Pour un rôle applicatif qui a accès à l'écran, un attribut cité n'est pas lisible partout : le composant lui sera retiré |
| `composant-introuvable` | scenarios.json | L'écran et le composant d'une action `aggregate` existent, le composant est agrégé |

Les contrôles existants s'appliquent sans changement : `filter` est une règle `filter` de la même entité, `filters` désigne des chemins existants, une règle citée par un composant compte comme appliquée (`regle-jamais-appliquee`), `role-sans-acces`.

**Renommage** (`src/references.js`) : deux entrées dans `REFERENCES_NOYAU.screen`, `ref('/content/**/group', 'colonne', { entite: '~composant' })` et `ref('/content/**/measure', 'colonne', …)`, et une sorte `colonne` qui récrit le chemin après le préfixe `fonction:` ; la sorte `tri` apprend le même préfixe. Sans cela, renommer `joursOuvres` laisserait `sum:joursOuvres` cassé.

**Assistant et studio** : les opérations typées d'écran (`ajouterComposant`, `modifierComposant`) suffisent ; les résumés (`src/comparaison.js`) décrivent un composant agrégé en clair (« Tableau « Par service » : demandes, agents absents et jours ouvrés (total) des absences du mois, par structure »).

### 8.2 Chantiers et fichiers à toucher

Dans l'ordre ; chaque chantier finit avec ses tests verts.

**Chantier 0 — wf 0.9.0 : `wf-chart`** (dépôt `ismomh/wf`)
`lib/wf.js` (primitive), `lib/wf.css` (styles, variables `--wf-chart-*` dans les deux thèmes, listes `display: block`), `catalog.html` (automatique), `wf-reference.md` et `wf-app.schema.json` (régénérés), `examples/json/plateforme/defar.extensions.json` (attributs `group`, `measure`, `limit`), `README.md`, `test/`, version 0.9.0.

**Chantier 1 — Métamodèle et validateur** (defar)
`schemas/screen.schema.json` ; `src/validateur-execution.js` (ou nouveau `src/validateur-agregats.js`) ; `src/references.js` ; `src/wf-registre.json` (réimport 0.9.0) ; `src/wf-extensions.json` ; `src/comparaison.js` ; `tests/valides/screen/` et `tests/invalides/screen/` + `tests/invalides/attendus.json` ; `tests/validateur.test.js`, `tests/validateur-execution.test.js`, `tests/edition.test.js` (renommage) ; `docs/metamodele.md` (section 8, Écrans), `docs/schemas.md` (Écrans), `docs/validateur.md`, `docs/modele-resolu.md` (`screens` : `group`, `measure` restent courts).

**Chantier 2 — Contrat et exécution de référence**
`src/execution/agregats.js` (nouveau), `src/execution/moteur.js` (`lignesVisibles` extrait de `lister`, `agreger`), `src/execution/api.js` (route), `src/execution/meta.js` (composants non calculables retirés), `src/execution/openapi.js` ; `src/execution/scenarios.js` (action `aggregate`) ; `schemas/scenarios.schema.json` ; `tests/vecteurs/agregats.json` (nouveau) et `tests/vecteurs/README.md` ; `tests/execution-agregats.test.js` (nouveau), `tests/execution-contrat.test.js` ; `docs/contrat-api.md`, `docs/execution.md`, `docs/scenarios.md`.

**Chantier 3 — `conges`, maquettes, éditeur wf**
`examples/conges/modules/conges/features/tableau-de-bord/{screens/tableau-absences.json, rules.json, scenarios.json}`, `examples/conges/requirements.json` ; `src/maquettes/ecran.js` (+ source `agreger`) ; `src/ecrans-wf.js` (lookup) ; `src/fabrication/controles.js` (famille `agregats`, 8.3) ; `tests/execution-conges.test.js`, `tests/maquettes.test.js`, `tests/ecrans-wf.test.js`, `tests/fabrication.test.js` ; `docs/maquettes.md`, `docs/ecrans-wf.md`, `docs/fabrication.md`, `docs/pilote-conges.md` (suites données).

**Chantier 4 — Socle `spring-react`**
`cibles/spring-react/socle/src/main/java/defar/socle/donnees/RequeteAgregee.java` (nouveau), `moteur/Agregation.java` (nouveau), `moteur/Lecture.java` (visibilité et repli partagés), `api/Routeur.java`, `api/Meta.java`, `api/OpenApi.java` ; tests `VecteursAgregatsTest` (vecteurs en mémoire **et** sur PostgreSQL), `api/AgregationTest` ; `cibles/spring-react/AVANCEMENT.md`, `docs/cibles/spring-react.md` ; bons de livraison des trois applications refaits.

**Chantier 5 — Client web**
`clients/web/src/api/types.ts`, `api/api.ts` (méthode `agreger`), `rendu/Agregat.tsx`, `rendu/Graphique.tsx` (nouveaux), `rendu/statiques.tsx` (`Indicateur`), `rendu/Tableau.tsx` (rangée de filtres partagée), `rendu/index.ts` (`chart`) ; Vitest (`Rendu.test.tsx`, `Graphique.test.tsx`) ; Playwright (tableau de bord de `conges` pour la DRH et un chef, 390 px, console sans erreur), `e2e/joueur.ts` (action `aggregate` jouée à l'écran) ; `docs/client-web.md` (rendus, limite « graphique » retirée), captures.

La partie B (section 9) est un chantier indépendant, à faire avant ou en même temps que le chantier 3 (les jours fériés de `conges` passent en données de référence).

### 8.3 Tests à écrire

- **Schéma** : cas valides (indicateur, tableau à deux regroupements, graphique à séries, tri préfixé) et invalides (`group` sans `measure`, `bind` avec `measure`, trois regroupements, colonne hors grammaire, `limit` à 0 et à 501), avec l'erreur attendue.
- **Validateur par mutations** de `conges` : une mutation par code de 8.1 (`sum:statut`, `month:type`, regroupement sur une date-heure sans granularité (attribut ajouté par la mutation), chemin `agent.structure.parent` accepté mais `soldes.droits` vers plusieurs refusé, tri sur une colonne absente, deux composants de même `id`, `pie` à deux regroupements…), chacune produisant exactement l'anomalie attendue.
- **Renommage** : renommer `joursOuvres`, `agent`, `dateDebut` met à jour `measure`, `group`, `sort` (préfixes conservés) ; le projet reste valide.
- **Vecteurs `tests/vecteurs/agregats.json`**, joués par la référence et par le socle Java (mémoire et PostgreSQL). Chaque vecteur porte une petite entité typée (les vecteurs de filtres devinent le type à la forme de la valeur, ce qui ne suffit pas ici : ordre d'une énumération, échelle d'une moyenne), un fuseau, des enregistrements, une requête et le résultat attendu. Cas : groupe vide rangé à la fin dans les deux sens ; ensemble vide (`count` 0, `sum` 0, `avg` `null`) ; `countDistinct` avec valeurs vides ; moyenne à égale distance (2,5 → 3, −2,5 → −3) ; `month:` et `day:` sur des date-heures **autour de minuit** dans un fuseau qui n'est pas UTC (Europe/Paris, Pacific/Auckland : Dakar, à UTC+0, cacherait les erreurs de fuseau) ; ordre de déclaration d'une énumération ; textes accentués et casse (« école », « Étude », « etude ») ; relation groupée par son affichage ; tri par mesure décroissante avec égalités ; `limit`, `total`, `truncated`.
- **Exécution** (`tests/execution-agregats.test.js`) : chaque erreur de 5.3 ; « lisible partout » (un rôle qui déclare l'attribut `none` fait refuser, même si un autre rôle de l'utilisateur le lit) ; enregistrements vus comme approbateur comptés ; cloisonnement (deux chefs, deux résultats) ; somme d'un groupe = total de la liste avec le même filtre ; partie « à implémenter » absente à l'essai ; composant retiré de `/api/meta/app`.
- **Scénarios** `conges` (7.1) sur la référence et sur `spring-react`.
- **Contrôles dérivés** (famille `agregats` de `src/fabrication/controles.js`, rang 4) : pour chaque composant agrégé et chaque persona, présence dans `/api/meta/app` selon la règle « lisible partout » déduite du modèle ; pour chaque mesure `count`, somme des groupes égale au `total` de la liste de même filtre ; comparaison à l'oracle de chaque réponse agrégée (famille `reference`).
- **Client** : Vitest (colonnes et mise en forme, groupe vide, deux regroupements, graphique : hauteurs, ordre des couleurs, légende) ; Playwright (tableau de bord, filtres, 390 px).
- **Maquettes** : tableau de bord de `conges` sans avertissement, valeurs du persona dans le `wf-table` et le `wf-chart`.

## 9. Partie B : date comme clé métier

### 9.1 Ce qui l'empêche aujourd'hui

| Lieu | État | Effet pour une date |
|---|---|---|
| `schemas/domain.schema.json` (`key`) | nom d'attribut, sans contrainte de type | rien n'empêche |
| `src/validateur-execution.js` (`verifierDomaineExecution`) | `['text', 'integer']`, obligatoire et unique | **refus** `cle-invalide` ; le message ne dit pas quoi faire (manque 8 du pilote) |
| `src/validateur-execution.js` (`verifierDonnees`) | des données `seed` exigent une clé | `cle-absente` pour les jours fériés sans clé |
| Identifiant d'une ligne de données (`moteur.js`, `identifiantDe` ; Java `Chargement`) | UUID v5 de `entité/cle:<valeur en texte>` | marche pour une date, à condition que sa forme soit unique (`AAAA-MM-JJ`) |
| Recherche par clé (`api.js`, `essai/resoudre` ; `moteur.js`, chargement ; `evenements.js`, relation d'une charge utile ; validateur, `parCle`) | égalité stricte en JavaScript (`===`), `String(…)` dans le validateur, `CAST(? AS <type>)` en Java | marche pour une date en forme canonique ; **écart latent** pour un entier donné en chaîne : un scénario `{ "entity": …, "key": "5" }` est accepté par le validateur (`String`), trouvé par Java (`CAST`), introuvable pour la référence (`"5" !== 5`) |
| Valeurs de date des jeux de données | motif `^\d{4}-\d{2}-\d{2}$` | `2027-02-30` passe le validateur ; la référence le garde, PostgreSQL le refuse |
| Résolution, `/api/meta/app`, client web | le nom de l'attribut clé est recopié ; le client ne s'en sert pas | rien à changer |
| Scénarios (`{ entity, key }`, relation observée `{ id, key, _display }`) | `key` chaîne ou nombre | une date s'écrit en chaîne : rien à changer |

L'obstacle est donc **une seule règle du validateur**, plus deux fragilités qu'une date rend plus visibles : la forme canonique des valeurs de clé et le contrôle des dates du calendrier.

### 9.2 Règle retenue

> Une clé métier est un attribut **obligatoire et unique** de type `text`, `integer` ou `date`.

- **`date` admise** : sa forme JSON (`AAAA-MM-JJ`) est unique pour une date valide, se compare comme texte, se lie en SQL par `CAST(? AS date)`, et l'identifiant dérivé est le même en JavaScript et en Java. Les cas réels existent : jours fériés, calendrier des fermetures, cours d'une devise par jour.
- **`datetime` refusée** : un même instant a plusieurs écritures (décalage, secondes, fractions, valeur sans décalage lue dans le fuseau de l'application). Il faudrait normaliser avant chaque comparaison et avant le calcul de l'identifiant, à huit endroits et dans deux langages, sinon la référence et Java divergent (Java compare des instants, JavaScript des chaînes). Et un instant n'identifie presque jamais seul une chose métier : un créneau, c'est une salle **et** un début, donc une clé composée, que le métamodèle n'a pas (section 11).
- **Restent refusés** : `time`, `decimal`, `amount` (`1.0` et `1`), `boolean`, `email` (casse), `enum`, relations. `enum` serait sans danger (un code) mais aucun besoin ne s'est présenté.
- **Nouveau message** de `cle-invalide` : « la clé métier « date » doit être un attribut obligatoire et unique de type text, integer ou date ; pour désigner autrement les lignes d'un jeu de données (date-heure, plusieurs attributs), donner à chacune un nom `_ref` ».

### 9.3 Changements

1. **`cleCanonique(attribut, valeur)`** dans `src/lieux.js` ou un petit module commun (et son portage Java dans `moteur/Chargement` ou `donnees/Magasin`) : `text` → la chaîne ; `integer` → l'écriture décimale sans fraction (`"5"` pour `5`, `5.0` ou `"5"`) ; `date` → `AAAA-MM-JJ` après contrôle du calendrier ; `null` sinon. Elle sert **partout** où une clé est comparée ou sert à dériver un identifiant : `identifiantDe` (inchangé pour les valeurs déjà canoniques, donc aucun identifiant existant ne change), la recherche par clé du chargement, `essai/resoudre`, la relation d'une charge utile d'événement, le `parCle` du validateur, et l'exécuteur de scénarios. Cela referme aussi l'écart latent sur les entiers.
2. **Validateur** : liste des types admis, message ci-dessus ; les valeurs de type `date` des jeux de données, du jeu d'essai et des scénarios sont contrôlées comme dates du calendrier (`valeur-invalide` : « 2027-02-30 n'est pas une date »).
3. **Schéma** : la description de `key` dit « text, integer ou date » (le schéma ne voit pas le type de l'attribut ; le contrôle reste au validateur).
4. **`conges`** : `"key": "date"` sur `JourFerie` ; `data/jours-feries.json` passe en `"kind": "seed"` ; les `_ref` des lignes peuvent rester. Le scénario `jours-ouvres-et-feries` peut désigner un jour férié par `{ "entity": "JourFerie", "key": "2027-04-04" }`.
5. **Docs** : `docs/validateur.md` (`cle-invalide`), `docs/metamodele.md` (clé métier), `docs/schemas.md`, `docs/pilote-conges.md` (manques 8 et 9 : suites données).

Tests : mutation `key` sur une date valide (aucune anomalie) et sur une date-heure (`cle-invalide`, nouveau message) ; données `seed` de `JourFerie` acceptées ; date impossible refusée ; scénario qui résout un jour férié par sa clé sur les deux cibles ; même identifiant dérivé pour une ligne à clé date en JavaScript et en Java (comparaison à l'oracle) ; clé entière donnée en chaîne trouvée par les deux cibles.

Fichiers : `src/validateur-execution.js`, `src/execution/moteur.js`, `src/execution/api.js`, `src/execution/evenements.js`, `src/execution/scenarios.js`, le module de `cleCanonique`, `schemas/domain.schema.json`, `cibles/spring-react/socle/…/moteur/Chargement.java`, `api/Routeur.java` (`essai/resoudre`), `processus/Evenements.java`, `examples/conges/modules/conges/{domain.json, data/jours-feries.json}`, `tests/validateur-execution.test.js`, `tests/execution-conges.test.js`, les docs ci-dessus.

## 10. Points douteux et questions ouvertes

1. **Jours « du mois » ou jours « des demandes du mois ».** `sum:joursOuvres` filtré par `absencesDuMois` additionne les jours ouvrés des demandes qui touchent le mois, y compris ceux d'un autre mois (`fetes-fatou` : 6 jours, dont 4 en décembre). Si l'analyste veut les jours d'absence **dans** le mois, il faut un attribut calculé « à implémenter » `joursOuvresDuMois` (il peut lire la date du jour), puis `sum:joursOuvresDuMois`. La fabrique ne peut pas trancher : question pour l'analyste, à poser par l'assistant chaque fois qu'une somme de durées est filtrée par une période.
2. **« Lisible partout » contre la règle des listes.** Les listes n'exigent qu'un rôle qui lit l'attribut pour filtrer ou trier, ce qui laisse deviner, par le `total` d'une liste filtrée, des valeurs illisibles sur une partie des enregistrements. Les agrégats prennent la règle stricte. Il faudrait sans doute aligner les listes, mais c'est un changement de comportement de toutes les cibles : à décider à part.
3. **Ordre des énumérations.** Les agrégats rangent une énumération dans l'ordre de sa déclaration, les listes dans l'ordre de ses codes. C'est voulu (un graphique par état suit le workflow), mais deux ordres pour la même valeur peuvent surprendre ; aligner les listes sur l'ordre de déclaration serait plus cohérent, et change le comportement existant.
4. **Chemins au-delà du premier membre** : traité à la relecture pour les listes, les filtres et les agrégats ensemble (section 5.5, point 4). Restent : le contrôle est fait **par entité**, pas par enregistrement (un attribut lisible sur l'entité cible se lit à travers la relation même sur un enregistrement cible que les filtres de rôle cacheraient) ; le validateur n'avertit pas encore (`agregat-illisible`) d'un chemin refusé au-delà du premier membre (`/api/meta/app` retire le composant, et le contrôle dérivé de la famille `agregats` l'attend) ; les règles appelées dans un filtre voient tout, et un agrégat sur un petit groupe révèle ce que révèle la liste de même filtre, rien de plus (pas de seuil d'effectif minimal).
5. **Libellés calculés par le serveur.** Les libellés de colonnes (« Jours ouvrés (total) ») sont rendus en français par le serveur. Une seconde langue demandera de les déplacer côté client ou de les traduire au serveur ; c'est le cas de tous les messages aujourd'hui.
6. **Périodes et valeurs absentes.** Un mois sans demande n'a pas de groupe, une énumération sans enregistrement non plus (« Annulée »). Une courbe mensuelle saute alors des mois. Un attribut `fill` (compléter les mois d'un intervalle, ou toutes les valeurs d'une énumération, avec des mesures nulles) est possible plus tard ; il n'est pas proposé tant qu'aucun écran ne le demande.
7. **Filtres de période.** « Année en cours » et « mois en cours » ne s'écrivent pas avec les opérateurs actuels (`today` donne la date, rien ne donne le début du mois), ce qui a forcé `absencesDuMois` à être « à implémenter ». Des opérateurs `startOfMonth`, `startOfYear` (et leurs fins) dans la bibliothèque fermée, traduisibles en SQL et évalués avant la requête, rendraient ces filtres déclaratifs. Hors de ce chantier, mais c'est la suite naturelle.
8. **En-têtes dans l'éditeur wf.** Le gabarit de wf ne sait pas faire une liste `|` de deux listes (regroupements puis mesures). Deux issues : une petite évolution du langage de gabarit de wf, ou des `columns` explicites, que l'assistant écrit toujours. On part sur la seconde, sans rien demander de plus à wf.
9. **Rechargement des données de référence.** Aujourd'hui une ligne `seed` dont l'identifiant existe **met à jour** l'enregistrement à chaque chargement (démarrage). Pour une liste de référence que les utilisateurs modifient (les jours fériés tenus par la DRH), une correction faite dans l'application est donc écrasée au redémarrage suivant. C'est plus grave avec une clé date : quand la DRH corrige la date d'une fête mobile (Korité, Tabaski), l'enregistrement garde l'identifiant dérivé de l'ancienne date, et le prochain chargement lui **rend l'ancienne date**. Recommandation, à trancher comme un chantier à part : mémoriser l'empreinte de chaque ligne `seed` chargée (table `defar_donnee_reference` : entité, identifiant, empreinte) et ne mettre à jour un enregistrement que si la ligne du modèle a changé depuis le dernier chargement, sans recréer une ligne qu'un utilisateur a supprimée. En attendant, la clé date est sûre pour des données que personne ne modifie dans l'application.
10. **Changer la clé d'une entité qui a des données de référence** change les identifiants dérivés de toutes ses lignes (passer de « par rang » à « par date », par exemple). En production, le rechargement créerait des doublons, refusés par l'index d'unicité. Le contrôle des migrations (`Migration.java`, « décisions en attente ») devrait le signaler. Sans effet pour `conges`, dont les jours fériés n'ont jamais été des données de référence.
11. **Moyenne en décimal exact dans la référence.** Les autres calculs de la référence utilisent les nombres de JavaScript (`docs/expressions.md`). L'arrondi d'une moyenne y est plus exposé, d'où le calcul en `BigInt` mis à l'échelle (6.2). `sum` d'attributs `decimal` reste en nombres JavaScript, comme les expressions : les vecteurs évitent les valeurs dont le résultat dépend de l'arrondi binaire.

## 11. Hors champ

- Exploration d'un groupe (clic sur « Service logistique » qui ouvre la liste filtrée) : demande qu'un écran de liste accepte un filtre dans son adresse. Le validateur refuse `screen` sur un composant agrégé pour garder la place.
- Tableau croisé (valeurs du second regroupement en colonnes) : le tableau à deux regroupements est rendu en lignes.
- Agrégats sur les lignes d'une composition (montant total des lignes de commande par fournisseur) : l'entité des lignes n'a pas de droits propres. Contournement : un attribut calculé sur le parent (`montantTotal`), agrégé sur le parent, en mémoire.
- Clé métier composée (agent et année d'un solde, salle et début d'un créneau).
- Opération `aggregate` dans les API déclarées (`feature.json`, rubrique `api`).
- Granularités `week` (semaine ISO) et `quarter`.
- Mise en cache des agrégats, actualisation en temps réel.
