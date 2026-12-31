# Ajouter une durée à une date

> **Statut :** proposée le 31 décembre 2026, limite 1 du rapport du même jour. **À valider par Ismaël.** Aucun code n'est écrit.

## 1. Le besoin

Un plan d'entretien porte une période, et la date de son dernier passage. La prochaine échéance s'en déduit, mais le modèle ne sait pas la calculer : quelqu'un la saisit à la main. C'est le même manque pour une fin de garantie, une relance ou une expiration.

Le langage sait mesurer l'écart entre deux dates (`daysBetween`, `workingDays`) et trouver le début ou la fin d'un mois. Il ne sait pas décaler une date. [`conception-parametres.md`](conception-parametres.md), section 16, avait renvoyé ce point « à proposer à part ».

Un défaut voisin est traité ici : `{ "+": [date, 7] }` passe le contrôle du projet, puis échoue à chaque calcul (« + » attend des nombres).

**Résultat attendu :** un plan de 90 jours, passé le 4 janvier 2027, reçoit seul l'échéance du 4 avril 2027.

## 2. Ce que l'on écrit

```json
{ "dateAdd": ["day", { "var": "dernierPassage" }, { "var": "periode" }] }
```

L'unité, la date, le nombre ; et, pour les jours ouvrés, une liste de jours fériés facultative. L'unité vient en premier, comme dans `startOf` et `endOf`.

| Unité | Exemple | Résultat |
|---|---|---|
| `day` | 4 janvier 2027 + 90 | 4 avril 2027 |
| `workingDay` | vendredi 8 janvier 2027 + 1 | lundi 11 janvier 2027 |
| `month` | 31 janvier 2027 + 1 | 28 février 2027 |
| `year` | 29 février 2028 + 1 | 28 février 2029 |

## 3. Décisions

| N° | Décision | Raison |
|---|---|---|
| T1 | **Un seul mot, `dateAdd`**, avec quatre unités écrites en clair. | Une seule idée à apprendre, et l'outillage vérifie l'unité, comme pour `startOf`. |
| T2 | **Le résultat est toujours une date.** Un instant compte pour sa date dans le fuseau de l'application. | C'est déjà la règle de `startOf`. Ajouter des heures à un instant est un autre besoin, que rien ne demande aujourd'hui. |
| T3 | **Fin de mois : le dernier jour qui existe.** 31 janvier plus un mois donne le 28 ou le 29 février. | C'est l'usage des échéances, et ce que font Java et PostgreSQL. Conséquence à connaître : deux ajouts d'un mois ne valent pas toujours un ajout de deux mois (28 mars, contre 31 mars). |
| T4 | **Jours ouvrés : du lundi au vendredi, moins les fériés donnés.** Le jour de départ ne compte pas. Ajouter 0 rend la date telle quelle, même un samedi. | Même définition que `workingDays`, pour que les deux mots se répondent. |
| T5 | **Le nombre est un entier, négatif admis.** Il vient d'une valeur fixe, d'un champ, d'un réglage ou d'un calcul. Un nombre à virgule écrit en clair, ou lu dans un champ décimal, est refusé au contrôle du projet. | « 1,5 mois » n'a pas de sens sûr. Le dire au moment de la conception évite l'échec en service. Un calcul dont le contrôle ne peut pas juger le résultat échoue comme aujourd'hui (`type-operande`). |
| T6 | **Une date ou un nombre vide donne un résultat vide.** | Règle générale des calculs. Un plan sans dernier passage n'a pas d'échéance. |
| T7 | **Le résultat reste entre l'an 1 et l'an 9999 ; au-delà, il est vide.** | Une valeur absurde dans un champ ne doit pas empêcher d'ouvrir la liste qui l'affiche. |
| T8 | **Admis partout où un calcul l'est** : champ calculé, valeur écrite par une transition ou une réaction, contrôle, condition, valeur par défaut. | Le mot est évalué par le même moteur que les autres. |
| T9 | **Dans un filtre, seulement si rien n'y dépend de l'enregistrement** : « échéance avant aujourd'hui plus 30 jours » est admis, « dernier passage plus période avant aujourd'hui » est refusé. Le refus propose de filtrer sur un champ calculé. | C'est la règle de `startOf`. La valeur est calculée avant la requête, et la base garde ses index. Le champ calculé répond à l'autre cas, dans la limite connue de 10 000 lignes. |
| T10 | **Une nouvelle capacité d'exécution, `expressions/3`**, exigée seulement si le modèle emploie `dateAdd`. | Un socle plus ancien refuse de démarrer au lieu de mal calculer. Un projet qui n'emploie pas le mot garde le même modèle résolu, à l'octet près. |
| T11 | **Une date dans `+`, `-`, `*`, `/` ou `%` devient une erreur du contrôle** (`date-dans-un-calcul`), avec le mot à employer à la place. | Ce calcul échoue toujours dès que la date est remplie. |
| T12 | **Dans le composeur**, « Une date plus une durée… » s'ajoute aux calculs : une date, un nombre, une unité. Au clavier, « aujourd'hui + 30 jours ». La phrase se lit « dernier passage plus période, en jours ». | La ligne reprend la forme de « Le nombre de jours entre deux dates ». Je propose une capture dans la demande de fusion plutôt qu'une maquette. |

## 4. Une exception à signaler

T11 change le verdict d'un projet existant, s'il en est un qui écrit une date dans un calcul : il deviendrait non valide. Mesuré sur les dix projets de `examples/` : 31 calculs, aucun avec une date. Un tel projet n'a pu fonctionner que si la date y était toujours vide.

## 5. Solutions écartées

| Piste | Raison de l'écarter |
|---|---|
| Admettre `+` entre une date et un nombre | L'unité ne se voit pas, et le même signe aurait deux sens. |
| Quatre mots (`addDays`, `addWorkingDays`, `addMonths`, `addYears`) | Quatre règles de fin de mois et de valeur vide à expliquer au lieu d'une. |
| Une durée ISO (`P3M`) | Illisible pour l'analyste, et le nombre ne pourrait pas venir d'un champ. |
| Traduire tout `dateAdd` en SQL dès maintenant | Possible pour les jours, les mois et les années, difficile pour les jours ouvrés avec fériés. À reprendre si un projet dépasse les 10 000 lignes. |
| 31 janvier plus un mois donne le 3 mars | C'est le calcul de certains tableurs ; personne n'attend une échéance de mars pour février. |

## 6. Étapes

1. Le mot dans le moteur de référence et le contrôle du projet, avec `date-dans-un-calcul`, les vecteurs et la documentation.
2. `spring-react`, sur les mêmes vecteurs.
3. Le composeur, sa phrase et la saisie au clavier.
4. L'exemple : un prochain entretien calculé dans `examples/epreuve-regles` (« Véhicules de service »), avec de nouveaux scénarios. Les scénarios existants ne changent pas.

Ces étapes tiennent dans une seule demande de fusion. `dotnet-react`, en pause, refusera la capacité.

## 7. Preuves prévues

- `tests/vecteurs/dates.json`, joué par les deux moteurs : 4 janvier + 90 jours, fins de mois, année bissextile, nombre négatif, zéro, départ un samedi, fériés, valeurs vides, bornes, instant près de minuit dans un fuseau décalé.
- Contrôle du projet : unité inconnue, nombre à virgule, champ décimal, date dans un calcul, filtre qui lit l'enregistrement.
- Un filtre « dans les 30 jours » donne la même liste en mémoire et en base.
- Un scénario : un véhicule passé le 4 janvier 2027, période de 90 jours, échéance au 4 avril ; la période passe à 30 jours par un réglage, l'échéance suit.
- Le composeur relit et réécrit l'expression à l'identique ; écran regardé et capture jointe.
- Les modèles résolus des dix projets d'exemple sont identiques avant et après l'étape 1.
