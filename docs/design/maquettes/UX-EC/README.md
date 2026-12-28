# UX-EC : l'atelier des écrans

Maquette du 28 décembre 2026, demandée par Ismaël (« au niveau écrans, […] une analyse détaillée et allons le plus loin possible »). **Validée par Ismaël le 28 décembre 2026, 17 h 27 UTC, choix « Tout coder » (DA-42), puis réalisée** : <https://claude.ai/artifact/CBUdVZLGSrQ8BAyHjaM3LD>. `maquette-UX-EC.html` répond aux gestes ; la réglette du haut montre six situations. Les images de la galerie sont les vrais rendus de `examples/suivi-achats` ; « Évaluation interne » est retirée de la fiche « Fournisseur » pour avoir un champ à glisser.

## Déjà fait sans changer la page

Tous les réglages d'un bloc, l'ajout et la copie, le dossier montré, la largeur d'un téléphone, « À corriger sur cet écran » : [`docs/studio.md`](../../../studio.md), « Régler un écran jusqu'au bout ».

## Proposé

| Situation | Ce qui change | Écrit par |
|---|---|---|
| Galerie | Une image par écran, filtre par type et par personne ; « Schéma » et « Liste » restent | rien |
| Atelier pleine largeur | L'écran au centre, ce qu'on ajoute à gauche, ses réglages à droite ; le menu reste en icônes | rien |
| Glisser sur l'écran lui-même | Un champ ou un bloc se pose au-dessus, au-dessous, ou au bord pour être côte à côte | `ajouterComposant`, `deplacerComposant` |
| Largeur d'un champ ou d'un bloc | Colonne, moitié, toute la largeur : la section range ses champs en plusieurs rangées de colonnes | les mêmes |
| Barre de gestes, double-clic pour renommer | Les gestes du plan, là où l'on regarde | `modifierComposant` |
| Comparer | Le même dossier vu par plusieurs personnes, ce qui diffère entouré et expliqué | rien |

Ni le métamodèle, ni les opérations, ni les droits, ni les applications ne changent.

## À retenir pour le code

- Le rendu vit dans une fenêtre isolée sans script : la page suit la souris et calcule la place depuis les repères `data-noeud`.
- Le plan reste, en second onglet à gauche : tout geste à la souris garde son équivalent au clavier.
- Sous 1 080 px, les trois colonnes passent l'une sous l'autre ; au doigt, on ajoute d'un appui et on déplace par la poignée.
- Les images de la galerie se calculent à la demande, une par une, et se gardent par empreinte du modèle : à mesurer sur `guichet-epreuve` (69 écrans).

## Réalisé, et ce qui diffère de la maquette

[`docs/studio.md`](../../../studio.md), « L'atelier des écrans ».

- Les largeurs sont « Toute la largeur », « La moitié » et « Un tiers » : « Colonne » dépendait de la rangée où l'on était.
- La comparaison montre deux personnes, pas trois : l'écran garde une largeur lisible.
- La galerie s'ouvre d'office, même pour qui avait retenu le schéma ou la liste ; son choix est ensuite gardé.
- « Comparer » s'offre aussi sur chaque image de la galerie, au survol et au clavier.
