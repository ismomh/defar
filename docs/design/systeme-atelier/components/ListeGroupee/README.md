# Liste groupée

Colonne d'objet d'une vue du groupe « Modèle » : les éléments du projet rangés par module, chaque groupe repliable avec son nombre, un filtre en tête (`docs/conception-studio-echelle.md`, décision 2). Elle se compose de `wf-input` (`type="search"`) pour le filtre et de `wf-accordion` pour chaque groupe ; chaque ligne est un lien vers l'adresse de l'élément.

- Elle occupe la colonne de 400 px (`size-column`) et **défile dans son cadre**, comme le menu : la page ne défile pas, la fiche reste collée à droite sur `surface-detail`. Sous 900 px, la colonne (55 % de la hauteur au plus) et la fiche s'empilent, et choisir un élément amène la fiche en haut.
- En tête : le titre de la vue en `label` avec le nombre total, puis le filtre (« Filtrer cette liste »), dont l'étiquette n'est lue que par les lecteurs d'écran.
- Un groupe par module, titré par le libellé du module en `label`, son nombre à droite en `caption` `ink-secondary`. Est ouvert d'office le groupe qui porte l'élément ouvert, ou le seul groupe ; les autres restent repliés et le studio se souvient de ce que l'analyste a ouvert.
- Dans un groupe, un sous-titre en `caption` peut ranger les lignes (la fonctionnalité d'un écran ou d'un cycle de vie) ; il disparaît quand le filtre n'y laisse aucune ligne.
- Une ligne : le libellé en `body`, et au besoin un détail en `caption` `ink-secondary` (le nombre de champs, l'état de départ). La ligne de l'élément ouvert est sur `surface-control` avec `aria-current="page"`, et son détail passe en `ink-tertiary` (contraste).
- Le filtre agit dans le navigateur, sur cette colonne seulement, sans accents ni casse : les lignes et les groupes sans correspondance se cachent, les groupes qui en ont s'ouvrent, et le nombre d'éléments trouvés est annoncé (`aria-live="polite"`). Ce n'est pas la recherche de la barre du haut (composant Recherche), qui porte sur tout le modèle.
- Un module sans élément ne fait pas de groupe ; une vue sans élément du tout dit ce qui manque (« Aucun cycle de vie dans ce projet »).
- Choisir une ligne met le focus sur le titre de la fiche ; la position de défilement de la colonne est gardée d'un élément à l'autre et après un redessin.
