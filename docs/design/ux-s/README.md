# UX-S : créer un écran et un scénario sans l'assistant

> **Statut :** brief écrit le 22 décembre 2026, à passer dans Claude Design par Ismaël. Aucun code avant la maquette validée.

[`brief-UX-S-claude-design.txt`](brief-UX-S-claude-design.txt) se colle tel quel dans Claude Design, avec les captures qu'il cite (`docs/captures/studio/`). La maquette retenue sera rangée dans `docs/design/maquettes/UX-S/`.

## Ce que la réalisation demandera

Le brief ne promet rien que le modèle ne sache déjà dire. Pour qui codera :

| Geste du brief | Déjà là | À écrire |
|---|---|---|
| Créer un écran (A1 à A3) | `ajouterEcran` (`titre`, `gabarit`, `entite`, `contenu`) | le contenu de départ de chaque forme : une fonction pure, forme + objet + choix → `content` valide |
| L'écran qui va avec, l'entrée de menu (A4) | `ajouterEcran`, `ajouterEntreeMenu`, `suite` de `POST /api/saisies` | `suite` n'admet qu'une seconde opération : l'étendre à une courte liste |
| Organiser par blocs (A5) | `ajouterComposant`, `deplacerComposant`, `modifierComposant`, `retirerComposant` | le lien entre un composant du rendu et son pointeur ; le rendu est aujourd'hui inerte |
| Voir comme (A6) | aperçu par persona | — |
| Écrire un scénario (B1, B2) | `ajouterScenario`, `ajouterEtape` | modifier, déplacer et supprimer une étape ; modifier, dupliquer et supprimer un scénario ; ses phrases |
| Dire ce qu'on attend (B3) | constats de `docs/scenarios.md` | les constats proposés : rendre ce que l'exécuteur observe à une étape, sans le comparer |
| Jouer (B4) | `POST` de la page Besoin, étape et écarts en échec | attendu et obtenu en phrases |

Fréquences qui fixent l'ordre des gestes, comptées sur les 315 scénarios des projets d'exemple : 773 transitions, 391 créations, 185 listes, 178 lectures, 90 modifications, 68 attentes ; constats : 874 valeurs, 294 refus, 246 décisions attendues, 205 notifications, 186 comptes. Écrans : 64 listes, 56 formulaires, 5 tableaux de bord, 3 listes et fiches, 2 calendriers, 2 assistants de saisie.

Un scénario tenu à l'écart ne doit jamais passer dans le journal des saisies transmis à l'assistant : la règle existe pour les liens d'une exigence (`docs/conception-edition-directe.md`), elle est à reprendre pour chaque opération sur un scénario.
