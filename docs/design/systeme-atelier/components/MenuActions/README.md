# Menu d'actions

Gestes d'une fiche ou d'un membre (édition directe, [`conception-edition-directe.md`](../../../../conception-edition-directe.md), section 6) : « Ajouter un attribut », « Ajouter une relation », « Ajouter une contrainte », « Renommer l'objet… », « Supprimer l'objet… » ; sur un attribut, « Renommer l'attribut… », « Créer une liste pour cet attribut », « Supprimer l'attribut… » ; sur une liste, « Ajouter une valeur », « Supprimer la liste… » quand rien ne la prend.

- Un bouton secondaire « Actions » avec l'icône `more`, placé à droite du titre de la fiche (à côté de « Proposer un changement »), qui déplie la liste des gestes sous lui, alignée à droite, sur `bg` avec un filet `hairline`, `radius-lg` et l'ombre `shadow-window` (seule ombre admise hors d'une fenêtre de l'aperçu : la liste passe au-dessus de la fiche).
- Nom accessible du bouton : « Actions sur « Zone demandée » » (le sujet, jamais « Plus »). Chaque geste est un vrai `<button>` avec son icône et son libellé ; un geste qui détruit est en `removed` et finit par « … » parce qu'il demande une confirmation.
- Le menu est un `<details>` : il s'ouvre et se ferme au clavier (Entrée, Espace) sans script, et Échap le referme en rendant le focus au bouton. Un geste choisi referme le menu.
- Un geste ouvre un Formulaire de fiche ou une Confirmation ; aucun n'écrit directement.
- Pendant une conversation de l'assistant en mode Proposer, les gestes sont désactivés, comme les champs.

Pourquoi pas `wf-dropdown` : ses entrées sont des liens sans adresse, hors de l'ordre du clavier, et il ne sait pas porter un geste destructeur distinct. Le `<details>` composé avec `wf-icon` suffit, sans nouveau composant dans wf.
