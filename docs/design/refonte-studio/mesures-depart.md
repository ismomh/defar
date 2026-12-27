# Studio d'avant la refonte : mesures de départ

Relevées le 27 décembre 2026 sur le client de la PR #88, avant toute ligne de React (`docs/refonte-studio-defar.md`, lot S0). Le nouveau studio se compare à ces chiffres.

## Cinq parcours

Mesuré sur l'ancien studio par un script retiré avec lui ; projets fictifs, écran de 1 360 px, tout part de l'accueil. Un clic : un bouton, un lien, une case, un menu, ou un choix dans une liste. Une saisie : un champ de texte rempli. Une page : un changement d'adresse.

| Parcours | Clics | Saisies | Pages |
|---|---|---|---|
| 1. Projet vide, demande avec un circuit d'approbation, scénario vert | 117 | 35 | 40 |
| 2. Champ obligatoire ajouté et montré sur la fiche | 11 | 2 | 5 |
| 3. Pourquoi une personne ne voit pas un dossier | 5 | 0 | 5 |
| 4. Proposition d'un agent acceptée en partie | 6 | 0 | 2 |
| 5. Un écran retrouvé quand on ne connaît que l'objet | 4 | 0 | 3 |

Le parcours 1 est celui où il y a le plus à gagner : un tiers de ses pages sont des allers-retours entre la fonctionnalité, les droits et la page « Application » pour activer les cycles de vie.

## Poids et temps

Projet `guichet-epreuve` (45 objets, 69 écrans, 126 scénarios), sur la machine des essais.

| Mesure | Aujourd'hui | Cible de la refonte |
|---|---|---|
| Scripts de la première page, compressés | 399 Ko en 67 fichiers (1 231 Ko bruts) | 250 Ko |
| Styles, compressés | 37 Ko en 3 fichiers | |
| Menu visible depuis l'ouverture de la page | 0,66 s | |
| Entrée dans « Objets gérés » | 115 ms | |
| Saisie d'un champ, jusqu'à la page redessinée | 250 ms | 300 ms |
| Première saisie | 196 ms (261 ms à froid) | |
| Revue d'un brouillon de 150 changements | 572 nœuds, 1 777 px | |
| Défilement horizontal à 1 360 et 390 px | 0 px | 0 px |

Les cibles détaillées du studio à l'échelle (`tests/studio-echelle/cibles.js`) restent jouées en intégration continue sur ce client jusqu'à la bascule.

## Après la refonte (lot S9)

Relevé le 27 décembre 2026 dans le nouveau studio, mêmes règles de compte. Les essais de `clients/studio/e2e/parcours*.spec.ts` et `revue-sensible.spec.ts` rejouent ces parcours et refusent un clic de trop.

| Parcours | Avant | Après, 1 360 px | Après, 390 px |
|---|---|---|---|
| 1. Projet vide, demande avec un circuit d'approbation, scénario vert | 117 clics, 35 saisies, 40 pages | 73 clics, 17 saisies, 33 pages | |
| 2. Champ obligatoire ajouté et montré sur la fiche | 11 clics | 10 | 11 |
| 3. Pourquoi une personne ne voit pas un dossier | 5 clics | 5 | 6 |
| 4. Proposition d'un agent acceptée en partie | 6 clics | 5 | 5 |
| 5. Un écran retrouvé quand on ne connaît que l'objet | 4 clics | 4 | 5 |

Sur téléphone, ouvrir le menu compte un clic ; l'ancien studio n'y était pas mesuré. Un parcours déroulé par un programme qui connaît le chemin ne dit pas si un analyste le trouve : ces chiffres ne remplacent pas une personne.

| Mesure, projet `guichet-epreuve` | Avant | Après |
|---|---|---|
| Scripts de la première page, compressés | 399 Ko en 67 fichiers | 234 Ko, puis 104 Ko pour React Flow, que la carte du projet charge ensuite |
| Styles, compressés | 37 Ko | 15 Ko |
| Menu visible depuis l'ouverture de la page | 0,66 s | 0,84 s |
| Schéma des objets, page déjà ouverte | | 45 ms |
| Saisie d'un champ, jusqu'à la page redessinée | 250 ms | 240 ms |
| Première saisie | 196 ms (261 ms à froid) | 518 ms à froid |

La première saisie à froid et l'ouverture sont relevées en une seule passe, sur une machine partagée : à remesurer au lot S10.

## Ce que l'inventaire montre

[La table de parité](parite.md) compte 196 gestes. Pour 77 d'entre eux, aucun test ne nomme le geste dans un navigateur : l'opération est éprouvée sans écran, ou, pour le retrait de l'accès d'un rôle à un objet, pas du tout. Chacun aura un test du nouveau client avant que l'ancien parte.
