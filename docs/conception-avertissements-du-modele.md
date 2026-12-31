# Trois avertissements sur les défauts silencieux d'un modèle

> **Statut :** proposée le 31 décembre 2026, limite 10 du rapport du même jour. **À valider par Ismaël.** Aucun code n'est écrit.

## 1. Le besoin

Un projet déclaré valide peut contenir un en-tête qui ne s'affiche jamais, une fiche qu'aucun écran n'ouvre, ou un motif de refus déjà rempli par le refus précédent. Rien ne le dit aujourd'hui : on le découvre en parcourant l'application.

Le rapport cite un quatrième défaut, un réglage qui n'envoie aucune alerte. Ismaël l'a retiré le 31 décembre 2026 : la fiche d'un réglage montre déjà ce qui le lit (« Utilisé par »).

## 2. Décisions

| N° | Décision | Raison |
|---|---|---|
| A1 | **Ce sont des avertissements** : ils paraissent dans « Anomalies » et à l'agent qui propose, et ne bloquent ni la proposition, ni la publication, ni la fabrication. Comme tout avertissement, ils figurent en réserve au bon de livraison. | Chacun de ces cas peut être voulu. |
| A2 | **`en-tete-non-affiche`** : la fiche déclare un en-tête, mais son contenu n'a aucun titre principal. Message : « Cet en-tête ne sera pas affiché : la fiche n'a pas de titre principal. Ajoutez un titre en haut de l'écran. » | L'en-tête se place sous ce titre, et nulle part ailleurs. Le cas est certain, sans interprétation. |
| A3 | **`fiche-sans-lien`** : aucun écran n'ouvre cette fiche sur un enregistrement, et aucune entrée de menu n'y mène. Si un bouton « Nouveau » l'emploie, le message l'ajoute : « Elle ne sert qu'à créer. » | On vérifie la fiche, pas la liste : une liste sans lien est souvent voulue. |
| A4 | **Le message A3 dit « Aucun écran ne mène à cette fiche »**, sans dire qu'elle est inaccessible. | Une tâche, une notification ou la recherche peuvent encore l'ouvrir. |
| A5 | **`champ-exige-deja-rempli`** : une transition exige un champ, elle peut être franchie une seconde fois sur le même dossier, rien ne vide le champ entre les deux, et le dossier n'est pas modifiable au moment où on la franchit. Message : « Le motif du refus peut déjà être rempli au second refus. Videz-le quand la demande est soumise de nouveau. » | C'est exactement le cas du rapport. La dernière condition écarte le champ que l'auteur a sous les yeux dans son formulaire et peut corriger. |
| A6 | **Seuls les modules du projet sont jugés**, pas ceux du catalogue. | L'analyste ne peut pas corriger un module du catalogue. |
| A7 | **Pas de case « ignorer cet avertissement ».** | Les mesures ci-dessous n'en montrent pas le besoin. À reprendre si un projet réel le demande. |

## 3. Faux positifs mesurés

Un script d'essai, hors du dépôt, a appliqué ces règles aux dix projets de `examples/`, qui comptent 78 fiches.

| Avertissement | Règle du rapport | Règle proposée |
|---|---|---|
| En-tête non affiché | 0 | 0 |
| Fiche sans lien | 2, à tort : deux listes de `guichet-epreuve` qui n'ouvrent rien, exprès | 0 |
| Champ déjà rempli | 3, dont 1 à tort | 2, tous deux fondés |

Le cas écarté est `NiveauAcces.soumettre` de `pilote-formulaires` : le motif de la demande reste rempli quand elle revient à son auteur, et c'est bien ce qu'on veut.

Les deux cas restants sont de vrais défauts des exemples : dans `suivi-achats` et `epreuve-documents`, une demande refusée, reprise puis refusée de nouveau garde l'ancien motif.

Limite de la mesure : trois fiches seulement ont un en-tête, dans deux projets. Zéro faux positif y prouve peu ; c'est la règle elle-même, tirée du code d'affichage, qui rassure.

## 4. Un effet à signaler

`suivi-achats` et `epreuve-documents` porteront chacun un avertissement de plus, donc une réserve de plus à leur bon. Deux choix :

- **les corriger** dans la même demande de fusion, par une action qui vide le motif quand la demande repart (recommandé) ; les scénarios existants ne changent pas, et un scénario s'ajoute ;
- les laisser, comme exemples vivants de l'avertissement.

Si un scénario existant décrivait l'ancien comportement, je m'arrêterais pour le montrer.

## 5. Solutions écartées

| Piste | Raison de l'écarter |
|---|---|
| Des erreurs qui bloquent | Une fiche ouverte seulement depuis une notification est un choix valable. |
| Avertir pour toute liste sans lien | Deux faux positifs sur deux dans les exemples. |
| Vider d'office un champ exigé avant de le redemander | Cela changerait le comportement des applications existantes, et effacerait parfois une valeur voulue. |
| Afficher l'en-tête même sans titre | L'écran changerait sans que l'analyste l'ait demandé ; l'avertissement lui laisse le choix. |

## 6. Étapes

1. Les trois avertissements dans le contrôle du projet, un test par avertissement, puis la documentation (`docs/validateur.md`).
2. Leur correction en un clic dans le studio, seulement là où elle est sûre : ajouter un titre à la fiche (A2). Les deux autres demandent un choix : le message y conduit.
3. Les deux exemples, selon la réponse à la section 4.

Ni le métamodèle, ni le contrat, ni les moteurs ne changent. Rien à faire dans `spring-react`.

## 7. Preuves prévues

- Une modification d'un exemple par avertissement, qui produit exactement cet avertissement et aucun autre ; le projet reste valide.
- Le cas du rapport : retirer le titre d'une fiche qui a un en-tête affiche l'avertissement A2.
- Les contre-exemples : fiche ouverte par une composition ou par le menu, champ vidé par une transition, champ modifiable au moment du renvoi.
- Un test compte les avertissements des dix projets de `examples/`, pour qu'un faux positif futur se voie.
