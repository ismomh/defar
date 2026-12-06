# Avancement du client web

Passage de témoin : ce fichier dit où en est le travail. Il est tenu à jour au fil de l'eau.

## Fait et vérifié (recette contradictoire du 5 décembre 2026)

- `npm run build` : vérification des types (strict) et construction de `dist/`, sans erreur.
- `npm test` (Vitest) : 13 fichiers, 171 tests verts.
- `npm run e2e` (Playwright, client construit servi par le serveur de référence) : 98 tests verts, 0 échec,
  0 test ignoré, en 7,7 min (après les compléments du contrat : horloge lue, motifs des transitions,
  validation à blanc). Ils se répartissent ainsi :
  - 37 parcours écrits à la main : gestion-salles, suivi-achats, mode essai et 13 cas de robustesse (`e2e/robustesse.spec.ts`) ;
  - 61 scénarios du modèle joués à l'écran, 20 de gestion-salles et 41 de suivi-achats (`e2e/joueur.ts`).
  La console du navigateur est vérifiée dans chaque test. Seuls sont admis les refus que le scénario
  attend, déclarés pour leur statut et leur adresse.
- Joueur de scénarios : chaque étape se fait par l'interface (formulaires, boutons de transition, listes,
  recherche, tâches, barre d'essai). Chaque constat est classé : `ecran` (839), `indirect` (60) ou `api` (197).
  Les constats `api` correspondent à ce qu'aucun écran ne montre : événements, notifications sans écran,
  listes filtrées par une règle qu'aucun écran ne reprend telle quelle, et enregistrements sans écran
  pour ce persona. Pour écrire les fichiers de couverture : `DEFAR_COUVERTURE=<dossier>`.
- Vitrine des composants wf (projet de travail hors dépôt, 1280 et 390 px) : tous les composants sont
  dessinés, sans repli ni erreur de dessin.
- Captures à deviceScaleFactor 2 dans `docs/captures/client-web/` (11 PNG).

### Défauts trouvés et corrigés pendant la recette (chacun couvert par un test)

- Double main imbriqué (Layout.Content plus un `<main>`) : un seul repère principal reste.
- `/…/nouveau` sans droit de créer : `GET …/defaults` partait, la réponse était un 403, et la console affichait une erreur. La page « Accès refusé » s'affiche désormais sans appel au serveur.
- Montants sans échelle arrondis à l'unité (21 477 au lieu de 21 476,55) ; décimaux affichés avec des zéros forcés (« 50,000 »).
- Bouton Ant `loading` resté bloqué après la réponse (+ 1 jour, transitions, Enregistrer) : le bouton ne réagissait plus aux clics. Il est remplacé par une icône d'attente et `aria-busy`.
- Erreurs sur les lignes d'une composition (`lignes.2.quantite`) renvoyées dans l'alerte de tête : elles s'affichent maintenant dans la cellule, et l'onglet est signalé.
- Requêtes en 404 après une suppression, et conditions demandées pour un enregistrement illisible.
- Étape d'approbation sans approbateur : elle affiche « Bloquée : aucun approbateur ne peut décider ».
- Session expirée (401) : retour silencieux à la connexion. La connexion explique maintenant la perte.
- Saisie de date d'une maquette (`input` de type date) : la saisie native du navigateur est remplacée par le sélecteur de dates de l'application.
- Barre d'essai : après « + 1 jour », l'instant affiché n'était pas relu.
- Refus (422) d'une transition saisie dans sa fenêtre (`commande-controlee`) : les erreurs des champs absents de la fenêtre n'y figuraient pas, et le bouton de la fenêtre gardait le `loading` d'Ant Design. Elles s'affichent en tête de la fenêtre (« Fermer et corriger »), les attributs exigés reçoivent leurs erreurs même hors de l'écran, et le bouton passe à l'icône d'attente. Le joueur cherche le message dans la fenêtre et l'attend, au lieu de cliquer sur les onglets qu'elle recouvre.
- Parcours instables corrigés côté tests : le joueur prenait le message « Aucune modification à enregistrer » d'une étape précédente, encore affiché, pour la réponse à l'enregistrement en cours (`fournisseur-desactive`, une fois sur deux) ; « liste vide après recherche » saisissait la recherche avant l'arrivée sur la liste des salles.

## Agrégats et graphiques (6 décembre 2026)

- `table`, `kpi` et `chart` agrégés (`measure`) : `rendu/Agregat.tsx` (`useAgregat`, `TableauAgrege`, `IndicateurAgrege`, `GraphiqueAgrege`), `modele/agregats.ts` (mise en forme des cellules, données d'un graphique), `rendu/Graphique.tsx` et `rendu/graphique.ts` (SVG sans bibliothèque, géométrie de `wf-chart`), `Api.agreger` (`GET …/aggregate`). Un `chart` sans `measure` dessine les rangées écrites dans l'écran.
- Défaut corrigé au passage : à 390 px, le sélecteur de persona de la barre d'essai (libellés longs de `conges`) faisait déborder la page de 66 px (`.df-essai-persona`, `.df-essai-groupe`).
- Vérifié : `npm run build` sans erreur ; Vitest 16 fichiers, 189 tests verts (`graphique.test.ts`, `agregats.test.ts`, `Agregat.test.tsx` ajoutés) ; Playwright 101 tests verts en 8,0 min, dont 3 parcours du tableau de bord de `conges` (`e2e/conges.spec.ts`, serveur de référence sur 18105 : DRH, chef de service, 390 px sans débordement ni libellé tronqué).
- Captures : `docs/captures/client-web/conges-01-tableau-de-bord.png` (1280 px) et `conges-02-tableau-de-bord-telephone.png` (390 px).

## En cours

- Rien.

## Reste à faire

- Joueur de scénarios : jouer l'action `aggregate` à l'écran (les 24 scénarios de `conges` ne sont pas encore rejoués par Playwright).
- Indicateur compté sans `measure` : passer de `GET …?size=1` à `GET …/aggregate?measure=count`.
- Lignes d'une composition : la colonne Quantité s'aligne à gauche dans la saisie alors que son titre est à droite. Les colonnes larges obligent à faire défiler le tableau horizontalement dès 1280 px.
- wf `list` avec `rows: "Simple|Liste"` (rangées écrites dans la chaîne) : la liste affiche « Aucun élément ».
- Vue calendrier et étapes guidées pour les modèles d'écran `calendar` et `wizard`.
- OIDC contre un fournisseur d'identité réel.
- Découpage du paquet JavaScript par page (1,7 Mo, 543 Ko compressé).

## Choix

- Versions : React 19.3, Ant Design 6.7, TanStack Query 5, React Router 8, Vite 8, TypeScript 7, Vitest 5.
- Playwright 1.63.0, la version qui correspond au Chromium installé ; l'exécutable est lu dans `DEFAR_CHROMIUM`.
- Toute écriture est précédée d'un appel à `POST …/validate`, toute transition d'un appel à `POST …/transitions/{t}/validate` : une saisie invalide est signalée sans réponse 422.
- Transition non permise : masquée, sauf motif `condition` (`_allowed.unavailable`) : bouton désactivé, motif en infobulle sur une enveloppe atteignable au clavier (un bouton désactivé ne reçoit ni survol ni focus).
- Nombres : au plus l'échelle du modèle, sans zéros forcés. Montants : échelle du modèle si elle est donnée ; sinon, au moins les décimales usuelles de la devise, sans jamais masquer de centimes.
- Pas de bornes min/max dans les champs numériques : le serveur valide et explique.
- L'instant de l'horloge d'essai est lu par `GET /api/essai/horloge` (`{ instant, frozen }`) ; « (horloge réelle) » s'affiche quand elle n'est pas figée.
- Un composant de saisie wf qui porte un `bind` devient un champ du modèle.
- Un `stepper` dont les étapes reprennent les libellés des états du workflow suit l'état de l'enregistrement.
- Fuseau : les dates sont saisies et relues dans le fuseau de l'application, jamais dans celui du navigateur. Les tests tournent avec le navigateur en Asia/Tokyo et l'application en Africa/Dakar.
