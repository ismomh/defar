# Recherche

Champ de la barre du haut qui cherche dans tout le modèle, et ses résultats groupés par sorte (`docs/conception-studio-echelle.md`, décision 4). Il se compose de `wf-input` (`type="search"`) ; les résultats sont des liens rangés sous un titre par sorte.

- Le champ est dans la barre du haut, entre le fil d'Ariane et l'état du modèle, 300 px au plus ; sous 720 px, il passe sur toute la largeur, sous la barre. Son étiquette (« Rechercher dans le modèle ») est lue par les lecteurs d'écran et cachée à l'œil ; l'indication rappelle le raccourci : « Rechercher dans le modèle (touche /) ».
- La touche « / » y mène depuis n'importe quelle vue (`aria-keyshortcuts="/"`). Le champ porte `aria-controls` vers le panneau et `aria-expanded`.
- Les résultats s'ouvrent dans un panneau posé sous le champ : fond `bg`, contour `hairline`, rayon `radius-xl`, ombre `shadow-window` (c'est une fenêtre), 70 % de la hauteur au plus, qui défile dans son cadre.
- En tête, le nombre de résultats en `caption` `ink-secondary`, annoncé (`aria-live="polite"`) : « 3 résultats pour « agent » », « 187 résultats pour « demande » : 42 montrés », « 25 résultats (Écrans) pour « demande » » une fois restreinte à une sorte, ou « Aucun résultat pour « … » ». Chaque groupe dit son total, « Écrans (25) », montre six résultats au plus et finit, s'il en reste, par un bouton « et N autres : les voir » qui relance la recherche restreinte à la sorte ; « Chercher dans toutes les sortes » revient en arrière.
- Un groupe par sorte, dans l'ordre fixe du serveur (objets gérés, champs, cycles de vie, transitions, écrans, rôles, paramètres, automatismes…), titré en `caption` semi-gras avec son nombre.
- Chaque résultat : son libellé en `body-strong`, puis ce qui le situe en `caption` `ink-secondary` (« champ de Agent · Ressources humaines », « transition de Demande d'achat · Achats »). Le nom technique n'apparaît que s'il diffère du libellé.
- Le premier résultat affiché est sur `surface-active` (le groupe qui porte un libellé exact passe en tête ; dans un groupe, le libellé exact, puis le nom exact, le début, l'inclusion) : c'est lui qu'ouvre Entrée depuis le champ (`aria-describedby` le dit). Les flèches parcourent les résultats, Échap ferme le panneau et rend le champ, un clic au dehors le ferme.
- Ouvrir un résultat mène à l'adresse de l'élément, ferme le panneau, vide le champ et met le focus sur le titre de la fiche.
- Un élément sans vue propre (une règle) se montre sans lien, en `ink-secondary`, avec « (sans vue propre) ».
- Le filtre d'une colonne d'objet (composant Liste groupée) n'est pas cette recherche : il n'agit que sur sa colonne, dans le navigateur.
