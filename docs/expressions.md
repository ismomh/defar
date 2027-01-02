# Sémantique des expressions

Les expressions du modèle (contraintes, règles, gardes, conditions d'étape, attributs calculés, filtres, valeurs par défaut) sont écrites en JSON Logic, limité aux opérateurs de `src/operateurs.js`. Ce document fixe leur sens, pour que toutes les mises en œuvre donnent le même résultat :

- l'évaluateur de référence de la fabrique (`src/evaluation.js`), utilisé par les maquettes, l'essai d'une règle et les tests ;
- l'évaluateur embarqué dans chaque application fabriquée (un par cible) ;
- la traduction des filtres en requêtes.

Les **vecteurs de conformité** de `tests/vecteurs/` (expression, données, résultat attendu) sont rejoués par chaque mise en œuvre : une cible n'est conforme que si elle les passe tous.

## Valeurs

| Type du modèle | Valeur dans une expression |
|---|---|
| `text`, `email`, `phone`, `url` | chaîne |
| `integer`, `decimal`, `amount` | nombre (décimal exact dans les applications ; l'évaluateur de référence utilise les nombres JavaScript) |
| `boolean` | booléen |
| `date` | chaîne `AAAA-MM-JJ` |
| `datetime` | instant ISO 8601 ramené en UTC (`2027-01-11T09:00:00Z`) |
| `time` | chaîne `HH:MM:SS` |
| `enum` | code (chaîne) |
| `reference`, relation vers un enregistrement | enregistrement (objet), ou `null` |
| relation vers plusieurs enregistrements | liste d'enregistrements |
| `file`, `image` | objet `{ id, name, size, contentType }`, ou `null` |

**Nature d'une chaîne.** Quand le modèle ne donne pas le type d'une valeur (littéral d'une expression, paramètre, charge utile, vecteur), sa nature se lit à sa forme : `AAAA-MM-JJ` d'un jour qui existe est une date ; `AAAA-MM-JJTHH:MM`, avec ou sans secondes et fraction de seconde, avec ou sans décalage (`Z`, `+01:00`, `+0100`), est un instant (sans décalage, il est lu dans le fuseau de l'application) ; `HH:MM` ou `HH:MM:SS` (fraction de seconde admise) est une heure ; tout le reste est un texte. Deux heures ou deux instants se comparent par leur valeur : `"14:00"` égale `"14:00:00"`. Dans une requête, la nature vient du type de la colonne.

## Variables

- `{ "var": "participants" }` lit un attribut ou une relation de l'enregistrement courant ; `{ "var": "salle.capacite" }` traverse une relation. Si une étape du chemin vaut `null`, le résultat est `null`. `{ "var": "" }` est l'enregistrement courant.
- Les paramètres d'une règle sont des variables de son expression ; un paramètre masque un attribut de même nom.
- Dans `map`, `filter`, `all`, `none`, `some`, `var` lit l'élément courant ; dans `reduce`, `current` et `accumulator`.
- Dans la condition d'un abonnement, les variables sont les champs de la charge utile de l'événement.

## Écarts assumés avec JSON Logic

JSON Logic hérite des conversions implicites de JavaScript ; elles sont refusées ici, pour qu'une expression ait le même sens en mémoire, en Java et en SQL.

1. **Égalité sans conversion.** `==` et `===` sont identiques, comme `!=` et `!==`. `1 == "1"` est faux. Deux nombres sont égaux s'ils ont la même valeur (`2 == 2.0`). Deux enregistrements sont égaux s'ils ont le même identifiant ; un enregistrement est égal à une chaîne qui est son identifiant. `null == null` est vrai ; `null == x` est faux pour tout autre `x`.
2. **Comparaisons et `null`.** `<`, `<=`, `>`, `>=` (y compris la forme à trois arguments `{ "<=": [a, x, b] }`) sont fausses dès qu'un opérande vaut `null`, ou si les opérandes ne sont pas de même nature (deux nombres, deux dates, deux instants, deux heures, deux chaînes).
3. **Arithmétique et `null`.** `+`, `-`, `*`, `/`, `%`, `min`, `max` rendent `null` si un opérande vaut `null`. Une division par zéro rend `null`.
4. **Vérité.** Pour `if`, `?:`, `and`, `or`, `!`, `!!` : sont faux `null`, `false`, `0`, `""` et `[]` ; tout le reste est vrai (comme JSON Logic).
5. **Sous-chaîne sans tenir compte de la casse.** `{ "in": ["comité", texte] }` est vrai si `texte` contient « comité », « Comité » ou « COMITÉ » ; les accents comptent (« comite » n'y est pas). C'est vrai partout, pas seulement dans un filtre : une même expression donne le même résultat en mémoire et en base.

Le reste suit JSON Logic : `and` et `or` rendent le premier opérande décisif, `in` teste l'appartenance à une liste ou la présence d'une sous-chaîne (écart 5 pour la casse), `cat` concatène (`null` compte pour une chaîne vide), `substr` accepte des indices négatifs (rang et longueur sont des nombres entiers, sinon erreur ; ils comptent des caractères, au sens des points de code Unicode), `missing` et `missing_some` rendent les noms des variables absentes (`null` ou chaîne vide), `merge` aplatit, `log` rend son argument.

## Opérateurs de la plateforme

| Opérateur | Arguments | Résultat |
|---|---|---|
| `today` | — | Date du jour dans le fuseau de l'application |
| `now` | — | Instant courant, écrit en UTC à la milliseconde (`2027-01-11T09:00:00.000Z`) |
| `hoursBetween` | deux instants | Nombre d'heures, décimal, du premier au second (négatif si le second précède) ; `null` si un argument vaut `null` |
| `daysBetween` | deux dates ou instants | Nombre de jours calendaires du premier au second, dans le fuseau de l'application ; `null` si un argument vaut `null` |
| `currentUser` | — | Enregistrement de l'entité des utilisateurs (`auth.userEntity` du manifeste) lié à l'utilisateur connecté, ou `null` |
| `hasRole` | nom d'un rôle du module | Vrai si l'utilisateur connecté a ce rôle |
| `workingDays` | deux dates, et une liste de jours fériés facultative | Nombre de jours du lundi au vendredi, les deux dates comprises, moins les jours fériés de la liste ; `null` si une date vaut `null` ou si la seconde précède la première |
| `startOf`, `endOf` | `"year"` ou `"month"`, une date ou un instant | Premier, dernier jour de l'année ou du mois de cette date |
| `datePart` | `"year"` ou `"month"`, une date ou un instant | L'année, ou le mois de 1 à 12 |
| `unique` | une liste | Vrai si aucune valeur renseignée n'y paraît deux fois |
| `normalize` | un texte | Le texte en minuscules, sans accents ni espaces en trop, pour comparer deux saisies |
| `measure` | une mesure, un objet, une condition facultative | Ce que valent ensemble les enregistrements d'un objet (« Mesurer d'autres enregistrements », ci-dessous) |
| `self` | un chemin écrit en clair | Dans la condition d'une mesure, le membre de l'enregistrement jugé |

L'horloge (`today`, `now`) est celle de l'application ; en mode essai elle peut être figée, ce qui rend les scénarios reproductibles.

## Mesurer d'autres enregistrements

`{ "measure": ["count", "Reservation", condition] }` rend une valeur prise dans les enregistrements d'un objet, celui de la règle ou un autre.

- **Mesure** : `count`, le nombre ; `sum:champ`, la somme ; `min:champ` et `max:champ`, la plus petite et la plus grande valeur ; `list:champ`, les valeurs renseignées. Le champ peut traverser des relations vers un seul enregistrement (`sum:salle.capacite`). Sur aucun enregistrement, `count` et `sum` valent `0`, `min` et `max` valent `null`, `list` est vide.
- **Objet** : une entité du module, ou exportée par une dépendance déclarée, écrite en clair.
- **Condition** : `var` y lit l'enregistrement parcouru (et `id` son identifiant), `self` l'enregistrement jugé. « Une autre réservation du même véhicule » s'écrit `{ "and": [{ "!=": [{ "var": "id" }, { "self": "id" }] }, { "==": [{ "var": "vehicule" }, { "self": "vehicule" }] }] }`. Une mesure n'en contient pas une autre.
- **Portée** : tous les enregistrements non supprimés, quels que soient les droits de la personne ; un contrôle doit voir ce qu'elle ne voit pas. La mesure ne rend qu'une valeur, mais une valeur affichée peut en dire plus que ses droits : on ne montre pas à tous un calcul sur des données réservées.
- **Où** : validations, conditions, calculs. Jamais dans un filtre.

Une application qui emploie l'un de ces huit mots requiert la capacité d'exécution `expressions/2` ; `dotnet-react`, en pause, la refuse. Vecteurs : `tests/vecteurs/mesures.json`.

## Dans une action

Dans une action en phrases ([`metamodele.md`](metamodele.md), « Actions en phrases »), une expression lit jusqu'à trois fiches :

- `{ "var": "categorie" }` : la fiche que l'étape cherche ou modifie. À la création, et dans un `check` avec `if`, il n'y en a pas : `var` y est refusé ;
- `{ "self": "total" }` : la **fiche de départ**, où que `self` soit écrit, condition d'une mesure comprise ;
- `{ "found": "ligne" }` : une fiche trouvée par une étape précédente, ou un de ses champs (`{ "found": "ligne.disponible" }`). Ce mot n'existe que dans une action.

L'argument de `self` et de `found` est un nom écrit en clair. Les trois lisent l'état du moment : une étape voit ce que les précédentes ont écrit. Une **valeur vide ne correspond à rien** : dans la condition d'une recherche, une comparaison dont `self` ou `found` est vide est fausse, même sous une négation. Chercher l'engagement d'une demande vide ne trouve donc pas les engagements sans demande. Cette condition reste un filtre traduisible en requête ; `currentUser` et `hasRole` sont refusés partout dans une action.

Vecteurs : `tests/vecteurs/actions.json` (capacité d'exécution `actions/1`).

## Règles nommées

`{ "rule": "capaciteMax" }` ou `{ "rule": ["rh-socle:estResponsable", { "agent": { "var": "demandeur" } }] }` évalue la règle sur l'enregistrement courant, avec les paramètres donnés (eux-mêmes des expressions), et rend son résultat. Une règle « à implémenter » appelle son implémentation ; s'il n'y en a pas, l'évaluation échoue (erreur `not-implemented`), sauf en mode essai où le comportement par défaut de son usage s'applique (voir `docs/execution.md`, « Parties à implémenter »).

## Paramètres applicatifs

`{ "setting": "conges:seuilValidationDrh" }` rend la valeur courante du paramètre applicatif nommé ([`metamodele.md`](metamodele.md), « Paramètres applicatifs »), lue dans l'entrée `parametresApplicatifs` du contexte (`{ "module:nom": valeur }`) ; le modèle résolu qualifie toujours le nom. L'argument est un nom **écrit en clair** : une `var`, deux noms ou un texte vide sont refusés (`arite-operateur`). Un nom absent du contexte (ou un contexte sans paramètres applicatifs) fait échouer l'évaluation (`parametre-applicatif-inconnu`), jamais une valeur vide. La valeur garde la nature de son type : nombre (`integer`, `decimal`, `amount`), booléen, date `AAAA-MM-JJ`, code d'énumération (texte). Elle est lue au moment de l'évaluation : un changement a un effet immédiat. C'est un opérateur spécial, comme `rule` ; il peut être passé en paramètre d'une règle (`{ "rule": ["plusDeJoursQue", { "seuil": { "setting": "seuilValidationDrh" } }] }`). Vecteurs : `tests/vecteurs/parametres.json`.

## Erreurs d'évaluation

Une expression qui ne peut pas être évaluée lève une erreur au message en français, qui porte un **code** et
désigne l'opérateur fautif. Les trois mises en œuvre (référence, `spring-react`, `dotnet-react`) emploient les
mêmes codes : `operateur-inconnu`, `arite-operateur` (nombre d'opérandes), `type-operande` (opérande d'un type
inattendu), `variable-invalide` (nom de variable qui n'est ni un texte ni un rang entier positif ou nul),
`depassement` (nombre hors de la portée de la cible), `regle-sans-registre` (appel de règle sans registre),
`regle-en-echec` (règle dont l'évaluation a échoué ; ou le code de l'erreur de la règle, `not-implemented` par
exemple), `contexte-invalide` (fuseau de l'application inconnu), `parametre-applicatif-inconnu` (paramètre
applicatif absent du contexte). Ni les vecteurs (`tests/vecteurs/README.md`,
« Erreur attendue ») ni le contrat d'API ne comparent ces codes : ils servent aux journaux et aux diagnostics,
et une cible peut refuser une expression plus tôt (à la validation, à la traduction en requête).

## Sous-ensemble traduisible en requête

Un filtre (règle d'usage `filter`, filtre d'un rôle, filtre d'un écran, paramètre `filter` de l'API) doit pouvoir s'exécuter dans la base de données. Il se limite à :

- `var` vers un attribut, ou à travers des relations vers **un** enregistrement (`salle.type.code`) ;
- les littéraux, `today`, `now`, `currentUser`, `hasRole`, `setting` (évalués avant la requête : la valeur d'un paramètre applicatif est liée à la requête) ;
- `==`, `!=`, `<`, `<=`, `>`, `>=` (dont la forme à trois arguments) ;
- `in` : appartenance d'une variable à une liste littérale, ou sous-chaîne dans une variable texte (sans tenir compte de la casse, comme en mémoire : écart 5) ;
- `and`, `or`, `!` ;
- `startOf`, `endOf`, `datePart`, quand la date ne lit pas l'enregistrement (`{ "startOf": ["month", { "today": [] }] }`) : calculés avant la requête ;
- `daysBetween`, dont chaque date est un champ ou une valeur connue avant la requête (`{ ">=": [{ "daysBetween": [{ "var": "dateRetour" }, { "today": [] }] }, 15] }`, « quinze jours après la date de retour ») : la base compte les jours calendaires, dans le fuseau de l'application. Les jours ouvrés restent hors des filtres (`docs/conception-delais-et-destinataires.md`) ;
- `!!` sur une variable : « est renseigné », au sens de la vérité (écart 4) : une valeur vide, `false`, `0` et `""` ne le sont pas, en base comme en mémoire ;
- `rule` vers une règle `filter` ou `condition` elle-même traduisible (elle est développée sur place), ou une règle « à implémenter » **d'usage `filter`** (son implémentation fournit le prédicat) ; un appel (`rule` + `with`) se suit jusqu'à la règle appelée.

Tout autre opérateur dans un filtre du modèle est une erreur du validateur (`filtre-non-traduisible`, `src/validateur-filtres.js`), comme un chemin qui traverse une relation vers plusieurs enregistrements, y compris par le paramètre `field` de `currentUser`. Un attribut calculé est refusé dans le filtre d'un rôle et dans celui d'un minuteur, qui s'exécutent en base ; le filtre d'une liste le lit en mémoire (`docs/cibles/spring-react.md`). L'égalité avec `null` se traduit par « est vide » ; les comparaisons gardent le sens ci-dessus (fausses sur une valeur vide).

Le paramètre `filter` d'une liste ou d'un agrégat (que le validateur ne voit pas) subit le même contrôle, **syntaxique**, à l'exécution : un opérateur hors de cette liste (`===` et `!==` comptent comme `==` et `!=`), **même dans une sous-expression qui ne lit pas l'enregistrement** (`{"+": [1]}`, `{"map": [[1], {"var": ""}]}`), ou admis sous une forme non traduisible (`var` vide ou avec une valeur par défaut, `in` vers autre chose qu'une liste littérale ou une variable, `hasRole` sur un rôle calculé) est refusé (`400`, le message nomme l'opérateur). Les paramètres d'un appel `rule` sont contrôlés de même. Ce contrôle vient après ceux des attributs cités (inconnu `400`, illisible `403`). Viennent ensuite les règles appelées, de proche en proche (à travers les règles à expression et les appels) : une règle inconnue (`400`, « filtre : la règle « r » a échoué : règle inconnue : r ») ou à implémenter d'un autre usage que `filter` — validation, condition, approbateurs… : elle ne donne pas de prédicat — (`400`, « filtre : la règle « r » est à implémenter et n'est pas un filtre : elle ne peut pas servir dans le filtre d'une liste », `r` étant la règle à implémenter atteinte) est refusée avant toute lecture. C'est par ce paramètre que le calendrier appelle sa règle (`contrat-api.md`, « Calendrier ») : une adresse forgée ne doit jamais rendre `500`.

Un même filtre doit sélectionner les mêmes enregistrements qu'il soit évalué en mémoire ou traduit : les vecteurs `tests/vecteurs/filtres.json` le vérifient sur chaque cible.
