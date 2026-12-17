# Navigation

Menu latéral du studio, à icônes et repliable : 216 px déplié, 60 px replié.

- Fond `surface-sidebar`, filet `hairline` à droite. Trois groupes titrés en `label` : Projet (Vue d'ensemble, Besoin, Anomalies), Modèle (Objets gérés, Cycles de vie, Écrans, Droits), Travail (Assistant, Propositions, Brouillon).
- Entrée : 32 px, rayon `radius-md`, icône de 18 px (tracés dans le README du système) puis le nom ; compteur à droite en `ink-secondary`. Le compteur qui demande une action (propositions en attente) est une pastille `accent`.
- Entrée courante : `surface-active`, texte à 500, icône en `ink`, `aria-current="page"`.
- **Replié** : icônes seules centrées, titres de groupe remplacés par un filet, nom en `title` et `aria-label` (compteur compris, « Propositions (1) »), pastille `accent` de 7 px pour ce qui attend.
- Bouton du bas « Replier le panneau » / « Déplier le panneau » avec `aria-expanded`, raccourci ⌘\ (Ctrl+\ ailleurs), état mémorisé pour la personne. Sous 900 px de large, replié par défaut.
- Le consommateur fournit les entrées, leurs compteurs (issus du modèle) et l'entrée courante.
