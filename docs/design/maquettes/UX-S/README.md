# Maquette UX-S : créer un écran et un scénario sans l'assistant

Maquette du studio qui répond au brief [`brief-UX-S-claude-design.txt`](brief-UX-S-claude-design.txt) du 22 décembre 2026. L'analyste crée un écran, l'organise, écrit un scénario et le joue, sans l'assistant et sans JSON.

C'est une **maquette, pas le produit** : rien n'est réalisé dans le studio. Canevas d'origine (privé, visible de son seul propriétaire) : https://claude.ai/artifact/NDZVVgDfzPDudLMFjkvHcR.

## Ce qui est décidé

**Création d'un écran : disposition A, tout sur une page** (retenue par Ismaël le 22 décembre 2026, DA-28). L'objet, la forme, le titre et le contenu se règlent à gauche, et le rendu suit à droite à chaque choix. La disposition B, en trois pas (`CreationPas.dc.html`), est gardée ici pour mémoire : plus calme, elle montre le résultat trop tard.

## Ce qui était proposé, confirmé le même jour

Voir la [conception](../../../conception-ecrans-scenarios.md), qui l'emporte sur la maquette là où les deux diffèrent (corrections R1 à R12).

- **Place des scénarios** : une vue du groupe « Modèle », à côté des écrans et des droits qu'ils vérifient. La page Besoin garde le lien entre exigences et scénarios.
- **Deux composants nouveaux** du système Atelier, faute d'équivalent :
  - **Rendu sélectionnable** : choisir un champ dans l'aperçu le choisit dans le plan de l'écran, et inversement ;
  - **Étape de scénario** : une phrase, ses attentes, leur résultat, et les corrections proposées après un échec.
- **Ligne sélectionnée d'une liste** : fond `surface-control` au lieu de `surface-active`, sur lequel « Vert » (clair, 4,21:1) et « Rouge » (sombre, 4,06:1) passent sous le seuil AA de 4,5:1.

## Fichiers

Les fichiers `canevas/*.dc.html` sont les sources du canevas Claude Design. Ils servent de référence visuelle et de comportement ; ils ne s'ouvrent pas seuls dans un navigateur. `Main.dc.html` porte tout l'état et un petit moteur simulé ; les autres cadres du prototype l'ouvrent à un moment précis.

| Page du canevas | Cadres | Capture |
|---|---|---|
| Prototype | `Main` (parcours complet), `Creation` | [1](captures/1-parcours-et-creation.png) |
| | `Organiser`, `ScenarioEcrire` | [2](captures/2-organiser-et-ecrire.png) |
| | `ScenarioRouge`, `ScenarioVert` | [3](captures/3-echec-et-reussite.png) |
| | thème sombre et 1024 px | [4](captures/4-theme-sombre.png), [5](captures/5-sombre-et-1024.png), [6](captures/6-largeur-1024.png) |
| Deux dispositions | `CreationEnsemble` (A, retenue), `CreationPas` (B) | [7](captures/7-deux-dispositions.png) |
| États | `EtatsEcran`, `EtatsScenario`, clair et sombre | [8](captures/8-etats-clair.png), [9](captures/9-etats-sombre.png) |

Les captures coupent la partie d'un cadre qui défile.

## Limites

- Données fictives. Au-delà du brief, sont inventés : des lignes d'exemple, les montants, les exigences E1 à E3 et les règles du moteur simulé (droits, avis envoyés, champs demandés). Les résultats affichés viennent de ce moteur, pas du moteur de référence.
- Les gestes rares d'un scénario sont listés avec leur raison, mais ne se saisissent pas. Les autres vues du studio sont inertes.
- Vérifié : rendu des dix-huit cadres, logique par 150 parcours simulés, contrastes des principales paires de jetons. Non essayés dans un navigateur : les clics, le glisser-déposer et le clavier.
