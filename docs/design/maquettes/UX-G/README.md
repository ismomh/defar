# UX-G : gérer objets et états depuis le schéma

Maquette du 27 décembre 2026, demandée par Ismaël (« est-il possible, à partir du schéma, d'ajouter et gérer des objets ou des états ? »). **En attente de sa validation : aucun code avant.** `maquette-UX-G.html` répond aux gestes ; la réglette du haut montre chaque situation.

## Déjà en service

Créer (bouton, double-clic dans le vide), relier (tirer un trait, lâché sur un bloc ou dans le vide), tout régler ou supprimer dans le panneau, sauf un état ou un cycle.

## Proposé

| Geste | Opération |
|---|---|
| « + » d'un bloc : état suivant ou objet lié, en un seul formulaire | `ajouterEtat` puis `ajouterTransition` ; `ajouterEntite` puis `ajouterRelation`, en une saisie |
| Renommer sur place (double-clic, F2) | `modifierEtat`, `modifierEntite` (le libellé, jamais le nom technique) |
| Attribut écrit dans le bloc | `ajouterAttribut` |
| Barre de gestes, clic droit, touches, « ? » | aucune de plus |
| Rebrancher le bout d'un trait | `modifierTransition` (`from`, `to`) ; `modifierRelation` (`target`) |
| Insérer un état dans une transition | `ajouterEtat`, `modifierTransition`, `ajouterTransition` |
| Nouveau cycle depuis le schéma | la fenêtre actuelle |
| **Supprimer un état, supprimer un cycle** | **deux opérations nouvelles** : arrêt demandé par `docs/refonte-studio-defar.md`, section 11 |

Pour ces deux suppressions, la mise à jour d'une application en service sait déjà poser la question des enregistrements (`etat-retire` et `cycle-retire`, `src/mise-a-jour/plan.js`). Restent à concevoir : le code retiré de la liste de valeurs, du jeu d'essai, de `final`, `editableStates` et des transitions, et ce que la confirmation annonce.

## À retenir pour le code

- Le panneau s'ouvre 260 ms après le clic : ouvert aussitôt, il décale le dessin et le second clic d'un double-clic tombe à côté.
- Un bloc créé dans le vide reste où on l'a posé (position gardée dans le navigateur, jamais dans le modèle).
- Tout geste garde son équivalent en vue « Liste ». Téléphone et lecture seule : inchangés.
