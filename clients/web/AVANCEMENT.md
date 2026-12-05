# Avancement du client web

Passage de témoin : ce fichier dit où en est le travail. Il est tenu à jour au fil de l'eau.

## Fait et vérifié

- Paquet `clients/web` créé, dépendances installées (voir `package.json`, versions exactes).

## En cours

- Mise en place du projet (Vite, TypeScript strict, Vitest, Playwright).

## Reste à faire

- Couche d'accès à l'API, session (essai, OIDC).
- Coquille (barre du haut, menu, fil d'Ariane, thème, langue).
- Moteur de rendu des écrans et ajouts de la plateforme.
- Formulaires, workflow, tâches, notifications, barre du mode essai.
- Tests unitaires (Vitest) et de bout en bout (Playwright).
- `docs/client-web.md`.

## Choix

- Versions : React 19.3, Ant Design 6.7, TanStack Query 5, React Router 8, Vite 8, TypeScript 7, Vitest 5.
- Playwright 1.63.0, la version qui correspond au Chromium installé (révision 1243) ; l'exécutable est lu dans `DEFAR_CHROMIUM`.
