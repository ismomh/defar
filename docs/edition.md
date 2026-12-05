# Bibliothèque d'édition et de comparaison

Premier jalon du studio (voir [`studio.md`](studio.md), « Ordre de réalisation »). Elle applique des opérations typées aux métadonnées d'un projet, renomme un élément partout où il est cité, compare deux états et résume les changements en français, puis valide le résultat. Elle n'a pas d'interface : les vues du studio, les correctifs rapides et l'assistant IA s'en serviront de la même façon.

| Fichier | Rôle |
|---|---|
| `src/espace.js` | Espace de travail : les fichiers du projet en mémoire, validation sans toucher au disque, écriture |
| `src/edition.js` | Opérations typées, application tout ou rien, propositions |
| `src/references.js` | Table des références entre éléments et renommage |
| `src/comparaison.js` | Comparaison sémantique et résumés |
| `src/pointeurs.js` | Pointeurs JSON (lecture, ajout, remplacement, suppression) |

## Espace de travail

```js
import { ouvrirEspace, validerEspace, ecrireEspace } from './src/espace.js';
const espace = ouvrirEspace('examples/gestion-salles', { catalogue: 'examples/catalogue' });
await validerEspace(espace);   // { valide, anomalies } — même validateur que npm run valider
ecrireEspace(espace);          // écrit les fichiers modifiés, supprime ceux qui ont disparu
```

L'espace contient les fichiers JSON du projet (`fichiers` : chemin relatif → document). Le catalogue reste lu sur le disque. La validation passe par le chargeur habituel, auquel l'espace fournit un système de fichiers en mémoire. Un fichier réécrit prend la mise en forme standard (indentation de 2 espaces) : la mise en forme manuelle d'un fichier modifié est perdue.

## Opérations

Une opération est un objet JSON sérialisable : c'est la forme que prendront les appels d'outils de l'assistant IA, qui n'écrit jamais de JSON en texte libre. Elles ne s'appliquent qu'aux modules locaux.

| Opération | Paramètres |
|---|---|
| `ajouterEntite` | `module`, `entite`, `definition` |
| `supprimerEntite` | `module`, `entite` |
| `ajouterAttribut` | `module`, `entite`, `attribut`, `definition` |
| `modifierAttribut` | `module`, `entite`, `attribut`, `changements` (une valeur `null` retire la propriété) |
| `supprimerAttribut` | `module`, `entite`, `attribut` |
| `ajouterRelation`, `supprimerRelation` | `module`, `entite`, `relation`, `definition` |
| `ajouterEnumeration` | `module`, `enumeration`, `label`, `valeurs` (`[{ code, label }]`) |
| `ajouterValeurEnumeration` | `module`, `enumeration`, `code`, `label` |
| `accorderFonctionnalite`, `retirerFonctionnalite` | `module`, `role`, `fonctionnalite` |
| `renommer` | `module`, `genre` (`entite`, `membre`, `role`, `regle`), `ancien`, `nouveau`, `entite` (pour un membre) |
| `ajouter`, `remplacer`, `supprimer` | `fichier`, `chemin` (pointeur JSON ; `-` = fin d'une liste), `valeur` — pour ce qui n'a pas encore d'opération typée (écrans, workflows…) |

```js
import { appliquerOperations, proposer } from './src/edition.js';
const { espace: nouvel, journal } = appliquerOperations(espace, operations); // tout ou rien
const p = await proposer(espace, operations);
// p.changements : résumés ; p.valide, p.anomalies ; p.introduites, p.corrigees ; p.espace : à garder si l'analyste accepte
```

`appliquerOperations` travaille sur une copie. À la première opération impossible (entité absente, nom déjà pris…), elle lève une `ErreurEdition` avec un message pour l'analyste et l'indice de l'opération, et rien n'est gardé. `proposer` ajoute la validation avant et après, les anomalies introduites ou corrigées par les opérations, et les changements résumés.

## Renommage

`renommer` met à jour, en une étape, la définition et toutes les références, y compris dans les autres modules du projet, le manifeste et les éléments typés. Le journal garde la liste des modifications (fichier, pointeur, avant, après). Ce sera la trace rejouée à l'intégration d'un autre brouillon et suivie par les commentaires et les tickets.

Les références sont décrites de façon déclarative dans `REFERENCES_NOYAU` (`src/references.js`), par sorte de fichier :

```js
ref('/entities/{e}/constraints/*/expr', 'expression', { entite: '{e}' })
ref('/content/**/bind', 'chemin', { entite: '@/entity' })
ref('/entities/*/relations/*/inverse', 'membre', { entite: '^target' })
```

- **Motif** : pointeur JSON avec jokers. `*` désigne un segment quelconque, `**` zéro ou plusieurs segments, et `{x}` un segment quelconque mémorisé sous le nom `x`.
- **Genre** : ce que contient la valeur, ou la clé pour les genres `cle-…`.

| Genre | Contenu |
|---|---|
| `entite`, `cle-entite` | Entité (`Salle`, ou `module:Entite`) |
| `membre`, `cle-membre` | Attribut ou relation de l'entité de référence |
| `chemin` | Attribut ou chemin à travers des relations (`salle.nom`), depuis l'entité de référence |
| `expression` | JSON Logic : variables (chemins depuis l'entité de référence) et appels de règles |
| `expression-regles` | JSON Logic dont on ne suit que les appels de règles |
| `role`, `cle-role`, `role-qualifie` | Rôle du module, ou `module:rôle` |
| `regle`, `cle-regle` | Règle du module, ou `module:règle` |
| `element`, `cle-element` | Chemin d'élément (`entities.Salle.attributes`, `rules.capaciteMax`) |

- **Entité de référence** (option `entite`) : `{x}` (segment mémorisé), `@/pointeur/{x}` (valeur ailleurs dans le document) ou `^cle` (clé sœur du nœud trouvé).
- **Module visé** (option `module`) : pour un chemin d'élément, `^cle`.

Les chemins sont suivis relation par relation. Renommer `capacite` dans `Salle` met aussi à jour `{ "var": "salle.capacite" }` dans une règle sur `Reservation`.

**Types d'éléments.** Un module qui fournit un type déclare ses références dans `elementTypes.<type>.references`, dans le même format : `business-lifecycle` le fait pour `workflow` (rôles des transitions, variables des conditions, règles d'approbateur…). Le noyau renomme ainsi dans un workflow sans en connaître la structure.

**Vérification.** Les tests renomment douze éléments de `gestion-salles` (entités, attributs, relations, rôles, règles) et vérifient à chaque fois que le projet reste valide, sans aucune anomalie.

## Comparaison et résumés

`comparer(avant, apres, { journal })` renvoie la liste des changements : `{ nature, bloc, fichier, chemin, resume, details }`, avec `nature` parmi `ajout`, `suppression`, `modification`, `renommage`. Les résumés sont calculés à partir des métadonnées et de leurs libellés, jamais rédigés par l'IA :

- « Ajout de l'attribut « motif de rejet » à « Réservation » : liste de référence « Motif de rejet ». »
- « Modification de l'attribut « objet » de « Réservation » : longueur maximale : 200 → 250 ; devient unique. »
- « Le rôle « Directeur » a désormais accès à « Réserver une salle ». »
- « Renommage de la relation « salle » de « Réservation » en « lieu » (9 référence(s) mise(s) à jour). »

Un renommage du journal compte pour un seul changement : il est rejoué sur l'état d'origine avant la comparaison du reste.

Comparaison dédiée : domaine (entités, attributs, relations, listes), rôles (accès, droits), règles, événements, abonnements, fonctionnalités (menus, API). Comparaison générique, par pointeur : écrans, éléments typés, manifeste, descripteur de module (« Modification de l'écran « Réservations à valider » (1 changement) », avec la liste des pointeurs).

## Limites et suites

- Renommage limité aux entités, membres, rôles et règles ; à venir : transitions, écrans, fonctionnalités, événements, énumérations.
- Pas encore d'opérations typées pour les écrans et les workflows (opérations génériques par pointeur) ; leurs changements sont résumés de façon générique.
- Les résumés ne disent pas encore si un changement sort du périmètre d'une demande ni s'il a été ajouté par hypothèse : il faudra comparer les changements au périmètre annoncé par l'assistant.
- La validation des éléments d'un type fourni par un module local reste lue sur le disque pour son validateur JavaScript.
- La mise en forme manuelle des fichiers réécrits est perdue.
