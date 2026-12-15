# Client web générique

`clients/web/` est le client web de toute application defar : une seule base de code, aucune ligne
propre à une application. Il apprend tout de l'API décrite dans [`contrat-api.md`](contrat-api.md)
(`/api/meta/public`, `/api/meta/session`, `/api/meta/app`) et dessine les écrans du modèle. Il sert
le mode essai (aperçu du studio, serveur de référence) comme une application générée.

Pile : React 19, TypeScript strict, Vite, Ant Design 6, TanStack Query, React Router, Vitest, Playwright.

## Architecture

| Dossier (`src/`) | Rôle |
| --- | --- |
| `api/` | Types du contrat, client HTTP (erreurs RFC 9457 → `ErreurApi`), une méthode par point d'entrée |
| `session/` | Deux fournisseurs derrière une interface : essai (persona, HTTP Basic, `sessionStorage`) et OIDC (code d'autorisation avec PKCE, `oidc-client-ts`, retour sur `/oidc/retour`) |
| `formats/` | Dates, instants (dans le fuseau de l'application, jamais celui du navigateur), nombres, montants, tailles |
| `modele/` | Lecture du modèle servi : chemins de `bind`, déduction d'un champ, tableaux d'un écran, workflows, valeurs lues et écrites |
| `rendu/` | Moteur de rendu : nœuds wf normalisés, registre des composants, repli, champs, tableaux, boutons |
| `ecrans/` | Page d'un écran, formulaire (lecture, saisie, écriture), panneau d'approbation, pages d'erreur |
| `coquille/` | Barre du haut, menu, fil d'Ariane, tâches, notifications, paramètres applicatifs, connexion |
| `essai/` | Barre du mode essai (persona, horloge, réinitialisation), montrée si `trial` est vrai |

Démarrage : `meta/public` donne le nom, le thème, la langue, le fuseau, la devise et le mode
d'authentification ; une fois quelqu'un connecté, `meta/session` et `meta/app` donnent l'utilisateur et
le modèle qu'il voit. Les données lues sont gardées par utilisateur et invalidées après chaque écriture.

Routes : `/e/{module}/{écran}`, `/e/{module}/{écran}/nouveau`, `/e/{module}/{écran}/{id}`, `/taches`,
`/notifications`, `/parametres`. Sur un écran maître-détail, l'identifiant de l'adresse est la ligne choisie.

### Thème

Jetons du système de design servis par `meta/public` ([`metamodele.md`](metamodele.md), « Système de design » ;
[`conception-documents.md`](conception-documents.md), décision 10) :

- **Couleur principale** (`primaryColor`) : jeton `colorPrimary` d'Ant Design, en-tête, menu, liens, variable
  `--df-primaire` ; une valeur qui n'est pas hexadécimale est ignorée (`couleurPrimaire`, `App.tsx`).
- **Logo** (`logo`) : image dans la coquille, avant le nom de l'application (`Coquille.tsx`, classe `df-logo`,
  32 px de haut, sur un fond clair pour rester lisible sur la couleur de l'en-tête), sans texte de remplacement :
  le nom de l'application suit.
- **Police** (`font`) : déclarée par `@font-face` (famille `df-police-du-theme`, `font-display: swap`) dans une feuille
  ajoutée au document, puis appliquée au jeton `fontFamily` d'Ant Design et au `body` par la variable `--df-police`
  (`styles.css`) ; la pile système reste en repli derrière elle. Sans police déclarée, la pile système seule.
- Le client n'accepte pour le logo et la police que des chemins `/api/meta/assets/<empreinte>` du serveur de
  l'application (`ressourceDuTheme`, `outils.ts`) : toute autre valeur est ignorée. La politique de sécurité du
  contenu de `spring-react` (`img-src 'self'`, `font-src 'self'`) suffit donc.
- `secondaryColor` et `theme` ne sont pas appliqués (le bon de livraison le dit).

### Paramètres applicatifs

Page générique `/parametres` (`coquille/Parametres.tsx`, logique dans `modele/parametres.ts` ;
[`conception-parametres.md`](conception-parametres.md), décision 3), hors de toute fonctionnalité :

- Elle n'existe que si `/api/meta/app` porte la clé `settings` (le modèle déclare des paramètres) ; sinon,
  « Page introuvable » sans appel au serveur. L'entrée « Paramètres » du menu n'apparaît que si cette liste
  n'est pas vide (l'utilisateur peut modifier au moins un paramètre) ; elle rejoint le groupe
  « Administration » du modèle s'il en a un, sinon elle le crée en dernier. Sans écran, l'accueil y mène.
- Tout utilisateur connecté lit les valeurs (`GET /api/settings`), par module : libellé, description,
  valeur actuelle avec son unité, défaut livré, valeurs admises, « Valeur par défaut » ou « Modifiée ».
- Avec le droit `write` (`editable`) : saisie selon le type, avec les composants des écrans (nombre,
  montant, booléen, date, énumération), sans bornes dans le composant ; « Enregistrer » envoie `PUT` avec la
  `_version` lue ; « Revenir au défaut », après confirmation, envoie `DELETE`. Un refus `422` (type, bornes,
  code) s'affiche sous le champ ; un `409` (changé entre-temps) sur « Enregistrer » relit la valeur, garde
  la saisie et l'explique : un second « Enregistrer » part sur la nouvelle version. Un `409` sur « Revenir
  au défaut » relit la valeur et y cale la saisie : personne n'a saisi l'ancienne valeur, qui écraserait le
  changement de l'autre. « Enregistrer » reste inactif tant que la saisie égale la valeur affichée, conflit
  ou non. Tout ce qui a été lu est relu après
  un changement, puisqu'un paramètre change ce que le serveur rend ailleurs.
- Journal (droit `write`), lu à l'ouverture et paginé : quand, par qui, et le changement : « 10 → 8 »,
  « Retour au défaut : 8 → 10 », ou « Fixé à 10 : ne suit plus le défaut livré » pour l'entrée dont
  `before` et `after` sont égaux sans retour au défaut ([`contrat-api.md`](contrat-api.md)).
- Les libellés d'une énumération viennent de `enums` de `/api/meta/app`, qui sert aussi celles des
  paramètres ; à défaut, le code s'affiche.

### Reprise de données

Page générique `/reprise` « Reprise de données » (`coquille/Reprise.tsx`, phrases dans `modele/reprise.ts` ;
[`conception-reprise.md`](conception-reprise.md), décision 12), hors de toute fonctionnalité :

- Elle n'existe que pour un utilisateur à qui `/api/meta/session` annonce `imports: true` (au moins une
  reprise permise) ; sinon, « Page introuvable » sans appel au serveur. L'entrée « Reprise de données » du
  menu suit la même clé ; elle rejoint le groupe « Administration », après « Paramètres ». Sans écran ni
  paramètre, l'accueil y mène.
- Elle dit l'état de la fenêtre (ouverte, ouverte jusqu'au …, fermée) et liste les reprises permises
  (`GET /api/imports`), une carte chacune : libellé, description, format, entité reprise.
- Fenêtre ouverte : un sélecteur de fichier (CSV ou classeur, selon le format déclaré), « Contrôler »
  (`POST …/check`, rien n'est écrit), puis le compte rendu : une phrase (lignes lues, créées, mises à jour,
  inchangées, refusées, avertissements), les colonnes ignorées, et les lignes par issue (« Refusées »,
  « Avertissements », « Toutes », paginées, lues par `GET …/runs/{lot}?outcome=`), chaque ligne avec sa
  feuille et ses motifs par colonne. « Appliquer » n'est actif que pour un lot contrôlé sans refus, avec le
  fichier contrôlé encore choisi ; après confirmation, il envoie le même fichier (`POST …/apply`). Un refus
  rejugé à l'application (`422` `import-rejected`) montre le nouveau compte rendu ; un autre refus
  (`409` fichier changé, modèle changé, fenêtre fermée…) s'affiche dans la carte. Choisir un autre fichier
  efface le compte rendu : un lot est attaché à son fichier. Tout ce qui a été lu est relu après une
  application.
- Fenêtre fermée : ni fichier ni bouton ; le journal reste lisible.
- « Journal des lots », lu à l'ouverture et paginé : quand, par qui, état (« Contrôlé à blanc »,
  « Appliqué », « Refusé à l'application »), comptes, et « Voir le compte rendu ».
- **Marque** : la fiche d'un enregistrement repris porte, au-dessus de l'audit, « Repris par la reprise
  « … », par … le … » (« Mis à jour par … » pour une mise à jour), d'après `_import` ; le panneau
  « Historique » dit la création par reprise : « Création par la reprise « … », à l'état … ».
- Essai de bout en bout `e2e/reprise.spec.ts` sur `epreuve-reprise` (projet Playwright à part, port 18109) ;
  tests `coquille/Reprise.test.tsx` (serveur simulé) et `modele/reprise.test.ts`.

## Rendu des écrans

Le contenu d'un écran est au format JSON de wf : une chaîne (HTML, assaini avant affichage) ou un objet
à une clé, le nom du composant. `hidden` masque un nœud ; `when` le masque tant que le serveur n'a pas
répondu « vrai » pour la règle (`POST /api/screens/…/conditions`, réévalué pendant la saisie). Un
composant inconnu a un repli discret (mention et contenu) ; une erreur de dessin ne casse que son composant.

### Ajouts de la plateforme

| Composant ou attribut | Rendu |
| --- | --- |
| `field` + `bind` | Champ déduit du modèle : saisie d'après le type (texte, texte long, courriel, téléphone, adresse web, entier, décimal, montant avec devise, interrupteur, date, date-heure, heure, liste d'énumération, liste à recherche distante pour une relation, sélection multiple, dépôt de fichier ou d'image, lignes d'une composition). Libellé, aide, obligatoire et lecture seule viennent du modèle et de `_allowed`. Calculé, état, chemin à travers une relation : valeur en lecture. Dans un `heading` : la valeur seule (pastille d'état) |
| `input`, `select`, `checkbox`, `radio`, `switch` + `bind` | Même champ, présenté comme le composant le demande (boutons radio, case à cocher) |
| `table` / `list` + `bind` (liste de colonnes) | Données de l'entité de l'écran (ou `entity`) : pagination, tri (`sort`), recherche, filtres proposés (`filters`), filtre par règle (`filter`), ouverture d'une ligne (`screen`), lignes liées (`relation`), export CSV. Le tableau principal passe par le paramètre `screen` de l'API |
| `button` + `operation` | `create`, `save`, `delete`, `cancel`, `export`, `print` ; montré seulement si l'action est permise (droits de l'entité, `_allowed`) |
| `button` + `transition` | Montré si la transition est dans `_allowed.transitions` ; désactivé, le motif en infobulle, si `_allowed.unavailable` dit que seule sa condition manque (`condition`) ; masqué sinon (état, approbation en cours par d'autres, droit manquant). Fenêtre de saisie pour les attributs exigés (`requires`), confirmation pour une action définitive |
| `button` + `screen` / `opens` | Navigation vers un écran ; ouverture d'un `modal` ou d'un `drawer` |
| `kpi`, `badge` + `entity` / `filter` | Nombre d'enregistrements, compté par le serveur (`GET …/aggregate?measure=count`, avec la règle en `filter`) ; si l'agrégat refuse le filtre (`400`, règle non traduisible en requête), repli sur la liste (`GET …?size=1`, champ `total`) ; avec `bind`, valeur de l'enregistrement |
| `table` + `measure` (agrégé) | `GET …/aggregate` (`rendu/Agregat.tsx`, TanStack Query, clé `[application, 'donnees', 'agregat', entité, paramètres]`, invalidée avec les données) ; le `filter` envoyé combine la règle du composant et les filtres choisis par l'utilisateur (`filters`, même rangée qu'au-dessus d'une liste). Une colonne par entrée de `columns` de la réponse, en-têtes de l'attribut `columns` s'il en donne autant ; valeurs mises en forme selon le type servi (libellé d'énumération, `_display`, « février 2027 », nombres à la française, alignés à droite) ; groupe vide « Non renseigné », mesure vide « — » ; avec deux regroupements, la première colonne fusionnée sur ses rangées ; réponse tronquée : « N premiers groupes sur T » |
| `kpi` + `measure` | La valeur de l'unique rangée, mise en forme selon son type ; refus : « indisponible », le motif en infobulle |
| `chart` + `measure` | `Graphique` (`rendu/Graphique.tsx`, géométrie pure dans `rendu/graphique.ts`) : SVG dessiné en React, sans bibliothèque, même géométrie que `wf-chart` (barres, barres empilées, courbe, anneau). Premier regroupement en catégories, second en séries (dans l'ordre de déclaration d'une énumération) ; couleurs `--df-graphique-1` à `6` attribuées dans l'ordre des séries, hachures au-delà ; axe à partir de zéro ; infobulle (`<title>`) par marque ; légende dès deux séries et pour les secteurs ; `role="img"` et nom accessible « titre — résumé des valeurs ». À petite largeur, des barres verticales dont les libellés ne tiennent pas passent à l'horizontale |
| `chart` sans `measure` | Le même graphique, rangées écrites dans le contenu (« Libellé \| valeur [\| valeur…] »), comme `wf-chart` |
| `calendar` | `rendu/Calendrier.tsx`, logique pure dans `modele/calendrier.ts` (port de `src/calendrier.js`, mêmes vecteurs `tests/vecteurs/calendrier.json`). Aucun appel propre : la liste de l'entité (`size=200`, `sort=<from>`, `fields`, filtre = règle du composant ET filtres choisis ET fenêtre). Vues Mois (grille, trois éléments par jour puis « + n autres »), Semaine, Liste (jours non vides) ; avec `lane`, planning : une ligne par valeur (ordre des groupes d'un agrégat, « Non renseigné » en dernier), sous-lignes quand des éléments se chevauchent, barre continue pour un attribut `date`, pastille par jour pour une `datetime`. Couleur par rang de déclaration de l'énumération `color` (6 couleurs du thème) et légende. Date du jour : horloge d'essai, sinon maintenant, dans le fuseau de l'application. Vue et date dans l'adresse (`?vue=semaine&date=2027-01-04`) pour le calendrier principal d'un écran `calendar` (une date impossible, `2027-02-31`, ou hors des années 1000 à 9998 est ignorée : le calendrier s'ouvre sur aujourd'hui au lieu de casser l'écran) ; la vue Liste montre la fenêtre de la dernière vue mois ou semaine, y compris venue de l'adresse. Au-delà de 200 : bandeau « 200 éléments affichés sur N : choisissez la semaine ou filtrez ». Un élément est un lien (écran `screen` s'il est servi, sinon le premier écran de l'entité) nommé en entier (« Comité de direction, Teranga, mercredi 6 janvier 2027, 09:00 à 12:00, Validée »). Sous 576 px : vue Liste forcée, fenêtre gardée, choix de la vue replié |
| `wizard` / `step` | `rendu/Assistant.tsx`, logique pure dans `ecrans/assistant.ts`. Une étape à la fois, dans l'adresse (`?etape=2`, une entrée d'historique par étape). Membres d'une étape : premier segment des `bind` et relation des tableaux, à la première étape qui les lie. Étape visible : `when` vrai (conditions calculées avec les compositions) et contenu non vide ; une étape masquée reste dans l'en-tête, barrée « (non nécessaire) », et est sautée. « Suivant » appelle `POST /api/screens/{m}/{écran}/validate?step=n` : erreurs sur leurs champs (celles des étapes masquées ou sans champ en alerte de tête), retour à la plus petite étape en erreur, focus sur le premier champ en erreur ; sinon étape visible suivante, focus sur son titre `h2`, `document.title` « Étape 2 sur 4 — Lignes — … ». En création, on n'avance qu'étape par étape (retour libre) ; en modification, librement. Membre saisi à une étape précédente : en lecture, avec « Modifier » (retour à son étape). Les boutons du slot `actions` qui écrivent (`save`, `transition`) n'apparaissent qu'à la dernière étape visible et commencent par `validate?step=N` (pendant une vérification d'étape, ils sont désactivés et un second clic ne relance rien : un double clic ne crée pas deux enregistrements) ; les autres (`cancel`) toujours. Après une création : l'écran du bouton, sinon le premier écran non assistant de l'entité. Sous 576 px : en-tête compact « Étape 2 sur 4 : Lignes » avec une barre de progression, pied de page collé en bas, boutons pleine largeur |
| `stepper` | Suit l'état de l'enregistrement quand ses étapes reprennent les libellés des états du workflow |
| `avatar`, `progress` + `bind` | Initiales de la personne liée ; valeur de l'attribut |

### Composants wf

| Composants | Rendu |
| --- | --- |
| `heading`, `breadcrumb` | Titre (niveau, sous-titre, actions), fil d'Ariane |
| `row`, `columns`, `col`, `card`, `tabs`/`tab`, `accordion` | Mise en page ; un onglet qui contient un champ en erreur est signalé |
| `modal`, `drawer` | Fenêtre et panneau, fermés tant qu'un bouton `opens` ne les ouvre pas |
| `input`, `select`, `checkbox`, `radio`, `switch` sans `bind` | Saisie de maquette, sans effet sur les données |
| `table`, `list` sans `bind` | Rangées écrites dans l'écran ; pour `list`, à défaut de contenu, `rows` écrites dans une chaîne (« Simple\|Liste » : un élément par segment) ou une liste de lignes ; un `rows` numérique (lignes fictives de la maquette) ne dessine rien |
| `badge`, `alert`, `toast`, `note`, `kpi`, `empty`, `stepper`, `progress`, `timeline`, `dropdown`, `avatar`, `icon` | Équivalent Ant Design |
| `placeholder` | Zone réservée (graphique, image, carte) avec son libellé |
| `layout`, `device`, `marker`, `states`/`state` | Contenu seul : la coquille tient lieu de squelette |
| `nav`, `sidebar`, `toolbar`, `specs`, `flow` | Rien : éléments de pure maquette |

### Formulaires, workflow, erreurs

- Création : valeurs de `GET …/defaults`. Modification : `PATCH` des seuls attributs changés, avec `_version`.
- Chaque écriture est précédée de `POST …/validate` : les erreurs s'accrochent aux champs (y compris
  `lignes.2.quantite`), celles sans champ affiché vont dans l'alerte de tête. `409 conflict` propose de recharger.
- Quitter une saisie en cours demande confirmation.
- Un enregistrement en cours d'approbation montre son circuit (`_approval`) ; « Mes tâches » et son
  compteur mènent aux décisions attendues ; les états sont des pastilles colorées d'après le workflow.
- **Historique** (`src/ecrans/Historique.tsx`) : sous le panneau d'approbation, un enregistrement d'une entité
  qui a un workflow porte un panneau repliable « Historique ». Le journal (`GET …/{id}/_history`, 50 entrées
  par page) est lu **à l'ouverture du panneau**, pas avec l'enregistrement, puis relu quand `_version` change
  (transition, décision). Chaque acte s'y lit en une phrase avec les libellés figés (« « Soumettre » :
  Brouillon → Soumise », « Étape « Chef de service » (Validation) rejetée », « Circuit « Validation » clos :
  approuvé », le libellé du circuit étant celui que porte la clôture), la personne et l'instant, puis les
  valeurs lisibles (motif d'un refus) ; un journal vide dit
  que l'enregistrement a été chargé avec ses données. Le joueur Playwright vérifie le constat `history`
  des scénarios en ouvrant ce panneau (sorte et issue de chaque acte, dans l'ordre).
- **Documents** (`src/ecrans/Documents.tsx`, étape 4 du chantier des documents) : au-dessus du panneau
  « Historique », un enregistrement dont `_allowed.documents` n'est pas vide porte un bouton « Documents »
  qui ouvre un menu des documents permis, dans l'ordre de `documents` de l'entité dans `/api/meta/app`.
  Choisir un document l'obtient à la demande (`GET …/{id}/_documents/{nom}`) et le télécharge sous le nom
  « <libellé> - <désignation>.pdf » ; il porte « Document non définitif ». Un échec s'annonce par un message
  (« « Bon de sortie de matériel » n'a pas pu être produit : … »). Un document figé par une transition n'est
  pas dans ce menu : c'est la valeur de son attribut `file`, téléchargé depuis la fiche comme tout fichier.
  Essai de bout en bout `e2e/documents.spec.ts` sur `epreuve-documents` (projet Playwright à part, port 18107).
- Spécimen de signature (attribut `image` `renderOnly`, décision 8 amendée le 15 décembre 2026, retenue par
  délégation, à revoir par Ismaël) : le seul `field` lié à l'attribut, dans un écran `form` de l'entité du
  registre, sert au **dépôt seul** (`DepotRenduSeul`, `Saisie.tsx`) : choisir une image la dépose
  (`POST /api/files`) puis l'enregistre avec le formulaire ; le client n'en montre ni aperçu ni lien de
  téléchargement, seulement sa présentation `{ name, size, contentType }` (« Spécimen déposé : … »), puisque le
  serveur ne le sert à personne. Essai : `Rendu.test.tsx` et `e2e/documents.spec.ts` (écran « Nouveau
  spécimen » de `epreuve-documents`).
- Sans écran de formulaire pour une entité, un formulaire est généré depuis ses membres.
- Transition dès la création : `GET …/defaults` sert `_allowed` (`create`, `transitions`) ; un bouton de
  transition qui part de l'état initial s'affiche donc sur un formulaire neuf (ou à la dernière étape d'un
  assistant). Son clic valide (`POST …/validate`, sauf si l'assistant vient de valider sa dernière étape),
  puis `POST …/validate?transition=t` (un refus de garde, `409`, s'affiche en alerte de tête avec son
  motif), puis crée et déclenche en une seule écriture (`POST …?transition=t`) : rien n'est créé si la
  transition est refusée.
- Écran d'un enregistrement (lien d'une liste, d'une tâche, d'un calendrier) : rang `form`/`detail` 0,
  `masterDetail` 1, `wizard` 2, `list` 3, les autres 4, comme le serveur ; un assistant ou un calendrier
  n'est donc choisi qu'à défaut de formulaire.
- Une transition est d'abord validée à blanc (`POST …/transitions/{t}/validate`) : ses erreurs s'affichent sans réponse 422. Une transition qui exige des attributs ouvre une fenêtre ; ses erreurs s'y affichent, champ par champ. Les erreurs qui ne portent pas sur un champ de la fenêtre (règle générale, champ du formulaire) s'affichent en tête de la fenêtre, avec « Fermer et corriger » quand un champ du formulaire est en cause ; elles restent signalées sur le formulaire.
- 403, 404, serveur injoignable : pages d'erreur en français, jamais une page blanche. Ouvrir `…/nouveau`
  sans le droit de créer affiche « Accès refusé » sans interroger le serveur.
- Session perdue (401) : retour à la connexion, avec un message qui le dit, puis à la page demandée.
- Une étape d'approbation sans approbateur possible est signalée « Bloquée ».

### Nombres, montants, dates

- Nombres : au plus l'échelle du modèle, sans zéros forcés (« 50 », « 12,5 ») ; la saisie arrondit à l'échelle.
- Montants : l'échelle du modèle si elle est donnée ; sinon, au moins les décimales usuelles de la devise,
  et jamais de centimes masqués (21 476,55 F CFA).
- Dates et instants : saisis et affichés dans le fuseau de l'application, jamais celui du navigateur
  (23:30 le 12 janvier à Dakar reste 2027-01-12T23:30:00Z, même pour un navigateur à Tokyo).

## Commandes

Depuis `clients/web/` :

```
npm install
npm run dev      # Vite sur le port 18102, /api relayé vers le serveur de référence (port 18101)
npm run build    # vérification des types puis construction de dist/
npm test         # tests unitaires (Vitest)
DEFAR_CHROMIUM=<chemin de chromium> npm run e2e   # parcours Playwright (construire d'abord)
```

Les scénarios du modèle (`scenarios.json`) sont rejoués à l'écran par `e2e/joueur.ts` (`scenarios-salles`,
`scenarios-achats` et `scenarios-conges.spec.ts`) : une étape se fait par l'interface (formulaire, bouton de
transition, liste, recherche, tâches, barre d'essai) et chaque constat est classé `ecran`, `indirect` ou
`api` (ce qu'aucun écran ne montre : événements, notifications, liste filtrée qu'aucun écran ne reprend).
Actions du calendrier et de l'assistant : `calendar` ouvre le calendrier sur la période quand c'est une
semaine ou un mois civil du calendrier principal de l'écran (`?vue=…&date=…`) et lit `data-total`, les
lignes du planning (`data-ligne`) et les éléments de la vue Liste (`data-enregistrement`) ; une autre
période est lue par la liste filtrée, comme le client la demande ; un calendrier non servi se constate à
l'écran (`forbidden`). `validate` parcourt l'assistant jusqu'à l'étape (saisies de chaque étape, puis
« Suivant ») et compare l'ensemble exact des erreurs de `validate?step=n` à celles attendues (la dernière
étape par son bouton de fin, seulement si des erreurs sont attendues : rien ne s'écrit alors) ; il passe
par l'API quand les valeurs portent sur des étapes ultérieures. `create` avec `transition` passe par
l'assistant de l'entité s'il porte le bouton, étape par étape, sinon par le formulaire. `aggregate` compare
les rangées par l'API (le rendu des agrégats est couvert par `e2e/conges.spec.ts`) et constate à l'écran
un composant non servi. Primitives d'exécution (minuteurs, appels sortants) : le joueur transmet les
simulations `services` du scénario à `POST /api/essai/reinitialiser`, contrôle `called` par
`GET /api/essai/appels` (ensemble exact, comme l'exécuteur de référence ; sans `called`, une tentative
`failed` fait échouer l'étape) et, quand le modèle a des minuteurs ou des services, fait une attente `wait`
en un seul appel à l'horloge (constat `api`) : la barre d'essai la découperait en plusieurs passages (« + 1
jour », puis « + 1 heure »), qui traiteraient les échéances à d'autres instants (`docs/execution.md`,
« Passage à l'essai »). Paramètres applicatifs : le joueur transmet les `settings` du scénario à la
réinitialisation et fait une étape `setting` par la page `/parametres` (saisie dans la carte du paramètre,
« Enregistrer », valeur relue ; refus `range` ou `format` constaté au message sous le champ) ; `forbidden` se
constate à ce que la carte ne propose aucune saisie (`indirect`, vérifié par l'API) ; une étape qui impose
sa `version` (conflit simulé) passe par l'API, la page envoyant toujours la version qu'elle vient de lire
(`e2e/parametres-conges.spec.ts`). `DEFAR_COUVERTURE=<dossier>` écrit un fichier de couverture par
scénario. `e2e/robustesse.spec.ts` couvre ce qui casse d'habitude : double clic, retour arrière,
rechargement d'une page profonde, 401, 500, serveur injoignable, liste vide ou très longue, dates autour
de minuit, changement de persona en pleine saisie, fenêtre de 390 px.

Servir le client construit : `node bin/essayer.js examples/gestion-salles -c examples/catalogue --interface clients/web/dist`.
Les parcours Playwright lancent eux-mêmes leurs serveurs de référence (gestion-salles sur 18101,
suivi-achats sur 18103, conges sur 18105, epreuve-documents sur 18107, epreuve-reprise sur 18109) et exigent une console du navigateur sans erreur ni avertissement.

Captures (deviceScaleFactor 2) dans [`captures/client-web/`](captures/client-web/) : choix du persona, liste,
erreurs de saisie, tâches, circuit d'approbation, barre d'essai, téléphone (gestion-salles) ; pilotage,
demande et ses lignes, circuit à plusieurs étapes, fenêtre de commande (suivi-achats) ; tableau de bord
agrégé à 1280 et 390 px (conges) ; planning des salles (semaine, vue Liste à 390 px), calendrier des
absences (mois), assistant de demande d'achat (étape refusée, récapitulatif, 390 px).

## Limites

- Lignes d'une composition : saisissables (entité enfant servie avec `compositionOf`). Les colonnes
  nombreuses font défiler le tableau horizontalement.
- wf `list` dont les rangées sont écrites dans une chaîne (`rows: "A|B"`) : affichée vide.
- Calendrier : pas de vue jour ni de glisser-déposer ; plus de 200 éléments sur la période ne sont pas tous dessinés (bandeau). Assistant : pas de brouillon automatique entre deux visites (« Enregistrer en brouillon » enregistre, comme un formulaire) ; un attribut calculé (total, jours ouvrés) reste « — » jusqu'à l'enregistrement, comme sur un formulaire neuf (la validation d'une étape ne rend pas les valeurs calculées).
- `placeholder` de type graphique : zone réservée (les graphiques s'écrivent avec `chart`).
- Le joueur de scénarios compare les rangées d'un agrégat par l'API, pas sur le tableau ou le graphique dessiné.
- Interface en français seulement ; nombres et dates suivent la langue du modèle.
- OIDC : testé par tests unitaires (réglages, demande PKCE, reprise, renouvellement, déconnexion), pas contre un fournisseur d'identité réel.
- Notifications et compteur de tâches : rafraîchis par interrogation périodique, pas de poussée du serveur.
- Export CSV limité aux 5 000 premières lignes. Une cellule qu'un tableur prendrait pour une formule (`=`, `+`, `-`, `@`, tabulation ou retour chariot en tête) est préfixée d'une apostrophe ; un nombre signé reste tel quel.

## Découpage du paquet

Les pages et les composants lourds sont chargés à la demande (`import()`), avec un squelette pendant le
chargement : la page d'écran et son registre de composants (`App.tsx`, `rendu/index.ts` enregistré par
`PageEcran`), « Mes tâches », « Paramètres », la barre du mode essai (seulement pour une application à l'essai), la
bibliothèque OIDC (seulement au premier appel du fournisseur d'identité), les agrégats et graphiques, le
calendrier, l'assistant. React, le routeur et TanStack Query forment un morceau à part (`react`), stable
d'une version du client à l'autre. Ant Design n'est pas regroupé : un groupe le chargerait en entier dès la
page de connexion. Mesures dans `clients/web/AVANCEMENT.md`.
