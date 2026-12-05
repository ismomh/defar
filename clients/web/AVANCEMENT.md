# Avancement du client web

Passage de témoin : ce fichier dit où en est le travail. Il est tenu à jour au fil de l'eau.

## Fait et vérifié

- Paquet `clients/web`, dépendances installées (versions exactes dans `package.json`).
- `npm run build` : vérification des types (strict) et construction de `dist/` sans erreur ni avertissement.
- Tout le client est écrit : accès à l'API, session essai et OIDC, formats, modèle, moteur de rendu, pages, coquille, barre du mode essai.
- `npm test` (Vitest) : 12 fichiers, 165 tests verts — client HTTP et opérations du contrat, nœuds wf, rendu (repli, `when`, champs, boutons, tableau lié, indicateur), déduction des champs, formats de dates et de montants, sessions essai et OIDC (demande PKCE comprise), filtres, export CSV, répartition des erreurs.
- `npm run e2e` (Playwright, client construit servi par le serveur de référence) : 23 parcours verts, 20 sur gestion-salles (port 18101) et 3 sur suivi-achats (port 18103), rejoués trois fois de suite sans échec. La console du navigateur est surveillée dans chaque parcours : aucune erreur ni avertissement, sauf deux réponses attendues et déclarées dans le parcours concerné (409 d'une suppression refusée, 404 d'un enregistrement introuvable).
- Essai sur la seconde application (suivi-achats) : tableaux de bord, indicateurs, conditions d'affichage, circuit à plusieurs étapes, composants de saisie wf liés par `bind`.
- `docs/client-web.md` et captures dans `docs/captures/client-web/`.

## En cours

- Rien.

## Reste à faire

- Saisie des lignes d'une composition sur le serveur de référence : le client sait les saisir (`TableauDeComposition`), mais `meta/app` ne sert pas l'entité enfant quand aucun rôle ne la cite ; elles s'affichent donc en lecture. À corriger côté serveur, puis à couvrir par un parcours.
- Vue calendrier et étapes guidées pour les modèles d'écran `calendar` et `wizard`.
- OIDC contre un fournisseur d'identité réel.
- Découpage du paquet JavaScript par page.

## Choix

- Versions : React 19.3, Ant Design 6.7, TanStack Query 5, React Router 8, Vite 8, TypeScript 7, Vitest 5.
- Playwright 1.63.0, la version qui correspond au Chromium installé (révision 1243) ; l'exécutable est lu dans `DEFAR_CHROMIUM`.
- Toute écriture est précédée d'un appel à `POST …/validate` : une saisie invalide est signalée sans réponse 422 (console du navigateur propre).
- Pas de bornes min/max dans les champs numériques : le serveur valide et explique.
- L'instant de l'horloge de l'essai est lu par une avance nulle (`PT0S`), faute de lecture dans le contrat.
- Un composant de saisie wf (`input`, `select`, `checkbox`, `radio`, `switch`) qui porte un `bind` devient un champ du modèle, présenté comme le composant le demande.
- Un `stepper` dont les étapes reprennent les libellés des états du workflow suit l'état de l'enregistrement.
- La valeur donnée aux sélecteurs de date garde son identité entre deux dessins : sans cela, un nouveau dessin de la page pendant la frappe effaçait la date saisie (défaut trouvé par les parcours).
