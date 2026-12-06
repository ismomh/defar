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
| `coquille/` | Barre du haut, menu, fil d'Ariane, tâches, notifications, connexion |
| `essai/` | Barre du mode essai (persona, horloge, réinitialisation), montrée si `trial` est vrai |

Démarrage : `meta/public` donne le nom, le thème, la langue, le fuseau, la devise et le mode
d'authentification ; une fois quelqu'un connecté, `meta/session` et `meta/app` donnent l'utilisateur et
le modèle qu'il voit. Les données lues sont gardées par utilisateur et invalidées après chaque écriture.

Routes : `/e/{module}/{écran}`, `/e/{module}/{écran}/nouveau`, `/e/{module}/{écran}/{id}`, `/taches`,
`/notifications`. Sur un écran maître-détail, l'identifiant de l'adresse est la ligne choisie.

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
| `kpi`, `badge` + `entity` / `filter` | Nombre d'enregistrements (lu par `GET …?size=1`, champ `total`) ; avec `bind`, valeur de l'enregistrement |
| `table` + `measure` (agrégé) | `GET …/aggregate` (`rendu/Agregat.tsx`, TanStack Query, clé `[application, 'donnees', 'agregat', entité, paramètres]`, invalidée avec les données) ; le `filter` envoyé combine la règle du composant et les filtres choisis par l'utilisateur (`filters`, même rangée qu'au-dessus d'une liste). Une colonne par entrée de `columns` de la réponse, en-têtes de l'attribut `columns` s'il en donne autant ; valeurs mises en forme selon le type servi (libellé d'énumération, `_display`, « février 2027 », nombres à la française, alignés à droite) ; groupe vide « Non renseigné », mesure vide « — » ; avec deux regroupements, la première colonne fusionnée sur ses rangées ; réponse tronquée : « N premiers groupes sur T » |
| `kpi` + `measure` | La valeur de l'unique rangée, mise en forme selon son type ; refus : « indisponible », le motif en infobulle |
| `chart` + `measure` | `Graphique` (`rendu/Graphique.tsx`, géométrie pure dans `rendu/graphique.ts`) : SVG dessiné en React, sans bibliothèque, même géométrie que `wf-chart` (barres, barres empilées, courbe, anneau). Premier regroupement en catégories, second en séries (dans l'ordre de déclaration d'une énumération) ; couleurs `--df-graphique-1` à `6` attribuées dans l'ordre des séries, hachures au-delà ; axe à partir de zéro ; infobulle (`<title>`) par marque ; légende dès deux séries et pour les secteurs ; `role="img"` et nom accessible « titre — résumé des valeurs ». À petite largeur, des barres verticales dont les libellés ne tiennent pas passent à l'horizontale |
| `chart` sans `measure` | Le même graphique, rangées écrites dans le contenu (« Libellé \| valeur [\| valeur…] »), comme `wf-chart` |
| `stepper` | Suit l'état de l'enregistrement quand ses étapes reprennent les libellés des états du workflow |
| `avatar`, `progress` + `bind` | Initiales de la personne liée ; valeur de l'attribut |

### Composants wf

| Composants | Rendu |
| --- | --- |
| `heading`, `breadcrumb` | Titre (niveau, sous-titre, actions), fil d'Ariane |
| `row`, `columns`, `col`, `card`, `tabs`/`tab`, `accordion` | Mise en page ; un onglet qui contient un champ en erreur est signalé |
| `modal`, `drawer` | Fenêtre et panneau, fermés tant qu'un bouton `opens` ne les ouvre pas |
| `input`, `select`, `checkbox`, `radio`, `switch` sans `bind` | Saisie de maquette, sans effet sur les données |
| `table`, `list` sans `bind` | Rangées écrites dans l'écran |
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
- Sans écran de formulaire pour une entité, un formulaire est généré depuis ses membres.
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

Les scénarios du modèle (`scenarios.json`) sont rejoués à l'écran par `e2e/joueur.ts` : une étape se fait
par l'interface (formulaire, bouton de transition, liste, recherche, tâches, barre d'essai) et chaque
constat est classé `ecran`, `indirect` ou `api` (ce qu'aucun écran ne montre : événements, notifications,
liste filtrée qu'aucun écran ne reprend). `DEFAR_COUVERTURE=<dossier>` écrit un fichier de couverture par
scénario. `e2e/robustesse.spec.ts` couvre ce qui casse d'habitude : double clic, retour arrière,
rechargement d'une page profonde, 401, 500, serveur injoignable, liste vide ou très longue, dates autour
de minuit, changement de persona en pleine saisie, fenêtre de 390 px.

Servir le client construit : `node bin/essayer.js examples/gestion-salles -c examples/catalogue --interface clients/web/dist`.
Les parcours Playwright lancent eux-mêmes trois serveurs de référence (gestion-salles sur 18101,
suivi-achats sur 18103, conges sur 18105) et exigent une console du navigateur sans erreur ni avertissement.

Captures (deviceScaleFactor 2) dans [`captures/client-web/`](captures/client-web/) : choix du persona, liste,
erreurs de saisie, tâches, circuit d'approbation, barre d'essai, téléphone (gestion-salles) ; pilotage,
demande et ses lignes, circuit à plusieurs étapes, fenêtre de commande (suivi-achats) ; tableau de bord
agrégé à 1280 et 390 px (conges).

## Limites

- Lignes d'une composition : saisissables (entité enfant servie avec `compositionOf`). Les colonnes
  nombreuses font défiler le tableau horizontalement.
- wf `list` dont les rangées sont écrites dans une chaîne (`rows: "A|B"`) : affichée vide.
- Modèles d'écran `calendar` et `wizard` : dessinés comme un écran ordinaire (pas de vue calendrier, pas d'étapes guidées).
- `placeholder` de type graphique : zone réservée (les graphiques s'écrivent avec `chart`). Un indicateur compté sans `measure` lit encore la liste (`size=1`) au lieu de `…/aggregate?measure=count` : même nombre, requête un peu plus lourde.
- Le joueur de scénarios ne joue pas encore l'action `aggregate` à l'écran : les scénarios de `conges` ne sont pas rejoués par Playwright ; le tableau de bord est couvert par des parcours écrits à la main (`e2e/conges.spec.ts`).
- Interface en français seulement ; nombres et dates suivent la langue du modèle.
- OIDC : testé par tests unitaires (réglages, demande PKCE, reprise, renouvellement, déconnexion), pas contre un fournisseur d'identité réel.
- Notifications et compteur de tâches : rafraîchis par interrogation périodique, pas de poussée du serveur.
- Export CSV limité aux 5 000 premières lignes. Un seul paquet JavaScript (pas de découpage par page).
