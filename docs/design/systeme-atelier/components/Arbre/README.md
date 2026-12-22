# Arbre

Colonne d'objet de la vue « Structures » : l'arbre des structures du jeu d'essai, chaque structure sous son parent, en retrait selon sa profondeur (`docs/conception-studio-echelle.md`, décision 12, section 10). C'est une **Liste groupée** dont les groupes sont les racines de l'arbre et dont les lignes portent leur profondeur : mêmes composants wf (`wf-input` pour le filtre, `wf-accordion` par racine), même défilement dans son cadre, même fiche collée à droite.

- Un groupe par racine (la Direction générale, ou deux racines quand le jeu d'essai en a deux), titré par son libellé en `label`, son nombre de structures à droite en `caption` `ink-secondary`. Le groupe de la structure ouverte est ouvert d'office.
- Les lignes suivent l'ordre de lecture de l'arbre : la structure, puis ses structures rattachées, et ainsi de suite (parcours en profondeur). Chaque ligne est un lien vers l'adresse de la structure, faite de sa clé (`#/modele/structures/SITE-NORD`).
- Le **retrait** dit la profondeur : `space-5` de base, puis 14 px par niveau (`--profondeur` sur la ligne) ; un trait vertical `hairline` à gauche relie les structures d'un même parent. La profondeur n'est jamais dite par le seul retrait : le détail de la ligne la répète en clair (« sous Site Nord »), avec le niveau (« Antenne ») et le nombre de personas rattachés.
- Le libellé en `body`, le détail en `caption` `ink-secondary` ; la structure ouverte sur `surface-control` avec `aria-current="page"`, comme toute ligne de Liste groupée.
- Le filtre agit sur les libellés et les détails, sans accents ni casse ; une structure trouvée garde son retrait, même quand son parent est caché (le détail « sous … » dit où elle se trouve).
- L'arbre est une **donnée du jeu d'essai**, pas du modèle : le studio n'en invente aucune branche. Sans organisation déclarée, l'entrée « Structures » n'est pas au menu ; avec un modèle en erreur, la colonne est vide et le détail dit pourquoi l'arbre est indisponible.
- La fiche d'une structure dit son niveau, son parent, ses structures rattachées, les rôles qui lui sont réservés (ou réservés à un parent « et en dessous ») et ses personas, avec « voir en tant que » : la personne choisie, sa structure et la portée effective de chacun de ses rôles. Aucun rattachement n'est simulé.

Pourquoi pas un `wf-tree` : wf 0.11 n'a pas de composant d'arbre, et l'arbre des structures se lit, se filtre et se parcourt au clavier comme les autres colonnes d'objet ; un retrait sur la Liste groupée suffit, sans nouveau composant dans wf.
