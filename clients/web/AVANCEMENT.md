# Avancement du client web

Passage de témoin : ce fichier dit où en est le travail. Il est tenu à jour au fil de l'eau.

## Fait et vérifié

- Paquet `clients/web`, dépendances installées (versions exactes dans `package.json`).
- `npm run build` : vérification des types (strict) et construction de `dist/` sans erreur.

## Écrit, pas encore vérifié de bout en bout

- Accès à l'API (`src/api`), session essai et OIDC (`src/session`), formats (`src/formats`), lecture du modèle (`src/modele`).
- Moteur de rendu (`src/rendu`) : nœuds, composants wf, field, tableaux et listes liés, boutons, indicateurs.
- Pages (`src/ecrans`, `src/coquille`, `src/essai`) : écran, formulaire, approbation, tâches, notifications, coquille, connexion, barre du mode essai.

## Reste à faire

- Tests unitaires (Vitest) et de bout en bout (Playwright), puis corrections.
- `docs/client-web.md`, captures.

## Choix

- Versions : React 19.3, Ant Design 6.7, TanStack Query 5, React Router 8, Vite 8, TypeScript 7, Vitest 5.
- Playwright 1.63.0, la version qui correspond au Chromium installé (révision 1243) ; l'exécutable est lu dans `DEFAR_CHROMIUM`.
