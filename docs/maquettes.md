# Maquettes wf navigables

`bin/maquettes.js` produit, sans IA et de façon déterministe, les maquettes wf d'une application décrite par un projet defar : l'analyste et les utilisateurs cadrent le besoin en parcourant les pages dans un navigateur, les annotent et les rouvrent dans l'éditeur de wf.

```bash
node bin/maquettes.js examples/gestion-salles --catalogue examples/catalogue --sortie maquettes/ \
  [--persona awa]… [--wf ../wf | --wf https://…/lib/] [--theme sketch|clean] [--scenario grande-reunion@3]
```

| Option | Rôle |
|---|---|
| `--persona` | personas du jeu d'essai à garder (tous par défaut) |
| `--wf` | dossier de wf (son `lib/` est copié dans `lib/` de la sortie : pages consultables hors ligne) ou adresse de `wf.js`/`wf.css` ; par défaut le CDN jsDelivr à la version de `src/wf-registre.json` (0.9.0) |
| `--theme` | thème wf des pages (`sketch` par défaut) |
| `--scenario` | joue les `n` premières étapes d'un scénario avant de lire les données (ex. une réservation en attente du gestionnaire) |

Code de sortie : 0, ou 1 si un avertissement a été émis (composant ou attribut inconnu de wf, lecture refusée, aucun persona).

## Ce que montrent les pages

Le moteur de référence (`src/execution/`) exécute le modèle avec le jeu d'essai ; chaque persona lit l'API (`/api/meta/app`, `/api/data/…`, `/api/tasks`) comme le ferait le client.

- `index.html` : application, personas (rôles, description), écrans de chaque persona par groupe de menu, formulaires d'exemple, processus, matrice « qui voit quoi ».
- `<persona>/<écran>.html` : listes, tableaux de bord, maître-détail, calendriers, assistants (ouverts sur un enregistrement neuf : valeurs par défaut de `/defaults`), dans le gabarit de l'application (wf-layout, barre du haut avec l'utilisateur et « Voir en tant que », menu latéral du persona, fil d'Ariane).
- `<persona>/<écran>--<id>.html` : un formulaire par enregistrement représentatif (un par état du workflow) et par enregistrement cité par un lien ; `--nouveau.html` avec les valeurs par défaut (`/defaults`). Dans un maître-détail, une page par ligne sélectionnée.
- `<persona>/taches.html` : étapes d'approbation en attente.
- `processus/<workflow>.html` : diagramme d'états (wf-flow : état initial mis en avant `*`, états finaux — d'où ne part aucune transition — en double cadre `!`), transitions (de, vers, qui, condition, attributs exigés, effets), circuits d'approbation (étapes, approbateurs, conditions, délais).
- `editeur/<persona>/app.json` : les pages du persona et les processus au format de wf (`wf-app.schema.json`), pour `wf edit` et `wf generate` (pages écrites à côté du fichier, wf pris dans `../../lib/` ou sur le CDN). Ce sont des pages remplies, en composants wf ordinaires : pour modifier les écrans du modèle eux-mêmes dans l'éditeur de wf et les réimporter, voir [ecrans-wf.md](ecrans-wf.md).

Sans jeu d'essai (pas de `trial.json` ou aucun persona), seuls `index.html` (avec un avertissement) et les pages des processus sont produits, et la commande sort avec le code 1. Un persona dont les rôles n'ouvrent aucun écran n'a que sa page de tâches, qui le signale.

Le fil d'Ariane et l'entrée active du menu d'un enregistrement suivent la page qui y mène vraiment : la liste de son entité dans le menu, sinon (enregistrement absent de cette liste pour ce persona) la page qui le cite, par exemple « Mes tâches » pour un approbateur.

Tous les liens mènent à une page générée. Les valeurs sont formatées en français (dates dans le fuseau de l'application, énumérations par leur libellé, montants avec la devise, Oui/Non).

## Correspondance des ajouts de la plateforme

| Ajout | Composants wf |
|---|---|
| `field` | `wf-input` (type selon l'attribut, `rows` si multiligne, `readonly` si non modifiable), `wf-select` (`readonly` de même) (valeurs de l'énumération ou enregistrements cibles, valeur courante marquée `*`), `wf-switch` (booléen), `wf-placeholder` (image), `wf-badge` (état du workflow dans un titre), carte avec `wf-table` (composition, `oneToMany`) ; libellé, obligation et aide (`hint` de l'écran, sinon description de l'attribut) viennent du domaine |
| `bind` sur `table` / `list` | en-têtes = libellés du domaine, rangées = enregistrements vus par le persona (`screen=` ou `filter`/`sort` de l'API, 20 au plus, signalé au-delà), état en `wf-badge`, rangée entière cliquable vers la page de l'enregistrement (lien de rangée de wf : `link="1"`, première cellule `Libellé@lien`), rangée sélectionnée d'un maître-détail marquée `*` ; codes et dates sans coupure de ligne ; dans une liste, valeurs secondaires précédées de leur libellé ; `paged`/`total` seulement s'il y a plus d'une page (la pagination de wf dessine toujours trois boutons) ; `empty` (ou `wf-empty` pour une liste) s'il n'y a rien |
| `bind` sur un autre composant | valeur posée sur son attribut (`value`, `options`, `checked`, `name`) ou dans son contenu |
| `search`, `filters` | rangée au-dessus du tableau : `wf-input type="search"` et un `wf-select` par filtre |
| `entity`, `filter` sur `kpi` | `value` = nombre d'enregistrements vus par le persona avec ce filtre |
| `group`, `measure` sur `table`, `kpi`, `chart` (agrégat) | rempli par `GET …/aggregate` au nom du persona, comme le client web : `table` → `wf-table` (en-têtes de `columns`, sinon libellés servis ; une rangée par groupe), `kpi` → `value`, `chart` → `wf-chart` dont le contenu porte les rangées (`Service des études \| 2`), le second regroupement donnant les séries (`series`). Groupe vide « (vide) », mois « 02/2027 ». Annotation (`wf-specs`) : regroupements, mesures, filtre, périmètre du persona, tri, nombre de groupes. Composant non calculable pour le persona (entité illisible, attribut non lisible partout) : absent et annoté |
| `from`, `to`, `lane`, `color` sur `calendar` | `wf-calendar` rempli comme le client web : la liste que lit le calendrier (`requeteCalendrier` de `src/calendrier.js` : `size=200`, tri par `from`, règle `filter` et filtre de fenêtre) sur la période de la vue (`view`, mois par défaut) autour du jour de l'horloge du jeu d'essai, posé sur `date` et `today` ; une ligne de contenu par élément (`début \| fin \| libellé@fiche \| ligne \| série`, instants en heure locale de l'application), libellé = valeurs de `bind` (sinon `_display`) ; `lanes` = valeurs de `lane` présentes dans l'ordre des groupes d'un agrégat, « Non renseigné » en dernier ; `series` = libellés de l'énumération `color` dans l'ordre déclaré (la couleur suit le rang). `filters` : rangée de `wf-select` au-dessus. Annotation : période, filtre, périmètre du persona, lignes, couleur, nombre d'éléments. Calendrier retiré par le serveur (dates ou ligne illisibles) : absent |
| `wizard`, `step` | `wf-wizard current="1"` et ses `wf-step` ; étape dont la condition est fausse sur l'enregistrement neuf : absente et annotée ; boutons du slot `actions` comme ailleurs ; annotation : nombre d'étapes et validation de chaque étape par `…/validate?step=n` |
| `transition`, `operation` | `wf-button` présent seulement si `_allowed` le permet (création : droit `create` ; enregistrer : `update` ; supprimer : `delete` ; sur un enregistrement neuf, transitions possibles à la création servies par `/defaults`) ; `create` et `cancel` deviennent des liens ; une transition dont une modale fermée porte le bouton reçoit `opens` |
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

Champs non modifiables : `readonly` de wf sur `wf-input` et `wf-select` (valeur lisible, cadre en tirets et cadenas, dans tous les thèmes ; `disabled` reste pour `wf-switch`, qui n'a pas de lecture seule). Quand le persona ne peut pas modifier l'enregistrement (`_allowed.update` faux), l'annotation « Lecture seule » le dit pour tous les champs, avec l'état.

Annotations : `wf-marker` (pastilles numérotées sur les tableaux et les composants conditionnels) et `wf-specs` (règles de l'écran : obligation, saisie, contraintes, règles de validation, conditions et attributs exigés des transitions, actions du persona, périmètre des données, accès à l'écran), plus des `wf-note` (« Autres exemples »). Toutes se masquent avec « Notes » dans `wf-toolbar`.

## Conception

`src/maquettes/` est pur (aucune écriture) : `html.js` (échappement, neutralisation des syntaxes de liste de wf, sérialisation vérifiée contre le registre), `format.js`, `lecture.js` (expressions et règles en français), `ecran.js` (écran résolu + données → nœuds wf), `pages.js` (plan des pages, gabarit, accueil, processus, application wf), `index.js` (`genererMaquettes`). Tout texte venant des données ou du modèle est échappé ; dans les listes de wf, `|`, `@` et `*` en tête sont échappés comme wf le prévoit (`\|`, `\@`, `\*`), et une autre marque en tête (`#`, `[`, `+`, `!`, `-`, `~`) est neutralisée par une espace sans chasse. Tests : `tests/maquettes.test.js` (le test navigateur ouvre les pages des deux applications et celles du générateur de wf ; il s'exécute si `../wf` — ou `DEFAR_WF` — et Playwright sont présents).

## Limites

- Les pages montrent l'état du jeu d'essai (éventuellement après `--scenario`) : aucune action n'est jouée au clic ; les boutons de transition et d'enregistrement ne mènent nulle part.
- Pas de pagination réelle (20 lignes au plus), recherche et filtres dessinés mais inactifs.
- Un calendrier montre la seule période de l'horloge du jeu d'essai (pas de navigation de période) ; un assistant s'ouvre sur sa première étape, les suivantes se parcourent avec « Suivant » de wf, sans validation.
- Dates et heures en `wf-input type="text"` (valeur formatée) ; nombres en `type="number"` avec la valeur brute.
- Un composant de projet (`app-…`) sans définition devient une zone réservée ; une icône inconnue de wf s'affiche en carré pointillé (le validateur la signale : `icone-inconnue`).
- Un workflow de sept états en chaîne est plus large que la page et défile horizontalement (`wf-flow` dispose les états sur une seule rangée par étape).
- Un tableau de cinq colonnes ou plus dans une colonne de `wf-columns` défile horizontalement (`wf-table-scroll`), comme dans « Demandes à approuver » de suivi-achats.
- Une seule application wf par persona (le format de wf n'a qu'un utilisateur et un menu).

## Captures

`docs/captures/maquettes/` (1440 px, deviceScaleFactor 2) : accueil, « Mes réservations » d'Awa, réservation en approbation ouverte par Moussa depuis ses tâches, écran de validation de Fatou (après `--scenario grande-reunion@3`), cycle de vie d'une réservation, demande d'achat soumise vue par Mariama, tableau de bord du budget d'Ibrahima.

## Évolutions souhaitables de wf

Faite dans wf 0.9.0 (PR `claude/wf-chart` de `ismomh/wf`, registre réimporté) : `wf-chart`, graphique SVG en barres, courbe ou secteurs, qui dessine les agrégats.

Faites dans wf 0.8.0 et utilisées ici : vocabulaire d'extension (aller-retour des écrans avec l'éditeur, [ecrans-wf.md](ecrans-wf.md)), `readonly` distinct de `disabled`, types `datetime-local` et `file`, lien de rangée et rangée sélectionnée de `wf-table`, échappement `\|` `\@` `\*`, états finaux de `wf-flow` et étiquettes de flèches sans chevauchement, liste des icônes (`$defs.icons`, copiée dans `src/wf-registre.json`). Restent :

- `wf-flow` : disposition sur plusieurs rangées (ou verticale) pour les longues chaînes.
- `wf-table` : pagination cohérente avec `total` (nombre de boutons de pages), largeur de colonne ou coupure contrôlable.
- `wf-list` : élément sélectionné utilisé pour un maître-détail en liste (les maquettes ne font de maître-détail qu'en tableau).
- Dates et heures : `wf-input type="datetime-local"` avec une valeur lisible en français (les maquettes gardent `type="text"` et la valeur formatée).
