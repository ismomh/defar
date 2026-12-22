# Code écrit à la main : règles de confiance

> **Statut :** en vigueur depuis le 22 décembre 2026 (lot L4, recommandation EXT-03). Contrôle : [`src/ilots-admis.js`](../src/ilots-admis.js), tests `tests/ilots-admis.test.js`.

Une partie à implémenter (`toImplement`) est le seul code propre à une application. **C'est du code de confiance** : il s'exécute dans l'application, avec ses pouvoirs. Aucune des mesures ci-dessous n'en fait un bac à sable. Un code dont on se méfie n'entre pas dans une application defar ; s'il devenait nécessaire, il vivrait dans un service à part, appelé comme tout service.

## Ce qu'une partie peut faire

| Usage | Lit les données | Écrit | Ce que l'utilisateur en reçoit |
|---|---|---|---|
| `validation`, `condition` | toutes, sans filtre de droits | non | oui ou non |
| `computation` | toutes | non | une valeur, à qui lit l'attribut |
| `filter` | toutes | non | des enregistrements, toujours **à l'intérieur de la portée de son rôle** |
| `approver` | toutes | non | la désignation d'une personne |
| `reaction` | toutes | oui, au nom du système | rien |
| `api` | toutes | oui, au nom du système | **la réponse, telle que la partie la compose** |

Une règle doit pouvoir lire ce que la personne ne voit pas : un solde se calcule sur toutes les demandes. Le risque est donc ce qui **sort**. Le socle borne la plupart des sorties. Un filtre qui voudrait tout voir n'élargit pas la portée du rôle, ce que des tests vérifient dans les deux moteurs. Deux sorties ne sont pas bornées :

- la réponse d'une `api`, et les écritures d'une `api` ou d'une `reaction` ;
- le filtre d'un rôle sur une entité **sans portée** : il est alors la seule restriction.

## Ce qui est refusé

Le texte est lu avant tout chargement : une partie refusée n'est ni exécutée par la référence, ni assemblée pour `spring-react`, ni acceptée de l'atelier. Le message cite la ligne et le motif.

| Interdit | Pourquoi |
|---|---|
| Disque, réseau, base de données, environnement, processus | un appel extérieur se déclare dans le modèle, comme service ; les secrets ne se lisent pas |
| Spring, intérieur du socle, réflexion, toute autre bibliothèque | contourner les droits, les transactions ou la validation |
| Fils, minuterie, travail asynchrone | sortir de la transaction |
| Horloge du système, hasard | la même demande doit donner le même résultat ; `maintenant` et `aujourdhui` sont fournis |
| État gardé entre deux appels | mélanger deux personnes |
| Écriture au journal | une donnée personnelle n'y entre pas |

Restent admis le contrat du socle (`defar.socle.ilots`), les collections, les nombres, les textes et les dates de Java ou de JavaScript.

## Qui relit quoi

| Partie | Relecture du code par une personne |
|---|---|
| `api`, `reaction`, filtre d'un rôle | **toujours**, avant la première mise en production et à chaque changement |
| Autre partie sans scénario tenu à l'écart | toujours |
| Autre partie vérifiée par un scénario tenu à l'écart | à la demande |

La relecture se note dans `provenance.json` (`relecture` : `par`, `date`, et `empreinte` du fichier relu si elle diffère de celle de la provenance), et le bon l'affiche. Elle ne vaut que pour la version relue. Tant qu'une `api`, une `reaction` ou un filtre de rôle n'est pas relu, ou a changé depuis, le bon porte une réserve qui nomme la partie. La relecture répond à trois questions : que renvoie la partie à quelqu'un qui n'aurait pas dû le voir ? Qu'écrit-elle, et que se passe-t-il si elle est appelée deux fois ? Combien d'enregistrements lit-elle quand l'application est pleine ?

Tenir des scénarios à l'écart prouve qu'une partie fait ce qui est décrit, pas qu'elle ne fait rien d'autre.

## Limites

- La lecture du texte attrape l'erreur et l'imprudence. Un auteur malveillant peut la tromper : c'est la relecture qui compte contre lui.
- Aucune limite de temps ni de mémoire n'est imposée à une partie : une boucle sans fin occupe une requête.
- `dotnet-react`, en pause, n'est pas contrôlée.
