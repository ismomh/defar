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
| `theme/` | Jetons des applications (`jetons.ts`), préférences d'apparence (`apparence.ts`), application à la page (`appliquer.ts`), police Inter embarquée |
| `galerie/` | Page de démonstration des états d'une liste et d'une fiche, en développement seulement |
| `rendu/` | Moteur de rendu : nœuds wf normalisés, registre des composants, repli, champs, tableaux, boutons |
| `ecrans/` | Page d'un écran, formulaire (lecture, saisie, écriture), panneau d'approbation, pages d'erreur |
| `coquille/` | Barre du haut, menu, fil d'Ariane, tâches, notifications, paramètres applicatifs, connexion |
| `essai/` | Barre du mode essai (persona, horloge, réinitialisation), montrée si `trial` est vrai ; échanges avec le studio qui mène l'essai (`studio.ts`) et « Pourquoi ? » (`pourquoi.tsx`, `PanneauPourquoi.tsx`), seulement si `/api/meta/public` porte `studio` : jamais dans une application livrée |

Démarrage : `meta/public` donne le nom, le thème, la langue, le fuseau, la devise et le mode
d'authentification ; une fois quelqu'un connecté, `meta/session` et `meta/app` donnent l'utilisateur et
le modèle qu'il voit. Les données lues sont gardées par utilisateur et invalidées après chaque écriture.

Routes : `/e/{module}/{écran}`, `/e/{module}/{écran}/nouveau`, `/e/{module}/{écran}/{id}`, `/taches`,
`/notifications`, `/notifications/<id>` (lien d'un courriel : marque la notification lue, puis ouvre son enregistrement), `/parametres`. Sur un écran maître-détail, l'identifiant de l'adresse est la ligne choisie.

### Thème

Un thème d'organisation servi par `/api/meta/public` (`theme`) remplace les jetons standard un à un (`couleursDuTheme` et `accentApplique`,
`theme/jetons.ts`) avant le seul `ConfigProvider` ; sa marque l'emporte sur `designSystem.primaryColor`, son filet (`band`) se pose en haut de
la coquille ([`conception-themes-organisation.md`](conception-themes-organisation.md)).

Jetons du système de design servis par `meta/public` ([`metamodele.md`](metamodele.md), « Système de design » ;
[`conception-documents.md`](conception-documents.md), décision 10) :

- **Couleur principale** (`primaryColor`) : accent de l'application (jeton `colorPrimary` d'Ant Design, bouton principal,
  entrée de menu active, liens, variables `--df-*`). Une couleur trop claire ou trop sombre est ajustée pour garder un contraste
  d'au moins 4,5:1 dans les deux thèmes (`accentDuTheme`, `theme/jetons.ts`) ; une valeur qui n'est pas hexadécimale est ignorée.
- **Logo** (`logo`) : image dans la coquille, avant le nom de l'application (`Coquille.tsx`, classe `df-logo`,
  32 px de haut, sur un fond clair pour rester lisible sur la couleur de l'en-tête), sans texte de remplacement :
  le nom de l'application suit.
- **Police** (`font`) : déclarée par `@font-face` (famille `df-police-du-theme`, `font-display: swap`) dans une feuille
  ajoutée au document, puis appliquée au jeton `fontFamily` d'Ant Design et au `body` par la variable `--df-police`
  (`styles.css`) ; la pile système reste en repli derrière elle. Sans police déclarée, Inter, embarquée dans le client (licence OFL jointe).
- Le client n'accepte pour le logo et la police que des chemins `/api/meta/assets/<empreinte>` du serveur de
  l'application (`ressourceDuTheme`, `outils.ts`) : toute autre valeur est ignorée. La politique de sécurité du
  contenu de `spring-react` (`img-src 'self'`, `font-src 'self'`) suffit donc.
- `secondaryColor` et `theme` ne sont pas appliqués (le bon de livraison le dit).

**Thèmes et densités** (lot L5-1, maquette UX-RT). Les valeurs viennent du système de design des applications
([`design/systeme-applications/tokens.json`](design/systeme-applications/tokens.json)) ; `theme/jetons.test.ts` compare le client à ce
fichier et tient les contrastes. Le menu du compte offre le thème (clair, sombre, celui du système) et la densité (compacte,
confortable) ; le menu latéral se replie en icônes. Ces préférences sont gardées dans le navigateur (`localStorage`), par application et par
utilisateur, sans aucune valeur de donnée. L'impression est toujours en clair ; l'animation du panneau respecte « mouvement réduit ».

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

### Remplacements

Page générique `/remplacements` (`coquille/Remplacements.tsx`, phrases et calculs dans `modele/remplacements.ts` ;
[`conception-remplacements.md`](conception-remplacements.md), maquette [UX-I](design/maquettes/UX-I/README.md)), ouverte depuis le
menu de la personne, hors de toute fonctionnalité :

- Elle n'existe que si `/api/meta/app` porte la clé `replacements` (un circuit au moins admet un remplaçant).
- « Nommer un remplaçant » : une personne trouvée par recherche, deux dates, et les modules concernés s'il y en a plusieurs. La
  recherche écarte la personne elle-même et qui n'a pas le rôle demandé ; les refus du serveur s'affichent sous leur champ.
- Arrêter un remplacement se confirme dans sa ligne ; qui remplace peut l'arrêter aussi.
- Qui a le droit de gérer les remplacements a deux vues, « Ceux que je gère » (nommer à la place d'autrui) et « Les miens »
  (`?vue=miens` ; `&nommer=1` ouvre le formulaire).
- « Mes tâches » dit qui l'on remplace et jusqu'à quand (`BandeauDesRemplacements.tsx`), et pour qui chaque tâche attend. Une tâche
  dont aucun écran du profil ne montre la demande le dit, sans lien.
- La fiche, le circuit et l'historique nomment les deux personnes : qui a décidé, et qui a été remplacé.
- **Boutons de décision.** Remplacer quelqu'un ne donne aucun écran de plus (décision D1). Si l'écran du remplaçant n'a pas les
  boutons d'accord et de refus, le bandeau « Votre décision est attendue » les porte (`decisionsSansBouton`), et seulement
  ceux que le serveur lui permet.

### Reprise de données

Page générique `/reprise` (maquette UX-R1, validée par Ismaël le 17 décembre 2026 avec corrections ; contrat :
[`contrat-api.md`](contrat-api.md), « Reprise de données ») ; code : `src/coquille/Reprise.tsx`, phrases dans
`src/modele/reprise.ts`. L'entrée « Reprise de données » rejoint le groupe « Administration » quand `/api/meta/session`
porte `imports: true` ; ouverte par un lien sans reprise permise, la page dit « Vous n'avez pas accès à la reprise de
données ».

- **Liste** : bandeau de la fenêtre (`window.open`, `until`, motif `reason`), reprises dans l'ordre conseillé (`after`),
  « À faire après » (un conseil, jamais un blocage), dernière application (`lastApplied`).
- **Page d'une reprise** (`/reprise/{module}/{nom}`) : format attendu (séparateur, encodage, limites) et colonnes
  attendues avec ce qu'elles doivent contenir, d'après `columns` ; exemptions en vigueur ; dépôt d'un fichier (un
  classeur ou un fichier trop gros est refusé avant l'envoi, le serveur gardant son propre refus) ; « Contrôler sans
  écrire » ; journal des fichiers. Pendant le traitement, « contrôle en cours » ou « écriture en cours », sans
  pourcentage ; `409 import-busy` : « Un autre fichier est en cours pour cette reprise ».
- **Compte rendu d'un lot** (`/reprise/{module}/{nom}/lots/{lot}`) : comptes, colonnes ignorées, exemptions, lignes
  refusées, à avertissement ou toutes (`outcome`), filtre par colonne avec ses comptes (`column`, `columns`), une
  rangée par remarque, lien vers l'enregistrement d'une ligne qui en cite un ; compte rendu CSV téléchargé.
- **Application** : fenêtre de confirmation sur le plan du contrôle ; le même fichier est redéposé et son empreinte
  SHA-256 comparée dans le navigateur à celle du lot avant l'envoi (`plan` = empreinte du plan confirmé) ; seule la
  personne qui a contrôlé applique ; refus rendus en mots (`import-plan-changed` avec ses lignes, `import-rejected`,
  `import-stale`, `import-applied`…), rien n'étant écrit.
- **Fiche reprise** : mention « Repris de « … » le … par … » (`_import`), entrée « Créée par reprise » de
  l'historique, auteur d'origine déclaré d'un circuit ouvert par la reprise (`_approval.declaredAuthor`).

Aucune valeur de cellule n'est montrée : le serveur n'en sert jamais. Parcours de bout en bout :
`e2e/reprise.spec.ts` (projet d'épreuve fictif `examples/epreuve-reprise`).

## Rendu des écrans

Le contenu d'un écran est au format JSON de wf : une chaîne (HTML, assaini avant affichage) ou un objet
à une clé, le nom du composant. `hidden` masque un nœud ; `when` le masque tant que le serveur n'a pas
répondu « vrai » pour la règle (`POST /api/screens/…/conditions`, réévalué pendant la saisie). La même
réponse porte `computed` : les membres calculés que montre l'écran se lisent pendant la saisie, avant d'enregistrer
(`useSaisieEvaluee`, `ecrans/PageEcran.tsx`). Un
composant inconnu a un repli discret (mention et contenu) ; une erreur de dessin ne casse que son composant.

### En-tête d'une fiche

`ecrans/EnTete.tsx` dessine l'attribut `header` de l'écran autour du titre principal : référence et marques à côté de l'état, sous-titre, valeurs
mises en avant. Les valeurs sont celles de l'enregistrement, pas de la saisie en cours ; une valeur vide ou que la personne ne lit pas n'y paraît
pas. `sansRepetition` retire du reste de la fiche les champs en lecture seule déjà montrés, et les blocs devenus vides.

### Listes

`rendu/Tableau.tsx`, sur le `Table` d'Ant Design (décisions DT-1 à DT-11, [registre](decisions/registre.md), DA-18). Rien de nouveau dans le
modèle ni dans le contrat : tri, page, filtre et compte restent faits par le serveur.

- **Liste principale** (`listePrincipale`, `modele/modele.ts`) : une seule par écran, celle de son entité, à défaut la première. Elle donne le
  compte du titre et garde page, tri, filtres et fiche ouverte dans l'adresse ; une autre liste du même écran garde son état pour elle.
- **Barre** (`rendu/Filtres.tsx`) : recherche, « Filtrer », « Affichage ». « Filtrer » propose les chemins de l'attribut `filters` ; chaque
  filtre posé est une pastille qui se modifie ou se retire. Les filtres se combinent par « et ».
- **Filtre avancé** (`modele/filtreAvance.ts`, `rendu/FiltreAvance.tsx`, DA-35, [`conception-listes-avancees.md`](conception-listes-avancees.md)) :
  conditions liées par « et » ou « ou », un seul niveau de groupes, ajoutées par « et » aux pastilles. Une phrase le dit en clair au-dessus
  de la liste. Il va dans l'adresse (`fa`), sauf s'il porte une saisie libre : il reste alors entier dans l'état de l'historique.
- **Vues personnelles** (`modele/vuesPersonnelles.ts`, `rendu/VuesPersonnelles.tsx`) : filtres, tri, regroupement et colonnes gardés sous un
  nom, d'après une vue de l'écran dont la règle reste appliquée. Elles vivent dans le navigateur (`theme/affichage.ts`), 20 par écran au plus.
  Une condition que le modèle n'admet plus est retirée, et la vue le dit.
- **Regroupement** (`rendu/groupes.ts`, « Affichage ») : par une énumération, un oui ou non ou un enregistrement lié. Comptes et total du
  seul montant de la liste viennent de l'agrégat, donc de toute la vue ; les lignes sont lues groupe par groupe (10, puis 25 de plus, 200 au
  plus). 50 groupes au plus. En pause pendant une recherche, que l'agrégat ne connaît pas ; retiré, avec un message, si le serveur le refuse.
- **Rechercher ou aller à…** (`coquille/AllerA.tsx`, `modele/allerA.ts`, maquette UX-K) : bouton de l'en-tête, Ctrl+K ou ⌘K. La fenêtre propose les
  écrans du menu, « Mes tâches », les vues que l'analyste a données aux listes, les dossiers ouverts récemment, et de chercher le texte saisi
  dans une liste, qui s'ouvre avec cette recherche. Elle compare au début des mots, sans accents ni majuscules, et n'appelle pas le serveur.
  Dossiers récents (`modele/dossiersRecents.ts`) : dix au plus, dans le `sessionStorage` de l'onglet, au nom d'une seule personne, effacés à la
  déconnexion ou au changement d'utilisateur ; un dossier supprimé ou devenu illisible en sort.
- **Vues** (`views`, `rendu/vues.ts`) : des onglets au-dessus de la barre, avec leur nombre d'éléments sous les droits de la personne. La règle
  de la vue part avec les filtres posés, qui restent quand on change d'onglet ; la page revient à 1 et le tri à celui de la vue. La vue choisie
  est dans l'adresse (`vue=a-commander`) ; la première n'y est pas écrite, une vue inconnue est ignorée. L'export reprend la vue montrée.
- **Opérateurs** (`modele/filtres.ts`), selon le type, dans la limite de ce que le serveur traduit en requête : texte (contient, est, n'est
  pas, vide), nombre, montant et date (=, ≠, <, ≤, >, ≥, entre, vide), période relative pour une date, énumération (est, n'est pas, parmi),
  relation (est, parmi), booléen. Pas de « commence par ».
- **Adresse** (`rendu/etatDeListe.ts`) : filtres (`f.statut=parmi:SOUMISE,VISEE`), tri, page et fiche ouverte (`ouvert`) y sont écrits ; un
  rechargement, « Précédent » ou un lien partagé les retrouvent, un droit manquant restant refusé par le serveur. La recherche et les filtres
  de texte, saisies libres, n'y vont jamais : ils restent dans l'état de l'historique. Un paramètre que le modèle n'admet pas est ignoré.
- **Menu d'une ligne** (`rendu/MenuDeLigne.tsx`) : ouvrir, ouvrir en pleine page, copier le lien, transitions permises, documents ; par le
  bouton de la ligne, le clic droit ou Maj+F10. Une transition garde les contrôles, la confirmation et la saisie exigée de la fiche. Une
  transition que seule sa condition empêche n'y paraît pas ; la fiche, elle, la montre désactivée avec son motif.
- **Agir sur plusieurs dossiers** ([`conception-actions-groupees.md`](conception-actions-groupees.md), maquette
  [UX-M](design/maquettes/UX-M/README.md) ; `rendu/selection.ts`, `rendu/ActionsGroupees.tsx`, calculs dans `modele/actionsGroupees.ts`) :
  une transition `bulk` se fait sur les lignes cochées, dans la `table` principale d'un écran et dans « Mes tâches ». Les cases paraissent si
  la personne peut faire une telle action sur une ligne déjà chargée. Maj + clic coche une plage, Espace la ligne qui a le focus ; 200 dossiers
  au plus. La sélection suit d'une page et d'un tri à l'autre, et se vide si la vue, un filtre ou la recherche change.
  Une requête part par dossier, l'une après l'autre, avec la version lue. Un refus n'arrête pas les suivants ; une coupure, une session expirée
  ou une panne arrête tout, sans rien renvoyer, et le dossier dont la réponse s'est perdue est relu ou dit « À vérifier ». Quand des champs
  sont exigés, ils sont d'abord validés à blanc sur le premier dossier. Quitter la page pendant un traitement se confirme.
  « Traiter à la suite » ouvre la vue partagée sur le premier dossier où la personne peut agir.
- **États** : première lecture (squelette), actualisation discrète, liste vide, aucun résultat, échec avec « Réessayer », accès refusé.
- **Petit écran** : sous 720 px, chaque ligne devient une carte.

### Fiche sans quitter la liste

Quand une ligne ouvre un écran `form` de la même entité, la fiche s'ouvre sans quitter la liste (`rendu/Panneau.tsx`). C'est toujours la même fiche ; seul son
conteneur change, par les boutons de son en-tête ou le menu de la ligne (`rendu/Conteneurs.tsx`) :

- **À côté** (par défaut) : panneau posé à droite, qui ne bloque pas la liste et ne la rétrécit pas ; la liste défile de ce qu'il recouvre. Son bord
  se tire à la souris ou aux flèches (`rendu/Separateur.tsx`).
- **Vue partagée** : la liste se rétrécit, rien ne la recouvre, et chaque côté défile pour lui. Le tableau y devient une liste
  serrée : la première colonne et le premier nombre en tête, les autres valeurs dessous, dans l'ordre réglé par la personne. Les dossiers s'y
  traitent à la suite : quand une action fait sortir de la liste la ligne ouverte, celle qui la suivait s'ouvre, annoncée par un message, le
  clavier posé sur elle ; à défaut celle d'avant, et la fiche se ferme quand la page n'a plus rien. Une ligne qui reste dans la liste reste ouverte.
- **Au centre** : fenêtre modale, le reste de la page hors d'atteinte.
- **En pleine page** : l'adresse propre de l'enregistrement, d'où l'on peut revenir à côté ou au centre.

**La saisie suit la fiche** d'un conteneur à l'autre, bouton « Précédent » compris, sans question. Entre la liste et la pleine page, elle passe par la mémoire
de la page (`emporter`, `ecrans/formulaire.ts`), jamais par l'adresse ni par le stockage du navigateur. Toute autre sortie garde sa confirmation.

L'attribut `open` du tableau propose un conteneur de départ, ou la pleine page ; le choix de la personne l'emporte.
Le conteneur choisi (par écran) et les largeurs (une pour le panneau, une pour la vue partagée) sont gardés dans le navigateur, par application et par utilisateur (`theme/affichage.ts`, DT-5). Ils
ne sont pas dans l'adresse : un lien partagé s'ouvre comme le préfère celui qui le reçoit.

En-tête : précédent, suivant, rang dans la page, choix du conteneur, fermer. Au clavier, à côté de la liste : flèches haut et bas ou J et K d'une ligne à l'autre,
Entrée pour ouvrir, Échap pour fermer (le focus revient à la ligne). Une saisie en cours retient le changement de ligne et la fermeture. Sous
1025 px, un clic sur une ligne ouvre la pleine page ; si l'adresse demande déjà la fiche, le panneau couvre la liste. « Retour à
la liste » ramène à la même page, au même filtre et à la même ligne. 
**Colonnes** (`rendu/ReglageDesColonnes.tsx`). « Affichage » montre ou masque les colonnes de l'écran et change leur ordre ; leur bord d'en-tête se tire à la souris ou aux flèches, et un double clic le rend à
sa largeur propre. La première colonne garde sa place et reste visible : elle désigne la ligne et porte son lien. Seules les colonnes que l'écran déclare se proposent. Le réglage vaut pour la liste
principale d'un écran, en tableau ou en cartes, et reste dans le navigateur (chemins du modèle et pixels) ; un chemin que l'écran n'a plus est ignoré. Le fichier exporté suit toujours l'écran du modèle, et le menu le dit.

**Maître-détail.** Un écran `masterDetail` dont deux colonnes séparent le tableau et la fiche se montre toujours en vue partagée
(`colonnesAPartager`, `ecrans/PageEcran.tsx`), avec le même bord à tirer. Circuit d'approbation, documents et historique y vont en tête de la fiche. Sans
ligne choisie, l'écran invite à en choisir une au lieu de montrer une fiche vide. Sous 1025 px, les deux colonnes se suivent.

### Ajouts de la plateforme

| Composant ou attribut | Rendu |
| --- | --- |
| `field` + `bind` | Champ déduit du modèle : saisie d'après le type (texte, texte long, courriel, téléphone, adresse web, entier, décimal, montant avec devise, interrupteur, date, date-heure, heure, liste d'énumération, liste à recherche distante pour une relation, sélection multiple, dépôt de fichier ou d'image, lignes d'une composition). Libellé, aide, obligatoire et lecture seule viennent du modèle et de `_allowed`. Calculé, état, chemin à travers une relation : valeur en lecture. Un membre que l'utilisateur n'a pas le droit de lire (absent de `/api/meta/app` et de l'enregistrement) n'est pas dessiné, ni ici, ni dans une pastille ou un indicateur lié, ni en colonne d'un tableau ou d'un export ; une erreur qui porte sur lui va dans l'alerte de tête. Dans un `heading` : la valeur seule (pastille d'état) |
| `input`, `select`, `checkbox`, `radio`, `switch` + `bind` | Même champ, présenté comme le composant le demande (boutons radio, case à cocher) |
| `table` / `list` + `bind` (liste de colonnes) | Données de l'entité de l'écran (ou `entity`) : pagination, tri (`sort`), recherche, filtres proposés (`filters`), filtre par règle (`filter`), ouverture d'une ligne (`screen`), lignes liées (`relation`), export. Le tableau principal passe par le paramètre `screen` de l'API |
| `button` + `operation` | `create`, `save`, `delete`, `cancel`, `export`, `print` ; montré seulement si l'action est permise (droits de l'entité, `_allowed`) |
| `button` + `operation: export` | Menu « Excel (.xlsx) » puis « CSV (.csv) » quand `/api/meta/app` annonce `exports` : le client envoie les seuls critères de l'utilisateur (filtres, recherche, tri choisi) et l'`id` donné par `target`, le serveur applique la règle, le tri et les droits du tableau et nomme le fichier. Un refus (`export-too-large`) affiche son `detail`. Une synthèse s'exporte aussi, avec ses filtres. Un serveur qui n'annonce rien : le CSV est écrit dans le navigateur, pour une liste seulement (`BoutonDExport`, `useExportable`) |
| `button` + `transition` | Montré si la transition est dans `_allowed.transitions` ; désactivé, le motif en infobulle, si `_allowed.unavailable` dit que seule sa condition manque (`condition`) ; masqué sinon (état, approbation en cours par d'autres, droit manquant). Fenêtre de saisie pour les attributs exigés (`requires`), confirmation pour une action définitive |
| `button` + `screen` / `opens` | Navigation vers un écran ; ouverture d'un `modal` ou d'un `drawer` |
| `kpi`, `badge` + `entity` / `filter` | Nombre d'enregistrements, compté par le serveur (`GET …/aggregate?measure=count`, avec la règle en `filter`) ; si l'agrégat refuse le filtre (`400`, règle non traduisible en requête), repli sur la liste (`GET …?size=1`, champ `total`) ; avec `bind`, valeur de l'enregistrement |
| `table` + `measure` (agrégé) | `GET …/aggregate` (`rendu/Agregat.tsx`, TanStack Query, clé `[application, 'donnees', 'agregat', entité, paramètres]`, invalidée avec les données) ; le `filter` envoyé combine la règle du composant et les filtres choisis par l'utilisateur (`filters`, même rangée qu'au-dessus d'une liste). Une colonne par entrée de `columns` de la réponse, en-têtes de l'attribut `columns` s'il en donne autant ; valeurs mises en forme selon le type servi (libellé d'énumération, `_display`, « février 2027 », nombres à la française, alignés à droite) ; groupe vide « Non renseigné », mesure vide « — » ; avec deux regroupements, la première colonne fusionnée sur ses rangées ; réponse tronquée : « N premiers groupes sur T » |
| composant agrégé + `source: "steps"` | Les délais par étape : `source` est passé tel quel, `filters` propose aussi les membres d'une étape (`metaDeLaSource` de `modele/agregats.ts`). Une colonne d'unité `hours` s'écrit « 45 min », « 5 h 30 », « 3 j 4 h » (`texteDeDuree`) ; un graphique garde des heures et porte l'unité « h ». Parcours : `e2e/delais-achats.spec.ts` |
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
| `badge`, `alert`, `toast` (sauf un message flottant sans `when`, qui annoncerait un acte non fait), `note`, `kpi`, `empty`, `stepper`, `progress`, `timeline`, `dropdown`, `avatar`, `icon` | Équivalent Ant Design |
| `placeholder` | Zone réservée (graphique, image, carte) avec son libellé |
| `layout`, `device`, `marker`, `states`/`state` | Contenu seul : la coquille tient lieu de squelette |
| `nav`, `sidebar`, `toolbar`, `specs`, `flow` | Rien : éléments de pure maquette |

### Formulaires, workflow, erreurs

- Création : valeurs de `GET …/defaults`. Modification : `PATCH` des seuls attributs changés, avec `_version`.
- Chaque écriture est précédée de `POST …/validate` : les erreurs s'accrochent aux champs (y compris
  `lignes.2.quantite`), celles sans champ affiché vont dans l'alerte de tête. `409 conflict` propose de recharger.
- Quitter une saisie en cours demande confirmation.
- Le circuit se lit de haut en bas dès que la place manque (moins de 190 px par étape, mesurés sur la fiche et non sur la
  fenêtre) ; une étape dont l'enregistrement n'a pas besoin (`expected: false`) se dit « Pas nécessaire ici ». Après une
  action qui ouvre un circuit, le message nomme qui doit décider (`bilanDe`, `ecrans/Approbation.tsx`) ; « votre accord
  est enregistré » est réservé à qui décide une étape.
- Un enregistrement en cours d'approbation montre son circuit (`_approval`) ; « Mes tâches » et son
  compteur mènent aux décisions attendues, avec l'étape qui attend la personne, la structure de la demande et
  l'échéance (deux colonnes qui ne paraissent que si une tâche de la page les remplit) ; une carte par tâche sur
  téléphone ; les états sont des pastilles colorées d'après le workflow.
- **Fiche** (`src/ecrans/PageEcran.tsx`) : le nom de l'enregistrement en titre, sa nature et son état au-dessus ;
  « Votre décision est attendue » en tête pour qui peut décider (`BandeauDeDecision`) ; la dernière rangée de
  boutons reste en vue au bas. En pleine page et dès 1280 px, le circuit et l'historique (ouvert) sont à droite ;
  sinon le circuit est avant le contenu, l'historique après. L'historique d'une fiche dont on lit les modifications
  reste sous elle (voir « Modifications »).
- **Points à corriger** (`src/ecrans/ResumeDesErreurs.tsx`) : les erreurs d'une saisie en tête, un lien par champ,
  qui ouvre au besoin son onglet ; un assistant garde ses erreurs à leur étape.
- **Historique** (`src/ecrans/Historique.tsx`) : avec le circuit, un enregistrement d'une entité
  qui a un workflow porte un panneau repliable « Historique ». Le journal (`GET …/{id}/_history`, 50 entrées
  par page) est lu **à l'ouverture du panneau**, pas avec l'enregistrement, puis relu quand `_version` change
  (transition, décision). Chaque acte s'y lit en une phrase avec les libellés figés (« « Soumettre » :
  Brouillon → Soumise », « Étape « Chef de service » (Validation) rejetée », « Circuit « Validation » clos :
  approuvé », le libellé du circuit étant celui que porte la clôture), la personne et l'instant, puis les
  valeurs lisibles (motif d'un refus) ; un journal vide dit
  que l'enregistrement a été chargé avec ses données. Le joueur Playwright vérifie le constat `history`
  des scénarios en ouvrant ce panneau (sorte et issue de chaque acte, dans l'ordre).
  Chaque acte dit aussi en quelle qualité la personne a agi (« en qualité de Gestionnaire des moyens du site »,
  clé `roles` de l'entrée), quand l'entrée la porte.
- **Modifications** (`src/ecrans/Modifications.tsx`, maquette UX-J) : pour une entité dont `/api/meta/app` dit
  `changes: true`, le panneau devient un cadre à onglets sous la fiche, « Historique » (si l'entité a un cycle de vie)
  et « Modifications ». Ce second onglet lit `GET …/{id}/_changes`, par pages de 20, les plus récentes d'abord : qui,
  en quelle qualité, et chaque valeur avant et après ; les lignes d'une demande sont en retrait ; une valeur que le
  modèle tait est dite « A changé ; la valeur n'est pas gardée ». On filtre par sorte et on choisit l'ordre. Sans le
  droit, l'onglet n'existe pas : il n'est pas montré puis refusé. Hors d'une fiche (maître-détail, assistant), le cadre
  est replié au départ.
- **Suppressions et exports** (`src/ecrans/Sorties.tsx`, adresse `/sorties/<module>/<Entité>`) : ouverts par le menu « … »
  d'une liste, seulement si `/api/meta/app` dit `entityChanges: true` (droit sans filtre et sur toutes les structures) :
  sorte, objet ou écran exporté, nombre de lignes, attributs filtrés, personne et instant.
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
npx vite         # puis /galerie.html : états d'une liste et d'une fiche, données fictives
```

La galerie n'entre pas dans `dist/`. `e2e/galerie.spec.ts` la dessine dans les deux thèmes ; `e2e/listes.spec.ts` couvre l'adresse, le retour à
la liste, la garde de saisie, le clavier, le téléphone, le mouvement réduit. Les deux passent axe (`@axe-core/playwright`, règles WCAG 2.2 AA).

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
Les parcours Playwright lancent eux-mêmes trois serveurs de référence (gestion-salles sur 18101,
suivi-achats sur 18103, conges sur 18105) et exigent une console du navigateur sans erreur ni avertissement.

Captures (deviceScaleFactor 2) dans [`captures/client-web/`](captures/client-web/) (celles du lot L5-1, avant et après, commencent par `l5-1-` ; celles des
remplacements par `remplacements-` ; les autres datent d'avant ce lot) : choix du persona, liste,
erreurs de saisie, tâches, circuit d'approbation, barre d'essai, téléphone (gestion-salles) ; pilotage,
demande et ses lignes, circuit à plusieurs étapes, fenêtre de commande (suivi-achats) ; tableau de bord
agrégé à 1280 et 390 px (conges) ; planning des salles (semaine, vue Liste à 390 px), calendrier des
absences (mois), assistant de demande d'achat (étape refusée, récapitulatif, 390 px).

## Limites

- Remplacements : si aucun écran du profil du remplaçant n'affiche l'entité, il voit la tâche mais ne peut pas ouvrir la demande. L'analyste
  réserve alors le remplacement à un rôle qui a cet écran (`delegation: { role }`).
- Actions sur plusieurs dossiers : ni suppression, ni export de la sélection, ni modification d'un champ ; absentes du composant `list`.
- Listes : les vues personnelles ne suivent pas la personne sur un autre poste. L'ordre des colonnes se change par des boutons, pas en les glissant ; leur largeur ne se règle pas au doigt.
- Lignes d'une composition : saisissables (entité enfant servie avec `compositionOf`). Les colonnes
  nombreuses font défiler le tableau horizontalement. Une liste bornée (`maxItems`) dit « 10 lignes au plus. »
  quand elle est pleine, et « Ajouter une ligne » est alors inactif.
- wf `list` dont les rangées sont écrites dans une chaîne (`rows: "A|B"`) : affichée vide.
- Calendrier : pas de vue jour ni de glisser-déposer ; plus de 200 éléments sur la période ne sont pas tous dessinés (bandeau). Assistant : pas de brouillon automatique entre deux visites (« Enregistrer en brouillon » enregistre, comme un formulaire) ; un attribut calculé (total, jours ouvrés) reste « — » jusqu'à l'enregistrement, comme sur un formulaire neuf (la validation d'une étape ne rend pas les valeurs calculées).
- `placeholder` de type graphique : zone réservée (les graphiques s'écrivent avec `chart`).
- Le joueur de scénarios compare les rangées d'un agrégat par l'API, pas sur le tableau ou le graphique dessiné.
- Interface en français seulement ; nombres et dates suivent la langue du modèle.
- OIDC : testé par tests unitaires (réglages, demande PKCE, reprise, renouvellement, déconnexion), pas contre un fournisseur d'identité réel.
- Notifications et compteur de tâches : rafraîchis par interrogation périodique, pas de poussée du serveur.
- Export CSV écrit par le navigateur, pour un serveur qui n'exporte pas (`dotnet-react`, en pause) : limité aux 5 000 premières lignes. Une cellule qu'un tableur prendrait pour une formule (`=`, `+`, `-`, `@`, tabulation ou retour chariot en tête) est préfixée d'une apostrophe ; un nombre signé reste tel quel.

## Découpage du paquet

Les pages et les composants lourds sont chargés à la demande (`import()`), avec un squelette pendant le
chargement : la page d'écran et son registre de composants (`App.tsx`, `rendu/index.ts` enregistré par
`PageEcran`), « Mes tâches », « Paramètres », « Remplacements », la barre du mode essai (seulement pour une application à l'essai), la
bibliothèque OIDC (seulement au premier appel du fournisseur d'identité), les agrégats et graphiques, le
calendrier, l'assistant. React, le routeur et TanStack Query forment un morceau à part (`react`), stable
d'une version du client à l'autre. Ant Design n'est pas regroupé : un groupe le chargerait en entier dès la
page de connexion. Mesures dans `clients/web/AVANCEMENT.md`.
