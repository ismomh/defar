# Bouton

Déclenche une action ; quatre variantes, une seule principale par colonne.

- **Principal** (`accent` sur `on-accent`) : l'action qui fait avancer l'objet ouvert (« Accepter dans un brouillon »). Un seul par colonne.
- **Noir** (`primary` sur `on-primary`) : action de la barre du haut (« Demander une revue ») et confirmation dans une alerte (« Revenir »).
- **Secondaire** (contour `control-border`) : tout le reste (« Refuser », « Essayer », « Annuler »).
- **Inactif** (`surface-control`, texte `ink-secondary`, `disabled`) : l'action existe mais une condition manque ; le texte à côté dit laquelle (« Tranchez les points en attente »).

Hauteur 32 px (30 px dans la barre du haut), rayon `radius-md`, texte `body-strong`. Libellé = verbe + objet, sans point final ; « … » quand une saisie suit. Icône de 12 à 18 px avant le libellé, jamais seule sans `aria-label`.
