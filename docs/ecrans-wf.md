# Écrans du modèle ↔ éditeur de wf

`bin/ecrans-wf.js` fait l'aller-retour entre les écrans d'un projet defar (`screens/*.json`) et l'éditeur visuel de wf (`wf edit`). Contrairement aux maquettes (`bin/maquettes.js`, [maquettes.md](maquettes.md)), qui montrent des écrans **remplis** par le jeu d'essai pour un persona, l'export donne les écrans **tels qu'ils sont écrits** : `field`, `bind`, `transition`, `operation`, `roles`, `when`, `filter`… restent dans le JSON, et wf les rend grâce à son [vocabulaire d'extension](https://github.com/ismomh/wf#vocabulaire-dextension) (wf 0.8.0 et suivantes).

```bash
# Export : une application wf par module local
npm run ecrans-wf -- examples/gestion-salles --catalogue examples/catalogue --sortie ecrans-wf/ [--module reservations]…
# Édition dans wf
cd ecrans-wf/reservations && wf edit        # ou wf generate app.json pour les pages
# Import : réécrit les écrans modifiés, puis valide le projet
npm run ecrans-wf -- examples/gestion-salles --catalogue examples/catalogue --importer ecrans-wf/reservations/app.json [--module reservations] [--essai]
```

| Option | Rôle |
|---|---|
| `--sortie` | dossier de l'export (`ecrans-wf/` par défaut, ignoré par git) ; il ne doit pas être dans le projet, dont tous les `.json` sont lus |
| `--module` | modules locaux à exporter (tous par défaut) ; à l'import, module de l'application quand il ne se déduit pas des écrans |
| `--importer` | application wf (`app.json`) à réimporter |
| `--essai` | import à blanc : opérations calculées et projet validé, rien n'est écrit |

Code de sortie : 0 ; 1 si le projet est invalide ou si l'import le rendrait invalide (anomalies affichées, rien n'est écrit) ; 2 pour une erreur d'usage.

## Export

Pour chaque module local (les modules du catalogue ne se modifient que par leurs points d'extension) :

- `<module>/app.json` : application wf. `app.name` = application — module, `lib: "cdn"` (à remplacer par le chemin du `lib/` d'un clone de wf pour travailler hors ligne), `extensions: ["defar.extensions.json"]`. Un écran wf par écran du module, dans l'ordre des fonctionnalités de `module.json` :
  - `file` = `<id>.html` (l'identifiant de l'écran, unique dans le module : c'est lui qui relie l'écran wf au fichier `screens/<id>.json`) ;
  - `title` = titre de l'écran ;
  - `group` = libellé de la fonctionnalité, `icon` et `label` = ceux de l'entrée de menu qui ouvre l'écran (s'il y en a une) : tous les écrans sont au menu, rangés par fonctionnalité, pour être faciles à ouvrir ;
  - `lookup` (voir plus bas) ;
  - `content` = contenu de l'écran, **sans aucune transformation**.
- `<module>/defar.extensions.json` : copie du vocabulaire d'extension de defar, maintenu dans [`src/wf-extensions.json`](../src/wf-extensions.json).

**Une application par module** plutôt que par fonctionnalité : l'attribut `screen` d'un bouton ou d'un tableau peut ouvrir un écran d'une autre fonctionnalité du module (la validation d'une réservation ouvre la réservation) ; dans une application par module, tous ces liens mènent à une page générée, le générateur de wf les vérifie, et la carte des écrans (`flow.html`) montre la navigation de tout le module. Le format de wf n'a qu'un menu par application : les fonctionnalités en sont les groupes.

### Vocabulaire d'extension

Repris du fichier type de wf (`examples/json/plateforme/defar.extensions.json`) et adapté :

- les ajouts de la plateforme (`bind`, `transition`, `operation`, `roles`, `screen`, `entity`, `relation`, `filter`, `sort`, `search`, `filters`, `views`, `when`, et pour les agrégats `group`, `measure`, `source`, `limit`, avec le motif élargi de `sort`) sont déclarés sur **tout composant** (`"*"`), avec les mêmes contraintes que `schemas/screen.schema.json`, parce que defar les accepte partout : un écran valide dans defar est toujours une application wf valide, et rien ne se perd. Un test vérifie que cette liste reste celle du validateur (`ATTRIBUTS_PLATEFORME`, `ATTRIBUTS_FIELD`) ; `open` n'est ajouté qu'à `table` et `list`, car wf lui donne un autre sens sur `accordion` et `dropdown` ;
- composant `field` (`bind` obligatoire, `label`, `hint`, `placeholder`, `rows`, `disabled`), rendu par un composant de wf choisi par le lookup (`{bind.as}`, sinon `input`), avec `readonly` (lecture seule de wf) pour un attribut non modifiable ;
- replis des composants de wf : en-têtes d'un tableau depuis ses `bind` (ou, agrégé, depuis ses `group`), titre d'un `chart` depuis sa mesure à défaut de `label`, libellé et options d'un `select`, `radio`, `input`…, `href` d'un bouton ou des rangées d'un tableau depuis `screen` (`<écran>.html`).

### Lookup

Chaque écran porte son propre `lookup` (rubrique `lookup` d'un écran wf), calculé depuis le **modèle résolu** et relatif à son entité : tous les membres de l'entité de l'écran, puis chaque chemin `bind` de ses composants (relatif à l'entité du composant quand il en désigne une par `entity` ou `relation` ; à chemin égal, l'entité de l'écran l'emporte). Pour un chemin :

| Champ | Valeur |
|---|---|
| `label` | libellé du membre ; pour un chemin, celui de la relation si le dernier membre est l'attribut d'affichage de la cible, sinon « Relation › Attribut » |
| `required` | membre obligatoire (chemin d'un seul membre) |
| `readonly` | membre en lecture seule, calculé, état du workflow, ou chemin à travers une relation |
| `as` | `select` (énumération, relation vers un élément), `switch` (booléen), `placeholder` (image, relation vers plusieurs éléments), `input` (le reste, et `manyToMany`) |
| `type` | type de `wf-input` : `number`, `date`, `datetime-local`, `time`, `email`, `tel`, `url`, `file` |
| `options` | libellés de l'énumération, échappés pour une liste de wf (`\|`, `\@`, `\*`) |
| `rows` | 3 pour un texte multiligne |
| `hint` | description du membre |

Les colonnes d'agrégat ont leur propre entrée : `lookup.group["agent.structure"].label` (« Structure »), `lookup.measure["sum:joursOuvres"].label` (« Jours ouvrés (total) »), libellés neutres calculés comme ceux de l'API (`src/agregats.js`, `libelleColonne`), relatifs à l'entité du composant.

Le lookup n'est qu'une aide au rendu dans wf : il ne fait pas partie de l'écran et n'est pas réimporté.

## Import

`--importer <app.json>` relit l'application wf sauvegardée par l'éditeur :

1. le module est celui dont les écrans portent tous les identifiants de l'application (sinon `--module`) ;
2. pour chaque écran wf, l'écran `screens/<id>.json` du module est retrouvé ; un titre ou un contenu différent (comparaison JSON sans tenir compte de l'ordre des clés) donne une opération `remplacer` de [`src/edition.js`](edition.md) sur `/title` ou `/content` ;
3. les opérations passent par `proposer` : l'état est validé avant et après ; si elles introduisent une erreur, rien n'est écrit et les anomalies sont affichées (toujours, brouillon ouvert ou non : l'erreur naît de la mise en page, que seul l'éditeur corrige) ;
4. sinon l'import écrit dans le **brouillon** ([`conception-edition-directe.md`](conception-edition-directe.md), décision 5), ouvert d'office s'il n'y en a pas, jamais directement dans le projet : une session sous le verrou d'écriture du projet (`.defar/ecriture.verrou`, section 11) enregistre une proposition de source « ecrans-wf » (« Éditeur de wireframes ») et l'accepte aussitôt, ce qui fait une étape du brouillon ; seuls les écrans changés sont réécrits (indentation de 2 espaces) et les changements sont résumés. L'analyste relit et publie le brouillon dans le studio.

L'export lit le brouillon ouvert, s'il y en a un : c'est l'état sur lequel l'import écrira (réexporter puis importer ne fait rien).

**Trace de l'export** (relecture de l'étape 9 du chantier 13). L'export consigne, par module, l'empreinte de chaque écran exporté et ce qu'il a donné à wf (`.defar/ecrans-wf/<module>.json`, format `defar-export-wf/1`, `noterExport` de `src/ecrans-wf.js`). À l'import, un écran que wf n'a pas changé depuis l'export est laissé tel quel, même s'il a été retouché depuis dans le studio ou par l'assistant ; un écran changé à la fois dans wf et depuis l'export arrête l'import (« … a été modifié depuis l'export (dans le studio ou par l'assistant), et aussi dans wf … Rien n'est écrit : réexportez »), si bien qu'une saisie n'est jamais écrasée par une mise en page plus ancienne. Sans trace (application exportée avant), l'import se fait comme avant, avec un avertissement. Un import réussi met la trace à jour pour les écrans importés.

Ce qui ne vient pas de wf n'est jamais touché : `id`, `template`, `entity`, `description`, `$schema` de l'écran. Les changements de menu (`label`, `icon`, `group`, `menu`), de `crumbs`, de `theme` ou de `lookup` sont **ignorés avec un avertissement** : ils se décident dans le modèle (`feature.json`, `domain.json`). Un écran absent de l'application wf n'est pas supprimé (avertissement) ; un écran nouveau est refusé : il se crée d'abord dans defar (fonctionnalité, template, entité), puis se dessine dans wf.

**Aucune perte** : export puis import sans modification n'écrit aucun fichier (test sur `gestion-salles` et `suivi-achats`, application relue depuis son texte et clés réordonnées).

## Studio et éditeur de wf

Depuis le chantier 13 ([`conception-edition-directe.md`](conception-edition-directe.md), décision 5, section 7 ; étape 8), le partage est le suivant :

- **Dans le studio**, sur la fiche d'un écran (groupe « Modèle », vue « Écrans ») : les **retouches** d'un composant par les opérations typées de composant, chacune avec le composant attendu (`attendu`, `parentAttendu` : un composant changé depuis la lecture est refusé, `position-perimee`) ; libellé, rôles qui le voient, condition (une règle nommée, qu'on peut créer sur place), monter ou descendre dans son conteneur, retirer, et ajouter un champ lié à un attribut de l'objet de l'écran, au plus à travers une relation (`salle.nom`) ; le titre et la description de l'écran ; sa suppression, confirmée avec « Utilisé par ». Chaque retouche est une saisie directe, écrite dans le brouillon ; une erreur qu'elle introduit est écrite et montrée (principe 5 du studio).
- **Dans l'éditeur de wf** : la **mise en page** (onglets, colonnes, blocs nouveaux, déplacement d'un conteneur à un autre, composants autres qu'un champ). La fiche de l'écran donne les deux commandes, `npm run ecrans-wf -- <projet> [--catalogue …]` puis `npm run ecrans-wf -- <projet> [--catalogue …] --importer <app.json>` ; le studio ne lance pas l'éditeur.

Les deux chemins gardent chacun leur règle d'erreur : l'import **refuse** toute erreur introduite (elle naît d'une mise en page que seul l'éditeur corrige, et la session de wf est encore ouverte), une saisie du studio l'**écrit** dans le brouillon, où la publication l'arrêtera. L'import clôt l'étape « Saisies directes » en cours : il devient une étape à lui (« Éditeur de wireframes »), et les saisies suivantes en ouvrent une autre.

## Tests

`tests/ecrans-wf.test.js` : contenu exporté identique aux fichiers, lookup, alignement du vocabulaire sur le validateur, aller-retour sans perte, import d'une modification (dans le brouillon ouvert d'office, une étape de l'éditeur de wireframes, seul le fichier de l'écran change, copie valide), import refusé (état rendu invalide, rien d'écrit, brouillon ouvert ou non), écran inconnu et changements de menu. Si un clone de wf est présent (`../wf`, ou `DEFAR_WF`), les applications exportées des deux exemples passent `validateApp` de wf (`scripts/extensions.mjs`) et `generateApp` ne donne aucun avertissement ; le test est ignoré sinon.

## Limites

- Les pages générées par wf depuis l'export sont des écrans vides de données : le rendu d'un `field` suit le lookup (libellé, obligation, lecture seule, options), pas les droits d'un persona ni les conditions `when` (voir les maquettes pour cela).
- Le lookup d'un écran est indexé par chemin : deux composants liés à des entités différentes (tableau de bord) qui emploient le même chemin partagent l'entrée de la première entité rencontrée (celle de l'écran en priorité).
- Le lookup est calculé à l'export : un `bind` ajouté dans l'éditeur vers un membre d'une autre entité que celle de l'écran n'a pas de libellé tant qu'on n'a pas réexporté (wf dérive alors le libellé du chemin).
- Pas de création, de suppression ni de déplacement d'écran depuis wf ; pas de modification du menu. Un écran se supprime depuis sa fiche dans le studio ; il se crée par l'assistant (`ajouterEcran`).
- Un composant de projet (`app-…`) d'un écran n'a pas de définition dans l'application wf : le générateur de wf le signale.
- Les libellés insérés par un gabarit (`{bind|label}`) ne sont pas échappés : un libellé du modèle contenant `|` couperait l'en-tête d'un tableau en deux.
- Le gabarit de wf ne sait pas concaténer deux listes : sans `columns` explicite, un tableau agrégé ne montre dans l'éditeur que les en-têtes de ses regroupements, pas ceux de ses mesures.
- Le schéma composé de l'application (complétion dans l'éditeur de code) n'est pas produit : `wf generate app.json --schema app.schema.json` dans le dossier du module l'écrit.
