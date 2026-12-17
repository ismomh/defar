# defar Atelier

Le système de design du studio defar : l'outil où un analyste décrit, relit et fait évoluer une application de gestion sans voir de JSON. Sobre, dense sans être serré, dans l'esprit des applications Mac : des filets plutôt que des ombres, une seule couleur d'action, des mots du métier.

Il est né de la direction « Atelier », retenue en décembre 2026. Les maquettes de référence sont dans le dépôt defar, sous `docs/design/studio-atelier/`. Le studio l'applique comme thème de la bibliothèque wf (`src/studio/studio.css`).

## Principes

1. **Le studio calcule, l'assistant propose, l'analyste décide.** Tout résumé de changement affiché est tiré du modèle. Seul le « pourquoi » d'une ligne vient de l'assistant, et il est présenté comme tel.
2. **Rien d'important n'est décidé par défaut.** Une ligne ajoutée par hypothèse ou hors de la demande attend « Garder » ou « Écarter » ; « Accepter » reste inactif tant qu'un point attend.
3. **Montrer le résultat, pas seulement le modèle.** Une proposition se relit d'abord par ce que verra l'utilisateur final (l'écran touché, rendu avec le jeu d'essai, pour un rôle), ensuite par le modèle.
4. **Jamais de chiffre inventé.** Chaque nombre vient du modèle, du validateur ou d'une vérification. Pas de jauge décorative.
5. **Une action principale par zone.** Un seul bouton `accent` visible à la fois dans une colonne ; les autres sont secondaires.

## Contenu et voix

- Français, phrases courtes, à la deuxième personne du pluriel quand le studio s'adresse à l'analyste (« Tranchez les points en attente »).
- Le vocabulaire est celui du studio, jamais celui de Git ou du JSON :

| Technique | Dans le studio |
|---|---|
| commit | étape enregistrée |
| branche | brouillon |
| pull request | demande de revue |
| tag | version publiée |
| `toImplement` | à développer |
| entité | objet géré |
| workflow | cycle de vie |
| anomalie d'avertissement | point d'attention |

- Les titres disent la chose, pas la catégorie : « Choisir un motif quand on rejette une réservation », pas « Proposition de modification ».
- Étiquettes en casse de phrase, jamais en capitales. Pas de point final dans les étiquettes et les boutons.
- Un bouton dit ce qu'il fait : « Accepter dans un brouillon », « Revenir à cette étape », « Rejeter… » (points de suspension quand une saisie suit).
- Une confirmation dit la conséquence chiffrée : « Revenir à l'étape 2 retire la dernière étape. Elle reste consultable dans l'historique. »

## Fondations visuelles

**Couleur.** Le studio est neutre : `bg`, `surface-sidebar`, `surface-detail` et les filets `hairline` font presque tout. L'`accent` bleu sert à l'action principale, à la sélection et aux cases cochées, rien d'autre. Les couleurs d'état ont chacune un sens fixe et viennent toujours avec un mot :

| Jeton | Sens |
|---|---|
| `added` / `added-soft` | ajouté, valide, vérifié |
| `changed` | modifié, hors de la demande, à confirmer |
| `assumption` | ajouté par hypothèse de l'assistant |
| `removed` | supprimé, erreur bloquante |
| `accent-ink` | élément touché par la proposition dans un diagramme, étape actuelle |

**Champs de saisie.** Le contour d'un champ, d'une liste déroulante et d'une case est `field-border`, à 3:1 au moins sur `bg` et sur toutes les surfaces dans les deux thèmes (WCAG 1.4.11) ; `control-border`, plus pâle, reste celui des boutons secondaires et des cartes cliquables, dont le libellé porte le contraste.

Le bouton noir `primary` est réservé aux actions de la barre du haut et aux confirmations dans une alerte ; le bouton `accent` à l'action principale d'une colonne.

**Typographie.** Une seule famille, celle du système (`sans`) : SF Pro sur Mac, Inter ailleurs. Corps 13 px (`body`), intitulés de ligne à 500 (`body-strong`), titres de groupe à 11 px semi-gras (`label`). Les titres de page (`title-page`, 26 px) et d'objet (`title-item`, 19 px) resserrent l'interlettrage. `mono` seulement pour un identifiant technique montré dans « Détail technique ».

**Espace.** Pas de 4 px (`space-1` à `space-7`). Colonnes de travail à `space-5`, pages pleines à `space-7` sur ordinateur, `space-4` sur téléphone. Lignes du menu et boutons à 32 px de haut (`size-control`), cibles tactiles de 44 px sur téléphone.

**Profondeur.** Des filets, pas d'ombres. Deux exceptions : `shadow-segment` sous le bouton actif d'un segmenté, et `shadow-window` sous une fenêtre rendue dans l'aperçu, toujours avec un contour `hairline`.

**Rayons.** 7 px pour ce qu'on clique (`radius-md`), 9 px pour les lignes (`radius-lg`), 12 px pour les cartes (`radius-xl`), 14 px pour les fenêtres (`radius-2xl`).

## Mise en page

- Barre du haut de 52 px : fil d'Ariane à gauche, puis l'état du modèle (pastille `status-ok` et mot), « Essayer » (secondaire) et l'action de la page (`primary`).
- Menu latéral de 216 px, **repliable** à 60 px (icônes seules, nom au survol, `aria-label` et `title`, état mémorisé, raccourci ⌘\). Trois groupes : Projet, Modèle, Travail. Une pastille `accent` signale une proposition en attente quand le menu est replié.
- Objet ouvert : une colonne de 400 px (`size-column`) avec sa barre d'action collée en bas, puis la zone de détail sur `surface-detail`.
- Groupe « Modèle » (studio à l'échelle, [`conception-studio-echelle.md`](../../conception-studio-echelle.md), décision 2) : la colonne d'objet est une Liste groupée qui défile dans son cadre, la fiche d'un seul élément est un détail collant ; aucune vue ne dessine tous les éléments du projet, et la page tient en trois écrans de haut au plus.
- Sous 900 px de large, le menu se replie de lui-même, et la colonne d'objet et la fiche s'empilent (la fiche choisie est amenée sous l'en-tête) ; sous 600 px, toutes les colonnes s'empilent et la première colonne d'une matrice est bornée.

## Iconographie

Icônes au trait, dessinées pour le studio : grille de 24, trait de 1,6, extrémités et angles arrondis, une seule couleur (`ink-tertiary`, `ink` quand l'entrée est courante). Taille 18 px dans le menu et les boutons. Pas d'icône remplie, sauf le triangle de « Essayer ».

| Entrée | Tracé (`d`, viewBox 0 0 24 24) |
|---|---|
| Vue d'ensemble | `M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z` |
| Besoin | `M10 6h10M10 12h10M10 18h10M4 6l1.2 1.2L7.5 5M4 12l1.2 1.2L7.5 11M4 18l1.2 1.2L7.5 17` |
| Anomalies | `M12 4l9 16H3zM12 10v4M12 17h.01` |
| Objets gérés | `M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9` |
| Cycles de vie | `M4 5h6v5H4zM14 14h6v5h-6zM7 10v3a3 3 0 0 0 3 3h4` |
| Écrans | `M3 5h18v12H3zM8 21h8M12 17v4` |
| Droits | `M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z` |
| Assistant | `M4 5h16v11H9l-5 4z` |
| Propositions | `M4 13l2.5-8h11l2.5 8v6H4zM4 13h5l1 2h4l1-2h5` |
| Brouillon | `M6 4v16M18 8v3a4 4 0 0 1-4 4H6M18 4v.01` |
| Replier le panneau | `M4 5h16v14H4zM9.5 5v14` |

Les entrées ajoutées depuis au groupe « Modèle » prennent leur icône au registre de wf, au même trait : Automatismes `clock`, Paramètres `settings`, Structures `building`. Le champ de recherche de la barre du haut est un `wf-input` de type `search`, avec sa loupe.

## Composants

| Composant | Rôle |
|---|---|
| Bouton | Principal (`accent`), noir (`primary`), secondaire (contour), inactif. |
| Segmente | Choix exclusif court : onglets d'une zone, modes Discuter / Proposer, Garder / Écarter. |
| Navigation | Menu latéral à icônes, déplié et replié. |
| LigneChangement | Ligne d'une proposition dans le périmètre de la demande, à cocher. |
| PointATrancher | Ligne signalée (hypothèse, hors demande) à garder ou écarter. |
| FicheAvantApres | Objet géré touché : seuls les champs qui changent, le reste résumé. |
| Etiquette | Mot d'état coloré : Ajouté, Modifié, Hypothèse, Hors demande, Confirmée, Rejetée. |
| Saisie | Zone de saisie de l'assistant avec mode et cible (une propriété du modèle se saisit, elle, dans un Champ). |
| Frise | Étapes d'un brouillon, retour à une étape ; une étape « Saisies directes » liste ses saisies (barrées une fois annulées) avec « Annuler la dernière saisie » et « Refaire ». |
| Recherche | Champ de la barre du haut (touche « / ») qui cherche dans tout le modèle ; résultats groupés par sorte, six au plus par sorte avec « et N autres : les voir » (recherche restreinte à la sorte), parcourus aux flèches ; Entrée ouvre le premier résultat affiché. |
| ListeGroupee | Colonne d'objet du groupe « Modèle » : éléments groupés par module, repliables avec leur nombre, filtre de la colonne, défilement dans son cadre. |
| Arbre | Colonne d'objet de la vue « Structures » : une Liste groupée par racine, chaque structure sous son parent en retrait selon sa profondeur, la profondeur répétée en clair dans le détail. |
| Champ | Une propriété d'un élément sur sa fiche (`wf-input`, `wf-select`, `wf-checkbox`) : libellé dans les mots de l'analyste, contour `field-border`, enregistré à la sortie, erreur sous le champ, filtre au-delà de vingt choix, en lecture pendant une conversation Proposer. |
| FormulaireFiche | Création ou geste à plusieurs champs, ouvert dans la fiche (pas de fenêtre) : Champs en grille, l'action nommée par son effet en `primary`, « Annuler » ; contraintes par phrase guidée, codes tirés des libellés. |
| MenuActions | Bouton « Actions » d'une fiche ou d'un membre, nommé par son sujet (« Actions sur « … » »), qui déplie ses gestes en vrais boutons ; un geste qui détruit en `removed`, finissant par « … ». |
| Confirmation | Suppression ou renommage essayé à blanc puis confirmé dans la fiche (`role="alertdialog"`) : « Utilisé par » chiffré, anomalies laissées, ce qu'aucune surface ne corrige ; le verbe en `danger`, « Annuler », Échap. |

## Accessibilité

- Contraste du texte de 4,5:1 au moins dans les deux thèmes, y compris `ink-secondary` à 11 px. `ink-faint` n'est jamais du texte à lire.
- Vrais `<button>` et `<a href>`. Un bouton à icône seule a un `aria-label`. Un segmenté expose `aria-pressed` (ou `role="tab"` et `aria-selected` quand il change de vue).
- Les états ne reposent jamais sur la couleur seule : un mot ou un signe (+, ~) les accompagne.
- Le repli du menu est un `aria-expanded` sur son bouton ; replié, chaque entrée garde son nom en `aria-label`.
- Un champ a son libellé visible ; son erreur est liée par `aria-describedby`, avec `aria-invalid`. La ligne d'état d'une fiche est un `role="status"` : elle dit chaque enregistrement et chaque refus sans déplacer le focus.
- Un menu d'actions est un `<details>` dont le bouton porte « Actions sur « … » » ; une confirmation est un `role="alertdialog"` qui prend le focus et le rend au menu.

**Édition directe** (chantier 13, [`conception-edition-directe.md`](../../conception-edition-directe.md), décisions 3, 6 et 9). La fiche est le formulaire : pas de mode « édition » à quitter, pas de fenêtre. Un Champ simple s'enregistre à sa sortie, un FormulaireFiche par son bouton ; la ligne d'état de la fiche dit ce qui est écrit dans le brouillon, ses points d'attention, et mène à « Annuler » ; une suppression ou un renommage passe par une Confirmation. Pendant une conversation en mode Proposer, un bandeau (« L'assistant prépare des changements : vos saisies reprendront à la fin », avec « Arrêter ») met les Champs en lecture. Les quatre composants sont composés de wf 0.11.1, sans composant wf nouveau (le Menu d'actions est un `<details>` avec `wf-icon`, la Confirmation une zone de la fiche).

## À éviter

Dégradés, émojis, cartes à bordure gauche colorée, capitales espacées, ombres portées larges, couleur d'état sans mot, chiffres décoratifs, plus d'une action `accent` par colonne. Pour la saisie : du JSON, un nom technique comme seul libellé, une fenêtre modale pour un champ, un contour de champ sous 3:1, un refus qui parle le vocabulaire d'un schéma.
