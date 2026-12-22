# Système de design des applications

Jetons des applications fabriquées, tirés de la maquette [UX-RT](../maquettes/UX-RT/) validée. À ne pas confondre avec le
[système « Atelier »](../systeme-atelier/README.md), celui du studio.

- `tokens.json` est la source : couleurs des thèmes clair et sombre, accent, densités, rayons, police, mouvement.
- `clients/web/src/theme/jetons.ts` les reprend ; `jetons.test.ts` échoue si les deux fichiers divergent ou si un contraste ne tient pas.
- L'accent est la couleur principale du projet (`designSystem.primaryColor`), ajustée au besoin pour rester lisible.
- Pour changer une valeur : modifier les deux fichiers, lancer `npm test` puis regarder la galerie (`npx vite`, `/galerie.html`) dans les deux thèmes.
