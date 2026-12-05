# Maquettes wf navigables

`bin/maquettes.js` produit, sans IA et de façon déterministe, les maquettes wf d'une application décrite par un projet defar : l'analyste et les utilisateurs cadrent le besoin en parcourant les pages dans un navigateur, les annotent et les rouvrent dans l'éditeur de wf.

```bash
node bin/maquettes.js examples/gestion-salles --catalogue examples/catalogue --sortie maquettes/ \
  [--persona awa]… [--wf ../wf | --wf https://…/lib/] [--theme sketch|clean] [--scenario grande-reunion@3]
```

| Option | Rôle |
|---|---|
| `--persona` | personas du jeu d'essai à garder (tous par défaut) |
| `--wf` | dossier de wf (son `lib/` est copié dans `lib/` de la sortie : pages consultables hors ligne) ou adresse de `wf.js`/`wf.css` ; par défaut le CDN jsDelivr à la version de `src/wf-registre.json` |
| `--theme` | thème wf des pages (`sketch` par défaut) |
| `--scenario` | joue les `n` premières étapes d'un scénario avant de lire les données (ex. une réservation en attente du gestionnaire) |

Code de sortie : 0, ou 1 si un avertissement a été émis (composant ou attribut inconnu de wf, lecture refusée, aucun persona).

## Ce que montrent les pages

Le moteur de référence (`src/execution/`) exécute le modèle avec le jeu d'essai ; chaque persona lit l'API (`/api/meta/app`, `/api/data/…`, `/api/tasks`) comme le ferait le client.

- `index.html` : application, personas (rôles, description), écrans de chaque persona par groupe de menu, formulaires d'exemple, processus, matrice « qui voit quoi ».
- `<persona>/<écran>.html` : listes, tableaux de bord, maître-détail, dans le gabarit de l'application (wf-layout, barre du haut avec l'utilisateur et « Voir en tant que », menu latéral du persona, fil d'Ariane).
- `<persona>/<écran>--<id>.html` : un formulaire par enregistrement représentatif (un par état du workflow) et par enregistrement cité par un lien ; `--nouveau.html` avec les valeurs par défaut (`/defaults`). Dans un maître-détail, une page par ligne sélectionnée.
- `<persona>/taches.html` : étapes d'approbation en attente.
- `processus/<workflow>.html` : diagramme d'états (wf-flow), transitions (de, vers, qui, condition, attributs exigés, effets), circuits d'approbation (étapes, approbateurs, conditions, délais).
- `editeur/<persona>/app.json` : les pages du persona et les processus au format de wf (`wf-app.schema.json`), pour `wf edit` et `wf generate` (pages écrites à côté du fichier, wf pris dans `../../lib/` ou sur le CDN).

Sans jeu d'essai (pas de `trial.json` ou aucun persona), seuls `index.html` (avec un avertissement) et les pages des processus sont produits, et la commande sort avec le code 1. Un persona dont les rôles n'ouvrent aucun écran n'a que sa page de tâches, qui le signale.

Le fil d'Ariane et l'entrée active du menu d'un enregistrement suivent la page qui y mène vraiment : la liste de son entité dans le menu, sinon (enregistrement absent de cette liste pour ce persona) la page qui le cite, par exemple « Mes tâches » pour un approbateur.

Tous les liens mènent à une page générée. Les valeurs sont formatées en français (dates dans le fuseau de l'application, énumérations par leur libellé, montants avec la devise, Oui/Non).

## Correspondance des ajouts de la plateforme

| Ajout | Composants wf |
|---|---|
| `field` | `wf-input` (type selon l'attribut, `rows` si multiligne, `disabled` si non modifiable), `wf-select` (valeurs de l'énumération ou enregistrements cibles, valeur courante marquée `*`), `wf-switch` (booléen), `wf-placeholder` (image), `wf-badge` (état du workflow dans un titre), carte avec `wf-table` (composition, `oneToMany`) ; libellé, obligation et aide (`hint` de l'écran, sinon description de l'attribut) viennent du domaine |
| `bind` sur `table` / `list` | en-têtes = libellés du domaine, rangées = enregistrements vus par le persona (`screen=` ou `filter`/`sort` de l'API, 20 au plus, signalé au-delà), état en `wf-badge`, première cellule liée à la page de l'enregistrement ; codes et dates sans coupure de ligne ; dans une liste, valeurs secondaires précédées de leur libellé ; `paged`/`total` seulement s'il y a plus d'une page (la pagination de wf dessine toujours trois boutons) ; `empty` (ou `wf-empty` pour une liste) s'il n'y a rien |
| `bind` sur un autre composant | valeur posée sur son attribut (`value`, `options`, `checked`, `name`) ou dans son contenu |
| `search`, `filters` | rangée au-dessus du tableau : `wf-input type="search"` et un `wf-select` par filtre |
| `entity`, `filter` sur `kpi` | `value` = nombre d'enregistrements vus par le persona avec ce filtre |
| `transition`, `operation` | `wf-button` présent seulement si `_allowed` le permet (création : droit `create` ; enregistrer : `update` ; supprimer : `delete`) ; `create` et `cancel` deviennent des liens ; une transition dont une modale fermée porte le bouton reçoit `opens` |
| `screen` | `href` vers la page de l'écran (même enregistrement, ou page « nouveau ») |
| `roles` | composant retiré par le serveur pour les autres personas ; annotation « réservé » |
| `when` | condition évaluée par le serveur (`/api/screens/…/conditions`) ; vraie : composant dans un `wf-marker`, fausse : composant absent et annoté |
| `relation` | `wf-table` des éléments liés de l'enregistrement |
| `_approval` | carte avec `wf-stepper` et `wf-timeline` sous le titre de l'écran |
| `breadcrumb` de l'écran | retiré (annoté) : la page a le fil d'Ariane de la navigation |
| `stepper` dont les étapes sont les libellés des états du workflow | `current` = état de l'enregistrement affiché (l'écran donne une valeur fixe) |
| `toast` avec `floating` | dessiné à sa place dans la page, dans un `wf-marker`, pour ne pas masquer la barre du haut |
| `empty` qui suit une `list` / `table` liée | remplace l'état vide du tableau s'il n'y a aucune ligne, disparaît s'il y en a |
| maître-détail sans ligne | la carte de détail devient un `wf-empty` « Aucune sélection » plutôt que des champs vides |

Champs non modifiables : `disabled`, rendus visibles par une règle de style ajoutée aux pages (bordure en pointillés, fond grisé), car le thème sketch de wf ne distingue pas un champ texte désactivé. Quand le persona ne peut pas modifier l'enregistrement (`_allowed.update` faux), l'annotation « Lecture seule » le dit pour tous les champs, avec l'état.

Annotations : `wf-marker` (pastilles numérotées sur les tableaux et les composants conditionnels) et `wf-specs` (règles de l'écran : obligation, saisie, contraintes, règles de validation, conditions et attributs exigés des transitions, actions du persona, périmètre des données, accès à l'écran), plus des `wf-note` (« Autres exemples »). Toutes se masquent avec « Notes » dans `wf-toolbar`.

## Conception

`src/maquettes/` est pur (aucune écriture) : `html.js` (échappement, neutralisation des syntaxes de liste de wf, sérialisation vérifiée contre le registre), `format.js`, `lecture.js` (expressions et règles en français), `ecran.js` (écran résolu + données → nœuds wf), `pages.js` (plan des pages, gabarit, accueil, processus, application wf), `index.js` (`genererMaquettes`). Tout texte venant des données ou du modèle est échappé ; dans les listes de wf, `|` devient `¦`, `@` devient `＠` et une marque en tête est neutralisée. Tests : `tests/maquettes.test.js` (le test navigateur ouvre les pages des deux applications et celles du générateur de wf ; il s'exécute si `../wf` — ou `DEFAR_WF` — et Playwright sont présents).

## Limites

- Les pages montrent l'état du jeu d'essai (éventuellement après `--scenario`) : aucune action n'est jouée au clic ; les boutons de transition et d'enregistrement ne mènent nulle part.
- Pas de pagination réelle (20 lignes au plus), recherche et filtres dessinés mais inactifs.
- Dates et heures en `wf-input type="text"` (valeur formatée) ; nombres en `type="number"` avec la valeur brute.
- Un composant de projet (`app-…`) sans définition devient une zone réservée ; une icône inconnue de wf s'affiche en carré pointillé (ex. `list`, `alert`, `truck` dans les exemples).
- Les étiquettes des flèches de `wf-flow` sont placées près de leur source et peuvent se chevaucher quand plusieurs transitions partent d'un même état (dans suivi-achats, l'étiquette « Annuler la demande » couvre la boîte « Refusée ») ; un workflow de sept états en chaîne est plus large que la page et défile horizontalement.
- Un tableau de cinq colonnes ou plus dans une colonne de `wf-columns` défile horizontalement (`wf-table-scroll`), comme dans « Demandes à approuver » de suivi-achats.
- La règle de style des champs non modifiables n'existe que dans les pages produites par `bin/maquettes.js`, pas dans celles que `wf generate` produit depuis `editeur/<persona>/app.json`.
- Une entrée de menu sans icône (ex. « Structures » de `rh-socle`) n'est pas alignée avec les autres dans `wf-sidebar`.
- Une seule application wf par persona (le format de wf n'a qu'un utilisateur et un menu).

## Captures

`docs/captures/maquettes/` (1440 px, deviceScaleFactor 2) : accueil, « Mes réservations » d'Awa, réservation en approbation ouverte par Moussa depuis ses tâches, écran de validation de Fatou (après `--scenario grande-reunion@3`), cycle de vie d'une réservation, demande d'achat soumise vue par Mariama, tableau de bord du budget d'Ibrahima.

## Évolutions souhaitables de wf

- Accepter les ajouts de la plateforme (ou des attributs `data-*` documentés) pour un aller-retour sans perte entre l'éditeur de wf et le modèle.
- `wf-input` : types `datetime-local` et `file` ; état lecture seule (`readonly`) distinct de `disabled`, plus visible dans le thème sketch ; `disabled` sur `wf-radio`.
- `wf-table` : lien de rangée (rangée entière cliquable), rangée sélectionnée ; `wf-list` : sélection.
- Échappement de `|` et `@` dans les listes (aujourd'hui remplacés par des caractères voisins).
- `wf-flow` : états finaux marqués, étiquettes de flèches sans chevauchement, disposition sur plusieurs rangées (ou verticale) pour les longues chaînes.
- `wf-table` : pagination cohérente avec `total` (nombre de boutons de pages), largeur de colonne ou coupure contrôlable.
- Style visible des contrôles `disabled` dans tous les thèmes.
- Liste des icônes connues dans le registre exporté (pour signaler une icône inconnue à la génération).
- `src/wf-registre.json` est en retard sur le dépôt wf (ex. `valign` de `wf-row`) : à régénérer par `scripts/importer-wf.mjs`.
