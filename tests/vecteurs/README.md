# Vecteurs de conformité

Ces fichiers fixent, par l'exemple, le sens des expressions décrit dans [`docs/expressions.md`](../../docs/expressions.md). Ils ne dépendent d'aucun langage : ce sont des données.

| Fichier | Contenu |
|---|---|
| `expressions.json` | une expression, des données, la valeur attendue (ou une erreur attendue) |
| `filtres.json` | un filtre, des enregistrements, les identifiants des enregistrements retenus |
| `agregats.json` | des enregistrements typés, une requête d'agrégat, les rangées attendues ([`docs/contrat-api.md`](../../docs/contrat-api.md), « Agrégat ») |
| `calendrier.json` | les calculs d'un calendrier : période d'une vue, filtre de fenêtre, requête de liste, jours d'un élément, ordre et empilement, lignes d'un planning, couleurs ([`docs/contrat-api.md`](../../docs/contrat-api.md), « Calendrier ») |
| `minuteurs.json` | les échéances d'une périodicité dans un fuseau (dernière et prochaine) et l'état d'un minuteur au fil des passages ([`docs/execution.md`](../../docs/execution.md), « Minuteurs ») |
| `parametres.json` | l'opérateur `setting` (paramètres applicatifs, capacité `settings/1`) : lecture, seuils, passage en paramètre de règle, nom absent, argument non littéral, filtres avec la valeur liée ([`docs/conception-parametres.md`](../../docs/conception-parametres.md), section 6) |
| `portee.json` | la portée d'un rôle sur l'arbre des structures (cloisonnement par structure) : ensemble de chaque forme (`structure`, `descendants`, `{ level }`, `all`), appartenance d'un enregistrement, rattachement absent, enregistrement sans structure, chemin, boucle, orpheline, profondeur 4 ([`docs/execution.md`](../../docs/execution.md), « Portée d'un rôle ») |
| `services.json` | les appels sortants : sous-ensemble de JSON Schema, motifs, contrats, issues, délais, requête sortante, simulateur, conversion de la réponse, noms des variables ([`docs/execution.md`](../../docs/execution.md), « Appels sortants ») |
| `documents.json` | les valeurs canoniques d'un document (`defar-document-valeurs/1`) depuis un modèle, un enregistrement et un journal : mise en forme des textes, nombres, dates, instants, énumérations et relations, cases, options d'export, images, dernier tour d'un circuit, transition rejouée, spécimen absent, mention « non définitif », code de vérification ; modèle et chargement dans `modele-documents.js`. Sa rubrique `rendus` remplit le gabarit fictif dans une police donnée et attend le succès ou le message d'échec exact : caractère sans glyphe dans un texte, une option ou la mention (fins de ligne exceptées), police dont la licence inscrite interdit l'embarquement ; polices `fichiers/police-reduite.ttf` et `police-restreinte.ttf`, DejaVu Sans réduite à l'ASCII et à « é » par `scripts/gabarits-d-essai.mjs` (`scripts/polices-d-essai.mjs`) ([`docs/execution.md`](../../docs/execution.md), « Documents ») |
| `gabarits.json` | l'inventaire du gabarit PDF fictif `fichiers/gabarit-fictif.pdf` (produit par `scripts/gabarits-d-essai.mjs`) : champs, sortes, pages, rectangles, options, un nom hors WinAnsi ([`docs/conception-documents.md`](../../docs/conception-documents.md), section 6) |
| `numerotation.json` | les références séquentielles (`sequence` d'un attribut, capacité `sequences/1`) : formats admis et refusés (dont une largeur écrite avec un zéro de tête), rendu d'un numéro (zéros de tête, dépassement de la largeur sans troncature), relecture stricte (un numéro ne suit le format que si son rendu le redonne ; rang borné à 2^53 - 1 dans les deux moteurs), période d'un instant dans un fuseau décalé (an et mois), compteurs portés par des lignes chargées puis attributions ([`docs/execution.md`](../../docs/execution.md), « Références séquentielles ») |
| `import.json` | la lecture d'un fichier d'import de la reprise de données et ses conversions, sur les fichiers fictifs `fichiers/import-*` (produits par `scripts/fichiers-d-import-d-essai.mjs`, vérifiés par `--verifier`) : pour chaque cas, une source déclarée (`format`, `encoding`, `separator`, `sheet`, `headerRow`), des colonnes (en-tête → `member`, `type` et formats : `dateFormat`, `decimal`, `thousands`, `true`, `false`, `values`, `enum`, `key`, `split`) et un fuseau ; attendu, les colonnes ignorées et les lignes (`line` et `values`, ou `errors` avec `column`, `path` et `code`, sans les messages), ou le code d'une erreur de lot. CSV en UTF-8 avec et sans marque, en Windows-1252, séquence invalide, octet non défini, UTF-16, `;` `,` et tabulation, CRLF, LF et CR, guillemets doublés, retour à la ligne dans un champ, lignes vides, nombre de cellules différent, en-tête décalé ; xlsx à chaînes partagées et en ligne, `t="str"`, formule et valeur en cache, formule sans valeur, flottant non arrondi, dates des systèmes 1900 et 1904, booléen, erreur, fusion, feuille et rangée masquées, feuille absente, archive piégée, `DOCTYPE` ; formats de date, date et heure dans un fuseau (heure qui n'existe pas, heure qui existe deux fois : premier décalage), séparateurs, booléens déclarés, table d'états, clés canoniques (clé date d'une relation lue d'un numéro de série), caractère hors Latin-1 ; `import-textes.csv` et `import-textes.xlsx` fixent ce qu'un socle Java manquerait avec `trim()` ou `strip()` : forme NFC (en-tête et cellule décomposés), blancs retirés aux bords et gardés au milieu (U+00A0, U+202F, U+FEFF, tabulation), ligne faite d'espaces insécables ignorée, milliers U+202F et U+00A0, bornes des entiers sûrs (2^53 − 1 admis, 2^53 refusé, en texte et en nombre de classeur) ; `import-types.xlsx`, les échappements `_x000D_` et `_x005F_` d'un résultat de formule texte (`t="str"`) et un nombre à exposant lu pour un texte ; `import-caractere-nul.xlsx`, le caractère nul (`_x0000_`) refusé dans une cellule (`conversion`) et dans un en-tête (`encodage`), que PostgreSQL ne range pas dans un texte ([`docs/metamodele.md`](../../docs/metamodele.md), « Reprise de données » ; rejoués par `tests/tableur.test.js`, puis par `VecteursImportTest` de `spring-react` à l'étape 3 de [`docs/conception-reprise.md`](../../docs/conception-reprise.md)) |

## Règle du jeu

**Toute mise en œuvre des expressions doit rejouer ces vecteurs, et les passer tous** :

- l'évaluateur de référence (`src/evaluation.js`) : `npm test` les rejoue dans `tests/evaluation.test.js` ;
- l'évaluateur embarqué de chaque cible (Java, etc.) : `expressions.json` en entier, et `filtres.json` évalué en mémoire ;
- la traduction des filtres en requêtes de chaque cible : `filtres.json`, exécuté sur une vraie base.

Une cible qui échoue sur un vecteur n'est pas conforme. Si un vecteur paraît faux, on corrige d'abord la spécification, puis le vecteur, puis les mises en œuvre : jamais l'inverse.

Pour ajouter un vecteur :

- la valeur attendue se déduit de `docs/expressions.md`, **jamais de la sortie d'une mise en œuvre** ;
- le nom est unique et dit ce que le vecteur vérifie ; il commence par le sujet (`égalité : …`, `today : …`) ;
- un nouvel opérateur arrive avec ses vecteurs (le test échoue si un opérateur n'apparaît dans aucun) ;
- un vecteur de filtre reste dans le « sous-ensemble traduisible en requête » (le test le contrôle) ;
- pas de nombre dont le résultat dépend de l'arrondi binaire (voir « Ce que les vecteurs ne fixent pas »).

## `expressions.json`

Une liste de vecteurs :

```json
{
  "nom": "comparaison : capacité, participants non renseignés",
  "expr": { "<=": [{ "var": "participants" }, { "var": "salle.capacite" }] },
  "donnees": { "participants": null, "salle": { "id": "s1", "capacite": 12 } },
  "attendu": false
}
```

| Champ | Rôle |
|---|---|
| `nom` | ce que le vecteur vérifie (unique dans le fichier) |
| `expr` | l'expression à évaluer |
| `donnees` | l'enregistrement courant, ou la charge utile de l'événement : ce que lit `var` |
| `params` | facultatif : les paramètres de la règle (ils masquent les attributs de même nom) |
| `contexte` | facultatif : `horloge` (instant ISO 8601), `fuseau` (nom IANA), `utilisateur` (`{ "enregistrement": …, "roles": […] }`) |
| `attendu` | la valeur attendue (elle peut être `null`) |
| `erreur` | `true` à la place de `attendu` : l'évaluation doit échouer |

Comment rejouer un vecteur :

- **Contexte.** Sans `fuseau`, le fuseau est `UTC`. Sans `utilisateur`, personne n'est connecté : `currentUser` vaut `null`, `hasRole` est faux. Un utilisateur peut n'avoir aucun enregistrement lié (`"enregistrement": null`). Tout vecteur qui emploie `today` ou `now` donne son `horloge` ; elle ne bouge pas pendant l'évaluation.
- **Données.** Un attribut absent de `donnees` vaut `null`. Un enregistrement lié est un objet imbriqué qui porte son `id` ; une relation vers plusieurs enregistrements est une liste.
- **Natures.** Les vecteurs ne portent pas de modèle : la nature d'une chaîne se lit à sa forme. `AAAA-MM-JJ` est une date, une chaîne ISO 8601 avec l'heure (`2027-01-11T09:00:00Z`, `2027-01-11T10:00:00+01:00`) est un instant, `HH:MM` ou `HH:MM:SS` est une heure, tout le reste est un texte (règle complète : [`docs/expressions.md`](../../docs/expressions.md), « Nature d'une chaîne »).
- **Comparaison du résultat.** Le résultat doit être égal à `attendu` comme valeur JSON : même type, listes dans le même ordre, objets aux mêmes clés (l'ordre des clés ne compte pas). Deux nombres sont égaux s'ils ont la même valeur : `4` et `4.0`, `2.5` et `2.50` sont le même nombre.
- **Erreur attendue.** L'évaluation doit échouer ; ni le code ni le message de l'erreur ne sont comparés. Une cible qui refuse l'expression avant de l'exécuter (à la validation, à la traduction) passe le vecteur.
- **Règles nommées.** Les vecteurs n'ont pas de registre de règles : `rule` n'y apparaît que dans des cas d'erreur. L'appel d'une règle (paramètres évalués sur l'enregistrement courant, règle évaluée avec ces paramètres) est vérifié par `tests/evaluation.test.js`. Un vecteur avec `params` vaut l'évaluation de l'expression d'une règle appelée avec ces paramètres.

### Vecteurs marqués « (choix) »

`docs/expressions.md` ne dit pas tout. Quand un vecteur fixe un comportement que la spécification ne tranche pas, son nom le dit : `var (choix) : …`. Ces choix sont ceux de l'évaluateur de référence, pris au plus simple à traduire en SQL ; ils valent tant que la spécification ne dit pas autre chose, et sont à faire trancher :

| Sujet | Choix |
|---|---|
| `var` avec valeur par défaut | la valeur par défaut remplace une valeur absente **ou vide** (comme `COALESCE`) |
| `var` | pas d'accès aux propriétés du langage hôte (`objet.length`) ; le nom de la variable ne se calcule pas |
| paramètres d'une règle | visibles aussi dans `map`, `filter`, `all`, `none`, `some`, `reduce` |
| opérateur inconnu | refusé même dans une branche qui ne serait pas évaluée |
| égalité | deux listes sont égales si leurs éléments le sont, dans l'ordre ; deux objets sans `id` ne sont jamais égaux |
| `in` | un enregistrement appartient à une liste qui contient son identifiant, ou un enregistrement de même identifiant |
| comparaison de textes | ordre des points de code (`"B" < "a"`), celui d'un tri binaire |
| forme à trois arguments | admise aussi pour `>` et `>=` |
| arithmétique, `min`, `max` | un opérande qui n'est pas un nombre (texte, booléen, date) est une erreur, pas une conversion |
| `map`, `filter`, `reduce`, `all`, `none`, `some` | une valeur vide compte pour une liste vide ; toute autre valeur qui n'est pas une liste est une erreur |
| `and`, `or` sans opérande | `and` est vrai, `or` est faux |
| `cat` | un nombre s'écrit sans zéro superflu (`12.50` donne `12.5`) ; un enregistrement ou une liste est une erreur |
| `substr` | une source vide donne `null` |
| `hoursBetween` | une date, ou un texte qui n'est pas un instant, est une erreur ; une date-heure sans décalage est lue dans le fuseau de l'application |
| `daysBetween` | un nombre, ou une date qui n'existe pas (`2027-02-30`), est une erreur |
| `today`, `currentUser`… | `{ "today": null }` vaut `{ "today": [] }` (forme admise par le validateur) |
| `hasRole` | le nom du rôle est un texte, sinon erreur |
| arité | un nombre d'arguments impossible (`{ "==": [1] }`, `{ "/": [1, 2, 3] }`) est une erreur |

## `filtres.json`

Une liste de cas :

```json
{
  "nom": "comparaison : négation, la valeur vide est retenue",
  "filtre": { "!": [{ ">": [{ "var": "participants" }, 10] }] },
  "enregistrements": [
    { "id": "r1", "participants": 8 },
    { "id": "r2", "participants": 10 },
    { "id": "r3", "participants": 12 },
    { "id": "r4", "participants": null },
    { "id": "r5", "participants": 80 }
  ],
  "attendus": ["r1", "r2", "r4"]
}
```

| Champ | Rôle |
|---|---|
| `nom` | ce que le cas vérifie (unique dans le fichier) |
| `filtre` | l'expression, limitée au sous-ensemble traduisible en requête |
| `enregistrements` | les enregistrements de l'entité filtrée ; les enregistrements liés sont imbriqués |
| `contexte` | facultatif, comme dans `expressions.json` |
| `attendus` | les identifiants des enregistrements retenus, dans l'ordre de `enregistrements` |

Un enregistrement est retenu si le filtre, évalué sur lui, rend une valeur **vraie** au sens de la spécification (sont faux `null`, `false`, `0`, `""` et `[]`).

- **En mémoire** : évaluer `filtre` sur chaque enregistrement, garder ceux dont le résultat est vrai, comparer leurs identifiants à `attendus`.
- **En base** : créer le schéma du modèle ci-dessous, charger les enregistrements du cas (et les enregistrements liés qu'ils imbriquent, un par identifiant), traduire `filtre` en requête, l'exécuter, comparer les identifiants obtenus à `attendus` **sans tenir compte de l'ordre**. Chaque cas part d'une base vide.

Les cas visent les pièges d'une traduction en SQL : la logique à trois valeurs (`NOT`, `<>`, `NOT IN` sur une valeur vide), l'égalité de deux valeurs vides (`IS NOT DISTINCT FROM`), les jointures externes le long d'un chemin, les jokers de `LIKE` (`%`, `_`, `\`), la liste vide de `IN`, la casse, le fuseau de `today`, la comparaison d'instants écrits avec des décalages différents, l'absence de conversion entre texte et nombre.

### Modèle des cas

Tous les cas filtrent l'entité `Reservation` du modèle ci-dessous (au format de `domain.json`). Tous les attributs sont facultatifs ; un attribut absent d'un enregistrement vaut `null`. L'entité des utilisateurs (`auth.userEntity`) est `Agent` ; les rôles sont `demandeur`, `gestionnaire` et `directeur`.

```json
{
  "enums": {
    "StatutReservation": { "values": [{ "code": "BROUILLON" }, { "code": "SOUMISE" }, { "code": "VALIDEE" }, { "code": "REJETEE" }] }
  },
  "entities": {
    "Reservation": {
      "attributes": {
        "objet": { "type": "text" },
        "commentaire": { "type": "text" },
        "statut": { "type": "enum", "enum": "StatutReservation" },
        "participants": { "type": "integer" },
        "tarif": { "type": "decimal" },
        "urgente": { "type": "boolean" },
        "jour": { "type": "date" },
        "heure": { "type": "time" },
        "debut": { "type": "datetime" },
        "fin": { "type": "datetime" }
      },
      "relations": {
        "salle": { "kind": "manyToOne", "target": "Salle" },
        "demandeur": { "kind": "manyToOne", "target": "Agent" }
      }
    },
    "Salle": {
      "attributes": {
        "nom": { "type": "text" },
        "capacite": { "type": "integer" },
        "active": { "type": "boolean" },
        "type": { "type": "reference", "reference": "TypeSalle" }
      }
    },
    "TypeSalle": { "attributes": { "code": { "type": "text" } } },
    "Agent": {
      "attributes": { "nomComplet": { "type": "text" } },
      "relations": { "structure": { "kind": "manyToOne", "target": "Structure" } }
    },
    "Structure": { "attributes": { "code": { "type": "text" } } }
  }
}
```

## `agregats.json`

Contrairement aux deux autres fichiers, les agrégats ont besoin d'un modèle : l'ordre d'une énumération, l'échelle d'une moyenne ou le fuseau d'une date-heure ne se lisent pas à la forme d'une valeur. Le fichier porte donc un petit domaine commun et une liste de vecteurs :

```json
{
  "enums": { "Categorie": ["HAUTE", "MOYENNE", "BASSE"] },
  "entites": {
    "Service": { "display": "libelle", "membres": { "libelle": { "type": "text", "label": "Libellé" } } },
    "Ligne": { "display": "libelle", "membres": { "quantite": { "type": "integer", "label": "Quantité" }, "service": { "relation": "manyToOne", "target": "Service", "label": "Service" } } }
  },
  "vecteurs": [
    {
      "nom": "groupe vide : rangé après les autres dans l'ordre croissant",
      "fuseau": "Europe/Paris",
      "donnees": { "Service": [], "Ligne": [{ "id": "l1", "categorie": "BASSE" }, { "id": "l2" }] },
      "requete": { "group": ["categorie"], "measure": ["count"], "sort": ["-count"], "limit": 2 },
      "rangees": [{ "categorie": "BASSE", "count": 1 }, { "categorie": null, "count": 1 }],
      "total": 2,
      "tronque": false
    }
  ]
}
```

| Champ | Rôle |
|---|---|
| `enums`, `entites` | le domaine du module `vecteurs` : membres typés comme dans `domain.json` (`type`, `enum`, `scale`, `currency`), relations `manyToOne` (`relation`, `target`), attribut d'affichage (`display`) |
| `nom` | ce que le vecteur vérifie (unique) |
| `fuseau` | fuseau de l'application (UTC par défaut) : il range les date-heures dans un jour, un mois, une année |
| `donnees` | les enregistrements de chaque entité, avec leur `id` ; une relation s'écrit par l'`id` de l'enregistrement lié ; un attribut absent est vide |
| `requete` | `group`, `measure`, `sort` (listes), `limit` : les paramètres de `GET …/aggregate` |
| `rangees`, `total`, `tronque` | le résultat attendu : `rows` dans l'ordre, `total`, `truncated` |
| `colonnes` | facultatif : la description des colonnes (`columns`) attendue telle quelle |

Comment rejouer un vecteur : l'agrégat porte sur l'entité `Ligne`, calculé par un utilisateur qui voit tout (aucun droit ne s'applique). Une valeur de relation attendue (`{ "id", "_display" }`) se compare par ces deux clés seulement ; les nombres se comparent par valeur. La référence les rejoue dans `tests/execution-agregats.test.js` ; le socle Java en mémoire et sur PostgreSQL (`VecteursAgregatsTest`).

## `calendrier.json`

Un objet de huit listes, chacune rejouée par une fonction du module commun `src/calendrier.js` (`tests/calendrier.test.js`) ; le client web et toute cible qui affiche ou lit un calendrier les rejouent avec leur propre mise en œuvre.

| Liste | Entrée | Attendu |
|---|---|---|
| `fenetres` | `vue` (`month`, `week`, `list`), `jour`, `precedente` facultative (vue avant `list`, `month` par défaut) | `{ debut, fin }` : premier et dernier jour affichés, compris ; une semaine va du lundi au dimanche |
| `filtres` | `periode` `{ from, to?, type: date \| datetime, toObligatoire? }`, `debut`, `fin` | le filtre de fenêtre, tel quel (sous-ensemble traduisible ; bornes d'instant `AAAA-MM-JJT00:00` sans décalage, fin exclue `fin + 1 jour`) |
| `requetes` | `composant` (tel que servi par `/api/meta/app`), `membres` (`type`, `required`), `debut`, `fin` | `{ size, sort, fields, filter }` de la liste : `size` 200, `sort` = `from`, `fields` dans l'ordre `from`, `to`, `lane`, `color`, `bind` sans doublon, `filter` = conjonction à plat de la règle `filter` et de la fenêtre |
| `jours` | `type`, `debut`, `fin`, `fuseau` facultatif (`UTC`) | jours touchés dans le fuseau : fin incluse pour une date, fin − 1 ms pour un instant ; fin vide ou antérieure : le seul jour du début |
| `ordre` | `elements` `{ id, debut, fin, texte }` | identifiants triés : début croissant, fin décroissante, texte à la française (sans casse ni accents, puis points de code), identifiant |
| `empilement` | `elements` `{ id, jours }` dans l'ordre | sous-rangées d'une ligne, remplies gloutonnement |
| `lignes` | `membre` `{ kind, type, enum }`, `valeurs` servies | valeurs distinctes ordonnées comme les groupes d'un agrégat, `null` (« Non renseigné ») en dernier |
| `couleurs` | `code`, `codes` | rang de couleur (0 à 5, modulo 6), `null` pour une valeur vide ou inconnue |

Les filtres attendus se rejouent aussi comme ceux de `filtres.json` ; `filtres.json` contient de plus des cas « instant sans décalage » qui vérifient qu'une borne sans décalage est lue dans le fuseau de l'application (`contexte.fuseau`), y compris autour d'un changement d'heure, en mémoire comme en base.

## `minuteurs.json`

Rejoué par `tests/execution-minuteurs.test.js` (`src/execution/minuteurs.js`) ; les socles le rejouent avec leur propre calcul des échéances. Deux listes :

| Liste | Entrée | Attendu |
|---|---|---|
| `echeances` | `schedule` (forme résolue : `frequency` `daily`, `weekly` avec `day` 1 = lundi … 7, `monthly` avec `day` 1 à 28 ou -1, `interval` avec `every`), `fuseau`, `instant` | `derniere` : la plus grande échéance inférieure ou égale à l'instant ; `prochaine` : la première strictement postérieure. Instants UTC sans millisecondes |
| `etats` | `minuteur` (`schedule`, `fingerprint`), `fuseau`, `etapes` : `action` (`initialiser`, `passer`, `recaler`), `instant`, `minuteur` facultatif (définition changée à cette étape) | après chaque étape, les clés citées de `{ fingerprint, last, runs, executer }` ; `executer` (seulement pour `passer`) : le passage exécute-t-il le minuteur |

Comment rejouer : `initialiser` donne l'état de départ (dernière échéance, `runs` 0) ; `passer` applique les règles du passage (`docs/execution.md`, « État et passage ») à l'état courant, ou initialise s'il n'y en a pas ; `recaler` est le traitement de l'horloge d'essai ramenée en arrière (`last` ramenée à la dernière échéance **inférieure ou égale** au nouvel instant). L'empreinte (`fingerprint`) est donnée telle quelle : son calcul, qui inclut le fuseau d'une heure locale, est fixé par la résolution (`docs/modele-resolu.md`, « Minuteurs »). Les heures locales qui n'existent pas ou existent deux fois suivent la résolution indulgente de `java.time` : décalage de la durée du saut, première occurrence.

## `services.json`

Rejoué par `tests/execution-appels.test.js`. `operations` donne des opérations résolues (forme de `modele.services[…].operations`), citées par leur nom ; les autres clés sont des listes de vecteurs :

| Liste | Entrée | Attendu | Mise en œuvre de référence |
|---|---|---|---|
| `valeurs` | `schema` (sous-ensemble normalisé), `valeur` | `conforme` (booléen) | `conformeAuSchema` (`src/primitives.js`) |
| `motifs` | `motif` | `admis` : le motif appartient au sous-ensemble sans retour arrière | `motifAdmis`, dans le noyau **et** dans `integrations/lib/contrat.js` (les deux sont rejouées) |
| `contrats` | `contrat` (document OpenAPI), ou `genere` : `{ "chaine": n }` (corps imbriqué sur n niveaux : `{ type: object, properties: { n: … } }` jusqu'à un texte) ou `{ "arbre": d }` (schémas `N0` texte, `Nk` objet à deux propriétés `a` et `b` vers `N(k-1)`, corps `$ref` vers `Nd` : 2^(d+1) − 1 schémas une fois résolu), opération `deposer` en `POST /depots` | `codes` des problèmes (dans l'ordre), `contient` (texte d'un des messages, facultatif), `operations` retenues (dans l'ordre), `auth` (facultatif : l'authentification tirée de `securitySchemes`, ou `null`) | `analyserContrat` (`integrations/lib/contrat.js`) |
| `issues` | `resultat` (`status`, `timeout`, `reseau`, `illisible` et `tropGros`, qui ne comptent que pour un `2xx`, `jeton`), `options` (`oauth2`, `renouvele`), `tentative`, `retries` | `categorie` (`succes`, `renouveler`, `transitoire`, `definitif`), `issue` (`succeeded`, `retrying`, `failed`) | `categorie`, `issue` |
| `delais` | `tentative` | `ms` avant la suivante | `delaiApres` |
| `encodages` | `texte` | `attendu` (RFC 3986), ou `erreur` (texte mal formé) | `encoder` |
| `jonctions` | `base`, `chemin` | URL | `joindre` |
| `requetes` | `operation`, `valeurs` (dans l'ordre de `with`), `fuseau` (UTC par défaut) | `attendu` `{ method, path, body }` (un nombre en texte sans exposant ni zéro de fin ; `null` d'une propriété facultative non nullable omis du corps), ou `refus` : la réaction échoue (`parametre-invalide`) ; le message n'est pas comparé | `construireRequete` |
| `simulations` | `operation`, `simulation` (facultative), `requete` `{ body }`, `tentative` | la réponse simulée `{ status, body? }` ou `{ timeout: true }` | `simuler` |
| `pointeurs` | `document`, `chemin` (RFC 6901) | `attendu`, ou `absent` | `pointeur` |
| `conversions` | `valeur`, `type` (type d'un champ d'événement) | valeur convertie ou `null` | `convertir` |
| `charges` | `corps` de la réponse, `champs` de l'événement `onSuccess`, `correspondance` facultative | charge utile | `chargeDeSucces` |
| `configuration` | `module`, `service`, `cle` facultative | nom de la variable d'environnement | `nomDeConfig` (+ `__` + clé) |

Les vecteurs de `requetes` et `charges` comparent des valeurs JSON (l'ordre des clés d'un objet ne compte pas, sauf l'ordre des paramètres dans `path`). Les messages d'erreur ne sont jamais comparés, sauf `contient` pour les contrats (propre au module `integrations`).

## `parametres.json`

Rejoué par `tests/evaluation.test.js`, et par le socle `spring-react` : `VecteursParametresTest` (expressions et filtres en mémoire, sous-ensemble traduisible) et `VecteursFiltresSqlTest` (filtres sur PostgreSQL, valeur liée). Les vecteurs de l'opérateur `setting` vivent à part, et non dans `expressions.json` et `filtres.json` : un évaluateur qui ne connaît pas encore la capacité `settings/1` rejoue ces deux fichiers sans changement, et rejoue celui-ci quand il l'acquiert (`spring-react`, étape 3 de la conception). Deux listes :

- `expressions` : la forme de `expressions.json`, plus un champ facultatif `regles` (`{ "module:nom": expression }`) : le registre des règles appelées par `rule`, chacune évaluée avec les paramètres de l'appel et le même contexte (paramètres applicatifs compris) ; une règle absente du registre fait échouer l'évaluation ;
- `filtres` : la forme de `filtres.json`, sur l'entité `Reservation` et les données de `filtres.json` (section `filtres.json` ci-dessus), avec des paramètres de module `vecteurs` (une date, un entier, un booléen, un code d'énumération) ; chaque filtre reste dans le sous-ensemble traduisible en requête (`setting` y entre, comme `currentUser`), et la traduction en requête **lie la valeur** du paramètre avant d'exécuter la requête.

Le contexte gagne une entrée `parametresApplicatifs` : `{ "module:nom": valeur }`, les valeurs courantes, les noms qualifiés comme dans le modèle résolu. Un nom absent (ou un contexte sans `parametresApplicatifs`) fait échouer l'évaluation (code `parametre-applicatif-inconnu`), jamais une valeur vide. Un argument qui n'est pas un nom écrit en clair (une `var`, deux noms, un nom vide) est refusé (`arite-operateur`). La valeur lue garde sa nature : un entier, un décimal, un booléen, une date `AAAA-MM-JJ`, un code d'énumération (texte).

## `portee.json`

Rejoué par `tests/portee.test.js` (`src/portee.js`) ; `spring-react` en rejoue déjà les ensembles `"structure"` et `"descendants"` en base (`moteur.VecteursPorteeTest` : `Magasin.descendants` par `WITH RECURSIVE`, boucles et orphelines comprises, puis le filtre des rôles réservés, `includeDescendants` vrai ou faux, sur le rattachement du vecteur) ; il rejouera le reste en mémoire et en base quand il calculera la portée ([`docs/conception-cloisonnement.md`](../../docs/conception-cloisonnement.md), décision 10 et étape 5). Trois clés :

| Clé | Contenu |
|---|---|
| `organisations` | des arbres de structures, par nom : `[{ id, parent, niveau }]`, `parent` un identifiant ou `null`, `niveau` un code de l'énumération des niveaux ou `null`. `exemple` est l'organisation fictive de la conception (section 3) : une racine `DG`, des directions et leurs services, deux sites et leurs antennes, une unité et un poste sans niveau sous `ANT-SEC-N` (profondeur 4), une orpheline (parent inexistant) et une seconde racine ; `boucle` porte une boucle de deux structures et une structure parente d'elle-même |
| `ensembles` | `organisation`, `rattachement` (identifiant de la structure de la personne, ou `null` : personne sans fiche ou fiche sans structure), `portee` (forme de `scope` : `"structure"`, `"descendants"`, `{ "level": "<code>" }`, `"all"`), `attendu` : `{ "tout": true }` (aucune restriction) ou `{ "structures": [ … ] }`, les identifiants dans l'ordre de l'organisation, comparés sans tenir compte de l'ordre |
| `appartenances` | les mêmes entrées, plus `enregistrement` (avec ses enregistrements liés imbriqués, ou un identifiant au dernier maillon), `chemin` facultatif (relations vers-un jusqu'à la structure, `["structure"]` par défaut) et `attendu` : l'enregistrement est-il dans la portée |

Comment rejouer : la portée se calcule comme le dit [`docs/execution.md`](../../docs/execution.md) (« Portée d'un rôle ») : `descendants` est la fermeture par `parent` ; `{ level }` prend la structure de rattachement si elle est de ce niveau, sinon son premier ancêtre de ce niveau, et rien s'il n'y en a pas ; les parcours s'arrêtent sur une boucle et sur un parent inconnu ; une personne sans rattachement n'a rien dans une portée restreinte ; un enregistrement dont la structure est vide (ou dont un maillon du chemin est vide) n'appartient qu'à `all`. Un vecteur « (choix) » : un code de niveau absent de l'énumération donne une portée vide (le validateur le refuse avant, `niveau-inconnu`).

## Ce que les vecteurs ne fixent pas

Ces points restent ouverts dans la spécification ; les vecteurs les évitent pour ne pas les trancher en douce.

- **Arrondi binaire.** Les applications calculent en décimal exact. Les vecteurs n'emploient que des nombres dont le résultat est le même en décimal exact et en nombres binaires (`0.5`, `0.25`, `2.5`…) : pas de `0.1 + 0.2`. L'évaluateur de référence calcule quand même en décimal exact (`0.1 + 0.2` y vaut `0.3`), ce que vérifie `tests/evaluation.test.js`.
- **Quotient sans fin.** La précision de `1 / 3` n'est pas fixée ; les divisions des vecteurs tombent juste.
- **Ordre des textes au-delà de l'ASCII de même casse.** Un seul vecteur (marqué « choix ») fixe l'ordre des points de code ; les filtres ne comparent que des textes dont l'ordre ne dépend pas de la collation de la base.
- **Texte vide ou valeur vide.** Une base peut ranger `""` comme `null`. Aucun filtre ne distingue les deux : `""` n'apparaît que là où il se comporte comme `null` (`!!`).
- **Écriture d'un instant calculé.** `now` rend un instant ; les vecteurs ne le comparent qu'à d'autres instants (`==`, `<`…), jamais à une chaîne attendue. Seule l'écriture d'une date (`today` : `AAAA-MM-JJ`) est fixée.
- **Heure locale ambiguë.** Aucune date-heure sans décalage ne tombe dans un changement d'heure.
- **Règles nommées dans un filtre.** `rule` fait partie du sous-ensemble traduisible, mais demande un registre de règles : pas de cas ici.
