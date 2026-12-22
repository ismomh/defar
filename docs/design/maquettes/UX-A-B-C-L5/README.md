# Maquettes UX-A, UX-B, UX-C et UX-L5 du studio

Dessinées le 22 décembre 2026 par Claude, à la demande d'Ismaël, avec le système Atelier (`docs/design/systeme-atelier/`) et les écrans de référence UX-S. **Statut : validées par Ismaël le 22 décembre 2026, avec les points listés plus bas. Les écrans peuvent être codés.**

Canevas navigable : <https://claude.ai/artifact/6ZVyFQMqaMgJkiChx9wNAB> (une page par maquette, des notes autocollantes donnent le parcours à suivre). Les briefs sont dans [`docs/consolidation/F-plan-ux-ui.md`](../../../consolidation/F-plan-ux-ui.md), sections 7 à 10. UX-D et UX-E sont faites ailleurs.

| Maquette | Prototype | Ce qu'elle montre |
| --- | --- | --- |
| UX-A | `Main.dc.html` | Vue d'ensemble, puis bon de livraison : résultat, réserves à lire, vérifications, limites, signatures ; échec, bon périmé, trente réserves |
| UX-B | `Droits.dc.html` | « Expliquer un droit » : une question en quatre choix, une réponse, les étapes du raisonnement, les structures couvertes, qui d'autre peut |
| UX-C | `Revue.dc.html` | Revue d'une proposition : quatre changements sensibles à trancher un par un, scénarios rejoués selon les choix |
| UX-L5 | `Automatismes.dc.html` | Traitements planifiés, services externes et numéros automatiques, en liste et fiche |

Chaque maquette a ses moments clés, un thème sombre, une largeur de 1024 px et une planche d'états (`Etats*.dc.html`, clair et sombre). Captures dans [`captures/`](captures/), prises en vue étroite (sauf la revue) : le canevas fait foi.

## D'où viennent les données

- UX-A et UX-B : `examples/epreuve-cloisonnement`, fabriqué pour de vrai. Le bon dense vient de `examples/conges`.
- UX-B : la maquette calcule ses réponses. Les 936 combinaisons (13 personnes, 14 enregistrements, chaque action) ont été comparées à celles du moteur de référence sur le même jeu d'essai, sans écart.
- UX-C : proposition construite avec les opérations typées ; les scénarios ont été joués pour chacune des combinaisons de choix qui changent un résultat.
- UX-L5 : `examples/epreuve-primitives`. Le « Numéro de demande » est ajouté pour la maquette : ce projet n'en a pas.

## Points validés par Ismaël le 22 décembre 2026

**UX-A**
1. L'entrée « Bon de livraison » est dans le groupe « Projet » du menu.
2. On ne signe qu'après avoir marqué lue chaque réserve.
3. La signature se fait dans le studio : un nom, une date, l'empreinte du modèle. Ce n'est pas une signature électronique.

**UX-B**
1. L'explication est un second onglet de la page « Droits », à côté de la matrice.
2. Elle s'arrête à la première raison qui bloque et dit la suite « non examinée ».
3. Elle explique et n'accorde rien.

**UX-C**
1. Aucun choix par défaut sur un changement sensible, et « Tout garder » ne le touche pas.
2. On peut ajouter au brouillon avec un scénario en échec ; le bon restera non conforme.
3. Une attente de scénario modifiée par l'assistant est toujours signalée.
4. La liste fermée de ce qui est signalé : portée, droit, condition ou délai, circuit, attente modifiée, scénario supprimé.

**UX-L5**
1. Une seule vue « Automatismes » pour les trois sortes.
2. L'adresse et le mot de passe d'un service ne se saisissent jamais dans le studio.
3. Le contrat d'un service s'importe par l'assistant, puis se relit.

## Ce que le code devra ajouter

- UX-A : lecture du bon par le studio (`bon-de-livraison.json`), lancement de la fabrication, et un lieu où garder les réserves lues et les signatures. Rien n'existe pour ces deux derniers. Les phrases des réserves sont aujourd'hui des textes techniques : il leur faut un titre, une explication et un lien par sorte.
- UX-B : une explication étape par étape rendue par le moteur de référence ; aujourd'hui il donne la réponse, pas le raisonnement.
- UX-C : le classement « sensible » des lignes d'une comparaison, et le rejeu des scénarios sur une sélection partielle. *Fait : `src/sensibles.js`, `src/studio/rejeu.js`.*
- UX-L5 : modifier et retirer un événement ou une réaction, retirer un traitement ou un service : aucune opération typée dédiée n'a été trouvée. Planifier un traitement, importer un contrat et gérer une référence séquentielle existent déjà.

## Limites

- La matrice des droits, les cycles de vie et les autres vues existantes ne sont pas redessinés.
- Les champs de date et d'heure suivent la langue du navigateur.
- Les contrastes suivent les jetons Atelier ; ils seront mesurés à nouveau sur les écrans codés, comme la navigation au clavier.
