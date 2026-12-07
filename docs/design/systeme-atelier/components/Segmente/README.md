# Segmente

Choix exclusif entre deux à quatre options courtes, présentées côte à côte sur un rail.

- Rail `surface-control`, marge interne 2 px, rayon 8 px ; boutons de 26 px, rayon `radius-sm`, texte `caption` (12 px).
- Option active : fond `bg`, texte `ink` à 500, ombre `shadow-segment`. Inactive : texte `ink-tertiary`, sans fond.
- Quand il change la vue d'une zone (« Ce que verra l'utilisateur » / « Modèle »), c'est un `role="tablist"` avec `aria-selected`. Quand il enregistre un choix (Discuter / Proposer, Garder / Écarter), c'est un `role="group"` nommé avec `aria-pressed`.
- **Garder / Écarter** démarre sans option active : c'est le principe « rien d'important n'est décidé par défaut ».
