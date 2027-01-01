# Un moteur de calcul

> **Statut :** proposée le 1er janvier 2027. **À valider par Ismaël.** Aucun code n'est écrit.
> Première des six capacités de [`analyse-capacites-generales.md`](analyse-capacites-generales.md). Elle remplace la conception « Ajouter une durée à une date » du 31 décembre 2026, qui en devient une ligne.

## 1. Le besoin

Une application de gestion déduit sans cesse : une échéance, une pénalité, un reste à payer, un taux, une référence en toutes lettres. L'analyste doit pouvoir dire ce calcul une fois, avec des mots de métier, et le retrouver juste partout : à l'écran, dans une règle, un délai, un document, un tri.

**Résultats attendus**, avec des exemples de familles différentes :

| Besoin | Aujourd'hui |
|---|---|
| Échéance = dernier passage + 90 jours (4 janvier 2027, donc 4 avril 2027) | impossible |
| Pénalité = montant × 2 % par mois de retard, arrondie au franc | impossible : rien n'arrondit |
| Fin de trimestre, jour de la semaine | impossible : mois et année seulement |
| Réunion de 9 h 00, durée 30 minutes, donc fin à 9 h 30 | impossible |
| Note moyenne des évaluations d'un fournisseur | impossible en une mesure |
| « Total : 1 250 000 F » dans un libellé | donne « 1250000 » |
| « La remise du client, ou à défaut 5 % » | faux si la remise vaut 0 : le calcul prend 5 |

## 2. Ce qui existe

Un langage fermé d'une cinquantaine de mots, calculé en décimal exact par les deux moteurs sur des cas communs, et un composeur par blocs. Ce socle est sain : **on le prolonge, on ne le remplace pas.**

Quatre manques généraux, constatés dans le code :

1. **Les calculs ne connaissent pas leur nature.** « Date + 7 » passe le contrôle du projet, puis échoue à chaque lecture. Seule la comparaison avec un réglage est vérifiée, et dans les cas simples.
2. **La bibliothèque a grandi mot par mot.** Ajouter `workingDays` a touché huit fichiers de code et quatre pages de référence. D'où des trous que rien ne justifie : `startOf` sait le mois, pas le trimestre.
3. **Le calcul n'est pas admis partout.** Un délai d'étape est une durée écrite en dur.
4. **Un champ calculé n'est jamais gardé.** Il est refait à chaque lecture. Trier ou filtrer dessus se fait en mémoire, et l'application refuse au-delà de 10 000 enregistrements.

Mesure sur les dix projets d'exemple : 65 champs calculés, 31 opérations arithmétiques, et six parties encore confiées à un développeur. Trois sont des calculs de jours ouvrés ou de sommes, que le langage sait déjà dire depuis le 29 décembre. Les trois autres (un droit, deux réactions qui écrivent) ne relèvent pas du calcul.

## 3. Les décisions

### Le cadre

| N° | Décision | Raison |
|---|---|---|
| M1 | **Un seul registre des fonctions.** Chacune y déclare une fois son nom, sa famille, la nature de ses entrées et de son résultat, ce qu'elle rend sur une valeur vide, si la base sait la faire, sa phrase en français et un exemple. Le contrôle, le composeur, l'aide de l'assistant et la documentation en sont tirés. | Ajouter une fonction revient à remplir une fiche, à écrire son calcul dans chaque moteur et ses cas de preuve. Un oubli devient un test rouge. |
| M2 | **Tout calcul a une nature** : nombre, date, instant, heure, durée, texte, oui ou non, valeur d'une liste, fiche, liste. Elle se déduit du modèle, sans rien demander à l'analyste. | C'est ce qui permet de refuser « date + 7 » avant l'usage, et de ne proposer que ce qui convient. |
| M3 | **Une erreur certaine est refusée, un doute ne bloque pas.** « + » entre une date et un nombre est refusé, avec la fonction à employer. Ce que le contrôle ne sait pas juger passe comme aujourd'hui. | Pas de faux refus sur un projet qui marche. |
| M4 | **La liste reste fermée** : ni boucle libre, ni code. Le calcul qui n'y entre pas reste une partie à faire écrire. | La charte : le modèle est lisible, son comportement est le même sur toute cible. |
| M5 | **Un calcul qui sert plusieurs fois a un nom.** C'est la règle de calcul qui existe déjà, avec ses paramètres, et un module du catalogue peut en fournir. | Aucune notion nouvelle : « pénalité de retard » s'écrit une fois. |

### La bibliothèque

| N° | Décision | Raison |
|---|---|---|
| M6 | **Cinq familles complétées d'un coup**, selon la table de la section 4. | Une famille cohérente s'apprend une fois. Des trous se découvrent un par un. |
| M7 | **Une valeur vide donne un résultat vide**, sauf pour les fonctions faites pour elle : « ou à défaut » prend la première valeur renseignée, **et zéro est une valeur renseignée**. | Règle actuelle, gardée. Le détour employé aujourd'hui (« ou ») saute le zéro. |
| M8 | **Arrondir se dit toujours**, avec le nombre de décimales et le sens : au plus proche, au-dessus ou au-dessous. À égale distance, on s'éloigne de zéro. | C'est déjà la règle des moyennes dans les tableaux. Un arrondi silencieux fausse une somme. |
| M9 | **Un résultat impossible est vide, pas une panne** : division par zéro, date après l'an 9999. Une erreur de nature, elle, est refusée au contrôle. | Une valeur absurde dans une fiche ne doit pas empêcher d'ouvrir la liste. |
| M10 | **Dates : le dernier jour qui existe.** 31 janvier plus un mois donne le 28 ou le 29 février. Les jours ouvrés vont du lundi au vendredi, moins les fériés donnés. Le nombre est entier, négatif admis, et peut venir d'un champ, d'un réglage ou d'un calcul. | L'usage des échéances, et la définition déjà prise pour compter les jours ouvrés. |
| M11 | **Écrire une valeur en texte suit la langue et la monnaie de l'application.** Une valeur collée sans cela s'écrit comme aujourd'hui. | Les libellés des projets actuels ne bougent pas. |

### Où et quand

| N° | Décision | Raison |
|---|---|---|
| M12 | **Le même calcul, partout où le modèle attend une valeur.** Le délai d'une étape suivra avec les valeurs réglables (capacité D). | Une seule façon de dire, une seule à apprendre. Un délai pose en plus la question du moment de lecture, traitée là-bas. |
| M13 | **Un champ calculé peut être gardé** (`stored`). Il est refait quand une valeur de la fiche ou de ses lignes change, et se trie, se filtre et s'additionne en base, sans la limite des 10 000. | Le mode actuel reste le défaut. |
| M14 | **N'est gardé que ce qui dépend de la fiche et de ses propres lignes.** Un calcul qui lit la date du jour, la personne, un réglage ou une autre fiche est refusé comme valeur gardée, et le message le dit. | Sinon la valeur gardée deviendrait fausse sans que personne ne touche la fiche. |
| M15 | **Figer une valeur à un moment précis reste le rôle d'une transition** : « à la validation, écrire l'échéance ». | Cela existe déjà. Gardé veut dire « toujours à jour » ; figé veut dire « tel que ce jour-là ». |

### Ce qui ne bouge pas

| N° | Décision | Raison |
|---|---|---|
| M16 | **Deux moteurs, les mêmes cas.** Chaque fonction arrive avec ses cas communs, joués par la référence et `spring-react`. | Règle du projet. Un test vérifie que chaque fonction du registre a les siens. |
| M17 | **Une capacité d'exécution par lot** (`expressions/3`, puis `storedComputed/1`), exigée seulement si le modèle s'en sert. | Un socle plus ancien refuse de démarrer au lieu de mal calculer. Un projet qui n'emploie rien de neuf garde le même modèle, à l'octet près. |

## 4. La bibliothèque proposée

En gras, ce qui s'ajoute. Les noms techniques sont proposés.

| Famille | Existe | S'ajoute |
|---|---|---|
| **Nombres** | + − × ÷, reste, plus petit, plus grand | **arrondir** (`round`), **valeur absolue** (`abs`) |
| **Dates et durées** | aujourd'hui, maintenant, écart en jours, en heures et en jours ouvrés, début et fin de mois et d'année, mois et année d'une date | **ajouter une durée** (`dateAdd` : minutes, heures, jours, jours ouvrés, semaines, mois, années), **semaine et trimestre** partout, **jour du mois et jour de la semaine**, **écart en mois et en années révolus** (`monthsBetween`, `yearsBetween`) |
| **Textes** | coller, extraire, contient, ignorer accents et majuscules | **écrire un nombre, un montant ou une date comme à l'écran** (`format`), **longueur** (`length`), **majuscules** (`upper`) |
| **Listes et choix** | selon, parmi, lignes liées, sans doublon | **ou à défaut** (`coalesce`), **nombre de lignes, somme et moyenne** sans passer par une boucle |
| **Autres fiches** | nombre, somme, plus petit, plus grand, liste | **moyenne** |

Ajouter des minutes ou des heures demande un instant ou une heure ; ajouter des jours à une date rend une date. La nature (M2) tranche, l'analyste n'a rien à choisir.

Laissés de côté tant qu'aucun cas ne les demande : puissance, racine, logarithme, remplacement dans un texte, regroupement, taux de change, montant en toutes lettres. Le registre permet de les ajouter plus tard sans revoir le cadre.

## 5. Dans le studio

Le composeur range les fonctions par famille, ne propose que celles qui acceptent la valeur choisie, dit la nature du résultat et le montre sur le jeu d'essai. Exemple : « dernier passage **plus** période, en jours » puis « = 4 avril 2027 ».

C'est un changement d'écran important : **une maquette vous sera soumise avant de le coder.**

## 6. Une exception à signaler

M3 peut rendre non valide un projet qui contient un calcul impossible. Un tel calcul échoue déjà à l'usage, sauf si la valeur y est toujours vide. Sur les dix exemples, aucune des 31 opérations arithmétiques ne porte sur une date. Les autres natures seront mesurées à l'étape 1, avant d'activer le refus : si un projet d'exemple est touché, je vous le montre d'abord.

## 7. Solutions écartées

| Piste | Raison de l'écarter |
|---|---|
| Une formule à taper, comme dans un tableur | Elle demande une syntaxe, et l'analyste n'écrit pas de formule (décision prise pour l'édition directe). Le clavier du composeur répond déjà à qui veut aller vite. |
| Adopter un langage d'expressions du commerce (CEL, FEEL…) | Il faudrait réécrire tous les projets, et son sens exact différerait entre JavaScript, Java et la base. |
| Laisser du code JavaScript dans le modèle | Illisible pour l'analyste, impossible à garantir sur une autre cible. |
| Garder d'office tous les champs calculés | Ceux qui lisent la date du jour seraient faux dès le lendemain. |
| Un mot par limite rencontrée | C'est ce qu'Ismaël a demandé d'éviter. |

## 8. Les étapes

Chaque étape est une demande de fusion qui sert seule.

1. **Registre et natures.** Les mots actuels entrent au registre, le contrôle refuse les calculs impossibles. Aucune fonction nouvelle, aucun calcul changé.
2. **Nombres, dates et durées**, dans les deux moteurs.
3. **Textes, listes et moyenne**, dans les deux moteurs.
4. **Le composeur**, après votre accord sur sa maquette.
5. **Les champs calculés gardés**, avec la reprise des données d'une application déjà en service.

Après l'étape 2, l'assistant et les agents peuvent déjà écrire une échéance ; après l'étape 4, tout se fait à la main. `dotnet-react`, en pause, refusera ces capacités.

## 9. Les preuves prévues

- **Cas communs par fonction**, joués par les deux moteurs : valeurs vides, zéro, négatifs, bornes, fins de mois, années bissextiles, fériés, fuseau décalé, arrondis à égale distance.
- **Nature des calculs** : chaque expression des dix projets reçoit une nature ou un « ne sait pas », et leur part est comptée. Aucun faux refus admis.
- **Même modèle résolu** pour les dix projets avant et après l'étape 1, à l'octet près.
- **Un projet fictif** qui emploie les sept besoins de la section 1, avec ses scénarios, fabriqué sur les deux cibles.
- **Champ gardé** : même valeur qu'un champ refait à la lecture après chaque sorte d'écriture (saisie, transition, reprise, réaction) ; tri et filtre en base au-delà de 10 000 enregistrements.
- **Composeur** : relecture à l'identique de toutes les expressions des exemples ; écrans regardés, captures jointes.
