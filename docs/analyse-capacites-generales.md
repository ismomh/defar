# Dix limites, six capacités

> **Statut :** proposée le 1er janvier 2027. **À valider par Ismaël.** Aucun code n'est écrit.
> **Origine :** le rapport du 31 décembre 2026 décrit dix limites du studio. Ismaël a demandé de les revoir « d'ordre générale » : un moteur de calcul, par exemple, et non un calcul de date.

## 1. Le constat

Les limites ont été trouvées une par une. Les corriger une par une ajouterait un mot ici, une exception là, et la onzième se présenterait à l'essai suivant. Regroupées, elles montrent six capacités générales de defar, toutes commencées, aucune tenue jusqu'au bout.

| Capacité | La question générale | Limites qu'elle couvre |
|---|---|---|
| **A. Moteur de calcul** | Tout ce qui se déduit se calcule-t-il, partout, avec le même résultat ? | 1, « date + nombre » |
| **B. Contrôle du modèle** | Le studio voit-il une erreur avant les utilisateurs ? | 10, 4 |
| **C. Recherche et choix** | Peut-on dire quels enregistrements conviennent, même d'après d'autres ? | 2 |
| **D. Valeurs réglables** | Ce qui change dans la vie du service se règle-t-il sans refaire une version ? | 3 |
| **E. Sens et présentation** | Ce que le modèle sait se voit-il de la même façon partout ? | 5, 6, 7 |
| **F. Changements proposés** | Une proposition dit-elle tout ce qui ne va pas, et ce qui engage ? | 8, 9 |

Les limites 4, 5, 7 et 9 ont déjà leur correction (demandes de fusion 123 à 126). Elles réparent un comportement fautif et restent valables telles quelles : aucune n'ajoute de notion au modèle, et aucune ne gêne ce qui suit.

## 2. Les six capacités

### A. Moteur de calcul

**Aujourd'hui.** Quatre opérations, des écarts entre dates, des sommes sur d'autres fiches. Mais on ne sait ni arrondir, ni décaler une date, ni écrire un nombre comme l'écran le montre, et un calcul de dates impossible passe le contrôle.

**Cible.** Une bibliothèque de fonctions rangée par familles (nombres, dates et durées, textes, listes, autres fiches), où chaque calcul connaît la nature de son résultat. La conception est écrite : [`conception-moteur-de-calcul.md`](conception-moteur-de-calcul.md).

### B. Contrôle du modèle

**Aujourd'hui.** Le contrôle dit ce qui est faux. Il dit peu de ce qui est permis mais douteux : un en-tête déclaré que personne ne voit, une fiche qui existe sans lien vers elle. Certaines règles ne sont vérifiées que d'un côté, à la saisie ou au contrôle.

**Cible.** Un seul contrôle pour la saisie, l'assistant et la fabrication, à trois degrés : ce qui empêche de fabriquer, ce qui mérite un regard, ce qui pourrait être mieux. Chaque constat dit où, pourquoi et comment corriger. L'analyste peut écarter un conseil avec sa raison, et il ne revient plus.

**Déjà écrit.** La conception des avertissements (demande 128) en devient la première liste de conseils. Il lui manque le cadre : les degrés, la mise à l'écart motivée, la mesure des faux positifs avant d'ajouter une règle.

### C. Recherche et choix

**Aujourd'hui.** Un filtre ne regarde que l'enregistrement et ce vers quoi il pointe. Il ne sait pas dire « les véhicules sans réservation ce jour-là », ni proposer un choix qui dépend de la fiche en cours de saisie.

**Cible.** Une même façon de dire « les enregistrements qui… » pour une liste, un choix, un droit, un minuteur et un contrôle, avec l'existence d'autres enregistrements et la fiche en cours.

**Points durs.** Le coût en base, et les droits : un filtre ne doit jamais révéler l'existence d'un enregistrement que la personne ne peut pas lire.

### D. Valeurs réglables

**Aujourd'hui.** Un réglage se lit dans une règle, pas dans le délai d'une étape ni dans la périodicité d'un traitement.

**Cible.** Partout où le modèle demande une valeur (délai, seuil, périodicité, limite), elle peut être fixe, venir d'un réglage ou d'un calcul, et le modèle dit **quand elle est lue** : à chaque fois, ou une fois pour toutes à l'ouverture.

**Point dur.** Le refus d'origine était fondé : raccourcir un délai aurait déclenché d'un coup toutes les relances en cours. Lire la valeur à l'ouverture de l'étape et la figer lève cette objection. Les droits, eux, restent lisibles dans le modèle seul.

### E. Sens et présentation

**Aujourd'hui.** L'application devine : la couleur d'un état vient de sa place dans le cycle. Un échec atteint sans refus d'approbation ressemble à n'importe quel dossier clos.

**Cible.** Le modèle porte le sens (réussite, échec, attente, montant, lien), et l'écran, la liste, le tableau, le document et le courriel en tirent la même présentation. Le calcul actuel reste le défaut.

**Préalable.** Une maquette à valider, parce que ces choix se voient.

### F. Changements proposés

**Aujourd'hui.** Un envoi s'arrête à la première erreur : vingt changements fautifs demandent vingt essais.

**Cible.** Une proposition rend d'un coup tous ses problèmes indépendants, se reprend en partie, et signale ce qui engage selon une règle unique plutôt qu'une liste de cas.

## 3. L'ordre proposé

| Rang | Capacité | Pourquoi à cette place |
|---|---|---|
| 1 | **A. Moteur de calcul** | C et D s'en servent, et B en reçoit la vérification des natures. |
| 2 | **B. Contrôle du modèle** | Il protège tout ce qui suit, et sa première liste est prête. |
| 3 | **D. Valeurs réglables** | Petit une fois A fait. |
| 4 | **C. Recherche et choix** | Le plus délicat : coût et droits demandent des mesures. |
| 5 | **F. Changements proposés** | Un gain de temps, sans effet sur les applications. |
| 6 | **E. Sens et présentation** | Peut passer plus tôt : il n'attend que sa maquette. |

Chaque capacité a sa conception validée avant tout code, puis se livre en étapes qui servent seules. Un projet existant ne change pas tant qu'il n'emploie pas une nouveauté ; toute exception est annoncée dans la conception.

## 4. Ce que « général » ne veut pas dire

- **Pas de langage de programmation.** La liste des fonctions est fermée, sans boucle libre ni code. Ce qui n'entre pas dedans reste une partie à faire écrire.
- **Pas de tout à la fois.** Le cadre est général, son contenu grandit avec les cas rencontrés.
- **Pas de nouveau moteur à côté de l'ancien.** Les six capacités prolongent ce qui existe, et les projets actuels s'y retrouvent sans reprise.
