# Décider des changements : une page, des questions, des blocs, des retouches

Décision DA-48. Demandé par Ismaël le 29 décembre 2026 : il aime l'idée des propositions, mais n'en comprenait pas bien le fonctionnement, et voulait l'améliorer « le plus possible ». Maquette [UX-PR](design/maquettes/UX-PR/README.md), validée par lui le même jour (« Tout coder »). Choix de détail par délégation. Mode d'emploi : [`studio.md`](studio.md), « Changements ».

## 1. Ce qui est décidé

| | Décision | Raison |
|---|---|---|
| C1 | **Une seule page**, « Changements » (`#/propositions`), montre ce qui est à décider, ce que contient le brouillon et ce qui est publié. Le détail du brouillon et des versions garde ses pages, en onglets | le trajet d'une demande ne se voyait nulle part |
| C2 | Ce qui touche un droit, une règle ou un circuit, supprime, suppose ou déborde de la demande devient **une question**, avec deux réponses en toutes lettres. Aucune réponse n'est cochée d'avance, et il faut toutes les donner | « Garder » une suppression voulait dire supprimer |
| C3 | Le reste est réuni en **blocs qui vont ensemble**, inclus d'avance. On décoche un bloc, ou une ligne dedans | quatre choix sur cinq n'avaient de sens qu'ensemble ; ils se voient, s'essaient et s'annulent |
| C4 | Les **dépendances** sont calculées par le studio, jamais dites par l'IA. Écarter une ligne écarte ce qui en dépend, et la reprendre le ramène. Reprendre une ligne qui a besoin d'une question répondue « non » repose la question : elle ne la change jamais en « oui » | une réponse sensible reste celle de la personne |
| C5 | L'IA **peut** donner un résumé, des titres de blocs et une phrase d'effet. Ils sont dits comme venant d'elle. Elle ne peut ni ranger une question dans un bloc, ni taire une ligne | les mots aident à lire, le calcul du studio fait foi |
| C6 | **« Demander une retouche »** sur un bloc ou une question note la demande sur la proposition et la confie à l'assistant, ou à l'agent de la personne. La version corrigée garde le même numéro | tout écarter pour un détail obligeait à tout redire |
| C7 | Une version retouchée **garde les choix** des lignes identiques (même résumé, même effet, mêmes signalements), marque les autres et cite celles qui ont disparu. Elle attend toujours une relecture, même avec l'application d'office. Accepter la version d'avant est refusé | on relit ce qui a changé, et seulement cela |
| C8 | Après la décision, retour à la page « Changements » : essayer, annuler, ou passer à la suivante | rien ne menait à la suite |

## 2. Comment c'est calculé

`src/studio/blocs-revue.js`, pur, à chaque lecture d'une proposition à décider ; rien n'est écrit au registre ni montré à l'IA.

- **Dépendances.** Une ligne dépend d'une autre si elle cite un élément que l'autre crée (index « où est utilisé »), ou si elle ne s'applique pas sans elle. Au-delà de 60 lignes, seules les citations comptent.
- **Blocs.** D'abord ceux de l'IA, sans leurs questions. Puis les lignes qui dépendent les unes des autres. Enfin, les réglages isolés d'un même objet.
- **Questions.** La phrase vient de la nature du changement ; pour un attribut supprimé, elle compte les enregistrements du jeu d'essai qui perdraient une valeur.
- **État de la relecture.** `etatRevue` et `choisirLignes` de `src/studio/interface.js`.

## 3. Ce qui s'ajoute

- Outil `proposer` : `resume` (400 caractères), `blocs` (`titre`, `effet`, `lignes`, 20 au plus) et `remplace` (une proposition encore à décider), tous facultatifs. Un agent ne remplace que les siennes. `propositions_lister` lui rend les retouches demandées.
- Registre des propositions : `resume`, `blocs`, `retouches`, `revisions`, et `avant` sur chaque ligne d'une version retouchée. La `version` à relire porte le rang de la retouche ; code de refus `proposition-retouchee`.
- Routes : `POST /api/propositions/<id>/retouches` (`{ texte, bloc, lignes }`, droit de modifier) et `GET …/apercu?moment=avant`, les mêmes écrans avant le changement.

## 4. Limites

- La page exportée pour un relecteur garde la liste des lignes, sans blocs ni questions.
- Le texte d'une version précédente n'est pas gardé, seulement les résumés de ce qui a disparu.
- « Publié » compte les brouillons publiés depuis ce studio.
- Le contexte de l'assistant est très près de son plafond de 108 000 octets : tout ajout au schéma de `proposer` se mesure (`tests/studio-echelle.test.js`).

Ni le métamodèle, ni les opérations, ni les applications ne changent.

## 5. Preuves

`tests/blocs-revue.test.js`, `tests/studio-interface.test.js`, `clients/studio/e2e/{revue,revue-sensible,office}.spec.ts`. Le parcours 4 passe de cinq clics à quatre.
