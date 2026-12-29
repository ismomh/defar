# Composer des règles avancées sans code

Conception du 28 décembre 2026, demandée par Ismaël (« analyse et propose-moi une manière de composer des règles avancées, va le plus possible »). **Validée par lui le même jour, 23 h 51 UTC : « Tout, avec les mots nouveaux »** (DA-46), sur la maquette [UX-RG](design/maquettes/UX-RG/README.md).

## 1. Constat

- La « phrase guidée » du studio dit un champ, « est » ou « n'est pas », une valeur : 13 des 99 règles à expression des projets d'exemple. Les autres ne se modifiaient que par l'assistant.
- Le langage du modèle sait pourtant déjà beaucoup : groupes, calculs, dates, lignes liées, appels de règles.
- Onze parties des exemples attendent un développeur. Sept se disent avec huit mots de plus (section 6).
- Rien ne montrait ce que donne une règle avant de jouer un scénario.

## 2. Principes

1. **L'écran est une autre façon d'écrire la même expression.** Rien de nouveau n'entre dans le modèle : ni arbre, ni disposition. Ce que les blocs ne savent pas dire reste tel quel, montré comme tel, et rien ne s'en perd (`tests/composeur-regle.test.js` relit et réécrit à l'identique toutes les expressions des exemples).
2. **Jamais de formule ni de JSON.** Des lignes, des mots, et la même phrase que partout ailleurs dans le studio.
3. **On voit le résultat en composant**, sur le jeu d'essai, avec le vrai moteur de référence.
4. **Rien n'est écrit avant « Enregistrer »** : une seule opération typée (`modifierRegle`, `modifierAttribut`, `ajouterContrainte` ou `modifierContrainte`), qui s'annule comme une autre.

## 3. Le composeur

`src/studio/composeur-regle.js`, pur, partagé par le serveur et la page : expression vers blocs, blocs vers expression.

- **Une ligne** compare une valeur à une autre. Le champ choisi règle les comparaisons offertes et la valeur attendue : une liste donne ses valeurs, une date un calendrier.
- **Un groupe** : toutes les lignes, une seule, ou aucune.
- **« Quand A est renseigné, alors… »** remplace « A est vide ou… ».
- **Les lignes liées** : au moins une, toutes, aucune ; leur nombre, leur somme, la plus petite ou la plus grande valeur.
- **Une valeur** peut être un champ, une valeur fixe, la date du jour, un paramètre, un calcul, un écart de dates, une règle, un tableau de décision.
- **Au clavier** : « total dépasse 1 000 000 » s'écrit d'un trait et se range en blocs.

Un filtre se joue dans la base : ni calcul, ni lignes liées n'y sont offerts, et la page le dit si l'expression en porte.

Une règle à composer naît avec une expression neutre (`{ "==": [1, 1] }`, ou `{ "+": [0] }` pour un calcul), dite « pas encore composée » : le modèle reste valide à chaque étape.

## 4. L'essai

`src/studio/essai-regle.js`, routes `GET /api/regles/vocabulaire`, `POST /api/regles/essai` et `POST /api/regles/scenario`. Elles n'écrivent rien.

- **Un verdict par enregistrement** du jeu d'essai (200 au plus), et un signalement quand tous disent la même chose : rien ne montre alors que la règle sert.
- **Ligne par ligne**, pour l'enregistrement choisi : vraie ou fausse, et ce que vaut chaque champ.
- **« Et si… »** : on change une valeur, la réponse suit. La page donne aussi le plus petit changement qui la ferait basculer.
- **Selon la personne**, quand la règle en dépend.
- **« En faire un scénario »** : la création du même enregistrement est jouée dans un moteur neuf, et l'étape obtenue devient un scénario, refus compris.

Une ligne inachevée ne compte pas encore ; les autres s'essaient quand même.

## 5. Le tableau de décision

`src/studio/tableau-decision.js`. Des colonnes, des cas lus de haut en bas, le premier qui convient l'emporte. Il s'écrit en `if`, et tout `if` de cette forme se relit en tableau.

La page relit le tableau en essayant une valeur par intervalle de chaque colonne : **cas sans réponse** (ajoutés d'un geste) et **cas qui ne servent jamais** (montés d'un geste). Au-delà d'une taille, elle dit qu'elle ne le relit pas.

## 6. Huit mots de plus dans le langage

Validés par Ismaël et réalisés le 29 décembre 2026 dans le moteur de référence, `spring-react` et le composeur. Sens exact : [`expressions.md`](expressions.md).

| Mot | Ce qu'il dit |
|---|---|
| `measure` | nombre, somme, plus petite, plus grande valeur ou liste, prises dans les enregistrements d'un objet qui remplissent une condition |
| `self` | l'enregistrement jugé, vu depuis la condition de `measure` |
| `workingDays` | jours ouvrés entre deux dates, fériés déduits |
| `startOf`, `endOf` | premier et dernier jour du mois ou de l'année d'une date |
| `datePart` | année ou mois d'une date |
| `unique` | vrai si une liste n'a pas de doublon |
| `normalize` | texte sans majuscules, accents ni espaces en trop |

`measure` lit d'autres enregistrements : un contrôle qui s'en sert prend le verrou des contrôles simultanés (`docs/cibles/spring-react.md`). Il reste refusé dans un filtre.

**Dans le composeur.** « Que comparer ? » offre « Le nombre d'autres réservations », « La somme de… des… », le plus petit, le plus grand. Sur l'objet même de la règle, la ligne « Ce n'est pas la fiche jugée elle-même » est posée d'office. Dans la condition, un champ est celui des autres fiches, « … de la fiche jugée » celui qu'on juge ; au clavier, « véhicule est le même » suffit. Les jours ouvrés offrent de retirer les jours fériés d'un objet du projet ; « Sans doublon… » s'ajoute sur les lignes liées. À l'essai, une valeur changée par « Et si… » se voit aussi depuis les autres fiches.

**Preuves.** `tests/vecteurs/mesures.json` rejoué par les deux moteurs ; projet fictif `examples/epreuve-regles` (« Véhicules de service ») fabriqué en CI sur les cibles `reference` et `spring-react` ; `MesuresALEssaiTest` (écritures simultanées) ; `clients/studio/e2e/composer-mots.spec.ts`. Les autres exemples gardent leurs parties codées à la main : elles éprouvent l'atelier du code.

## 7. Hors du champ

Une réaction qui écrit plusieurs enregistrements : conception à part. Quatre des onze parties codées restent à développer.
