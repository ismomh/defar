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

## Calendrier, assistant et découpage du paquet (7 décembre 2026)

- Modèle d'écran `calendar` : `rendu/Calendrier.tsx` (vues Mois, Semaine, Liste ; planning par `lane` ; légende des couleurs ; bandeau au-delà de 200 ; vue et date dans l'adresse ; vue Liste forcée sous 576 px), logique pure `modele/calendrier.ts` (port de `src/calendrier.js`, 49 tests dont les vecteurs `tests/vecteurs/calendrier.json`).
- Modèle d'écran `wizard` : `rendu/Assistant.tsx` et `ecrans/assistant.ts` (étape dans l'adresse, `POST /api/screens/…/validate?step=n` à « Suivant », focus sur le premier champ en erreur ou sur le titre de l'étape, étapes masquées par `when` barrées et sautées, récapitulatif en lecture avec « Modifier », boutons qui écrivent à la dernière étape seulement, en-tête compact et pied collé à 390 px).
- Transition dès la création (`_allowed` de `…/defaults`, `POST …?transition=t`) sur un formulaire comme dans un assistant ; conditions d'affichage calculées avec les compositions ; rang des écrans aligné sur le serveur (`wizard` 2).
- Joueur de scénarios : actions `calendar`, `validate`, `aggregate`, et `create` avec `transition` (par l'assistant, étape par étape) ; scénarios de `conges` rejoués (`e2e/scenarios-conges.spec.ts`). Défaut du joueur corrigé : une liste lue à l'écran prenait le premier tableau de la page, agrégé compris.
- Indicateur compté sans `measure` : `GET …/aggregate?measure=count` (repli sur la liste si l'agrégat refuse le filtre, `400`). wf `list` : `rows` écrites dans une chaîne (« Simple|Liste ») ou une liste de lignes.
- Défauts trouvés en regardant les captures et corrigés : mois en majuscule dans la vue Liste (« Mardi 5 Janvier », `text-transform: capitalize`) ; lien « Modifier » offert sur un attribut calculé du récapitulatif ; vue Liste ouverte depuis une adresse `?vue=mois` qui montrait la semaine.
- Défaut du moteur de référence trouvé par `e2e/achats.spec.ts` et corrigé (`src/execution/magasin.js`, règle ajoutée à `docs/execution.md`) : après une validation à blanc ou une écriture refusée, les lignes d'une composition revenaient dans un autre ordre (l'annulation remettait l'enregistrement retiré en fin de `Map`) ; la lecture trie désormais par ordre de création.
- Vérifié : `npm run build` sans erreur ; Vitest 17 fichiers, 239 tests verts ; Playwright 143 tests verts, 0 échec, en 18,2 min (dont `e2e/planning.spec.ts` 5, `e2e/assistant-achats.spec.ts` 3, 2 parcours de calendrier dans `e2e/conges.spec.ts` et les 20 scénarios de `conges` rejoués par le joueur) ; `npm test` à la racine : 1 792 tests verts (dont `tests/execution-magasin.test.js`).
- Captures : `docs/captures/client-web/salles-08-planning-semaine.png`, `salles-09-planning-telephone.png`, `conges-03-calendrier-des-absences.png`, `achats-05-assistant-etape-refusee.png`, `achats-06-assistant-recapitulatif.png`, `achats-07-assistant-telephone.png`.
- Choix : en-tête d'étapes fait maison (`<nav aria-label="Étapes"><ol>`, boutons `aria-current="step"`) plutôt que `Steps` d'Ant Design prévu par la conception : `Steps` dessine des `div` sans liste ni bouton atteignable au clavier.

### Découpage du paquet

Pages et composants lourds chargés à la demande (`import()`) : page d'écran et registre des composants, « Mes tâches », barre du mode essai, bibliothèque OIDC, agrégats et graphiques, calendrier, assistant ; React, routeur et TanStack Query dans un morceau `react` stable. Ant Design n'est pas regroupé (un groupe le chargerait en entier dès la connexion). Mesure par `vite build` puis fermeture des imports statiques de chaque point d'entrée (gzip niveau 9) :

| JavaScript chargé | Avant (un seul paquet) | Après |
| --- | --- | --- |
| Page de connexion | 1 755 Ko (gzip 546 Ko), 1 fichier | 1 128 Ko (gzip 360 Ko), 13 fichiers : −36 % |
| Première page d'écran (sans agrégat, calendrier ni assistant) | 1 755 Ko (gzip 546 Ko) | 1 680 Ko (gzip 538 Ko) : −4 % |
| Application OIDC (hors essai) | bibliothèque OIDC et barre d'essai comprises | sans elles : −72 Ko |
| Total construit | 1 778 Ko | 1 795 Ko en 24 fichiers |

Le gain d'une page d'écran reste faible : Ant Design (formulaires, tableaux, sélecteurs de date) et le registre des composants lui sont nécessaires. Le cache y gagne : une nouvelle version du client ne fait plus retélécharger React (351 Ko).

## Relecture adverse du calendrier et de l'assistant (7 décembre 2026)

Défauts prouvés par un test qui échouait (`src/rendu/EcransModeles.test.tsx`, 3 tests ; le banc accepte
désormais `template`, `adresse` et `delai`), puis corrigés :

- **Date impossible dans l'adresse** (`?vue=semaine&date=2027-02-31`, `0000-01-01`, `2027-02-29`,
  `9999-12-31`) : la fenêtre du calendrier se calculait sur une date illisible et l'écran cassait. La date
  n'est retenue que si `lireDate` la lit et que l'année est entre 1000 et 9998 ; sinon le calendrier s'ouvre
  sur aujourd'hui (`Calendrier.tsx`).
- **Double clic sur le bouton de fin d'un assistant** : deux `validate?step=N` puis deux enregistrements
  (deux créations en création). La vérification de la dernière étape est gardée par un verrou
  (`Assistant.tsx`) et le contexte d'assistant expose `occupe`, qui désactive les boutons du slot `actions`
  pendant la vérification (`Bouton.tsx`, `contexte.ts`).

Relu sans défaut : libellés et titres du calendrier (échappés par React, nom accessible compris), couleur
et ligne d'un élément tirées seulement des attributs servis (`placable` de `/api/meta/app`), fenêtre
toujours bornée (`size=200`), rendu à 390 px (vue Liste forcée, pied d'assistant collé : parcours Playwright `planning`, `conges` et
`assistant-achats`, verts).

Vérifié : `npx tsc` et `npm run build` sans erreur ; Vitest 18 fichiers, 242 tests, 0 échec ; Playwright
contre le serveur d'essai de référence : 141 réussis, 2 échecs intermittents sans lien avec le calendrier ni
l'assistant (rejoués avec `--repeat-each 3` : « suppression » 3/3, « achats:commande-controlee » 2/3, la liste
« Fournisseur retenu » de la fenêtre « Commander » restant vide).

Points ouverts :

- Les conditions d'affichage sont recalculées 350 ms après la dernière saisie : « Suivant » peut partir sur
  des conditions d'avant la frappe ; la validation finale du serveur reste la garde.
- `achats:commande-controlee` instable dans Playwright (voir plus haut) : à stabiliser dans le joueur.

## Paramètres applicatifs (9 décembre 2026)

Étape 5 de `docs/conception-parametres.md` (note « Étape 5 réalisée », avec ses écarts) ; `docs/client-web.md`, « Paramètres applicatifs ».

- Page générique `/parametres` (`coquille/Parametres.tsx`, chargée à la demande ; mise en forme dans `modele/parametres.ts`) : n'existe que si `/api/meta/app` porte `settings` (sinon « Page introuvable » sans appel) ; entrée « Paramètres » du menu seulement si cette liste n'est pas vide, dans le groupe « Administration » du modèle s'il en a un ; fil d'Ariane « Paramètres ».
- Lecture pour tout connecté : une carte par paramètre (région nommée par son titre), libellé, description, valeur actuelle avec son unité, défaut livré, valeurs admises, « Valeur par défaut » ou « Modifiée ».
- Écriture avec le droit `write` : saisie par les composants des écrans (`Saisie`, attribut équivalent au paramètre), `PUT` avec la `_version` lue, « Revenir au défaut » après confirmation (`DELETE`). `422` : message du serveur sous le champ (`role="alert"`) ; `409` : alerte « Changé entre-temps », valeur relue ; sur « Enregistrer », saisie gardée et second envoi sur la nouvelle version ; sur « Revenir au défaut », saisie calée sur la valeur relue (relecture de l'étape 6 : l'ancienne valeur restait dans le champ et un clic l'aurait renvoyée) ; « Enregistrer » inactif tant que la saisie égale la valeur affichée. Tout ce qui a été lu est relu après un changement.
- Journal (droit `write`), lu à l'ouverture, paginé par 10 : « 10 → 8 », « Retour au défaut : 8 → 10 », « Fixé à 10 : ne suit plus le défaut livré » (entrée `before` = `after`, `reset` faux).
- Serveur (les deux moteurs) : `enums` de `/api/meta/app` sert aussi les énumérations des paramètres qu'aucun membre servi ne cite, pour que la page écrive leurs libellés.
- Joueur : l'étape `setting` d'un scénario se fait par la page (`ecran`) ; `forbidden` se constate à l'absence de saisie (`indirect`) ; une `version` imposée ou une valeur égale à celle affichée passent par l'API. Dans `conges`, l'étape de la DRH est faite à l'écran, les deux refus sont `indirect`.
- Vérifié : `npm run build` sans erreur ; Vitest 20 fichiers, **261 tests** (244 avant : `modele/parametres.test.ts` 5, `coquille/Parametres.test.tsx` 12 ; 262 après la relecture de l'étape 6, avec le `409` du retour au défaut) ; Playwright : `e2e/parametres-conges.spec.ts` (5 parcours : DRH avec 422, journal et retour au défaut ; 409 ; agent en lecture seule ; 390 px sans débordement ; joueur sur un scénario écrit dans le test, `range` à l'écran et `version` imposée par l'API), `e2e/essai.spec.ts` + 1 (gestion-salles sans paramètre : ni entrée ni appel) ; parcours complet (les trois applications, client construit, serveur de référence) : **158 réussis, 0 échec**, en 17,2 min (152 avant).
- Choix : bornes écrites au-dessus du champ, pas imposées par le composant ; pas de validation à blanc (le contrat n'en a pas pour un paramètre) ; fixer un paramètre à la valeur affichée n'est pas proposé (« Enregistrer » inactif tant que rien ne change).

## Historique des actes (chantier 18, étape 1, 14 décembre 2026)

Étape 1 de `docs/conception-documents.md` (section 12 ; note « Étape 1 réalisée », avec ses écarts) ; `docs/client-web.md`, « Historique ».

- Panneau « Historique » (`ecrans/Historique.tsx`, sous le panneau d'approbation de `PageEcran.tsx`) : replié, présent pour tout enregistrement d'une entité qui a un workflow ; le journal (`GET …/{id}/_history`, `api.historique`, clé `cles.historique`) est lu **à l'ouverture**, relu quand `_version` change, paginé par 50 (`TAILLE_DE_L_HISTORIQUE`).
- Une phrase par acte avec les libellés figés (« « Soumettre » : Brouillon → Soumise », « Étape « Chef de service » (Validation) rejetée », « Circuit « Visa » clos : rejeté »), la personne et l'instant, puis les valeurs lisibles (`valeursDeLEntree` : libellé du membre, lien par son affichage) ; le libellé d'une clôture est le sien (`circuitLabel`), à défaut celui des étapes du même tour de la page ; un journal vide dit que l'enregistrement a été chargé avec ses données.
- Joueur : le constat `history` d'un scénario se fait en ouvrant le panneau ; il compare la sorte et l'issue de chaque acte, dans l'ordre (le contenu complet est vérifié par l'exécuteur des scénarios).
- Vérifié : `npm run build` sans erreur ; Vitest **21 fichiers, 266 tests** (`ecrans/Historique.test.ts`, 4 : phrases, clôture nommée par son libellé, repli sur les étapes du même tour, valeurs) ; Playwright : parcours complet (les trois applications, client construit, serveur de référence), **159 parcours** (158 avant : le scénario `historique-d-une-validation` de gestion-salles).
- Limite : le panneau n'est pas rejoué contre `spring-react` par Playwright (les parcours tournent sur le serveur de référence). Depuis l'étape 2 du chantier 18 (14 décembre 2026), le socle sert `…/_history` dans la forme de la référence (`api.HistoriqueTest`, OpenAPI égal), et la chaîne rejoue les constats `history` au rang 3.

## Jetons du thème (chantier des documents, étape 6, 15 décembre 2026)

Étape 6 de `docs/conception-documents.md` (décision 10, section 7 ; note « Étape 6 réalisée ») ; `docs/client-web.md`, « Thème ».

- `SystemeDeDesign` (`api/types.ts`) gagne `secondaryColor` et `font` ; `logo` et `font` sont des chemins `/api/meta/assets/<empreinte>` servis par le serveur de l'application.
- Logo dans la coquille, avant le nom de l'application (`Coquille.tsx`, `df-logo`, sur fond clair) ; police déclarée par `@font-face` (famille `df-police-du-theme`), appliquée au jeton `fontFamily` d'Ant Design et au `body` (`--df-police`, `styles.css`), pile système en repli. `ressourceDuTheme` (`outils.ts`) n'accepte que les chemins du serveur ; toute autre valeur est ignorée.
- Vérifié : `npm run build` sans erreur ; Vitest **22 fichiers, 270 tests** (`App.test.ts` + 1 : chemins admis et refusés, famille et règle `@font-face`) ; Playwright, projet `epreuve-documents` : **2 parcours** (le nouveau : logo chargé dans la coquille, police chargée par `document.fonts`, appliquée au `body` et au menu).
- Limite : `secondaryColor` et `theme` ne sont pas appliqués (le bon le dit). Le parcours n'est pas rejoué contre `spring-react` (même raison que l'historique) ; le socle sert la route et les chemins dans la forme de la référence (`api.JetonsDuThemeTest`).

## Documents, étape 7 (15 décembre 2026)

Étape 7 de `docs/conception-documents.md` (amendement de la décision 8 du 15 décembre 2026, retenu par délégation, à revoir par Ismaël ; note « Étape 7 réalisée ») ; `docs/client-web.md`.

- Un attribut `renderOnly` lié par le seul `field` d'un formulaire du registre (écran `form` de l'entité du registre, même module) est rendu par `DepotRenduSeul` (`rendu/Saisie.tsx`, classe `df-depot-seul`) : choix du fichier et dépôt, sans aperçu, sans lien et sans lecture du fichier déposé (le spécimen n'est lu que par le rendu du document).
- Vérifié : `rendu/Rendu.test.tsx` (le champ d'un attribut `renderOnly` est un dépôt seul, sans lien ni image) ; Playwright, projet `epreuve-documents` : `e2e/documents.spec.ts`, **3 parcours** (le nouveau : l'administrateur dépose un spécimen par le formulaire du registre et aucune requête `GET /api/files/<id>` n'est émise).
- Limite : comme les jetons et l'historique, le parcours n'est pas rejoué contre `spring-react` ; le socle sert ce formulaire (`api.DocumentsALEssaiTest.leFormulaireDuRegistreSertLeChampDeDepotSeul`).
- Relecture de l'étape 7 (15 décembre 2026) : aucun changement du client ; les remarques portaient sur l'outillage, le studio et la migration de `spring-react`.

## Nouveaux écrans, lot L5-1 (22 décembre 2026)

- Thèmes clair et sombre, densités, coquille allégée, listes (filtres en pastilles, adresse, menu de ligne, états), fiche à côté de la liste,
  maître-détail sans fiche vide, selon la maquette UX-RT et les décisions DT-1 à DT-11 (registre, DA-18). Description : `docs/client-web.md`.
- Aucun changement du modèle, du contrat ni des serveurs. `spring-react` sert le même client ; `dotnet-react`, en pause, n'a pas été rejouée.
- Défaut trouvé sur les captures et corrigé : l'éditeur d'un filtre sur une relation montrait l'identifiant au lieu du nom.
- Restent (L5-2 et L5-3) : colonnes, ordre et largeur, vues enregistrées, « ou », regroupement, Split View redimensionnable, Center Peek, Ctrl+K.

## Conteneurs de la fiche, lot L5-2 (22 décembre 2026)

- Première partie : la même fiche à côté de la liste (posée dessus, largeur réglable), au centre ou en pleine page, avec sa saisie. Description : `docs/client-web.md`.
- Aucun changement du modèle, du contrat ni des serveurs.
- Deuxième partie : vue partagée, où la liste se rétrécit, et maître-détail à bord réglable, circuit et historique avec la fiche.
- Troisième partie : colonnes visibles, ordre et largeur, gardés dans le navigateur (`rendu/ReglageDesColonnes.tsx`).
- Quatrième partie : liste serrée et ouverture du dossier suivant en vue partagée (`LignesSerrees` et `noterTraitee` de `rendu/Tableau.tsx`).
- Cinquième partie : vues d'une liste en onglets et ouverture proposée par l'écran (`views` et `open`, DA-29, `rendu/vues.ts`).

## En cours

- Rien : L5-2 est fait côté client ; L5-3 reste à valider.

## Reste à faire

- Historique : rejouer le panneau contre le serveur Java (le socle sert `…/_history` depuis l'étape 2 du chantier 18 ; les parcours Playwright ne tournent que sur la référence).
- Paramètres applicatifs : la page `/parametres` n'a pas été rejouée contre le serveur Java (même raison que ci-dessous) ; sa parité de contrat est gardée côté socle par `ParametresApplicatifsTest`.
- Afficher les attributs calculés pendant une création (total d'un assistant) : demande que le serveur rende les valeurs calculées à la validation.
- Calendrier : vue jour, glisser-déposer ; plus de 200 éléments sur une période.
- Joueur : lire les rangées d'un agrégat sur le tableau ou le graphique dessiné (aujourd'hui par l'API).
- Lignes d'une composition : la colonne Quantité s'aligne à gauche dans la saisie alors que son titre est à droite. Les colonnes larges obligent à faire défiler le tableau horizontalement dès 1280 px.
- OIDC contre un fournisseur d'identité réel.
- Fiche d'un approbateur sans rôle sur l'entité (décision 15 de `docs/analyse-pilote-formulaires.md`, 8 décembre 2026) : le serveur, dans les deux moteurs, lui laisse lire l'enregistrement, télécharger ses pièces jointes, décider de son étape et évaluer les conditions d'affichage ; mais `/api/meta/app` (`src/execution/meta.js`, et son portage dans le socle) ne lui sert pas l'entité, et le client ne sait donc pas lui ouvrir la fiche (constaté sur la référence : `meta.entities` ne contient pas `achats:DemandeAchat` pour un chef de service privé de son rôle). À trancher puis faire : servir l'entité en lecture dans `/api/meta/app` à qui est approbateur d'au moins un de ses circuits, ou ouvrir la fiche depuis la tâche avec une description propre.
- Rejouer les parcours Playwright du calendrier et de l'assistant contre le serveur Java (`spring-react` sert désormais `validate?step` et `?transition`, voir son `AVANCEMENT.md`) : non fait ici, faute de moyen simple de servir le `dist/` du moment par le socle Java sans le refabriquer.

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
